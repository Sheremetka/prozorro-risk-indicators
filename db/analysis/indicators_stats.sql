-- ANU-13: частоти спрацювань індикаторів і попередній зв'язок з мітками ДАСУ
-- (повний експеримент — ANU-17; тут лише перевірка, що індикатори «живі» і несуть сигнал)
\pset footer off

\echo '== 1. Частота спрацювань (уся вибірка)'
SELECT i.code, count(r.*) AS applicable, count(r.*) FILTER (WHERE r.triggered) AS triggered,
       round(100.0 * count(r.*) FILTER (WHERE r.triggered) / nullif(count(r.*), 0), 1) AS pct
FROM analytics.indicators i LEFT JOIN analytics.indicator_results r ON r.indicator_code = i.code
GROUP BY i.code ORDER BY pct DESC NULLS LAST;

\echo '== 2. Пороги SHORT_PERIOD за типом процедури (10-й перцентиль, дні)'
SELECT details->>'procedure' AS procedure, min((details->>'threshold_days')::numeric) AS threshold_days,
       count(*) AS applicable, count(*) FILTER (WHERE triggered) AS triggered
FROM analytics.indicator_results WHERE indicator_code = 'SHORT_PERIOD' GROUP BY 1 ORDER BY 3 DESC;

\echo '== 3. На тендерах з міткою ДАСУ: частота спрацювань у класах (lift = частка в «порушення» / частка в «без порушень»)'
SELECT r.indicator_code AS code,
       count(*) AS labeled_applicable,
       round(100.0 * count(*) FILTER (WHERE r.triggered AND l.violation) / nullif(count(*) FILTER (WHERE l.violation), 0), 1)     AS pct_in_violation,
       round(100.0 * count(*) FILTER (WHERE r.triggered AND NOT l.violation) / nullif(count(*) FILTER (WHERE NOT l.violation), 0), 1) AS pct_in_clean,
       round((count(*) FILTER (WHERE r.triggered AND l.violation)::numeric / nullif(count(*) FILTER (WHERE l.violation), 0))
           / nullif(count(*) FILTER (WHERE r.triggered AND NOT l.violation)::numeric / nullif(count(*) FILTER (WHERE NOT l.violation), 0), 0), 2) AS lift,
       round(100.0 * count(*) FILTER (WHERE r.triggered AND l.violation) / nullif(count(*) FILTER (WHERE r.triggered), 0), 1)        AS precision_pct
FROM analytics.indicator_results r JOIN analytics.tender_labels l ON l.tender_id = r.tender_id
GROUP BY r.indicator_code ORDER BY lift DESC NULLS LAST;

\echo '== 4. Скільки індикаторів спрацьовує на тендер'
SELECT n_triggered, count(*) AS tenders FROM (
    SELECT tender_id, count(*) FILTER (WHERE triggered) AS n_triggered FROM analytics.indicator_results GROUP BY tender_id) x
GROUP BY 1 ORDER BY 1;

\echo '== 5. Приклади спрацювань (по одному на індикатор)'
SELECT DISTINCT ON (r.indicator_code) r.indicator_code, t.tender_code, left(r.details->>'explanation', 110) AS explanation
FROM analytics.indicator_results r JOIN core.tenders t ON t.id = r.tender_id
WHERE r.triggered ORDER BY r.indicator_code, t.expected_value DESC NULLS LAST;
