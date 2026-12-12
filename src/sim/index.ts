import type { Vector3 } from 'three'
import type { Solid } from '../world/layout'
import type { Physics } from './physics'
import { type Input, Motor, PlayerState, STEP } from './player'
import { InputRecording } from './recording'
import { capture, hashState, restoreSnapshot, type SimulationSnapshot } from './snapshot'

export { type Input, PlayerState, STEP, TICK_RATE } from './player'
export { SIMULATION_VERSION, type SimulationSnapshot } from './snapshot'

export async function createSimulation(solids: readonly Solid[], levelId = 'memory-vault') {
  // Loading the wasm-backed module here keeps bootstrap errors recoverable.
  const { Physics } = await import('./physics')
  return new Simulation(new Physics(solids), levelId)
}

export class Simulation {
  readonly state = new PlayerState()
  readonly recording: InputRecording
  private readonly spawn: SimulationSnapshot
  private readonly motor = new Motor()
  paused = false

  constructor(private readonly physics: Physics, private readonly levelId: string) {
    this.spawn = this.snapshot()
    this.recording = new InputRecording(this.snapshot(), this.hash())
  }

  step(input: Input) {
    const s = this.state
    if (this.paused || s.failed) return
    // Fixtures and future checkpoint loaders can initialize a non-default spawn.
    if (!this.recording.length) this.recording.reset(this.snapshot(), this.hash())
    s.tick++
    s.impact = Math.max(0, s.impact - STEP * 4)
    s.landing = Math.max(0, s.landing - STEP * 4)
    this.motor.advance(s, input)
    this.physics.move(s)
    if (s.position.y < -12) s.integrity = 0
    if (s.failed) s.boosting = false
    if (!this.recording.truncated) this.recording.record(input, this.hash())
  }

  cameraDistance(origin: Vector3, direction: Vector3, max: number) {
    return this.physics.cameraDistance(origin, direction, max)
  }

  hash() { return hashState(this.state, this.motor.memory) }

  snapshot() { return capture(this.levelId, this.state, this.motor.memory) }

  restore(snapshot: SimulationSnapshot) {
    restoreSnapshot(snapshot, this.levelId, this.state, this.motor.memory)
    this.recording.reset(this.snapshot(), this.hash())
  }

  reset() { this.restore(this.spawn) }

  /** Replay on a separate simulation using the actual collision world and motor. */
  verifyReplay(source: InputRecording) {
    if (this.paused || source === this.recording) throw new Error('Use a separate running simulation')
    source.checkCompatibility(this.levelId)
    this.restore(source.metadata.initialState)
    const initial = this.hash()
    if (initial !== source.metadata.initialHash)
      return { ok: false, tick: this.state.tick, expected: source.metadata.initialHash, actual: initial }
    for (let i = 0; i < source.length; i++) {
      const { tick, input, hash } = source.read(source.firstTick + i)
      this.step(input)
      const actual = this.hash()
      if (this.state.tick !== tick || actual !== hash)
        return { ok: false, tick, expected: hash, actual }
    }
    return { ok: true, tick: this.state.tick }
  }

  dispose() {
    this.physics.dispose()
  }
}
