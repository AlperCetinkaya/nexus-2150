import { defineConfig } from 'vite'

export default defineConfig({
  base: '/nexus-2150/',
  build: {
    // Includes the self-contained Rapier WASM module for static hosting.
    chunkSizeWarningLimit: 3000,
  },
})
