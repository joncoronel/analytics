import { env, exports } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { statusRewrite } from '../src/lib/status-host'
import { runJobs } from '../src/server/jobs'
import type { PublicStatus } from '../src/server/status-api'
import { DAY, HOUR, MINUTE, NOON, accessToken, createSite, registry, send, setTime, siteOf, stubFetch } from './helpers'

const mails: { subject: string }[] = []
beforeEach(() => {
  setTime(NOON)
  stubFetch()
  mails.length = 0
  Object.assign(env, { EMAIL: { send: async (mail: { subject: string }) => void mails.push(mail) } })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** One check for each, 5 minutes apart: "." is answered and "x" is not. */
async function checks(pattern: string, from = NOON) {
  let now = from
  for (const mark of pattern) {
    stubFetch(() => new Response('', { status: mark === 'x' ? 503 : 200 }))
    setTime(now)
    await runJobs(now)
    now += 5 * MINUTE
  }
}

describe('checks', () => {
  it('keep an outage from its first failure until the site answers', async () => {
    const site = await createSite({ timeZone: 'America/New_York' })
    await checks('..xxx.')
    const { state, outages, days, shares, lastCheck } = await siteOf(site).uptime()
    expect(state).toBe('up')
    expect(lastCheck).toBe(NOON + 25 * MINUTE)
    expect(outages).toEqual([
      { from: '2026-12-15T07:10-05:00', to: '2026-12-15T07:25-05:00', minutes: 15, reason: 'It answered with an error: 503.' },
    ])
    expect(days).toHaveLength(90)
    expect(days.at(-1)).toEqual({ date: '2026-12-15', downShare: 0.5, downMinutes: 15 })
    expect(days.at(-2)).toEqual({ date: '2026-12-14', downShare: null, downMinutes: 0 })
    expect(shares).toEqual([7, 30, 90].map((days) => ({ days, share: 0.5 })))
  })

  it('leave out a single failure, also twice with a gap', async () => {
    const site = await createSite()
    await checks('.x.x.')
    await checks('x', NOON + 3 * HOUR)
    await checks('x', NOON + 5 * HOUR)
    expect(await siteOf(site).uptime()).toMatchObject({ outages: [], shares: [{ share: 1 }, {}, {}] })
  })

  it('wait for a site that never answered', async () => {
    const site = await createSite({ uptimeAlert: true, recipients: ['me@example.com'] })
    await checks('xxx')
    expect(await siteOf(site).uptime()).toMatchObject({ state: 'waiting', lastCheck: null, outages: [] })
    expect(mails).toHaveLength(0)
  })

  it('say that it is down, for how long, and that nobody looks anymore', async () => {
    const site = await createSite()
    await checks('.xx')
    expect(await siteOf(site).uptime()).toMatchObject({ state: 'down', outages: [{ to: null, minutes: 5 }] })
    expect((await siteOf(site).status()).downMinutes).toBe(5)

    await registry().update(site.id, { uptimeCheck: false })
    await checks('xx', NOON + 15 * MINUTE)
    setTime(NOON + 2 * HOUR)
    expect(await siteOf(site).uptime()).toMatchObject({
      state: 'unknown',
      outages: [{ from: '2026-12-15T12:05+00:00', to: '2026-12-15T12:10+00:00' }],
    })
    expect((await siteOf(site).status()).downMinutes).toBeNull()
  })

  it('put an outage over midnight in both days', async () => {
    const site = await createSite()
    await checks('.xxx.', Date.UTC(2026, 11, 15, 23, 50))
    const { days } = await siteOf(site).uptime()
    expect(days.slice(-2)).toEqual([
      { date: '2026-12-15', downShare: 1 / 2, downMinutes: 5 },
      { date: '2026-12-16', downShare: 2 / 3, downMinutes: 10 },
    ])
  })

  it('start over for another domain, without mail about the old one', async () => {
    const site = await createSite({ uptimeAlert: true, recipients: ['me@example.com'] })
    await checks('.xx')
    expect(mails.map(({ subject }) => subject)).toEqual(['Shop is down'])
    await registry().update(site.id, { domain: 'not-online-yet.test' })
    await checks('xxx', NOON + 15 * MINUTE)
    expect(await siteOf(site).uptime()).toMatchObject({ state: 'waiting', outages: [] })
    await checks('.', NOON + 30 * MINUTE)
    expect(await siteOf(site).uptime()).toMatchObject({ state: 'up', outages: [] })
    expect(mails).toHaveLength(1)
  })

  it('go on after a move to an earlier time zone', async () => {
    const site = await createSite()
    await checks('.', Date.UTC(2026, 11, 16, 1))
    await registry().update(site.id, { timeZone: 'America/Los_Angeles' })
    const later = Date.UTC(2026, 11, 16, 3)
    await checks('.', later)
    expect(await siteOf(site).uptime()).toMatchObject({ state: 'up', lastCheck: later })
  })

  it('end an outage where the checks stopped', async () => {
    const site = await createSite()
    await checks('.xx')
    const seen = [{ from: '2026-12-15T12:05+00:00', to: '2026-12-15T12:10+00:00', minutes: 5 }]
    setTime(NOON + 3 * HOUR)
    expect(await siteOf(site).uptime()).toMatchObject({ state: 'unknown', outages: seen })
    expect((await siteOf(site).status()).downMinutes).toBeNull()
    await checks('.', NOON + 3 * HOUR)
    expect(await siteOf(site).uptime()).toMatchObject({ state: 'up', outages: seen })
  })

  it('only look at www for a site that never answered without it', async () => {
    const site = await createSite()
    await checks('.')
    stubFetch((url) => new Response('', { status: url.includes('//www.') ? 200 : 503 }))
    for (const minutes of [5, 10]) {
      setTime(NOON + minutes * MINUTE)
      await runJobs(NOON + minutes * MINUTE)
    }
    expect((await siteOf(site).uptime()).state).toBe('down')
  })

  it.each([
    [new DOMException('Too slow', 'TimeoutError'), 'It gave no answer within 10 seconds.'],
    [new TypeError('Connection refused'), 'It could not be reached.'],
  ])('say what went wrong: %s', async (error, reason) => {
    const site = await createSite()
    await checks('.')
    stubFetch(() => Promise.reject(error))
    for (const minutes of [5, 10]) await runJobs(NOON + minutes * MINUTE)
    setTime(NOON + 10 * MINUTE)
    expect((await siteOf(site).uptime()).outages).toMatchObject([{ reason }])
  })

  it('forget what is older than 90 days', async () => {
    const site = await createSite()
    await checks('.xx.')
    await checks('.', NOON + 100 * DAY)
    expect((await siteOf(site).uptime()).outages).toEqual([])
  })
})

describe('the status page', () => {
  const get = (domain: string, init?: RequestInit) => send(`/api/status/${domain}`, init)

  it('is only there when it is on, and shows nothing else', async () => {
    const site = await createSite({ domain: 'status.test', name: 'Status', recipients: ['me@example.com'] })
    expect((await get('status.test')).status).toBe(404)
    await registry().update(site.id, { statusPage: true })
    await checks('.')
    const response = await get('Status.test')
    expect(response.status).toBe(200)
    const status = await response.json<PublicStatus>()
    expect(Object.keys(status).sort()).toEqual(['domain', 'name', 'uptime'])
    expect(status).toMatchObject({ name: 'Status', domain: 'status.test', uptime: { state: 'up' } })
    expect((await send('/status/status.test')).status).toBe(200)
  })

  it.each(['', 'nope.test', '%E0%A4%A', 'status.test/more', "' OR 1=1"])('is not at %j', async (domain) => {
    expect((await get(domain)).status).toBe(404)
  })

  it('has an address of its own, with nothing else there', async () => {
    await createSite({ domain: 'own.test', statusPage: true })
    const at = async (path: string, init?: RequestInit) =>
      (await exports.default.fetch(new Request(`https://status.own.test${path}`, init))).status
    expect(await at('/')).toBe(200)
    expect(await at('/api/status/own.test')).toBe(200)
    const token = { headers: { 'cf-access-jwt-assertion': await accessToken() } }
    for (const path of ['/sites/new', '/api/sites', '/_serverFn/x', '/share/x', '/api/track', '/status']) {
      expect([path, await at(path, token)]).toEqual([path, 404])
    }
  })

  it('moves between both addresses', () => {
    const move = (way: 'input' | 'output', from: string) => statusRewrite[way]({ url: new URL(from) }).href
    expect(move('input', 'https://status.own.test/')).toBe('https://status.own.test/status/own.test')
    expect(move('output', 'https://status.own.test/status/own.test')).toBe('https://status.own.test/')
    for (const url of ['https://stats.test/', 'https://stats.test/status/own.test', 'https://status.own.test/status/other.test']) {
      expect(move('output', url)).toBe(url)
    }
    expect(move('input', 'https://stats.test/')).toBe('https://stats.test/')
  })

  it('can only be read', async () => {
    await createSite({ domain: 'read.test', statusPage: true })
    expect((await get('read.test', { method: 'POST' })).status).toBe(404)
  })
})
