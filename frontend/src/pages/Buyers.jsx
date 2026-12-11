import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api.js'
import { Bar } from '../components/Flags.jsx'
import RegionSeg, { useRegion } from '../components/RegionSeg.jsx'
import { fmtCompactMoney, fmtInt, fmtPct, niceName } from '../format.js'

const SORTS = [['high', 'Найбільше високоризикових'], ['share', 'Найбільша частка'], ['avg', 'Найвища середня оцінка'], ['violations', 'Найбільше порушень ДАСУ']]

export default function Buyers() {
  const [region] = useRegion()
  const [sort, setSort] = useState('high')
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    setRows(null)
    api.buyers({ region, sort, limit: 40 }).then(setRows).catch((e) => setError(e.message))
  }, [region, sort])
  const maxShare = Math.max(1, ...(rows || []).map((r) => r.share || 0))

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Замовники</h1>
          <p>Замовники з щонайменше 20 закупівлями з оцінкою ризику, за кількістю і часткою високоризикових</p>
        </div>
        <span className="spacer" />
        <RegionSeg />
      </div>
      <div className="filterbar">
        {SORTS.map(([k, name]) => (
          <button key={k} type="button" className={`chip plain ${sort === k ? 'on' : ''}`} onClick={() => setSort(k)}>{name}</button>
        ))}
      </div>
      {error && <p className="notice error">{error}</p>}
      <div className={`card ${!rows ? 'is-loading' : ''}`}>
        <div className="table-scroll">
          <table className="tbl">
            <thead>
              <tr>
                <th>Замовник</th><th className="num">Закупівель</th><th className="num">Високий ризик</th>
                <th style={{ width: '24%' }}>Частка високого ризику</th><th className="num">Сер. оцінка</th><th className="num">ДАСУ: порушень / перевірок</th><th className="num">Сума</th>
              </tr>
            </thead>
            <tbody>
              {(rows || []).map((r) => (
                <tr key={r.edrpou}>
                  <td>
                    <Link to={`/tenders?buyer=${r.edrpou}&sort=raw`} style={{ fontWeight: 500 }}>{niceName(r.name) || r.edrpou}</Link>
                    <div className="small muted">{r.edrpou} · {r.region}</div>
                  </td>
                  <td className="num">{fmtInt(r.scored)}</td>
                  <td className="num"><b className="t-r">{fmtInt(r.high)}</b></td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ flex: 1 }}><Bar pct={(r.share / maxShare) * 100} tone={r.share >= 30 ? 'r' : r.share >= 15 ? 'o' : 'a'} thin /></div>
                      <span style={{ width: 48, textAlign: 'right' }}>{fmtPct(r.share)}</span>
                    </div>
                  </td>
                  <td className="num">{String(r.avg_score ?? '—').replace('.', ',')}</td>
                  <td className="num">{r.labeled ? <><b className={r.violations ? 't-r' : ''}>{r.violations}</b> / {r.labeled}</> : '—'}</td>
                  <td className="num">{fmtCompactMoney(r.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows?.length === 0 && <p className="muted">Немає замовників за цими умовами.</p>}
      </div>
    </>
  )
}
