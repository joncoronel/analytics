import { env } from 'cloudflare:workers'
import { createHash, timingSafeEqual } from 'node:crypto'

/** Where a visitor is. Region and city are names, as far as they're known. */
export type Visitor = { ip: string; country?: string; region?: string; city?: string }

/**
 * Who sent a message. Mostly that's whoever is connected to Cloudflare. But a site that isn't
 * on Cloudflare passes its visitors' messages on from its own server (README.md), and then
 * the connection is that server's. It names the visitor in headers, which count only with the
 * key, as anybody can send headers.
 *
 * Null when the key is wrong: counting the server itself would make all visitors one.
 */
export function visitorOf(request: Request): Visitor | null {
  const { headers } = request
  const key = headers.get('x-forward-key')
  if (key === null) {
    const place = (request.cf ?? {}) as Omit<Visitor, 'ip'>
    return {
      ip: headers.get('cf-connecting-ip') ?? '',
      country: place.country,
      region: place.region,
      city: place.city,
    }
  }
  const ip = headers.get('x-visitor-ip')
  if (!ip || !isForwardKey(key)) return null
  return {
    ip,
    country: decoded(headers.get('x-visitor-country')),
    region: decoded(headers.get('x-visitor-region')),
    city: decoded(headers.get('x-visitor-city')),
  }
}

/** A secret of the Worker, and not in cloudflare.config.ts: without it, only forwarding is off. */
function isForwardKey(key: string) {
  const expected = (env as { FORWARD_KEY?: string }).FORWARD_KEY
  const hash = (value: string) => createHash('sha256').update(value).digest()
  return !!expected && timingSafeEqual(hash(key), hash(expected))
}

/** Headers can't hold every letter, so names come as in a URL: "S%C3%A3o%20Paulo". */
function decoded(value: string | null) {
  if (!value) return undefined
  try {
    return decodeURIComponent(value)
  } catch {
    return undefined
  }
}
