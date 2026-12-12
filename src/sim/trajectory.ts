import { MathUtils, Quaternion, Vector3 } from 'three'
import { TICK_RATE, type PlayerState } from './player'

export const MAX_NODES = 180 * TICK_RATE
export const RADIUS = 0.55
export const CELL = 3
const EPS = 1e-6
// Allow rounding at the one-metre tick and 120 m/s speed limits.
const ROUNDING = 1e-10
const ERROR = 0.02
const MIN_CHORD_RATIO = 0.99
const OFFSET = 2166136261
const { clamp, lerp } = MathUtils

export function mix(hash: number, value: number) {
  return Math.imul(hash ^ Math.round(value * 1e6), 16777619) >>> 0
}

export interface RailNode {
  readonly position: Vector3
  readonly center: Vector3
  readonly tangent: Vector3
  readonly normal: Vector3
  readonly arc: number
  readonly tick: number
  readonly id: number
}

export interface TraceSnapshot {
  startTick: number
  samples: number[]
  frozen: boolean
}

// Each row index is the permanent sample ID. Its simulation tick is startTick + ID,
// its elapsed timestamp ID / TICK_RATE. Stationary ticks remain in the Echo.
const V = 3, N = 6, YAW = 9, ARC = 10, FLAGS = 11, IMPACT = 12, LANDING = 13, STRIDE = 14

function validRow(a: ArrayLike<number>, i: number) {
  for (let j = i; j < i + STRIDE; j++) if (!Number.isFinite(a[j])) return false
  if (Math.max(Math.abs(a[i]), Math.abs(a[i + 1]), Math.abs(a[i + 2])) > 5000 ||
      Math.hypot(a[i + V], a[i + V + 1], a[i + V + 2]) > 120 + ROUNDING ||
      Math.abs(Math.hypot(a[i + N], a[i + N + 1], a[i + N + 2]) - 1) > 0.001 ||
      Math.abs(a[i + YAW]) > 1000 || !Number.isInteger(a[i + FLAGS]) || a[i + FLAGS] < 0 ||
      a[i + FLAGS] > 23 || a[i + IMPACT] < 0 || a[i + IMPACT] > 1 ||
      a[i + LANDING] < 0 || a[i + LANDING] > 1) return false
  if (i === 0) return a[ARC] === 0
  return distance(a, i, i - STRIDE) <= 1 + ROUNDING
}

function distance(a: ArrayLike<number>, i: number, j: number) {
  return Math.hypot(a[i] - a[j], a[i + 1] - a[j + 1], a[i + 2] - a[j + 2])
}

// Preserve raw Echo samples but measure the rail from the last significant
// point, so sub-micrometre contact noise cannot build arc in place.
function nextArc(a: ArrayLike<number>, i: number, anchor: number) {
  const d = distance(a, i, anchor)
  return a[anchor + ARC] + (d < EPS ? 0 : d)
}

// Coordinates are bounded to ±5000 m. This integer key has no collisions in that range.
function cellKey(x: number, y: number, z: number) {
  return (x * 4096 + y) * 4096 + z
}

/** The exact fixed-tick Echo and its error-bounded arc table share one source. */
export class Trace {
  private readonly raw = new Float64Array(STRIDE * MAX_NODES)
  private readonly grid = new Map<number, number[]>()
  private readonly points: RailNode[] = []
  private readonly temp = new Vector3()
  private readonly target = new Vector3()
  private readonly rotation = new Quaternion()
  private startTick = 0
  private anchor = 0 // raw row offset of the last significant displacement
  count = 0
  frozen = false
  hash = OFFSET

  get nodes(): readonly RailNode[] { return this.points }
  get length() { return this.count ? this.raw[(this.count - 1) * STRIDE + ARC] : 0 }
  get duration() { return Math.max(0, this.count - 1) }
  get full() { return this.count >= MAX_NODES }
  cell(x: number, y: number, z: number) { return this.grid.get(cellKey(x, y, z)) }

  clear() {
    this.grid.clear()
    this.points.length = this.anchor = this.startTick = this.count = 0
    this.frozen = false
    this.hash = OFFSET
  }

  record(s: PlayerState): boolean {
    if (this.full || this.frozen || !Number.isSafeInteger(s.tick) || s.tick < 0 ||
        (this.count && s.tick !== this.startTick + this.count)) return false
    const a = this.raw
    const i = this.count * STRIDE
    s.position.toArray(a, i)
    s.velocity.toArray(a, i + V)
    s.normal.toArray(a, i + N)
    a[i + YAW] = s.yaw
    a[i + FLAGS] = +s.grounded | +s.riding << 1 | +s.boosting << 2 | (s.wall === 0 ? 0 : s.wall > 0 ? 1 : 2) << 3
    a[i + ARC] = i ? nextArc(a, i, this.anchor) : 0
    a[i + IMPACT] = s.impact
    a[i + LANDING] = s.landing
    if (!validRow(a, i)) return false
    if (!i) this.startTick = s.tick
    this.append()
    return true
  }

  private append() {
    const tick = this.count++
    const i = tick * STRIDE
    const a = this.raw
    if (!tick) this.hash = mix(this.hash, this.startTick)
    for (let j = i; j < i + STRIDE; j++) this.hash = mix(this.hash, a[j])
    if (!tick) return
    if (a[i + ARC] === a[this.anchor + ARC]) {
      // Close a pending chord at the onset of a stop. Long pauses cannot
      // push its interior samples out of the twelve-tick window.
      if (this.points.length && this.points[this.points.length - 1].arc < a[i + ARC])
        this.emit(this.anchor / STRIDE)
      return
    }
    this.anchor = i
    const end = this.target.fromArray(a, i)
    if (!this.points.length) {
      const start = this.temp.fromArray(a)
      this.emit(0, end.clone().sub(start).normalize())
      end.fromArray(a, i)
    }
    const prev = this.points[this.points.length - 1]
    const span = a[i + ARC] - prev.arc
    // A short reversal can fit within 2 cm yet lose the entire traveled
    // span. Split before it, even if the endpoints coincide.
    let split = prev.position.distanceToSquared(end) < (MIN_CHORD_RATIO * span) ** 2
    for (let j = Math.max(prev.tick + 1, tick - 12); !split && j < tick; j++) {
      const t = (a[j * STRIDE + ARC] - prev.arc) / span
      this.temp.lerpVectors(prev.position, end, t)
      const k = j * STRIDE
      const err = (this.temp.x - a[k]) ** 2 + (this.temp.y - a[k + 1]) ** 2 + (this.temp.z - a[k + 2]) ** 2
      split = err > ERROR * ERROR
    }
    if (split) this.emit(tick - 1)
    const last = this.points[this.points.length - 1]
    if (a[i + ARC] - last.arc >= 0.48 || tick - last.tick >= 12) this.emit(tick)
  }

  private emit(tick: number, initial?: Vector3) {
    const i = tick * STRIDE
    const position = new Vector3().fromArray(this.raw, i)
    const prev = this.points[this.points.length - 1]
    if (prev && this.raw[i + ARC] <= prev.arc) return
    const tangent = initial ?? position.clone().sub(prev.position).normalize()
    const arc = this.raw[i + ARC]
    const guide = this.target.fromArray(this.raw, i + N).projectOnPlane(tangent)
    const normal = new Vector3()
    if (!prev) {
      if (guide.lengthSq() < EPS) guide.set(1, 0, 0).projectOnPlane(tangent)
      if (guide.lengthSq() < EPS) guide.set(0, 0, 1).projectOnPlane(tangent)
      normal.copy(guide).normalize()
    } else {
      // Minimum-rotation transport avoids the world-up singularity on vertical
      // curves. Blend toward a valid surface orientation at a bounded roll rate.
      normal.copy(prev.normal)
      if (prev.tangent.dot(tangent) > -0.99999)
        normal.applyQuaternion(this.rotation.setFromUnitVectors(prev.tangent, tangent))
      normal.projectOnPlane(tangent).normalize()
      if (guide.lengthSq() > 0.1 && guide.normalize().dot(normal) > -0.2) {
        const roll = Math.atan2(this.temp.crossVectors(normal, guide).dot(tangent), normal.dot(guide))
        const limit = (arc - prev.arc) * 0.8
        normal.applyAxisAngle(tangent, clamp(roll, -limit, limit))
      }
      const key = this.segmentCell(prev.position, position)
      let bin = this.grid.get(key)
      if (!bin) this.grid.set(key, bin = [])
      bin.push(prev.id)
    }
    const center = position.clone().addScaledVector(normal, -RADIUS)
    this.points.push({ id: this.points.length, tick, arc, position, center, normal, tangent })
  }

  freeze() {
    if (this.frozen) return true
    if (!this.points.length) return false
    this.emit(this.anchor / STRIDE)
    if (this.points.length < 2) return false
    this.frozen = true
    this.hash = mix(this.hash, -1)
    return true
  }

  /** Interpolate actual positions and velocities, retaining stops and per-tick flags. */
  echo(tick: number, out: PlayerState) {
    if (!this.count) return 0
    const time = clamp(tick, 0, this.duration)
    const frame = Math.floor(time)
    const alpha = time - frame
    const i = frame * STRIDE
    const j = frame === this.duration ? i : i + STRIDE
    const a = this.raw
    out.tick = frame
    out.position.fromArray(a, i).lerp(this.temp.fromArray(a, j), alpha)
    out.velocity.fromArray(a, i + V).lerp(this.temp.fromArray(a, j + V), alpha)
    out.normal.fromArray(a, i + N).lerp(this.temp.fromArray(a, j + N), alpha)
    if (out.normal.lengthSq() < EPS) out.normal.fromArray(a, i + N)
    out.normal.normalize()
    const turn = a[j + YAW] - a[i + YAW]
    out.yaw = a[i + YAW] + Math.atan2(Math.sin(turn), Math.cos(turn)) * alpha
    out.grounded = !!(a[i + FLAGS] & 1)
    out.riding = !!(a[i + FLAGS] & 2)
    out.boosting = !!(a[i + FLAGS] & 4)
    out.wall = a[i + FLAGS] & 8 ? 1 : a[i + FLAGS] & 16 ? -1 : 0
    out.impact = lerp(a[i + IMPACT], a[j + IMPACT], alpha)
    out.landing = lerp(a[i + LANDING], a[j + LANDING], alpha)
    return lerp(a[i + ARC], a[j + ARC], alpha)
  }

  /** Earliest time the Echo reached this exact along-track distance. */
  tickAt(arc: number) {
    if (arc <= 0 || !this.count) return 0
    if (arc > this.length) return this.duration
    let lo = 0, hi = this.duration
    while (hi > lo + 1) {
      const mid = (lo + hi) >>> 1
      if (this.raw[mid * STRIDE + ARC] < arc) lo = mid
      else hi = mid
    }
    const a = this.raw[lo * STRIDE + ARC], b = this.raw[hi * STRIDE + ARC]
    return lo + (arc - a) / (b - a)
  }

  private segmentCell(from: Vector3, to: Vector3) {
    const mid = this.temp.lerpVectors(from, to, 0.5).divideScalar(CELL).floor()
    return cellKey(mid.x, mid.y, mid.z)
  }

  /** Session checkpoints only rewind the append-only tail. Public snapshots
   * remain detached. Discard these closures when replacing the live trace. */
  bookmark() {
    const { count, anchor, startTick, frozen, hash } = this
    const size = this.points.length
    return () => {
      if (count > this.count || size > this.points.length) throw Error('Stale trace checkpoint')
      while (this.points.length > size) {
        const end = this.points.pop()!
        const prev = this.points.at(-1)
        if (!prev) break
        const key = this.segmentCell(prev.position, end.position)
        const bin = this.grid.get(key)!
        bin.pop()
        if (!bin.length) this.grid.delete(key)
      }
      this.count = count
      this.anchor = anchor
      this.startTick = startTick
      this.frozen = frozen
      this.hash = hash
    }
  }

  snapshot(): TraceSnapshot {
    // A detached JSON array is needed for replay. Copy directly into a
    // pre-sized array to avoid iterator growth and temporary boxed values.
    const samples = new Array<number>(this.count * STRIDE)
    for (let i = 0; i < samples.length; i++) samples[i] = this.raw[i]
    return { startTick: this.startTick, samples, frozen: this.frozen }
  }

  truncate(count: number) {
    if (!Number.isInteger(count) || count < 0 || count > this.count) throw Error('Invalid trace length')
    const startTick = this.startTick
    this.clear()
    if (count) this.startTick = startTick
    while (this.count < count) this.append()
  }

  restore(snapshot: TraceSnapshot) {
    if (!snapshot || !Number.isSafeInteger(snapshot.startTick) || snapshot.startTick < 0 ||
        snapshot.startTick > Number.MAX_SAFE_INTEGER - MAX_NODES ||
        typeof snapshot.frozen !== 'boolean' || !Array.isArray(snapshot.samples) ||
        snapshot.samples.length % STRIDE || snapshot.samples.length > this.raw.length)
      throw Error('Invalid trace snapshot')
    const a = snapshot.samples
    let anchor = 0
    for (let i = 0; i < a.length; i += STRIDE) {
      if (!validRow(a, i) || (i > 0 && a[i + ARC] !== nextArc(a, i, anchor)))
        throw Error('Invalid trace sample')
      if (a[i + ARC] > a[anchor + ARC]) anchor = i
    }
    if (snapshot.frozen && !anchor) throw Error('Invalid frozen trace')
    this.raw.set(a)
    this.count = a.length / STRIDE
    this.startTick = snapshot.startTick
    this.truncate(this.count)
    if (snapshot.frozen && !this.freeze()) throw Error('Invalid frozen trace')
  }
}
