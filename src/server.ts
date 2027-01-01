import handler, { createServerEntry } from '@tanstack/react-start/server-entry'
import { runJobs } from './server/jobs'
import { route } from './server/route'

export { Registry } from './server/registry'
export { Site } from './server/site'

const app = createServerEntry({
  fetch: (request, options) => route(request, () => handler.fetch(request, options)),
})

export default {
  fetch: app.fetch,
  async scheduled(controller: ScheduledController) {
    await runJobs(controller.scheduledTime)
  },
}
