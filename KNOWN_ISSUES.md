# Known issues and validation limits

- This is a desktop movement sandbox. Its loop has no completion screen, chapter unlocks, timed records or rail mechanics. The board is available immediately. There is a single reset point.
- The cloud check used software WebGL. Rendering was much slower than real time even with reduced resolution. The clock caps expensive catch-up work. On very slow machines the simulation consequently falls behind elapsed wall time. Real-GPU frame pacing, Apple Silicon Safari, Windows and sustained play still require validation.
- Vite reports large chunks for Three.js and the compatibility distribution of Rapier. Rapier includes a base64 WASM payload. Each engine is cached independently of the main game bundle. Allow for startup cost on a cold network.
- Collision uses a player capsule and tower envelopes. Trim, fins, emitters, feet and board tips are cosmetic and can intersect a barrier before the capsule hits. Curves use overlapping sections, so glancing blows can differ slightly from the visible edge. The close camera hides the avatar if forced into the torso. A context loss requires a reload, losing the current run.
- Browser pointer lock may be blocked or require a second gesture immediately after Escape. Drag to orbit or click the game again. The audio mix still needs listening tests on physical output devices.
- Local settings survive reloads where storage is available. The input buffer is diagnostic, in memory and limited to three minutes from reset. There is no user-facing replay export or cross-browser determinism guarantee.
- Small screens can show the menu, but there are no touch or gamepad bindings at this milestone. Keyboard, mouse and landscape orientation are recommended.
