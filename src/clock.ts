/** Discard time spent in background tabs and cap catch-up on slow hardware. */
export class Clock {
  private remaining = 0
  constructor(readonly interval: number) {}

  reset() { this.remaining = 0 }

  advance(seconds: number, paused: boolean, tick: () => void) {
    if (!paused) {
      this.remaining += Math.min(0.15, Math.max(seconds, 0))
      while (this.remaining + 1e-10 >= this.interval) {
        tick()
        this.remaining -= this.interval
      }
    }
    return Math.max(0, this.remaining / this.interval)
  }
}
