import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { ErrorPart } from '@/components/page-states'
import { Slab, SlabHeader } from '@/components/slab'
import { TextMorph } from '@/components/ui/cubby-ui/text-morph/text-morph'
import { valueLabel } from '@/lib/dimensions'
import { ago, count, country } from '@/lib/format'
import { liveQuery } from '@/lib/queries'
import { cn } from '@/lib/utils'
import type { Live } from '@/server/query'

export const Route = createFileRoute('/sites/$siteId/live')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(liveQuery(params.siteId)).then(() => undefined),
  component: LivePage,
  errorComponent: ErrorPart,
})

function LivePage() {
  const { siteId } = Route.useParams()
  const { data: live, dataUpdatedAt } = useSuspenseQuery(liveQuery(siteId))
  const most = Math.max(1, ...live.minutes)
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.15fr]">
      <Slab className="flex flex-col p-5 sm:p-6 lg:col-span-2 lg:flex-row lg:items-end lg:gap-12" aria-label="Right now">
        <div className="shrink-0">
          <h1 className="flex items-baseline gap-3">
            <TextMorph value={live.visitors} mode="roll" className="text-display font-semibold tabular-nums" />
            <span className="text-title flex items-center gap-2 font-medium">
              {live.visitors === 1 ? 'person' : 'people'} here now
              {live.visitors > 0 && <span className="live-dot" />}
            </span>
          </h1>
          <p className="text-muted-foreground mt-1">Seen in the last 5 minutes</p>
        </div>
        <figure className="mt-6 min-w-0 flex-1 lg:mt-0">
          <div
            role="img"
            aria-label={`Page views in each of the last 30 minutes, ${count(live.minutes.reduce((a, b) => a + b, 0))} in all`}
            className="flex h-24 items-end gap-0.5"
          >
            {live.minutes.map((views, i) => (
              <span
                // A bar stays a minute's bar while the minutes move on.
                key={Math.floor(dataUpdatedAt / 60_000) - 29 + i}
                className={cn(
                  'flex-1 origin-bottom rounded-t-sm transition-[height] duration-500 ease-out-expo motion-reduce:transition-none',
                  views === 0 ? 'bg-foreground/10' : i === 29 ? 'bg-live' : 'bg-data',
                )}
                style={{ height: views ? `${Math.max(6, (views / most) * 100)}%` : '2px' }}
              />
            ))}
          </div>
          <figcaption className="text-muted-foreground mt-2 flex justify-between text-xs">
            <span>30 minutes ago</span>
            <span className="hidden sm:inline">Page views each minute</span>
            <span className="text-live-text font-medium">This minute</span>
          </figcaption>
        </figure>
      </Slab>

      {live.visitors > 0 && <div className="grid content-start gap-4">
        <LiveList title="On these pages" dimension="page" rows={live.pages} />
        <LiveList title="Came from" dimension="source" rows={live.sources} />
        <LiveList title="In these countries" dimension="country" rows={live.countries} />
      </div>}

      <Slab className={cn('p-5 sm:p-6', live.visitors === 0 && 'lg:col-span-2')} aria-label="Newest">
        <SlabHeader title="Just happened" />
        {live.recent.length === 0 ? (
          <p className="text-muted-foreground mt-4">Nothing in the last 30 minutes. Leave this open, and it shows up by itself.</p>
        ) : (
          <ol className="mt-3">
            {live.recent.map((event) => (
              <li
                key={event.id}
                className="border-border flex min-h-11 items-center gap-3 border-b transition-[opacity,translate] duration-400 ease-out-expo last:border-b-0 motion-safe:starting:-translate-y-2 starting:opacity-0"
              >
                <span className="min-w-0 flex-1 truncate">
                  {event.name === 'pageview' ? event.path : (
                    <>
                      <span className="font-semibold">{valueLabel('event', event.name).name}</span>{' '}
                      <span className="text-muted-foreground">{event.path}</span>
                    </>
                  )}
                </span>
                <span className="text-muted-foreground hidden shrink-0 text-xs sm:block">
                  {[event.country && country(event.country), event.device].filter(Boolean).join(', ')}
                </span>
                <span className="text-muted-foreground w-16 shrink-0 text-right text-xs tabular-nums">{ago(event.time, dataUpdatedAt)}</span>
              </li>
            ))}
          </ol>
        )}
      </Slab>
    </div>
  )
}

function LiveList({ title, dimension, rows }: { title: string; dimension: 'page' | 'source' | 'country'; rows: Live['pages'] }) {
  return (
    <Slab className="p-5 sm:p-6" aria-label={title}>
      <SlabHeader title={title} />
      <ul className="mt-2">
        {rows.slice(0, 6).map(({ value, visitors }) => (
          <li key={value} className="flex min-h-9 items-center justify-between gap-4">
            <span className="truncate">{valueLabel(dimension, value).name}</span>
            <TextMorph value={visitors} className="font-medium tabular-nums" />
          </li>
        ))}
        {rows.length === 0 && <li className="text-muted-foreground min-h-9">Nobody right now</li>}
      </ul>
    </Slab>
  )
}
