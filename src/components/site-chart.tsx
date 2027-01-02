import { Flag02Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useState, type ReactNode } from 'react'
import { Skeleton } from '@/components/ui/cubby-ui/skeleton/skeleton'
import { TextMorph } from '@/components/ui/cubby-ui/text-morph/text-morph'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/cubby-ui/toggle-group'
import { niceMax, useScrub } from '@/lib/chart'
import { count, duration, percent, pointLabel, short } from '@/lib/format'
import { notesByPoint } from '@/lib/notes'
import { beforeWords, canShowHours, periodLabel } from '@/lib/period'
import { cn } from '@/lib/utils'
import type { Overview, Point } from '@/server/query'
import { Change } from './change'
import { Hint } from './hint'
import { Plot } from './plot'
import { useReport } from './report-context'
import { Slab } from './slab'

type Metric = 'visitors' | 'sessions' | 'pageviews'
const METRICS: [Metric, string][] = [
  ['visitors', 'Visitors'],
  ['sessions', 'Visits'],
  ['pageviews', 'Page views'],
]
/** What's chosen is ink, as the open tab is, so it never looks like a bar. */
const SELECTED = 'bg-primary text-primary-foreground hover:bg-primary [&_.text-muted-foreground]:text-primary-foreground/80'
const LINES = [1, 0.75, 0.5, 0.25, 0]

/** The headline numbers and their chart. Pick a number to draw it, point at a day to read it. */
export function SiteChart({ overview, isStale, actions }: { overview: Overview | undefined; isStale: boolean; actions?: ReactNode }) {
  const { period, interval: chosen, change } = useReport()
  const [metric, setMetric] = useState<Metric>('visitors')
  const series = overview?.series ?? []
  const before = overview?.previous?.series
  const { index, setIndex, plot, bind, isNewTap } = useScrub(series.length, { last: overview?.current, times: series.map(({ time }) => time), keepsTap: true })
  const point: Point | null = index === null ? null : (series[index] ?? null)
  const interval = overview?.interval ?? 'day'

  const current = overview?.current ?? null
  /** Points after it are still to come. */
  const newest = Math.max(0, current ?? series.length - 1)
  const isUnfinished = index !== null && index === current
  /** More than two days of them: their labels are days, and each opens its own day. */
  const isHoursOfDays = interval === 'hour' && series.length > 50
  const notes = overview ? notesByPoint(overview) : new Map<number, string[]>()
  const note = index === null ? undefined : notes.get(index)?.join('. ')
  const values = series.map((p) => p[metric])
  const old = before?.map((p) => p[metric])
  const max = niceMax(Math.max(0, ...values, ...(old ?? [])))
  // An hour or a finished look at one day has nothing to open.
  const canOpen = interval === 'day' || interval === 'month' || isHoursOfDays
  const open = () => {
    if (!point || !canOpen) return
    const from = point.time.slice(0, 10)
    const end = new Date(`${from}T00:00Z`)
    if (interval === 'month') end.setUTCMonth(end.getUTCMonth() + 1, 0)
    const to = end.toISOString().slice(0, 10)
    change({ period: { from, to: overview && to > overview.to ? overview.to : to } })
    setIndex(null)
  }

  return (
    <Slab className="p-3 sm:p-4" aria-label="Visits over time">
      <div className="flex flex-wrap items-stretch gap-x-1 gap-y-2">
        <div role="group" aria-label="What the chart shows" className="grid w-full grid-cols-3 gap-1 sm:flex sm:w-auto">
          {METRICS.map(([key, label]) => {
            const now = point ? point[key] : overview?.totals[key]
            const then = point ? (isUnfinished ? null : before?.[index!]?.[key]) : overview?.previous?.totals[key]
            return (
              <button
                key={key}
                type="button"
                aria-pressed={metric === key}
                onClick={() => setMetric(key)}
                className={cn(
                  'hover:bg-surface-hover focus-visible:outline-ring cursor-pointer rounded-2xl px-3 py-2.5 text-left transition-[background-color,scale] duration-150 focus-visible:outline-2 motion-safe:active:scale-[0.98] sm:min-w-42',
                  metric === key && SELECTED,
                )}
              >
                <Figure label={label} now={now === undefined ? undefined : count(now)} isStill={point !== null} change={now !== undefined && <Change now={now} before={then} className="text-muted-foreground" isStill={point !== null} />} />
              </button>
            )
          })}
        </div>
        <div className={cn('grid w-full grid-cols-3 transition-opacity duration-200 sm:ml-auto sm:flex sm:w-auto', point && 'opacity-45')}>
          <Plain label="Bounced" value={overview && (overview.totals.sessions === 0 ? 'None' : percent(overview.totals.bounceRate))} about="Visits with one page and nothing else" />
          <Plain label="Time per page" value={overview && (overview.totals.engagedSeconds === null ? 'Not measured' : duration(overview.totals.engagedSeconds))} about="How long a page was in view" />
          <Plain label="Scrolled" value={overview && (overview.totals.scrollPercent === null ? 'Not measured' : percent(overview.totals.scrollPercent / 100))} about="How far down a page people got" />
        </div>
      </div>

      <div className="text-muted-foreground flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2 px-3 pt-3 text-xs sm:flex-nowrap">
        <p aria-live="polite" className="max-w-full min-w-0 truncate max-sm:flex-1">
          {point ? (
            <span className="text-foreground font-medium">{pointLabel(point.time, interval, true)}</span>
          ) : (
            <TextMorph value={periodLabel(period)} className="text-foreground font-medium" />
          )}
          {isUnfinished && ' so far'}
          {note && <span className="text-foreground ml-1.5">{note}</span>}
        </p>
        {before && (
          <p className="flex shrink-0 items-center gap-1.5">
            <span aria-hidden className="bg-muted-foreground/60 h-0.5 w-4 rounded-full" />
            {beforeWords(period).name}
          </p>
        )}
        {/* On a phone the switch needs a line of its own, always, so nothing moves while you point. */}
        <div className={cn('ml-auto flex shrink-0 items-center gap-3', canShowHours(period) && 'max-sm:w-full max-sm:justify-between')}>
          {canShowHours(period) && (
            <ToggleGroup
              size="sm"
              value={[chosen ?? 'day']}
              onValueChange={([next]) => {
                if (!next) return
                setIndex(null)
                change({ by: next === 'hour' ? 'hour' : undefined })
              }}
              aria-label="Steps of the chart"
            >
              <ToggleGroupItem value="day">Days</ToggleGroupItem>
              <ToggleGroupItem value="hour">Hours</ToggleGroupItem>
            </ToggleGroup>
          )}
          {actions}
        </div>
      </div>

      <div className={cn('relative touch-pan-y px-3 pt-2 pb-1 transition-opacity duration-200', isStale && 'opacity-60')} {...bind}>
        {overview ? (
          <>
            <div className={cn('relative ml-9 h-56 sm:h-72', canOpen && point && 'cursor-pointer')} onClick={() => !isNewTap.current && open()} ref={plot}>
              {LINES.map((part) => (
                <span key={part} aria-hidden className={cn('absolute inset-x-0 border-t', part === 0 ? 'border-foreground/20' : 'border-foreground/7')} style={{ top: `${(1 - part) * 100}%` }}>
                  <span className="text-muted-foreground absolute right-full mr-2.5 -translate-y-1/2 text-xs tabular-nums">
                    <TextMorph value={short(max * part)} />
                  </span>
                </span>
              ))}
              {index !== null && <span aria-hidden className="bg-foreground/25 absolute inset-y-0 w-px" style={{ left: `${(index / Math.max(1, series.length - 1)) * 100}%` }} />}
              <div data-morph="site-chart" className="absolute inset-0" style={{ viewTransitionName: 'site-chart' }}>
                <Plot values={values} before={old} max={max} current={current} index={index} className="size-full" />
              </div>
              {overview.totals.visitors === 0 && overview.totals.pageviews === 0 && (
                <p className="text-muted-foreground absolute inset-0 grid place-items-center">Nobody came by in this period</p>
              )}
              <Notes notes={notes} length={series.length} />
            </div>
            <div aria-hidden className="text-muted-foreground relative mt-7 ml-9 flex h-5 justify-between text-xs">
              {(isHoursOfDays ? dayTicks(series) : ticks(series)).map(({ at, time }, i) => (
                <span
                  key={time}
                  className={cn('absolute whitespace-nowrap', at === 0 ? 'translate-x-0' : at === 1 ? '-translate-x-full' : '-translate-x-1/2', i % 2 && 'hidden sm:block')}
                  style={{ left: `${at * 100}%` }}
                >
                  {pointLabel(time, isHoursOfDays ? 'day' : interval)}
                </span>
              ))}
            </div>
            <input
              type="range"
              className="sr-only"
              aria-label="Read the chart"
              min={0}
              max={newest}
              value={index ?? newest}
              aria-valuetext={point ? `${pointLabel(point.time, interval, true)}: ${count(point[metric])} ${METRICS.find(([key]) => key === metric)![1].toLowerCase()}` : 'Whole period'}
              onChange={(event) => setIndex(Number(event.target.value))}
              onFocus={() => setIndex(series.length ? newest : null)}
              onKeyDown={(event) => event.key === 'Enter' && open()}
              onBlur={() => setIndex(null)}
            />
          </>
        ) : (
          <Skeleton className="ml-9 h-56 rounded-2xl sm:h-72" />
        )}
      </div>
    </Slab>
  )
}

type FigureProps = {
  label: string
  now: string | undefined
  change?: ReactNode
  /** While you point at the chart: all figures change with every day, too often to animate. */
  isStill: boolean
}

function Figure({ label, now, change, isStill }: FigureProps) {
  const look = 'text-figure font-semibold tabular-nums'
  return (
    <>
      <span className="text-muted-foreground block text-xs">{label}</span>
      <span className="flex flex-wrap items-baseline gap-x-2">
        {now === undefined ? (
          <Skeleton className="my-1 h-6 w-16 rounded-md" />
        ) : isStill ? (
          <span className={look}>{now}</span>
        ) : (
          <TextMorph value={now} mode="roll" className={look} />
        )}
        <span className="min-h-4 text-xs max-sm:h-5 max-sm:w-full">{change}</span>
      </span>
    </>
  )
}

function Plain({ label, value, about }: { label: string; value: string | undefined; about: string }) {
  return (
    <Hint text={about} trigger={<button type="button" className="focus-visible:outline-ring cursor-help rounded-2xl px-3 py-2.5 text-left whitespace-nowrap focus-visible:outline-2 max-sm:pr-0" />}>
        <span className="text-muted-foreground block text-xs">{label}</span>
        {value === undefined ? <Skeleton className="my-1 h-6 w-14 rounded-md" /> : <TextMorph value={value} className={cn('block tabular-nums', value === 'Not measured' || value === 'None' ? 'text-muted-foreground leading-[1.9rem]' : 'text-title leading-[1.9rem] font-semibold')} />}
    </Hint>
  )
}

/** Your notes, as flags under the day they're about. */
function Notes({ notes, length }: { notes: Map<number, string[]>; length: number }) {
  if (length < 2) return null
  return [...notes].map(([at, texts]) => (
    <Hint
        key={at}
        text={texts.map((text) => <span key={text} className="block">{text}</span>)}
        trigger={
          <button
            type="button"
            aria-label={`Note: ${texts.join('. ')}`}
            onClick={(event) => event.stopPropagation()}
            className="bg-secondary hover:bg-accent focus-visible:outline-ring absolute top-full mt-1 grid size-6 -translate-x-1/2 place-items-center rounded-full transition-[scale] duration-200 ease-out-expo motion-safe:hover:scale-115 focus-visible:outline-2"
            style={{ left: `${(at / (length - 1)) * 100}%` }}
          />
        }
      >
        <HugeiconsIcon icon={Flag02Icon} className="size-3.5" strokeWidth={2.2} />
    </Hint>
  ))
}

/** Where each day starts. */
function dayTicks(series: Point[]) {
  const last = series.length - 1
  return series.flatMap(({ time }, i) => (i === 0 || time.slice(0, 10) !== series[i - 1]!.time.slice(0, 10) ? { at: i / last, time } : []))
}

function ticks(series: Point[]) {
  const last = series.length - 1
  if (last < 1) return series.map(({ time }) => ({ at: 0.5, time }))
  const parts = Math.min(last, 4)
  return Array.from({ length: parts + 1 }, (_, i) => Math.round((i / parts) * last)).map((i) => ({ at: i / last, time: series[i]!.time }))
}
