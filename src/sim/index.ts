import type { Vector3 } from 'three'
import type { Solid } from '../world/layout'
import type { Physics } from './physics'
import { type Input, Motor, PlayerState, STEP } from './player'
import { InputRecording } from './recording'
import { Story } from './story'
import { capture, levelRevision, hashState, restoreSnapshot, type SimulationSnapshot } from './snapshot'

export { type Input, PlayerState, STEP, TICK_RATE } from './player'
export { SIMULATION_VERSION, type SimulationSnapshot } from './snapshot'

export async function createSimulation(solids: readonly Solid[], levelId = 'memory-vault') {
  // Loading the wasm-backed module here keeps bootstrap errors recoverable.
  const { Physics } = await import('./physics')
  return new Simulation(new Physics(solids), levelId, levelRevision(solids))
}

export class Simulation {
  readonly state = new PlayerState()
  readonly recording: InputRecording
  private readonly spawn: SimulationSnapshot
  private readonly motor = new Motor()
  paused = false

  story?: Story
  private checkpoint?: () => void
  private gate?: () => void

  constructor(private readonly physics: Physics, private readonly levelId: string, private readonly revision: string) {
    if (levelId === 'first-trace') {
      this.story = new Story(this.state)
      this.state.position.set(0, 8, 480)
    }
    this.spawn = this.snapshot()
    this.recording = new InputRecording(this.snapshot(), this.hash())
  }

  step(input: Input) {
    const s = this.state
    if (this.paused || s.failed || s.finished) return
    // Fixtures and future checkpoint loaders can initialize a non-default spawn.
    if (!this.recording.length && (!this.story?.retries || this.recording.metadata.initialHash !== this.hash()))
      this.recording.reset(this.snapshot(), this.hash())
    s.tick++
    s.impact = Math.max(0, s.impact - STEP * 4)
    s.landing = Math.max(0, s.landing - STEP * 4)
    if (this.story) {
      const before = this.story.checkpoint
      this.story.step(input, this.motor, this.physics)
      if (!s.failed && this.story.checkpoint !== before) {
        const pose = capture(this.levelId, s, this.motor.memory, this.revision)
        const rewind = this.story.bookmark()
        this.checkpoint = () => {
          restoreSnapshot(pose, this.levelId, s, this.motor.memory, this.revision)
          rewind()
          this.physics.setPurged(this.story!.purged)
        }
        if (this.story.checkpoint === 4) this.gate = this.checkpoint
      }
    } else {
      this.motor.advance(s, input)
      this.physics.move(s)
    }
    if (s.position.y < -12) s.integrity = 0
    if (s.failed) s.boosting = false
    if (!this.recording.truncated) this.recording.record(input, this.hash())
  }

  cameraDistance(origin: Vector3, direction: Vector3, max: number) {
    return this.physics.cameraDistance(origin, direction, max)
  }

  hash() {
    const hash = hashState(this.state, this.motor.memory)
    return this.story?.hash(hash) ?? hash
  }

  snapshot() {
    const data = capture(this.levelId, this.state, this.motor.memory, this.revision)
    if (this.story) data.story = this.story.snapshot()
    return data
  }

  restore(snapshot: SimulationSnapshot) {
    if (!!snapshot.story !== !!this.story) throw Error('Incompatible story mode')
    // Validate the complete packet in isolation before publishing a new world.
    if (snapshot.story) {
      const scratch = new PlayerState()
      restoreSnapshot(snapshot, this.levelId, scratch, new Motor().memory, this.revision)
      const candidate = new Story(this.state)
      candidate.restore(snapshot.story, scratch)
      this.story = candidate
    }
    restoreSnapshot(snapshot, this.levelId, this.state, this.motor.memory, this.revision)
    if (this.story) this.physics.setPurged(this.story.purged)
    this.checkpoint = this.gate = undefined
    this.recording.reset(this.snapshot(), this.hash())
  }

  retry() {
    if (!this.story) return this.reset()
    const retries = this.story.retries + 1
    if (this.story.trace.full && !this.story.purged) this.checkpoint = this.gate
    if (this.checkpoint) this.checkpoint()
    else this.reset()
    this.story.retries = retries
    this.recording.reset(this.snapshot(), this.hash())
  }

  reset() { this.restore(this.spawn) }

  /** Replay on a separate simulation using the actual collision world and motor. */
  verifyReplay(source: InputRecording) {
    if (this.paused || source === this.recording) throw new Error('Use a separate running simulation')
    source.checkCompatibility(this.levelId, this.revision)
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
