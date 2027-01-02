import { useSuspenseQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { AppHeader } from '@/components/app-header'
import { OwnVisitsButton } from '@/components/own-visits'
import { SiteMark } from '@/components/site-mark'
import { Slab } from '@/components/slab'
import { APP_NAME } from '@/lib/app'
import { useIsLeftOut, type OwnSite } from '@/lib/own-visits'
import { ownSitesQuery } from '@/lib/queries'

export const Route = createFileRoute('/your-visits')({
  loader: ({ context }) => context.queryClient.ensureQueryData(ownSitesQuery).then(() => undefined),
  head: () => ({ meta: [{ title: `Your visits · ${APP_NAME}` }] }),
  component: YourVisits,
})

function YourVisits() {
  const { data: sites } = useSuspenseQuery(ownSitesQuery)
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-2xl px-4 pt-8 pb-10 sm:px-6">
        <h1 className="text-figure font-semibold">Leave out your own visits</h1>
        <p className="text-muted-foreground mt-2 max-w-[60ch]">
          Only in this browser, so do it once in every browser and on every phone you use. The site opens and says that it worked.
        </p>
        {sites.length ? (
          <Slab className="mt-6">
            <ul className="divide-border divide-y" aria-label="Sites">
              {sites.map((site) => (
                <Row key={site.id} site={site} />
              ))}
            </ul>
          </Slab>
        ) : (
          <p className="mt-6">
            There are no sites yet. <Link to="/sites/new" className="font-medium underline">Add your first one</Link>
          </p>
        )}
      </main>
    </>
  )
}

function Row({ site }: { site: OwnSite }) {
  const isLeftOut = useIsLeftOut(site.id)
  return (
    <li className="flex min-h-18 items-center gap-3 px-4 py-3 sm:px-6">
      <SiteMark name={site.name} domain={site.domain} className="size-9 rounded-xl text-sm" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-medium wrap-anywhere">{site.name}</span>
        {isLeftOut ? (
          <span className="block text-xs font-medium">Not counted</span>
        ) : (
          <span className="text-muted-foreground block truncate text-xs">{site.domain}</span>
        )}
      </span>
      <OwnVisitsButton site={site} />
    </li>
  )
}
