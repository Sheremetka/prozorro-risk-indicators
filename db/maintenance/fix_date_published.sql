-- Разове виправлення core.tenders.date_published без повної перенормалізації (ANU-11).
-- Те саме тепер робить db/transform/core.sql.
\set ON_ERROR_STOP on
UPDATE core.tenders t
SET date_published = CASE WHEN s.d ~ '^\d{4}-\d{2}-\d{2}' THEN s.d::timestamptz END
FROM (SELECT id, coalesce(data->'enquiryPeriod'->>'startDate', data->'tenderPeriod'->>'startDate', data->>'dateCreated') AS d
      FROM raw.tenders) s
WHERE s.id = t.id;
SELECT count(*) FILTER (WHERE tender_period_end < date_published) AS end_before_publish,
       count(*) FILTER (WHERE date_published IS NULL) AS no_date FROM core.tenders;
