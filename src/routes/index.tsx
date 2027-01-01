import { Flag02Icon, PlusSignIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMemo, useState, type MouseEvent } from 'react'
import { AppHeader } from '@/components/app-header'
import { Change } from '@/components/change'
import { PeriodPicker } from '@/components/period-picker'
import { Plot } from '@/components/plot'
import { SiteMark } from '@/components/site-mark'
import { Slab } from '@/components/slab'
import { buttonVariants } from '@/components/ui/cubby-ui/button'
import { Switch } from '@/components/ui/cubby-ui/switch/switch'
import { TextMorph } from '@/components/ui/cubby-ui/text-morph/text-morph'
import type { SiteGlance } from '@/functions/sites'
import type { Interval, Point } from '@/server/query'
import { useScrub } from '@/lib/chart'
import { count, pointLabel } from '@/lib/format'
import { DEFAULT_PERIOD, beforeLabel, periodLabel } from '@/lib/period'
import { glanceQuery } from '@/lib/queries'
import { PeriodSearch } from '@/lib/search'
import { notesByPoint } from '@/lib/notes'
import { lastSite, markForMorph, rememberSite } from '@/lib/site-morph'
import { cn } from '@/lib/utils'

export const Route = createFileRoute('/')({
  validateSearch: PeriodSearch,
  loaderDeps: ({ search }) => ({ period: search.period ?? DEFAULT_PERIOD }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(glanceQuery(deps.period)),
  component: Home,
})

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

function Home() {
  const { period } = Route.useLoaderDeps()
  const navigate = useNavigate({ from: '/' })
  const { data } = useSuspenseQuery(glanceQuery(period))
  const [isShared, setShared] = useState(false)
  const sites = useMemo(
    () => [...data].sort((a, b) => b.overview.totals.visitors - a.overview.totals.visitors),
    [data],
  )

  const points = sites[0]?.overview.series ?? []
  const interval = sites[0]?.overview.interval ?? 'day'
  const { index, setIndex, plot, bind } = useScrub(points.length)
  const pointed = index === null ? null : points[index]
  const pointedBefore = index === null ? null : sites[0]?.overview.previous?.series[index]
  // The last day of a period that runs until today isn't over yet.
  const isOpen = period !== 'yesterday' && period !== 'last_month' && typeof period === 'string'
  const isUnfinished = isOpen && index === points.length - 1

  const at = (site: SiteGlance, which: 'now' | 'before') => {
    const from = which === 'now' ? site.overview : site.overview.previous
    if (!from) return 0
    return index === null ? from.totals.visitors : (from.series[index]?.visitors ?? 0)
  }
  const total = sum(sites.map((site) => at(site, 'now')))
  const before = sum(sites.map((site) => at(site, 'before')))
  const live = sum(sites.map(({ status }) => status.live))
  const highest = Math.max(1, ...sites.flatMap(({ overview }) => overview.series.map((p) => p.visitors)))

  return (
    <>
      <AppHeader
        isLive={sites.some(({ status }) => status.live > 0)}
        actions={
          <PeriodPicker
            period={period}
            onChange={(next) => navigate({ search: { period: next === DEFAULT_PERIOD ? undefined : next } })}
          />
        }
      />
      <main className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        {sites.length === 0 ? (
          <NoSites />
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 pt-6 pb-6 sm:pt-10">
              <div>
                <h1 className="flex items-baseline gap-3">
                  <TextMorph value={total} className="text-display font-semibold tabular-nums" mode="roll" />
                  <span className="text-title font-medium">{total === 1 ? 'visitor' : 'visitors'}</span>
                </h1>
                <p className="text-muted-foreground mt-1 flex min-h-5 flex-wrap items-center gap-x-1.5">
                  <TextMorph
                    value={pointed ? pointLabel(pointed.time, interval, true) : periodLabel(period)}
                    className="text-foreground font-medium"
                  />
                  {isUnfinished ? (
                    <span>so far</span>
                  ) : (
                    before > 0 && (
                      <>
                        <span className="text-foreground inline-flex font-medium">
                          <Change now={total} before={before} />
                        </span>
                        <span>{total >= before ? 'more' : 'fewer'} {pointedBefore ? `than ${pointLabel(pointedBefore.time, interval, true)}` : beforeLabel(period)}</span>
                      </>
                    )
                  )}
                </p>
              </div>
              <p className="text-live-text flex items-center gap-2 font-medium" aria-live="polite">
                {live > 0 && <span className="live-dot" />}
                {live > 0 ? <TextMorph value={`${count(live)} here now`} /> : <span className="text-muted-foreground font-normal">Nobody here right now</span>}
              </p>
            </div>

            <Slab className="relative touch-pan-y overflow-hidden" {...bind} aria-label="Sites">
              <ul className="divide-border relative divide-y">
                {sites.map((site) => (
                  <Row
                    key={site.id}
                    site={site}
                    index={index}
                    max={isShared ? highest : Math.max(1, ...site.overview.series.map((p) => p.visitors))}
                    now={at(site, 'now')}
                    before={isUnfinished ? null : at(site, 'before')}
                    isOpen={isOpen}
                  />
                ))}
              </ul>
              {/* The rule over all rows. It lies where the lines are, so it also says where to point. */}
              <div className="pointer-events-none absolute inset-x-0 top-0 bottom-14">
                <div className="h-full px-4 sm:grid sm:grid-cols-[13rem_1fr_9.5rem] sm:gap-6 sm:px-6">
                  <div ref={plot} className="relative h-full sm:col-start-2">
                    {index !== null && (
                      <span
                        className="bg-foreground/25 absolute inset-y-0 hidden w-px sm:block"
                        style={{ left: `${(index / Math.max(1, points.length - 1)) * 100}%` }}
                      />
                    )}
                  </div>
                </div>
              </div>
              <Dates points={points} interval={interval} isOpen={isOpen} className="border-border mx-4 h-9 items-end border-t pb-2 sm:hidden" />
              <footer className="border-border text-muted-foreground flex h-14 items-center gap-6 border-t px-4 text-xs sm:grid sm:grid-cols-[13rem_1fr_9.5rem] sm:px-6">
                <Link to="/sites/new" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'text-foreground -ml-2 w-fit')}>
                  <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} />
                  Add site
                </Link>
                <Dates points={points} interval={interval} isOpen={isOpen} className="hidden h-4 sm:block" />
                <label className="ml-auto flex cursor-pointer items-center gap-2 whitespace-nowrap">
                  Same scale
                  <Switch size="sm" checked={isShared} onCheckedChange={setShared} />
                </label>
              </footer>
              <input
                type="range"
                className="sr-only"
                aria-label="Show one moment for all sites"
                min={0}
                max={Math.max(0, points.length - 1)}
                value={index ?? points.length - 1}
                aria-valuetext={pointed ? `${pointLabel(pointed.time, interval, true)}: ${count(total)} visitors` : 'Whole period'}
                onChange={(event) => setIndex(Number(event.target.value))}
                onFocus={() => setIndex(points.length - 1)}
                onBlur={() => setIndex(null)}
              />
            </Slab>
          </>
        )}
      </main>
    </>
  )
}

/** The dates all rows share, each under its own day. */
function Dates({ points, interval, isOpen, className }: { points: Point[]; interval: Interval; isOpen: boolean; className?: string }) {
  const last = points.length - 1
  if (last < 1) return null
  return (
    <div className={cn('text-muted-foreground relative text-xs', className)} aria-hidden>
      {[0, Math.round(last / 2), last].map((i) => (
        <span
          key={i}
          className={cn('absolute bottom-0 whitespace-nowrap max-sm:bottom-2', i === last ? '-translate-x-full' : i > 0 && '-translate-x-1/2')}
          style={{ left: `${(i / last) * 100}%` }}
        >
          {i === last && isOpen && interval === 'day' ? 'Today' : pointLabel(points[i]!.time, interval)}
        </span>
      ))}
    </div>
  )
}

type RowProps = {
  site: SiteGlance
  index: number | null
  max: number
  now: number
  before: number | null
  isOpen: boolean
}

function Row({ site, index, max, now, before, isOpen }: RowProps) {
  const { status, overview } = site
  const isNew = status.lastEvent === null
  const isLast = lastSite() === site.id
  const values = overview.series.map((point) => point.visitors)
  const notes = overview.interval === 'hour' ? new Map<number, string[]>() : notesByPoint(overview)
  const note = index === null ? undefined : notes.get(index)?.join('. ')
  const open = (event: MouseEvent<HTMLElement>) => {
    rememberSite(site.id)
    markForMorph(event.currentTarget)
  }
  const search = Route.useSearch()
  return (
    <li>
      <Link
        to={isNew ? '/sites/$siteId/settings' : '/sites/$siteId'}
        params={{ siteId: site.id }}
        search={search}
        viewTransition
        onClick={open}
        className="group hover:bg-surface-hover focus-visible:outline-ring grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-3 px-4 py-4 transition-colors duration-150 focus-visible:-outline-offset-2 focus-visible:outline-2 sm:h-27 sm:grid-cols-[13rem_1fr_9.5rem] sm:px-6 sm:py-0"
      >
        <span className="flex min-w-0 items-center gap-3">
          <SiteMark name={site.name} domain={site.domain} className="size-9 rounded-xl text-sm" />
          <span className="min-w-0">
            <span
              data-morph="site-name"
              style={{ viewTransitionName: isLast ? 'site-name' : undefined }}
              className="text-title block w-fit max-w-full truncate font-semibold"
            >
              {site.name}
            </span>
            {note ? (
              <span className="flex items-center gap-1 text-xs font-medium transition-[opacity,translate] duration-200 ease-out-expo starting:opacity-0 motion-safe:starting:translate-y-1">
                <HugeiconsIcon icon={Flag02Icon} className="size-3.5 shrink-0" strokeWidth={2.2} />
                <span className="truncate">{note}</span>
              </span>
            ) : status.live > 0 ? (
              <span className="text-live-text flex items-center gap-1.5 text-xs font-medium">
                <span className="live-dot" />
                <TextMorph value={`${count(status.live)} now`} />
              </span>
            ) : (
              <span className="text-muted-foreground block truncate text-xs">{site.domain}</span>
            )}
          </span>
        </span>
        {isNew ? (
          <span className="text-muted-foreground order-last col-span-2 sm:order-none sm:col-span-2">
            No visits yet. <span className="text-foreground font-medium underline">Get the script for this site</span>
          </span>
        ) : (
          <>
            <span className="order-last col-span-2 block sm:order-none sm:col-span-1">
              <span data-morph="site-chart" className="block" style={{ viewTransitionName: isLast ? 'site-chart' : undefined }}>
                <Plot values={values} max={max} isOpen={isOpen} index={index} hasPeak flags={[...notes.keys()]} className="mt-4 mb-4 h-12 sm:my-0 sm:h-14" />
              </span>
            </span>
            <span className="text-right">
              <TextMorph value={now} className="text-figure font-semibold tabular-nums" mode="roll" />
              <span className="flex h-5 justify-end text-xs">
                {before === null ? <span className="text-muted-foreground">so far</span> : <Change now={now} before={before} className="text-muted-foreground" />}
              </span>
            </span>
          </>
        )}
      </Link>
    </li>
  )
}

function NoSites() {
  return (
    <div className="pt-12 sm:pt-20">
      <h1 className="text-display max-w-[16ch] font-semibold text-balance">Add your first site</h1>
      <p className="text-muted-foreground text-title mt-3 max-w-[52ch] font-normal">
        You give it a name and a domain, and get one line of code to put on it. Visits show up here within seconds.
      </p>
      <Link to="/sites/new" className={cn(buttonVariants({ size: 'lg' }), 'mt-8')}>
        Add site
      </Link>
    </div>
  )
}
