import { Vector3 } from 'three'
import { expect, it, onTestFinished } from 'vitest'
import { Clock } from '../src/clock'
import { createSimulation, STEP, type Input } from '../src/sim'
import type { Solid } from '../src/world/layout'

const idle: Input = { forward: 0, right: 0, cameraYaw: 0, sprint: false, jump: false, interact: false }
const floor: Solid = { id: 'floor', size: [60, 1, 100], center: [0, -0.5, 0], rotation: [0, 0, 0] }
const wall: Solid = { id: 'wall', size: [30, 6, 0.02], center: [0, 3, -12], rotation: [0, 0, 0] }

async function fixture(solids = [floor]) {
  const sim = await createSimulation(solids)
  onTestFinished(() => sim.dispose())
  const advance = (ticks: number, keys: Partial<Input> = {}) => {
    for (let i = 0; i < ticks; i++) sim.step({ ...idle, ...keys })
  }
  return { sim, s: sim.state, advance }
}

it('accelerates, normalizes diagonals, runs and coasts to a stop in camera space', async () => {
  const { s, advance } = await fixture()
  advance(1, { forward: 1 })
  expect(s.velocity.z).toBeLessThan(0)
  expect(s.velocity.z).toBeGreaterThan(-1)
  advance(60, { forward: 1, right: 1, cameraYaw: Math.PI / 4 })
  expect(s.velocity.z).toBeCloseTo(-4.8)
  expect(s.velocity.x).toBeCloseTo(0)
  advance(60, { forward: 1, sprint: true, cameraYaw: Math.PI / 2 })
  expect(s.velocity.x).toBeCloseTo(-8.5)
  expect(s.yaw).toBeCloseTo(Math.PI / 2)
  advance(1)
  expect(s.velocity.x).toBeLessThan(-8)
  advance(40)
  expect(s.velocity.length()).toBeCloseTo(0)
  expect(s.phase).toBe('foot')
})

it('jumps once, falls with gravity, accepts air control and flushes stale input', async () => {
  const { s, advance } = await fixture()
  advance(1, { jump: true })
  expect(s.phase).toBe('airborne')
  expect(s.jumped).toBe(true)
  const vy = s.velocity.y
  advance(1, { jump: true, interact: true, right: 1 })
  expect(s.riding).toBe(false)
  expect(s.velocity.y).toBeCloseTo(vy - 24 * STEP)
  expect(s.velocity.x).toBeGreaterThan(0)
  advance(40)
  expect(s.position.y).toBeCloseTo(1.4, 1)
  expect(s.velocity.y).toBeLessThan(0)
  advance(45)
  expect(s.phase).toBe('foot')
  expect(s.position.y).toBeCloseTo(0)
  expect(s.landing).toBeGreaterThan(0)
})

it('buffers a jump just before landing', async () => {
  const { s, advance } = await fixture()
  advance(1, { jump: true })
  advance(75)
  expect(s.grounded).toBe(false)
  advance(1, { jump: true })
  expect(s.velocity.y).toBeLessThan(0)
  advance(12)
  expect(s.velocity.y).toBeGreaterThan(6)
})

it('allows one late jump near a ledge, then freezes a failed fall until reset', async () => {
  const { s, sim, advance } = await fixture([{ ...floor, size: [1, 1, 1] }])
  advance(24, { forward: 1 })
  expect(s.grounded).toBe(false)
  advance(1, { jump: true })
  expect(s.velocity.y).toBeGreaterThan(7)
  advance(240)
  expect(s.phase).toBe('failed')
  const stopped = s.tick
  advance(20, { interact: true })
  expect(s.tick).toBe(stopped)
  sim.reset()
  expect(s.position.length()).toBe(0)
  expect(s.velocity.length()).toBe(0)
  expect(s.phase).toBe('foot')
  expect(s.integrity).toBe(100)
  expect(s.tick).toBe(0)
  expect(sim.recording.length).toBe(0)
})

it('mounts, boosts, brakes and carries speed through dismount', async () => {
  const { s, advance } = await fixture()
  advance(1, { interact: true })
  expect(s.phase).toBe('board')
  advance(120, { forward: 1 })
  expect(s.velocity.z).toBeCloseTo(-12.5)
  advance(100, { forward: 1 })
  expect(s.velocity.z).toBeCloseTo(-22)
  advance(70, { forward: 1, sprint: true })
  expect(s.boosting).toBe(true)
  expect(s.velocity.z).toBeCloseTo(-32)
  advance(50, { forward: -1 })
  expect(s.boosting).toBe(false)
  expect(s.velocity.z).toBeCloseTo(-22)
  advance(1, { interact: true })
  expect(s.phase).toBe('foot')
  expect(s.velocity.z).toBeLessThan(-21)
})

it('carves into turns with lateral drift and can jump on the board', async () => {
  const { s, advance } = await fixture()
  advance(1, { interact: true })
  advance(100, { forward: 1 })
  advance(35, { forward: 1, right: 1 })
  expect(s.yaw).toBeLessThan(0)
  expect(s.velocity.x).toBeGreaterThan(0)
  expect(Math.atan2(-s.velocity.x, -s.velocity.z)).toBeGreaterThan(s.yaw)
  advance(1, { jump: true })
  expect(s.phase).toBe('airborne')
  expect(s.riding).toBe(true)
  advance(85)
  expect(s.phase).toBe('board')
  advance(120, { forward: -1 })
  expect(s.velocity.length()).toBeCloseTo(0)
})

it('sweeps the body and camera against a thin wall at speed', async () => {
  const { s, sim, advance } = await fixture([floor, wall])
  expect(sim.cameraDistance(new Vector3(0, 1, 0), new Vector3(0, 0, -1), 15)).toBeCloseTo(11.74)
  s.velocity.z = -100
  advance(16)
  expect(s.position.z).toBeGreaterThan(-11.66)
  expect(s.position.z).toBeLessThan(-11.6)
  expect(s.velocity.z).toBeCloseTo(0)
  expect(s.impact).toBeGreaterThan(0)
})

it('pauses simulation and input recording, and clears buffered movement on reset', async () => {
  const { s, sim, advance } = await fixture()
  sim.paused = true
  advance(90, { interact: true, forward: 1 })
  expect(s.tick).toBe(0)
  expect(sim.recording.length).toBe(0)
  sim.paused = false
  advance(1, { interact: true, jump: true })
  advance(1, { jump: true })
  sim.reset()
  advance(10)
  expect(s.phase).toBe('foot')
  expect(s.position.length()).toBeCloseTo(0)
})

it('reproduces the same input recording at different render rates', async () => {
  const { sim, advance } = await fixture()
  advance(1, { interact: true })
  advance(40, { forward: 1, right: 1, sprint: true })
  advance(1, { jump: true })
  advance(78, { forward: 1 })
  for (const fps of [30, 144]) {
    const { sim: playback } = await fixture()
    const clock = new Clock(STEP)
    for (let frame = 0; frame < fps; frame++) {
      clock.advance(1 / fps, false, () => {
        const tick = playback.state.tick + 1
        const { input, hash } = sim.recording.read(tick)
        playback.step(input)
        expect(playback.recording.read(tick).hash).toBe(hash)
      })
    }
    expect(playback.state.tick).toBe(120)
    expect(playback.state.position.distanceTo(sim.state.position)).toBeLessThan(1e-6)
  }
})

it('bounds input storage without changing physics or overwriting launch inputs', async () => {
  const { sim, s, advance } = await fixture()
  advance(1, { interact: true })
  advance(180 * 120)
  expect(s.tick).toBe(21_601)
  expect(sim.recording.truncated).toBe(true)
  expect(sim.recording.length).toBe(21_600)
  expect(sim.recording.read(1).input.interact).toBe(true)
  expect(() => sim.recording.read(21_601)).toThrow(RangeError)
})
