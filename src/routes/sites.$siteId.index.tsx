import { Link, createFileRoute } from '@tanstack/react-router'
import { NoteButton } from '@/components/note-button'
import { SiteOverview } from '@/components/site-overview'
import { buttonVariants } from '@/components/ui/cubby-ui/button'
import { DEFAULT_PERIOD } from '@/lib/period'
import { breakdownQuery, overviewQuery } from '@/lib/queries'
import type { Dimension } from '@/server/query'

const FIRST: Dimension[] = ['source', 'page', 'country', 'event']

export const Route = createFileRoute('/sites/$siteId/')({
  loaderDeps: ({ search }) => search,
  loader: ({ context: { queryClient }, params: { siteId }, deps }) => {
    const source = { site: siteId }
    const query = { period: deps.period ?? DEFAULT_PERIOD, filters: deps.filters ?? [] }
    const compare = deps.compare === false || query.period === 'all' ? null : 'previous'
    // The chart is waited for. The lists are asked for now, and fill in when they're there.
    for (const dimension of FIRST) void queryClient.prefetchQuery(breakdownQuery(source, query, dimension, { limit: 8, compare }))
    return queryClient.ensureQueryData(overviewQuery(source, query, compare)).then(() => undefined)
  },
  component: Page,
})

function Page() {
  const { siteId } = Route.useParams()
  return (
    <SiteOverview
      actions={<NoteButton siteId={siteId} />}
      events={
        <Link to="/sites/$siteId/events" params={{ siteId }} className={buttonVariants({ variant: 'ghost', size: 'sm', className: '-ml-2.5' })}>
          See the details
        </Link>
      }
    />
  )
}
