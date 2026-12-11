import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api.js'
import { Bar, FlagStrip, Score, scoreTone } from '../components/Flags.jsx'
import RegionSeg, { useRegion } from '../components/RegionSeg.jsx'
import { useMeta } from '../main.jsx'
import { fmtCompactMoney, fmtDate, fmtInt, fmtPct, niceName } from '../format.js'

const n2 = (x) => x.toFixed(2).replace('.', ',')

export default function Overview() {
  const meta = useMeta()
  const [region] = useRegion()
  const [data, setData] = useState(null)
  const [top, setTop] = useState(null)
  const [feed, setFeed] = useState(null)
  const [exp, setExp] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    setData(null); setTop(null); setFeed(null)
    const base = { region, risk_level: ['high'], labeled: 'violation' }
    api.overview({ region }).then(setData).catch((e) => setError(e.message))
    api.tenders({ ...base, sort: 'raw', page_size: 8 }).then(setTop).catch(() => setTop({ items: [] }))
    api.tenders({ ...base, sort: 'date', page_size: 5 }).then(setFeed).catch(() => setFeed({ items: [], total: 0 }))
  }, [region])
  useEffect(() => { api.experiment().then(setExp).catch(() => setExp({})) }, [])

  const qs = region ? `&region=${encodeURIComponent(region)}` : ''
  const scopeText = region || (meta.regions?.length > 1 ? meta.regions.map((r) => r.name.replace(' область', '')).join(' і ') + ' області' : meta.regions?.[0]?.name || '')

  if (error) return <p className="notice error">{error}</p>

  const lv = Object.fromEntries((data?.levels || []).map((l) => [l.risk_level, l]))
  const total = (data?.levels || []).reduce((s, l) => s + l.tenders, 0) || 1
  const share = (k) => (100 * (lv[k]?.tenders || 0)) / total
  const hi = share('high'); const me = share('medium')
  const tt = data?.totals
  const aucs = exp ? Object.entries(exp).filter(([r]) => !region || r === region).map(([r, v]) => [r, v.E2?.['усі']?.weighted?.[0]]) : []
  const signals = (data?.indicators || [])
    .filter((i) => i.pct_clean > 0 && i.pct_violation != null && i.weight > 0 && i.pct >= 1.5)
    .map((i) => ({ ...i, lift: i.pct_violation / i.pct_clean }))
    .sort((a, b) => b.lift - a.lift)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Огляд</h1>
          <p>{scopeText} · закупівлі 2024–2025</p>
        </div>
        <span className="spacer" />
        <RegionSeg />
        <Link to={`/tenders?risk_level=high${qs}`} className="btn">Знайти закупівлю</Link>
      </div>

      <div className="grid">
        <div className="card kpi span-3">
          <div className="label">Закупівель у вибірці</div>
          <div className="value">{tt ? fmtInt(tt.tenders) : '…'}</div>
          <div className="note">з оцінкою ризику: <b>{tt ? fmtInt(tt.scored) : '…'}</b></div>
        </div>
        <Link to={`/tenders?risk_level=high${qs}`} className="card kpi span-3">
          <div className="label">Високий ризик</div>
          <div className="value t-r">{lv.high ? fmtInt(lv.high.tenders) : '…'}</div>
          <div className="note"><b className="t-r">{fmtPct(hi)}</b> закупівель · середня оцінка {lv.high ? String(lv.high.avg_score).replace('.', ',') : '…'}</div>
        </Link>
        <Link to={`/tenders?labeled=violation${qs}`} className="card kpi span-3">
          <div className="label">Перевірено ДАСУ</div>
          <div className="value">{tt ? fmtInt(tt.labeled) : '…'}</div>
          <div className="note"><b className="t-r">{tt?.labeled ? fmtPct((100 * tt.labeled_violation) / tt.labeled) : '…'}</b> з виявленими порушеннями</div>
        </Link>
        <Link to="/experiment" className="card kpi span-3">
          <div className="label">AUC оцінки з вагами ДАСУ</div>
          <div className="value">{aucs.length ? [...new Set(aucs.map(([, a]) => n2(a)))].join(' / ') : '…'}</div>
          <div className="note"><b className="t-r">гірше</b> за випадковий вибір (0,50)</div>
        </Link>

        <div className="card span-8">
          <div className="card-head">
            <div><h3>Найризиковіші закупівлі з порушеннями ДАСУ</h3><p>Оцінка ризику 0–100, упорядковано за спаданням</p></div>
            <Link to={`/tenders?risk_level=high&labeled=violation&sort=raw${qs}`} className="end">Усі →</Link>
          </div>
          {!top && <p className="muted">Рахую…</p>}
          {top?.items.length === 0 && <p className="muted">Немає закупівель за цими умовами.</p>}
          {top?.items.map((t) => (
            <div className="rank-row" key={t.id}>
              <div>
                <Link to={`/tenders/${t.id}`} className="title" title={t.title}>{t.title || 'Без назви'}</Link>
                <small title={t.buyer_name}>{niceName(t.buyer_name)}</small>
              </div>
              <Bar pct={t.score} tone={scoreTone(t.score)} grid />
              <div className="v">{Math.round(t.score)}</div>
            </div>
          ))}
          {top?.items.length > 0 && (
            <div className="axis"><div /><div><span>0</span><span>20</span><span>40</span><span>60</span><span>80</span><span>100</span></div><div /></div>
          )}
        </div>

        <div className="card span-4">
          <div className="card-head"><div><h3>Рівні ризику</h3><p>Частка закупівель з оцінкою ризику</p></div></div>
          <div className="donut" style={{ background: `conic-gradient(var(--r) 0 ${hi}%, var(--o) 0 ${hi + me}%, var(--line) 0)` }}>
            <div><span><b>{data ? fmtPct(hi) : '…'}</b>високий</span></div>
          </div>
          {[['high', 'Високий', 'var(--r)'], ['medium', 'Середній', 'var(--o)'], ['low', 'Низький', 'var(--line)']].map(([k, name, c]) => (
            <Link to={`/tenders?risk_level=${k}${qs}`} className="legend-row" key={k} style={{ '--c': c }}>
              <span>{name}</span><b>{lv[k] ? fmtInt(lv[k].tenders) : '…'}</b>
            </Link>
          ))}
        </div>

        <div className="card span-7">
          <div className="card-head">
            <div><h3>Високий ризик + порушення ДАСУ</h3><p>{feed ? `${fmtInt(feed.total)} закупівель · найновіші` : '…'} · смужка — індикатори</p></div>
            <Link to={`/tenders?risk_level=high&labeled=violation&sort=date${qs}`} className="end">Усі →</Link>
          </div>
          {feed?.items.map((t) => (
            <div className="feed-row" key={t.id}>
              <Score score={t.score} level={t.risk_level} size="sm" />
              <div style={{ minWidth: 0 }}>
                <Link to={`/tenders/${t.id}`} className="t">{t.title || 'Без назви'}</Link>
                <small>{t.tender_code} · {fmtCompactMoney(t.expected_value)} · {fmtDate(t.date_published)}</small>
              </div>
              <FlagStrip indicators={meta.scored} flags={t.flags} />
              <span className="tag tag-r">Порушення</span>
            </div>
          ))}
        </div>

        <div className="card span-5">
          <div className="card-head"><div><h3>Сила сигналу індикаторів</h3><p>У скільки разів частіше серед порушень, ніж без них</p></div></div>
          {signals.map((i) => (
            <Link to={`/tenders?indicator=${i.code}${qs}`} className="sig-row" key={i.code} title={i.name}>
              <span>{i.name}</span>
              <Bar pct={(Math.min(i.lift, 1.5) / 1.5) * 100} tone={i.lift > 1.1 ? 'r' : i.lift > 0.9 ? 'a' : 'n'} thin mark={66.67} />
              <b>×{n2(i.lift)}</b>
            </Link>
          ))}
          <p className="small muted" style={{ marginTop: 10 }}>Пунктир — ×1: індикатор не розрізняє закупівлі з порушеннями і без.</p>
        </div>
      </div>
    </>
  )
}
