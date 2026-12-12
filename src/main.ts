import { Vector3 } from 'three'
import { Clock } from './clock'
import { Sound } from './audio'
import { KeyboardMouse } from './input'
import { Stage } from './render'
import { loadSettings } from './settings'
import { createSimulation, STEP } from './sim'
import { get, Interface, showError } from './ui'
import { arenaSolids } from './world/arena'
import { solids } from './world/layout'

async function start() {
  const canvas = get<HTMLCanvasElement>('game')
  const gl = canvas.getContext('webgl2', { powerPreference: 'high-performance' })
  if (!gl) {
    showError('WebGL 2 is required. Check hardware acceleration or try another browser.')
    return
  }
  const config = loadSettings()
  const clock = new Clock(STEP)
  const practice = await createSimulation(solids)
  const chapter = await createSimulation(arenaSolids, 'first-trace')
  let sim = practice
  let state = sim.state
  let stage: Stage
  try {
    stage = new Stage(canvas, sim, config)
  } catch (error) {
    practice.dispose()
    chapter.dispose()
    throw error
  }
  const sound = new Sound()
  const previous = new Vector3()
  const position = new Vector3()
  let previousYaw = 0
  let steering = 0
  let title = true
  let lastDraw = performance.now()
  let raf = 0
  let lost = false
  sim.paused = true

  function resize() {
    if (lost) return
    stage.resize()
    if (sim.paused) draw(0)
  }

  function configure(graphics: boolean) {
    sound.setVolume(config.master / 100, config.music / 100, config.effects / 100)
    if (graphics) resize()
  }
  configure(false)
  const ui = new Interface(config, configure)

  function select(next: typeof sim) {
    sim = next
    sim.paused = true
    state = sim.state
    stage.select(sim)
    reset(true)
  }

  function begin(next: typeof sim) {
    select(next)
    play()
  }

  function play() {
    if (lost || !sim.paused || document.hidden) return
    title = sim.paused = false
    lastDraw = performance.now()
    clock.resume(lastDraw)
    ui.show('playing')
    ui.update(state, sim.story, clock)
    input.capture()
    sound.unlock()
    sound.click()
  }

  function pause() {
    if (sim.paused) return
    // Close the active interval before changing the simulation's pause flag.
    clock.pause(performance.now(), step)
    sim.paused = true
    input.clear()
    input.release()
    sound.pause()
    if (state.finished) ui.update(state, sim.story, clock)
    ui.show(state.finished ? 'finished' : 'paused')
  }

  function reset(fresh = false) {
    if (sim.story && !fresh && !sim.paused) clock.advanceTo(performance.now(), step)
    input.clear()
    if (sim.story && !fresh) {
      sim.retry()
      clock.retry()
    } else {
      sim.reset()
      clock.reset()
    }
    previous.copy(state.position)
    previousYaw = state.yaw
    steering = 0
    stage.reset()
    sound.reset()
    lastDraw = performance.now()
    if (!sim.paused) {
      clock.resume(lastDraw)
      sound.click()
    }
    ui.update(state, sim.story, clock)
  }

  const input = new KeyboardMouse(canvas, {
    playing: () => !sim.paused && !lost,
    sensitivity: () => config.sensitivity,
    pitch: delta => stage.camera.tilt(delta),
    overflow: () => clock.invalidate('input-overflow'),
    escape: () => {
      if (!title && !ui.inDialog && !lost && !state.finished) {
        if (sim.paused) play()
        else pause()
      }
    },
    pause,
    reset,
  })
  get('play').onclick = () => title ? begin(chapter) : play()
  get('practice').onclick = () => begin(practice)
  get('again').onclick = () => begin(chapter)
  get('home').onclick = () => {
    sound.pause()
    select(practice)
    title = true
    ui.show('title')
  }
  get('restart').onclick = () => { reset(); play() }

  function step(activeSeconds: number) {
    previous.copy(state.position)
    previousYaw = state.yaw
    const sample = input.sample(state.lookYaw, clock.deadlineMs(activeSeconds))
    sample.steeringAssist = config.steeringAssist
    steering = sample.right
    sim.step(sample)
    if (sim.recording.truncated) clock.invalidate('recording-full')
    if (state.finished) clock.finish()
    if (state.failed) clock.invalidate('failure')
  }

  // Read-only diagnostics for browser checks. No test-only state setters.
  if (new URLSearchParams(location.search).has('diagnostics')) {
    Object.defineProperty(window, 'nexusSnapshot', {
      configurable: true,
      get: () => ({
        tick: state.tick, paused: sim.paused, phase: state.phase,
        position: state.position.toArray(), yaw: state.yaw, camera: stage.camera.yaw,
        speed: state.velocity.length(), grounded: state.grounded, integrity: state.integrity,
        lookYaw: state.lookYaw, hash: sim.hash(), recorded: sim.recording.length,
        elapsed: clock.elapsedSeconds, discarded: clock.discardedSeconds,
        pass: sim.story?.phase, checkpoint: sim.story?.checkpoint, heat: state.heat,
        echoTick: sim.story?.echoTick, arc: sim.story?.ride.arc, angle: sim.story?.ride.angle,
        transfers: sim.story?.ride.transfers, purged: sim.story?.purged,
        elapsedTicks: sim.story?.trace.duration,
        eligible: clock.eligible, invalidReason: clock.invalidReason, lost,
      }),
    })
  }

  function draw(dt: number) {
    const alpha = clock.alpha
    position.lerpVectors(previous, state.position, alpha)
    const turn = state.yaw - previousYaw
    const yaw = previousYaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * alpha
    if (!sim.paused) {
      ui.update(state, sim.story, clock)
      sound.update(state, dt, sim.story)
    }
    stage.draw(position, yaw, steering, dt, title, alpha)
    if (state.finished && !sim.paused) {
      sim.paused = true
      input.clear()
      input.release()
      ui.show('finished')
    }
  }

  function frame() {
    if ((!sim.paused || title) && !document.hidden && !lost) {
      const now = performance.now()
      if (!sim.paused) clock.advanceTo(now, step)
      // Visual effects can clamp their own delta without hiding simulation stalls.
      draw(Math.min(0.15, (now - lastDraw) / 1000))
      lastDraw = now
    }
    raf = requestAnimationFrame(frame)
  }

  const events = new AbortController()
  const options = { signal: events.signal }
  window.addEventListener('blur', pause, options)
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause() }, options)
  window.addEventListener('resize', resize, options)
  // Registered after Three's listeners so its caches are ready on restoration.
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    lost = true
    pause()
    get('menu').hidden = true
    showError('Graphics interrupted. Waiting for recovery. Reload if the problem persists.')
  }, options)
  canvas.addEventListener('webglcontextrestored', () => {
    try {
      stage.resize()
      draw(0)
      lost = false
      lastDraw = performance.now()
      get('error').hidden = true
      ui.show(title ? 'title' : state.finished ? 'finished' : 'paused')
    } catch (error) {
      console.error(error)
      showError('Graphics recovery failed. Reload to restart at the Memory Vault.')
    }
  }, options)
  function dispose() {
    cancelAnimationFrame(raf)
    events.abort()
    input.dispose()
    sound.dispose()
    practice.dispose()
    chapter.dispose()
    stage.dispose()
    Reflect.deleteProperty(window, 'nexusSnapshot')
  }
  window.addEventListener('pagehide', event => {
    pause()
    if (!event.persisted) dispose()
  }, options)

  try {
    draw(0.15)
    ui.show('title')
    raf = requestAnimationFrame(frame)
  } catch (error) {
    dispose()
    throw error
  }
}

start().catch(error => {
  console.error(error)
  showError('Unable to load the vault. Check WebGL 2 support and reload.')
})
