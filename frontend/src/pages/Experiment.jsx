import { useEffect, useState } from 'react'
import { api } from '../api.js'
import { Bar } from '../components/Flags.jsx'
import { fmtInt, fmtPct } from '../format.js'

const n = (x, d = 2) => (x == null || Number.isNaN(x) ? '—' : x.toFixed(d).replace('.', ','))
const TONES = ['r', 'a']
const K = ['50', '100', '200', '500', '1000']
const STRATS = [['випадковий вибір', 'Випадковий вибір'], ['скор (ваги ДАСУ)', 'Оцінка з вагами ДАСУ'], ['найбільша сума', 'Найбільша сума'], ['навчена модель (CV)', 'Навчена модель']]

export default function Experiment() {
  const [exp, setExp] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => { api.experiment().then(setExp).catch((e) => setError(e.message)) }, [])
  if (error) return <p className="notice error">{error}</p>
  if (!exp) return <p className="muted">Завантаження…</p>
  const regions = Object.keys(exp)
  const e1 = (r) => Object.fromEntries(exp[r].E1.map((d) => [d.code, d]))
  const codes = exp[regions[0]].E1.filter((d) => d.lift != null && d.triggered >= 30).sort((a, b) => b.lift - a.lift)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Експеримент</h1>
          <p>Чи узгоджуються індикатори й оцінка ризику із висновками моніторингів ДАСУ</p>
        </div>
      </div>
      <div className="grid">
        <div className="card finding span-5">
          <div className="small muted" style={{ textTransform: 'uppercase', letterSpacing: '.06em', fontWeight: 600 }}>Головний висновок</div>
          <div className="big-num t-r" style={{ margin: '16px 0 10px' }}>{regions.map((r) => n(exp[r].E2['усі'].weighted[0])).filter((v, i, a) => a.indexOf(v) === i).join(' / ')}</div>
          <p style={{ fontSize: 16, lineHeight: 1.5 }}>
            AUC оцінки ризику з вагами ДАСУ на закупівлях, які ДАСУ перевірила. Це <b>гірше за випадковий вибір</b> (0,5) — і так в обох областях.
            Причини: ДАСУ відбирає закупівлі передусім за сумою, а договірні ознаки з’являються вже після початку перевірки.
          </p>
        </div>
        <div className="card span-7">
          <div className="card-head"><div><h3>Зведення</h3><p>Закупівлі з висновком ДАСУ</p></div></div>
          <table className="tbl">
            <thead><tr><th />{regions.map((r) => <th key={r} className="num">{r.replace(' область', '')}</th>)}</tr></thead>
            <tbody>
              <tr><td>Закупівель з висновком</td>{regions.map((r) => <td key={r} className="num">{fmtInt(exp[r].n_labeled)}</td>)}</tr>
              <tr><td>Частка порушень (точність випадкового вибору)</td>{regions.map((r) => <td key={r} className="num">{fmtPct((100 * exp[r].n_violation) / exp[r].n_labeled)}</td>)}</tr>
              <tr><td>AUC оцінки з вагами ДАСУ [95% ДІ]</td>{regions.map((r) => { const a = exp[r].E2['усі'].weighted; return <td key={r} className="num">{n(a[0], 3)} [{n(a[1], 3)}; {n(a[2], 3)}]</td> })}</tr>
              <tr><td>Відбір на моніторинг: AUC оцінки / суми</td>{regions.map((r) => <td key={r} className="num">{n(exp[r].E4.auc_score[0])} / {n(exp[r].E4.auc_log_value[0])}</td>)}</tr>
              <tr><td>Навчена модель, AUC перехресної перевірки</td>{regions.map((r) => <td key={r} className="num">{n(exp[r].E5['індикатори'].auc_mean, 3)}</td>)}</tr>
              <tr><td>Подорожчання договору після початку моніторингу</td>{regions.map((r) => <td key={r} className="num">{fmtPct(100 * exp[r].E3.timing.contract_increase_event_after_mon_share, 0)}</td>)}</tr>
            </tbody>
          </table>
        </div>

        <div className="card span-7">
          <div className="card-head">
            <div><h3>Lift індикаторів</h3><p>У скільки разів частіше серед закупівель з порушеннями; пунктир — ×1</p></div>
            <div className="end">{regions.map((r, k) => <span key={r} style={{ marginLeft: 12 }}><span className={`t-${TONES[k]}`}>■</span> {r.replace(' область', '')}</span>)}</div>
          </div>
          {codes.map((d) => (
            <div key={d.code} style={{ padding: '7px 0', borderTop: '1px solid var(--line)' }}>
              <div className="small" style={{ marginBottom: 6, fontWeight: 500 }}>{d.name}</div>
              {regions.map((r, k) => {
                const x = e1(r)[d.code]
                const ok = x && x.lift != null && !Number.isNaN(x.lift)
                return (
                  <div key={r} className="sig-row" style={{ padding: '2px 0', gridTemplateColumns: '1fr 120px' }}>
                    <Bar pct={ok ? (Math.min(x.lift, 2) / 2) * 100 : 0} tone={TONES[k]} thin mark={50} />
                    <b>{ok ? `×${n(x.lift)}` : '—'} <span className="muted small">{ok && x.p_value < 0.05 ? (x.p_value < 0.001 ? 'p<0,001' : `p=${n(x.p_value, 3)}`) : 'н/з'}</span></b>
                  </div>
                )
              })}
            </div>
          ))}
        </div>

        <div className="card span-5">
          <div className="card-head"><div><h3>Точність серед перших k</h3><p>Частка порушень серед перших k закупівель (Precision@k)</p></div></div>
          {regions.map((r) => (
            <div key={r} style={{ marginBottom: 18 }}>
              <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>{r}</div>
              <table className="tbl">
                <thead><tr><th>Стратегія</th>{K.map((k) => <th key={k} className="num">k={k}</th>)}</tr></thead>
                <tbody>
                  {STRATS.map(([key, name]) => (
                    <tr key={key}><td>{name}</td>{K.map((k) => <td key={k} className="num">{fmtPct(100 * exp[r].E6.precision_at_k[key][k], 0)}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
