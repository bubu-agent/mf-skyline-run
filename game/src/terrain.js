// Procedural terrain: rolling hills, a winding river, patchwork fields, pine forest and
// mountain ridges — all from a seeded hash, so the same mission seed always builds the
// same valley. No images, no assets: every colour and silhouette is computed here.
import { PALETTE } from './config.js?v=final8';

/** Deterministic 2D value noise in [0, 1): smooth hills from a seeded integer hash. */
function hash2(ix, iz, seed) {
  let h = (ix * 374761393 + iz * 668265263 + seed * 974634211) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function noise2(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

/** The river's centreline x at distance z: two slow sines, so it winds across the valley. */
export function riverX(z) {
  return 180 * Math.sin(z * 0.0009) + 60 * Math.sin(z * 0.0021 + 1.7);
}

/** Distance from (x, z) to the river centreline, in metres. */
export function riverDistance(x, z) {
  return Math.abs(x - riverX(z));
}

/** The dirt road's centreline x at distance z: winds along the east side of the valley. */
export function roadX(z) {
  return 300 + 110 * Math.sin(z * 0.0011 + 2.3) + 40 * Math.sin(z * 0.0031 + 0.6);
}

/** Distance from (x, z) to the dirt road centreline, in metres. */
export function roadDistance(x, z) {
  return Math.abs(x - roadX(z));
}

export function createTerrain(mission) {
  const seed = mission.seed;
  const valleyHalf = mission.valleyHalf;
  const wallHeight = mission.wallHeight;

  /** Ground height above sea level at (x, z), in metres. */
  function heightAt(x, z) {
    // Rolling hills: two octaves of value noise, 0..~64 m.
    let h = 10 + 34 * noise2(x * 0.004, z * 0.004, seed) + 18 * noise2(x * 0.013 + 40, z * 0.013 + 7, seed + 5);
    // The river carves a shallow valley.
    const rd = riverDistance(x, z);
    if (rd < 90) h -= 7 * (1 - rd / 90);
    // A lake sits in a shallow bowl, below the surrounding fields.
    if (mission.lake) {
      const lx = (x - mission.lake.x) / mission.lake.rx;
      const lz = (z - mission.lake.z) / mission.lake.rz;
      if (lx * lx + lz * lz < 1) h = Math.min(h, 14);
      // The island in the lake rises back out of the water.
      if (mission.lake.island) {
        const ix = (x - mission.lake.island.x) / mission.lake.island.rx;
        const iz = (z - mission.lake.island.z) / mission.lake.island.rz;
        if (ix * ix + iz * iz < 1) h = Math.max(h, 21);
      }
    }
    // Canyon walls rise steeply outside the valley half-width.
    const ax = Math.abs(x);
    if (ax > valleyHalf) {
      const t = Math.min(1, (ax - valleyHalf) / 160);
      h += wallHeight * t * t * (0.7 + 0.6 * noise2(x * 0.01, z * 0.01, seed + 9));
    }
    // Distant mountain skirts far left and right, beyond the flyable valley.
    if (ax > 700) {
      const t = Math.min(1, (ax - 700) / 500);
      h += 260 * t * t * (0.6 + 0.8 * noise2(x * 0.002, z * 0.002, seed + 13));
    }
    return h;
  }

/** Which patchwork-field colour a ground cell (x, z) has. The cell grid is warped
   *  by slow noise, so field boundaries run diagonal and wavy — and the plots are
   *  small (55 m), so from gameplay altitude the ground reads as many little
   *  varied plots, never one big flat square. */
  function fieldColor(x, z) {
    const wx = x + 30 * noise2(x * 0.0016 + 11, z * 0.0016 + 3, seed + 41);
    const wz = z + 30 * noise2(x * 0.0016 + 5, z * 0.0016 + 9, seed + 43);
    const cell = Math.floor(wx / 55) + Math.floor(wz / 55) * 11;
    const pick = hash2(cell, 31, seed);
    if (pick < 0.24) return PALETTE.fieldA;
    if (pick < 0.48) return PALETTE.fieldB;
    if (pick < 0.64) return PALETTE.fieldC;
    if (pick < 0.8) return PALETTE.fieldD;
    return PALETTE.fieldE;
  }

  /** The ground colour at (x, z): river water, sandy bank, dirt road, or the field patch. */
  function groundColor(x, z) {
    const rd = riverDistance(x, z);
    if (rd < 13) return PALETTE.river;
    if (rd < 20) return PALETTE.riverBank;
    // Lake water with a sandy shore; the island in the middle is grass.
    if (mission.lake) {
      const lk = mission.lake;
      const lx = (x - lk.x) / lk.rx;
      const lz = (z - lk.z) / lk.rz;
      const d = lx * lx + lz * lz;
      if (d < 1) {
        if (lk.island) {
          const ix = (x - lk.island.x) / lk.island.rx;
          const iz = (z - lk.island.z) / lk.island.rz;
          if (ix * ix + iz * iz < 1) return PALETTE.fieldB;
        }
        return PALETTE.river;
      }
      if (d < 1.18) return PALETTE.riverBank;
    }
    // Canyon walls are bare rock with strata, not green fields.
    if (mission.wallHeight > 0 && Math.abs(x) > mission.valleyHalf + 30) {
      return hash2(Math.floor(x / 40), Math.floor(z / 40), seed + 61) > 0.5 ? PALETTE.rock : PALETTE.rockDark;
    }
    if (roadDistance(x, z) < 7) return PALETTE.road;
    return fieldColor(x, z);
  }

  /** Is there a pine at ground cell (cx, cz)? Returns a size 0..1.3, or 0 for none.
   *  Pines cluster in a forest patch on the west slope and in lines along the road
   *  and the river banks, so they read as trees and tree lines instead of lone dots. */
  function treeAt(cx, cz) {
    const wx = cx * 64;
    const wz = cz * 64;
    const r = hash2(cx, cz, seed + 21);
    // Pines on the lake island, so it reads as an island from the air.
    if (mission.lake && mission.lake.island) {
      const ix = (wx - mission.lake.island.x) / mission.lake.island.rx;
      const iz = (wz - mission.lake.island.z) / mission.lake.island.rz;
      if (ix * ix + iz * iz < 0.8 && r > 0.25) return 0.9 + 0.4 * hash2(cx, cz, seed + 22);
    }
    // Forest patch: dense pines on the west slope, z 900..1900.
    if (wx > -520 && wx < -180 && wz > 900 && wz < 1900) {
      if (r < 0.28) return 0;
      return 0.8 + 0.5 * hash2(cx, cz, seed + 22);
    }
    // Tree lines along the dirt road and the river banks.
    if (Math.abs(wx - roadX(wz)) < 28 || (riverDistance(wx, wz) > 24 && riverDistance(wx, wz) < 70)) {
      if (r < 0.45) return 0;
      return 0.6 + 0.5 * hash2(cx, cz, seed + 22);
    }
    // A diagonal hedgerow crossing the whole valley (not axis-aligned): a line
    // of pines along the band where (x + 0.45*z) wraps every 420 m, so from the
    // air the ground is cut by a diagonal tree line instead of just the grid.
    // The renderer skips trees on the strip, so the line never lands on it.
    const diag = (((wx + wz * 0.45) % 420) + 420) % 420;
    if (diag < 26) {
      if (r < 0.35) return 0;
      return 0.7 + 0.5 * hash2(cx, cz, seed + 22);
    }
    if (r < 0.62) return 0;
    return 0.5 + 0.5 * hash2(cx, cz, seed + 22);
  }

  /** A far mountain ridge silhouette: height in metres at screen fraction u (0..1).
   *  Sampled on a circle, so the silhouette is seamless where it wraps: u=0
   *  and u=1 give the same height. The old version sampled noise2 along a
   *  straight line, so h(0) != h(1) (up to 62 m apart on Island Hop) and the
   *  ridge had a vertical step that swept across the screen whenever the
   *  plane turned — a mountain that visibly breaks mid-turn. */
  function ridgeHeight(u, layer) {
    const s = seed + layer * 101;
    const a = u * Math.PI * 2;
    const cx = Math.cos(a);
    const cz = Math.sin(a);
    return (
      60 +
      90 * noise2(cx * 2.5 + layer * 3.1, cz * 2.5 + 2.7, s) +
      60 * noise2(cx * 5.5 + layer * 7.7, cz * 5.5 + 8.3, s + 3)
    );
  }

  /** Houses: a small village beside the departure strip and two farmsteads out in
   *  the fields. Each house is { x, z, w, h, wall, roof, barn }. Placement skips
   *  the strip (|x| < 44) and the river banks, so the village has a natural gap
   *  where the river winds through it. */
  const houses = [];
  function addHouse(x, z, w, h, wall, roof, barn = false) {
    if (Math.abs(x) < 44) return;
    if (riverDistance(x, z) < 34) return;
    // In the canyon, houses stay on the valley floor — the rows that would
    // climb the rock walls are skipped, so the settlement reads as a
    // strip-side village instead of houses floating on cliffs.
    if (mission.wallHeight > 0 && Math.abs(x) > mission.valleyHalf - 20) return;
    houses.push({ x, z, w, h, wall, roof, barn });
  }
  const villageWalls = [PALETTE.houseWallA, PALETTE.houseWallB, PALETTE.houseWallC, PALETTE.houseWallD];
  const villageRoofs = [PALETTE.roofRed, PALETTE.roofSlate, PALETTE.roofBrown];
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const hx = 90 + col * 62 + (hash2(col, row, seed + 51) - 0.5) * 24;
      const hz = 140 + row * 105 + (hash2(row, col, seed + 52) - 0.5) * 30;
      const pick = hash2(col * 3 + row, 7, seed + 53);
      addHouse(hx, hz, 12 + pick * 5, 8 + pick * 3, villageWalls[(col + row) % 4], villageRoofs[(col * 2 + row) % 3]);
    }
  }
  // Farmsteads out in the fields: a house and a barn each, spread along the
  // flight path so houses are visible from the air, not just by the strip.
  addHouse(-280, 1400, 14, 9, PALETTE.houseWallB, PALETTE.roofRed);
  addHouse(-252, 1426, 20, 8, PALETTE.barnRed, PALETTE.roofSlate, true);
  addHouse(320, 2600, 13, 9, PALETTE.houseWallA, PALETTE.roofBrown);
  addHouse(352, 2624, 18, 8, PALETTE.barnRed, PALETTE.roofRed, true);
  addHouse(280, 1800, 15, 10, PALETTE.houseWallC, PALETTE.roofRed);
  addHouse(308, 1826, 19, 8, PALETTE.barnRed, PALETTE.roofBrown, true);
  addHouse(-320, 1900, 14, 9, PALETTE.houseWallD, PALETTE.roofSlate);
  addHouse(-292, 1926, 18, 8, PALETTE.barnRed, PALETTE.roofRed, true);
  addHouse(-200, 3200, 15, 10, PALETTE.houseWallA, PALETTE.roofBrown);
  addHouse(240, 3400, 14, 9, PALETTE.houseWallB, PALETTE.roofRed);

  /** Clouds: fixed puffs in world space, drifting slowly with the wind. */
  const clouds = [];
  for (let i = 0; i < 26; i += 1) {
    clouds.push({
      x: (hash2(i, 1, seed + 31) - 0.5) * 3600,
      y: 260 + hash2(i, 2, seed + 32) * 220,
      z: hash2(i, 3, seed + 33) * 6000,
      size: 90 + hash2(i, 4, seed + 34) * 160,
    });
  }

  /** Landmarks that make the valley a place: a windmill by the village, a fire
   *  watchtower on the west slope, and — on Island Hop — a lighthouse on the
   *  lake shore. All sit clear of the strips, the river and the ring line. */
  const landmarks = [
    { x: 205, z: 520, kind: 'windmill', phase: 0 },
    { x: -195, z: 1500, kind: 'watchtower', phase: 1.3 },
  ];
  if (mission.lake && mission.lake.island) {
    landmarks.push({ x: mission.lake.x + mission.lake.rx + 60, z: mission.lake.z - 40, kind: 'lighthouse', phase: 2.1 });
  }

  /** Hot-air balloons drifting over the valley, clear of the ring line so they
   *  never hide a gate. They drift slowly with the wind (see render). */
  const balloons = [
    { x: -350, z: 1150, y: 290, color: 0, phase: 0 },
    { x: 620, z: 2650, y: 340, color: 1, phase: 2.4 },
    { x: -480, z: 3900, y: 270, color: 2, phase: 4.1 },
  ];

  /** Bird flocks near the flight corridor: small chevrons that bob and drift. */
  const birdFlocks = [
    { x: 90, z: 1050, y: 150, phase: 0 },
    { x: -140, z: 1950, y: 190, phase: 1.9 },
    { x: 160, z: 3200, y: 170, phase: 3.7 },
  ];

  return { heightAt, groundColor, fieldColor, treeAt, ridgeHeight, riverX, roadX, roadDistance, houses, clouds, landmarks, balloons, birdFlocks };
}
