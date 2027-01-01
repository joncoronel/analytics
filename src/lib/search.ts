import { z } from 'zod'
import { Filter, Period } from '@/server/query'

/** What a site's screens keep in the address, so a look at the numbers can be shared or kept. */
export const SiteSearch = z.object({
  period: Period.optional().catch(undefined),
  /** Left out, it compares. */
  compare: z.literal(false).optional().catch(undefined),
  filters: z.array(Filter).max(10).optional().catch(undefined),
})
export type SiteSearch = z.infer<typeof SiteSearch>

export const PeriodSearch = SiteSearch.pick({ period: true })
