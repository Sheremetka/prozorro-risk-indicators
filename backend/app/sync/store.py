"""Збереження сирих карток і стану синхронізації в raw.*."""
from __future__ import annotations

from typing import Any, Iterable

import psycopg
from psycopg.types.json import Jsonb

RAW_TABLES = {"tenders", "contracts", "monitorings"}


def connect(dsn: str) -> psycopg.Connection:
    return psycopg.connect(dsn, autocommit=True)


def get_offset(conn: psycopg.Connection, feed: str) -> str | None:
    row = conn.execute("SELECT next_offset FROM raw.sync_state WHERE feed = %s", (feed,)).fetchone()
    return row[0] if row else None


def save_offset(conn: psycopg.Connection, feed: str, offset: str | None) -> None:
    conn.execute(
        """INSERT INTO raw.sync_state (feed, next_offset, updated_at) VALUES (%s, %s, now())
           ON CONFLICT (feed) DO UPDATE SET next_offset = EXCLUDED.next_offset, updated_at = now()""",
        (feed, offset),
    )


def _clean(value: Any) -> Any:
    """Прибирає символ \\u0000: PostgreSQL не приймає його в JSONB/тексті, а в даних Prozorro він трапляється."""
    if isinstance(value, str):
        return value.replace("\x00", "") if "\x00" in value else value
    if isinstance(value, dict):
        return {_clean(k): _clean(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_clean(v) for v in value]
    return value


def upsert_raw(conn: psycopg.Connection, table: str, docs: Iterable[dict[str, Any]]) -> int:
    """Upsert карток; старіша версія не перезаписує новішу."""
    assert table in RAW_TABLES
    rows = [(d["id"], d["dateModified"], Jsonb(_clean(d))) for d in docs if d and d.get("id") and d.get("dateModified")]
    if not rows:
        return 0
    with conn.cursor() as cur:
        cur.executemany(
            f"""INSERT INTO raw.{table} (id, date_modified, data, fetched_at) VALUES (%s, %s, %s, now())
                ON CONFLICT (id) DO UPDATE
                SET date_modified = EXCLUDED.date_modified, data = EXCLUDED.data, fetched_at = now()
                WHERE raw.{table}.date_modified <= EXCLUDED.date_modified""",
            rows,
        )
    return len(rows)


def known_versions(conn: psycopg.Connection, table: str, ids: list[str]) -> dict[str, str]:
    """id → збережений dateModified (ISO), щоб не тягнути картки, які не змінилися."""
    assert table in RAW_TABLES
    if not ids:
        return {}
    rows = conn.execute(
        f"SELECT id, data->>'dateModified' FROM raw.{table} WHERE id = ANY(%s)", (ids,)
    ).fetchall()
    return dict(rows)


def start_run(conn: psycopg.Connection, feed: str) -> int:
    return conn.execute("INSERT INTO raw.ingest_runs (feed) VALUES (%s) RETURNING id", (feed,)).fetchone()[0]


def update_run(conn: psycopg.Connection, run_id: int, pages: int, seen: int, loaded: int) -> None:
    conn.execute(
        "UPDATE raw.ingest_runs SET pages = %s, seen = %s, loaded = %s WHERE id = %s",
        (pages, seen, loaded, run_id),
    )


def finish_run(conn: psycopg.Connection, run_id: int, status: str, error: str | None = None) -> None:
    conn.execute(
        "UPDATE raw.ingest_runs SET finished_at = now(), status = %s, error = %s WHERE id = %s",
        (status, error, run_id),
    )
