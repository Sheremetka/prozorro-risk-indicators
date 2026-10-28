"""ANU-7: статистика моніторингів ДАСУ за регіонами та роками.

Проходить стрічку audit-api.prozorro.gov.ua (усі моніторинги), зберігає короткі записи
в data/raw/monitorings.jsonl і зведення в docs/anu7-monitorings-summary.csv.
Лише стандартна бібліотека Python.
"""
import collections
import csv
import json
import os
import sys
import time
import urllib.parse
import urllib.request

BASE = "https://audit-api.prozorro.gov.ua/api/2.5/monitorings"
OPT_FIELDS = "status,procuringEntity,conclusion,tender_id,dateCreated,reasons"
RAW_PATH = "data/raw/monitorings.jsonl"
SUMMARY_PATH = "docs/anu7-monitorings-summary.csv"


def get(url, tries=5):
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "prozorro-risk-indicators coursework"})
            with urllib.request.urlopen(req, timeout=60) as resp:
                return json.load(resp)
        except Exception as exc:  # noqa: BLE001
            print(f"  помилка запиту ({exc}), повтор {attempt + 1}/{tries}", flush=True)
            time.sleep(3 * (attempt + 1))
    raise SystemExit(f"Не вдалося отримати {url}")


def main():
    os.makedirs(os.path.dirname(RAW_PATH), exist_ok=True)
    os.makedirs(os.path.dirname(SUMMARY_PATH), exist_ok=True)

    params = {"limit": 1000, "opt_fields": OPT_FIELDS}
    url = f"{BASE}?{urllib.parse.urlencode(params)}"
    total = 0
    first_logged = False

    with open(RAW_PATH, "w", encoding="utf-8") as raw:
        while True:
            data = get(url)
            items = data.get("data", [])
            if not items:
                break
            if not first_logged:
                print("Приклад запису:", json.dumps(items[0], ensure_ascii=False)[:800], flush=True)
                first_logged = True
            for it in items:
                pe = it.get("procuringEntity") or {}
                addr = pe.get("address") or {}
                concl = it.get("conclusion") or {}
                rec = {
                    "id": it.get("id"),
                    "tender_id": it.get("tender_id"),
                    "status": it.get("status"),
                    "dateCreated": it.get("dateCreated"),
                    "region": addr.get("region"),
                    "locality": addr.get("locality"),
                    "edrpou": (pe.get("identifier") or {}).get("id"),
                    "violationOccurred": concl.get("violationOccurred"),
                    "reasons": it.get("reasons"),
                }
                raw.write(json.dumps(rec, ensure_ascii=False) + "\n")
            total += len(items)
            print(f"  завантажено {total} моніторингів", flush=True)
            next_url = (data.get("next_page") or {}).get("uri")
            if not next_url or next_url == url:
                break
            url = next_url

    # Зведення
    stats = collections.defaultdict(lambda: collections.Counter())
    with open(RAW_PATH, encoding="utf-8") as raw:
        for line in raw:
            r = json.loads(line)
            year = (r.get("dateCreated") or "")[:4]
            key = (r.get("region") or "(невідомо)", year)
            c = stats[key]
            c["всього"] += 1
            if r.get("violationOccurred") is True:
                c["порушення_є"] += 1
            elif r.get("violationOccurred") is False:
                c["порушень_нема"] += 1
            c[f"статус_{r.get('status')}"] += 1

    status_cols = sorted({k for c in stats.values() for k in c if k.startswith("статус_")})
    cols = ["всього", "порушення_є", "порушень_нема"] + status_cols
    with open(SUMMARY_PATH, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["регіон", "рік"] + cols)
        for (region, year), c in sorted(stats.items()):
            w.writerow([region, year] + [c.get(k, 0) for k in cols])

    print(f"Готово: {total} моніторингів, зведення в {SUMMARY_PATH}", flush=True)

if __name__ == "__main__":
    sys.exit(main())
