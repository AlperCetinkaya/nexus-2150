// Measure the production page using actual gzip responses, without CDN/cache effects.
import { readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { chromium } from '@playwright/test'

const root = process.argv[2] ?? 'dist'
const prefix = '/nexus-2150/'
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm' }
const files = new Map()
for (const file of readdirSync(root, { recursive: true })) {
  const type = types[extname(file)]
  if (!type) continue
  const data = readFileSync(join(root, file))
  const path = file.replaceAll('\\', '/')
  files.set(prefix + (path === 'index.html' ? '' : path), { type, body: gzipSync(data) })
}

const server = createServer((request, response) => {
  const file = files.get(request.url)
  if (!file) return response.writeHead(404).end()
  response.writeHead(200, { 'content-type': file.type, 'content-encoding': 'gzip',
    'content-length': file.body.length, 'cache-control': 'no-store' })
  response.end(file.body)
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
try {
  for (let run = 1; run <= 3; run++) {
    const browser = await chromium.launch({
      channel: 'chromium', executablePath: process.env.CHROMIUM_PATH,
      args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    })
    try {
      const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
      await page.addInitScript(() => {
        localStorage.setItem('nexus-2150.settings.v1', JSON.stringify({ high: false, resolution: 50 }))
        const observer = new MutationObserver(() => {
          const menu = document.querySelector('#menu')
          if (menu && !menu.hidden) {
            performance.mark('start-enabled')
            observer.disconnect()
          }
        })
        observer.observe(document, { attributes: true, subtree: true, attributeFilter: ['hidden'] })
      })
      await page.goto('http://127.0.0.1:' + server.address().port + prefix)
      await page.waitForSelector('#play', { state: 'visible' })
      const data = await page.evaluate(() => {
        const resources = performance.getEntriesByType('resource')
        const scripts = resources.filter(entry => /\.(js|wasm)$/.test(entry.name))
        return {
          menuMs: Math.round(performance.getEntriesByName('start-enabled')[0].startTime),
          codeEncodedBytes: scripts.reduce((sum, e) => sum + e.encodedBodySize, 0),
          codeTransferBytes: scripts.reduce((sum, e) => sum + e.transferSize, 0),
          resources: scripts.map(e => [e.name.split('/').pop(), e.encodedBodySize, e.decodedBodySize]),
        }
      })
      console.log(JSON.stringify({ run, chromium: browser.version(), ...data }))
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
}
