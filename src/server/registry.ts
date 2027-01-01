import { DurableObject, exports } from 'cloudflare:workers'

export type SiteInfo = { id: string; name: string; domain: string; created: number }

/** The list of sites. There is one of these, named "main". */
export class Registry extends DurableObject {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS sites (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        domain TEXT NOT NULL,
        created INTEGER NOT NULL
      )
    `)
  }

  list(): SiteInfo[] {
    return this.ctx.storage.sql
      .exec<SiteInfo>('SELECT id, name, domain, created FROM sites ORDER BY name')
      .toArray()
  }

  async create(name: string, domain: string): Promise<SiteInfo> {
    const id = crypto.randomUUID().replaceAll('-', '').slice(0, 12)
    await exports.Site.getByName(id).configure(domain)
    const site = { id, name, domain, created: Date.now() }
    this.ctx.storage.sql.exec(
      'INSERT INTO sites (id, name, domain, created) VALUES (?, ?, ?, ?)',
      site.id,
      site.name,
      site.domain,
      site.created,
    )
    return site
  }
}
