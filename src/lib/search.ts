import { z } from 'zod'
import { Filter, MAX_FILTERS, Period, type Compare, type Query } from '@/server/query'
import { DEFAULT_PERIOD } from './period'

/** What a site's screens keep in the address, so a look at the numbers can be shared or kept. */
export const SiteSearch = z.object({
  period: Period.optional().catch(undefined),
  /** Left out, it compares. */
  compare: z.literal(false).optional().catch(undefined),
  filters: z.array(Filter).max(MAX_FILTERS).optional().catch(undefined),
})
export type SiteSearch = z.infer<typeof SiteSearch>

export const PeriodSearch = SiteSearch.pick({ period: true })

/** What the address asks for. Loaders and screens both use this, or one would load what the other doesn't show. */
export function reportOf(search: SiteSearch): { query: Query; compare: Compare } {
  const period = search.period ?? DEFAULT_PERIOD
  return {
    query: { period, filters: search.filters ?? [] },
    compare: search.compare === false || period === 'all' ? null : 'previous',
  }
}
