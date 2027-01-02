import { createServerFn } from '@tanstack/react-start'
import { exports } from 'cloudflare:workers'
import { z } from 'zod'
import { glance, type SiteGlance } from '../server/glance'
import { sendReport } from '../server/jobs'
import { Period, type Note } from '../server/query'
import {
  ShareInput,
  SiteChanges,
  SiteSettings,
  type Share,
  type SiteInfo,
} from '../server/settings'
import type { SiteStatus } from '../server/site'
import type { OwnSite } from '../lib/own-visits'
import { adminOnly } from './admin-only'

const registry = () => exports.Registry.getByName('main')
export type SiteWithStatus = SiteInfo & { status: SiteStatus }

const siteId = z.object({ siteId: z.string() })

/** Every site, with who's on it now and when its last event came in. */
export const getSites = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .handler(async (): Promise<SiteWithStatus[]> => {
    const sites = await registry().list()
    return Promise.all(
      sites.map(async (site) => ({
        ...site,
        status: await exports.Site.getByName(site.id).status(),
      })),
    )
  })

/** Every site, with what it takes to leave out your own visits. */
export const getOwnSites = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .handler(async (): Promise<OwnSite[]> => {
    const sites = await registry().list()
    return Promise.all(
      sites.map(async ({ id, name, domain }) => {
        const site = exports.Site.getByName(id)
        const [{ lastEvent }, code] = await Promise.all([site.status(), site.ownerCode()])
        return { id, name, domain, isTracked: lastEvent !== null, code }
      }),
    )
  })

export type { SiteGlance }

/** Every site with its numbers over one period, next to the period before. */
export const getGlance = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .validator(z.object({ period: Period }))
  .handler(({ data: { period } }): Promise<SiteGlance[]> => glance(period))

/** Null when there is no such site. */
export const getSite = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .validator(siteId)
  .handler(({ data }): Promise<SiteInfo | null> => registry().get(data.siteId))

export const createSite = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(SiteSettings)
  .handler(({ data }): Promise<SiteInfo> => registry().create(data))

/** Changes only the settings you give. */
export const updateSite = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(siteId.extend({ changes: SiteChanges }))
  .handler(
    ({ data }): Promise<SiteInfo | null> => registry().update(data.siteId, data.changes),
  )

/** Mails the last 7 days to the site's recipients, to see what a report looks like and that it arrives. */
export const sendReportNow = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(siteId)
  .handler(async ({ data }) => {
    const site = await registry().get(data.siteId)
    if (!site || !(await sendReport(site, 'week', '7d'))) throw new Error('Nothing was sent')
  })

/** Deletes the site and all its numbers for good. */
export const deleteSite = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(siteId)
  .handler(({ data }) => registry().remove(data.siteId))

// Notes on the chart. They come along with getOverview.

export const addNote = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(siteId.extend({ date: z.iso.date(), text: z.string().trim().min(1).max(500) }))
  .handler(
    ({ data }): Promise<Note> =>
      exports.Site.getByName(data.siteId).addNote(data.date, data.text),
  )

export const deleteNote = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(siteId.extend({ id: z.int() }))
  .handler(({ data }) => exports.Site.getByName(data.siteId).deleteNote(data.id))

// Share links. A shared dashboard lives at /share/TOKEN and uses /api/share/TOKEN.

export const getShares = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .validator(siteId)
  .handler(({ data }): Promise<Share[]> => registry().shares(data.siteId))

export const createShare = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(siteId.extend(ShareInput.shape))
  .handler(
    ({ data: { siteId, ...input } }): Promise<Share | null> =>
      registry().createShare(siteId, input),
  )

export const deleteShare = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(z.object({ token: z.string() }))
  .handler(({ data }) => registry().deleteShare(data.token))
