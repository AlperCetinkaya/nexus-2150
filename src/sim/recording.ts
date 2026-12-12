import { version as gameVersion } from '../../package.json'
import { TICK_RATE, type Input } from './player'
import { SIMULATION_VERSION, type SimulationSnapshot } from './snapshot'

const FORMAT = 3

function metadata(initialState: SimulationSnapshot, initialHash: number) {
  return {
    format: FORMAT, gameVersion, simulationVersion: SIMULATION_VERSION,
    levelId: initialState.levelId, levelRevision: initialState.levelRevision,
    tickRate: TICK_RATE, seed: null, // The motor and course have no gameplay RNG.
    initialState, initialHash,
  }
}

/** Keep the start of the run replayable even when it runs long. */
export class InputRecording {
  private readonly axes: Float64Array
  private readonly keys: Uint8Array
  private readonly hashes: Uint32Array
  metadata: ReturnType<typeof metadata>
  length = 0
  truncated = false

  constructor(initialState: SimulationSnapshot, initialHash: number) {
    this.metadata = metadata(initialState, initialHash)
    const capacity = TICK_RATE * 60 * (initialState.levelId === 'first-trace' ? 8 : 3)
    this.axes = new Float64Array(capacity * 4)
    this.keys = new Uint8Array(capacity)
    this.hashes = new Uint32Array(capacity)
  }

  get firstTick() { return this.metadata.initialState.player.tick + 1 }

  reset(initialState: SimulationSnapshot, initialHash: number) {
    this.metadata = metadata(initialState, initialHash)
    this.length = 0
    this.truncated = false
  }

  checkCompatibility(levelId: string, revision: string) {
    const m = this.metadata
    if (m.format !== FORMAT || m.gameVersion !== gameVersion ||
        m.simulationVersion !== SIMULATION_VERSION || m.levelId !== levelId ||
        m.levelRevision !== revision || m.tickRate !== TICK_RATE || m.seed !== null ||
        !Number.isInteger(m.initialHash) || m.initialHash < 0 || m.initialHash > 0xffffffff)
      throw new Error('Incompatible replay metadata')
    if (this.truncated || !Number.isInteger(this.length) || this.length < 0 || this.length > this.keys.length)
      throw new Error('Incomplete replay')
  }

  record(input: Input, hash: number) {
    if (this.length >= this.keys.length) {
      this.truncated = true
      return
    }
    const i = this.length++
    this.axes[i * 4] = input.forward
    this.axes[i * 4 + 1] = input.right
    this.axes[i * 4 + 2] = input.cameraYaw
    this.axes[i * 4 + 3] = input.rotate ?? 0
    // Store the opt-out so older input rows retain their assisted behavior.
    this.keys[i] = Number(input.sprint) | Number(input.jump) << 1 |
      Number(input.interact) << 2 | Number(!!input.manualLook) << 3 |
      Number(input.steeringAssist === false) << 4
    this.hashes[i] = hash
  }

  /** Tick numbers remain absolute when starting from a restored checkpoint. */
  read(tick: number) {
    const i = tick - this.firstTick
    if (!Number.isInteger(tick) || i < 0 || i >= this.length) throw new RangeError('Unrecorded tick')
    const input: Input = {
      forward: this.axes[i * 4],
      right: this.axes[i * 4 + 1],
      cameraYaw: this.axes[i * 4 + 2],
      rotate: this.axes[i * 4 + 3],
      sprint: Boolean(this.keys[i] & 1),
      jump: Boolean(this.keys[i] & 2),
      interact: Boolean(this.keys[i] & 4),
      manualLook: Boolean(this.keys[i] & 8),
      steeringAssist: !(this.keys[i] & 16),
    }
    return { tick, input, hash: this.hashes[i] }
  }
}
