import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api.js'
import { FlagStrip, Score } from '../components/Flags.jsx'
import { useMeta } from '../main.jsx'
import { LEVELS, PROCEDURES, fmtCompactMoney, fmtDate, fmtInt } from '../format.js'

const MULTI = ['risk_level', 'indicator', 'procedure']
const SINGLE = ['q', 'buyer', 'region', 'date_from', 'date_to', 'score_min', 'score_max', 'labeled', 'sort', 'order', 'page']

function readParams(sp) {
  const p = {}
  MULTI.forEach((k) => { p[k] = sp.getAll(k) })
  SINGLE.forEach((k) => { if (sp.get(k)) p[k] = sp.get(k) })
  return p
}

export default function Tenders() {
  const meta = useMeta()
  const [sp, setSp] = useSearchParams()
  const params = useMemo(() => readParams(sp), [sp])
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const [draft, setDraft] = useState({ q: params.q || '', buyer: params.buyer || '' })

  useEffect(() => {
    setLoading(true)
    setError(null)
    api.tenders({ ...params, page_size: 50 })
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
  const sortBy = (key) => {
    const same = (params.sort || 'score') === key
    update({ sort: key, order: same && (params.order || 'desc') === 'desc' ? 'asc' : 'desc' })
  }
  const sortMark = (key) => ((params.sort || 'score') === key ? ((params.order || 'desc') === 'desc' ? ' ↓' : ' ↑') : '')
  const page = Number(params.page || 1)
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1
  const activeFilters = MULTI.some((k) => params[k]?.length) || SINGLE.some((k) => !['sort', 'order', 'page'].includes(k) && params[k])

  return (
    <div className="list-layout">
      <aside className="filters" aria-label="Фільтри">
        <form onSubmit={(e) => { e.preventDefault(); update(draft) }}>
          <label className="field">
            <span>Код або назва закупівлі</span>
            <input value={draft.q} onChange={(e) => setDraft({ ...draft, q: e.target.value })} placeholder="UA-2025-… або «ремонт доріг»" />
          </label>
          <label className="field">
            <span>Замовник</span>
            <input value={draft.buyer} onChange={(e) => setDraft({ ...draft, buyer: e.target.value })} placeholder="ЄДРПОУ або назва" />
          </label>
          <button type="submit" className="btn">Знайти</button>
        </form>

        {meta.regions?.length > 1 && (
          <fieldset>
            <legend>Регіон</legend>
            <select value={params.region || ''} onChange={(e) => update({ region: e.target.value })}>
              <option value="">Усі регіони</option>
              {meta.regions.map((r) => (
                <option key={r.name} value={r.name}>{r.name} ({fmtInt(r.tenders)})</option>
              ))}
            </select>
          </fieldset>
        )}

        <fieldset>
          <legend>Рівень ризику</legend>
          {['high', 'medium', 'low'].map((lv) => (
            <label key={lv} className="check">
              <input type="checkbox" checked={params.risk_level.includes(lv)} onChange={() => toggle('risk_level', lv)} />
              <span className={`dot level-${lv}`} /> {LEVELS[lv]}
            </label>
          ))}
        </fieldset>

        <fieldset>
          <legend>Скор</legend>
          <div className="range">
            <input type="number" min="0" max="100" placeholder="від 0" aria-label="Скор від" defaultValue={params.score_min}
              onBlur={(e) => update({ score_min: e.target.value })} />
            <input type="number" min="0" max="100" placeholder="до 100" aria-label="Скор до" defaultValue={params.score_max}
              onBlur={(e) => update({ score_max: e.target.value })} />
          </div>
        </fieldset>

        <fieldset>
          <legend>Спрацювали індикатори</legend>
          {meta.indicators.map((i) => (
            <label key={i.code} className="check">
              <input type="checkbox" checked={params.indicator.includes(i.code)} onChange={() => toggle('indicator', i.code)} />
              {i.name}
            </label>
          ))}
        </fieldset>

        <fieldset>
          <legend>Дата публікації</legend>
          <div className="range">
            <input type="date" aria-label="Від" defaultValue={params.date_from} onChange={(e) => update({ date_from: e.target.value })} />
            <input type="date" aria-label="До" defaultValue={params.date_to} onChange={(e) => update({ date_to: e.target.value })} />
          </div>
        </fieldset>

        <fieldset>
          <legend>Процедура</legend>
          {meta.procedures.filter((p) => p.tenders >= 20).map((p) => (
            <label key={p.code} className="check">
              <input type="checkbox" checked={params.procedure.includes(p.code)} onChange={() => toggle('procedure', p.code)} />
              {PROCEDURES[p.code] || p.code} <span className="muted">{fmtInt(p.tenders)}</span>
            </label>
          ))}
        </fieldset>

        <fieldset>
          <legend>Моніторинг ДАСУ</legend>
          <select value={params.labeled || 'any'} onChange={(e) => update({ labeled: e.target.value === 'any' ? '' : e.target.value })}>
            <option value="any">Усі закупівлі</option>
            <option value="labeled">Лише з висновком ДАСУ</option>
            <option value="violation">Порушення виявлено</option>
            <option value="clean">Порушень не виявлено</option>
          </select>
        </fieldset>

        {activeFilters && (
          <button type="button" className="btn btn-quiet" onClick={() => { setDraft({ q: '', buyer: '' }); setSp(new URLSearchParams()) }}>
            Скинути фільтри
          </button>
        )}
      </aside>

      <section className="results" aria-busy={loading}>
        <div className="results-head">
          <h1>Закупівлі</h1>
          <p className="muted">
            {data ? `Знайдено ${fmtInt(data.total)}` : 'Шукаю…'}
            {data && data.total > 0 && (params.sort || 'score') === 'score' && ' — найризиковіші згори'}
          </p>
        </div>
        <Legend />
        {error && <p className="notice notice-error">{error}</p>}
        {data && data.total === 0 && (
          <p className="notice">За цими фільтрами закупівель немає. Спробуйте прибрати частину умов.</p>
        )}
        {data && data.total > 0 && (
          <table className={`tenders ${loading ? 'is-loading' : ''}`}>
            <thead>
              <tr>
                <th scope="col"><button type="button" onClick={() => sortBy('score')}>Скор{sortMark('score')}</button></th>
                <th scope="col">Прапорці</th>
                <th scope="col">Закупівля</th>
                <th scope="col" className="num"><button type="button" onClick={() => sortBy('value')}>Очікувана вартість{sortMark('value')}</button></th>
                <th scope="col" className="num"><button type="button" onClick={() => sortBy('date')}>Дата{sortMark('date')}</button></th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((t) => (
                <tr key={t.id}>
                  <td><Score score={t.score} level={t.risk_level} /></td>
                  <td>
                    <FlagStrip indicators={meta.scored} flags={t.flags} />
                    <div className="small muted">{t.n_triggered ?? 0} з {t.n_applicable ?? 0}</div>
                  </td>
                  <td className="tender-cell">
                    <Link to={`/tenders/${t.id}`} className="tender-title">{t.title || 'Без назви'}</Link>
                    <div className="small muted">
                      {t.buyer_name} <span className="sep">|</span> {PROCEDURES[t.procedure] || t.procedure}
                      {t.label_violation === true && <span className="dasu dasu-yes">ДАСУ: порушення</span>}
                      {t.label_violation === false && <span className="dasu dasu-no">ДАСУ: без порушень</span>}
                    </div>
                  </td>
                  <td className="num">{fmtCompactMoney(t.expected_value)}</td>
                  <td className="num">{fmtDate(t.date_published)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {data && pages > 1 && (
          <nav className="pager" aria-label="Сторінки">
            <button type="button" className="btn btn-quiet" disabled={page <= 1} onClick={() => update({ page: page - 1 })}>Попередня</button>
            <span>Сторінка {page} з {fmtInt(pages)}</span>
            <button type="button" className="btn btn-quiet" disabled={page >= pages} onClick={() => update({ page: page + 1 })}>Наступна</button>
          </nav>
        )}
      </section>
    </div>
  )
}

function Legend() {
  return (
    <p className="legend small muted">
      <span className="flag flag-on" /> індикатор спрацював
      <span className="flag flag-off" /> перевірено, чисто
      <span className="flag flag-na" /> незастосовний до закупівлі
    </p>
  )
}
