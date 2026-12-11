# Movement Sandbox verification

## Scope and gate

The review candidate implements the M1 movement sandbox in the existing repository, based on main at `53d53ec`. The master specification is unchanged. The playable build is under owner review. No work on M2 is authorized by this report.

The vault supports both a continuous board circuit and a five-pad foot route. A traffic loop, numbered banks, moving CPU assembly and cyan markings give the player reference points. All travel uses the same controller and colliders. Reset is the only explicit repositioning action.

## Local cloud run, 2026-12-11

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

See [known issues](KNOWN_ISSUES.md). The two-pass arena, magnetic rails, ghosts, overclock, chapter puzzles, ARCHITECT, Quantum Shift, saved records and cinematic export are outside M1. No tests or success claims for these systems are included.

### CI browser selection

The first Actions run passed gameplay but failed to trigger focus loss in the default headless shell. In a separate two-tab probe with Playwright Chromium 160.0.8195.19, the shell kept document.hasFocus() true after bringing the second tab forward. Full headless Chromium of the same version emitted blur and returned false. The suite now selects the full Chromium channel and asserts that focus actually moved before checking the pause overlay.
