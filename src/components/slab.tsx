import type { ComponentProps, ReactNode } from 'react'
import { solidSurface } from '@/lib/cubby-ui/elevated'
import { cn } from '@/lib/utils'

/** The white sheet everything sits on. Never one inside another. */
export function Slab({ className, ...props }: ComponentProps<'section'>) {
  return <section className={cn('rounded-3xl', solidSurface(3, 2), className)} {...props} />
}

export function SlabHeader({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h2 className="text-title font-semibold">{title}</h2>
      {children}
    </header>
  )
}
