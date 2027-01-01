import { isAdmin, isFromElsewhere } from './access'
import { handleApi } from './api'
import { handleShare } from './share-api'
import { handleStatus } from './status-api'
import { handleTrack } from './track'

/** Decides who answers a request, and who may ask. `app` is the dashboard. */
export async function route(request: Request, app: () => Response | Promise<Response>) {
  const { pathname } = new URL(request.url)
  // Open to everyone. Cloudflare Access lets the same addresses through (README.md).
  if (pathname === '/api/track') return handleTrack(request)
  if (pathname.startsWith('/api/share/')) return handleShare(request)
  if (pathname.startsWith('/api/status/')) return handleStatus(request)
  if (pathname.startsWith('/share/') || pathname.startsWith('/status/')) return app()

  // Everything else is yours: the dashboard, its server functions and the API.
  if (isFromElsewhere(request) || !(await isAdmin(request))) {
    return new Response('Sign in first', { status: 403 })
  }
  if (import.meta.env.DEV && pathname === '/api/dev/seed') {
    const { seed } = await import('./dev-seed')
    const timeZone = new URL(request.url).searchParams.get('timeZone') ?? 'UTC'
    return Response.json(await seed(timeZone))
  }
  if (pathname === '/api/sites' || pathname.startsWith('/api/sites/')) return handleApi(request)
  return app()
}
