import { createHash, randomBytes } from 'node:crypto'
import { DurableObject } from 'cloudflare:workers'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const SESSION_TIMEOUT = 30 * MINUTE

/** One event, already validated and cleaned by src/server/track.ts. */
export type Hit = {
  /** Set by our own script, so a resent event counts once. */
  id?: string
  originHost: string
  name: string
  path: string
  /** JSON, or null when the event has no properties. */
  props: string | null
  referrerHost: string | null
  utm: { source: string | null; medium: string | null; campaign: string | null }
  country: string | null
  browser: string
  os: string
  device: string
  /** Only ever hashed. Neither is stored. */
  ip: string
  userAgent: string
}

type Salts = { day: number; current: string; previous: string }

/** Columns of `sessions` the stats can be broken down by. */
const BREAKDOWNS = ['source', 'country', 'browser', 'os', 'device'] as const

export type Row = { value: string; count: number }
export type Stats = {
  visitors: number
  sessions: number
  pageviews: number
  /** Share of sessions with one page view and nothing else, 0 to 1. */
  bounceRate: number
  averageSeconds: number
  live: number
  pages: Row[]
  events: Row[]
} & Record<(typeof BREAKDOWNS)[number], Row[]>

/**
 * All data of one site, in its own SQLite database.
 *
 * Each event costs about three row writes, the main thing Cloudflare bills here: the
 * event itself, its hourly count, and its session. Ids carry the time
 * (see #nextId), so a range of time is a range of primary keys and neither
 * table needs an index, which would cost another write.
 */
export class Site extends DurableObject {
  #domain: string | undefined
  #lastId = 0
  /** Recently seen event ids. In memory: a resend follows within seconds. */
  #seen = new Set<string>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.#domain = ctx.storage.kv.get<string>('domain')
  }

  /** Until this is called the object stores nothing, so made-up site ids are free. */
  configure(domain: string) {
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        id INTEGER PRIMARY KEY,
        visitor TEXT NOT NULL,
        last INTEGER NOT NULL,
        pageviews INTEGER NOT NULL,
        events INTEGER NOT NULL,
        entry_path TEXT NOT NULL,
        exit_path TEXT NOT NULL,
        source TEXT,
        medium TEXT,
        campaign TEXT,
        country TEXT,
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
        props TEXT
      );
      CREATE TABLE IF NOT EXISTS counts (
        hour INTEGER NOT NULL,
        name TEXT NOT NULL,
        path TEXT NOT NULL,
        n INTEGER NOT NULL,
        PRIMARY KEY (hour, name, path)
      ) WITHOUT ROWID;
    `)
    this.ctx.storage.kv.put('domain', domain)
    this.#domain = domain
  }

  /** False when the site is unknown, or the event comes from another domain. */
  track(hit: Hit): boolean {
    const domain = this.#domain
    if (!domain) return false
    if (hit.originHost !== domain && !hit.originHost.endsWith(`.${domain}`)) {
      return false
    }
    if (hit.id) {
      if (this.#seen.has(hit.id)) return true
      if (this.#seen.size >= 10_000) this.#seen.clear()
      this.#seen.add(hit.id)
    }

    const now = Date.now()
    // The hash changes every day, so nobody can be followed for longer. Yesterday's
    // is tried too, so a visit that runs past midnight stays one visit.
    const salts = this.#salts(now)
    const visitor = hashVisitor(salts.current, hit)
    const previous = hashVisitor(salts.previous, hit)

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

    const isPageview = hit.name === 'pageview'
    const eventId = this.#nextId(now)
    const sessionId = open?.id ?? eventId

    this.ctx.storage.transactionSync(() => {
      if (open) {
        sql.exec(
          `UPDATE sessions SET last = ?, pageviews = pageviews + ?, events = events + 1,
             exit_path = ? WHERE id = ?`,
          now,
          Number(isPageview),
          hit.path,
          open.id,
        )
      } else {
        const referrer = hit.referrerHost === hit.originHost ? null : hit.referrerHost
        sql.exec(
          `INSERT INTO sessions (id, visitor, last, pageviews, events, entry_path, exit_path,
             source, medium, campaign, country, browser, os, device)
           VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          sessionId,
          visitor,
          now,
          Number(isPageview),
          hit.path,
          hit.path,
          hit.utm.source ?? referrer,
          hit.utm.medium,
          hit.utm.campaign,
          hit.country,
          hit.browser,
          hit.os,
          hit.device,
        )
      }
      sql.exec(
        'INSERT INTO events (id, session, name, path, props) VALUES (?, ?, ?, ?, ?)',
        eventId,
        sessionId,
        hit.name,
        hit.path,
        hit.props,
      )
      sql.exec(
        `INSERT INTO counts (hour, name, path, n) VALUES (?, ?, ?, 1)
         ON CONFLICT DO UPDATE SET n = n + 1`,
        Math.floor(now / HOUR),
        hit.name,
        hit.path,
      )
    })
    return true
  }

  /**
   * Numbers for a range of time (in ms). Page and event counts are kept per hour,
   * so `from` and `to` are widened to whole hours.
   */
  stats(from: number, to: number): Stats | null {
    if (!this.#domain) return null
    const fromHour = Math.floor(from / HOUR)
    const toHour = Math.ceil(to / HOUR)
    const ids = [fromHour * HOUR * 1000, toHour * HOUR * 1000]
    const sql = this.ctx.storage.sql
    const now = Date.now()

    const totals = sql
      .exec<{ visitors: number; sessions: number; bounces: number; ms: number }>(
        `SELECT COUNT(DISTINCT visitor) AS visitors, COUNT(*) AS sessions,
           COALESCE(SUM(pageviews <= 1 AND events <= 1), 0) AS bounces,
           COALESCE(SUM(last - id / 1000), 0) AS ms
         FROM sessions WHERE id >= ? AND id < ?`,
        ...ids,
      )
      .one()
    const { pageviews } = sql
      .exec<{ pageviews: number }>(
        `SELECT COALESCE(SUM(n), 0) AS pageviews FROM counts
         WHERE hour >= ? AND hour < ? AND name = 'pageview'`,
        fromHour,
        toHour,
      )
      .one()
    const { live } = sql
      .exec<{ live: number }>(
        'SELECT COUNT(DISTINCT visitor) AS live FROM sessions WHERE id > ? AND last > ?',
        (now - DAY) * 1000,
        now - 5 * MINUTE,
      )
      .one()

    const counts = (column: 'name' | 'path', where: string) =>
      sql
        .exec<Row>(
          `SELECT ${column} AS value, SUM(n) AS count FROM counts
           WHERE hour >= ? AND hour < ? AND ${where}
           GROUP BY ${column} ORDER BY count DESC, value LIMIT 100`,
          fromHour,
          toHour,
        )
        .toArray()
    const visitorsBy = (column: (typeof BREAKDOWNS)[number]) =>
      sql
        .exec<Row>(
          `SELECT COALESCE(${column}, '') AS value, COUNT(DISTINCT visitor) AS count
           FROM sessions WHERE id >= ? AND id < ?
           GROUP BY value ORDER BY count DESC, value LIMIT 100`,
          ...ids,
        )
        .toArray()

    return {
      visitors: totals.visitors,
      sessions: totals.sessions,
      pageviews,
      bounceRate: totals.sessions ? totals.bounces / totals.sessions : 0,
      averageSeconds: totals.sessions ? totals.ms / totals.sessions / 1000 : 0,
      live,
      pages: counts('path', "name = 'pageview'"),
      events: counts('name', "name <> 'pageview'"),
      source: visitorsBy('source'),
      country: visitorsBy('country'),
      browser: visitorsBy('browser'),
      os: visitorsBy('os'),
      device: visitorsBy('device'),
    }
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

  /** Today's salt and yesterday's. Older ones are gone for good. */
  #salts(now: number): Salts {
    const day = Math.floor(now / DAY)
    const stored = this.ctx.storage.kv.get<Salts>('salts')
    if (stored?.day === day) return stored
    const fresh = () => randomBytes(16).toString('hex')
    const salts = {
      day,
      current: fresh(),
      previous: stored?.day === day - 1 ? stored.current : fresh(),
    }
    this.ctx.storage.kv.put('salts', salts)
    return salts
  }
}

function hashVisitor(salt: string, { ip, userAgent }: Hit) {
  return createHash('sha256')
    .update(`${salt}\n${ip}\n${userAgent}`)
    .digest('hex')
    .slice(0, 16)
}
