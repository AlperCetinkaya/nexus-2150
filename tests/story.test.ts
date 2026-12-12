import { Vector3 } from 'three'
import { expect, it, onTestFinished } from 'vitest'
import { arenaSolids } from '../src/world/arena'
import { createSimulation, PlayerState, type Simulation, type Input } from '../src/sim'
import { MAX_NODES } from '../src/sim/trajectory'

const cruise: Input = { forward: 1, right: 0, cameraYaw: 0, sprint: false, jump: false, interact: false }
async function game() {
  const sim = await createSimulation(arenaSolids, 'first-trace')
  onTestFinished(() => sim.dispose())
  return sim
}

// Every helper here sends normalized controls. No checkpoint or transform writes.
function boot(sim: Simulation, turbo = false) {
  const s = sim.state, story = sim.story!
  const lessons = new Set<string>()
  for (let i = 0; i < 7000 && !s.failed && story.phase === 'boot'; i++) {
    lessons.add(story.tutorial)
    sim.step({ ...cruise, cameraYaw: s.lookYaw,
      jump: s.jumpTick < 0 && s.position.z < 363,
      sprint: turbo || (!s.riding && s.tick > 600),
      interact: story.tutorial === 'mount' && s.position.z < 300 })
  }
  expect([...lessons]).toEqual(['wake', 'run', 'jump', 'mount', 'drive'])
  expect(story.phase).toBe('create')
}

function create(sim: Simulation, variant: 'center' | 'wall' | 'launch' | 'boost' = 'center') {
  const story = sim.story!, s = sim.state
  let steerTick = 0
  const dir = variant === 'wall' ? -1 : variant === 'launch' ? 1 : 0
  const position = new Vector3(0, 10, -30), down = new Vector3(0, -1, 0)
  let before = 0
  for (let i = 0; i < 15000 && story.phase === 'create' && !s.failed; i++) {
    const { x, z } = s.position
    let right = 0
    if (dir && story.checkpoint === 4 && z < (dir < 0 ? -112 : -78)) {
      steerTick ||= s.tick
      if (s.tick - steerTick < (dir < 0 ? 188 : 254)) right = dir
    }
    const jump = variant !== 'center' && x > 103 && z > -56 && z < -55.7 && s.grounded
    before = s.velocity.length()
    if (story.checkpoint === 10 && z > 0 && z < 0.3 && x < 1)
      expect(sim.cameraDistance(position, down, 10)).toBeLessThan(2)
    sim.step({ ...cruise, cameraYaw: s.lookYaw, right, jump, sprint: variant === 'boost' })
  }
  expect(story.phase, story.failure).toBe('purge')
  expect(story.ride.attached).toBe(true)
  expect(story.echoTick).toBe(0)
  expect(s.velocity.length()).toBeCloseTo(before, 0)
  expect(sim.cameraDistance(position, down, 10)).toBe(10)
}

function escape(sim: Simulation, release = Infinity, evade = false) {
  const s = sim.state, t = sim.story!
  let released = false
  for (let i = 0; i < 12000 && !s.finished && !s.failed; i++) {
    const jump = !released && t.ride.arc >= release
    if (jump) released = true
    const drop = release < Infinity && !released
    const scan = evade && s.position.x > 61 && s.position.x < 67 && s.position.z > 2 && s.position.z < 46
    sim.step({ ...cruise, cameraYaw: s.lookYaw, rotate: drop || scan ? 1 : 0, jump })
  }
}

it('completes a real route, freezes support and Echo on the same tick and replays all inputs', async () => {
  const sim = await game(), replay = await game()
  const probe = () => sim.cameraDistance(new Vector3(0, 10, -30), new Vector3(0, -1, 0), 10)
  expect(probe()).toBeLessThan(2)
  boot(sim)
  const start = sim.state.tick
  create(sim)
  const t = sim.story!
  const echo = new PlayerState()
  expect(t.trace.duration).toBe(sim.state.tick - start)
  for (let i = 0; i < 242; i++) sim.step(cruise)
  expect(t.phase).toBe('survive')
  expect(t.echoTick).toBe(242)
  t.trace.echo(t.echoTick, echo)
  expect(echo.position.z).toBeCloseTo(-26.7, 0)
  sim.paused = true
  const hash = sim.hash()
  sim.step(cruise)
  expect(sim.hash()).toBe(hash)
  expect(t.echoTick).toBe(242)
  sim.paused = false
  escape(sim)
  expect(sim.state.finished).toBe(true)
  expect(sim.state.integrity).toBe(50)
  expect(t.ride.transfers).toBe(0)
  expect(t.trace.length).toBeGreaterThan(1100)
  expect(replay.verifyReplay(sim.recording)).toEqual({ ok: true, tick: sim.state.tick })
  expect(replay.state.position).toEqual(sim.state.position)
  expect(replay.story!.trace.hash).toBe(t.trace.hash)
  sim.reset()
  expect(probe()).toBeLessThan(2)
  expect(sim.story!.trace.count).toBe(0)
  expect(sim.state.position.toArray()).toEqual([0, 8, 480])
}, 30000)

it('lets the player write and grind distinct wall and launch trajectories', async () => {
  const wall = await game(), launch = await game()
  for (const sim of [wall, launch]) boot(sim)
  create(wall, 'wall')
  create(launch, 'launch')
  const a = wall.story!, b = launch.story!
  expect(a.trace.nodes.some(n => n.position.x < -8 && n.normal.x > 0.9)).toBe(true)
  expect(b.trace.nodes.some(n => n.position.x > 5 && n.position.z < -108 && n.position.y > 10)).toBe(true)
  expect(a.trace.length - b.trace.length).toBeGreaterThan(1)
  expect(a.trace.hash).not.toBe(b.trace.hash)
  for (const sim of [wall, launch]) {
    escape(sim, Infinity, true)
    expect(sim.state.finished).toBe(true)
    expect(sim.state.integrity).toBe(100)
  }
  expect(a.echoTick).not.toBe(b.echoTick)
}, 30000)

it('drops too early and too late, then beats the Memory Echo via a real transfer after retries', async () => {
  const sim = await game()
  boot(sim)
  create(sim)
  const t = sim.story!
  const saved = sim.snapshot()
  const frozen = t.trace.hash
  for (const arc of [12, 99]) {
    escape(sim, arc)
    expect(sim.state.failed).toBe(true)
    expect(sim.state.position.y).toBeLessThan(-12)
    expect(sim.story!.ride.transfers).toBe(0)
    sim.retry()
    expect(sim.story!.trace.hash).toBe(frozen)
    expect(sim.state.phase).toBe('attached')
    expect(sim.story!.echoTick).toBe(0)
    expect(sim.state.tick).toBe(saved.player.tick)
  }
  escape(sim, 50, true)
  expect(sim.story!.retries).toBe(2)
  expect(sim.story!.ride.transfers).toBe(1)
  expect(sim.story!.delta).toBeGreaterThan(20)
  expect(sim.state.finished).toBe(true)
  const copy = await game()
  expect(copy.verifyReplay(sim.recording)).toEqual({ ok: true, tick: sim.state.tick })
  expect(copy.hash()).toBe(sim.hash())
}, 30000)

it('protects live progress from damaged metadata and malformed trace, clock and orbit snapshots', async () => {
  const sim = await game()
  boot(sim)
  const before = sim.hash()
  for (const field of [{ lane: 500 }, { checkpoint: 90 }, { echoTick: 2 }, { phase: 'finished' }]) {
    const data = sim.snapshot()
    Object.assign(data.story!, field)
    expect(() => sim.restore(data)).toThrow()
  }
  const invalid = sim.snapshot()
  invalid.story!.trace.samples[2] = NaN
  expect(() => sim.restore(invalid)).toThrow()
  const ride = sim.snapshot()
  ride.story!.ride.orbit = 400
  expect(() => sim.restore(ride)).toThrow()
  expect(sim.hash()).toBe(before)
  expect(sim.recording.length).toBe(sim.state.tick)
}, 15000)

it('fails explicitly at trace capacity and reboots from the write gate', async () => {
  const sim = await game()
  boot(sim)
  for (let i = 0; i < MAX_NODES + 2; i++) sim.step({ ...cruise, forward: -1 })
  expect(sim.state.failed).toBe(true)
  expect(sim.story!.failure).toContain('capacity')
  sim.retry()
  expect(sim.story!.trace.count).toBe(1)
  expect(sim.story!.checkpoint).toBe(4)
  expect(sim.state.failed).toBe(false)
}, 30000)

it('locks overclock at capacity, recovers in coolant and holds still when the rail brake is applied', async () => {
  const sim = await game()
  boot(sim, true)
  let locked = false, vented = false
  for (let i = 0; i < 6000 && sim.story!.phase === 'create'; i++) {
    const before = sim.state.heat
    sim.step({ ...cruise, sprint: true })
    if (sim.state.overheated && !sim.state.boosting) locked = true
    if (sim.story!.cooling && before - sim.state.heat > 0.4) vented = true
  }
  expect(locked && vented).toBe(true)
  expect(sim.story!.purged).toBe(true)
  for (let i = 0; i < 300; i++) sim.step({ ...cruise, forward: -1 })
  expect(sim.state.velocity.length()).toBe(0)
  const arc = sim.story!.ride.arc
  for (let i = 0; i < 60; i++) sim.step({ ...cruise, forward: 0 })
  expect(sim.story!.ride.arc).toBe(arc)
  expect(sim.state.finished).toBe(false)
}, 20000)

it('retries a partial CREATE trace twice and replays the new branch through Escape', async () => {
  const sim = await game()
  boot(sim)
  const story = sim.story!
  while (story.checkpoint < 5 && sim.state.tick < 12000 && !sim.state.failed)
    sim.step({ ...cruise, cameraYaw: sim.state.lookYaw })
  expect(story.checkpoint).toBe(5)
  const saved = story.trace.snapshot(), count = story.trace.count
  for (const right of [1, -1]) {
    for (let i = 0; i < 50; i++) sim.step({ ...cruise, cameraYaw: sim.state.lookYaw, right })
    expect(story.trace.count).toBeGreaterThan(count)
    sim.retry()
    expect(sim.story!.trace.snapshot()).toEqual(saved)
    expect(sim.recording.length).toBe(0)
  }
  create(sim)
  escape(sim)
  expect(sim.state.finished).toBe(true)
  expect(sim.recording.metadata.initialState.story!.trace).toEqual(saved)
  const copy = await game()
  expect(copy.verifyReplay(sim.recording)).toEqual({ ok: true, tick: sim.state.tick })
  expect(copy.hash()).toBe(sim.hash())
}, 30000)
