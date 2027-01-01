import { CHECK_MINUTES, type Uptime } from './query'
import { DAY, MINUTE, addDays, localDate, localTime, type DateString } from './time'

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
      // Nobody looked for a while, so an outage from before that can't be said to have gone on.
      if (this.#isStale(now)) this.pause()
      const outage = this.#open()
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

  /** Nobody checks from here on. An outage ends with the last check that saw it. */
  pause() {
    const last = this.#last()
    if (last) this.#storage.sql.exec('UPDATE outages SET end = ? WHERE end IS NULL', last)
    this.#storage.kv.delete('failed')
  }

  /** For another domain, which starts from nothing. */
  forget() {
    this.#storage.sql.exec('DELETE FROM uptime')
    this.#storage.sql.exec('DELETE FROM outages')
    this.#storage.kv.delete('failed')
  }

  /** How long it has been down. Null while it's up, or nobody knows. */
  downMinutes(now: number): number | null {
    const outage = this.#isStale(now) ? undefined : this.#open()
    return outage ? minutesBetween(outage.start, now) : null
  }

  report(now: number): Uptime {
    const { sql } = this.#storage
    const today = localDate(now, this.#timeZone)
    const from = addDays(today, 1 - SHOWN_DAYS)
    const rows = new Map(
      sql.exec<DayRow>('SELECT * FROM uptime WHERE day >= ?', from).toArray().map((row) => [row.day, row]),
    )
    const counts = Array.from({ length: SHOWN_DAYS }, (_, i) => {
      const date = addDays(from, i)
      const { checks = 0, down = 0 } = rows.get(date) ?? {}
      return { date, checks, down }
    })
    const share = (count: number) => {
      const part = counts.slice(-count)
      const checks = part.reduce((sum, day) => sum + day.checks, 0)
      const down = part.reduce((sum, day) => sum + day.down, 0)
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
    const isStale = this.#isStale(now)
    return {
      now,
      state: !lastCheck
        ? 'waiting'
        : isStale
          ? 'unknown'
          : outages.some(({ end }) => end === null)
            ? 'down'
            : 'up',
      lastCheck,
      days: counts.map(({ date, checks, down }) => ({
        date,
        downShare: checks ? down / checks : null,
        downMinutes: down * CHECK_MINUTES,
      })),
      shares: [7, 30, SHOWN_DAYS].map(share),
      timeZone: this.#timeZone,
      outages: outages.map(({ start, end, reason }) => {
        const until = end ?? (isStale ? lastCheck : null)
        return {
          from: clock(start),
          to: until === null ? null : clock(until),
          minutes: minutesBetween(start, until ?? now),
          reason,
        }
      }),
    }
  }

  #isStale(now: number) {
    const last = this.#last()
    return last !== null && last < now - STALE
  }

  /** The outage that hasn't ended. */
  #open() {
    return this.#storage.sql
      .exec<OutageRow>('SELECT * FROM outages WHERE end IS NULL LIMIT 1')
      .toArray()
      .at(0)
  }

  #last() {
    // Not simply the newest day: after a move to an earlier time zone, today is the day before it.
    return this.#storage.sql
      .exec<{ last: number | null }>(
        'SELECT MAX(last) AS last FROM (SELECT last FROM uptime ORDER BY day DESC LIMIT 3)',
      )
      .one().last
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

const minutesBetween = (start: number, end: number) => Math.max(1, Math.round((end - start) / MINUTE))
