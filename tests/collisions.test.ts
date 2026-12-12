import { expect, it, onTestFinished } from 'vitest'
import { createSimulation, type Input } from '../src/sim'
import { solids, type Solid } from '../src/world/layout'

const idle: Input = { forward: 0, right: 0, cameraYaw: 0, jump: false, sprint: false, interact: false }
const boost = { ...idle, forward: 1, sprint: true }
const floor: Solid = { id: 'floor', center: [0, -0.5, 0], size: [40, 1, 100], rotation: [0, 0, 0] }
const wall: Solid = { id: 'wall', center: [0, 0.9, -12.01], size: [8, 1.8, 0.02], rotation: [0, 0, 0] }

async function fixture(course = [floor, wall]) {
  const sim = await createSimulation(course)
  onTestFinished(() => sim.dispose())
  return sim
}

it.each([[10, 100], [32, 68]])('uses horizontal impact speed at a wall lip at %i m/s', async (speed, integrity) => {
  const sim = await fixture()
  const s = sim.state
  // The capsule's rounded foot meets the edge just below the walkable angle.
  s.position.set(0, 1.68, -11.6)
  s.riding = true
  s.grounded = false
  s.velocity.z = -speed
  for (let i = 0; i < 12; i++) sim.step(idle)
  expect(s.velocity.z).toBeCloseTo(0)
  expect(s.position.z).toBeGreaterThan(-12)
  expect(s.integrity).toBe(integrity)
})

it('sweeps the board into a thin barrier and allows equipment changes against it', async () => {
  const sim = await fixture()
  const s = sim.state
  s.riding = true
  s.velocity.z = -32
  for (let i = 0; i < 100; i++) sim.step(boost)
  expect(s.position.z).toBeCloseTo(-11.652, 2)
  expect(s.integrity).toBe(68)
  sim.step({ ...idle, interact: true })
  expect(s.phase).toBe('foot')
  sim.step({ ...idle, interact: true })
  expect(s.phase).toBe('board')
  expect(s.position.z).toBeCloseTo(-11.652, 2)
  expect(s.integrity).toBe(68)
})

it('projects only the incoming component away from an oblique wall contact', async () => {
  const sim = await fixture()
  const s = sim.state
  s.riding = true
  s.yaw = -Math.PI / 6
  s.position.z = -11.6
  s.velocity.set(16, 0, -16 * Math.sqrt(3))
  sim.step(boost)
  expect(s.velocity.z).toBeCloseTo(0)
  expect(s.velocity.x).toBeCloseTo(16)
  expect(s.integrity).toBe(72)
})

it.each([22, 32])('stays on the launch ramp until the lip, then clears the gap at %i m/s', async speed => {
  const sim = await fixture(solids)
  const s = sim.state
  s.position.set(68, 4.4, -82)
  s.riding = true
  s.yaw = Math.PI
  const throttle = { ...boost, sprint: speed === 32 }
  s.velocity.z = speed
  for (let i = 0; i < 120 && s.grounded; i++) sim.step(throttle)
  expect(s.phase).toBe('airborne')
  expect(s.position.z).toBeCloseTo(-62, 0)
  expect(s.velocity.y).toBeCloseTo(speed * 0.25)
  for (let i = 0; i < 140 && !s.grounded; i++) sim.step(throttle)
  expect(s.phase).toBe('board')
  expect(s.position.z).toBeGreaterThan(-52)
  expect(s.position.y).toBeCloseTo(4.4)
  expect(s.velocity.z).toBeCloseTo(speed)
  expect(s.integrity).toBe(100)
})
