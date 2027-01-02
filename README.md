# Analytics

Web analytics on Cloudflare Workers, without cookies: a TanStack Start app, with one SQLite Durable Object per site.

```bash
pnpm install
pnpm dev        # http://localhost:3000, without sign-in
pnpm test       # in the Workers runtime
pnpm typecheck
```

Keep the folder's path short. On Windows, `workerd` hangs without an error when its path is over about 260 characters.

To see it with something in it, open http://localhost:3000/api/dev/seed while `pnpm dev` runs. It replaces your local sites with five made-up ones and 400 days of made-up visits, and takes about half a minute. It doesn't exist in a deployed app.

Building screens? [docs/backend.md](docs/backend.md) lists every function they can use, and [DESIGN.md](DESIGN.md) says how they look.

## Track a site

Put this on every page:

```html
<script defer src="https://YOUR-HOST/s.js" data-site="SITE_ID"></script>
```

It counts page views (also in single-page apps), time and scrolling on a page, clicks to other sites, downloads, missing pages and page speed. For your own events:

```js
window.stats?.track('signup', { plan: 'pro' })
window.stats?.track('purchase', { plan: 'pro' }, { amount: 29, currency: 'USD' })
```

Properties are texts, numbers, and true or false. Anything else is left out.

To leave your own visits out, open "Leave out your own visits" under the list of sites, once in every browser you use. Each button opens its site with `?stats=off.CODE`, and the site keeps the choice in its own storage. The code is only in the dashboard, so nobody else can pass on a link that stops a site from counting people. `?stats=on` works without one. Until a browser has the newest script, which can take an hour, the button doesn't work.

When your app shows a missing page without a 404 status, call `window.stats?.track('404')` there.

### At the site's own address

Some blockers stop every script from another domain. So let the script and its messages go through the site itself, under `/hi_/`. (The underscore keeps it apart from GitHub names, which are addresses on skillpeep.dev.) The script then sends to `/hi_/e` by itself:

```html
<script defer src="/hi_/a.js" data-site="SITE_ID"></script>
```

**Sites in the same Cloudflare account:** add a line to `triggers` in `cloudflare.config.ts`, such as `triggers.fetch({ pattern: 'example.com/hi_/*', zone: 'example.com' })`, and deploy before you change the tag. Cloudflare sends that path straight here, and the rest of the site stays where it is. A site that also answers at `www.` needs a second line.

**Other sites**, such as on Vercel, pass the messages on from their server:

1. Choose a long random key. Set it as the secret `FORWARD_KEY` of this Worker, and as a secret of the site. Deploys keep it. It isn't in `cloudflare.config.ts`, as only these sites need it.
2. At `/hi_/a.js`, give what `https://YOUR-HOST/s.js` gives.
3. At `/hi_/e`, send the body on to `https://YOUR-HOST/api/track?site=SITE_ID`, with the visitor's `origin` and `user-agent`, the key as `x-forward-key`, and who it is: `x-visitor-ip`, `x-visitor-country` (a code), `x-visitor-region` and `x-visitor-city` (encoded as in a URL). Give back the answer.

Cubby UI has both for Next.js: `app/hi_/e/route.ts` and a rewrite in `next.config.mjs`. Vercel gives regions as codes, so they show as "Austin, TX, US".

`/hi_/a.js` is a rule in `public/_redirects`, which works when deployed and with `pnpm preview`, but not with `pnpm dev`.

## How it counts

- A visitor is a hash of the IP address, the browser's user agent and a salt that changes at midnight. There are no cookies, and neither input is stored. The salts of the last two days are kept. Cloudflare can restore a database to any moment in the last 30 days, so older ones are gone for good after that. Someone who comes back another day is a new visitor.
- A visit ends after 30 minutes without activity. It's a bounce when it has one page view and no event.
- Query strings are dropped from pages. Campaigns come from `utm_source` (or `ref`), `utm_medium`, `utm_campaign`, `utm_term` and `utm_content`.
- Bots are left out by user agent, and events from other domains are refused. Subdomains are fine.
- Top lists keep 1,000 values per day.

Days that are over are added up once, at 3:00 (`src/server/reports.ts`), so a long period is as quick as a short one. With filters, the events themselves are read, a day at a time.

## Uptime

Every site is asked for its home page every 5 minutes, unless you turn that off in its settings. Two failures in a row are an outage: no answer within 10 seconds, or an error from 500 up. It starts to count with the first answer, so a site that isn't online yet doesn't show as down.

Turn on "Public status page" in the settings to show it to everyone at `/status/example.com`. For an address of its own, add `status.example.com` to `domains` in `cloudflare.config.ts` and deploy. The domain must be in the same Cloudflare account. Only the status page is there, so don't put the dashboard at an address that starts with `status.`. Checks run on Cloudflare, so an outage of Cloudflare itself can stop both the checks and the page.

## Deploy

1. Put the dashboard's address in `domains` in `cloudflare.config.ts`. Its domain must be in the same Cloudflare account.
2. In Cloudflare, under Zero Trust > Access controls > Applications, add a self-hosted application for that address, with a policy that allows only yourself. Under "Manage public paths", add: `/s.js`, `/api/track`, `/api/share/*`, `/share/*`, `/api/status/*`, `/status/*`, `/assets/*` and `/icon.svg`.
3. Put its team address and audience tag in `cloudflare.config.ts` (`ACCESS_TEAM`, `ACCESS_AUDIENCE`). Until then nobody gets in.
4. For emails, set up a domain in Cloudflare Email Sending, and put an address on it in `EMAIL_FROM`.
5. `pnpm run deploy`

After that first time, merging into `main` deploys: Cloudflare runs the build, the type check and the tests, and goes live only if all three pass. This is set in the dashboard (Worker `analytics` > Settings > Builds), with `pnpm build && pnpm typecheck && pnpm test` as the build command (in this order, as the build makes the types) and `npx cf deploy --prebuilt` as the deploy command. Other branches aren't built.

Scripts and agents can use the API in `src/server/api.ts` with an Access service token.

## Where things are

- `public/s.js`: the tracking script
- `src/server/route.ts`: who answers a request, and who may ask
- `src/server/track.ts`: checks and cleans events. `visitor.ts` tells who sent them
- `src/server/site.ts`: one site's database. `reports.ts` adds it up
- `src/server/registry.ts`: the sites, their settings and share links
- `src/server/jobs.ts`: summaries, reports and alerts, every 5 minutes
- `src/functions/`: what the dashboard calls
- `src/routes/`, `src/components/`: the dashboard. `site-overview.tsx` is shared by your sites and shared links
- `src/theme.css`: this app's look, on top of Cubby UI's theme in `styles.css`
