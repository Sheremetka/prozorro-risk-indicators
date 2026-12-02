# Додаток А. Фрагменти DDL бази даних

[[LST ddltenders | Таблиця закупівель нормалізованого шару (db/init/02_core.sql)]]
```
CREATE TABLE IF NOT EXISTS core.tenders (
    id                      TEXT PRIMARY KEY,   -- внутрішній id Prozorro
    tender_code             TEXT UNIQUE,        -- UA-2024-01-01-000001-a
    title                   TEXT,
    status                  TEXT,
    procurement_method      TEXT,               -- open | limited | selective
    procurement_method_type TEXT,               -- aboveThreshold | priceQuotation | ...
    main_category           TEXT,               -- goods | services | works
    cpv                     TEXT,
    cpv_group               TEXT GENERATED ALWAYS AS (left(cpv, 3)) STORED,
    expected_value          NUMERIC(18, 2),
    currency                TEXT,
    vat_included            BOOLEAN,
    buyer_edrpou            TEXT REFERENCES core.buyers (edrpou),
    region                  TEXT,               -- регіон замовника
    date_published          TIMESTAMPTZ,
    tender_period_start     TIMESTAMPTZ,
    tender_period_end       TIMESTAMPTZ,
    award_date              TIMESTAMPTZ,
    number_of_bids          INTEGER,
    date_modified           TIMESTAMPTZ NOT NULL
);
```

[[LST ddlanalytics | Таблиці результатів індикаторів і представлення міток (db/init/03_analytics.sql)]]
```
CREATE TABLE IF NOT EXISTS analytics.indicator_results (
    tender_id      TEXT NOT NULL REFERENCES core.tenders (id) ON DELETE CASCADE,
    indicator_code TEXT NOT NULL REFERENCES analytics.indicators (code),
    triggered      BOOLEAN NOT NULL,
    value          NUMERIC,     -- числове значення (частка, кількість днів тощо)
    details        JSONB,       -- пояснення для картки закупівлі
    computed_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tender_id, indicator_code)
);

CREATE INDEX IF NOT EXISTS indicator_results_code_idx
    ON analytics.indicator_results (indicator_code) WHERE triggered;

CREATE OR REPLACE VIEW analytics.tender_labels AS
SELECT tender_id,
       bool_or(violation_occurred)  AS violation,
       count(DISTINCT id)           AS monitorings,
       min(date_created)            AS first_monitoring,
       array_agg(DISTINCT r ORDER BY r) FILTER (WHERE r IS NOT NULL) AS reasons
FROM core.monitorings
LEFT JOIN LATERAL unnest(reasons) AS r ON true
WHERE violation_occurred IS NOT NULL
GROUP BY tender_id;
```

# Додаток Б. Інструкція з розгортання та запуску

Вимоги: Docker Desktop, Git, близько 10 ГБ вільного місця на диску для двох регіонів.

1) Клонувати репозиторій: `git clone https://github.com/Sheremetka/prozorro-risk-indicators`.
2) Скопіювати `.env.example` у `.env` і за потреби змінити порти та пароль СУБД.
3) Запустити сервіси: `docker compose up -d`. Під час першого запуску створюються схеми бази даних.
4) Завантажити дані: `scripts\sync.cmd` (Київська область) або `scripts\add-region.cmd "Назва області"` для додаткового регіону. Перерваний запуск продовжується з місця зупинки.
5) Обробити дані: `scripts\normalize.cmd`, `scripts\labels.cmd`, `scripts\scores.cmd` (сценарій `add-region.cmd` виконує ці кроки автоматично).
6) Відкрити вебінтерфейс за адресою http://localhost:5173; документація API доступна за адресою http://localhost:8000/docs.
7) Для повторення експерименту: `scripts\export.cmd`, потім `python notebooks/experiment.py data/experiment/tenders.csv --region "Львівська область"`.
8) Модульні тести індикаторів: `db/tests/run_indicator_tests.sh`.
