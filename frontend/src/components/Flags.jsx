import { LEVELS, fmtScore } from '../format.js'

export const scoreTone = (score) => (score == null ? 'n' : score >= 70 ? 'r' : score >= 55 ? 'o' : score >= 35 ? 'a' : 'n')
export const levelTone = (level) => ({ high: 'r', medium: 'o', low: 'n' }[level] || 'n')

export function FlagStrip({ indicators, flags, size = 'sm' }) {
  return (
    <span className={`strip strip-${size}`} role="img"
      aria-label={indicators.filter((i) => flags?.[i.code]).map((i) => i.name).join(', ') || 'Жоден індикатор не спрацював'}>
      {indicators.map((ind) => {
        const v = flags?.[ind.code]
        const state = v === true ? 'on' : v === false ? 'off' : 'na'
        const hint = `${ind.name}: ${state === 'on' ? 'спрацював' : state === 'off' ? 'не спрацював' : 'незастосовний'}`
        return <span key={ind.code} className={`flag flag-${state}`} title={hint} />
      })}
    </span>
  )
}

export function Score({ score, level, size }) {
  return (
    <span className={`score tone-${scoreTone(score)} ${size || ''}`}
      title={level ? `Ризик: ${LEVELS[level].toLowerCase()}` : 'Оцінку не пораховано'}>
      {fmtScore(score)}
    </span>
  )
}

export function Bar({ pct, tone = 'r', thin, grid, mark }) {
  return (
    <div className={`track ${thin ? 'thin' : ''}`}>
      {grid && <span className="grid-lines" />}
      <span className={`bar tone-${tone}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
      {mark != null && <span className="mark-line" style={{ left: `${mark}%` }} />}
    </div>
  )
}
