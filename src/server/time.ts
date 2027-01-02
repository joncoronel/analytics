import type { Compare, Interval, Period } from './query'

export const MINUTE = 60_000
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

/** A day as "2026-12-31". Which moments it covers depends on the time zone. */
export type DateString = string
export type DateRange = { from: DateString; to: DateString }

/** From one moment up to another, in ms. */
export type Window = { start: number; end: number }

/** Periods that end now, and the points of their chart. */
export const ROLLING = {
  '30m': { points: 30, step: MINUTE, interval: 'minute' },
  '24h': { points: 24, step: HOUR, interval: 'hour' },
} as const
export type RollingPeriod = keyof typeof ROLLING
export const isRolling = (period: Period): period is RollingPeriod =>
  typeof period === 'string' && period in ROLLING

/** Starts on a whole minute or hour, so the last point is the one that's going on. */
export function rollingWindow(period: RollingPeriod, now: number): Window {
  const { points, step } = ROLLING[period]
  return { start: (Math.floor(now / step) - points + 1) * step, end: now + 1 }
}

export function isTimeZone(value: string) {
  try {
    Temporal.Instant.fromEpochMilliseconds(0).toZonedDateTimeISO(value)
    return true
  } catch {
    return false
  }
}

export function localTime(now: number, timeZone: string) {
  return Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(timeZone)
}
export function localDate(now: number, timeZone: string): DateString {
  return localTime(now, timeZone).toPlainDate().toString()
}

/** When the day starts and ends, in ms. Days are 23 or 25 hours when the clock changes. */
export function dayBounds(date: DateString, timeZone: string) {
  const day = Temporal.PlainDate.from(date)
  return {
    start: day.toZonedDateTime(timeZone).epochMilliseconds,
    end: day.add({ days: 1 }).toZonedDateTime(timeZone).epochMilliseconds,
  }
}

export function addDays(date: DateString, days: number): DateString {
  return Temporal.PlainDate.from(date).add({ days }).toString()
}

/** Counts without making a list, so it's cheap for any range. */
export function countDays({ from, to }: DateRange) {
  const { days } = Temporal.PlainDate.from(from).until(to, { largestUnit: 'days' })
  return Math.max(0, days + 1)
}
export function daysBetween(range: DateRange): DateString[] {
  return Array.from({ length: countDays(range) }, (_, i) => addDays(range.from, i))
}

export function resolvePeriod(period: Exclude<Period, RollingPeriod>, today: DateString, first: DateString): DateRange {
  if (typeof period === 'object') return period
  const date = Temporal.PlainDate.from(today)
  const back = (duration: Temporal.DurationLike) => date.subtract(duration).toString()
  switch (period) {
    case 'today':
      return { from: today, to: today }
    case 'yesterday':
      return { from: back({ days: 1 }), to: back({ days: 1 }) }
    case '7d':
      return { from: back({ days: 6 }), to: today }
    case '30d':
      return { from: back({ days: 29 }), to: today }
    case '90d':
      return { from: back({ days: 89 }), to: today }
    case 'month':
      return { from: date.with({ day: 1 }).toString(), to: today }
    case 'last_month': {
      const start = date.with({ day: 1 }).subtract({ months: 1 })
      return { from: start.toString(), to: start.with({ day: start.daysInMonth }).toString() }
    }
    case 'year':
      return { from: date.with({ month: 1, day: 1 }).toString(), to: today }
    case '12mo':
      return { from: date.with({ day: 1 }).subtract({ months: 11 }).toString(), to: today }
    case 'all':
      return { from: first, to: today }
  }
}

export function comparedRange(
  range: DateRange,
  compare: NonNullable<Compare>,
  interval = defaultInterval(range),
): DateRange {
  // In months, so that the chart sets March against a whole month and not against parts of two.
  if (compare === 'previous' && interval === 'month') return monthsBefore(range)
  if (compare === 'previous') {
    const length = countDays(range)
    return { from: addDays(range.from, -length), to: addDays(range.to, -length) }
  }
  const yearBack = (date: DateString) =>
    Temporal.PlainDate.from(date).subtract({ years: 1 }).toString()
  return { from: yearBack(range.from), to: yearBack(range.to) }
}

function monthsBefore({ from, to }: DateRange): DateRange {
  const [start, end] = [Temporal.PlainDate.from(from), Temporal.PlainDate.from(to)]
  const months = (end.year - start.year) * 12 + end.month - start.month + 1
  const until = end.subtract({ months })
  const isWholeMonth = end.day === end.daysInMonth
  return {
    from: start.subtract({ months }).toString(),
    to: (isWholeMonth ? until.with({ day: until.daysInMonth }) : until).toString(),
  }
}

export function defaultInterval(range: DateRange): Interval {
  const days = countDays(range)
  return days <= 2 ? 'hour' : days <= 92 ? 'day' : 'month'
}

/** The first day of the week (Monday) or month a day is in. */
export function startOf(interval: 'day' | 'week' | 'month', date: DateString): DateString {
  const day = Temporal.PlainDate.from(date)
  if (interval === 'week') return day.subtract({ days: day.dayOfWeek - 1 }).toString()
  if (interval === 'month') return day.with({ day: 1 }).toString()
  return date
}
