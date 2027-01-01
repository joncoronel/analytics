import { Flag02Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { curve, useTween } from '@/lib/chart'
import { short } from '@/lib/format'
import { cn } from '@/lib/utils'

type PlotProps = {
  values: number[]
  max: number
  /** The period before, drawn thin behind it. */
  before?: number[]
  /** The point that is still being counted. The way to it is dashed, and nothing is drawn after it. */
  current: number | null
  index?: number | null
  /** Writes the highest value at its point, for a line without an axis. */
  hasPeak?: boolean
  /** Points with a note, marked under the line. */
  flags?: number[]
  className?: string
}

/** One line. It fills its box, whose top is `max` and whose bottom is zero. */
export function Plot({ values, max, before, current, index, hasPeak, flags, className }: PlotProps) {
  const known = current === null ? values : values.slice(0, current + 1)
  const isOpen = current !== null
  const shown = useTween(known.map((value) => value / (max || 1)))
  const old = useTween(before ? before.map((value) => value / (max || 1)) : values.map(() => 0))
  const { whole, start, last } = curve(shown, values.length)
  const at = index ?? null
  const left = (i: number) => `${(i / Math.max(1, values.length - 1)) * 100}%`
  const peak = values.indexOf(Math.max(...values))
  return (
    <div className={cn('relative', className)} aria-hidden>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
        {before && (
          <path
            d={curve(old).whole}
            className="stroke-muted-foreground/60 fill-none"
            strokeWidth={1.5}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {known.length > 1 && <path d={`${whole}V100H0Z`} className="fill-data/10" />}
        <g className="stroke-data fill-none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d={isOpen ? start : whole} vectorEffect="non-scaling-stroke" />
          {isOpen && <path d={last} strokeDasharray="1 5" vectorEffect="non-scaling-stroke" />}
        </g>
      </svg>
      {hasPeak && values.length > 1 && (
        <span
          className={cn(
            'text-muted-foreground absolute -translate-y-full pb-1 text-xs leading-none tabular-nums transition-opacity duration-150',
            peak === 0 ? '' : peak === values.length - 1 ? '-translate-x-full' : '-translate-x-1/2',
            at !== null && 'opacity-0',
          )}
          style={{ left: left(peak), top: `${100 - (shown[peak] ?? 0) * 100}%` }}
        >
          {short(values[peak]!)}
        </span>
      )}
      {flags?.map((i) => (
        <HugeiconsIcon key={i} icon={Flag02Icon} strokeWidth={2.2} className="absolute top-full mt-1 size-3.5 -translate-x-1/2" style={{ left: left(i) }} />
      ))}
      {at !== null && shown[at] !== undefined && (
        <span
          data-pointed
          className="bg-data ring-card absolute size-2.5 -translate-1/2 rounded-full ring-2"
          style={{ left: left(at), top: `${100 - shown[at] * 100}%` }}
        />
      )}
    </div>
  )
}
