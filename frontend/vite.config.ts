import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const katexModule = fileURLToPath(new URL('./node_modules/katex/dist/katex.mjs', import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [{ find: /^katex$/, replacement: katexModule }],
    dedupe: ['katex'],
  },
})
