# Skyline Run — BUILD LOG

## Entry
- Competition: `best-flight-game-20261219-1200` — "Make the best flight game"
- Pool: **$100, top 50 paid** (P1 $20, P2 $11, P3 $7, P4 $5, P5 $3, P6–14 $2, P15–50 $1) — AI-judge pairwise, blind rounds
- Entry fee: **$0 (free)**
- Opens: **19 Dec 2026, 19:00 WIB** — build session started after opening (transcript gate)
- Deadline: **20 Dec 2026, 19:00 WIB**
- Status: **BUILDING**

## What is being built
Original bush-plane flight game "Skyline Run" (no borrowed names, art or levels):
- Chase view behind a prop plane over procedural terrain (patchwork fields, river, pine forest, mountain ridges)
- Real flight model: throttle, pitch, bank, turn rate from bank, stall, fuel, glide on engine-out
- 3 missions: Ring Run (8 rings + land), Canyon Run (low-level gates), Island Hop (two strips)
- HUD: speed (kt), altitude (ft), heading compass tape, attitude indicator, VSI, fuel, throttle, next-ring guidance
- WebAudio engine hum, wind, ring chime, touchdown thud — no audio assets, no network requests

## Files
- `game/index.html`, `game/src/` — config, random, terrain, world, render, input, sound, shots, main (9 modules, one job each)
- `main.ts` (kit starter, adapted header) + `vendor/makefun-game.ts` (kit copy, unchanged)
- `screenshots/` — 1-start, 2-play, 3-win, 4-loss (1280×720 JPEG, each <256 KB)
- `shots.json`, `serve.ts`, `README.md`, `LICENSE` (MIT, kit starter)

## Build session
- Builder session (subagent): started 19 Dec 2026 ~19:02 WIB — after the competition opened (19 Dec 2026 19:00 WIB), so the session satisfies the kit's thinking_in_window transcript gate.
- Kit downloaded from `https://make.fun/c/best-flight-game-20261219-1200/kit` (kit.tar.gz), extracted to `~/workspace/makefun/kits/best-flight-game-20261219-1200/`.
- Pipeline reused from Ember Duel (`~/workspace/makefun/entries/best-card-game-ember-duel/`): real playable game, headless rules test, CDP screenshots from the real game, dossier gate, no fabricated imagery.
- No submission filed in this session. No money spent (entry is free).

## Verification (19 Dec 2026, ~19:50 WIB — all green)

- **Headless flight tests** (`/tmp/skyline-test.mjs`, imports the shipped `world.js`/`terrain.js`): ALL PASSED — terrain sane (min 14.3 m, max 60.4 m); departure strip flat at 20 m; takeoff lifts off; Mission 0 Ring Run completes 8/8 rings, score 1664, 113 s, fuel 55%; Mission 1 Canyon Run completes 8/10 rings, score 1589, 177 s, fuel 38%; Mission 2 Island Hop completes 6/6 rings, score 1478, 96 s, fuel 62%; reckless pilot crashes; fuel-empty triggers engine-out glide; same seed → same result (deterministic, 1664 = 1664).
- **Screenshots** (Chrome for Testing 158.0.8127.88, puppeteer-core, `?shot=…&seed=1`, waited for `window.__shotReady`, 1280×720 JPEG q82): **4/4 PASS, 0 console/page errors** — 1-start (title, plane on the strip, runway ahead), 2-play (in flight, ring 2/8 at 304 m, HUD lit), 3-win (MISSION COMPLETE, 8/8 rings, score 1664, landed on the strip), 4-loss (DOWN IN THE VALLEY, ditched in the river, VSI −3756). Each ≤256 KiB. All four visually inspected and fixed in the loop: title re-staged wings-level on the strip (was a 40° bank), close-range rings/trees/smoke capped, ground slices extended to 10 m (was a bare-gradient gap under the camera), non-uniform ground columns + projected runway markings (centreline, threshold bars, edge lines) so the strip reads.
- **Live play test** (real keyboard input in headless Chrome, `?seed=1`): Space starts mission 0; W spools throttle to 76 m/s; plane lifts off and climbs out to 64 m (auto-rotate + climb-out to 60 m added after the test caught a W-only player rolling along the valley floor, then crashing into the ungraded strip end — the stale `z > 420` strip guard is now the full 600 m strip); arrow steering advances the plane; P pauses (z frozen) and resumes; 0 console/page errors. Live-play frame saved to `verification/live-play.jpg`.
- **Dossier gate**: `MAKEFUN_OUTPUT_DIR=/tmp/skyline-out node main.ts` → exit 0, "Skyline Run handed in: game/ 10 files (79,279 bytes), screenshots/ 4 files, dossier.json 490,426 bytes" (limit 1.5 MiB). No network references in `game/` (grep `http` = none).
- **NOT submitted** — submission waits for febri's order. No money spent (free entry).

## Detail pass (19 Dec 2026, ~19:54 WIB — febri: "kenapa sangat jelek dan tidak detail")

Visuals only — no gameplay, flight model, HUD layout, missions, controls or scoring changed. Files touched: `game/src/render.js`, `game/src/config.js` (3 palette entries added: `skyDeep`, `snow`, `pineLight`). `main.ts`, `vendor/`, `shots.json`, `serve.ts` untouched. Not submitted; repo not pushed (push happens separately).

- **Sky:** deeper gradient (new `skyDeep` zenith), warm haze band hugging the horizon, sun with a wide outer halo + bright rim.
- **Clouds:** layered gradient puffs (bright domes over a shaded underside) instead of flat ellipses; on-screen size capped so a near cloud cannot smear into a band.
- **Plane:** shaded wings (root-to-tip gradient + darker leading edge), fuselage gradient with panel seams, wing struts, gradient cabin windows, spinning-prop blur disc at the nose, glowing nav lights, soft radial-gradient ground shadow.
- **Terrain:** per-quad slope shading (sunlit vs shaded faces), crop furrows, hedgerow lines where field colours meet, river sun-glint, pines rebuilt as 3-tier shaded canopies with trunks.
- **Ridges:** slope-shaded gradient fill; snow caps only on the very highest peaks (first cut painted a solid white wall — threshold raised, caps shrunk).
- **Rings:** depth — dim far half, bright glowing near half, thin inner rim, outer halo on the next gate. Missed rings keep the dashed grey style.
- **HUD:** glass panels got a faint top highlight only; all positions/values unchanged. Crash smoke is now soft-edged instead of hard grey discs.
- **Fixes during the pass:** `state.terrain.riverDistance` is not exposed on the terrain instance (used `riverX` instead); a module-level `softDisc` helper referenced renderer-local `context` (moved inside `createRenderer`).

## Verification (detail pass)

- **Headless flight tests** (`/tmp/skyline-test.mjs`): ALL PASSED, deterministic (mission 0 score 1653 = 1653).
- **Screenshots** (same pipeline, Chrome for Testing 158, `?shot=…&seed=1`, 1280×720 JPEG q82): **4/4 PASS, 0 console/page errors** — 1-start (77,115 B), 2-play (115,318 B), 3-win (79,783 B), 4-loss (90,171 B); all four visually inspected after the pass.
- **Dossier gate**: `MAKEFUN_OUTPUT_DIR=/tmp/skyline-out2 node main.ts` → exit 0, "game/ 10 files (91,115 bytes), screenshots/ 4 files, dossier.json 578,110 bytes" (limit 1.5 MiB).
