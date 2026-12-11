import type { Input } from './sim'

const keys: Record<string, keyof Input | 'back' | 'left' | 'reset' | 'pause'> = {
  KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back',
  KeyD: 'right', ArrowRight: 'right', KeyA: 'left', ArrowLeft: 'left',
  ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyF: 'interact', Space: 'jump',
  KeyR: 'reset', Escape: 'pause',
}

export interface InputSource {
  sample(cameraYaw: number): Input
  clear(): void
}

export class KeyboardMouse implements InputSource {
  private readonly held = new Set<string>()
  private readonly down = new Set<string>()
  private readonly events = new AbortController()
  private dragging = false
  private locked = false
  private readonly frame: Input = {
    forward: 0, right: 0, sprint: false, jump: false, interact: false, cameraYaw: 0,
  }

  constructor(private canvas: HTMLCanvasElement, actions: {
    playing: () => boolean
    escape: () => void
    reset: () => void
    look: (dx: number, dy: number) => void
  }) {
    const options = { signal: this.events.signal }
    window.addEventListener('keydown', e => {
      const action = keys[e.code]
      if (!action || e.metaKey || e.ctrlKey || e.altKey) return
      if (action === 'pause') {
        if (!e.repeat) actions.escape()
        return
      }
      if (!actions.playing()) return
      e.preventDefault()
      if (e.repeat) return
      if (action === 'reset') return actions.reset()
      this.held.add(e.code)
      this.down.add(action)
    }, options)
    window.addEventListener('keyup', e => this.held.delete(e.code), options)
    canvas.addEventListener('mousedown', e => {
      if (actions.playing() && e.button === 0) {
        this.dragging = true
        this.capture()
      }
    }, options)
    window.addEventListener('mouseup', () => { this.dragging = false }, options)
    window.addEventListener('mousemove', e => {
      if (actions.playing() && (this.locked || this.dragging))
        actions.look(e.movementX, e.movementY)
    }, options)
    document.addEventListener('pointerlockchange', () => {
      const wasLocked = this.locked
      this.locked = document.pointerLockElement === canvas
      if (wasLocked && !this.locked && actions.playing()) actions.escape()
      if (this.locked && !actions.playing()) document.exitPointerLock()
    }, options)
  }

  capture() {
    if (document.pointerLockElement) return
    try { this.canvas.requestPointerLock?.()?.catch(() => {}) }
    catch { /* Drag to orbit in embedded browsers without pointer lock. */ }
  }

  private pressed(action: string) {
    for (const code of this.held) if (keys[code] === action) return true
    return false
  }

  sample(yaw: number) {
    const f = this.frame
    f.cameraYaw = yaw
    f.forward = +this.pressed('forward') - +this.pressed('back')
    f.right = +this.pressed('right') - +this.pressed('left')
    f.sprint = this.pressed('sprint')
    f.jump = this.down.has('jump')
    f.interact = this.down.has('interact')
    this.down.clear()
    return f
  }

  clear() {
    this.held.clear()
    this.down.clear()
    this.dragging = false
    this.frame.right = 0
  }

  dispose() { this.events.abort() }
}
