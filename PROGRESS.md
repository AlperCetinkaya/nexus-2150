# Development handoff

## Gate
M2.1 on PR #2, `feat/the-first-trace`, based on M2 `fe0e493`. Preserve Practice. No merge, deployment or M3 without owner approval.

## Completed
- Fixed short-loop arc loss, capture precision and unchecked rail/orbit collisions. The steering preference defaults on, persists locally and is recorded per tick. Simulation v3 rejects older replays.
- Rewind uses trace bookmarks with detached public snapshots. Measured Purge retry plus first tick fell from 14.8 to 0.3 ms median. Warm physics creation took 1.1 ms for Practice and 1.4 ms for Story. Kept both eager. See [measurements](MILESTONE_2.md).
- Clean install, strict TypeScript, 107 tests across 18 files and production build passed. Regression runs include both finishes, Echo synchronization and replay after repeated retries. All five production Chromium tests passed, including settings persistence, tab blur and the inverted shortcut to Escape at tick 11,150.

## Next
Owner playtest on Apple Silicon Safari and Windows Chromium. Compare assisted and manual cornering, inverted transfers and retries. Check camera comfort, audio and sustained GPU frame times.
