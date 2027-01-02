import { statusDomain } from '../lib/status-host'
import { isAdmin, isFromElsewhere } from './access'
import { handleApi } from './api'
import { handleShare } from './share-api'
import { handleStatus } from './status-api'
import { handleTrack } from './track'

/** Decides who answers a request, and who may ask. `app` is the dashboard. */
export async function route(request: Request, app: () => Response | Promise<Response>) {
  const { pathname, hostname } = new URL(request.url)
  // status.example.com is for visitors of example.com, so nothing but its status page is there.
  if (statusDomain(hostname)) {
    if (pathname.startsWith('/api/status/')) return handleStatus(request)
    return pathname === '/' ? app() : new Response('Not found', { status: 404 })
  }
  // Open to everyone. Cloudflare Access lets the same addresses through (README.md).
  if (pathname === '/api/track') return handleTrack(request)
  // The same, at a site's own address (README.md). The script there is a file, so it never
  // gets here, and nothing else of the app may answer on somebody's site.
  if (pathname === '/hi_/e') return handleTrack(request)
  if (pathname.startsWith('/hi_/')) return new Response('Not found', { status: 404 })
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
