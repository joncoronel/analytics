import type { SiteGlance } from '@/functions/sites'
import type { Overview, Point } from '@/server/query'

type Answered = Extract<SiteGlance, { overview: Overview }>

/**
 * Puts every site on the same points, so one place on the shared timeline is one moment.
 * Sites can be in different time zones, and then one may have a day the others don't.
 * Times are compared as the sites' own clocks show them, unless the period ends now: then a
 * moment is the same one for all of them.
 */
export function alignSites(sites: Answered[]) {
  const isRolling = sites.some(({ overview }) => overview.isRolling)
  const key = ({ time }: Point) => (isRolling ? new Date(time).toISOString() : time.slice(0, 16))
  const times = new Map(sites.flatMap(({ overview }) => overview.series.map((point) => [key(point), point.time])))
  const axis = [...times].sort(([a], [b]) => (a < b ? -1 : 1))
  const aligned = sites.map((site) => {
    const { overview } = site
    const at = new Map(overview.series.map((point, i) => [key(point), i]))
    const place = (series: Point[]) =>
      axis.map(([name, time]) => series[at.get(name) ?? -1] ?? { time, visitors: 0, sessions: 0, pageviews: 0 })
    const now = overview.current === null ? undefined : overview.series[overview.current]
    return {
      ...site,
      overview: {
        ...overview,
        series: place(overview.series),
        current: now ? axis.findIndex(([name]) => name === key(now)) : overview.current,
        previous: overview.previous && { ...overview.previous, series: place(overview.previous.series) },
      },
    }
  })
  return { times: axis.map(([, time]) => time), sites: aligned }
}
