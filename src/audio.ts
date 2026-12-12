import type { PlayerState } from './sim'

function gain(bus: AudioNode, level: number) {
  const node = bus.context.createGain()
  node.gain.value = level
  node.connect(bus)
  return node
}

// Sources are stopped on the audio clock so frame stalls never prolong a hit.
function strike(bus: AudioNode, hz: number, endHz: number, level: number,
                duration: number, delay = 0, type: OscillatorType = 'sine') {
  const ctx = bus.context
  const start = ctx.currentTime + delay
  const envelope = gain(bus, 0)
  envelope.gain.setValueAtTime(0, start)
  envelope.gain.linearRampToValueAtTime(level, start + 0.004)
  envelope.gain.exponentialRampToValueAtTime(0.00001, start + duration)
  const osc = ctx.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(hz, start)
  osc.frequency.exponentialRampToValueAtTime(endHz, start + duration * 0.72)
  osc.connect(envelope)
  osc.start(start)
  osc.stop(start + duration)
  return osc
}

function drone(bus: AudioNode, hz: number, level: number) {
  const osc = bus.context.createOscillator()
  osc.frequency.value = hz
  osc.connect(gain(bus, level))
  osc.start()
  return osc.frequency
}

function pan(bus: AudioNode, amount: number) {
  const node = bus.context.createStereoPanner()
  node.pan.value = amount
  node.connect(bus)
  return node
}

function createMixer(ctx: AudioContext) {
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -8
  limiter.knee.value = 6
  limiter.connect(ctx.destination)
  const master = gain(limiter, 0)
  const music = gain(master, 0)
  const effects = gain(master, 0)

  // Machinery and slow beats between the slightly detuned fifths of a D pedal.
  drone(effects, 73.42, 0.048)
  drone(effects, 147.2, 0.016)
  drone(pan(music, -0.72), 110, 0.032)
  drone(pan(music, 0.72), 110.21, 0.032)
  drone(music, 220, 0.012)

  const motor = gain(effects, 0)
  const engine = drone(motor, 78, 0.15)
  const coil = drone(motor, 157, 0.046)

  // One reusable noise bed. The air intake opens with speed.
  const hiss = ctx.createBufferSource()
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  hiss.buffer = buffer
  hiss.loop = true
  const wind = gain(effects, 0)
  const intake = ctx.createBiquadFilter()
  intake.type = 'lowpass'
  intake.Q.value = 0.7
  hiss.connect(intake).connect(wind)
  hiss.start()
  const left = pan(effects, -0.21)
  const right = pan(effects, 0.21)
  return { ctx, master, music, effects, motor, engine, coil, wind, intake, left, right }
}

const motif = [293.66, 440, 587.33, 659.26, 523.25, 440, 392, 329.63]

export class Sound {
  private mixer?: ReturnType<typeof createMixer>
  private readonly cues = new Set<OscillatorNode>()
  private master = 0.65
  private music = 0.55
  private effects = 0.85
  private nextNote = 0
  private note = 0
  private nextMix = 0
  private tick = -1
  private riding = false
  private boosting = false
  private failed = false
  private impact = 0
  private landing = 0
  private stride = 0
  private left = false

  unlock() {
    if (typeof AudioContext === 'undefined') return
    if (!this.mixer) {
      let ctx: AudioContext | undefined
      try {
        ctx = new AudioContext()
        this.mixer = createMixer(ctx)
      } catch {
        // A partially built graph may already have running oscillators.
        void ctx?.close().catch(() => {})
        return
      }
      this.setVolume(this.master, this.music, this.effects)
    }
    void this.mixer.ctx.resume().catch(() => {})
  }

  pause() {
    void this.mixer?.ctx.suspend().catch(() => {})
  }

  setVolume(master: number, music: number, effects: number) {
    this.master = master
    this.music = music
    this.effects = effects
    const mix = this.mixer
    if (!mix) return
    const now = mix.ctx.currentTime
    mix.master.gain.setTargetAtTime(master, now, 0.015)
    mix.music.gain.setTargetAtTime(music, now, 0.015)
    mix.effects.gain.setTargetAtTime(effects, now, 0.015)
  }

  private effect(bus: AudioNode, hz: number, endHz: number, level: number,
                 duration: number, delay = 0, type: OscillatorType = 'sine') {
    const osc = strike(bus, hz, endHz, level, duration, delay, type)
    this.cues.add(osc)
    osc.onended = () => { this.cues.delete(osc) }
  }

  /** Clear run-specific sounds without restarting the music or resuming a paused context. */
  reset() {
    this.tick = -1
    this.failed = this.riding = this.boosting = this.left = false
    this.nextMix = this.impact = this.landing = this.stride = 0
    const mix = this.mixer
    if (!mix) return
    const now = mix.ctx.currentTime
    for (const osc of this.cues) {
      osc.onended = null
      osc.disconnect()
      osc.stop(now)
    }
    this.cues.clear()
    mix.motor.gain.setValueAtTime(0, now)
    mix.engine.setValueAtTime(78, now)
    mix.coil.setValueAtTime(159, now)
    mix.wind.gain.setValueAtTime(0.025, now)
    mix.intake.frequency.setValueAtTime(310, now)
  }

  click() {
    if (!this.mixer) return
    this.effect(this.mixer.effects, 880, 880, 0.09, 0.09)
    this.effect(this.mixer.effects, 1320, 1320, 0.06, 0.12, 0.035)
  }

  update(state: PlayerState, dt: number) {
    const mix = this.mixer
    if (!mix) return
    const now = mix.ctx.currentTime
    if (state.tick < this.tick) this.reset()
    const fx = mix.effects
    const speed = Math.hypot(state.velocity.x, state.velocity.z)

    if (now >= this.nextNote) {
      const hz = motif[this.note]!
      strike(mix.music, hz, hz, 0.036, 3.8)
      strike(mix.music, hz * 1.5, hz * 1.5, 0.012, 2.5, 0.38)
      this.nextNote = now + (this.note % 2 === 0 ? 1.5 : 4.5)
      this.note = (this.note + 1) % motif.length
    }

    // Throttle continuous automation independently from tick-level event detection.
    if (now >= this.nextMix) {
      const drive = Math.min(speed / 32, 1)
      const pitch = 78 + drive * 118 + (state.boosting ? 28 : 0)
      const air = state.failed ? 0 : Math.min(1, Math.hypot(speed, state.velocity.y) / 32)
      mix.motor.gain.setTargetAtTime(state.riding && !state.failed ? 0.55 + drive * 0.45 : 0, now, 0.05)
      mix.engine.setTargetAtTime(pitch, now, 0.045)
      mix.coil.setTargetAtTime(pitch * 2 + 3 + drive * 5, now, 0.06)
      mix.wind.gain.setTargetAtTime(0.025 + air * 0.48, now, 0.085)
      mix.intake.frequency.setTargetAtTime(310 + air * 1390, now, 0.085)
      this.nextMix = now + 1 / 40
    }

    if (state.failed && !this.failed) {
      this.effect(fx, 440, 48, 0.23, 0.65, 0, 'triangle')
      this.effect(fx, 146, 38, 0.22, 0.82, 0.06)
    } else if (!state.failed) {
      if (this.riding !== state.riding) {
        const a = state.riding ? 146 : 587
        const b = state.riding ? 587 : 146
        this.effect(fx, a, b, 0.17, 0.36, 0, 'triangle')
        this.effect(fx, b, b, 0.08, 0.32, 0.16)
      }
      if (state.boosting && !this.boosting) {
        this.effect(fx, 65, 170, 0.21, 0.58)
        this.effect(fx, 220, 880, 0.092, 0.45, 0.03, 'triangle')
      }
      if (state.jumpTick > this.tick) this.effect(fx, 175, 480, 0.15, 0.28)
      if (state.impact > this.impact) {
        this.effect(fx, 170, 42, 0.17 + state.impact * 0.2, 0.28, 0, 'triangle')
        this.effect(fx, 1180, 180, 0.12, 0.11, 0, 'sawtooth')
      }
      if (state.landing > this.landing) {
        this.effect(fx, 127, 44, 0.17 + state.landing * 0.23, 0.25)
        this.effect(fx, 560, 160, 0.09, 0.08, 0, 'triangle')
      }

      if (state.grounded && !state.riding && speed > 0.6) {
        this.stride += speed * dt / (1.15 + 0.115 * speed)
        if (this.stride >= 1) {
          this.stride %= 1
          this.left = !this.left
          const foot = this.left ? mix.left : mix.right
          this.effect(foot, this.left ? 148 : 161, 62, 0.145, 0.125)
          this.effect(foot, this.left ? 960 : 840, 320, 0.075, 0.063, 0, 'triangle')
        }
      } else this.stride = 0
    }
    this.tick = state.tick
    this.riding = state.riding
    this.boosting = state.boosting
    this.failed = state.failed
    this.impact = state.impact
    this.landing = state.landing
  }

  dispose() {
    this.reset()
    void this.mixer?.ctx.close().catch(() => {})
    this.mixer = undefined
  }
}
