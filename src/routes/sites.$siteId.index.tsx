import { Link, createFileRoute } from '@tanstack/react-router'
import { NoteButton } from '@/components/note-button'
import { SiteOverview } from '@/components/site-overview'
import { buttonVariants } from '@/components/ui/cubby-ui/button'
import { ErrorPart } from '@/components/page-states'
import { shouldWait } from '@/lib/load'
import { overviewQuery, panelQuery } from '@/lib/queries'
import { reportOf } from '@/lib/search'
import type { Dimension } from '@/server/query'

const FIRST: Dimension[] = ['source', 'page', 'country', 'event']

export const Route = createFileRoute('/sites/$siteId/')({
  loaderDeps: ({ search }) => search,
  loader: async ({ context: { queryClient }, params: { siteId }, deps, cause }) => {
    const source = { site: siteId }
    const { query, compare, interval } = reportOf(deps)
    // The chart is waited for. The lists are asked for now, and fill in when they're there.
    for (const dimension of FIRST) void queryClient.prefetchQuery(panelQuery(source, query, dimension, compare))
    const overview = overviewQuery(source, query, compare, interval)
    if (shouldWait(cause, siteId)) await queryClient.ensureQueryData(overview)
    else void queryClient.prefetchQuery(overview)
  },
  component: Page,
  errorComponent: ErrorPart,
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
