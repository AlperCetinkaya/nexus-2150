import * as THREE from 'three'
import { Avatar } from './avatar'
import { Bloom } from './bloom'
import { FollowCamera } from './camera'
import type { Settings } from './settings'
import type { Simulation } from './sim'
import { buildCity } from './world/city'
import { buildStoryWorld } from './world/storyWorld'
import { TraceVisual } from './traceVisual'
import { buildCourse } from './world/course'

/** A low-resolution reflection studio for the titanium and graphite surfaces. */
function reflections() {
  const pixels = new Uint8Array(128 * 64 * 4)
  const panel = [208, 241, 255, 255]
  const upper = [78, 110, 146, 255]
  const lower = [19, 33, 48, 255]
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 128; x++) {
      const sky = y > 28
      const light = sky && ((x % 32 < 6 && y < 46) || y > 54)
      pixels.set(light ? panel : sky ? upper : lower, 4 * (y * 128 + x))
    }
  }
  const texture = new THREE.DataTexture(pixels, 128, 64)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.mapping = THREE.EquirectangularReflectionMapping
  texture.needsUpdate = true
  return texture
}

function atmosphere(scene: THREE.Scene) {
  scene.fog = new THREE.FogExp2(0x527691, 0.006)
  scene.background = new THREE.Color(0x527691)
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: `
      varying vec3 dir;
      void main() {
        dir=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 dir;
      void main() {
        vec3 ray = normalize(dir);
        float glow = pow(max(dot(ray,normalize(vec3(-.45,.29,-1.))),0.),12.);
        vec3 horizon=vec3(.085,.18,.29);
        vec3 c = mix(horizon,vec3(.003,.009,.029),smoothstep(0.,.76,abs(ray.y)));
        gl_FragColor=vec4(c+glow*vec3(.075,.12,.17),1.);
        #include <colorspace_fragment>
      }`,
  }))
  scene.add(sky)
  const geometry = new THREE.BufferGeometry()
  const points = new Float32Array(540 * 3)
  for (let i = 0; i < points.length; i++) points[i] = THREE.MathUtils.seededRandom(i + 1) * 42 - 21
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3))
  const motes = new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 } },
    vertexShader: `
      uniform float time;
      varying float opacity;
      void main() {
        vec3 p = position + vec3(.18,.42,0.)*time;
        p = mod(p-cameraPosition+21.,42.)-21.;
        opacity = smoothstep(0.,3.,length(p))*(1.-smoothstep(12.,21.,length(p)));
        vec4 v = viewMatrix*vec4(p+cameraPosition,1.);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp(24./-v.z,1.,5.);
      }`,
    fragmentShader: `
      varying float opacity;
      void main(){
        gl_FragColor=vec4(.23,.89,1.,opacity*(1.-smoothstep(.08,.5,length(gl_PointCoord-.5))));
      }`,
  }))
  motes.frustumCulled = false
  scene.add(motes)
  return (camera: THREE.Camera, time: number) => {
    sky.position.copy(camera.position)
    motes.material.uniforms.time.value = time
  }
}

export class Stage {
  private readonly scene = new THREE.Scene()
  private readonly renderer: THREE.WebGLRenderer
  private readonly sun = new THREE.DirectionalLight(0xe3faff, 2.3)
  private effect?: Bloom
  private readonly avatar = new Avatar()
  private readonly practice = new THREE.Group()
  private readonly chapter = new THREE.Group()
  private readonly trace = new TraceVisual(this.scene)
  private animateChapter?: ReturnType<typeof buildStoryWorld>
  private readonly animateCity: ReturnType<typeof buildCity>
  private readonly animateAir = atmosphere(this.scene)
  camera: FollowCamera
  private time = 0

  constructor(canvas: HTMLCanvasElement, private sim: Simulation, private config: Settings) {
    this.camera = new FollowCamera(sim, config)
    this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' })
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    const { scene, sun } = this
    scene.environment = reflections()
    scene.environmentIntensity = 0.85
    sun.shadow.mapSize.set(1024, 1024)
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 90 })
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.normalBias = 0.03
    sun.shadow.bias = -0.00025
    scene.add(sun, sun.target, new THREE.HemisphereLight(0xe2f6ff, 0x556387, 1.7))
    const rim = new THREE.DirectionalLight(0x5ce8f5, 1.2)
    rim.position.set(3, 2, -4)
    scene.add(rim)
    scene.add(this.practice, this.chapter)
    this.animateCity = buildCity(this.practice)
    buildCourse(this.practice)
    scene.add(this.avatar.root)
    this.resize()
    canvas.addEventListener('webglcontextlost', this.releaseResources)
  }

  resize() {
    const { renderer, config } = this
    this.sun.castShadow = renderer.shadowMap.enabled = config.high
    const ratio = Math.min(devicePixelRatio, config.resolution / 100)
    renderer.setDrawingBufferSize(innerWidth, innerHeight, ratio)
    if (!config.high) {
      this.releaseTargets()
      return
    }
    const { width, height } = renderer.domElement
    if (renderer.extensions.has('EXT_color_buffer_float')) this.effect ??= new Bloom()
    this.effect?.resize(width, height, Math.min(4, renderer.capabilities.maxSamples))
  }

  select(sim: Simulation) {
    this.sim = sim
    this.camera = new FollowCamera(sim, this.config)
    this.practice.visible = !sim.story
    this.chapter.visible = !!sim.story
    if (sim.story) this.animateChapter ??= buildStoryWorld(this.chapter)
  }

  reset() {
    this.trace.reset()
    this.time = 0
    this.camera.reset()
    this.avatar.reset(this.sim.state.riding)
  }

  draw(position: THREE.Vector3, yaw: number, steering: number, dt: number, title: boolean, alpha = 1) {
    const { camera, avatar, scene, sun, renderer, config } = this
    const { state } = this.sim
    if (!config.reduced) this.time += dt
    camera.update(position, state, dt, title)
    if (this.sim.story) this.animateChapter!(this.sim.story, this.time, camera.view.position, config.high)
    else this.animateCity(this.time, camera.view.position, config.high)
    this.trace.update(this.sim.story, state, position, dt, config.reduced, alpha)
    this.animateAir(camera.view, this.time)
    avatar.root.position.copy(position)
    avatar.root.rotation.y = yaw
    avatar.update(state, dt, steering)
    const eye = camera.view.position
    avatar.root.visible = Math.hypot(eye.x - position.x, eye.z - position.z) > 0.6
    sun.target.position.copy(position)
    sun.position.set(-19, 30, 14).add(position)
    if (config.high && this.effect)
      this.effect.draw(renderer, scene, camera.view, config.reduced || state.failed ? 0 : state.impact, this.time)
    else renderer.render(scene, camera.view)
  }

  private releaseTargets() {
    this.effect?.dispose()
    this.effect = undefined
    this.sun.shadow.dispose()
    this.sun.shadow.map = null
  }

  // Release Three's disposal listeners before it recreates WebGL caches.
  // CPU-side geometry, images and the pose remain available for reupload.
  private readonly releaseResources = () => {
    this.avatar.dispose()
    this.trace.dispose()
    this.releaseTargets()
    this.scene.environment?.dispose()
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    this.scene.traverse(node => {
      if (node instanceof THREE.InstancedMesh) node.dispose()
      if (node instanceof THREE.Mesh || node instanceof THREE.Points || node instanceof THREE.Line) {
        geometries.add(node.geometry)
        if (Array.isArray(node.material)) node.material.forEach(m => materials.add(m))
        else materials.add(node.material)
      }
    })
    for (const geometry of geometries) geometry.dispose()
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose()
      material.dispose()
    }
  }

  dispose() {
    this.renderer.domElement.removeEventListener('webglcontextlost', this.releaseResources)
    this.releaseResources()
    this.renderer.dispose()
  }
}
