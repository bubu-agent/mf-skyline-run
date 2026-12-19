# Skyline Run

A bush-plane flight game — a MakeFun entry for **best-flight-game** (pool $100, top 50 paid).

Fly the SR-7 bush plane in chase view over a procedural valley: patchwork fields, a winding river, pine forest and mountain ridges at golden hour. Thread the glowing target rings, mind your fuel, then bring her home onto the strip.

## How to fly

- **↑ / ↓** — pitch (climb / descend)
- **← / →** or **A / D** — bank and turn
- **W / S** — throttle up / down
- **Mouse** — hold and steer toward the cursor
- **P** — pause · **M** — mute · **R** — restart
- **1 / 2 / 3** — pick a mission on the title screen

## Missions

1. **Ring Run** — fly all 8 rings, then land on Pine Strip.
2. **Canyon Run** — stay low through the canyon: 10 gates, ceiling 120 m.
3. **Island Hop** — six rings, then land at Lake Strip.

Landing is scored: centreline, softness, fuel left and time all count. Run out of fuel and the engine quits — glide her in. Stall below 28 m/s and the nose drops; hit the valley floor and the flight is over.

## Play

Serve `game/` with any static server — for example `node serve.ts` — and open http://localhost:8080. No build step, no network requests, no assets: all art is drawn in code and all sound is synthesized with WebAudio.

## Files

- `game/` — the game: `index.html` plus 9 ES modules under `src/` (config, random, terrain, world, render, input, sound, shots, main), one job each.
- `main.ts` — the MakeFun entrypoint: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`.
- `screenshots/` — 4 real renders of the game, taken in a browser.
- `vendor/makefun-game.ts` — the kit's library, unchanged.

## License

MIT — see `LICENSE`.
