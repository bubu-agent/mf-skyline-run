// Procedural terrain: rolling hills, a winding river, patchwork fields, pine forest and
// mountain ridges — all from a seeded hash, so the same mission seed always builds the
// same valley. No images, no assets: every colour and silhouette is computed here.
import { PALETTE } from './config.js';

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

  /** Which patchwork-field colour a ground cell (x, z) has. */
  function fieldColor(x, z) {
    const cell = Math.floor(x / 130) + Math.floor(z / 130) * 7;
    const pick = hash2(cell, 31, seed);
    if (pick < 0.24) return PALETTE.fieldA;
    if (pick < 0.48) return PALETTE.fieldB;
    if (pick < 0.64) return PALETTE.fieldC;
    if (pick < 0.8) return PALETTE.fieldD;
    return PALETTE.fieldE;
  }

  /** The ground colour at (x, z): river water, sandy bank, or the field patch. */
  function groundColor(x, z) {
    const rd = riverDistance(x, z);
    if (rd < 13) return PALETTE.river;
    if (rd < 20) return PALETTE.riverBank;
    return fieldColor(x, z);
  }

  /** Is there a pine at ground cell (cx, cz)? Returns a size 0..1, or 0 for none. */
  function treeAt(cx, cz) {
    const r = hash2(cx, cz, seed + 21);
    if (r < 0.62) return 0;
    return 0.5 + 0.5 * hash2(cx, cz, seed + 22);
  }

  /** A far mountain ridge silhouette: height in metres at screen fraction u (0..1). */
  function ridgeHeight(u, layer) {
    const s = seed + layer * 101;
    return (
      60 +
      90 * noise2(u * 5 + layer * 3.1, 2.7, s) +
      60 * noise2(u * 11 + layer * 7.7, 8.3, s + 3)
    );
  }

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

  return { heightAt, groundColor, fieldColor, treeAt, ridgeHeight, riverX, clouds };
}
