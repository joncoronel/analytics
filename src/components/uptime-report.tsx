import { CheckmarkCircle02Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import type { ReactNode } from 'react'
import { useScrub } from '@/lib/chart'
import { ago, dayLong, hour12, minutesLong, uptimeShare } from '@/lib/format'
import { cn } from '@/lib/utils'
import { CHECK_MINUTES, type Outage, type Uptime, type UptimeDay } from '@/server/uptime'
import { Slab, SlabHeader } from './slab'

const PERIODS: Record<number, string> = { 7: '7 days', 30: '30 days', 90: '90 days' }

/** Whether a site answers, now and over the last 90 days. On your dashboard and on its status page. */
export function UptimeReport({ uptime, now, children }: { uptime: Uptime; now: number; children?: ReactNode }) {
  const { state, lastCheck, outages, shares, days, timeZone } = uptime
  return (
    <div className="grid gap-4">
      <Slab className="p-5 sm:p-6" aria-label="Uptime">
        <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-5">
          <div>
            <State state={state} outage={outages.find(({ to }) => to === null)} />
            <p className="text-muted-foreground mt-1">
              {state === 'waiting'
                ? 'Checking starts to count with the first answer.'
                : state === 'unknown'
                  ? `The last check was ${ago(lastCheck!, now)}.`
                  : `Checked every ${CHECK_MINUTES} minutes, last ${ago(lastCheck!, now)}.`}
            </p>
          </div>
          <dl className="flex gap-8">
            {shares.map(({ days, share }) => (
              <div key={days}>
                <dt className="text-muted-foreground text-xs">{PERIODS[days]}</dt>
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
        <span className="text-live-text">Down{outage && ` for ${minutesLong(outage.minutes)}`}</span>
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
  const { index, plot, bind } = useScrub(days.length, { keepsTap: true })
  const day = index === null ? null : days[index]!
  return (
    <div className="mt-6">
      <div ref={plot} className="flex h-14 touch-pan-y gap-px sm:gap-0.5" role="img" aria-label={`The last 90 days, with ${outages === 1 ? '1 outage' : `${outages} outages`}`} {...bind}>
        {days.map(({ date, checks, downMinutes }, i) => {
          const share = checks ? (downMinutes / CHECK_MINUTES / checks) * 100 : 0
          return (
            <span
              key={date}
              className={cn(
                'flex flex-1 flex-col overflow-hidden rounded-[2px] transition-opacity duration-150 sm:rounded-sm',
                checks ? 'bg-data' : 'bg-foreground/10',
                index !== null && index !== i && 'opacity-45',
              )}
            >
              {share > 0 && <span className="bg-down border-card border-b-2" style={{ height: `${Math.max(25, share)}%` }} />}
            </span>
          )
        })}
      </div>
      <div className="text-muted-foreground mt-2 flex min-h-5 justify-between gap-4 text-xs">
        {day ? (
          <p>
            <span className="text-foreground font-medium">{dayLong(day.date)}</span>{' '}
            {day.checks === 0 ? 'wasn\'t checked' : day.downMinutes ? `down for ${minutesLong(day.downMinutes)}` : 'always up'}
          </p>
        ) : (
          <p>90 days ago</p>
        )}
        <p className="flex items-center gap-3">
          <Key className="bg-data">Up</Key>
          <Key className="bg-down">Down</Key>
          <span className={cn(day && 'invisible')}>Today</span>
        </p>
      </div>
    </div>
  )
}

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
      <p className="font-medium tabular-nums">{minutesLong(minutes)}</p>
      <p className="text-muted-foreground w-full text-xs">{reason}</p>
    </li>
  )
}
