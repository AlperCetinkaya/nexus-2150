# Asset provenance

The NEXUS mark, title lettering, interface icons, TRACE-07 mesh and rig, Data Surfer, track, processor, towers, generated labels, traffic, lighting and shaders were created for this project. See `index.html`, `public/mark.svg`, `src/avatar/`, `src/world/`, `src/render.ts` `src/bloom.ts` and `src/traceVisual.ts`. The ARCHITECT aperture, scanning fields, gate, strand geometry and Memory Echo effects are original procedural work. The Echo reuses the project’s own rig. Canvas textures use browser system fonts for industrial stencils. No system font files are redistributed.

All music, interface cues, footsteps, movement and machinery sounds use runtime Web Audio oscillators, filters and generated noise in `src/audio.ts`. No recordings, commercial models, image packs or remote assets are used.

| Redistributed dependency | Purpose | Upstream license and notice |
| --- | --- | --- |
| [Orbitron](https://github.com/theleagueof/orbitron) via Fontsource | Display type, Latin 700 | [SIL OFL 1.1](public/notices/orbitron.txt) |
| [Space Grotesk](https://github.com/floriankarsten/space-grotesk) via Fontsource | Text, Latin 500 and 700 | [SIL OFL 1.1](public/notices/space-grotesk.txt) |
| [Three.js](https://github.com/mrdoob/three.js) | Rendering and geometry | [MIT](public/notices/three.txt) |
| [Rapier JS](https://github.com/dimforge/rapier.js) | Collision queries, standard JS and separate WASM binary | [Apache 2.0](public/notices/rapier.txt) |

Keep the third-party notices in the static distribution. Vite copies them from `public/notices/`. Exact package versions are in the lockfile. These licenses cover the dependencies only.
