import { ArrowDownRight01Icon, ArrowUpRight01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { TextMorph } from '@/components/ui/cubby-ui/text-morph/text-morph'
import { growth } from '@/lib/format'
import { cn } from '@/lib/utils'

type ChangeProps = {
  now: number
  before: number | null | undefined
  className?: string
  /** Changes at once, for where many change together. */
  isStill?: boolean
}

/** How much more or less than before. Not green or red: fewer bounces is good, fewer visits isn't. */
export function Change({ now, before, className, isStill }: ChangeProps) {
  if (before === null || before === undefined) return null
  const share = growth(now, before)
  const rounded = share === null ? null : Math.round(share * 100)
  const text = rounded === null ? (now ? 'New' : '') : rounded === 0 ? 'Same' : rounded >= 1000 ? `${Math.round(share! + 1)}x` : `${Math.abs(rounded)}%`
  if (!text) return null
  const isMove = rounded !== null && rounded !== 0
  // Worth noticing: by half or more, and not just a few people.
  const isLarge = (rounded === null || Math.abs(rounded) >= 50) && Math.abs(now - before) >= 20
  return (
    <span className={cn('inline-flex items-center gap-0.5 tabular-nums', className, isLarge && 'font-semibold text-current')}>
      {isMove && (
        <>
          <HugeiconsIcon icon={rounded > 0 ? ArrowUpRight01Icon : ArrowDownRight01Icon} className="size-4" strokeWidth={2} aria-hidden />
          <span className="sr-only">{rounded > 0 ? 'Up' : 'Down'}</span>
        </>
      )}
      {isStill ? text : <TextMorph value={text} />}
    </span>
  )
}
