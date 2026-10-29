-- ANU-11: перевірка якості нормалізації (core.*) — для docs/normalization.md
\pset footer off

\echo '== 1. Обсяги'
SELECT 'buyers' AS t, count(*) FROM core.buyers UNION ALL
SELECT 'suppliers', count(*) FROM core.suppliers UNION ALL
SELECT 'tenders', count(*) FROM core.tenders UNION ALL
SELECT 'tender_items', count(*) FROM core.tender_items UNION ALL
SELECT 'bids', count(*) FROM core.bids UNION ALL
SELECT 'awards', count(*) FROM core.awards UNION ALL
SELECT 'contracts', count(*) FROM core.contracts UNION ALL
SELECT 'contract_changes', count(*) FROM core.contract_changes UNION ALL
SELECT 'monitorings', count(*) FROM core.monitorings;

\echo '== 2. Повнота ключових полів тендерів (% заповнених)'
SELECT round(100.0 * count(tender_code) / count(*), 2)          AS tender_code,
       round(100.0 * count(buyer_edrpou) / count(*), 2)         AS buyer_edrpou,
       round(100.0 * count(cpv) / count(*), 2)                  AS cpv,
       round(100.0 * count(expected_value) / count(*), 2)       AS expected_value,
       round(100.0 * count(date_published) / count(*), 2)      AS date_published,
       round(100.0 * count(tender_period_end) / count(*), 2)   AS tender_period_end,
       round(100.0 * count(award_date) / count(*), 2)          AS award_date,
       round(100.0 * count(*) FILTER (WHERE currency = 'UAH') / count(*), 2) AS currency_uah
FROM core.tenders;

\echo '== 3. Повнота: пропозиції, рішення, договори (% заповнених)'
SELECT 'bids' AS t, round(100.0 * count(supplier_edrpou) / count(*), 2) AS supplier, round(100.0 * count(amount) / count(*), 2) AS amount FROM core.bids
UNION ALL SELECT 'awards', round(100.0 * count(supplier_edrpou) / count(*), 2), round(100.0 * count(amount) / count(*), 2) FROM core.awards
UNION ALL SELECT 'contracts', round(100.0 * count(supplier_edrpou) / count(*), 2), round(100.0 * count(amount) / count(*), 2) FROM core.contracts;

\echo '== 4. Узгодженість: рішення з bid_id, якого немає серед пропозицій'
SELECT count(*) AS awards_with_bid,
       count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM core.bids b WHERE b.bid_id = a.bid_id)) AS orphan_bid_ref
FROM core.awards a WHERE a.bid_id IS NOT NULL;

\echo '== 5. Конкуренція за типом процедури (лише завершені)'
SELECT procurement_method_type, count(*) AS tenders,
       round(avg(number_of_bids), 2) AS avg_bids,
       round(100.0 * count(*) FILTER (WHERE number_of_bids = 1) / count(*), 1) AS single_bid_pct
FROM core.tenders WHERE status = 'complete'
GROUP BY 1 ORDER BY 2 DESC LIMIT 6;

\echo '== 6. Договори: зміна суми після підписання'
SELECT count(*) AS contracts,
       count(*) FILTER (WHERE amount > amount_initial)        AS increased,
       round(100.0 * count(*) FILTER (WHERE amount > amount_initial) / count(*), 2) AS increased_pct,
       count(*) FILTER (WHERE amount > amount_initial * 1.1)  AS increased_over_10pct
FROM core.contracts WHERE amount_initial > 0;

\echo '== 7. Підстави змін до договорів (топ-10)'
SELECT r AS rationale_type, count(*) FROM core.contract_changes, unnest(rationale_types) r GROUP BY 1 ORDER BY 2 DESC LIMIT 10;

\echo '== 8. Найбільші замовники (за кількістю тендерів)'
SELECT b.name, t.buyer_edrpou, count(*) AS tenders
FROM core.tenders t JOIN core.buyers b ON b.edrpou = t.buyer_edrpou
GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 5;

\echo '== 9. Групи CPV (топ-10)'
SELECT cpv_group, count(*) FROM core.tenders GROUP BY 1 ORDER BY 2 DESC LIMIT 10;

\echo '== 10. Розмір шару core'
SELECT pg_size_pretty(sum(pg_total_relation_size(c.oid))) AS core_size
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'core' AND c.relkind = 'r';

\echo '== 11. Звіт про якість даних: аномалії (записи НЕ відкидаються, а позначаються; індикатори їх враховують)'
SELECT 'тендер без очікуваної вартості'          AS issue, count(*) FROM core.tenders WHERE expected_value IS NULL
UNION ALL SELECT 'очікувана вартість <= 0',        count(*) FROM core.tenders WHERE expected_value <= 0
UNION ALL SELECT 'очікувана вартість > 10 млрд',   count(*) FROM core.tenders WHERE expected_value > 1e10
UNION ALL SELECT 'валюта не UAH',                  count(*) FROM core.tenders WHERE currency IS DISTINCT FROM 'UAH'
UNION ALL SELECT 'ціна без ПДВ (vat_included=false)', count(*) FROM core.tenders WHERE vat_included = false
UNION ALL SELECT 'замовник без ЄДРПОУ',            count(*) FROM core.tenders WHERE buyer_edrpou IS NULL
UNION ALL SELECT 'ЄДРПОУ замовника не 8 цифр',     count(*) FROM core.buyers WHERE edrpou !~ '^\d{8}$'
UNION ALL SELECT 'ідентифікатор учасника не 8/10 цифр', count(*) FROM core.suppliers WHERE edrpou !~ '^(\d{8}|\d{10})$'
UNION ALL SELECT 'пропозиція без учасника',        count(*) FROM core.bids WHERE supplier_edrpou IS NULL
UNION ALL SELECT 'пропозиція дорожча за очікувану вартість у 10+ разів', count(*)
          FROM core.bids b JOIN core.tenders t ON t.id = b.tender_id WHERE b.lot_id IS NULL AND b.amount > 10 * t.expected_value
UNION ALL SELECT 'договір без постачальника',      count(*) FROM core.contracts WHERE supplier_edrpou IS NULL
UNION ALL SELECT 'договір без дати підписання',    count(*) FROM core.contracts WHERE date_signed IS NULL
UNION ALL SELECT 'кінець подання раніше за публікацію', count(*) FROM core.tenders WHERE tender_period_end < date_published;
