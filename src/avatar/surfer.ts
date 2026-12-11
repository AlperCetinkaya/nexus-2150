import { AdditiveBlending, Color, DoubleSide, Group, Mesh, PlaneGeometry, ShaderMaterial } from 'three'
import { Armor, alloy, amber, carbon, rubber, shell, trace } from './armor'

export function buildSurfer() {
  const a = new Armor()
  const root = new Group()
  a.plate(rubber, [[-10, 11, 70], [-4, 21, 83], [0, 17, 79]], 0.52)
  a.plate(shell, [[-7, 15, 79, -4], [-3, 21, 94, -6], [-1, 18, 90, -7]])
  // Upturned prow and independent outboard induction pods
  a.plate(alloy, [[-2, 15, 20, -80], [0, 17, 17, -87], [7, 5, 4, -108]])
  a.line(trace, 1.6, [0, 0, -73], [0, 7, -109])
  for (const s of [-1, 1]) {
    a.plate(carbon, [[-1, 15, 18, 32*s], [0.5, 14.5, 17.5, 32*s]])
    a.line(trace, 1.45, [s*15, -4, -94], [s*21, -3, -53], [s*21, -3, 53], [s*15, -3, 78])
    a.plate(carbon, [[-8, 5, 19, 66, s*19], [-3, 10, 28, 69, s*19], [3, 7, 28, 73, s*22], [6, 3, 18, 85, s*24]], 0.46)
    a.plate(amber, [[3, 7.1, 3, 71, s*22], [6, 3.2, 3, 72, s*24]])
    a.line(trace, 1.6, [s*14, 0, 95], [s*21, 2, 102], [s*27, 1, 97])
    for (const z of [-62, 62]) {
      a.plate(carbon, [[-12, 8, 11, z, 18*s], [-7, 12, 17, z, 18*s], [-4, 12, 17, z, 18*s]], 1)
      a.plate(trace, [[-10, 10, 14, z, 18*s], [-7, 12.3, 17.4, z, 18*s]], 1)
      a.plate(alloy, [[-5, 12.3, 17.5, z, 18*s], [-1, 11, 16, z, 18*s]], 1)
      a.plate(carbon, [[-1, 10, 14, z, 18*s], [1, 8, 12, z, 18*s]], 1)
      a.plate(trace, [[1.1, 6, 10, z, 18*s], [1.4, 4, 8, z, 18*s]], 1)
    }
  }
  const board = a.rigid()
  board.castShadow = true
  root.add(board)

  const jet = new PlaneGeometry(0.25, 1).rotateX(-Math.PI / 2).translate(0, 0.008, 0.5)
  const effect = new ShaderMaterial({
    uniforms: { glow: { value: a.light.color } },
    transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform vec3 glow;
      varying vec2 vUv;
      void main() {
        float width = abs(2. * vUv.x - 1.);
        float flame = (1. - smoothstep(0., max(0.001, vUv.y), width)) * vUv.y;
        gl_FragColor = vec4(glow, flame);
        #include <colorspace_fragment>
      }`,
  })
  const exhaust = new Group()
  for (const x of [-0.21, 0.21]) {
    const plume = new Mesh(jet, effect)
    plume.position.x = x
    exhaust.add(plume)
  }
  exhaust.position.z = 0.98
  root.add(exhaust)
  const cyan = new Color(trace).multiplyScalar(2.8)
  const hot = new Color(amber).multiplyScalar(4)
  function power(time: number, speed: number, boost: number) {
    const flicker = 0.04 * Math.sin(time * 25)
    exhaust.scale.z = 0.18 + flicker + speed * 0.045 + boost * 1.6
    a.light.color.lerpColors(cyan, hot, boost).multiplyScalar(0.8 + speed * 0.015 + flicker)
  }
  return { root, power }
}
