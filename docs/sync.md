# Синхронізатор Prozorro API (ANU-9)

Код: `backend/app/sync/`. Запуск: `scripts\sync.cmd` (або `docker compose exec backend python -m app.sync all`).

## Що робить

| Крок | Стрічка | Відбір | Куди |
|---|---|---|---|
| `tenders` | `public-api.prozorro.gov.ua/api/2.5/tenders` | регіон замовника = Київська обл., рік створення 2024–2025, тип процедури ≠ `reporting` | `raw.tenders` |
| `monitorings` | `audit-api.prozorro.gov.ua/api/2.5/monitorings` | моніторинги тендерів, що вже є в `raw.tenders` | `raw.monitorings` |
| `contracts` | `public-api.prozorro.gov.ua/api/2.5/contracts` | договори з карток наших тендерів (там є зміни до договорів): спершу відсутні тягнуться **напряму за id**, далі стрічка змін лише від моменту прямого завантаження | `raw.contracts` |

Параметри вибірки задаються в `.env` (значення за замовчуванням у `backend/app/config.py`):
`SYNC_REGION`, `SYNC_YEARS`, `SYNC_START`, `SYNC_EXCLUDE_METHOD_TYPES`, `SYNC_WORKERS`.

## Скорочення карток

Середня повна картка тендера займає ~109 КБ, з них ~53 КБ — пропозиції учасників (переважно відповіді на кваліфікаційні критерії та списки файлів) і ~26 КБ — тексти критеріїв. Для індикаторів вони не потрібні, тому перед збереженням синхронізатор прибирає `criteria`, `bids[].requirementResponses` і `bids[].*documents` (замість списків файлів лишається `bids[].documents_count`). Це зменшує базу приблизно втричі. Для карток, збережених до цієї зміни, є `scripts\slim-raw.cmd` (`db/maintenance/slim_raw_tenders.sql`).

## Як працює

1. Стрічка змін іде за `dateModified` сторінками по 1000 записів. Перший запуск починає з `SYNC_START` (2024-01-01).
2. Відбір робиться **прямо за полями стрічки** (`opt_fields=procuringEntity,procurementMethodType,dateCreated,status`), тож повна картка завантажується лише для потрібних тендерів.
3. Повна картка тягнеться, тільки якщо її `dateModified` відрізняється від збереженої (8 паралельних запитів).
4. Після кожної сторінки `next_page.offset` зберігається в `raw.sync_state` → **відновлення після збою** і **інкрементальність**: повторний запуск підтягує лише те, що змінилося.
5. Ретраї з експоненційною паузою на 429 / 5xx / мережевих помилках, з урахуванням `Retry-After`.
6. Кожен запуск пишеться в `raw.ingest_runs` (сторінки, переглянуто, збережено, помилка). `python -m app.sync status` показує підсумок.

## Що з'ясувала розвідка API (29.10.2026)

- Production-хости: `public-api.prozorro.gov.ua`, `audit-api.prozorro.gov.ua` (не sandbox).
- Сторінка стрічки з 1000 записів — менше 1 с.
- `opt_fields` підтримує `procuringEntity`, `procurementMethodType`, `status`, `dateCreated`, `tenderID`; **не** підтримує `date`, `value`, `mainProcurementCategory`.
- `offset` приймає дату ISO 8601 або Unix-час — можна стартувати з довільної дати.
- Частка тендерів Київської обл. у стрічці ≈ 12%.
- Регіону немає в картці моніторингу, тому моніторинги відбираємо за `tender_id`.

## Перевірка

Логіку перевірено на імітації API (вбудований HTTP-сервер) і PostgreSQL 16: правильний відбір за регіоном/роком/типом, повтор після 503, відновлення з offset, повторний запуск без зайвих завантажень.
