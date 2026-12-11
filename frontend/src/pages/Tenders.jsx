import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api.js'
import { FlagStrip, Score } from '../components/Flags.jsx'
import { useMeta } from '../main.jsx'
import { PROCEDURES, fmtCompactMoney, fmtDate, fmtInt, niceName } from '../format.js'

const MULTI = ['risk_level', 'indicator', 'procedure']
const SINGLE = ['q', 'buyer', 'region', 'date_from', 'date_to', 'score_min', 'score_max', 'labeled', 'sort', 'order', 'page']
const PAGE_SIZE = 25
const SORTS = [['score', 'за ризиком'], ['raw', 'за оцінкою'], ['value', 'за вартістю'], ['date', 'за датою']]

function readParams(sp) {
  const p = {}
  MULTI.forEach((k) => { p[k] = sp.getAll(k) })
  SINGLE.forEach((k) => { if (sp.get(k)) p[k] = sp.get(k) })
  return p
}

function pageList(page, pages) {
  const set = new Set([1, pages, page - 1, page, page + 1].filter((x) => x >= 1 && x <= pages))
  const out = []
  ;[...set].sort((a, b) => a - b).forEach((x, i, arr) => {
    if (i && x - arr[i - 1] > 1) out.push('…' + x)
    out.push(x)
  })
  return out
}

export default function Tenders() {
  const meta = useMeta()
  const [sp, setSp] = useSearchParams()
  const params = useMemo(() => readParams(sp), [sp])
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const [q, setQ] = useState(params.q || '')
  const [showAdv, setShowAdv] = useState(
    Boolean(params.indicator.length || params.procedure.length || params.date_from || params.date_to || params.score_min || params.score_max || params.buyer),
  )

  useEffect(() => {
    setLoading(true)
    setError(null)
    api.tenders({ ...params, page_size: PAGE_SIZE })
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [params])

  const update = (patch) => {
    const next = { ...params, ...patch }
    if (!('page' in patch)) delete next.page
    const out = new URLSearchParams()
    Object.entries(next).forEach(([k, v]) => {
      if (Array.isArray(v)) v.forEach((x) => out.append(k, x))
      else if (v !== undefined && v !== '' && v !== null) out.set(k, v)
    })
    setSp(out)
  }
  const toggle = (key, value) => {
    const cur = params[key] || []
    update({ [key]: cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value] })
  }
  const flipLabel = (v) => update({ labeled: params.labeled === v ? '' : v })
  const sort = params.sort || 'score'
  const order = params.order || 'desc'
  const page = Number(params.page || 1)
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1
  const anyFilter = MULTI.some((k) => params[k]?.length) || SINGLE.some((k) => !['sort', 'order', 'page'].includes(k) && params[k])

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Закупівлі</h1>
          <p>{data ? `${fmtInt(data.total)} закупівель за фільтрами` : 'Шукаю…'}</p>
        </div>
        <span className="spacer" />
        <div className="sort filterbar" style={{ margin: 0 }}>
          Сортування:
          <select className="chip plain" value={sort} onChange={(e) => update({ sort: e.target.value, order: 'desc' })} aria-label="Сортування">
            {SORTS.map(([k, name]) => <option key={k} value={k}>{name}</option>)}
          </select>
          <button type="button" className="chip plain" onClick={() => update({ order: order === 'desc' ? 'asc' : 'desc' })} aria-label="Напрям сортування">
            {order === 'desc' ? '↓' : '↑'}
          </button>
        </div>
      </div>

      <form className="search" onSubmit={(e) => { e.preventDefault(); update({ q }) }}>
        <span className="muted" aria-hidden="true">⌕</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Код UA-…, назва закупівлі або її частина" aria-label="Пошук закупівлі" />
        <button type="submit" className="btn">Знайти</button>
      </form>

      <div className="filterbar">
        {[['high', 'Високий ризик'], ['medium', 'Середній'], ['low', 'Низький']].map(([lv, name]) => (
          <button key={lv} type="button" className={`chip ${params.risk_level.includes(lv) ? 'on' : ''}`} onClick={() => toggle('risk_level', lv)}>{name}</button>
        ))}
        <button type="button" className={`chip ${params.labeled === 'violation' ? 'on' : ''}`} onClick={() => flipLabel('violation')}>Порушення ДАСУ</button>
        <button type="button" className={`chip ${params.labeled === 'clean' ? 'on' : ''}`} onClick={() => flipLabel('clean')}>Без порушень</button>
        {meta.regions?.length > 1 && (
          <select className={`chip ${params.region ? 'on plain' : ''}`} value={params.region || ''} onChange={(e) => update({ region: e.target.value })} aria-label="Регіон">
            <option value="">Регіон: усі</option>
            {meta.regions.map((r) => <option key={r.name} value={r.name}>{r.name}</option>)}
          </select>
        )}
        <button type="button" className={`chip plain ${showAdv ? 'on' : ''}`} onClick={() => setShowAdv(!showAdv)}>
          Більше фільтрів {showAdv ? '▴' : '▾'}
        </button>
        {anyFilter && (
          <button type="button" className="chip plain" onClick={() => { setQ(''); setSp(new URLSearchParams()) }}>Скинути</button>
        )}
      </div>

      {showAdv && (
        <div className="card adv" key={sp.toString()}>
          <div>
            <h4>Спрацювали індикатори</h4>
            {meta.indicators.filter((i) => i.weight > 0).map((i) => (
              <label key={i.code} className="check">
                <input type="checkbox" checked={params.indicator.includes(i.code)} onChange={() => toggle('indicator', i.code)} />
                {i.name}
              </label>
            ))}
          </div>
          <div>
            <h4>Процедура</h4>
            {meta.procedures.filter((p) => p.tenders >= 20).map((p) => (
              <label key={p.code} className="check">
                <input type="checkbox" checked={params.procedure.includes(p.code)} onChange={() => toggle('procedure', p.code)} />
                {PROCEDURES[p.code] || p.code} <span className="muted">{fmtInt(p.tenders)}</span>
              </label>
            ))}
          </div>
          <div>
            <h4>Замовник</h4>
            <input type="text" placeholder="ЄДРПОУ або назва" defaultValue={params.buyer}
              onKeyDown={(e) => { if (e.key === 'Enter') update({ buyer: e.target.value }) }}
              onBlur={(e) => update({ buyer: e.target.value })} />
            <h4 style={{ marginTop: 16 }}>Оцінка ризику</h4>
            <div className="pair">
              <input type="number" min="0" max="100" placeholder="від 0" aria-label="Оцінка від" defaultValue={params.score_min} onBlur={(e) => update({ score_min: e.target.value })} />
              <input type="number" min="0" max="100" placeholder="до 100" aria-label="Оцінка до" defaultValue={params.score_max} onBlur={(e) => update({ score_max: e.target.value })} />
            </div>
          </div>
          <div>
            <h4>Дата публікації</h4>
            <div className="pair" style={{ flexDirection: 'column' }}>
              <input type="date" aria-label="Від" defaultValue={params.date_from} onChange={(e) => update({ date_from: e.target.value })} />
              <input type="date" aria-label="До" defaultValue={params.date_to} onChange={(e) => update({ date_to: e.target.value })} />
            </div>
            <h4 style={{ marginTop: 16 }}>Моніторинг ДАСУ</h4>
            <select className="chip plain" style={{ width: '100%' }} value={params.labeled || ''} onChange={(e) => update({ labeled: e.target.value })}>
              <option value="">Усі закупівлі</option>
              <option value="labeled">Лише з висновком ДАСУ</option>
              <option value="violation">Порушення виявлено</option>
              <option value="clean">Порушень не виявлено</option>
            </select>
          </div>
        </div>
      )}

      {error && <p className="notice error">{error}</p>}
      {data && data.total === 0 && <p className="notice">За цими фільтрами закупівель немає. Спробуйте прибрати частину умов.</p>}

      {data && data.total > 0 && (
        <div className={`card ${loading ? 'is-loading' : ''}`}>
          <div className="list-head">
            <div>Оцінка</div><div>Закупівля</div><div>Індикатори</div><div className="num">Вартість</div><div>ДАСУ</div>
          </div>
          {data.items.map((t) => (
            <div className="list-row" key={t.id}>
              <Score score={t.score} level={t.risk_level} />
              <div style={{ minWidth: 0 }}>
                <Link to={`/tenders/${t.id}`} className="t">{t.title || 'Без назви'}</Link>
                <small title={t.buyer_name}>{niceName(t.buyer_name)} · {t.tender_code} · {PROCEDURES[t.procedure] || t.procedure}</small>
              </div>
              <div>
                <FlagStrip indicators={meta.scored} flags={t.flags} />
                <span className="strip-note">{t.n_triggered ?? 0} з {t.n_applicable ?? 0}</span>
              </div>
              <div className="val">{fmtCompactMoney(t.expected_value)}<small>{fmtDate(t.date_published)}</small></div>
              <div>
                {t.label_violation === true && <span className="tag tag-r">Порушення ДАСУ</span>}
                {t.label_violation === false && <span className="tag tag-g">Без порушень</span>}
              </div>
            </div>
          ))}
          <div className="pager">
            <div>Показано {fmtInt((page - 1) * data.page_size + 1)}–{fmtInt(Math.min(page * data.page_size, data.total))} з {fmtInt(data.total)}</div>
            {pages > 1 && (
              <div className="pages">
                <button type="button" disabled={page <= 1} onClick={() => update({ page: page - 1 })} aria-label="Попередня">←</button>
                {pageList(page, pages).map((x) => (typeof x === 'string'
                  ? <button type="button" key={x} disabled>…</button>
                  : <button type="button" key={x} className={x === page ? 'on' : ''} onClick={() => update({ page: x })}>{fmtInt(x)}</button>))}
                <button type="button" disabled={page >= pages} onClick={() => update({ page: page + 1 })} aria-label="Наступна">→</button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
