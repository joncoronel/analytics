import { queryOptions, useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, notFound, useRouter } from '@tanstack/react-router'
import { createIsomorphicFn } from '@tanstack/react-start'
import { SiteMark } from '@/components/site-mark'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/cubby-ui/button'
import { UptimeReport, stuckSince } from '@/components/uptime-report'
import { publicStatus, type PublicStatus } from '@/server/status-api'

// Open to everyone, so nothing here may use src/functions: those need you to be signed in.
const load = createIsomorphicFn()
  .server((domain: string) => publicStatus(domain))
  .client(async (domain: string) => {
    const response = await fetch(`/api/status/${encodeURIComponent(domain)}`)
    if (response.status === 404) return null
    if (!response.ok) throw new Error('Not answered')
    return (await response.json()) as PublicStatus
  })

const statusQuery = (domain: string) =>
  queryOptions({ queryKey: ['status', domain], queryFn: () => load(domain), refetchInterval: 60_000 })

export const Route = createFileRoute('/status/$domain')({
  loader: async ({ context, params }) => {
    const status = await context.queryClient.ensureQueryData(statusQuery(params.domain))
    if (!status) throw notFound()
    return { name: status.name }
  },
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `${loaderData.name} status` : 'Status' }] }),
  component: StatusPage,
  notFoundComponent: NoStatusPage,
  errorComponent: FailedStatusPage,
})

function StatusPage() {
  const { domain } = Route.useParams()
  const query = useSuspenseQuery(statusQuery(domain))
  const status = query.data
  if (!status) return <NoStatusPage />
  return (
    <main className="mx-auto w-full max-w-3xl px-4 sm:px-6">
      <header className="flex items-center gap-3 pt-8 pb-6 sm:pt-14">
        <SiteMark name={status.name} domain={status.domain} className="size-11 rounded-xl text-base" />
        <div className="min-w-0">
          <h1 className="text-title truncate font-semibold">{status.name} status</h1>
          <a href={`https://${status.domain}`} className="text-muted-foreground hover:text-foreground underline transition-colors">{status.domain}</a>
        </div>
        <div className="ml-auto"><ThemeToggle /></div>
      </header>
      <UptimeReport uptime={status.uptime} stuckSince={stuckSince(query)} />
    </main>
  )
}

function NoStatusPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 pt-16 sm:px-6">
      <h1 className="text-figure font-semibold">There's no status page here</h1>
      <p className="text-muted-foreground mt-2">It may have been turned off, or the address has a mistake in it.</p>
    </main>
  )
}

/** For visitors, so without this app's header or what exactly went wrong. */
function FailedStatusPage() {
  const router = useRouter()
  return (
    <main className="mx-auto w-full max-w-3xl px-4 pt-16 sm:px-6">
      <h1 className="text-figure font-semibold">The status didn't load</h1>
      <p className="text-muted-foreground mt-2">This says nothing about the site itself. Try again in a moment.</p>
      <Button className="mt-6" onClick={() => router.invalidate()}>Try again</Button>
    </main>
  )
}
