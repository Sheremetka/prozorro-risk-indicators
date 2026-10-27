-- Шари даних:
--   raw       — сирі відповіді API (Prozorro, E-Data) як є, у JSONB
--   core      — очищені нормалізовані сутності (тендери, лоти, учасники, договори)
--   analytics — розраховані ризик-індикатори та агрегати для порівняння

CREATE SCHEMA IF NOT EXISTS raw;
CREATE SCHEMA IF NOT EXISTS core;
CREATE SCHEMA IF NOT EXISTS analytics;

-- Сирий JSON з API: одна відповідь = один рядок
CREATE TABLE IF NOT EXISTS raw.api_documents (
    id            BIGSERIAL PRIMARY KEY,
    source        TEXT        NOT NULL,          -- 'prozorro' | 'edata'
    entity_type   TEXT        NOT NULL,          -- 'tender', 'contract', 'transaction', ...
    external_id   TEXT        NOT NULL,          -- id об'єкта в джерелі
    date_modified TIMESTAMPTZ,                   -- dateModified із джерела, для інкрементального завантаження
    payload       JSONB       NOT NULL,
    fetched_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (source, entity_type, external_id, date_modified)
);

CREATE INDEX IF NOT EXISTS api_documents_lookup_idx
    ON raw.api_documents (source, entity_type, external_id);
CREATE INDEX IF NOT EXISTS api_documents_payload_gin
    ON raw.api_documents USING GIN (payload jsonb_path_ops);

-- Журнал завантажень (щоб знати, звідки продовжувати)
CREATE TABLE IF NOT EXISTS raw.ingest_runs (
    id           BIGSERIAL PRIMARY KEY,
    source       TEXT        NOT NULL,
    entity_type  TEXT        NOT NULL,
    started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at  TIMESTAMPTZ,
    last_offset  TEXT,
    rows_loaded  INTEGER     NOT NULL DEFAULT 0,
    status       TEXT        NOT NULL DEFAULT 'running'  -- running | done | failed
);
