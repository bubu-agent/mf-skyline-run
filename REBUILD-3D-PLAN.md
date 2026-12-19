# Skyline Run — 3D rebuild plan (Three.js)

**Verdict: GO — with pre-decided cuts and a hard abort checkpoint.**
The 2D version stays as the fallback: if no working 3D flight exists by **08:00 WIB 20 Dec**, stop and submit the 2D version as-is. Time left: ~22.5 h (now ~20:30 WIB 19 Dec → deadline 20 Dec 19:00 WIB).

Why GO: the rules explicitly allow vendoring Three.js, the size fits with room to spare (verified below), the flight model / missions / scoring / HUD / input / sound all reuse untouched, and only the renderer + scenery need rewriting. Why not a plain GO: the two real risks are the headless-WebGL screenshot pipeline and the visual fix loop eating the slack — hence the checkpoint.

## 1. Size math (verified, not estimated)

- **CDN is FORBIDDEN.** Kit RULES line 9 + `references` row: the game must play with zero network requests; every script must be a file under `game/` or a `data:` URI. An `https:` script src fails the gate.
- **Vendoring is explicitly allowed.** competition.yaml line 28: "Any JavaScript library or engine may be vendored under game/ (three.js, …). Put a library under a directory named vendor, or as a `*.min.js` file: the dossier then lists it as vendored and never shows it as your source."
- Three.js 0.160.0 `three.min.js` (UMD) = **669,884 bytes**; `three.module.min.js` = **670,681 bytes** (both downloaded and measured 19 Dec 20:24 WIB). Recommend the **module build + import map** (UMD was removed in later Three.js versions; module is the supported path).
- Current `game/` = 110,020 bytes → with Three.js ≈ **780 KB**. Cap is **48 MiB**. No problem.
- Dossier: **verified empirically** — copied the entry to /tmp, added `three.min.js`, ran `MAKEFUN_OUTPUT_DIR=/tmp/skyline-3d-out node main.ts` → exit 0, `dossier.json` **614,665 bytes** (was 614,620), limit **1,572,864**. Reason: the dossier only embeds screenshots + a text dump of *your* source capped at 160 KiB; `*.min.js` is excluded from that text. So Three.js costs ~0 dossier bytes. `vendor/makefun-game.ts` stays untouched, `main.ts` needs no change.
- Transcript gate: `*.min.js` files are left out of the authored-lines count, so vendoring as `three.min.js` is the right form (a non-minified copy would count its lines against the 30% authored minimum).

## 2. What must stay submittable (kit constraints)

- `main.ts` (Node 22, stdlib only) at repo root, `vendor/makefun-game.ts` **unchanged**, `game/index.html` at `game/` root, 3–4 real screenshots of the game's own code (each ≤256 KiB, min short side 480, max long side 1280), `game/` ≤993 files / 48 MiB.
- No network references anywhere in reachable code (import map must point inside `game/`).
- Transcripts: **every session that worked on the entry must be uploaded**. The rebuild must run in a **new session starting after the opening** (19 Dec 19:00 WIB — a session starting now qualifies; `thinking_in_window`). The rebuild agent must **write the new 3D code itself** in the session (≥30% of counted lines authored, `thinking_reproduces`); do not paste 3D code in from chat or copy it in from outside the repo. Upload the rebuild session's transcript alongside the first build session's.
- Submissions: max 10/day, 20 total; the **last submission before the deadline is the final entry**, and the commit is snapshotted at submission (later pushes don't change it). We have used **0 submissions** so far, so there is room to submit 3D and fall back to a 2D resubmission if the 3D gate fails.
- Nothing in the rules forbids a second build session. The first session (19:02 WIB) built the 2D version; a fresh session now is still inside the window.

## 3. Reuse map (per module in `game/src/`)

| Module (size) | 3D fate |
|---|---|
| `world.js` (17.3 KB) — flight model, missions, scoring, rings, crash/fuel logic | **Reuse as-is.** It is pure simulation (positions, speeds, angles, ring hits). The 3D renderer only reads its state. |
| `terrain.js` (7.4 KB) — height function, river, strip, field/village/tree placement | **Reuse the data, new mesh builder.** Keep `heightAt(x,z)`, river/strip/field layout; add a function that turns them into a displaced PlaneGeometry with vertex colours (fields, river, runway). |
| `config.js` (4.4 KB) — palette, tuning | **Reuse + add** 3D params (fog, sun angle, draw distance). |
| `random.js` (0.4 KB) — seeded RNG | **Reuse as-is.** |
| `input.js` (8.5 KB) — keyboard + touch stick/throttle/pause | **Reuse as-is.** It outputs control values, not pixels. |
| `sound.js` (5.1 KB) — WebAudio | **Reuse as-is.** |
| `main.js` (8.5 KB) — boot, fixed-step loop, screens (title/play/pause/game-over) | **Reuse ~80%, adapt.** Same loop and screens; swap the `render(state)` call to the 3D renderer; keep the 2D canvas as a HUD overlay. |
| `render.js` (54.5 KB) — all 2D canvas drawing | **Rewrite.** This is the whole job. Replaced by a Three.js scene module. |
| `shots.js` (2.9 KB) — screenshot staging (`?shot=…`, `window.__shotReady`) | **Reuse, small tweak.** Same hooks; camera staging positions change to 3D coordinates. |
| `index.html` (954 B) | **Small edit.** Add import map → `./src/three.module.min.js`; keep the 2D HUD canvas layered over the WebGL canvas. |

**Pre-decided cuts (do these from the start, don't discover them at hour 14):**
- Keep the **2D canvas HUD** (speed, altitude, compass tape, attitude, fuel) drawn over the 3D scene — do NOT rebuild the HUD in 3D.
- All 3 missions stay (they are data in `world.js`, free in 3D).
- Terrain = one displaced mesh + vertex colours; **no textures, no shadow maps** (bake shading into vertex colours; one cheap blob shadow under the plane).
- Houses/trees/clouds = **instanced low-poly meshes** (boxes, cones, billboards), not individual models.
- No post-processing, no skybox texture (gradient sky via scene fog + large dome or clear colour).

## 4. Step plan with honest hours (total ≈ 15 h, slack ≈ 7 h)

| Step | Work | Hours |
|---|---|---|
| 1 | Scaffold: vendor `three.module.min.js` under `game/src/`, import map, scene/camera/lights, chase-camera rig following the plane | 1.5 |
| 2 | Terrain mesh from `terrain.js` data (displaced geometry, vertex-colour fields/river, runway strip, ridges) | 2 |
| 3 | Plane model (low-poly boxes/cylinders, prop disc, nav lights) + rings as torus meshes | 1.5 |
| 4 | Houses/trees/clouds as instanced meshes (village, farmsteads, forest, road/bridge) | 2 |
| 5 | Wire-up: `main.js` loop → 3D render, keep 2D HUD overlay, fog + lighting tune | 1 |
| 6 | Headless flight tests re-run (same `/tmp/skyline-test.mjs` — `world.js` untouched, must still pass) + WebGL smoke test in the screenshot Chrome | 1 |
| 7 | Screenshots: 4 desktop (1280×720) + 2 mobile, visual fix loop | 2 |
| 8 | Mobile check: touch controls over WebGL, frame rate on a phone-sized viewport | 1 |
| 9 | Dossier gate + push to `mf-skyline-run` + verify live on GitHub Pages | 1 |
| 10 | Buffer: fix loop, transcript note, final review | 2 |
| **Total** | | **≈ 15 h** |

**Checkpoint: 08:00 WIB 20 Dec.** If the plane is not flying in 3D with terrain + rings by then, abort the rebuild and submit the 2D version. Do not let the rebuild eat the submission itself — submitting takes ~30 min including the dossier gate and a live check, so the last safe start for submission is ~18:00 WIB.

## 5. Live submission count

**Not verifiable from the static page fetch.** The bounty page `https://make.fun/bounty/best-flight-game-20261219-1200` was fetched 19 Dec 20:25 WIB (crawled <1 min before): it confirms the $100 escrow, 50 paid places, deadline 20 Dec 12:00 UTC (19:00 WIB), but its text carries **no submission count** and its Feed/board section shows **no judged entries yet** — the count and the board are rendered by JavaScript. Last known count: **0 submissions at 15:05 WIB** (before opening, so expected). Context that matters: the previous best-flight-game round (26 Nov, closed 27 Nov) drew **1,687 scored entries / ~3,511 submissions** — if this 24 h round draws anything like that, a flat 2D entry is unlikely to crack the top 50, which is the real case for doing the 3D rebuild. The count needs a live-browser check of the board, or the MakeFun CLI/API, before deciding — do not assume it is still 0.

## 6. Top 3 risks

1. **Headless WebGL for screenshots.** The build session already hit a wall here: the managed Chromium refused to start (Hatch WebGL domain policy) and Chrome for Testing 158 had to be installed. Three.js needs a working WebGL context (SwiftShader) in that same headless Chrome. If WebGL is blocked there, no 3D screenshots can be taken and the rebuild is dead — **test this first (step 6's smoke test moved to step 1) before writing any scenery.**
2. **The visual fix loop.** Febri already rejected the 2D visuals twice in one evening (detail pass 1 + 2). A first-cut 3D scene can easily look worse than the polished 2D one (grey boxes, wrong scale, fog soup). Mitigation: the 08:00 WIB checkpoint + keeping the 2D version submittable at all times (rebuild on a branch, never break the 2D `game/` on main until 3D is proven).
3. **Mobile performance + transcript timing.** A Three.js scene that runs fine on desktop can stutter on febri's phone (his only device) — keep the poly count low and test the phone viewport early (step 8, not last). And the rebuild session's transcript must be captured and uploaded with the entry; a session that starts before the opening, or code pasted in from outside, fails `thinking_in_window` / `thinking_reproduces` and the entry is rejected ungraded — start a fresh session after opening and write the code in it.

## 7. What febri decides

- **GO** = start the rebuild now on a branch, checkpoint 08:00 WIB, submit 3D if it passes, else submit 2D. Cost: nothing (free entry, no spend) — only the night's work.
- **NO-GO** = submit the 2D version as-is before the deadline. It is complete and playable, but against a field that ran to thousands last round, top-50 is a long shot.
- Note for the decision: the judge compares **screenshots + a source outline**, pairwise, no ties. 3D screenshots are the single biggest lever on the first criterion (complete flight game: chase view over recognisable terrain, aircraft in frame, instruments lit, runway/ring ahead).
