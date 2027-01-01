import { route } from '../src/server/route'

export { Registry } from '../src/server/registry'
export { Site } from '../src/server/site'

/** src/server.ts without TanStack Start. */
export default {
  fetch: (request: Request) => route(request, () => new Response('dashboard')),
}
