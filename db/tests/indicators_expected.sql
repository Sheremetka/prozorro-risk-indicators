-- Очікувані результати для фікстур (db/tests/indicators_fixtures.py).
-- expected = NULL означає «індикатор до тендера незастосовний» (рядка бути не повинно).
\set ON_ERROR_STOP on
CREATE TEMP TABLE expected (tender_id text, code text, triggered boolean);
INSERT INTO expected VALUES
('t_single', 'SINGLE_BID', true),        ('t_comp', 'SINGLE_BID', false),     ('t_ok', 'SINGLE_BID', false),
('t_lots', 'SINGLE_BID', true),
('t_single', 'LOW_DISCOUNT', true),      ('t_comp', 'LOW_DISCOUNT', false),   ('t_lots', 'LOW_DISCOUNT', true),
('t_single', 'ALL_REJECTED_BUT_WINNER', NULL), ('t_comp', 'ALL_REJECTED_BUT_WINNER', true), ('t_ok', 'ALL_REJECTED_BUT_WINNER', false),
('t_comp', 'CHEAPER_REJECTED', true),    ('t_ok', 'CHEAPER_REJECTED', false), ('t_single', 'CHEAPER_REJECTED', NULL),
('t_comp', 'MULTIPLE_REJECTED', true),   ('t_ok', 'MULTIPLE_REJECTED', NULL),
('t_single', 'FREQUENT_WINNER', true),   ('t_f0', 'FREQUENT_WINNER', true),   ('t_other', 'FREQUENT_WINNER', false),
('t_comp', 'CONTRACT_INCREASE', true),   ('t_ok', 'CONTRACT_INCREASE', false),
('t_comp', 'FREQUENT_PRICE_CHANGES', true), ('t_ok', 'FREQUENT_PRICE_CHANGES', false),
('t_single', 'WINNER_NO_DOCS', true),    ('t_comp', 'WINNER_NO_DOCS', false), ('t_f0', 'WINNER_NO_DOCS', NULL),
('t_comp', 'LATE_CONTRACT', true),       ('t_ok', 'LATE_CONTRACT', false),
('t_pq_short', 'SHORT_PERIOD', true),    ('t_pq20', 'SHORT_PERIOD', false),   ('t_single', 'SHORT_PERIOD', NULL);

SELECT e.tender_id, e.code, e.triggered AS expected, r.triggered AS actual,
       CASE WHEN e.triggered IS NOT DISTINCT FROM r.triggered THEN 'OK' ELSE 'FAIL' END AS result,
       r.details->>'explanation' AS explanation
FROM expected e
LEFT JOIN analytics.indicator_results r ON r.tender_id = e.tender_id AND r.indicator_code = e.code
ORDER BY result, e.code, e.tender_id;

DO $$
DECLARE n int;
BEGIN
    SELECT count(*) INTO n FROM expected e
    LEFT JOIN analytics.indicator_results r ON r.tender_id = e.tender_id AND r.indicator_code = e.code
    WHERE e.triggered IS DISTINCT FROM r.triggered;
    IF n > 0 THEN RAISE EXCEPTION 'Тести індикаторів: % перевірок не пройшли', n; END IF;
    RAISE NOTICE 'Тести індикаторів: усі перевірки пройшли';
END $$;
