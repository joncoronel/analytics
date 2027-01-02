import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { message } from '@/lib/message'
import type { Source } from '@/lib/queries'
import { reportOf, type SiteSearch } from '@/lib/search'
import { MAX_FILTERS, MAX_SHARE_FILTERS, type Compare, type Filter, type Period, type Query } from '@/server/query'

type Report = {
  source: Source
  period: Period
  filters: Filter[]
  query: Query
  compare: Compare
  /** Hours where the chart would pick days. */
  interval?: 'hour'
  change: (search: Partial<SiteSearch>) => void
  /** Adds the filter, or takes it off when it's already there. */
  toggle: (filter: Filter) => void
  isOn: (filter: Filter) => boolean
  /** No more filters fit. */
  isFull: boolean
}

const Context = createContext<Report | null>(null)

/** What the numbers on a screen are about. The same screens serve your sites and shared links. */
export function ReportProvider({
  source,
  search,
  change,
  children,
}: {
  source: Source
  search: SiteSearch
  change: (search: Partial<SiteSearch>) => void
  children: ReactNode
}) {
  const report = useMemo<Report>(() => {
    const { query, compare, interval } = reportOf(search)
    const { period, filters } = query
    const most = 'share' in source ? MAX_SHARE_FILTERS : MAX_FILTERS
    const same = (a: Filter) => (b: Filter) => JSON.stringify(a) === JSON.stringify(b)
    return {
      source,
      period,
      filters,
      query,
      compare,
      interval,
      change,
      isOn: (filter) => filters.some(same(filter)),
      isFull: filters.length >= most,
      toggle: (filter) => {
        const isOn = filters.some(same(filter))
        if (!isOn && filters.length >= most) {
          message.error({ title: `${most} filters is the most`, description: 'Take one off first.' })
          return
        }
        const next = isOn ? filters.filter((other) => !same(filter)(other)) : [...filters, filter]
        change({ filters: next.length ? next : undefined })
      },
    }
  }, [source, search, change])
  return <Context value={report}>{children}</Context>
}

export function useReport() {
  const report = useContext(Context)
  if (!report) throw new Error('useReport needs a ReportProvider')
  return report
}

/** Keys in the order the address gives them back, so a filter is recognized after a reload. */
export const isFilter = (dimension: Exclude<Filter['dimension'], 'property'>, value: string): Filter => ({
  operator: 'is',
  values: [value],
  dimension,
})
