import RAPIER from '@dimforge/rapier3d/rapier.js'
import { Euler, Quaternion, Vector3 } from 'three'
import type { Solid } from '../world/layout'
import { RADIUS as ORBIT_RADIUS } from './trajectory'
import { STEP, type PlayerState } from './player'

const IDENTITY = new Quaternion()
const RADIUS = 0.34
const HALF_HEIGHT = 0.9
const SKIN = 0.008
const WALKABLE = Math.cos(Math.PI / 4)
const UP = new Vector3(0, 1, 0)
const DOWN = new Vector3(0, -1, 0)

/** Static broad phase with a swept kinematic capsule. The motor owns velocity. */
export class Physics {
  private readonly world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  private readonly body = new RAPIER.Capsule(HALF_HEIGHT - RADIUS, RADIUS)
  private readonly railBody = new RAPIER.Capsule(HALF_HEIGHT - RADIUS, RADIUS)
  private readonly probe = new RAPIER.Ray(new Vector3(), DOWN)
  private readonly camera = new RAPIER.Ball(0.24)
  private readonly center = new Vector3()
  private readonly face = new Vector3()
  private readonly orientation = new Quaternion()

  private readonly surfaces: RAPIER.Collider[] = []
  private removed = false
  private readonly sweep = new Vector3()

  constructor(solids: readonly Solid[]) {
    for (const { id, center, size, rotation } of solids) {
      const orientation = new Quaternion().setFromEuler(new Euler(...rotation))
      const collider = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2)
          .setRotation(orientation)
          .setTranslation(...center),
      )
      if (!id.startsWith('tower-')) this.surfaces.push(collider)
    }
    this.world.step() // Build Rapier's spatial index once for the static level.
  }

  setPurged(removed: boolean) {
    if (removed === this.removed) return
    for (const collider of this.surfaces) collider.setEnabled(!removed)
    this.world.step()
    this.removed = removed
  }

  // The gate tests clearance immediately before removing its supporting deck.
  private readonly persistent = (c: RAPIER.Collider) => !this.surfaces.includes(c)

  /** Sweep the rider, not the board's contact point. Rapier translates a
   * fixed orientation, so enclose the rotation about the mid-pose as well.
   * The padding bounds the rotating capsule axis and orbit chord sagitta. */
  readonly clear = (from: Vector3, to: Vector3, fromUp = UP, toUp = UP) => {
    const height = HALF_HEIGHT + SKIN
    this.center.copy(from).addScaledVector(fromUp, height)
    this.sweep.copy(to).addScaledVector(toUp, height).sub(this.center)
    const axis = this.face.addVectors(fromUp, toUp)
    const cosHalf = Math.min(1, axis.length() * 0.5)
    if (cosHalf < 1e-8) axis.copy(fromUp)
    else axis.multiplyScalar(0.5 / cosHalf)
    this.orientation.setFromUnitVectors(UP, axis)
    const padding = (HALF_HEIGHT - RADIUS) * Math.sqrt(2 * (1 - cosHalf)) +
      (height + ORBIT_RADIUS) * (1 - cosHalf)
    const filter = this.removed ? undefined : this.persistent
    this.railBody.radius = RADIUS + padding
    // A stationary cast can miss an initial overlap. Test it directly.
    if (this.sweep.lengthSq() < 1e-12)
      return !this.world.intersectionWithShape(this.center, this.orientation, this.railBody,
        undefined, undefined, undefined, undefined, filter)
    return !this.world.castShape(this.center, this.orientation, this.sweep, this.railBody,
      0, 1, true, undefined, undefined, undefined, undefined, filter)
  }

  cameraDistance(origin: Vector3, direction: Vector3, max: number) {
    const hit = this.world.castShape(origin, IDENTITY, direction, this.camera, 0, max, true)
    return hit ? Math.max(0, hit.time_of_impact - SKIN) : max
  }

  move(state: PlayerState) {
    const { velocity, position } = state
    const incomingY = velocity.y
    let launchY = incomingY
    let remaining = STEP
    let landed = false
    for (let i = 0; i < 4 && remaining > 0 && velocity.lengthSq() > 0; i++) {
      this.center.copy(position)
      this.center.y += HALF_HEIGHT + SKIN
      const hit = this.world.castShape(this.center, IDENTITY, velocity, this.body, 0, remaining, false)
      if (!hit) {
        position.addScaledVector(velocity, remaining)
        break
      }
      position.addScaledVector(velocity, hit.time_of_impact)
      remaining -= hit.time_of_impact
      const n = hit.normal1
      position.addScaledVector(n, SKIN)
      if (n.y >= WALKABLE) {
        landed = true
        // Follow the rounded contact during this sweep. Only the actual
        // deck pitch carries into flight. Otherwise grazing a sharp curb
        // with the capsule rim could launch the board several stories up.
        velocity.y = Math.max(velocity.y, -(velocity.x * n.x + velocity.z * n.z) / n.y)
        hit.collider.rotation(this.orientation)
        const top = this.face.set(0, 1, 0).applyQuaternion(this.orientation)
        if (top.y >= WALKABLE)
          launchY = Math.max(launchY, -(velocity.x * top.x + velocity.z * top.z) / top.y)
      } else if (n.y <= -WALKABLE) {
        velocity.y = Math.min(0, velocity.y)
      } else {
        // The horizontal projection of a rounded edge normal can be shorter
        // than one. Measure damage using the speed actually removed by sliding.
        const lengthSq = n.x * n.x + n.z * n.z
        const into = -(velocity.x * n.x + velocity.z * n.z) / lengthSq
        if (into > 0) {
          velocity.x += into * n.x
          velocity.z += into * n.z
          const speed = into * Math.sqrt(lengthSq)
          if (speed > 2) state.impact = Math.max(state.impact, Math.min(1, speed / 18))
          if (speed > 11) state.integrity = Math.max(0, state.integrity - Math.round(speed))
        }
      }
    }

    velocity.y = Math.min(velocity.y, launchY)

    // Probe the center, not the capsule edge. This avoids snagging or
    // bending the launch vector downwards as the rider leaves a ramp.
    const wasGrounded = state.grounded
    state.grounded = false
    if (wasGrounded || landed || velocity.y <= 0) {
      this.probe.origin = this.center.copy(position)
      this.center.y += 0.14
      const reach = wasGrounded ? 0.11 : 0.018
      const ground = this.world.castRayAndGetNormal(this.probe, 0.14 + reach, false)
      if (ground && ground.normal.y >= WALKABLE) {
        state.normal.copy(ground.normal)
        const tangentY = -(state.normal.x * velocity.x + state.normal.z * velocity.z) / state.normal.y
        // Only carry existing upward momentum over a crest. The capsule
        // can hit a new ramp before the center ray leaves the flat deck.
        if (Math.min(incomingY, velocity.y) - tangentY <= 2.4) {
          state.grounded = true
          position.y += 0.14 - ground.timeOfImpact + RADIUS * (1 / state.normal.y - 1)
          velocity.y = tangentY
          if (!wasGrounded && incomingY < -2) state.landing = Math.min(1, -incomingY / 10)
        }
      }
    }
    if (!state.grounded) state.normal.set(0, 1, 0)
  }

  dispose() {
    this.world.free()
  }
}
