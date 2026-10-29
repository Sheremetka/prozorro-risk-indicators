-- Одноразове стиснення вже збережених карток raw.tenders (те саме, що store.slim_tender у синхронізаторі).
-- Прибирає criteria, bids[].requirementResponses, bids[].*documents (→ bids[].documents_count).
-- Пише стиснені картки в нову таблицю і видаляє стару: так звільняється місце без VACUUM FULL.
-- Запускати, коли синхронізатор зупинено (scripts\slim-raw.cmd робить це сам).
\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION pg_temp.arr_len(j jsonb) RETURNS int LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN jsonb_typeof(j) = 'array' THEN jsonb_array_length(j) ELSE 0 END
$$;

CREATE OR REPLACE FUNCTION pg_temp.slim_tender(d jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE
        WHEN jsonb_typeof(d -> 'bids') = 'array' THEN
            jsonb_set(d - 'criteria', '{bids}', (
                SELECT coalesce(jsonb_agg(
                    CASE WHEN jsonb_typeof(b) = 'object' THEN
                        (b - 'requirementResponses' - 'documents' - 'eligibilityDocuments' - 'financialDocuments' - 'qualificationDocuments')
                        || jsonb_build_object('documents_count',
                               pg_temp.arr_len(b -> 'documents') + pg_temp.arr_len(b -> 'eligibilityDocuments')
                             + pg_temp.arr_len(b -> 'financialDocuments') + pg_temp.arr_len(b -> 'qualificationDocuments'))
                    ELSE b END ORDER BY ord), '[]'::jsonb)
                FROM jsonb_array_elements(d -> 'bids') WITH ORDINALITY AS e(b, ord)))
        ELSE d - 'criteria'
    END
$$;

\echo 'Розмір до:'
SELECT pg_size_pretty(pg_total_relation_size('raw.tenders')) AS before, count(*) AS rows FROM raw.tenders;

BEGIN;
CREATE TABLE raw.tenders_slim (
    id            TEXT        NOT NULL,
    date_modified TIMESTAMPTZ NOT NULL,
    data          JSONB       NOT NULL,
    fetched_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO raw.tenders_slim (id, date_modified, data, fetched_at)
SELECT id, date_modified, pg_temp.slim_tender(data), fetched_at FROM raw.tenders;
DROP TABLE raw.tenders;
ALTER TABLE raw.tenders_slim RENAME TO tenders;
ALTER TABLE raw.tenders ADD CONSTRAINT tenders_pkey PRIMARY KEY (id);
CREATE INDEX raw_tenders_date_modified_idx ON raw.tenders (date_modified);
COMMIT;

\echo 'Розмір після:'
SELECT pg_size_pretty(pg_total_relation_size('raw.tenders')) AS after, count(*) AS rows FROM raw.tenders;
