import { fileURLToPath } from 'node:url'
import { FontaineTransform } from 'fontaine'
import { defineConfig } from 'vite'
import { devtools } from '@tanstack/devtools-vite'

import { tanstackStart } from '@tanstack/react-start/plugin/vite'

import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { cloudflare } from '@cloudflare/vite-plugin'

const config = defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [
    devtools(),
    cloudflare({ viteEnvironment: { name: 'ssr' } }),
    // Makes "Allo fallback" from the font's own measures (src/fonts.css).
    FontaineTransform.vite({
      fallbacks: ['Arial'],
      resolvePath: (path) =>
        fileURLToPath(new URL(`./src/${path.replace(/^\.\//, '')}`, import.meta.url)),
    }),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
})

export default config
