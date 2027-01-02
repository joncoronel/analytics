import type { Period } from '@/server/query'
import { dayFull, dayShort } from './format'

export const PERIODS = [
  ['30m', 'Last 30 minutes'],
  ['24h', 'Last 24 hours'],
  ['today', 'Today'],
  ['yesterday', 'Yesterday'],
  ['7d', 'Last 7 days'],
  ['30d', 'Last 30 days'],
  ['90d', 'Last 90 days'],
  ['month', 'This month'],
  ['last_month', 'Last month'],
  ['year', 'This year'],
  ['12mo', 'Last 12 months'],
  ['all', 'All time'],
] as const satisfies [Period, string][]

export const DEFAULT_PERIOD: Period = '30d'

export function periodLabel(period: Period) {
  if (typeof period === 'string') return PERIODS.find(([value]) => value === period)![1]
  const { from, to } = period
  if (from === to) return dayFull(from)
  return from.slice(0, 4) === to.slice(0, 4) ? `${dayShort(from)} to ${dayFull(to)}` : `${dayFull(from)} to ${dayFull(to)}`
}

/** What a period is compared with: as a name, and after "12% more". */
export function beforeWords(period: Period) {
  if (period === '30m') return { name: '30 min before', than: 'than the 30 minutes before' }
  if (period === '24h') return { name: 'Day before', than: 'than the 24 hours before' }
  if (period === 'today') return { name: 'Yesterday', than: 'than yesterday by now' }
  const isDay = period === 'yesterday' || (typeof period === 'object' && period.from === period.to)
  return isDay
    ? { name: 'Day before', than: 'than the day before' }
    : { name: 'Period before', than: 'than the period before' }
}

/** Whether its chart of days can also be read by the hour. More days than these have too many hours. */
export function canShowHours(period: Period) {
  if (typeof period !== 'object') return period === '7d'
  const days = (Date.parse(period.to) - Date.parse(period.from)) / 86_400_000 + 1
  return days > 2 && days <= 7
}

/** How often to ask again: only what ends now goes out of date while you look at it. */
export const refreshEvery = (period: Period) => (period === '30m' ? 15_000 : period === '24h' ? 60_000 : false)
