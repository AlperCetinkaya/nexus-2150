import * as T from 'three'
import { Avatar } from './avatar'
import { PlayerState, TICK_RATE } from './sim/player'
import { MAX_NODES, type Trace } from './sim/trajectory'
import { drop } from './world/arena'

interface Playback {
  trace: Trace
  purged: boolean
  echoTick: number
  ride: { attached: boolean, speed: number }
}

const sides = 8
const ring = sides + 1

/** Sweep both profiles once as the player writes the trace. At purge the
 * vertex shader can expose the magnetic core on the very same draw. */
class Strand {
  private readonly shell = new T.BufferAttribute(new Float32Array(MAX_NODES * ring * 3), 3)
  private readonly ink = new T.BufferAttribute(new Float32Array(MAX_NODES * ring * 3), 3)
  private readonly address = new T.BufferAttribute(new Float32Array(MAX_NODES * ring * 3), 3)
  private readonly side = new T.Vector3()
  private readonly radial = new T.Vector3()
  private written = 0
  private source?: Trace
  private readonly material = new T.ShaderMaterial({
    uniforms: { live: { value: 0 }, time: { value: 0 } },
    side: T.DoubleSide,
    vertexShader: `
      attribute vec3 ink, address;
      uniform float live;
      varying vec3 track;
      varying float depth;
      void main() {
        vec4 p = modelViewMatrix * vec4(mix(ink, position, live), 1.);
        depth = -p.z;
        track = address;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 track;
      varying float depth;
      uniform float live, time;
      void main() {
        float lane = abs(fract(track.x * 4. + .5) - .5);
        float d = track.y;
        float transfer = live * smoothstep(.25, .8, track.z);
        vec3 tint = mix(vec3(.11, 1.14, 1.62), vec3(1.8, .66, .073), transfer);
        float spine = 1. - smoothstep(.05,.10,lane);
        float edge = 1. - smoothstep(.01,.041,abs(lane-.28));
        float pulse = 1. - smoothstep(.02,.14,abs(fract(d*.077 - time*.74) - .5));
        float seam = 1. - smoothstep(.007,.026,abs(fract(d*.36)-.5));
        float dash = step(.5, fract(d*1.92));
        float nearWeight = 1. - smoothstep(14., 56., depth);
        vec3 c = tint * (1.26 + .6 * pulse);
        vec3 layer = vec3(.013, .032, .091) + tint * (.08 + pulse*.31);
        layer += tint * (spine * (1.22 + pulse) + edge * (.28 + dash*.73) + seam*.45);
        layer += vec3(.76, .84, 1.) * spine * pulse;
        c = mix(c, layer, nearWeight * live);
        gl_FragColor = vec4(mix(c, vec3(.085,.18,.29), smoothstep(75.,245.,depth)), 1.);
        #include <colorspace_fragment>
      }`,
  })
  private readonly geometry = new T.BufferGeometry()
  readonly mesh = new T.Mesh(this.geometry, this.material)

  constructor() {
    const index = new Uint32Array((MAX_NODES - 1) * sides * 6)
    for (let i = 0, k = 0; i < MAX_NODES - 1; i++) {
      for (let j = i * ring; j < i * ring + sides; j++) {
        index[k++] = j
        index[k++] = j + 1
        index[k++] = j + ring
        index[k++] = j + 1
        index[k++] = j + ring + 1
        index[k++] = j + ring
      }
    }
    this.geometry.setIndex(new T.BufferAttribute(index, 1))
    this.geometry.setAttribute('position', this.shell.setUsage(T.DynamicDrawUsage))
    this.geometry.setAttribute('ink', this.ink.setUsage(T.DynamicDrawUsage))
    this.geometry.setAttribute('address', this.address.setUsage(T.DynamicDrawUsage))
    this.mesh.name = 'Magnetic trace'
    this.mesh.frustumCulled = false
  }

  reset() {
    this.written = 0
    this.geometry.setDrawRange(0, 0)
  }

  update(trace: Trace, live: boolean, time: number) {
    const count = trace.nodes.length
    if (this.source !== trace || count < this.written) this.reset()
    this.source = trace
    this.material.uniforms.live.value = Number(live)
    this.material.uniforms.time.value = time
    if (count === this.written) return
    for (let i = this.written; i < count; i++) {
      const { position, center, tangent, normal, arc } = trace.nodes[i]
      const { x, y, z } = position
      const marked = Math.abs(x) < 9 && z <= drop.start && z >= (y > 4 ? drop.end : drop.landing)
      this.side.crossVectors(tangent, normal).normalize()
      for (let j = 0; j <= sides; j++) {
        const a = j * Math.PI * 2 / sides
        const k = i * ring + j
        const r = this.radial.copy(normal).multiplyScalar(Math.cos(a)).addScaledVector(this.side, Math.sin(a))
        this.shell.setXYZ(k, center.x + r.x * .46, center.y + r.y * .46, center.z + r.z * .46)
        this.ink.setXYZ(k, x + r.x * .104 + normal.x * .08, y + r.y * .104 + normal.y * .08,
          z + r.z * .104 + normal.z * .08)
        this.address.setXYZ(k, j / sides, arc, Number(marked))
      }
    }
    for (const attr of [this.shell, this.ink, this.address]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(this.written * ring * 3, (count - this.written) * ring * 3)
      attr.needsUpdate = true
    }
    this.written = count
    this.geometry.setDrawRange(0, Math.max(0, count - 1) * sides * 6)
  }
}

/** A small number of paired amber chevrons fixed to the *recorded* upper
 * strand. The space below the rider stays clear for aiming at the catch. */
function releaseMarkers() {
  const geometry = new T.BufferGeometry()
  const positions: number[] = []
  for (const direction of [-1, 1]) {
    for (const x of [-1.85, 1.85]) {
      for (const y of [-1.12, -1.59]) {
        const end = x + direction * .46
        positions.push(x,y,0, end,y+.32,0, x,y+.16,0, x,y+.16,0, end,y+.32,0, end,y+.48,0)
      }
    }
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  const material = new T.MeshBasicMaterial({ color: new T.Color(2.1, .83, .12), side: T.DoubleSide })
  const mesh = new T.InstancedMesh(geometry, material, 5)
  mesh.name = 'Transfer window'
  mesh.count = 0
  const pose = new T.Matrix4()
  function place(trace: Trace) {
    let next = drop.start - 2
    mesh.count = 0
    for (const { position: p } of trace.nodes) {
      if (mesh.count === 5) break
      if (p.y < 5 || Math.abs(p.x) > 9 || p.z > next || p.z < drop.end) continue
      mesh.setMatrixAt(mesh.count++, pose.makeTranslation(p.x, p.y, p.z))
      next = p.z - 9
    }
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }
  return { mesh, place }
}

/** GPU-generated streaks use a constant seed buffer and the simulation clock.
 * The wide fan falls away at purge, the shorter arcs trail the induction pods. */
function streaks(purge: boolean) {
  const geometry = new T.BufferGeometry()
  const seeds = new Float32Array((purge ? 240 : 34) * 6)
  for (let i = 0; i < seeds.length; i += 6) {
    seeds[i] = seeds[i + 3] = T.MathUtils.seededRandom(i + 3)
    seeds[i + 1] = seeds[i + 4] = T.MathUtils.seededRandom(i + 1)
    seeds[i + 5] = 1
  }
  geometry.setAttribute('position', new T.BufferAttribute(seeds, 3))
  const material = new T.ShaderMaterial({
    defines: purge ? { PURGE: 1 } : {},
    uniforms: { time: { value: 0 }, speed: { value: 0 } },
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `
      uniform float time, speed;
      varying vec4 spark;
      void main() {
        float seed = position.x, lengthSeed = position.y, tip = position.z;
        float side = sign(seed - .5);
        vec3 p;
        #ifdef PURGE
          float age = max(0., time - lengthSeed * .32);
          p = vec3((seed - .5) * 18., -age * age * 11., -48. * lengthSeed);
          p.x += side * age * 2.;
          p.y += .1 + tip * (1. + age);
          spark = vec4(mix(vec3(2.3,.08,.24), vec3(.21,1.5,1.9), step(.7,seed)), 1.-smoothstep(.25,1.2,age));
        #else
          float age = fract(time * 5. + lengthSeed);
          float size = (.22 + lengthSeed * .56) * age;
          p = vec3(side * (.16 + size), -.09 + seed * age - .68 * age * age,
            .47 + speed * .16 * age + tip * (.09 + size * .33));
          spark = vec4(mix(vec3(.17,1.5,1.95), vec3(2.,.91,.21), step(.57,lengthSeed)), (1.-age) * smoothstep(.5,9.,speed));
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec4 spark;
      void main(){
        gl_FragColor=spark;
        #include <colorspace_fragment>
      }`,
  })
  const lines = new T.LineSegments(geometry, material)
  lines.frustumCulled = false
  return lines
}

function memoryEcho() {
  const actor = new Avatar()
  actor.root.name = 'Memory Echo'
  const shell = new T.MeshBasicMaterial({ color: new T.Color(.59, .23, 1.65), transparent: true, depthWrite: false })
  const edge = new T.MeshBasicMaterial({ color: new T.Color(1.2, .85, 2.25), transparent: true, depthWrite: false })
  // Keep the original bone hierarchy and material groups for the hologram.
  shell.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>',
      'diffuseColor.rgb *= .74 + .26 * sin(gl_FragCoord.y * 2.0944);')
  }
  actor.root.traverse(object => {
    if (object instanceof T.Mesh) {
      object.castShadow = object.receiveShadow = false
      if (Array.isArray(object.material)) object.material = [shell, edge]
      else object.visible = false // exhaust planes
    }
  })
  const beacon = new T.Mesh(new T.TorusGeometry(.19, .036, 4, 4), edge)
  beacon.position.y = 2.52
  actor.root.add(beacon)
  const pose = new PlayerState()
  function play(trace: Trace, tick: number, position: T.Vector3, dt: number) {
    trace.echo(tick, pose)
    shell.opacity = .16 + T.MathUtils.smoothstep(position.distanceToSquared(pose.position), .1, 6) * .42
    edge.opacity = shell.opacity + .28
    actor.root.position.copy(pose.position)
    actor.root.rotation.y = pose.yaw
    actor.update(pose, dt, 0, false)
  }
  return { actor, play }
}

export class TraceVisual {
  private readonly group = new T.Group()
  private readonly markers = releaseMarkers()
  private readonly purge = streaks(true)
  private readonly sparks = streaks(false)
  private readonly echo = memoryEcho()
  private readonly up = new T.Vector3(0, 1, 0)
  private readonly heading = new T.Vector3(0, 1, 0)
  private readonly yaw = new T.Quaternion()
  private strand?: Strand
  private live = false

  constructor(scene: T.Scene) {
    this.group.add(this.echo.actor.root, this.markers.mesh, this.purge, this.sparks)
    this.group.visible = false
    scene.add(this.group)
  }

  reset() {
    this.strand?.reset()
    this.group.visible = this.live = false
    this.echo.actor.reset(true)
  }

  update(story: Playback | undefined, player: PlayerState, position: T.Vector3, dt: number, reduced: boolean, alpha = 1) {
    if (!story || story.trace.nodes.length < 2) {
      if (this.group.visible) this.reset()
      return
    }
    if (!this.strand) {
      this.strand = new Strand()
      this.group.add(this.strand.mesh)
    }
    const { trace, purged } = story
    this.group.visible = true
    this.strand.update(trace, purged, reduced ? 0 : player.tick / TICK_RATE)
    this.echo.actor.root.visible = this.markers.mesh.visible = purged
    this.purge.visible = this.sparks.visible = false
    if (purged) {
      if (!this.live) {
        this.markers.place(trace)
        this.echo.actor.reset(true)
        this.purge.position.copy(trace.nodes[0].position)
        const first = trace.nodes[0].tangent
        this.purge.rotation.y = Math.atan2(-first.x, -first.z)
      }
      const tick = Math.max(0, story.echoTick - 1 + alpha)
      this.echo.play(trace, tick, position, dt)
      this.purge.visible = !reduced && tick < 1.52 * TICK_RATE
      this.purge.material.uniforms.time.value = tick / TICK_RATE
      this.sparks.visible = !reduced && story.ride.attached && !player.failed
      if (this.sparks.visible) {
        this.sparks.position.copy(position)
        this.heading.copy(player.normal).applyAxisAngle(this.up, -player.yaw)
        this.sparks.quaternion.setFromAxisAngle(this.up, player.yaw)
          .multiply(this.yaw.setFromUnitVectors(this.up, this.heading))
        this.sparks.material.uniforms.time.value = tick / TICK_RATE
        this.sparks.material.uniforms.speed.value = story.ride.speed
      }
    }
    this.live = purged
  }

  dispose() {
    // Stage traverses all meshes, including these, on loss and shutdown.
    this.echo.actor.dispose()
  }
}
