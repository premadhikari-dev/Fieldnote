import { defineConfig } from 'vite'
import { resolve } from 'node:path'
export default defineConfig(({ mode }) => ({
  resolve: {
    alias: {
      '@catalog': resolve(mode === 'owner' ? 'private/catalog.json' : 'resources/demo/catalog.json'),
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    modulePreload: false,
    cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
}))
