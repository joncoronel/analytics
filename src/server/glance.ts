import { exports } from 'cloudflare:workers'
import { OverviewInput, type Overview, type Period } from './query'
import type { SiteInfo } from './settings'
import type { SiteStatus } from './site'

/** `status` and `overview` are null when the site didn't answer. */
export type SiteGlance = SiteInfo &
  ({ status: SiteStatus; overview: Overview } | { status: null; overview: null })

/** Every site with its numbers over one period, next to the period before. */
export async function glance(period: Period): Promise<SiteGlance[]> {
  const sites = await exports.Registry.getByName('main').list()
  const ask = sites.map((site) => ({ site, stub: exports.Site.getByName(site.id) }))
  const from = period === 'all' ? await firstDay(ask.map(({ stub }) => stub)) : null
  return Promise.all(
    ask.map(async ({ site, stub }): Promise<SiteGlance> => {
      try {
        const query = { period: from ? { from, to: (await stub.range('today')).to } : period }
        const compare = from ? null : 'previous'
        const [status, overview] = await Promise.all([
          stub.status(),
          stub.overview(OverviewInput.parse({ query, compare })),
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

/** The day the first of these sites started, so "all time" is the same time for each. */
async function firstDay(stubs: { range(period: Period): Promise<{ from: string }> }[]) {
  const days = await Promise.all(
    stubs.map((stub) => stub.range('all').then(({ from }) => from, () => null)),
  )
  return days.filter((day) => day !== null).sort().at(0) ?? null
}
