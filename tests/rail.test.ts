import { Vector3 } from 'three'
import { expect, it } from 'vitest'
import { PlayerState, STEP, type Input } from '../src/sim/player'
import { MAX_NODES, RailRide, Trace } from '../src/sim/rail'

type Point = [number, number, number]
const go: Input = { forward: 1, right: 0, cameraYaw: 0, jump: false, interact: false, sprint: false }

function player() {
  const s = new PlayerState()
  s.riding = true
  s.velocity.z = -22
  return s
}

// Controlled geometry fixtures, recorded through the same sampling API as CREATE.
function polyline(...points: Point[]) {
  const trace = new Trace()
  const s = player()
  s.position.set(...points[0])
  trace.record(s)
  for (let i = 1; i < points.length; i++) {
    const from = s.position.clone(), to = new Vector3(...points[i])
    const steps = Math.ceil(from.distanceTo(to) * 5)
    s.velocity.subVectors(to, from).multiplyScalar(1 / (steps * STEP))
    for (let step = 1; step <= steps; step++) {
      s.tick++
      s.position.lerpVectors(from, to, step / steps)
      if (!trace.record(s)) throw Error('Invalid fixture')
    }
  }
  expect(trace.freeze()).toBe(true)
  return trace
}

it('rejects invalid, skipped and excess ticks, retains stationary Echo time and omits zero-length geometry', () => {
  const trace = new Trace(), s = player(), echo = player()
  s.tick = 40
  expect(trace.record(s)).toBe(true)
  s.tick += 2
  expect(trace.record(s)).toBe(false)
  s.tick--
  s.normal.setScalar(0)
  expect(trace.record(s)).toBe(false)
  s.normal.y = 1
  s.position.y = Infinity
  expect(trace.record(s)).toBe(false)
  s.position.y = 0
  for (; s.tick < 40 + MAX_NODES - 1; s.tick++) trace.record(s)
  expect(trace.freeze()).toBe(false)
  s.position.z = -0.2
  s.wall = -1
  expect(trace.record(s)).toBe(true)
  expect(trace.full).toBe(true)
  s.tick++
  expect(trace.record(s)).toBe(false)
  expect(trace.freeze()).toBe(true)
  expect(trace.record(s)).toBe(false)
  expect(trace.nodes.length).toBe(2)
  expect(trace.echo(trace.duration - 0.5, echo)).toBeCloseTo(0.1)
  expect(echo.position.z).toBeCloseTo(-0.1)
  expect(trace.tickAt(0.1)).toBeCloseTo(trace.duration - 0.5)
  trace.echo(trace.duration, echo)
  expect(echo.wall).toBe(-1)
})

it('parallel transports normals through a full vertical loop and bounds resampling error to 2 cm', () => {
  const s = player(), trace = new Trace()
  for (let tick = 0; tick <= 360; tick++) {
    s.tick = tick
    const angle = tick / 180 * Math.PI
    s.position.set(0, 10 * (1 - Math.cos(angle)), -10 * Math.sin(angle))
    s.velocity.set(0, 21 * Math.sin(angle), -21 * Math.cos(angle))
    expect(trace.record(s)).toBe(true)
  }
  expect(trace.freeze()).toBe(true)
  expect(trace.length).toBeCloseTo(20 * Math.PI, 2)
  const p = new Vector3()
  let maxError = 0
  for (let i = 1; i < trace.nodes.length; i++) {
    const a = trace.nodes[i - 1], b = trace.nodes[i]
    expect(a.arc).toBeLessThan(b.arc)
    expect(a.normal.dot(b.normal)).toBeGreaterThan(0.98)
    expect(b.normal.dot(b.tangent)).toBeCloseTo(0)
    expect(b.normal.length()).toBeCloseTo(1)
    for (let tick = a.tick; tick <= b.tick; tick++) {
      const t = (trace.echo(tick, s) - a.arc) / (b.arc - a.arc)
      p.lerpVectors(a.position, b.position, t)
      maxError = Math.max(maxError, p.distanceTo(s.position))
    }
  }
  expect(maxError).toBeLessThanOrEqual(0.02)
})

it('keeps the same strand through an exact self-crossing until release', () => {
  const trace = polyline([0, 0, 0], [0, 0, -40], [20, 0, -40], [20, 0, -20], [-20, 0, -20])
  const ride = new RailRide(trace), s = player()
  s.position.x = 1
  expect(ride.attach(s)).toBe(false)
  s.position.x = 0
  expect(ride.attach(s)).toBe(true)
  while (ride.arc < 23) {
    const segment = ride.segment
    ride.step(s, go)
    expect(ride.segment).toBeGreaterThanOrEqual(segment)
    expect(ride.capture(s, s.position)).toBe(false)
  }
  expect(s.position.x).toBeCloseTo(0)
  expect(s.position.z).toBeCloseTo(-ride.arc)
  expect(ride.transfers).toBe(0)
})

it('requires airborne board, approach, relative velocity, clearance and swept proximity', () => {
  const trace = polyline([0, 0, 0], [0, 0, -50])
  const ride = new RailRide(trace), s = player()
  const previous = new Vector3(0.779, 0.1, -5)
  s.position.set(0.779, -0.1, -5.15)
  s.velocity.set(0, -24, -18)
  expect(ride.capture(s, previous)).toBe(false)
  s.grounded = false
  s.riding = false
  expect(ride.capture(s, previous)).toBe(false)
  s.riding = true
  s.velocity.z = 18
  expect(ride.capture(s, previous)).toBe(false)
  s.velocity.z = -18
  s.velocity.y = -28
  expect(ride.capture(s, previous)).toBe(false)
  s.velocity.y = -24
  expect(ride.capture(s, previous, () => false)).toBe(false)
  previous.x = s.position.x = 0.79
  expect(ride.capture(s, previous)).toBe(false)
  previous.x = s.position.x = 0.779
  // Both endpoints lie outside 0.78 m. The segment enters the shell in between.
  expect(Math.hypot(s.position.x, s.position.y)).toBeGreaterThan(0.78)
  expect(ride.capture(s, previous)).toBe(true)
  expect(ride.speed).toBeCloseTo(18)
  expect(ride.arc).toBeCloseTo(5.15)
})

it('preserves tangent momentum and enforces 24 full cooldown ticks after an upright release', () => {
  const trace = polyline([0, 0, 0], [0, 0, -50])
  const ride = new RailRide(trace), s = player()
  expect(ride.attach(s)).toBe(true)
  ride.step(s, { ...go, jump: true })
  expect(s.velocity.toArray()).toEqual([0, 4, -22])
  for (let tick = 1; tick <= 25; tick++) {
    const previous = s.position.clone()
    s.velocity.y -= 24 * STEP
    s.position.addScaledVector(s.velocity, STEP)
    expect(ride.capture(s, previous)).toBe(tick === 25)
  }
  expect(ride.transfers).toBe(0)
  expect(ride.captures).toBe(1)
})

it.each([[12, false], [50, true], [99, false]] as const)(
  'inverted drop at %i m only survives within the ballistic landing window', (release, valid) => {
    const trace = polyline([0, 8, 0], [0, 8, -140], [35, 8, -140],
      [35, 0, -35], [0, 0, -35], [0, 0, -95])
    const ride = new RailRide(trace), s = player()
    trace.echo(0, s)
    expect(ride.attach(s)).toBe(true)
    let time = 0
    while (ride.arc < release) {
      ride.step(s, go, 1)
      time++
    }
    expect(ride.angle).toBeCloseTo(Math.PI)
    expect(s.normal.y).toBeCloseTo(-1)
    expect(s.position.y).toBeCloseTo(6.9)
    ride.step(s, { ...go, jump: true })
    expect(s.velocity.y).toBeCloseTo(-4)
    expect(s.velocity.z).toBeCloseTo(-22)
    for (; s.position.y > -12 && !ride.attached; time++) {
      const previous = s.position.clone()
      s.velocity.y -= 24 * STEP
      s.position.addScaledVector(s.velocity, STEP)
      ride.capture(s, previous)
    }
    expect(ride.attached).toBe(valid)
    expect(ride.transfers).toBe(Number(valid))
    if (!valid) return
    expect(ride.arc).toBeGreaterThan(trace.length - 60)
    while (!ride.ended && time < trace.duration) {
      ride.step(s, go)
      time++
    }
    expect(ride.ended).toBe(true)
    expect(time).toBeLessThan(trace.duration)
    expect(s.position.toArray()).toEqual([0, 0, -95])
  })

it('charges for climbing, brakes to a stop and follows overclock input', () => {
  const trace = polyline([0, 0, 0], [0, 10, -100])
  const ride = new RailRide(trace), s = player()
  ride.attach(s)
  const initial = ride.speed
  ride.step(s, { ...go, forward: 0 })
  expect(ride.speed).toBeLessThan(initial - 0.9 * STEP)
  for (let i = 0; i < 120; i++) ride.step(s, { ...go, forward: -1 })
  expect(ride.speed).toBe(0)
  for (let i = 0; i < 300; i++) ride.step(s, { ...go, sprint: true })
  expect(ride.speed).toBeGreaterThan(31)
  expect(s.boosting).toBe(true)
})

it('restores the index, frames, progress and orbit from bounded snapshots and rejects corruption', () => {
  const trace = polyline([0, 0, 0], [0, 0, -30], [10, 0, -30])
  const ride = new RailRide(trace), s = player()
  ride.attach(s)
  for (let i = 0; i < 36; i++) ride.step(s, go, -1)
  const copy = new Trace(), other = new RailRide(copy), peer = player()
  copy.restore(JSON.parse(JSON.stringify(trace.snapshot())))
  other.restore(JSON.parse(JSON.stringify(ride.snapshot())))
  expect(copy.hash).toEqual(trace.hash)
  expect(copy.nodes).toEqual(trace.nodes)
  expect(other.hash).toBe(ride.hash)
  ride.step(s, go, -1)
  other.step(peer, go, -1)
  expect(peer.position).toEqual(s.position)
  expect(other.hash).toBe(ride.hash)
  const invalid = copy.snapshot()
  invalid.samples[2] = 1e9
  expect(() => copy.restore(invalid)).toThrow('Invalid')
  expect(copy.hash).toBe(trace.hash)
  expect(() => other.restore({ ...other.snapshot(), arc: Infinity })).toThrow('Invalid')
  copy.truncate(5)
  expect(copy.count).toBe(5)
  expect(copy.frozen).toBe(false)
  copy.clear()
  other.reset()
  expect(copy.count).toBe(0)
  expect(copy.nodes.length).toBe(0)
  expect(other.arc).toBe(0)
  expect(other.attached).toBe(false)
})
