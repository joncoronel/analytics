import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { DEFAULT_PERIOD } from '@/lib/period'
import type { Source } from '@/lib/queries'
import type { SiteSearch } from '@/lib/search'
import type { Compare, Filter, Period, Query } from '@/server/query'

type Report = {
  source: Source
  period: Period
  filters: Filter[]
  query: Query
  compare: Compare
  change: (search: Partial<SiteSearch>) => void
  /** Adds the filter, or takes it off when it's already there. */
  toggle: (filter: Filter) => void
  isOn: (filter: Filter) => boolean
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
    const period = search.period ?? DEFAULT_PERIOD
    const filters = search.filters ?? []
    const same = (a: Filter) => (b: Filter) => JSON.stringify(a) === JSON.stringify(b)
    return {
      source,
      period,
      filters,
      query: { period, filters },
      compare: search.compare === false || period === 'all' ? null : 'previous',
      change,
      isOn: (filter) => filters.some(same(filter)),
      toggle: (filter) => {
        const isOn = filters.some(same(filter))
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
