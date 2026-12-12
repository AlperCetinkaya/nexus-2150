# NEXUS 2150

**Beyond silicon. Beyond humanity.**

**The First Trace** is a short playable story in NEXUS-01. You are TRACE-07. ARCHITECT has detected a new consciousness and scheduled your deletion. Write a path into memory before the vault disappears, then ride your own trace to the Quantum Gate. **Practice** opens the original M1 free movement circuit.

## Run locally

Use Node.js 24 (minimum 22.12), npm and a desktop browser with WebGL 2 and WebAssembly. All art, fonts, physics and audio run locally. No credentials or server application are required.

```sh
npm ci
npm run dev
```

Open the Vite URL ending in `/nexus-2150/` (normally <http://localhost:5173/nexus-2150/>). Click **Start** to activate audio and mouse capture. If the browser blocks capture, drag on the canvas. **Esc** releases the mouse and pauses play. Use Tab and Enter to navigate menus.

| Input | On foot | Data Surfer |
| --- | --- | --- |
| W / S or ↑ / ↓ | Move forward / back | Accelerate / brake |
| A / D or ← / → | Move left / right | Steer left / right |
| Mouse | Orbit and set movement direction | Look around, then let follow resume |
| Shift | Sprint | Overclock while accelerating, Boost in Practice |
| Space | Jump | Jump on a deck or release a rail |
| Q / E | — | Orbit an attached rail, hold for a half-turn |
| F | Bind at the Data Surfer link | Dismount in Practice |
| R | Retry last Memory Checkpoint | Retry last Memory Checkpoint |
| Esc | Pause or resume | Pause or resume |

## The First Trace

1. Walk out of the memory socket. Sprint toward the damaged data block and jump near the amber stripes. Keep moving if you land against it. Press **F** at or beyond the Data Surfer link.
2. Hold **W** to follow the bus. The deck steers toward its lane when you release **A/D**. For full manual steering, turn off **Steering assistance** in Settings. The game remembers the choice on this device when storage is available. **Shift** generates heat. Overclock locks at 100% and returns at 40%. Coast or enter cyan cooling channels.
3. Cross the center of the write gate. In CREATE, your board records the actual path, including every jump. Follow the double loop through six checkpoints. Stay centered for an easy route. Hold **D** for the launch strip or **A** at the violet wall to ride it. Jump the red data fault or steer around it.
4. Return through your trace origin to trigger SYSTEM PURGE. The decks vanish. Hold **W** to grind, **S** to brake. The violet Memory Echo follows your first pass. It cannot collide with you. Hold **Q** or **E** until inverted to duck the red scan. Release the key and hold again to turn upright.
5. For an optional transfer, align your upper and lower paths in CREATE. Invert immediately after purge, then press **Space** at the amber drop markers. You need a matching lower strand and enough forward momentum. **R** restores the last checkpoint after a miss. Finish by crossing the Quantum Gate at the end of the recorded path.

Throughput is fictional telemetry at 100 Mbps per m/s. At 10 m/s it reads 1.00 Gbps. Results show simulated splits and active elapsed time. Interruptions and clock faults invalidate competitive timing. There is no online submission.

## Practice

**F** mounts or dismounts on the ground, and **R** returns to the boot ring. Follow the cyan arrows toward the processor and tap right around the bend. Slow before steering sharply. On the return straight, take the amber launch at speed or pass to its right on the narrow bridge. The violet catwalk cuts across the circuit. For a jumping challenge, sprint toward the stepping pads left of spawn. Striking a barrier at speed costs integrity. Falling into the vault or losing all integrity requires **R**. There is no automatic finish in this sandbox.

Settings include sensitivity, vertical FOV, shake, reduced motion, pixel ratio cap, bloom and shadows, and three audio levels. For slower graphics hardware, disable bloom and shadows and lower the pixel ratio cap below 100%. Settings persist locally when browser storage is available.

## Verify

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run preview
```

Run `node scripts/measure-startup.mjs` after building for three fresh Chromium launches through an ephemeral loopback server with gzip compression. The script reports browser resource sizes and time to enable the title menu. For simulation diagnostics, append `?diagnostics` to the game URL and read `window.nexusSnapshot` in DevTools.

The build type-checks before generating `dist/`. Playwright serves the built game on loopback port 4180. The full keyboard escape can take several minutes under software rendering. Use `npx playwright install --with-deps --no-shell chromium` on a fresh Linux runner, or set `CHROMIUM_PATH` to a compatible installed Chromium executable. Preview normally serves <http://localhost:4173/nexus-2150/>. Run through HTTP so modules and assets resolve correctly.

## GitHub Pages

The intended project URL is <https://alpercetinkaya.github.io/nexus-2150/>. In **Settings → Pages → Build and deployment → Source**, select **GitHub Actions**. In **Settings → Actions → General**, allow the GitHub-maintained actions used by the workflow. Allow `main` to deploy to the `github-pages` environment if protected.

Pull requests into `main` run verification. After owner review and merge, the same workflow uploads the verified `dist/` artifact and deploys it from `main`. To retry after configuration, select **Actions → Verify and deploy NEXUS 2150 → Run workflow → main**. Check the Pages job and load the URL, start the game and verify network requests before announcing availability. No existing site index is modified.

## Project records

- [Master specification](MASTER_PROMPT.md) and [roadmap](ROADMAP.md)
- [Architecture and extension boundaries](ARCHITECTURE.md)
- [The First Trace verification, measurements and limits](MILESTONE_2.md)
- [Milestone 1 verification and manual acceptance](MILESTONE_1.md)
- [Known issues](KNOWN_ISSUES.md), [changes](CHANGELOG.md) and [asset provenance](ASSETS.md)

No project software license has been selected. Third-party notices apply to their respective dependencies.
