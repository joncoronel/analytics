import { evictDurableObject, runInDurableObject } from 'cloudflare:test'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Breakdown, Live } from '../src/server/query'
import type { SiteInfo } from '../src/server/settings'
import {
  DAY,
  HOUR,
  IPHONE,
  MINUTE,
  NOON,
  admin,
  createSite,
  overview,
  registry,
  report,
  setTime,
  siteOf,
  stubFetch,
  track,
  visitorsBy,
} from './helpers'

let site: SiteInfo
beforeEach(async () => {
  setTime(NOON)
  stubFetch()
  site = await createSite()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('periods', () => {
  it('shows every hour or day, also the empty ones', async () => {
    await track(site)
    const today = await overview(site, { period: 'today' })
    expect(today.interval).toBe('hour')
    expect(today.series).toHaveLength(24)
    expect(today.series[12]).toEqual({
      time: '2026-12-15T12:00+00:00',
      visitors: 1,
      sessions: 1,
      pageviews: 1,
    })
    const week = await overview(site, { period: '7d' })
    expect(week.series.map(({ time, visitors }) => [time, visitors])).toEqual([
      ['2026-12-09', 0],
      ['2026-12-10', 0],
      ['2026-12-11', 0],
      ['2026-12-12', 0],
      ['2026-12-13', 0],
      ['2026-12-14', 0],
      ['2026-12-15', 1],
    ])
    const weeks = await overview(site, { period: '7d' }, { interval: 'week' })
    expect(weeks.series.map(({ time }) => time)).toEqual(['2026-12-09', '2026-12-14'])
    expect((await overview(site, { period: 'year' })).series).toHaveLength(12)
    expect(await overview(site, { period: 'last_month' })).toMatchObject({
      from: '2026-11-01',
      to: '2026-11-30',
    })
    expect(await overview(site, { period: 'all' })).toMatchObject({ from: '2026-12-15' })
  })

  it('looks back from this moment for 30 minutes and 24 hours', async () => {
    const at = async (minutesAgo: number, ip: string, path = '/') => {
      setTime(NOON - minutesAgo * MINUTE)
      await track(site, { ip, path })
    }
    await at(60 * 60, '9.9.9.9')
    await at(25 * 60, '1.1.1.1')
    await at(40, '2.2.2.2', '/start')
    await at(15, '2.2.2.2', '/next')
    await at(0, '3.3.3.3')

    const day = await overview(site, { period: '24h' }, { compare: 'previous' })
    expect(day).toMatchObject({ interval: 'hour', isRolling: true, current: 23, from: '2026-12-14', to: '2026-12-15' })
    expect(day.series).toHaveLength(24)
    expect(day.series.at(-1)).toMatchObject({ time: '2026-12-15T12:00+00:00', visitors: 1, pageviews: 1 })
    expect(day.totals).toMatchObject({ visitors: 2, sessions: 2, pageviews: 3 })
    expect(day.previous!.totals).toMatchObject({ visitors: 1, pageviews: 1 })

    const half = await overview(site, { period: '30m' }, { compare: 'previous' })
    expect(half).toMatchObject({ interval: 'minute', current: 29 })
    expect(half.series).toHaveLength(30)
    expect(half.series[14]).toMatchObject({ time: '2026-12-15T11:45+00:00', visitors: 1, pageviews: 1 })
    // Who was already there counts too, with only what they did since.
    expect(half.totals).toMatchObject({ visitors: 2, sessions: 2, pageviews: 2 })
    expect(half.previous!.totals).toMatchObject({ visitors: 1, pageviews: 1 })
    // A visit is in every point it was active in, with only what was done in this time.
    expect(half.series.map(({ sessions }) => sessions).filter(Boolean)).toEqual([1, 1])
    const sources = { report: 'breakdown', dimension: 'source', query: { period: '30m' } }
    expect((await report<Breakdown>(site, sources)).rows[0]).toMatchObject({ visitors: 2, sessions: 2, pageviews: 2 })
    expect(await visitorsBy(site, 'page', { period: '30m' })).toEqual({ '/': 1, '/next': 1 })
    expect(await visitorsBy(site, 'entry', { period: '30m' })).toEqual({ '/': 1, '/start': 1 })
    const filters = [{ dimension: 'page', values: ['/start'] }]
    expect((await overview(site, { period: '30m', filters })).totals.visitors).toBe(1)
    const csv = await (await admin(`/api/sites/${site.id}/export?period=30m`)).text()
    expect(csv.trim().split('\n')).toHaveLength(3)
  })

  it('compares an hour with the same hour when the clock changed in between', async () => {
    const newYork = await createSite({ timeZone: 'America/New_York' })
    setTime(Date.UTC(2027, 2, 1, 17))
    await track(newYork)
    setTime(Date.UTC(2027, 2, 9, 13)) // 8:00, a week before
    await track(newYork)
    setTime(Date.UTC(2027, 2, 16, 20)) // The clock went forward on the 14th.
    const week = await overview(newYork, { period: '7d' }, { compare: 'previous', interval: 'hour' })
    expect(week.series).toHaveLength(167)
    expect(week.previous!.series).toHaveLength(167)
    const hours = (series: { time: string }[]) => series.map(({ time }) => time.slice(11, 16))
    expect(hours(week.previous!.series)).toEqual(hours(week.series))
    const at = week.series.findIndex(({ time }) => time.startsWith('2027-03-16T08:00'))
    expect(week.previous!.series[at]).toMatchObject({ time: '2027-03-09T08:00-05:00', visitors: 1 })
  })

  it('compares the last 24 hours with nothing when there was nothing yet', async () => {
    await track(site)
    expect((await overview(site, { period: '24h' }, { compare: 'previous' })).previous).toBeNull()
  })

  it("uses the days of the site's time zone", async () => {
    const newYork = await createSite({ timeZone: 'America/New_York' })
    setTime(Date.UTC(2026, 11, 15, 4, 30)) // 23:30 the day before
    await track(newYork)
    setTime(Date.UTC(2026, 11, 15, 14))
    await track(newYork)
    const days = (await overview(newYork, { period: '7d' })).series.slice(-2)
    expect(days.map(({ time, visitors }) => [time, visitors])).toEqual([
      ['2026-12-14', 1],
      ['2026-12-15', 1],
    ])
  })

  it('has 23 and 25 hours when the clock changes', async () => {
    const newYork = await createSite({ timeZone: 'America/New_York' })
    const hours = async (day: string) =>
      (await overview(newYork, { period: { from: day, to: day } })).series.length
    expect(await hours('2026-03-08')).toBe(23)
    expect(await hours('2026-11-01')).toBe(25)
  })

  it('compares today with the same part of yesterday', async () => {
    setTime(NOON - DAY - HOUR)
    await track(site, { path: '/a' })
    setTime(NOON - DAY + 5 * HOUR)
    await track(site, { path: '/b', ip: '2.2.2.2' })
    setTime(NOON)
    await track(site, { path: '/a' })
    const today = await overview(site, { period: 'today' }, { compare: 'previous' })
    expect(today.totals.visitors).toBe(1)
    expect(today.previous).toMatchObject({ from: '2026-12-14', totals: { visitors: 1 } })
    // The chart shows yesterday in full.
    expect(today.previous?.series.reduce((sum, { visitors }) => sum + visitors, 0)).toBe(2)

    const pages = await report<Breakdown>(site, {
      report: 'breakdown',
      dimension: 'page',
      query: { period: 'today' },
      compare: 'previous',
    })
    expect(pages.rows).toMatchObject([{ value: '/a', visitors: 1, previousVisitors: 1 }])
  })

  it('compares with nothing from before the first visit', async () => {
    setTime(NOON - 10 * DAY)
    await track(site)
    setTime(NOON)
    await track(site)
    expect((await overview(site, { period: '7d' }, { compare: 'previous' })).previous).toBeNull()
    const five = { from: '2026-12-11', to: '2026-12-15' }
    expect((await overview(site, { period: five }, { compare: 'previous' })).previous).not.toBeNull()
  })

  it('refuses a period that makes no sense', async () => {
    const ask = (period: unknown) =>
      admin(`/api/sites/${site.id}/report`, {
        method: 'POST',
        body: JSON.stringify({ report: 'overview', query: { period } }),
      })
    expect((await ask('tomorrow')).status).toBe(400)
    expect((await ask({ from: '2026-12-02', to: '2026-12-01' })).status).toBe(400)
    expect((await ask({ from: '2026-02-30', to: '2026-03-01' })).status).toBe(400)
    expect((await ask({ from: '0001-01-01', to: '9999-12-31' })).status).toBe(400)
    expect((await ask({ from: '2020-01-01', to: '2029-12-31' })).status).toBe(200)
  })
})

describe('filters', () => {
  beforeEach(async () => {
    // One: from Google on a desktop, looks at pricing and signs up for pro.
    await track(site, { referrer: 'https://google.com/' })
    await track(site, { path: '/pricing' })
    await track(site, { name: 'signup', path: '/pricing', props: { plan: 'pro' } })
    // Two: direct on a phone, signs up for free.
    await track(site, { ip: '2.2.2.2', ua: IPHONE, path: '/blog/one' })
    await track(site, { ip: '2.2.2.2', ua: IPHONE, name: 'signup', props: { plan: 'free' } })
    // Three: direct on a desktop, only looks.
    await track(site, { ip: '3.3.3.3', path: '/blog/two' })
  })
  const visitors = async (...filters: object[]) =>
    (await overview(site, { filters })).totals.visitors

  it.each([
    [{ dimension: 'source', values: ['google.com'] }, 1],
    [{ dimension: 'source', values: [''] }, 2],
    [{ dimension: 'source', operator: 'is_not', values: ['google.com'] }, 2],
    [{ dimension: 'device', values: ['mobile', 'desktop'] }, 3],
    [{ dimension: 'page', values: ['/pricing'] }, 1],
    [{ dimension: 'page', operator: 'contains', values: ['/BLOG/'] }, 2],
    [{ dimension: 'page', operator: 'contains_not', values: ['/blog/'] }, 1],
    [{ dimension: 'event', values: ['signup'] }, 2],
    [{ dimension: 'event', operator: 'is_not', values: ['signup'] }, 1],
    [{ dimension: 'property', key: 'plan', values: ['pro'] }, 1],
    [{ dimension: 'property', key: 'plan', operator: 'is_not', values: ['pro'] }, 2],
    [{ dimension: 'source', values: ["x' OR 1=1 --"] }, 0],
  ])('%j keeps %i', async (filter, expected) => {
    expect(await visitors(filter)).toBe(expected)
  })

  it('on a property need its name', async () => {
    const query = { filters: [{ dimension: 'property', operator: 'is_not', values: ['x'] }] }
    await expect(overview(site, query)).rejects.toThrow('400')
  })

  it('must all hold, and keep whole visits', async () => {
    const mobile = { dimension: 'device', values: ['mobile'] }
    const signup = { dimension: 'event', values: ['signup'] }
    expect(await visitors(mobile, signup)).toBe(1)
    const filters = [{ dimension: 'event', values: ['signup'] }]
    expect(await visitorsBy(site, 'page', { filters })).toEqual({
      '/': 1,
      '/pricing': 1,
      '/blog/one': 1,
    })
  })

  it('searches a list and gives it in parts', async () => {
    const list = (rest: object) =>
      report<Breakdown>(site, { report: 'breakdown', dimension: 'page', ...rest })
    expect((await list({ search: 'blog' })).total).toBe(2)
    const part = await list({ limit: 1, offset: 1 })
    expect(part.total).toBe(4)
    expect(part.rows).toHaveLength(1)
  })
})

describe('summaries', () => {
  it('give the same numbers as the events themselves', async () => {
    for (let day = 0; day < 4; day++) {
      for (let i = 0; i < 12; i++) {
        setTime(NOON + day * DAY + i * 37 * MINUTE)
        await track(site, {
          ip: `1.1.1.${i % 5}`,
          ua: i % 2 ? IPHONE : undefined,
          path: `/page-${i % 3}`,
          name: i % 4 ? 'pageview' : 'signup',
          referrer: i % 3 ? 'https://google.com/' : '',
          revenue: i % 4 ? undefined : 5,
          currency: 'USD',
        })
      }
    }
    setTime(NOON + 4 * DAY)
    const all = async () => ({
      days: await overview(site, { period: '7d' }, { compare: 'previous' }),
      hours: await overview(site, { period: '7d' }, { interval: 'hour' }),
      lists: await Promise.all(
        ['page', 'event', 'source', 'channel', 'device', 'entry', 'exit'].map((dimension) =>
          report(site, { report: 'breakdown', dimension, query: { period: '7d' } }),
        ),
      ),
    })
    const before = await all()
    expect(before.days.totals.sessions).toBeGreaterThan(20)
    expect(await siteOf(site).summarize()).toBe(4)
    expect(await siteOf(site).summarize()).toBe(0)
    expect(await all()).toEqual(before)
  })

  it('are made again after the time zone changes', async () => {
    setTime(Date.UTC(2026, 11, 15, 2))
    await track(site)
    setTime(Date.UTC(2026, 11, 18, 12))
    await siteOf(site).summarize()
    const days = async () =>
      (await overview(site, { period: '7d' })).series.filter((p) => p.visitors).map((p) => p.time)
    expect(await days()).toEqual(['2026-12-15'])
    await registry().update(site.id, { timeZone: 'America/New_York' })
    expect(await days()).toEqual(['2026-12-14'])
    expect(await siteOf(site).summarize()).toBe(4)
    expect(await days()).toEqual(['2026-12-14'])
  })
})

it('adds up every day again when the way it is done changes', async () => {
  await track(site)
  setTime(NOON + 2 * DAY)
  expect(await siteOf(site).summarize()).toBe(2)
  await runInDurableObject(siteOf(site), (_, { storage }) => {
    storage.sql.exec("UPDATE summaries SET rows = '[]'")
    storage.kv.put('summarized', { version: 0, until: '2026-12-16' })
  })
  expect((await overview(site)).totals.visitors).toBe(0)
  await evictDurableObject(siteOf(site))
  expect((await overview(site)).totals.visitors).toBe(1)
  expect(await siteOf(site).summarize()).toBe(2)
})

it('shows who is there now', async () => {
  await track(site, { path: '/old', ip: '2.2.2.2' })
  setTime(NOON + 10 * MINUTE)
  await track(site, { path: '/a', referrer: 'https://google.com/' })
  await track(site, { path: '/b' })
  const live = await report<Live>(site, { report: 'live' })
  expect(live).toMatchObject({
    visitors: 1,
    pages: [{ value: '/b', visitors: 1 }],
    sources: [{ value: 'google.com', visitors: 1 }],
    countries: [{ value: 'NL', visitors: 1 }],
  })
  expect(live.minutes).toHaveLength(30)
  expect(live.minutes[29]).toBe(2)
  expect(live.minutes[19]).toBe(1)
  expect(live.recent.map(({ path }) => path)).toEqual(['/b', '/a', '/old'])
  expect(live.recent[0]?.time).toBe(NOON + 10 * MINUTE)
})

it('keeps notes', async () => {
  const note = await siteOf(site).addNote('2026-12-15', 'Launched v2')
  await siteOf(site).addNote('2026-01-01', 'Long ago')
  expect((await overview(site)).notes).toEqual([note])
  await siteOf(site).deleteNote(note.id)
  expect((await overview(site)).notes).toEqual([])
})

it('exports events as CSV, and disarms formulas', async () => {
  await track(site, { path: '/a,b', props: { note: 'say "hi"' } })
  await track(site, { name: '=HYPERLINK("http://evil.test")' })
  const response = await admin(`/api/sites/${site.id}/export?period=today`)
  expect(response.headers.get('content-disposition')).toContain('example.com-events.csv')
  const lines = (await response.text()).trim().split('\n')
  expect(lines).toHaveLength(3)
  expect(lines[0]).toMatch(/^time,id,session,visitor,name,path,props/)
  expect(lines[1]).toContain('2026-12-15T12:00:00.000Z')
  expect(lines[1]).toContain(',"/a,b","{""note"":""say \\""hi\\""""}",')
  expect(lines[2]).toContain(`"'=HYPERLINK(""http://evil.test"")"`)
})
