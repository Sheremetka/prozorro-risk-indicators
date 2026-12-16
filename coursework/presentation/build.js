const pptxgen = require('pptxgenjs');
const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE';
pres.title = 'Веб-система порівняльного оцінювання ризик-індикаторів публічних закупівель';
pres.author = 'Анна Шеремета';
pres.theme = { headFontFace: 'Times New Roman', bodyFontFace: 'Times New Roman' };

const F = 'Times New Roman';
const INK = '1F2328', MUTED = '5F6670', RED = 'B5122B', TINT = 'FBF1F2', LINE = 'C9CDD2', SOFT = 'F5F6F7';
const W = 13.333, M = 0.6;

pres.defineSlideMaster({
  title: 'CONTENT',
  background: { color: 'FFFFFF' },
  objects: [],
  slideNumber: { x: 12.33, y: 6.95, w: 0.6, h: 0.35, fontFace: F, fontSize: 14, color: MUTED, align: 'right' },
  placeholders: [],
});

const title = (s, t) => s.addText(t, { x: M, y: 0.35, w: W - 2 * M, h: 0.85, fontFace: F, fontSize: 32, bold: true, color: INK, margin: 0, valign: 'middle', isTextBox: true });
const cap = (s, t, x, y, w) => s.addText(t, { x, y, w, h: 0.35, fontFace: F, fontSize: 14, color: MUTED, align: 'center', margin: 0, isTextBox: true });
const bullets = (s, items, o) => s.addText(items.map((t, i) => {
  const runs = Array.isArray(t) ? t : [{ text: t }];
  return runs.map((r, j) => ({ text: r.text, options: { bold: r.bold, color: r.color || INK, bullet: j === 0 ? { indent: 22 } : undefined, breakLine: j === runs.length - 1 && i < items.length - 1, paraSpaceAfter: 10 } }));
}).flat(), Object.assign({ fontFace: F, fontSize: 22, color: INK, valign: 'top', margin: 0, isTextBox: true }, o));

const box = (s, x, y, w, h, o = {}) => s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.08, fill: { color: o.fill || 'FFFFFF' }, line: { color: o.line || LINE, width: o.lw || 1 } });
const arrow = (s, x1, y1, x2, y2, o = {}) => s.addShape(pres.shapes.LINE, { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1) || 0.0001, h: Math.abs(y2 - y1) || 0.0001, flipH: x2 < x1, flipV: y2 < y1, line: { color: o.color || '7A8088', width: o.w || 1.5, endArrowType: o.noArrow ? undefined : 'triangle' } });

// 1 — титульний
{
  const s = pres.addSlide({ masterName: 'CONTENT' });
  s.addImage({ path: 'logo_lnu.png', x: 0.6, y: 0.45, w: 2.63, h: 0.9 });
  s.addImage({ path: 'logo_fac.png', x: 10.43, y: 0.35, w: 2.3, h: 0.97 });
  s.addText([{ text: 'Львівський національний університет імені Івана Франка', options: { breakLine: true } }, { text: 'Кафедра системного проектування' }],
    { x: 3.4, y: 0.4, w: 6.9, h: 1.0, fontFace: F, fontSize: 20, color: INK, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
  s.addText('Веб-система порівняльного оцінювання ризик-індикаторів публічних закупівель на основі відкритих даних Prozorro',
    { x: 1.2, y: 2.15, w: 10.9, h: 1.7, fontFace: F, fontSize: 34, bold: true, color: INK, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
  s.addText('Курсова робота з дисципліни «Бази даних»', { x: 1.2, y: 3.95, w: 10.9, h: 0.5, fontFace: F, fontSize: 22, color: RED, align: 'center', margin: 0, isTextBox: true });
  s.addText([
    { text: 'Виконала:', options: { bold: true, breakLine: true } },
    { text: 'студентка 2 курсу, група ФеІ-23', options: { breakLine: true } },
    { text: 'спеціальність F3 Комп’ютерні науки', options: { breakLine: true } },
    { text: 'Анна Шеремета', options: { breakLine: true } },
    { text: 'Науковий керівник:', options: { bold: true, breakLine: true } },
    { text: 'асистент Олег Каськун' },
  ], { x: 7.9, y: 4.75, w: 4.83, h: 2.1, fontFace: F, fontSize: 20, color: INK, align: 'right', valign: 'top', margin: 0, isTextBox: true });
  s.addText('Львів – 2026', { x: M, y: 6.45, w: 3, h: 0.4, fontFace: F, fontSize: 20, color: MUTED, margin: 0, isTextBox: true });
  s.addNotes('Добрий день. Мене звати Анна Шеремета, група ФеІ-23. Тема моєї курсової роботи — веб-система порівняльного оцінювання ризик-індикаторів публічних закупівель на основі відкритих даних Prozorro. Науковий керівник — асистент Олег Каськун.');
}

// 2 — зміст
{
  const s = pres.addSlide({ masterName: 'CONTENT' });
  title(s, 'Зміст');
  const items = ['Актуальність, мета і завдання', 'Аналоги', 'Технології та архітектура', 'База даних: ER-модель, SQL, тестування', 'Демонстрація роботи (відео)', 'Результати експерименту', 'Висновки та репозиторій'];
  items.forEach((t, i) => {
    const col = i < 4 ? 0 : 1, row = i < 4 ? i : i - 4;
    const x = M + col * 6.2, y = 1.6 + row * 1.2;
    s.addShape(pres.shapes.OVAL, { x, y: y + 0.07, w: 0.66, h: 0.66, fill: { color: i === 5 ? RED : 'FFFFFF' }, line: { color: RED, width: 1.5 } });
    s.addText(String(i + 1), { x, y: y + 0.07, w: 0.66, h: 0.66, fontFace: F, fontSize: 22, bold: true, color: i === 5 ? 'FFFFFF' : RED, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
    s.addText(t, { x: x + 0.9, y, w: 5.1, h: 0.8, fontFace: F, fontSize: 22, color: INK, valign: 'middle', margin: 0, isTextBox: true });
  });
  s.addNotes('План виступу: актуальність і мета, аналоги, технології й архітектура, база даних, демонстрація роботи, результати експерименту і висновки.');
}

// 3 — актуальність, мета, завдання
{
  const s = pres.addSlide({ masterName: 'CONTENT' });
  title(s, 'Актуальність і мета роботи');
  bullets(s, [
    'Prozorro відкрито публікує всі закупівлі та висновки перевірок ДАСУ',
    'ДАСУ відбирає закупівлі на перевірку за ризик-індикаторами з експертними вагами',
    'Чи справді індикатори вказують на порушення, перевіряють рідко',
    [{ text: 'Мета: ', bold: true, color: RED }, { text: 'вебсистема, що обчислює індикатори й оцінку ризику та порівнює їх із висновками ДАСУ' }],
  ], { x: M, y: 1.45, w: 7.6, h: 3.6 });
  const stats = [['227 791', 'закупівля, 2 області'], ['3 245', 'перевірок ДАСУ з висновком'], ['11', 'ризик-індикаторів']];
  stats.forEach(([n, l], i) => {
    const y = 1.45 + i * 1.22;
    box(s, 8.75, y, 3.98, 1.05, { fill: TINT, line: TINT });
    s.addText(n, { x: 8.95, y, w: 1.85, h: 1.05, fontFace: F, fontSize: 32, bold: true, color: RED, valign: 'middle', margin: 0, isTextBox: true });
    s.addText(l, { x: 10.8, y, w: 1.85, h: 1.05, fontFace: F, fontSize: 20, color: INK, valign: 'middle', margin: 0, isTextBox: true });
  });
  const steps = ['Завантажити дані', 'Спроєктувати БД', 'Індикатори в SQL', 'ППІ і вебінтерфейс', 'Експеримент'];
  s.addText('Завдання', { x: M, y: 5.2, w: 3, h: 0.4, fontFace: F, fontSize: 20, bold: true, color: MUTED, margin: 0, isTextBox: true });
  steps.forEach((t, i) => {
    const x = M + i * 2.45;
    s.addShape(pres.shapes.CHEVRON, { x, y: 5.7, w: 2.35, h: 0.9, fill: { color: i === 4 ? RED : 'EEF0F2' }, line: { color: i === 4 ? RED : 'EEF0F2' } });
    s.addText(t, { x: x + 0.35, y: 5.7, w: 1.75, h: 0.9, fontFace: F, fontSize: 18, bold: i === 4, color: i === 4 ? 'FFFFFF' : INK, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
  });
  s.addNotes('Усі державні закупівлі України проходять через Prozorro, а дані, зокрема висновки перевірок Державної аудиторської служби, відкриті. ДАСУ відбирає закупівлі для перевірки за автоматичними ризик-індикаторами, але наскільки ці індикатори справді вказують на порушення, майже не перевіряють. Тому мета роботи — створити систему, яка рахує індикатори та оцінку ризику і порівнює їх із фактичними висновками ДАСУ. Для цього я завантажила дані, спроєктувала базу, реалізувала індикатори в SQL, зробила вебінтерфейс і провела експеримент.');
}

// 4 — аналоги
{
  const s = pres.addSlide({ masterName: 'CONTENT' });
  title(s, 'Аналоги');
  const hdr = (t) => ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: INK } } });
  const rows = [
    [hdr('Рішення'), hdr('Що робить'), hdr('Чого бракує')],
    ['Система ризиків ДАСУ', 'Автоматичні індикатори для відбору на моніторинг', 'Результати по закупівлях не публікуються, ефективність не оцінено'],
    ['DOZORRO', 'Громадський моніторинг, відгуки', 'Не порівнює індикатори з висновками'],
    ['BI Prozorro', 'Агреговані показники закупівель', 'Немає індикаторів ризику'],
    ['Red Flags OCP, Cardinal', 'Стандартний набір «червоних прапорців»', 'Немає зв’язку з висновками ДАСУ'],
  ];
  s.addTable(rows, { x: M, y: 1.45, w: W - 2 * M, colW: [3.1, 4.4, 4.633], fontFace: F, fontSize: 20, color: INK, border: { type: 'solid', color: LINE, pt: 1 }, valign: 'middle', margin: [0.06, 0.12, 0.06, 0.12], rowH: [0.55, 0.85, 0.62, 0.62, 0.62] });
  box(s, M, 5.55, W - 2 * M, 0.95, { fill: TINT, line: TINT });
  s.addText([{ text: 'Відмінність проєкту: ', options: { bold: true, color: RED } }, { text: 'індикатори перевіряються на фактичних висновках ДАСУ у двох регіонах' }],
    { x: M + 0.3, y: 5.55, w: W - 2 * M - 0.6, h: 0.95, fontFace: F, fontSize: 22, color: INK, valign: 'middle', margin: 0, isTextBox: true });
  s.addNotes('Аналогів кілька. Сама ДАСУ має систему індикаторів, але результати для окремих закупівель не публікує. DOZORRO і BI Prozorro показують дані й відгуки, а міжнародний стандарт Red Flags пропонує набір прапорців. Але ніхто з них не перевіряє, чи прапорці збігаються з реальними висновками перевірок. У моїй роботі саме це — головне.');
}

// 5 — технології
{
  const s = pres.addSlide({ masterName: 'CONTENT' });
  title(s, 'Технології');
  const cards = [
    ['Python 3', 'Модуль синхронізації з ППІ Prozorro'],
    ['PostgreSQL 16', '3 схеми, індикатори й оцінка засобами SQL'],
    ['FastAPI', 'ППІ у стилі REST, 7 кінцевих точок'],
    ['React 18 + Vite', '7 сторінок, темна і світла теми'],
    ['Docker Compose', 'Запуск усієї системи однією командою'],
    ['pandas, scikit-learn', 'Статистичний експеримент'],
  ];
  cards.forEach(([h, t], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = M + col * 4.1, y = 1.55 + row * 2.45, w = 3.85, hh = 2.15;
    box(s, x, y, w, hh, { fill: i === 1 ? TINT : SOFT, line: i === 1 ? RED : SOFT, lw: i === 1 ? 1.5 : 1 });
    s.addText(h, { x: x + 0.3, y: y + 0.25, w: w - 0.6, h: 0.6, fontFace: F, fontSize: 26, bold: true, color: i === 1 ? RED : INK, margin: 0, isTextBox: true });
    s.addText(t, { x: x + 0.3, y: y + 0.95, w: w - 0.6, h: 1.0, fontFace: F, fontSize: 20, color: INK, valign: 'top', margin: 0, isTextBox: true });
  });
  s.addNotes('Дані завантажує модуль на Python. Основа системи — СКБД PostgreSQL: усі індикатори й оцінка ризику написані мовою SQL. Серверна частина на FastAPI віддає дані через ППІ, клієнтська — на React. Усе запускається в Docker однією командою, а експеримент виконано на pandas і scikit-learn.');
}

// 6 — архітектура
{
  const s = pres.addSlide({ masterName: 'CONTENT' });
  title(s, 'Архітектура системи');
  const node = (x, y, w, h, t, sub, o = {}) => {
    box(s, x, y, w, h, o);
    s.addText([{ text: t, options: { bold: true, breakLine: !!sub } }].concat(sub ? [{ text: sub, options: { fontSize: 15, color: MUTED } }] : []),
      { x: x + 0.08, y, w: w - 0.16, h, fontFace: F, fontSize: 18, color: INK, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
  };
  node(0.6, 1.75, 2.0, 0.95, 'ППІ Prozorro', 'закупівлі, договори');
  node(0.6, 3.05, 2.0, 0.95, 'ППІ ДАСУ', 'моніторинги');
  node(3.1, 2.4, 2.0, 0.95, 'Модуль синхронізації', 'Python');
  box(s, 5.55, 1.5, 3.1, 4.0, { fill: TINT, line: RED, lw: 1.5 });
  s.addText('PostgreSQL 16', { x: 5.55, y: 1.55, w: 3.1, h: 0.45, fontFace: F, fontSize: 18, bold: true, color: RED, align: 'center', margin: 0, isTextBox: true });
  node(5.85, 2.05, 2.5, 0.8, 'raw', 'вихідні картки JSONB');
  node(5.85, 3.25, 2.5, 0.8, 'core', '9 нормалізованих таблиць');
  node(5.85, 4.45, 2.5, 0.8, 'analytics', 'індикатори, оцінка ризику');
  node(9.15, 2.4, 1.9, 0.95, 'Серверна частина', 'FastAPI');
  node(11.35, 2.4, 1.4, 0.95, 'Клієнт', 'React');
  node(9.15, 4.45, 1.9, 0.8, 'Експеримент', 'scikit-learn');
  arrow(s, 2.6, 2.22, 3.1, 2.75); arrow(s, 2.6, 3.52, 3.1, 3.0);
  arrow(s, 5.1, 2.87, 5.85, 2.45);
  arrow(s, 7.1, 2.85, 7.1, 3.25); arrow(s, 7.1, 4.05, 7.1, 4.45);
  arrow(s, 8.35, 3.65, 9.15, 3.05); arrow(s, 8.35, 4.85, 9.15, 4.85);
  arrow(s, 11.05, 2.87, 11.35, 2.87);
  s.addText('SQL', { x: 7.2, y: 2.85, w: 0.8, h: 0.4, fontFace: F, fontSize: 14, color: MUTED, margin: 0, isTextBox: true });
  s.addText('SQL', { x: 7.2, y: 4.05, w: 0.8, h: 0.4, fontFace: F, fontSize: 14, color: MUTED, margin: 0, isTextBox: true });
  s.addText('JSON', { x: 10.93, y: 2.0, w: 0.7, h: 0.35, fontFace: F, fontSize: 14, color: MUTED, margin: 0, isTextBox: true });
  s.addText('CSV', { x: 8.5, y: 4.45, w: 0.6, h: 0.35, fontFace: F, fontSize: 14, color: MUTED, margin: 0, isTextBox: true });
  s.addShape(pres.shapes.RECTANGLE, { x: 2.9, y: 1.3, w: 9.95, h: 4.35, fill: { type: 'none' }, line: { color: '9AA0A6', width: 1, dashType: 'dash' } });
  s.addText('Docker Compose', { x: 3.1, y: 5.2, w: 2.2, h: 0.4, fontFace: F, fontSize: 15, color: MUTED, margin: 0, isTextBox: true });
  cap(s, 'Рисунок 1 – Архітектура системи: дані проходять шари raw → core → analytics', M, 5.95, W - 2 * M);
  s.addNotes('Архітектура: модуль синхронізації забирає дані з двох ППІ Prozorro і кладе їх у базу. База має три шари: raw — вихідні документи як є, core — нормалізовані таблиці, analytics — результати індикаторів і оцінка ризику. Переходи між шарами — це SQL-сценарії, тож будь-яке правило можна змінити й перерахувати без повторного завантаження. Серверна частина віддає дані у форматі JSON клієнту на React, а для експерименту дані вивантажуються в CSV.');
}

// 7 — ER
{
  const s = pres.addSlide({ masterName: 'CONTENT' });
  title(s, 'Структура бази даних');
  const T = {};
  const tbl = (k, x, y, keys, o = {}) => {
    const w = o.w || 2.3, h = 0.95;
    box(s, x, y, w, h, { fill: o.an ? TINT : 'FFFFFF', line: o.an ? RED : '6B7178', lw: o.main ? 2 : 1.25 });
    s.addText([{ text: k, options: { bold: true, breakLine: true, fontSize: 18 } }, { text: keys, options: { fontSize: 13, color: MUTED } }],
      { x: x + 0.05, y, w: w - 0.1, h, fontFace: F, color: INK, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
    T[k] = { x, y, w, h, cx: x + w / 2, cy: y + h / 2 };
  };
  tbl('buyers', 0.6, 1.5, 'PK edrpou');
  tbl('tenders', 3.55, 1.5, 'PK id · FK buyer_edrpou', { w: 3.1, main: true });
  tbl('monitorings', 7.9, 1.5, 'FK tender_id');
  tbl('tender_items', 0.6, 3.25, 'FK tender_id');
  tbl('bids', 3.05, 3.25, 'FK tender_id, supplier');
  tbl('awards', 5.5, 3.25, 'FK tender_id, bid_id');
  tbl('contracts', 7.9, 3.25, 'FK tender_id');
  tbl('suppliers', 4.27, 5.0, 'PK edrpou');
  tbl('contract_changes', 7.9, 5.0, 'FK contract_id');
  tbl('indicators', 10.45, 1.5, 'PK code · weight', { an: true });
  tbl('indicator_results', 10.45, 3.25, 'FK tender_id, code', { an: true });
  tbl('risk_scores', 10.45, 5.0, 'FK tender_id', { an: true });
  const L = (x1, y1, x2, y2) => arrow(s, x1, y1, x2, y2, { noArrow: true, w: 1.25, color: '6B7178' });
  L(T.buyers.x + T.buyers.w, T.buyers.cy, T.tenders.x, T.tenders.cy);
  L(T.tenders.x + T.tenders.w, T.tenders.cy, T.monitorings.x, T.monitorings.cy);
  const by = T.tenders.y + T.tenders.h, busY = 2.85;
  L(T.tenders.cx, by, T.tenders.cx, busY);
  L(T.tender_items.cx, busY, T.contracts.cx, busY);
  ['tender_items', 'bids', 'awards', 'contracts'].forEach(k => L(T[k].cx, busY, T[k].cx, T[k].y));
  L(T.contracts.cx, T.contracts.y + T.contracts.h, T.contracts.cx, T.contract_changes.y);
  L(T.bids.cx, T.bids.y + T.bids.h, T.suppliers.cx - 0.5, T.suppliers.y);
  L(T.awards.cx, T.awards.y + T.awards.h, T.suppliers.cx + 0.5, T.suppliers.y);
  L(T.indicators.cx, T.indicators.y + T.indicators.h, T.indicators.cx, T.indicator_results.y);
  s.addText('схема core', { x: 0.6, y: 6.05, w: 3, h: 0.35, fontFace: F, fontSize: 15, color: MUTED, margin: 0, isTextBox: true });
  s.addText('схема analytics (зв’язок з tenders за tender_id)', { x: 8.2, y: 6.05, w: 4.53, h: 0.35, fontFace: F, fontSize: 15, color: RED, align: 'right', margin: 0, isTextBox: true });
  cap(s, 'Рисунок 2 – Спрощена ER-діаграма: зв’язки «один до багатьох», PK, FK, UNIQUE, CHECK', M, 6.45, W - 2 * M);
  s.addNotes('Це спрощена ER-діаграма. Центральна таблиця — tenders, закупівлі. До неї зв’язком «один до багатьох» через tender_id прив’язані предмети закупівлі, пропозиції, рішення про переможця, договори та перевірки ДАСУ, а до договорів — їхні зміни. Замовники й учасники винесені в окремі таблиці за кодом ЄДРПОУ, тобто дані нормалізовані. Цілісність забезпечують первинні й зовнішні ключі, обмеження UNIQUE і CHECK. Справа — аналітичний шар: довідник індикаторів, результати по кожній закупівлі та підсумкова оцінка ризику.');
}

// 8 — SQL і тестування
{
  const s = pres.addSlide({ masterName: 'CONTENT' });
  title(s, 'Приклад SQL і тестування БД');
  s.addText('Індикатор «Один учасник»', { x: M, y: 1.4, w: 6.6, h: 0.45, fontFace: F, fontSize: 20, bold: true, color: INK, margin: 0, isTextBox: true });
  box(s, M, 1.9, 6.6, 3.1, { fill: SOFT, line: SOFT });
  s.addText([
    'INSERT INTO analytics.indicator_results',
    '  (tender_id, indicator_code, triggered, value)',
    "SELECT tender_id, 'SINGLE_BID',",
    '       bool_or(bidders = 1), min(bidders)',
    'FROM won_lots',
    'WHERE bidders >= 1',
    'GROUP BY tender_id;',
  ].map((t, i, a) => ({ text: t, options: { breakLine: i < a.length - 1 } })),
    { x: M + 0.2, y: 1.95, w: 6.3, h: 3.0, fontFace: 'Courier New', fontSize: 16, color: INK, valign: 'middle', margin: 0, isTextBox: true });
  s.addText('Оцінка ризику', { x: M, y: 5.15, w: 6.6, h: 0.45, fontFace: F, fontSize: 20, bold: true, color: INK, margin: 0, isTextBox: true });
  s.addText([{ text: 'score = 100 · Σ wᵢxᵢ / Σ wᵢ', options: { breakLine: true } }, { text: 'рівень: percent_rank() OVER (PARTITION BY region)', options: { fontSize: 16, color: MUTED } }],
    { x: M, y: 5.6, w: 6.6, h: 0.9, fontFace: F, fontSize: 22, color: INK, margin: 0, isTextBox: true });
  const hdr = (t) => ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: INK } } });
  const ok = (t) => ({ text: t, options: { bold: true, color: '1E7B34' } });
  s.addTable([
    [hdr('Перевірка'), hdr('Результат')],
    ['Логіка 11 індикаторів', ok('30 з 30')],
    ['Оцінка ризику: межі 0–100, порядок', ok('пройшли')],
    ['Повнота договорів', ok('100%')],
    ['Дублікати кодів закупівель', ok('0')],
    ['Рішення без пропозиції', ok('0')],
  ], { x: 7.55, y: 1.4, w: 5.18, colW: [3.48, 1.7], fontFace: F, fontSize: 20, color: INK, border: { type: 'solid', color: LINE, pt: 1 }, valign: 'middle', margin: [0.05, 0.12, 0.05, 0.12], rowH: 0.62 });
  s.addText('Модульні тести на синтетичних закупівлях з відомою відповіддю', { x: 7.55, y: 5.35, w: 5.18, h: 0.8, fontFace: F, fontSize: 18, color: MUTED, margin: 0, isTextBox: true });
  s.addNotes('Приклад SQL: індикатор «Один учасник». Для кожної закупівлі беремо лоти з переможцем і дивимось, чи був там лише один учасник. Оцінка ризику — це зважена частка спрацьованих індикаторів від 0 до 100, а рівень ризику визначається ранжуванням у межах області. Базу перевірено 30 модульними тестами на синтетичних закупівлях з відомою відповіддю — усі пройшли; також перевірено повноту даних і відсутність дублікатів.');
}

// 9 — відео
{
  const s = pres.addSlide({ masterName: 'CONTENT' });
  title(s, 'Демонстрація роботи системи');
  s.addImage({ path: 'poster.png', x: 2.35, y: 1.35, w: 8.63, h: 4.855 });
  s.addShape(pres.shapes.RECTANGLE, { x: 2.35, y: 1.35, w: 8.63, h: 4.855, fill: { type: 'none' }, line: { color: LINE, width: 1 } });
  s.addShape(pres.shapes.OVAL, { x: 6.11, y: 3.22, w: 1.1, h: 1.1, fill: { color: RED, transparency: 10 }, line: { color: 'FFFFFF', width: 2 } });
  s.addShape(pres.shapes.ISOSCELES_TRIANGLE, { x: 6.5, y: 3.5, w: 0.45, h: 0.54, rotate: 90, fill: { color: 'FFFFFF' }, line: { color: 'FFFFFF' } });
  cap(s, 'Відео 1:19 – огляд, список із фільтрами, картка закупівлі, замовники, регіони, експеримент', M, 6.35, W - 2 * M);
  s.addNotes('[Запустити відео.] Коментар під час відео: головна сторінка — показники двох областей; перемикаю регіон; список закупівель із високим ризиком і порушеннями; картка закупівлі пояснює, чому оцінка 63: які прапорці спрацювали і з яким внеском; хронологія показує, що договір змінювали вже під час перевірки; рейтинг замовників; сторінка експерименту.');
}

// 10 — експеримент
{
  const s = pres.addSlide({ masterName: 'CONTENT' });
  title(s, 'Результати експерименту');
  s.addImage({ path: 'lift_regions.png', x: M, y: 1.35, w: 7.4, h: 4.81 });
  cap(s, 'Рисунок 3 – Lift індикаторів із 95% ДІ (n = 2 040 і 1 168)', M, 6.2, 7.4);
  const st = [['0,44', 'AUC оцінки з вагами ДАСУ; 0,5 – навмання'], ['×1,2', 'лише «Один учасник» стабільно пов’язаний з порушеннями'], ['78–86%', 'подорожчань договорів – уже після початку перевірки'], ['0,88', 'AUC вартості для «чи перевірять»: відбір за сумою']];
  st.forEach(([n, l], i) => {
    const y = 1.35 + i * 1.22;
    box(s, 8.35, y, 4.38, 1.08, { fill: i === 0 ? TINT : SOFT, line: i === 0 ? TINT : SOFT });
    s.addText(n, { x: 8.45, y, w: 1.4, h: 1.08, fontFace: F, fontSize: 26, bold: true, color: RED, valign: 'middle', margin: 0, isTextBox: true });
    s.addText(l, { x: 9.85, y, w: 2.8, h: 1.08, fontFace: F, fontSize: 18, color: INK, valign: 'middle', margin: 0, isTextBox: true });
  });
  s.addNotes('Головний результат: на закупівлях, які перевірила ДАСУ, офіційна оцінка ризику не відрізняє закупівлі з порушеннями від чистих — AUC 0,44, гірше за випадковий вибір. На графіку видно: стабільно правіше одиниці лише «Один учасник», у двох областях однаково. Причин дві. Перша — ДАСУ відбирає закупівлі переважно за сумою, тож ми бачимо лише верхівку. Друга — договірні індикатори спрацьовують уже після початку перевірки: 78–86% подорожчань. Ваги, навчені на даних, працюють помітно краще.');
}

// 11 — висновки
{
  const s = pres.addSlide({ masterName: 'CONTENT' });
  title(s, 'Висновки та репозиторій');
  bullets(s, [
    'Завантажено 227 791 закупівлю двох областей, БД у три шари',
    'Реалізовано 11 індикаторів і оцінку ризику в SQL, 30 з 30 тестів',
    'Вебсистема з поясненням оцінки для кожної закупівлі',
    'Офіційні ваги не передбачають порушень; причини – відбір і час',
    [{ text: 'Далі: ', bold: true, color: RED }, { text: 'ваги лише з подій до перевірки, нові області, щоденна синхронізація' }],
  ], { x: M, y: 1.45, w: 7.4, h: 4.9, fontSize: 22 });
  box(s, 8.35, 1.45, 4.38, 3.4, { fill: SOFT, line: SOFT });
  s.addText([
    { text: 'GitHub', options: { bold: true, fontSize: 24, breakLine: true } },
    { text: 'github.com/Sheremetka/', options: { breakLine: true, hyperlink: { url: 'https://github.com/Sheremetka/prozorro-risk-indicators' }, color: RED } },
    { text: 'prozorro-risk-indicators', options: { breakLine: true, hyperlink: { url: 'https://github.com/Sheremetka/prozorro-risk-indicators' }, color: RED } },
    { text: ' ', options: { breakLine: true, fontSize: 10 } },
    { text: 'Гілка: main', options: { breakLine: true } },
    { text: 'Тека: корінь репозиторію', options: { breakLine: true } },
    { text: 'Запуск: docker compose up -d', options: {} },
  ], { x: 8.65, y: 1.6, w: 3.9, h: 3.1, fontFace: F, fontSize: 20, color: INK, valign: 'top', margin: 0, isTextBox: true });
  s.addText('Дякую за увагу!', { x: 8.35, y: 5.2, w: 4.38, h: 0.8, fontFace: F, fontSize: 28, bold: true, color: RED, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
  s.addNotes('Отже, усі завдання виконано: дані завантажено, базу спроєктовано, індикатори реалізовано й протестовано, вебсистема працює. Головний висновок — офіційна оцінка корисна для відбору закупівель, але не передбачає, чи знайде перевірка порушення; ваги варто переглядати на основі даних. Код — на GitHub. Дякую за увагу, готова відповісти на питання.');
}

pres.writeFile({ fileName: 'out/Презентація_Шеремета_ФеІ-23.pptx' }).then(f => console.log('written', f));
