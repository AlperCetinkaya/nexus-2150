# THE FIRST TRACE — owner review

Based on main `886cb44`. M2 adds one continuous story to the existing M1/M1.1 implementation. **Start** opens the new route and **Practice** keeps the original sandbox. M3 is outside this change. See [controls and setup](README.md), [engineering decisions](ARCHITECTURE.md) and [known limitations](KNOWN_ISSUES.md).

## Play it

Walk out of the memory socket and watch for the alert. Sprint with Shift, jump at the amber stripes and press F underneath the Data Surfer sign. W accelerates and helps follow the bus when the player is not steering. S brakes. A and D steer. Shift trades heat for acceleration. Cyan channels cool the core.

1. Enter the center of the gate on the board. Write a path through the two levels of the vault. Stay near the middle for the safe route. The violet wall and right launch strip allow alternative trajectories. Jump or carve around the low red fault.
2. Cross the original gate to purge the decks. Continue holding W to ride the generated rail. The violet Memory Echo repeats the actual first pass. Hold Q or E to avoid the high red scan, release the key, then hold again to return upright. No transfer is required to finish.
3. For a shortcut, line up both west straights in CREATE. Invert immediately after purge and use Space at the amber markers. The lower rail must actually be in range. Releasing too early or late can drop TRACE into the void. R restores the last Memory Checkpoint. The results screen requires reaching the physical gate at the end of the trace.
4. Compare the two simulated splits and the active elapsed time. Background intervals do not count. Pause, retry, failure, an over-budget frame or incomplete inputs invalidate competitive timing. Throughput is display-only at 100 Mbps per m/s.

## Evidence from the Linux cloud environment

Game code at `40cdd29`. Node 24.22.3, npm 11.19.1, Vitest 5.1.2, Vite 8.4.2 and Playwright 1.66.0. Two CPU cores, Chromium 160.0.8195.19 with SwiftShader.

| Check | Observation |
| --- | --- |
| Clean install, strict TypeScript | 53 packages installed. Type check passed. |
| Unit and integration | 87 passed in 14 files, 9.19 s. Includes original movement, camera and input tests. |
| Build | 87 modules, 555 ms Vite stage. The separate WASM is served under `/nexus-2150/`. The 553 kB Three.js chunk still triggers a size warning. |
| Browser regression | Production keyboard and mouse traversal, pause and settings, real tab blur, context loss and recovery, pointer unlock, repeated resets and a controlled missing WASM response passed. |
| First end-to-end playthrough during development | Real Chromium input reached the gate at tick 11,081 with one transfer. The 42.68 s CREATE and 18.10 s SURVIVE splits appeared on screen. Active time was 354.79 s with 262.45 s discarded. The result was explicitly unranked. This run preceded final cruise, collision, overlay and hazard tuning. See the PR checks for the final production rerun. |
| Frame pacing | Twelve Practice intervals after resume at 960×540, low graphics, 50% resolution, had a median of 593.5 ms. Software rendering cannot establish the hardware frame rate. |

### Fixed-tick measurements after tuning

The integration driver uses movement controls through the real motor, steering and Rapier world. The following measurements came from fresh input runs with no pauses or transform writes. They are simulation times, independent of the cloud renderer.

| Inputs | Boot and approach | CREATE | SURVIVE | Total | Transfers |
| --- | ---: | ---: | ---: | ---: | ---: |
| Walk five seconds, sprint, jump, F and cruise | 46.21 s | 84.86 s | 51.14 s | 182.21 s | 0 |
| Same first pass, invert and release at 50 m | 46.21 s | 84.86 s | 22.95 s | 154.02 s | 1 |
| Hold Shift while accelerating, full loop | 31.12 s | 43.34 s | 40.46 s | 114.92 s | 0 |

The first two runs wrote 10,184 samples along 1,122.01 m. The transfer saved 28.19 s. Both 12 m and 99 m releases missed the lower strand in the real route fixture. The boosted two-pass time was 83.8 s. The 3–5 minute experience is a first-play tuning target. Deliberate shortcuts and continuous Overclock can beat it.

### Regression coverage and trade-offs

- `tests/story.test.ts` exercises real tutorial inputs, two distinct routes via the wall and launch, changing geometry and ride times, precise collision removal and restoration, pause, retry, missing transfers, heat lockout, cooling, damage avoidance, capacity and full input replay. A separate simulation reproduces the same final checksum, including after a retry.
- `tests/rail.test.ts` covers degenerate samples, vertical frames, chord error, crossing identity, capture tolerances, approach, clearance, cooldown, orbit, release momentum and timing. `tests/traceVisual.test.ts` checks presentation and Echo sampling.
- `tests/input.test.ts` and `tests/snapshot.test.ts` check out-of-order changes and incompatible level revisions. `tests/throughput.test.ts` covers the Mbps/Gbps transition. `e2e/game.spec.ts` drives both modes with keyboard and mouse, without state setters. Screenshots are written to the ignored Playwright output directory.
- The first long bus collider incorrectly returned a side hit at its midpoint near z = 247 m. The lost 14 integrity points were reproducible at cruise. Eight shorter physical tiles resolved it. No board-tip clipping affecting a tested transfer was found, so the shared capsule remains.
- The story uses assisted steering to give beginners an accessible line. The assist feeds steering into the board motor. It does not supply a rail or move the player independently. Full trace capacity causes explicit failure and a write-gate retry. A rail brake can stop completely.

## Remaining manual acceptance

On Apple Silicon Safari and Windows Chromium, run the production preview in both graphics presets. Check text and audio timing, thermal lockout, high-speed steer response, wall exits, inverted camera comfort, visibility of the lower target and depth cues after purge. Compare 60 Hz and high-refresh play. Repeat focus loss and recovery aboard the rail and measure sustained GPU frame times. Check the generated WASM path on Pages after approval and merge. The PR workflow verifies the build without deploying.
