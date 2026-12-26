import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const katexModule = fileURLToPath(new URL('./node_modules/katex/dist/katex.mjs', import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [{ find: /^katex$/, replacement: katexModule }],
    dedupe: ['katex'],
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: true,
    server: {
      deps: {
        inline: ['rehype-katex', 'katex'],
      },
    },
  },
})
