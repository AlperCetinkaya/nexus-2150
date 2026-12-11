import { Vector3 } from 'three'
import { Clock } from './clock'
import { Sound } from './audio'
import { KeyboardMouse } from './input'
import { Stage } from './render'
import { loadSettings } from './settings'
import { createSimulation, STEP } from './sim'
import { get, Interface, showError } from './ui'
import { solids } from './world/layout'

async function start() {
  const canvas = get<HTMLCanvasElement>('game')
  if (!canvas.getContext('webgl2', { powerPreference: 'high-performance' })) {
    showError('WebGL 2 is required. Check hardware acceleration or try another browser.')
    return
  }
  const config = loadSettings()
  const sound = new Sound()
  const clock = new Clock(STEP)
  const sim = await createSimulation(solids)
  const { state } = sim
  const stage = new Stage(canvas, sim, config)
  const previous = new Vector3()
  const position = new Vector3()
  let previousYaw = 0
  let steering = 0
  let title = true
  let last = performance.now()
  let raf = 0
  let lost = false
  sim.paused = true

  function configure(graphics: boolean) {
    sound.setVolume(config.master / 100, config.music / 100, config.effects / 100)
    if (graphics) {
      stage.resize()
      if (sim.paused && !lost) draw(0)
    }
  }
  configure(false)
  const ui = new Interface(config, configure)

  function play() {
    if (lost) return
    title = sim.paused = false
    last = performance.now()
    ui.show('playing')
    ui.update(state)
    input.capture()
    sound.unlock()
    sound.click()
  }

  function pause() {
    if (sim.paused) return
    sim.paused = true
    input.clear()
    if (document.pointerLockElement) document.exitPointerLock()
    sound.pause()
    ui.show('paused')
  }

  function reset() {
    input.clear()
    stage.reset()
    clock.reset()
    sim.reset()
    previous.copy(state.position)
    previousYaw = steering = 0
    sound.click()
    ui.update(state)
  }

  const input = new KeyboardMouse(canvas, {
    playing: () => !sim.paused,
    look: (dx, dy) => stage.camera.look(dx, dy),
    escape: () => {
      if (!title && !ui.inDialog) {
        if (sim.paused) play()
        else pause()
      }
    },
    reset,
  })
  get('play').onclick = play
  get('restart').onclick = () => { reset(); play() }

  function step() {
    previous.copy(state.position)
    previousYaw = state.yaw
    const sample = input.sample(stage.camera.yaw)
    steering = sample.right
    sim.step(sample)
  }

  // Read-only diagnostics for real browser runs. There are no test-only state setters.
  if (new URLSearchParams(location.search).has('diagnostics')) {
    Object.defineProperty(window, 'nexusSnapshot', {
      configurable: true,
      get: () => ({
        tick: state.tick, paused: sim.paused, phase: state.phase,
        position: state.position.toArray(), yaw: state.yaw, camera: stage.camera.yaw,
        speed: state.velocity.length(), grounded: state.grounded, integrity: state.integrity,
      }),
    })
  }

  function draw(dt: number) {
    const alpha = clock.advance(dt, sim.paused, step)
    position.lerpVectors(previous, state.position, alpha)
    const turn = state.yaw - previousYaw
    const yaw = previousYaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * alpha
    if (!sim.paused) {
      ui.update(state)
      sound.update(state, dt)
    }
    stage.draw(position, yaw, steering, dt, title)
  }

  function frame(now: number) {
    const dt = Math.max(0, Math.min(0.15, (now - last) / 1000))
    last = now
    if ((!sim.paused || title) && !document.hidden && !lost) draw(dt)
    raf = requestAnimationFrame(frame)
  }

  window.addEventListener('blur', pause)
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause() })
  window.addEventListener('resize', () => {
    stage.resize()
    if (sim.paused && !lost) draw(0)
  })
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    lost = true
    pause()
    showError('Graphics context lost. Reload to restart at the Memory Vault.')
  })
  window.addEventListener('pagehide', event => {
    pause()
    if (event.persisted) return
    cancelAnimationFrame(raf)
    input.dispose()
    sound.dispose()
    sim.dispose()
    stage.dispose()
  })
  draw(0.15)
  ui.show('title')
  raf = requestAnimationFrame(frame)
}

start().catch(error => {
  console.error(error)
  showError('Unable to load the vault. Check WebGL 2 support and reload.')
})
