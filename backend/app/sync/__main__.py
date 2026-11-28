"""Синхронізатор Prozorro API → raw.* (ANU-9).

Запуск у контейнері бекенду:
    python -m app.sync all          # тендери → моніторинги → договори
    python -m app.sync tenders      # стрічка тендерів, фільтр за регіоном/роком, повні картки
    python -m app.sync monitorings  # моніторинги ДАСУ для збережених тендерів
    python -m app.sync contracts    # договори (зі змінами) для збережених тендерів
    python -m app.sync status       # що вже завантажено
    python -m app.sync all --region "Львівська область"   # дозавантажити новий регіон

Інкрементальність: після кожної сторінки стрічки offset зберігається в raw.sync_state,
тож перерваний запуск продовжиться з того ж місця, а повторний — підтягне лише нові зміни.
Картка завантажується, лише якщо її dateModified змінився.
"""
from __future__ import annotations

import argparse
import logging
import sys
import time
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable

from app.config import settings
from app.sync import client, store

log = logging.getLogger("sync")


def _fetch_many(base: str, ids: list[str]) -> list[dict[str, Any]]:
    if not ids:
        return []
    with ThreadPoolExecutor(max_workers=settings.sync_workers) as ex:
        return [d for d in ex.map(lambda i: client.get_object(base, i), ids) if d]


def _run_feed(
    conn,
    feed: str,
    base: str,
    opt_fields: str | None,
    select: Callable[[list[dict]], list[dict]],
    table: str,
    card_base: str,
    start_offset: str | None,
    persist_offset: bool = True,
) -> None:
    """Загальний цикл: сторінка стрічки → відбір → картки, що змінилися → upsert → offset."""
    offset = (store.get_offset(conn, feed) if persist_offset else None) or start_offset
    run_id = store.start_run(conn, feed)
    pages = seen = loaded = 0
    t0 = time.time()
    log.info("[%s] старт з offset=%s", feed, offset)
    try:
        for items, next_offset in client.iter_feed(base, offset, settings.sync_page_limit, opt_fields):
            pages += 1
            seen += len(items)
            chosen = select(items)
            known = store.known_versions(conn, table, [i["id"] for i in chosen])
            changed = [i["id"] for i in chosen if known.get(i["id"]) != i.get("dateModified")]
            docs = _fetch_many(card_base, changed)
            loaded += store.upsert_raw(conn, table, docs)
            if persist_offset:
                store.save_offset(conn, feed, next_offset)
            store.update_run(conn, run_id, pages, seen, loaded)
            log.info(
                "[%s] стор. %d: переглянуто %d (всього %d), відібрано %d, нових/змінених %d, збережено всього %d; до %s; %.0f зап/с",
                feed, pages, len(items), seen, len(chosen), len(changed), loaded,
                items[-1].get("dateModified", "?")[:19], seen / max(time.time() - t0, 1e-6),
            )
        store.finish_run(conn, run_id, "done")
        log.info("[%s] готово: сторінок %d, переглянуто %d, збережено %d", feed, pages, seen, loaded)
    except KeyboardInterrupt:
        store.finish_run(conn, run_id, "failed", "перервано користувачем")
        log.warning("[%s] перервано; наступний запуск продовжить з останнього offset", feed)
        raise
    except Exception as exc:
        store.finish_run(conn, run_id, "failed", repr(exc)[:2000])
        log.exception("[%s] помилка; наступний запуск продовжить з останнього offset", feed)
        raise


def sync_tenders(conn, region: str | None = None) -> None:
    """Без region — звичайний інкрементальний прохід стрічки для всіх регіонів вибірки.
    З region — дозавантаження нового регіону: окремий offset «tenders:<регіон>»,
    стрічка з sync_start, тож основний offset не зсувається."""
    regions = {region} if region else settings.sync_regions_set
    feed = f"tenders:{region}" if region else "tenders"
    years = settings.sync_years_set
    excluded = settings.sync_excluded_types

    def select(items: list[dict]) -> list[dict]:
        out = []
        for it in items:
            addr = (it.get("procuringEntity") or {}).get("address") or {}
            if addr.get("region") not in regions:
                continue
            if (it.get("dateCreated") or "")[:4] not in years:
                continue
            if it.get("procurementMethodType") in excluded:
                continue
            out.append(it)
        return out

    _run_feed(
        conn, feed, f"{settings.prozorro_api}/tenders",
        "procuringEntity,procurementMethodType,dateCreated,status",
        select, "tenders", f"{settings.prozorro_api}/tenders", settings.sync_start,
    )


def sync_monitorings(conn) -> None:
    # Стрічка моніторингів невелика (десятки тисяч), тому щоразу проходимо її від sync_start:
    # так не пропустимо моніторинг тендера, який завантажили пізніше за сам моніторинг.
    ours = {r[0] for r in conn.execute("SELECT id FROM raw.tenders")}
    log.info("[monitorings] тендерів у вибірці: %d", len(ours))

    def select(items: list[dict]) -> list[dict]:
        return [i for i in items if i.get("tender_id") in ours]

    _run_feed(
        conn, "monitorings", f"{settings.prozorro_audit_api}/monitorings",
        "tender_id,dateCreated,status",
        select, "monitorings", f"{settings.prozorro_audit_api}/monitorings", settings.sync_start,
        persist_offset=False,
    )


def sync_contracts(conn) -> None:
    # id договорів із карток наших тендерів (у contracting API той самий id)
    ours = {
        r[0] for r in conn.execute(
            "SELECT c->>'id' FROM raw.tenders t, jsonb_array_elements(coalesce(t.data->'contracts', '[]'::jsonb)) c"
        )
    }
    log.info("[contracts] договорів у вибірці: %d", len(ours))

    # 1. Договори, яких ще немає в raw.contracts, тягнемо напряму за id. Це в рази швидше,
    #    ніж переглядати всю стрічку договорів країни (мільйони записів).
    have = {r[0] for r in conn.execute("SELECT id FROM raw.contracts")}
    missing = sorted(ours - have)
    if missing:
        direct_started = datetime.now(timezone.utc).isoformat()
        run_id = store.start_run(conn, "contracts-direct")
        loaded = 0
        batch = 400
        log.info("[contracts-direct] бракує %d договорів, завантажую за id", len(missing))
        t0 = time.time()
        try:
            for i in range(0, len(missing), batch):
                docs = _fetch_many(f"{settings.prozorro_api}/contracts", missing[i:i + batch])
                loaded += store.upsert_raw(conn, "contracts", docs)
                done = min(i + batch, len(missing))
                store.update_run(conn, run_id, i // batch + 1, done, loaded)
                rate = done / max(time.time() - t0, 1e-6)
                log.info("[contracts-direct] %d/%d, збережено %d; %.0f дог/с, лишилось ~%.0f хв",
                         done, len(missing), loaded, rate, (len(missing) - done) / max(rate, 1e-6) / 60)
            store.finish_run(conn, run_id, "done")
        except BaseException as exc:
            store.finish_run(conn, run_id, "failed", repr(exc)[:2000])
            raise
        # Стрічку далі переглядаємо лише від моменту прямого завантаження: старіші зміни вже враховано.
        store.save_offset(conn, "contracts", direct_started)
        log.info("[contracts-direct] готово; стрічка договорів продовжиться з %s", direct_started)

    # 2. Стрічка змін — для інкрементальних оновлень (зміни до договорів після завантаження).
    def select(items: list[dict]) -> list[dict]:
        return [i for i in items if i["id"] in ours]

    _run_feed(
        conn, "contracts", f"{settings.prozorro_api}/contracts", None,
        select, "contracts", f"{settings.prozorro_api}/contracts", settings.sync_start,
    )


def status(conn) -> None:
    for table in ("tenders", "monitorings", "contracts"):
        n, last = conn.execute(f"SELECT count(*), max(date_modified) FROM raw.{table}").fetchone()
        print(f"raw.{table:<12} {n:>8} записів, остання зміна: {last}")
    print("\nСтан стрічок:")
    for feed, off, upd in conn.execute("SELECT feed, next_offset, updated_at FROM raw.sync_state ORDER BY feed"):
        print(f"  {feed:<12} offset={off}  оновлено {upd:%Y-%m-%d %H:%M}")
    print("\nОстанні запуски:")
    for row in conn.execute(
        "SELECT feed, status, started_at, finished_at, pages, seen, loaded, error FROM raw.ingest_runs ORDER BY id DESC LIMIT 8"
    ):
        feed, st, s, f, p, seen, loaded, err = row
        print(f"  {s:%m-%d %H:%M} {feed:<12} {st:<8} стор={p} переглянуто={seen} збережено={loaded}" + (f"  {err[:80]}" if err else ""))


JOBS = {"tenders": sync_tenders, "monitorings": sync_monitorings, "contracts": sync_contracts}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.sync", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("job", choices=["all", "status", *JOBS])
    parser.add_argument("--region", help="дозавантажити тендери одного нового регіону з sync_start (окремий offset)")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", datefmt="%H:%M:%S")

    with store.connect(settings.psycopg_dsn) as conn:
        if args.job == "status":
            status(conn)
            return 0
        log.info("Вибірка: %s, роки %s, без типів %s", args.region or sorted(settings.sync_regions_set), sorted(settings.sync_years_set), sorted(settings.sync_excluded_types))
        jobs = list(JOBS) if args.job == "all" else [args.job]
        try:
            for job in jobs:
                if job == "tenders" and args.region:
                    sync_tenders(conn, args.region)
                else:
                    JOBS[job](conn)
        except KeyboardInterrupt:
            return 130
        print()
        status(conn)
    return 0


if __name__ == "__main__":
    sys.exit(main())
