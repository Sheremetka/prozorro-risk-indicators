# prozorro-risk-indicators

Курсова: веб-система порівняльного оцінювання ризик-індикаторів публічних закупівель (Prozorro, E-Data).

## Стек

- **PostgreSQL 16** — сховище (схеми `raw` / `core` / `analytics`)
- **FastAPI** — бекенд (REST API для інтерфейсу: `backend/app/api.py`)
- **React + Vite** — веб-інтерфейс (`frontend/`)
- **Docker Compose** — локальний запуск

## Структура

```
docker-compose.yml     PostgreSQL + бекенд
.env.example           шаблон змінних оточення
backend/               FastAPI-застосунок (Python)
  app/main.py          ендпоінт /health (перевіряє з'єднання з БД)
frontend/              веб-інтерфейс (React): огляд, список тендерів, картка тендера
notebooks/             Jupyter-ноутбуки для аналізу даних
docs/                  матеріали курсової
db/init/                SQL схеми БД: raw / core / analytics (docs/db-schema.md)
scripts/               службові скрипти (міграції, збір даних)
data/dumps/            сюди класти дампи (у git не потрапляють)
```

## Запуск

```bash
cp .env.example .env          # за потреби змініть пароль
docker compose up -d --build
```

Перевірка: відкрийте http://localhost:8000/health — має бути `"status": "ok"` і перелік схем `raw`, `core`, `analytics`.
**Веб-інтерфейс: http://localhost:5173** (перший запуск фронтенду встановлює залежності, ~1–2 хв).
Документація API: http://localhost:8000/docs

База доступна ззовні (DBeaver, pgAdmin, psql) на `localhost:55432`: нестандартний порт, щоб не конфліктувати з іншими локальними PostgreSQL. Змінюється через `POSTGRES_PORT` у `.env`.

> SQL зі `db/init/` автоматично виконується лише при першому створенні тому БД.
> Щоб застосувати зміни схеми до наявної бази: `scripts\db-migrate.cmd` (файли ідемпотентні).
> Щоб перестворити базу з нуля: `docker compose down -v && docker compose up -d --build`.

Схема БД та ER-діаграма: [docs/db-schema.md](docs/db-schema.md).

## Завантаження даних

```bat
scripts\sync.cmd          :: тендери → моніторинги ДАСУ → договори (Київська і Львівська обл., 2024–2025)
scripts\add-region.cmd    :: дозавантажити новий регіон і все перерахувати (ANU-21)
scripts\sync.cmd status   :: що вже завантажено
```

Запуск можна перервати будь-коли: наступний продовжить з місця зупинки. Деталі: [docs/sync.md](docs/sync.md).

## Відновлення дампа texty

Покладіть файл дампа (~400 МБ) у `data/dumps/`, він змонтований у контейнер БД як `/dumps`.

Для дампа у custom-форматі (`.dump`, `.backup`):

```bash
docker compose exec db pg_restore -U prozorro -d prozorro --no-owner --no-privileges /dumps/<файл>.dump
```

Для текстового SQL (`.sql.gz`):

```bash
gunzip -c data/dumps/<файл>.sql.gz | docker compose exec -T db psql -U prozorro -d prozorro
```

`data/dumps/` і `.env` додані в `.gitignore`, тож дамп і паролі в репозиторій не потраплять.
