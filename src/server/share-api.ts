import { exports } from 'cloudflare:workers'
import { z } from 'zod'
import { invalid, json, readJson } from './api'
import { ReportRequest } from './query'
import { runReport } from './report'

/**
 * What a shared dashboard may ask, without signing in. The token in the address is the key.
 *
 *   GET  /api/share/:token                    its name, and whether it needs a password
 *   POST /api/share/:token/unlock {password}  sets a cookie when it's right
 *   POST /api/share/:token/report {report, …} a report, with the link's filters on top
 */
export async function handleShare(request: Request): Promise<Response> {
  const [, , , token = '', action] = new URL(request.url).pathname.split('/')
  const registry = exports.Registry.getByName('main')
  const cookie = `share_${token}`
  const pass = request.headers.get('cookie')?.match(new RegExp(`(?:^|; )${cookie}=([a-f0-9]+)`))?.[1]

  const found = /^[a-f0-9]{32}$/.test(token) ? await registry.openShare(token, pass ?? null) : null
  if (!found) return json({ error: 'This link does not exist anymore' }, 404)
  const { share, isOpen } = found

  if (!action && request.method === 'GET') {
    return json({ name: share.name, needsPassword: !isOpen })
  }
  if (action === 'unlock' && request.method === 'POST') {
    const input = z.object({ password: z.string().max(200) }).safeParse(await readJson(request))
    if (!input.success) return invalid(input.error)
    const result = await registry.unlockShare(token, input.data.password)
    if (result === 'wait') return json({ error: 'Too many tries. Wait 15 minutes' }, 429)
    if (!result || result === 'wrong') return json({ error: 'Wrong password' }, 403)
    return json({ ok: true }, 200, {
      'set-cookie': `${cookie}=${result.pass}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`,
    })
  }
  if (action === 'report' && request.method === 'POST') {
    if (!isOpen) return json({ error: 'This link needs a password' }, 401)
    const input = ReportRequest.safeParse(await readJson(request))
    if (!input.success) return invalid(input.error)
    if (input.data.report === 'live') {
      // Somebody's every step isn't part of a shared dashboard, and with filters the
      // rest would show what the link leaves out.
      if (share.filters.length) return json({ error: 'Not part of this link' }, 403)
      const live = await exports.Site.getByName(share.siteId).live()
      return json({ ...live, recent: [] })
    }
    const result = await runReport(share.siteId, input.data, share.filters)
    // Notes are yours.
    return json(result && 'notes' in result ? { ...result, notes: [] } : result)
  }
  return json({ error: 'Not found' }, 404)
}
