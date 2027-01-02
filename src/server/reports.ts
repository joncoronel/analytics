import {
  SESSION_COLUMNS,
  type BreakdownRow,
  type Dimension,
  type Filter,
  type Metrics,
  type PropertyBreakdown,
  type SessionDimension,
  type Vitals,
} from './query'
import { HOUR, addDays, dayBounds, daysBetween, type DateRange, type DateString, type Window } from './time'

/** What a day is added up by. The last four aren't lists people see as such. */
type SummaryDimension = Dimension | 'total' | 'hour' | 'currency' | 'vital'
export const SUMMARY_DIMENSIONS: SummaryDimension[] = [
  ...(Object.keys(SESSION_COLUMNS) as SessionDimension[]),
  'page',
  'event',
  'missing_page',
  'total',
  'hour',
  'currency',
  'vital',
]

/**
 * Sums for one value on one day. Every number can be added up over days, visitors
 * too: a visitor's hash lasts one day, so nobody is in two of them.
 */
type Sums = Partial<
  Record<
    | 'visitors'
    | 'sessions'
    | 'pageviews'
    | 'events'
    | 'bounces'
    | 'ms'
    | 'engagedMs'
    | 'engagedViews'
    | 'scroll'
    | 'scrollViews'
    | 'revenue',
    number | null
  >
>
type Row = { value: string } & Sums
export type Totals = Map<string, Sums>

/**
 * Goes up when the numbers of a day are worked out differently, or there are more of
 * them. Every day is then added up again.
 */
export const SUMMARY_VERSION = 1

/** Sent by the script itself: they say nothing about what the visitor did. */
export const PASSIVE_EVENTS = ['pageview', '404']

/** Read and added up in one go. A busy site has up to 150 KB a day for one list. */
const DAYS_AT_ONCE = 30

/** Values kept per day and list. What's beyond is too rare to matter in a top list. */
const MAX_ROWS = 1000

const IS_PAGEVIEW = "e.name = 'pageview'"
const IS_ACTION = `e.name NOT IN ('${PASSIVE_EVENTS.join("', '")}')`

const EVENT_SUMS = `
  COUNT(DISTINCT s.visitor) AS visitors,
  COUNT(*) FILTER (WHERE ${IS_PAGEVIEW}) AS pageviews,
  COUNT(*) FILTER (WHERE ${IS_ACTION}) AS events,
  SUM(e.engaged) AS engagedMs, COUNT(e.engaged) AS engagedViews,
  SUM(e.scroll) AS scroll, COUNT(e.scroll) AS scrollViews`

/** In a list of events, each one counts. */
const LISTED_SUMS = 'COUNT(DISTINCT s.visitor) AS visitors, COUNT(*) AS events'

const SESSION_SUMS = `
  COUNT(DISTINCT s.visitor) AS visitors, COUNT(*) AS sessions,
  SUM(s.pageviews <= 1 AND s.events = 0) AS bounces,
  SUM(s.last - s.id / 1000) AS ms`

/** Longer ones are too rare to read more events for. */
const LONGEST_VISIT = 6 * HOUR

/** As text. SQLite has 1 and 0 for true and false, and only tells them apart by type. */
const PROPERTY_VALUE = `CASE WHEN p.type IN ('true', 'false') THEN p.type ELSE CAST(p.value AS TEXT) END`

/** Vitals are counted in steps of 10%, so their percentiles can be added up too. */
const VITAL_STEP = Math.log(1.1)

/**
 * Adds up a site's visits and events.
 *
 * Works a day at a time. Days that are over are read from `summaries`, unless there
 * are filters. Between days it lets go of the thread: a Durable Object does one thing
 * at a time, and events must not wait for a long report.
 */
export class Reports {
  #sql: SqlStorage
  #timeZone: string
  #known: DateRange

  /** `known` are the days there can be events on. Others aren't looked at. */
  constructor(sql: SqlStorage, timeZone: string, known: DateRange) {
    this.#sql = sql
    this.#timeZone = timeZone
    this.#known = known
  }

  /**
   * `until` cuts the last day off at so many ms after midnight, to compare an
   * unfinished day with the same part of another.
   */
  async total(
    range: DateRange | Window,
    dimension: SummaryDimension,
    filters: Filter[],
    until?: number,
  ): Promise<Totals> {
    const totals: Totals = new Map()
    if ('start' in range) {
      addRows(totals, await this.window(range, dimension, filters))
      return totals
    }
    await this.eachDay(range, dimension, filters, until, (_, rows) => addRows(totals, rows))
    return totals
  }

  async eachDay(
    range: DateRange,
    dimension: SummaryDimension,
    filters: Filter[],
    until: number | undefined,
    use: (day: DateString, rows: Row[]) => void,
  ) {
    let summaries = new Map<string, string>()
    for (const [i, day] of daysBetween(range).entries()) {
      if (i % DAYS_AT_ONCE === 0) {
        if (i > 0) await scheduler.wait(0)
        if (filters.length === 0) summaries = this.#summaries(dimension, day)
      }
      if (day < this.#known.from || day > this.#known.to) {
        use(day, [])
        continue
      }
      const isCut = until !== undefined && day === range.to
      const summary = isCut ? undefined : summaries.get(day)
      if (summary) {
        use(day, JSON.parse(summary) as Row[])
        continue
      }
      use(day, this.day(day, dimension, filters, isCut ? until : undefined))
      await scheduler.wait(0)
    }
  }

  #summaries(dimension: SummaryDimension, from: DateString) {
    const found = this.#sql.exec<{ day: string; rows: string }>(
      'SELECT day, rows FROM summaries WHERE dimension = ? AND day >= ? AND day < ?',
      dimension,
      from,
      addDays(from, DAYS_AT_ONCE),
    )
    return new Map(found.toArray().map(({ day, rows }) => [day, rows]))
  }

  /** One day, from the visits and events themselves. */
  day(date: DateString, dimension: SummaryDimension, filters: Filter[], until?: number): Row[] {
    const { start, end } = dayBounds(date, this.#timeZone)
    return this.#rows({ start, end: until === undefined ? end : Math.min(end, start + until) }, dimension, filters)
  }

  /**
   * Any stretch of time. A visit counts when somebody was there in it, and not only when it
   * started in it: of the last 30 minutes, you want to see everyone. So a visit can be in more
   * than one point. Page views and events are those of this time. `step` is for "hour".
   */
  async window(window: Window, dimension: SummaryDimension, filters: Filter[], step = HOUR): Promise<Row[]> {
    const rows = this.#rows(window, dimension, filters, step)
    await scheduler.wait(0)
    return rows
  }

  #rows(
    { start, end }: Window,
    dimension: SummaryDimension,
    filters: Filter[],
    /** Only for a window: how long a point is. Left out, it's a whole day, and visits count where they start. */
    step?: number,
  ): Row[] {
    const isWindow = step !== undefined
    const where = filterSql(filters, start, end)

    const events = (value: string, condition: string, sums = EVENT_SUMS) =>
      this.#sql
        .exec<Row>(
          `SELECT ${value} AS value, ${sums}
           FROM events e JOIN sessions s ON s.id = e.session
           WHERE e.id >= ? AND e.id < ? AND ${condition} ${where.sql}
           GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT ${MAX_ROWS}`,
          start * 1000,
          end * 1000,
          ...where.params,
        )
        .toArray()
    const sessions = (value: string) =>
      this.#sql
        .exec<Row>(
          isWindow
            ? `SELECT ${value} AS value, ${SESSION_SUMS},
                 SUM(COALESCE(w.pageviews, 0)) AS pageviews, SUM(COALESCE(w.events, 0)) AS events
               FROM sessions s LEFT JOIN (
                 SELECT e.session, COUNT(*) FILTER (WHERE ${IS_PAGEVIEW}) AS pageviews,
                   COUNT(*) FILTER (WHERE ${IS_ACTION}) AS events
                 FROM events e WHERE e.id >= ? AND e.id < ? GROUP BY 1
               ) w ON w.session = s.id
               WHERE s.id >= ? AND s.id < ? AND s.last >= ? ${where.sql}
               GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT ${MAX_ROWS}`
            : `SELECT ${value} AS value, ${SESSION_SUMS},
                 SUM(s.pageviews) AS pageviews, SUM(s.events) AS events
               FROM sessions s
               WHERE s.id >= ? AND s.id < ? ${where.sql}
               GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT ${MAX_ROWS}`,
          ...(isWindow
            ? [start * 1000, end * 1000, (start - LONGEST_VISIT) * 1000, end * 1000, start]
            : [start * 1000, end * 1000]),
          ...where.params,
        )
        .toArray()

    switch (dimension) {
      case 'page':
        return events('e.path', "e.name = 'pageview'")
      case 'event':
        return events('e.name', "e.name <> 'pageview'", LISTED_SUMS)
      case 'missing_page':
        return events('e.path', "e.name = '404'", LISTED_SUMS)
      case 'currency':
        return events(
          'e.currency',
          'e.currency IS NOT NULL',
          'COUNT(*) AS events, SUM(e.revenue) AS revenue',
        )
      case 'total':
        return joinRows(sessions("''"), events("''", 'TRUE'), 'sessions')
      case 'hour': {
        const hour = (id: string) => `CAST((${id} / 1000 - ${start}) / ${step ?? HOUR} AS TEXT)`
        if (isWindow) return events(hour('e.id'), 'TRUE', `${EVENT_SUMS}, COUNT(DISTINCT e.session) AS sessions`)
        return joinRows(sessions(hour('s.id')), events(hour('e.id'), 'TRUE'), 'events')
      }
      case 'vital':
        return this.#sql
          .exec<Row>(
            `SELECT v.key || ':' || CAST(ROUND(LN(MAX(v.value, 1)) / ${VITAL_STEP}) AS INTEGER) AS value,
               COUNT(*) AS events
             FROM events e JOIN sessions s ON s.id = e.session, json_each(e.vitals) v
             WHERE e.id >= ? AND e.id < ? AND e.vitals IS NOT NULL ${where.sql}
             GROUP BY 1`,
            start * 1000,
            end * 1000,
            ...where.params,
          )
          .toArray()
      default:
        return sessions(`COALESCE(s.${SESSION_COLUMNS[dimension]}, '')`)
    }
  }

  /** The properties an event was sent with, and the values of each. */
  async properties(range: DateRange | Window, event: string, filters: Filter[]): Promise<PropertyBreakdown> {
    const keys = new Map<string, Totals>()
    const windows =
      'start' in range
        ? [range]
        : daysBetween(range)
            .filter((day) => day >= this.#known.from && day <= this.#known.to)
            .map((day) => dayBounds(day, this.#timeZone))
    for (const { start, end } of windows) {
      const where = filterSql(filters, start, end)
      const rows = this.#sql
        .exec<Row & { key: string }>(
          `SELECT p.key AS key, ${PROPERTY_VALUE} AS value,
             COUNT(DISTINCT s.visitor) AS visitors, COUNT(*) AS events
           FROM events e JOIN sessions s ON s.id = e.session, json_each(e.props) p
           WHERE e.id >= ? AND e.id < ? AND e.name = ? AND p.value IS NOT NULL ${where.sql}
           GROUP BY 1, 2 ORDER BY events DESC LIMIT ${MAX_ROWS}`,
          start * 1000,
          end * 1000,
          event,
          ...where.params,
        )
        .toArray()
      for (const { key, ...row } of rows) {
        const totals = keys.get(key) ?? new Map<string, Sums>()
        keys.set(key, totals)
        addRows(totals, [row])
      }
      await scheduler.wait(0)
    }
    const byName = [...keys].sort(([a], [b]) => (a < b ? -1 : 1))
    return byName.map(([key, totals]) => ({
      key,
      values: [...totals]
        .map(([value, sums]) => ({ value, visitors: sums.visitors ?? 0, events: sums.events ?? 0 }))
        .sort((a, b) => b.events - a.events)
        .slice(0, 100),
    }))
  }
}

export function addRows(totals: Totals, rows: Row[]) {
  for (const { value, ...sums } of rows) {
    const total = totals.get(value)
    if (!total) {
      totals.set(value, sums)
      continue
    }
    for (const key of Object.keys(sums) as (keyof Sums)[]) {
      total[key] = (total[key] ?? 0) + (sums[key] ?? 0)
    }
  }
}

/**
 * Visits from the first, page views and events from the second. In a total, a visitor
 * counts on the day the visit started. In an hour, whoever was active then does.
 */
function joinRows(sessions: Row[], events: Row[], visitorsFrom: 'sessions' | 'events'): Row[] {
  const rows = new Map<string, Row>()
  for (const row of sessions) {
    const visitors = visitorsFrom === 'sessions' ? row.visitors : 0
    rows.set(row.value, { ...row, visitors, pageviews: 0, events: 0 })
  }
  for (const row of events) {
    const session = rows.get(row.value)
    const visitors = visitorsFrom === 'events' ? row.visitors : (session?.visitors ?? 0)
    rows.set(row.value, { ...session, ...row, visitors })
  }
  return [...rows.values()]
}

export function toMetrics(sums: Sums = {}): Metrics {
  const sessions = sums.sessions ?? 0
  const per = (sum: number | null | undefined, count: number | null | undefined) =>
    count ? (sum ?? 0) / count : null
  return {
    visitors: sums.visitors ?? 0,
    sessions,
    pageviews: sums.pageviews ?? 0,
    events: sums.events ?? 0,
    bounceRate: per(sums.bounces, sessions) ?? 0,
    visitSeconds: (per(sums.ms, sessions) ?? 0) / 1000,
    engagedSeconds: sums.engagedViews ? (sums.engagedMs ?? 0) / sums.engagedViews / 1000 : null,
    scrollPercent: per(sums.scroll, sums.scrollViews),
  }
}

export function toBreakdown(totals: Totals, previous: Totals | null): BreakdownRow[] {
  return [...totals]
    .map(([value, sums]) => ({
      value,
      ...toMetrics(sums),
      previousVisitors: previous ? (previous.get(value)?.visitors ?? 0) : null,
      previousEvents: previous ? (previous.get(value)?.events ?? 0) : null,
    }))
    .sort(
      (a, b) =>
        b.visitors - a.visitors ||
        b.pageviews + b.events - (a.pageviews + a.events) ||
        (a.value < b.value ? -1 : 1),
    )
}

export function toVitals(totals: Totals): Vitals {
  const p75 = (name: string) => {
    const steps = [...totals]
      .filter(([value]) => value.startsWith(`${name}:`))
      .map(([value, sums]) => ({ step: Number(value.split(':')[1]), count: sums.events ?? 0 }))
      .sort((a, b) => a.step - b.step)
    const count = steps.reduce((sum, step) => sum + step.count, 0)
    let seen = 0
    const found = steps.find((step) => (seen += step.count) >= count * 0.75)
    return found ? { p75: Math.round(Math.exp(found.step * VITAL_STEP)), count } : null
  }
  const cls = p75('cls')
  return {
    lcp: p75('lcp'),
    inp: p75('inp'),
    // Kept in thousandths (src/server/track.ts).
    cls: cls && { ...cls, p75: cls.p75 <= 1 ? 0 : cls.p75 / 1000 },
    fcp: p75('fcp'),
    ttfb: p75('ttfb'),
  }
}

/** Conditions on the visit `s`. Only values are parameters; columns come from our own list. */
function filterSql(filters: Filter[], start: number, end: number) {
  let sql = ''
  const params: (string | number)[] = []
  for (const filter of filters) {
    const isContains = filter.operator.startsWith('contains')
    const not = filter.operator.endsWith('_not') ? 'NOT' : ''
    const matches = (column: string) =>
      isContains
        ? `EXISTS (SELECT 1 FROM json_each(?) f WHERE INSTR(LOWER(${column}), LOWER(f.value)) > 0)`
        : `${column} IN (SELECT f.value FROM json_each(?) f)`
    const values = JSON.stringify(filter.values)

    if (filter.dimension !== 'page' && filter.dimension !== 'event' && filter.dimension !== 'property') {
      sql += ` AND ${not} ${matches(`COALESCE(s.${SESSION_COLUMNS[filter.dimension]}, '')`)}`
      params.push(values)
      continue
    }
    // A visit can run past midnight, so its events are looked for a bit around the day.
    const range = [(start - LONGEST_VISIT) * 1000, (end + LONGEST_VISIT) * 1000]
    if (filter.dimension === 'property') {
      sql += ` AND s.id ${not} IN (
        SELECT x.session FROM events x, json_each(x.props) p
        WHERE x.id >= ? AND x.id < ? AND p.key = ? AND ${matches(PROPERTY_VALUE)})`
      params.push(...range, filter.key, values)
    } else {
      const isPage = filter.dimension === 'page'
      sql += ` AND s.id ${not} IN (
        SELECT x.session FROM events x
        WHERE x.id >= ? AND x.id < ? AND x.name ${isPage ? '=' : '<>'} 'pageview'
          AND ${matches(isPage ? 'x.path' : 'x.name')})`
      params.push(...range, values)
    }
  }
  return { sql, params }
}
