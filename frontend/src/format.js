export const PROCEDURES = {
  aboveThreshold: 'Відкриті торги',
  aboveThresholdUA: 'Відкриті торги (UA)',
  aboveThresholdEU: 'Відкриті торги з публікацією англійською',
  priceQuotation: 'Запит ціни пропозицій',
  belowThreshold: 'Спрощена закупівля',
  requestForProposal: 'Запит пропозицій',
  esco: 'Енергосервіс (ESCO)',
  negotiation: 'Переговорна процедура',
  'negotiation.quick': 'Переговорна процедура (скорочена)',
  closeFrameworkAgreementUA: 'Рамкова угода',
  closeFrameworkAgreementSelectionUA: 'Відбір за рамковою угодою',
  reporting: 'Звіт про договір',
}

export const LEVELS = {
  high: 'Високий',
  medium: 'Середній',
  low: 'Низький',
}

export const STATUSES = {
  complete: 'Завершена',
  unsuccessful: 'Не відбулася',
  cancelled: 'Скасована',
  'active.tendering': 'Подання пропозицій',
  'active.qualification': 'Кваліфікація',
  'active.awarded': 'Пропозиції розглянуто',
  active: 'Активна',
}

export const AWARD_STATUSES = {
  active: 'Переможець',
  unsuccessful: 'Відхилено',
  cancelled: 'Рішення скасовано',
  pending: 'На розгляді',
}

export const MONITORING_STATUSES = {
  addressed: 'Порушення виявлено, замовник відреагував',
  completed: 'Завершено з порушеннями',
  closed: 'Закрито без порушень',
  declined: 'Порушень не виявлено',
  active: 'Триває',
  stopped: 'Припинено',
}

export const MONITORING_REASONS = {
  indicator: 'автоматичні індикатори ризиків',
  fiscal: 'власна ініціатива ДАСУ',
  authorities: 'звернення органів влади',
  public: 'громадський контроль',
  media: 'публікації у ЗМІ',
}

export const CHANGE_TYPES = {
  volumeCuts: 'зменшення обсягу',
  qualityImprovement: 'покращення якості',
  externalIndicators: 'зміна зовнішніх показників',
  itemPriceChange: 'зміна ціни за одиницю',
  itemPriceVariation: 'коливання ціни за одиницю',
  priceReductionWithoutQuantity: 'зменшення ціни без зміни кількості',
  durationExtension: 'продовження строку',
  fiscalYearExtension: 'продовження на наступний рік',
  priceReduction: 'зменшення ціни',
  thirdParty: 'зміна третьою стороною',
  taxRate: 'зміна ставки податку',
  emergencyReconstruction: 'аварійна відбудова',
}

const money = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 })
const compact = new Intl.NumberFormat('uk-UA', { notation: 'compact', maximumFractionDigits: 1 })
const int = new Intl.NumberFormat('uk-UA')

export const fmtMoney = (v, currency = 'UAH') =>
  v == null ? '—' : `${money.format(v)} ${currency === 'UAH' || !currency ? 'грн' : currency}`
export const fmtCompactMoney = (v) => (v == null ? '—' : `${compact.format(v)} грн`)
export const fmtInt = (v) => (v == null ? '—' : int.format(v))
export const fmtPct = (v, digits = 1) => (v == null ? '—' : `${Number(v).toFixed(digits).replace('.', ',')}%`)
export const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('uk-UA') : '—')
export const fmtScore = (v) => (v == null ? '—' : Math.round(v))

// Назви замовників у Prozorro часто КАПСОМ — показуємо звичайним регістром
export const niceName = (s) => {
  if (!s) return s
  const letters = s.replace(/[^A-Za-zА-ЯІЇЄҐа-яіїєґ]/g, '')
  if (!letters || letters !== letters.toUpperCase()) return s
  return s.toLowerCase().replace(/(^|[\s"«(-])([a-zа-яіїєґ])/g, (m, p, c) => p + c.toUpperCase())
}
