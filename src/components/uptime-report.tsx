import { CheckmarkCircle02Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import type { ReactNode } from 'react'
import { useScrub } from '@/lib/chart'
import { ago, dayLong, hour12, inWords, uptimeShare } from '@/lib/format'
import { cn } from '@/lib/utils'
import { CHECK_MINUTES, type Outage, type Uptime, type UptimeDay } from '@/server/query'
import { Slab, SlabHeader } from './slab'

type UptimeReportProps = {
  uptime: Uptime
  /** When it came, in ms, if newer ones don't come anymore. */
  stuckSince: number | null
  children?: ReactNode
}

/** From a query that asks again every minute: a failed one keeps the old answer, which may not be true by now. */
export const stuckSince = (query: { isRefetchError: boolean; fetchStatus: string; dataUpdatedAt: number }) =>
  query.isRefetchError || query.fetchStatus === 'paused' ? query.dataUpdatedAt : null

const clock = (time: number) => new Date(time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })

/** Whether a site answers, now and over the last 90 days. On your dashboard and on its status page. */
export function UptimeReport({ uptime, stuckSince, children }: UptimeReportProps) {
  const { now, state, lastCheck, outages, shares, days, timeZone } = uptime
  return (
    <div className="grid gap-4">
      <Slab className="p-5 sm:p-6" aria-label="Uptime">
        <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-5">
          <div>
            {stuckSince === null ? (
              <State state={state} outage={outages.find(({ to }) => to === null)} />
            ) : (
              <h2 className="text-figure font-semibold">Not up to date</h2>
            )}
            <p className="text-muted-foreground mt-1" aria-live="polite">
              {stuckSince !== null
                ? `Updates don't come through. What you see is from ${clock(stuckSince)}.`
                : state === 'waiting'
                ? 'Checking starts to count with the first answer.'
                : state === 'unknown'
                  ? `The last check was ${ago(lastCheck!, now)}.`
                  : `Checked every ${CHECK_MINUTES} minutes, last ${ago(lastCheck!, now)}.`}
            </p>
          </div>
          <dl className="flex gap-8">
            {shares.map(({ days, share }) => (
              <div key={days}>
                <dt className="text-muted-foreground text-xs">{days} days</dt>
                <dd className={cn('text-title font-semibold tabular-nums', share === null && 'text-muted-foreground')}>
                  {share === null ? <><span aria-hidden>–</span><span className="sr-only">Not measured</span></> : uptimeShare(share)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <Days days={days} outages={outages.length} />
        {children}
      </Slab>
      {state !== 'waiting' && <Slab className="p-5 sm:p-6" aria-label="Outages">
        <SlabHeader title="Outages">
          {outages.length > 0 && <p className="text-muted-foreground text-xs">In {timeZone.split('/').at(-1)!.replaceAll('_', ' ')} time</p>}
        </SlabHeader>
        {outages.length === 0 ? (
          <p className="text-muted-foreground mt-3">None in the last 90 days.</p>
        ) : (
          <ol className="mt-2">
            {outages.map((outage) => <OutageRow key={outage.from} outage={outage} />)}
          </ol>
        )}
      </Slab>}
    </div>
  )
}

function State({ state, outage }: { state: Uptime['state']; outage: Outage | undefined }) {
  const look = 'text-figure flex items-center gap-2.5 font-semibold'
  if (state === 'down') {
    return (
      <h2 className={look}>
        <span className="live-dot" />
        <span className="text-live-text">Down{outage && ` for ${inWords(outage.minutes)}`}</span>
      </h2>
    )
  }
  if (state === 'up') {
    return (
      <h2 className={look}>
        <HugeiconsIcon icon={CheckmarkCircle02Icon} className="text-success-foreground size-7" strokeWidth={2} aria-hidden />
        Up and running
      </h2>
    )
  }
  return <h2 className={look}>{state === 'waiting' ? 'No answer yet' : 'Not being checked'}</h2>
}

/** A bar for each day. The red part grows with how long it was down, and is never too small to see. */
function Days({ days, outages }: { days: UptimeDay[]; outages: number }) {
  const { index, setIndex, plot, bind } = useScrub(days.length, { keepsTap: true, isBars: true })
  const day = index === null ? null : days[index]!
  const last = days.length - 1
  return (
    <div className="mt-6">
      <div ref={plot} className="flex h-14 touch-pan-y gap-px sm:gap-0.5" role="img" aria-label={`The last 90 days, with ${outages === 1 ? '1 outage' : `${outages} outages`}`} {...bind}>
        {days.map(({ date, downShare }, i) => (
            <span
              key={date}
              className={cn(
                'flex flex-1 flex-col overflow-hidden rounded-[2px] transition-opacity duration-150 sm:rounded-sm',
                downShare === null ? 'bg-foreground/10' : 'bg-data',
                // The one that's pointed at shows at once, as its words do.
                index === i ? 'duration-0' : index !== null && 'opacity-45',
              )}
            >
              {!!downShare && <span className="bg-down border-card border-b-2" style={{ height: `${Math.max(25, downShare * 100)}%` }} />}
            </span>
        ))}
      </div>
      <input
        type="range"
        className="sr-only"
        aria-label="Uptime on one day"
        min={0}
        max={last}
        value={index ?? last}
        aria-valuetext={`${dayLong((day ?? days[last]!).date)} ${onThatDay(day ?? days[last]!)}`}
        onChange={(event) => setIndex(Number(event.target.value))}
        onFocus={() => setIndex(last)}
        onBlur={() => setIndex(null)}
      />
      {/* On a phone the key has a line of its own, so a long day doesn't push what's below. */}
      <div className="text-muted-foreground mt-2 text-xs sm:flex sm:justify-between sm:gap-4">
        <p className="flex h-5 justify-between gap-4 whitespace-nowrap">
          {day ? (
            <span className="truncate"><span className="text-foreground font-medium">{dayLong(day.date)}</span> {onThatDay(day)}</span>
          ) : (
            <><span>90 days ago</span><span className="sm:hidden">Today</span></>
          )}
        </p>
        <p className="flex h-5 items-center gap-3">
          <Key className="bg-data">Up</Key>
          <Key className="bg-down">Down</Key>
          <span className={cn('max-sm:hidden', day && 'invisible')}>Today</span>
        </p>
      </div>
    </div>
  )
}

const onThatDay = ({ downShare, downMinutes }: UptimeDay) =>
  downShare === null ? "wasn't checked" : downMinutes ? `down for ${inWords(downMinutes)}` : 'always up'

function Key({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className={cn('size-2 rounded-[2px]', className)} />
      {children}
    </span>
  )
}

function OutageRow({ outage: { from, to, minutes, reason } }: { outage: Outage }) {
  const isSameDay = to?.slice(0, 10) === from.slice(0, 10)
  return (
    <li className="border-border flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 border-b py-3 last:border-b-0 last:pb-0">
      <p>
        <span className="font-medium">{dayLong(from)}</span>{' '}
        <span className="text-muted-foreground">
          {hour12(from)} {to ? `to ${isSameDay ? '' : `${dayLong(to)}, `}${hour12(to)}` : 'until now'}
        </span>
      </p>
      <p className="font-medium tabular-nums">{inWords(minutes)}</p>
      <p className="text-muted-foreground w-full text-xs">{reason}</p>
    </li>
  )
}
