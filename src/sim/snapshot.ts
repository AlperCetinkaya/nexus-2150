import { movementPhase, TICK_RATE, type MotorState, type PlayerState } from './player'
import type { Solid } from '../world/layout'
import type { StorySnapshot } from './story'

export const SIMULATION_VERSION = 2
// Bump when authored progression or triggers change without altering collision.
const LEVEL_REVISION = 2

/** Hash the ordered collider descriptors once, before any purge or checkpoint edits. */
export function levelRevision(solids: readonly Solid[]) {
  const data = JSON.stringify(solids.map(s => [s.id, s.center, s.size, s.rotation]))
  let h = 2166136261
  for (let i = 0; i < data.length; i++) h = mix(h, data.charCodeAt(i))
  return LEVEL_REVISION + '-' + (h >>> 0).toString(16)
}

type Triple = [number, number, number]

/** Detached, JSON-compatible state between ticks. The host owns pause and wall time. */
export interface SimulationSnapshot {
  simulationVersion: number
  levelId: string
  levelRevision: string
  story?: StorySnapshot
  player: Omit<PlayerState, 'position' | 'velocity' | 'normal' | 'failed' | 'jumped'> & {
    position: Triple
    velocity: Triple
    normal: Triple
  }
  motor: MotorState
}

export function capture(levelId: string, s: PlayerState, motor: MotorState, revision: string): SimulationSnapshot {
  return {
    simulationVersion: SIMULATION_VERSION,
    levelId, levelRevision: revision,
    player: {
      tick: s.tick, phase: s.phase, position: s.position.toArray(), velocity: s.velocity.toArray(),
      normal: s.normal.toArray(), yaw: s.yaw, lookYaw: s.lookYaw, manualLookTicks: s.manualLookTicks,
      grounded: s.grounded, riding: s.riding, boosting: s.boosting, jumpTick: s.jumpTick,
      integrity: s.integrity, impact: s.impact, landing: s.landing,
      heat: s.heat, overheated: s.overheated, rail: s.rail, wall: s.wall, finished: s.finished,
    },
    motor: { ...motor },
  }
}

function bounded(n: number, min: number, max: number) {
  return Number.isFinite(n) && n >= min && n <= max
}

function triple(a: Triple, limit: number) {
  return Array.isArray(a) && a.length === 3 &&
    bounded(a[0], -limit, limit) && bounded(a[1], -limit, limit) && bounded(a[2], -limit, limit)
}

function integer(n: number, min: number, max: number) {
  return Number.isSafeInteger(n) && n >= min && n <= max
}

export function restoreSnapshot(snapshot: SimulationSnapshot, levelId: string, s: PlayerState, motor: MotorState,
  revision: string) {
  if (snapshot?.simulationVersion !== SIMULATION_VERSION || snapshot.levelId !== levelId ||
      snapshot.levelRevision !== revision)
    throw new Error('Incompatible simulation snapshot')
  const { player: p, motor: m } = snapshot
  // Validate before mutating any live state or clearing the current recording.
  if (!p || !m || !triple(p.position, 32768) || !triple(p.velocity, 512) || !triple(p.normal, 1.001) ||
      Math.abs(Math.hypot(...p.normal) - 1) > 0.001 ||
      (p.grounded && p.rail === 'free' && !p.wall && p.normal[1] < 0.7) ||
      !bounded(p.yaw, -1e6, 1e6) || !bounded(p.lookYaw, -1e6, 1e6) ||
      !bounded(m.turnRate, -12, 12) || !bounded(p.impact, 0, 1) || !bounded(p.landing, 0, 1) ||
      ![p.riding, p.grounded, p.boosting, p.overheated, p.finished].every(x => typeof x === 'boolean') ||
      !bounded(p.heat, 0, 100) || !integer(p.wall, -1, 1) ||
      !['free', 'attached', 'rotating'].includes(p.rail) ||
      !integer(p.tick, 0, 0x7fffffff) ||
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
  s.heat = p.heat
  s.overheated = p.overheated
  s.rail = p.rail
  s.wall = p.wall
  s.finished = p.finished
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
  h = mix(scalar(h, s.heat), s.wall)
  h = mix(h, Number(s.grounded) | Number(s.riding) << 1 | Number(s.boosting) << 2 |
    Number(s.overheated) << 3 | Number(s.finished) << 4 |
    Number(s.rail === 'attached') << 5 | Number(s.rail === 'rotating') << 6)
  h = mix(mix(h, motor.lastGroundTick), motor.jumpDeadline)
  return scalar(h, motor.turnRate) >>> 0
}
