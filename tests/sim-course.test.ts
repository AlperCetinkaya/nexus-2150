import { expect, it, onTestFinished } from 'vitest'
import { createSimulation, type Input } from '../src/sim'
import { solids } from '../src/world/layout'

const cruise: Input = { forward: 1, right: 0, cameraYaw: 0, interact: false, sprint: false, jump: false }

async function course() {
  const sim = await createSimulation(solids)
  onTestFinished(() => sim.dispose())
  return sim
}

it('rides a complete lap from spawn with throttle and right taps, including the launch gap', async () => {
  const sim = await course()
  const s = sim.state
  // Each bend gets twenty alternating 11- and 12-tick steering taps.
  const turn = (i: number) => i >= 0 && i < 540 && i % 27 < 11 + (Math.floor(i / 27) % 2)
  for (let tick = 0; tick < 2472; tick++) {
    sim.step({ ...cruise, interact: !tick, right: turn(tick - 645) || turn(tick - 1826) ? 1 : 0 })
    if (tick === 240) expect(s.normal.z).toBeGreaterThan(0.18)
    if (tick === 600) expect(s.position.y).toBeCloseTo(4.4)
    if (tick === 1440) {
      expect(s.phase).toBe('airborne')
      expect(s.position.y).toBeGreaterThan(7.4)
      expect(s.position.z).toBeGreaterThan(-62)
      expect(s.position.z).toBeLessThan(-52)
    }
    if (tick === 1530) {
      expect(s.grounded).toBe(true)
      expect(s.position.y).toBeCloseTo(4.4)
    }
  }
  expect(s.integrity).toBe(100)
  expect(s.phase).toBe('board')
  expect(s.position.length()).toBeLessThan(2)
})

it('hits the outside wall when the rider misses the first turn at boost speed', async () => {
  const sim = await course()
  for (let tick = 0; tick < 600 && !sim.state.impact; tick++) {
    sim.step({ ...cruise, interact: !tick, sprint: true })
  }
  const { integrity, velocity, position, impact } = sim.state
  expect(impact).toBeGreaterThan(0.8)
  expect(position.z).toBeCloseTo(-126, 0)
  expect(integrity).toBeLessThan(100)
  expect(velocity.x).toBeGreaterThan(10)
  expect(velocity.z).toBeGreaterThan(-25)
})

it('allows a runner to take the narrow bypass while a miss falls into the vault', async () => {
  const sim = await course()
  for (const x of [61, 65]) {
    sim.reset()
    sim.state.position.set(x, 4.4, -86)
    for (let i = 0; i < 600; i++) sim.step({ ...cruise, sprint: true, cameraYaw: Math.PI })
    if (x === 61) {
      expect(sim.state.position.z).toBeGreaterThan(-52)
      expect(sim.state.position.y).toBeCloseTo(4.4)
      expect(sim.state.phase).toBe('foot')
    } else {
      expect(sim.state.position.y).toBeLessThan(-12)
      expect(sim.state.phase).toBe('failed')
    }
  }
})

it('sprints and jumps from spawn across all five western platforms to the main bus', async () => {
  const sim = await course()
  const jumps = [215, 353, 494, 635, 776, 895]
  const landings: number[] = []
  let cameraYaw = Math.atan2(1.9, 1)
  for (let tick = 0; tick < 980; tick++) {
    if (tick === 287) cameraYaw = 0
    if (tick === 450) cameraYaw = -Math.PI / 24
    if (tick === 630) cameraYaw = -Math.PI / 16
    if (tick === 850) cameraYaw = -Math.PI / 2
    const before = sim.state.grounded
    sim.step({ ...cruise, sprint: true, cameraYaw, jump: jumps.includes(tick) })
    if (!before && sim.state.grounded) landings.push(Math.round(sim.state.position.y * 10) / 10)
  }
  expect(landings).toEqual([0.7, 1.4, 2.1, 2.9, 3.7, 4.4])
  expect(sim.state.phase).toBe('foot')
})

it('does not convert grazing the top edge of the outer wall into a second jump', async () => {
  const sim = await course()
  let peak = 0
  for (let tick = 0; tick < 640; tick++) {
    sim.step({ ...cruise, sprint: true, interact: !tick, jump: tick === 545 })
    peak = Math.max(peak, sim.state.position.y)
  }
  expect(peak).toBeLessThan(6)
  expect(sim.state.position.z).toBeLessThan(-140)
  expect(sim.state.velocity.y).toBeLessThan(0)
})
