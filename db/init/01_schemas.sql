-- Шари даних:
--   raw       — сирі відповіді API Prozorro як є, у JSONB (одна картка = один рядок)
--   core      — очищені нормалізовані сутності (тендери, учасники, пропозиції, договори, моніторинги)
--   analytics — розраховані ризик-індикатори та композитний скор
--
-- Усі файли в db/init ідемпотентні: їх можна безпечно виконати повторно
-- (scripts\db-migrate.cmd застосовує їх до вже створеної бази).

CREATE SCHEMA IF NOT EXISTS raw;
CREATE SCHEMA IF NOT EXISTS core;
CREATE SCHEMA IF NOT EXISTS analytics;

-- Перша версія каркаса мала універсальну таблицю; замінена окремими таблицями нижче
DROP TABLE IF EXISTS raw.api_documents;

-- Сирі картки: остання версія кожного об'єкта (upsert за id)
CREATE TABLE IF NOT EXISTS raw.tenders (
    id            TEXT PRIMARY KEY,               -- внутрішній id Prozorro (32 hex)
    date_modified TIMESTAMPTZ NOT NULL,
    data          JSONB       NOT NULL,
    fetched_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS raw.contracts (        -- з contracting API (там є зміни до договорів)
    id            TEXT PRIMARY KEY,
    date_modified TIMESTAMPTZ NOT NULL,
    data          JSONB       NOT NULL,
    fetched_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS raw.monitorings (      -- з audit API (ДАСУ)
    id            TEXT PRIMARY KEY,
    date_modified TIMESTAMPTZ NOT NULL,
    data          JSONB       NOT NULL,
    fetched_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Стан синхронізації: звідки продовжувати після збою
CREATE TABLE IF NOT EXISTS raw.sync_state (
    feed        TEXT PRIMARY KEY,                 -- 'tenders' | 'contracts' | 'monitorings'
    next_offset TEXT,                             -- next_page.offset зі стрічки API
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Журнал запусків синхронізатора
CREATE TABLE IF NOT EXISTS raw.ingest_runs (
    id           BIGSERIAL PRIMARY KEY,
    feed         TEXT        NOT NULL,
    started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at  TIMESTAMPTZ,
    pages        INTEGER     NOT NULL DEFAULT 0,
    seen         INTEGER     NOT NULL DEFAULT 0,  -- переглянуто записів у стрічці
    loaded       INTEGER     NOT NULL DEFAULT 0,  -- збережено карток (після фільтра за регіоном)
    status       TEXT        NOT NULL DEFAULT 'running',  -- running | done | failed
    error        TEXT
);

-- Стара назва колонки з першої версії каркаса
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'raw' AND table_name = 'ingest_runs' AND column_name = 'entity_type') THEN
        DROP TABLE raw.ingest_runs;
        CREATE TABLE raw.ingest_runs (
            id           BIGSERIAL PRIMARY KEY,
            feed         TEXT        NOT NULL,
            started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
            finished_at  TIMESTAMPTZ,
            pages        INTEGER     NOT NULL DEFAULT 0,
            seen         INTEGER     NOT NULL DEFAULT 0,
            loaded       INTEGER     NOT NULL DEFAULT 0,
            status       TEXT        NOT NULL DEFAULT 'running',
            error        TEXT
        );
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS raw_tenders_date_modified_idx ON raw.tenders (date_modified);
CREATE INDEX IF NOT EXISTS raw_contracts_date_modified_idx ON raw.contracts (date_modified);
