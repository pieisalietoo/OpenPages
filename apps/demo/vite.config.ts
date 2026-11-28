import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

const root = path.dirname(fileURLToPath(import.meta.url))
const openPagesSrc = path.resolve(root, '../../packages/open-pages/src')

export default defineConfig(({ mode }) => ({
  // GitHub Pages serves the demo under /OpenPages/ (pnpm build:pages).
  base: mode === 'pages' ? '/OpenPages/' : '/',
  plugins: [vue(), tailwindcss()],
  resolve: {
    // Local DX: demo uses package sources (HMR), not dist.
    // Alias the package root (src/), not index.ts.
    alias: {
      '@openpages/vue': openPagesSrc,
    },
    dedupe: ['vue'],
  },
  server: {
    port: 5180,
    fs: {
      allow: [openPagesSrc, path.resolve(root, '../..')],
    },
  },
  optimizeDeps: {
    exclude: ['@openpages/vue'],
  },
}))
