-- ANU-10: статистика міток ДАСУ для docs/labels.md
\pset footer off

\echo '== 1. Моніторинги за статусом і висновком'
SELECT status, violation_occurred AS violation, count(*) FROM core.monitorings GROUP BY 1, 2 ORDER BY 3 DESC;

\echo '== 2. Тендери з мітками: баланс класів'
SELECT count(*) AS labeled_tenders,
       count(*) FILTER (WHERE violation)      AS violation,
       count(*) FILTER (WHERE NOT violation)  AS no_violation,
       round(100.0 * count(*) FILTER (WHERE violation) / count(*), 1) AS violation_pct,
       count(*) FILTER (WHERE monitorings > 1) AS with_several_monitorings
FROM analytics.tender_labels;

\echo '== 3. Частка тендерів вибірки, що мають мітку'
SELECT (SELECT count(*) FROM raw.tenders) AS sample_tenders,
       (SELECT count(*) FROM analytics.tender_labels) AS labeled,
       round(100.0 * (SELECT count(*) FROM analytics.tender_labels) / (SELECT count(*) FROM raw.tenders), 2) AS labeled_pct;

\echo '== 4. Підстави для призначення моніторингу (reasons), за класом'
SELECT r AS reason,
       count(*) AS monitorings,
       count(*) FILTER (WHERE violation_occurred)     AS with_violation,
       count(*) FILTER (WHERE NOT violation_occurred) AS without_violation,
       round(100.0 * count(*) FILTER (WHERE violation_occurred) / nullif(count(*) FILTER (WHERE violation_occurred IS NOT NULL), 0), 1) AS violation_pct
FROM core.monitorings, unnest(reasons) r
GROUP BY r ORDER BY 2 DESC;

\echo '== 5. Частка моніторингів, призначених за ризик-індикаторами (reason = indicator)'
SELECT count(*) FILTER (WHERE 'indicator' = ANY(reasons)) AS by_indicator,
       count(*) AS total,
       round(100.0 * count(*) FILTER (WHERE 'indicator' = ANY(reasons)) / count(*), 1) AS pct
FROM core.monitorings WHERE violation_occurred IS NOT NULL;

\echo '== 6. Типи порушень (топ-15)'
SELECT v AS violation_type, count(*) FROM core.monitorings, unnest(violation_types) v
WHERE violation_occurred GROUP BY 1 ORDER BY 2 DESC LIMIT 15;

\echo '== 7. Зміщення: тип процедури — уся вибірка vs тендери з мітками'
WITH t AS (SELECT r.id, r.data->>'procurementMethodType' AS type, l.tender_id IS NOT NULL AS labeled
           FROM raw.tenders r LEFT JOIN analytics.tender_labels l ON l.tender_id = r.id)
SELECT type,
       count(*) AS all_tenders,
       round(100.0 * count(*) / sum(count(*)) OVER (), 1) AS all_pct,
       count(*) FILTER (WHERE labeled) AS labeled,
       round(100.0 * count(*) FILTER (WHERE labeled) / nullif(sum(count(*) FILTER (WHERE labeled)) OVER (), 0), 1) AS labeled_pct
FROM t GROUP BY type ORDER BY all_tenders DESC LIMIT 8;

\echo '== 8. Зміщення: очікувана вартість (медіана, грн) — уся вибірка vs з мітками'
WITH t AS (SELECT (r.data->'value'->>'amount')::numeric AS amount, l.tender_id IS NOT NULL AS labeled, l.violation
           FROM raw.tenders r LEFT JOIN analytics.tender_labels l ON l.tender_id = r.id)
SELECT 'усі тендери' AS grp, count(*), round(percentile_cont(0.5) WITHIN GROUP (ORDER BY amount)) AS median_amount FROM t
UNION ALL SELECT 'з міткою', count(*), round(percentile_cont(0.5) WITHIN GROUP (ORDER BY amount)) FROM t WHERE labeled
UNION ALL SELECT '  з порушенням', count(*), round(percentile_cont(0.5) WITHIN GROUP (ORDER BY amount)) FROM t WHERE violation
UNION ALL SELECT '  без порушень', count(*), round(percentile_cont(0.5) WITHIN GROUP (ORDER BY amount)) FROM t WHERE NOT violation;

\echo '== 9. Зміщення: статус тендера — уся вибірка vs з мітками'
WITH t AS (SELECT r.data->>'status' AS status, l.tender_id IS NOT NULL AS labeled
           FROM raw.tenders r LEFT JOIN analytics.tender_labels l ON l.tender_id = r.id)
SELECT status, count(*) AS all_tenders, count(*) FILTER (WHERE labeled) AS labeled,
       round(100.0 * count(*) FILTER (WHERE labeled) / count(*), 2) AS labeled_pct_of_status
FROM t GROUP BY status ORDER BY all_tenders DESC LIMIT 6;

\echo '== 10. Моніторинги за роком створення тендера'
SELECT left(r.data->>'dateCreated', 4) AS tender_year,
       count(*) AS labeled, count(*) FILTER (WHERE l.violation) AS violation
FROM analytics.tender_labels l JOIN raw.tenders r ON r.id = l.tender_id GROUP BY 1 ORDER BY 1;
