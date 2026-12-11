"""REST API для веб-інтерфейсу (ANU-15, ANU-16)."""
from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path
from decimal import Decimal
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import text

from app.db import engine

router = APIRouter(prefix="/api", tags=["api"])

PROZORRO_TENDER_URL = "https://prozorro.gov.ua/tender/{code}"


def _rows(sql: str, **params: Any) -> list[dict[str, Any]]:
    with engine.connect() as conn:
        return [dict(r._mapping) for r in conn.execute(text(sql), params)]


def _num(v: Any) -> Any:
    return float(v) if isinstance(v, Decimal) else v


def _clean(row: dict[str, Any]) -> dict[str, Any]:
    return {k: _num(v) for k, v in row.items()}


# ---------------------------------------------------------------- огляд

@router.get("/meta")
def meta():
    """Довідники для фільтрів: індикатори, типи процедур, рівні ризику, роки."""
    indicators = _rows(
        """SELECT code, name, description, source, weight, params, level FROM analytics.indicators
           ORDER BY weight DESC, code"""
    )
    procedures = _rows(
        """SELECT procurement_method_type AS code, count(*) AS tenders FROM core.tenders
           GROUP BY 1 ORDER BY 2 DESC"""
    )
    regions = _rows(
        """SELECT region AS name, count(*) AS tenders FROM core.tenders
           WHERE region IS NOT NULL GROUP BY 1 ORDER BY 2 DESC"""
    )
    years = _rows(
        """SELECT DISTINCT extract(year FROM date_published)::int AS year FROM core.tenders
           WHERE date_published IS NOT NULL ORDER BY 1"""
    )
    return {
        "indicators": [_clean(r) for r in indicators],
        "procedures": procedures,
        "regions": regions,
        "years": [r["year"] for r in years],
        "risk_levels": ["high", "medium", "low"],
    }


@router.get("/overview")
def overview(region: str | None = Query(None, description="Регіон замовника; без нього — усі регіони")):
    """Дашборд: обсяги, рівні ризику, частота кожного індикатора, зв'язок з висновками ДАСУ."""
    rp = {"region": region}
    reg = "(CAST(:region AS text) IS NULL OR t.region = :region)"
    totals = _rows(
        f"""SELECT (SELECT count(*) FROM core.tenders t WHERE {reg}) AS tenders,
                  (SELECT count(*) FROM analytics.risk_scores s JOIN core.tenders t ON t.id = s.tender_id WHERE {reg}) AS scored,
                  (SELECT count(*) FROM analytics.tender_labels l JOIN core.tenders t ON t.id = l.tender_id WHERE {reg}) AS labeled,
                  (SELECT count(*) FROM analytics.tender_labels l JOIN core.tenders t ON t.id = l.tender_id WHERE l.violation AND {reg}) AS labeled_violation,
                  (SELECT min(date_published)::date FROM core.tenders t WHERE {reg}) AS date_from,
                  (SELECT max(date_published)::date FROM core.tenders t WHERE {reg}) AS date_to""",
        **rp,
    )[0]
    levels = _rows(
        f"""SELECT s.risk_level, count(*) AS tenders, round(avg(s.score), 1) AS avg_score
           FROM analytics.risk_scores s JOIN core.tenders t ON t.id = s.tender_id WHERE {reg} GROUP BY 1""",
        **rp,
    )
    indicators = _rows(
        f"""SELECT i.code, i.name, i.weight,
                  count(r.*) AS applicable,
                  count(r.*) FILTER (WHERE r.triggered) AS triggered,
                  round(100.0 * count(r.*) FILTER (WHERE r.triggered) / nullif(count(r.*), 0), 1) AS pct,
                  round(100.0 * count(*) FILTER (WHERE r.triggered AND l.violation) / nullif(count(*) FILTER (WHERE l.violation), 0), 1) AS pct_violation,
                  round(100.0 * count(*) FILTER (WHERE r.triggered AND NOT l.violation) / nullif(count(*) FILTER (WHERE NOT l.violation), 0), 1) AS pct_clean
           FROM analytics.indicators i
           LEFT JOIN (SELECT r.* FROM analytics.indicator_results r JOIN core.tenders t ON t.id = r.tender_id
                      WHERE {reg}) r ON r.indicator_code = i.code
           LEFT JOIN analytics.tender_labels l ON l.tender_id = r.tender_id
           GROUP BY i.code, i.name, i.weight
           ORDER BY pct DESC NULLS LAST""",
        **rp,
    )
    return {
        "totals": _clean(totals),
        "levels": [_clean(r) for r in levels],
        "indicators": [_clean(r) for r in indicators],
    }


# ---------------------------------------------------------------- список

def _norm_code(code: str) -> str:
    """UA-2024-10-04-011817-a: префікс великими, решта малими (так коди зберігає Prozorro)."""
    code = code.strip().lower()
    return "UA" + code[2:] if code.startswith("ua") else code


SORTS = {
    # за рівнем ризику, а всередині рівня — спершу ті, де спрацювало більше індикаторів, потім за скором;
    # так тендер з 7 спрацюваннями з 9 стоїть вище за тендер з 3 з 3
    "score": "(CASE s.risk_level WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 1 ELSE 0 END) * 1000000"
             " + coalesce(s.n_triggered, 0) * 1000 + coalesce(s.score, 0)",
    "value": "t.expected_value",
    "date": "t.date_published",
    "triggered": "s.n_triggered",
    "raw": "coalesce(s.score, 0)",
}


@router.get("/tenders")
def tenders(
    q: str | None = Query(None, description="Код тендера (UA-…) або частина назви"),
    buyer: str | None = Query(None, description="ЄДРПОУ або частина назви замовника"),
    region: str | None = Query(None, description="Регіон замовника"),
    risk_level: list[Literal["high", "medium", "low"]] = Query(default_factory=list),
    indicator: list[str] = Query(default_factory=list, description="Спрацювали всі вказані індикатори"),
    procedure: list[str] = Query(default_factory=list),
    date_from: date | None = None,
    date_to: date | None = None,
    score_min: float | None = Query(None, ge=0, le=100),
    score_max: float | None = Query(None, ge=0, le=100),
    value_min: float | None = None,
    value_max: float | None = None,
    labeled: Literal["any", "violation", "clean", "labeled"] = "any",
    sort: Literal["score", "value", "date", "triggered", "raw"] = "score",
    order: Literal["asc", "desc"] = "desc",
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
):
    """Список тендерів з фільтрами, сортуванням і пагінацією."""
    where = ["true"]
    p: dict[str, Any] = {}
    if q:
        q = q.strip()
        if q.upper().startswith("UA-"):
            where.append("t.tender_code = :q_code")
            p["q_code"] = _norm_code(q)
        else:
            where.append("t.title ILIKE :q_like")
            p["q_like"] = f"%{q}%"
    if region:
        where.append("t.region = :region")
        p["region"] = region
    if buyer:
        buyer = buyer.strip()
        if buyer.isdigit():
            where.append("t.buyer_edrpou = :buyer")
            p["buyer"] = buyer
        else:
            where.append("b.name ILIKE :buyer_like")
            p["buyer_like"] = f"%{buyer}%"
    if risk_level:
        where.append("s.risk_level = ANY(:risk_level)")
        p["risk_level"] = list(risk_level)
    if procedure:
        where.append("t.procurement_method_type = ANY(:procedure)")
        p["procedure"] = procedure
    for i, code in enumerate(indicator):
        where.append(
            f"EXISTS (SELECT 1 FROM analytics.indicator_results r{i} WHERE r{i}.tender_id = t.id "
            f"AND r{i}.indicator_code = :ind{i} AND r{i}.triggered)"
        )
        p[f"ind{i}"] = code
    if date_from:
        where.append("t.date_published >= :date_from")
        p["date_from"] = date_from
    if date_to:
        where.append("t.date_published < :date_to_next")
        p["date_to_next"] = date_to + timedelta(days=1)
    if score_min is not None:
        where.append("s.score >= :score_min")
        p["score_min"] = score_min
    if score_max is not None:
        where.append("s.score <= :score_max")
        p["score_max"] = score_max
    if value_min is not None:
        where.append("t.expected_value >= :value_min")
        p["value_min"] = value_min
    if value_max is not None:
        where.append("t.expected_value <= :value_max")
        p["value_max"] = value_max
    if labeled == "violation":
        where.append("l.violation")
    elif labeled == "clean":
        where.append("l.violation = false")
    elif labeled == "labeled":
        where.append("l.tender_id IS NOT NULL")

    base = f"""FROM core.tenders t
               LEFT JOIN analytics.risk_scores s ON s.tender_id = t.id
               LEFT JOIN core.buyers b ON b.edrpou = t.buyer_edrpou
               LEFT JOIN analytics.tender_labels l ON l.tender_id = t.id
               WHERE {' AND '.join(where)}"""
    sort_col = SORTS[sort]
    nulls = "NULLS LAST" if order == "desc" else "NULLS FIRST"
    p.update(limit=page_size, offset=(page - 1) * page_size)

    total = _rows(f"SELECT count(*) AS n {base}", **p)[0]["n"]
    items = _rows(
        f"""SELECT t.id, t.tender_code, t.title, t.status, t.procurement_method_type AS procedure,
                   t.expected_value, t.currency, t.date_published, t.buyer_edrpou, b.name AS buyer_name,
                   s.score, s.risk_level, s.n_triggered, s.n_applicable,
                   l.violation AS label_violation,
                   (SELECT coalesce(jsonb_object_agg(r.indicator_code, r.triggered), '{{}}'::jsonb)
                      FROM analytics.indicator_results r WHERE r.tender_id = t.id) AS flags
            {base}
            ORDER BY {sort_col} {order} {nulls}, t.id
            LIMIT :limit OFFSET :offset""",
        **p,
    )
    return {"total": total, "page": page, "page_size": page_size, "items": [_clean(r) for r in items]}


# ---------------------------------------------------------------- картка

@router.get("/tenders/{tender_id}")
def tender(tender_id: str):
    """Картка тендера: дані, скор, пояснення кожного індикатора, учасники, договори, моніторинг ДАСУ."""
    found = _rows(
        """SELECT t.*, b.name AS buyer_name, b.kind AS buyer_kind, b.locality AS buyer_locality,
                  s.score, s.score_simple, s.risk_level, s.n_triggered, s.n_applicable, s.components
           FROM core.tenders t
           LEFT JOIN core.buyers b ON b.edrpou = t.buyer_edrpou
           LEFT JOIN analytics.risk_scores s ON s.tender_id = t.id
           WHERE t.id = :id OR t.tender_code = :code""",
        id=tender_id, code=_norm_code(tender_id),
    )
    if not found:
        raise HTTPException(status_code=404, detail="Тендер не знайдено")
    t = _clean(found[0])
    tid = t["id"]
    t["prozorro_url"] = PROZORRO_TENDER_URL.format(code=t["tender_code"]) if t.get("tender_code") else None

    indicators = _rows(
        """SELECT i.code, i.name, i.description, i.source, i.weight, i.params,
                  r.triggered, r.value, r.details
           FROM analytics.indicators i
           LEFT JOIN analytics.indicator_results r ON r.indicator_code = i.code AND r.tender_id = :id
           ORDER BY r.triggered DESC NULLS LAST, i.weight DESC, i.code""",
        id=tid,
    )
    components = t.pop("components") or {}
    for ind in indicators:
        ind["applicable"] = ind["triggered"] is not None
        ind["contribution"] = (components.get(ind["code"]) or {}).get("contribution", 0)
        ind["explanation"] = (ind.pop("details") or {}).get("explanation")

    bids = _rows(
        """SELECT b.id, b.bid_id, b.lot_id, b.supplier_edrpou, s.name AS supplier_name, b.amount, b.status, b.date,
                  b.documents_count,
                  (SELECT a.status FROM core.awards a WHERE a.bid_id = b.bid_id AND coalesce(a.lot_id, '') = coalesce(b.lot_id, '')
                   ORDER BY a.date DESC NULLS LAST LIMIT 1) AS award_status
           FROM core.bids b LEFT JOIN core.suppliers s ON s.edrpou = b.supplier_edrpou
           WHERE b.tender_id = :id ORDER BY b.lot_id NULLS FIRST, b.amount NULLS LAST""",
        id=tid,
    )
    contracts = _rows(
        """SELECT c.id, c.contract_code, c.contract_number, c.supplier_edrpou, s.name AS supplier_name,
                  c.amount_initial, c.amount, c.status, c.date_signed, c.period_end,
                  coalesce((SELECT jsonb_agg(jsonb_build_object('date', ch.date_signed, 'types', ch.rationale_types,
                                                                'rationale', ch.rationale, 'status', ch.status)
                                             ORDER BY ch.date_signed NULLS LAST)
                            FROM core.contract_changes ch WHERE ch.contract_id = c.id), '[]'::jsonb) AS changes
           FROM core.contracts c LEFT JOIN core.suppliers s ON s.edrpou = c.supplier_edrpou
           WHERE c.tender_id = :id ORDER BY c.date_signed NULLS LAST""",
        id=tid,
    )
    monitorings = _rows(
        """SELECT id, monitoring_code, status, reasons, date_created, violation_occurred, violation_types
           FROM core.monitorings WHERE tender_id = :id ORDER BY date_created""",
        id=tid,
    )
    return {
        "tender": t,
        "indicators": [_clean(r) for r in indicators],
        "bids": [_clean(r) for r in bids],
        "contracts": [_clean(r) for r in contracts],
        "monitorings": [_clean(r) for r in monitorings],
    }


@router.get("/buyers")
def buyers(
    region: str | None = Query(None, description="Регіон замовника"),
    sort: Literal["high", "share", "avg", "violations"] = "high",
    min_tenders: int = Query(20, ge=1, le=1000, description="Мінімум закупівель зі скором"),
    limit: int = Query(50, ge=1, le=200),
):
    """Замовники з найбільшою кількістю (часткою) високоризикових закупівель."""
    order = {
        "high": "high DESC, share DESC",
        "share": "share DESC, high DESC",
        "avg": "avg_score DESC",
        "violations": "violations DESC, labeled DESC",
    }[sort]
    return _rows(
        f"""SELECT t.buyer_edrpou AS edrpou, max(b.name) AS name, max(t.region) AS region,
                  count(s.tender_id) AS scored,
                  count(*) FILTER (WHERE s.risk_level = 'high') AS high,
                  round(100.0 * count(*) FILTER (WHERE s.risk_level = 'high') / nullif(count(s.tender_id), 0), 1) AS share,
                  round(avg(s.score), 1) AS avg_score,
                  count(l.tender_id) AS labeled,
                  count(*) FILTER (WHERE l.violation) AS violations,
                  sum(t.expected_value) AS value
           FROM core.tenders t
           LEFT JOIN core.buyers b ON b.edrpou = t.buyer_edrpou
           JOIN analytics.risk_scores s ON s.tender_id = t.id
           LEFT JOIN analytics.tender_labels l ON l.tender_id = t.id
           WHERE (CAST(:region AS text) IS NULL OR t.region = :region)
           GROUP BY t.buyer_edrpou
           HAVING count(s.tender_id) >= :min_tenders
           ORDER BY {order}
           LIMIT :limit""",
        region=region, min_tenders=min_tenders, limit=limit,
    )


_EXPERIMENT_DIR = Path(__file__).parent / "data" / "experiment"
_EXPERIMENT_FILES = {"Київська область": "kyiv.json", "Львівська область": "lviv.json"}


@router.get("/experiment")
def experiment():
    """Результати експерименту (notebooks/experiment.py) для кожного регіону."""
    out = {}
    for region, fname in _EXPERIMENT_FILES.items():
        f = _EXPERIMENT_DIR / fname
        if f.exists():
            out[region] = json.loads(f.read_text(encoding="utf-8").replace("NaN", "null"))
    return out
