import { movementPhase, TICK_RATE, type MotorState, type PlayerState } from './player'

export const SIMULATION_VERSION = 1
type Triple = [number, number, number]

/** Detached, JSON-compatible state between ticks. The host owns pause and wall time. */
export interface SimulationSnapshot {
  simulationVersion: number
  levelId: string
  player: Omit<PlayerState, 'position' | 'velocity' | 'normal' | 'failed' | 'jumped'> & {
    position: Triple
    velocity: Triple
    normal: Triple
  }
  motor: MotorState
}

export function capture(levelId: string, s: PlayerState, motor: MotorState): SimulationSnapshot {
  return {
    simulationVersion: SIMULATION_VERSION,
    levelId,
    player: {
      tick: s.tick, phase: s.phase, position: s.position.toArray(), velocity: s.velocity.toArray(),
      normal: s.normal.toArray(), yaw: s.yaw, lookYaw: s.lookYaw, manualLookTicks: s.manualLookTicks,
      grounded: s.grounded, riding: s.riding, boosting: s.boosting, jumpTick: s.jumpTick,
      integrity: s.integrity, impact: s.impact, landing: s.landing,
    },
    motor: { ...motor },
  }
}

function triple(a: Triple) {
  return Array.isArray(a) && a.length === 3 &&
    Number.isFinite(a[0]) && Number.isFinite(a[1]) && Number.isFinite(a[2])
}

function integer(n: number, min: number, max: number) {
  return Number.isSafeInteger(n) && n >= min && n <= max
}

export function restoreSnapshot(snapshot: SimulationSnapshot, levelId: string, s: PlayerState, motor: MotorState) {
  if (snapshot?.simulationVersion !== SIMULATION_VERSION || snapshot.levelId !== levelId)
    throw new Error('Incompatible simulation snapshot')
  const { player: p, motor: m } = snapshot
  // Validate before mutating any live state or clearing the current recording.
  if (!p || !m || !triple(p.position) || !triple(p.velocity) || !triple(p.normal) ||
      Math.abs(Math.hypot(...p.normal) - 1) > 0.001 || (p.grounded && p.normal[1] <= 0) ||
      ![p.yaw, p.lookYaw, p.impact, p.landing, m.turnRate].every(Number.isFinite) ||
      ![p.riding, p.grounded, p.boosting].every(x => typeof x === 'boolean') ||
      !integer(p.tick, 0, Number.MAX_SAFE_INTEGER - TICK_RATE) ||
      !integer(p.jumpTick, -1, p.tick) || !integer(p.manualLookTicks, 0, TICK_RATE) ||
      !integer(m.lastGroundTick, -1, p.tick) || !integer(m.jumpDeadline, -1, p.tick + TICK_RATE) ||
      !integer(p.integrity, 0, 100) || (p.boosting && (!p.riding || !p.integrity)) ||
      p.phase !== movementPhase(p))
    throw new Error('Invalid simulation snapshot')

  s.position.fromArray(p.position)
  s.velocity.fromArray(p.velocity)
  s.normal.fromArray(p.normal)
  s.tick = p.tick
  s.jumpTick = p.jumpTick
  s.manualLookTicks = p.manualLookTicks
  s.yaw = p.yaw
  s.lookYaw = p.lookYaw
  s.grounded = p.grounded
  s.riding = p.riding
  s.boosting = p.boosting
  s.integrity = p.integrity
  s.impact = p.impact
  s.landing = p.landing
  motor.lastGroundTick = m.lastGroundTick
  motor.jumpDeadline = m.jumpDeadline
  motor.turnRate = m.turnRate
}

// Diagnostic 32-bit checksum. Continuous values use 1e-6 bins, timers use ticks.
// Hash live fields directly to avoid constructing a snapshot on every simulation step.
function mix(hash: number, value: number) {
  return Math.imul(hash ^ value, 16777619)
}

function scalar(hash: number, value: number) {
  return mix(hash, Math.round(value * 1e6))
}

export function hashState(s: PlayerState, motor: MotorState) {
  const p = s.position, v = s.velocity, n = s.normal
  let h = mix(2166136261, s.tick)
  h = scalar(scalar(scalar(h, p.x), p.y), p.z)
  h = scalar(scalar(scalar(h, v.x), v.y), v.z)
  h = scalar(scalar(scalar(h, n.x), n.y), n.z)
  h = scalar(scalar(h, s.yaw), s.lookYaw)
  h = scalar(scalar(h, s.impact), s.landing)
  h = mix(mix(h, s.manualLookTicks), s.jumpTick)
  h = mix(h, s.integrity)
  h = mix(h, Number(s.grounded) | Number(s.riding) << 1 | Number(s.boosting) << 2)
  h = mix(mix(h, motor.lastGroundTick), motor.jumpDeadline)
  return scalar(h, motor.turnRate) >>> 0
}
