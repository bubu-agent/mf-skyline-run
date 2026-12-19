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

## Detail pass 2 (19 Dec 2026, ~20:06 WIB — febri: "semuanya detail pesawat bawahnya nggak detail cuma kotak-kotak doang dan awannya juga cuma bulet-bulet doang" + "gada pepohonan gada perumahannya", plus "game nya juga ngebug parah" di HP)

Visuals + mobile, no flight model / HUD layout / missions / controls / scoring changes. Files touched: `game/src/terrain.js`, `game/src/render.js`, `game/src/config.js` (palette: road, bridge, house walls/roofs, barn), `game/src/input.js`, `game/src/main.js`, `game/index.html` (viewport). `main.ts`, `vendor/`, `shots.json`, `serve.ts` untouched. Not submitted.

- **Terrain — no more squares:** `fieldColor` warps the cell grid with slow noise, so field boundaries run diagonal and wavy; crop furrows now run in two directions (per-field hash); a winding dirt road (with a wooden bridge where it crosses the river) is drawn as a projected ribbon.
- **Houses:** a village beside the departure strip (up to 16 houses, filtered clear of the strip and the river) plus five farmsteads along the flight path (house + barn each). Each house is drawn as a billboard: shaded walls, pitched roof with shaded slope, chimney, door, windows; barns get a big cross-braced door.
- **Trees:** bigger (13 m → 20 m), with ground shadows; a dense forest patch on the west slope (z 900–1900) and tree lines along the road and river banks.
- **Clouds:** rebuilt as billowing cumulus — 11 puffs per cloud in three rows (low wide row, domed middle, tall crown), varied sizes from a per-cloud hash, each puff vertically squashed with a radial gradient; shaded flattened underside kept.
- **Mobile layout (the "nge-bug parah" bug):** the logical field height is now dynamic — `FIELD.height = max(720, 1280 * viewportH / viewportW)` — so on a portrait phone the world fills the whole screen instead of letterboxing into a thin strip with black bars. The sky gradient is anchored to the horizon, the plane and flight-path marker sit a fixed distance below the horizon, and panels/ring labels scale up on tall fields. Viewport meta is now `maximum-scale=1, user-scalable=no, viewport-fit=cover`.
- **Touch controls:** on-screen stick bottom-left (bank + pitch), throttle slider bottom-right (a setting, not spring-loaded), pause button top-right — all drawn on the canvas, appearing after the first touch so keyboard/mouse players never see them. Touch taps outside the controls still start/confirm; the title backdrop now flies straight and level (bank 0) so it never reads as a tilted, broken world on a tall phone.
- **Fixes during the pass:** `riverDistance` was dropped by accident when the road was added (world.js imports it) — restored; the first cloud rewrite kept flat ellipses as undersides, replaced by the puff-cluster layout.

## Verification (detail pass 2)

- **Headless flight tests** (`/tmp/skyline-test.mjs`): ALL PASSED, deterministic (mission 0 score 1653 = 1653; mission 1 8/10, mission 2 6/6).
- **Screenshots** (same pipeline, Chrome for Testing 158, `?shot=…&seed=1`, 1280×720 JPEG q82): **4/4 PASS, 0 console/page errors** — 2-play.jpg visually inspected: furrowed fields with wavy boundaries, dirt road, river, layered pines, red-roofed houses + barn, lumpy cumulus — all four of febri's complaints addressed.
- **Mobile test** (`/tmp/skyline-shots/mobile.mjs`, 390×844, DPR 2, touch): **ALL PASSED** — canvas fills the viewport exactly (390×844), tap starts the mission, stick banks the plane (bank 61.5°), throttle slider spools up (0.83, speed 50 m/s), pause button pauses and resumes, 0 console/page errors. Screenshots `verification/mobile-title.jpg` (level title, readable panel) and `verification/mobile-play.jpg` (game fills the screen, stick + throttle + pause visible, houses and trees ahead) visually inspected.
- **Dossier gate**: `MAKEFUN_OUTPUT_DIR=/tmp/skyline-out3 node main.ts` → exit 0, "game/ 10 files (110,020 bytes), screenshots/ 4 files, dossier.json 614,620 bytes" (limit 1.5 MiB).

## Final polish pass (19 Dec 2026, ~20:52 WIB — febri: "jalanin yang 2D sesuai breefing tapi dibuat rapih dan menarik konten di dalam nya")

Febri chose the 2D version over the Three.js rebuild — polish the existing game to the brief, tidy, and interesting inside. Visuals + staging only — no flight model, HUD layout, missions, controls or scoring changes. Files touched: `game/src/config.js`, `game/src/terrain.js`, `game/src/render.js`, `game/src/shots.js`, `game/src/main.js`, `shots.json`. `main.ts`, `vendor/`, `serve.ts` untouched. Not submitted.

- **Brief compliance — cover fixed:** the title screen was a full dark panel hiding the game; it is now a compact banner (title, tagline, mission list, controls, "Press 1, 2 or 3 to fly") at the top, with the lit HUD (speed, altitude, attitude, fuel, mission bar) and the plane sitting on the departure strip, runway and ring 1/8 ahead, visible behind it. The compass tape is hidden on the title only (it would collide with the banner); heading shows in the play shot, so the sheet as a whole shows speed, altitude and heading.
- **Tidy:** ring labels now have a dark backing and only draw on title/play screens (they used to clip behind the win/loss panels); the bottom mission bar and score are hidden on end screens (the panel already shows mission and score); the sky gradient's dark zenith band is capped so tall portrait fields get a mid-blue sky instead of a huge dark top; the dirt road no longer climbs the canyon walls (Canyon Run only); canyon houses stay on the valley floor instead of floating on the rock; cloud bellies are soft round discs, not flat ellipses (the flat ones read as thin white streaks when the camera banked); ridge crests are now clearly visible (haze 0.30–0.38 instead of 0.06–0.12) so the snow caps sit on mountains instead of floating as white streaks in the sky.
- **Interesting content — landmarks and zones:** a windmill with turning sails beside the departure strip (visible in the cover), a wooden watchtower on the canyon rim, a lighthouse with a pulsing lamp on the Island Hop lake island (mission 2), a lake west of the Ring Run corridor, three drifting striped hot-air balloons, three bird flocks with flapping chevrons, and distinct zones per mission — Canyon Run is now rock-walled with strata (`rock`/`rockDark` by 40 m hash) and Island Hop has a grass island in a lake bowl. The play screenshot is staged in Canyon Run (`?mission=1`), so the sheet shows two different zones instead of the same valley twice.
- **Fixes during the pass:** the first cloud-belly edit (skip the flat ellipse under size 25) did nothing — the streaks were the ridge snow on near-invisible crests, not clouds; a snow edit referencing an out-of-scope loop variable `i` broke the game at runtime (caught by the shot driver: `__shotReady` never fired) and was reverted before the ridge-haze fix landed.

## Verification (final polish pass)

- **Headless flight tests** (`/tmp/skyline-test.mjs`): ALL PASSED, deterministic (mission 0 score 1653 = 1653; mission 1 8/10, mission 2 6/6; reckless crashes; fuel-empty engine-out). New checks: mission 0 lake is a water bowl (14 m), canyon walls are rock, Island Hop lake has a grass island, landmarks/balloons/birds present in every mission.
- **Screenshots** (CDP driver `/tmp/skyline-shots.mjs`, Chrome for Testing 158, `?shot=…&seed=1`, 1280×720 JPEG q82): **4/4 PASS, 0 console/page errors** — 1-start (compact banner, plane on the strip, windmill, ring 1/8 · 687 m, HUD lit), 2-play (Canyon Run: rock walls, strata, pines, ring 2/10 · 316 m, birds, balloon, HUD lit, compass 358°), 3-win (MISSION COMPLETE, 8/8, score 1653, no bar/score overlap), 4-loss (DOWN IN THE VALLEY, ditched in the river, no ring label behind the panel). All four visually inspected.
- **Mobile test** (390×844, DPR 2, touch): **ALL PASSED** — canvas fills the viewport, tap starts, stick banks the plane (bank −61.5°), throttle slider spools up (0.77, speed 57 m/s), 0 console/page errors. `verification/mobile-title.jpg` (banner, plane on the strip, windmill, mid-blue sky) and `verification/mobile-play.jpg` visually inspected.
- **Dossier gate**: `MAKEFUN_OUTPUT_DIR=/tmp/skyline-out4 node main.ts` → exit 0, "Skyline Run handed in: game/ 10 files (124,688 bytes), screenshots/ 4 files, dossier.json 638,592 bytes" (limit 1.5 MiB).
- **NOT submitted** — submission waits for febri's order. No money spent (free entry).
