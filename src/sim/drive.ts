import { MathUtils } from 'three'
import { route } from '../world/arena'
import { type Input, type Motor, STEP, type PlayerState } from './player'
import type { Physics } from './physics'

const { clamp } = MathUtils

/** Steering torque only. The underlying board and swept capsule still control all travel. */
export function steer(s: PlayerState, lane: number, controls: Input) {
  const { x, z } = s.position
  const road = route[lane]
  const speed = Math.hypot(s.velocity.x, s.velocity.z)
  const sign = Math.cos(road.heading)
  let heading = road.heading
  let offset = sign * (x - road.start[0])
  let remaining: number
  if (road.radius) {
    const dx = road.radius - offset
    const dz = sign * (road.start[2] - z)
    const turn = Math.atan2(Math.max(0, dz), dx)
    offset = road.radius - Math.hypot(dx, dz)
    heading += turn + speed * 0.22 / road.radius
    remaining = dx < 0 ? dz : road.radius
  } else {
    remaining = road.length * Math.cos(road.pitch) + (z - road.start[2]) * sign
    const next = route[lane + 1]
    if (next?.radius) heading += Math.max(0, speed * 0.22 - remaining) / next.radius
  }
  const nextLane = remaining <= 0 && lane + 1 < route.length ? lane + 1 : lane
  if (controls.steeringAssist === false) return nextLane

  // A shallow bank into the magnetic wall keeps enough longitudinal speed
  // to ride it. The launch strip similarly accepts a deliberate right carve.
  const wall = lane === 1 && z < -100 && z > -159 && controls.right < 0
  const jump = lane === 1 && z < -72 && z > -110 && controls.right > 0
  if (s.grounded && (wall || jump) && controls.forward > 0) {
    const desired = wall ? 0.53 : clamp((x - 6) * 0.21, -0.55, 0.55)
    controls.right = -clamp((desired - s.yaw) * 3.8, -1, 1)
  } else if (!controls.right && s.grounded && !s.wall && controls.forward > 0) {
    const desired = Math.atan2(offset, Math.max(7, speed * 0.68)) - heading
    const diff = Math.atan2(Math.sin(desired - s.yaw), Math.cos(desired - s.yaw))
    controls.right = -clamp(diff * 7.5 / (3.3 - Math.min(1, speed / 24) * 1.55), -1, 1)
  }
  return nextLane
}

/** The violet wall has a magnetic surface. The first impact is resolved by
 * Rapier. While in contact, adhesion opposes gravity and the board climbs. */
export function drive(s: PlayerState, input: Input, motor: Motor, physics: Physics) {
  const p = s.position, v = s.velocity
  if (s.wall) {
    const leave = input.jump || input.right > 0 || p.z < -161 || -v.z < 7 || p.y > 13.1
    if (leave) {
      s.wall = 0
      s.normal.set(0, 1, 0)
      v.x = input.jump ? 7 : 2.5
      if (input.jump) {
        s.jumpTick = s.tick
        v.y += 5
      }
    } else {
      v.y += (Math.min(3, 12.2 - p.y) - v.y) * STEP * 8
      v.z += (input.forward > 0 ? -2 : input.forward < 0 ? 20 : 4) * STEP
      v.z = Math.max(v.z, -32)
    }
    s.boosting = false
    s.lookYaw = input.cameraYaw
    physics.move(s)
    if (s.wall) s.normal.set(1, 0, 0)
    return
  }
  motor.advance(s, input)
  physics.move(s)
  if (s.riding && p.y >= 7.9 && p.y < 13 && p.z < -109 && p.z > -158 &&
      p.x < -8.5 && p.x > -8.95 && v.z < -7 && s.yaw > 0.1) {
    s.wall = -1
    s.grounded = false
    s.normal.set(1, 0, 0)
    s.yaw = v.x = motor.memory.turnRate = 0
    v.y = Math.max(2, v.y)
  }
}

export function heat(s: PlayerState, cooling: boolean) {
  const rate = cooling ? -50 : s.boosting ? 15 : -10
  s.heat = clamp(s.heat + rate * STEP, 0, 100)
  if (s.heat >= 100) s.overheated = true
  if (s.heat <= 40) s.overheated = false
}

export function inCoolant(s: PlayerState) {
  const { x, z } = s.position
  return (Math.abs(x) < 9 && z >= 120 && z <= 160) ||
    (Math.abs(x - 108) < 9 && z >= -120 && z <= -80) ||
    (Math.abs(x - 64) < 9 && z >= -2 && z <= 32)
}
