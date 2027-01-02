import { exports } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SiteInfo } from '../src/server/settings'
import type { Breakdown, PropertyBreakdown, Vitals } from '../src/server/query'
import {
  CHROME,
  DAY,
  HOUR,
  IPHONE,
  MINUTE,
  NOON,
  createSite,
  overview,
  post,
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

describe('counting', () => {
  it('counts visitors, visits, pages and events', async () => {
    await track(site, { path: '/' })
    setTime(NOON + 2 * MINUTE)
    await track(site, { path: '/pricing?email=a@b.c#top' })
    await track(site, { name: 'signup', path: '/pricing' })
    await track(site, {
      ip: '2.2.2.2',
      ua: IPHONE,
      cf: { country: 'US', region: 'Texas', city: 'Austin' },
    })

    expect((await overview(site)).totals).toMatchObject({
      visitors: 2,
      sessions: 2,
      pageviews: 3,
      events: 1,
      bounceRate: 0.5,
      visitSeconds: 60,
      engagedSeconds: null,
    })
    expect(await visitorsBy(site, 'page')).toEqual({ '/': 2, '/pricing': 1 })
    expect(await visitorsBy(site, 'event')).toEqual({ signup: 1 })
    expect(await visitorsBy(site, 'entry')).toEqual({ '/': 2 })
    expect(await visitorsBy(site, 'exit')).toEqual({ '/': 1, '/pricing': 1 })
    expect(await visitorsBy(site, 'country')).toEqual({ NL: 1, US: 1 })
    expect(await visitorsBy(site, 'region')).toEqual({ '': 1, 'Texas, US': 1 })
    expect(await visitorsBy(site, 'city')).toEqual({ '': 1, 'Austin, Texas, US': 1 })
    expect(await visitorsBy(site, 'browser')).toEqual({ Chrome: 1, Safari: 1 })
    expect(await visitorsBy(site, 'os')).toEqual({ Windows: 1, iOS: 1 })
    expect(await visitorsBy(site, 'device')).toEqual({ desktop: 1, mobile: 1 })
  })

  it('starts a new visit after 30 quiet minutes, for the same visitor', async () => {
    await track(site)
    setTime(NOON + 29 * MINUTE)
    await track(site)
    setTime(NOON + 60 * MINUTE)
    await track(site)
    expect((await overview(site)).totals).toMatchObject({ visitors: 1, sessions: 2, pageviews: 3 })
  })

  it('keeps a visit past midnight whole, and forgets the visitor the next day', async () => {
    const midnight = Date.UTC(2026, 11, 16)
    setTime(midnight - MINUTE)
    await track(site)
    setTime(midnight + MINUTE)
    await track(site)
    expect((await overview(site)).totals).toMatchObject({ visitors: 1, sessions: 1, pageviews: 2 })
    setTime(midnight + 2 * HOUR)
    await track(site)
    expect((await overview(site)).totals).toMatchObject({ visitors: 2, sessions: 2 })
  })

  it('counts an event that is sent twice once', async () => {
    await track(site, { id: 'abc' })
    expect((await track(site, { id: 'abc' })).status).toBe(204)
    expect((await overview(site)).totals.pageviews).toBe(1)
  })

  it('counts events that arrive together', async () => {
    await Promise.all(Array.from({ length: 50 }, (_, i) => track(site, { ip: `10.0.0.${i % 10}` })))
    expect((await overview(site)).totals).toMatchObject({ visitors: 10, sessions: 10, pageviews: 50 })
  })

  it('lists missing pages, which do not make a visit more than a bounce', async () => {
    await track(site, { path: '/gone' })
    await track(site, { path: '/gone', name: '404' })
    expect(await visitorsBy(site, 'missing_page')).toEqual({ '/gone': 1 })
    expect((await overview(site)).totals).toMatchObject({ bounceRate: 1, events: 0 })
    expect(await visitorsBy(site, 'event')).toEqual({ '404': 1 })
  })

  it('adds up revenue per currency', async () => {
    await track(site, { name: 'purchase', revenue: 29.5, currency: 'usd' })
    await track(site, { name: 'purchase', revenue: 10, currency: 'USD' })
    await track(site, { name: 'purchase', revenue: 5, currency: 'EUR' })
    await track(site, { name: 'purchase', revenue: 99 })
    expect((await overview(site)).revenue).toEqual([
      { currency: 'USD', amount: 39.5, count: 2 },
      { currency: 'EUR', amount: 5, count: 1 },
    ])
  })

  it('lists the properties of an event', async () => {
    await track(site, { name: 'signup', props: { plan: 'pro', seats: 3 } })
    await track(site, { name: 'signup', props: { plan: 'free' }, ip: '2.2.2.2' })
    await track(site, { name: 'signup', props: { plan: 'pro' }, ip: '3.3.3.3' })
    await track(site, { name: 'other', props: { plan: 'no' } })
    const found = await report<PropertyBreakdown>(site, { report: 'properties', event: 'signup' })
    expect(found.find(({ key }) => key === 'plan')?.values).toEqual([
      { value: 'pro', visitors: 2, events: 2 },
      { value: 'free', visitors: 1, events: 1 },
    ])
    expect(found.find(({ key }) => key === 'seats')?.values[0]?.value).toMatch(/^3/)
  })

  it('tells true from 1, and leaves lists and objects out', async () => {
    const nested = JSON.parse('['.repeat(1100) + ']'.repeat(1100))
    const props = { trial: true, count: 1, nested, list: [1], object: {}, nothing: null }
    await track(site, { name: 'signup', props })
    expect(await report<PropertyBreakdown>(site, { report: 'properties', event: 'signup' })).toEqual([
      { key: 'count', values: [{ value: '1', visitors: 1, events: 1 }] },
      { key: 'trial', values: [{ value: 'true', visitors: 1, events: 1 }] },
    ])
    const visitors = async (values: string[]) => {
      const filters = [{ dimension: 'property', key: 'trial', values }]
      return (await overview(site, { filters })).totals.visitors
    }
    expect(await visitors(['true'])).toBe(1)
    expect(await visitors(['1'])).toBe(0)
  })
})

describe('sources', () => {
  it.each([
    ['a campaign', '/?utm_source=news&utm_medium=email', 'https://google.com/', 'news', 'Email'],
    ['an ad', '/?utm_source=google&utm_medium=cpc', '', 'google', 'Paid'],
    ['a search', '/', 'https://www.google.co.uk/search?q=x', 'google.co.uk', 'Search'],
    ['an AI', '/', 'https://gemini.google.com/app', 'gemini.google.com', 'AI'],
    ['an AI that adds a tag', '/?utm_source=chatgpt.com', '', 'chatgpt.com', 'AI'],
    ['a social site', '/', 'https://t.co/abc', 't.co', 'Social'],
    ['another site', '/', 'https://blog.test/post', 'blog.test', 'Referral'],
    ['a look-alike', '/', 'https://notx.com/', 'notx.com', 'Referral'],
    ['webmail', '/', 'https://mail.google.com/', 'mail.google.com', 'Email'],
    ['a document', '/', 'https://docs.google.com/x', 'docs.google.com', 'Referral'],
    ['a part of the site', '/', 'https://app.example.com/', '', 'Direct'],
    ['the site itself', '/', 'https://www.example.com/about', '', 'Direct'],
    ['nowhere', '/', '', '', 'Direct'],
  ])('from %s', async (_, path, referrer, source, channel) => {
    await track(site, { path, referrer })
    expect(await visitorsBy(site, 'source')).toEqual({ [source]: 1 })
    expect(await visitorsBy(site, 'channel')).toEqual({ [channel]: 1 })
  })
})

describe('time on a page', () => {
  const view = async () => (await (await track(site)).json<{ view: number }>()).view

  it('is added to the page view, and makes the visit last longer', async () => {
    const id = await view()
    setTime(NOON + MINUTE)
    const vitals = { lcp: 2000, cls: 0.1, inp: 90, fcp: 'x' }
    expect((await post(site.id, { view: id, engaged: 20_000, scroll: 40, vitals })).status).toBe(204)
    // The one with the most time counts, whatever order they arrive in.
    await post(site.id, { view: id, engaged: 50_000, scroll: 80 })
    await post(site.id, { view: id, engaged: 1_000, scroll: 10 })

    expect((await overview(site)).totals).toMatchObject({
      pageviews: 1,
      bounceRate: 1,
      visitSeconds: 60,
      engagedSeconds: 50,
      scrollPercent: 80,
    })
    const pages = await report<Breakdown>(site, { report: 'breakdown', dimension: 'page' })
    expect(pages.rows[0]).toMatchObject({ value: '/', engagedSeconds: 50, scrollPercent: 80 })

    const found = await report<Vitals>(site, { report: 'vitals' })
    expect(found.fcp).toBeNull()
    expect(found.lcp?.count).toBe(1)
    expect(Math.abs(found.lcp!.p75 - 2000)).toBeLessThan(110)
    expect(Math.abs(found.cls!.p75 - 0.1)).toBeLessThan(0.006)
  })

  it("can't be changed by somebody else", async () => {
    const id = await view()
    const other = { ip: '9.9.9.9' }
    expect((await post(site.id, { view: id, engaged: 9000, scroll: 1 }, other)).status).toBe(403)
    expect((await post(site.id, { view: 123, engaged: 9000, scroll: 1 })).status).toBe(403)
    expect((await overview(site)).totals.engagedSeconds).toBeNull()
  })
})

describe("at a site's own address", () => {
  const at = (path: string, init: RequestInit = {}) =>
    exports.default.fetch(new Request(`https://example.com${path}`, init))
  const message = (headers: Record<string, string> = {}, cf: object = { country: 'NL' }) =>
    ({
      method: 'POST',
      headers: { origin: 'https://example.com', 'user-agent': CHROME, 'cf-connecting-ip': '1.1.1.1', ...headers },
      body: JSON.stringify({ name: 'pageview', url: 'https://example.com/' }),
      cf,
    }) as RequestInit

  it('counts visits, and shows nothing else of the app', async () => {
    expect((await at(`/hi_/e?site=${site.id}`, message())).status).toBe(200)
    expect(await visitorsBy(site, 'country')).toEqual({ NL: 1 })
    for (const path of ['/hi_/', '/hi_/sites', '/hi_/api/sites', '/hi_/e/x']) {
      expect((await at(path)).status).toBe(404)
    }
  })

  it('takes the visitor from a server that passes visits on with the key', async () => {
    const from = (ip: string, key = 'the-key') =>
      message({
        'cf-connecting-ip': '76.76.21.21',
        'x-forward-key': key,
        'x-visitor-ip': ip,
        'x-visitor-country': 'BR',
        'x-visitor-region': 'SP',
        'x-visitor-city': 'S%C3%A3o%20Paulo',
      }, { country: 'US', region: 'Virginia', city: 'Ashburn' })
    const path = `/api/track?site=${site.id}`
    expect((await at(path, from('2.2.2.2'))).status).toBe(200)
    expect((await at(path, from('2.2.2.2'))).status).toBe(200)
    expect((await at(path, from('3.3.3.3'))).status).toBe(200)
    for (const wrong of [from('4.4.4.4', 'guess'), from('4.4.4.4', ''), from('')]) {
      expect((await at(path, wrong)).status).toBe(403)
    }
    expect((await overview(site)).totals).toMatchObject({ visitors: 2, pageviews: 3 })
    expect(await visitorsBy(site, 'city')).toEqual({ 'São Paulo, SP, BR': 2 })
  })

  it("doesn't believe such headers without a key", async () => {
    await at(`/api/track?site=${site.id}`, message({ 'x-visitor-ip': '5.5.5.5', 'x-visitor-country': 'BR' }))
    await at(`/api/track?site=${site.id}`, message())
    expect((await overview(site)).totals.visitors).toBe(1)
    expect(await visitorsBy(site, 'country')).toEqual({ NL: 1 })
  })
})

describe('your own visits', () => {
  it('can only be left out with the code of that site', async () => {
    const status = async (code: string, origin = 'https://example.com', id = site.id) =>
      (await post(id, { code }, { origin })).status
    expect(await status('')).toBe(403)
    const code = await siteOf(site).ownerCode()
    expect(await siteOf(site).ownerCode()).toBe(code)
    expect(await status(code)).toBe(204)
    expect(await status('guess')).toBe(403)
    expect(await status(code, 'https://evil.com')).toBe(403)
    const other = await createSite({ domain: 'other.com' })
    await siteOf(other).ownerCode()
    expect(await status(code, 'https://other.com', other.id)).toBe(403)
    expect((await overview(site)).totals).toMatchObject({ visitors: 0, events: 0 })
  })
})

describe('what is refused', () => {
  it('other domains, look-alikes and made-up sites', async () => {
    const status = async (origin: string, id = site.id) =>
      (await post(id, { name: 'signup' }, { origin })).status
    expect(await status('https://evil.com')).toBe(403)
    expect(await status('https://notexample.com')).toBe(403)
    expect(await status('null')).toBe(403)
    expect(await status('https://example.com', 'aaaaaaaaaaaa')).toBe(403)
    expect(await status('https://example.com', 'no')).toBe(403)
    expect(await status('https://www.example.com')).toBe(204)
    expect(await status('https://app.example.com')).toBe(204)
    expect((await overview(site)).totals.events).toBe(2)
  })

  it('bots', async () => {
    const ua = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
    expect((await track(site, { ua })).status).toBe(204)
    expect((await overview(site)).totals.pageviews).toBe(0)
  })

  it('messages that make no sense', async () => {
    for (const body of ['{', 'null', '[]', '{"name":5}', '{"name":""}']) {
      expect((await post(site.id, body)).status).toBe(400)
    }
    expect((await post(site.id, { name: 'x'.repeat(20_000) })).status).toBe(413)
    // A wrong detail doesn't lose the event.
    const odd = { name: 'odd', url: 5, props: 'x', revenue: 'many', currency: 'dollars' }
    expect((await post(site.id, odd, { ua: CHROME })).status).toBe(204)
    expect(await visitorsBy(site, 'event')).toEqual({ odd: 1 })
  })

  it('what comes in after the time it is for', async () => {
    await track(site)
    setTime(NOON + 3 * DAY)
    expect((await overview(site, { period: 'today' })).totals.pageviews).toBe(0)
  })
})
