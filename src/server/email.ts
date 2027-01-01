import { env } from 'cloudflare:workers'
import type { Breakdown, Metrics, Overview } from './query'
import type { SiteInfo } from './settings'

/** False when there is no sender yet (EMAIL_FROM in cloudflare.config.ts), or nobody to send to. */
export async function sendEmail(to: string[], subject: string, lines: string[], html?: string) {
  const from: string = env.EMAIL_FROM
  if (!from || to.length === 0) return false
  await env.EMAIL.send({
    from: { email: from, name: 'Analytics' },
    to,
    subject,
    text: lines.join('\n'),
    html: html ?? page(lines.map((line) => `<p style="margin:0 0 12px">${escape(line)}</p>`).join('')),
  })
  return true
}

export function reportEmail(
  site: SiteInfo,
  overview: Overview,
  pages: Breakdown,
  sources: Breakdown,
) {
  const { totals, previous } = overview
  const numbers: [string, keyof Metrics, (value: number) => string][] = [
    ['Visitors', 'visitors', format],
    ['Visits', 'sessions', format],
    ['Page views', 'pageviews', format],
    ['Bounce rate', 'bounceRate', (value) => `${Math.round(value * 100)}%`],
  ]
  const rows = numbers.map(([label, key, show]) => [
    label,
    show(totals[key] ?? 0),
    change(totals[key] ?? 0, previous?.totals[key] ?? 0),
  ])
  const list = (breakdown: Breakdown, empty: string) =>
    breakdown.rows.map((row) => [row.value || empty, format(row.visitors), ''])
  const sections: [string, string[][]][] = [
    [`${overview.from} to ${overview.to}`, rows],
    ['Top pages', list(pages, '/')],
    ['Top sources', list(sources, 'Direct')],
  ]
  return {
    lines: sections.flatMap(([title, rows]) => [
      title,
      ...rows.map((row) => `  ${row.filter(Boolean).join('  ')}`),
      '',
    ]),
    html: page(
      `<h1 style="font-size:20px;margin:0 0 20px">${escape(site.name)}</h1>` +
        sections
          .filter(([, rows]) => rows.length)
          .map(
            ([title, rows]) =>
              `<h2 style="font-size:14px;color:#666;margin:20px 0 8px">${escape(title)}</h2>` +
              `<table style="width:100%;border-collapse:collapse;font-size:14px">${rows
                .map(
                  ([label = '', value = '', extra = '']) =>
                    `<tr><td style="padding:6px 0;border-top:1px solid #eee;word-break:break-all">${escape(label)}</td>` +
                    `<td style="padding:6px 0;border-top:1px solid #eee;text-align:right;white-space:nowrap"><b>${escape(value)}</b> <span style="color:#666">${escape(extra)}</span></td></tr>`,
                )
                .join('')}</table>`,
          )
          .join(''),
    ),
  }
}

function page(content: string) {
  return `<!doctype html><html><body style="margin:0;padding:24px;font-family:system-ui,sans-serif;color:#222"><div style="max-width:520px;margin:0 auto">${content}</div></body></html>`
}
/** Pages and sources come from visitors, so they're never trusted as HTML. */
function escape(text: string) {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
}
function format(value: number) {
  return Math.round(value).toLocaleString('en-US')
}
function change(now: number, before: number) {
  if (!before) return ''
  const percent = Math.round(((now - before) / before) * 100)
  return `${percent > 0 ? '+' : ''}${percent}%`
}
