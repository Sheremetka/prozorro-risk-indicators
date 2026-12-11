import { useEffect, useState } from 'react'
import { api } from '../api.js'
import { Bar } from '../components/Flags.jsx'
import { useMeta } from '../main.jsx'
import { fmtInt, fmtPct } from '../format.js'

const TONES = ['r', 'a']

export default function Regions() {
  const meta = useMeta()
  const regions = (meta.regions || []).map((r) => r.name)
  const [data, setData] = useState({})
  useEffect(() => {
    regions.forEach((r) => api.overview({ region: r }).then((o) => setData((d) => ({ ...d, [r]: o }))))
  }, [regions.join('|')])

  const ready = regions.every((r) => data[r])
  const lv = (r, k) => data[r]?.levels.find((l) => l.risk_level === k)
  const rows = [
    ['Закупівель', (r) => fmtInt(data[r]?.totals.tenders)],
    ['Зі скором ризику', (r) => fmtInt(data[r]?.totals.scored)],
    ['Високий ризик', (r) => fmtInt(lv(r, 'high')?.tenders)],
    ['Перевірено ДАСУ', (r) => fmtInt(data[r]?.totals.labeled)],
    ['Частка порушень серед перевірених', (r) => (data[r]?.totals.labeled ? fmtPct((100 * data[r].totals.labeled_violation) / data[r].totals.labeled) : '—')],
  ]
  const codes = ready ? data[regions[0]].indicators.filter((i) => i.weight > 0).map((i) => i) : []
  const pct = (r, code) => data[r]?.indicators.find((i) => i.code === code)?.pct
  const maxPct = Math.max(1, ...codes.flatMap((i) => regions.map((r) => pct(r, i.code) || 0)))

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Порівняння регіонів</h1>
          <p>Ті самі індикатори й пороги, пораховані окремо для кожної області</p>
        </div>
      </div>
      <div className="grid">
        <div className="card span-5">
          <div className="card-head"><div><h3>Обсяги</h3><p>Закупівлі 2024–2025</p></div></div>
          <table className="tbl">
            <thead><tr><th />{regions.map((r) => <th key={r} className="num">{r.replace(' область', '')}</th>)}</tr></thead>
            <tbody>
              {rows.map(([name, f]) => (
                <tr key={name}><td>{name}</td>{regions.map((r) => <td key={r} className="num">{data[r] ? f(r) : '…'}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card span-7">
          <div className="card-head">
            <div><h3>Частота спрацювань індикаторів</h3><p>% закупівель, до яких індикатор застосовний</p></div>
            <div className="end">
              {regions.map((r, k) => <span key={r} style={{ marginLeft: 12 }}><span className={`t-${TONES[k]}`}>■</span> {r.replace(' область', '')}</span>)}
            </div>
          </div>
          {!ready && <p className="muted">Рахую…</p>}
          {codes.map((i) => (
            <div key={i.code} style={{ padding: '7px 0', borderTop: '1px solid var(--line)' }}>
              <div className="small" style={{ marginBottom: 6, fontWeight: 500 }}>{i.name}</div>
              {regions.map((r, k) => (
                <div key={r} className="sig-row" style={{ padding: '2px 0', gridTemplateColumns: '1fr 60px' }}>
                  <Bar pct={((pct(r, i.code) || 0) / maxPct) * 100} tone={TONES[k]} thin />
                  <b>{fmtPct(pct(r, i.code))}</b>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
