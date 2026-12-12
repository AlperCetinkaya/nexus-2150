import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import type { PlayerState, Simulation } from './sim'
import type { Settings } from './settings'

const { clamp, damp, lerp } = MathUtils

export class FollowCamera {
  readonly view = new PerspectiveCamera(62, 1, 0.06, 520)
  private readonly pivot = new Vector3()
  private readonly offset = new Vector3()
  private readonly lead = new Vector3()
  private pitch = 0.195
  private boom = 5
  private ride = 0
  private inversion = 0
  private time = 0
  private menu = 1
  yaw = 0

  constructor(private sim: Simulation, private config: Settings) {}

  tilt(delta: number) {
    this.pitch = clamp(this.pitch + delta, -0.48, 1.03)
  }

  reset() {
    this.ride = this.inversion = this.time = this.yaw = this.menu = 0
    this.pitch = 0.195
    this.boom = 5
    this.view.fov = this.config.fov
    this.lead.setScalar(0)
  }

  update(feet: Vector3, state: PlayerState, dt: number, title: boolean, attached = state.rail !== 'free') {
    const { view, config, offset, pivot } = this
    const { velocity } = state
    const aspect = innerWidth / innerHeight
    this.time += dt
    this.yaw = state.lookYaw
    const speed = Math.hypot(velocity.x, velocity.z)
    const fast = clamp(speed / 32, 0, 1)
    this.ride = damp(this.ride, Number(state.riding), 5, dt)
    // Keep the horizon level and sight the lower strand while the rider rotates.
    // Hold some clearance on release so the landing stays visible in free fall.
    this.inversion = damp(this.inversion, attached ? (1 - state.normal.y) * 0.5 : 0,
      !attached && !state.grounded ? 3 : 9, dt)
    this.menu = title ? 1 : config.reduced ? 0 : damp(this.menu, 0, 6, dt)
    if (state.riding && !state.manualLookTicks) this.pitch = damp(this.pitch, 0.2, 2, dt)

    const m = this.menu
    const orbit = config.reduced ? 0 : Math.sin(this.time * 0.16) * 0.045
    const yaw = this.yaw + m * (orbit - 0.16)
    const pitch = lerp(this.pitch + (state.manualLookTicks ? 0 : 0.18 * this.inversion), 0.02, m)
    const zoom = config.reduced ? 0 : fast * 8 + Number(state.boosting) * 3
    view.fov = damp(view.fov, lerp(config.fov + zoom, 52, m), 5, dt)
    // Off-axis projection leaves room for the title without changing the vanishing point in play.
    const shift = m * Math.min(0.25, 0.31 / aspect)
    view.setViewOffset(innerWidth, innerHeight, -innerWidth * shift, 0, innerWidth, innerHeight)
    const height = lerp(1.86 + 0.32 * this.ride, 1.35, m)
    pivot.copy(feet)
    pivot.y += height - this.inversion * 2.87
    const shoulder = this.inversion * 0.9
    pivot.x += Math.cos(yaw) * shoulder
    pivot.z -= Math.sin(yaw) * shoulder
    offset.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    const distance = lerp(5 + 1.5 * this.ride + 0.7 * fast + 1.9 * this.inversion, aspect < 0.9 ? 4.7 : 3.35, m)
    const safe = this.sim.cameraDistance(pivot, offset, distance)
    this.boom = Math.min(safe, damp(this.boom, safe, 8, dt))
    view.position.copy(pivot).addScaledVector(offset, this.boom)
    this.lead.lerp(velocity, 1 - Math.exp(-5 * dt))
    // Aim a little into turns and descents while keeping the boom out of walls.
    const lateral = (this.lead.x * Math.cos(yaw) - this.lead.z * Math.sin(yaw)) * 0.006
    const shake = config.reduced || state.failed ? 0 : config.shake * 0.00045 *
      (state.impact + 0.4 * state.landing + 0.05 * Number(state.boosting))
    view.rotation.set(-pitch + clamp(this.lead.y * 0.006, -0.11, 0.05)
      + shake * Math.sin(this.time * 95), yaw - lateral, shake * Math.cos(this.time * 64), 'YXZ')
  }
}
