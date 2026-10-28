"""ANU-7 (крок 2): оцінка розподілу моніторингів ДАСУ 2023-2025 за регіонами.

Бере випадкову вибірку з data/raw/monitorings.jsonl, для кожного моніторингу
завантажує повну картку (а за потреби — тендер), дістає регіон замовника і висновок.
Результат: data/raw/monitorings_sample.jsonl, docs/anu7-regions-estimate.txt
"""
import collections
import json
import random
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

AUDIT = "https://audit-api.prozorro.gov.ua/api/2.5/monitorings/"
TENDERS = "https://public-api.prozorro.gov.ua/api/2.5/tenders/"
SAMPLE_SIZE = 2000
YEARS = ("2023", "2024", "2025")
VIOLATION = {"addressed", "completed", "closed"}
NO_VIOLATION = {"declined"}


def get(url, tries=4):
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "prozorro-risk-indicators coursework"})
            with urllib.request.urlopen(req, timeout=60) as resp:
                return json.load(resp).get("data", {})
        except Exception:  # noqa: BLE001
            time.sleep(2 * (attempt + 1))
    return None


def region_of(entity):
    addr = (entity or {}).get("address") or {}
    return addr.get("region")


def enrich(rec):
    mon = get(AUDIT + rec["id"]) or {}
    region = region_of(mon.get("procuringEntity"))
    concl = mon.get("conclusion") or {}
    source = "monitoring"
    if not region and rec.get("tender_id"):
        tender = get(TENDERS + rec["tender_id"]) or {}
        region = region_of(tender.get("procuringEntity"))
        source = "tender"
    rec = dict(rec)
    rec["region"] = region
    rec["region_source"] = source
    rec["violationOccurred"] = concl.get("violationOccurred")
    rec["monitoring_keys"] = sorted(mon.keys())
    return rec


def main():
    random.seed(42)
    pool = []
    with open("data/raw/monitorings.jsonl", encoding="utf-8") as f:
        for line in f:
            r = json.loads(line)
            if (r.get("dateCreated") or "")[:4] in YEARS and r.get("status") in VIOLATION | NO_VIOLATION:
                pool.append(r)
    sample = random.sample(pool, min(SAMPLE_SIZE, len(pool)))
    print(f"Моніторингів 2023-2025 з висновком: {len(pool)}, вибірка: {len(sample)}", flush=True)

    results = []
    with ThreadPoolExecutor(max_workers=8) as ex:
        for i, rec in enumerate(ex.map(enrich, sample), 1):
            results.append(rec)
            if i % 100 == 0:
                print(f"  оброблено {i}/{len(sample)}", flush=True)

    with open("data/raw/monitorings_sample.jsonl", "w", encoding="utf-8") as f:
        for r in results:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

    scale = len(pool) / len(results)
    by_region = collections.Counter()
    viol = collections.Counter()
    for r in results:
        reg = r.get("region") or "(невідомо)"
        by_region[reg] += 1
        # мітка — з висновку ДАСУ, а не зі статусу (closed буває і без порушень)
        if r.get("violationOccurred") is True:
            viol[reg] += 1
    lines = [
        f"Моніторингів 2023-2025 з висновком: {len(pool)}; вибірка {len(results)}; масштаб x{scale:.1f}",
        f"Джерело регіону: {collections.Counter(r['region_source'] for r in results)}",
        f"Поля картки моніторингу: {results[0]['monitoring_keys'] if results else '-'}",
        "",
        "Регіон | у вибірці | оцінка всього 2023-2025 | з них з порушеннями (оцінка) | без порушень (оцінка)",
    ]
    for reg, n in by_region.most_common():
        lines.append(f"{reg} | {n} | ~{round(n * scale)} | ~{round(viol[reg] * scale)} | ~{round((n - viol[reg]) * scale)}")
    with open("docs/anu7-regions-estimate.txt", "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print("\n".join(lines[:40]), flush=True)


if __name__ == "__main__":
    sys.exit(main())
