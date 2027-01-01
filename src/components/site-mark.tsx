import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

type SiteMarkProps = { name: string; domain: string; className?: string }

/** The site's own icon, or the first letter of its name when it has none. */
export function SiteMark(props: SiteMarkProps) {
  // Another site's icon starts from nothing, also in the same place on the page.
  return <Mark key={props.domain} {...props} />
}

function Mark({ name, domain, className }: SiteMarkProps) {
  const [state, setState] = useState<'loading' | 'ready' | 'none'>('loading')
  const image = useRef<HTMLImageElement>(null)
  // It may have loaded, or failed, before React was there to hear it.
  useEffect(() => {
    if (image.current?.complete) setState(image.current.naturalWidth ? 'ready' : 'none')
  }, [])
  return (
    <span
      aria-hidden
      className={cn(
        'bg-secondary relative inline-grid size-7 shrink-0 place-items-center overflow-hidden rounded-lg text-xs font-semibold uppercase',
        className,
      )}
    >
      {state !== 'ready' && name.slice(0, 1)}
      {state !== 'none' && (
        <img
          ref={image}
          src={`https://${domain}/favicon.ico`}
          alt=""
          referrerPolicy="no-referrer"
          onLoad={() => setState('ready')}
          onError={() => setState('none')}
          className={cn('absolute inset-0 size-full object-contain p-1', state !== 'ready' && 'opacity-0')}
        />
      )}
    </span>
  )
}
