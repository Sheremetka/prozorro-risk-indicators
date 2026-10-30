-- Перевірка композитного скору на фікстурах
\set ON_ERROR_STOP on
SELECT tender_id, score, score_simple, n_triggered, n_applicable, risk_level FROM analytics.risk_scores
WHERE tender_id IN ('t_single', 't_comp', 't_ok', 't_other') ORDER BY score DESC;
DO $$
DECLARE s_single numeric; s_comp numeric; s_ok numeric; s_other numeric; w_single numeric;
BEGIN
    SELECT score INTO s_single FROM analytics.risk_scores WHERE tender_id = 't_single';
    SELECT score INTO s_comp   FROM analytics.risk_scores WHERE tender_id = 't_comp';
    SELECT score INTO s_ok     FROM analytics.risk_scores WHERE tender_id = 't_ok';
    SELECT score INTO s_other  FROM analytics.risk_scores WHERE tender_id = 't_other';
    -- t_single: застосовні SINGLE_BID .3✓, LOW_DISCOUNT .2✓, FREQUENT_WINNER .3✓ (WINNER_NO_DOCS вага 0) → 100
    IF s_single <> 100 THEN RAISE EXCEPTION 'score t_single = %, очікувалось 100', s_single; END IF;
    -- t_ok: нічого не спрацювало, крім FREQUENT_WINNER → низький; t_other: нічого → 0
    IF s_other <> 0 THEN RAISE EXCEPTION 'score t_other = %, очікувалось 0', s_other; END IF;
    IF NOT (s_comp > s_ok AND s_ok > s_other) THEN RAISE EXCEPTION 'порядок скорів порушено: comp=%, ok=%, other=%', s_comp, s_ok, s_other; END IF;
    IF EXISTS (SELECT 1 FROM analytics.risk_scores WHERE score < 0 OR score > 100 OR risk_level IS NULL) THEN
        RAISE EXCEPTION 'скор поза межами 0–100 або без рівня'; END IF;
    RAISE NOTICE 'Тести скору: усі перевірки пройшли';
END $$;
