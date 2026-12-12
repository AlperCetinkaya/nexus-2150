import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: '/nexus-2150/',
  // Keep Rapier's WASM bindings in one module graph in dev and Vitest.
  test: { server: { deps: { inline: ['@dimforge/rapier3d'] } } },
  optimizeDeps: { exclude: ['@dimforge/rapier3d'] },
  build: {
    // Keep engine downloads independently cacheable across game updates.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'rapier', test: /node_modules[\\/]@dimforge/ },
            { name: 'three', test: /node_modules[\\/]three/ },
          ],
        },
      },
    },
  },
})
