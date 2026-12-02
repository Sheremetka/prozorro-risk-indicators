import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api.js'
import { FlagStrip, LevelTag, Score } from '../components/Flags.jsx'
import { useMeta } from '../main.jsx'
import {
  AWARD_STATUSES, CHANGE_TYPES, MONITORING_REASONS, MONITORING_STATUSES, PROCEDURES, STATUSES,
  fmtDate, fmtInt, fmtMoney, fmtPct,
} from '../format.js'

// SQL форматує дроби з крапкою — показуємо по-українськи, з комою
const uaNum = (s) => (s ? s.replace(/(\d)\.(\d)/g, '$1,$2') : s)

function thresholdText(ind) {
  const p = ind.params || {}
  switch (ind.code) {
    case 'LOW_DISCOUNT': return `знижка менше ${p.max_discount * 100}%`
    case 'SHORT_PERIOD': return 'строк коротший за 10-й перцентиль для цього типу процедури'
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

export default function Tender() {
  const { id } = useParams()
  const meta = useMeta()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    setData(null)
    api.tender(id).then(setData).catch((e) => setError(e.message))
  }, [id])

  if (error) return <p className="notice notice-error">{error}. <Link to="/tenders">До списку закупівель</Link></p>
  if (!data) return <p className="muted">Завантаження…</p>

  const { tender: t, indicators, bids, contracts, monitorings } = data
  const flags = Object.fromEntries(indicators.filter((i) => i.applicable).map((i) => [i.code, i.triggered]))
  const triggered = indicators.filter((i) => i.triggered)
  const clean = indicators.filter((i) => i.applicable && !i.triggered)
  const na = indicators.filter((i) => !i.applicable)

  return (
    <article className="card">
      <p className="crumbs"><Link to="/tenders">Закупівлі</Link> / {t.tender_code}</p>

      <header className="card-head">
        <div className="card-title">
          <h1>{t.title || 'Закупівля без назви'}</h1>
          <p className="muted">
            {t.buyer_name} (ЄДРПОУ {t.buyer_edrpou})
            {t.prozorro_url && <> <span className="sep">|</span> <a href={t.prozorro_url} target="_blank" rel="noreferrer">Відкрити на prozorro.gov.ua</a></>}
          </p>
        </div>
        <div className="card-score">
          <Score score={t.score} level={t.risk_level} size="lg" />
          <LevelTag level={t.risk_level} />
          <FlagStrip indicators={meta.scored} flags={flags} size="lg" />
          <p className="small muted">
            Спрацювало {t.n_triggered ?? 0} з {t.n_applicable ?? 0} застосовних індикаторів.
            {t.n_applicable != null && t.n_applicable < 3 && ' Перевірок замало для надійної оцінки.'}
          </p>
        </div>
      </header>

      <dl className="facts">
        <div><dt>Очікувана вартість</dt><dd>{fmtMoney(t.expected_value, t.currency)}</dd></div>
        <div><dt>Процедура</dt><dd>{PROCEDURES[t.procurement_method_type] || t.procurement_method_type}</dd></div>
        <div><dt>Статус</dt><dd>{STATUSES[t.status] || t.status}</dd></div>
        <div><dt>Опубліковано</dt><dd>{fmtDate(t.date_published)}</dd></div>
        <div><dt>Подання пропозицій до</dt><dd>{fmtDate(t.tender_period_end)}</dd></div>
        <div><dt>CPV</dt><dd>{t.cpv || '—'}</dd></div>
        <div><dt>Учасників</dt><dd>{fmtInt(t.number_of_bids)}</dd></div>
        {t.lots_count > 0 && <div><dt>Лотів</dt><dd>{t.lots_count}</dd></div>}
      </dl>

      {monitorings.length > 0 && (
        <section className="dasu-block">
          <h2>Моніторинг Держаудитслужби</h2>
          {monitorings.map((m) => (
            <div key={m.id} className={`dasu-result ${m.violation_occurred ? 'dasu-yes' : m.violation_occurred === false ? 'dasu-no' : ''}`}>
              <strong>{m.violation_occurred ? 'Порушення виявлено' : m.violation_occurred === false ? 'Порушень не виявлено' : 'Висновку ще немає'}</strong>
              <span className="muted">
                {' '}{m.monitoring_code}, розпочато {fmtDate(m.date_created)}. {MONITORING_STATUSES[m.status] || m.status}.
                {m.reasons?.length > 0 && <> Підстава: {m.reasons.map((r) => MONITORING_REASONS[r] || r).join(', ')}.</>}
              </span>
            </div>
          ))}
        </section>
      )}

      <section>
        <h2>Чому такий скор</h2>
        {triggered.length === 0 && <p className="notice">Жоден індикатор не спрацював.</p>}
        <ol className="why">
          {triggered.map((i) => (
            <li key={i.code} className="why-item why-on">
              <div className="why-head">
                <span className="flag flag-on" aria-hidden="true" />
                <h3>{i.name}</h3>
                {i.weight > 0 && <span className="contrib">+{String(i.contribution).replace('.', ',')}</span>}
              </div>
              <p>{uaNum(i.explanation)}</p>
              <p className="small muted">
                {i.description} {thresholdText(i) && <>Поріг: {thresholdText(i)}.</>} Джерело: {i.source}. Вага {String(i.weight).replace('.', ',')}.
              </p>
            </li>
          ))}
        </ol>
        {clean.length > 0 && (
          <details className="why-rest">
            <summary>Перевірено, без спрацювань: {clean.length}</summary>
            <ul>
              {clean.map((i) => <li key={i.code}><strong>{i.name}.</strong> {uaNum(i.explanation)}</li>)}
            </ul>
          </details>
        )}
        {na.length > 0 && (
          <p className="small muted">Незастосовні до цієї закупівлі: {na.map((i) => i.name.toLowerCase()).join(', ')}.</p>
        )}
      </section>

      {bids.length > 0 && (
        <section>
          <h2>Пропозиції учасників</h2>
          <div className="table-scroll">
            <table className="plain">
              <thead><tr>{t.lots_count > 0 && <th scope="col">Лот</th>}<th scope="col">Учасник</th><th scope="col" className="num">Ціна</th><th scope="col">Рішення</th><th scope="col" className="num">Документів</th></tr></thead>
              <tbody>
                {bids.map((b) => (
                  <tr key={b.id} className={b.award_status === 'active' ? 'row-winner' : b.award_status === 'unsuccessful' ? 'row-rejected' : ''}>
                    {t.lots_count > 0 && <td className="small">{b.lot_id?.slice(0, 6)}</td>}
                    <td>{b.supplier_name || 'Учасник прихований'} <span className="muted small">{b.supplier_edrpou}</span></td>
                    <td className="num">{fmtMoney(b.amount, t.currency)}</td>
                    <td>{AWARD_STATUSES[b.award_status] || '—'}</td>
                    <td className="num">{b.documents_count ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {contracts.length > 0 && (
        <section>
          <h2>Договори</h2>
          {contracts.map((c) => {
            const growth = c.amount_initial > 0 ? (c.amount / c.amount_initial - 1) * 100 : null
            return (
              <div key={c.id} className="contract">
                <p>
                  <strong>Договір {c.contract_number ? `№ ${c.contract_number}` : c.contract_code || ''}</strong> з {c.supplier_name || c.supplier_edrpou},
                  підписано {fmtDate(c.date_signed)}.
                </p>
                <p>
                  Сума: {fmtMoney(c.amount_initial)} при підписанні
                  {c.amount !== c.amount_initial && <>, зараз {fmtMoney(c.amount)} <span className={growth > 10 ? 'signal' : ''}>({growth > 0 ? '+' : ''}{fmtPct(growth)})</span></>}.
                </p>
                {c.changes.length > 0 && (
                  <ul className="changes small">
                    {c.changes.map((ch, k) => (
                      <li key={k}>{fmtDate(ch.date)}: {(ch.types || []).map((x) => CHANGE_TYPES[x] || x).join(', ') || 'зміна'}{ch.rationale && ` — ${ch.rationale}`}</li>
                    ))}
                  </ul>
                )}
              </div>
            )
          })}
        </section>
      )}
    </article>
  )
}
