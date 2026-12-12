import type { Input } from './sim'

const keys = {
  KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back',
  KeyD: 'right', ArrowRight: 'right', KeyA: 'left', ArrowLeft: 'left',
  ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyF: 'interact', Space: 'jump',
  KeyR: 'reset', Escape: 'pause', KeyQ: 'rotateLeft', KeyE: 'rotateRight',
} as const
type Code = keyof typeof keys
type Change = { ms: number, code: Code, down: boolean } | { ms: number, yaw: number }

export interface InputSource {
  sample(yaw: number, deadlineMs: number): Input
  clear(): void
}

/** Consume changes at the first tick ending at or after their DOM timestamp.
 * In particular, never apply today's held keys retroactively to a whole frame. */
export class TickInput implements InputSource {
  private readonly pending: Change[] = []
  private readonly held = new Set<Code>()
  private readonly lastApplied = new Map<Code, number>()
  private readonly frame: Input = {
    forward: 0, right: 0, sprint: false, jump: false, interact: false, cameraYaw: 0,
  }

  constructor(private overflow: () => void) {}

  push(change: Change) {
    if (!Number.isFinite(change.ms) || ('yaw' in change && !Number.isFinite(change.yaw))) return
    // A delayed down event cannot resurrect a key released on a later tick.
    if ('code' in change && change.ms < (this.lastApplied.get(change.code) ?? -Infinity)) return
    if (this.pending.length >= 1024) {
      this.clear()
      this.overflow()
    }
    // Usually append. Insert late events ahead of future ones, retaining delivery
    // order for ties when the browser quantizes several events to one timestamp.
    let index = this.pending.length
    while (index && change.ms < this.pending[index - 1].ms) {
      this.pending[index] = this.pending[index - 1]
      index--
    }
    this.pending[index] = change
  }

  sample(yaw: number, deadlineMs: number) {
    const f = this.frame
    f.cameraYaw = yaw
    f.manualLook = f.jump = f.interact = false
    let consumed = 0
    for (const event of this.pending) {
      if (event.ms > deadlineMs + 1e-6) break
      consumed++
      if ('yaw' in event) {
        f.cameraYaw += event.yaw
        f.manualLook = true
        continue
      }
      this.lastApplied.set(event.code, event.ms)
      if (event.down) {
        this.held.add(event.code)
        if (keys[event.code] === 'jump') f.jump = true
        if (keys[event.code] === 'interact') f.interact = true
      } else this.held.delete(event.code)
    }
    if (consumed) {
      this.pending.copyWithin(0, consumed)
      this.pending.length -= consumed
    }
    const h = this.held
    f.forward = +(h.has('KeyW') || h.has('ArrowUp')) - +(h.has('KeyS') || h.has('ArrowDown'))
    f.right = +(h.has('KeyD') || h.has('ArrowRight')) - +(h.has('KeyA') || h.has('ArrowLeft'))
    f.rotate = +h.has('KeyE') - +h.has('KeyQ')
    f.sprint = h.has('ShiftLeft') || h.has('ShiftRight')
    return f
  }

  clear() {
    this.pending.length = 0
    this.held.clear()
    this.lastApplied.clear()
    this.frame.forward = this.frame.right = this.frame.rotate = this.frame.cameraYaw = 0
    this.frame.jump = this.frame.sprint = this.frame.interact = this.frame.manualLook = false
  }
}

function timestamp(e: Event) {
  // Some browsers use Unix time instead of the document time origin.
  return e.timeStamp > 1e12 ? e.timeStamp - performance.timeOrigin : e.timeStamp
}

export class KeyboardMouse extends TickInput {
  private readonly events = new AbortController()
  private dragging = false
  private locked = false

  constructor(private canvas: HTMLCanvasElement, actions: {
    playing: () => boolean
    escape: () => void
    pause: () => void
    reset: () => void
    sensitivity: () => number
    pitch: (delta: number) => void
    overflow: () => void
  }) {
    super(actions.overflow)
    const options = { signal: this.events.signal }
    window.addEventListener('keydown', e => {
      const code = e.code as Code
      const action = keys[code]
      if (!action || e.metaKey || e.ctrlKey || e.altKey) return
      if (action === 'pause') {
        if (!e.repeat) actions.escape()
        return
      }
      if (!actions.playing()) return
      e.preventDefault()
      if (e.repeat) return
      if (action === 'reset') return actions.reset()
      this.push({ ms: timestamp(e), code, down: true })
    }, options)
    window.addEventListener('keyup', e => {
      const code = e.code as Code
      if (keys[code] && actions.playing()) this.push({ ms: timestamp(e), code, down: false })
    }, options)
    canvas.addEventListener('mousedown', e => {
      if (actions.playing() && e.button === 0) {
        this.dragging = true
        this.capture()
      }
    }, options)
    window.addEventListener('mouseup', () => { this.dragging = false }, options)
    window.addEventListener('mousemove', e => {
      if (!actions.playing() || !(this.locked || this.dragging)) return
      if (!e.movementX && !e.movementY) return
      const scale = actions.sensitivity() * 0.000025
      this.push({ ms: timestamp(e), yaw: -e.movementX * scale })
      actions.pitch(e.movementY * scale)
    }, options)
    document.addEventListener('pointerlockchange', () => {
      const wasLocked = this.locked
      this.locked = document.pointerLockElement === canvas
      if (wasLocked && !this.locked) actions.pause()
      if (this.locked && !actions.playing()) this.release()
    }, options)
  }

  capture() {
    if (document.pointerLockElement) return
    try { this.canvas.requestPointerLock?.()?.catch(() => {}) }
    catch { /* Drag to orbit in embedded browsers without pointer lock. */ }
  }

  release() {
    this.locked = false
    if (document.pointerLockElement === this.canvas) document.exitPointerLock()
  }

  override clear() {
    super.clear()
    this.dragging = false
  }

  dispose() {
    this.events.abort()
    this.clear()
    this.release()
  }
}
