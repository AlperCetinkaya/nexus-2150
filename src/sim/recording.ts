import { TICK_RATE, type Input, type PlayerState } from './player'

// Local diagnostic checksum for replay comparisons within the same build.
function mix(hash: number, value: number) {
  return Math.imul(hash ^ Math.round(value * 10_000), 16777619)
}

function hashState(state: PlayerState) {
  const p = state.position
  const v = state.velocity
  let hash = mix(2166136261, state.tick)
  hash = mix(mix(mix(hash, p.x), p.y), p.z)
  hash = mix(mix(mix(hash, v.x), v.y), v.z)
  hash = mix(mix(hash, state.yaw), state.integrity)
  return (hash ^ Number(state.grounded) ^ (Number(state.riding) << 1)) >>> 0
}

/** Keep the start of the run replayable from spawn, even when it runs long. */
export class InputRecording {
  readonly version = 1
  private readonly capacity = TICK_RATE * 180
  private readonly axes = new Float64Array(this.capacity * 3)
  private readonly keys = new Uint8Array(this.capacity)
  private readonly hashes = new Uint32Array(this.capacity)
  length = 0
  truncated = false

  reset() {
    this.length = 0
    this.truncated = false
  }

  record(input: Input, state: PlayerState) {
    if (this.length === this.capacity) {
      this.truncated = true
      return
    }
    const i = this.length++
    this.axes[i * 3] = input.forward
    this.axes[i * 3 + 1] = input.right
    this.axes[i * 3 + 2] = input.cameraYaw
    this.keys[i] = Number(input.sprint) | Number(input.jump) << 1 | Number(input.interact) << 2
    this.hashes[i] = hashState(state)
  }

  read(tick: number) {
    if (!Number.isInteger(tick) || tick < 1 || tick > this.length) throw new RangeError('Unrecorded tick')
    const i = tick - 1
    const input: Input = {
      forward: this.axes[i * 3],
      right: this.axes[i * 3 + 1],
      cameraYaw: this.axes[i * 3 + 2],
      sprint: Boolean(this.keys[i] & 1),
      jump: Boolean(this.keys[i] & 2),
      interact: Boolean(this.keys[i] & 4),
    }
    return { input, hash: this.hashes[i] }
  }
}
