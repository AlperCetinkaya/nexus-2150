import {
  Bone, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Quaternion, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3,
} from 'three'

// All profiles and attachment points are authored in centimetres, +Z at the back.
type Point = [x: number, y: number, z: number]
type Section = [y: number, radiusX: number, radiusZ: number, z?: number, x?: number, pitch?: number]
export const shell = 0x536678
export const alloy = 0xadc3cb
export const carbon = 0x26333d
export const rubber = 0x111820
export const amber = 0xffa638
export const trace = 0x5ce8f5

/** Bake the individual plates into two material groups. Each vertex belongs
 * to exactly one bone so hard surfaces never bend or shear at a joint. */
export class Armor {
  readonly light = new MeshBasicMaterial({ color: new Color(trace).multiplyScalar(2.6) })
  private readonly bones: Bone[] = []
  private readonly indices: number[][] = [[], []]
  private readonly positions: number[] = []
  private readonly colors: number[] = []
  private readonly joints: number[] = []
  private readonly weights: number[] = []

  attach(parent: Bone | null, x: number, y: number, z: number) {
    const bone = new Bone()
    parent?.add(bone)
    bone.position.set(x / 100, y / 100, z / 100)
    bone.updateWorldMatrix(true, false)
    this.bones.push(bone)
    return bone
  }

  private vertex(point: Vector3, color: Color) {
    const joint = this.bones.length - 1
    point.multiplyScalar(0.01)
    if (joint >= 0) {
      point.applyMatrix4(this.bones[joint].matrixWorld)
      this.joints.push(joint, 0, 0, 0)
      this.weights.push(1, 0, 0, 0)
    }
    this.positions.push(point.x, point.y, point.z)
    this.colors.push(color.r, color.g, color.b)
  }

  // Loft chamfered cross sections. Duplicate the rings at each change
  // of slope to keep the bevels crisp and the wrapped surfaces smooth.
  plate(tint: number, sections: Section[], exponent = 0.73) {
    const color = new Color(tint)
    const index = this.indices[tint === trace ? 1 : 0]
    const sides = 12
    const curve = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), exponent)
    const rings = sections.map(([y, w, d, z = 0, x = 0, pitch = 0]) =>
      Array.from({ length: sides }, (_, k) => {
        const angle = ((k + 0.5) / sides) * Math.PI * 2
        const depth = curve(Math.cos(angle))
        return new Vector3(x + w * curve(Math.sin(angle)), y + depth * pitch, z + d * depth)
      }))
    for (let row = 1; row < rings.length; row++) {
      const start = this.positions.length / 3
      for (const ring of [rings[row - 1], rings[row]]) {
        for (const point of ring) this.vertex(point.clone(), color)
      }
      for (let k = 0; k < sides; k++) {
        const a = start + k, b = start + ((k + 1) % sides)
        index.push(a, b, b + sides, a, b + sides, a + sides)
      }
    }
    for (const top of [false, true]) {
      const start = this.positions.length / 3
      for (const p of rings[top ? rings.length - 1 : 0]) this.vertex(p, color)
      for (let i = 1; i < sides - 1; i++) {
        if (top) index.push(start, start + i, start + i + 1)
        else index.push(start, start + i + 1, start + i)
      }
    }
  }

  line(tint: number, radius: number, ...points: Point[]) {
    const color = new Color(tint)
    const index = this.indices[tint === trace ? 1 : 0]
    for (let i = 1; i < points.length; i++) {
      const start = this.positions.length / 3
      const a = new Vector3(...points[i - 1]), b = new Vector3(...points[i])
      const axis = b.clone().sub(a)
      const segment = new CylinderGeometry(radius, radius, axis.length() + radius * 0.45, 6)
      segment.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis.normalize()))
      const midpoint = a.lerp(b, 0.5)
      const attr = segment.getAttribute('position')
      for (let j = 0; j < attr.count; j++) {
        this.vertex(new Vector3().fromBufferAttribute(attr, j).add(midpoint), color)
      }
      for (const id of segment.index!.array) index.push(start + id)
      segment.dispose()
    }
  }

  private build() {
    const geo = new BufferGeometry()
    const [shells, lights] = this.indices
    geo.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geo.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    geo.setIndex(shells.concat(lights))
    geo.addGroup(0, shells.length, 0)
    geo.addGroup(shells.length, lights.length, 1)
    geo.computeVertexNormals()
    const metal = new MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.31 })
    return { geo, materials: [metal, this.light] }
  }

  rigid() {
    const { geo, materials } = this.build()
    return new Mesh(geo, materials)
  }

  skin() {
    const { geo, materials } = this.build()
    geo.setAttribute('skinIndex', new Uint16BufferAttribute(this.joints, 4))
    geo.setAttribute('skinWeight', new Float32BufferAttribute(this.weights, 4))
    const mesh = new SkinnedMesh(geo, materials)
    mesh.add(this.bones[0])
    mesh.bind(new Skeleton(this.bones))
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    return mesh
  }
}
