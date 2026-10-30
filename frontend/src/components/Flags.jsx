import { LEVELS, fmtScore } from '../format.js'

// Смужка прапорців: одна позначка на індикатор, у сталому порядку (за вагою).
// Червона — спрацював, контурна — перевірено, чисто, бліда — до тендера незастосовний.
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

export function Score({ score, level, size = 'sm' }) {
  return (
    <span className={`score score-${size} level-${level || 'none'}`} title={level ? `Ризик: ${LEVELS[level].toLowerCase()}` : 'Скор не пораховано'}>
      {fmtScore(score)}
    </span>
  )
}

export function LevelTag({ level }) {
  if (!level) return null
  return <span className={`level-tag level-${level}`}>{LEVELS[level]} ризик</span>
}
