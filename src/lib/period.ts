import type { Period } from '@/server/query'
import { dayFull, dayShort } from './format'

export const PERIODS = [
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

/** What "before" means in words, next to a change. */
export const beforeLabel = (period: Period) =>
  period === 'today'
    ? 'than yesterday by now'
    : period === 'yesterday' || (typeof period === 'object' && period.from === period.to)
      ? 'than the day before'
      : 'than the period before'
