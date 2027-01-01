import { AlertCircleIcon, CheckmarkCircle02Icon, InformationCircleIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { LoadError } from '@/components/load-error'
import { ErrorPart } from '@/components/page-states'
import { useReport } from '@/components/report-context'
import { Slab } from '@/components/slab'
import { Skeleton } from '@/components/ui/cubby-ui/skeleton/skeleton'
import { TextMorph } from '@/components/ui/cubby-ui/text-morph/text-morph'
import { count } from '@/lib/format'
import { shouldWait } from '@/lib/load'
import { vitalsQuery } from '@/lib/queries'
import { reportOf } from '@/lib/search'
import { cn } from '@/lib/utils'
import type { Vitals } from '@/server/query'

export const Route = createFileRoute('/sites/$siteId/speed')({
  loaderDeps: ({ search }) => search,
  loader: async ({ context: { queryClient }, params: { siteId }, deps, cause }) => {
    const vitals = vitalsQuery({ site: siteId }, reportOf(deps).query)
    if (shouldWait(cause, siteId)) await queryClient.ensureQueryData(vitals)
    else void queryClient.prefetchQuery(vitals)
  },
  component: SpeedPage,
  errorComponent: ErrorPart,
})

const ms = (value: number) => (value < 1000 ? `${Math.round(value)} ms` : `${(value / 1000).toFixed(1)} s`)
/** Google's limits: up to the first is good, past the second is slow. */
const MEASURES: { key: keyof Vitals; name: string; about: string; short: string; good: number; slow: number; show: (value: number) => string }[] = [
  { key: 'lcp', name: 'Main content shows', about: 'The largest picture or text is there', short: 'LCP', good: 2500, slow: 4000, show: ms },
  { key: 'inp', name: 'Answers a click', about: 'From a click or key until something changes', short: 'INP', good: 200, slow: 500, show: ms },
  { key: 'cls', name: 'Stays in place', about: 'How much things jump while loading, 0 is not at all', short: 'CLS', good: 0.1, slow: 0.25, show: (value) => value.toFixed(2) },
  { key: 'fcp', name: 'Something shows', about: 'The first text or picture appears', short: 'FCP', good: 1800, slow: 3000, show: ms },
  { key: 'ttfb', name: 'Server answers', about: 'Until the first byte arrives', short: 'TTFB', good: 800, slow: 1800, show: ms },
]
const RATINGS = {
  good: { label: 'Good', icon: CheckmarkCircle02Icon, className: 'text-success-foreground' },
  fair: { label: 'Could be faster', icon: InformationCircleIcon, className: 'text-warning-foreground' },
  slow: { label: 'Slow', icon: AlertCircleIcon, className: 'text-danger-foreground' },
}

function SpeedPage() {
  const { source, query } = useReport()
  const { data, error, refetch, isPlaceholderData } = useQuery(vitalsQuery(source, query))
  const pages = Math.max(0, ...Object.values(data ?? {}).map((vital) => vital?.count ?? 0))
  if (!data && error) return <Slab className="p-5 sm:p-6"><LoadError error={error} onRetry={refetch} /></Slab>
  return (
    <Slab className="p-5 sm:p-6" aria-label="Page speed">
      <h1 className="text-title font-semibold">For three in four page loads, it was at least this fast</h1>
      <p className="text-muted-foreground mt-1">
        {data ? (pages ? `Measured in real browsers, ${count(pages)} times. Filter by page or device to find what's slow.` : 'Nothing was measured in this period.') : 'Adding up what browsers measured.'}
      </p>
      <dl className={cn('divide-border mt-4 divide-y transition-opacity', isPlaceholderData && 'opacity-60')}>
        {MEASURES.map(({ key, name, about, short, good, slow, show }) => {
          const vital = data?.[key]
          const rating = vital && (vital.p75 <= good ? 'good' : vital.p75 <= slow ? 'fair' : 'slow')
          // The scale runs to one and a half times "slow", in three parts with the limits between.
          const end = slow * 1.5
          const at = vital ? Math.min(1, vital.p75 / end) : 0
          return (
            <div key={key} className="grid items-center gap-x-8 gap-y-3 py-5 sm:grid-cols-[15rem_1fr_9rem]">
              <dt>
                <span className="font-semibold">{name}</span> <abbr title={about} className="text-muted-foreground text-xs no-underline">{short}</abbr>
                <span className="text-muted-foreground block text-xs">{about}</span>
              </dt>
              <dd className="order-last sm:order-none" aria-hidden>
                <div className="relative flex h-2 gap-0.5">
                  <span className="bg-data/55 rounded-l-full" style={{ width: `${(good / end) * 100}%` }} />
                  <span className="bg-data/25" style={{ width: `${((slow - good) / end) * 100}%` }} />
                  <span className="bg-foreground/12 flex-1 rounded-r-full" />
                  {vital && (
                    <span
                      className="bg-foreground ring-card absolute top-1/2 h-5 w-1.5 -translate-1/2 rounded-full ring-3 transition-[left] duration-500 ease-out-expo motion-reduce:transition-none"
                      style={{ left: `${at * 100}%` }}
                    />
                  )}
                </div>
                <div className="text-muted-foreground relative mt-2 h-4 text-xs">
                  <span className="absolute -translate-x-1/2 tabular-nums" style={{ left: `${(good / end) * 100}%` }}>{show(good)}</span>
                  <span className="absolute -translate-x-1/2 tabular-nums" style={{ left: `${(slow / end) * 100}%` }}>{show(slow)}</span>
                </div>
              </dd>
              <dd className="sm:text-right">
                {!data ? <Skeleton className="h-8 w-20 rounded-md sm:ml-auto" /> : vital && rating ? (
                  <>
                    <TextMorph value={show(vital.p75)} className="text-figure font-semibold tabular-nums" />
                    <span className={cn('flex items-center gap-1 text-xs font-medium sm:justify-end', RATINGS[rating].className)}>
                      <HugeiconsIcon icon={RATINGS[rating].icon} className="size-4" strokeWidth={2} aria-hidden />
                      {RATINGS[rating].label}
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">Not measured</span>
                )}
              </dd>
            </div>
          )
        })}
      </dl>
    </Slab>
  )
}
