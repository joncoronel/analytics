import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { DurableObject, exports } from 'cloudflare:workers'
import type { Filter } from './query'
import { SiteSettings, type Share, type ShareInput, type SiteInfo } from './settings'
import { MINUTE } from './time'

/** What the jobs remember about a site between runs (src/server/jobs.ts). */
export type JobState = {
  lastWeekly?: string
  lastMonthly?: string
  lastSpike?: number
  isQuiet?: boolean
  failures?: number
  isDown?: boolean
}

type ShareRow = {
  token: string
  site: string
  name: string
  filters: string
  password: string | null
  expires: number | null
  created: number
}

/** The sites, their settings and their share links. There is one of these, named "main". */
export class Registry extends DurableObject {
  /** Wrong passwords per share link, since a moment. In memory is enough. */
  #attempts = new Map<string, { count: number; since: number }>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS sites (
        id TEXT PRIMARY KEY,
        created INTEGER NOT NULL,
        -- SiteSettings, as JSON
        settings TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS shares (
        token TEXT PRIMARY KEY,
        site TEXT NOT NULL,
        name TEXT NOT NULL,
        filters TEXT NOT NULL,
        password TEXT,
        expires INTEGER,
        created INTEGER NOT NULL
      );
    `)
  }

  list(): SiteInfo[] {
    return this.ctx.storage.sql
      .exec<SiteRow>('SELECT id, created, settings FROM sites')
      .toArray()
      .map(toSite)
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  get(id: string): SiteInfo | null {
    const row = this.ctx.storage.sql
      .exec<SiteRow>('SELECT id, created, settings FROM sites WHERE id = ?', id)
      .toArray()
      .at(0)
    return row ? toSite(row) : null
  }

  async create(settings: SiteSettings): Promise<SiteInfo> {
    const id = randomBytes(6).toString('hex')
    await exports.Site.getByName(id).configure(settings)
    const created = Date.now()
    this.ctx.storage.sql.exec(
      'INSERT INTO sites (id, created, settings) VALUES (?, ?, ?)',
      id,
      created,
      JSON.stringify(settings),
    )
    return { id, created, ...settings }
  }

  async update(id: string, changes: Partial<SiteSettings>): Promise<SiteInfo | null> {
    const site = this.get(id)
    if (!site) return null
    const { id: _, created, ...current } = site
    const given = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined))
    const settings: SiteSettings = { ...current, ...given }
    if (settings.domain !== site.domain || settings.timeZone !== site.timeZone) {
      await exports.Site.getByName(id).configure(settings)
    }
    this.ctx.storage.sql.exec(
      'UPDATE sites SET settings = ? WHERE id = ?',
      JSON.stringify(settings),
      id,
    )
    return { id, created, ...settings }
  }

  /** Deletes the site with everything that was ever counted. */
  async remove(id: string): Promise<boolean> {
    if (!this.get(id)) return false
    await exports.Site.getByName(id).erase()
    this.ctx.storage.sql.exec('DELETE FROM shares WHERE site = ?', id)
    this.ctx.storage.sql.exec('DELETE FROM sites WHERE id = ?', id)
    this.ctx.storage.kv.delete(`jobs:${id}`)
    return true
  }

  // Share links

  shares(siteId: string): Share[] {
    return this.ctx.storage.sql
      .exec<ShareRow>('SELECT * FROM shares WHERE site = ? ORDER BY created', siteId)
      .toArray()
      .map(toShare)
  }

  createShare(siteId: string, input: ShareInput): Share | null {
    if (!this.get(siteId)) return null
    const row: ShareRow = {
      token: randomBytes(16).toString('hex'),
      site: siteId,
      name: input.name,
      filters: JSON.stringify(input.filters),
      password: input.password && hashPassword(input.password),
      expires: input.expires,
      created: Date.now(),
    }
    this.ctx.storage.sql.exec(
      `INSERT INTO shares (token, site, name, filters, password, expires, created)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ...Object.values(row),
    )
    return toShare(row)
  }

  deleteShare(token: string) {
    this.ctx.storage.sql.exec('DELETE FROM shares WHERE token = ?', token)
  }

  /** `pass` is what #unlock gave. Null when the link doesn't exist, or not anymore. */
  openShare(token: string, pass: string | null): { share: Share; isOpen: boolean } | null {
    const row = this.#share(token)
    if (!row) return null
    return {
      share: toShare(row),
      isOpen: !row.password || (!!pass && isEqual(pass, this.#pass(row))),
    }
  }

  /** A pass for a cookie, when the password is right. */
  unlockShare(token: string, password: string): { pass: string } | 'wrong' | 'wait' | null {
    const row = this.#share(token)
    if (!row) return null
    const now = Date.now()
    let attempts = this.#attempts.get(token)
    if (!attempts || attempts.since < now - 15 * MINUTE) attempts = { count: 0, since: now }
    if (attempts.count >= 10) return 'wait'
    if (row.password && !checkPassword(password, row.password)) {
      this.#attempts.set(token, { ...attempts, count: attempts.count + 1 })
      return 'wrong'
    }
    return { pass: this.#pass(row) }
  }

  #share(token: string) {
    return this.ctx.storage.sql
      .exec<ShareRow>(
        'SELECT * FROM shares WHERE token = ? AND (expires IS NULL OR expires > ?)',
        token,
        Date.now(),
      )
      .toArray()
      .at(0)
  }

  #pass(row: ShareRow) {
    let key = this.ctx.storage.kv.get<string>('share-key')
    if (!key) {
      key = randomBytes(32).toString('hex')
      this.ctx.storage.kv.put('share-key', key)
    }
    return createHmac('sha256', key).update(`${row.token}:${row.password}`).digest('hex')
  }

  // Jobs

  jobState(siteId: string): JobState {
    return this.ctx.storage.kv.get<JobState>(`jobs:${siteId}`) ?? {}
  }

  saveJobState(siteId: string, state: JobState) {
    if (this.get(siteId)) this.ctx.storage.kv.put(`jobs:${siteId}`, state)
  }
}

type SiteRow = { id: string; created: number; settings: string }

/** Read through the schema, so settings that were added later have their default. */
function toSite({ id, created, settings }: SiteRow): SiteInfo {
  return { id, created, ...SiteSettings.parse(JSON.parse(settings)) }
}

function toShare(row: ShareRow): Share {
  return {
    token: row.token,
    siteId: row.site,
    name: row.name,
    filters: JSON.parse(row.filters) as Filter[],
    hasPassword: row.password !== null,
    expires: row.expires,
    created: row.created,
  }
}

function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${scryptSync(password, salt, 32).toString('hex')}`
}
function checkPassword(password: string, stored: string) {
  const [salt = '', hash = ''] = stored.split(':')
  return isEqual(scryptSync(password, salt, 32).toString('hex'), hash)
}
function isEqual(a: string, b: string) {
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))
}
