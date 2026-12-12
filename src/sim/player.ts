import { Vector3 } from 'three'

export const TICK_RATE = 120
export const STEP = 1 / TICK_RATE

/** Axes are normalized. Jump and interact are press edges, not held values. */
export interface Input {
  forward: number
  right: number
  /** Q and E orbit the active strand, independent of steering. */
  rotate?: number
  /** Story deck guidance. Omitted inputs use the default assisted steering. */
  steeringAssist?: boolean
  /** Absolute movement basis sampled for this tick, in radians. */
  cameraYaw: number
  manualLook?: boolean
  sprint: boolean
  jump: boolean
  interact: boolean
}

export class PlayerState {
  readonly position = new Vector3()
  readonly velocity = new Vector3()
  readonly normal = new Vector3(0, 1, 0)
  yaw = 0
  lookYaw = 0
  manualLookTicks = 0
  grounded = true
  riding = false
  boosting = false
  integrity = 100
  heat = 0
  overheated = false
  rail: 'free' | 'attached' | 'rotating' = 'free'
  wall = 0
  finished = false
  tick = 0
  jumpTick = -1
  impact = 0
  landing = 0

  get failed() { return this.integrity <= 0 }
  get jumped() { return this.tick === this.jumpTick }
  get phase(): ReturnType<typeof movementPhase> { return movementPhase(this) }
}

export function movementPhase(state: Pick<PlayerState, 'integrity' | 'grounded' | 'riding' | 'rail' | 'wall' | 'finished'>) {
  if (state.integrity <= 0) return 'failed' as const
  if (state.finished) return 'finished' as const
  if (state.rail !== 'free') return state.rail
  if (state.wall) return 'wall' as const
  if (!state.grounded) return 'airborne'
  return state.riding ? 'board' : 'foot'
}

const GRAVITY = 24
const JUMP_SPEED = 8.3
const GRACE_TICKS = Math.round(0.09 * TICK_RATE)
const BUFFER_TICKS = Math.round(0.12 * TICK_RATE)

function approach(value: number, target: number, amount: number) {
  return value + Math.max(-amount, Math.min(amount, target - value))
}

function wrap(angle: number) {
  return Math.atan2(Math.sin(angle), Math.cos(angle))
}

function onFoot(state: PlayerState, input: Input) {
  const { forward, right, cameraYaw } = input
  const velocity = state.velocity
  const magnitude = Math.hypot(right, forward)
  // Releasing keys in flight should never kill takeoff momentum.
  if (!state.grounded && !magnitude) return

  const angle = cameraYaw + Math.atan2(-right, forward)
  const speed = Math.min(1, magnitude) * (input.sprint ? 8.5 : 4.8)
  const dx = -Math.sin(angle) * speed - velocity.x
  const dz = -Math.cos(angle) * speed - velocity.z
  const acceleration = state.grounded ? (magnitude ? 38 : 30) : 10
  const t = Math.min(1, acceleration * STEP / (Math.hypot(dx, dz) || 1))
  velocity.x += dx * t
  velocity.z += dz * t
  if (magnitude) {
    state.yaw = wrap(state.yaw + approach(0, wrap(angle - state.yaw), 15 * STEP))
  }
}

export interface MotorState {
  turnRate: number
  lastGroundTick: number
  jumpDeadline: number
}

function onBoard(state: PlayerState, input: Input, motor: MotorState) {
  const v = state.velocity
  let speed = Math.hypot(v.x, v.z)
  const authority = state.grounded ? 1 : 0.43
  const turn = 3.3 - Math.min(1, speed / 24) * 1.55
  motor.turnRate = approach(motor.turnRate, -input.right * turn * authority, 17 * STEP)
  state.yaw = wrap(state.yaw + motor.turnRate * STEP)
  state.boosting = input.sprint && input.forward > 0
  // Preserve lateral drift and use considerably less steering authority in flight.
  const heading = speed > 0.01 ? Math.atan2(-v.x, -v.z) : state.yaw
  const grip = state.grounded ? 11 : 1.4
  const direction = heading + wrap(state.yaw - heading) * (1 - Math.exp(-grip * STEP))
  if (input.forward < 0) {
    speed = approach(speed, 0, 24 * -input.forward * authority * STEP)
  } else if (input.forward > 0) {
    const target = (state.boosting ? 32 : 22) * input.forward
    const acceleration = speed > target ? 6 : state.boosting ? 19 : 12.5
    speed = approach(speed, target, acceleration * authority * STEP)
  } else {
    speed = approach(speed, 0, (state.grounded ? 3.5 : 0.3) * STEP)
  }
  v.x = -Math.sin(direction) * speed
  v.z = -Math.cos(direction) * speed
}

/** Computes velocity before world constraints. A future rail mode can own this step. */
export class Motor {
  // Never use Infinity as a timer sentinel. Checkpoints round-trip through JSON.
  readonly memory: MotorState = { turnRate: 0, lastGroundTick: -1, jumpDeadline: -1 }

  advance(state: PlayerState, input: Input) {
    const motor = this.memory
    state.lookYaw = input.cameraYaw
    state.manualLookTicks = input.manualLook ? TICK_RATE : Math.max(0, state.manualLookTicks - 1)
    if (input.interact && state.grounded) {
      state.riding = !state.riding
      state.boosting = false
      motor.turnRate = 0
    }

    if (state.riding) {
      onBoard(state, input, motor)
      // The basis inherited on dismount follows the rider on the fixed clock.
      if (!state.manualLookTicks) {
        state.lookYaw += wrap(state.yaw - state.lookYaw) * (1 - Math.exp(-7 * STEP))
      }
    } else onFoot(state, input)

    if (input.jump) motor.jumpDeadline = state.tick + BUFFER_TICKS
    const { velocity, normal } = state
    if (state.grounded) {
      motor.lastGroundTick = state.tick
      // Climbing a launch ramp contributes real upward momentum at the lip.
      velocity.y = -(normal.x * velocity.x + normal.z * velocity.z) / normal.y
    }
    if (state.tick <= motor.jumpDeadline && motor.lastGroundTick >= 0 &&
        state.tick - motor.lastGroundTick <= GRACE_TICKS) {
      state.jumpTick = state.tick
      motor.jumpDeadline = -1
      motor.lastGroundTick = -1
      velocity.y = JUMP_SPEED + Math.max(0, velocity.y)
      state.grounded = false
    }
    if (!state.grounded) velocity.y -= GRAVITY * STEP
  }
}
