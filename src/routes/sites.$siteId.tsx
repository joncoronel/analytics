import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { Link, Outlet, createFileRoute, notFound, retainSearchParams, useNavigate, useRouterState } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { AppHeader } from '@/components/app-header'
import { AddFilter, FilterChips } from '@/components/filters'
import { PeriodPicker } from '@/components/period-picker'
import { ReportProvider, useReport } from '@/components/report-context'
import { SiteMark } from '@/components/site-mark'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/cubby-ui/select'
import { TextMorph } from '@/components/ui/cubby-ui/text-morph/text-morph'
import { APP_NAME } from '@/lib/app'
import { count } from '@/lib/format'
import { DEFAULT_PERIOD } from '@/lib/period'
import { POPUP } from '@/lib/popup'
import { liveQuery, siteQuery, sitesQuery } from '@/lib/queries'
import { SiteSearch } from '@/lib/search'
import { rememberSite } from '@/lib/site-morph'
import { cn } from '@/lib/utils'

export const Route = createFileRoute('/sites/$siteId')({
  validateSearch: SiteSearch,
  search: { middlewares: [retainSearchParams(['period', 'compare', 'filters'])] },
  loader: async ({ context: { queryClient }, params: { siteId } }) => {
    const [site] = await Promise.all([queryClient.ensureQueryData(siteQuery(siteId)), queryClient.ensureQueryData(sitesQuery)])
    if (!site) throw notFound()
    return { name: site.name }
  },
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `${loaderData.name} · ${APP_NAME}` : APP_NAME }] }),
  component: SiteLayout,
})

const TABS = [
  ['/sites/$siteId', 'Overview'],
  ['/sites/$siteId/live', 'Live'],
  ['/sites/$siteId/events', 'Events'],
  ['/sites/$siteId/speed', 'Speed'],
  ['/sites/$siteId/settings', 'Settings'],
] as const

function SiteLayout() {
  const { siteId } = Route.useParams()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const source = useMemo(() => ({ site: siteId }), [siteId])
  const change = useCallback(
    (next: Partial<SiteSearch>) => void navigate({ to: '.', search: (old) => ({ ...old, ...next }), replace: true }),
    [navigate],
  )
  useEffect(() => rememberSite(siteId), [siteId])
  const { data: live } = useQuery({ ...liveQuery(siteId), refetchInterval: 15_000 })
  return (
    <ReportProvider source={source} search={search} change={change}>
      <AppHeader isLive={!!live?.visitors} actions={<div className="hidden items-center gap-1.5 sm:flex"><Tools /></div>}>
        <SiteSwitcher siteId={siteId} />
      </AppHeader>
      <main className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col gap-3 pt-2 pb-4">
          <SiteTabs siteId={siteId} />
          <div className="flex items-center gap-1.5 empty:hidden sm:hidden"><Tools /></div>
          <FilterChips />
        </div>
        <Outlet />
      </main>
    </ReportProvider>
  )
}

/** Period and filters, on the screens they do something for. */
function Tools() {
  const { period, change, compare } = useReport()
  const path = useRouterState({ select: (state) => state.location.pathname })
  if (path.endsWith('/live') || path.endsWith('/settings')) return null
  return (
    <>
      <AddFilter />
      <PeriodPicker
        period={period}
        onChange={(next) => change({ period: next === DEFAULT_PERIOD ? undefined : next })}
        compare={path.endsWith('/speed') || path.endsWith('/events') ? undefined : { isOn: compare !== null, onChange: (isOn) => change({ compare: isOn ? undefined : false }) }}
      />
    </>
  )
}

function SiteSwitcher({ siteId }: { siteId: string }) {
  const { data: sites } = useSuspenseQuery(sitesQuery)
  const navigate = useNavigate()
  const site = sites.find(({ id }) => id === siteId)
  if (!site) return null
  return (
    <Select
      value={siteId}
      onValueChange={(next) => next && void navigate({ to: '.', params: { siteId: next }, search: (old) => ({ ...old, filters: undefined }) })}
    >
      <SelectTrigger aria-label={`Site: ${site.name}. Pick another`} className="min-w-0 bg-transparent px-2 hover:bg-surface-hover">
        <span className="flex min-w-0 items-center gap-2.5">
          <SiteMark name={site.name} domain={site.domain} />
          <span data-morph="site-name" style={{ viewTransitionName: 'site-name' }} className="text-title truncate font-semibold">
            {site.name}
          </span>
        </span>
      </SelectTrigger>
      <SelectContent {...POPUP}>
        {sites.map(({ id, name, domain }) => (
          <SelectItem key={id} value={id}>
            <span className="flex items-center gap-2.5">
              <SiteMark name={name} domain={domain} className="size-6 rounded-md" />
              {name}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function SiteTabs({ siteId }: { siteId: string }) {
  const { data: live } = useQuery({ ...liveQuery(siteId), refetchInterval: 15_000 })
  const list = useRef<HTMLUListElement>(null)
  const path = useRouterState({ select: (state) => state.location.pathname })
  // On a phone they don't all fit, and the open one should be in sight.
  useEffect(() => {
    list.current?.querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [path])
  return (
    <nav aria-label="Site" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
      <ul ref={list} className="flex w-max gap-1">
        {TABS.map(([to, label]) => (
          <li key={to}>
            <Link
              to={to}
              params={{ siteId }}
              activeOptions={{ exact: true, includeSearch: false }}
              className={cn(
                'text-muted-foreground hover:text-foreground hover:bg-surface-hover focus-visible:outline-ring flex h-9 items-center gap-2 rounded-full px-3.5 font-medium whitespace-nowrap transition-[color,background-color] duration-150 focus-visible:outline-2',
                'aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground',
              )}
            >
              {label}
              {label === 'Live' && !!live?.visitors && (
                <span className="flex items-center gap-1.5">
                  <span className="live-dot" />
                  <TextMorph value={count(live.visitors)} className="tabular-nums" />
                  <span className="sr-only">here now</span>
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
