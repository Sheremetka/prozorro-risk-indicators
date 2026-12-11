import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api.js'
import { Bar, FlagStrip, levelTone, scoreTone } from '../components/Flags.jsx'
import { useMeta } from '../main.jsx'
import {
  AWARD_STATUSES, CHANGE_TYPES, LEVELS, MONITORING_REASONS, MONITORING_STATUSES, PROCEDURES, STATUSES,
  fmtCompactMoney, fmtDate, fmtInt, fmtMoney, fmtPct, niceName,
} from '../format.js'

const uaNum = (s) => (s ? s.replace(/(\d)\.(\d)/g, '$1,$2') : s)
const DAY = 86400000
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / DAY)

function thresholdText(ind) {
  const p = ind.params || {}
  switch (ind.code) {
    case 'LOW_DISCOUNT': return `знижка менше ${p.max_discount * 100}%`
    case 'SHORT_PERIOD': return 'строк коротший за 10-й перцентиль для цього типу процедури в регіоні'
    case 'ALL_REJECTED_BUT_WINNER': return `щонайменше ${p.min_bidders} учасники`
    case 'CHEAPER_REJECTED': return 'відхилена пропозиція дешевша за переможця більш ніж на 0,1%'
    case 'MULTIPLE_REJECTED': return `відхилено ${p.min_rejected}+ з ${p.min_bidders}+ пропозицій`
    case 'FREQUENT_WINNER': return `понад ${p.max_wins_per_year} перемоги в замовника за рік`
    case 'CONTRACT_INCREASE': return `зростання понад ${p.min_increase * 100}%`
    case 'FREQUENT_PRICE_CHANGES': return `${p.min_changes}+ зміни ціни за ${p.window_days} днів`
    case 'LATE_CONTRACT': return `понад ${p.max_days} днів`
    default: return null
  }
}

function buildTimeline(t, bids, contracts, monitorings) {
  const ev = []
  if (t.date_published) ev.push({ d: t.date_published, name: 'Оголошення', note: fmtCompactMoney(t.expected_value) })
  if (t.tender_period_end) ev.push({ d: t.tender_period_end, name: 'Кінець подання', note: t.number_of_bids != null ? `${t.number_of_bids} пропоз.` : '' })
  if (t.award_date) {
    const rej = bids.filter((b) => b.award_status === 'unsuccessful').length
    ev.push({ d: t.award_date, name: 'Переможець', note: rej ? `відхилено: ${rej}` : '', tone: rej ? 'o' : '' })
  }
  monitorings.forEach((m) => ev.push({
    d: m.date_created, name: 'Моніторинг ДАСУ',
    note: m.violation_occurred ? 'порушення виявлено' : m.violation_occurred === false ? 'без порушень' : 'триває',
    tone: m.violation_occurred === false ? 'g' : 'r',
  }))
  contracts.forEach((c) => {
    if (c.date_signed) {
      const late = t.award_date ? days(t.award_date, c.date_signed) : null
      ev.push({ d: c.date_signed, name: 'Договір', note: late != null ? `+${late} дн. після рішення` : '', tone: late > 20 ? 'o' : '' })
    }
    if (c.changes?.length) {
      const first = c.changes[0].date; const last = c.changes[c.changes.length - 1].date
      const mon = monitorings[0]?.date_created
      const after = mon ? c.changes.filter((x) => x.date > mon).length : null
      ev.push({
        d: first, end: last, name: 'Зміни до договору', tone: 'a',
        note: `${c.changes.length} змін${after != null && after === c.changes.length ? ', усі після моніторингу' : after ? `, ${after} після моніторингу` : ''}`,
      })
    }
  })
  return ev.filter((e) => e.d).sort((a, b) => new Date(a.d) - new Date(b.d))
}

export default function Tender() {
  const { id } = useParams()
  const meta = useMeta()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    setData(null); setError(null)
    api.tender(id).then(setData).catch((e) => setError(e.message))
  }, [id])

  if (error) return <p className="notice error">{error}. <Link to="/tenders">До списку закупівель</Link></p>
  if (!data) return <p className="muted">Завантаження…</p>

  const { tender: t, indicators, bids, contracts, monitorings } = data
  const flags = Object.fromEntries(indicators.filter((i) => i.applicable).map((i) => [i.code, i.triggered]))
  const triggered = indicators.filter((i) => i.triggered).sort((a, b) => b.contribution - a.contribution)
  const clean = indicators.filter((i) => i.applicable && !i.triggered && i.weight > 0)
  const na = indicators.filter((i) => !i.applicable)
  const maxContrib = Math.max(1, ...triggered.map((i) => i.contribution || 0))
  const winners = bids.filter((b) => b.award_status === 'active')
  const rejected = bids.filter((b) => b.award_status === 'unsuccessful')
  const winAmount = winners.reduce((s, b) => s + (b.amount || 0), 0)
  const discount = winners.length && t.expected_value ? (1 - winAmount / t.expected_value) * 100 : null
  const firstContract = contracts.find((c) => c.date_signed)
  const signDays = firstContract && t.award_date ? days(t.award_date, firstContract.date_signed) : null
  const timeline = buildTimeline(t, bids, contracts, monitorings)
  const tone = scoreTone(t.score)
  const maxBid = Math.max(t.expected_value || 0, ...bids.map((b) => b.amount || 0)) || 1
  const monBeforeContract = monitorings[0] && firstContract && monitorings[0].date_created < firstContract.date_signed

  return (
    <>
      <p className="crumbs"><Link to="/tenders">Закупівлі</Link> / <b>{t.tender_code}</b></p>

      <div className="t-top">
        <div className="card t-title">
          <h1>{t.title || 'Закупівля без назви'}</h1>
          <div className="meta">
            <Link to={`/tenders?buyer=${t.buyer_edrpou}`} className="ink">{niceName(t.buyer_name)} · {t.buyer_edrpou}</Link>
            <span>{PROCEDURES[t.procurement_method_type] || t.procurement_method_type}</span>
            <span>{STATUSES[t.status] || t.status}</span>
            {t.cpv && <span>CPV {t.cpv}</span>}
            {t.region && <span>{t.region}</span>}
            {t.prozorro_url && <a href={t.prozorro_url} target="_blank" rel="noreferrer" className="ink">Відкрити в Prozorro ↗</a>}
          </div>
        </div>
        <div className="card score-box">
          <div className="ring" style={{ background: `conic-gradient(var(--${tone === 'n' ? 'n' : tone}) 0 ${t.score || 0}%, var(--line) 0)` }}>
            <div><span><b className={`t-${tone}`}>{t.score != null ? Math.round(t.score) : '—'}</b><small>зі 100</small></span></div>
          </div>
          {t.risk_level && <div className={`level-label t-${levelTone(t.risk_level)}`}>{LEVELS[t.risk_level]} ризик</div>}
          <FlagStrip indicators={meta.scored} flags={flags} size="lg" />
          <div className="small muted">
            {t.n_triggered ?? 0} з {t.n_applicable ?? 0} індикаторів
            {t.n_applicable != null && t.n_applicable < 3 && ' · замало перевірок для надійної оцінки'}
          </div>
        </div>
      </div>

      <div className="kpis">
        <div className="card kpi">
          <div className="label">Очікувана вартість</div>
          <div className="value">{fmtCompactMoney(t.expected_value).replace(' грн', '')}</div>
          <div className="note">{fmtMoney(t.expected_value, t.currency)}</div>
        </div>
        <div className="card kpi">
          <div className="label">Учасників</div>
          <div className="value">{fmtInt(t.number_of_bids ?? bids.length)}</div>
          <div className="note">{rejected.length ? <><b className="t-r">{rejected.length} відхилено</b></> : 'відхилених немає'}</div>
        </div>
        <div className="card kpi">
          <div className="label">Знижка переможця</div>
          <div className="value">{discount != null ? fmtPct(discount, 2) : '—'}</div>
          <div className="note">{discount != null ? <>на <b>{fmtMoney(t.expected_value - winAmount, t.currency)}</b> нижче очікуваної</> : 'переможця ще немає'}</div>
        </div>
        <div className="card kpi">
          <div className="label">Підписання договору</div>
          <div className="value">{signDays != null ? `${signDays} дн.` : '—'}</div>
          <div className="note">{signDays != null ? <>після рішення · поріг <b className={signDays > 20 ? 't-r' : ''}>20</b></> : 'договору ще немає'}</div>
        </div>
      </div>

      {timeline.length > 1 && (
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Хронологія</h3>
              <p>{monBeforeContract
                ? 'Моніторинг ДАСУ почався ще до підписання договору — зміни до договору внесено вже під час перевірки'
                : 'Ключові події закупівлі в часі'}</p>
            </div>
          </div>
          <div className="timeline">
            {timeline.map((e, k) => (
              <div className={`ev ${e.tone ? `tone-${e.tone}` : ''}`} key={k}>
                <i />
                <b>{e.name}</b>
                <span>{fmtDate(e.d)}{e.end && e.end !== e.d ? ` – ${fmtDate(e.end)}` : ''}</span>
                {e.note && <small>{e.note}</small>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="two">
        <div className="card">
          <div className="card-head"><div><h3>Чому така оцінка</h3><p>Внесок кожного спрацьованого індикатора, балів</p></div></div>
          {triggered.length === 0 && <p className="muted">Жоден індикатор не спрацював.</p>}
          {triggered.map((i) => (
            <div className="why-row" key={i.code}>
              <div>
                <div className="n">{i.name}</div>
                <small>{uaNum(i.explanation)}</small>
                <div className="why-rule">
                  {thresholdText(i) && <>Поріг: {thresholdText(i)}. </>}Джерело: {i.source}. Вага {String(i.weight).replace('.', ',')}.
                </div>
              </div>
              <Bar pct={((i.contribution || 0) / maxContrib) * 100} tone="r" thin />
              <b>{i.weight > 0 ? `+${String(i.contribution).replace('.', ',')}` : '0'}</b>
            </div>
          ))}
          {clean.length > 0 && (
            <>
              <p className="small muted" style={{ marginTop: 12 }}>Перевірено, не спрацювали:</p>
              <div className="tags">
                {clean.map((i) => <span className="tag tag-n" key={i.code} title={uaNum(i.explanation)}>{i.name}</span>)}
              </div>
            </>
          )}
          {na.length > 0 && (
            <p className="small muted" style={{ marginTop: 10 }}>Незастосовні: {na.map((i) => i.name.toLowerCase()).join(', ')}.</p>
          )}
        </div>

        <div className="stack">
          {monitorings.map((m) => (
            <div key={m.id} className={`card mon ${m.violation_occurred === false ? 'clean' : ''}`}>
              <div className="card-head">
                <div><h3>Моніторинг Держаудитслужби</h3><p>{m.monitoring_code}</p></div>
                <span className={`tag ${m.violation_occurred === false ? 'tag-g' : m.violation_occurred ? 'tag-r' : 'tag-n'}`} style={{ marginLeft: 'auto' }}>
                  {m.violation_occurred ? 'Порушення виявлено' : m.violation_occurred === false ? 'Без порушень' : 'Триває'}
                </span>
              </div>
              <div className="kv">Розпочато<b>{fmtDate(m.date_created)}</b></div>
              {m.reasons?.length > 0 && <div className="kv">Підстава<b>{m.reasons.map((r) => MONITORING_REASONS[r] || r).join(', ')}</b></div>}
              <div className="kv">Статус<b>{MONITORING_STATUSES[m.status] || m.status}</b></div>
            </div>
          ))}
          {monitorings.length === 0 && (
            <div className="card"><div className="card-head"><div><h3>Моніторинг Держаудитслужби</h3><p>ДАСУ цю закупівлю не перевіряла</p></div></div></div>
          )}

          {bids.length > 0 && (
            <div className="card">
              <div className="card-head"><div><h3>Пропозиції учасників</h3><p>Пунктир — очікувана вартість</p></div></div>
              {[...bids].sort((a, b) => (a.amount || 0) - (b.amount || 0)).map((b) => (
                <div className="bid-row" key={b.id}>
                  <div className="n" title={b.supplier_name}>
                    {(b.supplier_name || 'Учасник прихований').replace('ТОВАРИСТВО З ОБМЕЖЕНОЮ ВІДПОВІДАЛЬНІСТЮ', 'ТОВ')}
                    <small>{AWARD_STATUSES[b.award_status] || '—'}{b.documents_count != null && ` · док.: ${b.documents_count}`}</small>
                  </div>
                  <Bar pct={((b.amount || 0) / maxBid) * 100} tone={b.award_status === 'active' ? 'r' : 'n'}
                    mark={t.expected_value ? (t.expected_value / maxBid) * 100 : null} />
                  <b>{fmtCompactMoney(b.amount).replace(' грн', '')}</b>
                </div>
              ))}
            </div>
          )}

          {contracts.map((c) => {
            const growth = c.amount_initial > 0 ? (c.amount / c.amount_initial - 1) * 100 : null
            return (
              <div className="card" key={c.id}>
                <div className="card-head">
                  <div>
                    <h3>Договір {c.contract_number ? `№ ${c.contract_number}` : ''}</h3>
                    <p>{niceName(c.supplier_name) || c.supplier_edrpou} · підписано {fmtDate(c.date_signed)}</p>
                  </div>
                </div>
                <div className="kv">При підписанні<b>{fmtMoney(c.amount_initial)}</b></div>
                <div className="kv">Зараз<b className={growth > 10 ? 't-r' : ''}>{fmtMoney(c.amount)}{growth ? ` (${growth > 0 ? '+' : ''}${fmtPct(growth)})` : ''}</b></div>
                {c.changes?.length > 0 && (
                  <ul className="changes">
                    {c.changes.map((ch, k) => (
                      <li key={k}><span>{fmtDate(ch.date)}</span><span>{(ch.types || []).map((x) => CHANGE_TYPES[x] || x).join(', ') || 'зміна'}</span></li>
                    ))}
                  </ul>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}
