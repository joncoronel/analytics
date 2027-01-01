import { bindings, defineConfig, exports } from 'cf/config'

import * as entrypoint from './src/server.ts' with { type: 'cf-worker' }

export default defineConfig({
  worker: {
    name: 'analytics',
    compatibilityDate: '2026-12-17',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint,
    env: {
      // Opens the private API (src/server/sites-api.ts). Locally it's in .dev.vars.
      ADMIN_TOKEN: bindings.secret(),
    },
    exports: {
      Site: exports.durableObject({ storage: 'sqlite' }),
      Registry: exports.durableObject({ storage: 'sqlite' }),
    },
  },
})
