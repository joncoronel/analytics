import { bindings, defineConfig, exports, triggers } from 'cf/config'

import * as entrypoint from './src/server.ts' with { type: 'cf-worker' }

/** Typed as any text, so the code must handle it being empty. */
const text = (value: string) => bindings.text(value)

export default defineConfig({
  worker: {
    name: 'analytics',
    compatibilityDate: '2026-12-17',
    // The second one: without it, a site on the same domain as this Worker is asked for its
    // page in a way that skips Cloudflare, and then it can look down while it isn't.
    compatibilityFlags: ['nodejs_compat', 'global_fetch_strictly_public'],
    entrypoint,
    // The addresses of the dashboard and of status pages (README.md). Their domains must be in this
    // Cloudflare account.
    domains: ['stats.joncoronel.com'],
    env: {
      // The Cloudflare Access application in front of this Worker (src/server/access.ts).
      // Neither is a secret, but without both nobody gets in.
      ACCESS_TEAM: text('https://small-cell-4ca3.cloudflareaccess.com'),
      ACCESS_AUDIENCE: text('fe46cde963dc794276c822044f214b1f3cbd3cc98f4830d2f09fd4f3ce281d26'), // its audience tag (AUD)
      // Sends reports and alerts. The domain must be set up in Cloudflare Email Sending.
      // Empty turns all email off. Under stats., so nothing changes for the mail at joncoronel.com.
      EMAIL_FROM: text('analytics@stats.joncoronel.com'),
      EMAIL: bindings.sendEmail(),
    },
    exports: {
      Site: exports.durableObject({ storage: 'sqlite' }),
      Registry: exports.durableObject({ storage: 'sqlite' }),
    },
    triggers: [
      triggers.scheduled({ schedule: '*/5 * * * *' }),
      // Sites that track at their own address, so blockers leave it alone (README.md). Only
      // these paths come here. The rest of the site stays with whoever answers it now.
      triggers.fetch({ pattern: 'skillpeep.dev/hi_/*', zone: 'skillpeep.dev' }),
    ],
  },
})
