import { exports } from 'cloudflare:workers'
import { z } from 'zod'
import { Period, ReportRequest } from './query'
import { SiteSettings } from './settings'
import { EXPORT_COLUMNS } from './site'

/**
 * The private API, for scripts and agents. Who may use it is checked in src/server/route.ts.
 *
 *   GET  /api/sites                                  every site
 *   POST /api/sites {name, domain, …}                adds one
 *   POST /api/sites/:id/report {report, query, …}    a report (ReportRequest)
 *   GET  /api/sites/:id/export?period=30d            events as CSV, also ?from=…&to=…
 */
export async function handleApi(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const [, , , id, action] = url.pathname.split('/')
  const registry = exports.Registry.getByName('main')
  const route = `${request.method} ${id ? (action ?? '') : 'sites'}`

  if (!id) {
    if (route === 'GET sites') return json(await registry.list())
    if (route === 'POST sites') {
      const input = SiteSettings.safeParse(await readJson(request))
      if (!input.success) return invalid(input.error)
      return json(await registry.create(input.data), 201)
    }
    return json({ error: 'Not found' }, 404)
  }

  const site = await registry.get(id)
  if (!site) return json({ error: 'No such site' }, 404)
  if (route === 'POST report') {
    const input = ReportRequest.safeParse(await readJson(request))
    return input.success ? json(await exports.Site.getByName(id).report(input.data)) : invalid(input.error)
  }
  if (route === 'GET export') {
    const { from, to, period = '30d' } = Object.fromEntries(url.searchParams)
    const input = Period.safeParse(from || to ? { from, to } : period)
    return input.success ? exportCsv(id, site.domain, input.data) : invalid(input.error)
  }
  return json({ error: 'Not found' }, 404)
}

/** Streams a part at a time, so it works for any number of events. */
function exportCsv(siteId: string, domain: string, period: Period) {
  // One answer of a Durable Object can be 32 MiB. An event is a few KB at most.
  const PAGE = 1000
  const encoder = new TextEncoder()
  const site = exports.Site.getByName(siteId)
  let after = 0
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(`time,${EXPORT_COLUMNS.join(',')}\n`))
    },
    async pull(controller) {
      const rows = await site.exportEvents({ period, filters: [] }, after, PAGE)
      let text = ''
      for (const row of rows) {
        after = Number(row.id)
        const time = new Date(after / 1000).toISOString()
        text += `${time},${EXPORT_COLUMNS.map((column) => csvCell(row[column])).join(',')}\n`
      }
      if (text) controller.enqueue(encoder.encode(text))
      if (rows.length < PAGE) controller.close()
    },
  })
  return new Response(stream, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${domain}-events.csv"`,
      'cache-control': 'no-store',
    },
  })
}

/**
 * Anyone can send an event, so a text could be a formula that a spreadsheet would run.
 * A quote in front makes it plain text again.
 */
export function csvCell(value: string | number | null) {
  if (value === null) return ''
  if (typeof value === 'number') return String(value)
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } })
}
export function invalid(error: z.ZodError) {
  return json({ error: z.prettifyError(error) }, 400)
}
export function readJson(request: Request): Promise<unknown> {
  return request.json().catch(() => null)
}
