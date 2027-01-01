import { env } from 'cloudflare:workers'
import { generateKeyPair } from 'jose'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { z } from 'zod'
import { runJobs, sendReport } from '../src/server/jobs'
import type { Overview } from '../src/server/query'
import { ShareInput, SiteChanges } from '../src/server/settings'
import {
  DAY,
  HOUR,
  MINUTE,
  NOON,
  accessToken,
  admin,
  createSite,
  overview,
  post,
  registry,
  send,
  setTime,
  siteOf,
  stubFetch,
  track,
} from './helpers'

type Mail = { to: string[]; subject: string; text: string; html: string }
const mails: Mail[] = []
beforeEach(() => {
  setTime(NOON)
  stubFetch()
  mails.length = 0
  Object.assign(env, { EMAIL: { send: async (mail: Mail) => void mails.push(mail) } })
})
afterEach(async () => {
  for (const { id } of await registry().list()) await registry().remove(id)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('sign-in', () => {
  it('keeps everybody else out of everything but tracking and shared pages', async () => {
    const site = await createSite()
    for (const path of ['/', '/_serverFn/x', '/api/sites', `/api/sites/${site.id}/export`, '/share']) {
      expect((await send(path)).status).toBe(403)
      expect((await admin(path)).status).toBe(200)
    }
    expect((await send('/share/abc')).status).toBe(200)
  })

  it('refuses tokens that are not for this app', async () => {
    const stranger = (await generateKeyPair('RS256')).privateKey
    const tokens = [
      'nonsense',
      await accessToken({ audience: 'another-app' }),
      await accessToken({ issuer: 'https://evil.test' }),
      await accessToken({ key: stranger }),
    ]
    for (const token of tokens) {
      const headers = { 'cf-access-jwt-assertion': token }
      expect((await send('/api/sites', { headers })).status).toBe(403)
    }
    const old = await accessToken()
    setTime(NOON + 2 * HOUR)
    expect((await send('/api/sites', { headers: { 'cf-access-jwt-assertion': old } })).status).toBe(403)
  })

  it('refuses changes that another site asks for', async () => {
    const create = (origin: string) =>
      admin('/api/sites', {
        method: 'POST',
        headers: { origin },
        body: JSON.stringify({ name: 'X', domain: 'x.test' }),
      })
    expect((await create('https://evil.test')).status).toBe(403)
    expect((await create('https://stats.test')).status).toBe(201)
  })
})

describe('sites', () => {
  it('are changed without losing the other settings', async () => {
    const site = await createSite({ recipients: ['me@example.com'], spikeAlert: 50 })
    const changes = SiteChanges.parse({ name: 'New name', domain: 'new.test' })
    expect(await registry().update(site.id, changes)).toEqual({
      ...site,
      name: 'New name',
      domain: 'new.test',
    })
    expect((await track(site)).status).toBe(403)
    expect((await post(site.id, { name: 'x' }, { origin: 'https://new.test' })).status).toBe(204)
  })

  it('keep two changes at once, and stay deleted', async () => {
    const site = await createSite()
    await Promise.all([
      registry().update(site.id, { domain: 'new.test' }),
      registry().update(site.id, { name: 'New name' }),
    ])
    expect(await registry().get(site.id)).toMatchObject({ name: 'New name', domain: 'new.test' })

    const origin = { origin: 'https://other.test' }
    await Promise.all([
      registry().update(site.id, { domain: 'other.test' }),
      registry().remove(site.id),
    ])
    expect((await post(site.id, { name: 'x' }, origin)).status).toBe(403)
  })

  it('refuse a setting that does not exist', () => {
    expect(SiteChanges.safeParse({ timezone: 'UTC' }).success).toBe(false)
    // @ts-expect-error The type refuses it too.
    const changes: z.input<typeof SiteChanges> = { timezone: 'UTC' }
    expect(changes).toBeDefined()
  })

  it('check their settings', async () => {
    const create = async (body: object) =>
      (await admin('/api/sites', { method: 'POST', body: JSON.stringify(body) })).status
    expect(await create({ name: 'X' })).toBe(400)
    expect(await create({ name: 'X', domain: 'x.test', timeZone: 'Mars/Base' })).toBe(400)
    expect(await create({ name: 'X', domain: 'x.test', recipients: ['me'] })).toBe(400)
    expect(await create({ name: 'X', domain: 'x.test', timeZone: 'Europe/Amsterdam' })).toBe(201)
  })

  it('are deleted with everything in them', async () => {
    const site = await createSite()
    await track(site)
    const share = await registry().createShare(site.id, ShareInput.parse({ name: 'Public' }))
    expect(await registry().remove(site.id)).toBe(true)
    expect((await track(site)).status).toBe(403)
    expect((await admin(`/api/sites/${site.id}/export`)).status).toBe(404)
    expect((await send(`/api/share/${share!.token}`)).status).toBe(404)
    expect(await registry().remove(site.id)).toBe(false)
  })
})

describe('share links', () => {
  const ask = (token: string, body: object, cookie = '') =>
    send(`/api/share/${token}/report`, {
      method: 'POST',
      headers: { cookie },
      body: JSON.stringify(body),
    })

  it('show only what they are for', async () => {
    const site = await createSite()
    await track(site, { path: '/a' })
    await track(site, { path: '/a', ip: '2.2.2.2', cf: { country: 'US' } })
    await siteOf(site).addNote('2026-12-15', 'Secret')
    const input = { name: 'US', filters: [{ dimension: 'country', values: ['US'] }] }
    const share = (await registry().createShare(site.id, ShareInput.parse(input)))!

    const shared = await (await ask(share.token, { report: 'overview' })).json<Overview>()
    expect(shared.totals.visitors).toBe(1)
    expect(shared.notes).toEqual([])
    // Asking for what's left out doesn't show it.
    const filters = [{ dimension: 'country', values: ['NL'] }]
    const sneaky = await ask(share.token, { report: 'overview', query: { filters } })
    expect((await sneaky.json<Overview>()).totals.visitors).toBe(0)
    expect((await ask(share.token, { report: 'live' })).status).toBe(403)
    expect((await ask('0'.repeat(32), { report: 'overview' })).status).toBe(404)
  })

  it('refuse an address that is not one, also a nasty one', async () => {
    const nasty = encodeURI('(a+)+$')
    const headers = { cookie: `share_${'a'.repeat(40)}!` }
    const start = performance.now()
    for (const token of ['(', nasty, 'x'.repeat(32)]) {
      expect((await send(`/api/share/${token}`, { headers })).status).toBe(404)
    }
    expect(performance.now() - start).toBeLessThan(1000)
  })

  it('limit how much can be asked', async () => {
    const site = await createSite()
    const { token } = (await registry().createShare(site.id, ShareInput.parse({ name: 'All' })))!
    const country = { dimension: 'country', values: ['US'] }
    const status = async (query: object) => (await ask(token, { report: 'overview', query })).status
    const long = { from: '2024-01-01', to: '2026-12-31' }
    expect(await status({ filters: [country] })).toBe(200)
    expect(await status({ filters: Array(6).fill(country) })).toBe(400)
    expect(await status({ filters: [{ ...country, values: Array(11).fill('US') }] })).toBe(400)
    expect(await status({ period: long })).toBe(200)
    expect(await status({ period: long, filters: [country] })).toBe(400)

    const many = await Promise.all(Array.from({ length: 60 }, () => status({ period: 'today' })))
    expect(many.filter((code) => code === 200).length).toBeGreaterThanOrEqual(50)
    expect(many.every((code) => code === 200 || code === 429)).toBe(true)
    expect(await status({ period: 'today' })).toBe(200)
  })

  it('end', async () => {
    const site = await createSite()
    const input = ShareInput.parse({ name: 'Short', expires: NOON + HOUR })
    const { token } = (await registry().createShare(site.id, input))!
    expect((await ask(token, { report: 'overview' })).status).toBe(200)
    setTime(NOON + 2 * HOUR)
    expect((await ask(token, { report: 'overview' })).status).toBe(404)
  })

  it('can have a password, with a limited number of tries', async () => {
    const site = await createSite()
    const input = ShareInput.parse({ name: 'Client', password: 'correct horse' })
    const { token } = (await registry().createShare(site.id, input))!
    const unlock = (password: string) =>
      send(`/api/share/${token}/unlock`, { method: 'POST', body: JSON.stringify({ password }) })

    expect(await (await send(`/api/share/${token}`)).json()).toMatchObject({ needsPassword: true })
    expect((await ask(token, { report: 'overview' })).status).toBe(401)
    expect((await ask(token, { report: 'overview' }, `share_${token}=abc`)).status).toBe(401)
    expect((await unlock('wrong')).status).toBe(403)
    const cookie = (await unlock('correct horse')).headers.get('set-cookie')!
    expect(cookie).toMatch(/HttpOnly; Secure; SameSite=Lax/)
    expect((await ask(token, { report: 'overview' }, cookie.split(';')[0])).status).toBe(200)

    for (let i = 0; i < 9; i++) await unlock('wrong')
    expect((await unlock('correct horse')).status).toBe(429)
    setTime(NOON + 16 * MINUTE)
    expect((await unlock('correct horse')).status).toBe(200)
  })
})

describe('jobs', () => {
  const recipients = ['me@example.com']
  const monday = Date.UTC(2026, 11, 21, 8, 5)

  it('mail a report once a week and once a month', async () => {
    const site = await createSite({ recipients, weeklyReport: true, monthlyReport: true })
    await track(site, { path: '/<b>x</b>' })
    await runJobs(NOON)
    expect(mails).toHaveLength(0)

    setTime(monday)
    await runJobs(monday)
    await runJobs(monday + 5 * MINUTE)
    expect(mails).toHaveLength(1)
    expect(mails[0]).toMatchObject({ to: recipients, subject: 'Shop: your week in numbers' })
    expect(mails[0]!.text).toMatch(/2026-12-14 to 2026-12-20\n {2}Visitors {2}1/)
    expect(mails[0]!.html).not.toContain('<b>x</b>')

    const first = Date.UTC(2027, 0, 1, 9)
    setTime(first)
    await runJobs(first)
    expect(mails.map(({ subject }) => subject)).toContain('Shop: your month in numbers')
    expect(mails).toHaveLength(2)
  })

  it('send a report now, also on the first day, and to nobody without an address', async () => {
    const site = await createSite({ recipients })
    await track(site)
    expect(await sendReport(site, 'week', '7d')).toBe(true)
    expect(mails).toHaveLength(1)
    expect(mails[0]?.subject).toBe('Shop: your week in numbers')
    expect(await sendReport({ ...site, recipients: [] }, 'week', '7d')).toBe(false)
  })

  it('try a report again when the mail fails', async () => {
    const site = await createSite({ recipients, weeklyReport: true })
    await track(site)
    setTime(monday)
    Object.assign(env, { EMAIL: { send: () => Promise.reject(new Error('Mail is down')) } })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await runJobs(monday)
    Object.assign(env, { EMAIL: { send: async (mail: Mail) => void mails.push(mail) } })
    await runJobs(monday + 5 * MINUTE)
    expect(mails).toHaveLength(1)
  })

  it('warn about a crowd once a day', async () => {
    const site = await createSite({ recipients, spikeAlert: 2 })
    await track(site)
    await runJobs(NOON)
    expect(mails).toHaveLength(0)
    await track(site, { ip: '2.2.2.2' })
    await runJobs(NOON)
    await runJobs(NOON + 5 * MINUTE)
    expect(mails.map(({ subject }) => subject)).toEqual(['Shop: 2 visitors right now'])
  })

  it('warn once when visits stop', async () => {
    const site = await createSite({ recipients, quietAlert: 6 })
    await track(site)
    for (const hours of [5, 7, 8]) await runJobs(NOON + hours * HOUR)
    expect(mails.map(({ subject }) => subject)).toEqual(['Shop: no visits'])
    setTime(NOON + 9 * HOUR)
    await track(site)
    for (const hours of [9, 20]) await runJobs(NOON + hours * HOUR)
    expect(mails).toHaveLength(2)
  })

  it('warn when the site is down, and when it is back', async () => {
    await createSite({ recipients, uptimeAlert: true })
    await runJobs(NOON - 5 * MINUTE)
    stubFetch(() => new Response('', { status: 503 }))
    await runJobs(NOON)
    expect(mails).toHaveLength(0)
    await runJobs(NOON + 5 * MINUTE)
    await runJobs(NOON + 10 * MINUTE)
    stubFetch(() => new Response('', { status: 403 }))
    await runJobs(NOON + 15 * MINUTE)
    await runJobs(NOON + 20 * MINUTE)
    expect(mails.map(({ subject }) => subject)).toEqual(['Shop is down', 'Shop is back'])
  })

  it('know a site that only answers on www', async () => {
    await createSite({ recipients, uptimeAlert: true })
    stubFetch((url) => new Response('', { status: url.includes('//www.') ? 200 : 503 }))
    for (const minutes of [0, 5, 10]) await runJobs(NOON + minutes * MINUTE)
    expect(mails).toHaveLength(0)
  })

  it('check at most 5 sites at once', async () => {
    for (let i = 0; i < 12; i++) await createSite({ recipients, uptimeAlert: true })
    let busy = 0
    let most = 0
    stubFetch(async () => {
      most = Math.max(most, ++busy)
      await new Promise((resolve) => setTimeout(resolve, 5))
      busy--
      return new Response('ok')
    })
    await runJobs(NOON)
    expect(most).toBe(5)
  })

  it('add up the days that are over', async () => {
    const site = await createSite()
    await track(site)
    setTime(NOON + 2 * DAY)
    await runJobs(NOON + 2 * DAY)
    expect((await overview(site)).totals.pageviews).toBe(1)
  })
})
