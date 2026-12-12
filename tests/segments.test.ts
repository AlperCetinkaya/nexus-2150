import { Vector3 } from 'three'
import { expect, it } from 'vitest'
import { PlayerState, TICK_RATE } from '../src/sim/player'
import { RailRide, Trace } from '../src/sim/rail'

// Horizontal rails along -Z isolate finite sweep distance from the velocity and
// clearance tests. Use a single chord, so neighbors cannot hide a missed catch.
function link(length: number) {
  const trace = new Trace(), s = new PlayerState()
  s.riding = true
  s.velocity.z = -length * TICK_RATE
  expect(trace.record(s)).toBe(true)
  s.tick++
  s.position.z = -length
  expect(trace.record(s)).toBe(true)
  expect(trace.freeze()).toBe(true)
  return new RailRide(trace)
}

function capture(ride: RailRide, from: Vector3, to: Vector3) {
  const s = new PlayerState()
  s.riding = true
  s.grounded = false
  s.position.copy(to)
  s.velocity.subVectors(to, from).multiplyScalar(TICK_RATE)
  return ride.capture(s, from)
}

it('detects a nearly parallel sweep that approaches through the 0.78 m boundary', () => {
  const ride = link(0.5)
  expect(capture(ride, new Vector3(0.780005, 0, -0.10), new Vector3(0.779995, 0, -0.35))).toBe(true)
  expect(ride.arc).toBeCloseTo(0.35)
})

it('accepts a 120 m/s tick whose squared displacement rounds just above one metre squared', () => {
  const ride = link(1), s = new PlayerState()
  s.riding = true
  s.grounded = false
  const from = new Vector3(0, 0, 0.07)
  s.velocity.set(2, 0, -Math.sqrt(120 ** 2 - 2 ** 2))
  s.position.copy(from).addScaledVector(s.velocity, 1 / TICK_RATE)
  expect(s.velocity.length()).toBeLessThanOrEqual(120)
  expect(s.position.distanceToSquared(from)).toBeGreaterThan(1)
  expect(ride.capture(s, from)).toBe(true)
})

// Independent convex search over the flight interval. For a -Z rail the
// distance at any instant is the distance to the axis plus endpoint overrun.
function reference(length: number, from: Vector3, to: Vector3) {
  const p = new Vector3()
  function distance(t: number) {
    p.lerpVectors(from, to, t)
    return Math.hypot(p.x, p.y, Math.max(0, p.z, -length - p.z))
  }
  let lo = 0, hi = 1
  for (let i = 0; i < 64; i++) {
    const a = (2 * lo + hi) / 3, b = (lo + 2 * hi) / 3
    if (distance(a) < distance(b)) hi = b
    else lo = a
  }
  return distance((lo + hi) / 2) <= 0.78 && distance(1) <= 0.9
}

it('agrees with finite-distance search across endpoints, parallel overlap and fast sweeps', () => {
  const ride = link(0.5)
  // Every velocity satisfies the forward, approach, transverse and speed limits.
  for (const z of [0.62, 0.24, 0.04, -0.07, -0.29, -0.49, -0.55, -0.68]) {
    for (const x of [0, 0.709, 0.779, 0.781, 0.82]) {
      for (const [dx, dy, dz] of [
        [0, 0, -0.25], [0, -0.2, -0.96], [-0.16, -0.1, -0.32], [0.1, 0, -0.16],
      ]) {
        const from = new Vector3(x, -dy / 2, z)
        const to = from.clone().add(new Vector3(dx, dy, dz))
        ride.reset()
        expect(capture(ride, from, to)).toBe(reference(0.5, from, to))
      }
    }
  }
})
