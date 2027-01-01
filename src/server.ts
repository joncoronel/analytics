import handler, { createServerEntry } from '@tanstack/react-start/server-entry'
import { handleSites } from './server/sites-api'
import { handleTrack } from './server/track'

export { Registry } from './server/registry'
export { Site } from './server/site'

// The APIs come before TanStack Start: events are most of the traffic, and need
// nothing from the router.
export default createServerEntry({
  fetch(request, options) {
    const { pathname } = new URL(request.url)
    if (pathname === '/api/track') return handleTrack(request)
    if (pathname === '/api/sites' || pathname.startsWith('/api/sites/')) return handleSites(request)
    return handler.fetch(request, options)
  },
})
