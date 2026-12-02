-- Нормалізовані таблиці (шар core). Заповнюються з raw.* на етапі нормалізації (ANU-11).
-- Ідентифікатори учасників — ЄДРПОУ/РНОКПП з identifier.id.

-- Замовники
CREATE TABLE IF NOT EXISTS core.buyers (
    edrpou    TEXT PRIMARY KEY,
    name      TEXT,
    kind      TEXT,                               -- general | authority | special | ...
    region    TEXT,
    locality  TEXT
);

-- Постачальники / учасники
CREATE TABLE IF NOT EXISTS core.suppliers (
    edrpou    TEXT PRIMARY KEY,
    name      TEXT,
    scheme    TEXT,                               -- UA-EDR, UA-IPN, ...
    region    TEXT,
    locality  TEXT
);

-- Закупівлі
CREATE TABLE IF NOT EXISTS core.tenders (
    id                      TEXT PRIMARY KEY,     -- внутрішній id Prozorro
    tender_code             TEXT UNIQUE,          -- UA-2024-01-01-000001-a
    title                   TEXT,
    status                  TEXT,                 -- active.tendering | complete | unsuccessful | cancelled | ...
    procurement_method      TEXT,                 -- open | limited | selective
    procurement_method_type TEXT,                 -- aboveThreshold | belowThreshold | reporting | negotiation | ...
    main_category           TEXT,                 -- goods | services | works
    cpv                     TEXT,                 -- CPV першої позиції (8 цифр + контрольна)
    cpv_group               TEXT GENERATED ALWAYS AS (left(cpv, 3)) STORED,  -- група CPV для порівнянь
    expected_value          NUMERIC(18, 2),
    currency                TEXT,
    vat_included            BOOLEAN,
    buyer_edrpou            TEXT REFERENCES core.buyers (edrpou),
    region                  TEXT,                 -- регіон замовника (дублюємо для швидких фільтрів)
    date_published          TIMESTAMPTZ,          -- початок уточнень / подання / dateCreated (не tender.date)
    tender_period_start     TIMESTAMPTZ,
    tender_period_end       TIMESTAMPTZ,
    award_date              TIMESTAMPTZ,          -- дата першого активного рішення
    number_of_bids          INTEGER,
    date_modified           TIMESTAMPTZ NOT NULL
);

-- Позиції закупівлі (CPV може відрізнятися між позиціями)
CREATE TABLE IF NOT EXISTS core.tender_items (
    tender_id   TEXT NOT NULL REFERENCES core.tenders (id) ON DELETE CASCADE,
    item_id     TEXT NOT NULL,
    lot_id      TEXT,
    cpv         TEXT,
    description TEXT,
    quantity    NUMERIC,
    unit        TEXT,
    PRIMARY KEY (tender_id, item_id)
);

-- Пропозиції учасників
-- Один рядок на пропозицію по лоту: у багатолотових тендерах id = <bid id>/<lot id>
CREATE TABLE IF NOT EXISTS core.bids (
    id              TEXT PRIMARY KEY,
    tender_id       TEXT NOT NULL REFERENCES core.tenders (id) ON DELETE CASCADE,
    lot_id          TEXT,
    supplier_edrpou TEXT REFERENCES core.suppliers (edrpou),
    amount          NUMERIC(18, 2),
    status          TEXT,                         -- active | invalid | unsuccessful | deleted
    date            TIMESTAMPTZ
);

-- Рішення про визначення переможця / відхилення
CREATE TABLE IF NOT EXISTS core.awards (
    id              TEXT PRIMARY KEY,
    tender_id       TEXT NOT NULL REFERENCES core.tenders (id) ON DELETE CASCADE,
    bid_id          TEXT,
    lot_id          TEXT,
    supplier_edrpou TEXT REFERENCES core.suppliers (edrpou),
    amount          NUMERIC(18, 2),
    status          TEXT,                         -- active | unsuccessful | cancelled | pending
    date            TIMESTAMPTZ
);

-- Договори (з contracting API)
CREATE TABLE IF NOT EXISTS core.contracts (
    id              TEXT PRIMARY KEY,
    tender_id       TEXT NOT NULL REFERENCES core.tenders (id) ON DELETE CASCADE,
    award_id        TEXT,
    supplier_edrpou TEXT REFERENCES core.suppliers (edrpou),
    contract_number TEXT,
    amount          NUMERIC(18, 2),               -- поточна сума (після змін)
    amount_initial  NUMERIC(18, 2),               -- сума при підписанні
    status          TEXT,                         -- active | terminated | cancelled
    date_signed     TIMESTAMPTZ,
    period_start    TIMESTAMPTZ,
    period_end      TIMESTAMPTZ
);

-- Зміни до договорів (додаткові угоди)
CREATE TABLE IF NOT EXISTS core.contract_changes (
    id              TEXT PRIMARY KEY,
    contract_id     TEXT NOT NULL REFERENCES core.contracts (id) ON DELETE CASCADE,
    date_signed     TIMESTAMPTZ,
    rationale_types TEXT[],                       -- priceReduction | itemPriceVariation | durationExtension | ...
    rationale       TEXT,
    status          TEXT
);

-- Моніторинги ДАСУ (мітки для оцінювання індикаторів)
-- Без FK на core.tenders: моніторинг може стосуватися тендера поза синхронізацією.
CREATE TABLE IF NOT EXISTS core.monitorings (
    id                 TEXT PRIMARY KEY,
    tender_id          TEXT NOT NULL,
    monitoring_code    TEXT,                      -- UA-M-2024-...
    status             TEXT,                      -- addressed | declined | completed | closed | stopped | active
    reasons            TEXT[],                    -- indicator | authorities | media | fiscal | public
    date_created       TIMESTAMPTZ,
    violation_occurred BOOLEAN,                   -- мітка: conclusion.violationOccurred
    violation_types    TEXT[],                    -- conclusion.violationType
    date_modified      TIMESTAMPTZ
);

-- Доповнення схеми після першої версії (ANU-11)
ALTER TABLE core.bids ADD COLUMN IF NOT EXISTS bid_id TEXT;           -- id пропозиції в Prozorro (для зв'язку з awards.bid_id)
ALTER TABLE core.bids ADD COLUMN IF NOT EXISTS documents_count INTEGER;
ALTER TABLE core.tenders ADD COLUMN IF NOT EXISTS lots_count INTEGER;
ALTER TABLE core.contracts ADD COLUMN IF NOT EXISTS contract_code TEXT; -- UA-2024-...-a-b

-- Індекси під запити індикаторів
CREATE INDEX IF NOT EXISTS tenders_buyer_idx          ON core.tenders (buyer_edrpou);
CREATE INDEX IF NOT EXISTS tenders_published_idx      ON core.tenders (date_published);
CREATE INDEX IF NOT EXISTS tenders_cpv_idx            ON core.tenders (cpv);
CREATE INDEX IF NOT EXISTS tenders_cpv_group_idx      ON core.tenders (cpv_group);
CREATE INDEX IF NOT EXISTS tenders_region_idx         ON core.tenders (region);
CREATE INDEX IF NOT EXISTS tenders_method_type_idx    ON core.tenders (procurement_method_type);
CREATE INDEX IF NOT EXISTS tender_items_cpv_idx       ON core.tender_items (cpv);
CREATE INDEX IF NOT EXISTS bids_tender_idx            ON core.bids (tender_id);
CREATE INDEX IF NOT EXISTS bids_supplier_idx          ON core.bids (supplier_edrpou);
CREATE INDEX IF NOT EXISTS bids_bid_id_idx            ON core.bids (bid_id);
CREATE INDEX IF NOT EXISTS awards_tender_idx          ON core.awards (tender_id);
CREATE INDEX IF NOT EXISTS awards_supplier_idx        ON core.awards (supplier_edrpou);
CREATE INDEX IF NOT EXISTS contracts_tender_idx       ON core.contracts (tender_id);
CREATE INDEX IF NOT EXISTS contracts_supplier_idx     ON core.contracts (supplier_edrpou);
CREATE INDEX IF NOT EXISTS contracts_signed_idx       ON core.contracts (date_signed);
CREATE INDEX IF NOT EXISTS contract_changes_contract_idx ON core.contract_changes (contract_id);
CREATE INDEX IF NOT EXISTS monitorings_tender_idx     ON core.monitorings (tender_id);
