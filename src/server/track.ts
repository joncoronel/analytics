import { exports } from 'cloudflare:workers'
import { isbot } from 'isbot'
import type { Hit } from './site'
import { parseUserAgent } from './user-agent'

const MAX_BODY = 16_000
const MAX_PROPS = 4_000

/**
 * POST /api/track?site=ID: takes one event from public/s.js, as JSON:
 * `{ id, name, url, referrer, props }`. A page view is an event named "pageview".
 *
 * The script sends it as plain text, so browsers don't ask for permission first
 * (a CORS preflight), which would double the requests.
 */
export async function handleTrack(request: Request): Promise<Response> {
  const reply = (status: number) =>
    new Response(null, {
      status,
      headers: { 'access-control-allow-origin': '*', 'cache-control': 'no-store' },
    })
  if (request.method !== 'POST') return reply(405)

  const siteId = new URL(request.url).searchParams.get('site')
  const originUrl = parseUrl(request.headers.get('origin'))
  if (!siteId || !/^[a-f0-9]{12}$/.test(siteId) || !originUrl) return reply(403)

  const userAgent = request.headers.get('user-agent') ?? ''
  // Bots get the same answer as people, so they have nothing to work around.
  if (!userAgent || isbot(userAgent)) return reply(204)

  const body = await request.text()
  if (body.length > MAX_BODY) return reply(413)
  const event = parseEvent(body)
  if (!event) return reply(400)

  const page = parseUrl(event.url, originUrl.origin)
  const query = page?.searchParams
  const hit: Hit = {
    id: event.id,
    originHost: stripWww(originUrl.hostname),
    name: event.name.slice(0, 100),
    // Without the query: it can hold personal data, and splits one page into many.
    path: (page?.pathname ?? '/').slice(0, 500),
    props: cleanProps(event.props),
    referrerHost: clean(stripWww(parseUrl(event.referrer)?.hostname ?? '')),
    utm: {
      source: clean(query?.get('utm_source') ?? query?.get('ref')),
      medium: clean(query?.get('utm_medium')),
      campaign: clean(query?.get('utm_campaign')),
    },
    country: clean(request.cf?.country as string | undefined),
    ...parseUserAgent(userAgent),
    ip: request.headers.get('cf-connecting-ip') ?? '',
    userAgent,
  }

  const isAccepted = await exports.Site.getByName(siteId).track(hit)
  return reply(isAccepted ? 204 : 403)
}

function parseEvent(body: string) {
  let json: unknown
  try {
    json = JSON.parse(body)
  } catch {
    return null
  }
  if (!isRecord(json) || typeof json.name !== 'string' || !json.name) return null
  const { id, url, referrer, props } = json
  return {
    id: typeof id === 'string' && id.length <= 64 ? id : undefined,
    name: json.name,
    url,
    referrer,
    props: isRecord(props) ? props : {},
  }
}

function cleanProps(props: Record<string, unknown>) {
  if (Object.keys(props).length === 0) return null
  const json = JSON.stringify(props)
  // Half a JSON object is of no use, so a too large one is left out.
  return json.length > MAX_PROPS ? null : json
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseUrl(value: unknown, base?: string) {
  return typeof value === 'string' && value ? URL.parse(value, base) : null
}

function stripWww(host: string) {
  return host.replace(/^www\./, '')
}

function clean(value: string | null | undefined) {
  return value?.trim().slice(0, 200) || null
}
