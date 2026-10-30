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

-- Мітки для оцінювання індикаторів (ANU-10): один рядок на тендер з висновком ДАСУ.
-- Якщо моніторингів кілька, тендер вважається «з порушенням», якщо хоч один висновок його виявив.
CREATE OR REPLACE VIEW analytics.tender_labels AS
SELECT tender_id,
       bool_or(violation_occurred)          AS violation,
       count(DISTINCT id)                   AS monitorings,
       min(date_created)                    AS first_monitoring,
       array_agg(DISTINCT r ORDER BY r) FILTER (WHERE r IS NOT NULL) AS reasons
FROM core.monitorings
LEFT JOIN LATERAL unnest(reasons) AS r ON true
WHERE violation_occurred IS NOT NULL
GROUP BY tender_id;

-- Параметри індикатора (пороги тощо) — для відтворюваності й тексту курсової (ANU-13)
ALTER TABLE analytics.indicators ADD COLUMN IF NOT EXISTS params JSONB;
ALTER TABLE analytics.indicators ADD COLUMN IF NOT EXISTS level TEXT;   -- tender | lot | contract | buyer-supplier

-- Композитний скор (ANU-14): додаткові колонки
ALTER TABLE analytics.risk_scores ADD COLUMN IF NOT EXISTS score_simple NUMERIC(6, 3);   -- частка спрацювань серед застосовних, 0–100
ALTER TABLE analytics.risk_scores ADD COLUMN IF NOT EXISTS n_triggered  INTEGER;
ALTER TABLE analytics.risk_scores ADD COLUMN IF NOT EXISTS n_applicable INTEGER;
ALTER TABLE analytics.risk_scores ADD COLUMN IF NOT EXISTS risk_level   TEXT;            -- high | medium | low
CREATE INDEX IF NOT EXISTS risk_scores_level_idx ON analytics.risk_scores (risk_level);
