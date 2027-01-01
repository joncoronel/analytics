import { exports } from 'cloudflare:workers'
import { channelOf } from './channel'
import { SiteSettings } from './settings'
import type { SeedRows } from './site'
import { DAY, HOUR, MINUTE } from './time'

/**
 * Made-up sites with made-up visits, to design and test with. Only reachable with
 * `pnpm dev` (src/server/route.ts): open /api/dev/seed once. It deletes the sites that
 * are there.
 */

type Weighted<T> = [T, number][]
type Plan = {
  name: string
  domain: string
  /** Visits on an ordinary day, and how much that grew over the whole time. */
  daily: number
  growth: number
  /** Days ago, how many times as busy, and the source that caused it. */
  spikes: { ago: number; times: number; source: string; note?: string }[]
  pages: Weighted<string>
  sources: Weighted<string>
  /** How long ago in minutes it went down, for how long, and why. Without an end it's down now. */
  outages: { ago: number; minutes: number | null; reason: string }[]
  events: { name: string; chance: number; props: () => Record<string, unknown>; amount?: number }[]
}

const DAYS = 400
const NO_ANSWER = 'It gave no answer within 10 seconds.'
const SOURCES: Weighted<string> = [
  ['', 34], ['google.com', 26], ['t.co', 9], ['chatgpt.com', 8], ['github.com', 7],
  ['news.ycombinator.com', 2], ['reddit.com', 4], ['claude.ai', 3], ['perplexity.ai', 2], ['bing.com', 3],
]
const PLACES: Weighted<[string, string, string]> = [
  [['US', 'California', 'San Francisco'], 13], [['US', 'New York', 'New York'], 10],
  [['US', 'Texas', 'Austin'], 7], [['DE', 'Berlin', 'Berlin'], 7], [['GB', 'England', 'London'], 9],
  [['IN', 'Karnataka', 'Bengaluru'], 10], [['NL', 'North Holland', 'Amsterdam'], 5],
  [['BR', 'São Paulo', 'São Paulo'], 6], [['CA', 'Ontario', 'Toronto'], 6], [['FR', 'Île-de-France', 'Paris'], 5],
  [['JP', 'Tokyo', 'Tokyo'], 4], [['AU', 'New South Wales', 'Sydney'], 4], [['PL', 'Mazovia', 'Warsaw'], 3],
]
const DEVICES: Weighted<[string, string, string]> = [
  [['Chrome', 'macOS', 'desktop'], 27], [['Chrome', 'Windows', 'desktop'], 22], [['Safari', 'iOS', 'mobile'], 18],
  [['Chrome', 'Android', 'mobile'], 12], [['Safari', 'macOS', 'desktop'], 9], [['Firefox', 'Linux', 'desktop'], 5],
  [['Edge', 'Windows', 'desktop'], 5], [['Safari', 'iOS', 'tablet'], 2],
]
/** How busy each hour is, in the site's time zone. */
const HOURS = [2, 1, 1, 1, 1, 2, 4, 6, 9, 11, 12, 12, 11, 12, 13, 12, 11, 10, 9, 9, 8, 7, 5, 3]

const PLANS: Plan[] = [
  {
    name: 'skillpeep', domain: 'skillpeep.dev', outages: [{ ago: 19_000, minutes: 35, reason: 'It answered with an error: 503.' }, { ago: 61_000, minutes: 190, reason: NO_ANSWER }], daily: 96, growth: 1.9,
    spikes: [
      { ago: 13, times: 3.4, source: 'news.ycombinator.com', note: 'On Hacker News' },
      { ago: 47, times: 2, source: 't.co', note: 'Launched compare' },
    ],
    pages: [['/', 30], ['/popular', 14], ['/skills/frontend-design', 11], ['/skills/pdf', 9], ['/compare', 8], ['/skills/react-best-practices', 7], ['/trending', 7], ['/match', 5], ['/about', 2]],
    sources: SOURCES,
    events: [
      { name: 'copy_command', chance: 0.24, props: () => ({ skill: pick([['frontend-design', 5], ['pdf', 4], ['xlsx', 2], ['web-perf', 1]]), from: pick([['page', 3], ['list', 2]]) }) },
      { name: 'repo_match_run', chance: 0.07, props: () => ({ found: pick([[true, 4], [false, 1]]) }) },
    ],
  },
  {
    name: 'Yoink X', domain: 'yoinkx.com', outages: [{ ago: 40_300, minutes: 10, reason: 'It answered with an error: 500.' }], daily: 58, growth: 1.5,
    spikes: [{ ago: 5, times: 2.1, source: 't.co', note: 'GIF thread took off' }],
    pages: [['/', 52], ['/credits', 2], ['/privacy', 2], ['/josh/status/1871', 6], ['/emil/status/1902', 5]],
    sources: [['', 38], ['t.co', 34], ['google.com', 14], ['reddit.com', 6], ['chatgpt.com', 3]],
    events: [
      { name: 'save', chance: 0.46, props: () => ({ format: pick([['gif', 6], ['mp4', 3], ['emoji', 1]]), size: pick([['original', 3], ['720p', 4], ['480p', 2]]) }) },
      { name: 'tip', chance: 0.012, props: () => ({ from: 'save_screen' }), amount: 5 },
    ],
  },
  {
    name: 'Cubby UI', domain: 'cubby-ui.dev', outages: [], daily: 44, growth: 0.85,
    spikes: [{ ago: 30, times: 1.9, source: 'github.com' }],
    pages: [['/', 24], ['/docs/components/button', 12], ['/docs/components/text-morph', 14], ['/docs/getting-started/installation', 11], ['/docs/components/drawer', 7], ['/docs/components/select', 6], ['/docs/getting-started/theming', 4]],
    sources: [['', 30], ['github.com', 20], ['google.com', 22], ['t.co', 10], ['ui.shadcn.com', 9], ['claude.ai', 4]],
    events: [{ name: 'copy_install', chance: 0.3, props: () => ({ component: pick([['text-morph', 5], ['button', 3], ['drawer', 2]]), manager: pick([['pnpm', 5], ['npm', 4], ['bun', 2]]) }) }],
  },
  {
    name: 'Vaultplanner', domain: 'vaultplanner.app', outages: [{ ago: 24, minutes: null, reason: NO_ANSWER }, { ago: 30_000, minutes: 1_200, reason: 'It answered with an error: 522.' }], daily: 9, growth: 1.2, spikes: [],
    pages: [['/', 40], ['/plan', 22], ['/pricing', 9]],
    sources: [['', 60], ['google.com', 20]],
    events: [{ name: 'signup', chance: 0.1, props: () => ({ plan: pick([['free', 8], ['pro', 2]]) }) }],
  },
  { name: 'Portfolio', domain: 'portfolio.test', outages: [], daily: 0, growth: 1, spikes: [], pages: [['/', 1]], sources: [['', 1]], events: [] },
]

// The same numbers every time, so two looks at a screen can be compared.
let state = 7
function random() {
  state = (state * 1664525 + 1013904223) % 4294967296
  return state / 4294967296
}
function pick<T>(list: Weighted<T>): T {
  let left = random() * list.reduce((sum, [, weight]) => sum + weight, 0)
  for (const [value, weight] of list) if ((left -= weight) < 0) return value
  return list[0]![0]
}

export async function seed(timeZone: string) {
  state = 7
  const registry = exports.Registry.getByName('main')
  for (const { id } of await registry.list()) await registry.remove(id)
  const made: string[] = []
  for (const plan of PLANS) {
    const site = await registry.create(
      SiteSettings.parse({ name: plan.name, domain: plan.domain, timeZone }),
    )
    const stub = exports.Site.getByName(site.id)
    let rows: SeedRows = { sessions: [], events: [] }
    const now = Date.now()
    const used = new Set<number>()
    for (let ago = plan.daily ? DAYS : -1; ago >= 0; ago--) {
      makeDay(plan, now, ago, timeZone, rows, used)
      if (rows.sessions.length > 1500 || ago === 0) {
        await stub.devImport(rows)
        rows = { sessions: [], events: [] }
      }
    }
    for (const { ago, note } of plan.spikes) {
      if (note) await stub.addNote(dateOf(now - ago * DAY, timeZone), note)
    }
    if (plan.daily) {
      await stub.devImport(makeUptime(plan, now, timeZone))
      await registry.update(site.id, { statusPage: true })
    }
    while (await stub.summarize());
    made.push(`${site.name}: ${site.id}`)
  }
  return made
}

const dateOf = (time: number, timeZone: string) =>
  Temporal.Instant.fromEpochMilliseconds(time).toZonedDateTimeISO(timeZone).toPlainDate().toString()

/** 62 days of checks, so the older days show as not checked. */
function makeUptime({ outages }: Plan, now: number, timeZone: string): SeedRows {
  const rows = outages.map(({ ago, minutes, reason }) => {
    const start = now - ago * MINUTE
    return { start, end: minutes === null ? null : start + minutes * MINUTE, reason }
  })
  const uptime = new Map<string, { day: string; checks: number; down: number; last: number }>()
  for (let time = now - 62 * DAY; time <= now; time += 5 * MINUTE) {
    const day = dateOf(time, timeZone)
    const row = uptime.get(day) ?? { day, checks: 0, down: 0, last: 0 }
    row.checks++
    row.last = time
    if (rows.some(({ start, end }) => time >= start && time < (end ?? Infinity))) row.down++
    uptime.set(day, row)
  }
  return { sessions: [], events: [], uptime: [...uptime.values()], outages: rows }
}

function makeDay(plan: Plan, now: number, ago: number, timeZone: string, rows: SeedRows, used: Set<number>) {
  const date = Temporal.PlainDate.from(dateOf(now - ago * DAY, timeZone))
  const midnight = date.toZonedDateTime(timeZone).epochMilliseconds
  const isWeekend = date.dayOfWeek > 5
  const grown = 1 + (plan.growth - 1) * (1 - ago / DAYS)
  const spike = plan.spikes.find((s) => ago <= s.ago && ago > s.ago - 4)
  const boost = spike ? 1 + (spike.times - 1) * 0.45 ** (spike.ago - ago) : 1
  const visits = Math.round(plan.daily * grown * (isWeekend ? 0.66 : 1) * boost * (0.85 + random() * 0.3))

  const starts = Array.from({ length: visits }, () => {
    const hour = pick(HOURS.map((weight, h): [number, number] => [h, weight]))
    return midnight + hour * HOUR + random() * HOUR
  }).sort((a, b) => a - b)
  // Today is under way, and somebody is there right now.
  if (ago === 0) {
    for (let i = 0; i < Math.ceil(plan.daily / 12); i++) starts.push(now - random() * 25 * MINUTE)
    starts.sort((a, b) => a - b)
  }

  const today: string[] = []
  for (const start of starts) {
    if (start > now) continue
    const isFromSpike = spike && random() < 1 - 1 / boost
    const source = (isFromSpike ? spike.source : pick(plan.sources)) || null
    const [country, region, city] = pick(PLACES)
    const [browser, os, device] = pick(DEVICES)
    const views = random() < 0.46 ? 1 : 2 + Math.floor(random() * 4)
    const nextId = (time: number) => {
      let id = Math.floor(time) * 1000
      while (used.has(id)) id++
      used.add(id)
      return id
    }
    const id = nextId(start)
    let time = start
    let entry = ''
    let path = ''
    let events = 0
    let count = 0
    for (let i = 0; i < views && time < now; i++) {
      path = pick(plan.pages)
      entry ||= path
      const engaged = Math.round((6 + random() ** 2 * 110) * 1000)
      const isSlow = device !== 'desktop'
      rows.events.push({
        id: i === 0 ? id : nextId(time), session: id, name: 'pageview', path, engaged, scroll: Math.round(30 + random() * 70),
        vitals: i === 0
          ? JSON.stringify({
              ttfb: Math.round(60 + random() * 260), fcp: Math.round((isSlow ? 900 : 500) + random() * 900),
              lcp: Math.round((isSlow ? 1500 : 800) + random() ** 2 * 2600), cls: Math.round(random() ** 4 * 220),
              inp: Math.round((isSlow ? 90 : 40) + random() ** 3 * 320),
            })
          : null,
      })
      count++
      time += engaged + 2000
      if (time >= now) break
      for (const event of plan.events) {
        if (random() > event.chance / views) continue
        events++
        rows.events.push({
          id: nextId(time), session: id, name: event.name, path, props: JSON.stringify(event.props()),
          revenue: event.amount ? event.amount * (1 + Math.floor(random() * 3)) : null, currency: event.amount ? 'USD' : null,
        })
      }
    }
    if (random() < 0.012 && time < now) rows.events.push({ id: nextId(time), session: id, name: '404', path: '/old-page' })
    const medium = source === 't.co' && random() < 0.2 ? 'social' : null
    // Some people come back the same day.
    const visitor = today.length && random() < 0.16 ? pick(today.map((v): [string, number] => [v, 1])) : `seed${id}`
    today.push(visitor)
    rows.sessions.push({
      id, visitor, last: Math.min(now, Math.floor(time)), pageviews: count, events, entry_path: entry, exit_path: path,
      source, channel: channelOf(source, medium), referrer: source, medium, campaign: medium ? 'launch' : null,
      country, region: `${region}, ${country}`, city: `${city}, ${region}, ${country}`, browser, os, device,
    })
  }
}
