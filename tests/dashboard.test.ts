import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { alignSites } from '../src/lib/align'
import { curve } from '../src/lib/chart'
import { matches, valueLabel } from '../src/lib/dimensions'
import { glance } from '../src/server/glance'
import type { Breakdown, Live } from '../src/server/query'
import type { SiteInfo } from '../src/server/settings'
import { comparedRange } from '../src/server/time'
import { DAY, HOUR, NOON, createSite, overview, report, setTime, siteOf, stubFetch, track } from './helpers'

beforeEach(() => {
  setTime(NOON)
  stubFetch()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('names', () => {
  it.each(['__proto__', 'constructor', 'toString'])('shows an event called %s as it is', (name) => {
    expect(valueLabel('event', name)).toEqual({ name })
  })

  it('are found by the words people see', () => {
    expect(matches('country', 'DE', 'german')).toBe(true)
    expect(matches('city', 'Berlin, Berlin, DE', 'Germany')).toBe(true)
    expect(matches('event', 'outbound', 'another site')).toBe(true)
    expect(matches('source', '', 'direct')).toBe(true)
    expect(matches('country', 'DE', 'de')).toBe(true)
    expect(matches('country', 'DE', 'france')).toBe(false)
  })
})

describe('the point that is going on', () => {
  it('is this hour, this day, or none when the period is over', async () => {
    const site = await createSite()
    await track(site)
    expect((await overview(site, { period: 'today' })).current).toBe(12)
    expect((await overview(site, { period: '7d' })).current).toBe(6)
    expect((await overview(site, { period: 'yesterday' })).current).toBeNull()
    const picked = { from: '2026-12-13', to: '2026-12-15' }
    expect((await overview(site, { period: picked })).current).toBe(2)
    const coming = { from: '2026-12-14', to: '2026-12-20' }
    expect((await overview(site, { period: coming })).current).toBe(1)
  })
})

it.each([
  // This year, on April 10: four months against four months.
  [{ from: '2026-01-01', to: '2026-04-10' }, { from: '2025-09-01', to: '2025-12-10' }],
  // Last 12 months, on January 1.
  [{ from: '2026-02-01', to: '2027-01-01' }, { from: '2025-02-01', to: '2026-01-01' }],
  // Whole months stay whole.
  [{ from: '2026-01-01', to: '2026-04-30' }, { from: '2025-09-01', to: '2025-12-31' }],
  [{ from: '2026-02-01', to: '2026-07-31' }, { from: '2025-08-01', to: '2026-01-31' }],
  // Shorter periods go by days.
  [{ from: '2026-12-09', to: '2026-12-15' }, { from: '2026-12-02', to: '2026-12-08' }],
])('compares %o with %o', (range, before) => {
  expect(comparedRange(range, 'previous')).toEqual(before)
})

it('compares how often an event happened with how often it did', async () => {
  const site = await createSite()
  setTime(NOON - DAY - HOUR)
  await track(site)
  await track(site, { name: 'save' })
  setTime(NOON)
  for (let i = 0; i < 3; i++) await track(site, { name: 'save' })
  const { rows } = await report<Breakdown>(site, {
    report: 'breakdown',
    dimension: 'event',
    query: { period: 'today' },
    compare: 'previous',
  })
  expect(rows).toMatchObject([{ value: 'save', visitors: 1, previousVisitors: 1, events: 3, previousEvents: 1 }])
})

it('searches every row by the words people see', async () => {
  const site = await createSite()
  await track(site, { ip: '1.1.1.1', cf: { country: 'NL' } })
  await track(site, { ip: '2.2.2.2', cf: { country: 'NL' } })
  await track(site, { ip: '3.3.3.3', cf: { country: 'DE' } })
  const search = async (words: string) =>
    await report<Breakdown>(site, { report: 'breakdown', dimension: 'country', search: words, limit: 1 })
  // Further down than the limit reaches.
  expect(await search('german')).toMatchObject({ rows: [{ value: 'DE' }], total: 1 })
  expect((await search('de')).rows).toMatchObject([{ value: 'DE' }])
  expect((await search('France')).total).toBe(0)
})

it('gives every live event its own id', async () => {
  const site = await createSite()
  for (let i = 0; i < 3; i++) await track(site)
  const { recent } = await report<Live>(site, { report: 'live' })
  expect(new Set(recent.map(({ id }) => id)).size).toBe(3)
})

describe('all sites', () => {
  // The other tests here leave sites behind.
  const answered = async (period: Parameters<typeof glance>[0], made: SiteInfo[]) =>
    alignSites(
      (await glance(period))
        .filter((site) => site.overview !== null)
        .filter(({ id }) => made.some((site) => site.id === id)),
    )

  it('share one timeline, also over all time', async () => {
    const old = await createSite({ name: 'Old' })
    const young = await createSite({ name: 'Young' })
    setTime(NOON - 200 * DAY)
    await track(old)
    setTime(NOON)
    await track(old)
    await track(young)
    const { times, sites } = await answered('all', [old, young])
    expect(times[0]).toBe('2026-05-29')
    for (const { overview } of sites) {
      expect(overview.interval).toBe('month')
      expect(overview.series.map(({ time }) => time)).toEqual(times)
      expect(overview.current).toBe(times.length - 1)
      expect(overview.series.at(-1)?.visitors).toBe(1)
    }
  })

  it('stay on their own day in different time zones', async () => {
    setTime(Date.UTC(2026, 11, 15, 2)) // Still the 14th in New York.
    const here = await createSite({ name: 'Here' })
    const there = await createSite({ name: 'There', timeZone: 'America/New_York' })
    await track(here)
    await track(there)
    const { times, sites } = await answered('7d', [here, there])
    expect(times).toHaveLength(8)
    const on = (name: string, day: string) =>
      sites.find((site) => site.name === name)?.overview.series[times.indexOf(day)]?.visitors
    expect([on('Here', '2026-12-15'), on('Here', '2026-12-14')]).toEqual([1, 0])
    expect([on('There', '2026-12-15'), on('There', '2026-12-14')]).toEqual([0, 1])
    expect(sites.map(({ overview }) => overview.current).sort()).toEqual([6, 7])
  })

  it('share the same moments in the last 24 hours, whatever their time zones', async () => {
    setTime(Date.UTC(2026, 11, 15, 2))
    const here = await createSite({ name: 'Here' })
    const there = await createSite({ name: 'There', timeZone: 'America/New_York' })
    await track(here)
    await track(there)
    const { times, sites } = await answered('24h', [here, there])
    expect(times).toHaveLength(24)
    for (const { overview } of sites) {
      expect(overview.current).toBe(23)
      expect(overview.series.at(-1)?.visitors).toBe(1)
    }
  })

  it('all show hours or all show days', async () => {
    setTime(Date.UTC(2026, 11, 3, 2)) // The 3rd, and still the 2nd in New York.
    const here = await createSite({ name: 'Here' })
    const there = await createSite({ name: 'There', timeZone: 'America/New_York' })
    await track(here)
    await track(there)
    const { times, sites } = await answered('month', [here, there])
    expect(sites.map(({ overview }) => overview.interval)).toEqual(['day', 'day'])
    expect(times).toEqual(['2026-12-01', '2026-12-02', '2026-12-03'])
  })

  it('are compared with the same earlier dates', async () => {
    const here = await createSite({ name: 'Here' })
    const there = await createSite({ name: 'There', timeZone: 'America/New_York' })
    setTime(Date.UTC(2025, 5, 1, 12))
    await track(here)
    await track(there)
    setTime(Date.UTC(2026, 3, 3, 2)) // Day 93 of the year, and still day 92 in New York.
    const { sites } = await answered('year', [here, there])
    const before = (name: string) => sites.find((site) => site.name === name)?.overview.previous
    expect(before('Here')).toMatchObject({ from: '2025-09-01', to: '2025-12-03' })
    expect(before('There')).toMatchObject({ from: '2025-09-01', to: '2025-12-02' })
  })

  it('show without one that fails', async () => {
    const good = await createSite({ name: 'Good' })
    const gone = await createSite({ name: 'Gone' })
    await track(good)
    await siteOf(gone).erase()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const period of ['30d', 'all'] as const) {
      const sites = await glance(period)
      expect(sites.find(({ name }) => name === 'Gone')?.overview).toBeNull()
      expect(sites.find(({ name }) => name === 'Good')?.overview?.totals.visitors).toBe(1)
    }
  })
})

it('draws a line only as far as there are numbers', () => {
  expect(curve([0, 1, 0.5], 5).whole).toMatch(/ 50 50$/)
  expect(curve([0.5], 24).whole).toBe('M0 50h0')
  expect(curve([]).whole).toBe('')
})
