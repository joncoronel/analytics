import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { BarRow } from '@/components/bar-row'
import { LoadError } from '@/components/load-error'
import { ErrorPart } from '@/components/page-states'
import { useReport } from '@/components/report-context'
import { Slab, SlabHeader } from '@/components/slab'
import { Skeleton } from '@/components/ui/cubby-ui/skeleton/skeleton'
import { TextMorph } from '@/components/ui/cubby-ui/text-morph/text-morph'
import { valueLabel } from '@/lib/dimensions'
import { count, earned, percent } from '@/lib/format'
import { shouldWait } from '@/lib/load'
import { usePreload } from '@/lib/preload'
import { breakdownQuery, overviewQuery, propertiesQuery, type Source } from '@/lib/queries'
import { reportOf } from '@/lib/search'
import { cn } from '@/lib/utils'
import type { Filter, Query } from '@/server/query'

const eventsQuery = (source: Source, query: Query) => breakdownQuery(source, query, 'event', { limit: 200 })

export const Route = createFileRoute('/sites/$siteId/events')({
  loaderDeps: ({ search }) => search,
  loader: async ({ context: { queryClient }, params: { siteId }, deps, cause }) => {
    const source = { site: siteId }
    const { query } = reportOf(deps)
    if (!shouldWait(cause, siteId)) return void queryClient.prefetchQuery(eventsQuery(source, query))
    const { rows } = await queryClient.ensureQueryData(eventsQuery(source, query))
    // The first one is open, so its details are needed too.
    if (rows[0]) await queryClient.prefetchQuery(propertiesQuery(source, query, rows[0].value))
  },
  component: EventsPage,
  errorComponent: ErrorPart,
})

const EXAMPLE = `window.stats?.track('signup', { plan: 'pro' })`

function EventsPage() {
  const { source, query, compare, interval } = useReport()
  const preload = usePreload()
  const { data, error, refetch, isPlaceholderData } = useQuery(eventsQuery(source, query))
  const { data: overview } = useQuery(overviewQuery(source, query, compare, interval))
  const [chosen, setChosen] = useState<string | null>(null)
  const rows = data?.rows
  const event = rows?.find(({ value }) => value === chosen) ?? rows?.[0]
  const visitors = overview?.totals.visitors ?? 0

  if (!data && error) return <Slab className="p-5 sm:p-6"><LoadError error={error} onRetry={refetch} /></Slab>
  if (rows?.length === 0) {
    return (
      <Slab className="p-6 sm:p-10">
        <h1 className="text-figure font-semibold">{query.filters.length ? 'No events from these visits' : 'No events in this period'}</h1>
        <p className="text-muted-foreground mt-2 max-w-[62ch]">
          Page views, links to other sites and downloads are counted by themselves. For anything else, such as a signup or a save, add one line where it happens:
        </p>
        <code className="bg-muted mt-5 block w-fit max-w-full overflow-x-auto rounded-xl px-4 py-3 font-mono text-[0.8125rem]">{EXAMPLE}</code>
      </Slab>
    )
  }
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1fr_1.15fr]">
      <Slab className="p-3 sm:p-4" aria-label="Events">
        <div className="text-muted-foreground flex items-center gap-3 px-3 pt-1 pb-2 text-xs" aria-hidden>
          <span className="flex-1">Event</span>
          <span className="w-16 text-right">Visitors</span>
          <span className="w-16 text-right">Times</span>
        </div>
        <ul className={cn('transition-opacity', isPlaceholderData && 'opacity-60')}>
          {!rows && Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="my-2 h-9 rounded-xl" />)}
          {rows?.map((row) => {
            const { name, rest } = valueLabel('event', row.value)
            return (
              <li key={row.value}>
                <button
                  type="button"
                  aria-pressed={row.value === event?.value}
                  {...preload(propertiesQuery(source, query, row.value))}
                  onClick={() => setChosen(row.value)}
                  className={cn(
                    'hover:bg-surface-hover focus-visible:outline-ring flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-left transition-colors duration-150 focus-visible:outline-2',
                    row.value === event?.value && 'bg-primary text-primary-foreground hover:bg-primary [&_.text-muted-foreground]:text-primary-foreground/80',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {name} {rest && <span className="text-muted-foreground font-normal">{rest}</span>}
                  </span>
                  <span className="text-muted-foreground w-16 text-right tabular-nums"><TextMorph value={row.visitors} /><span className="sr-only"> visitors</span></span>
                  <span className="w-16 text-right font-semibold tabular-nums"><TextMorph value={row.events} /><span className="sr-only"> times</span></span>
                </button>
              </li>
            )
          })}
        </ul>
        {overview && overview.revenue.length > 0 && (
          <p className="border-border mt-2 flex items-center justify-between border-t px-3 pt-3 pb-1">
            <span className="text-muted-foreground">Earned in this period</span>
            <span className="font-semibold tabular-nums">{earned(overview.revenue)}</span>
          </p>
        )}
      </Slab>
      {event && (
        <Slab className="p-5 sm:p-6" aria-label="Event in detail">
          <SlabHeader title={<TextMorph value={valueLabel('event', event.value).name} split="word" />} />
          <p className="text-muted-foreground mt-1">
            {count(event.visitors)} {event.visitors === 1 ? 'visitor' : 'visitors'} did this
            {visitors > 0 && `, ${percent(event.visitors / visitors)} of everyone who came`}
          </p>
          <Properties key={event.value} event={event.value} />
        </Slab>
      )}
    </div>
  )
}

function Properties({ event }: { event: string }) {
  const { source, query, toggle, isOn } = useReport()
  const { data, error, refetch } = useQuery(propertiesQuery(source, query, event))
  if (!data && error) return <LoadError error={error} onRetry={refetch} className="mt-6" />
  if (!data) return <Skeleton className="mt-6 h-40 rounded-2xl" />
  if (data.length === 0) {
    return <p className="text-muted-foreground mt-6 max-w-[52ch]">It's sent without details. Add some to see them here: <code className="font-mono text-[0.8125rem]">{`track('${event}', { plan: 'pro' })`}</code></p>
  }
  return data.map(({ key, values }) => {
    const most = Math.max(...values.map(({ events }) => events))
    return (
      <section key={key} className="mt-6">
        <h3 className="text-muted-foreground text-xs font-medium">{key}</h3>
        <ul className="mt-1.5 grid auto-rows-9 grid-cols-1 gap-y-0.5">
          {values.slice(0, 12).map(({ value, events }) => {
            const filter: Filter = { operator: 'is', values: [value], dimension: 'property', key }
            return (
              <li key={value}>
                <BarRow name={value} share={events / most} isActive={isOn(filter)} onClick={() => toggle(filter)} title="Show only visits with this">
                  <span className="relative pr-2.5 font-medium tabular-nums"><TextMorph value={events} /><span className="sr-only"> times</span></span>
                </BarRow>
              </li>
            )
          })}
        </ul>
      </section>
    )
  })
}
