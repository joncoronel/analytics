import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { money } from '@/lib/format'
import { overviewQuery } from '@/lib/queries'
import { BreakdownPanel } from './breakdown-panel'
import { useReport } from './report-context'
import { SiteChart } from './site-chart'

/** One site in full. Used for your own sites and for shared links. */
export function SiteOverview({ actions, events }: { actions?: ReactNode; events?: ReactNode }) {
  const { source, query, compare } = useReport()
  const { data, isPlaceholderData } = useQuery(overviewQuery(source, query, compare))
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="lg:col-span-2">
        <SiteChart overview={data} isStale={isPlaceholderData} actions={actions} />
      </div>
      <BreakdownPanel title="Where from" dimensions={['source', 'channel', 'campaign']} />
      <BreakdownPanel title="What they read" dimensions={['page', 'entry', 'exit', 'missing_page']} />
      <BreakdownPanel title="Who they are" dimensions={['country', 'city', 'device', 'browser', 'os']} />
      <BreakdownPanel title="What they did" dimensions={['event']}>
        {events}
        {data && data.revenue.length > 0 && (
          <p className="text-muted-foreground ml-auto">
            <span className="text-foreground font-semibold tabular-nums">
              {data.revenue.map(({ currency, amount }) => money(amount, currency)).join(' + ')}
            </span>{' '}
            earned
          </p>
        )}
      </BreakdownPanel>
    </div>
  )
}
