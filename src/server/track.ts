import { exports } from 'cloudflare:workers'
import { isbot } from 'isbot'
import { z } from 'zod'
import { type Visitor, visitorOf } from './visitor'
import type { Sender } from './site'
import { HOUR } from './time'
import { parseUserAgent } from './user-agent'

const MAX_BODY = 16_000
/** In bytes, so a page of an export (src/server/api.ts) has a known largest size. */
const MAX_PROPS = 4_000

const Event = z.object({
  id: z.string().max(64).optional().catch(undefined),
  name: z.string().min(1).transform((name) => name.slice(0, 100)),
  url: z.string().catch(''),
  referrer: z.string().catch(''),
  props: z.record(z.string(), z.unknown()).nullish().catch(null),
  revenue: z.number().nullish().catch(null),
  currency: z
    .string()
    .regex(/^[a-z]{3}$/i)
    .transform((code) => code.toUpperCase())
    .nullish()
    .catch(null),
})
/** The owner's, to leave out their own visits. */
const OwnerCode = z.object({ code: z.string().max(100) })
const ms = z.number().min(0).max(600_000).optional().catch(undefined)
const Engagement = z.object({
  view: z.int().positive(),
  engaged: z.number().min(0).catch(0),
  scroll: z.number().min(0).catch(0),
  vitals: z
    .object({ lcp: ms, inp: ms, fcp: ms, ttfb: ms, cls: z.number().min(0).max(100).optional().catch(undefined) })
    .nullish()
    .catch(null),
})

/**
 * POST /api/track?site=ID: takes one message from public/s.js, as JSON.
 *
 * - `{ id, name, url, referrer, props, revenue, currency }`: an event. A page view is
 *   an event named "pageview", and is answered with `{ view }`, its id.
 * - `{ view, engaged, scroll, vitals }`: what was measured while that page was open.
 * - `{ code }`: asks whether that's the owner's code. 204 is yes, 403 is no.
 *
 * The script sends plain text, so browsers don't ask for permission first (a CORS
 * preflight), which would double the requests.
 */
export async function handleTrack(request: Request): Promise<Response> {
  const headers = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' }
  const reply = (status: number) => new Response(null, { status, headers })
  if (request.method !== 'POST') return reply(405)

  const siteId = new URL(request.url).searchParams.get('site')
  const origin = parseUrl(request.headers.get('origin'))
  if (!siteId || !/^[a-f0-9]{12}$/.test(siteId) || !origin) return reply(403)

  const visitor = visitorOf(request)
  if (!visitor) return reply(403)

  const userAgent = request.headers.get('user-agent') ?? ''
  // Bots get the same answer as people, so they have nothing to work around.
  if (!userAgent || isbot(userAgent)) return reply(204)

  const body = await request.text()
  if (body.length > MAX_BODY) return reply(413)
  let json: unknown
  try {
    json = JSON.parse(body)
  } catch {
    return reply(400)
  }

  const site = exports.Site.getByName(siteId)
  const sender: Sender = {
    originHost: stripWww(origin.hostname),
    ip: visitor.ip,
    userAgent,
  }

  const owner = OwnerCode.safeParse(json)
  if (owner.success) {
    return reply((await site.isOwnerCode(sender.originHost, owner.data.code)) ? 204 : 403)
  }

  const engagement = Engagement.safeParse(json)
  if (engagement.success) {
    const { view, engaged, scroll, vitals } = engagement.data
    const isAccepted = await site.engage({
      ...sender,
      view,
      engagedMs: Math.round(Math.min(engaged, 6 * HOUR)),
      scroll: Math.round(Math.min(scroll, 100)),
      vitals: cleanVitals(vitals),
    })
    return reply(isAccepted ? 204 : 403)
  }

  const event = Event.safeParse(json)
  if (!event.success) return reply(400)
  const { id, name, props, revenue, currency } = event.data
  const page = parseUrl(event.data.url, origin.origin)
  const query = (key: string) => clean(page?.searchParams.get(key))

  const eventId = await site.track({
    ...sender,
    id,
    name,
    // Without the query: it can hold personal data, and splits one page into many.
    path: (page?.pathname ?? '/').slice(0, 500),
    props: cleanProps(props),
    // An amount without a currency can't be added to anything.
    revenue: currency ? (revenue ?? null) : null,
    currency: revenue == null ? null : (currency ?? null),
    referrer: clean(stripWww(parseUrl(event.data.referrer)?.hostname ?? '')),
    source: query('utm_source') ?? query('ref'),
    medium: query('utm_medium'),
    campaign: query('utm_campaign'),
    term: query('utm_term'),
    content: query('utm_content'),
    ...placeOf(visitor),
    ...parseUserAgent(userAgent),
  })
  if (eventId === null) return reply(403)
  return name === 'pageview' && eventId
    ? Response.json({ view: eventId }, { headers })
    : reply(204)
}

/** Places are named in full, as there's an Austin in many countries. */
function placeOf({ country, region, city }: Visitor) {
  const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(', ')
  return {
    country: clean(country),
    region: region ? clean(join(region, country)) : null,
    city: city ? clean(join(city, region, country)) : null,
  }
}

/**
 * Keeps texts, numbers, and true or false. Lists and objects can't be counted, and SQLite
 * fails on JSON that is nested very deep.
 */
function cleanProps(props: Record<string, unknown> | null | undefined) {
  const flat = Object.entries(props ?? {}).filter(
    ([, value]) =>
      typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value),
  )
  if (flat.length === 0) return null
  const json = JSON.stringify(Object.fromEntries(flat))
  // Half a JSON object is of no use, so a too large one is left out.
  return new TextEncoder().encode(json).length > MAX_PROPS ? null : json
}

/** Whole numbers: ms, and thousandths for the layout shift (CLS), which is mostly below 1. */
function cleanVitals(vitals: z.infer<typeof Engagement>['vitals']) {
  if (!vitals) return null
  const entries = Object.entries(vitals)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => [key, Math.round(key === 'cls' ? value! * 1000 : value!)])
  return entries.length ? JSON.stringify(Object.fromEntries(entries)) : null
}

function parseUrl(value: string | null, base?: string) {
  return value ? URL.parse(value, base) : null
}
function stripWww(host: string) {
  return host.replace(/^www\./, '')
}
function clean(value: string | null | undefined) {
  return value?.trim().slice(0, 200) || null
}
