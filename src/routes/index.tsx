import { Flag02Icon, PlusSignIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMemo, useState, type MouseEvent } from 'react'
import { AppHeader } from '@/components/app-header'
import { Change } from '@/components/change'
import { LoadError } from '@/components/load-error'
import { PeriodPicker } from '@/components/period-picker'
import { Plot } from '@/components/plot'
import { SiteMark } from '@/components/site-mark'
import { Slab } from '@/components/slab'
import { Button, buttonVariants } from '@/components/ui/cubby-ui/button'
import { Switch } from '@/components/ui/cubby-ui/switch/switch'
import type { Overview } from '@/server/query'
import { alignSites } from '@/lib/align'
import { useScrub } from '@/lib/chart'
import { count, inWords, pointLabel } from '@/lib/format'
import { DEFAULT_PERIOD, beforeWords, periodLabel } from '@/lib/period'
import { glanceQuery } from '@/lib/queries'
import { PeriodSearch } from '@/lib/search'
import { notesByPoint } from '@/lib/notes'
import { lastSite, markForMorph, rememberSite } from '@/lib/site-morph'
import { cn } from '@/lib/utils'

export const Route = createFileRoute('/')({
  validateSearch: PeriodSearch,
  loaderDeps: ({ search }) => ({ period: search.period ?? DEFAULT_PERIOD }),
  // Another period shows at once, with the old numbers faded until the new ones come.
  loader: async ({ context, deps, cause }) => {
    if (cause !== 'stay') await context.queryClient.ensureQueryData(glanceQuery(deps.period))
  },
  component: Home,
})

/** In the whole period, or at one point of it. */
const visitorsOf = ({ totals, series }: Pick<Overview, 'totals' | 'series'>, index: number | null) =>
  index === null ? totals.visitors : (series[index]?.visitors ?? 0)

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

/** Nothing here morphs: pointing at a day changes every row at once, which is too much to animate. */
function Home() {
  const { period } = Route.useLoaderDeps()
  const navigate = useNavigate({ from: '/' })
  const { data, error, refetch, isPlaceholderData } = useQuery(glanceQuery(period))
  const [isShared, setShared] = useState(false)
  const { times, sites, silent } = useMemo(() => {
    const answered = (data ?? []).filter((site) => site.overview !== null)
    const aligned = alignSites(answered)
    const sites = aligned.sites.sort((a, b) => b.overview.totals.visitors - a.overview.totals.visitors)
    return {
      // By the clock of the site that the earlier period is named by too (`pointedBefore`).
      times: sites.find(({ overview }) => overview.previous)?.overview.series.map(({ time }) => time) ?? aligned.times,
      sites,
      silent: (data ?? []).filter((site) => site.overview === null),
    }
  }, [data])

  const interval = sites[0]?.overview.interval ?? 'day'
  const newest = Math.max(-1, ...sites.map(({ overview }) => overview.current ?? times.length - 1))
  const { index, setIndex, plot, bind } = useScrub(times.length, { last: newest, times })
  const pointed = index === null ? undefined : times[index]
  const isOpen = sites.some(({ overview }) => overview.current !== null)
  // The day or hour that is going on isn't over yet, so it can't be compared.
  const isUnfinished = index !== null && sites.some(({ overview }) => overview.current === index)

  const total = sum(sites.map((site) => visitorsOf(site.overview, index)))
  // Only sites that have an earlier period are compared, or a new site would count as growth.
  const compared = sites.flatMap(({ overview }) =>
    overview.previous ? [{ now: visitorsOf(overview, index), before: visitorsOf(overview.previous, index) }] : [],
  )
  const now = sum(compared.map((site) => site.now))
  const before = sum(compared.map((site) => site.before))
  const pointedBefore = index === null ? undefined : sites.find(({ overview }) => overview.previous)?.overview.previous?.series[index]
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
        {!data ? (
          error && <LoadError error={error} onRetry={refetch} className="pt-10" />
        ) : data.length === 0 ? (
          <NoSites />
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 pt-6 pb-6 sm:pt-10">
              <div>
                <h1 className="flex items-baseline gap-3">
                  <span className="text-display font-semibold tabular-nums">{count(total)}</span>
                  <span className="text-title font-medium">{total === 1 ? 'visitor' : 'visitors'}</span>
                </h1>
                <p className="text-muted-foreground mt-1 flex min-h-5 flex-wrap items-center gap-x-1.5">
                  <span className="text-foreground font-medium">
                    {pointed ? pointLabel(pointed, interval, true) : periodLabel(period)}
                  </span>
                  {isUnfinished ? (
                    <span>so far</span>
                  ) : (
                    before > 0 && (
                      <>
                        <span className="text-foreground inline-flex font-medium">
                          <Change now={now} before={before} isStill />
                        </span>
                        <span>{now >= before ? 'more' : 'fewer'} {pointedBefore ? `than ${pointLabel(pointedBefore.time, interval, true)}` : beforeWords(period).than}</span>
                      </>
                    )
                  )}
                </p>
              </div>
              <p className="text-live-text flex items-center gap-2 font-medium" aria-live="polite">
                {live > 0 && <span className="live-dot" />}
                {live > 0 ? `${count(live)} here now` : <span className="text-muted-foreground font-normal">Nobody here right now</span>}
              </p>
            </div>

            <Slab className={cn('relative touch-pan-y overflow-hidden transition-opacity duration-200', isPlaceholderData && 'opacity-60')} {...bind} aria-label="Sites">
              <ul className="divide-border relative divide-y">
                {sites.map((site) => (
                  <Row
                    key={site.id}
                    site={site}
                    index={index}
                    max={isShared ? highest : Math.max(1, ...site.overview.series.map((p) => p.visitors))}
                  />
                ))}
                {silent.map((site) => (
                  <SilentRow key={site.id} name={site.name} domain={site.domain} onRetry={refetch} />
                ))}
              </ul>
              {/* The rule over all rows. It lies where the lines are, so it also says where to point. */}
              <div className="pointer-events-none absolute inset-x-0 top-0 bottom-14">
                <div className="h-full px-4 sm:grid sm:grid-cols-[13rem_1fr_9.5rem] sm:gap-6 sm:px-6">
                  <div ref={plot} className="relative h-full sm:col-start-2">
                    {index !== null && (
                      <span
                        className="bg-foreground/25 absolute inset-y-0 hidden w-px sm:block"
                        style={{ left: `${(index / Math.max(1, times.length - 1)) * 100}%` }}
                      />
                    )}
                  </div>
                </div>
              </div>
              <Dates times={times} interval={interval} isOpen={isOpen} className="border-border mx-4 h-9 items-end border-t pb-2 sm:hidden" />
              <footer className="border-border text-muted-foreground flex h-14 items-center gap-6 border-t px-4 text-xs sm:grid sm:grid-cols-[13rem_1fr_9.5rem] sm:px-6">
                <Link to="/sites/new" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'text-foreground -ml-2 w-fit')}>
                  <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} />
                  Add site
                </Link>
                <Dates times={times} interval={interval} isOpen={isOpen} className="hidden h-4 sm:block" />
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
                max={Math.max(0, newest)}
                value={index ?? Math.max(0, newest)}
                aria-valuetext={pointed ? `${pointLabel(pointed, interval, true)}: ${count(total)} visitors` : 'Whole period'}
                onChange={(event) => setIndex(Number(event.target.value))}
                onFocus={() => setIndex(newest < 0 ? null : newest)}
                onBlur={() => setIndex(null)}
              />
            </Slab>
            <p className="px-4 py-4 text-xs sm:px-6">
              <Link to="/your-visits" className="text-muted-foreground hover:text-foreground underline transition-colors duration-150">Leave out your own visits</Link>
            </p>
          </>
        )}
      </main>
    </>
  )
}

/** The dates all rows share, each under its own day. */
function Dates({ times, interval, isOpen, className }: { times: string[]; interval: Overview['interval']; isOpen: boolean; className?: string }) {
  const last = times.length - 1
  if (last < 1) return null
  return (
    <div className={cn('text-muted-foreground relative text-xs', className)} aria-hidden>
      {[0, Math.round(last / 2), last].map((i) => (
        <span
          key={i}
          className={cn('absolute bottom-0 whitespace-nowrap max-sm:bottom-2', i === last ? '-translate-x-full' : i > 0 && '-translate-x-1/2')}
          style={{ left: `${(i / last) * 100}%` }}
        >
          {i === last && isOpen && interval === 'day' ? 'Today' : pointLabel(times[i]!, interval)}
        </span>
      ))}
    </div>
  )
}

type RowProps = {
  site: ReturnType<typeof alignSites>['sites'][number]
  index: number | null
  max: number
}

function Row({ site, index, max }: RowProps) {
  const { status, overview } = site
  const now = visitorsOf(overview, index)
  const before = overview.previous && visitorsOf(overview.previous, index)
  const isNew = status.lastEvent === null
  const isLast = lastSite() === site.id
  const values = overview.series.map((point) => point.visitors)
  const notes = notesByPoint(overview)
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
            ) : status.downMinutes ? (
              <span className="text-live-text flex items-center gap-1.5 text-xs font-medium whitespace-nowrap">
                <span className="live-dot" />
                Down for {inWords(status.downMinutes, true)}
              </span>
            ) : status.live > 0 ? (
              <span className="text-live-text flex items-center gap-1.5 text-xs font-medium">
                <span className="live-dot" />
                {count(status.live)} now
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
                <Plot values={values} max={max} current={overview.current} index={index} hasPeak flags={[...notes.keys()]} className="mt-4 mb-4 h-12 sm:my-0 sm:h-14" />
              </span>
            </span>
            <span className="text-right">
              <span className="text-figure block font-semibold tabular-nums">{count(now)}<span className="sr-only"> visitors</span></span>
              <span className="flex h-5 justify-end text-xs">
                {index !== null && index === overview.current ? <span className="text-muted-foreground">so far</span> : <Change now={now} before={before} className="text-muted-foreground" isStill />}
              </span>
            </span>
          </>
        )}
      </Link>
    </li>
  )
}

/** A site that didn't answer. The others are still worth seeing. */
function SilentRow({ name, domain, onRetry }: { name: string; domain: string; onRetry: () => void }) {
  return (
    <li className="flex min-h-20 items-center gap-3 px-4 sm:h-27 sm:px-6">
      <SiteMark name={name} domain={domain} className="size-9 rounded-xl text-sm" />
      <span className="text-title min-w-0 truncate font-semibold sm:w-37">{name}</span>
      <span className="text-muted-foreground">Its numbers didn't load</span>
      <Button variant="secondary" size="sm" className="ml-auto" onClick={onRetry}>Try again</Button>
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
