"""Фікстури для юніт-тестів індикаторів (ANU-13): синтетичні тендери з відомим очікуваним результатом.

Друкує SQL з INSERT у raw.tenders / raw.contracts. Запуск — db/tests/run_indicator_tests.sh.
"""
import json

PE = lambda e: {"name": f"Замовник {e}", "kind": "general",
                "identifier": {"scheme": "UA-EDR", "id": e},
                "address": {"region": "Київська область", "locality": "Біла Церква"}}
SUP = lambda e: {"name": f"Постачальник {e}", "identifier": {"scheme": "UA-EDR", "id": e}}


def period(start_day, days):
    s = f"2024-03-{start_day:02d}T10:00:00+02:00"
    from datetime import datetime, timedelta
    e = (datetime.fromisoformat(s) + timedelta(days=days)).isoformat()
    return {"startDate": s, "endDate": e}


def tender(tid, *, ptype="aboveThreshold", buyer="11111111", value=1_000_000, days=10, bids=(), awards=(),
           contracts=(), lots=None, status="complete"):
    return {"id": tid, "tenderID": f"UA-TEST-{tid}", "status": status, "procurementMethod": "open",
            "procurementMethodType": ptype, "value": {"amount": value, "currency": "UAH", "valueAddedTaxIncluded": True},
            "procuringEntity": PE(buyer), "dateCreated": "2024-03-01T09:00:00+02:00",
            "tenderPeriod": period(1, days), "lots": lots or [],
            "items": [{"id": "i1", "classification": {"id": "45000000-7"}}],
            "bids": list(bids), "awards": list(awards), "contracts": list(contracts)}


def bid(bid_id, sup, amount, docs=3, lot=None):
    b = {"id": bid_id, "status": "active", "tenderers": [SUP(sup)], "documents_count": docs}
    if lot:
        b["lotValues"] = [{"relatedLot": lot, "value": {"amount": amount}}]
    else:
        b["value"] = {"amount": amount}
    return b


def award(aid, bid_id, sup, amount, status="active", date="2024-03-20T10:00:00+02:00", lot=None):
    a = {"id": aid, "bid_id": bid_id, "status": status, "date": date, "suppliers": [SUP(sup)], "value": {"amount": amount}}
    if lot:
        a["lotID"] = lot
    return a


T, C = [], []

# t_single: один учасник, знижка 0,05%, переможець без документів, строк 3 дні
T.append(tender("t_single", days=3,
                bids=[bid("b1", "20100001", 999_500, docs=0)],
                awards=[award("a1", "b1", "20100001", 999_500)]))

# t_comp: 3 учасники, відхилено двох дешевших; договір подорожчав на 16,7%,
# дві зміни ціни за 30 днів, підписано через 30 днів після рішення
T.append(tender("t_comp",
                bids=[bid("b2", "20100001", 900_000), bid("b3", "20200002", 850_000), bid("b4", "20300003", 870_000)],
                awards=[award("a2r", "b3", "20200002", 850_000, status="unsuccessful", date="2024-03-15T10:00:00+02:00"),
                        award("a3r", "b4", "20300003", 870_000, status="unsuccessful", date="2024-03-17T10:00:00+02:00"),
                        award("a2", "b2", "20100001", 900_000)],
                contracts=[{"id": "c_comp", "awardID": "a2", "status": "active", "value": {"amount": 900_000},
                            "dateSigned": "2024-04-19T10:00:00+02:00"}]))
C.append({"id": "c_comp", "awardID": "a2", "status": "active", "value": {"amount": 1_050_000},
          "dateSigned": "2024-04-19T10:00:00+02:00", "suppliers": [SUP("20100001")],
          "changes": [{"id": "ch1", "rationaleTypes": ["itemPriceVariation"], "status": "active", "dateSigned": "2024-05-01T00:00:00+03:00"},
                      {"id": "ch2", "rationaleTypes": ["itemPriceVariation"], "status": "active", "dateSigned": "2024-05-31T00:00:00+03:00"}]})

# t_ok: 2 учасники, виграв дешевший, нікого не відхиляли, договір вчасно і без подорожчання
T.append(tender("t_ok",
                bids=[bid("b5", "20100001", 800_000), bid("b6", "20400004", 820_000)],
                awards=[award("a5", "b5", "20100001", 800_000)],
                contracts=[{"id": "c_ok", "awardID": "a5", "status": "active", "value": {"amount": 800_000},
                            "dateSigned": "2024-03-25T10:00:00+02:00"}]))
C.append({"id": "c_ok", "awardID": "a5", "status": "active", "value": {"amount": 820_000},
          "dateSigned": "2024-03-25T10:00:00+02:00", "suppliers": [SUP("20100001")],
          "changes": [{"id": "ch3", "rationaleTypes": ["itemPriceVariation"], "status": "active", "dateSigned": "2024-05-01T00:00:00+03:00"},
                      {"id": "ch4", "rationaleTypes": ["itemPriceVariation"], "status": "active", "dateSigned": "2024-09-01T00:00:00+03:00"}]})

# ще 3 перемоги 20100001 у того ж замовника (разом 6 за 2024 рік) → FREQUENT_WINNER
for i in range(3):
    T.append(tender(f"t_f{i}", ptype="priceQuotation", value=100_000,
                    bids=[bid(f"bf{i}", "20100001", 50_000), bid(f"bg{i}", "20500005", 60_000)],
                    awards=[award(f"af{i}", f"bf{i}", "20100001", 50_000)]))

# інший замовник, одна перемога → FREQUENT_WINNER = false
T.append(tender("t_other", buyer="22222222",
                bids=[bid("b7", "20600006", 500_000), bid("b8", "20700007", 510_000)],
                awards=[award("a7", "b7", "20600006", 500_000)]))

# t_lots: 2 лоти; L1 — один учасник і знижка 0,05%; L2 — 2 учасники, знижка 20%
T.append(tender("t_lots", value=1100,
                lots=[{"id": "L1", "value": {"amount": 100}}, {"id": "L2", "value": {"amount": 1000}}],
                bids=[bid("b9", "20800008", 99.95, lot="L1"), bid("b10", "20900009", 800, lot="L2"),
                      bid("b11", "21000010", 900, lot="L2")],
                awards=[award("a9", "b9", "20800008", 99.95, lot="L1"), award("a10", "b10", "20900009", 800, lot="L2")]))

# Для SHORT_PERIOD: 40 закупівель priceQuotation зі строками 10…49 днів і одна з 2 днями
for i in range(40):
    T.append(tender(f"t_pq{i}", ptype="priceQuotation", days=10 + i, buyer="33333333"))
T.append(tender("t_pq_short", ptype="priceQuotation", days=2, buyer="33333333"))

for t in T:
    print(f"INSERT INTO raw.tenders (id, date_modified, data) VALUES ('{t['id']}', now(), $j${json.dumps(t, ensure_ascii=False)}$j$::jsonb);")
for c in C:
    print(f"INSERT INTO raw.contracts (id, date_modified, data) VALUES ('{c['id']}', now(), $j${json.dumps(c, ensure_ascii=False)}$j$::jsonb);")
