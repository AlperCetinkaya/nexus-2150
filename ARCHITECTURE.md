# Architecture
TypeScript strict, Vite, Three.js, Rapier where useful, Web Audio, Vitest, Playwright. Static site, no backend. Separate core simulation, input, player, physics, rails, world, rendering, camera, audio, UI, storage and tests. Fixed timestep with interpolated rendering; seeded gameplay randomness. Movement state machine: on foot, airborne, board riding, rail attached, failed. Preserve momentum on transitions; swept collision and stable rail IDs. Bound trajectory buffers. Keyboard first, gamepad and touch after core validation. LocalStorage for settings/checkpoints with schema version. Target 60 FPS desktop, measure rather than promise; Safari/Chromium and Apple Silicon, scalable graphics. Vite base for /nexus-2150/ and relative assets. GitHub Actions typecheck/test/build then Pages artifact deployment. No deployment claim until URL verified.

## M1 implementation

### Simulation and input

`src/main.ts` owns the lifecycle. Title mode animates the world with physics paused. Start and resume are user gestures. Blur, lost pointer lock and a hidden page clear held keys and suspend simulation and audio. On navigation the app frees WASM, the audio context and graphics resources, except when the browser keeps the page for back/forward restoration. A lost WebGL context stops rendering and offers a reload.

`Clock` accumulates up to 150 ms per frame at 120 Hz. Excess wall time is discarded to cap recovery work. On severely overloaded machines this slows game time. Interpolation blends previous/current positions and the shortest yaw arc. The camera and pose are presentation consumers. Camera yaw enters physics only through the sampled input frame. `KeyboardMouse` maintains held actions and single-tick press edges. Its normalized axes and `InputSource` interface are the boundary for future gamepad, touch and binding providers.

`src/sim/player.ts` computes acceleration and heading in metres, seconds and radians, with +Y up and heading zero along -Z. Phase derives from failure, support and equipment, so an airborne rider keeps board control. Foot speed caps are 4.8 and 8.5 m/s. The board targets 22 or 32 m/s and retains lateral slip. Toggling equipment keeps velocity. The motor allows about 90 ms of ledge grace and 120 ms of jump buffering. A 24 m/s² gravity and 8.3 m/s launch give a flat jump of roughly 1.4 m. Boost has no heat cost at this gate.

`src/sim/physics.ts` builds Rapier's static broad phase once. A 0.34 m radius capsule sweeps each tick with up to four sliding contacts. A downward ray resolves support up to 45° and derives slope velocity. Only actual deck pitch may supply launch momentum at a crest. Hard side impacts above 11 m/s cost approximately the normal speed in integrity. Below y = -12 or at zero integrity, simulation freezes until reset. The camera casts a separate 0.24 m ball, retracts immediately against solids and eases back out.

### Presentation

`src/world/layout.ts` defines named straight, bank access, ramp and arc sections. Both mesh generation and box colliders use the same sampling functions. A half-circle has 32 overlapping collision slices. The tower envelopes are shared with city construction. Fine trim, traffic and particles are visual only. The course uses batches of custom vertices, generated texture atlases and seeded deck grain. Memory banks share instanced shells and distance-cull fine contacts with 5 m hysteresis. The atmosphere, 540 motes and 96 traffic packets are bounded.

`src/render.ts` owns lighting, environment reflections and the WebGL 2 renderer. High quality adds a local 1024² directional shadow and, where floating-point color attachments are supported, HDR highlight extraction, quarter-size separable bloom and impact distortion. Low quality uses the direct color path. `src/camera.ts` blends modes, filters velocity for lead and widens the view at speed. `src/avatar/` builds segmented skinned armor, a two-link leg solve, a separate board and reactive plumes. Animation cannot move the physics capsule.

`src/audio.ts` synthesizes cue envelopes, ambience, music and continuous motor/wind layers. `src/ui.ts` manages the menus and HUD. `src/settings.ts` validates ranges in versioned local storage. No player recordings or network data leave the browser.

### Future integration

`InputRecording` stores the first 21,600 simulation frames in typed arrays with a per-tick checksum of quantized state (1e-4 position, velocity and yaw units). It marks truncation, keeps the starting inputs, and clears on reset. The tests feed the same input frames back through Rapier. Cross-browser bitwise identity is unverified. There is no saved replay or playback menu yet.

Keep the master specification's two-pass CREATE/SURVIVE contract. A future post-contact recorder should sample actual positions and normals with stable IDs and arc length separately from input replay. Retain named surface IDs when separating removable batches and collider handles for a tick-synchronized purge. Reset the broad phase after geometry changes. Rail constraints can take over the motor step while attached, persist the strand through crossings and return physical velocity on release. A ghost can read the same recorded states on the fixed clock. Heat, ARCHITECT, signal puzzles and Quantum Shift remain later systems. The current circuit has no purge logic or simulated victory.
