import { HalfFloatType, ShaderMaterial, WebGLRenderTarget, Vector2 } from 'three'
import type { Camera, Scene, WebGLRenderer } from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

const vertexShader = `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }`

/** Two quarter-size blur passes. Only HDR highlights contribute to the halo. */
export class Bloom {
  private sceneColor = new WebGLRenderTarget(1, 1, { type: HalfFloatType })
  private ping = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false })
  private pong = this.ping.clone()
  private blur = new ShaderMaterial({
    vertexShader,
    uniforms: {
      source: {value: this.sceneColor.texture}, delta: {value: new Vector2()},
      extract: {value: true},
    },
    fragmentShader: `
    varying vec2 vUv;
    uniform sampler2D source;
    uniform vec2 delta;
    uniform bool extract;
    vec3 sampleAt(float d) {
      vec3 c = texture2D(source, vUv + delta*d).rgb;
      float peak = max(max(c.r,c.g),c.b);
      return extract ? min(c,vec3(6.))*smoothstep(0.94,1.7,peak) : c;
    }
    void main(){
      vec3 c = sampleAt(0.) * 0.228;
      c += (sampleAt(-1.38)+sampleAt(1.38))*0.316;
      c += (sampleAt(-3.23)+sampleAt(3.23))*0.070;
      gl_FragColor = vec4(c,1.);
    }`,
  })
  private combine = new ShaderMaterial({
    vertexShader,
    uniforms: {
      source: { value: this.sceneColor.texture }, bloom: { value: this.pong.texture },
      damage: { value: 0 }, time: { value: 0 },
    },
    fragmentShader: `
    varying vec2 vUv;
    uniform sampler2D source, bloom;
    uniform float damage, time;
    void main(){
      vec2 uv = vUv;
      float glitch = step(.89,fract(sin(floor(uv.y*93.)+floor(time*22.))*431.1));
      uv.x += damage * glitch * .008;
      vec3 c = texture2D(source,uv).rgb + texture2D(bloom,uv).rgb * .36;
      vec2 q = vUv - .5;
      float edge = smoothstep(.08,.53,dot(q,q));
      c *= 1. - .28 * edge;
      c.r += damage * edge * .65;
      gl_FragColor = vec4(c,1.);
      #include <colorspace_fragment>
    }`,
  })
  private quad = new FullScreenQuad(this.blur)

  resize(width: number, height: number, samples: number) {
    this.sceneColor.samples = samples
    this.sceneColor.setSize(width, height)
    this.ping.setSize(Math.ceil(width / 4), Math.ceil(height / 4))
    this.pong.setSize(this.ping.width, this.ping.height)
  }

  draw(renderer: WebGLRenderer, scene: Scene, camera: Camera, damage: number, time: number) {
    renderer.setRenderTarget(this.sceneColor)
    renderer.render(scene, camera)
    this.quad.material = this.blur
    const { source, delta, extract } = this.blur.uniforms
    source.value = this.sceneColor.texture
    delta.value.set(1 / this.ping.width, 0)
    extract.value = true
    renderer.setRenderTarget(this.ping)
    this.quad.render(renderer)
    source.value = this.ping.texture
    delta.value.set(0, 1 / this.ping.height)
    extract.value = false
    renderer.setRenderTarget(this.pong)
    this.quad.render(renderer)
    this.combine.uniforms.damage.value = damage
    this.combine.uniforms.time.value = time
    this.quad.material = this.combine
    renderer.setRenderTarget(null)
    this.quad.render(renderer)
  }

  dispose() {
    this.quad.dispose()
    this.blur.dispose()
    this.combine.dispose()
    this.sceneColor.dispose()
    this.ping.dispose()
    this.pong.dispose()
  }
}
