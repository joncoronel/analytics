import { z } from 'zod'
import { Filter, MAX_SHARE_FILTERS } from './query'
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

const fields = {
  name: z.string().trim().min(1).max(100),
  domain: Domain,
  /** Decides when a day starts. */
  timeZone: z.string().refine(isTimeZone, 'Not a time zone, such as Europe/Amsterdam'),
  /** Who gets the reports and alerts below. */
  recipients: z.array(z.email()).max(10),
  /** Mondays at 8:00, about the week before. */
  weeklyReport: z.boolean(),
  /** The 1st at 8:00, about the month before. */
  monthlyReport: z.boolean(),
  /** Mail when this many people are on the site at once. At most once a day. */
  spikeAlert: z.int().min(1).nullable(),
  /** Mail when no event came in for this many hours. */
  quietAlert: z.int().min(1).max(720).nullable(),
  /** Ask for the site's home page every 5 minutes, and keep whether it answers. */
  uptimeCheck: z.boolean(),
  /** Mail when it doesn't answer, and when it does again. Needs `uptimeCheck`. */
  uptimeAlert: z.boolean(),
  /** Show that to everyone, at /status/DOMAIN. */
  statusPage: z.boolean(),
}

export const SiteSettings = z.object({
  ...fields,
  timeZone: fields.timeZone.default('UTC'),
  recipients: fields.recipients.default([]),
  weeklyReport: fields.weeklyReport.default(false),
  monthlyReport: fields.monthlyReport.default(false),
  spikeAlert: fields.spikeAlert.default(null),
  quietAlert: fields.quietAlert.default(null),
  uptimeCheck: fields.uptimeCheck.default(true),
  uptimeAlert: fields.uptimeAlert.default(false),
  statusPage: fields.statusPage.default(false),
})
export type SiteSettings = z.infer<typeof SiteSettings>
export type SiteInfo = SiteSettings & { id: string; created: number }

/** What's left out stays as it is. Without defaults, which would reset it. */
export const SiteChanges = z.strictObject(fields).partial()

export const ShareInput = z.object({
  name: z.string().trim().min(1).max(100),
  /** Always applied, such as only one country. Visitors of the link can't take them off. */
  filters: z.array(Filter).max(MAX_SHARE_FILTERS).default([]),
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
