import { createHash, timingSafeEqual } from 'node:crypto'
import { env, exports } from 'cloudflare:workers'

const DAY = 86_400_000

/**
 * The private API, opened with `Authorization: Bearer <ADMIN_TOKEN>`:
 *
 *   GET  /api/sites                           every site
 *   POST /api/sites {name, domain}            adds one
 *   GET  /api/sites/:id/stats?from=…&to=…     numbers, the last 7 days by default
 */
export async function handleSites(request: Request): Promise<Response> {
  if (!isAdmin(request)) return reply({ error: 'Unauthorized' }, 401)

  const url = new URL(request.url)
  const [, , , id, action] = url.pathname.split('/')
  const registry = exports.Registry.getByName('main')

  if (!id && request.method === 'GET') return reply(await registry.list())
  if (!id && request.method === 'POST') {
    const body: unknown = await request.json().catch(() => null)
    const input = parseSite(body)
    if (!input) return reply({ error: 'Give a name and a domain, such as example.com' }, 400)
    return reply(await registry.create(input.name, input.domain), 201)
  }
  if (id && action === 'stats' && request.method === 'GET') {
    const to = parseTime(url.searchParams.get('to'), Date.now())
    const from = parseTime(url.searchParams.get('from'), to - 7 * DAY)
    if (!(from < to)) return reply({ error: 'from and to must be dates, from first' }, 400)
    const stats = await exports.Site.getByName(id).stats(from, to)
    return stats ? reply(stats) : reply({ error: 'No such site' }, 404)
  }
  return reply({ error: 'Not found' }, 404)
}

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
}

function isAdmin(request: Request) {
  const given = request.headers.get('authorization')?.replace(/^Bearer /, '')
  if (!env.ADMIN_TOKEN || !given) return false
  const hash = (value: string) => createHash('sha256').update(value).digest()
  return timingSafeEqual(hash(given), hash(env.ADMIN_TOKEN))
}

function parseSite(body: unknown) {
  if (typeof body !== 'object' || body === null) return null
  const { name, domain } = body as Record<string, unknown>
  if (typeof name !== 'string' || !name.trim() || typeof domain !== 'string') return null
  const host = URL.parse(domain.includes('://') ? domain : `https://${domain}`)?.hostname
  return host ? { name: name.trim().slice(0, 100), domain: host.replace(/^www\./, '') } : null
}

/** NaN for anything that isn't a date, which fails the check of the range. */
function parseTime(value: string | null, fallback: number) {
  return value === null ? fallback : new Date(value).getTime()
}
