import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  timeout: 240_000,
  expect: { timeout: 35_000 },
  workers: 1,
  use: {
    // Full headless Chromium supports real background tabs for the blur test.
    channel: 'chromium',
    baseURL: 'http://127.0.0.1:4180/nexus-2150/',
    viewport: { width: 960, height: 540 },
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH || undefined,
      args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    },
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4180 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:4180/nexus-2150/',
  },
})
