# Додаток А. Інструкція з запуску проєкту

Вимоги: Docker Desktop, Git, близько 10 ГБ вільного місця на диску для двох регіонів.

1) Клонувати репозиторій: `git clone https://github.com/Sheremetka/prozorro-risk-indicators`.
2) Скопіювати `.env.example` у `.env` і за потреби змінити порти та пароль СКБД.
3) Запустити сервіси: `docker compose up -d`. Під час першого запуску створюються схеми бази даних.
4) Завантажити дані: `scripts\sync.cmd` (Київська область) або `scripts\add-region.cmd "Назва області"` для додаткового регіону. Перерваний запуск продовжується з місця зупинки.
5) Обробити дані: `scripts\normalize.cmd`, `scripts\labels.cmd`, `scripts\scores.cmd` (сценарій `add-region.cmd` виконує ці кроки автоматично).
6) Відкрити вебінтерфейс за адресою http://localhost:5173; документація ППІ доступна за адресою http://localhost:8000/docs.
7) Для повторення експерименту: `scripts\export.cmd`, потім `python notebooks/experiment.py data/experiment/tenders.csv --region "Львівська область"`.
8) Модульні тести індикаторів: `db/tests/run_indicator_tests.sh`.

# Додаток Б. Опис структури файлів і модулів проєкту

Структуру репозиторію на рівні каталогів наведено в підрозділі 4.1 (таблиця @tab:repo). У таблиці @tab:files описано основні файли та їхнє призначення.

[[TAB files | Основні файли і модулі проєкту | 6.6,11.4]]
| Файл | Призначення |
|---|---|
| `docker-compose.yml` | опис трьох сервісів (db, backend, frontend), портів і томів |
| `backend/app/main.py` | точка входу серверної частини, ендпоінт `/health`, підключення маршрутів |
| `backend/app/api.py` | маршрути ППІ: огляд, список і картка закупівлі, замовники, регіони, експеримент |
| `backend/app/config.py` | налаштування з файлу `.env`: підключення до БД, параметри вибірки синхронізації |
| `backend/app/db.py` | пул з’єднань із СКБД PostgreSQL |
| `backend/app/sync/__main__.py` | командний інтерфейс синхронізатора (кроки tenders, monitorings, contracts, status) |
| `backend/app/sync/client.py` | HTTP-клієнт ППІ Prozorro з повторними спробами |
| `backend/app/sync/store.py` | запис карток у схему raw, курсор стрічки, журнал запусків |
| `db/init/01_schemas.sql` – `03_analytics.sql` | DDL схем raw, core, analytics |
| `db/transform/core.sql`, `monitorings.sql` | нормалізація raw → core |
| `db/indicators/indicators.sql` | обчислення 11 ризик-індикаторів із поясненнями |
| `db/indicators/scores.sql` | зважена та проста оцінка ризику, рівні ризику |
| `db/tests/` | синтетичні закупівлі, очікувані результати, сценарій запуску тестів |
| `db/analysis/*.sql` | статистичні запити і вивантаження ознак для експерименту |
| `notebooks/experiment.py` | експеримент E1–E6: lift, AUC, бутстреп, логістична регресія, графіки |
| `frontend/src/main.jsx` | точка входу клієнтської частини, маршрутизація, бічне меню, теми |
| `frontend/src/api.js`, `format.js` | запити до ППІ, форматування сум, дат і відсотків |
| `frontend/src/pages/*.jsx` | сторінки Overview, Tenders, Tender, Buyers, Regions, Experiment, Method |
| `frontend/src/components/*.jsx` | спільні компоненти: прапорці індикаторів, перемикач регіону |
| `scripts/*.cmd` | запуск етапів: sync, normalize, labels, indicators, scores, export, add-region |
| `docs/*.md` | документація етапів і результати |

# Додаток В. Фрагменти програмного коду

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

[[LST client | Одержання документа JSON з повторними спробами при помилках 429 і 5xx (backend/app/sync/client.py)]]
```
def get_json(url, tries=6, timeout=60):
    delay = 2.0
    for attempt in range(1, tries + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.load(resp)
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                raise NotFound(url) from exc
            if exc.code == 429 or exc.code >= 500:
                retry_after = exc.headers.get("Retry-After")
                wait = float(retry_after) if retry_after else delay
            else:
                raise
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            wait = delay
        if attempt == tries:
            break
        time.sleep(wait)
        delay = min(delay * 2, 120)
    raise RuntimeError(f"не вдалося отримати {url}")
```

[[LST score | Обчислення зваженої і простої оцінки ризику (db/indicators/scores.sql)]]
```
INSERT INTO analytics.risk_scores
       (tender_id, score, score_simple, n_triggered, n_applicable, components)
SELECT tender_id,
       round(100 * coalesce(sum(weight) FILTER (WHERE triggered), 0)
                 / max(w_total), 3),
       round(100.0 * count(*) FILTER (WHERE triggered) / count(*), 3),
       count(*) FILTER (WHERE triggered),
       count(*),
       jsonb_object_agg(indicator_code, jsonb_build_object(
           'triggered', triggered, 'weight', weight,
           'contribution', CASE WHEN triggered
                THEN round(100 * weight / w_total, 2) ELSE 0 END))
FROM (SELECT r.tender_id, r.indicator_code, r.triggered, i.weight,
             sum(i.weight) OVER (PARTITION BY r.tender_id) AS w_total
      FROM analytics.indicator_results r
      JOIN analytics.indicators i
        ON i.code = r.indicator_code AND i.weight > 0) x
GROUP BY tender_id;
```

[[LST api | Формування умов фільтрації у GET /api/tenders (backend/app/api.py, фрагмент)]]
```
where = ["true"]
p = {}
if region:
    where.append("t.region = :region")
    p["region"] = region
if risk_level:
    where.append("s.risk_level = ANY(:risk_level)")
    p["risk_level"] = risk_level
for i, code in enumerate(indicator):
    where.append(f"EXISTS (SELECT 1 FROM analytics.indicator_results r{i} "
                 f"WHERE r{i}.tender_id = t.id "
                 f"AND r{i}.indicator_code = :ind{i} AND r{i}.triggered)")
    p[f"ind{i}"] = code
if labeled == "violation":
    where.append("l.violation")
...
total = _rows(f"SELECT count(*) AS n {base}", **p)[0]["n"]
items = _rows(f"SELECT ... {base} ORDER BY {SORTS[sort]} {order} "
              "LIMIT :limit OFFSET :offset", **p)
```

# Додаток Г. README програми

Нижче наведено вміст файлу `README.md` з кореня репозиторію (без зображень; знімки екрана подано в підрозділі 5.4).

Веб-система порівняльного оцінювання ризик-індикаторів публічних закупівель на основі відкритих даних Prozorro: збирає закупівлі, договори й моніторинги ДАСУ, рахує 11 ризик-індикаторів та оцінку ризику з поясненням і перевіряє їх на висновках Державної аудиторської служби.

### Автор

- **ПІБ**: Шеремета Анна Ігорівна
- **Група**: ФеІ-23
- **Спеціальність**: F3 Комп’ютерні науки
- **Кафедра**: системного проектування, факультет електроніки та комп’ютерних технологій, ЛНУ імені Івана Франка
- **Керівник**: Каськун Олег Данилович, асистент
- **Дата виконання**: 14.12.2026

### Загальна інформація

- **Тип проєкту**: вебзастосунок (аналітична панель) + конвеєр обробки відкритих даних
- **Мови програмування**: Python 3.12, SQL (PostgreSQL), JavaScript (React, JSX)
- **Фреймворки / бібліотеки**: FastAPI, SQLAlchemy, psycopg 3, React 18, React Router 6, Vite 5, pandas, scikit-learn, SciPy, Matplotlib
- **База даних**: PostgreSQL 16 (схеми `raw` / `core` / `analytics`)
- **Розгортання**: Docker Compose (сервіси `db`, `backend`, `frontend`)
- **Дані**: Prozorro API (`public-api.prozorro.gov.ua`, `audit-api.prozorro.gov.ua`) — Київська та Львівська області, 2024–2025: 227 791 закупівля, 195 838 договорів, 3 252 моніторинги ДАСУ

### Опис функціоналу

- Інкрементальна синхронізація з Prozorro API з відновленням після збою і дозавантаженням нових регіонів
- Зберігання вихідних карток у JSONB і нормалізація в 9 реляційних таблиць з перевіркою якості даних
- 11 ризик-індикаторів (ДАСУ RISK-*, Open Contracting Red Flags) з текстовим поясненням кожного спрацювання
- Композитна оцінка ризику 0–100 (зважена і проста) та рівні ризику: високий / середній / низький
- REST API на FastAPI з фільтрами, сортуванням, посторінковим виведенням і документацією OpenAPI
- Вебінтерфейс: огляд регіону, список закупівель із фільтрами, картка закупівлі з поясненням оцінки, рейтинг замовників, порівняння регіонів, результати експерименту, методика індикаторів; темна і світла теми, мобільна версія
- Експеримент: lift, ROC AUC, бутстреп, логістична регресія, Precision@k — порівняння індикаторів із висновками ДАСУ для двох регіонів

### Опис основних класів / файлів

| Файл | Призначення |
|---|---|
| `docker-compose.yml` | опис сервісів `db`, `backend`, `frontend`, портів і томів |
| `backend/app/main.py` | точка входу серверної частини, ендпоінт `/health` |
| `backend/app/api.py` | REST API: огляд, закупівлі, картка закупівлі, замовники, експеримент |
| `backend/app/config.py` | налаштування з `.env` (БД, регіон і роки синхронізації) |
| `backend/app/sync/` | синхронізатор Prozorro API: `client.py` (HTTP з повторними спробами), `store.py` (запис у `raw`), `__main__.py` (команди) |
| `db/init/*.sql` | DDL схем `raw`, `core`, `analytics` |
| `db/transform/core.sql` | нормалізація `raw → core` |
| `db/indicators/indicators.sql` | обчислення 11 ризик-індикаторів |
| `db/indicators/scores.sql` | оцінка ризику і рівні ризику |
| `db/tests/` | модульні тести індикаторів на синтетичних закупівлях |
| `notebooks/experiment.py` | експеримент: індикатори проти висновків ДАСУ |
| `frontend/src/main.jsx` | точка входу інтерфейсу, маршрути, бічне меню, теми |
| `frontend/src/pages/*.jsx` | сторінки Overview, Tenders, Tender, Buyers, Regions, Experiment, Method |
| `scripts/*.cmd` | запуск етапів обробки у Windows |
| `docs/*.md` | документація кожного етапу і результати |
| `coursework/` | текст курсової роботи і скрипти його збирання |

### Як запустити проєкт "з нуля"

**1. Встановлення інструментів**

- Docker Desktop 4.x (Docker Engine 24+, Docker Compose v2)
- Git 2.x
- ~10 ГБ вільного місця на диску для двох регіонів
- (для повторення експерименту) Python 3.12 з `pandas`, `scikit-learn`, `scipy`, `matplotlib`

Python і Node.js локально не потрібні: серверна частина і фронтенд працюють у контейнерах.

**2. Клонування репозиторію**

```bash
git clone https://github.com/Sheremetka/prozorro-risk-indicators.git
cd prozorro-risk-indicators
```

**3. Встановлення залежностей**

Залежності встановлюються автоматично під час першого запуску контейнерів: `backend/requirements.txt` — під час збирання образу, `frontend/package.json` — командою `npm install` у контейнері `frontend`.

**4. Створення `.env` файлу**

```bash
cp .env.example .env
```

```
POSTGRES_DB=prozorro
POSTGRES_USER=prozorro
POSTGRES_PASSWORD=change_me
POSTGRES_PORT=55432
BACKEND_PORT=8000
FRONTEND_PORT=5173
```

**5. Запуск**

```bat
docker compose up -d --build

:: завантаження даних (перерваний запуск продовжується з місця зупинки)
scripts\sync.cmd
scripts\add-region.cmd "Львівська область"

:: обробка: нормалізація, мітки ДАСУ, індикатори та оцінка ризику
scripts\normalize.cmd
scripts\labels.cmd
scripts\scores.cmd
```

- Вебінтерфейс: http://localhost:5173
- Документація API: http://localhost:8000/docs
- Перевірка стану: http://localhost:8000/health
- БД для DBeaver / pgAdmin: `localhost:55432`

Повторення експерименту і тести:

```bash
scripts\export.cmd
python notebooks/experiment.py data/experiment/tenders.csv --region "Львівська область"
bash db/tests/run_indicator_tests.sh
```

### API приклади

**Стан сервісу**

**GET /health** — перевіряє з’єднання з БД і наявність схем `raw`, `core`, `analytics`.

**Огляд регіону**

**GET /api/overview?region=Київська область**

Кількість закупівель, розподіл за рівнями ризику, частота спрацювань індикаторів.

**Список закупівель**

**GET /api/tenders?region=Київська область&risk_level=high&labeled=violation&sort=score&page=1&page_size=50**

Параметри: `q` (код або назва), `buyer`, `region`, `risk_level`, `indicator`, `procedure`, `date_from`, `date_to`, `score_min`, `score_max`, `value_min`, `value_max`, `labeled` (`any` / `violation` / `clean` / `labeled`), `sort` (`score` / `value` / `date` / `triggered` / `raw`), `order`, `page`, `page_size`.

**Response (структура):**

```json
{
  "total": 325,
  "page": 1,
  "page_size": 50,
  "items": [
    {
      "tender_code": "UA-2024-06-05-000518-a",
      "title": "…",
      "expected_value": 297800000,
      "score": 63,
      "risk_level": "high",
      "n_triggered": 6,
      "n_applicable": 10,
      "label_violation": true,
      "flags": { "SINGLE_BID": false, "CHEAPER_REJECTED": true, "...": "..." }
    }
  ]
}
```

**Картка закупівлі**

**GET /api/tenders/{tender_id}** — закупівля, індикатори з поясненням і внеском в оцінку, пропозиції учасників, договори зі змінами, моніторинги ДАСУ.

**Замовники**

**GET /api/buyers?region=Львівська область&min_tenders=20&limit=50** — рейтинг замовників за кількістю високоризикових закупівель.

**Експеримент**

**GET /api/experiment** — результати експерименту для кожного регіону (lift, AUC, Precision@k).

**Довідники**

**GET /api/meta** — індикатори (назва, опис, вага), типи процедур, регіони, роки.

### Інструкція для користувача

1) **Огляд** — ключові показники регіону, найризиковіші закупівлі з порушеннями ДАСУ, розподіл рівнів ризику, «сила сигналу» індикаторів.
- Перемикач `Обидві / Київська / Львівська` у правому верхньому куті змінює регіон.
2) **Закупівлі** — пошук за кодом або назвою, швидкі фільтри (рівень ризику, порушення ДАСУ), кнопка `Більше фільтрів` (замовник, суми, дати, процедура, індикатори). Сортування — за заголовком стовпця; стан фільтрів зберігається в адресі сторінки.
3) **Картка закупівлі** (клік по рядку) — оцінка ризику, ключові факти, хронологія, блок «Чому така оцінка» з поясненням кожного індикатора, моніторинг ДАСУ, пропозиції учасників, договір зі змінами, посилання на Prozorro.
4) **Замовники** — рейтинг замовників; клік по назві відкриває його закупівлі.
5) **Порівняння регіонів** — обсяги і частота індикаторів у двох областях.
6) **Експеримент** і **Методика** — результати дослідження та опис, джерело й вага кожного індикатора.
7) Перемикач `Світла тема` у бічному меню змінює тему оформлення.

### Проблеми і рішення

| Проблема | Рішення |
|---|---|
| Порт 5432 зайнятий іншим PostgreSQL | у `.env` змінити `POSTGRES_PORT` (за замовчуванням 55432) |
| Зміни в `db/init/*.sql` не застосовуються | SQL з `db/init` виконується лише при першому створенні тому; `scripts\db-migrate.cmd` або `docker compose down -v` |
| HTTP 429 від Prozorro API | синхронізатор робить повторні спроби з урахуванням `Retry-After`; можна зменшити `SYNC_WORKERS` у `.env` |
| Синхронізацію перервано | просто запустити `scripts\sync.cmd` ще раз — продовжить з місця зупинки |
| Фронтенд довго стартує вперше | контейнер виконує `npm install` (~1–2 хв), далі запуск швидкий |
| Порожні оцінки ризику | після синхронізації виконати `normalize.cmd`, `labels.cmd`, `scores.cmd` |

### Використані джерела / література

- Prozorro API Documentation — https://prozorro-api-docs.readthedocs.io
- Open Contracting Data Standard — https://standard.open-contracting.org
- Red Flags in Public Procurement, Open Contracting Partnership — https://www.open-contracting.org/redflags
- Наказ Мінфіну від 27.09.2024 № 476 (методика автоматичних індикаторів ризиків)
- PostgreSQL 16 Documentation — https://www.postgresql.org/docs/16/
- FastAPI — https://fastapi.tiangolo.com
- React — https://react.dev, Vite — https://vite.dev
- Docker Compose — https://docs.docker.com/compose/
- scikit-learn — https://scikit-learn.org

Документація етапів: docs/ · схема БД: docs/db-schema.md · текст курсової: coursework/
