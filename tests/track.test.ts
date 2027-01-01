import { exports } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SiteInfo } from '../src/server/registry'
import type { Stats } from '../src/server/site'

const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const NOON = Date.UTC(2026, 11, 15, 12)
const MINUTE = 60_000

const send = (path: string, init: RequestInit) =>
  exports.default.fetch(new Request(`https://stats.test${path}`, init))
const admin = (path: string, init: RequestInit = {}) =>
  send(path, { ...init, headers: { authorization: 'Bearer test-token' } })

let site: SiteInfo

type Options = {
  name?: string
  path?: string
  referrer?: string
  props?: Record<string, unknown>
  id?: string
  ip?: string
  ua?: string
  origin?: string
  siteId?: string
  country?: string
}
function track(o: Options = {}) {
  return send(`/api/track?site=${o.siteId ?? site.id}`, {
    method: 'POST',
    headers: {
      origin: o.origin ?? 'https://example.com',
      'user-agent': o.ua ?? CHROME,
      'cf-connecting-ip': o.ip ?? '1.1.1.1',
    },
    cf: { country: o.country ?? 'NL' },
    body: JSON.stringify({
      id: o.id,
      name: o.name ?? 'pageview',
      url: `https://example.com${o.path ?? '/'}`,
      referrer: o.referrer ?? '',
      props: o.props,
    }),
  } as RequestInit)
}
async function stats(from = NOON - 86_400_000, to = NOON + 2 * 86_400_000) {
  const range = `from=${new Date(from).toISOString()}&to=${new Date(to).toISOString()}`
  const response = await admin(`/api/sites/${site.id}/stats?${range}`)
  expect(response.status).toBe(200)
  return response.json<Stats>()
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOON })
  const response = await admin('/api/sites', {
    method: 'POST',
    body: JSON.stringify({ name: 'Shop', domain: 'https://www.example.com/' }),
  })
  expect(response.status).toBe(201)
  site = await response.json<SiteInfo>()
})
afterEach(() => void vi.useRealTimers())

describe('counting', () => {
  it('counts visitors, sessions, pages and events', async () => {
    await track({ path: '/' })
    vi.setSystemTime(NOON + 2 * MINUTE)
    await track({ path: '/pricing?email=a@b.c#top' })
    await track({ name: 'signup', path: '/pricing', props: { plan: 'pro' } })
    await track({ ip: '2.2.2.2', ua: IPHONE, country: 'US', path: '/' })

    const result = await stats()
    expect(result).toMatchObject({
      visitors: 2,
      sessions: 2,
      pageviews: 3,
      bounceRate: 0.5,
      averageSeconds: 60,
      live: 2,
      pages: [
        { value: '/', count: 2 },
        { value: '/pricing', count: 1 },
      ],
      events: [{ value: 'signup', count: 1 }],
      country: [
        { value: 'NL', count: 1 },
        { value: 'US', count: 1 },
      ],
      browser: [
        { value: 'Chrome', count: 1 },
        { value: 'Safari', count: 1 },
      ],
      device: [
        { value: 'desktop', count: 1 },
        { value: 'mobile', count: 1 },
      ],
    })
  })

  it('starts a new session after 30 quiet minutes, for the same visitor', async () => {
    await track()
    vi.setSystemTime(NOON + 29 * MINUTE)
    await track()
    vi.setSystemTime(NOON + 60 * MINUTE)
    await track()
    expect(await stats()).toMatchObject({ visitors: 1, sessions: 2, pageviews: 3, live: 1 })
  })

  it('keeps a visit past midnight whole, and forgets the visitor the next day', async () => {
    const midnight = Date.UTC(2026, 11, 16)
    vi.setSystemTime(midnight - MINUTE)
    await track()
    vi.setSystemTime(midnight + MINUTE)
    await track()
    expect(await stats()).toMatchObject({ visitors: 1, sessions: 1 })
    vi.setSystemTime(midnight + 120 * MINUTE)
    await track()
    expect(await stats()).toMatchObject({ visitors: 2, sessions: 2 })
  })

  it('counts an event that is sent twice once', async () => {
    await track({ id: 'abc' })
    expect((await track({ id: 'abc' })).status).toBe(204)
    expect(await stats()).toMatchObject({ pageviews: 1 })
  })

  it('leaves out what is outside the range', async () => {
    await track()
    vi.setSystemTime(NOON + 180 * MINUTE)
    await track({ path: '/later' })
    const result = await stats(NOON, NOON + 60 * MINUTE)
    expect(result).toMatchObject({ sessions: 1, pages: [{ value: '/', count: 1 }] })
  })

  it('counts events that arrive together', async () => {
    await Promise.all(Array.from({ length: 50 }, (_, i) => track({ ip: `10.0.0.${i % 10}` })))
    expect(await stats()).toMatchObject({ visitors: 10, sessions: 10, pageviews: 50 })
  })
})

describe('sources', () => {
  it.each([
    ['a campaign link', '/?utm_source=news', 'https://google.com/', 'news'],
    ['another site', '/', 'https://www.google.com/search?q=x', 'google.com'],
    ['the site itself', '/', 'https://www.example.com/about', ''],
    ['nowhere', '/', '', ''],
  ])('from %s', async (_, path, referrer, source) => {
    await track({ path, referrer })
    expect((await stats()).source).toEqual([{ value: source, count: 1 }])
  })
})

describe('what is refused', () => {
  it('other domains, look-alikes and made-up sites', async () => {
    expect((await track({ origin: 'https://evil.com' })).status).toBe(403)
    expect((await track({ origin: 'https://notexample.com' })).status).toBe(403)
    expect((await track({ origin: 'null' })).status).toBe(403)
    expect((await track({ siteId: 'aaaaaaaaaaaa' })).status).toBe(403)
    expect((await track({ siteId: 'no' })).status).toBe(403)
    expect((await track({ origin: 'https://www.example.com' })).status).toBe(204)
    expect((await track({ origin: 'https://app.example.com' })).status).toBe(204)
    expect(await stats()).toMatchObject({ pageviews: 2 })
  })

  it('bots', async () => {
    const ua = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
    expect((await track({ ua })).status).toBe(204)
    expect(await stats()).toMatchObject({ pageviews: 0, visitors: 0 })
  })

  it('bodies that make no sense', async () => {
    const post = (body: string) =>
      send(`/api/track?site=${site.id}`, {
        method: 'POST',
        headers: { origin: 'https://example.com', 'user-agent': CHROME },
        body,
      })
    expect((await post('{')).status).toBe(400)
    expect((await post('null')).status).toBe(400)
    expect((await post('{"name":5}')).status).toBe(400)
    expect((await post(JSON.stringify({ name: 'x'.repeat(20_000) }))).status).toBe(413)
  })

  it('the private API without the token', async () => {
    expect((await send('/api/sites', {})).status).toBe(401)
    const headers = { authorization: 'Bearer wrong' }
    expect((await send(`/api/sites/${site.id}/stats`, { headers })).status).toBe(401)
  })
})
