import { ranges, saveSettings, type Settings, type Slider } from './settings'
import type { PlayerState } from './sim'

export function get<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T
}

function text(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value
}

const names = {
  master: 'Master volume', music: 'Music', effects: 'Effects', fov: 'Field of view',
  shake: 'Camera shake', sensitivity: 'Sensitivity', resolution: 'Pixel ratio cap %',
  reduced: 'Reduced motion', high: 'Bloom and shadows',
}

function setup(settings: Settings, apply: (graphics: boolean) => void) {
  for (const id of Object.keys(names) as (keyof Settings)[]) {
    const label = document.createElement('label')
    const input = document.createElement('input')
    input.setAttribute('aria-label', names[id])
    label.append(names[id], input)
    if (id === 'reduced' || id === 'high') {
      input.type = 'checkbox'
      input.checked = settings[id]
      input.onchange = () => {
        settings[id] = input.checked
        apply(id === 'high')
        saveSettings(settings)
      }
    } else {
      const slider: Slider = id
      const [min, max, step] = ranges[slider]
      const output = document.createElement('output')
      label.append(output)
      input.type = 'range'
      input.min = String(min)
      input.max = String(max)
      input.step = String(step)
      input.value = output.value = String(settings[slider])
      input.oninput = () => {
        settings[slider] = Number(input.value)
        output.value = input.value
        apply(slider === 'resolution')
        saveSettings(settings)
      }
    }
    get('options').append(label)
  }
}

export class Interface {
  private panel = get<HTMLDialogElement>('panel')
  private health = get('health')
  private bar = get('bar')
  private mode = get('mode')
  private speed = get('speed')
  private mount = get('mount')
  private sprint = get('sprint')
  private failure = get('failure')
  private readout = get('readout')
  private objective = get('objective')
  private lastIntegrity = -1
  private lastBoost?: boolean

  constructor(settings: Settings, apply: (graphics: boolean) => void) {
    setup(settings, apply)
    get('back').onclick = () => this.panel.close()
    for (const id of ['settings', 'controls']) {
      get(id).onclick = () => {
        text(get('heading'), id)
        get('instructions').hidden = id !== 'controls'
        get('options').hidden = id !== 'settings'
        this.panel.showModal()
      }
    }
  }

  show(phase: 'title' | 'playing' | 'paused') {
    const paused = phase === 'paused'
    get('loading').hidden = true
    get('menu').hidden = phase === 'playing'
    get('menu').classList.toggle('paused', paused)
    get('hud').hidden = phase !== 'playing'
    get('title').hidden = paused
    get('pause').hidden = !paused
    get('restart').hidden = !paused
    text(get('play').querySelector('span')!, paused ? 'Resume' : 'Start')
    if (paused) get('play').focus()
  }

  get inDialog() { return this.panel.open }

  update(s: PlayerState) {
    const speed = Math.round(Math.hypot(s.velocity.x, s.velocity.z) * 3.6)
    text(this.speed, String(speed))
    if (s.integrity !== this.lastIntegrity) {
      this.lastIntegrity = s.integrity
      const percent = s.integrity + '%'
      text(this.health, percent)
      this.health.setAttribute('aria-label', 'Integrity ' + percent)
      this.bar.style.width = percent
      this.bar.style.background = s.integrity < 40 ? '#ff405c' : ''
    }
    text(this.mount, s.riding ? 'Dismount' : 'Mount')
    text(this.sprint, s.riding ? 'Boost' : 'Sprint')
    const mode = s.riding ? (s.boosting ? 'Boost' : 'Data Surfer') : 'On foot'
    text(this.mode, s.grounded ? mode : mode + ' / Air')
    if (this.lastBoost !== s.boosting) {
      this.lastBoost = s.boosting
      this.readout.style.setProperty('--signal', s.boosting ? '#ffb347' : 'var(--trace)')
    }
    const { x, z } = s.position
    text(this.objective, x > 53 && z > -101 && z < -63 ? 'Boost or use right bypass' :
      s.tick < 600 ? 'WASD to move · Mouse to look' : 'Follow the cyan circuit')
    if (this.failure.hidden === s.failed) this.failure.hidden = !s.failed
  }
}

export function showError(message: string) {
  get('loading').hidden = true
  get<HTMLDialogElement>('panel').close()
  get('error').hidden = false
  get('error').querySelector('p')!.textContent = message
  get('reload').onclick = () => location.reload()
}
