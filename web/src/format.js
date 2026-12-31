import { session } from './api.js'

export const money = (cents) =>
  cents == null ? '' : `${session.currency} ${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export const date = (value) => {
  if (!value) return ''
  const [y, m, d] = value.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export const words = (value) => (value == null ? '' : String(value).replaceAll('_', ' '))

export const hours = (minutes) => (minutes == null ? '' : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} m`)

export const tone = (status) => {
  if (['pending', 'draft', 'self_review', 'manager_review', 'open', 'investigating', 'assigned', 'onboarding', 'probation', 'offboarding'].includes(status)) return 'waiting'
  if (['rejected', 'terminated', 'cancelled'].includes(status)) return 'bad'
  return 'good'
}

export const format = { money, date, words, hours, tone }
