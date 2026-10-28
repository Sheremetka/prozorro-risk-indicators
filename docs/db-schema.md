# Схема бази даних (ANU-8)

Три шари в одній базі PostgreSQL 16:

| Схема | Призначення | Таблиці |
|---|---|---|
| `raw` | сирі картки з Prozorro API як є (JSONB), стан синхронізації | `tenders`, `contracts`, `monitorings`, `sync_state`, `ingest_runs` |
| `core` | нормалізовані сутності для запитів індикаторів | `buyers`, `suppliers`, `tenders`, `tender_items`, `bids`, `awards`, `contracts`, `contract_changes`, `monitorings` |
| `analytics` | результати аналізу | `indicators`, `indicator_results`, `risk_scores` |

Потік даних: **API → `raw` (як є) → нормалізація → `core` → розрахунок → `analytics`**.
Зберігання сирого JSON дозволяє перерахувати `core` без повторного звернення до API, якщо зміниться логіка нормалізації.

SQL: `db/init/01_schemas.sql`, `02_core.sql`, `03_analytics.sql`. Файли ідемпотентні.
Застосувати до наявної бази: `scripts\db-migrate.cmd`. На новому томі вони виконуються автоматично.

## ER-діаграма (шари core та analytics)

![ER-діаграма](er-diagram.png)

```mermaid
erDiagram
    BUYERS ||--o{ TENDERS : "оголошує"
    TENDERS ||--|{ TENDER_ITEMS : "містить"
    TENDERS ||--o{ BIDS : "отримує"
    TENDERS ||--o{ AWARDS : "має рішення"
    TENDERS ||--o{ CONTRACTS : "завершується"
    TENDERS ||--o{ MONITORINGS : "перевіряється ДАСУ"
    SUPPLIERS ||--o{ BIDS : "подає"
    SUPPLIERS ||--o{ AWARDS : "визнаний переможцем"
    SUPPLIERS ||--o{ CONTRACTS : "підписує"
    CONTRACTS ||--o{ CONTRACT_CHANGES : "змінюється"
    TENDERS ||--o{ INDICATOR_RESULTS : "оцінюється"
    INDICATORS ||--o{ INDICATOR_RESULTS : "спрацьовує"
    TENDERS ||--o| RISK_SCORES : "має скор"

    BUYERS {
        text edrpou PK
        text name
        text kind
        text region
    }
    SUPPLIERS {
        text edrpou PK
        text name
        text scheme
        text region
    }
    TENDERS {
        text id PK
        text tender_code UK
        text status
        text procurement_method_type
        text cpv
        text cpv_group
        numeric expected_value
        text buyer_edrpou FK
        text region
        timestamptz date_published
        timestamptz tender_period_end
        int number_of_bids
    }
    TENDER_ITEMS {
        text tender_id PK,FK
        text item_id PK
        text cpv
        numeric quantity
    }
    BIDS {
        text id PK
        text tender_id FK
        text supplier_edrpou FK
        numeric amount
        text status
    }
    AWARDS {
        text id PK
        text tender_id FK
        text bid_id
        text supplier_edrpou FK
        numeric amount
        text status
    }
    CONTRACTS {
        text id PK
        text tender_id FK
        text supplier_edrpou FK
        numeric amount_initial
        numeric amount
        timestamptz date_signed
    }
    CONTRACT_CHANGES {
        text id PK
        text contract_id FK
        timestamptz date_signed
        text_array rationale_types
    }
    MONITORINGS {
        text id PK
        text tender_id
        text status
        bool violation_occurred
        text_array reasons
    }
    INDICATORS {
        text code PK
        text name
        numeric weight
    }
    INDICATOR_RESULTS {
        text tender_id PK,FK
        text indicator_code PK,FK
        bool triggered
        numeric value
        jsonb details
    }
    RISK_SCORES {
        text tender_id PK,FK
        numeric score
        jsonb components
    }
```

## Рішення щодо проєктування

- **Ключі** — внутрішні id Prozorro (32 hex), бо вони стабільні й однакові в усіх API. Людський код `UA-2024-...` зберігаємо окремо (`tender_code`).
- **Учасники** ідентифікуються за ЄДРПОУ/РНОКПП (`identifier.id`). На ньому побудовані індикатори повторюваних переможців, пов'язаних учасників тощо.
- **`cpv_group`** — обчислювана колонка (перші 3 цифри CPV), щоб порівнювати ціни й конкуренцію в межах однорідних закупівель.
- **`region`** дублюється в `tenders`, щоб фільтри за вибіркою не потребували join із `buyers`.
- **`core.monitorings` без FK на тендери**: моніторинг може стосуватися закупівлі, якої ще немає в `core.tenders`.
- **Мітка** — `violation_occurred` з `conclusion.violationOccurred`, не статус моніторингу (див. `sample-selection.md`).
- **Договори та зміни** беруться з окремого contracting API, бо в картці тендера змін до договорів немає.
- **Індекси** підібрані під типові запити індикаторів: замовник, постачальник, дата, CPV, тип процедури, регіон.
