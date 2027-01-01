import { exports } from 'cloudflare:workers'
import type { Filter, ReportRequest } from './query'

/** Answers a report. `always` are filters that can't be taken off, from a share link. */
export async function runReport(siteId: string, request: ReportRequest, always: Filter[] = []) {
  const site = exports.Site.getByName(siteId)
  if (request.report === 'live') return site.live()
  const query = { ...request.query, filters: [...request.query.filters, ...always] }
  switch (request.report) {
    case 'overview':
      return site.overview({ ...request, query })
    case 'breakdown':
      return site.breakdown({ ...request, query })
    case 'properties':
      return site.properties({ ...request, query })
    case 'vitals':
      return site.vitals({ query })
  }
}
