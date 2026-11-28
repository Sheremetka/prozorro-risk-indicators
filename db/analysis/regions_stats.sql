-- ANU-21: порівняння регіонів вибірки — обсяги, мітки ДАСУ, рівні ризику, частота індикаторів
\pset footer off

\echo '== Обсяги за регіонами =='
SELECT t.region,
       count(*)                                                AS tenders,
       count(*) FILTER (WHERE extract(year FROM t.date_published) = 2024) AS y2024,
       count(*) FILTER (WHERE extract(year FROM t.date_published) = 2025) AS y2025,
       count(l.tender_id)                                      AS labeled,
       count(*) FILTER (WHERE l.violation)                     AS violation,
       round(100.0 * count(*) FILTER (WHERE l.violation) / nullif(count(l.tender_id), 0), 1) AS violation_pct
FROM core.tenders t
LEFT JOIN analytics.tender_labels l ON l.tender_id = t.id
GROUP BY 1 ORDER BY 2 DESC;

\echo '== Рівні ризику за регіонами =='
SELECT t.region, s.risk_level, count(*) AS tenders, round(avg(s.score), 1) AS avg_score
FROM analytics.risk_scores s JOIN core.tenders t ON t.id = s.tender_id
GROUP BY 1, 2 ORDER BY 1, 2;

\echo '== Частота спрацювань індикаторів, % =='
SELECT r.indicator_code,
       round(100.0 * count(*) FILTER (WHERE r.triggered AND t.region = 'Київська область')
             / nullif(count(*) FILTER (WHERE t.region = 'Київська область'), 0), 1) AS kyiv_pct,
       round(100.0 * count(*) FILTER (WHERE r.triggered AND t.region = 'Львівська область')
             / nullif(count(*) FILTER (WHERE t.region = 'Львівська область'), 0), 1) AS lviv_pct
FROM analytics.indicator_results r JOIN core.tenders t ON t.id = r.tender_id
GROUP BY 1 ORDER BY 2 DESC NULLS LAST;

\echo '== Розмір бази =='
SELECT pg_size_pretty(pg_database_size(current_database())) AS db_size;
