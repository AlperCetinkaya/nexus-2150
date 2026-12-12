import { MathUtils, Vector3 } from 'three'
import { STEP, TICK_RATE, type Input, type PlayerState } from './player'
import { CELL, mix, RADIUS, Trace } from './trajectory'
export { MAX_NODES, Trace, type RailNode, type TraceSnapshot } from './trajectory'

const { clamp, lerp } = MathUtils
const HALF_TURN = TICK_RATE / 2
const COOLDOWN = Math.round(0.2 * TICK_RATE)
const CAPTURE = 0.78
const LOCK_LIMIT = 0.90
const EPS = 1e-10

type Clearance = (from: Vector3, to: Vector3, fromUp: Vector3, toUp: Vector3) => boolean

export interface RideSnapshot {
  attached: boolean
  arc: number
  speed: number
  orbit: number
  hold: number
  cooldown: number
  flown: number
  transfers: number
  captures: number
}

function wrap(angle: number) {
  return Math.atan2(Math.sin(angle), Math.cos(angle))
}

function approach(value: number, target: number, rate: number) {
  return value + clamp(target - value, -rate * STEP, rate * STEP)
}

/** Locked motion advances through the original arc table, never a nearest-point query. */
export class RailRide {
  private readonly from = new Vector3()
  private readonly fromUp = new Vector3()
  private readonly tangent = new Vector3()
  private readonly normal = new Vector3()
  private readonly point = new Vector3()
  private readonly flight = new Vector3()
  private readonly chord = new Vector3()
  private readonly offset = new Vector3()
  private readonly temp = new Vector3()
  private orbit = 0
  private hold = 0
  private flown = 0
  attached = false
  arc = 0
  segment = 0
  speed = 0
  cooldown = 0
  transfers = 0
  captures = 0

  constructor(private readonly trace: Trace) {}

  get angle() { return this.orbit * Math.PI / HALF_TURN }
  get ended() { return this.attached && this.arc >= this.trace.length }
  get hash() {
    let h = mix(mix(mix(2166136261, +this.attached), this.arc), this.speed)
    h = mix(mix(mix(h, this.orbit), this.hold), this.cooldown)
    return mix(mix(mix(h, this.flown), this.captures), this.transfers)
  }

  snapshot(): RideSnapshot {
    const { attached, arc, speed, orbit, hold, cooldown, flown, transfers, captures } = this
    return { attached, arc, speed, orbit, hold, cooldown, flown, transfers, captures }
  }

  reset() {
    this.attached = false
    this.arc = this.segment = this.speed = this.cooldown = this.orbit = this.hold = 0
    this.transfers = this.captures = this.flown = 0
  }

  restore(s: RideSnapshot) {
    if (!s || typeof s.attached !== 'boolean' ||
        ![s.arc, s.speed, s.flown].every(Number.isFinite) ||
        ![s.orbit, s.hold, s.cooldown, s.captures, s.transfers].every(Number.isSafeInteger) ||
        s.arc < 0 || s.arc > this.trace.length || s.speed < 0 || s.speed > 120 ||
        s.flown < 0 || s.flown > 50000 || Math.abs(s.orbit) >= TICK_RATE || Math.abs(s.hold) > 1 ||
        s.cooldown < 0 || s.cooldown > COOLDOWN || s.transfers < 0 || s.transfers > s.captures ||
        s.captures > 50000 || (s.attached && (s.cooldown || !this.trace.frozen)))
      throw Error('Invalid rail snapshot')
    this.attached = s.attached
    this.arc = s.arc
    this.speed = s.speed
    this.orbit = s.orbit
    this.hold = s.hold
    this.cooldown = s.cooldown
    this.flown = s.flown
    this.captures = s.captures
    this.transfers = s.transfers
    this.segment = this.trace.frozen ? this.frame(this.arc) : 0
  }

  /** Return the strand ID while filling scratch vectors with the local frame. */
  private frame(arc: number) {
    const nodes = this.trace.nodes
    let lo = 0, hi = nodes.length - 1
    while (hi > lo + 1) {
      const mid = (lo + hi) >>> 1
      if (nodes[mid].arc <= arc) lo = mid
      else hi = mid
    }
    const a = nodes[lo], b = nodes[hi]
    const u = clamp((arc - a.arc) / (b.arc - a.arc), 0, 1)
    this.point.lerpVectors(a.position, b.position, u)
    const tangent = this.tangent.lerpVectors(a.tangent, b.tangent, u)
    if (tangent.lengthSq() < EPS) tangent.copy(b.tangent)
    tangent.normalize()
    const normal = this.normal.lerpVectors(a.normal, b.normal, u).projectOnPlane(tangent)
    if (normal.lengthSq() < EPS) normal.copy(b.normal).projectOnPlane(tangent)
    if (normal.lengthSq() < EPS) normal.copy(a.normal).projectOnPlane(tangent)
    normal.normalize()
    return lo
  }

  private constrain(s: PlayerState) {
    s.normal.copy(this.normal).applyAxisAngle(this.tangent, this.angle)
    s.position.copy(this.point).addScaledVector(this.normal, -RADIUS).addScaledVector(s.normal, RADIUS)
    s.velocity.copy(this.tangent).multiplyScalar(this.speed)
    if (Math.hypot(this.tangent.x, this.tangent.z) > 0.01)
      s.yaw = Math.atan2(-this.tangent.x, -this.tangent.z)
    s.riding = true
    s.grounded = false
  }

  /** Gate handoff. Recaptures during flight must use the swept checks below. */
  attach(s: PlayerState, arc = 0, clear?: Clearance) {
    if (this.attached || this.cooldown || !this.trace.frozen || s.failed || !s.riding ||
        !Number.isFinite(arc) || arc < 0 || arc > this.trace.length) return false
    const id = this.frame(arc)
    const speed = s.velocity.length()
    const along = s.velocity.dot(this.tangent)
    if (!(s.position.distanceToSquared(this.point) <= LOCK_LIMIT ** 2) ||
        !(speed <= 120 + EPS && along >= Math.max(2, speed * 0.35))) return false
    if (clear && !clear(s.position, this.point, s.normal, this.normal)) return false
    this.speed = clamp(along, 3, 120)
    this.attached = true
    this.segment = id
    this.arc = arc
    this.flown = this.orbit = this.hold = 0
    this.constrain(s)
    return true
  }

  // Visit every crossed chord, including short reversals that a single
  // endpoint sweep across one tick could miss. No alternate strand search.
  private canAdvance(s: PlayerState, next: number, nextSegment: number,
      startAngle: number, turn: number, clear: Clearance) {
    this.from.copy(s.position)
    this.fromUp.copy(s.normal)
    for (let i = this.segment; i <= nextSegment; i++) {
      const last = i === nextSegment
      const node = this.trace.nodes[i + 1]
      const normal = last ? this.normal : node.normal
      const tangent = last ? this.tangent : node.tangent
      const fraction = last ? 1 : (node.arc - this.arc) / (next - this.arc)
      const up = this.temp.copy(normal).applyAxisAngle(tangent, startAngle + turn * fraction)
      const feet = this.offset.copy(last ? this.point : node.position)
        .addScaledVector(normal, -RADIUS).addScaledVector(up, RADIUS)
      if (!clear(this.from, feet, this.fromUp, up)) return false
      this.from.copy(feet)
      this.fromUp.copy(up)
    }
    return true
  }

  step(s: PlayerState, input: Input, rotate = input.rotate ?? 0, clear?: Clearance): boolean {
    if (!this.attached || s.failed || this.ended) return true
    if (input.jump) {
      this.attached = false
      this.cooldown = COOLDOWN
      s.velocity.addScaledVector(s.normal, 4)
      s.jumpTick = s.tick
      s.boosting = false
      return true
    }
    // Holding a key stops at the next half-turn so inversion never depends
    // on a well-timed key-up or on the display frame rate.
    const oldOrbit = this.orbit, initialAngle = this.angle, oldHold = this.hold
    const direction = Math.sign(rotate)
    if (direction && this.hold !== direction) {
      this.orbit = (this.orbit + direction) % TICK_RATE
      if (this.orbit % HALF_TURN === 0) this.hold = direction
      else this.hold = 0
    } else if (!direction) this.hold = 0

    s.boosting = input.forward > 0 && input.sprint
    if (input.forward > 0) this.speed = approach(this.speed, s.boosting ? 32 : 22, s.boosting ? 19 : 12.5)
    else if (input.forward < 0) this.speed = approach(this.speed, 0, 24)
    else this.speed = approach(this.speed, 0, 1.4)
    const oldHeight = this.point.y
    const next = Math.min(this.trace.length, this.arc + this.speed * STEP)
    const segment = this.frame(next)
    const turn = this.orbit === oldOrbit ? 0 : direction * Math.PI / HALF_TURN
    if (clear && !this.canAdvance(s, next, segment, initialAngle, turn, clear)) {
      this.orbit = oldOrbit
      this.hold = oldHold
      this.frame(this.arc)
      this.speed = 0
      s.velocity.setScalar(0)
      s.boosting = false
      return false
    }
    this.arc = next
    this.segment = segment
    // Work against gravity is independent of the rider's orbital pose.
    this.speed = Math.sqrt(clamp(this.speed ** 2 - 48 * (this.point.y - oldHeight), input.forward > 0 ? 9 : 0, 120 ** 2))
    this.constrain(s)
    s.lookYaw = input.cameraYaw
    s.manualLookTicks = input.manualLook ? TICK_RATE : Math.max(0, s.manualLookTicks - 1)
    if (!s.manualLookTicks) s.lookYaw += wrap(s.yaw - s.lookYaw) * (1 - Math.exp(-7 * STEP))
    return true
  }

  /** Sweep feet against admissible upright contact paths. The emitted rail
   * itself is RADIUS below that path. Search is only legal during free flight. */
  capture(s: PlayerState, previous: Vector3, clear?: Clearance) {
    if (this.attached || !this.trace.frozen || !s.riding || s.grounded || s.failed || s.finished) return false
    const u = this.flight.subVectors(s.position, previous)
    const a = u.lengthSq()
    // Subtracting world positions can round a legal 120 m/s tick just above 1 m.
    if (!Number.isFinite(a) || a > 1 + EPS || s.position.lengthSq() > 3 * 5001 ** 2) return false
    this.flown += Math.sqrt(a)
    if (this.cooldown) {
      this.cooldown--
      return false
    }
    const speed = s.velocity.length()
    if (!(speed >= 2 && speed <= 120 + EPS)) return false
    const mid = this.temp.lerpVectors(previous, s.position, 0.5).divideScalar(CELL).floor()
    const x = mid.x, y = mid.y, z = mid.z
    let best = Infinity, arc = -1
    // Recording steps and flight sweeps are both <= 1 m. The capture shell
    // and both half-segments always fit within a single 3 m cell of the query.
    for (let i = x - 1; i <= x + 1; i++)
      for (let j = y - 1; j <= y + 1; j++)
        for (let k = z - 1; k <= z + 1; k++) {
          const bin = this.trace.cell(i, j, k)
          if (!bin) continue
          for (const id of bin) {
            const start = this.trace.nodes[id], end = this.trace.nodes[id + 1]
            const v = this.chord.subVectors(end.position, start.position)
            const w = this.offset.subVectors(previous, start.position)
            // Minimize distance to the rail line in its perpendicular plane.
            // Squaring that component avoids cancellation in a*c - b*b for
            // nearly parallel sweeps. Exact parallels may start at either end.
            const b = u.dot(v), c = v.lengthSq(), d = u.dot(w), e = v.dot(w)
            if (!c) continue
            const across = this.temp.copy(u).addScaledVector(v, -b / c)
            const den = across.lengthSq()
            let t = den > 0 ? clamp(-across.dot(w) / den, 0, 1) : 0
            // Clamp the rail point and reproject onto the finite flight.
            const q = clamp((e + b * t) / c, 0, 1)
            t = a > 0 ? clamp((b * q - d) / a, 0, 1) : 0
            const dist = this.temp.copy(w).addScaledVector(u, t).addScaledVector(v, -q).lengthSq()
            if (dist > CAPTURE ** 2) continue
            const along = clamp((e + b) / c, 0, 1)
            const at = lerp(start.arc, end.arc, along)
            this.frame(at)
            const gap = this.point.distanceToSquared(s.position)
            if (gap > LOCK_LIMIT ** 2) continue
            const projection = s.velocity.dot(this.tangent)
            const normalSpeed = s.velocity.dot(this.normal)
            if (projection < Math.max(2, speed * 0.35) || normalSpeed > 0.5 || normalSpeed < -26 ||
                speed * speed - projection * projection > 30 ** 2) continue
            const score = dist + gap * 0.1
            if (score >= best || (clear && !clear(s.position, this.point, s.normal, this.normal))) continue
            best = score
            arc = at
          }
        }
    if (arc < 0) return false
    const transferred = Math.abs(arc - this.arc - this.flown) > 8
    if (!this.attach(s, arc)) return false
    this.captures++
    if (transferred) this.transfers++
    s.landing = 1
    return true
  }
}
