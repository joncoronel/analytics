import { MAX_SHARE_FILTERS, type Filter, type ReportRequest } from './query'
import type { Site } from './site'

/** More would let anyone with a link keep a site busy with filtered reports. */
const SHARED_LIMITS = { filters: MAX_SHARE_FILTERS, values: 10, filteredDays: 366 }

export async function runReport(site: Site, request: ReportRequest) {
  switch (request.report) {
    case 'overview':
      return site.overview(request)
    case 'breakdown':
      return site.breakdown(request)
    case 'properties':
      return site.properties(request)
    case 'vitals':
      return site.vitals(request)
    case 'live':
      return site.live()
  }
}

export type SharedReport =
  | { ok: true; report: Awaited<ReturnType<typeof runReport>> }
  | { ok: false; status: 400 | 403 | 429; error: string }

/**
 * A report for a share link: the only place that decides what its visitors may see.
 * `always` are the link's own filters, which come on top of theirs.
 */
export async function runSharedReport(
  site: Site,
  request: ReportRequest,
  always: Filter[],
): Promise<SharedReport> {
  const refuse = (status: 400 | 403, error: string) => ({ ok: false as const, status, error })
  if (request.report === 'live') {
    // Live can't be filtered, so it would show what the link leaves out.
    if (always.length) return refuse(403, 'Not part of this link')
    // Somebody's every step isn't part of a shared dashboard.
    return { ok: true, report: { ...site.live(), recent: [] } }
  }

  const { filters } = request.query
  if (
    filters.length > SHARED_LIMITS.filters ||
    filters.some(({ values }) => values.length > SHARED_LIMITS.values)
  ) {
    return refuse(400, 'Too many filters')
  }
  const query = { ...request.query, filters: [...filters, ...always] }
  if (query.filters.length && site.dayCount(query) > SHARED_LIMITS.filteredDays) {
    return refuse(400, 'With filters, the period can be a year at most')
  }

  switch (request.report) {
    case 'overview':
      // Notes are yours.
      return { ok: true, report: { ...(await site.overview({ ...request, query })), notes: [] } }
    case 'breakdown':
      return { ok: true, report: await site.breakdown({ ...request, query }) }
    case 'properties':
      return { ok: true, report: await site.properties({ ...request, query }) }
    case 'vitals':
      return { ok: true, report: await site.vitals({ query }) }
  }
}
