import type { Overview } from '@/server/query'

/** Your notes by the point of the chart they belong to. */
export function notesByPoint({ series, notes }: Overview) {
  const byPoint = new Map<number, string[]>()
  for (const { date, text } of notes) {
    const at = series.findLastIndex(({ time }) => time <= date)
    if (at >= 0) byPoint.set(at, [...(byPoint.get(at) ?? []), text])
  }
  return byPoint
}
