import { expect, it, onTestFinished } from 'vitest'
import { version as gameVersion } from '../package.json'
import { createSimulation, SIMULATION_VERSION, TICK_RATE, type Input } from '../src/sim'
import { InputRecording } from '../src/sim/recording'
import { levelRevision } from '../src/sim/snapshot'
import { solids, type Solid } from '../src/world/layout'

const idle: Input = { forward: 0, right: 0, cameraYaw: 0, sprint: false, jump: false, interact: false }
const floor: Solid = { id: 'floor', size: [20, 1, 20], center: [0, -0.5, 0], rotation: [0, 0, 0] }

async function fixture(layout: Solid[] = [floor], levelId = 'fixture') {
  const sim = await createSimulation(layout, levelId)
  onTestFinished(() => sim.dispose())
  return sim
}

it('resets after repeated failures without replacing vectors or retaining transient state', async () => {
  const sim = await fixture([])
  const { position, velocity, normal } = sim.state
  const spawn = sim.snapshot()
  for (let run = 0; run < 6; run++) {
    sim.step({ ...idle, right: 1, interact: true, jump: true })
    for (let i = 0; i < 300; i++)
      sim.step({ ...idle, forward: 1, right: 1, sprint: true, manualLook: true, cameraYaw: 1.7 })
    expect(sim.state.phase).toBe('failed')
    expect(sim.recording.length).toBeGreaterThan(0)
    sim.paused = true
    sim.reset()
    expect(sim.paused).toBe(true)
    sim.paused = false
    expect(sim.state.position).toBe(position)
    expect(sim.state.velocity).toBe(velocity)
    expect(sim.state.normal).toBe(normal)
    expect(sim.snapshot()).toEqual(spawn)
    expect(sim.recording.length).toBe(0)
    expect(sim.recording.metadata.initialState).toEqual(spawn)
    expect(() => sim.recording.read(1)).toThrow(RangeError)
  }
})

it('resumes steering, manual look and slope velocity from a detached JSON snapshot', async () => {
  const sim = await fixture(solids, 'memory-vault')
  const replay = await fixture(solids, 'memory-vault')
  sim.step({ ...idle, interact: true })
  for (let i = 0; i < 240; i++) sim.step({ ...idle, forward: 1 })
  for (let i = 0; i < 4; i++)
    sim.step({ ...idle, forward: 1, right: 1, manualLook: true, cameraYaw: 0.3 })
  const saved = sim.snapshot()
  expect(saved.player.phase).toBe('board')
  expect(saved.player.normal[2]).toBeGreaterThan(0.18)
  expect(saved.player.manualLookTicks).toBe(TICK_RATE)
  expect(saved.motor.turnRate).toBeLessThan(0)
  sim.restore(JSON.parse(JSON.stringify(saved)))
  expect(sim.snapshot()).toEqual(saved)
  for (let i = 0; i < 160; i++)
    sim.step({ ...idle, forward: 1, cameraYaw: sim.state.lookYaw, manualLook: i === 5, jump: i === 14 })
  const recording = sim.recording
  expect(recording.metadata).toEqual({
    format: 3, gameVersion, simulationVersion: SIMULATION_VERSION, levelId: 'memory-vault',
    levelRevision: levelRevision(solids),
    tickRate: TICK_RATE, seed: null, initialState: saved, initialHash: expect.any(Number),
  })
  expect(recording.firstTick).toBe(246)
  expect(() => recording.read(saved.player.tick)).toThrow(RangeError)
  expect(recording.read(251).input.manualLook).toBe(true)
  expect(replay.verifyReplay(recording)).toEqual({ ok: true, tick: sim.state.tick })
  expect(replay.snapshot()).toEqual(sim.snapshot())
  expect(replay.state.manualLookTicks).toBe(0)
})

it('preserves the remaining ledge grace ticks', async () => {
  const sim = await fixture([{ ...floor, size: [1, 1, 1] }])
  for (let i = 0; i < 24; i++) sim.step({ ...idle, forward: 1 })
  expect(sim.state.phase).toBe('airborne')
  const saved = sim.snapshot()
  sim.step({ ...idle, jump: true })
  expect(sim.state.jumped).toBe(true)
  const hash = sim.hash()
  sim.restore(saved)
  sim.step({ ...idle, jump: true })
  expect(sim.hash()).toBe(hash)
  sim.restore(saved)
  for (let i = 0; i < 12; i++) sim.step(idle)
  sim.step({ ...idle, jump: true })
  expect(sim.state.jumped).toBe(false)
})

it('restores buffered jump eligibility until landing', async () => {
  const sim = await fixture()
  sim.step({ ...idle, jump: true })
  for (let i = 0; i < 75; i++) sim.step(idle)
  sim.step({ ...idle, jump: true })
  const saved = sim.snapshot()
  expect(saved.motor.jumpDeadline).toBeGreaterThan(saved.player.tick)
  for (let i = 0; i < 12; i++) sim.step(idle)
  const expected = sim.snapshot()
  expect(expected.player.jumpTick).toBeGreaterThan(saved.player.tick)
  sim.restore(saved)
  for (let i = 0; i < 12; i++) sim.step(idle)
  expect(sim.snapshot()).toEqual(expected)
})

it('reports the first divergent tick before the buffered input changes visible motion', async () => {
  const sim = await fixture()
  const replay = await fixture()
  const altered = new InputRecording(sim.snapshot(), sim.hash())
  for (let i = 1; i <= 8; i++) {
    sim.step({ ...idle, jump: i <= 2 })
    altered.record({ ...idle, jump: i === 1 }, sim.hash())
  }
  expect(replay.verifyReplay(altered)).toEqual({
    ok: false, tick: 2, expected: sim.recording.read(2).hash, actual: replay.hash(),
  })
  expect(replay.hash()).not.toBe(sim.recording.read(2).hash)
  expect(replay.verifyReplay(sim.recording)).toEqual({ ok: true, tick: 8 })
})

it('checksums contact, steering and look state independently', async () => {
  const sim = await fixture()
  sim.step({ ...idle, interact: true })
  const before = sim.snapshot()
  const hash = sim.hash()
  for (const change of [
    { player: { ...before.player, normal: [0, 0.8, 0.6] as [number, number, number] } },
    { player: { ...before.player, manualLookTicks: 10 } },
    { motor: { ...before.motor, turnRate: 0.2 } },
    { motor: { ...before.motor, lastGroundTick: -1 } },
  ]) {
    sim.restore({ ...before, ...change })
    expect(sim.hash()).not.toBe(hash)
  }
})

it('rejects incompatible or broken snapshots and incomplete replays', async () => {
  const sim = await fixture()
  const other = await fixture()
  sim.step(idle)
  const saved = sim.snapshot()
  expect(() => sim.restore({ ...saved, levelId: 'another' })).toThrow('Incompatible')
  expect(() => sim.restore({ ...saved, simulationVersion: 999 })).toThrow('Incompatible')
  saved.player.position[2] = NaN
  expect(() => sim.restore(saved)).toThrow('Invalid')
  expect(sim.recording.length).toBe(1)
  expect(sim.state.position.z).toBe(0)
  expect(() => sim.verifyReplay(sim.recording)).toThrow('separate')
  sim.recording.truncated = true
  expect(() => other.verifyReplay(sim.recording)).toThrow('Incomplete')
  sim.recording.metadata.gameVersion = 'other'
  expect(() => other.verifyReplay(sim.recording)).toThrow('Incompatible')
})

it('rejects changed level geometry under the same ID before restoring the player', async () => {
  const sim = await fixture()
  const changed = await fixture([{ ...floor, center: [0, -0.4, 0] }])
  sim.step(idle)
  const before = changed.snapshot()
  expect(sim.snapshot().levelRevision).not.toBe(before.levelRevision)
  expect(() => changed.restore(sim.snapshot())).toThrow('Incompatible')
  expect(() => changed.verifyReplay(sim.recording)).toThrow('Incompatible')
  expect(changed.snapshot()).toEqual(before)
})

it('rejects finite out-of-range snapshot values without partial mutation', async () => {
  const sim = await fixture()
  const before = sim.snapshot()
  for (const player of [
    { position: [1e30, 0, 0] }, { velocity: [0, 9000, 0] }, { heat: -1 }, { heat: 101 },
    { normal: [1, 0, 0] }, { wall: 2 }, { rail: 'not-a-mode' }, { impact: 1.1 },
    { tick: 2 ** 53 - 500 }, { lookYaw: Number.MAX_VALUE }, { finished: 1 },
  ]) {
    const invalid = sim.snapshot()
    Object.assign(invalid.player, player)
    expect(() => sim.restore(invalid)).toThrow('Invalid')
    expect(sim.snapshot()).toEqual(before)
  }
  const invalid = sim.snapshot()
  invalid.motor.turnRate = 1e30
  expect(() => sim.restore(invalid)).toThrow('Invalid')
  expect(sim.snapshot()).toEqual(before)
})

it('preserves heat state and hashes equipment modes independently', async () => {
  const sim = await fixture()
  const before = sim.hash()
  sim.state.heat = 73.125
  const snapshot = sim.snapshot()
  sim.reset()
  expect(sim.state.heat).toBe(0)
  sim.restore(snapshot)
  expect(sim.state.heat).toBe(73.125)
  const hashes = new Set([before, sim.hash()])
  for (const field of [
    { overheated: true }, { wall: -1 }, { wall: 1 }, { rail: 'attached' },
    { rail: 'rotating' }, { finished: true },
  ]) {
    sim.restore(snapshot)
    Object.assign(sim.state, field)
    hashes.add(sim.hash())
  }
  expect(hashes.size).toBe(8)
})

it('persists rail orbit input and bounds story input at eight minutes', async () => {
  const sim = await fixture()
  const start = { ...sim.snapshot(), levelId: 'first-trace' }
  const recording = new InputRecording(start, sim.hash())
  for (const rotate of [-1, 1, 0.35]) recording.record({ ...idle, rotate }, 0)
  expect([1, 2, 3].map(tick => recording.read(tick).input.rotate)).toEqual([-1, 1, 0.35])
  const limit = TICK_RATE * 60 * 8
  for (let i = recording.length; i < limit; i++) recording.record(idle, 0)
  expect(recording.truncated).toBe(false)
  recording.record(idle, 0)
  expect(recording.truncated).toBe(true)
  expect(recording.length).toBe(limit)
  expect(recording.read(1).input.rotate).toBe(-1)
})
