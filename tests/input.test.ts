import { expect, it } from 'vitest'
import { Clock } from '../src/clock'
import { TickInput } from '../src/input'
import { createSimulation, STEP } from '../src/sim'

// Feed events only when their timestamps have passed. A single frame can see
// multiple changes including complete press/release pairs and mouse motion.
async function run(fps: number) {
  const sim = await createSimulation([
    { id: 'floor', center: [0, -0.5, 0], size: [300, 1, 300], rotation: [0, 0, 0] },
  ])
  const clock = new Clock(STEP)
  const input = new TickInput(() => clock.invalidate('input-overflow'))
  const events = [
    { ms: 1, code: 'KeyW', down: true },
    { ms: 42, code: 'KeyF', down: true },
    { ms: 46, code: 'KeyF', down: false },
    { ms: 400, code: 'KeyD', down: true },
    { ms: 415, yaw: -0.1 },
    { ms: 455, yaw: 0.21 },
    { ms: 1054, code: 'KeyD', down: false },
    { ms: 1602, code: 'KeyF', down: true },
    { ms: 1614, code: 'KeyF', down: false },
    { ms: 1733, yaw: 0.35 },
    { ms: 1762, code: 'Space', down: true },
    { ms: 1767, code: 'Space', down: false },
    { ms: 2100, code: 'KeyW', down: false },
  ] as const
  let i = 0
  const hashes: number[] = []
  clock.resume(0)
  for (let frame = 1; frame <= fps * 3; frame++) {
    const ms = frame * 1000 / fps
    while (i < events.length && events[i].ms <= ms) input.push(events[i++])
    clock.advanceTo(ms, t => {
      sim.step(input.sample(sim.state.lookYaw, clock.deadlineMs(t)))
      hashes.push(sim.hash())
    })
  }
  expect(sim.recording.read(5).input.interact).toBe(false)
  expect(sim.recording.read(6).input.interact).toBe(true)
  expect(sim.recording.read(193).input.cameraYaw).toBeLessThan(-0.5)
  expect(sim.state.jumpTick).toBe(212)
  expect(sim.state.phase).toBe('foot')
  expect(clock.eligible).toBe(true)
  const snapshot = sim.snapshot()
  sim.dispose()
  return { hashes, snapshot }
}

it('produces identical tick checksums through turns, free look, dismount and jump across render rates', async () => {
  const reference = await run(120)
  for (const fps of [8, 30, 60, 75, 144, 240]) expect(await run(fps)).toEqual(reference)
})

it('clears held inputs, buffered presses, mouse changes and reusable sample data', () => {
  const input = new TickInput(() => {})
  input.push({ ms: 0, code: 'KeyW', down: true })
  input.push({ ms: 4, code: 'Space', down: true })
  input.push({ ms: 6, code: 'KeyF', down: true })
  input.push({ ms: 8, yaw: 1 })
  const frame = input.sample(0, 5)
  expect(frame.forward).toBe(1)
  expect(frame.jump).toBe(true)
  input.clear()
  expect(frame.jump).toBe(false)
  expect(input.sample(0, 9)).toEqual({
    forward: 0, right: 0, rotate: 0, sprint: false, jump: false, interact: false, cameraYaw: 0, manualLook: false,
  })
})

it('orders queued changes by time, preserves ties and rejects stale held-key events', () => {
  const input = new TickInput(() => {})
  input.push({ ms: 50, code: 'KeyQ', down: false })
  input.push({ ms: 14, code: 'KeyQ', down: true })
  input.push({ ms: 16, code: 'KeyE', down: true })
  input.push({ ms: 16, code: 'KeyE', down: false })
  input.push({ ms: 7, yaw: 0.2 })
  expect(input.sample(0, 8).cameraYaw).toBe(0.2)
  expect(input.sample(0, 17).rotate).toBe(-1)
  expect(input.sample(0, 50).rotate).toBe(0)
  input.push({ ms: 28, code: 'KeyQ', down: true })
  input.push({ ms: 52, code: 'KeyE', down: true })
  expect(input.sample(0, 58).rotate).toBe(1)
  input.clear()
  expect(input.sample(0, 59).rotate).toBe(0)
})

it('bounds pending events and invalidates timing if input had to be dropped', () => {
  const clock = new Clock(STEP)
  const input = new TickInput(() => clock.invalidate('input-overflow'))
  for (let i = 0; i < 1025; i++) input.push({ ms: i, yaw: 1 })
  expect(clock.invalidReason).toBe('input-overflow')
  expect(input.sample(0, 1100).cameraYaw).toBe(1)
})
