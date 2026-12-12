import { version as gameVersion } from '../../package.json'
import { TICK_RATE, type Input } from './player'
import { SIMULATION_VERSION, type SimulationSnapshot } from './snapshot'

const FORMAT = 2

function metadata(initialState: SimulationSnapshot, initialHash: number) {
  return {
    format: FORMAT, gameVersion, simulationVersion: SIMULATION_VERSION,
    levelId: initialState.levelId, tickRate: TICK_RATE, seed: null, // No random gameplay in M1.
    initialState, initialHash,
  }
}

/** Keep the start of the run replayable even when it runs long. */
export class InputRecording {
  private readonly capacity = TICK_RATE * 180
  private readonly axes = new Float64Array(this.capacity * 3)
  private readonly keys = new Uint8Array(this.capacity)
  private readonly hashes = new Uint32Array(this.capacity)
  metadata: ReturnType<typeof metadata>
  length = 0
  truncated = false

  constructor(initialState: SimulationSnapshot, initialHash: number) {
    this.metadata = metadata(initialState, initialHash)
  }

  get firstTick() { return this.metadata.initialState.player.tick + 1 }

  reset(initialState: SimulationSnapshot, initialHash: number) {
    this.metadata = metadata(initialState, initialHash)
    this.length = 0
    this.truncated = false
  }

  checkCompatibility(levelId: string) {
    const m = this.metadata
    if (m.format !== FORMAT || m.gameVersion !== gameVersion ||
        m.simulationVersion !== SIMULATION_VERSION || m.levelId !== levelId ||
        m.tickRate !== TICK_RATE || m.seed !== null)
      throw new Error('Incompatible replay metadata')
    if (this.truncated) throw new Error('Incomplete replay')
  }

  record(input: Input, hash: number) {
    if (this.length === this.capacity) {
      this.truncated = true
      return
    }
    const i = this.length++
    this.axes[i * 3] = input.forward
    this.axes[i * 3 + 1] = input.right
    this.axes[i * 3 + 2] = input.cameraYaw
    this.keys[i] = Number(input.sprint) | Number(input.jump) << 1 |
      Number(input.interact) << 2 | Number(!!input.manualLook) << 3
    this.hashes[i] = hash
  }

  /** Tick numbers remain absolute when starting from a restored checkpoint. */
  read(tick: number) {
    const i = tick - this.firstTick
    if (!Number.isInteger(tick) || i < 0 || i >= this.length) throw new RangeError('Unrecorded tick')
    const input: Input = {
      forward: this.axes[i * 3],
      right: this.axes[i * 3 + 1],
      cameraYaw: this.axes[i * 3 + 2],
      sprint: Boolean(this.keys[i] & 1),
      jump: Boolean(this.keys[i] & 2),
      interact: Boolean(this.keys[i] & 4),
      manualLook: Boolean(this.keys[i] & 8),
    }
    return { tick, input, hash: this.hashes[i] }
  }
}
