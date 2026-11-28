-- ANU-13: ризик-індикатори → analytics.indicator_results
--
-- Для кожного індикатора записується рядок для КОЖНОГО тендера, до якого він застосовний
-- (triggered = true/false). Тендери, до яких індикатор незастосовний, рядка не мають —
-- так можна порахувати і частоту спрацювань, і знаменник.
-- details.explanation — людський текст пояснення для картки тендера (ANU-16).
--
-- Методологічна основа: автоматичні індикатори ризиків ДАСУ / Prozorro (RISK-*) та
-- бібліотека Red Flags Open Contracting Partnership (Cardinal, R0xx). Див. docs/indicators.md.
-- Залежить від core.* (ANU-11); запускати після нормалізації. Ідемпотентно.
\set ON_ERROR_STOP on
\timing on

CREATE OR REPLACE FUNCTION pg_temp.num(j jsonb) RETURNS numeric LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN jsonb_typeof(j) = 'number' THEN j::text::numeric
                WHEN jsonb_typeof(j) = 'string' AND (j #>> '{}') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (j #>> '{}')::numeric END
$$;
CREATE OR REPLACE FUNCTION pg_temp.arr(j jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN jsonb_typeof(j) = 'array' THEN j ELSE '[]'::jsonb END
$$;
CREATE OR REPLACE FUNCTION pg_temp.money(n numeric) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT replace(to_char(round(n), 'FM999G999G999G990'), ',', ' ') || ' грн'
$$;

BEGIN;

-- ===================== Довідник індикаторів =====================
INSERT INTO analytics.indicators (code, name, description, source, weight, level, params) VALUES
('SINGLE_BID', 'Один учасник',
 'У конкурентній процедурі на лот з переможцем подано лише одну пропозицію — конкуренції фактично не було.',
 'OCP R018 «Single bid received»; DOZORRO', 0.3, 'lot', '{}'),
('LOW_DISCOUNT', 'Мала знижка від очікуваної вартості',
 'Ціна переможця нижча за очікувану вартість менш ніж на 1%: ознака завищеної очікуваної вартості або відсутності цінової конкуренції.',
 'DOZORRO «низька економія»; OCP R058 (обернений)', 0.2, 'lot', '{"max_discount": 0.01}'),
('SHORT_PERIOD', 'Короткий строк подання пропозицій',
 'Строк подання пропозицій коротший за 10-й перцентиль серед закупівель того самого типу процедури.',
 'OCP R003 «Short submission period»', 0.2, 'tender', '{"percentile": 0.10, "min_group": 30}'),
('ALL_REJECTED_BUT_WINNER', 'Відхилено всіх, крім переможця',
 'Пропозиції всіх учасників, крім переможця, відхилено.',
 'ДАСУ RISK-2-4 / RISK-2-4-1; OCP R035', 0.5, 'lot', '{"min_bidders": 2}'),
('CHEAPER_REJECTED', 'Відхилено дешевшу пропозицію',
 'Відхилено пропозицію з нижчою ціною, ніж у переможця.',
 'ДАСУ RISK-2-9; OCP R036 «Lowest bid disqualified»', 0.4, 'lot', '{"min_gap": 0.001}'),
('MULTIPLE_REJECTED', 'Відхилено дві й більше пропозицій',
 'У закупівлі відхилено щонайменше дві пропозиції.',
 'ДАСУ RISK-2-19 / RISK-2-19-1 / RISK-2-10', 0.3, 'lot', '{"min_rejected": 2, "min_bidders": 3}'),
('FREQUENT_WINNER', 'Постійний переможець у замовника',
 'Переможець виграв у цього замовника більш ніж 4 закупівлі протягом календарного року.',
 'ДАСУ RISK-2-15 / RISK-2-15-1', 0.3, 'buyer-supplier', '{"max_wins_per_year": 4}'),
('CONTRACT_INCREASE', 'Зростання суми договору',
 'Сума договору після додаткових угод перевищує суму на момент підписання більш ніж на 10%.',
 'DOZORRO; OCP (contract amendments)', 0.5, 'contract', '{"min_increase": 0.10}'),
('FREQUENT_PRICE_CHANGES', 'Часті зміни ціни за одиницю',
 'Ціну за одиницю товару змінювали двічі й більше протягом 90 днів.',
 'ДАСУ RISK-2-14', 0.3, 'contract', '{"window_days": 90, "min_changes": 2}'),
('WINNER_NO_DOCS', 'Переможець без документів',
 'Пропозиція переможця не містить жодного завантаженого документа (лише електронна форма). Не входить у композитний скор (вага 0): у відкритих даних е-форма і підпис теж рахуються як файли.',
 'ДАСУ RISK-2-3', 0, 'lot', '{}'),
('LATE_CONTRACT', 'Пізнє підписання договору',
 'Договір підписано пізніше ніж через 20 днів після рішення про визначення переможця.',
 'ДАСУ RISK-1-16', 0.5, 'contract', '{"max_days": 20}')
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, source = EXCLUDED.source,
    weight = EXCLUDED.weight, level = EXCLUDED.level, params = EXCLUDED.params;

DELETE FROM analytics.indicator_results;

-- ===================== Допоміжні вибірки =====================
-- Конкурентні процедури (без звітів, переговорних і відбору в рамкових угодах)
CREATE TEMP TABLE t_scope ON COMMIT DROP AS
SELECT id, procurement_method_type AS ptype, status, expected_value, currency, buyer_edrpou,
       tender_period_start, tender_period_end, region
FROM core.tenders
WHERE procurement_method_type IN ('aboveThreshold', 'aboveThresholdUA', 'aboveThresholdEU', 'belowThreshold',
                                  'priceQuotation', 'requestForProposal', 'esco', 'competitiveDialogueUA',
                                  'competitiveDialogueEU', 'closeFrameworkAgreementUA', 'simple.defense');
CREATE INDEX ON t_scope (id);

-- Очікувана вартість лота (для тендерів без лотів — лот '' з вартістю тендера)
CREATE TEMP TABLE lot_val ON COMMIT DROP AS
SELECT r.id AS tender_id, l->>'id' AS lot, pg_temp.num(l->'value'->'amount') AS expected
FROM raw.tenders r JOIN t_scope s ON s.id = r.id, jsonb_array_elements(pg_temp.arr(r.data->'lots')) l
WHERE l->>'id' IS NOT NULL
UNION ALL
SELECT s.id, '', s.expected_value FROM t_scope s JOIN core.tenders t ON t.id = s.id WHERE coalesce(t.lots_count, 0) = 0;
CREATE INDEX ON lot_val (tender_id, lot);

-- Переможець лота: останнє активне рішення
CREATE TEMP TABLE winners ON COMMIT DROP AS
SELECT DISTINCT ON (a.tender_id, coalesce(a.lot_id, ''))
       a.tender_id, coalesce(a.lot_id, '') AS lot, a.id AS award_id, a.bid_id, a.supplier_edrpou, a.amount, a.date
FROM core.awards a JOIN t_scope s ON s.id = a.tender_id
WHERE a.status = 'active'
ORDER BY a.tender_id, coalesce(a.lot_id, ''), a.date DESC NULLS LAST;
CREATE INDEX ON winners (tender_id, lot);

-- Кількість учасників на лот (без видалених і чернеток; прихований учасник рахується за id пропозиції)
CREATE TEMP TABLE bidders ON COMMIT DROP AS
SELECT b.tender_id, coalesce(b.lot_id, '') AS lot, count(DISTINCT coalesce(b.supplier_edrpou, b.bid_id)) AS n
FROM core.bids b JOIN t_scope s ON s.id = b.tender_id
WHERE coalesce(b.status, '') NOT IN ('deleted', 'draft')
GROUP BY 1, 2;
CREATE INDEX ON bidders (tender_id, lot);

-- Відхилені пропозиції (рішення зі статусом unsuccessful)
CREATE TEMP TABLE rejected ON COMMIT DROP AS
SELECT a.tender_id, coalesce(a.lot_id, '') AS lot, a.supplier_edrpou, a.amount
FROM core.awards a JOIN t_scope s ON s.id = a.tender_id
WHERE a.status = 'unsuccessful';
CREATE INDEX ON rejected (tender_id, lot);

-- Лоти з переможцем + кількість учасників
CREATE TEMP TABLE won_lots ON COMMIT DROP AS
SELECT w.*, coalesce(b.n, 0) AS bidders, s.ptype, s.currency, lv.expected
FROM winners w
JOIN t_scope s ON s.id = w.tender_id
LEFT JOIN bidders b ON b.tender_id = w.tender_id AND b.lot = w.lot
LEFT JOIN lot_val lv ON lv.tender_id = w.tender_id AND lv.lot = w.lot;

-- ===================== 1. SINGLE_BID =====================
INSERT INTO analytics.indicator_results (tender_id, indicator_code, triggered, value, details)
SELECT tender_id, 'SINGLE_BID', bool_or(bidders = 1), min(bidders),
       jsonb_build_object('lots_with_winner', count(*), 'single_bid_lots', count(*) FILTER (WHERE bidders = 1),
           'explanation', CASE WHEN bool_or(bidders = 1)
               THEN CASE WHEN count(*) = 1 THEN 'Подано лише одну пропозицію — конкуренції не було.'
                         ELSE format('Лише один учасник у %s з %s лотів з переможцем.', count(*) FILTER (WHERE bidders = 1), count(*)) END
               ELSE format('Конкуренція є: щонайменше %s учасники.', min(bidders)) END)
FROM won_lots
WHERE bidders >= 1
GROUP BY tender_id;

-- ===================== 2. LOW_DISCOUNT =====================
INSERT INTO analytics.indicator_results (tender_id, indicator_code, triggered, value, details)
SELECT tender_id, 'LOW_DISCOUNT', bool_or(discount < 0.01), round(min(discount) * 100, 2),
       jsonb_build_object('min_discount_pct', round(min(discount) * 100, 2),
           'explanation', CASE WHEN bool_or(discount < 0.01)
               THEN format('Ціна переможця нижча за очікувану вартість лише на %s%% (поріг — 1%%).', round(min(discount) * 100, 2))
               ELSE format('Знижка від очікуваної вартості — %s%%.', round(min(discount) * 100, 1)) END)
FROM (SELECT tender_id, 1 - amount / expected AS discount
      FROM won_lots
      WHERE currency = 'UAH' AND expected > 0 AND amount > 0 AND amount <= 10 * expected) x
GROUP BY tender_id;

-- ===================== 3. SHORT_PERIOD =====================
CREATE TEMP TABLE periods ON COMMIT DROP AS
SELECT id AS tender_id, region, ptype, extract(epoch FROM tender_period_end - tender_period_start) / 86400.0 AS days
FROM t_scope
WHERE tender_period_start IS NOT NULL AND tender_period_end > tender_period_start AND status <> 'cancelled';

CREATE TEMP TABLE period_thr ON COMMIT DROP AS
-- Поріг рахуємо окремо для кожного регіону (ANU-21), щоб регіони не впливали на пороги одне одного
SELECT region, ptype, percentile_cont(0.10) WITHIN GROUP (ORDER BY days) AS p10, count(*) AS n
FROM periods GROUP BY region, ptype HAVING count(*) >= 30;

INSERT INTO analytics.indicator_results (tender_id, indicator_code, triggered, value, details)
SELECT p.tender_id, 'SHORT_PERIOD', p.days < t.p10, round(p.days::numeric, 2),
       jsonb_build_object('days', round(p.days::numeric, 2), 'threshold_days', round(t.p10::numeric, 2), 'procedure', p.ptype,
           'explanation', CASE WHEN p.days < t.p10
               THEN format('Строк подання — %s дн., коротше, ніж у 90%% закупівель цього типу (%s дн.).', round(p.days::numeric, 1), round(t.p10::numeric, 1))
               ELSE format('Строк подання — %s дн.', round(p.days::numeric, 1)) END)
FROM periods p JOIN period_thr t ON t.ptype = p.ptype AND t.region IS NOT DISTINCT FROM p.region;

-- ===================== 4. ALL_REJECTED_BUT_WINNER =====================
INSERT INTO analytics.indicator_results (tender_id, indicator_code, triggered, value, details)
SELECT tender_id, 'ALL_REJECTED_BUT_WINNER', bool_or(hit), max(rej),
       jsonb_build_object('explanation', CASE WHEN bool_or(hit)
           THEN format('Відхилено всіх інших учасників (%s), переміг єдиний, що лишився.', max(rej) FILTER (WHERE hit))
           ELSE 'Не всіх конкурентів переможця відхилено.' END)
FROM (SELECT w.tender_id, w.lot, w.bidders,
             count(DISTINCT r.supplier_edrpou) FILTER (WHERE r.supplier_edrpou IS DISTINCT FROM w.supplier_edrpou) AS rej,
             count(DISTINCT r.supplier_edrpou) FILTER (WHERE r.supplier_edrpou IS DISTINCT FROM w.supplier_edrpou) >= w.bidders - 1 AS hit
      FROM won_lots w LEFT JOIN rejected r ON r.tender_id = w.tender_id AND r.lot = w.lot
      WHERE w.bidders >= 2
      GROUP BY w.tender_id, w.lot, w.bidders) x
GROUP BY tender_id;

-- ===================== 5. CHEAPER_REJECTED =====================
INSERT INTO analytics.indicator_results (tender_id, indicator_code, triggered, value, details)
SELECT tender_id, 'CHEAPER_REJECTED', coalesce(bool_or(gap > 0.001), false), round(coalesce(max(gap), 0) * 100, 2),
       jsonb_build_object('explanation', CASE WHEN coalesce(bool_or(gap > 0.001), false)
           THEN format('Відхилено пропозицію, дешевшу за переможця на %s%% (%s).', round(max(gap) * 100, 1), pg_temp.money(max(saving)))
           ELSE 'Дешевших за переможця пропозицій не відхиляли.' END)
FROM (SELECT w.tender_id, (w.amount - r.amount) / w.amount AS gap, w.amount - r.amount AS saving
      FROM won_lots w LEFT JOIN rejected r ON r.tender_id = w.tender_id AND r.lot = w.lot AND r.amount > 0
      WHERE w.bidders >= 2 AND w.amount > 0 AND w.currency = 'UAH') x
GROUP BY tender_id;

-- ===================== 6. MULTIPLE_REJECTED =====================
INSERT INTO analytics.indicator_results (tender_id, indicator_code, triggered, value, details)
SELECT tender_id, 'MULTIPLE_REJECTED', bool_or(rej >= 2), max(rej),
       jsonb_build_object('explanation', CASE WHEN bool_or(rej >= 2)
           THEN format('Відхилено пропозицій: %s з %s.', max(rej), max(bidders))
           ELSE format('Відхилено пропозицій: %s.', max(rej)) END)
FROM (SELECT w.tender_id, w.lot, w.bidders, count(DISTINCT coalesce(r.supplier_edrpou, r.amount::text)) FILTER (WHERE r.tender_id IS NOT NULL) AS rej
      FROM won_lots w LEFT JOIN rejected r ON r.tender_id = w.tender_id AND r.lot = w.lot
      WHERE w.bidders >= 3
      GROUP BY w.tender_id, w.lot, w.bidders) x
GROUP BY tender_id;

-- ===================== 7. FREQUENT_WINNER =====================
CREATE TEMP TABLE wins_by_pair ON COMMIT DROP AS
SELECT s.buyer_edrpou, w.supplier_edrpou, extract(year FROM w.date)::int AS yr, count(DISTINCT w.tender_id) AS wins
FROM winners w JOIN t_scope s ON s.id = w.tender_id
WHERE s.buyer_edrpou IS NOT NULL AND w.supplier_edrpou IS NOT NULL AND w.date IS NOT NULL
GROUP BY 1, 2, 3;
CREATE INDEX ON wins_by_pair (buyer_edrpou, supplier_edrpou, yr);

INSERT INTO analytics.indicator_results (tender_id, indicator_code, triggered, value, details)
SELECT w.tender_id, 'FREQUENT_WINNER', max(p.wins) > 4, max(p.wins),
       jsonb_build_object('wins_same_buyer_year', max(p.wins),
           'explanation', CASE WHEN max(p.wins) > 4
               THEN format('Переможець виграв у цього замовника закупівель за %s рік: %s (поріг — 4).', max(p.yr), max(p.wins))
               ELSE format('Перемог цього учасника в замовника за рік: %s.', max(p.wins)) END)
FROM winners w JOIN t_scope s ON s.id = w.tender_id
JOIN wins_by_pair p ON p.buyer_edrpou = s.buyer_edrpou AND p.supplier_edrpou = w.supplier_edrpou AND p.yr = extract(year FROM w.date)::int
GROUP BY w.tender_id;

-- ===================== 8. CONTRACT_INCREASE =====================
INSERT INTO analytics.indicator_results (tender_id, indicator_code, triggered, value, details)
SELECT c.tender_id, 'CONTRACT_INCREASE', bool_or(c.amount > c.amount_initial * 1.10),
       round(max(c.amount / c.amount_initial - 1) * 100, 2),
       jsonb_build_object('explanation', CASE WHEN bool_or(c.amount > c.amount_initial * 1.10)
           THEN format('Сума договору зросла на %s%% після підписання: з %s до %s.',
                       round(max(c.amount / c.amount_initial - 1) * 100, 1),
                       pg_temp.money((array_agg(c.amount_initial ORDER BY c.amount / c.amount_initial DESC))[1]),
                       pg_temp.money((array_agg(c.amount ORDER BY c.amount / c.amount_initial DESC))[1]))
           ELSE 'Сума договору не зросла більш ніж на 10%.' END)
FROM core.contracts c JOIN t_scope s ON s.id = c.tender_id
WHERE c.amount_initial > 0 AND c.amount IS NOT NULL AND c.status IN ('active', 'terminated') AND c.date_signed IS NOT NULL
GROUP BY c.tender_id;

-- ===================== 9. FREQUENT_PRICE_CHANGES =====================
CREATE TEMP TABLE price_changes ON COMMIT DROP AS
SELECT ch.contract_id, ch.date_signed
FROM core.contract_changes ch
WHERE ch.status = 'active' AND ch.date_signed IS NOT NULL
  AND ch.rationale_types && ARRAY['itemPriceVariation', 'itemPriceChange'];
CREATE INDEX ON price_changes (contract_id, date_signed);

INSERT INTO analytics.indicator_results (tender_id, indicator_code, triggered, value, details)
SELECT c.tender_id, 'FREQUENT_PRICE_CHANGES', bool_or(x.hit), max(x.n),
       jsonb_build_object('explanation', CASE WHEN bool_or(x.hit)
           THEN format('Змін ціни за одиницю: %s, щонайменше дві — протягом 90 днів.', max(x.n))
           ELSE format('Змін ціни за одиницю: %s.', max(x.n)) END)
FROM core.contracts c JOIN t_scope s ON s.id = c.tender_id
CROSS JOIN LATERAL (
    SELECT count(*) AS n,
           EXISTS (SELECT 1 FROM price_changes a JOIN price_changes b
                     ON b.contract_id = a.contract_id AND b.date_signed > a.date_signed
                    AND b.date_signed <= a.date_signed + interval '90 days'
                   WHERE a.contract_id = c.id) AS hit
    FROM price_changes pc WHERE pc.contract_id = c.id) x
WHERE c.status IN ('active', 'terminated') AND c.date_signed IS NOT NULL
GROUP BY c.tender_id;

-- ===================== 10. WINNER_NO_DOCS =====================
INSERT INTO analytics.indicator_results (tender_id, indicator_code, triggered, value, details)
SELECT w.tender_id, 'WINNER_NO_DOCS', bool_or(d.docs = 0), min(d.docs),
       jsonb_build_object('explanation', CASE WHEN bool_or(d.docs = 0)
           THEN 'Переможець не завантажив жодного документа — лише електронну форму пропозиції.'
           ELSE format('Переможець завантажив документів: %s.', min(d.docs)) END)
FROM won_lots w
JOIN LATERAL (SELECT max(b.documents_count) AS docs FROM core.bids b WHERE b.bid_id = w.bid_id) d ON d.docs IS NOT NULL
WHERE w.ptype IN ('aboveThreshold', 'aboveThresholdUA', 'aboveThresholdEU', 'competitiveDialogueUA', 'competitiveDialogueEU', 'esco')
GROUP BY w.tender_id;

-- ===================== 11. LATE_CONTRACT =====================
INSERT INTO analytics.indicator_results (tender_id, indicator_code, triggered, value, details)
SELECT c.tender_id, 'LATE_CONTRACT', bool_or(d > 20), round(max(d), 1),
       jsonb_build_object('explanation', CASE WHEN bool_or(d > 20)
           THEN format('Договір підписано через %s дн. після визначення переможця (поріг — 20).', round(max(d)))
           ELSE format('Договір підписано через %s дн. після визначення переможця.', round(max(d))) END)
FROM (SELECT c.tender_id, extract(epoch FROM c.date_signed - a.date) / 86400.0 AS d
      FROM core.contracts c JOIN t_scope s ON s.id = c.tender_id JOIN core.awards a ON a.id = c.award_id
      WHERE c.status IN ('active', 'terminated') AND c.date_signed IS NOT NULL AND a.date IS NOT NULL
        AND c.date_signed >= a.date) c
GROUP BY c.tender_id;

COMMIT;
ANALYZE analytics.indicator_results;

\echo 'Індикатори пораховано:'
SELECT i.code, i.name, count(r.*) AS applicable, count(r.*) FILTER (WHERE r.triggered) AS triggered,
       round(100.0 * count(r.*) FILTER (WHERE r.triggered) / nullif(count(r.*), 0), 1) AS triggered_pct
FROM analytics.indicators i LEFT JOIN analytics.indicator_results r ON r.indicator_code = i.code
GROUP BY i.code, i.name ORDER BY i.code;
