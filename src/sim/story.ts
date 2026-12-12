import { Vector3 } from 'three'
import { checkpoints, corruption, drop, route } from '../world/arena'
import { drive, heat, inCoolant, steer } from './drive'
import type { Physics } from './physics'
import { STEP, TICK_RATE, type PlayerState, type Motor, type Input } from './player'
import { Trace, RailRide, type TraceSnapshot, type RideSnapshot } from './rail'

const phases = ['boot', 'create', 'purge', 'survive', 'finished'] as const
const lessons = ['wake', 'run', 'jump', 'mount', 'drive'] as const
type Phase = typeof phases[number]
type Lesson = typeof lessons[number]
export interface StorySnapshot {
  phase: Phase
  tutorial: Lesson
  checkpoint: number
  retries: number
  failure: string
  lane: number
  echoTick: number
  trace: TraceSnapshot
  ride: RideSnapshot
}

const controls = (): Input => ({
  forward: 0, right: 0, cameraYaw: 0, interact: false, jump: false, sprint: false,
})

/** Only the host changes modes. Inside a run every transition follows a simulation tick. */
export class Story {
  phase: Phase = 'boot'
  tutorial: Lesson = 'wake'
  checkpoint = 0
  retries = 0
  failure = ''
  echoTick = 0
  cooling = false
  private lane = 0
  private readonly input = controls()
  private readonly previous = new Vector3()
  readonly trace = new Trace()
  readonly ride = new RailRide(this.trace)

  constructor(private readonly state: PlayerState) {}

  get purged() { return this.phase !== 'boot' && this.phase !== 'create' }
  get delta() { return (this.trace.tickAt(this.ride.arc) - this.echoTick) * STEP }

  get guide() {
    const { x, y, z } = this.state.position
    for (const scan of corruption) {
      if (scan.purged !== this.purged || Math.abs(scan.x - x) > 10 || z > scan.z || z < scan.z - 70) continue
      if (scan.purged) return this.state.normal.y < 0 ? 'Stay inverted · Clear the scan' : 'Red scan · Hold Q or E to invert'
      return scan.z - z <= this.state.velocity.z * 0.49 ?
        'Space · Jump the red fault now' : 'Red fault ahead · Jump or steer around it'
    }
    if (this.state.overheated && !this.purged && this.lane < 12) return 'Overclock locked · Coast to cool'
    if (this.cooling) return 'Cooling channel · Core venting'
    if (this.phase === 'boot') return z > 70 ? 'Reach the write gate · W to accelerate' : 'Stay centered · Enter the write gate'
    if (this.purged) {
      if (!this.ride.attached) return 'Link open · Steer toward a strand'
      if (this.ride.arc < 95 && y > 5) {
        if (z > drop.start) return 'W to grind · Hold Q or E to invert for shortcut'
        if (z > drop.end && this.state.normal.y < -0.8) {
          // Only cue a drop if the player's own trace passes below their
          // estimated ballistic landing. The actual catch uses the sweep.
          const v = this.state.velocity
          const vy = v.y - 4
          const t = (vy + Math.sqrt(vy * vy + 48 * y)) / 24
          const landingX = x + v.x * t, landingZ = z + v.z * t
          for (const node of this.trace.nodes) {
            const p = node.position
            if (Math.abs(p.y) < 0.5 && Math.abs(p.x - landingX) < 0.5 && Math.abs(p.z - landingZ) < 0.5)
              return 'Space now · Drop onto the lower strand'
          }
        }
      }
      if (this.trace.length - this.ride.arc < 110) return 'Cross the Quantum Gate · Hold W'
      return 'Follow your trace · Beat the Memory Echo'
    }
    if (this.lane === 1 && z < -55 && z > -98) return 'Hold D for jump · Center for safe path'
    if (this.lane === 1 && z > -94) return 'Write a trace · Center to align the shortcut'
    if (this.state.wall) return 'Wall link · Space to kick off'
    if (this.lane === 1 && z > -153) return 'Optional · Steer left onto the violet wall'
    if (this.lane === 7) return 'Match your upper strand · Keep centered'
    if (this.lane >= 12) return 'Align with your trace · Q or E after purge'
    if (this.lane === 11 && Math.abs(x - 64) < 9) return 'ARCHITECT detected · Return to the gate'
    return 'Write your path · Follow the cyan arrows'
  }

  private progress() {
    const { phase, tutorial, checkpoint, retries, failure, lane, echoTick } = this
    return { phase, tutorial, checkpoint, retries, failure, lane, echoTick }
  }

  bookmark() {
    const progress = this.progress()
    const ride = this.ride.snapshot()
    const rewind = this.trace.bookmark()
    return () => {
      rewind()
      Object.assign(this, progress)
      this.ride.restore(ride)
      this.cooling = inCoolant(this.state) && this.state.riding
    }
  }

  snapshot(): StorySnapshot {
    return { ...this.progress(), trace: this.trace.snapshot(), ride: this.ride.snapshot() }
  }

  restore(data: StorySnapshot, player: PlayerState) {
    if (!data || !phases.includes(data.phase) || !lessons.includes(data.tutorial) ||
        ![data.lane, data.echoTick, data.checkpoint, data.retries].every(n =>
          Number.isSafeInteger(n) && n >= 0 && n <= 0x7fffffff) ||
        data.lane >= route.length || data.checkpoint > 11 || typeof data.failure !== 'string' ||
        data.failure.length > 128 || (data.phase === 'finished') !== player.finished)
      throw Error('Invalid story snapshot')
    const { phase, tutorial, checkpoint, retries, failure, lane, echoTick } = data
    Object.assign(this, { phase, tutorial, checkpoint, retries, failure, lane, echoTick })
    this.trace.restore(data.trace)
    this.ride.restore(data.ride)
    if ((this.trace.frozen !== this.purged && !player.failed) ||
        (phase === 'boot' && (checkpoint > 3 || lane !== 0)) ||
        (phase === 'create' && (checkpoint < 4 || checkpoint > 10 || !lane)) ||
        (phase === 'purge' && echoTick >= TICK_RATE * 1.5) ||
        (phase === 'survive' && echoTick < TICK_RATE * 1.5) ||
        (phase === 'finished' && !this.ride.ended) ||
        (this.purged && !player.riding) ||
        (player.rail !== 'free' && player.grounded) ||
        (this.ride.attached && (!this.purged || !player.riding)) ||
        (phase === 'boot') !== !this.trace.count ||
        (player.rail !== 'free') !== this.ride.attached ||
        (this.purged ? checkpoint !== 11 : echoTick !== 0) ||
        (this.trace.count && !player.failed && data.trace.startTick + this.trace.duration + echoTick !== player.tick))
      throw Error('Inconsistent story snapshot')
    this.cooling = inCoolant(player) && player.riding
  }

  hash(h: number) {
    h = Math.imul(h ^ this.trace.hash, 16777619)
    h = Math.imul(h ^ this.ride.hash, 16777619)
    h = Math.imul(h ^ this.echoTick, 16777619)
    h = Math.imul(h ^ this.retries, 16777619)
    return (h ^ phases.indexOf(this.phase) ^ lessons.indexOf(this.tutorial) << 4 ^
      this.lane << 8 ^ this.checkpoint << 16) >>> 0
  }

  private fail(reason: string) {
    this.failure = reason
    this.state.integrity = 0
  }

  private boot() {
    const s = this.state
    const { z } = s.position
    if (this.tutorial === 'wake' && z < 445) this.tutorial = 'run'
    if (this.tutorial === 'run' && z < 375 && this.input.sprint) {
      this.tutorial = 'jump'
      this.checkpoint = 1
    }
    if (this.tutorial === 'jump' && z < 358 && s.grounded && s.jumpTick >= 0) {
      this.tutorial = 'mount'
      this.checkpoint = 2
    }
    if (s.riding && this.tutorial === 'mount') {
      this.tutorial = 'drive'
      this.checkpoint = 3
    }
    if (z <= 0) {
      if (!s.riding || !s.grounded || Math.abs(s.position.x) > 0.68) {
        this.fail('Write gate missed · Ride through the center')
        return
      }
      this.phase = 'create'
      this.checkpoint = 4
      this.lane = 1
      this.trace.record(s)
    }
  }

  private create(physics: Physics) {
    const s = this.state
    if (!this.trace.record(s)) {
      this.fail(this.trace.full ? 'Trace capacity reached · Restart recording' : 'Invalid trace')
      return
    }
    const gate = checkpoints[this.checkpoint - 4]
    const { x, y, z } = s.position
    if (gate && Math.abs(gate.x - x) < 9.2 && Math.abs(gate.y - y) < 4.5 &&
        Math.abs(gate.z - z) < 1 && (gate.z - z) * Math.cos(gate.heading) >= 0) {
      this.checkpoint++
    }
    if (this.lane === 13 && z <= 0) {
      if (this.checkpoint !== 10 || !s.grounded || !this.trace.freeze() || !this.ride.attach(s, 0, physics.clear)) {
        this.fail('Link missed · Align with the start of your trace')
        return
      }
      s.rail = 'attached'
      this.phase = 'purge'
      this.checkpoint = 11
      physics.setPurged(true)
    }
  }

  private survive(physics: Physics) {
    const { state: s, ride, input } = this
    this.echoTick++
    if (this.echoTick >= TICK_RATE * 1.5) this.phase = 'survive'
    const angle = ride.angle
    if (ride.attached && !ride.step(s, input, input.rotate, physics.clear)) {
      this.fail('Data corruption · Rail obstructed')
      return
    }
    if (!ride.attached) {
      this.previous.copy(s.position)
      // Keep the tangent impulse. Lateral correction is limited to 7 m/s².
      s.velocity.x += Math.cos(s.yaw) * input.right * 7 * STEP
      s.velocity.z -= Math.sin(s.yaw) * input.right * 7 * STEP
      s.velocity.y -= 24 * STEP
      physics.move(s)
      ride.capture(s, this.previous, physics.clear)
    }
    s.rail = !ride.attached ? 'free' : angle !== ride.angle ? 'rotating' : 'attached'
    if (ride.ended) {
      const { x, y, z } = s.position
      if (Math.abs(x) < 3 && Math.abs(z) < 1 && Math.abs(y - 8) < 2) {
        s.finished = true
        this.phase = 'finished'
      } else this.fail('Quantum Gate missed')
    }
  }

  step(input: Input, motor: Motor, physics: Physics) {
    const s = this.state
    const action = Object.assign(this.input, input)
    action.rotate = input.rotate ?? 0
    action.steeringAssist = input.steeringAssist ?? true
    action.manualLook = !!input.manualLook
    action.interact = input.interact && this.tutorial === 'mount' && s.position.z <= 300
    if (s.overheated) action.sprint = false
    const startZ = s.position.z
    if (this.purged) this.survive(physics)
    else {
      if (s.riding) {
        this.lane = steer(s, this.lane, action)
        // A lower cruise throttle leaves room for learning and route choices.
        if (!action.sprint && action.forward > 0) action.forward *= 0.6
      }
      drive(s, action, motor, physics)
      if (this.phase === 'boot') this.boot()
      else this.create(physics)
    }
    const p = s.position
    for (const scan of corruption) {
      if (this.purged !== scan.purged || startZ >= scan.z || p.z < scan.z ||
          Math.abs(p.x - scan.x) > scan.halfWidth + 0.34) continue
      const head = p.y + 1.65 * s.normal.y
      if (Math.min(p.y, head) <= scan.high && Math.max(p.y, head) >= scan.low) {
        s.impact = 1
        s.integrity = Math.max(0, s.integrity - 25)
        if (s.failed) this.fail('Data corruption · Scan breach')
      }
    }
    this.cooling = inCoolant(s) && s.riding
    heat(s, this.cooling)
    if (s.position.y < -12) this.fail('Data corruption · Signal lost in the void')
  }
}
