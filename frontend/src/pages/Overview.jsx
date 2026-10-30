import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api.js'
import { LEVELS, fmtDate, fmtInt, fmtPct } from '../format.js'

export default function Overview() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => { api.overview().then(setData).catch((e) => setError(e.message)) }, [])

  if (error) return <p className="notice notice-error">{error}</p>
  if (!data) return <p className="muted">Рахую…</p>

  const { totals, levels, indicators } = data
  const byLevel = Object.fromEntries(levels.map((l) => [l.risk_level, l]))
  const maxPct = Math.max(...indicators.map((i) => i.pct || 0), 1)

  return (
    <>
      <section className="hero">
        <h1>
          {fmtInt(totals.tenders)} закупівель,<br />
          <span className="hero-red">{fmtInt(byLevel.high?.tenders)}</span> з високим ризиком
        </h1>
        <p className="lede">
          Закупівлі замовників Київської області з {fmtDate(totals.date_from)} по {fmtDate(totals.date_to)} перевірено
          за {indicators.filter((i) => i.weight > 0).length} ризик-індикаторами ДАСУ та Open Contracting Partnership.
          Для {fmtInt(totals.labeled)} з них є висновок моніторингу Держаудитслужби.
        </p>
        <div className="levels">
          {['high', 'medium', 'low'].map((lv) => (
            <Link key={lv} to={`/tenders?risk_level=${lv}`} className={`level-card level-${lv}`}>
              <span className="level-count">{fmtInt(byLevel[lv]?.tenders)}</span>
              <span className="level-name">{LEVELS[lv]} ризик</span>
              <span className="level-note">середній скор {byLevel[lv]?.avg_score?.toString().replace('.', ',')}</span>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <h2>Як часто спрацьовують індикатори</h2>
        <p className="muted narrow">
          Частка закупівель, до яких індикатор застосовний і на яких він спрацював. Праворуч — та сама частка серед
          закупівель, де ДАСУ виявила порушення, і де не виявила: якщо перша більша, індикатор несе сигнал.
        </p>
        <table className="freq">
          <thead>
            <tr>
              <th scope="col">Індикатор</th>
              <th scope="col" className="num">Спрацював</th>
              <th scope="col" className="bar-col">Частка</th>
              <th scope="col" className="num">З порушенням</th>
              <th scope="col" className="num">Без порушень</th>
            </tr>
          </thead>
          <tbody>
            {indicators.map((i) => {
              const signal = i.pct_violation != null && i.pct_clean != null && i.pct_violation > i.pct_clean
              return (
                <tr key={i.code} className={i.weight > 0 ? '' : 'row-muted'}>
                  <td>
                    <Link to={`/tenders?indicator=${i.code}`}>{i.name}</Link>
                    {i.weight === 0 && <span className="muted small"> — не входить у скор</span>}
                  </td>
                  <td className="num">{fmtInt(i.triggered)} <span className="muted">з {fmtInt(i.applicable)}</span></td>
                  <td className="bar-col">
                    <span className="bar"><span style={{ width: `${(100 * (i.pct || 0)) / maxPct}%` }} /></span>
                    <span className="bar-label">{fmtPct(i.pct)}</span>
                  </td>
                  <td className={`num ${signal ? 'signal' : ''}`}>{fmtPct(i.pct_violation)}</td>
                  <td className="num">{fmtPct(i.pct_clean)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
    </>
  )
}
