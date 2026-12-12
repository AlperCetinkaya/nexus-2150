import { afterEach, expect, it, vi } from 'vitest'
import { Sound } from '../src/audio'
import { PlayerState } from '../src/sim/player'

// Record scheduling commands only. The browser exercises actual Web Audio output.
class Channel {
  value = 0
  cancelScheduledValues = vi.fn()
  setTargetAtTime(value: number) { this.value = value }
  setValueAtTime(value: number) { this.value = value }
  linearRampToValueAtTime() {}
  exponentialRampToValueAtTime = vi.fn()
}

class NodeProbe {
  constructor(readonly context: AudioProbe) {}
  threshold = new Channel()
  knee = new Channel()
  frequency = new Channel()
  gain = new Channel()
  pan = new Channel()
  Q = new Channel()
  start = vi.fn()
  stop = vi.fn()
  disconnect = vi.fn()
  connect(node: NodeProbe) { return node }
}

class AudioProbe {
  static contexts: AudioProbe[] = []
  constructor() { AudioProbe.contexts.push(this) }
  currentTime = 1
  sampleRate = 8
  gains: NodeProbe[] = []
  sources: NodeProbe[] = []
  resume = vi.fn(async () => {})
  suspend = vi.fn(async () => {})
  close = vi.fn(async () => {})
  createOscillator() {
    const osc = new NodeProbe(this)
    this.sources.push(osc)
    return osc
  }
  createGain() {
    const node = new NodeProbe(this)
    this.gains.push(node)
    return node
  }
  createBuffer() { return { getChannelData: () => new Float32Array(16) } }
  createStereoPanner() { return new NodeProbe(this) }
  createBufferSource() { return new NodeProbe(this) }
  createBiquadFilter() { return new NodeProbe(this) }
  createDynamicsCompressor() { return new NodeProbe(this) }
}

afterEach(() => {
  vi.unstubAllGlobals()
  AudioProbe.contexts.length = 0
})

it('cancels active and pending cues on paused restart while retaining audio preferences', () => {
  vi.stubGlobal('AudioContext', AudioProbe)
  const sound = new Sound()
  sound.setVolume(0.2, 0.4, 0.6)
  sound.reset()
  expect(AudioProbe.contexts).toHaveLength(0)
  sound.unlock()
  const ctx = AudioProbe.contexts[0]
  const s = new PlayerState()
  sound.update(s, 0)
  const ambient = ctx.sources.slice()
  const silent = ctx.gains.filter(node => node.gain.value === 0)
  ctx.currentTime += 0.1
  s.riding = s.boosting = true
  s.velocity.z = -32
  sound.update(s, 0.1)
  const cues = ctx.sources.slice(ambient.length)
  expect(cues.some(cue => cue.start.mock.calls[0][0] > ctx.currentTime)).toBe(true)
  const motor = silent.find(node => node.gain.value === 1)!
  expect(motor).toBeDefined()
  sound.pause()
  sound.reset()
  sound.reset()
  expect(ctx.resume).toHaveBeenCalledTimes(1)
  expect(motor.gain.value).toBe(0)
  expect(ctx.gains.slice(0, 3).map(bus => bus.gain.value)).toEqual([0.2, 0.4, 0.6])
  for (const cue of cues) {
    expect(cue.disconnect).toHaveBeenCalledTimes(1)
    expect(cue.stop).toHaveBeenLastCalledWith(ctx.currentTime)
  }
  for (const source of ambient) expect(source.disconnect).not.toHaveBeenCalled()
  sound.unlock()
  sound.update(new PlayerState(), 0)
  expect(ctx.sources).toHaveLength(ambient.length + cues.length)
  sound.dispose()
  sound.dispose()
  expect(ctx.close).toHaveBeenCalledTimes(1)
})

it('ducks once at purge, sustains contact and cancels the withdrawal on retry', () => {
  vi.stubGlobal('AudioContext', AudioProbe)
  const sound = new Sound()
  sound.unlock()
  const ctx = AudioProbe.contexts[0]
  const state = new PlayerState()
  state.riding = true
  state.velocity.z = -22
  const events = { phase: 'create' as const, cooling: false, purged: false, checkpoint: 2 }
  sound.update(state, 0, events)
  const purge = { ...events, phase: 'purge' as const, purged: true }
  const before = ctx.gains.length
  state.rail = 'attached'
  sound.update(state, 0.01, purge)
  const signal = ctx.gains.find(({ gain }) => gain.exponentialRampToValueAtTime.mock.calls.length === 2)!.gain
  expect(signal.exponentialRampToValueAtTime).toHaveBeenNthCalledWith(1, 0.02, 1.055)
  expect(signal.exponentialRampToValueAtTime).toHaveBeenNthCalledWith(2, 1, 1.25)
  const contact = ctx.gains.slice(before).find(node => node.gain.value > 0.32)!.gain
  const count = ctx.sources.length
  sound.update(state, 0.01, purge)
  expect(ctx.sources).toHaveLength(count)
  expect(signal.exponentialRampToValueAtTime).toHaveBeenCalledTimes(2)
  state.rail = 'free'
  sound.update(state, 0.01, purge)
  expect(contact.value).toBe(0)
  expect(ctx.sources.length).toBeGreaterThan(count)
  sound.reset()
  expect(signal.cancelScheduledValues).toHaveBeenLastCalledWith(ctx.currentTime)
  expect(signal.value).toBe(1)
  sound.dispose()
})

it('plays thermal warnings, cooling and success on transitions only', () => {
  vi.stubGlobal('AudioContext', AudioProbe)
  const sound = new Sound()
  sound.unlock()
  const ctx = AudioProbe.contexts[0]
  const state = new PlayerState()
  const story = { phase: 'create' as const, cooling: false, purged: false, checkpoint: 1 }
  sound.update(state, 0, story)
  let count = ctx.sources.length
  function transition() {
    sound.update(state, 0.01, story)
    expect(ctx.sources.length).toBeGreaterThan(count)
    count = ctx.sources.length
    sound.update(state, 0.01, story)
    expect(ctx.sources).toHaveLength(count)
  }
  state.overheated = true
  transition()
  state.overheated = false
  story.cooling = true
  transition()
  state.finished = true
  transition()
  sound.dispose()
})

it('closes a partially created audio context if graph construction fails', () => {
  class Unavailable extends AudioProbe {
    override createStereoPanner(): never { throw new Error('No audio device') }
  }
  vi.stubGlobal('AudioContext', Unavailable)
  const sound = new Sound()
  sound.unlock()
  expect(AudioProbe.contexts[0].close).toHaveBeenCalledTimes(1)
})
