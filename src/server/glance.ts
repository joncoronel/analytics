import { exports } from 'cloudflare:workers'
import { OverviewInput, type Overview, type Period } from './query'
import type { SiteInfo } from './settings'
import type { SiteStatus } from './site'
import { countDays, defaultInterval, isRolling } from './time'

/** `status` and `overview` are null when the site didn't answer. */
export type SiteGlance = SiteInfo &
  ({ status: SiteStatus; overview: Overview } | { status: null; overview: null })

/** Every site with its numbers over one period, next to the period before. */
export async function glance(period: Period): Promise<SiteGlance[]> {
  const sites = await exports.Registry.getByName('main').list()
  const asked = await Promise.all(
    sites.map(async (site) => {
      const stub = exports.Site.getByName(site.id)
      return { site, stub, range: await stub.range(period).catch(() => null) }
    }),
  )
  const ranges = asked.flatMap(({ range }) => range ?? [])
  // "All time" starts with the first of these sites, so it's the same time for each.
  const from = period === 'all' ? ranges.map((range) => range.from).sort().at(0) : undefined
  const shared = ranges.map((range) => ({ ...range, from: from ?? range.from }))
  // It may be a day later for some sites, and then only they would get days instead of hours.
  const longest = shared.sort((a, b) => countDays(b) - countDays(a)).at(0)
  const interval = longest && !isRolling(period) ? defaultInterval(longest) : undefined
  return Promise.all(
    asked.map(async ({ site, stub, range }): Promise<SiteGlance> => {
      try {
        const query = { period: from && range ? { from, to: range.to } : period }
        const compare = from ? null : 'previous'
        const [status, overview] = await Promise.all([
          stub.status(),
          stub.overview(OverviewInput.parse({ query, compare, interval })),
        ])
        return { ...site, status, overview }
      } catch (error) {
        // One site's trouble, or its deletion just now, shouldn't hide the others.
        console.error(`No numbers for ${site.id}`, error)
        return { ...site, status: null, overview: null }
      }
    }),
  )
}
