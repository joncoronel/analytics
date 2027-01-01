import { CheckmarkCircle02Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { CopyButton } from '@/components/ui/cubby-ui/copy-button/copy-button'
import { TextMorph } from '@/components/ui/cubby-ui/text-morph/text-morph'
import { ago } from '@/lib/format'
import { sitesQuery } from '@/lib/queries'

/** The line of code for a site, and whether it works yet. */
export function InstallScript({ siteId, domain }: { siteId: string; domain: string }) {
  const [origin, setOrigin] = useState('')
  useEffect(() => setOrigin(window.location.origin), [])
  const { data: sites, dataUpdatedAt } = useQuery({
    ...sitesQuery,
    // Until the first visit, somebody is watching this to see it arrive.
    refetchInterval: ({ state }) => (state.data?.find(({ id }) => id === siteId)?.status.lastEvent ? false : 3_000),
  })
  const last = sites?.find(({ id }) => id === siteId)?.status.lastEvent
  const code = `<script defer src="${origin}/s.js" data-site="${siteId}"></script>`
  return (
    <>
      <div className="bg-muted mt-4 flex items-center gap-2 rounded-2xl py-2 pr-2 pl-4">
        <code className="min-w-0 flex-1 overflow-x-auto py-1.5 font-mono text-[0.8125rem] whitespace-nowrap [scrollbar-width:none]">{code}</code>
        <CopyButton content={code} aria-label="Copy the script" />
      </div>
      <p className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1" aria-live="polite">
        {last ? <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5 shrink-0" strokeWidth={2} /> : <span className="live-dot" />}
        <TextMorph value={last ? 'It works' : 'Waiting for the first visit'} split="word" className="font-medium" />
        {last ? (
          <span className="text-muted-foreground">
            The newest visit was {ago(last, dataUpdatedAt)}.{' '}
            <Link to="/sites/$siteId" params={{ siteId }} className="text-foreground underline">See the numbers</Link>
          </span>
        ) : (
          <span className="text-muted-foreground">Put it on {domain} and open a page there.</span>
        )}
      </p>
    </>
  )
}
