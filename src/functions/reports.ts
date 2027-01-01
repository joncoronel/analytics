import { createServerFn } from '@tanstack/react-start'
import { exports } from 'cloudflare:workers'
import { z } from 'zod'
import {
  BreakdownInput,
  OverviewInput,
  PropertiesInput,
  VitalsInput,
  type Breakdown,
  type Live,
  type Overview,
  type PropertyBreakdown,
  type Vitals,
} from '../server/query'
import type { Uptime } from '../server/uptime'
import { adminOnly } from './admin-only'

const siteId = z.object({ siteId: z.string() })
const siteOf = (id: string) => exports.Site.getByName(id)

/** The headline numbers, the chart, revenue and notes. */
export const getOverview = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .validator(siteId.extend(OverviewInput.shape))
  .handler(({ data: { siteId, ...input } }): Promise<Overview> => siteOf(siteId).overview(input))

/** One list, such as the top pages, sources or countries. */
export const getBreakdown = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .validator(siteId.extend(BreakdownInput.shape))
  .handler(({ data: { siteId, ...input } }): Promise<Breakdown> => siteOf(siteId).breakdown(input))

/** The properties one event was sent with, and their values. */
export const getProperties = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .validator(siteId.extend(PropertiesInput.shape))
  .handler(({ data: { siteId, ...input } }): Promise<PropertyBreakdown> => siteOf(siteId).properties(input))

/** How fast pages load. */
export const getVitals = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .validator(siteId.extend(VitalsInput.shape))
  .handler(({ data: { siteId, ...input } }): Promise<Vitals> => siteOf(siteId).vitals(input))

/** Who is on the site now. Cheap enough to ask every few seconds. */
export const getLive = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .validator(siteId)
  .handler(({ data }): Promise<Live> => siteOf(data.siteId).live())

/** Whether the site answered over the last 90 days. */
export const getUptime = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .validator(siteId)
  .handler(({ data }): Promise<Uptime> => siteOf(data.siteId).uptime())
