import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { APP_NAME } from '@/lib/app'
import { cn } from '@/lib/utils'
import { ThemeToggle } from './theme-toggle'

/** Two lines over one another, as on the first screen. The newest day glows when somebody is there. */
export function Logo({ isLive, className }: { isLive?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 28 28" className={className} fill="none" aria-hidden>
      <path d="M3 21.5c4.5 0 4.5-4 9-4s4.5 1.5 9-1.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" opacity=".35" />
      <path d="M3 14.5c4.5 0 5-7.5 9.5-7.5S17 11 22 6.5" stroke="var(--data)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="23.5" cy="5.5" r="3" className={cn('transition-[fill] duration-500', isLive ? 'fill-live' : 'fill-foreground')} />
    </svg>
  )
}

export function AppHeader({ children, actions, isLive }: { children?: ReactNode; actions?: ReactNode; isLive?: boolean }) {
  return (
    <header className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
      <Link
        to="/"
        viewTransition
        aria-label={`${APP_NAME}, all sites`}
        className="focus-visible:outline-ring flex items-center gap-2 rounded-lg py-1 font-semibold focus-visible:outline-2 focus-visible:outline-offset-4"
      >
        <Logo isLive={isLive} className="size-7" />
        {!children && APP_NAME}
      </Link>
      {children}
      <div className="ml-auto flex items-center gap-1.5">
        {actions}
        <ThemeToggle />
      </div>
    </header>
  )
}
