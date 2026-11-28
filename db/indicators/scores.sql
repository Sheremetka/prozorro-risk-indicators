-- ANU-14: композитний ризик-скор тендера → analytics.risk_scores
--
-- Зважений скор (основний):   score        = 100 · Σ wᵢ·xᵢ / Σ wᵢ   (за індикаторами, застосовними до тендера)
-- Простий скор (для порівняння): score_simple = 100 · Σ xᵢ / nᵢ
-- xᵢ ∈ {0,1} — спрацювання; wᵢ — analytics.indicators.weight (умовні ваги ДАСУ).
-- Нормування на застосовні індикатори робить скори порівнюваними між процедурами з різним
-- набором застосовних перевірок (напр., тендер без договору не «виграє» від того, що в нього не можна
-- перевірити договір). Індикатори з вагою 0 (WINNER_NO_DOCS) у скор не входять.
-- Рівень ризику: high — верхні 10% за скором, medium — наступні 20%, low — решта
-- (для тендерів з ≥ 3 застосовними індикаторами; з меншою кількістю — low, бо оцінка ненадійна).
-- Залежить від analytics.indicator_results (запускати після indicators.sql). Ідемпотентно.
\set ON_ERROR_STOP on
\timing on
BEGIN;

DELETE FROM analytics.risk_scores;

INSERT INTO analytics.risk_scores (tender_id, score, score_simple, n_triggered, n_applicable, components)
SELECT tender_id,
       round(100 * coalesce(sum(weight) FILTER (WHERE triggered), 0) / max(w_total), 3) AS score,
       round(100.0 * count(*) FILTER (WHERE triggered) / count(*), 3)       AS score_simple,
       count(*) FILTER (WHERE triggered),
       count(*),
       jsonb_object_agg(indicator_code, jsonb_build_object(
           'triggered', triggered, 'weight', weight,
           'contribution', CASE WHEN triggered THEN round(100 * weight / w_total, 2) ELSE 0 END))
FROM (SELECT r.tender_id, r.indicator_code, r.triggered, i.weight,
             sum(i.weight) OVER (PARTITION BY r.tender_id) AS w_total
      FROM analytics.indicator_results r
      JOIN analytics.indicators i ON i.code = r.indicator_code AND i.weight > 0) x
GROUP BY tender_id;

WITH ranked AS (
    -- Рівні ризику — у межах свого регіону (ANU-21): топ-10% Київщини і топ-10% Львівщини
    SELECT s.tender_id, percent_rank() OVER (PARTITION BY t.region ORDER BY s.score DESC) AS pr
    FROM analytics.risk_scores s JOIN core.tenders t ON t.id = s.tender_id
    WHERE s.n_applicable >= 3
)
UPDATE analytics.risk_scores s
SET risk_level = CASE WHEN r.pr < 0.10 THEN 'high' WHEN r.pr < 0.30 THEN 'medium' ELSE 'low' END
FROM ranked r WHERE r.tender_id = s.tender_id;
UPDATE analytics.risk_scores SET risk_level = 'low' WHERE risk_level IS NULL;

COMMIT;
ANALYZE analytics.risk_scores;

\echo 'Скори пораховано:'
SELECT risk_level, count(*) AS tenders, min(score) AS min_score, round(avg(score), 1) AS avg_score, max(score) AS max_score
FROM analytics.risk_scores GROUP BY 1 ORDER BY min(score) DESC;
