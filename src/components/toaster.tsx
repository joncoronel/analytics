import { lazy, Suspense, useEffect, useState } from 'react'

// Messages are rare and their code is large, so it comes after the page is there.
const Provider = lazy(() =>
  import('@/components/ui/cubby-ui/toast/toast').then(({ ToastProvider }) => ({ default: ToastProvider })),
)

/** Where messages from `toast()` appear. */
export function Toaster() {
  const [isReady, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  return isReady && <Suspense><Provider>{null}</Provider></Suspense>
}
