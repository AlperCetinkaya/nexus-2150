import { Group, MathUtils, Matrix4, Quaternion, Vector3 } from 'three'
import type { PlayerState } from '../sim'
import { buildSurfer } from './surfer'
import { buildTrace } from './trace'

const up = new Vector3(0, 1, 0)
const rollAxis = new Vector3(0, 0, 1)
const { clamp, damp, lerp, smoothstep } = MathUtils

/** Visual rig only. The parent owns the interpolated world position and heading. */
export class Avatar {
  readonly root = new Group()
  private readonly frame = new Group()
  private readonly character = buildTrace()
  private readonly board = buildSurfer()
  private readonly localUp = new Vector3()
  private readonly right = new Vector3()
  private readonly back = new Vector3()
  private readonly basis = new Matrix4()
  private readonly slope = new Quaternion()
  private readonly bank = new Quaternion()
  private time = 0
  private stride = 0
  private ride = 0
  private boost = 0
  private turn = 0
  private flight = 0
  private grind = 0
  private lastTick = 0

  constructor() {
    this.root.name = 'TRACE-07'
    this.board.root.name = 'Data Surfer'
    this.root.add(this.frame)
    this.frame.add(this.character.mesh, this.board.root)
    this.reset()
  }

  reset(riding = false) {
    this.ride = Number(riding)
    this.time = this.stride = this.grind = this.boost = this.turn = this.flight = this.lastTick = 0
    this.board.root.visible = false
    this.frame.quaternion.identity()
  }

  update(state: PlayerState, dt: number, steer: number, attached = state.rail !== 'free') {
    if (state.tick < this.lastTick) this.reset()
    this.lastTick = state.tick
    this.time += dt
    const speed = Math.hypot(state.velocity.x, state.velocity.z)
    this.ride = clamp(this.ride + dt * (state.riding ? 3.6 : -4.5), 0, 1)
    this.boost = damp(this.boost, Number(state.boosting), 8, dt)
    this.grind = damp(this.grind, Number(attached), 16, dt)
    this.flight = damp(this.flight, Number(!state.grounded && !attached && !state.wall), 17, dt)
    this.turn = damp(this.turn, state.riding ? steer : 0, 8, dt)
    const riding = smoothstep(this.ride, 0, 1)
    const hop = Math.sin(this.ride * Math.PI)
    const hover = (0.32 - 0.19 * this.grind + Math.sin(this.time * 4) * 0.014) * riding
    const carve = riding * this.turn * (0.3 + 0.7 * smoothstep(speed, 0, 18))
    const { root, power } = this.board
    root.visible = riding > 0
    root.position.y = hover
    root.scale.set(riding, riding, smoothstep(this.ride, 0, 0.78))
    power(this.time, speed, this.boost)
    const constrained = attached || !!state.wall
    this.localUp.copy(state.grounded || constrained ? state.normal : up).applyAxisAngle(up, -this.root.rotation.y)
    if (constrained) {
      // At full inversion a shortest-arc up vector has infinitely many
      // solutions. Keep the board pointed down the strand throughout the roll.
      this.back.copy(state.velocity).negate().applyAxisAngle(up, -this.root.rotation.y)
      if (this.back.lengthSq() < 1e-6) this.back.copy(rollAxis)
      this.right.crossVectors(this.localUp, this.back)
      if (this.right.lengthSq() < 1e-6) this.right.crossVectors(this.localUp, rollAxis)
      if (this.right.lengthSq() < 1e-6) this.right.set(1, 0, 0)
      this.right.normalize()
      this.back.crossVectors(this.right, this.localUp)
      this.slope.setFromRotationMatrix(this.basis.makeBasis(this.right, this.localUp, this.back))
    } else this.slope.setFromUnitVectors(up, this.localUp)
    this.bank.setFromAxisAngle(rollAxis, -carve * (constrained ? 0.06 : 0.24))
    this.frame.quaternion.slerp(this.slope.multiply(this.bank), 1 - Math.exp(-(constrained ? 38 : 18) * dt))

    const { hip, chest, head, legs, arms } = this.character
    const motion = smoothstep(speed, 0, 3) * (1 - riding) * (1 - this.flight)
    const run = smoothstep(speed, 4.8, 8.5)
    const jump = this.flight * (1 - riding)
    const idle = 1 - motion - jump - riding
    const breath = Math.sin(this.time * 2.7)
    // Match the mechanical footstep cadence up to sprint speed.
    const pace = Math.min(speed, 8.5)
    this.stride += dt * Math.PI * pace / (1.15 + pace * 0.115) * (1 - riding) * (1 - this.flight)
    const swing = Math.sin(this.stride) * motion
    const bounce = Math.cos(this.stride * 2) * motion
    const compression = state.landing * 0.18 + state.impact * 0.1
    const crouch = riding * (0.145 + 0.045 * Math.abs(carve) + 0.12 * this.boost + 0.11 * this.flight + 0.09 * this.grind)
    const height = 0.983 - compression - crouch - 0.059 * motion - 0.038 * bounce - 0.11 * jump
    const sway = 0.024 * Math.cos(this.stride) * motion + 0.009 * breath + 0.036 * idle
    hip.position.set(sway, height + hover + 0.17 * hop, 0.04 * riding)
    hip.rotation.y = 1.07 * riding - swing * 0.21 + 0.13 * idle
    const lean = 0.05 + 0.013 * breath + 0.26 * motion + 0.32 * riding + this.boost * 0.4 + compression * 2
    chest.rotation.set(-lean, -hip.rotation.y * 1.5 + riding * 0.95, -0.22 * carve + 0.045 * swing + 0.035 * idle, 'YXZ')
    head.rotation.set(lean * 0.81, -0.54 * riding - carve * 0.3 + 0.16 * idle * Math.sin(this.time * 1.25), 0.11 * carve)

    for (let i = 0; i < 2; i++) {
      const s = 2 * i - 1
      const { shoulder, elbow } = arms[i]
      const swingArm = s * swing * (0.63 + run * 0.31)
      shoulder.rotation.set(
        swingArm - 0.19 + 0.065 * breath + riding * (-0.34 + 0.57 * s) - jump * s - idle * s * 0.16,
        -0.16 * s,
        s * (0.16 + 0.63 * jump + 0.48 * hop + 0.59 * riding + 0.25 * this.grind - 0.36 * this.boost) + carve * 0.31,
        'ZXY',
      )
      elbow.rotation.x = 0.28 + 0.45 * motion + 0.55 * run * motion + 0.44 * jump + 0.31 * riding + (i ? 0.18 : 0.05) * idle

      // Solve two equal leg links in the plane through hip and ankle.
      // Foot targets move into a wide staggered stance when the board unfolds.
      const lift = Math.max(0, -Math.cos(this.stride) * s) ** 1.7 * motion
      const dx = s * lerp(0.047 + 0.038 * idle, 0.2, riding) - sway
      const down = height - 0.09 - lift * (0.19 + 0.2 * run) - jump * (i ? 0.27 : 0.08)
      const back = s * swing * (0.40 + run * 0.13) + jump * (i ? -0.24 : 0.29) - s * (0.073 * riding + 0.082 * idle)
      const reach = Math.hypot(dx, down, back)
      const bend = Math.acos(Math.min(1, reach / 0.92))
      const plane = Math.atan2(dx, down)
      const pitch = Math.atan2(-back, Math.hypot(dx, down))
      const { thigh, shin, foot } = legs[i]
      thigh.rotation.set(pitch + bend, 0, plane, 'ZXY')
      shin.rotation.x = -2 * bend
      foot.rotation.set(bend - pitch - 0.54 * lift - 0.4 * jump, -riding * (0.42 + s * 0.28) - idle * (0.13 + s * 0.21), -plane, 'XZY')
    }
  }

  dispose() {
    this.character.mesh.skeleton.dispose()
  }
}
