# АНОТАЦІЯ

Курсова робота присвячена розробці веб-системи для порівняльного оцінювання ризик-індикаторів публічних закупівель на основі відкритих даних електронної системи Prozorro. Мета роботи – реалізувати повний цикл роботи з відкритими даними (завантаження, зберігання, нормалізація, аналіз, відображення) і перевірити, наскільки поширені ризик-індикатори та композитний ризик-скор узгоджуються з фактичними висновками моніторингів Державної аудиторської служби України (ДАСУ).

Система складається з синхронізатора, який інкрементально завантажує картки закупівель, договорів і моніторингів з API Prozorro, бази даних PostgreSQL з трьома шарами (сирі JSON-документи, нормалізовані таблиці, аналітичні результати), набору з 11 ризик-індикаторів і композитного скору, реалізованих мовою SQL, REST API на FastAPI та вебінтерфейсу на React. Вибірка охоплює 227 791 закупівлю замовників Київської та Львівської областей за 2024–2025 роки, 195 838 договорів і 3 252 моніторинги ДАСУ.

Експериментально встановлено, що на закупівлях, перевірених ДАСУ, композитний скор з офіційними вагами не передбачає висновок моніторингу (AUC 0,44 в обох областях, гірше за випадковий вибір). Стабільно пов’язаний з порушеннями лише індикатор «один учасник». Показано, що причинами є зміщений відбір закупівель на моніторинг і часовий зсув договірних ознак, а ваги, навчені на висновках ДАСУ, працюють помітно краще за експертні. Результати відтворено на двох незалежних регіональних вибірках.

Ключові слова: публічні закупівлі, Prozorro, відкриті дані, ризик-індикатори, червоні прапорці, PostgreSQL, FastAPI, React, ROC AUC.

# ABSTRACT

The course work is devoted to the development of a web system for comparative evaluation of public procurement risk indicators based on open data from the Prozorro e-procurement system. The goal is to implement a full open-data pipeline (ingestion, storage, normalization, analysis, presentation) and to test how well widely used risk indicators and a composite risk score agree with the actual findings of procurement monitoring by the State Audit Service of Ukraine (SASU).

The system consists of a synchronizer that incrementally loads tender, contract and monitoring records from the Prozorro API, a PostgreSQL database with three layers (raw JSON documents, normalized tables, analytical results), a set of 11 risk indicators and a composite score implemented in SQL, a REST API built with FastAPI and a React web interface. The sample covers 227,791 tenders of contracting authorities in Kyiv and Lviv regions for 2024–2025, 195,838 contracts and 3,252 SASU monitorings.

The experiment shows that, among tenders already audited by SASU, the composite score with official weights does not predict the monitoring outcome (AUC 0.44 in both regions, worse than random). Only the single-bidder indicator is consistently associated with violations. The causes are the non-random selection of tenders for monitoring and the timing of contract-stage events; weights learned from SASU findings perform noticeably better than expert weights. The results were replicated on two independent regional samples.

Keywords: public procurement, Prozorro, open data, risk indicators, red flags, PostgreSQL, FastAPI, React, ROC AUC.

# ПЕРЕЛІК УМОВНИХ ПОЗНАЧЕНЬ ТА СКОРОЧЕНЬ

| Скорочення | Значення |
|---|---|
| API | Application Programming Interface – прикладний програмний інтерфейс |
| AUC | Area Under the ROC Curve – площа під ROC-кривою |
| CPV | Common Procurement Vocabulary – єдиний закупівельний словник (ДК 021:2015) |
| CSV | Comma-Separated Values – текстовий табличний формат |
| JSON, JSONB | JavaScript Object Notation; JSONB – двійковий формат JSON у PostgreSQL |
| OCDS | Open Contracting Data Standard – стандарт даних відкритих контрактів |
| OCP | Open Contracting Partnership – Партнерство з відкритих контрактів |
| REST | Representational State Transfer – архітектурний стиль вебсервісів |
| ROC | Receiver Operating Characteristic – робоча характеристика класифікатора |
| SQL | Structured Query Language – мова структурованих запитів |
| UI | User Interface – інтерфейс користувача |
| ДАСУ | Державна аудиторська служба України (Держаудитслужба) |
| ДІ | довірчий інтервал |
| ЄДРПОУ | Єдиний державний реєстр підприємств та організацій України (код юридичної особи) |
| СУБД | система управління базами даних |
