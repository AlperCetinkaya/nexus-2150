# Movement Sandbox verification

## Scope and gate

The review candidate implements the M1 movement sandbox in the existing repository, based on main at `53d53ec`. The master specification is unchanged. The playable build is under owner review. No work on M2 is authorized by this report.

The vault supports both a continuous board circuit and a five-pad foot route. A traffic loop, numbered banks, moving CPU assembly and cyan markings give the player reference points. All travel uses the same controller and colliders. Reset is the only explicit repositioning action.

## M1.1 technical hardening, 2026-12-12

Compared PR #1 at `e7cb09a` with the game at `062eb6d`. This pass keeps the course, character, controls and M1 scope. See [architecture](ARCHITECTURE.md) for timing policy, snapshot boundaries and loading decisions.

### Findings and decisions

| Finding | Reproduction and change |
| --- | --- |
| Time lost on long frames | Confirmed. The host and clock both clamped elapsed time. A five-second active frame now charges five seconds, runs 18 steps, reports 4.85 s discarded and prevents competitive use until reset. Pause and focus loss also disqualify an attempt. Background time is excluded. |
| Incomplete replay state | Confirmed. A buffered jump could have the same old checksum as idle at tick 2. Format 2 captures the initial simulation and motor, versions, level, seed policy, normalized tick inputs and checksums. A separate simulation reproduced the recording and detected an altered jump at tick 2. This is a same-build diagnostic with a three-minute cap. |
| Render-dependent controls | Confirmed by tracing the camera yaw read into movement. Timed events now drive orientation at 120 Hz. An identical event stream at 8, 30, 60, 75, 120, 144 and 240 render frames/s produced matching checksums on all 360 ticks and identical final snapshots. |
| Reset left stale references | Confirmed. Reset now writes into existing vectors, clears pending and held controls, restores motor defaults, starts a fresh recording and clock and clears presentation history and scheduled cues. Repeated failures and resets are covered. |
| Board contacts | Two defects reproduced. A wall lip caused 13 and 43 points of damage at 10 and 32 m/s. Horizontal impact projection gives 0 and 32. Entering the launch ramp at 32 m/s could break support for three ticks near z = -74 m. The rider now leaves the lip at z = -62 m and clears the gap at both 22 and 32 m/s. |
| Need for a second collider | No tunnelling reproduced. The existing capsule sweep stopped at a 2 cm barrier under sustained boost. Glancing contact preserved 16 m/s tangential speed. Keep the shared shape for stable turns and equipment changes near walls. The deck tip can still overlap visible trim. |
| Loading and per-frame cost | Confirmed a large embedded WASM payload. Load the same binary separately after WebGL detection. The title camera needs the collision world before Start. Reuse traffic transforms, avoid redundant HUD updates and dispose shared GPU resources and transient audio on the appropriate lifecycle boundaries. |
| Browser interruptions | Focus handling was present. Previously WebGL loss required reload. Restore now rebuilds graphics while paused, retaining the simulation checksum. Explicit resume, actual lock release, tab blur and a missing WASM response are covered. Reload remains available if restoration fails. |

### Verification

Ran the commands in [README](README.md) on two Linux CPU cores with Node 24.22.3, npm 11.19.1, TypeScript 7.0.2, Vite 8.4.2, Vitest 5.1.2 and Playwright 1.66.0.

| Check | Observed result |
| --- | --- |
| Clean install and strict type check | `npm ci` installed 53 packages. `npm run typecheck` passed. |
| Unit and integration | 57 tests passed across 10 files in 5.10 s, including both full routes. |
| Production build | Passed. Vite processed 79 modules in 364 ms. Three.js still triggers a size warning at 549.71 kB minified. |
| Chromium 160.0.8195.19 | Four production Playwright scenarios passed with software WebGL 2. Inspected boost and restored-context screenshots. The negative loading test deliberately returns HTTP 404 for the WASM asset. |
| Linux WebKit | Separate smoke check at 720×405 in development and production. Production WASM returned HTTP 200. The menu appeared, W moved the character, R reset it and F mounted the board. This does not establish Safari performance or compatibility on Apple hardware. |
| Rendering sample | 12 idle frame intervals after resume had a median of 534 ms on Chromium SwiftShader, 960×540 viewport, low graphics and 50% resolution. This machine cannot validate 60 FPS. The original M1 run used a different browser version. |

### Compressed startup measurements

Run `node scripts/measure-startup.mjs [dist-directory]` on each build. Three fresh Chromium processes per build loaded uncached gzip responses from loopback. Browser Resource Timing measured encoded bodies, excluding headers, HTML, fonts and styles. The startup mark measures navigation to the menu being enabled, before any guarantee of display by the compositor.

| Metric | Original PR | M1.1 |
| --- | ---: | ---: |
| Rapier JS and WASM, gzip bytes | 1,644,209 | 1,228,201 |
| All JS and WASM, gzip bytes | 1,800,830 | 1,388,710 |
| Menu samples, ms | 8,563 / 1,323 / 1,606 | 1,427 / 1,302 / 1,404 |
| Median, ms | 1,606 | 1,404 |

The compressed code payload fell by 412,120 bytes (22.9%). The standard and compatibility packages at 0.21.0 contained the same binary with SHA-256 `17cfa80eebd8de0291b948496dbffba724b98b489687f8272ca236a7bbf1dd4b`. The new request for the binary costs a network round trip on a cold connection. Three samples, one with a large outlier, cannot predict real network latency or prove a general startup speedup.

## Original M1 cloud run, 2026-12-11

Tested game revision `f134811` on Linux with Node 24.22.3, npm 11.19.1, TypeScript 7.0.2, Vite 8.4.2, Vitest 5.1.2, Playwright 1.66.0 and system Chromium 156.0.8078.79. WebGL 2 reported ANGLE Vulkan SwiftShader. The CPU quota was two cores. See [README](README.md) for exact commands.

| Check | Observed result |
| --- | --- |
| Clean lockfile install | npm ci installed 53 packages |
| Strict type check | Passed |
| Vitest | 26 passed in five files, 2.72 s |
| Production build | Passed, 29 modules, 423 ms Vite stage, project-relative /nexus-2150/ URLs |
| Production browser suite | Both tests passed in 1.5 minutes with CHROMIUM_PATH=/usr/bin/chromium |
| Runtime errors | No uncaught page errors, console errors, HTTP failures or failed asset requests in the two scenarios |
| Deployment | Public URL returned HTTP 404 during development. No merge or Pages deployment performed |

Build sizes were 53.59 kB for game JS, 549.71 kB for Three.js and 4,332.81 kB for Rapier before compression. The two engine chunks exceed Vite's default warning threshold.

### What was exercised

- Unit and integration tests covered the 120 Hz clock across five display rates, bounded catch-up, corrupted settings, keyboard-equivalent input, ground and air transitions, jump buffering, coyote time, board handling, impact damage, camera collision and recovery, animation, pause, reset and bounded recording. The same recording replayed at 30 and 144 render frames/s with matching checksums and final position error below 1e-6 m in this environment.
- The full circuit test mounts at spawn, holds throttle and steers using timed right taps. It passes through the launch gap in the air and returns within two metres of spawn with 100 integrity after 2,472 ticks (20.6 simulated seconds). The west route test lands on all five stepping pads before reaching the raised road. Other cases hit the outer wall, clear the bypass or fall. These are simulation fixtures using real collision queries. They are not human lap times.
- Headless Chromium drove the built game with keyboard and mouse at 960×540 and 640×360, low graphics and 50% pixel ratio. Checks include walking, sprinting, jumping, mounting, boost, brake, steering, dismount, running off the platform, failure and reset, orbit, pause/resume, menu controls, saved sensitivity and loss of focus to another tab. Playwright captures screenshots in ignored test-results. The optional `?diagnostics` query exposes read-only snapshots with tick, pose and movement data for assertions.
- An early browser run turned hard at full speed while braking, left the ramp and hit genuine failure. The final test brakes before the steering assertion and tests falling separately. Review also prompted fixes to boot ring depth ordering, camera feedback on failure, visibility after changing paused settings and launch velocity after grazing an edge.
- At idle after resume, 12 consecutive animation-frame intervals in milliseconds were 799, 15, 604, 536, 578, 584, 597, 538, 574, 572, 612, 547. Median 576 ms at 960×540 with a 480×270 drawing buffer and low graphics. This is a short software-renderer observation. It cannot establish the desktop 60 FPS target.

## Manual review still needed

1. Test the main and alternate paths at normal speed on Apple Silicon Safari and Windows Chromium. Check high-speed steering, camera comfort, clipping near banks, readability of the gap and integrity feedback.
2. Measure sustained frame times on hardware GPUs at both settings. Check the low and high presets, FOV extremes, reduced motion and pointer-lock recovery.
3. Listen for clipping, footstep cadence, wind level and mute behavior. Check focus transitions with actual OS application switching.
4. Review the GitHub Actions check. After owner approval and merge, configure Pages as described in the README and verify the deployed URL and asset loads.
5. Open `/nexus-2150/?diagnostics` on each device. Inspect `window.nexusSnapshot` before and after switching tabs. Check that the paused tick stays fixed and returning requires Resume. After R, check fresh input, pose, recording and timing. Throttle the CPU until a frame exceeds 150 ms. Verify that discarded time increases and eligibility stays false until reset.
6. Where supported, use `const ext = document.querySelector('#game').getContext('webgl2').getExtension('WEBGL_lose_context')` in DevTools. Call `ext.loseContext()` and wait for the recovery notice. Save the paused checksum, then call `ext.restoreContext()`. Confirm that the scene redraws with the same checksum and waits for Resume. Check pointer lock, drag fallback and sound after resuming.

See [known issues](KNOWN_ISSUES.md). The two-pass arena, magnetic rails, ghosts, overclock, chapter puzzles, ARCHITECT, Quantum Shift, saved records and cinematic export are outside M1. No tests or success claims for these systems are included.

### CI browser selection

The first Actions run passed gameplay but failed to trigger focus loss in the default headless shell. In a separate two-tab probe with Playwright Chromium 160.0.8195.19, the shell kept document.hasFocus() true after bringing the second tab forward. Full headless Chromium of the same version emitted blur and returned false. The suite now selects the full Chromium channel and asserts that focus actually moved before checking the pause overlay.
