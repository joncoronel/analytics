import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

type BarRowProps = {
  name: ReactNode
  /** How long the bar is, 0 to 1. */
  share: number
  isActive?: boolean
  /** Keeps the bar under the name, clear of the other numbers. */
  isContained?: boolean
  title?: string
  /** Left out, it's not a button. */
  onClick?: () => void
  /** The numbers at the right. */
  children: ReactNode
}

/** A name on a bar, as in every list of numbers. */
export function BarRow({ name, share, isActive = false, isContained, title, onClick, children }: BarRowProps) {
  const row = 'relative flex h-9 w-full items-center gap-2 rounded-lg text-left'
  const content = (
    <>
      <span className={cn('flex h-full min-w-0 flex-1 items-center', isContained && 'relative')}>
        <span
          aria-hidden
          className="bg-data-soft absolute inset-y-0.5 left-0 min-w-2 rounded-lg transition-[width] duration-500 ease-out-expo motion-reduce:transition-none"
          style={{ width: `${share * 100}%` }}
        />
        <span className="relative truncate px-2.5">{name}</span>
      </span>
      {children}
    </>
  )
  if (!onClick) return <div className={row}>{content}</div>
  return (
    <button
      type="button"
      aria-pressed={isActive}
      title={title}
      onClick={onClick}
      className={cn(row, 'group hover:bg-surface-hover focus-visible:outline-ring cursor-pointer transition-colors duration-150 focus-visible:outline-2', isActive && 'font-semibold')}
    >
      {content}
    </button>
  )
}
