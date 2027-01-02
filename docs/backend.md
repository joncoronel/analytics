# What the dashboard can use

Everything a screen needs is a typed function in `src/functions/`. Call them from a route's `loader` or from a component. Their types are in `src/server/query.ts` and `src/server/settings.ts`. Import types only from there: the rest of `src/server/` runs on the server.

```tsx
import { getBreakdown, getOverview } from '@/functions/reports'
import type { QueryInput } from '@/server/query'

const query: QueryInput = {
  period: '30d',
  filters: [{ dimension: 'country', values: ['US'] }],
}
await getOverview({ data: { siteId, query, compare: 'previous' } })
await getBreakdown({ data: { siteId, query, dimension: 'page', limit: 10 } })
```

## Numbers (`src/functions/reports.ts`)

| Function | Gives |
| --- | --- |
| `getOverview` | The headline numbers, the chart's points, revenue per currency and notes. With `compare`, the same for the earlier period |
| `getBreakdown` | One list: the values of a `dimension`, most visitors first. Has `search`, `limit` and `offset`. Search finds values as they're kept and as the dashboard shows them: "DE" and "Germany" |
| `getProperties` | The properties an event was sent with, and their values |
| `getVitals` | Page speed: LCP, INP, CLS, FCP and TTFB |
| `getUptime` | Whether the site answered: its state now, the last 90 days, the share of checks answered over 7, 30 and 90 days, and the outages |
| `getLive` | Who's there now, page views in the last 30 minutes, and the newest events. Ask again every 5 to 10 seconds |

**Periods:** `30m`, `24h`, `today`, `yesterday`, `7d`, `30d`, `90d`, `month`, `last_month`, `year`, `12mo`, `all`, or `{ from, to }` with days such as `2026-12-31`. Days are those of the site's time zone. `30m` and `24h` aren't days: they end at this moment, and start on a whole minute or hour, so the last point is the one going on. They count everyone who was there, also in visits that had started before, so a visit can be in more than one point. Page views and events are only those of that time. Ask again now and then (`refreshEvery`).

**Comparing:** `compare` is `previous`, `year` or `null`. When the period ends today, the earlier totals stop at the same time of day. The earlier chart shows its days in full. When the earlier period starts before the site's first visit, there is nothing to compare with: `previous`, `previousVisitors` and `previousEvents` are `null`. When the points are months, as they are for periods over 92 days, the comparison is by whole months, so January stands next to a month and not next to parts of two.

**Chart points:** `interval` is `hour`, `day`, `week` or `month`, and is picked for you when left out. `30m` always has minutes and `24h` hours. Empty hours and days are included. `current` is the place of the point that is going on now: don't draw or compare the ones after it. It's `null` when the period is over.

**Dimensions:** `source`, `channel`, `referrer`, `medium`, `campaign`, `term`, `content`, `country`, `region`, `city`, `browser`, `os`, `device`, `entry`, `exit`, `page`, `event`, `missing_page`. Channels are AI, Search, Social, Email, Paid, Referral and Direct.

**Filters:** on every dimension except `missing_page`, and on `property` with a `key`. The `operator` is `is`, `is_not`, `contains` or `contains_not`. More values mean any of them, and more filters must all hold. A filter keeps whole visits: with `page` is `/pricing`, other lists show everything those visitors did in that visit.

Things to show well:

- An empty `value` means unknown. For `source` and `referrer` it's a direct visit.
- Countries are codes, such as `US`. Regions and cities are full, such as `Austin, Texas, US`.
- `engagedSeconds` and `scrollPercent` are `null` when nothing was measured.
- Lists of pages and events have no `sessions` or `bounceRate` (they're 0). Lists of visits have no `engagedSeconds`.
- The script sends three events by itself: `outbound` and `download`, with a `url` property, and `404`. The number of `events` in totals leaves `404` out, and the list of events has it.
- CLS has no unit. The other page speed numbers are in ms.

## Sites (`src/functions/sites.ts`)

| Function | Does |
| --- | --- |
| `getSites`, `getSite` | The sites and their settings. `getSites` adds who's there now and the last event, to show that tracking works |
| `createSite`, `updateSite`, `deleteSite` | `updateSite` changes only what you give. Deleting is for good |
| `sendReportNow` | Mails the last 7 days to the site's recipients |
| `getOwnSites` | The sites, with the code that leaves out your own visits. `OwnVisitsButton` uses it |
| `addNote`, `deleteNote` | Notes on the chart. They come with `getOverview` |
| `getShares`, `createShare`, `deleteShare` | Links to a public dashboard, with fixed filters, a password or an end date |

Settings include the time zone, `recipients`, `weeklyReport`, `monthlyReport`, `spikeAlert`, `quietAlert`, `uptimeCheck`, `uptimeAlert` and `statusPage`. See `SiteSettings`.

To add a site, a screen should show this, with the site's id:

```html
<script defer src="https://YOUR-HOST/s.js" data-site="SITE_ID"></script>
```

A site can also serve it from its own address, which blockers leave alone ([README](../README.md#at-the-sites-own-address)).

**Export:** link to `/api/sites/SITE_ID/export?period=30d`. It downloads every event as CSV.

## Status pages

With `statusPage` on, `/status/DOMAIN` is open to everyone. `GET /api/status/DOMAIN` gives `{ name, domain, uptime }`, with the same `uptime` as `getUptime`. At `status.DOMAIN` the page is at `/`, and nothing else of the app is there. Nothing else about a site belongs there.

## Shared dashboards

A page at `/share/TOKEN` is open to everyone, so the functions above refuse to work there. Use:

- `GET /api/share/TOKEN` gives `{ name, needsPassword }`
- `POST /api/share/TOKEN/unlock` with `{ password }` sets a cookie
- `POST /api/share/TOKEN/report` with `{ report: 'overview' | 'breakdown' | 'properties' | 'vitals' | 'live', … }` and the same input as the functions

Notes and the newest events are left out. Links with filters have no live view. Visitors can add 5 filters with 10 values each, and with any filter the period can be a year at most. Reports of one site's links run one at a time, and a 429 means too many are waiting.
