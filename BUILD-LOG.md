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

## Terrain fix (19 Dec 2026, ~21:10 WIB — febri: "ngebug, tidak stabil suasananya kotak² doang" + "apa yang beda apa yang di ubah? masih mau ngelak?", with a screen recording)

He was right. His video (20:59 WIB, Ring Run, ~100–130 FT, hard left bank) shows the near ground as one giant flat green square filling the bottom two-thirds of the screen: the furrows and wavy borders from detail pass 2 are too subtle at gameplay distance, and each render quad samples a single colour from a 150 m field cell, so a whole screen of near ground can share one colour. Visuals only — no flight model, HUD, missions, controls, scoring or touch changes. Files touched: `game/src/terrain.js`, `game/src/render.js`. `main.ts`, `vendor/`, `shots.json`, `serve.ts` untouched. Not submitted. Cache-bust `?v=final1` kept on every module import.

- **Smaller plots:** field cells 150 m → 55 m (warp 80 m → 30 m), so at any altitude the ground is many little varied plots, never one big flat colour.
- **Denser ground mesh:** column edges 14 → 22 (mid-range edges added), so near-ground quads are smaller and each samples its own colour.
- **Per-quad tint:** each quad gets a deterministic ±11% brightness tint (hash of its midpoint), so neighbouring quads never share one flat colour even inside a single field.
- **Stronger furrows:** 4 faint lines (0.07 alpha) → 5 lines at 0.13 alpha, 2 px, range 900 m; direction hash now matches the 55 m cells.
- **Mottling:** big on-screen near quads (area > 9000 px², f0 < 700 m) get 6 deterministic speckles each, clipped to the quad — no near quad is one flat colour anymore.
- **Diagonal hedgerow:** a diagonal pine line crosses the whole valley (band where (x + 0.45·z) wraps every 420 m), joining the road and river as a non-grid feature. The renderer already skips trees on the strip, so the line never lands on the runway.
- **Self-caught bug during the pass:** the first tint cut fed `haze()`/`shade()` rgb() output back into `haze()`, which parses as NaN — canvas silently keeps a stale fillStyle and the whole ground rendered black. Caught by visual inspection of the new screenshots (all three showed black ground); fixed with a hex-returning `mixHex()` mixer and a comment warning never to feed rgb() into haze()/shade() again. The black-ground frames were never shown to febri.

## Verification (terrain fix)

- **Headless flight tests** (`/tmp/skyline-test.mjs`): ALL PASSED, deterministic (mission 0 score 1653 = 1653; mission 1 8/10, mission 2 6/6; reckless crashes; fuel-empty engine-out).
- **Screenshots** (CDP driver `/tmp/skyline-shots.mjs`, Chrome 158, 1280×720 JPEG q82): **4/4 PASS, 0 console/page errors** — 1-start (bright fields, windmill, compact banner), 2-play (Canyon Run: rock strata, patchwork valley floor, river, ring 2/10), 3-win, 4-loss. Mobile 390×844 DPR 2 touch test **PASSED** (tap starts, stick banks −61.6°, throttle 0.77, 0 errors).
- **Altitude shot** (`/tmp/skyline-altitude.mjs`, live keyboard flight, Ring Run, 175 FT, banked — the same framing as febri's video): `verification/altitude-play.jpg`, 0 errors. Visually inspected: the ground is many small varied plots with furrows, trees, houses and a diagonal tree line — no single flat colour area anywhere near the size of the square in his video. The squares are gone from altitude. Honest caveat: in the mobile shot, banked hard at 140 FT over the strip-side grass, the near grass is still one large same-tone area — but it now reads as textured grass (furrows, speckles, plot boundaries) rather than a flat square.
- **Dossier gate**: `MAKEFUN_OUTPUT_DIR=/tmp/skyline-out5 node main.ts` → exit 0, "game/ 10 files (128,271 bytes), screenshots/ 4 files, dossier.json 696,100 bytes" (limit 1.5 MiB).
- **NOT submitted** — submission waits for febri's order. No money spent (free entry).

## 2D richness pass (19 Dec 2026, ~21:10 WIB — febri: "bisa buat website masih kurang dan nggk terlalu menarik masih kaku dan plat doang gambarnya")

He chose this 2D improvement over the Three.js rebuild. Visuals only — no flight model, HUD, missions, controls or scoring changes. Files touched: `game/src/render.js` only. `main.ts`, `vendor/`, `shots.json`, `serve.ts` untouched. Not submitted. Cache-bust `?v=final1` kept on every module import.

- **Shadows (the big one):** the plane now casts a real projected shadow on the ground — a wings + fuselage silhouette at the sun-offset ground point, shrinking and fading as she climbs (the old screen-space blob under the plane floated in mid-air and is gone). Trees, houses, windmill, watchtower and lighthouse all cast elongated shadows eastward from the low western sun (shared `castShadow()` helper). Clouds cast big soft shadows drifting across the ground under them.
- **Directional sun shading:** every ground quad is shaded by its surface normal (from the four corner heights already computed — no extra height calls) against the low sun: sun-facing slopes catch warm light, shaded slopes fall into cool shade. Hills and canyon walls now read as 3D instead of flat coloured slabs; this replaces the old camera-slope tint.
- **Water:** river glint shimmers with time; the lake gets a sliding shimmer band and no longer grows crop furrows on the water.
- **Plane:** red cheatline along the fuselage (clipped to the body so it follows the taper), landing gear legs + wheels when on the ground or low (fixed-gear bush plane — the HUD says GEAR DOWN), antenna mast on the cabin roof, aileron hinge lines on both wings.
- **Runway:** touchdown zone bars at 150 m and 300 m, small amber edge lights (radius capped — the first cut painted giant orange blobs near the camera), windsock now swings with the gusts and is striped orange/white.
- **Road:** wheel ruts (two darker tracks) along the dirt road.
- **Sky:** high thin cirrus streaks drifting with the heading (a second sky layer), clouds drift slowly with the wind, slower for the higher clouds (parallax).
- **Vignette:** a soft darkening at the frame corners, so the shot reads as a camera looking into a valley instead of a flat poster.
- **Self-caught bugs during the pass:** the cirrus block referenced `headingDeg` before its declaration (temporal dead zone — the game failed to load, caught by the shot driver); moved after the declaration. The first edge-light cut had an uncapped radius and painted giant orange blobs on the strip (caught by visual inspection); capped at 5 px. The left wingtip cream block was dropped by one edit and restored before the shot run.

## Verification (2D richness pass)

- **Headless flight tests** (`/tmp/skyline-test.mjs`): ALL PASSED, deterministic (mission 0 score 1653 = 1653; mission 1 8/10, mission 2 6/6; reckless crashes; fuel-empty engine-out).
- **Screenshots** (CDP driver `/tmp/skyline-shots.mjs`, Chrome 158, 1280×720 JPEG q82): **4/4 PASS, 0 console/page errors** — 1-start (gear + wheels, cheatline, small amber edge lights, touchdown bars, plane shadow on the strip, striped windsock), 2-play (Canyon Run: sunlit/shaded rock facets, patchwork valley floor, river glint, cheatline), 3-win, 4-loss. Mobile 390×844 DPR 2 touch test **PASSED** (tap starts, stick banks −61.5°, throttle 0.77, 0 errors).
- **Altitude shot** (`/tmp/skyline-altitude.mjs`, Ring Run, 176 FT): `verification/altitude-play.jpg`, 0 errors. Visually inspected: hills show clear sunlit/shaded facets, fields are patchwork with furrows and tree shadows, sun on the horizon, balloon + watchtower + houses visible. Honest caveats: the plane's own shadow only shows when she is near the ground — in cruise it falls below the frame, as it would from a real chase view (the ground directly beneath the plane is out of frame by design). The near grass in the banked mobile shot is still one large same-tone area, but it reads as textured grass (furrows, speckles, plot boundaries), not a flat square. The remaining flatness is the ceiling of the flat-shaded 2D style itself — no texture maps, no 3D — this pass is as rich as this renderer gets.
- **Dossier gate**: `MAKEFUN_OUTPUT_DIR=/tmp/skyline-out6 node main.ts` → exit 0, "game/ 10 files (139,560 bytes), screenshots/ 4 files, dossier.json 701,062 bytes" (limit 1.5 MiB).
- **NOT submitted** — submission waits for febri's order. No money spent (free entry).

## Camera steadying pass (19 Dec 2026, ~21:30 WIB — febri: "masih ngebug seperti awal" + "sama kaya rekaman tadi")

His 20:59 screen recording shows the real bug, and it was never the terrain: in a hard left bank the whole horizon swings ~45°, so the world looks broken — the chase camera rolled 1:1 (0.85x) with the plane's bank. The terrain squares and flatness were already fixed; the camera was never touched. Camera feel only — no flight model, HUD, missions, controls, scoring, terrain or shadows changed. Files touched: `game/src/render.js` only. `main.ts`, `vendor/`, `shots.json`, `serve.ts` untouched. Not submitted. Cache-bust bumped `?v=final2` → `?v=final3` on all 15 module imports (the final2 URLs were already cached on his phone — the same trap as last time).

- **Steady chase camera:** the world now rolls only 0.25x the bank (was 0.85x, unsmoothed), eased toward its target at 5/s (`camBank` in the renderer closure, dt-clamped) — the horizon stays mostly level (~15° at a full 62° bank, was ~45–53°) while the plane does the banking. First cut at 0.40 still swung ~25° on the banked screenshot, so it went to 0.25.
- **Plane does the banking:** the plane sprite now rolls 0.75x bank (was 0.16x) — plane-vs-horizon bank stays ~1.0x, so the bank still reads, only the horizon stopped swinging. The attitude indicator still rolls 1:1 (that is what the instrument is for).
- **Takeoff ground wall:** a shared `horizonYFor(state)` (world, plane and HUD marker all use it, so they can never drift apart) lifts the horizon up to 8% of the field height when low over the ground, fading out by 50 m above ground — the strip and the sky stay in frame instead of a wall of dirt at takeoff.
- **Bare corners:** two new ones surfaced once the camera steadied — on a hard bank the rotated sky rect left a dark navy triangle in the top-left corner, and ground quads dropped right by the camera (hills nearly as high as the plane, f<8 corners) left one at the bottom-right. Fixed with (a) the sky fill and haze band extended to ±600 px margins, and (b) the backdrop changed from solid navy to a sky-above / valley-green-below gradient split at the horizon, so any bare corner reads as sky or ground instead of a dark triangle. Verified by cropping the corners of the mobile shot: both triangles gone.
- **Verification tooling rebuilt:** /tmp was cleared between sessions, so the headless test (`/tmp/skyline-tools/test.mjs`), the CDP shot driver (`/tmp/skyline-tools/shots.mjs`, incl. a live banked-flight shot and a mobile touch shot) and the mobile driver (`/tmp/skyline-tools/mobile.mjs`) were written fresh; puppeteer-core installed in /tmp/skyline-tools, Chrome for Testing 158 from ~/.cache/puppeteer. The first mobile run missed the stick (bank 0) — the stick's client coords are (52, 752) on 390×844, not (70, 700); fixed in mobile.mjs. The live-flight goto needed `domcontentloaded` + wait for `__skylineState` (networkidle0 timed out).

## Verification (camera steadying pass)

- **Headless flight tests** (`/tmp/skyline-tools/test.mjs`): ALL PASSED, deterministic (mission 0 score 1653 = 1653; mission 1 8/10, mission 2 6/6; reckless crashes; fuel-empty engine-out).
- **Screenshots** (CDP driver `/tmp/skyline-tools/shots.mjs`, Chrome 158, 1280×720 JPEG q82): **4/4 PASS, 0 console/page errors** — 1-start (banner, plane on the strip, windmill, ring 1/8 · 687 m, HUD lit), 2-play (Canyon Run: rock strata, patchwork valley, river, ring 2/10 · 316 m, horizon level while the plane banks slightly), 3-win (MISSION COMPLETE, 8/8, score 1653), 4-loss (DOWN IN THE VALLEY, ditched in the river). All four visually inspected.
- **Banked shot** (`verification/banked-play.jpg`, live keyboard flight, Ring Run, hard left bank −62°, 175 FT): PASS, visually inspected — the plane banks hard (~40° on screen) while the horizon sits at ~12–15°; the valley reads as patchwork fields, trees with shadows, rock facets, clouds, balloon. Same framing as febri's video, where the horizon swung ~45°.
- **Mobile test** (`/tmp/skyline-tools/mobile.mjs`, 390×844, DPR 2, touch): **PASSED** — canvas fills the viewport, tap starts, throttle slider spools to 0.98, stick banks the plane −60.5°, 0 console/page errors. `verification/mobile-play.jpg` visually inspected: horizon mostly level in a hard bank, plane banking, plane shadow on the ground, both corner triangles gone, takeoff dirt band much smaller than in his video. Honest caveats: the horizon still leans ~15° at a full 62° bank (by design — 0.25x); the bottom-left dirt band is still there at low altitude over the strip-side dirt (nearest ground, textured now, much smaller than the video's full-width wall); a hard bank without pitch still sinks (VSI −652, PULL UP shows) — that is the flight model, unchanged.
- **Dossier gate**: `MAKEFUN_OUTPUT_DIR=/tmp/skyline-out7 node main.ts` → exit 0, "game/ 10 files (142,112 bytes), screenshots/ 4 files, dossier.json 699,552 bytes" (limit 1.5 MiB).
- **NOT submitted** — submission waits for febri's order. No money spent (free entry).

## Lock the world still (19 Dec 2026, ~21:50 WIB — febri: "bisa ga si fix dunia nya" + "dunia nya gabisa diem", after playing the final3 build)

He was right again, and the bug was never the terrain or the roll alone: the world itself would not sit still. Diagnosis from his 20:59 recording + the final3 code — four separate causes, all fixed in this pass. Camera/world-stability only — no flight model, HUD, missions, controls, scoring, terrain or shadows changed. Files touched: `game/src/render.js`, `game/src/input.js`. `main.ts`, `vendor/`, `shots.json`, `serve.ts` untouched. Not submitted. Cache-bust bumped `?v=final3` → `?v=final4` on all 15 module imports (the final3 URLs were already cached on his phone — the same trap as last time).

1. **Camera roll 0x — the horizon is dead level now.** The 0.25x cut still leaned the horizon ~15° on a hard bank. The camera no longer rolls at all (`camBank` target 0); the plane sprite now rolls 1.0x (was 0.75x), so the bank reads exactly as before — only the horizon stopped swinging. The attitude indicator still rolls 1:1 (that is what the instrument is for).
2. **Smoothed camera yaw.** The projector followed `plane.heading` directly, with zero smoothing — every stick wiggle panned the whole world instantly, and after he let go of the stick the world kept rotating while the bank eased back to zero. New `camHeading` eases toward the plane's heading (angle-aware, 2.5/s) and drives the world projection, the ridge shift, the cirrus and the sun position. The world now drifts gently when he steers and settles after he lets go. The HUD compass tape still shows the true heading.
3. **Eased horizon line.** `horizonYFor` moved with pitch (5.5 px/deg) and with the low-altitude lift, so the horizon bobbed whenever pitch or altitude changed. One shared eased value (`easedHorizonY`, 4/s), set once per frame by `draw()` and read by the world, the plane and the HUD flight-path marker, so they can never drift apart.
4. **Touch-stick dead zone.** The stick had no dead zone at all: a thumb resting slightly off-centre gave a constant small bank/pitch input, so the plane kept turning and the world kept drifting with no way to fly straight. Radial dead zone 0.14 on the stick (rescaled outside it), per-axis dead zone 0.10 on mouse steering. Keyboard is binary and unchanged.
5. **Resize guard.** Phones hide/show the browser chrome while you play, firing `resize` with a small height-only change — re-laying out then jumps the whole world mid-flight. Height-only changes under 15% are now ignored; a real rotation (width change) still re-lays out.

## Verification (lock the world still)

- **Headless flight tests** (`/tmp/skyline-tools/test.mjs`): ALL PASSED, deterministic (mission 0 score 1653 = 1653; mission 1 8/10, mission 2 6/6; reckless crashes; fuel-empty engine-out).
- **Screenshots** (CDP driver `/tmp/skyline-tools/shots.mjs`, Chrome 158, 1280×720 JPEG q82): **4/4 PASS, 0 console/page errors** — 1-start (banner, plane level on the strip, windmill, ring 1/8 · 687 m), 2-play (Canyon Run: rock strata, patchwork valley, river, ring 2/10 · 316 m, plane slightly banked against a level horizon), 3-win, 4-loss. All four visually inspected.
- **Banked shot** (`verification/banked-play.jpg`, live keyboard flight, Ring Run, hard left bank −62°, 175 FT): PASS, visually inspected — the horizon is DEAD LEVEL (ridge line, sky/ground boundary, clouds all horizontal) while the plane banks hard (~60° on screen) and the attitude indicator correctly shows the bank. Same framing as febri's video, where the horizon swung ~45°.
- **Mobile test** (`/tmp/skyline-tools/mobile.mjs`, 390×844, DPR 2, touch): **PASSED** — canvas fills the viewport, tap starts, throttle slider spools to 0.98, stick banks the plane −60.3° (the dead zone does not block full deflection), 0 console/page errors. `verification/mobile-play.jpg` visually inspected: horizon level in a hard bank, plane banking, stick + throttle visible, no corner triangles. (The shots.mjs mobile section's old touch coordinates (70, 700) miss the stick on the tall field — bank 0 there; mobile.mjs with the correct (52, 752) coordinates is the real mobile check.)
- **Dossier gate**: `MAKEFUN_OUTPUT_DIR=/tmp/skyline-out8 node main.ts` → exit 0, "game/ 10 files (145,128 bytes), screenshots/ 4 files, dossier.json 702,329 bytes" (limit 1.5 MiB).
- **Pushed:** commit `683ea6a` to origin main. **Live Pages verified** (after the usual ~2 min deploy lag): game page 200, `render.js?v=final4` contains `camHeading` + `easedHorizonY` + `guardedResize`, `input.js?v=final4` contains `deadZone`, index references `main.js?v=final4`.
- **NOT submitted** — submission waits for febri's order. No money spent (free entry).
