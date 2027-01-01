import { createHash, randomBytes } from 'node:crypto'
import { DurableObject } from 'cloudflare:workers'
import type { z } from 'zod'
import type {
  Breakdown,
  BreakdownInput,
  Interval,
  Live,
  Note,
  Overview,
  OverviewInput,
  Point,
  PropertiesInput,
  PropertyBreakdown,
  Query,
  Vitals,
  VitalsInput,
} from './query'
import { Reports, SUMMARY_DIMENSIONS, toBreakdown, toMetrics, toVitals } from './reports'
import {
  HOUR,
  MINUTE,
  addDays,
  comparedRange,
  dayBounds,
  daysBetween,
  defaultInterval,
  localDate,
  localTime,
  resolvePeriod,
  startOf,
  type DateRange,
  type DateString,
} from './time'

const SESSION_TIMEOUT = 30 * MINUTE
const LIVE_WINDOW = 5 * MINUTE
/** Days are summarized from 3 at night, when visits that ran past midnight are over. */
const SUMMARY_HOUR = 3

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
  source: string | null
  channel: string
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

export type SiteConfig = { domain: string; timeZone: string }
export type SiteStatus = {
  live: number
  /** When the last event came in, in ms. Null before the first. */
  lastEvent: number | null
  databaseBytes: number
}

/** Sent by the script itself: they say nothing about what the visitor did. */
const PASSIVE_EVENTS = new Set(['pageview', '404'])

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

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.#config = ctx.storage.kv.get<SiteConfig>('config')
  }

  /** Until this is called the object stores nothing, so made-up site ids are free. */
  configure(config: SiteConfig) {
    const sql = this.ctx.storage.sql
    sql.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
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
      CREATE INDEX IF NOT EXISTS sessions_visitor ON sessions (visitor);
      CREATE TABLE IF NOT EXISTS events (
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
      CREATE TABLE IF NOT EXISTS summaries (
        dimension TEXT NOT NULL,
        day TEXT NOT NULL,
        rows TEXT NOT NULL,
        PRIMARY KEY (dimension, day)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS notes (
        id INTEGER PRIMARY KEY,
        date TEXT NOT NULL,
        text TEXT NOT NULL
      );
    `)
    if (this.#config && this.#config.timeZone !== config.timeZone) {
      // Days now start at another moment, so they are added up again.
      sql.exec('DELETE FROM summaries')
      this.ctx.storage.kv.delete('summarized')
    }
    this.ctx.storage.kv.put('config', config)
    this.#config = config
  }

  async erase() {
    this.#config = undefined
    this.#lastId = 0
    this.#seen.clear()
    await this.ctx.storage.deleteAll()
  }

  // Tracking

  /** The id of the event, or null when the site is unknown or the event is from elsewhere. */
  track(hit: Hit): number | null {
    if (!this.#accepts(hit)) return null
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
    const events = Number(!PASSIVE_EVENTS.has(hit.name))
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
          source: hit.source,
          channel: hit.channel,
          referrer: hit.referrer,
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
    if (!this.#accepts(engagement)) return false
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
        `UPDATE events SET engaged = MAX(COALESCE(engaged, 0), ?),
           scroll = MAX(COALESCE(scroll, 0), ?), vitals = COALESCE(?, vitals) WHERE id = ?`,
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

  async overview({
    query,
    compare,
    interval: wanted,
  }: z.infer<typeof OverviewInput>): Promise<Overview> {
    const range = this.#range(query)
    const interval = wanted ?? defaultInterval(range)
    const reports = this.#reports()
    const totals = async (range: DateRange, until?: number) =>
      toMetrics((await reports.total(range, 'total', query.filters, until)).get(''))

    const previous = compare && comparedRange(range, compare)
    const currencies = await reports.total(range, 'currency', query.filters)
    return {
      ...range,
      interval,
      totals: await totals(range),
      series: await this.#series(reports, range, interval, query),
      revenue: [...currencies]
        .map(([currency, sums]) => ({
          currency,
          amount: sums.revenue ?? 0,
          count: sums.events ?? 0,
        }))
        .sort((a, b) => b.count - a.count),
      notes: this.notes(range),
      previous: previous && {
        ...previous,
        totals: await totals(previous, this.#untilNow(range)),
        series: await this.#series(reports, previous, interval, query),
      },
    }
  }

  async breakdown(input: z.infer<typeof BreakdownInput>): Promise<Breakdown> {
    const { query, dimension, compare } = input
    const range = this.#range(query)
    const reports = this.#reports()
    const current = await reports.total(range, dimension, query.filters)
    const previous =
      compare &&
      (await reports.total(
        comparedRange(range, compare),
        dimension,
        query.filters,
        this.#untilNow(range),
      ))
    const search = input.search.toLowerCase()
    const rows = toBreakdown(current, previous).filter((row) =>
      row.value.toLowerCase().includes(search),
    )
    return { rows: rows.slice(input.offset, input.offset + input.limit), total: rows.length }
  }

  properties({ query, event }: z.infer<typeof PropertiesInput>): Promise<PropertyBreakdown> {
    return this.#reports().properties(this.#range(query), event, query.filters)
  }

  async vitals({ query }: z.infer<typeof VitalsInput>): Promise<Vitals> {
    return toVitals(await this.#reports().total(this.#range(query), 'vital', query.filters))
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
          `SELECT e.id / 1000 AS time, e.name, e.path, s.country, s.device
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
      databaseBytes: sql.databaseSize,
    }
  }

  /** Events as they came in, oldest first. `after` is the id of the last one you have. */
  exportEvents(query: Query, after: number, limit: number) {
    const range = this.#range(query)
    const { timeZone } = this.#configured()
    return this.ctx.storage.sql
      .exec<Record<(typeof EXPORT_COLUMNS)[number], string | number | null>>(
        `SELECT e.id, e.session, s.visitor, e.name, e.path, e.props, e.revenue, e.currency,
           e.engaged, e.scroll, s.source, s.channel, s.referrer, s.medium, s.campaign, s.term,
           s.content, s.country, s.region, s.city, s.browser, s.os, s.device
         FROM events e JOIN sessions s ON s.id = e.session
         WHERE e.id > ? AND e.id >= ? AND e.id < ? ORDER BY e.id LIMIT ?`,
        after,
        dayBounds(range.from, timeZone).start * 1000,
        dayBounds(range.to, timeZone).end * 1000,
        limit,
      )
      .toArray()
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
   * Adds up the days that are over and weren't yet, at most `limit`. Called every few
   * minutes (src/server/jobs.ts). Until then reports read those days in full.
   */
  async summarize(limit = 10): Promise<number> {
    const { timeZone } = this.#configured()
    const now = Date.now()
    const today = localDate(now, timeZone)
    const last = addDays(today, localTime(now, timeZone).hour >= SUMMARY_HOUR ? -1 : -2)
    const done = this.ctx.storage.kv.get<DateString>('summarized')
    const from = done ? addDays(done, 1) : this.#firstDay()
    const days = daysBetween({ from, to: last }).slice(0, limit)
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
      this.ctx.storage.kv.put('summarized', day)
    }
    return days.length
  }

  // Helpers

  #configured(): SiteConfig {
    if (!this.#config) throw new Error('No such site')
    return this.#config
  }

  #accepts({ originHost }: Sender) {
    const domain = this.#config?.domain
    return !!domain && (originHost === domain || originHost.endsWith(`.${domain}`))
  }

  #reports() {
    return new Reports(this.ctx.storage.sql, this.#configured().timeZone)
  }

  #firstDay(): DateString {
    const { timeZone } = this.#configured()
    const first = this.ctx.storage.sql
      .exec<{ id: number | null }>('SELECT MIN(id) AS id FROM sessions')
      .one().id
    return localDate(first ? first / 1000 : Date.now(), timeZone)
  }

  #range(query: Query): DateRange {
    const today = localDate(Date.now(), this.#configured().timeZone)
    const range = resolvePeriod(query.period, today, this.#firstDay())
    // Ten years is plenty, and keeps a typing mistake from looking at 2,000 years of days.
    if (daysBetween(range).length > 3660) throw new Error('The period is too long')
    return range
  }

  /** For a period that ends today: how far today is, in ms. */
  #untilNow(range: DateRange) {
    const { timeZone } = this.#configured()
    const now = Date.now()
    return range.to === localDate(now, timeZone)
      ? now - dayBounds(range.to, timeZone).start
      : undefined
  }

  async #series(
    reports: Reports,
    range: DateRange,
    interval: Interval,
    query: Query,
  ): Promise<Point[]> {
    const points = new Map<string, Point>()
    const point = (time: string) => {
      const found = points.get(time) ?? { time, visitors: 0, sessions: 0, pageviews: 0 }
      points.set(time, found)
      return found
    }
    const add = (point: Point, sums: { [K in keyof Omit<Point, 'time'>]?: number | null }) => {
      point.visitors += sums.visitors ?? 0
      point.sessions += sums.sessions ?? 0
      point.pageviews += sums.pageviews ?? 0
    }

    if (interval === 'hour') {
      const { timeZone } = this.#configured()
      await reports.eachDay(range, 'hour', query.filters, undefined, (day, rows) => {
        const { start, end } = dayBounds(day, timeZone)
        const hours = new Map(rows.map((row) => [Number(row.value), row]))
        for (let hour = 0; start + hour * HOUR < end; hour++) {
          const time = localTime(start + hour * HOUR, timeZone)
          const label = time.toString({ timeZoneName: 'never', smallestUnit: 'minute' })
          add(point(label), hours.get(hour) ?? {})
        }
      })
    } else {
      await reports.eachDay(range, 'total', query.filters, undefined, (day, rows) => {
        // A week or month that starts before the period is shown from the period's start.
        const start = startOf(interval, day)
        add(point(start < range.from ? range.from : start), rows[0] ?? {})
      })
    }
    return [...points.values()]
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
   * there for visits that run past midnight. Older salts are gone for good.
   */
  #visitors(sender: Sender, now: number): [string, string] {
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
    return [hashVisitor(salts.current, sender), hashVisitor(salts.previous, sender)]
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

function insert(sql: SqlStorage, table: 'sessions' | 'events', row: Record<string, SqlStorageValue>) {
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
