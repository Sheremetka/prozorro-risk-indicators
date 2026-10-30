-- ANU-14: розподіл композитного скору і порівняння «проста сума vs зважена» на мітках ДАСУ
\pset footer off

\echo '== 1. Рівні ризику'
SELECT risk_level, count(*) AS tenders, min(score) AS min_score, round(avg(score), 1) AS avg_score,
       round(avg(n_triggered), 2) AS avg_triggered
FROM analytics.risk_scores GROUP BY 1 ORDER BY min(score) DESC;

\echo '== 2. Розподіл зваженого скору (децилі)'
SELECT p AS percentile, round(percentile_cont(p) WITHIN GROUP (ORDER BY score)::numeric, 1) AS score
FROM analytics.risk_scores, unnest(ARRAY[0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 0.99]) AS p GROUP BY p ORDER BY p;

\echo '== 3. AUC на тендерах з міткою ДАСУ (0,5 — випадкове вгадування; 1 — ідеально)'
WITH lab AS (
    SELECT s.score, s.score_simple, l.violation FROM analytics.risk_scores s JOIN analytics.tender_labels l USING (tender_id)
), auc AS (
    SELECT 'зважений (ваги ДАСУ)' AS variant, score AS v, violation FROM lab
    UNION ALL SELECT 'простий (частка спрацювань)', score_simple, violation FROM lab
), ranked AS (
    SELECT variant, violation,
           rank() OVER (PARTITION BY variant ORDER BY v) + (count(*) OVER (PARTITION BY variant, v) - 1) / 2.0 AS r
    FROM auc
)
SELECT variant,
       count(*) FILTER (WHERE violation) AS n_violation, count(*) FILTER (WHERE NOT violation) AS n_clean,
       round(((sum(r) FILTER (WHERE violation)) - count(*) FILTER (WHERE violation) * (count(*) FILTER (WHERE violation) + 1) / 2.0)
             / (count(*) FILTER (WHERE violation) * count(*) FILTER (WHERE NOT violation)), 3) AS auc
FROM ranked GROUP BY variant;

\echo '== 4. Частка порушень за рівнем ризику (тендери з міткою)'
SELECT s.risk_level, count(*) AS labeled, count(*) FILTER (WHERE l.violation) AS violation,
       round(100.0 * count(*) FILTER (WHERE l.violation) / count(*), 1) AS violation_pct
FROM analytics.risk_scores s JOIN analytics.tender_labels l USING (tender_id)
GROUP BY 1 ORDER BY 1;

\echo '== 5. Топ-10 найризиковіших тендерів (за найбільшою очікуваною вартістю серед high)'
SELECT t.tender_code, round(s.score) AS score, s.n_triggered, round(t.expected_value) AS expected_value,
       left(b.name, 50) AS buyer
FROM analytics.risk_scores s JOIN core.tenders t ON t.id = s.tender_id LEFT JOIN core.buyers b ON b.edrpou = t.buyer_edrpou
WHERE s.risk_level = 'high' ORDER BY s.score DESC, t.expected_value DESC NULLS LAST LIMIT 10;
