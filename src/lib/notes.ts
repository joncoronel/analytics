import type { Overview } from '@/server/query'

/** Your notes by the point of the chart they belong to. */
export function notesByPoint({ series, notes, interval }: Overview) {
  const byPoint = new Map<number, string[]>()
  const isHours = interval === 'hour'
  // A note is about a day. In hours it goes to the first, unless a day is all there is.
  if (interval === 'minute' || (isHours && series.length <= 50)) return byPoint
  for (const { date, text } of notes) {
    const at = isHours
      ? series.findIndex(({ time }) => time.startsWith(date))
      : series.findLastIndex(({ time }) => time <= date)
    if (at >= 0) byPoint.set(at, [...(byPoint.get(at) ?? []), text])
  }
  return byPoint
}
