import { exports } from 'cloudflare:workers'
import { json } from './api'
import type { Uptime } from './uptime'

export type PublicStatus = { name: string; domain: string; uptime: Uptime }

/**
 * What a site's status page shows, or null when it has none. Open to everyone, so nothing
 * else about the site belongs here.
 */
export async function publicStatus(domain: string): Promise<PublicStatus | null> {
  const site = await exports.Registry.getByName('main').withStatusPage(domain)
  if (!site) return null
  return { name: site.name, domain: site.domain, uptime: await exports.Site.getByName(site.id).uptime() }
}

/** GET /api/status/:domain */
export async function handleStatus(request: Request): Promise<Response> {
  const [, , , domain = '', ...rest] = new URL(request.url).pathname.split('/')
  const status = request.method === 'GET' && rest.length === 0 ? await publicStatus(domain) : null
  return status ? json(status, 200, { 'cache-control': 'public, max-age=30' }) : json({ error: 'No such status page' }, 404)
}
