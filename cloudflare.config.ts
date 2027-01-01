import { bindings, defineConfig, exports, triggers } from 'cf/config'

import * as entrypoint from './src/server.ts' with { type: 'cf-worker' }

/** Typed as any text, so the code must handle it being empty. */
const text = (value: string) => bindings.text(value)

export default defineConfig({
  worker: {
    name: 'analytics',
    compatibilityDate: '2026-12-17',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint,
    env: {
      // The Cloudflare Access application in front of this Worker (src/server/access.ts).
      // Neither is a secret, but without both nobody gets in.
      ACCESS_TEAM: text(''), // "https://<team>.cloudflareaccess.com"
      ACCESS_AUDIENCE: text(''), // the application's audience tag (AUD)
      // Sends reports and alerts. The domain must be set up in Cloudflare Email Sending.
      // Empty turns all email off.
      EMAIL_FROM: text(''), // "stats@example.com"
      EMAIL: bindings.sendEmail(),
    },
    exports: {
      Site: exports.durableObject({ storage: 'sqlite' }),
      Registry: exports.durableObject({ storage: 'sqlite' }),
    },
    triggers: [triggers.scheduled({ schedule: '*/5 * * * *' })],
  },
})
