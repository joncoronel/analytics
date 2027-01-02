import { queryOptions, type Query as StoredQuery } from '@tanstack/react-query'
import { getBreakdown, getLive, getOverview, getProperties, getUptime, getVitals } from '@/functions/reports'
import { getGlance, getOwnSites, getShares, getSite, getSites } from '@/functions/sites'
import { refreshEvery } from '@/lib/period'
import type {
  Breakdown,
  Compare,
  Dimension,
  Live,
  Overview,
  Period,
  PropertyBreakdown,
  Query,
  Vitals,
} from '@/server/query'

/** Where numbers come from: one of your sites, or a link somebody was given. */
export type Source = { site: string } | { share: string }

export class ReportError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function askShare<T>(token: string, body: object): Promise<T> {
  const response = await fetch(`/api/share/${token}/report`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const answer = (await response.json()) as T & { error?: string }
  if (!response.ok) throw new ReportError(answer.error ?? 'Something went wrong', response.status)
  return answer
}

/** The old numbers stay until the new ones are there, as long as they're about the same thing. */
const keepSame =
  (...same: unknown[]) =>
  <T>(previous: T | undefined, query: StoredQuery<any, any, any, any> | undefined) =>
    query && JSON.stringify(query.queryKey.slice(0, same.length)) === JSON.stringify(same)
      ? previous
      : undefined

export const overviewQuery = (source: Source, query: Query, compare: Compare, interval?: 'hour') =>
  queryOptions({
    queryKey: ['overview', source, query, compare, interval],
    queryFn: (): Promise<Overview> =>
      'site' in source
        ? getOverview({ data: { siteId: source.site, query, compare, interval } })
        : askShare(source.share, { report: 'overview', query, compare, interval }),
    refetchInterval: refreshEvery(query.period),
    placeholderData: keepSame('overview', source),
  })

type BreakdownOptions = { search?: string; limit?: number; compare?: Compare }
export const breakdownQuery = (
  source: Source,
  query: Query,
  dimension: Dimension,
  options: BreakdownOptions = {},
) =>
  queryOptions({
    queryKey: ['breakdown', source, dimension, query, options],
    queryFn: (): Promise<Breakdown> =>
      'site' in source
        ? getBreakdown({ data: { siteId: source.site, query, dimension, ...options } })
        : askShare(source.share, { report: 'breakdown', query, dimension, ...options }),
    refetchInterval: refreshEvery(query.period),
    placeholderData: keepSame('breakdown', source, dimension),
  })

/** The top of a list, as the overview shows it. */
export const PANEL_ROWS = 8
export const panelQuery = (source: Source, query: Query, dimension: Dimension, compare: Compare) =>
  breakdownQuery(source, query, dimension, { limit: PANEL_ROWS, compare })

export const propertiesQuery = (source: Source, query: Query, event: string) =>
  queryOptions({
    queryKey: ['properties', source, event, query],
    queryFn: (): Promise<PropertyBreakdown> =>
      'site' in source
        ? getProperties({ data: { siteId: source.site, query, event } })
        : askShare(source.share, { report: 'properties', query, event }),
    refetchInterval: refreshEvery(query.period),
    placeholderData: keepSame('properties', source, event),
  })

export const vitalsQuery = (source: Source, query: Query) =>
  queryOptions({
    queryKey: ['vitals', source, query],
    queryFn: (): Promise<Vitals> =>
      'site' in source
        ? getVitals({ data: { siteId: source.site, query } })
        : askShare(source.share, { report: 'vitals', query }),
    refetchInterval: refreshEvery(query.period),
    placeholderData: keepSame('vitals', source),
  })

export const liveQuery = (siteId: string) =>
  queryOptions({
    queryKey: ['live', siteId],
    queryFn: (): Promise<Live> => getLive({ data: { siteId } }),
    refetchInterval: 5_000,
    staleTime: 0,
  })

export const uptimeQuery = (siteId: string) =>
  queryOptions({
    queryKey: ['uptime', siteId],
    queryFn: () => getUptime({ data: { siteId } }),
    refetchInterval: 60_000,
  })

export const glanceQuery = (period: Period) =>
  queryOptions({
    queryKey: ['glance', period],
    queryFn: () => getGlance({ data: { period } }),
    refetchInterval: refreshEvery(period) || 60_000,
    placeholderData: keepSame('glance'),
  })
export const sitesQuery = queryOptions({ queryKey: ['sites'], queryFn: () => getSites() })
export const ownSitesQuery = queryOptions({ queryKey: ['own-sites'], queryFn: () => getOwnSites() })
export const siteQuery = (siteId: string) =>
  queryOptions({ queryKey: ['site', siteId], queryFn: () => getSite({ data: { siteId } }) })
export const sharesQuery = (siteId: string) =>
  queryOptions({ queryKey: ['shares', siteId], queryFn: () => getShares({ data: { siteId } }) })
