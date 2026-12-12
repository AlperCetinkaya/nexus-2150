import type { Clock } from './clock'
import type { Story } from './sim/story'
import { duration, throughput, transmission, tutorialObjective } from './storyUI'
import { STEP, type PlayerState } from './sim'
import { ranges, saveSettings, type Settings, type Slider } from './settings'

export function get<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T
}

function text(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value
}

function visible(node: HTMLElement, show: boolean) {
  if (node.hidden === show) node.hidden = !show
}

const names = {
  master: 'Master volume', music: 'Music', effects: 'Effects', fov: 'Field of view',
  shake: 'Camera shake', sensitivity: 'Sensitivity', resolution: 'Pixel ratio cap %',
  reduced: 'Reduced motion', high: 'Bloom and shadows', steeringAssist: 'Steering assistance',
}

function setup(settings: Settings, apply: (graphics: boolean) => void) {
  for (const id of Object.keys(names) as (keyof Settings)[]) {
    const label = document.createElement('label')
    const input = document.createElement('input')
    input.setAttribute('aria-label', names[id])
    label.append(names[id], input)
    if (id === 'reduced' || id === 'high' || id === 'steeringAssist') {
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

const passNames = {
  boot: 'System boot · Memory Vault', create: '01 / Create',
  purge: 'System purge', survive: '02 / Survive', finished: 'Quantum Gate',
}

function movement(s: PlayerState, story?: Story) {
  if (story?.ride.attached) {
    if (s.rail === 'rotating') return 'Rotating'
    return Math.cos(story.ride.angle) < 0 ? 'Inverted' : 'Rail locked'
  }
  if (story?.purged) return 'Link open'
  if (s.wall) return 'Wall ride'
  let mode = s.riding ? 'Data Surfer' : 'On foot'
  if (s.boosting) mode = story ? 'Overclock' : 'Boost'
  return s.grounded ? mode : mode + ' / Air'
}

export class Interface {
  private panel = get<HTMLDialogElement>('panel')
  private health = get('health')
  private bar = get('bar')
  private thermal = get('thermal')
  private mode = get('mode')
  private speed = get('speed')
  private mount = get('mount')
  private failure = get('failure')
  private readout = get('readout')
  private transmission = get('transmission')
  private lastIntegrity = -1
  private lastBoost?: boolean
  private lastStory?: Story
  private checkpoint = -1
  private retries = 0
  private changed = 0
  private restored = false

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

  show(phase: 'title' | 'playing' | 'paused' | 'finished') {
    const paused = phase === 'paused'
    const finished = phase === 'finished'
    get('loading').hidden = true
    get('menu').hidden = phase === 'playing'
    get('menu').classList.toggle('paused', paused)
    get('menu').classList.toggle('finished', finished)
    get('hud').hidden = phase !== 'playing'
    get('title').hidden = phase !== 'title'
    get('pause').hidden = !paused
    get('results').hidden = !finished
    get('practice').hidden = phase !== 'title'
    get('restart').hidden = !paused
    get('again').hidden = !finished
    get('home').hidden = !(paused || finished)
    for (const id of ['play', 'settings', 'controls']) get(id).hidden = finished
    text(get('play').querySelector('span')!, paused ? 'Resume' : 'Start')
    if (paused) get('play').focus()
    if (finished) get('again').focus()
    if (phase === 'title') this.lastStory = undefined
  }

  get inDialog() { return this.panel.open }

  update(s: PlayerState, story?: Story, clock?: Clock) {
    const attached = !!story?.ride.attached
    const pass = story?.phase
    const telemetry = throughput(s.velocity.length())
    const space = telemetry.indexOf(' ')
    text(this.speed, telemetry.slice(0, space))
    text(get('unit'), telemetry.slice(space + 1))
    if (s.integrity !== this.lastIntegrity) {
      this.lastIntegrity = s.integrity
      const percent = s.integrity + '%'
      text(this.health, percent)
      this.bar.style.width = percent
      this.bar.style.background = s.integrity < 40 ? '#ff405c' : ''
    }
    text(get('action'), attached ? 'Q / E' : 'F')
    text(this.mount, attached ? 'Rotate' : s.riding ? 'Dismount' : 'Mount')
    const showAction = !story || attached || (story.tutorial === 'mount' && s.position.z <= 300)
    visible(this.mount.parentElement!, showAction)
    text(get('sprint'), !s.riding ? 'Sprint' : story ? 'Overclock' : 'Boost')
    text(get('jump'), attached ? 'Release' : 'Jump')
    const aerial = (pass === 'purge' || pass === 'survive') && !attached
    visible(get('jump').parentElement!, !aerial)
    text(this.mode, movement(s, story))
    if (this.lastBoost !== s.boosting) {
      this.lastBoost = s.boosting
      this.readout.style.setProperty('--signal', s.boosting ? '#ffb347' : 'var(--trace)')
    }
    visible(this.failure, s.failed)
    if (s.failed) {
      text(get('cause'), story?.failure || 'Data corruption · System integrity lost')
      text(get('checkpoint'), story ? ' · Memory checkpoint ' + story.checkpoint : '')
    }
    const showHeat = !!story && s.riding
    visible(this.thermal, showHeat)
    const label = pass ? passNames[pass] : 'Practice / Memory Vault'
    text(get('pause-area'), label)
    text(get('pass'), label)
    if (story) {
      this.updateStory(s, story, clock)
    } else {
      this.lastStory = undefined
      visible(this.transmission, false)
      visible(get('echo'), false)
      text(get('timer'), '')
      const { x, z } = s.position
      text(get('objective'), x > 53 && z > -101 && z < -63 ? 'Boost or use right bypass' :
        s.tick < 600 ? 'WASD to move · Mouse to look' : 'Follow the cyan circuit')
    }
  }

  private updateStory(s: PlayerState, story: Story, clock?: Clock) {
    if (this.lastStory !== story || this.checkpoint !== story.checkpoint ||
        this.retries !== story.retries || this.changed > s.tick) {
      this.restored = this.lastStory === story && this.retries < story.retries
      this.lastStory = story
      this.checkpoint = story.checkpoint
      this.retries = story.retries
      this.changed = s.tick
    }

    const high = s.heat >= 75 || s.overheated
    this.thermal.classList.toggle('high', high)
    this.thermal.classList.toggle('cool', story.cooling && !high)
    const width = Math.round(s.heat) + '%'
    text(get('temperature'), width)
    text(get('heat-label'), s.overheated ? 'Locked' : story.cooling ? 'Cooling' : high ? 'Warning' : 'Core temperature')
    if (get('heat-bar').style.width !== width) get('heat-bar').style.width = width

    const phase = story.phase
    const objective = phase === 'boot' && story.tutorial !== 'drive' ?
      tutorialObjective(story.tutorial, s.position.z) : story.guide
    text(get('objective'), objective)
    const echoTime = story.echoTick * STEP
    const createTime = story.trace.duration * STEP
    text(get('timer'), phase === 'boot' ? '' : duration(phase === 'create' ? createTime : echoTime))
    const elapsed = (s.tick - this.changed) * STEP
    const delta = phase === 'survive' && story.ride.attached ? story.delta : NaN
    const showDelta = Number.isFinite(delta)
    const saved = this.checkpoint > 0 && elapsed < 2 && !this.restored &&
      (phase === 'boot' || phase === 'create')
    const echo = get('echo')
    visible(echo, showDelta || saved)
    if (showDelta) {
      const gap = Math.abs(delta)
      text(echo, gap < .005 ? 'Level with Memory Echo' :
        gap.toFixed(2) + 's ' + (delta > 0 ? 'ahead of' : 'behind') + ' Memory Echo')
    } else if (saved) {
      text(echo, 'Memory checkpoint ' + this.checkpoint + ' · Saved')
    }

    const cue = transmission(phase, story.tutorial, s.tick, this.checkpoint, elapsed,
      this.restored, echoTime, s.heat, s.overheated)
    visible(this.transmission, !!cue && !s.failed && (phase !== 'survive' || story.ride.attached))
    if (cue) {
      if (this.transmission.dataset.source !== cue[0]) this.transmission.dataset.source = cue[0]
      text(get('source'), cue[0])
      text(get('message'), cue[1])
    }

    if (phase === 'finished') {
      text(get('create-time'), duration(createTime))
      text(get('survive-time'), duration(echoTime))
      text(get('transfers'), String(story.ride.transfers))
      text(get('total-time'), clock ? duration(clock.elapsedSeconds) : '—')
      text(get('eligibility'), clock?.eligible && story.retries === 0 ?
        'Timing verified locally.' : 'Unranked run · Timing interrupted or checkpoint restored.')
    }
  }
}

export function showError(message: string) {
  get('loading').hidden = true
  get<HTMLDialogElement>('panel').close()
  get('error').hidden = false
  get('error').querySelector('p')!.textContent = message
  get('reload').onclick = () => location.reload()
}
