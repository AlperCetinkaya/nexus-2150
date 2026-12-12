import { Vector3 } from 'three'
import { expect, it } from 'vitest'
import { PlayerState } from '../src/sim/player'
import { Trace } from '../src/sim/trajectory'

function path(...points: number[][]) {
  const state = new PlayerState()
  const trace = new Trace()
  for (const [x, z = 0] of points) {
    state.position.set(x, 0, z)
    expect(trace.record(state)).toBe(true)
    state.tick++
  }
  return trace
}

function checkSegments(trace: Trace) {
  const nodes = trace.nodes
  expect(nodes.at(-1)!.arc).toBe(trace.length)
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1], b = nodes[i]
    const span = b.arc - a.arc
    expect(span).toBeGreaterThan(0)
    expect(b.position.distanceTo(a.position)).toBeGreaterThanOrEqual(0.99 * span)
    expect(b.normal.length()).toBeCloseTo(1)
    expect(b.tangent.length()).toBeCloseTo(1)
    expect(b.tangent.dot(b.normal)).toBeCloseTo(0)
  }
}

it('keeps the last excursion of a trace returning to a previously emitted endpoint', () => {
  const trace = path([0], [0.5], [0.51], [0.5])
  expect(trace.freeze()).toBe(true)
  expect(trace.length).toBeCloseTo(0.52)
  checkSegments(trace)
})

it('retains small closed loops inside the absolute interpolation budget', () => {
  const trace = path([0], [0.01], [0.01, 0.01], [0, 0.01], [0])
  expect(trace.freeze()).toBe(true)
  expect(trace.nodes.at(-1)!.position).toEqual(new Vector3())
  expect(trace.length).toBeCloseTo(0.04)
  checkSegments(trace)
})

it('preserves sharp reversals and stops without losing their Echo time', () => {
  const trace = path([0], [0.008], [0.008], [0.008], [0.003], [0.004])
  expect(trace.freeze()).toBe(true)
  const pose = new PlayerState()
  expect(trace.echo(3, pose)).toBe(0.008)
  expect(pose.position.x).toBe(0.008)
  expect(trace.tickAt(0.008)).toBe(1)
  expect(trace.duration).toBe(5)
  checkSegments(trace)
})

it('keeps the endpoint arc consistent after a sub-micrometre tail', () => {
  const trace = path([0], [0.5], [0.5000004], [0.5000004])
  expect(trace.freeze()).toBe(true)
  checkSegments(trace)
})

it('suppresses contact jitter without erasing gradual progress or changing the Echo', () => {
  const trace = path([0], [4e-7], [0], [-4e-7], [0])
  expect(trace.length).toBe(0)
  expect(trace.freeze()).toBe(false)
  const pose = new PlayerState()
  trace.echo(3, pose)
  expect(pose.position.x).toBe(-4e-7)

  const drift = path([0], [4e-7], [8e-7], [1.2e-6], [1.6e-6], [2e-6], [2.4e-6])
  expect(drift.freeze()).toBe(true)
  expect(drift.length).toBeCloseTo(2.4e-6, 12)
  checkSegments(drift)

  const copy = new Trace()
  copy.restore(JSON.parse(JSON.stringify(drift.snapshot())))
  expect(copy.nodes).toEqual(drift.nodes)
  expect(copy.hash).toBe(drift.hash)
  const invalid = trace.snapshot()
  invalid.frozen = true
  expect(() => copy.restore(invalid)).toThrow('Invalid frozen trace')
  expect(copy.hash).toBe(drift.hash)
})

it('rebuilds the same arc index after truncation, repeated loops and a long stop', () => {
  const trace = path([0], [0.01], [0.02], ...Array.from({ length: 30 }, () => [0.02]), [0], [0.01], [0])
  const count = trace.count
  expect(trace.freeze()).toBe(true)
  checkSegments(trace)
  const original = trace.nodes.slice()
  const hash = trace.hash
  trace.truncate(count)
  expect(trace.freeze()).toBe(true)
  expect(trace.nodes).toEqual(original)
  expect(trace.hash).toBe(hash)
  expect(trace.nodes.length).toBeLessThanOrEqual(count)
})

it('rewinds pending chords and grid bins repeatedly without mutating detached snapshots', () => {
  const trace = path([0], [0.5], [0.65])
  const mark = trace.bookmark(), before = trace.snapshot(), hash = trace.hash
  const state = new PlayerState()
  for (const sign of [1, -1, 1]) {
    for (let i = 1; i <= 18; i++) {
      state.position.set(0.65, 0, sign * i / 2)
      state.tick = trace.count
      expect(trace.record(state)).toBe(true)
    }
    expect(trace.freeze()).toBe(true)
    checkSegments(trace)
    const reference = new Trace()
    reference.restore(trace.snapshot())
    expect(trace.nodes).toEqual(reference.nodes)
    expect(trace.hash).toBe(reference.hash)
    const branch = trace.snapshot()
    mark()
    expect(trace.snapshot()).toEqual(before)
    expect(trace.hash).toBe(hash)
    expect(trace.cell(0, 0, 0)).toEqual([0])
    for (const z of [-3, -2, -1, 1, 2]) expect(trace.cell(0, 0, z)).toBeUndefined()
    expect(branch).toEqual(reference.snapshot())
  }
})

it('accepts a rounded one-metre stride at world coordinates while rejecting true overspeed', () => {
  const s = new PlayerState(), trace = new Trace()
  s.position.z = 400
  s.velocity.set(1, 0, -Math.sqrt(120 ** 2 - 1))
  expect(trace.record(s)).toBe(true)
  s.tick++
  s.position.addScaledVector(s.velocity, 1 / 120)
  expect(trace.record(s)).toBe(true)
  s.tick++
  s.position.z -= 1.00001
  expect(trace.record(s)).toBe(false)
  expect(trace.freeze()).toBe(true)
  checkSegments(trace)
})
