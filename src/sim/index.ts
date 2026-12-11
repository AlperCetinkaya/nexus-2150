import type { Vector3 } from 'three'
import type { Solid } from '../world/layout'
import { createPhysics, type Physics } from './physics'
import { type Input, Motor, PlayerState, STEP } from './player'
import { InputRecording } from './recording'

export { type Input, PlayerState, STEP, TICK_RATE } from './player'

export async function createSimulation(solids: readonly Solid[]) {
  return new Simulation(await createPhysics(solids))
}

export class Simulation {
  readonly state = new PlayerState()
  readonly recording = new InputRecording()
  private readonly motor = new Motor()
  paused = false

  constructor(private readonly physics: Physics) {}

  step(input: Input) {
    const s = this.state
    if (this.paused || s.failed) return
    s.tick++
    s.impact = Math.max(0, s.impact - STEP * 4)
    s.landing = Math.max(0, s.landing - STEP * 4)
    this.motor.advance(s, input)
    this.physics.move(s)
    if (s.position.y < -12) s.integrity = 0
    if (s.failed) s.boosting = false
    this.recording.record(input, s)
  }

  cameraDistance(origin: Vector3, direction: Vector3, max: number) {
    return this.physics.cameraDistance(origin, direction, max)
  }

  reset() {
    Object.assign(this.state, new PlayerState())
    this.motor.reset()
    this.recording.reset()
  }

  dispose() {
    this.physics.dispose()
  }
}
