import { expect, it, onTestFinished } from 'vitest'
import { Physics } from '../src/sim/physics'
import { Motor, PlayerState, type Input } from '../src/sim/player'
import { Story } from '../src/sim/story'
import type { Solid } from '../src/world/layout'

const idle: Input = { forward: 0, right: 0, cameraYaw: 0, sprint: false, interact: false, jump: false }
function bank(x: number, y: number, z: number, width: number, height: number, depth: number): Solid {
  return { id: 'tower-fixture', center: [x, y, z], size: [width, height, depth], rotation: [0, 0, 0] }
}

// Isolate the locked movement path with controlled geometry. As in the arena,
// the deck disappears, but tower envelopes remain in Rapier's spatial index.
function rideFixture(solid: Solid, speed = 22) {
  const physics = new Physics([solid])
  physics.setPurged(true)
  onTestFinished(() => physics.dispose())
  const s = new PlayerState(), motor = new Motor()
  const story = new Story(s)
  s.riding = true
  s.velocity.z = -speed
  for (let i = 0; i <= 400; i++) {
    s.tick = i
    s.position.z = -i / 4
    story.trace.record(s)
  }
  story.trace.freeze()
  story.phase = 'purge'
  s.position.z = 0
  expect(story.ride.attach(s)).toBe(true)
  s.rail = 'attached'
  return { s, story, step(input = idle) {
    s.tick++
    story.step(input, motor, physics)
  } }
}

it('stops the attached rider before crossing a thin persistent obstacle at 120 m/s', () => {
  const { s, story, step } = rideFixture(bank(0, 1, -2.5, 8, 1.5, 0.02), 120)
  for (let i = 0; i < 4 && !s.failed; i++) step()
  expect(s.failed).toBe(true)
  expect(s.position.z).toBeGreaterThan(-2.16)
  expect(story.ride.arc).toBeCloseTo(-s.position.z)
  expect(s.finished).toBe(false)
})

it('tests the rotating body against a wall even when feet and rail stay clear', () => {
  const { s, story, step } = rideFixture(bank(1.65, 0, -10, 0.2, 8, 24))
  for (let i = 0; i < 60 && !s.failed; i++) step({ ...idle, rotate: 1 })
  expect(s.failed).toBe(true)
  expect(story.ride.angle).toBeGreaterThan(0)
  expect(story.ride.angle).toBeLessThan(Math.PI / 2)
  expect(s.position.x + 1.46 * s.normal.x + 0.34).toBeLessThan(1.55)
})

it('passes an adjacent tower upright and ignores a purged collider throughout an orbit', () => {
  const side = rideFixture(bank(1.65, 0, -10, 0.2, 8, 24))
  const removed = rideFixture({ ...bank(0, 0, -10, 8, 8, 1), id: 'deck' })
  for (let i = 0; i < 90; i++) {
    side.step()
    removed.step({ ...idle, rotate: 1 })
  }
  expect(side.s.failed || removed.s.failed).toBe(false)
  expect(removed.story.ride.angle).toBeCloseTo(Math.PI)
  expect(removed.s.position.z).toBeLessThan(-10)
})

it('checks a stationary gate handoff against persistent headroom before removing the deck', () => {
  const ceiling = bank(0, 1.6, 0, 2, 0.1, 2)
  for (const persistent of [true, false]) {
    const { s, story } = rideFixture(ceiling)
    const physics = new Physics([persistent ? ceiling : { ...ceiling, id: 'deck' }])
    onTestFinished(() => physics.dispose())
    story.ride.reset()
    expect(story.ride.attach(s, 0, physics.clear)).toBe(!persistent)
  }
})
