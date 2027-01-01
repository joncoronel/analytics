import { exports } from 'cloudflare:workers'
import { reportEmail, sendEmail } from './email'
import { BreakdownInput, OverviewInput, type Period } from './query'
import type { JobState } from './registry'
import type { SiteInfo } from './settings'
import type { SiteStatus } from './site'
import { DAY, HOUR, addDays, localTime } from './time'

const REPORT_HOUR = 8

/**
 * A Worker can wait for 6 answers at once, and the rest queue. With more sites at a time,
 * the uptime check would take waiting in that queue for a site that is down.
 */
const SITES_AT_ONCE = 5

/** Runs every 5 minutes (cloudflare.config.ts). One site's trouble doesn't stop the others. */
export async function runJobs(now: number) {
  const registry = exports.Registry.getByName('main')
  const sites = await registry.list()
  const next = async () => {
    for (let site = sites.shift(); site; site = sites.shift()) await runSite(site, now)
  }
  await Promise.all(Array.from({ length: SITES_AT_ONCE }, next))
}

async function runSite(site: SiteInfo, now: number) {
  const registry = exports.Registry.getByName('main')
  const before = await registry.jobState(site.id)
  const state = { ...before }
  for (const job of [summarize, alerts, uptime, reports]) {
    try {
      await job(site, state, now)
    } catch (error) {
      // What failed isn't noted as done, so the next run tries again.
      console.error(`Job ${job.name} failed for site ${site.id}`, error)
    }
  }
  if (JSON.stringify(state) !== JSON.stringify(before)) {
    await registry.saveJobState(site.id, state)
  }
}

async function summarize(site: SiteInfo) {
  await exports.Site.getByName(site.id).summarize()
}

async function alerts(site: SiteInfo, state: JobState, now: number) {
  if (!site.spikeAlert && !site.quietAlert) return
  const status: SiteStatus = await exports.Site.getByName(site.id).status()

  if (site.spikeAlert && status.live >= site.spikeAlert && (state.lastSpike ?? 0) < now - DAY) {
    const lines = [`${status.live} people are on ${site.domain} right now.`]
    if (await sendEmail(site.recipients, `${site.name}: ${status.live} visitors right now`, lines)) {
      state.lastSpike = now
    }
  }
  if (site.quietAlert && status.lastEvent) {
    const isQuiet = status.lastEvent < now - site.quietAlert * HOUR
    if (!isQuiet) state.isQuiet = false
    else if (!state.isQuiet) {
      const lines = [
        `No visit to ${site.domain} was counted in the last ${site.quietAlert} hours.`,
        'The site may be down, or the tracking script may be gone from it.',
      ]
      state.isQuiet = await sendEmail(site.recipients, `${site.name}: no visits`, lines)
    }
  }
}

async function uptime(site: SiteInfo, state: JobState, now: number) {
  const stub = exports.Site.getByName(site.id)
  if (!site.uptimeCheck) {
    if (state.isChecked) await stub.pauseChecks()
    state.isChecked = state.isDown = false
    return
  }
  state.isChecked = true
  // The domain is saved without www, and some sites only answer with it.
  const problem = await check(site.domain)
  const isProblem = problem !== null && (await check(`www.${site.domain}`)) !== null
  const isDown = await stub.recordCheck(now, isProblem ? problem : null)
  if (!site.uptimeAlert) {
    state.isDown = false
  } else if (isDown && !state.isDown) {
    const lines = [`https://${site.domain} seems to be down. ${problem}`]
    state.isDown = await sendEmail(site.recipients, `${site.name} is down`, lines)
  } else if (!isDown && state.isDown) {
    await sendEmail(site.recipients, `${site.name} is back`, [`https://${site.domain} works again.`])
    state.isDown = false
  }
}

/** What's wrong, or null when the site answers. */
async function check(host: string): Promise<string | null> {
  try {
    const response = await fetch(`https://${host}/`, {
      headers: { 'user-agent': 'Analytics uptime check' },
      signal: AbortSignal.timeout(10_000),
    })
    await response.body?.cancel()
    return response.status >= 500 ? `It answered with an error: ${response.status}.` : null
  } catch {
    return 'It gave no answer within 10 seconds.'
  }
}

async function reports(site: SiteInfo, state: JobState, now: number) {
  const time = localTime(now, site.timeZone)
  if (time.hour < REPORT_HOUR) return
  const today = time.toPlainDate().toString()
  const yesterday = addDays(today, -1)
  if (site.weeklyReport && time.dayOfWeek === 1 && state.lastWeekly !== today) {
    if (await sendReport(site, 'week', { from: addDays(today, -7), to: yesterday })) {
      state.lastWeekly = today
    }
  }
  if (site.monthlyReport && time.day === 1 && state.lastMonthly !== today) {
    if (await sendReport(site, 'month', 'last_month')) state.lastMonthly = today
  }
}

async function sendReport(site: SiteInfo, name: string, period: Period) {
  const stub = exports.Site.getByName(site.id)
  const query = { period }
  const overview = await stub.overview(OverviewInput.parse({ query, compare: 'previous' }))
  const pages = await stub.breakdown(BreakdownInput.parse({ query, dimension: 'page' }))
  const sources = await stub.breakdown(BreakdownInput.parse({ query, dimension: 'source' }))
  const { lines, html } = reportEmail(site, overview, pages, sources)
  return sendEmail(site.recipients, `${site.name}: your ${name} in numbers`, lines, html)
}
