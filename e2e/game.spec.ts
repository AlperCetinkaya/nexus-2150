import { expect, test, type Page } from '@playwright/test'

declare global {
  interface Window {
    readonly nexusSnapshot: {
      tick: number, position: number[], phase: string, speed: number, paused: boolean,
      camera: number, yaw: number, grounded: boolean, integrity: number,
      recorded: number, hash: number, lookYaw: number, lost: boolean, elapsed: number,
      discarded: number, eligible: boolean, invalidReason: string | null,
    }
  }
}

async function load(page: Page) {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.url())
  })
  page.on('requestfailed', req => errors.push(req.url()))
  await page.addInitScript(() => {
    // Use the same persisted graphics preferences as the Settings panel.
    localStorage.setItem('nexus-2150.settings.v1', JSON.stringify({ resolution: 50, high: false }))
  })
  await page.goto('./?diagnostics')
  await expect(page.locator('#play')).toBeVisible()
  expect(errors).toEqual([])
  return errors
}

test('walk, sprint, jump, ride, brake, steer, reset, look and pause in the production game', async ({ page }, info) => {
  const errors = await load(page)
  page.setDefaultTimeout(30_000)
  const key = page.keyboard
  const snap = () => page.evaluate(() => window.nexusSnapshot)
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(page.locator('#hud')).toBeVisible()
  await key.down('w')
  await page.waitForFunction(() => window.nexusSnapshot.position[2] < -0.5)
  expect((await snap()).speed).toBeCloseTo(4.8, 1)
  await key.down('Shift')
  await page.waitForFunction(() => window.nexusSnapshot.speed > 8)
  await key.press('Space')
  await page.waitForFunction(() => window.nexusSnapshot.position[1] > 0.4)
  await key.up('w')
  await key.up('Shift')
  await page.waitForFunction(() => window.nexusSnapshot.grounded)
  await key.press('r')
  await key.press('f')
  await expect(page.locator('#mode')).toHaveText('Data Surfer')
  await key.down('w')
  await key.down('Shift')
  await page.waitForFunction(() => window.nexusSnapshot.speed > 23)
  await expect(page.locator('#mode')).toContainText('Boost')
  await page.screenshot({ path: info.outputPath('riding.png') })
  await key.up('Shift')
  await key.up('w')
  await key.down('s')
  await page.waitForFunction(() => window.nexusSnapshot.speed < 3 && window.nexusSnapshot.grounded)
  await key.down('d')
  await page.waitForFunction(() => Math.abs(window.nexusSnapshot.yaw) > 0.1 && window.nexusSnapshot.speed < 2)
  await key.up('s')
  await key.up('d')
  await page.waitForFunction(() => window.nexusSnapshot.grounded)
  await key.press('f')
  await expect(page.locator('#mode')).toHaveText('On foot')
  await key.press('r')
  await page.waitForFunction(() => window.nexusSnapshot.position[2] === 0)
  expect((await snap()).speed).toBeCloseTo(0)
  // Run off the open side of the starting pad and recover without reloading.
  await key.down('Shift')
  await key.down('d')
  await page.waitForFunction(() => window.nexusSnapshot.phase === 'failed')
  await key.up('d')
  await key.up('Shift')
  await expect(page.locator('#failure')).toBeVisible()
  expect((await snap()).position[1]).toBeLessThan(-12)
  await key.press('r')
  await expect(page.locator('#failure')).toBeHidden()
  expect((await snap()).integrity).toBe(100)
  await page.mouse.move(350, 250)
  await page.mouse.down()
  await page.mouse.move(480, 270, { steps: 3 })
  await page.mouse.up()
  await page.waitForFunction(() => Math.abs(window.nexusSnapshot.camera) > 0.05)
  await key.press('Escape')
  await expect(page.locator('#pause')).toBeVisible()
  const stopped = await snap()
  expect(stopped.paused).toBe(true)
  await key.press('w')
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByLabel('Reduced motion').check()
  await page.getByRole('button', { name: 'Back' }).click()
  expect((await snap()).tick).toBe(stopped.tick)
  await page.getByRole('button', { name: 'Resume' }).click()
  await page.waitForFunction(t => window.nexusSnapshot.tick > t, stopped.tick)
  await page.screenshot({ path: info.outputPath('resumed.png') })
  const frames = await page.evaluate(async () => {
    const durations = []
    let last = performance.now()
    for (let i = 0; i < 12; i++) {
      await new Promise(requestAnimationFrame)
      const now = performance.now()
      durations.push(now - last)
      last = now
    }
    return durations
  })
  console.log('Idle frame intervals in ms at 960x540, 0.5 pixel ratio, low:', frames.map(Math.round))
  expect(errors).toEqual([])
})

test('controls, compact layout, persisted settings and real focus loss', async ({ page, context }, info) => {
  await page.setViewportSize({ width: 640, height: 360 })
  const errors = await load(page)
  await page.getByRole('button', { name: 'Controls' }).click()
  await expect(page.locator('dialog')).toContainText('Accelerate')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByLabel('Sensitivity').press('Home')
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('nexus-2150.settings.v1')!).sensitivity)).toBe(10)
  await page.getByRole('button', { name: 'Back' }).click()
  await page.screenshot({ path: info.outputPath('compact.png') })
  await page.getByRole('button', { name: 'Start' }).click()
  await page.keyboard.down('ArrowUp')
  await page.waitForFunction(() => window.nexusSnapshot.speed > 0)
  const other = await context.newPage()
  // Playwright normally keeps all headless tabs focused, even in the background.
  const session = await context.newCDPSession(page)
  await session.send('Emulation.setFocusEmulationEnabled', { enabled: false })
  await other.bringToFront()
  await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(false)
  await expect(page.locator('#pause')).toBeVisible()
  await other.close()
  expect(errors).toEqual([])
})

test('losing mouse capture and WebGL suspends play until explicit resume', async ({ page }, info) => {
  await page.setViewportSize({ width: 720, height: 405 })
  const errors = await load(page)
  const snapshot = () => page.evaluate(() => window.nexusSnapshot)
  await page.getByRole('button', { name: 'Start' }).click()
  await page.waitForFunction(() => document.pointerLockElement?.id === 'game', null, { timeout: 15000 })
  await page.keyboard.down('w')
  await page.waitForFunction(() => window.nexusSnapshot.speed > 1)
  await page.evaluate(() => document.exitPointerLock())
  await expect(page.locator('#pause')).toBeVisible()
  const paused = await snapshot()
  expect(paused.eligible).toBe(false)
  await page.keyboard.up('w')
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByLabel('Bloom and shadows').check()
  await page.getByRole('button', { name: 'Back' }).click()
  expect(await snapshot()).toEqual(paused)
  await page.getByRole('button', { name: 'Resume' }).click()
  await page.waitForFunction(() => window.nexusSnapshot.speed === 0)
  await page.keyboard.press('f')
  await expect(page.locator('#mode')).toHaveText('Data Surfer')

  // Exercise the actual WebGL context and Three.js restore path.
  const extension = await page.evaluateHandle(() =>
    document.querySelector('canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!)
  await extension.evaluate(ext => ext.loseContext())
  await expect(page.locator('#error')).toBeVisible()
  const lost = await snapshot()
  expect(lost.lost && lost.paused).toBe(true)
  await page.setViewportSize({ width: 800, height: 450 })
  await page.keyboard.press('Escape')
  expect((await snapshot()).tick).toBe(lost.tick)
  await extension.evaluate(ext => ext.restoreContext())
  await expect(page.locator('#error')).toBeHidden()
  await expect(page.locator('#pause')).toBeVisible()
  expect(await snapshot()).toMatchObject({
    paused: true, lost: false, tick: lost.tick, recorded: lost.tick,
    hash: lost.hash, elapsed: lost.elapsed, discarded: lost.discarded,
  })
  await page.getByRole('button', { name: 'Resume' }).click()
  await page.waitForFunction(t => window.nexusSnapshot.tick > t, lost.tick)
  await expect(page.locator('#mode')).toHaveText('Data Surfer')
  await page.screenshot({ path: info.outputPath('restored.png') })

  await page.keyboard.down('w')
  await page.waitForFunction(() => window.nexusSnapshot.speed > 1)
  await page.keyboard.press('r')
  await page.keyboard.press('r')
  await page.waitForFunction(() => window.nexusSnapshot.tick > 20)
  expect(await snapshot()).toMatchObject({ phase: 'foot', speed: 0, lookYaw: 0, camera: 0, integrity: 100 })
  await page.keyboard.up('w')
  expect(errors).toEqual([])
})

test('a missing physics binary offers recovery before the menu enables play', async ({ page }) => {
  const uncaught: string[] = []
  page.on('pageerror', error => uncaught.push(error.message))
  await page.route('**/*.wasm', route => route.fulfill({ status: 404, body: 'Unavailable' }))
  await page.goto('./')
  await expect(page.locator('#error')).toBeVisible()
  await expect(page.locator('#reload')).toBeEnabled()
  await expect(page.locator('#play')).toBeHidden()
  expect(uncaught).toEqual([])
})
