# Analytics

Web analytics on Cloudflare Workers: a TanStack Start app, with one SQLite Durable Object per site.

```bash
pnpm install
pnpm dev        # http://localhost:3000
pnpm test       # the tracking endpoint and the numbers, in the Workers runtime
pnpm typecheck
```

Keep the folder's path short. On Windows, `workerd` hangs without an error when its path is over about 260 characters.

`pnpm dev` needs a `.dev.vars` file with `ADMIN_TOKEN=` and a long random value. It opens the private API.

## Track a site

Add the site, with its domain. Events from other domains are refused; subdomains are fine.

```bash
curl -X POST http://localhost:3000/api/sites \
  -H "authorization: Bearer $ADMIN_TOKEN" \
  -d '{"name":"Shop","domain":"example.com"}'
```

Then put this on every page, with the `id` from the answer. It counts page views, also in single-page apps:

```html
<script defer src="https://YOUR-HOST/s.js" data-site="SITE_ID"></script>
```

For your own events:

```js
window.stats?.track('signup', { plan: 'pro' })
```

Numbers: `GET /api/sites/SITE_ID/stats?from=2026-12-01&to=2027-01-01`, with the same header.

## How it counts

- A visitor is a hash of the IP address, the browser's user agent and a salt that changes every day (UTC). There are no cookies, and neither input is stored. Someone who comes back another day is a new visitor.
- A session ends after 30 minutes without events.
- Query strings are dropped from pages. Campaigns come from `utm_source` (or `ref`), `utm_medium` and `utm_campaign`.
- Bots are left out by user agent.

## Where things are

- `public/s.js`: the tracking script
- `src/server.ts`: the Worker. Sends `/api/*` to the files below, and the rest to TanStack Start
- `src/server/track.ts`: checks and cleans events
- `src/server/site.ts`: one site's database, sessions and numbers
- `src/server/sites-api.ts`, `registry.ts`: the private API, and the list of sites
