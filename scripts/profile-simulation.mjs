// Run from the checkout root with node scripts/profile-simulation.mjs.
// Isolate simulation costs from rendering, network and WASM compilation.
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' })
await server.listen()
let browser
try {
  browser = await chromium.launch({ channel: 'chromium', executablePath: process.env.CHROMIUM_PATH })
  const page = await browser.newPage()
  const url = server.resolvedUrls.local[0]
  await page.route(url, route => route.fulfill({ contentType: 'text/html', body: '<title>Profile</title>' }))
  await page.goto(url)
  const report = await page.evaluate(async () => {
    const { createSimulation } = await import('./src/sim/index.ts')
    const { Physics } = await import('./src/sim/physics.ts')
    const { Trace } = await import('./src/sim/trajectory.ts')
    const { solids } = await import('./src/world/layout.ts')
    const { arenaSolids } = await import('./src/world/arena.ts')
    const now = () => performance.now()
    const summarize = a => {
      a.sort((x, y) => x - y)
      return { count: a.length, medianMs: a[a.length >> 1], p95Ms: a[Math.ceil(a.length * .95) - 1] }
    }
    // First sequential world creation, in the same order as main.ts.
    const started = now()
    const practice = await createSimulation(solids)
    const middle = now()
    const chapter = await createSimulation(arenaSolids, 'first-trace')
    const firstMs = [middle - started, now() - middle]
    practice.dispose()
    chapter.dispose()
    const worlds = {}
    for (const [key, level] of [['memory-vault', solids], ['first-trace', arenaSolids]]) {
      const query = [], init = []
      for (let i = -5; i < 31; i++) {
        const a = now()
        const physics = new Physics(level)
        const b = now()
        physics.dispose()
        const c = now()
        const sim = await createSimulation(level, key)
        if (i >= 0) {
          query.push(b - a)
          init.push(now() - c)
        }
        sim.dispose()
      }
      worlds[key] = { physics: summarize(query), simulationIncludingPhysics: summarize(init) }
    }

    const sim = await createSimulation(arenaSolids, 'first-trace')
    const { state: s } = sim
    // Count copied doubles, excluding JS array headers, spare capacity and GC.
    let bytes = 0
    const original = Trace.prototype.snapshot
    Trace.prototype.snapshot = function () {
      const snapshot = original.call(this)
      bytes += snapshot.samples.length * Float64Array.BYTES_PER_ELEMENT
      return snapshot
    }
    const retries = {}
    const input = { forward: 1, right: 0, sprint: false, jump: false, interact: false }
    function measureRetry() {
      const times = []
      for (let i = -3; i < 31; i++) {
        bytes = 0
        const start = now()
        sim.retry()
        sim.step({ ...input, cameraYaw: s.lookYaw })
        if (i >= 0) times.push(now() - start)
      }
      return { ...summarize(times), traceCopyBytesPerRetry: bytes }
    }
    try {
      let checkpointBytes = 0
      for (let i = 0; i < 25000 && !sim.story.purged && !s.failed; i++) {
        bytes = 0
        sim.step({ ...input, cameraYaw: s.lookYaw, sprint: !s.riding && s.tick > 600,
          jump: s.jumpTick < 0 && s.position.z < 363,
          interact: sim.story.tutorial === 'mount' && s.position.z < 300 })
        checkpointBytes += bytes
        if (sim.story.checkpoint === 10 && !retries.create) retries.create = measureRetry()
      }
      if (!sim.story.purged || s.failed) throw Error('Profile route did not purge')
      const snapshot = sim.snapshot().story.trace
      retries.purge = measureRetry()
      return { firstMs, worlds, checkpoints: sim.story.checkpoint, checkpointBytes,
        samples: sim.story.trace.count, snapshotBytes: snapshot.samples.length * 8,
        snapshotJSONBytes: JSON.stringify(snapshot).length, retries }
    } finally {
      Trace.prototype.snapshot = original
      sim.dispose()
    }
  })
  console.log(JSON.stringify({ chromium: browser.version(), ...report }))
} finally {
  await browser?.close()
  await server.close()
}
