# NEXUS 2150

**Beyond silicon. Beyond humanity.**

In 2150, TRACE-07 wakes inside NEXUS-01. Milestone 1 opens the Memory Vault as a free movement circuit. Start on foot, deploy the Data Surfer, ride the data bus above the memory banks and find your way back to the boot ring. The chapter, story objectives and LAST TRACE arena remain ahead.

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
| Shift | Sprint | Boost while accelerating |
| Space | Jump | Jump |
| F | Deploy on ground | Dismount on ground |
| R | Reset to boot ring | Reset to boot ring |
| Esc | Pause or resume | Pause or resume |

Follow the cyan arrows toward the processor and tap right around the bend. Slow before steering sharply. On the return straight, take the amber launch at speed or pass to its right on the narrow bridge. The violet catwalk cuts across the circuit. For a jumping challenge, sprint toward the stepping pads left of spawn. Striking a barrier at speed costs integrity. Falling into the vault or losing all integrity requires **R**. There is no automatic finish in this sandbox.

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

The build type-checks before generating `dist/`. Playwright serves the built game on loopback port 4180. Use `npx playwright install --with-deps --no-shell chromium` on a fresh Linux runner, or set `CHROMIUM_PATH` to a compatible installed Chromium executable. Preview normally serves <http://localhost:4173/nexus-2150/>. Run through HTTP so modules and assets resolve correctly.

## GitHub Pages

The intended project URL is <https://alpercetinkaya.github.io/nexus-2150/>. In **Settings → Pages → Build and deployment → Source**, select **GitHub Actions**. In **Settings → Actions → General**, allow the GitHub-maintained actions used by the workflow. Allow `main` to deploy to the `github-pages` environment if protected.

Pull requests into `main` run verification. After owner review and merge, the same workflow uploads the verified `dist/` artifact and deploys it from `main`. To retry after configuration, select **Actions → Verify and deploy NEXUS 2150 → Run workflow → main**. Check the Pages job and load the URL, start the game and verify network requests before announcing availability. No existing site index is modified.

## Project records

- [Master specification](MASTER_PROMPT.md) and [roadmap](ROADMAP.md)
- [Architecture and extension boundaries](ARCHITECTURE.md)
- [Milestone 1 verification and manual acceptance](MILESTONE_1.md)
- [Known issues](KNOWN_ISSUES.md), [changes](CHANGELOG.md) and [asset provenance](ASSETS.md)

No project software license has been selected. Third-party notices apply to their respective dependencies.
