import { exports } from 'cloudflare:workers'
import { SignJWT, exportJWK, generateKeyPair } from 'jose'
import { vi } from 'vitest'
import type { Breakdown, Overview } from '../src/server/query'
import { SiteSettings, type SiteInfo } from '../src/server/settings'

export const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'
export const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
/** A Tuesday. */
export const NOON = Date.UTC(2026, 11, 15, 12)
export const MINUTE = 60_000
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

export const setTime = (now: number) => vi.useFakeTimers({ toFake: ['Date'], now })

export const registry = () => exports.Registry.getByName('main')
export const siteOf = (site: SiteInfo) => exports.Site.getByName(site.id)
export const createSite = (settings: Partial<SiteSettings> = {}): Promise<SiteInfo> =>
  registry().create(
    SiteSettings.parse({ name: 'Shop', domain: 'https://www.example.com/', ...settings }),
  )

export const send = (path: string, init: RequestInit = {}) =>
  exports.default.fetch(new Request(`https://stats.test${path}`, init))

// Cloudflare Access, with a key of our own.
const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true })
const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256' }
export const accessToken = ({ audience = 'the-app', issuer = 'https://team.test', key = privateKey } = {}) =>
  new SignJWT({})
    .setProtectedHeader({ alg: 'RS256', kid: 'test' })
    .setIssuer(issuer)
    .setAudience(audience)
    .setExpirationTime(Math.floor(Date.now() / 1000) + 3600)
    .sign(key)
export async function admin(path: string, init: RequestInit = {}) {
  const token = await accessToken()
  return send(path, { ...init, headers: { ...init.headers, 'cf-access-jwt-assertion': token } })
}

/** Answers what the Worker fetches. Sites are up unless told otherwise. */
export function stubFetch(site: () => Response | Promise<Response> = () => new Response('ok')) {
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const url = input instanceof Request ? input.url : String(input)
    return url === 'https://team.test/cdn-cgi/access/certs' ? Response.json({ keys: [jwk] }) : site()
  })
}

export type Visit = {
  name?: string
  path?: string
  props?: Record<string, unknown>
  revenue?: number
  currency?: string
  referrer?: string
  id?: string
  ip?: string
  ua?: string
  origin?: string
  cf?: Record<string, string>
}
export function post(siteId: string, body: unknown, { ip, ua, origin, cf }: Visit = {}) {
  return send(`/api/track?site=${siteId}`, {
    method: 'POST',
    headers: {
      origin: origin ?? 'https://example.com',
      'user-agent': ua ?? CHROME,
      'cf-connecting-ip': ip ?? '1.1.1.1',
    },
    cf: cf ?? { country: 'NL' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  } as RequestInit)
}
export const track = (site: SiteInfo, visit: Visit = {}) => {
  const { name = 'pageview', path = '/', props, revenue, currency, referrer = '', id } = visit
  const url = `https://example.com${path}`
  return post(site.id, { id, name, url, referrer, props, revenue, currency }, visit)
}

export async function report<T>(site: SiteInfo, body: object): Promise<T> {
  const response = await admin(`/api/sites/${site.id}/report`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (response.status !== 200) throw new Error(`${response.status} ${await response.text()}`)
  return response.json<T>()
}
export const overview = (site: SiteInfo, query: object = {}, rest: object = {}) =>
  report<Overview>(site, { report: 'overview', query, ...rest })
/** A list as `{ value: visitors }`. */
export async function visitorsBy(site: SiteInfo, dimension: string, query: object = {}) {
  const { rows } = await report<Breakdown>(site, { report: 'breakdown', dimension, query, limit: 100 })
  return Object.fromEntries(rows.map((row) => [row.value, row.visitors]))
}
