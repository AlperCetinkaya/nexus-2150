import * as THREE from 'three'
import { towerSolids } from './towers'
import type { Solid } from './layout'

const TAU = Math.PI * 2
const alloy = 0x536b7e, shell = 0x26333d, voidMetal = 0x0b1522, copper = 0xc77a45
const ice = 0x5ce8f5, lamp = 0xffb347, violet = 0xa78bfa

/** Share the draw calls for panels, bus lines and sockets across the vault. */
export class Assembly {
  private parts: { matrix: THREE.Matrix4, color: THREE.Color }[] = []
  private local = new THREE.Object3D()
  frame = new THREE.Matrix4()

  add(x: number, y: number, z: number, w: number, h: number, d: number,
      color: number, intensity = 1, tilt = 0) {
    this.local.position.set(x, y, z)
    this.local.scale.set(w, h, d)
    this.local.rotation.z = tilt
    this.local.updateMatrix()
    this.parts.push({
      color: new THREE.Color(color).multiplyScalar(intensity),
      matrix: this.local.matrix.clone().premultiply(this.frame),
    })
  }

  build(parent: THREE.Object3D, material: THREE.Material, geometry: THREE.BufferGeometry) {
    const mesh = new THREE.InstancedMesh(geometry, material, this.parts.length)
    this.parts.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, color)
    })
    // Let opaque course geometry reject hidden city fragments early.
    mesh.renderOrder = 1
    parent.add(mesh)
    return mesh
  }
}

/** One procedural atlas lets every bank carry its own maintenance address. */
function labels(scene: THREE.Object3D, banks: readonly Solid[]) {
  const canvas = document.createElement('canvas')
  const size = 256
  const columns = 4
  const rows = Math.ceil(banks.length / columns)
  canvas.width = columns * size
  canvas.height = rows * size
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const faces: number[] = []
  const uvs: number[] = []
  banks.forEach(({ center: [x, , z], size: [w, , d] }, i) => {
    const col = i % columns
    const row = Math.floor(i / columns)
    ctx.setTransform(1, 0, 0, 1, col * size, row * size)
    ctx.fillStyle = '#152330'
    ctx.fillRect(0, 0, size, size)
    ctx.fillStyle = '#91aec0'
    ctx.textAlign = 'center'
    ctx.font = 'bold 157px sans-serif'
    ctx.fillText(String(i + 1).padStart(2, '0'), 128, 171)
    ctx.font = 'bold 21px monospace'
    ctx.fillText('MEMORY  /  BANK', 128, 41)
    ctx.fillStyle = i % 3 ? '#5ce8f5' : '#ffb347'
    ctx.fillRect(32, 190, 91, 8)
    for (let b = 0; b < 12; b++) {
      ctx.fillRect(128 + b * 8, 190, (b * i) % 3 + 2, 8)
    }
    for (const side of [-1, 1]) {
      const scale = Math.min(11, d * 0.56)
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
        faces.push(x + side * (w / 2 + 0.29), 7 + scale * (v - 0.5), z + side * (d * 0.14 - scale * (u - 0.5)))
        uvs.push((col + u) / columns, 1 - (row + 1 - v) / rows)
      }
    }
  })
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(faces, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map })))
}

function vaultBanks(scene: THREE.Object3D, banks: readonly Solid[], panel: Assembly, led: Assembly, pipes: Assembly,
                    metal: THREE.Material, light: THREE.Material, box: THREE.BufferGeometry) {
  const detail: { x: number, z: number, faces: THREE.Group }[] = []
  banks.forEach(({ center: [x, y, z], size: [w, h, d] }, i) => {
    // The full-height silhouettes and long status lights stay in the global
    // batches. Small fins and contacts can be culled one bank at a time.
    const fins = new Assembly()
    const pins = new Assembly()
    const faces = new THREE.Group()
    const top = y + h / 2
    const signal = [lamp, ice, ice, ice, lamp, violet][i % 6]
    panel.add(x, y, z, w - 1, h, d - 1, voidMetal)
    // Twin shoulders, cooling fins and recessed address channels.
    for (const side of [-1, 1]) {
      const face = new THREE.Matrix4().makeRotationY(side * Math.PI / 2).setPosition(x + side * w / 2, 0, z)
      fins.frame = pins.frame = panel.frame = led.frame = pipes.frame = face
      const cabinet = d * 0.59
      const offset = -d * 0.14
      panel.add(offset, y, -0.44, cabinet, h, 0.75, shell)
      panel.add(offset, top - 1.6, -0.2, cabinet, 3.2, 0.4, alloy)
      led.add(offset, top - 3, 0.01, cabinet, 0.18, 0.06, signal, 2)
      for (let fy = top - 6; fy >= -30; fy -= 9) {
        fins.add(offset, fy - 2, -0.12, cabinet - 0.6, 7, 0.22, i % 3 === 1 ? alloy : shell)
        for (let k = 0; k < 4; k++) {
          fins.add(offset, fy - k * 0.78, 0.09, cabinet - 1, 0.38, 0.28, voidMetal)
        }
        pins.add(offset - cabinet / 3, fy - 4.65, 0, 1.3, 0.22, 0.08, signal, 1.9)
        pins.add(offset - cabinet / 3 + 1.73, fy - 4.65, 0, 1.3, 0.22, 0.08, ice, 0.48)
      }

      // Exposed gold cryogenic lines have conductive collars at the joins.
      for (let p = 0; p < 3; p++) {
        const line = d * (0.21 + p * 0.073)
        pipes.add(line, y, -0.04, 0.44, h, 0.44, p === 2 ? alloy : copper)
      }
      for (let fy = top - 4; fy >= -28; fy -= 15) {
        fins.add(d * 0.283, fy, -0.02, d * 0.24, 1.3, 1.08, shell)
        pins.add(d * 0.283, fy, 0.54, d * 0.18, 0.11, 0.08, signal)
      }
      panel.add(d * 0.442, y, -0.28, d * 0.085, h, 0.65, alloy)
      led.add(d * 0.442, y - 1.2, 0.07, 0.22, h - 3, 0.1, signal, 2.6)

      fins.frame = pins.frame = panel.frame = led.frame = pipes.frame = new THREE.Matrix4()
      const edge = z + side * d / 2
      panel.add(x, y, edge - side * 0.35, w * 0.8, h, 0.4, shell)
      panel.add(x + side * w * 0.28, y, edge - side * 0.32, w * 0.19, h, 0.65, alloy)
      led.add(x + side * w * 0.31, y, edge + side * 0.02, 0.21, h * 0.92, 0.08, signal, 2)
      // Laminated corner armor, with an exposed status trace underneath.
      panel.add(x + side * w * 0.443, y, edge - side * 0.56, w * 0.063, h, 0.92, copper)
      led.add(x + side * w * 0.375, 12, edge + side * 0.02, 0.09, 26, 0.08, signal)
      for (let j = 0; j < 5; j++) {
        fins.add(x + side * w * 0.277, 6 + j * 1.42, edge + side * 0.1, w * 0.22, 0.83, 0.5, voidMetal, 1, 0.48 * side)
      }
      // Socketed stacks of memory dies with binary status lights.
      for (let fy = top - 8; fy >= -30; fy -= 12) {
        const address = x - w * 0.1 * side
        fins.add(address, fy, edge, w * 0.49, 10, 0.43, voidMetal)
        for (let bit = 0; bit < 5; bit++) {
          const sx = address + (bit - 2) * w * 0.084
          fins.add(sx, fy, edge + side * 0.24, w * 0.07, 8.2, 0.21, shell)
          pins.add(sx, fy + 3.4, edge + side * 0.38, 0.25, 0.58, 0.1, signal, bit % 3 === 0 ? 2.1 : 0.36)
        }
      }
    }
    for (let fin = -3; fin <= 3; fin++) {
      panel.add(x + w * fin * 0.1, top + 0.85, z, w * 0.05, 1.7, d * 0.7, alloy)
    }
    fins.build(faces, metal, box)
    pins.build(faces, light, box)
    scene.add(faces)
    detail.push({x, z, faces})
  })
  return (eye: THREE.Vector3, high: boolean) => {
    for (const bank of detail) {
      const distance = Math.hypot(bank.x - eye.x, bank.z - eye.z)
      const radius = high ? 145 : 64
      bank.faces.visible = distance < radius + (bank.faces.visible ? 5 : 0)
    }
  }
}

function horizon(panel: Assembly, led: Assembly, extended: boolean) {
  // The outlying dies form a second, lower-detail ring around the access aisle.
  const count = extended ? 108 : 52
  for (let i = 0; i < count; i++) {
    const a = TAU * i / count
    const x = extended ? 35 + Math.sin(a) * (202 + i % 29) : 23 + Math.sin(a) * (134 + (i * 13) % 47)
    const z = extended ? 110 + Math.cos(a) * (448 + i % 47) : -55 + Math.cos(a) * (170 + (i * 7) % 39)
    const top = 22 + (i * 31) % 81
    const w = 10 + (i * 11) % 12
    panel.add(x, top / 2 - 40, z, w, top + 80, 16, shell)
    panel.add(x + w * 0.39, top / 2 - 36, z, w * 0.25, top + 88, 17, voidMetal)
    for (const side of [-1, 1]) {
      led.add(x - w * 0.37, top / 2 - 32, z + side * 8, 0.33, top + 42, 0.36, i % 3 ? ice : violet, 2)
      for (let j = 0; j < 5; j++) {
        panel.add(x, top - j * 7 - 3, z + side * 8, w * 0.65, 4.2, 1, voidMetal)
      }
    }
  }
  // Substrate deep in the chasm. The transport lines below the player imply
  // a second layer of traffic if the camera looks down over a ledge.
  const z = extended ? 110 : -55
  const span = extended ? 900 : 380
  panel.add(20, -78, z, 320, 3, span, voidMetal)
  for (let i = 0; i < 20; i++) {
    const x = -98 + i * 12
    const y = -64 + (i * 17) % 38
    panel.add(x, y - 1.5, z, 8, 3, span - 16, shell)
    led.add(x - 2, y, z, 0.32, 0.1, span - 16, i % 3 ? ice : lamp, 1.4)
    led.add(x - 1, y, z, 0.14, 0.1, span - 16, ice)
  }
}

function processor(scene: THREE.Object3D, extended: boolean, metal: THREE.Material,
                   light: THREE.Material, box: THREE.BufferGeometry) {
  const hub = new THREE.Group()
  // Leave clearance for a fully extended camera boom over a jumping rider.
  if (extended) hub.position.set(22, 36, -158)
  else hub.position.set(0, 31, -120)
  scene.add(hub)
  const armature = new THREE.Group()
  const chip = new THREE.Group()
  hub.add(armature, chip)

  // The fixed stator frames two moving field rings and a ceramic processor.
  const ring = (parent: THREE.Group, r: number, tube: number, color: number, power: number) => {
    const surface = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) })
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, 112), surface)
    parent.add(hoop)
    return hoop
  }
  const base = new THREE.MeshStandardMaterial({ color: voidMetal, metalness: 0.62 })
  hub.add(new THREE.Mesh(new THREE.TorusGeometry(14, 1.16, 8, 96), base))
  ring(hub, 12.76, 0.24, lamp, 3.5)
  ring(hub, 15.48, 0.1, lamp, 2.1)
  const shield = new Assembly()
  const phases = new Assembly()
  for (let i = 0; i < 72; i++) {
    const t = TAU * i / 72
    const dx = Math.cos(t), dy = Math.sin(t)
    shield.add(14.1 * dx, 14.1 * dy, 0, 2.15, 1.12, 3, i % 6 ? shell : copper, 1, t)
    phases.add(14.1 * dx, 14.1 * dy, 0, i % 3 ? 0.43 : 1.6, 0.22, 3.08, lamp, 2.3, t)
  }
  // Superconducting columns anchor the gyroscope in the upper stack.
  for (let x = -2; x <= 2; x++) {
    phases.add(x * 1.28, 61, 0, x === 0 ? 0.61 : 0.24, 94, 0.35, lamp, 2.4)
    for (const side of [-1, 1]) {
      shield.add(side * 15.2, x * 1.8, 0, 2.4, 1.28, 3.5, copper)
      phases.add(side * 15.2, x * 1.8, 0, 1.9, 0.33, 3.66, lamp, 2)
    }
  }
  shield.build(hub, metal, box)
  phases.build(hub, light, box)
  ring(armature, 11.4, 0.15, ice, 2.8).rotation.y = 0.66
  ring(armature, 11.95, 0.08, ice, 1.9).rotation.y = -0.66
  const tile = new Assembly()
  const glow = new Assembly()
  tile.add(0, 0, 0, 11, 11, 2, voidMetal)
  glow.add(0, 0, 0, 9.8, 9.8, 2.14, lamp, 2.2)
  tile.add(0, 0, 0, 9.1, 9.1, 2.25, copper)
  tile.add(0, 0, 0, 8.2, 8.2, 2.37, shell)
  glow.add(0, 0, 0, 5, 5, 2.45, lamp, 3.4)
  tile.add(0, 0, 0, 3.7, 3.7, 2.5, voidMetal)
  glow.add(0, 0, 0, 2.6, 2.6, 2.6, 0xffe8ab, 4)
  for (let pin = -6; pin <= 6; pin++) {
    tile.add(pin * 0.77, 0, 0, 0.34, 13.2, 1, copper)
    tile.add(0, pin * 0.77, 0, 13.2, 0.34, 0.98, copper)
  }
  tile.build(chip, metal, box)
  glow.build(chip, light, box)
  chip.rotation.z = Math.PI / 4

  // Soft scatter local to the processor, even on the low quality preset.
  const field = new THREE.Mesh(new THREE.PlaneGeometry(58, 58), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main(){
        vUv=uv;
        gl_Position=projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      void main(){
        float r=length(vUv-.5);
        float glow=pow(max(1.-r * 2.,0.),3.);
        float band=exp(-abs(r-.24) * 39.);
        gl_FragColor=vec4(vec3(1.,.42,.1), glow*.55 + band*.18);
        #include <colorspace_fragment>
      }`,
  }))
  field.position.z = 2
  hub.add(field)

  return (time: number) => {
    chip.rotation.y = Math.sin(time * 0.44) * 0.44
    armature.rotation.z = time * 0.26
  }
}

/** Parallel optical buses spanning the spaces between banks. */
function traffic(scene: THREE.Object3D, extended: boolean, panel: Assembly, led: Assembly,
                 box: THREE.BufferGeometry, light: THREE.Material) {
  const lanes = [
    [-24, 22, -49, 306, 0],
    [48, 22, -49, 306, 0],
    [86, 23, -49, 306, 0],
    [18, 17, -166, 288, Math.PI / 2],
    [18, 19, 47, 288, Math.PI / 2],
    [18, -21, -52, 288, Math.PI / 2],
    [18, -22, -80, 288, Math.PI / 2],
    [18, -19, -7, 288, Math.PI / 2],
  ]
  if (extended) {
    for (const lane of lanes) if (lane[1] > 0) lane[1] += 8
    lanes.push([-16, 24, 275, 550, 0], [16, 25, 275, 550, 0])
    for (let i = 0; i < 6; i++) lanes.push([0, i % 2 ? 22 : -12, 143 + i * 64, 314, Math.PI / 2])
  }
  const packetsPerLane = 6
  const packets = new Assembly()
  const streams = lanes.map(([x, y, z, length, yaw], i) => {
    const frame = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z)
    panel.frame = led.frame = packets.frame = frame
    panel.add(0, 0, 0, 2.1, 0.56, length, shell)
    for (const side of [-1, 1]) {
      const color = side > 0 ? ice : (i % 2 ? lamp : violet)
      panel.add(side * 1.26, 0, 0, 0.54, 0.9, length, voidMetal)
      led.add(side * 1.26, 0, 0, 0.19, 0.98, length, color, 0.69)
      for (let j = 0; j < packetsPerLane; j++) {
        packets.add(side * 1.26, 0, 0, 0.56, 1.3, 5 + j % 3 * 2, color, 2.8)
      }
    }
    return { frame, length }
  })
  const trains = packets.build(scene, light, box)
  trains.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  // The first frame's positions cannot define a static culling sphere.
  trains.frustumCulled = false
  // Rotation and scale are fixed. Offset the original packet positions
  // along the lane's local Z axis without recomposing 96 matrices per frame.
  const matrices = trains.instanceMatrix.array
  const origins = matrices.slice()
  return (time: number) => {
    let index = 0
    for (const { frame, length } of streams) {
      for (let side = -1; side <= 1; side += 2) {
        for (let j = 0; j < packetsPerLane; j++) {
          const distance = (time * 25 + (j / packetsPerLane + index * 0.129) * length) % length
          const travel = side * (distance - length / 2)
          const offset = 16 * index++ + 12
          matrices[offset] = origins[offset] + frame.elements[8] * travel
          matrices[offset + 2] = origins[offset + 2] + frame.elements[10] * travel
        }
      }
    }
    trains.instanceMatrix.needsUpdate = true
  }
}

export function buildCity(scene: THREE.Object3D, banks: readonly Solid[] = towerSolids) {
  const extended = banks !== towerSolids
  const panel = new Assembly()
  const led = new Assembly()
  const pipes = new Assembly()
  const metal = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.36, roughness: 0.52 })
  const light = new THREE.MeshBasicMaterial()
  const box = new THREE.BoxGeometry()
  labels(scene, banks)
  const cull = vaultBanks(scene, banks, panel, led, pipes, metal, light, box)
  horizon(panel, led, extended)
  const transmit = traffic(scene, extended, panel, led, box, light)
  const rotate = processor(scene, extended, metal, light, box)
  panel.build(scene, metal, box)
  led.build(scene, light, box)
  pipes.build(scene, metal, new THREE.CylinderGeometry(1, 1, 1, 8, 1, true))
  let lastTime = -1
  return (time: number, eye: THREE.Vector3, high: boolean) => {
    cull(eye, high)
    if (time === lastTime) return
    lastTime = time
    transmit(time)
    rotate(time)
  }
}
