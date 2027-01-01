import { useSuspenseQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ErrorPart } from '@/components/page-states'
import { UptimeReport, stuckSince } from '@/components/uptime-report'
import { siteQuery, uptimeQuery } from '@/lib/queries'

export const Route = createFileRoute('/sites/$siteId/uptime')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(uptimeQuery(params.siteId)).then(() => undefined),
  component: UptimePage,
  errorComponent: ErrorPart,
})

function UptimePage() {
  const { siteId } = Route.useParams()
  const query = useSuspenseQuery(uptimeQuery(siteId))
  const { data: site } = useSuspenseQuery(siteQuery(siteId))
  return (
    <UptimeReport uptime={query.data} stuckSince={stuckSince(query)}>
      <p className="border-border text-muted-foreground mt-5 border-t pt-4">
        {site?.statusPage ? (
          <>
            Everyone can see this on{' '}
            <a href={`/status/${site.domain}`} target="_blank" rel="noreferrer" className="text-foreground font-medium underline">the status page</a>.
          </>
        ) : (
          <>
            Only you can see this.{' '}
            <Link to="/sites/$siteId/settings" params={{ siteId }} hash="uptime" className="text-foreground font-medium underline">Make a status page</Link>
          </>
        )}
      </p>
    </UptimeReport>
  )
}
