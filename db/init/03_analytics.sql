-- Результати аналізу (шар analytics). Заповнюються в ANU-13 (індикатори) та ANU-14 (композитний скор).

-- Довідник індикаторів
CREATE TABLE IF NOT EXISTS analytics.indicators (
    code        TEXT PRIMARY KEY,                 -- напр. 'SINGLE_BID', 'PRICE_INCREASE_AFTER_SIGNING'
    name        TEXT NOT NULL,
    description TEXT,
    source      TEXT,                             -- методологія: Prozorro, DOZORRO, OCP Red Flags, власний
    weight      NUMERIC(6, 3)                     -- вага в композитному скорі
);

-- Спрацювання індикаторів для кожного тендера
CREATE TABLE IF NOT EXISTS analytics.indicator_results (
    tender_id      TEXT NOT NULL REFERENCES core.tenders (id) ON DELETE CASCADE,
    indicator_code TEXT NOT NULL REFERENCES analytics.indicators (code),
    triggered      BOOLEAN NOT NULL,
    value          NUMERIC,                       -- числове значення (частка, кількість днів тощо)
    details        JSONB,                         -- пояснення для картки тендера (ANU-16)
    computed_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tender_id, indicator_code)
);

-- Композитний ризик-скор
CREATE TABLE IF NOT EXISTS analytics.risk_scores (
    tender_id   TEXT PRIMARY KEY REFERENCES core.tenders (id) ON DELETE CASCADE,
    score       NUMERIC(6, 3) NOT NULL,
    components  JSONB,                            -- внесок кожного індикатора
    computed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS indicator_results_code_idx ON analytics.indicator_results (indicator_code) WHERE triggered;
CREATE INDEX IF NOT EXISTS risk_scores_score_idx      ON analytics.risk_scores (score DESC);
