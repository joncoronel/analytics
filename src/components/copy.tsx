import { Suspense, lazy, type ComponentProps } from 'react'
import type { CopyButton } from '@/components/ui/cubby-ui/copy-button/copy-button'

// It brings the code for messages with it, which is large, so it comes after the page is there.
const LazyCopyButton = lazy(() =>
  import('@/components/ui/cubby-ui/copy-button/copy-button').then(({ CopyButton }) => ({ default: CopyButton })),
)

export function Copy(props: ComponentProps<typeof CopyButton>) {
  return (
    <span className="inline-flex size-9 shrink-0 items-center justify-center">
      <Suspense><LazyCopyButton {...props} /></Suspense>
    </span>
  )
}
