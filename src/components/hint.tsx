import type { ReactElement, ReactNode } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/cubby-ui/popover'
import { POPUP } from '@/lib/popup'

/** A few words about what you point at or tap. A tooltip would only open for a mouse. */
export function Hint({ trigger, children, text }: { trigger: ReactElement; children: ReactNode; text: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger openOnHover delay={200} render={trigger}>{children}</PopoverTrigger>
      <PopoverContent {...POPUP} initialFocus={false} className="max-w-72" viewportClassName="px-3 py-2 text-xs">{text}</PopoverContent>
    </Popover>
  )
}
