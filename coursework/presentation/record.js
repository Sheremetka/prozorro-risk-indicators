const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const F = path.join(__dirname, 'node_modules/@fontsource');
const faces = [];
for (const w of [400, 500, 600, 700]) for (const s of ['cyrillic', 'latin']) faces.push(['Onest', w, `onest/files/onest-${s}-${w}-normal.woff2`]);
for (const w of [500, 700, 900]) for (const s of ['cyrillic', 'latin']) faces.push(['Unbounded', w, `unbounded/files/unbounded-${s}-${w}-normal.woff2`]);
const css = faces.map(([f, w, p]) => `@font-face{font-family:'${f}';font-weight:${w};src:url(https://fonts.local/${p}) format('woff2');}`).join('\n');
const VW = 1600, VH = 900, BASE = 'http://localhost:5199';
const TID = 'a42b9b8e543a4281a694446b0d7ae65a';

const overlayInit = () => {
  const ready = () => {
    if (document.getElementById('demo-cursor')) return;
    const st = document.createElement('style');
    st.textContent = `
#demo-cursor{position:fixed;z-index:99999;width:22px;height:22px;margin:-3px 0 0 -3px;pointer-events:none;transition:transform .12s}
#demo-cursor.down{transform:scale(.8)}
#demo-cap{position:fixed;z-index:99998;left:50%;bottom:34px;transform:translateX(-50%);max-width:1180px;padding:14px 26px;border-radius:12px;background:rgba(20,22,26,.9);box-shadow:0 0 0 1px rgba(255,255,255,.18);color:#fff;font:600 24px/1.35 Onest,system-ui,sans-serif;text-align:center;pointer-events:none;opacity:0;transition:opacity .35s}
#demo-cap.on{opacity:1}
#demo-card{position:fixed;inset:0;z-index:99997;background:#14161a;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;font-family:Onest,system-ui,sans-serif;color:#f2f3f5;opacity:0;pointer-events:none;transition:opacity .45s}
#demo-card.on{opacity:1}
#demo-card h1{font:700 46px/1.2 Onest,sans-serif;margin:0;text-align:center;max-width:1300px}
#demo-card p{font:400 26px/1.4 Onest,sans-serif;margin:0;color:#a8adb5;text-align:center}
#demo-card code{font:600 26px/1.4 ui-monospace,Menlo,monospace;background:#23262d;padding:10px 18px;border-radius:8px;color:#ff5a6e}`;
    document.head.appendChild(st);
    const c = document.createElement('div'); c.id = 'demo-cursor';
    c.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 2l7.5 19 2.6-7.9L21 10.5z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.body.appendChild(c);
    const cap = document.createElement('div'); cap.id = 'demo-cap'; document.body.appendChild(cap);
    const card = document.createElement('div'); card.id = 'demo-card'; document.body.appendChild(card);
    const pos = window.__demoPos || { x: 800, y: 450 };
    c.style.left = pos.x + 'px'; c.style.top = pos.y + 'px';
    document.addEventListener('mousemove', (e) => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; window.__demoPos = { x: e.clientX, y: e.clientY }; }, true);
    document.addEventListener('mousedown', () => c.classList.add('down'), true);
    document.addEventListener('mouseup', () => c.classList.remove('down'), true);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
};

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1, recordVideo: { dir: 'vid', size: { width: VW, height: VH } } });
  await ctx.route('https://fonts.googleapis.com/**', r => r.fulfill({ contentType: 'text/css', body: css }));
  await ctx.route('https://fonts.gstatic.com/**', r => r.abort());
  await ctx.route('https://fonts.local/**', r => r.fulfill({ contentType: 'font/woff2', body: fs.readFileSync(path.join(F, new URL(r.request().url()).pathname.slice(1))) }));
  await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('demo')) { localStorage.setItem('theme', 'dark'); sessionStorage.setItem('demo', '1'); } } catch {} });
  await ctx.addInitScript(overlayInit);
  const p = await ctx.newPage();
  const misses = [];
  p.on('response', r => { if (r.url().includes('/api/') && r.status() !== 200) misses.push(r.url()); });
  const t0 = Date.now();
  const log = (m) => console.log(((Date.now() - t0) / 1000).toFixed(1), m);
  const wait = (ms) => p.waitForTimeout(ms);
  const caption = async (t) => { await p.evaluate((t) => { const c = document.getElementById('demo-cap'); if (!t) { c.classList.remove('on'); return; } c.textContent = t; c.classList.add('on'); }, t); };
  const card = async (html) => { await p.evaluate((h) => { const c = document.getElementById('demo-card'); if (!h) { c.classList.remove('on'); return; } c.innerHTML = h; c.classList.add('on'); }, html); };
  let mx = 800, my = 450;
  const move = async (x, y, steps = 30) => { await p.mouse.move(x, y, { steps }); mx = x; my = y; };
  const moveTo = async (sel, steps = 30) => { const el = p.locator(sel).first(); await el.scrollIntoViewIfNeeded(); const bb = await el.boundingBox(); await move(bb.x + Math.min(bb.width / 2, 120), bb.y + bb.height / 2, steps); return el; };
  const click = async (sel) => { const el = await moveTo(sel); await wait(250); await p.mouse.down(); await wait(90); await p.mouse.up(); await wait(50); };
  const scroller = async () => p.evaluate(() => { const m = document.querySelector('main') ; return m && m.scrollHeight > m.clientHeight + 5 ? 'main' : 'window'; });
  const smooth = async (toY, ms) => {
    await p.evaluate(async ([toY, ms]) => {
      const m = document.querySelector('main');
      const el = (m && m.scrollHeight > m.clientHeight + 5) ? m : document.scrollingElement;
      const from = el.scrollTop, to = Math.max(0, Math.min(toY, el.scrollHeight - el.clientHeight));
      const t0 = performance.now();
      await new Promise(res => { const f = (t) => { const k = Math.min(1, (t - t0) / ms); const e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; el.scrollTop = from + (to - from) * e; k < 1 ? requestAnimationFrame(f) : res(); }; requestAnimationFrame(f); });
    }, [toY, ms]);
  };
  const scrollToText = async (txt, offset, ms) => {
    const y = await p.evaluate(([txt, offset]) => {
      const m = document.querySelector('main');
      const el = (m && m.scrollHeight > m.clientHeight + 5) ? m : document.scrollingElement;
      const h = [...document.querySelectorAll('h3')].find(e => e.textContent.trim().startsWith(txt));
      if (!h) return el.scrollTop;
      const card = h.closest('.card') || h;
      return el.scrollTop + card.getBoundingClientRect().top - offset;
    }, [txt, offset]);
    await smooth(y, ms);
  };
  const spa = async (url) => { await p.evaluate((u) => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')); }, url); };

  await p.goto(BASE + '/', { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  await card('<h1>Веб-система порівняльного оцінювання ризик-індикаторів публічних закупівель</h1><p>Запуск усієї системи однією командою</p><code>docker compose up -d</code><p>база даних · серверна частина · сайт на localhost:5173</p>');
  await p.evaluate(() => { const c = document.getElementById('demo-card'); c.style.transition = 'none'; c.classList.add('on'); c.offsetHeight; c.style.transition = ''; });
  await p.mouse.move(800, 450);
  log('intro'); await wait(4200);
  await card(null); await wait(500);

  log('overview');
  await caption('Огляд: 227 791 закупівля Київської та Львівської областей за 2024–2025 роки');
  await move(560, 200, 40); await wait(1400);
  await move(1150, 200, 30); await wait(1200);
  await caption('Найризиковіші закупівлі, у яких ДАСУ виявила порушення, і розподіл за рівнями ризику');
  await move(700, 520, 30); await wait(2200);
  await scrollToText('Сила сигналу', 90, 1600);
  await caption('Сила сигналу: помітно частіше серед порушень трапляється лише «Один учасник»');
  await move(1200, 400, 30); await wait(2800);

  log('list');
  await caption('Список закупівель: високий ризик + порушення ДАСУ — 325 закупівель');
  await smooth(0, 700);
  await spa('/tenders?risk_level=high&labeled=violation');
  await p.waitForLoadState('networkidle'); await wait(600);
  await move(700, 300, 30); await wait(1600);
  await caption('Для кожної: оцінка ризику, смужка індикаторів, вартість і висновок ДАСУ');
  await smooth(260, 1200); await wait(1600);
  await smooth(0, 800);
  await caption('Відкриваємо картку закупівлі');
  await click(`a[href="/tenders/${TID}"]`);
  await p.waitForLoadState('networkidle'); await wait(500);

  log('tender');
  await caption('Оцінка ризику 63 зі 100: спрацювало 6 з 10 застосовних індикаторів');
  await move(1380, 230, 35); await wait(2800);
  await scrollToText('Хронологія', 120, 1300);
  await caption('Хронологія: перевірку ДАСУ розпочато ще до підписання договору');
  await move(900, 300, 30); await wait(3200);
  await scrollToText('Чому така оцінка', 90, 1300);
  await caption('Пояснення оцінки: внесок кожного індикатора з даними цієї закупівлі');
  await move(600, 380, 30); await wait(1500); await move(1050, 470, 30); await wait(2000);
  await scrollToText('Пропозиції учасників', 90, 1300);
  await caption('Пропозиції: усіх трьох дешевших учасників відхилено, до договору внесено 9 змін');
  await move(1300, 360, 30); await wait(3200);

  log('buyers');
  await caption(null);
  await click('a[href="/buyers"]');
  await p.waitForLoadState('networkidle'); await wait(400);
  await caption('Рейтинг замовників за кількістю і часткою високоризикових закупівель');
  await move(900, 420, 30); await wait(1600);
  await smooth(300, 1200); await wait(1200);

  log('regions');
  await caption(null);
  await click('a[href="/regions"]');
  await p.waitForLoadState('networkidle'); await wait(400);
  await caption('Порівняння регіонів: обсяги даних і частота індикаторів у двох областях');
  await move(1100, 450, 30); await wait(3400);

  log('experiment');
  await caption(null);
  await click('a[href="/experiment"]');
  await p.waitForLoadState('networkidle'); await wait(400);
  await caption('Експеримент: AUC оцінки з вагами ДАСУ — 0,44, гірше за випадковий вибір (0,5)');
  await move(600, 300, 30); await wait(3000);
  await scrollToText('Lift індикаторів', 90, 1400);
  await caption('Lift індикаторів у двох областях і точність відбору серед перших k закупівель');
  await move(700, 450, 30); await wait(3200);

  log('theme');
  await caption('Перемикання на світлу тему оформлення');
  await smooth(0, 700);
  await click('button.toggle');
  await wait(1200);
  await move(900, 380, 35);
  await wait(2800);
  await caption(null);

  log('outro');
  await card('<h1>Дякую за увагу</h1><p>Код і інструкція із запуску:</p><code>github.com/Sheremetka/prozorro-risk-indicators</code>');
  await wait(3200);
  log('end');
  console.log('MISSES', [...new Set(misses)]);
  await p.close(); await ctx.close(); await b.close();
  const v = fs.readdirSync('vid').filter(f => f.endsWith('.webm')).map(f => ['vid/' + f, fs.statSync('vid/' + f).mtimeMs]).sort((a, b) => b[1] - a[1])[0][0];
  console.log('VIDEO', v);
})();
