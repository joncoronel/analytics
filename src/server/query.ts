import { z } from 'zod'
import { DAY } from './time'

/** Ten years. Keeps a typing mistake from looking at 2,000 years of days. */
const MAX_DAYS = 3660
/** Filters in one query, and those that a share link can keep or its visitors can add. */
export const MAX_FILTERS = 10
export const MAX_SHARE_FILTERS = 5
/** Rows of a list in one answer. */
export const MAX_ROWS = 1000

/** What a visit can be broken down by and filtered on, and its column. */
export const SESSION_COLUMNS = {
  source: 'source',
  channel: 'channel',
  referrer: 'referrer',
  medium: 'medium',
  campaign: 'campaign',
  term: 'term',
  content: 'content',
  country: 'country',
  region: 'region',
  city: 'city',
  browser: 'browser',
  os: 'os',
  device: 'device',
  entry: 'entry_path',
  exit: 'exit_path',
} as const

export type SessionDimension = keyof typeof SESSION_COLUMNS
const SESSION_DIMENSIONS = Object.keys(SESSION_COLUMNS) as [SessionDimension, ...SessionDimension[]]

/** `missing_page` lists the addresses that gave a 404. */
export const Dimension = z.enum([...SESSION_DIMENSIONS, 'page', 'event', 'missing_page'])
export type Dimension = z.infer<typeof Dimension>

/**
 * Keeps whole visits. A filter on a page, event or property keeps the visits in
 * which it happened, with everything else those visitors did in them. More values
 * in one filter mean "any of these"; more filters must all hold.
 */
const Condition = z.object({
  operator: z.enum(['is', 'is_not', 'contains', 'contains_not']).default('is'),
  values: z.array(z.string().max(500)).min(1).max(50),
})
export const Filter = z.discriminatedUnion('dimension', [
  Condition.extend({ dimension: z.enum([...SESSION_DIMENSIONS, 'page', 'event']) }),
  /** `key` is the property's name. */
  Condition.extend({ dimension: z.literal('property'), key: z.string().min(1).max(100) }),
])
export type Filter = z.infer<typeof Filter>

/**
 * Days are those of the site's time zone, and `to` is included. `30m` and `24h` aren't days: they
 * end at this very moment (rollingWindow in src/server/time.ts).
 */
export const Period = z.union([
  z.enum(['30m', '24h', 'today', 'yesterday', '7d', '30d', '90d', 'month', 'last_month', 'year', '12mo', 'all']),
  z
    .object({ from: z.iso.date(), to: z.iso.date() })
    .refine(({ from, to }) => from <= to, 'from must not be after to')
    .refine(({ from, to }) => Date.parse(to) - Date.parse(from) < MAX_DAYS * DAY, 'The period can be ten years at most'),
])
export type Period = z.infer<typeof Period>

export const Query = z.object({
  period: Period.default('30d'),
  filters: z.array(Filter).max(MAX_FILTERS).default([]),
})
export type Query = z.infer<typeof Query>
/** A query as you write it, where what has a default can be left out. */
export type QueryInput = z.input<typeof Query>

const Compare = z.enum(['previous', 'year']).nullable().default(null)
export type Compare = z.infer<typeof Compare>

export const Interval = z.enum(['hour', 'day', 'week', 'month'])
export type Interval = z.infer<typeof Interval>

export const OverviewInput = z.object({
  query: Query.prefault({}),
  compare: Compare,
  /** Left out: hours up to 2 days, days up to 92 days, and months beyond. `30m` and `24h` have their own. */
  interval: Interval.optional(),
})
export const BreakdownInput = z.object({
  query: Query.prefault({}),
  dimension: Dimension,
  compare: Compare,
  search: z.string().max(200).default(''),
  limit: z.int().min(1).max(MAX_ROWS).default(10),
  offset: z.int().min(0).default(0),
})
export const PropertiesInput = z.object({ query: Query.prefault({}), event: z.string().max(100) })
export const VitalsInput = z.object({ query: Query.prefault({}) })

/** One report, as the HTTP API and shared dashboards ask for it. */
export const ReportRequest = z.discriminatedUnion('report', [
  OverviewInput.extend({ report: z.literal('overview') }),
  BreakdownInput.extend({ report: z.literal('breakdown') }),
  PropertiesInput.extend({ report: z.literal('properties') }),
  VitalsInput.extend({ report: z.literal('vitals') }),
  z.object({ report: z.literal('live') }),
])
export type ReportRequest = z.infer<typeof ReportRequest>

export type Metrics = {
  visitors: number
  sessions: number
  pageviews: number
  /** Custom events, page views left out. */
  events: number
  /** Share of visits with one page view and no event, 0 to 1. */
  bounceRate: number
  /** From the first to the last sign of life, per visit. */
  visitSeconds: number
  /** Time with the page in view, per page view. Null when nothing was measured. */
  engagedSeconds: number | null
  /** How far down people got, per page view, 0 to 100. Null when nothing was measured. */
  scrollPercent: number | null
}
export type Point = { time: string; visitors: number; sessions: number; pageviews: number }
export type Note = { id: number; date: string; text: string }
export type Overview = {
  from: string
  to: string
  interval: Interval | 'minute'
  /** Ends now, and not at the end of a day. Sites then share moments, whatever their time zones. */
  isRolling: boolean
  totals: Metrics
  series: Point[]
  /** Which point of the series is going on now. Later ones are still to come. Null when the period is over. */
  current: number | null
  revenue: { currency: string; amount: number; count: number }[]
  notes: Note[]
  previous: { from: string; to: string; totals: Metrics; series: Point[] } | null
}
export type BreakdownRow = Metrics & {
  /** Empty when unknown, such as the source of a direct visit. */
  value: string
  previousVisitors: number | null
  previousEvents: number | null
}
export type Breakdown = { rows: BreakdownRow[]; total: number }
export type PropertyBreakdown = {
  key: string
  values: { value: string; visitors: number; events: number }[]
}[]
/** The 75th percentile: three in four page loads were at least this good. Times in ms. */
export type Vitals = Record<
  'lcp' | 'inp' | 'cls' | 'fcp' | 'ttfb',
  { p75: number; count: number } | null
>
export type Live = {
  visitors: number
  pages: { value: string; visitors: number }[]
  sources: { value: string; visitors: number }[]
  countries: { value: string; visitors: number }[]
  /** Page views in each of the last 30 minutes, the current one last. */
  minutes: number[]
  recent: { id: number; time: number; name: string; path: string; country: string | null; device: string }[]
}

/** How often a site is asked for its home page, so how long one failed check stands for. */
export const CHECK_MINUTES = 5
export type Outage = {
  /** As the site's own clock shows it, such as "2026-12-18T14:05-08:00". */
  from: string
  /** Null while it lasts. */
  to: string | null
  minutes: number
  reason: string
}
export type UptimeDay = {
  date: string
  /** Share of the day's checks that failed, 0 to 1. Null without checks. */
  downShare: number | null
  downMinutes: number
}
/** Whether a site answered. */
export type Uptime = {
  /** When this was looked up, in ms, by the same clock as `lastCheck`. */
  now: number
  /** `waiting` until the site answers for the first time. `unknown` when it isn't checked anymore. */
  state: 'up' | 'down' | 'waiting' | 'unknown'
  lastCheck: number | null
  /** The last 90 days, today last. */
  days: UptimeDay[]
  /** Share of the checks that were answered, 0 to 1. Null without checks. */
  shares: { days: number; share: number | null }[]
  /** The site's, which the days and outages are in. */
  timeZone: string
  /** The newest first. */
  outages: Outage[]
}
