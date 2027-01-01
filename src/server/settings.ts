import { z } from 'zod'
import { Filter } from './query'
import { isTimeZone } from './time'

/** "https://www.example.com/shop" and "example.com" are both example.com. */
const Domain = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const host = URL.parse(value.includes('://') ? value : `https://${value}`)?.hostname
    if (host) return host.replace(/^www\./, '')
    ctx.addIssue({ code: 'custom', message: 'Not a domain, such as example.com' })
    return z.NEVER
  })

export const SiteSettings = z.object({
  name: z.string().trim().min(1).max(100),
  domain: Domain,
  /** Decides when a day starts. */
  timeZone: z.string().refine(isTimeZone, 'Not a time zone, such as Europe/Amsterdam').default('UTC'),
  /** Who gets the reports and alerts below. */
  recipients: z.array(z.email()).max(10).default([]),
  /** Mondays at 8:00, about the week before. */
  weeklyReport: z.boolean().default(false),
  /** The 1st at 8:00, about the month before. */
  monthlyReport: z.boolean().default(false),
  /** Mail when this many people are on the site at once. At most once a day. */
  spikeAlert: z.int().min(1).nullable().default(null),
  /** Mail when no event came in for this many hours. */
  quietAlert: z.int().min(1).max(720).nullable().default(null),
  /** Mail when the site's home page doesn't answer, and when it does again. */
  uptimeAlert: z.boolean().default(false),
})
export type SiteSettings = z.infer<typeof SiteSettings>
export type SiteInfo = SiteSettings & { id: string; created: number }

/** Left out is left as it is, and not set back to the default. */
export const SiteChanges = z
  .object(
    Object.fromEntries(
      Object.entries(SiteSettings.shape).map(([key, schema]) => [
        key,
        (schema instanceof z.ZodDefault ? schema.unwrap() : schema).optional(),
      ]),
    ),
  )
  .transform((changes) => changes as Partial<SiteSettings>)

export const ShareInput = z.object({
  name: z.string().trim().min(1).max(100),
  /** Always applied, such as only one country. Visitors of the link can't take them off. */
  filters: z.array(Filter).max(5).default([]),
  password: z.string().min(8).max(200).nullable().default(null),
  /** In ms. */
  expires: z.number().nullable().default(null),
})
export type ShareInput = z.infer<typeof ShareInput>
export type Share = {
  token: string
  siteId: string
  name: string
  filters: Filter[]
  hasPassword: boolean
  expires: number | null
  created: number
}
