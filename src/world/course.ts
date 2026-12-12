import {
  BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace,
  type Material, type Object3D,
} from 'three'
import { decks, obstacles, point, type Deck, type Solid } from './layout'

type Point = ReturnType<typeof point>
const cyan = new Color('#5CE8F5').multiplyScalar(2)
const amber = new Color('#FFB347').multiplyScalar(2)
const red = new Color('#FF405C').multiplyScalar(1.5)
const violet = new Color('#A78BFA').multiplyScalar(1.7)
const white = new Color('#d4ecf4')
const iron = new Color('#26333D')
const silver = new Color('#778e9f')
const dark = new Color('#101b26')
const black = new Color('#080d14')
const gold = new Color('#FFB347')
const caution = new Color('#fa6740')

function canvas(width: number, height: number) {
  const surface = document.createElement('canvas')
  surface.width = width
  surface.height = height
  return surface.getContext('2d')!
}

function texture(ctx: CanvasRenderingContext2D) {
  const map = new CanvasTexture(ctx.canvas)
  map.colorSpace = SRGBColorSpace
  map.wrapT = RepeatWrapping
  map.anisotropy = 4
  return map
}

/** A 9-metre run of a bus. Bake small details once so they mip out at distance. */
function deckPlating() {
  const ctx = canvas(2048, 1024)
  ctx.fillStyle = '#182631'
  ctx.fillRect(0, 0, 2048, 1024)
  // Repeatable brushed metal grain.
  let seed = 19
  function grain() {
    seed = Math.imul(seed, 16807) >>> 0
    return seed / 4294967296
  }

  function plate(x: number, y: number, w: number, h: number, color: string) {
    const cut = Math.min(w / 8, 18)
    ctx.save()
    ctx.translate(x, y)
    ctx.beginPath()
    ctx.moveTo(cut, 0)
    ctx.lineTo(w - cut, 0)
    ctx.lineTo(w, cut)
    ctx.lineTo(w, h - cut)
    ctx.lineTo(w - cut, h)
    ctx.lineTo(cut, h)
    ctx.lineTo(0, h - cut)
    ctx.lineTo(0, cut)
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
    ctx.strokeStyle = '#8395a3'
    ctx.lineWidth = 1.5
    ctx.stroke()
    ctx.fillStyle = '#18222c'
    for (const a of [16, w - 16]) {
      for (const b of [16, h - 16]) {
        ctx.beginPath()
        ctx.arc(a, b, 3, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.restore()
  }

  plate(816, 4, 416, 1016, '#455667')
  for (let half = 0; half < 2; half++) {
    if (half) ctx.setTransform(-1, 0, 0, 1, 2048, 0)
    plate(2, 3, 149, 1018, '#354655')
    plate(159, 3, 194, 1018, '#263440')
    plate(360, 3, 450, 538, '#506170')
    plate(360, 547, 450, 474, '#4c5e6c')

    // Array of copper traces terminating at a bank of staggered vias.
    for (let i = 0; i < 6; i++) {
      const x = 180 + 14 * i
      const y = 280 + 34 * i
      ctx.strokeStyle = i % 3 === 0 ? '#b9915c' : '#526371'
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, y)
      ctx.lineTo(x + 66, y + 66)
      ctx.lineTo(x + 66, y + 385)
      ctx.lineTo(x, y + 451)
      ctx.lineTo(x, 1024)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(x + 66, y + 385, 7, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.fillStyle = '#243542'
    for (let i = 0; i < 22; i++) ctx.fillRect(24, 104 + i * 18, 100, 10)
    for (const y of [70, 590]) {
      ctx.fillRect(392, y, 48, 10)
      ctx.fillRect(392, y + 14, 22, 4)
      ctx.fillRect(420, y + 14, 11, 4)
      ctx.fillRect(770, y + 252, 12, 68)
      ctx.fillRect(750, y + 252, 12, 68)
    }
    ctx.fillStyle = '#8194a4'
    for (let j = 0; j < 4; j++) {
      ctx.fillRect(851, 78 + j * 12, 12 + j * 3, 5)
      ctx.fillRect(328, 80 + j * 228, 6, 128)
    }
  }
  for (let i = 0; i < 38000; i++) {
    ctx.fillStyle = grain() < 0.5 ? '#ffffff0a' : '#00000015'
    ctx.fillRect(grain() * 2048, grain() * 1024, 1, 4 + grain() * 21)
  }
  return texture(ctx)
}

/** Static surface batches stay independent of the Rapier collision count. */
class Batch {
  private positions: number[] = []
  private colors: number[] = []
  private uv: number[] = []
  private indices: number[] = []

  quad(a: Point, b: Point, c: Point, d: Point, color: Color, v0 = 0, v1 = 1) {
    const i = this.positions.length / 3
    this.positions.push(...a, ...b, ...c, ...d)
    this.uv.push(0, v0, 1, v0, 1, v1, 0, v1)
    for (let j = 0; j < 4; j++) this.colors.push(color.r, color.g, color.b)
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  finish(scene: Object3D, material: Material, castShadow = false) {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    g.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    const mesh = new Mesh(g, material)
    mesh.castShadow = castShadow
    mesh.receiveShadow = true
    scene.add(mesh)
  }
}

function decorate(d: Deck, floor: Batch, metal: Batch, light: Batch) {
  const L = d.length
  const w = d.width / 2
  const launch = d.id === 'launch'
  const sideRoute = d.id.startsWith('step') || d.id === 'cache'
  const tint = launch ? amber : sideRoute ? violet : cyan
  const count = d.radius ? (d.radius > 32 ? 48 : 32) : 1
  const repeats = Math.ceil(L / 9)
  const at = (x: number, t: number, y = 0) => point(d, x, t, y)

  for (let i = 0; i < count; i++) {
    const a = i * L / count
    const b = (i + 1) * L / count
    const strip = (batch: Batch, color: Color, x1: number, x2: number, y1: number, y2 = y1) =>
      batch.quad(at(x1, a, y1), at(x2, a, y2), at(x2, b, y2), at(x1, b, y1), color,
        i * repeats / count, (i + 1) * repeats / count)
    strip(floor, white, -w, w, 0)
    strip(metal, dark, -w + 0.3, w - 0.3, -1.2)
    for (const s of [-1, 1]) {
      const edge = s * w
      strip(metal, silver, edge, edge - s * 0.08, 0, -0.22)
      strip(metal, dark, edge - s * 0.08, edge - s * 0.08, -0.22, -1)
      strip(light, tint, edge - s * 0.07, edge - s * 0.07, -0.42, -0.48)
      strip(metal, iron, edge - s * 0.08, edge - s * 0.3, -1, -1.2)
      strip(light, tint, edge - s * 0.18, edge - s * 0.3, 0.009)
      strip(metal, silver, edge - s * 0.39, edge - s * 0.43, 0.009)
      if (w > 4 && d.id !== 'split') {
        const lane = s * Math.min(3.6, w * 0.5)
        strip(metal, dark, lane, lane + s * 0.4, 0.008)
        strip(metal, white, lane, lane + s * 0.06, 0.012)
        strip(metal, silver, lane + s * 0.35, lane + s * 0.4, 0.012)
      }
    }
  }
  for (const t of [0, L]) {
    metal.quad(at(-w, t), at(w, t), at(w - 0.3, t, -1.2), at(-w + 0.3, t, -1.2), iron)
    if (sideRoute || launch || d.id === 'landing') {
      light.quad(at(-w, t, -0.2), at(w, t, -0.2), at(w, t, -0.32), at(-w, t, -0.32), tint)
    }
  }

  // Bus marker lights and raised conduits on the outside faces.
  for (let t = 0.6; t < L - 2; t += 4) {
    for (const s of [-1, 1]) {
      const x = s * (w - 0.05)
      metal.quad(at(x, t, -0.12), at(x, t + 0.6, -0.12), at(x, t + 0.6, -1.12), at(x, t, -1.12), silver)
      if (w <= 4 || d.id === 'split') continue
      const lane = s * Math.min(3.6, w * 0.5)
      const a = lane + s * 0.12
      const b = lane + s * 0.28
      light.quad(at(a, t, 0.015), at(b, t, 0.015), at(b, t + 1.4, 0.015), at(a, t + 1.4, 0.015), tint)
    }
  }

  // Chevrons face into the next turn. The amber takeoff has a faster cadence.
  const spacing = launch ? 2.2 : d.id === 'rise' ? 6 : 17
  const size = Math.min(w * 0.48, launch ? 2.6 : 1.6)
  for (let t = d.id === 'dock' || d.id === 'wake' ? 27 : 3; t < L - 1; t += spacing) {
    for (const s of [-1, 1]) {
      for (let j = 0; j < (launch ? 1 : 2); j++) {
        const v = t - j * 0.73
        const b = v - size * 0.43
        const r = s * size
        const batch = j === 0 ? light : metal
        batch.quad(at(0, v, 0.018), at(r, b, 0.018), at(r, b + 0.34, 0.018), at(0, v + 0.34, 0.018),
          j === 0 ? tint : silver)
      }
    }
  }
}

// Stencilled lettering shares a single atlas, including the larger dock marking.
const labels = ['01', 'V A U L T', 'D A T A   B U S', 'J U M P', 'B Y P A S S', 'C A C H E']
function stencilAtlas() {
  const ctx = canvas(512, labels.length * 160)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'white'
  labels.forEach((text, i) => {
    ctx.font = '900 136px sans-serif'
    ctx.fillText(text, 256, 84 + i * 160, 494)
  })
  return texture(ctx)
}

function stencil(batch: Batch, color: Color, row: number, a: Point, b: Point, c: Point, d: Point) {
  batch.quad(a, b, c, d, color, 1 - (row + 1) / labels.length, 1 - row / labels.length)
}

function hardware(s: Solid, metal: Batch, light: Batch, signs: Batch) {
  const [x, y, z] = s.center
  const [width, h, length] = s.size
  const sn = Math.sin(s.rotation[1])
  const cs = Math.cos(s.rotation[1])
  const wall = s.id.startsWith('wall')
  const tower = s.id.startsWith('beacon') || s.id.startsWith('relay')
  const w = width / 2
  const l = length / 2
  const p = (u: number, v: number, t: number): Point =>
    [x + u * cs + t * sn, y + v - h / 2, z + t * cs - u * sn]

  function shell(color: Color, r: number, t: number, bottom: number, top: number) {
    const bevel = Math.min(0.17, r * 0.26)
    const ring = [
      [-r, t - bevel], [-r + bevel, t], [r - bevel, t], [r, t - bevel],
      [r, -t + bevel], [r - bevel, -t], [-r + bevel, -t], [-r, -t + bevel],
    ]
    for (let i = 0; i < 8; i++) {
      const [a, b] = ring[i]
      const [c, d] = ring[(i + 1) % 8]
      metal.quad(p(a, bottom, b), p(c, bottom, d), p(c, top, d), p(a, top, b), color)
    }
    metal.quad(p(-r, top, t - bevel), p(r, top, t - bevel), p(r, top, -t + bevel), p(-r, top, -t + bevel), color)
    for (const side of [-1, 1]) {
      const e = t * side
      const f = (t - bevel) * side
      metal.quad(p(-r + bevel, top, e), p(r - bevel, top, e), p(r, top, f), p(-r, top, f), color)
    }
  }

  if (s.id === 'adhesion') {
    // Violet address lines run along the magnetic face, +X on this lane.
    shell(dark, w, l, 0, h)
    const q = (z: number, y: number) => p(w + 0.012, y, z)
    for (const y of [0.15, 0.26, 1.52, 4.48, 5.71]) {
      light.quad(q(-l, y), q(l, y), q(l, y + 0.065), q(-l, y + 0.065), violet)
    }
    for (let z = -l + 0.4; z < l - 2; z += 2.6) {
      for (const y of [0.55, 4.75]) {
        metal.quad(q(z, y), q(z + 1.8, y), q(z + 2.15, y + 0.72), q(z + 0.35, y + 0.72), silver)
      }
      for (const side of [-1, 1]) {
        light.quad(q(z, 3), q(z + 0.5, 3), q(z + 1.5, 3 + side), q(z + 1, 3 + side), violet)
      }
    }
    return
  }

  if (wall) {
    shell(iron, w, l, 0, h)
    const edge = w + 0.02
    light.quad(p(edge, 0.15, -l), p(edge, 0.15, l), p(edge, 0.22, l), p(edge, 0.22, -l), cyan)
    metal.quad(p(w * 0.7, h + 0.01, -l), p(w * 0.7, h + 0.01, l),
      p(-w * 0.7, h + 0.01, l), p(-w * 0.7, h + 0.01, -l), white)
    for (const offset of [-0.45, 0.45]) {
      for (const sign of [-1, 1]) {
        const mid = 0.78
        light.quad(p(edge, mid, offset - 0.17), p(edge, mid, offset - 0.42),
          p(edge, mid + sign * 0.41, offset + 0.02), p(edge, mid + sign * 0.41, offset + 0.27), amber)
      }
    }
    return
  }

  shell(iron, w, l, 0, h * 0.17)
  shell(dark, w * 0.9, l * 0.9, h * 0.17, h * 0.94)
  shell(tower ? silver : caution, w, l, h * 0.94, h)

  for (const side of [-1, 1]) {
    const f = (a: number, b: number, dz = 0.01) => p(a * side, h * b, side * (l * 0.9 + dz))
    if (!tower) {
      const stripes = Math.floor(w * 2)
      for (let i = 0; i < stripes; i++) {
        const a = w * (-0.8 + 1.6 * i / stripes)
        metal.quad(f(a, 0.32), f(a + 0.36, 0.32), f(a + 0.68, 0.8), f(a + 0.32, 0.8), gold)
      }
      light.quad(f(-w * 0.8, 0.86), f(w * 0.8, 0.86), f(w * 0.8, 0.93), f(-w * 0.8, 0.93), red)
      continue
    }
    // Dock decoder towers with copper endcaps, ports and status lamps.
    for (let i = 0; i < 9; i++) {
      const v = 0.21 + 0.022 * i
      metal.quad(f(-0.84, v), f(0.84, v), f(0.84, v + 0.012), f(-0.84, v + 0.012), silver)
    }
    metal.quad(f(-0.94, 0.45), f(0.94, 0.45), f(0.94, 0.89), f(-0.94, 0.89), black)
    // Echo the suspended processor at the north bend.
    for (const dx of [-1, 1]) {
      for (const dy of [-1, 1]) {
        light.quad(f(0, 0.703 + dy * 0.135, 0.03), f(dx * 0.73, 0.703, 0.03),
          f(dx * 0.56, 0.703, 0.03), f(0, 0.703 + dy * 0.102, 0.03), white)
      }
    }
    light.quad(f(0, 0.766, 0.03), f(0.34, 0.703, 0.03), f(0, 0.64, 0.03), f(-0.34, 0.703, 0.03), amber)
    stencil(signs, gold, 1, f(-0.78, 0.47, 0.03), f(0.78, 0.47, 0.03), f(0.78, 0.55, 0.03), f(-0.78, 0.55, 0.03))
    light.quad(f(-0.95, 0.89), f(0.95, 0.89), f(0.95, 0.94), f(-0.95, 0.94), amber)
    for (let i = 0; i < 5; i++) {
      const q = (a: number, b: number) => p(side * (w * 0.9 + 0.01), h * b, a)
      const t = -0.94 + i * 0.42
      light.quad(q(t, 0.36), q(t + 0.16, 0.36), q(t + 0.16, 0.89), q(t, 0.89), i === 0 ? amber : cyan)
    }
  }
}

function markings(d: Deck, metal: Batch, light: Batch, signs: Batch) {
  const at = (x: number, t: number): Point => point(d, x, t, 0.025)
  function label(row: number, color: Color, x: number, t: number, width: number, height: number) {
    const a = x - width / 2
    const b = x + width / 2
    stencil(signs, color, row, at(a, t), at(b, t), at(b, t + height), at(a, t + height))
  }
  if (d.id === 'split') {
    label(3, gold, -4, 23, 4.8, 2.8)
    label(4, white, 5.5, 23, 4.8, 2.8)
  }
  if (d.id === 'cache') label(5, white, 0, 6, 3.2, 2)
  if (d.id !== 'dock' && d.id !== 'wake') return

  // Boot ring centered on the player. Each quarter ends with a short contact.
  for (let i = 0; i < 96; i++) {
    if (i % 24 === 23) continue
    const pin = i % 24 >= 19
    const ring = (index: number, radius: number, height = 0.025) => {
      const a = index * Math.PI / 48
      return point(d, radius * Math.cos(a), 14 + radius * Math.sin(a), height)
    }
    metal.quad(ring(i, 2.44, 0.008), ring(i + 1, 2.44, 0.008),
      ring(i + 1, 2.12, 0.008), ring(i, 2.12, 0.008), dark)
    const radius = pin ? 2.48 : 2.38
    light.quad(ring(i, radius), ring(i + 1, radius), ring(i + 1, 2.26), ring(i, 2.26), pin ? amber : cyan)
  }
  for (const side of [-1, 1]) {
    label(2, white, side * 6.04, 16, 3.9, 1.53)
    label(0, white, side * 6.04, 11, 8.2, 4.67)
    for (let i = 0; i < 12; i++) {
      const a = 4.8 + i * 0.36
      metal.quad(at(side * a, 32), at(side * (a + 0.17), 32),
        at(side * (a + 0.54), 33.3), at(side * (a + 0.37), 33.3), gold)
    }
  }
}

export function buildCourse(scene: Object3D, roads: readonly Deck[] = decks, props: readonly Solid[] = obstacles) {
  const floor = new Batch()
  const metal = new Batch()
  const light = new Batch()
  const signs = new Batch()
  for (const d of roads) {
    decorate(d, floor, metal, light)
    markings(d, metal, light, signs)
  }
  for (const s of props) hardware(s, metal, light, signs)

  const common = { vertexColors: true, side: DoubleSide }
  floor.finish(scene, new MeshStandardMaterial({ ...common, roughness: 0.55, metalness: 0.38, map: deckPlating() }))
  metal.finish(scene, new MeshStandardMaterial({ ...common, roughness: 0.49, metalness: 0.35 }), true)
  light.finish(scene, new MeshBasicMaterial(common))
  signs.finish(scene, new MeshBasicMaterial({ ...common, map: stencilAtlas(), alphaTest: 0.48 }))
}
