const MAX_FRAME = 0.15
const EPSILON = 1e-10
type TimingFault = 'retry' | 'stall' | 'pause' | 'invalid-time' | 'input-overflow' | 'failure' | 'recording-full'
type Tick = (activeSeconds: number) => void

/** Physics consumes a bounded budget. A future record must use elapsedSeconds
 * and check eligibility, even when the sandbox continues after a stall. */
export class Clock {
  private remaining = 0
  private steps = 0
  private stopped = false
  private lastMs: number | null = null
  private originMs = 0
  elapsedSeconds = 0
  discardedSeconds = 0
  invalidReason: TimingFault | null = null

  constructor(readonly interval: number) {
    if (!Number.isFinite(interval) || interval <= 0) throw new RangeError('Invalid tick interval')
  }

  get simulationSeconds() { return this.steps * this.interval }
  get eligible() { return this.invalidReason === null }
  get alpha() { return this.stopped ? 1 : Math.max(0, this.remaining / this.interval) }

  invalidate(reason: TimingFault) {
    this.invalidReason ??= reason
    if (reason === 'failure') this.stopped = true
  }

  finish() { this.stopped = true }

  retry() {
    this.invalidate('retry')
    this.discardedSeconds += this.remaining
    this.remaining = 0
    this.stopped = false
    this.lastMs = null
  }

  reset() {
    this.steps = this.remaining = this.elapsedSeconds = this.discardedSeconds = 0
    this.stopped = false
    this.invalidReason = this.lastMs = null
    this.originMs = 0
  }

  resume(nowMs: number) {
    this.lastMs = nowMs
    this.originMs = nowMs - this.elapsedSeconds * 1000
  }

  /** Map a fixed tick boundary to the same time origin as DOM event timestamps. */
  deadlineMs(activeSeconds: number) {
    return this.originMs + activeSeconds * 1000
  }

  advanceTo(nowMs: number, tick: Tick) {
    if (this.lastMs === null || this.stopped) return this.alpha
    const seconds = (nowMs - this.lastMs) / 1000
    if (Number.isFinite(seconds) && seconds >= 0) this.lastMs = nowMs
    return this.advance(seconds, false, tick)
  }

  pause(nowMs: number, tick: Tick) {
    if (this.lastMs === null) return
    this.advanceTo(nowMs, tick)
    this.invalidate('pause')
    this.lastMs = null
  }

  advance(seconds: number, paused: boolean, tick: Tick) {
    if (paused || this.stopped) return this.alpha
    if (!Number.isFinite(seconds) || seconds < 0) {
      this.invalidate('invalid-time')
      return this.alpha
    }
    this.elapsedSeconds += seconds
    if (seconds > MAX_FRAME) {
      this.discardedSeconds += seconds - MAX_FRAME
      this.invalidate('stall')
    }
    this.remaining += Math.min(MAX_FRAME, seconds)
    while (this.remaining + EPSILON >= this.interval) {
      this.remaining = Math.max(0, this.remaining - this.interval)
      this.steps++
      // Skip the oldest part of a stall. Recent input still lands on its tick.
      tick(this.elapsedSeconds - this.remaining)
      if (this.stopped) {
        this.elapsedSeconds -= this.remaining
        this.remaining = 0
        break
      }
    }
    return this.alpha
  }
}
