import { cloudflareTest } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

// Runs in workerd, with real Durable Objects. Set up by hand rather than from
// cloudflare.config.ts, so the tests have their own settings and don't build the dashboard.
export default defineConfig({
  plugins: [
    cloudflareTest({
      main: './tests/worker.ts',
      miniflare: {
        compatibilityDate: '2026-12-17',
        compatibilityFlags: ['nodejs_compat'],
        bindings: {
          ACCESS_TEAM: 'https://team.test',
          ACCESS_AUDIENCE: 'the-app',
          EMAIL_FROM: 'stats@example.com',
          FORWARD_KEY: 'the-key',
        },
        durableObjects: {
          SITE: { className: 'Site', useSQLite: true },
          REGISTRY: { className: 'Registry', useSQLite: true },
        },
      },
    }),
  ],
  test: { include: ['tests/**/*.test.ts'] },
})
