-- ANU-11: нормалізація raw.tenders / raw.contracts → core.* (повна перебудова, ідемпотентно).
--
-- Порядок: замовники та учасники → тендери → позиції → пропозиції → рішення → договори → зміни.
-- Таблиці core.* (крім monitorings) очищаються й заповнюються заново з raw.* — так результат
-- завжди відповідає поточним сирим даним. УВАГА: TRUNCATE ... CASCADE очищає й analytics.indicator_results
-- та analytics.risk_scores (вони посилаються на core.tenders), тож індикатори рахуються ПІСЛЯ нормалізації.
\set ON_ERROR_STOP on
\timing on

-- ---------- допоміжні функції (лише на цю сесію) ----------
CREATE OR REPLACE FUNCTION pg_temp.num(j jsonb) RETURNS numeric LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN jsonb_typeof(j) = 'number' THEN j::text::numeric
                WHEN jsonb_typeof(j) = 'string' AND (j #>> '{}') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (j #>> '{}')::numeric
           END
$$;
-- ЄДРПОУ/РНОКПП: прибрати пробіли; порожнє → NULL
CREATE OR REPLACE FUNCTION pg_temp.edr(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT nullif(regexp_replace(coalesce(t, ''), '\s', '', 'g'), '')
$$;
CREATE OR REPLACE FUNCTION pg_temp.ts(t text) RETURNS timestamptz LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN t ~ '^\d{4}-\d{2}-\d{2}' THEN t::timestamptz END
$$;
CREATE OR REPLACE FUNCTION pg_temp.arr(j jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN jsonb_typeof(j) = 'array' THEN j ELSE '[]'::jsonb END
$$;
CREATE OR REPLACE FUNCTION pg_temp.text_array(j jsonb) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN jsonb_typeof(j) = 'array' THEN ARRAY(SELECT jsonb_array_elements_text(j)) ELSE '{}'::text[] END
$$;

BEGIN;

TRUNCATE core.contract_changes, core.contracts, core.awards, core.bids, core.tender_items,
         core.tenders, core.suppliers, core.buyers CASCADE;

-- ---------- замовники ----------
INSERT INTO core.buyers (edrpou, name, kind, region, locality)
SELECT DISTINCT ON (edrpou) edrpou, name, kind, region, locality
FROM (
    SELECT pg_temp.edr(t.data->'procuringEntity'->'identifier'->>'id')                           AS edrpou,
           coalesce(t.data->'procuringEntity'->'identifier'->>'legalName', t.data->'procuringEntity'->>'name') AS name,
           t.data->'procuringEntity'->>'kind'                                                     AS kind,
           t.data->'procuringEntity'->'address'->>'region'                                        AS region,
           t.data->'procuringEntity'->'address'->>'locality'                                      AS locality,
           t.date_modified
    FROM raw.tenders t
) s
WHERE edrpou IS NOT NULL
ORDER BY edrpou, date_modified DESC;

-- ---------- учасники / постачальники (з пропозицій, рішень і договорів) ----------
CREATE TEMP TABLE party_src ON COMMIT DROP AS
SELECT pg_temp.edr(p->'identifier'->>'id')                             AS edrpou,
       coalesce(p->'identifier'->>'legalName', p->>'name')              AS name,
       p->'identifier'->>'scheme'                                       AS scheme,
       p->'address'->>'region'                                          AS region,
       p->'address'->>'locality'                                        AS locality,
       src_date
FROM (
    SELECT tr AS p, t.date_modified AS src_date
    FROM raw.tenders t, jsonb_array_elements(pg_temp.arr(t.data->'bids')) b, jsonb_array_elements(pg_temp.arr(b->'tenderers')) tr
    UNION ALL
    SELECT s, t.date_modified
    FROM raw.tenders t, jsonb_array_elements(pg_temp.arr(t.data->'awards')) a, jsonb_array_elements(pg_temp.arr(a->'suppliers')) s
    UNION ALL
    SELECT s, c.date_modified
    FROM raw.contracts c, jsonb_array_elements(pg_temp.arr(c.data->'suppliers')) s
) x;

INSERT INTO core.suppliers (edrpou, name, scheme, region, locality)
SELECT DISTINCT ON (edrpou) edrpou, name, scheme, region, locality
FROM party_src
WHERE edrpou IS NOT NULL
ORDER BY edrpou, src_date DESC;

-- ---------- тендери ----------
INSERT INTO core.tenders (id, tender_code, title, status, procurement_method, procurement_method_type, main_category,
                          cpv, expected_value, currency, vat_included, buyer_edrpou, region, date_published,
                          tender_period_start, tender_period_end, award_date, number_of_bids, lots_count, date_modified)
SELECT t.id,
       t.data->>'tenderID',
       t.data->>'title',
       t.data->>'status',
       t.data->>'procurementMethod',
       t.data->>'procurementMethodType',
       t.data->>'mainProcurementCategory',
       t.data->'items'->0->'classification'->>'id',
       pg_temp.num(t.data->'value'->'amount'),
       t.data->'value'->>'currency',
       (t.data->'value'->>'valueAddedTaxIncluded')::boolean,
       pg_temp.edr(t.data->'procuringEntity'->'identifier'->>'id'),
       t.data->'procuringEntity'->'address'->>'region',
       -- дата публікації: початок періоду (уточнень / подання); поле tender.date — це дата останньої зміни статусу, не публікації
       pg_temp.ts(coalesce(t.data->'enquiryPeriod'->>'startDate', t.data->'tenderPeriod'->>'startDate', t.data->>'dateCreated')),
       pg_temp.ts(t.data->'tenderPeriod'->>'startDate'),
       pg_temp.ts(t.data->'tenderPeriod'->>'endDate'),
       (SELECT min(pg_temp.ts(a->>'date')) FROM jsonb_array_elements(pg_temp.arr(t.data->'awards')) a WHERE a->>'status' = 'active'),
       coalesce(
           pg_temp.num(t.data->'numberOfBids')::int,
           (SELECT count(*) FROM jsonb_array_elements(pg_temp.arr(t.data->'bids')) b WHERE coalesce(b->>'status', '') NOT IN ('deleted', 'draft'))
       ),
       jsonb_array_length(pg_temp.arr(t.data->'lots')),
       t.date_modified
FROM raw.tenders t;

-- ---------- позиції ----------
INSERT INTO core.tender_items (tender_id, item_id, lot_id, cpv, description, quantity, unit)
SELECT DISTINCT ON (t.id, coalesce(i->>'id', ord::text))
       t.id, coalesce(i->>'id', ord::text), i->>'relatedLot', i->'classification'->>'id', i->>'description',
       pg_temp.num(i->'quantity'), coalesce(i->'unit'->>'name', i->'unit'->>'code')
FROM raw.tenders t, jsonb_array_elements(pg_temp.arr(t.data->'items')) WITH ORDINALITY AS e(i, ord)
ORDER BY t.id, coalesce(i->>'id', ord::text), ord;

-- ---------- пропозиції (рядок на лот у багатолотових тендерах) ----------
INSERT INTO core.bids (id, bid_id, tender_id, lot_id, supplier_edrpou, amount, status, date, documents_count)
SELECT DISTINCT ON (row_id) row_id, bid_id, tender_id, lot_id, supplier_edrpou, amount, status, date, documents_count
FROM (
    -- однолотові: value на рівні пропозиції
    SELECT b->>'id' AS row_id, b->>'id' AS bid_id, t.id AS tender_id, NULL::text AS lot_id,
           pg_temp.edr(b->'tenderers'->0->'identifier'->>'id') AS supplier_edrpou,
           pg_temp.num(b->'value'->'amount') AS amount, b->>'status' AS status, pg_temp.ts(b->>'date') AS date,
           pg_temp.num(b->'documents_count')::int AS documents_count
    FROM raw.tenders t, jsonb_array_elements(pg_temp.arr(t.data->'bids')) b
    WHERE jsonb_array_length(pg_temp.arr(b->'lotValues')) = 0 AND b->>'id' IS NOT NULL
    UNION ALL
    -- багатолотові: по одному рядку на lotValues
    SELECT (b->>'id') || '/' || coalesce(lv->>'relatedLot', ord::text), b->>'id', t.id, lv->>'relatedLot',
           pg_temp.edr(b->'tenderers'->0->'identifier'->>'id'),
           pg_temp.num(lv->'value'->'amount'), coalesce(lv->>'status', b->>'status'), pg_temp.ts(coalesce(lv->>'date', b->>'date')),
           pg_temp.num(b->'documents_count')::int
    FROM raw.tenders t, jsonb_array_elements(pg_temp.arr(t.data->'bids')) b,
         jsonb_array_elements(pg_temp.arr(b->'lotValues')) WITH ORDINALITY AS e(lv, ord)
    WHERE b->>'id' IS NOT NULL
) x
ORDER BY row_id;

-- ---------- рішення про визначення переможця ----------
INSERT INTO core.awards (id, tender_id, bid_id, lot_id, supplier_edrpou, amount, status, date)
SELECT DISTINCT ON (a->>'id')
       a->>'id', t.id, a->>'bid_id', a->>'lotID',
       pg_temp.edr(a->'suppliers'->0->'identifier'->>'id'),
       pg_temp.num(a->'value'->'amount'), a->>'status', pg_temp.ts(a->>'date')
FROM raw.tenders t, jsonb_array_elements(pg_temp.arr(t.data->'awards')) a
WHERE a->>'id' IS NOT NULL
ORDER BY a->>'id', t.date_modified DESC;

-- ---------- договори (contracting API; початкова сума — з картки тендера) ----------
CREATE TEMP TABLE contract_initial ON COMMIT DROP AS
SELECT DISTINCT ON (c->>'id') c->>'id' AS id, t.id AS tender_id, pg_temp.num(c->'value'->'amount') AS amount_initial,
       c->>'awardID' AS award_id, c->>'contractID' AS contract_code, c->>'contractNumber' AS contract_number,
       pg_temp.ts(c->>'dateSigned') AS date_signed, c->>'status' AS status
FROM raw.tenders t, jsonb_array_elements(pg_temp.arr(t.data->'contracts')) c
WHERE c->>'id' IS NOT NULL
ORDER BY c->>'id', t.date_modified DESC;

INSERT INTO core.contracts (id, tender_id, award_id, supplier_edrpou, contract_number, contract_code, amount, amount_initial,
                            status, date_signed, period_start, period_end)
SELECT ci.id,
       ci.tender_id,
       coalesce(rc.data->>'awardID', ci.award_id),
       coalesce(pg_temp.edr(rc.data->'suppliers'->0->'identifier'->>'id'),
                (SELECT a.supplier_edrpou FROM core.awards a WHERE a.id = ci.award_id)),
       coalesce(rc.data->>'contractNumber', ci.contract_number),
       coalesce(rc.data->>'contractID', ci.contract_code),
       coalesce(pg_temp.num(rc.data->'value'->'amount'), ci.amount_initial),
       ci.amount_initial,
       coalesce(rc.data->>'status', ci.status),
       coalesce(pg_temp.ts(rc.data->>'dateSigned'), ci.date_signed),
       pg_temp.ts(rc.data->'period'->>'startDate'),
       pg_temp.ts(rc.data->'period'->>'endDate')
FROM contract_initial ci
LEFT JOIN raw.contracts rc ON rc.id = ci.id;

-- постачальник договору, якого немає серед учасників (теоретично можливо) — щоб не зламати FK
INSERT INTO core.suppliers (edrpou)
SELECT DISTINCT supplier_edrpou FROM core.contracts c
WHERE supplier_edrpou IS NOT NULL AND NOT EXISTS (SELECT 1 FROM core.suppliers s WHERE s.edrpou = c.supplier_edrpou);

-- ---------- зміни до договорів ----------
INSERT INTO core.contract_changes (id, contract_id, date_signed, rationale_types, rationale, status)
SELECT DISTINCT ON (ch->>'id')
       ch->>'id', rc.id, pg_temp.ts(coalesce(ch->>'dateSigned', ch->>'date')),
       pg_temp.text_array(ch->'rationaleTypes'), ch->>'rationale', ch->>'status'
FROM raw.contracts rc
JOIN core.contracts c ON c.id = rc.id,
     jsonb_array_elements(pg_temp.arr(rc.data->'changes')) ch
WHERE ch->>'id' IS NOT NULL
ORDER BY ch->>'id';

COMMIT;

ANALYZE core.buyers, core.suppliers, core.tenders, core.tender_items, core.bids, core.awards, core.contracts, core.contract_changes;

\echo 'Нормалізація завершена:'
SELECT 'buyers' AS t, count(*) FROM core.buyers UNION ALL
SELECT 'suppliers', count(*) FROM core.suppliers UNION ALL
SELECT 'tenders', count(*) FROM core.tenders UNION ALL
SELECT 'tender_items', count(*) FROM core.tender_items UNION ALL
SELECT 'bids', count(*) FROM core.bids UNION ALL
SELECT 'awards', count(*) FROM core.awards UNION ALL
SELECT 'contracts', count(*) FROM core.contracts UNION ALL
SELECT 'contract_changes', count(*) FROM core.contract_changes;
