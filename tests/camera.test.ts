import { afterEach, expect, it, vi } from 'vitest'
import { FollowCamera } from '../src/camera'
import { parseSettings } from '../src/settings'
import { createSimulation } from '../src/sim'

afterEach(() => vi.unstubAllGlobals())

it('pulls in before contact, eases out, follows board yaw and widens at speed', async () => {
  vi.stubGlobal('innerWidth', 1200)
  vi.stubGlobal('innerHeight', 800)
  const sim = await createSimulation([
    { id: 'floor', center: [0, -0.5, 0], size: [200, 1, 200], rotation: [0, 0, 0] },
    { id: 'wall', center: [0, 2, 3], size: [5, 6, 0.1], rotation: [0, 0, 0] },
  ])
  const camera = new FollowCamera(sim, parseSettings(null))
  camera.reset()
  const { state } = sim
  const step = () => camera.update(state.position, state, 1 / 60, false)
  step()
  expect(camera.view.position.z).toBeLessThan(2.72)
  state.position.x = 4
  step()
  expect(camera.view.position.z).toBeGreaterThan(2.72)
  expect(camera.view.position.z).toBeLessThan(4)
  state.riding = true
  state.yaw = Math.PI / 2
  state.velocity.x = -32
  // The simulation now owns the follow heading, including the manual override.
  const drive = (delta = 0) => sim.step({ forward: 1, right: 0, sprint: true,
    jump: false, interact: false, cameraYaw: state.lookYaw + delta, manualLook: !!delta })
  for (let i = 0; i < 100; i++) {
    drive()
    drive()
    step()
  }
  expect(camera.yaw).toBeCloseTo(state.yaw)
  expect(camera.view.fov).toBeCloseTo(73)
  drive(-0.2)
  step()
  const manual = camera.yaw
  expect(manual).toBeCloseTo(state.yaw - 0.2)
  drive()
  step()
  expect(camera.yaw).toBe(manual)
  camera.reset()
  expect(camera.yaw).toBe(0)
  expect(camera.view.fov).toBe(62)
  sim.dispose()
})
