import * as THREE from 'three'
import { buildSurfer } from '../avatar/surfer'
import type { Story } from '../sim/story'
import { arenaDecks, arenaObstacles, arenaTowers, checkpoints, corruption } from './arena'
import { Assembly, buildCity } from './city'
import { buildCourse } from './course'

const cyan = 0x5ce8f5, amber = 0xffb347, red = 0xff405c, violet = 0xa78bfa
const carbon = 0x101a24, titanium = 0x405261, copper = 0xb46730
const pi = Math.PI

/** Fixed signs use one atlas and one batch, including on the underside of the loop. */
class Signs {
  private rows: { text: string, color: number, pose: THREE.Matrix4 }[] = []

  add(frame: THREE.Matrix4, y: number, text: string, color: number, width = 11) {
    const pose = frame.clone().multiply(new THREE.Matrix4().makeTranslation(0, y, 0.18))
    pose.scale(new THREE.Vector3(width, width / 6, 1))
    this.rows.push({ text, color, pose })
  }

  build(parent: THREE.Object3D) {
    const positions: number[] = []
    const uv: number[] = []
    const surface = document.createElement('canvas')
    const count = this.rows.length
    surface.width = 768
    surface.height = count * 128
    const ctx = surface.getContext('2d')!
    this.rows.forEach(({ text, color, pose }, i) => {
      ctx.setTransform(1, 0, 0, 1, 0, i * 128)
      ctx.fillStyle = '#081525'
      ctx.fillRect(0, 0, 768, 128)
      ctx.fillStyle = '#' + color.toString(16)
      ctx.fillRect(0, 0, 768, 4)
      ctx.fillRect(0, 118, 768, 7)
      for (let k = 0; k < 3; k++) {
        ctx.fillRect(18 + 11 * k, 26, 5, 78)
        ctx.fillRect(745 - 11 * k, 26, 5, 78)
      }
      ctx.font = 'bold 73px monospace'
      ctx.textAlign = 'center'
      ctx.fillText(text, 384, 87, 630)

      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
        const p = new THREE.Vector3(u - 0.5, v - 0.5, 0).applyMatrix4(pose)
        positions.push(p.x, p.y, p.z)
        uv.push(u, 1 - (i + 1 - v) / count)
      }
    })
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    const map = new THREE.CanvasTexture(surface)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map }))
    parent.add(mesh)
    return mesh
  }
}

const coolers = [[0, 8, 160, 40, 0], [108, 0, -120, 40, pi], [64, 8, -2, 34, pi]]

/** After purge the coolant field still works. Only two floating arrays
 * of vent lights remain. Nothing spans the chasm under the trace. */
function ventLights(scene: THREE.Object3D) {
  const vents = new THREE.Group()
  const light = new Assembly()
  const signs = new Signs()
  for (const [x, y, z, length, heading] of coolers.slice(1)) {
    light.frame = new THREE.Matrix4().makeRotationY(-heading).setPosition(x, y, z)
    signs.add(light.frame, 7.45, 'COOLING', cyan)
    for (let t = 1; t < length; t += 2) {
      for (const side of [-1, 1]) {
        const h = 1.6 + 1.3 * Math.sin(pi * t / length)
        light.add(9.2 * side, 0.1, -t, 0.22, h, 0.28, cyan, 2)
        light.add(9.2 * side, 1 + h / 2, -t, 0.18, 0.7, 0.2, cyan, 1.2)
      }
    }
  }
  light.build(vents, new THREE.MeshBasicMaterial(), new THREE.BoxGeometry())
  signs.build(vents)
  scene.add(vents)
  return vents
}

/** Keep all non-colliding pylons outside the playable width. */
function wayfinding(parent: THREE.Group) {
  const shell = new Assembly(), light = new Assembly()
  const signs = new Signs()
  function frame(x: number, y: number, z: number, heading = 0) {
    return shell.frame = light.frame = new THREE.Matrix4().makeRotationY(-heading).setPosition(x, y, z)
  }
  function gate(text: string, color: number, height = 7.45) {
    signs.add(shell.frame, height, text, color)
    shell.add(0, height, -0.16, 11.45, 2.08, 0.54, carbon)
    for (const side of [-1, 1]) {
      shell.add(side * 9.7, height / 2 - 0.3, 0, 1.04, height + 1.8, 1.52, carbon)
      shell.add(side * 9.7, 0.22, 0, 1.35, 2.95, 1.82, titanium)
      shell.add(side * 7.45, height, 0, 4.34, 0.92, 0.8, titanium)
      light.add(side * 7.55, height, 0.43, 3.73, 0.11, 0.07, color, 2.2)
      light.add(side * 9.7, height / 2, 0.85, 0.3, height, 0.22, color, 1.8)
      for (let k = 0; k < 4; k++) {
        shell.add(side * 9.7, 2 + 0.8 * k, 0, 1.26, 0.32, 1.68, titanium)
        light.add(side * (8.65 - 0.56 * k), 0.032, 0, 0.4, 0.015, 1.55, color, 1.3, 0)
      }
    }
  }

  // The wake socket grows into an open instruction bus as TRACE moves out.
  frame(0, 8, 480)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const h = 11.5 - i * 1.27
      const x = side * (11 + 0.25 * i)
      const z = 8 - 3.8 * i
      shell.add(x, h / 2 - 4, z, 3.6, h + 8, 3.5, carbon)
      shell.add(x, h, z, 3.75, 0.58, 3.55, copper)
      shell.add(x, h - 1.6, z, 3.73, 2.65, 3.48, titanium)
      light.add(x - side * 1.89, h - 1.22, z, 0.08, 1.24, 2.58, i < 5 ? violet : cyan, 1.8)
      for (let j = 0; j < 5; j++) {
        light.add(x - side * 1.83, h - 3.6 - 0.52 * j, z, 0.08, 0.08, 1.65, cyan, 1.65)
      }
    }
  }
  frame(0, 8, 445)
  gate('MEMORY VAULT', cyan, 5.7)
  frame(0, 8, 360)
  gate('DATA CORRUPTION', red)
  // A four-metre takeoff marker for a sprint jump. Leave the center arrow legible.
  for (const x of [-4.2, 4.2]) {
    light.add(x, 0.035, 4, 7.2, 0.015, 0.32, amber, 1.8)
    light.add(x, 0.035, 4.55, 7.2, 0.015, 0.12, amber, 1.8)
  }
  frame(0, 8, 300)
  gate('DATA SURFER', amber)
  frame(0, 8, 225)
  gate('OVERCLOCK', amber)
  frame(0, 8, -98)
  signs.add(shell.frame, 6.8, 'WALL   /   JUMP', violet)
  for (const [i, p] of checkpoints.entries()) {
    frame(p.x, p.y, p.z, p.heading)
    gate('MEMORY  /  0' + (i + 1), i === 5 ? amber : cyan, p.y === 0 ? 5.69 : 7.45)
  }

  // Banks of frosted fins give thermal recovery a distinct silhouette.
  for (const [x, y, z, length, heading] of coolers) {
    frame(x, y, z, heading)
    gate('COOLING', cyan)
    for (const side of [-1, 1]) {
      for (let t = 1; t < length; t += 2) {
        const h = 2.7 + Math.sin(t / length * pi) * 2.2
        shell.add(10 * side, h / 2 - 1.5, -t, 1.5, h + 3, 1.32, titanium)
        light.add(9.2 * side, h / 2, -t, 0.15, h, 0.86, cyan, 1.92)
        light.add(5.7 * side, 0.04, -t, 4.3, 0.02, 0.24, cyan, 1.35)
      }
    }
  }
  const box = new THREE.BoxGeometry()
  shell.build(parent, new THREE.MeshStandardMaterial({ metalness: 0.6, roughness: 0.47 }), box)
  light.build(parent, new THREE.MeshBasicMaterial(), box)
  signs.build(parent)
}

/** ARCHITECT watches the address bus from a suspended diagnostic aperture. */
function sentinel(parent: THREE.Group) {
  const eye = new THREE.Group()
  eye.position.set(0, 28, 390)
  parent.add(eye)
  const frame = new Assembly(), signal = new Assembly()
  for (const side of [-1, 1]) {
    frame.add(side * 31, 0, 0, 39, 2.7, 3, carbon)
    signal.add(side * 31, 0, 1.61, 39, 0.27, 0.2, red, 2)
    for (let i = 0; i < 10; i++) {
      const t = (i - 4.5) * 1.68
      frame.add(side * 16, t, 0, 13 - Math.abs(t), 1.24, 2, titanium)
      signal.add(side * 16, t, 1.2, 12.7 - Math.abs(t), 0.25, 0.2, red, 2.4)
    }
  }
  for (let i = 0; i < 48; i++) {
    const t = pi * i / 24
    const x = Math.cos(t), y = Math.sin(t)
    frame.add(12 * x, 12 * y, 0, 4, 1.54, 5, i % 3 ? carbon : titanium, 1, t)
    signal.add(10.8 * x, 10.8 * y, 2.64, i % 3 ? 0.82 : 2.8, 0.47, 0.32, red, 3.9, t)
    signal.add(7.8 * x, 7.8 * y, 0.3, 0.26, 1, 0.1, red, 1.8, t)
  }
  const box = new THREE.BoxGeometry()
  frame.build(eye, new THREE.MeshStandardMaterial({ metalness: 0.6 }), box)
  const indicator = new THREE.MeshBasicMaterial()
  signal.build(eye, indicator, box)
  eye.add(new THREE.Mesh(new THREE.CircleGeometry(11, 64), new THREE.MeshBasicMaterial({ color: carbon })))
  const pupil = new THREE.Mesh(new THREE.OctahedronGeometry(6.6), indicator)
  pupil.scale.set(0.42, 1, 0.48)
  eye.add(pupil)
  const alert = new THREE.Color(red).multiplyScalar(2.85)
  const waiting = new THREE.Color(amber).multiplyScalar(1.4)
  return (time: number) => {
    pupil.rotation.y = Math.sin(time * 0.6) * 0.52
    indicator.color.copy(waiting).lerp(alert, THREE.MathUtils.smoothstep(time, 3, 3.5))
      .multiplyScalar(1 + 0.23 * Math.sin(time * 1.75))
  }
}

/** All three passes traverse this same opening. The energy field coalesces only
 * around the final approach, leaving the outgoing rail visible after purge. */
function quantumGate(scene: THREE.Object3D) {
  const rim = new THREE.Group()
  rim.position.set(0, 11.9, 0)
  scene.add(rim)
  const shell = new Assembly(), ticks = new Assembly()
  for (let i = 0; i < 96; i++) {
    const t = pi * i / 48
    const x = Math.cos(t), y = Math.sin(t)
    // Clearance for both levels of the physical crossing.
    if (y < -0.42) continue
    shell.add(11.2 * x, 11.2 * y, 0, i % 4 ? 1.5 : 2.36, 0.69, 2.6, i % 4 ? carbon : copper, 1, t)
    ticks.add(10.24 * x, 10.24 * y, 0, 0.11, 0.72, 2.16, 0xffffff, 1, t)
    ticks.add(11.5 * x, 11.5 * y, 1.36, 0.5, 0.27, 0.23, 0xffffff, 1, t)
  }
  const lights = new THREE.MeshBasicMaterial()
  const box = new THREE.BoxGeometry()
  shell.build(rim, new THREE.MeshStandardMaterial({ metalness: 0.56 }), box)
  ticks.build(rim, lights, box)
  const signs = new Signs()
  for (const [text, color] of [['CREATE', cyan], ['SYSTEM PURGE', red], ['QUANTUM GATE', violet]] as const)
    signs.add(new THREE.Matrix4(), 3.85, text, color)
  const face = signs.build(rim)
  const field = new THREE.Mesh(new THREE.PlaneGeometry(23, 23), new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, charge: { value: 0 }, tint: { value: lights.color } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 p;
      void main() {
        p = (uv - .5) * 2.;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform float time, charge;
      uniform vec3 tint;
      varying vec2 p;
      void main() {
        float r = length(p);
        float a = atan(p.y, p.x);
        float filaments = sin(19. * a + 34. * r - time * 2.4) * .018;
        float wave = .5 + .5 * cos(32. * r - 3. * time + sin(a * 5. + time));
        float ring = exp(-abs(r + filaments - .87) * 16.);
        float intensity = ring * .45 + charge * (1. - smoothstep(.1,.94,r)) * (.26 + .46 * wave);
        gl_FragColor = vec4(mix(tint, vec3(.3,.96,1.), wave * charge), intensity);
        #include <colorspace_fragment>
      }`,
  }))
  rim.add(field)
  return (story: Story, time: number) => {
    const mode = story.purged ? 2 : story.phase === 'boot' ? 0 : 1
    face.geometry.setDrawRange(6 * mode, 6)
    lights.color.setHex(mode === 2 ? violet : mode === 1 ? red : cyan).multiplyScalar(2.6)
    field.material.uniforms.time.value = time
    field.material.uniforms.charge.value = story.purged ?
      THREE.MathUtils.smoothstep(story.ride.arc, story.trace.length - 110, story.trace.length - 20) : 0
  }
}

function checksums(scene: THREE.Object3D) {
  const box = new THREE.BoxGeometry()
  const plates = new THREE.MeshStandardMaterial({ metalness: 0.58, roughness: 0.45 })
  const warning = new THREE.MeshBasicMaterial()
  return corruption.map(zone => {
    const shell = new Assembly(), signal = new Assembly(), signs = new Signs()
    const group = new THREE.Group()
    scene.add(group)
    const h = zone.high - zone.low
    group.position.set(zone.x, zone.low, zone.z)
    group.rotation.y = pi
    for (const side of [-1, 1]) {
      const x = side * zone.halfWidth
      shell.add(x, h / 2, 0, .32, h + .46, .5, carbon)
      signal.add(x, h / 2, .28, .21, h + .23, .06, red, 3.5)
      for (let i = 0; i < 3; i++) {
        signal.add(side * (.26 + i * .66), h + .24, 0, .59, .13, .13, red, 2.8, side * .48)
      }
    }
    for (let y = .07; y < h; y += .21)
      signal.add(0, y, 0, zone.halfWidth * 2, .062, .08, red, 3.1)
    signs.add(new THREE.Matrix4(), h + 1.72, zone.purged ? 'INVERT' : 'JUMP', red, 6)
    signs.build(group)
    shell.build(group, plates, box)
    signal.build(group, warning, box)
    return group
  })
}

export function buildStoryWorld(scene: THREE.Object3D) {
  const scans = checksums(scene)
  const animateCity = buildCity(scene, arenaTowers)
  const updateGate = quantumGate(scene)
  const vents = ventLights(scene)
  const course = new THREE.Group()
  scene.add(course)
  // The incoming bus joins the last bend tangentially. Separate the overlapping
  // plating by a small render bias so the two edge patterns don't flicker.
  buildCourse(course, arenaDecks.map(d => d.id === 'inner-south' ?
    { ...d, start: [d.start[0], d.start[1] + 0.04, d.start[2]] } : d), arenaObstacles)
  wayfinding(course)
  const updateEye = sentinel(course)
  const board = buildSurfer()
  board.root.position.set(0, 8.8, 298)
  course.add(board.root)
  return (story: Story, time: number, eye: THREE.Vector3, high: boolean) => {
    animateCity(time, eye, high)
    updateGate(story, time)
    for (let i = 0; i < scans.length; i++) scans[i].visible = story.purged === corruption[i].purged
    vents.visible = story.purged
    course.visible = !story.purged
    if (!course.visible) return
    updateEye(time)
    board.root.visible = story.phase === 'boot' && story.tutorial !== 'drive'
    board.root.rotation.set(-0.2, 1.3 + Math.sin(time) * 0.45, 0.3)
    board.root.position.y = 8.8 + 0.12 * Math.sin(2 * time)
    board.power(time, 0, 0)
  }
}
