import { DAY, MINUTE, addDays, localDate, localTime, type DateString } from './time'

/** How often the jobs run (cloudflare.config.ts), so how long one failed check stands for. */
export const CHECK_MINUTES = 5
const SHOWN_DAYS = 90
/** Two failures this close together are one outage. One alone is a hiccup. */
const SAME_TROUBLE = 3 * CHECK_MINUTES * MINUTE
/** Without a check for this long, nobody knows. */
const STALE = 6 * CHECK_MINUTES * MINUTE

export const UPTIME_SCHEMA = `
  CREATE TABLE uptime (
    day TEXT PRIMARY KEY,
    checks INTEGER NOT NULL,
    down INTEGER NOT NULL,
    last INTEGER NOT NULL
  ) WITHOUT ROWID;
  CREATE TABLE outages (
    start INTEGER PRIMARY KEY,
    -- Empty while it lasts
    end INTEGER,
    reason TEXT NOT NULL
  );`

export type Outage = {
  /** As the site's own clock shows it, such as "2026-12-18T14:05-08:00". */
  from: string
  to: string | null
  minutes: number
  reason: string
}
export type UptimeDay = { date: DateString; checks: number; downMinutes: number }
export type Uptime = {
  /** `waiting` until the site answers for the first time. `unknown` when it isn't checked anymore. */
  state: 'up' | 'down' | 'waiting' | 'unknown'
  lastCheck: number | null
  /** The last 90 days, today last. Days without checks have 0. */
  days: UptimeDay[]
  /** Share of the checks that were answered, 0 to 1. Null without checks. */
  shares: { days: number; share: number | null }[]
  /** The site's, which the days and outages are in. */
  timeZone: string
  /** The newest first. */
  outages: Outage[]
}

type OutageRow = { start: number; end: number | null; reason: string }
type DayRow = { day: DateString; checks: number; down: number; last: number }

/** Whether a site answered, kept in its own database. One row a day, and one for each outage. */
export class UptimeLog {
  #storage: DurableObjectStorage
  #timeZone: string

  constructor(storage: DurableObjectStorage, timeZone: string) {
    this.#storage = storage
    this.#timeZone = timeZone
  }

  /** Keeps one check, `problem` being what was wrong. Says whether the site is down now. */
  record(now: number, problem: string | null): boolean {
    const { sql, kv } = this.#storage
    return this.#storage.transactionSync(() => {
      const outage = this.#current()
      if (!problem) {
        if (outage) sql.exec('UPDATE outages SET end = ? WHERE start = ?', now, outage.start)
        kv.delete('failed')
        this.#count(now, 1, 0)
        return false
      }
      if (outage) {
        this.#count(now, 1, 1)
        return true
      }
      // A site that never answered isn't down. It isn't there yet, or its domain has a typo.
      if (!this.#last()) return false

      const first = kv.get<{ at: number; problem: string }>('failed')
      if (!first || first.at < now - SAME_TROUBLE) {
        kv.put('failed', { at: now, problem })
        this.#count(now, 1, 0)
        return false
      }
      kv.delete('failed')
      sql.exec('INSERT INTO outages (start, reason) VALUES (?, ?)', first.at, first.problem)
      this.#count(first.at, 0, 1)
      this.#count(now, 1, 1)
      return true
    })
  }

  /** Nobody checks from here on, so an outage can't be said to go on. */
  pause() {
    const last = this.#last()
    if (last) this.#storage.sql.exec('UPDATE outages SET end = ? WHERE end IS NULL', last)
    this.#storage.kv.delete('failed')
  }

  /** When the outage that is going on began, in ms. */
  downSince(): number | null {
    return this.#current()?.start ?? null
  }

  report(now: number): Uptime {
    const { sql } = this.#storage
    const today = localDate(now, this.#timeZone)
    const from = addDays(today, 1 - SHOWN_DAYS)
    const rows = new Map(
      sql.exec<DayRow>('SELECT * FROM uptime WHERE day >= ?', from).toArray().map((row) => [row.day, row]),
    )
    const days = Array.from({ length: SHOWN_DAYS }, (_, i) => {
      const date = addDays(from, i)
      const { checks = 0, down = 0 } = rows.get(date) ?? {}
      return { date, checks, downMinutes: down * CHECK_MINUTES }
    })
    const share = (count: number) => {
      const part = days.slice(-count)
      const checks = part.reduce((sum, day) => sum + day.checks, 0)
      const down = part.reduce((sum, day) => sum + day.downMinutes, 0) / CHECK_MINUTES
      return { days: count, share: checks ? 1 - down / checks : null }
    }
    const clock = (time: number) =>
      localTime(time, this.#timeZone).toString({ timeZoneName: 'never', smallestUnit: 'minute' })
    const outages = sql
      .exec<OutageRow>(
        'SELECT * FROM outages WHERE end IS NULL OR end > ? ORDER BY start DESC LIMIT 50',
        now - SHOWN_DAYS * DAY,
      )
      .toArray()
    const lastCheck = this.#last()
    return {
      state: !lastCheck
        ? 'waiting'
        : lastCheck < now - STALE
          ? 'unknown'
          : outages.some(({ end }) => end === null)
            ? 'down'
            : 'up',
      lastCheck,
      days,
      shares: [7, 30, SHOWN_DAYS].map(share),
      timeZone: this.#timeZone,
      outages: outages.map(({ start, end, reason }) => ({
        from: clock(start),
        to: end === null ? null : clock(end),
        minutes: Math.max(1, Math.round(((end ?? now) - start) / MINUTE)),
        reason,
      })),
    }
  }

  #current() {
    return this.#storage.sql
      .exec<OutageRow>('SELECT * FROM outages WHERE end IS NULL LIMIT 1')
      .toArray()
      .at(0)
  }

  #last() {
    return this.#storage.sql
      .exec<{ last: number }>('SELECT last FROM uptime ORDER BY day DESC LIMIT 1')
      .toArray()
      .at(0)?.last ?? null
  }

  #count(time: number, checks: number, down: number) {
    this.#storage.sql.exec(
      `INSERT INTO uptime (day, checks, down, last) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (day) DO UPDATE SET checks = checks + ?2, down = down + ?3, last = MAX(last, ?4)`,
      localDate(time, this.#timeZone),
      checks,
      down,
      time,
    )
  }
}
