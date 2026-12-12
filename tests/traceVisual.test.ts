import { Mesh, Scene, Vector3 } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { Avatar } from '../src/avatar'
import { FollowCamera } from '../src/camera'
import { parseSettings } from '../src/settings'
import { createSimulation } from '../src/sim'
import { PlayerState } from '../src/sim/player'
import { Trace } from '../src/sim/trajectory'
import { TraceVisual } from '../src/traceVisual'

afterEach(() => vi.unstubAllGlobals())

it('uses the recorded strand and interpolates the Echo on the simulation clock, including after reset', () => {
  const scene = new Scene()
  const visual = new TraceVisual(scene)
  const trace = new Trace()
  const state = new PlayerState()
  state.riding = true
  state.velocity.z = -24
  function write(x: number, ticks: number) {
    for (state.tick = 0; state.tick < ticks; state.tick++) {
      state.position.set(x, 8, -state.tick * .2)
      expect(trace.record(state)).toBe(true)
    }
  }
  write(1, 52)
  const story = { trace, purged: false, echoTick: 0, ride: { attached: false, speed: 0 } }
  const draw = () => visual.update(story, state, state.position, 1 / 60, true, .5)
  draw()
  const strand = scene.getObjectByName('Magnetic trace') as Mesh
  const echo = scene.getObjectByName('Memory Echo')!
  const count = strand.geometry.drawRange.count
  expect(count).toBeGreaterThan(0)
  expect(echo.visible).toBe(false)
  expect(trace.freeze()).toBe(true)
  story.purged = true
  story.echoTick = 15
  draw()
  expect(echo.visible).toBe(true)
  expect(echo.position.z).toBeCloseTo(-2.9)
  expect(strand.geometry.getAttribute('position').getX(0)).toBe(1)
  visual.reset()
  trace.clear()
  expect(strand.geometry.drawRange.count).toBe(0)
  write(-3, 10)
  story.purged = false
  draw()
  expect(echo.visible).toBe(false)
  expect(strand.geometry.getAttribute('position').getX(0)).toBe(-3)
  expect(strand.geometry.drawRange.count).toBeLessThan(count)
  visual.dispose()
})

it('keeps the board facing forward through inversion while the camera maintains its horizon', async () => {
  vi.stubGlobal('innerWidth', 1200)
  vi.stubGlobal('innerHeight', 700)
  const sim = await createSimulation([])
  const avatar = new Avatar()
  const board = avatar.root.getObjectByName('Data Surfer')!
  const camera = new FollowCamera(sim, parseSettings(null))
  const { state } = sim
  state.riding = true
  state.rail = 'rotating'
  state.velocity.z = -22
  camera.reset()
  for (let i = 0; i < 89; i++) {
    const roll = Math.min(Math.PI, Math.PI * i / 60)
    state.normal.set(Math.sin(roll), Math.cos(roll), 0)
    camera.update(state.position, state, 1 / 60, false)
    avatar.update(state, 1 / 60, 0)
    avatar.root.updateMatrixWorld(true)
    expect(board.getWorldDirection(new Vector3()).z).toBeCloseTo(1, 5)
    expect(camera.view.rotation.z).toBeCloseTo(0)
  }
  expect(new Vector3(0, 1, 0).transformDirection(board.matrixWorld).y).toBeCloseTo(-1)
  const head = new Vector3(0, -1.95, 0)
  camera.view.updateMatrixWorld()
  expect(Math.abs(head.project(camera.view).y)).toBeLessThan(.85)
  avatar.dispose()
  sim.dispose()
})
