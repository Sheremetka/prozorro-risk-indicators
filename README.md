# 📘 Prozorro Risk Indicators

> Веб-система порівняльного оцінювання ризик-індикаторів публічних закупівель на основі відкритих даних Prozorro: збирає закупівлі, договори й моніторинги ДАСУ, рахує 11 ризик-індикаторів та оцінку ризику з поясненням і перевіряє їх на висновках Державної аудиторської служби.

---

## 👤 Автор

- **ПІБ**: Шеремета Анна Ігорівна
- **Група**: ФеІ-23
- **Спеціальність**: F3 Комп’ютерні науки
- **Кафедра**: системного проектування, факультет електроніки та комп’ютерних технологій, ЛНУ імені Івана Франка
- **Керівник**: Каськун Олег Данилович, асистент
- **Дата виконання**: 14.12.2026

---

## 📌 Загальна інформація

- **Тип проєкту**: вебзастосунок (аналітична панель) + конвеєр обробки відкритих даних
- **Мови програмування**: Python 3.12, SQL (PostgreSQL), JavaScript (React, JSX)
- **Фреймворки / бібліотеки**: FastAPI, SQLAlchemy, psycopg 3, React 18, React Router 6, Vite 5, pandas, scikit-learn, SciPy, Matplotlib
- **База даних**: PostgreSQL 16 (схеми `raw` / `core` / `analytics`)
- **Розгортання**: Docker Compose (сервіси `db`, `backend`, `frontend`)
- **Дані**: Prozorro API (`public-api.prozorro.gov.ua`, `audit-api.prozorro.gov.ua`) — Київська та Львівська області, 2024–2025: 227 791 закупівля, 195 838 договорів, 3 252 моніторинги ДАСУ

---

## 🧠 Опис функціоналу

- 🔄 Інкрементальна синхронізація з Prozorro API з відновленням після збою і дозавантаженням нових регіонів
- 🗄️ Зберігання вихідних карток у JSONB і нормалізація в 9 реляційних таблиць з перевіркою якості даних
- 🚩 11 ризик-індикаторів (ДАСУ RISK-*, Open Contracting Red Flags) з текстовим поясненням кожного спрацювання
- 📊 Композитна оцінка ризику 0–100 (зважена і проста) та рівні ризику: високий / середній / низький
- 🌐 REST API на FastAPI з фільтрами, сортуванням, посторінковим виведенням і документацією OpenAPI
- 🖥️ Вебінтерфейс: огляд регіону, список закупівель із фільтрами, картка закупівлі з поясненням оцінки, рейтинг замовників, порівняння регіонів, результати експерименту, методика індикаторів; темна і світла теми, мобільна версія
- 🧪 Експеримент: lift, ROC AUC, бутстреп, логістична регресія, Precision@k — порівняння індикаторів із висновками ДАСУ для двох регіонів

---

## 🧱 Опис основних класів / файлів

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

---

## ▶️ Як запустити проєкт "з нуля"

### 1. Встановлення інструментів

- Docker Desktop 4.x (Docker Engine 24+, Docker Compose v2)
- Git 2.x
- ~10 ГБ вільного місця на диску для двох регіонів
- (для повторення експерименту) Python 3.12 з `pandas`, `scikit-learn`, `scipy`, `matplotlib`

Python і Node.js локально не потрібні: серверна частина і фронтенд працюють у контейнерах.

### 2. Клонування репозиторію

```bash
git clone https://github.com/Sheremetka/prozorro-risk-indicators.git
cd prozorro-risk-indicators
```

### 3. Встановлення залежностей

Залежності встановлюються автоматично під час першого запуску контейнерів: `backend/requirements.txt` — під час збирання образу, `frontend/package.json` — командою `npm install` у контейнері `frontend`.

### 4. Створення `.env` файлу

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

### 5. Запуск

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

---

## 🔌 API приклади

### 🩺 Стан сервісу

**GET /health** — перевіряє з’єднання з БД і наявність схем `raw`, `core`, `analytics`.

### 📊 Огляд регіону

**GET /api/overview?region=Київська область**

Кількість закупівель, розподіл за рівнями ризику, частота спрацювань індикаторів.

### 📋 Список закупівель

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

### 🧾 Картка закупівлі

**GET /api/tenders/{tender_id}** — закупівля, індикатори з поясненням і внеском в оцінку, пропозиції учасників, договори зі змінами, моніторинги ДАСУ.

### 🏢 Замовники

**GET /api/buyers?region=Львівська область&min_tenders=20&limit=50** — рейтинг замовників за кількістю високоризикових закупівель.

### 🧪 Експеримент

**GET /api/experiment** — результати експерименту для кожного регіону (lift, AUC, Precision@k).

### 📚 Довідники

**GET /api/meta** — індикатори (назва, опис, вага), типи процедур, регіони, роки.

---

## 🖱️ Інструкція для користувача

1. **Огляд** — ключові показники регіону, найризиковіші закупівлі з порушеннями ДАСУ, розподіл рівнів ризику, «сила сигналу» індикаторів.
   - Перемикач `Обидві / Київська / Львівська` у правому верхньому куті змінює регіон.
2. **Закупівлі** — пошук за кодом або назвою, швидкі фільтри (рівень ризику, порушення ДАСУ), кнопка `Більше фільтрів` (замовник, суми, дати, процедура, індикатори). Сортування — за заголовком стовпця; стан фільтрів зберігається в адресі сторінки.
3. **Картка закупівлі** (клік по рядку) — оцінка ризику, ключові факти, хронологія, блок «Чому така оцінка» з поясненням кожного індикатора, моніторинг ДАСУ, пропозиції учасників, договір зі змінами, посилання на Prozorro.
4. **Замовники** — рейтинг замовників; клік по назві відкриває його закупівлі.
5. **Порівняння регіонів** — обсяги і частота індикаторів у двох областях.
6. **Експеримент** і **Методика** — результати дослідження та опис, джерело й вага кожного індикатора.
7. Перемикач `Світла тема` у бічному меню змінює тему оформлення.

---

## 📷 Приклади / скриншоти

| Огляд | Список закупівель |
|---|---|
| ![Огляд](screenshots/overview.png) | ![Закупівлі](screenshots/list.png) |

| Картка закупівлі | Чому така оцінка |
|---|---|
| ![Картка](screenshots/tender_top.png) | ![Пояснення](screenshots/tender_why.png) |

| Порівняння регіонів | Експеримент |
|---|---|
| ![Регіони](screenshots/regions.png) | ![Експеримент](screenshots/experiment.png) |

| Темна тема | Мобільна версія |
|---|---|
| ![Темна тема](screenshots/dark.png) | ![Мобільна](screenshots/mobile.png) |

---

## 🧪 Проблеми і рішення

| Проблема | Рішення |
|---|---|
| Порт 5432 зайнятий іншим PostgreSQL | у `.env` змінити `POSTGRES_PORT` (за замовчуванням 55432) |
| Зміни в `db/init/*.sql` не застосовуються | SQL з `db/init` виконується лише при першому створенні тому; `scripts\db-migrate.cmd` або `docker compose down -v` |
| HTTP 429 від Prozorro API | синхронізатор робить повторні спроби з урахуванням `Retry-After`; можна зменшити `SYNC_WORKERS` у `.env` |
| Синхронізацію перервано | просто запустити `scripts\sync.cmd` ще раз — продовжить з місця зупинки |
| Фронтенд довго стартує вперше | контейнер виконує `npm install` (~1–2 хв), далі запуск швидкий |
| Порожні оцінки ризику | після синхронізації виконати `normalize.cmd`, `labels.cmd`, `scores.cmd` |

---

## 🧾 Використані джерела / література

- Prozorro API Documentation — https://prozorro-api-docs.readthedocs.io
- Open Contracting Data Standard — https://standard.open-contracting.org
- Red Flags in Public Procurement, Open Contracting Partnership — https://www.open-contracting.org/redflags
- Наказ Мінфіну від 27.09.2024 № 476 (методика автоматичних індикаторів ризиків)
- PostgreSQL 16 Documentation — https://www.postgresql.org/docs/16/
- FastAPI — https://fastapi.tiangolo.com
- React — https://react.dev, Vite — https://vite.dev
- Docker Compose — https://docs.docker.com/compose/
- scikit-learn — https://scikit-learn.org

Документація етапів: [docs/](docs/) · схема БД: [docs/db-schema.md](docs/db-schema.md) · текст курсової: [coursework/](coursework/)
