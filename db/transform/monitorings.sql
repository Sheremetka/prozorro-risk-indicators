-- ANU-10: моніторинги ДАСУ raw.monitorings → core.monitorings (ідемпотентно, upsert за id).
-- Мітка — conclusion.violationOccurred (НЕ статус: closed буває і з порушеннями, і без).

CREATE OR REPLACE FUNCTION pg_temp.text_array(j jsonb) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN jsonb_typeof(j) = 'array'
                THEN ARRAY(SELECT jsonb_array_elements_text(j))
                ELSE '{}'::text[] END
$$;

INSERT INTO core.monitorings AS m
       (id, tender_id, monitoring_code, status, reasons, date_created,
        violation_occurred, violation_types, date_modified)
SELECT r.id,
       r.data->>'tender_id',
       r.data->>'monitoring_id',
       r.data->>'status',
       pg_temp.text_array(r.data->'reasons'),
       (r.data->>'dateCreated')::timestamptz,
       (r.data->'conclusion'->>'violationOccurred')::boolean,
       pg_temp.text_array(r.data->'conclusion'->'violationType'),
       r.date_modified
FROM raw.monitorings r
ON CONFLICT (id) DO UPDATE SET
       tender_id          = EXCLUDED.tender_id,
       monitoring_code    = EXCLUDED.monitoring_code,
       status             = EXCLUDED.status,
       reasons            = EXCLUDED.reasons,
       date_created       = EXCLUDED.date_created,
       violation_occurred = EXCLUDED.violation_occurred,
       violation_types    = EXCLUDED.violation_types,
       date_modified      = EXCLUDED.date_modified
WHERE m.date_modified IS DISTINCT FROM EXCLUDED.date_modified;

\echo 'core.monitorings:'
SELECT count(*) AS rows, count(violation_occurred) AS with_conclusion FROM core.monitorings;
