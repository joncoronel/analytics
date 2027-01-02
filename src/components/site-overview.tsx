import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, type ReactNode } from 'react'
import { earned } from '@/lib/format'
import { ReportError, overviewQuery } from '@/lib/queries'
import { BreakdownPanel } from './breakdown-panel'
import { LoadError } from './load-error'
import { useReport } from './report-context'
import { SiteChart } from './site-chart'
import { Slab } from './slab'

/** One site in full. Used for your own sites and for shared links. */
export function SiteOverview({ actions, events }: { actions?: ReactNode; events?: ReactNode }) {
  const { source, query, compare, interval } = useReport()
  const { data, error, refetch, isPlaceholderData } = useQuery(overviewQuery(source, query, compare, interval))
  const queryClient = useQueryClient()
  // A shared link's password has to be given again, so its page asks for it.
  const isLocked = error instanceof ReportError && error.status === 401
  useEffect(() => {
    if (isLocked && 'share' in source) void queryClient.invalidateQueries({ queryKey: ['share', source.share] })
  }, [isLocked, source, queryClient])
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="lg:col-span-2">
        {!data && error ? (
          <Slab className="p-5 sm:p-6" aria-label="Visits over time"><LoadError error={error} onRetry={refetch} /></Slab>
        ) : (
          <SiteChart overview={data} isStale={isPlaceholderData} actions={actions} />
        )}
      </div>
      <BreakdownPanel title="Where from" dimensions={['source', 'channel', 'campaign']} />
      <BreakdownPanel title="What they read" dimensions={['page', 'entry', 'exit', 'missing_page']} />
      <BreakdownPanel title="Who they are" dimensions={['country', 'city', 'device', 'browser', 'os']} />
      <BreakdownPanel title="What they did" dimensions={['event']}>
        {events}
        {data && data.revenue.length > 0 && (
          <p className="text-muted-foreground ml-auto">
            <span className="text-foreground font-semibold tabular-nums">
              {earned(data.revenue)}
            </span>{' '}
            earned
          </p>
        )}
      </BreakdownPanel>
    </div>
  )
}
