import { expect, it, onTestFinished } from 'vitest'
import { parseSettings } from '../src/settings'
import { createSimulation, PlayerState, type Input } from '../src/sim'
import { steer } from '../src/sim/drive'
import { arenaSolids } from '../src/world/arena'

const cruise: Input = { forward: 1, right: 0, cameraYaw: 0, jump: false, sprint: false, interact: false }

it('defaults steering assistance on for new, legacy and invalid preferences', () => {
  for (const saved of [null, '{"master":42}', '{"steeringAssist":"false"}'])
    expect(parseSettings(saved).steeringAssist).toBe(true)
  const settings = parseSettings('{"master":42,"steeringAssist":false}')
  expect(parseSettings(JSON.stringify(settings))).toMatchObject({ master: 42, steeringAssist: false })
})

it('preserves manual steering at bends, the wall and the launch while advancing the route', () => {
  const s = new PlayerState()
  s.velocity.z = -14
  for (const [x, z, right] of [[0, -176, 0], [-6, -125, -0.25], [6, -85, 0.5]]) {
    s.position.set(x, 8, z)
    const assisted = { ...cruise, right }
    const manual = { ...assisted, steeringAssist: false }
    expect(steer(s, 1, manual)).toBe(z < -175 ? 2 : 1)
    expect(manual.right).toBe(right)
    steer(s, 1, assisted)
    expect(assisted.right).not.toBe(right)
  }
})

it('retains wall adhesion and kick-off with unassisted steering', async () => {
  const sim = await createSimulation(arenaSolids, 'first-trace')
  onTestFinished(() => sim.dispose())
  const s = sim.state
  sim.story!.phase = 'create'
  sim.story!.checkpoint = 4
  sim.story!.tutorial = 'drive'
  s.position.set(-8.48, 8, -123)
  s.riding = true
  s.yaw = 0.4
  s.velocity.set(-5, 0, -11)
  const manual = { ...cruise, steeringAssist: false }
  sim.step(manual)
  expect(s.phase).toBe('wall')
  sim.step({ ...manual, jump: true })
  expect(s.phase).toBe('airborne')
  expect(s.velocity.x).toBeGreaterThan(0)
})

it('replays mid-drive assist changes using the recorded tick, including a return to defaults', async () => {
  const sim = await createSimulation(arenaSolids, 'first-trace')
  const copy = await createSimulation(arenaSolids, 'first-trace')
  onTestFinished(() => { sim.dispose(); copy.dispose() })
  // Begin midway through the boot bus, offset from its centerline.
  const s = sim.state
  s.position.set(3, 8, 200)
  s.riding = true
  s.velocity.z = -13
  sim.story!.tutorial = 'drive'
  for (let i = 0; i < 60; i++) sim.step({ ...cruise, steeringAssist: false })
  expect(s.position.x).toBeCloseTo(3)
  for (let i = 0; i < 60; i++) sim.step(cruise)
  expect(s.position.x).toBeLessThan(2.5)
  expect(sim.recording.read(60).input.steeringAssist).toBe(false)
  expect(sim.recording.read(61).input.steeringAssist).toBe(true)
  expect(copy.verifyReplay(sim.recording)).toEqual({ ok: true, tick: s.tick })
  expect(copy.snapshot()).toEqual(sim.snapshot())
})
