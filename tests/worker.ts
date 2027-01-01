import { handleSites } from '../src/server/sites-api'
import { handleTrack } from '../src/server/track'

export { Registry } from '../src/server/registry'
export { Site } from '../src/server/site'

/** src/server.ts without TanStack Start. */
export default {
  fetch(request: Request) {
    const { pathname } = new URL(request.url)
    return pathname === '/api/track' ? handleTrack(request) : handleSites(request)
  },
}
