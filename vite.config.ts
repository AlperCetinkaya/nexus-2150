import { defineConfig } from 'vite'

export default defineConfig({
  base: '/nexus-2150/',
  build: {
    // Rapier's compatibility distribution embeds the WASM payload in JS.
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
