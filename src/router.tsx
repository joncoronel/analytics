import { QueryClient } from '@tanstack/react-query'
import { createRouter as createTanStackRouter, type AnyRouter } from '@tanstack/react-router'
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import { ErrorPage, NotFoundPage } from './components/page-states'
import { ReportError } from './lib/queries'
import { statusRewrite } from './lib/status-host'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  // One per router, so a server render never shares its cache with another request.
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // What was refused is refused again. Only "too busy" passes.
        retry: (failures, error) =>
          failures < 2 && !(error instanceof ReportError && error.status < 500 && error.status !== 429),
      },
    },
  })
  // First, because the router's own listener already moves to the next page.
  if (typeof window !== 'undefined') animateBack(() => router)
  const router = createTanStackRouter({
    routeTree,
    rewrite: statusRewrite,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: 'intent',
    // React Query decides what's fresh.
    defaultPreloadStaleTime: 0,
    defaultErrorComponent: ErrorPage,
    defaultNotFoundComponent: NotFoundPage,
  })
  setupRouterSsrQueryIntegration({ router, queryClient })
  return router
}

/** Links animate by themselves. This does it for the browser's Back and Forward, between your sites and one of them. */
function animateBack(getCurrent: () => AnyRouter) {
  const isSite = (path: string) => path.startsWith('/sites/') && path !== '/sites/new'
  window.addEventListener('popstate', (event) => {
    // A swipe has shown its own animation already.
    if (event.hasUAVisualTransition) return
    const router = getCurrent()
    const [from, to] = [router.state.location.pathname, window.location.pathname]
    if ((from === '/' && isSite(to)) || (isSite(from) && to === '/')) router.shouldViewTransition = true
  })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
