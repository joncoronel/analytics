import { createHash, randomBytes } from 'node:crypto'
import { DurableObject } from 'cloudflare:workers'
import type { z } from 'zod'
import { matches } from '../lib/dimensions'
import { channelOf } from './channel'
import { isEqual } from './is-equal'
import { migrate } from './migrate'
import type {
  Breakdown,
  BreakdownInput,
  Compare,
  Filter,
  Interval,
  Live,
  Metrics,
  Note,
  Overview,
  OverviewInput,
  Point,
  PropertiesInput,
  PropertyBreakdown,
  Period,
  Query,
  ReportRequest,
  Vitals,
  VitalsInput,
} from './query'
import { UPTIME_SCHEMA, UptimeLog } from './uptime'
import { runReport, runSharedReport, type SharedReport } from './report'
import {
  PASSIVE_EVENTS,
  Reports,
  SUMMARY_DIMENSIONS,
  SUMMARY_VERSION,
  addRows,
  toBreakdown,
  toMetrics,
  toVitals,
  type Totals,
} from './reports'
import {
  DAY,
  HOUR,
  MINUTE,
  ROLLING,
  addDays,
  comparedRange,
  countDays,
  dayBounds,
  daysBetween,
  defaultInterval,
  isRolling,
  localDate,
  localTime,
  resolvePeriod,
  rollingWindow,
  startOf,
  type DateRange,
  type DateString,
  type RollingPeriod,
  type Window,
} from './time'

/** Reports that may wait for each other, over all share links of a site. */
const MAX_WAITING = 50

const SESSION_TIMEOUT = 30 * MINUTE
const LIVE_WINDOW = 5 * MINUTE
/** Days are summarized from 3 at night, when visits that ran past midnight are over. */
const SUMMARY_HOUR = 3
/** Per run of the jobs, which come every 5 minutes. */
const SUMMARIES_AT_ONCE = 10
type Summarized = { version: number; until: DateString }

/** Who sent it. Only ever hashed: neither is stored. */
export type Sender = { originHost: string; ip: string; userAgent: string }

/** One page view or event, already checked and cleaned by src/server/track.ts. */
export type Hit = Sender & {
  /** Set by the script, so an event that is sent again counts once. */
  id?: string
  name: string
  path: string
  /** JSON, or null when the event has no properties. */
  props: string | null
  revenue: number | null
  currency: string | null
  /** From the address of the page, such as utm_source. */
  source: string | null
  /** The host of the page before. */
  referrer: string | null
  medium: string | null
  campaign: string | null
  term: string | null
  content: string | null
  country: string | null
  region: string | null
  city: string | null
  browser: string
  os: string
  device: string
}

/** What the script measured while a page was open. */
export type Engagement = Sender & {
  view: number
  engagedMs: number
  scroll: number
  vitals: string | null
}

type Row = Record<string, SqlStorageValue>
export type SeedRows = { sessions: Row[]; events: Row[]; uptime?: Row[]; outages?: Row[] }

export type SiteConfig = { domain: string; timeZone: string }
export type SiteStatus = {
  live: number
  /** When the last event came in, in ms. Null before the first. */
  lastEvent: number | null
  /** How long it has been down. Null while it's up, or isn't checked. */
  downMinutes: number | null
  databaseBytes: number
}

const SCHEMA = [
  `CREATE TABLE sessions (
     id INTEGER PRIMARY KEY,
     visitor TEXT NOT NULL,
     last INTEGER NOT NULL,
     pageviews INTEGER NOT NULL,
     -- Events that show the visitor did something
     events INTEGER NOT NULL,
     entry_path TEXT NOT NULL,
     exit_path TEXT NOT NULL,
     source TEXT,
     channel TEXT NOT NULL,
     referrer TEXT,
     medium TEXT,
     campaign TEXT,
     term TEXT,
     content TEXT,
     country TEXT,
     region TEXT,
     city TEXT,
     browser TEXT NOT NULL,
     os TEXT NOT NULL,
     device TEXT NOT NULL
   );
   CREATE INDEX sessions_visitor ON sessions (visitor);
   CREATE TABLE events (
     id INTEGER PRIMARY KEY,
     session INTEGER NOT NULL,
     name TEXT NOT NULL,
     path TEXT NOT NULL,
     props TEXT,
     revenue REAL,
     currency TEXT,
     -- Of page views: ms in view, how far down in %, and web vitals as JSON
     engaged INTEGER,
     scroll INTEGER,
     vitals TEXT
   );
   -- Days that are over, added up (src/server/reports.ts). Rows are JSON.
   CREATE TABLE summaries (
     dimension TEXT NOT NULL,
     day TEXT NOT NULL,
     rows TEXT NOT NULL,
     PRIMARY KEY (dimension, day)
   ) WITHOUT ROWID;
   CREATE TABLE notes (
     id INTEGER PRIMARY KEY,
     date TEXT NOT NULL,
     text TEXT NOT NULL
   );`,
  UPTIME_SCHEMA,
]

/**
 * All data of one site, in its own SQLite database.
 *
 * Row writes are the main thing Cloudflare bills here. An event costs two (itself and
 * its session), and the engagement with a page two more. Ids carry the time (see
 * #nextId), so a range of time is a range of primary keys, and needs no index.
 */
export class Site extends DurableObject {
  #config: SiteConfig | undefined
  #lastId = 0
  /** Recently seen event ids. In memory: a resend follows within seconds. */
  #seen = new Set<string>()
  #shared: Promise<unknown> = Promise.resolve()
  #waiting = 0

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.#config = ctx.storage.kv.get<SiteConfig>('config')
    if (!this.#config) return
    migrate(ctx.storage, SCHEMA)
    const summarized = ctx.storage.kv.get<Summarized>('summarized')
    if (summarized && summarized.version !== SUMMARY_VERSION) this.#forgetSummaries()
  }

  /** Until this is called the object stores nothing, so made-up site ids are free. */
  configure(config: SiteConfig) {
    migrate(this.ctx.storage, SCHEMA)
    if (this.#config && this.#config.timeZone !== config.timeZone) {
      // Days now start at another moment, so they are added up again.
      this.#forgetSummaries()
    }
    const isMoved = this.#config && this.#config.domain !== config.domain
    this.ctx.storage.kv.put('config', config)
    this.#config = config
    if (isMoved) this.#uptime().forget()
  }

  async erase() {
    this.#config = undefined
    this.#lastId = 0
    this.#seen.clear()
    await this.ctx.storage.deleteAll()
  }

  // Your own visits

  /**
   * Goes into the link that leaves out your own visits. Without it, anybody could pass on a
   * link that stops a site from counting whoever opens it. Made when it's first asked for.
   */
  ownerCode(): string {
    this.#configured()
    const stored = this.ctx.storage.kv.get<string>('ownerCode')
    if (stored) return stored
    const code = randomBytes(16).toString('hex')
    this.ctx.storage.kv.put('ownerCode', code)
    return code
  }

  isOwnerCode(originHost: string, code: string): boolean {
    if (!this.#owns(originHost)) return false
    const own = this.ctx.storage.kv.get<string>('ownerCode')
    return !!own && isEqual(code, own)
  }

  // Tracking

  /** The id of the event, or null when the site is unknown or the event is from elsewhere. */
  track(hit: Hit): number | null {
    if (!this.#owns(hit.originHost)) return null
    if (hit.id) {
      if (this.#seen.has(hit.id)) return 0
      if (this.#seen.size >= 10_000) this.#seen.clear()
      this.#seen.add(hit.id)
    }

    const now = Date.now()
    const [visitor, previous] = this.#visitors(hit, now)
    const sql = this.ctx.storage.sql
    const open = sql
      .exec<{ id: number }>(
        `SELECT id FROM sessions
         WHERE visitor IN (?, ?) AND last > ? ORDER BY id DESC LIMIT 1`,
        visitor,
        previous,
        now - SESSION_TIMEOUT,
      )
      .toArray()
      .at(0)

    const pageviews = Number(hit.name === 'pageview')
    const events = Number(!PASSIVE_EVENTS.includes(hit.name))
    // Coming from another page of the site isn't a source.
    const referrer = hit.referrer && this.#owns(hit.referrer) ? null : hit.referrer
    const source = hit.source ?? referrer
    const eventId = this.#nextId(now)
    const sessionId = open?.id ?? eventId

    this.ctx.storage.transactionSync(() => {
      if (open) {
        sql.exec(
          `UPDATE sessions SET last = ?, pageviews = pageviews + ?, events = events + ?,
             exit_path = ? WHERE id = ?`,
          now,
          pageviews,
          events,
          hit.path,
          open.id,
        )
      } else {
        insert(sql, 'sessions', {
          id: sessionId,
          visitor,
          last: now,
          pageviews,
          events,
          entry_path: hit.path,
          exit_path: hit.path,
          source,
          channel: channelOf(source, hit.medium),
          referrer,
          medium: hit.medium,
          campaign: hit.campaign,
          term: hit.term,
          content: hit.content,
          country: hit.country,
          region: hit.region,
          city: hit.city,
          browser: hit.browser,
          os: hit.os,
          device: hit.device,
        })
      }
      insert(sql, 'events', {
        id: eventId,
        session: sessionId,
        name: hit.name,
        path: hit.path,
        props: hit.props,
        revenue: hit.revenue,
        currency: hit.currency,
      })
    })
    return eventId
  }

  /** Adds what was measured to a page view. Sent more than once, each time with the totals. */
  engage(engagement: Engagement): boolean {
    if (!this.#owns(engagement.originHost)) return false
    const now = Date.now()
    const sql = this.ctx.storage.sql
    const view = sql
      .exec<{ session: number; visitor: string; last: number }>(
        `SELECT e.session, s.visitor, s.last FROM events e JOIN sessions s ON s.id = e.session
         WHERE e.id = ? AND e.name = 'pageview'`,
        engagement.view,
      )
      .toArray()
      .at(0)
    // Nobody can change the numbers of somebody else's visit.
    if (!view || !this.#visitors(engagement, now).includes(view.visitor)) return false

    this.ctx.storage.transactionSync(() => {
      sql.exec(
        // The message with the most time is the newest, whatever order they arrive in.
        `UPDATE events SET engaged = ?1, scroll = ?2, vitals = COALESCE(?3, vitals)
         WHERE id = ?4 AND COALESCE(engaged, 0) <= ?1`,
        engagement.engagedMs,
        engagement.scroll,
        engagement.vitals,
        engagement.view,
      )
      if (view.last > now - SESSION_TIMEOUT) {
        sql.exec('UPDATE sessions SET last = ? WHERE id = ?', now, view.session)
      }
    })
    return true
  }

  // Reports

  report(request: ReportRequest) {
    return runReport(this, request)
  }

  /** One at a time: anyone with a link can ask, and tracking shouldn't suffer from it. */
  async sharedReport(request: ReportRequest, always: Filter[]): Promise<SharedReport> {
    if (this.#waiting >= MAX_WAITING) {
      return { ok: false, status: 429, error: 'Too busy. Try again in a moment' }
    }
    this.#waiting++
    const result = this.#shared.then(() => runSharedReport(this, request, always))
    this.#shared = result.catch(() => {}).then(() => void this.#waiting--)
    return result
  }

  /** The days of a period, in the site's time zone. "All" starts with the first visit. */
  range(period: Period): DateRange {
    if (isRolling(period)) return this.#daysOf(rollingWindow(period, Date.now()))
    const today = localDate(Date.now(), this.#configured().timeZone)
    return resolvePeriod(period, today, this.#firstDay())
  }

  dayCount(query: Query) {
    return countDays(this.range(query.period))
  }

  async overview({
    query,
    compare,
    interval: wanted,
  }: z.infer<typeof OverviewInput>): Promise<Overview> {
    if (isRolling(query.period)) return this.#rollingOverview(query.period, query.filters, compare)
    const range = this.range(query.period)
    const interval = wanted ?? defaultInterval(range)
    const reports = this.#reports()
    const previous = this.#before(range, compare, interval)
    const currencies = await reports.total(range, 'currency', query.filters)
    const numbers = await this.#numbers(reports, range, interval, query.filters)
    const earlier =
      previous &&
      (await this.#numbers(reports, previous, interval, query.filters, this.#untilNow(range)))
    return {
      ...range,
      interval,
      isRolling: false,
      ...numbers,
      current: this.#current(range, interval, numbers.series),
      revenue: toRevenue(currencies),
      notes: this.notes(range),
      previous: previous &&
        earlier && {
          ...previous,
          totals: earlier.totals,
          series: interval === 'hour' ? pairHours(numbers.series, earlier.series) : earlier.series,
        },
    }
  }

  async #rollingOverview(
    period: RollingPeriod,
    filters: Filter[],
    compare: Compare,
  ): Promise<Overview> {
    const { points, step, interval } = ROLLING[period]
    const { timeZone } = this.#configured()
    const reports = this.#reports()
    const window = rollingWindow(period, Date.now())
    const before = this.#windowBefore(window, period, compare)
    // The chart has the period before in full, and its totals stop where this one has got to.
    const numbers = async (part: Window) => {
      const whole = { start: part.start, end: part.start + points * step }
      const rows = new Map((await reports.window(whole, 'hour', filters, step)).map((row) => [Number(row.value), row]))
      return {
        totals: toMetrics((await reports.total(part, 'total', filters)).get('')),
        series: Array.from({ length: points }, (_, i): Point => ({
          time: localTime(part.start + i * step, timeZone).toString({ timeZoneName: 'never', smallestUnit: 'minute' }),
          visitors: rows.get(i)?.visitors ?? 0,
          sessions: rows.get(i)?.sessions ?? 0,
          pageviews: rows.get(i)?.pageviews ?? 0,
        })),
      }
    }
    return {
      ...this.#daysOf(window),
      interval,
      isRolling: true,
      ...(await numbers(window)),
      current: points - 1,
      revenue: toRevenue(await reports.total(window, 'currency', filters)),
      notes: this.notes(this.#daysOf(window)),
      previous: before && { ...this.#daysOf(before), ...(await numbers(before)) },
    }
  }

  async breakdown(input: z.infer<typeof BreakdownInput>): Promise<Breakdown> {
    const { query, dimension, compare } = input
    const { period, filters } = query
    const reports = this.#reports()
    const range = this.#span(period)
    const before = 'start' in range ? this.#windowBefore(range, period, compare) : this.#before(range, compare)
    const until = 'start' in range ? undefined : this.#untilNow(range)
    const current = await reports.total(range, dimension, filters)
    const previous = before && (await reports.total(before, dimension, filters, until))
    const all = toBreakdown(current, previous)
    const rows = input.search ? all.filter(({ value }) => matches(dimension, value, input.search)) : all
    return { rows: rows.slice(input.offset, input.offset + input.limit), total: rows.length }
  }

  properties({ query, event }: z.infer<typeof PropertiesInput>): Promise<PropertyBreakdown> {
    return this.#reports().properties(this.#span(query.period), event, query.filters)
  }

  async vitals({ query }: z.infer<typeof VitalsInput>): Promise<Vitals> {
    return toVitals(await this.#reports().total(this.#span(query.period), 'vital', query.filters))
  }

  live(): Live {
    const now = Date.now()
    const sql = this.ctx.storage.sql
    const visitorsBy = (column: 'exit_path' | 'source' | 'country') =>
      sql
        .exec<{ value: string; visitors: number }>(
          `SELECT COALESCE(${column}, '') AS value, COUNT(DISTINCT visitor) AS visitors
           FROM sessions WHERE id > ? AND last > ?
           GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 20`,
          ...liveBounds(now),
        )
        .toArray()

    const minutes = Array.from({ length: 30 }, () => 0)
    const current = Math.floor(now / MINUTE)
    for (const { minute, views } of sql.exec<{ minute: number; views: number }>(
      `SELECT id / ${1000 * MINUTE} AS minute, COUNT(*) AS views FROM events
       WHERE id >= ? AND name = 'pageview' GROUP BY 1`,
      (current - 29) * MINUTE * 1000,
    )) {
      minutes[29 - (current - minute)] = views
    }
    return {
      visitors: this.#liveVisitors(now),
      pages: visitorsBy('exit_path'),
      sources: visitorsBy('source'),
      countries: visitorsBy('country'),
      minutes,
      recent: sql
        .exec<Live['recent'][number]>(
          `SELECT e.id, e.id / 1000 AS time, e.name, e.path, s.country, s.device
           FROM events e JOIN sessions s ON s.id = e.session
           WHERE e.id > ? ORDER BY e.id DESC LIMIT 30`,
          (now - 30 * MINUTE) * 1000,
        )
        .toArray(),
    }
  }

  status(): SiteStatus {
    const sql = this.ctx.storage.sql
    const last = sql.exec<{ id: number | null }>('SELECT MAX(id) AS id FROM events').one().id
    return {
      live: this.#liveVisitors(Date.now()),
      lastEvent: last && Math.floor(last / 1000),
      downMinutes: this.#uptime().downMinutes(Date.now()),
      databaseBytes: sql.databaseSize,
    }
  }

  /** Events as they came in, oldest first. `after` is the id of the last one you have. */
  exportEvents(query: Query, after: number, limit: number) {
    const { start, end } = this.#bounds(query.period)
    return this.ctx.storage.sql
      .exec<Record<(typeof EXPORT_COLUMNS)[number], string | number | null>>(
        // Both tables have an id. The other names are in one of them.
        `SELECT e.id, ${EXPORT_COLUMNS.slice(1).join(', ')}
         FROM events e JOIN sessions s ON s.id = e.session
         WHERE e.id >= ? AND e.id < ? ORDER BY e.id LIMIT ?`,
        Math.max(after + 1, start * 1000),
        end * 1000,
        limit,
      )
      .toArray()
  }

  // Uptime

  /** Says whether the site is down now. `domain` may have changed while it was being checked. */
  recordCheck(now: number, domain: string, problem: string | null): boolean {
    return domain === this.#configured().domain && this.#uptime().record(now, problem)
  }

  pauseChecks() {
    this.#uptime().pause()
  }

  uptime() {
    return this.#uptime().report(Date.now())
  }

  // Notes

  notes({ from, to }: DateRange): Note[] {
    return this.ctx.storage.sql
      .exec<Note>(
        'SELECT id, date, text FROM notes WHERE date >= ? AND date <= ? ORDER BY date, id',
        from,
        to,
      )
      .toArray()
  }

  addNote(date: DateString, text: string): Note {
    this.#configured()
    return this.ctx.storage.sql
      .exec<Note>('INSERT INTO notes (date, text) VALUES (?, ?) RETURNING id, date, text', date, text)
      .one()
  }

  deleteNote(id: number) {
    this.ctx.storage.sql.exec('DELETE FROM notes WHERE id = ?', id)
  }

  /**
   * Adds up the days that are over and weren't yet, some at a time. Called every few
   * minutes (src/server/jobs.ts). Until then reports read those days in full.
   */
  async summarize(): Promise<number> {
    const { timeZone } = this.#configured()
    const now = Date.now()
    // Also without visitors, so yesterday's salts don't stay longer than they should.
    this.#salts(now)
    const today = localDate(now, timeZone)
    const last = addDays(today, localTime(now, timeZone).hour >= SUMMARY_HOUR ? -1 : -2)
    const done = this.ctx.storage.kv.get<Summarized>('summarized')?.until
    const from = done ? addDays(done, 1) : this.#firstDay()
    const days = daysBetween({ from, to: last }).slice(0, SUMMARIES_AT_ONCE)
    const reports = this.#reports()
    for (const day of days) {
      for (const dimension of SUMMARY_DIMENSIONS) {
        this.ctx.storage.sql.exec(
          'INSERT OR REPLACE INTO summaries (dimension, day, rows) VALUES (?, ?, ?)',
          dimension,
          day,
          JSON.stringify(reports.day(day, dimension, [])),
        )
        await scheduler.wait(0)
        // Another time zone was set, or the site was deleted, while this waited.
        if (this.#config?.timeZone !== timeZone) return 0
      }
      this.ctx.storage.kv.put<Summarized>('summarized', { version: SUMMARY_VERSION, until: day })
    }
    return days.length
  }

  /** Writes made-up rows. Only for src/server/dev-seed.ts. */
  devImport({ sessions, events, uptime = [], outages = [] }: SeedRows) {
    if (!import.meta.env.DEV) throw new Error('Only with pnpm dev')
    this.ctx.storage.transactionSync(() => {
      for (const row of sessions) insert(this.ctx.storage.sql, 'sessions', row)
      for (const row of events) insert(this.ctx.storage.sql, 'events', row)
      for (const row of uptime) insert(this.ctx.storage.sql, 'uptime', row)
      for (const row of outages) insert(this.ctx.storage.sql, 'outages', row)
    })
  }

  // Helpers

  #configured(): SiteConfig {
    if (!this.#config) throw new Error('No such site')
    return this.#config
  }

  /** Whether a host is the site's domain, or under it. */
  #owns(host: string) {
    const domain = this.#config?.domain
    return !!domain && (host === domain || host.endsWith(`.${domain}`))
  }

  #forgetSummaries() {
    this.ctx.storage.sql.exec('DELETE FROM summaries')
    this.ctx.storage.kv.delete('summarized')
  }

  #uptime() {
    return new UptimeLog(this.ctx.storage, this.#configured().timeZone)
  }

  #reports() {
    const { timeZone } = this.#configured()
    const known = { from: this.#firstDay(), to: localDate(Date.now(), timeZone) }
    return new Reports(this.ctx.storage.sql, timeZone, known)
  }

  #firstDay(): DateString {
    const { timeZone } = this.#configured()
    const first = this.ctx.storage.sql
      .exec<{ id: number | null }>('SELECT MIN(id) AS id FROM sessions')
      .one().id
    return localDate(first ? first / 1000 : Date.now(), timeZone)
  }

  /** The days of a period, or the stretch of time when it isn't made of days. */
  #span(period: Period): DateRange | Window {
    return isRolling(period) ? rollingWindow(period, Date.now()) : this.range(period)
  }

  #bounds(period: Period): Window {
    const span = this.#span(period)
    if ('start' in span) return span
    const { timeZone } = this.#configured()
    return { start: dayBounds(span.from, timeZone).start, end: dayBounds(span.to, timeZone).end }
  }

  #daysOf({ start, end }: Window): DateRange {
    const { timeZone } = this.#configured()
    return { from: localDate(start, timeZone), to: localDate(end - 1, timeZone) }
  }

  /** As #before, for a stretch of time. A year is 364 days here, so it's the same weekday. */
  #windowBefore({ start, end }: Window, period: Period, compare: Compare): Window | null {
    if (!compare || !isRolling(period)) return null
    const { points, step } = ROLLING[period]
    const back = compare === 'year' ? 364 * DAY : points * step
    const first = this.ctx.storage.sql
      .exec<{ id: number | null }>('SELECT MIN(id) AS id FROM sessions')
      .one().id
    return first !== null && start - back >= first / 1000 ? { start: start - back, end: end - back } : null
  }

  /** Null when it starts before the first visit: a part of a period compares with nothing. */
  #before(range: DateRange, compare: Compare, interval?: Interval) {
    const before = compare && comparedRange(range, compare, interval)
    return before && before.from >= this.#firstDay() ? before : null
  }

  /** For a period that ends today: how far today is, in ms. */
  #untilNow(range: DateRange) {
    const { timeZone } = this.#configured()
    const now = Date.now()
    return range.to === localDate(now, timeZone)
      ? now - dayBounds(range.to, timeZone).start
      : undefined
  }

  /** The chart's points, and the totals. Only the totals stop at `until` on the last day. */
  async #numbers(
    reports: Reports,
    range: DateRange,
    interval: Interval,
    filters: Filter[],
    until?: number,
  ): Promise<{ totals: Metrics; series: Point[] }> {
    const points = new Map<string, Point>()
    const add = (time: string, sums: { [K in keyof Omit<Point, 'time'>]?: number | null } = {}) => {
      const point = points.get(time) ?? { time, visitors: 0, sessions: 0, pageviews: 0 }
      points.set(time, point)
      point.visitors += sums.visitors ?? 0
      point.sessions += sums.sessions ?? 0
      point.pageviews += sums.pageviews ?? 0
    }
    let totals: Totals = new Map()
    if (interval !== 'hour') {
      await reports.eachDay(range, 'total', filters, undefined, (day, rows) => {
        if (until === undefined || day !== range.to) addRows(totals, rows)
        // A week or month that starts before the period is shown from the period's start.
        const start = startOf(interval, day)
        add(start < range.from ? range.from : start, rows[0])
      })
      // The chart has the last day in full, so its part for the totals is read apart.
      if (until !== undefined) addRows(totals, reports.day(range.to, 'total', filters, until))
    } else {
      totals = await reports.total(range, 'total', filters, until)
      const { timeZone } = this.#configured()
      await reports.eachDay(range, 'hour', filters, undefined, (day, rows) => {
        const { start, end } = dayBounds(day, timeZone)
        const hours = new Map(rows.map((row) => [Number(row.value), row]))
        for (let hour = 0; start + hour * HOUR < end; hour++) {
          const time = localTime(start + hour * HOUR, timeZone)
          add(time.toString({ timeZoneName: 'never', smallestUnit: 'minute' }), hours.get(hour))
        }
      })
    }
    return { totals: toMetrics(totals.get('')), series: [...points.values()] }
  }

  #current({ to }: DateRange, interval: Interval, series: Point[]) {
    const now = Date.now()
    const today = localDate(now, this.#configured().timeZone)
    if (to < today) return null
    return series.findLastIndex(({ time }) =>
      interval === 'hour' ? Date.parse(time) <= now : time <= today,
    )
  }

  #liveVisitors(now: number) {
    return this.ctx.storage.sql
      .exec<{ visitors: number }>(
        'SELECT COUNT(DISTINCT visitor) AS visitors FROM sessions WHERE id > ? AND last > ?',
        ...liveBounds(now),
      )
      .one().visitors
  }

  /** The time in ms times 1000, plus a counter for events in the same ms. */
  #nextId(now: number) {
    if (!this.#lastId) {
      this.#lastId = this.ctx.storage.sql
        .exec<{ id: number }>('SELECT COALESCE(MAX(id), 0) AS id FROM events')
        .one().id
    }
    this.#lastId = Math.max(this.#lastId + 1, now * 1000)
    return this.#lastId
  }

  /**
   * The sender's hash today, and the one from yesterday. It changes at midnight in the
   * site's time zone, so nobody can be followed for longer than a day. Yesterday's is
   * there for visits that run past midnight. Older ones are overwritten. Cloudflare can
   * put a database back to any moment in the last 30 days, so after those they're gone.
   */
  #visitors(sender: Sender, now: number): [string, string] {
    const { current, previous } = this.#salts(now)
    return [hashVisitor(current, sender), hashVisitor(previous, sender)]
  }

  #salts(now: number) {
    const day = localDate(now, this.#configured().timeZone)
    let salts = this.ctx.storage.kv.get<{ day: string; current: string; previous: string }>('salts')
    if (salts?.day !== day) {
      const fresh = () => randomBytes(16).toString('hex')
      salts = {
        day,
        current: fresh(),
        previous: salts?.day === addDays(day, -1) ? salts.current : fresh(),
      }
      this.ctx.storage.kv.put('salts', salts)
    }
    return salts
  }
}

export const EXPORT_COLUMNS = [
  'id', 'session', 'visitor', 'name', 'path', 'props', 'revenue', 'currency', 'engaged', 'scroll',
  'source', 'channel', 'referrer', 'medium', 'campaign', 'term', 'content', 'country', 'region',
  'city', 'browser', 'os', 'device',
] as const

/** Visits longer than 6 hours are rare, and this keeps the live view from reading all day. */
function liveBounds(now: number): [number, number] {
  return [(now - 6 * HOUR) * 1000, now - LIVE_WINDOW]
}

/**
 * Gives each hour the one it's compared with: the same hour of the same day, counted from the
 * start. Days of 23 or 25 hours would otherwise shift all hours after them. An hour that didn't
 * exist back then gets the one before it.
 */
function pairHours(series: Point[], earlier: Point[]): Point[] {
  const keys = (points: Point[]) => {
    const days = [...new Set(points.map(({ time }) => time.slice(0, 10)))]
    return points.map(({ time }) => `${days.indexOf(time.slice(0, 10))} ${time.slice(11, 16)}`)
  }
  const known = new Map<string, Point>()
  for (const [i, key] of keys(earlier).entries()) if (!known.has(key)) known.set(key, earlier[i]!)
  let last = earlier[0]!
  return keys(series).map((key) => (last = known.get(key) ?? last))
}

function toRevenue(currencies: Totals): Overview['revenue'] {
  return [...currencies]
    .map(([currency, sums]) => ({ currency, amount: sums.revenue ?? 0, count: sums.events ?? 0 }))
    .sort((a, b) => b.count - a.count)
}

function insert(sql: SqlStorage, table: 'sessions' | 'events' | 'uptime' | 'outages', row: Row) {
  const columns = Object.keys(row)
  sql.exec(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    ...Object.values(row),
  )
}

function hashVisitor(salt: string, { ip, userAgent }: Sender) {
  return createHash('sha256')
    .update(`${salt}\n${ip}\n${userAgent}`)
    .digest('hex')
    .slice(0, 16)
}
