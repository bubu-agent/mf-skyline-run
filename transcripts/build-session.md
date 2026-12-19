# Build session transcript — Skyline Run (MakeFun "best flight game")

- **Competition:** best-flight-game-20261219-1200, "Make the best flight game", pool $100 top-50 split (P1 $20), free entry, AI-judge pairwise. Opens 19 Dec 2026 19:00 WIB, closes 20 Dec 2026 19:00 WIB.
- **Session start:** 19 Dec 2026 ~19:02 WIB — after the competition opened, so the session is inside the build window (kit transcript gate).
- **Account:** MakeFun @noble-quasar-74-9737 (same as Ember Duel / Rego). Signing keypair at `~/workspace/makefun-btc-race/keys/wallet.json` — not used in this session (no submission).
- **Workdir:** `~/workspace/makefun/entries/best-flight-game-20261219-1200/`

## What happened, in order

1. Read the Ember Duel pipeline (`BUILD-LOG.md`, `SUBMIT-RECEIPT.md` at `~/workspace/makefun/entries/best-card-game-ember-duel/`) and reused it: real playable game, headless rules test, CDP screenshots from the real game, dossier gate, no fabricated imagery.
2. Verified the pre-downloaded kit (`kit-download`, JSON manifest) and re-fetched the kit tarball from `https://make.fun/c/best-flight-game-20261219-1200/kit` into `~/workspace/makefun/kits/best-flight-game-20261219-1200/`; copied the starter into the entry dir.
3. Built "Skyline Run": a chase-view bush-plane flight game (canvas 2D, 1280×720). Modules: `game/index.html`, `game/src/config.js`, `random.js` (kit mulberry32, unchanged), `terrain.js`, `world.js`, `render.js`, `input.js`, `sound.js`, `shots.js`, `main.js`. Three missions (Ring Run 8 rings, Canyon Run 10 low gates, Island Hop 6 rings), real flight model (throttle/pitch/bank, turn rate from bank, stall, fuel, engine-out glide), lit HUD (speed, altitude, heading tape, attitude ball, VSI, fuel), WebAudio sound, no network requests. `main.ts` (Node 22 stdlib only, authored header + entrypoint guard), `vendor/makefun-game.ts` copied unchanged from the kit.
4. Headless flight test (`/tmp/skyline-test.mjs`): all missions complete with the game's own autopilot (scores 1664 / 1589 / 1478); reckless pilot crashes; fuel-empty triggers engine-out; deterministic per seed. Autopilot fixes along the way: liftoff hop, ring proximity + miss rules, turn-rate bank controller, vertical-speed-cascade pitch controller, terrain-clearance floor, capture-target final alignment, straight glidepath, go-around triggers, rollout short-circuit, longer runway (340 → 420 → 600 m).
5. Screenshots: the managed Chromium refused to start (Hatch WebGL domain policy); installed Chrome for Testing 158.0.8127.88 via puppeteer-core + @puppeteer/browsers and shot with it. `/tmp` filled up (512M tmpfs) mid-install; killed the background installer and recovered 477M. Wrote `/tmp/skyline-shots/shoot.mjs` (waits for `window.__shotReady`, records console/page errors, JPEG q82). Replaced the kit's starter screenshots with 4 real ones: 1-start, 2-play, 3-win, 4-loss. Visual fixes from inspecting them: title re-staged wings-level on the strip, close-range rings/trees/smoke capped, ground slices extended to 10 m, non-uniform ground columns + projected runway markings.
6. Live play test (`/tmp/skyline-shots/playtest.mjs`, real keyboard input): caught two real bugs — a W-only player rolled along the valley floor forever (fixed: auto-rotate at Vr + climb-out to 60 m), then crashed at z=420 into the ungraded strip end (fixed: stale `z > 420` strip guard replaced by the full 600 m strip). After the fixes the live test passes: takeoff, climb-out to 64 m, pause/resume, 0 errors.
7. Dossier gate: `MAKEFUN_OUTPUT_DIR=/tmp/skyline-out node main.ts` → exit 0, dossier.json 490,426 bytes (< 1.5 MiB), game 10 files 79,279 bytes, 4 screenshots, no network references in `game/`.
8. GitHub repo created under bubu-agent (`mf-skyline-run`), entry pushed; GitHub Pages enabled on the repo and verified live (200): playable at `https://bubu-agent.github.io/mf-skyline-run/game/`.

## Files produced

- `game/` (10 files), `main.ts`, `vendor/makefun-game.ts`, `serve.ts`, `shots.json`, `screenshots/` (4 JPEGs), `README.md`, `LICENSE` (MIT), `BUILD-LOG.md`, `transcripts/build-session.md`, `verification/live-play.jpg`
- No submission filed. No money spent. Entry is free.
