// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred. The world is drawn in a chase
// view from behind the plane: the chase camera is LOCKED — it never rolls with
// the bank and its yaw eases toward the plane's heading — so the horizon stays
// dead level and the world sits still while the plane does all the banking,
// and the ground is projected quad by quad from the terrain's own height
// function. The HUD and panels are drawn unrotated on top.
import { FIELD, FOCAL, FONT, PALETTE, RING, RUNWAY, VIEW_DISTANCE } from './config.js?v=final8';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const CX = FIELD.width / 2;
const DEG = Math.PI / 180;

/** The low western sun: azimuth 250°, elevation ~22°. Light comes from the
 *  west-south-west, so shadows fall east-north-east, offset by tan(22°) ≈ 0.40
 *  of the caster's height. Every shadow and sun-shading pass below uses these. */
const SUN_AZ = 250 * DEG;
const SUN_ELEV = 22 * DEG;
/** Unit light vector: from the ground toward the sun. */
const LIGHT = {
  x: Math.sin(SUN_AZ) * Math.cos(SUN_ELEV),
  y: Math.sin(SUN_ELEV),
  z: Math.cos(SUN_AZ) * Math.cos(SUN_ELEV),
};
/** Horizontal direction shadows fall in (opposite the sun's azimuth). */
const SHADOW_DIR = { x: -Math.sin(SUN_AZ), z: -Math.cos(SUN_AZ) };
/** Shadow length per metre of caster height. */
const SHADOW_K = Math.tan(SUN_ELEV);

const GROUND_SLICES = 34;
const GROUND_HALF = 900;
/** Ground column edges, dense near the centreline so the 32 m strip reads — and
 *  dense enough in the mid-range that no single ground quad is a giant flat
 *  sheet: the near ground is many small quads, each with its own colour. */
const GROUND_EDGES = [-900, -450, -320, -220, -160, -110, -80, -56, -38, -28, -14, 0, 14, 28, 38, 56, 80, 110, 160, 220, 320, 450, 900];
const TREE_RANGE = 1000;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

/** Mix a hex colour toward white by t (0..1) for distance haze. */
function haze(hex, t) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) + (255 - ((n >> 16) & 255)) * t);
  const g = Math.round(((n >> 8) & 255) + (255 - ((n >> 8) & 255)) * t);
  const b = Math.round((n & 255) + (255 - (n & 255)) * t);
  return `rgb(${r},${g},${b})`;
}

/** Mix a hex colour toward black by f (0..1) for shaded slopes and edges. */
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * (1 - f));
  const g = Math.round(((n >> 8) & 255) * (1 - f));
  const b = Math.round((n & 255) * (1 - f));
  return `rgb(${r},${g},${b})`;
}

/** Mix a hex colour toward black (f < 0) or white (f > 0) by |f|, returning
 *  HEX — unlike haze()/shade(), which return rgb() strings and must never be
 *  fed back into each other (rgb() into haze() parses as NaN and the canvas
 *  silently keeps a stale fillStyle, which once painted the whole ground black). */
function mixHex(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (v) => {
    const x = f >= 0 ? v + (255 - v) * f : v * (1 + f);
    return Math.max(0, Math.min(255, Math.round(x)));
  };
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/** Deterministic 0..1 hash of a world cell, for texture that never flickers. */
function hash01(x, z) {
  let h = (Math.floor(x) * 374761393 + Math.floor(z) * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();
  const spdLabel = cachedLabel('');
  const altLabel = cachedLabel('');
  const scoreLabel = cachedLabel('');

  // Locked chase camera: the world never rolls with the plane — the horizon
  // stays dead level and the plane does all the banking (her sprite rolls
  // 1.0x). The earlier 0.25x cut still leaned the horizon ~15 deg on a hard
  // bank, and febri reads any horizon lean as a bug ("dunia nya gabisa
  // diem"). The camera yaw is smoothed too: camHeading eases toward the
  // plane's heading instead of snapping with it, so the world drifts gently
  // when he steers and settles after he lets go of the stick, instead of
  // jerking with every stick wiggle. The horizon line eases toward its
  // target as well, so pitch and low-altitude lift move it smoothly instead
  // of bobbing it. One shared eased horizon value for the world, the plane
  // and the HUD marker, set once per frame by draw() so every caller in the
  // same frame agrees.
  let camBank = 0;
  let lastCamTime = 0;
  let camHeading = null;
  let easedHorizonY = null;

  function angleDiff(a, b) {
    let d = a - b;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function headingDegOf(h) {
    return ((h / DEG) % 360 + 360) % 360;
  }

  /** Raw horizon-line target for a frame. Low over the ground (takeoff /
   *  landing) the chase view fills with the near-ground wall, so the horizon
   *  lifts a little and the strip and the sky stay in frame instead of a
   *  slab of dirt. */
  function horizonYTarget(state) {
    const plane = state.plane;
    const base = FIELD.height * 0.44 - plane.pitch * 5.5;
    const ground = state.groundHeight(plane.x, plane.z);
    const heightAbove = Math.max(0, plane.alt - ground);
    const lift = clamp((50 - heightAbove) / 50, 0, 1) * FIELD.height * 0.08;
    return base + lift;
  }

  /** Horizon line for a frame: the eased value draw() set for this frame, or
   *  the raw target before the first frame is drawn. */
  function horizonYFor(state) {
    return easedHorizonY === null ? horizonYTarget(state) : easedHorizonY;
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    // Portrait phones: grow the logical field taller so the world fills the
    // screen instead of letterboxing into a thin strip with black bars above
    // and below. Width stays 1280, so the HUD and the chase view keep their
    // layout; on a 16:9 window this is exactly 720, unchanged.
    const cssW = Math.max(1, window.innerWidth);
    const cssH = Math.max(1, window.innerHeight);
    FIELD.height = Math.max(720, Math.round((1280 * cssH) / cssW));
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
    lastResizeW = cssW;
    lastResizeH = cssH;
  }

  function text(value, x, y, size, color, align, baseline) {
    if (!fonts.has(size)) fonts.set(size, `bold ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.textBaseline = baseline ?? 'alphabetic';
    context.fillText(value, x, y);
  }

  function plainText(value, x, y, size, color, align, baseline) {
    if (!fonts.has(`p${size}`)) fonts.set(`p${size}`, `${size}px ${FONT}`);
    context.font = fonts.get(`p${size}`);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.textBaseline = baseline ?? 'alphabetic';
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  /** A soft radial-gradient disc: bright core fading to transparent at the rim. */
  function softDisc(cx, cy, r, inner, outer) {
    const g = context.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    context.fillStyle = g;
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.fill();
  }

  /** A sun-cast ground shadow for a billboard (tree, house, landmark): an
   *  elongated ellipse from the base point toward the shadow tip — height *
   *  tan(sun elevation) to the east — instead of a blob straight underneath.
   *  Falls back to a small blob when the tip projects behind the camera. */
  function castShadow(proj, wx, wy, wz, height, width) {
    const base = proj.point(wx, wy, wz);
    if (!base) return;
    const tip = proj.point(wx + height * SHADOW_K * SHADOW_DIR.x, wy, wz + height * SHADOW_K * SHADOW_DIR.z);
    if (!tip) {
      context.fillStyle = 'rgba(10, 20, 10, 0.25)';
      context.beginPath();
      context.ellipse(base.x, base.y, width * 0.7, Math.max(1.5, width * 0.12), 0, 0, Math.PI * 2);
      context.fill();
      return;
    }
    const mx = (base.x + tip.x) / 2;
    const my = (base.y + tip.y) / 2;
    const ang = Math.atan2(tip.y - base.y, tip.x - base.x);
    const len = Math.hypot(tip.x - base.x, tip.y - base.y) / 2 + width * 0.45;
    context.save();
    context.translate(mx, my);
    context.rotate(ang);
    context.fillStyle = 'rgba(10, 20, 10, 0.28)';
    context.beginPath();
    context.ellipse(0, 0, Math.max(2, len), Math.max(1.5, width * 0.14), 0, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function glassPanel(x, y, w, h) {    context.fillStyle = PALETTE.hudGlass;
    roundRect(x, y, w, h, 10);
    context.fill();
    context.strokeStyle = PALETTE.hudFrame;
    context.lineWidth = 1.5;
    context.stroke();
    // Faint top highlight so the glass reads as a lit panel edge.
    context.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(x + 10, y + 1);
    context.lineTo(x + w - 10, y + 1);
    context.stroke();
  }

  /** Project a world point into the rotated chase view. Returns null behind the camera. */
  function makeProjector(state, horizonY) {
    const plane = state.plane;
    const camX = plane.x;
    const camAlt = plane.alt + 7;
    const camZ = plane.z - 16;
    // The world turns with the smoothed camera heading, not the plane's raw
    // heading — so steering drifts the world gently instead of jerking it.
    const h = camHeading === null ? plane.heading : camHeading;
    const sinH = Math.sin(h);
    const cosH = Math.cos(h);
    return {
      camX, camAlt, camZ, h, sinH, cosH,
      /** World (x, y, z) -> screen, or null when behind the camera. */
      point(wx, wy, wz) {
        const dx = wx - camX;
        const dz = wz - camZ;
        const f = dx * sinH + dz * cosH;
        if (f < 8) return null;
        const r = dx * cosH - dz * sinH;
        const s = FOCAL / f;
        return { x: CX + r * s, y: horizonY + (camAlt - wy) * s, s, f };
      },
      /** Like point(), but a corner behind the near plane is clamped to
          minF instead of vanishing — a road/runway quad straddling the
          camera keeps its visible part instead of dropping the whole 34 m
          segment. The corner is flagged `behind`, so callers can still drop
          a quad that is entirely behind the camera (its clamped polygon
          would otherwise smear across the screen). Screen coords are clamped
          to a wide margin so a far-behind corner never feeds giant
          coordinates to the canvas. The ground mesh passes minF 2.5: on a
          tall portrait field the ground closer than 8 m fills the bottom
          third of the screen, and with the default clamp it stayed the sky
          gradient's tan bottom stop — the huge flat tan band in febri's
          takeoff video. */
      pointNear(wx, wy, wz, minF = 8) {
        const dx = wx - camX;
        const dz = wz - camZ;
        const f0 = dx * sinH + dz * cosH;
        const r = dx * cosH - dz * sinH;
        const f = f0 < minF ? minF : f0;
        const s = FOCAL / f;
        return {
          x: clamp(CX + r * s, -12000, FIELD.width + 12000),
          y: clamp(horizonY + (camAlt - wy) * s, -12000, FIELD.height + 12000),
          s, f, behind: f0 < minF,
        };
      },
      /** Relative (right r, forward f) -> world (x, z). */
      world(r, f) {
        return {
          x: camX + r * cosH + f * sinH,
          z: camZ - r * sinH + f * cosH,
        };
      },
    };
  }

  function drawSky(state, horizonY) {
    // The gradient is anchored to the horizon (not to the bottom of the field),
    // so the warm band hugs the horizon on any screen shape, portrait included.
    // On a tall portrait field the dark zenith band would swallow the sky, so
    // the deep top is capped to ~260 px and the mid-blue takes over sooner.
    const skySpan = horizonY + 60;
    const topStop = Math.min(0.45, 260 / Math.max(1, skySpan));
    const grad = context.createLinearGradient(0, 0, 0, skySpan);
    grad.addColorStop(0, PALETTE.skyDeep);
    grad.addColorStop(topStop, PALETTE.skyTop);
    grad.addColorStop(0.8, PALETTE.skyMid);
    grad.addColorStop(0.93, PALETTE.skyLow);
    grad.addColorStop(1, PALETTE.horizonGlow);
    context.fillStyle = grad;
    // Wide margins: the world layer rotates with the bank, and a tight rect
    // leaves the viewport corners bare (dark triangles on a banked phone).
    context.fillRect(-600, -600, FIELD.width + 1200, FIELD.height + 1200);
    // Warm haze hugging the horizon, so the sky melts into the valley.
    const hazeBand = context.createLinearGradient(0, horizonY - 70, 0, horizonY + 46);
    hazeBand.addColorStop(0, 'rgba(255, 217, 160, 0)');
    hazeBand.addColorStop(0.55, 'rgba(255, 217, 160, 0.20)');
    hazeBand.addColorStop(1, 'rgba(255, 217, 160, 0)');
    context.fillStyle = hazeBand;
    context.fillRect(-600, horizonY - 70, FIELD.width + 1200, 116);
    // The sun sits low in the west; its screen spot drifts with the camera heading.
    const headingDeg = headingDegOf(camHeading === null ? state.plane.heading : camHeading);
    // High thin cirrus, drifting slowly with the heading — a second sky layer
    // so the sky has parallax instead of one flat gradient.
    for (let i = 0; i < 3; i += 1) {
      const cy = horizonY - 200 - i * 55;
      if (cy < 8) continue;
      const span = FIELD.width + 500;
      const cx = (((headingDeg * 6 + i * 521) % span) + span) % span - 250;
      const streak = context.createLinearGradient(cx - 150, 0, cx + 150, 0);
      streak.addColorStop(0, 'rgba(255, 255, 255, 0)');
      streak.addColorStop(0.5, `rgba(255, 255, 255, ${0.10 - i * 0.02})`);
      streak.addColorStop(1, 'rgba(255, 255, 255, 0)');
      context.fillStyle = streak;
      context.fillRect(cx - 150, cy, 300, 7 - i * 2);
    }
    let azDiff = 250 - headingDeg;
    while (azDiff > 180) azDiff -= 360;
    while (azDiff < -180) azDiff += 360;
    const sunX = CX + azDiff * 7.5;
    const sunY = horizonY - 150;
    if (sunX > -320 && sunX < FIELD.width + 320) {
      // Wide outer halo, then the hot core glow, then the disc with a bright rim.
      const halo = context.createRadialGradient(sunX, sunY, 4, sunX, sunY, 320);
      halo.addColorStop(0, 'rgba(255, 214, 140, 0.30)');
      halo.addColorStop(1, 'rgba(255, 214, 140, 0)');
      context.fillStyle = halo;
      context.fillRect(sunX - 320, sunY - 320, 640, 640);
      const glow = context.createRadialGradient(sunX, sunY, 4, sunX, sunY, 150);
      glow.addColorStop(0, PALETTE.sunGlow);
      glow.addColorStop(1, 'rgba(255, 214, 140, 0)');
      context.fillStyle = glow;
      context.fillRect(sunX - 150, sunY - 150, 300, 300);
      context.fillStyle = PALETTE.sun;
      context.beginPath();
      context.arc(sunX, sunY, 30, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(sunX, sunY, 32, 0, Math.PI * 2);
      context.stroke();
    }
  }

  function drawRidges(state, horizonY) {
    const headingDeg = headingDegOf(camHeading === null ? state.plane.heading : camHeading);
    for (let layer = 0; layer < 2; layer += 1) {
      const far = layer === 0;
      const color = far ? PALETTE.mountainFar : PALETTE.mountainNear;
      const base = far ? 92 : 52;
      const shift = (headingDeg / 360) * FIELD.width * (far ? 0.35 : 0.7);
      const pts = [];
      let maxH = 0;
      for (let x = -40; x <= FIELD.width + 40; x += 16) {
        const u = (((x + shift) % FIELD.width) + FIELD.width) % FIELD.width / FIELD.width;
        const h = state.terrain.ridgeHeight(u, layer) * (far ? 1 : 0.62);
        if (h > maxH) maxH = h;
        pts.push({ x, y: horizonY + 2 - base - h * 0.5 });
      }
      // Sunlit slope shading: the ridge face fades from a lit crest to a dark foot.
      // The crest stays clearly visible (haze 0.30–0.38) so the snow caps sit on
      // a mountain instead of floating in the sky as thin white streaks.
      const top = horizonY + 2 - base - maxH * 0.5;
      const grad = context.createLinearGradient(0, top, 0, horizonY + 2);
      grad.addColorStop(0, haze(color, far ? 0.38 : 0.30));
      grad.addColorStop(1, shade(color, 0.35));
      context.fillStyle = grad;
      context.beginPath();
      context.moveTo(-40, horizonY + 2);
      for (const p of pts) context.lineTo(p.x, p.y);
      context.lineTo(FIELD.width + 40, horizonY + 2);
      context.closePath();
      context.fill();
      // Snow caps on the very highest peaks only, hugging the crest line.
      const snowLine = maxH * 0.5 * 0.93;
      context.fillStyle = PALETTE.snow;
      context.beginPath();
      let inSnow = false;
      for (const p of pts) {
        const crest = horizonY + 2 - base - snowLine;
        if (p.y < crest + 6) {
          if (!inSnow) {
            context.moveTo(p.x, crest + 8);
            context.lineTo(p.x, p.y);
            inSnow = true;
          } else {
            context.lineTo(p.x, p.y);
          }
        } else if (inSnow) {
          context.lineTo(p.x, crest + 8);
          context.closePath();
          inSnow = false;
        }
      }
    if (inSnow) {
        context.lineTo(FIELD.width + 40, horizonY + 2 - base - snowLine + 8);
        context.closePath();
      }
      context.fill();
    }
  }

  function stripColor(wx, wz, state) {
    if (Math.abs(wx) <= RUNWAY.halfWidth) {
      if ((wz >= 0 && wz <= RUNWAY.length) || (wz >= state.runwayZ && wz <= state.runwayZ + RUNWAY.length)) {
        // 2 m centreline, not 3.2 m: the wide stripe was a giant white slab
        // filling the runway whenever the camera was right over a dash.
        if (Math.abs(wx) <= 1.0 && Math.floor(wz / 34) % 2 === 0) return PALETTE.runwayMark;
        return PALETTE.runway;
      }
    }
    return null;
  }

  function drawGround(state, proj, horizonY, time) {
    const groundHeight = state.groundHeight;
    const slices = [];
    for (let i = 0; i < GROUND_SLICES; i += 1) {
      const t = i / (GROUND_SLICES - 1);
      // First slice at 2.5 m, not 10 m: on a tall portrait field the ground
      // closer than 10 m fills the bottom third of the screen at takeoff,
      // and the old 10 m start left it as the sky gradient's tan bottom
      // stop — the huge flat tan band in febri's video.
      slices.push(2.5 + (VIEW_DISTANCE - 2.5) * t * t);
    }
    for (let s = slices.length - 1; s >= 0; s -= 1) {
      const f0 = slices[s];
      const f1 = s + 1 < slices.length ? slices[s + 1] : f0 * 1.12;
      for (let c = 0; c < GROUND_EDGES.length - 1; c += 1) {
        const r0 = GROUND_EDGES[c];
        const r1 = GROUND_EDGES[c + 1];
        const mid = proj.world((r0 + r1) / 2, (f0 + f1) / 2);
        const corners = [];
        const ghs = [];
        // Near-plane clipping, not whole-quad drops: a corner closer than
        // 2.5 m is clamped to 2.5 m, so the nearest ground rows stretch to
        // the bottom edge of the screen instead of ending at ~71% of a tall
        // portrait field. Only a quad whose corners are ALL behind the
        // camera is skipped.
        let anyFront = false;
        for (const [r, f] of [[r0, f0], [r1, f0], [r1, f1], [r0, f1]]) {
          const w = proj.world(r, f);
          const g = groundHeight(w.x, w.z);
          const p = proj.pointNear(w.x, g, w.z, 2.5);
          if (!p.behind) anyFront = true;
          corners.push(p);
          ghs.push(g);
        }
        if (!anyFront) continue;
        const strip = stripColor(mid.x, mid.z, state);
        const base = strip ?? state.terrain.groundColor(mid.x, mid.z);
        // Per-quad tint: neighbouring quads never share one flat colour, even
        // inside a single field — the ground reads as mottled plots, not sheets.
        // 12 m hash at +/-18%: at the old 40 m / +/-11% the near quads (14-28 m
        // wide) all tinted alike, so a whole field read as one flat square.
        const tint = strip ? 0 : (hash01(mid.x / 12, mid.z / 12) - 0.5) * 0.36;
        const colour = mixHex(base, tint);
        const fade = clamp((f0 - 200) / (VIEW_DISTANCE - 200), 0, 0.62);
        const quad = new Path2D();
        quad.moveTo(corners[0].x, corners[0].y);
        for (let k = 1; k < 4; k += 1) quad.lineTo(corners[k].x, corners[k].y);
        quad.closePath();
        context.fillStyle = haze(colour, fade);
        context.fill(quad);
        if (!strip && f0 < 1600) {
          const isRiver = Math.abs(mid.x - state.terrain.riverX(mid.z)) < 20;
          // Lake water at this quad's midpoint (the island is grass, not water).
          const lake = state.mission.lake;
          let inLake = false;
          if (lake) {
            const lx = (mid.x - lake.x) / lake.rx;
            const lz = (mid.z - lake.z) / lake.rz;
            inLake = lx * lx + lz * lz < 1;
            if (inLake && lake.island) {
              const ix = (mid.x - lake.island.x) / lake.island.rx;
              const iz = (mid.z - lake.island.z) / lake.island.rz;
              if (ix * ix + iz * iz < 1) inLake = false;
            }
          }
          // Directional sun shading: the ground's surface normal (from the four
          // corner heights already computed) against the low western sun — slopes
          // facing the sun catch warm light, slopes facing away fall into cool
          // shade. This is what makes hills and canyon walls read as 3D instead
          // of flat coloured slabs; it replaces the old camera-slope tint.
          const dhdr = (ghs[1] - ghs[0]) / Math.max(1, r1 - r0);
          const dhdf = (ghs[3] - ghs[0]) / Math.max(1, f1 - f0);
          const gx = dhdr * proj.cosH + dhdf * proj.sinH;
          const gz = -dhdr * proj.sinH + dhdf * proj.cosH;
          const nLen = Math.hypot(gx, 1, gz);
          const diffuse = (-gx * LIGHT.x + LIGHT.y - gz * LIGHT.z) / nLen;
          const d = diffuse - LIGHT.y;
          if (d > 0.02) {
            context.fillStyle = `rgba(255, 238, 196, ${Math.min(0.16, d * 0.9)})`;
            context.fill(quad);
          } else if (d < -0.02) {
            context.fillStyle = `rgba(16, 24, 48, ${Math.min(0.22, -d * 1.1)})`;
            context.fill(quad);
          }
          if (isRiver) {
            // Sun glint running down the water, shimmering as it slides.
            const glint = 0.10 + 0.07 * Math.sin(time * 1.6 + mid.z * 0.012);
            context.strokeStyle = `rgba(255, 255, 255, ${glint})`;
            context.lineWidth = Math.max(2, (corners[3].y - corners[0].y) * 0.12);
            context.beginPath();
            context.moveTo(corners[0].x, corners[0].y);
            context.lineTo(corners[2].x, corners[2].y);
            context.stroke();
            context.strokeStyle = `rgba(255, 255, 255, ${glint * 0.55})`;
            context.beginPath();
            context.moveTo(corners[3].x, corners[3].y);
            context.lineTo(corners[1].x, corners[1].y);
            context.stroke();
          } else if (inLake) {
            // Lake shimmer: a bright band sliding across the water with time,
            // and no crop furrows — water is not a field.
            const shimmer = 0.07 + 0.05 * Math.sin(time * 2 + mid.x * 0.05 + mid.z * 0.02);
            context.strokeStyle = `rgba(255, 255, 255, ${shimmer})`;
            context.lineWidth = Math.max(2, (corners[3].y - corners[0].y) * 0.08);
            const t = 0.5 + 0.3 * Math.sin(time * 0.7 + mid.z * 0.01);
            context.beginPath();
            context.moveTo(corners[0].x + (corners[1].x - corners[0].x) * t, corners[0].y + (corners[1].y - corners[0].y) * t);
            context.lineTo(corners[3].x + (corners[2].x - corners[3].x) * t, corners[3].y + (corners[2].y - corners[3].y) * t);
            context.stroke();
          } else {
            // Quad screen area (parallelogram cross product, FIELD px): the
            // near quads are enormous on a phone, so this gates the
            // micro-plot overlay and sizes the speckles below.
            const area = Math.abs(
              (corners[1].x - corners[0].x) * (corners[3].y - corners[0].y) -
                (corners[3].x - corners[0].x) * (corners[1].y - corners[0].y),
            );
            // Micro-plots: a big near quad is one flat field colour on screen
            // — the "giant square" in febri's banking video. Split it 2x2
            // into sub-plots tinted from a 12 m hash, so the near ground
            // reads as patchwork instead of a sheet. Same field colour
            // family, just varied brightness — the plots stay one field,
            // not a checkerboard of different crops.
            if (f0 < 200 && area > 20000) {
              let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
              for (const c of corners) {
                if (c.x < minX) minX = c.x;
                if (c.x > maxX) maxX = c.x;
                if (c.y < minY) minY = c.y;
                if (c.y > maxY) maxY = c.y;
              }
              if (maxY > 0 && minY < FIELD.height && maxX > 0 && minX < FIELD.width) {
                context.save();
                context.clip(quad);
                const lerp = (a, b, t) => a + (b - a) * t;
                // Bilinear interpolation of the parent's projected corners:
                // u runs along r (c0->c1), v runs along f (c0->c3).
                const bp = (u, v) => ({
                  x: lerp(lerp(corners[0].x, corners[1].x, u), lerp(corners[3].x, corners[2].x, u), v),
                  y: lerp(lerp(corners[0].y, corners[1].y, u), lerp(corners[3].y, corners[2].y, u), v),
                });
                for (let a = 0; a < 2; a += 1) {
                  for (let b = 0; b < 2; b += 1) {
                    const u0 = a / 2, u1 = (a + 1) / 2, v0 = b / 2, v1 = (b + 1) / 2;
                    const sw = proj.world(r0 + (r1 - r0) * (u0 + u1) / 2, f0 + (f1 - f0) * (v0 + v1) / 2);
                    const st = (hash01(sw.x / 12, sw.z / 12) - 0.5) * 0.36;
                    context.fillStyle = haze(mixHex(base, st), fade);
                    const p00 = bp(u0, v0), p10 = bp(u1, v0), p11 = bp(u1, v1), p01 = bp(u0, v1);
                    context.beginPath();
                    context.moveTo(p00.x, p00.y);
                    context.lineTo(p10.x, p10.y);
                    context.lineTo(p11.x, p11.y);
                    context.lineTo(p01.x, p01.y);
                    context.closePath();
                    context.fill();
                  }
                }
                context.restore();
              }
            }
            // Crop furrows across the field, clipped to the quad. The row
            // direction varies per field (hash of the cell), so neighbouring
            // fields read as different crops instead of one striped sheet.
            // Five strong rows: at gameplay altitude the furrows have to read,
            // not whisper — the old four faint lines vanished at distance.
            if (f0 < 900) {
              context.save();
              context.clip(quad);
              context.strokeStyle = 'rgba(0, 0, 0, 0.13)';
              // Thicker on big on-screen quads: a 2 px FIELD line is
              // sub-pixel on a phone (the FIELD is drawn at ~0.3x), so the
              // furrows vanished exactly where they were needed most.
              const quadH = Math.max(Math.abs(corners[3].y - corners[0].y), Math.abs(corners[2].y - corners[1].y));
              context.lineWidth = clamp(quadH / 40, 2, 5);
              const alongZ = hash01(mid.x / 55, mid.z / 55) > 0.5;
              for (const t of [0.14, 0.32, 0.5, 0.68, 0.86]) {
                context.beginPath();
                if (alongZ) {
                  const lx = corners[0].x + (corners[3].x - corners[0].x) * t;
                  const ly = corners[0].y + (corners[3].y - corners[0].y) * t;
                  const rx = corners[1].x + (corners[2].x - corners[1].x) * t;
                  const ry = corners[1].y + (corners[2].y - corners[1].y) * t;
                  context.moveTo(lx, ly);
                  context.lineTo(rx, ry);
                } else {
                  const tx = corners[0].x + (corners[1].x - corners[0].x) * t;
                  const ty = corners[0].y + (corners[1].y - corners[0].y) * t;
                  const bx = corners[3].x + (corners[2].x - corners[3].x) * t;
                  const by = corners[3].y + (corners[2].y - corners[3].y) * t;
                  context.moveTo(tx, ty);
                  context.lineTo(bx, by);
                }
                context.stroke();
              }
              context.restore();
            }
            // Hedgerow where this field meets a different-coloured neighbour.
            const here = state.terrain.fieldColor(mid.x, mid.z);
            context.strokeStyle = 'rgba(22, 44, 22, 0.38)';
            context.lineWidth = 2;
            if (state.terrain.fieldColor(mid.x - 55, mid.z) !== here) {
              context.beginPath();
              context.moveTo(corners[0].x, corners[0].y);
              context.lineTo(corners[3].x, corners[3].y);
              context.stroke();
            }
            if (state.terrain.fieldColor(mid.x + 55, mid.z) !== here) {
              context.beginPath();
              context.moveTo(corners[1].x, corners[1].y);
              context.lineTo(corners[2].x, corners[2].y);
              context.stroke();
            }
            // Mottling: speckles so no near quad is one flat colour. Only the
            // big on-screen quads get them, so the cost stays bounded — the
            // giant flat green in febri's video was exactly these quads.
            // Count and size grow with the quad: 6 fixed dots on a quad
            // filling a third of a phone screen are invisible.
            if (f0 < 700) {
              if (area > 9000) {
                const count = clamp(Math.round(area / 8000), 6, 28);
                const radius = Math.min(12, Math.max(2, Math.sqrt(area) / 28));
                context.save();
                context.clip(quad);
                for (let k = 0; k < count; k += 1) {
                  const u = hash01(mid.x / 40 + k * 7, mid.z / 40);
                  const v = hash01(mid.x / 40, mid.z / 40 + k * 7);
                  const sx = corners[0].x + (corners[1].x - corners[0].x) * u + (corners[3].x - corners[0].x) * v;
                  const sy = corners[0].y + (corners[1].y - corners[0].y) * u + (corners[3].y - corners[0].y) * v;
                  context.fillStyle = hash01(mid.x / 40 + k, mid.z / 40 + k * 3) > 0.5
                    ? 'rgba(0, 0, 0, 0.10)'
                    : 'rgba(255, 255, 255, 0.07)';
                  context.beginPath();
                  context.arc(sx, sy, radius * (0.6 + hash01(mid.x / 40 + k * 11, mid.z / 40) * 0.8), 0, Math.PI * 2);
                  context.fill();
                }
                context.restore();
              }
            }
          }
        }
      }
      // Pines on the near ground: one per hash cell, as tall billboards with a
      // ground shadow — big enough to read as trees, not tiny triangles.
      if (f0 < TREE_RANGE) {
        const step = 64;
        // Same half-width as the ground mesh: the old ±500 m range stopped
        // the trees at a vertical line short of the screen edges at far
        // distance, and cut the west forest patch off entirely whenever the
        // plane flew east of it — trees popped in and out as the plane
        // moved and turned.
        for (let wx = Math.floor((proj.camX - GROUND_HALF) / step) * step; wx < proj.camX + GROUND_HALF; wx += step) {
          // The drawn position first, then the tree lookup at that cell — the
          // old code sampled the hash cell at (wx, camZ + f0), which is only
          // the drawn cell while heading north; on a turn the trees jumped to
          // the wrong cells and popped in and out.
          const w = proj.world(wx - proj.camX, f0);
          const size = state.terrain.treeAt(Math.floor(w.x / step), Math.floor(w.z / step));
          if (!size) continue;
          const g = groundHeight(w.x, w.z);
          if (stripColor(w.x, w.z, state)) continue;
          const p = proj.point(w.x, g, w.z);
          if (!p) continue;
          const hgt = 20 * size * p.s;
          if (hgt < 2 || hgt > 260) continue;
          const wd = hgt * 0.62;
          // Ground shadow cast east by the low sun, elongated toward the tip.
          castShadow(proj, w.x, g, w.z, 20 * size, wd);
          // Trunk, then three stacked canopy tiers: dark base, mid green, lit tip.
          context.fillStyle = '#4a3626';
          context.fillRect(p.x - wd * 0.07, p.y - hgt * 0.28, wd * 0.14, hgt * 0.28);
          const tiers = [
            { top: 0.62, base: 0.18, w: 1, color: PALETTE.tree },
            { top: 0.85, base: 0.42, w: 0.72, color: PALETTE.treeTop },
            { top: 1, base: 0.68, w: 0.45, color: PALETTE.pineLight },
          ];
          for (const tier of tiers) {
            context.fillStyle = tier.color;
            context.beginPath();
            context.moveTo(p.x, p.y - hgt * tier.top);
            context.lineTo(p.x - (wd * tier.w) / 2, p.y - hgt * tier.base);
            context.lineTo(p.x + (wd * tier.w) / 2, p.y - hgt * tier.base);
            context.closePath();
            context.fill();
          }
        }
      }
      // Houses in this slice: walls, pitched roof, chimney, door and windows —
      // drawn as billboards big enough to read as houses, not coloured dots.
      // Slice membership is by forward distance from the camera, not world-z
      // (the old world-z test put houses in the wrong slice — or no slice —
      // whenever the plane turned away from north, so they vanished mid-turn).
      // The range runs to 2400 m so houses fade out by size (~5 px) instead
      // of popping out at a 1600 m wall mid-turn.
      if (f0 < 2400) {
        for (const house of state.terrain.houses) {
          const hf = (house.x - proj.camX) * proj.sinH + (house.z - proj.camZ) * proj.cosH;
          if (hf < f0 || hf >= f1) continue;
          const g = groundHeight(house.x, house.z);
          const p = proj.point(house.x, g, house.z);
          if (!p) continue;
          const w = house.w * p.s;
          const ht = house.h * p.s;
          if (w < 5 || ht < 4) continue;
          // Ground shadow cast east by the low sun, elongated toward the tip.
          castShadow(proj, house.x, g, house.z, house.h, w);
          const wallH = ht * 0.55;
          // Walls, sunlit left half and shaded right half.
          context.fillStyle = house.wall;
          context.fillRect(p.x - w / 2, p.y - wallH, w, wallH);
          context.fillStyle = 'rgba(20, 16, 10, 0.16)';
          context.fillRect(p.x, p.y - wallH, w / 2, wallH);
          // Pitched roof with an overhang, plus a chimney.
          context.fillStyle = house.roof;
          context.beginPath();
          context.moveTo(p.x - w / 2 - w * 0.08, p.y - wallH);
          context.lineTo(p.x, p.y - ht);
          context.lineTo(p.x + w / 2 + w * 0.08, p.y - wallH);
          context.closePath();
          context.fill();
          context.fillStyle = shade(house.roof, 0.3);
          context.beginPath();
          context.moveTo(p.x, p.y - ht);
          context.lineTo(p.x + w / 2 + w * 0.08, p.y - wallH);
          context.lineTo(p.x + w / 2 + w * 0.08, p.y - wallH * 0.92);
          context.lineTo(p.x, p.y - ht * 0.96);
          context.closePath();
          context.fill();
          context.fillStyle = '#8a7a6a';
          context.fillRect(p.x + w * 0.22, p.y - ht * 0.92, w * 0.09, ht * 0.3);
          if (house.barn) {
            // Big barn door.
            context.fillStyle = '#4a3226';
            context.fillRect(p.x - w * 0.2, p.y - wallH * 0.85, w * 0.4, wallH * 0.85);
            context.strokeStyle = 'rgba(255, 255, 255, 0.25)';
            context.lineWidth = Math.max(1, w * 0.03);
            context.beginPath();
            context.moveTo(p.x - w * 0.2, p.y - wallH * 0.85);
            context.lineTo(p.x + w * 0.2, p.y);
            context.moveTo(p.x + w * 0.2, p.y - wallH * 0.85);
            context.lineTo(p.x - w * 0.2, p.y);
            context.stroke();
          } else {
            // Door in the middle, one window each side.
            context.fillStyle = '#4a3226';
            context.fillRect(p.x - w * 0.07, p.y - wallH * 0.62, w * 0.14, wallH * 0.62);
            context.fillStyle = '#bfe3f2';
            context.fillRect(p.x - w * 0.36, p.y - wallH * 0.72, w * 0.16, wallH * 0.34);
            context.fillRect(p.x + w * 0.2, p.y - wallH * 0.72, w * 0.16, wallH * 0.34);
            context.strokeStyle = 'rgba(40, 30, 20, 0.5)';
            context.lineWidth = Math.max(1, w * 0.02);
            context.strokeRect(p.x - w * 0.36, p.y - wallH * 0.72, w * 0.16, wallH * 0.34);
            context.strokeRect(p.x + w * 0.2, p.y - wallH * 0.72, w * 0.16, wallH * 0.34);
          }
        }
      }
      // Landmarks in this slice: windmill, watchtower, lighthouse — billboards
      // big enough to read as places, drawn in depth order with the houses.
      // Same forward-distance slice test as the houses (see above). The range
      // runs to the view distance so a landmark fades out by size (~4 px)
      // instead of popping out at a 2000 m wall mid-turn.
      if (f0 < VIEW_DISTANCE) {
        for (const lm of state.terrain.landmarks) {
          const lf = (lm.x - proj.camX) * proj.sinH + (lm.z - proj.camZ) * proj.cosH;
          if (lf < f0 || lf >= f1) continue;
          const g = groundHeight(lm.x, lm.z);
          const p = proj.point(lm.x, g, lm.z);
          if (!p) continue;
          if (lm.kind === 'windmill') drawWindmill(p, p.s, time, lm.phase, proj, lm, g);
          else if (lm.kind === 'watchtower') drawWatchtower(p, p.s, proj, lm, g);
          else if (lm.kind === 'lighthouse') drawLighthouse(p, p.s, time, proj, lm, g);
        }
      }
    }
  }

  function drawWindmill(p, s, time, phase, proj, lm, g) {
    const w = 16 * s;
    const h = 34 * s;
    if (w < 4 || h < 5) return;
    castShadow(proj, lm.x, g, lm.z, 34, w);
    // Tapered stone tower, cream with a brown cap.
    context.fillStyle = '#e8dcc0';
    context.beginPath();
    context.moveTo(p.x - w * 0.42, p.y);
    context.lineTo(p.x - w * 0.26, p.y - h * 0.78);
    context.lineTo(p.x + w * 0.26, p.y - h * 0.78);
    context.lineTo(p.x + w * 0.42, p.y);
    context.closePath();
    context.fill();
    context.fillStyle = 'rgba(20, 16, 10, 0.15)';
    context.fillRect(p.x, p.y - h * 0.78, w * 0.26, h * 0.78);
    context.fillStyle = PALETTE.roofBrown;
    context.beginPath();
    context.moveTo(p.x - w * 0.3, p.y - h * 0.78);
    context.lineTo(p.x, p.y - h * 0.98);
    context.lineTo(p.x + w * 0.3, p.y - h * 0.78);
    context.closePath();
    context.fill();
    // Door and a window.
    context.fillStyle = '#4a3226';
    context.fillRect(p.x - w * 0.09, p.y - h * 0.3, w * 0.18, h * 0.3);
    context.fillStyle = '#bfe3f2';
    context.fillRect(p.x - w * 0.16, p.y - h * 0.6, w * 0.12, h * 0.14);
    // Four sails turning slowly on the cap.
    const hubX = p.x;
    const hubY = p.y - h * 0.86;
    const ang = time * 0.45 + phase;
    const len = h * 0.62;
    for (let k = 0; k < 4; k += 1) {
      const a = ang + (k * Math.PI) / 2;
      const ex = hubX + Math.cos(a) * len;
      const ey = hubY + Math.sin(a) * len;
      const px = Math.cos(a + Math.PI / 2);
      const py = Math.sin(a + Math.PI / 2);
      context.fillStyle = 'rgba(246, 234, 210, 0.9)';
      context.beginPath();
      context.moveTo(hubX + px * len * 0.1, hubY + py * len * 0.1);
      context.lineTo(ex + px * len * 0.14, ey + py * len * 0.14);
      context.lineTo(ex, ey);
      context.closePath();
      context.fill();
      context.strokeStyle = '#f6ead2';
      context.lineWidth = Math.max(1.5, 2.4 * s);
      context.beginPath();
      context.moveTo(hubX, hubY);
      context.lineTo(ex, ey);
      context.stroke();
    }
    context.fillStyle = '#4a3226';
    context.beginPath();
    context.arc(hubX, hubY, Math.max(2, 3 * s), 0, Math.PI * 2);
    context.fill();
  }

  function drawWatchtower(p, s, proj, lm, g) {
    const w = 14 * s;
    const h = 26 * s;
    if (w < 4 || h < 5) return;
    castShadow(proj, lm.x, g, lm.z, 26, w);
    // Four legs with cross braces.
    context.strokeStyle = PALETTE.towerWood;
    context.lineWidth = Math.max(1.5, 2 * s);
    context.beginPath();
    context.moveTo(p.x - w * 0.4, p.y);
    context.lineTo(p.x - w * 0.22, p.y - h * 0.72);
    context.moveTo(p.x + w * 0.4, p.y);
    context.lineTo(p.x + w * 0.22, p.y - h * 0.72);
    context.moveTo(p.x - w * 0.31, p.y - h * 0.36);
    context.lineTo(p.x + w * 0.31, p.y - h * 0.36);
    context.moveTo(p.x - w * 0.36, p.y - h * 0.18);
    context.lineTo(p.x + w * 0.36, p.y - h * 0.54);
    context.stroke();
    // Cabin with a pyramid roof and a lit window.
    context.fillStyle = '#8a6a48';
    context.fillRect(p.x - w * 0.32, p.y - h, w * 0.64, h * 0.28);
    context.fillStyle = PALETTE.roofBrown;
    context.beginPath();
    context.moveTo(p.x - w * 0.4, p.y - h * 0.72);
    context.lineTo(p.x, p.y - h * 1.05);
    context.lineTo(p.x + w * 0.4, p.y - h * 0.72);
    context.closePath();
    context.fill();
    context.fillStyle = '#ffe9b0';
    context.fillRect(p.x - w * 0.1, p.y - h * 0.94, w * 0.2, h * 0.14);
  }

  function drawLighthouse(p, s, time, proj, lm, g) {
    const w = 12 * s;
    const h = 30 * s;
    if (w < 4 || h < 5) return;
    castShadow(proj, lm.x, g, lm.z, 30, w);
    // White tower with two red bands, black gallery on top.
    context.fillStyle = PALETTE.lighthouseWhite;
    context.beginPath();
    context.moveTo(p.x - w * 0.42, p.y);
    context.lineTo(p.x - w * 0.3, p.y - h * 0.85);
    context.lineTo(p.x + w * 0.3, p.y - h * 0.85);
    context.lineTo(p.x + w * 0.42, p.y);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.lighthouseRed;
    context.fillRect(p.x - w * 0.36, p.y - h * 0.62, w * 0.72, h * 0.14);
    context.fillRect(p.x - w * 0.33, p.y - h * 0.3, w * 0.66, h * 0.14);
    context.fillStyle = '#2c2f36';
    context.fillRect(p.x - w * 0.34, p.y - h * 0.98, w * 0.68, h * 0.13);
    // The lamp, pulsing slowly, with a soft glow.
    const lampA = 0.5 + 0.5 * Math.sin(time * 0.8);
    softDisc(p.x, p.y - h * 0.92, Math.max(6, 14 * s), `rgba(255, 233, 176, ${0.25 + 0.35 * lampA})`, 'rgba(255, 233, 176, 0)');
    context.fillStyle = '#ffe9b0';
    context.beginPath();
    context.arc(p.x, p.y - h * 0.92, Math.max(2, 3 * s), 0, Math.PI * 2);
    context.fill();
  }

  function drawBalloons(state, proj, time) {
    const colors = [PALETTE.balloonRed, PALETTE.balloonAmber, PALETTE.balloonBlue];
    for (const b of state.terrain.balloons) {
      const drift = 30 * Math.sin(time * 0.03 + b.phase);
      const p = proj.point(b.x + drift, b.y, b.z);
      if (!p || p.f > VIEW_DISTANCE) continue;
      const r = Math.min(13 * p.s, 90);
      if (r < 3) continue;
      // Envelope: striped ball.
      context.save();
      context.beginPath();
      context.arc(p.x, p.y, r, 0, Math.PI * 2);
      context.clip();
      context.fillStyle = colors[b.color % colors.length];
      context.fillRect(p.x - r, p.y - r, r * 2, r * 2);
      context.fillStyle = 'rgba(255, 255, 255, 0.75)';
      context.fillRect(p.x - r * 0.34, p.y - r, r * 0.24, r * 2);
      context.fillRect(p.x + r * 0.22, p.y - r, r * 0.24, r * 2);
      context.fillStyle = 'rgba(20, 16, 10, 0.18)';
      context.fillRect(p.x + r * 0.4, p.y - r, r * 0.6, r * 2);
      context.restore();
      context.strokeStyle = 'rgba(20, 16, 10, 0.35)';
      context.lineWidth = Math.max(1, r * 0.06);
      context.beginPath();
      context.arc(p.x, p.y, r, 0, Math.PI * 2);
      context.stroke();
      // Ropes and basket.
      context.strokeStyle = '#4a3226';
      context.lineWidth = Math.max(1, r * 0.07);
      context.beginPath();
      context.moveTo(p.x - r * 0.5, p.y + r * 0.7);
      context.lineTo(p.x - r * 0.25, p.y + r * 1.25);
      context.moveTo(p.x + r * 0.5, p.y + r * 0.7);
      context.lineTo(p.x + r * 0.25, p.y + r * 1.25);
      context.stroke();
      context.fillStyle = '#7a5230';
      context.fillRect(p.x - r * 0.28, p.y + r * 1.25, r * 0.56, r * 0.4);
    }
  }

  function drawBirds(state, proj, time) {
    for (const flock of state.terrain.birdFlocks) {
      const drift = 20 * Math.sin(time * 0.1 + flock.phase);
      const bob = 6 * Math.sin(time * 0.7 + flock.phase);
      for (let k = 0; k < 4; k += 1) {
        const ox = (k % 2 === 0 ? -1 : 1) * (6 + k * 7);
        const oy = (k < 2 ? -4 : 5) + hash01(k, flock.phase * 10) * 4;
        const p = proj.point(flock.x + drift + ox, flock.y + bob + oy, flock.z + k * 12);
        if (!p || p.f > 1200) continue;
        const span = Math.max(2.5, 2 * p.s);
        const flap = Math.sin(time * 6 + k * 1.7 + flock.phase) * span * 0.35;
        context.strokeStyle = 'rgba(44, 47, 54, 0.85)';
        context.lineWidth = Math.max(1, p.s * 0.35);
        context.beginPath();
        context.moveTo(p.x - span, p.y - flap);
        context.lineTo(p.x, p.y);
        context.lineTo(p.x + span, p.y - flap);
        context.stroke();
      }
    }
  }

  function drawCloudShadows(state, proj, time) {
    // Big soft shadows drifting across the ground under the clouds — the thing
    // that makes clouds feel like they are in the sky instead of painted on it.
    for (let ci = 0; ci < state.terrain.clouds.length; ci += 1) {
      const cloud = state.terrain.clouds[ci];
      const drift = 40 * Math.sin(time * 0.02 + ci * 1.7) * (1.25 - (cloud.y - 260) / 220);
      const cx = cloud.x + drift;
      const g = state.groundHeight(cx, cloud.z);
      const heightAbove = cloud.y - g;
      if (heightAbove < 60) continue;
      const sx = cx + heightAbove * SHADOW_K * SHADOW_DIR.x;
      const sz = cloud.z + heightAbove * SHADOW_K * SHADOW_DIR.z;
      const sg = state.groundHeight(sx, sz);
      const p = proj.point(sx, sg + 0.3, sz);
      if (!p || p.f > VIEW_DISTANCE) continue;
      const r = Math.min(cloud.size * p.s * 0.85, 300);
      if (r < 10) continue;
      softDisc(p.x, p.y, r, 'rgba(20, 30, 50, 0.10)', 'rgba(20, 30, 50, 0)');
    }
  }

  function drawPlaneShadow(state, proj) {
    // The plane's real shadow on the ground: a dark silhouette (wings + body)
    // at the sun-offset ground point, shrinking and fading as she climbs. This
    // anchors the plane to the world — the old blob painted under the plane in
    // screen space floated in mid-air and read as a smudge. The 0.66 factor
    // matches the drawn plane's stylised scale (344 px wingspan on screen).
    const plane = state.plane;
    const ground = state.groundHeight(plane.x, plane.z);
    const heightAbove = plane.alt - ground;
    if (heightAbove > 420) return;
    const ox = heightAbove * SHADOW_K * SHADOW_DIR.x;
    const oz = heightAbove * SHADOW_K * SHADOW_DIR.z;
    const c = proj.point(plane.x + ox, ground + 0.3, plane.z + oz);
    if (!c) return;
    const nose = proj.point(
      plane.x + ox + Math.sin(plane.heading) * 14,
      ground + 0.3,
      plane.z + oz + Math.cos(plane.heading) * 14,
    );
    const ang = nose ? Math.atan2(nose.y - c.y, nose.x - c.x) : 0;
    // Light and soft: at 0.30 the shadow was a near-black hole on the dark
    // runway at takeoff height — the "big dark patch" in febri's video.
    const alpha = clamp(0.16 - heightAbove / 900, 0.03, 0.16);
    const span = Math.max(6, 11 * c.s * 0.66);
    // Soft blurred base, then a sharper silhouette on top.
    softDisc(c.x, c.y, span * 0.7, `rgba(16, 20, 24, ${alpha * 0.45})`, 'rgba(16, 20, 24, 0)');
    context.save();
    context.translate(c.x, c.y);
    context.rotate(ang);
    context.fillStyle = `rgba(16, 20, 24, ${alpha})`;
    // Wings across, fuselage along the heading.
    context.beginPath();
    context.ellipse(0, 0, Math.max(1.5, span * 0.09), span / 2, 0, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.ellipse(0, 0, span * 0.32, Math.max(1.5, span * 0.16), 0, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawClouds(state, proj, time) {
    // Billowing cumulus: each cloud is a cluster of overlapping puffs of varied
    // sizes, laid out from a per-cloud hash so the silhouette is lumpy and
    // never a perfect circle or a flat ellipse. A shaded, flattened underside
    // sits under bright domes; every puff is squashed vertically.
    for (let ci = 0; ci < state.terrain.clouds.length; ci += 1) {
      const cloud = state.terrain.clouds[ci];
      // Slow wind drift, slower for the higher (farther) clouds — a second
      // layer of parallax so the sky moves instead of hanging still.
      const drift = 40 * Math.sin(time * 0.02 + ci * 1.7) * (1.25 - (cloud.y - 260) / 220);
      const p = proj.point(cloud.x + drift, cloud.y, cloud.z);
      if (!p || p.f > VIEW_DISTANCE) continue;
      // Cap the drawn size: a cloud right next to the camera must not smear
      // into a solid band across the whole sky.
      const size = Math.min(cloud.size * p.s * 0.8, 150);
      if (size < 4) continue;
      const alpha = clamp(1 - p.f / VIEW_DISTANCE, 0.25, 0.9);
      context.globalAlpha = alpha;
      // Shaded belly under the puffs: a soft round disc, not the old wide flat
      // ellipse — the ellipse read as a thin white streak whenever the camera
      // banked, and far clouds kept it at a few pixels tall.
      softDisc(p.x, p.y + size * 0.14, size * 0.72, 'rgba(214, 206, 196, 0.5)', 'rgba(214, 206, 196, 0)');
      // Puffs: a low wide row, a domed middle row, and a tall crown puff.
      const puffs = [];
      for (let k = 0; k < 5; k += 1) {
        const dx = -0.72 + k * 0.36 + (hash01(ci * 7 + k, ci * 3 + 1) - 0.5) * 0.22;
        puffs.push({ dx, dy: 0.08 + hash01(ci * 5 + k, ci * 11 + 2) * 0.06, r: 0.3 + hash01(ci * 3 + k, ci * 13 + 3) * 0.16 });
      }
      for (let k = 0; k < 4; k += 1) {
        const dx = -0.5 + k * 0.34 + (hash01(ci * 11 + k, ci * 7 + 4) - 0.5) * 0.2;
        puffs.push({ dx, dy: -0.1 - hash01(ci * 9 + k, ci * 5 + 5) * 0.1, r: 0.36 + hash01(ci * 13 + k, ci * 3 + 6) * 0.2 });
      }
      for (let k = 0; k < 2; k += 1) {
        const dx = -0.18 + k * 0.36 + (hash01(ci * 17 + k, ci * 7 + 7) - 0.5) * 0.16;
        puffs.push({ dx, dy: -0.3 - hash01(ci * 19 + k, ci * 11 + 8) * 0.08, r: 0.4 + hash01(ci * 23 + k, ci * 5 + 9) * 0.14 });
      }
      for (const puff of puffs) {
        const cxp = p.x + puff.dx * size;
        const cyp = p.y + puff.dy * size;
        const pr = size * puff.r;
        context.save();
        context.translate(cxp, cyp);
        context.scale(1, 0.62);
        const g = context.createRadialGradient(0, 0, pr * 0.1, 0, 0, pr);
        g.addColorStop(0, 'rgba(255, 252, 246, 0.95)');
        g.addColorStop(0.75, 'rgba(255, 250, 240, 0.75)');
        g.addColorStop(1, 'rgba(255, 250, 240, 0)');
        context.fillStyle = g;
        context.beginPath();
        context.arc(0, 0, pr, 0, Math.PI * 2);
        context.fill();
        context.restore();
      }
      context.globalAlpha = 1;
    }
  }

  function drawRoad(state, proj) {
    // The dirt road as a projected ribbon on the ground, with darker edges and
    // a wooden bridge where it crosses the river.
    function roadQuad(x0, z0, x1, z1, color, lift) {
      const corners = [];
      let anyFront = false;
      for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) {
        const g = state.groundHeight(x, z);
        const p = proj.pointNear(x, g + (lift ?? 0.12), z);
        if (!p.behind) anyFront = true;
        corners.push(p);
      }
      // A segment entirely behind the near plane is invisible — skip it.
      // One straddling the plane keeps its visible part (clamped corners).
      if (!anyFront) return;
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(corners[0].x, corners[0].y);
      for (let k = 1; k < 4; k += 1) context.lineTo(corners[k].x, corners[k].y);
      context.closePath();
      context.fill();
    }
    // The road runs the whole valley, so iterate the full frustum extent in
    // world-z — north-only (camZ + 8 .. camZ + 1800) drew the road only while
    // heading north; heading east it halved, heading south it vanished, and
    // during the turn the cut line swept across the visible road so the road
    // shattered. Segments behind the camera are culled by pointNear.
    const zStart = Math.max(0, proj.camZ - 1800);
    const zEnd = Math.min(proj.camZ + 1800, 6000);
    for (let z = Math.floor(zStart / 34) * 34; z < zEnd; z += 34) {
      const cx = state.terrain.roadX(z + 17);
      const rx = state.terrain.riverX(z + 17);
      if (Math.abs(cx - rx) < 18) {
        // Bridge over the river: a wider plank deck with rails.
        roadQuad(cx - 10, z, cx + 10, z + 34, PALETTE.bridge, 0.4);
        roadQuad(cx - 10, z, cx - 8, z + 34, '#5d4630', 0.55);
        roadQuad(cx + 8, z, cx + 10, z + 34, '#5d4630', 0.55);
      } else {
        roadQuad(cx - 7, z, cx + 7, z + 34, PALETTE.road, 0.12);
        roadQuad(cx - 7, z, cx - 5, z + 34, PALETTE.roadEdge, 0.14);
        roadQuad(cx + 5, z, cx + 7, z + 34, PALETTE.roadEdge, 0.14);
        // Wheel ruts: two darker tracks where the tyres run.
        roadQuad(cx - 4.5, z, cx - 2.5, z + 34, 'rgba(60, 44, 28, 0.35)', 0.16);
        roadQuad(cx + 2.5, z, cx + 4.5, z + 34, 'rgba(60, 44, 28, 0.35)', 0.16);
      }
    }
  }

  function drawRunwayMarkings(state, proj) {
    // Centreline dashes, threshold bars and edge lines, drawn as projected
    // quads on the strip so the runway reads at any distance.
    function markingQuad(x0, z0, x1, z1, color) {
      const corners = [];
      let anyFront = false;
      for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) {
        const g = state.groundHeight(x, z);
        const p = proj.pointNear(x, g + 0.15, z);
        if (!p.behind) anyFront = true;
        corners.push(p);
      }
      // Entirely behind the near plane: invisible, skip it. Straddling it:
      // keep the visible part (clamped corners) instead of dropping the quad.
      if (!anyFront) return;
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(corners[0].x, corners[0].y);
      for (let k = 1; k < 4; k += 1) context.lineTo(corners[k].x, corners[k].y);
      context.closePath();
      context.fill();
    }
    const strips = [0, state.runwayZ];
    for (const stripZ of strips) {
      // Draw the whole strip and let the near-plane guard cull what is
      // behind the camera — the old north-only z-range (camZ + 8 .. camZ +
      // 1800) hid the strip whenever the plane turned away from north.
      const zStart = stripZ;
      const zEnd = stripZ + RUNWAY.length;
      for (let z = Math.floor(zStart / 34) * 34; z < zEnd; z += 34) {
        if (Math.floor(z / 34) % 2 === 0) markingQuad(-1.0, z, 1.0, z + 17, PALETTE.runwayMark);
      }
      // Threshold "piano keys" at the strip's start: six separate stripes,
      // not one solid 28 m white slab — the solid bar filled the whole
      // runway width as a giant white block whenever the threshold was close.
      for (let k = 0; k < 6; k += 1) {
        const x0 = -14 + k * 4.9;
        markingQuad(x0, stripZ + 2, x0 + 3.2, stripZ + 9, PALETTE.runwayMark);
      }
      // Touchdown zone bars, 150 m and 300 m past the threshold.
      for (const tz of [150, 300]) {
        markingQuad(-12, stripZ + tz, -4, stripZ + tz + 12, PALETTE.runwayMark);
        markingQuad(4, stripZ + tz, 12, stripZ + tz + 12, PALETTE.runwayMark);
      }
      // Edge lights: small amber dots along both edges. The radius is capped:
      // near the camera the projected scale explodes, and uncapped lights
      // painted giant orange blobs all over the strip.
      for (let z = stripZ + 34; z < stripZ + RUNWAY.length; z += 68) {
        for (const ex of [-16.5, 16.5]) {
          const g = state.groundHeight(ex, z);
          const p = proj.point(ex, g + 0.4, z);
          if (!p || p.f > 1400) continue;
          const r = clamp(2.2 * p.s, 1, 5);
          if (p.f < 500) softDisc(p.x, p.y, r * 2.5, 'rgba(255, 176, 46, 0.25)', 'rgba(255, 176, 46, 0)');
          context.fillStyle = '#ffb02e';
          context.beginPath();
          context.arc(p.x, p.y, r, 0, Math.PI * 2);
          context.fill();
        }
      }
      // Edge lines, in 34 m segments like the centreline dashes — the old
      // single quad spanning the whole strip vanished entirely the moment one
      // corner went behind the camera during a turn.
      for (let z = stripZ; z < stripZ + RUNWAY.length; z += 34) {
        markingQuad(-15, z, -13.5, z + 34, 'rgba(242, 242, 232, 0.7)');
        markingQuad(13.5, z, 15, z + 34, 'rgba(242, 242, 232, 0.7)');
      }
    }
  }

  function drawRunwayProps(state, proj, time) {
    // Windsock and a hangar beside the arrival strip, so the runway reads as a place.
    const spots = [
      { x: 34, z: state.runwayZ + 60, kind: 'sock' },
      { x: -52, z: state.runwayZ + 150, kind: 'hangar' },
      { x: 40, z: 120, kind: 'sock' },
    ];
    for (const spot of spots) {
      const g = state.groundHeight(spot.x, spot.z);
      const p = proj.point(spot.x, g, spot.z);
      if (!p || p.f < 20 || p.f > 2400) continue;
      if (spot.kind === 'sock') {
        const hgt = 9 * p.s;
        context.strokeStyle = '#d8d8d8';
        context.lineWidth = Math.max(1, 1.4 * p.s);
        context.beginPath();
        context.moveTo(p.x, p.y);
        context.lineTo(p.x, p.y - hgt);
        context.stroke();
        // The sock swings with the gusts and droops a little — orange and
        // white stripes, tapering toward the tip.
        const swing = Math.sin(time * 0.9 + spot.z * 0.013) * 0.3;
        const len = 8 * p.s;
        const dx = Math.cos(swing);
        const dy = Math.sin(swing) * 0.5 + 0.12;
        const bx = p.x;
        const by = p.y - hgt;
        const mx = bx + dx * len * 0.5;
        const my = by + dy * len * 0.5;
        const tx = bx + dx * len;
        const ty = by + dy * len;
        const pxn = -dy;
        const pyn = dx;
        const w0 = 2.4 * p.s;
        const w1 = 1.4 * p.s;
        const w2 = 0.7 * p.s;
        context.fillStyle = PALETTE.planeBody;
        context.beginPath();
        context.moveTo(bx + pxn * w0, by + pyn * w0);
        context.lineTo(mx + pxn * w1, my + pyn * w1);
        context.lineTo(mx - pxn * w1, my - pyn * w1);
        context.lineTo(bx - pxn * w0, by - pyn * w0);
        context.closePath();
        context.fill();
        context.fillStyle = '#f2f2e8';
        context.beginPath();
        context.moveTo(mx + pxn * w1, my + pyn * w1);
        context.lineTo(tx + pxn * w2, ty + pyn * w2);
        context.lineTo(tx - pxn * w2, ty - pyn * w2);
        context.lineTo(mx - pxn * w1, my - pyn * w1);
        context.closePath();
        context.fill();
      } else {
        const w = 26 * p.s;
        const h = 12 * p.s;
        context.fillStyle = '#7a6a55';
        context.fillRect(p.x - w / 2, p.y - h, w, h);
        context.fillStyle = '#5d4f40';
        context.beginPath();
        context.moveTo(p.x - w / 2, p.y - h);
        context.lineTo(p.x, p.y - h * 1.6);
        context.lineTo(p.x + w / 2, p.y - h);
        context.closePath();
        context.fill();
      }
    }
  }

  function drawRings(state, proj, time, labelRings) {
    for (let i = 0; i < state.rings.length; i += 1) {
      const ring = state.rings[i];
      const p = proj.point(ring.x, ring.y, ring.z);
      if (!p || p.f < 70) continue;
      const radius = Math.min(RING.radius * p.s, 420);
      if (radius < 2.5) continue;
      const isNext = i === state.ringIndex;
      const pulse = isNext ? 1 + 0.08 * Math.sin(time * 5) : 1;
      const baseColor = ring.passed ? PALETTE.ringDone : ring.missed ? '#8b93a3' : PALETTE.ringNext;
      const dimColor = ring.passed ? '#2f7d54' : ring.missed ? '#6a7180' : '#b97e1e';
      const lw = Math.max(2, 5 * p.s * 0.4) * pulse;
      context.save();
      context.globalAlpha = clamp(1.15 - p.f / VIEW_DISTANCE, 0.35, 1);
      if (ring.missed) context.setLineDash([8, 8]);
      if (isNext) {
        // Outer halo so the next gate reads from far away.
        context.strokeStyle = PALETTE.ringNextGlow;
        context.lineWidth = lw * 2.4;
        context.beginPath();
        context.arc(p.x, p.y, radius * pulse, 0, Math.PI * 2);
        context.stroke();
      }
      if (!ring.missed) {
        // Depth: the far (top) half of the hoop is dimmer, the near (bottom)
        // half bright with a glow — the ring reads as a torus, not a flat disc.
        context.strokeStyle = dimColor;
        context.lineWidth = lw * 0.8;
        context.beginPath();
        context.arc(p.x, p.y, radius * pulse, Math.PI, Math.PI * 2);
        context.stroke();
        if (isNext) {
          context.shadowColor = PALETTE.ringNextGlow;
          context.shadowBlur = 22;
        }
        context.strokeStyle = baseColor;
        context.lineWidth = lw;
        context.beginPath();
        context.arc(p.x, p.y, radius * pulse, 0, Math.PI);
        context.stroke();
        context.shadowBlur = 0;
        // Thin bright inner rim on the near half.
        context.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        context.lineWidth = Math.max(1, lw * 0.3);
        context.beginPath();
        context.arc(p.x, p.y, radius * pulse * 0.92, Math.PI * 0.15, Math.PI * 0.85);
        context.stroke();
      } else {
        context.strokeStyle = baseColor;
        context.lineWidth = lw;
        context.beginPath();
        context.arc(p.x, p.y, radius * pulse, 0, Math.PI * 2);
        context.stroke();
      }
      context.setLineDash([]);
      // Chevrons on the hoop, pointing the way through.
      context.fillStyle = ring.passed ? PALETTE.ringDone : PALETTE.ringNext;
      for (let k = -1; k <= 1; k += 1) {
        const a = -Math.PI / 2 + k * 0.5;
        const cxp = p.x + Math.cos(a) * radius * 0.72;
        const cyp = p.y + Math.sin(a) * radius * 0.72;
        context.beginPath();
        context.moveTo(cxp, cyp - radius * 0.1);
        context.lineTo(cxp + radius * 0.09, cyp + radius * 0.08);
        context.lineTo(cxp - radius * 0.09, cyp + radius * 0.08);
        context.closePath();
        context.fill();
      }
      // The label only shows while flying: on the end screens the panel covers
      // it, so it used to read as text cut off behind the panel.
      if (isNext && labelRings && p.f < 2200) {
        // On a tall portrait field the label scales up so it stays readable.
        const labelSize = Math.round(20 * Math.min(1.8, FIELD.height / 720));
        const label = `RING ${i + 1}/${state.rings.length} · ${Math.round(p.f)} m`;
        // Dark backing so the amber reads over clouds and bright fields.
        plainText(label, p.x + 2, p.y + radius + 28, labelSize, 'rgba(10, 18, 30, 0.85)', 'center');
        plainText(label, p.x, p.y + radius + 26, labelSize, PALETTE.hudAmber, 'center');
      }
      context.restore();
    }
  }

  function drawSmoke(state, proj) {
    for (const puff of state.particles) {
      const p = proj.point(puff.x, puff.y, puff.z);
      if (!p) continue;
      const age = 1 - puff.life / puff.maxLife;
      const size = Math.min(puff.size * p.s * (0.6 + age), 240);
      context.globalAlpha = clamp(0.75 * (1 - age), 0.05, 0.75);
      softDisc(p.x, p.y, Math.max(2, size), 'rgba(96, 96, 94, 0.85)', 'rgba(96, 96, 94, 0)');
      context.globalAlpha = 1;
    }
  }

  function drawPlane(state, time) {
    const plane = state.plane;
    const px = CX + plane.bank * 0.35;
    // The plane sits a fixed distance below the horizon, so on a tall portrait
    // field she stays in the same place relative to the sky instead of floating
    // near the top of the screen.
    const horizonY = horizonYFor(state);
    const py = horizonY + 135;
    // The plane does ALL the banking now that the camera is locked level:
    // 1.0x bank here, 0x camera roll — the bank reads exactly as before,
    // only the horizon stopped swinging.
    const roll = plane.bank * DEG;
    context.save();
    context.translate(px, py);
    context.rotate(roll);
    // The ground shadow is drawn in world space now (drawPlaneShadow): a real
    // projected silhouette, not the old screen-space blob that floated in
    // mid-air. ground/heightAbove are still used for the landing light below.
    const ground = state.groundHeight(plane.x, plane.z);
    const heightAbove = plane.alt - ground;
    // Wings: shaded spans, sunlit at the tips, with a darker leading edge.
    const wingGradL = context.createLinearGradient(-34, 0, -172, 0);
    wingGradL.addColorStop(0, '#d94a28');
    wingGradL.addColorStop(1, '#f4825a');
    context.fillStyle = wingGradL;
    context.beginPath();
    context.moveTo(-34, -6);
    context.lineTo(-168, -30);
    context.lineTo(-172, -12);
    context.lineTo(-34, 16);
    context.closePath();
    context.fill();
    const wingGradR = context.createLinearGradient(34, 0, 172, 0);
    wingGradR.addColorStop(0, '#d94a28');
    wingGradR.addColorStop(1, '#f4825a');
    context.fillStyle = wingGradR;
    context.beginPath();
    context.moveTo(34, -6);
    context.lineTo(168, -30);
    context.lineTo(172, -12);
    context.lineTo(34, 16);
    context.closePath();
    context.fill();
    context.strokeStyle = 'rgba(90, 20, 8, 0.45)';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(-34, -6);
    context.lineTo(-168, -30);
    context.moveTo(34, -6);
    context.lineTo(168, -30);
    context.stroke();
    // Aileron hinge lines across both wings.
    context.strokeStyle = 'rgba(90, 20, 8, 0.35)';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(-58, 5);
    context.lineTo(-148, -10);
    context.moveTo(58, 5);
    context.lineTo(148, -10);
    context.stroke();
    context.fillStyle = PALETTE.planeCream;
    context.beginPath();
    context.moveTo(-168, -30);
    context.lineTo(-138, -26);
    context.lineTo(-142, -14);
    context.lineTo(-172, -12);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(168, -30);
    context.lineTo(138, -26);
    context.lineTo(142, -14);
    context.lineTo(172, -12);
    context.closePath();
    context.fill();
    // Wing struts tying the wings to the fuselage.
    context.strokeStyle = 'rgba(60, 38, 28, 0.55)';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(-28, 8);
    context.lineTo(-92, -20);
    context.moveTo(28, 8);
    context.lineTo(92, -20);
    context.stroke();
    // Spinning prop, seen edge-on from behind: a translucent disc at the nose,
    // the fuselage drawn over its middle so only the arc and tips show.
    if (!plane.onGround || plane.throttle > 0.05) {
      context.save();
      context.translate(0, -64);
      context.scale(0.16, 1);
      const propGrad = context.createRadialGradient(0, 0, 4, 0, 0, 52);
      propGrad.addColorStop(0, 'rgba(225, 230, 235, 0.55)');
      propGrad.addColorStop(0.75, 'rgba(225, 230, 235, 0.22)');
      propGrad.addColorStop(1, 'rgba(225, 230, 235, 0)');
      context.fillStyle = propGrad;
      context.beginPath();
      context.arc(0, 0, 52, 0, Math.PI * 2);
      context.fill();
      context.restore();
      context.fillStyle = 'rgba(40, 44, 52, 0.8)';
      context.beginPath();
      context.arc(0, -64, 4, 0, Math.PI * 2);
      context.fill();
    }
    // Fuselage: tapered body, sunlit cream top fading to a warmer belly,
    // seen from behind-above.
    const fusGrad = context.createLinearGradient(0, -66, 0, 78);
    fusGrad.addColorStop(0, '#fbf3df');
    fusGrad.addColorStop(0.55, PALETTE.planeCream);
    fusGrad.addColorStop(1, '#e3cd9f');
    const fuselage = new Path2D();
    fuselage.moveTo(-30, -52);
    fuselage.quadraticCurveTo(0, -66, 30, -52);
    fuselage.lineTo(38, 62);
    fuselage.quadraticCurveTo(0, 78, -38, 62);
    fuselage.closePath();
    context.fillStyle = fusGrad;
    context.fill(fuselage);
    // Cheatline: the red stripe along the fuselage, clipped to the body so it
    // follows the taper instead of sticking out at the edges.
    context.save();
    context.clip(fuselage);
    context.fillStyle = PALETTE.planeBody;
    context.fillRect(-40, -14, 80, 10);
    context.fillStyle = 'rgba(255, 255, 255, 0.5)';
    context.fillRect(-40, -16, 80, 2);
    context.restore();
    // Panel seams across the fuselage.
    context.strokeStyle = 'rgba(90, 60, 30, 0.18)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(-33, -18);
    context.quadraticCurveTo(0, -24, 33, -18);
    context.moveTo(-36, 12);
    context.quadraticCurveTo(0, 6, 36, 12);
    context.stroke();
    context.fillStyle = PALETTE.planeBody;
    context.beginPath();
    context.moveTo(-38, 62);
    context.quadraticCurveTo(0, 78, 38, 62);
    context.lineTo(30, 34);
    context.lineTo(-30, 34);
    context.closePath();
    context.fill();
    // Cabin windows: two panes with a sky gradient and a sun streak.
    const glassGrad = context.createLinearGradient(0, -44, 0, -24);
    glassGrad.addColorStop(0, '#cdeefb');
    glassGrad.addColorStop(1, '#5fa8c4');
    context.fillStyle = glassGrad;
    roundRect(-22, -44, 17, 20, 4);
    context.fill();
    roundRect(5, -44, 17, 20, 4);
    context.fill();
    context.fillStyle = 'rgba(255,255,255,0.55)';
    context.fillRect(-20, -42, 5, 16);
    context.fillRect(7, -42, 5, 16);
    // Antenna mast on the cabin roof.
    context.strokeStyle = '#3a3f47';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(0, -62);
    context.lineTo(0, -80);
    context.stroke();
    // Tailplane and fin.
    context.fillStyle = PALETTE.planeBody;
    context.beginPath();
    context.moveTo(-58, 52);
    context.lineTo(-12, 44);
    context.lineTo(-12, 58);
    context.lineTo(-58, 64);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(58, 52);
    context.lineTo(12, 44);
    context.lineTo(12, 58);
    context.lineTo(58, 64);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(-4, 58);
    context.lineTo(-2, 6);
    context.lineTo(14, 14);
    context.lineTo(16, 58);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.planeCream;
    context.beginPath();
    context.moveTo(-2, 6);
    context.lineTo(2, 4);
    context.lineTo(14, 14);
    context.lineTo(12, 18);
    context.closePath();
    context.fill();
    // Landing gear: two legs and wheels, visible when she is on the ground or
    // low — from the chase view they read as the wheels under the belly.
    if (plane.onGround || heightAbove < 40) {
      context.strokeStyle = '#3a3f47';
      context.lineWidth = 4;
      context.beginPath();
      context.moveTo(-20, 58);
      context.lineTo(-30, 92);
      context.moveTo(20, 58);
      context.lineTo(30, 92);
      context.stroke();
      for (const wx of [-30, 30]) {
        context.fillStyle = '#1c1e24';
        context.beginPath();
        context.arc(wx, 96, 8, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#8a8f96';
        context.beginPath();
        context.arc(wx, 96, 3, 0, Math.PI * 2);
        context.fill();
      }
    }
    // Registration on the fin.
    plainText('SR-7', 4, 44, 11, PALETTE.planeCream, 'center');
    // Nav lights: red left, green right, white tail strobe blinking — each with a soft glow.
    softDisc(-170, -20, 12, 'rgba(255, 59, 48, 0.55)', 'rgba(255, 59, 48, 0)');
    context.fillStyle = '#ff3b30';
    context.beginPath();
    context.arc(-170, -20, 4, 0, Math.PI * 2);
    context.fill();
    softDisc(170, -20, 12, 'rgba(52, 209, 123, 0.55)', 'rgba(52, 209, 123, 0)');
    context.fillStyle = '#34d17b';
    context.beginPath();
    context.arc(170, -20, 4, 0, Math.PI * 2);
    context.fill();
    if (Math.floor(time * 1.4) % 2 === 0) {
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.arc(0, 74, 4, 0, Math.PI * 2);
      context.fill();
    }
    // Landing light beam when low or on the ground.
    if (plane.alt - ground < 90 || plane.onGround) {
      const beam = context.createLinearGradient(0, -60, 0, -260);
      beam.addColorStop(0, 'rgba(255, 240, 190, 0.30)');
      beam.addColorStop(1, 'rgba(255, 240, 190, 0)');
      context.fillStyle = beam;
      context.beginPath();
      context.moveTo(-16, -58);
      context.lineTo(16, -58);
      context.lineTo(64, -260);
      context.lineTo(-64, -260);
      context.closePath();
      context.fill();
    }
    context.restore();
  }

  function drawSpeedLines(state) {
    const speed = state.plane.speed;
    if (speed < 52 || state.plane.onGround) return;
    const n = Math.min(10, Math.floor((speed - 52) / 2));
    context.strokeStyle = 'rgba(255,255,255,0.28)';
    context.lineWidth = 2;
    for (let i = 0; i < n; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const y = 120 + ((i * 67) % 460);
      const x = side < 0 ? 30 + (i % 3) * 26 : FIELD.width - 30 - (i % 3) * 26;
      const len = 26 + speed * 0.5;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + side * 8, y + len);
      context.stroke();
    }
  }

  function drawCompass(state) {
    const headingDeg = ((state.plane.heading / DEG) % 360 + 360) % 360;
    const w = 340;
    const x0 = CX - w / 2;
    const y = 30;
    glassPanel(x0, y - 8, w, 52);
    context.save();
    context.beginPath();
    context.rect(x0, y - 8, w, 52);
    context.clip();
    for (let d = -60; d <= 60; d += 5) {
      let deg = Math.round(headingDeg + d);
      deg = ((deg % 360) + 360) % 360;
      const sx = CX + d * 2.6;
      const major = deg % 30 === 0;
      context.strokeStyle = major ? PALETTE.hudText : PALETTE.hudFrame;
      context.lineWidth = major ? 2 : 1;
      context.beginPath();
      context.moveTo(sx, y + 30);
      context.lineTo(sx, y + (major ? 16 : 22));
      context.stroke();
      if (major) {
        const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10);
        plainText(label, sx, y + 12, 13, PALETTE.hudText, 'center');
      }
    }
    context.restore();
    context.fillStyle = PALETTE.hudAmber;
    context.beginPath();
    context.moveTo(CX, y + 34);
    context.lineTo(CX - 6, y + 26);
    context.lineTo(CX + 6, y + 26);
    context.closePath();
    context.fill();
    text(`${String(Math.round(headingDeg)).padStart(3, '0')}°`, CX, y + 46, 15, PALETTE.hudAmber, 'center');
  }

  function drawHud(state, time, opts) {
    const plane = state.plane;
    const knots = Math.round(plane.speed * 1.944);
    const feet = Math.round(plane.alt * 3.281);
    const vsi = Math.round(plane.vspeed * 196.85);
    // Speed, left.
    glassPanel(20, 20, 170, 86);
    plainText('SPEED', 34, 44, 13, PALETTE.hudFrame, 'left');
    text(spdLabel(knots), 34, 82, 34, PALETTE.hudText, 'left');
    plainText('KT', 150, 82, 16, PALETTE.hudAmber, 'left');
    // Throttle bar under speed.
    context.fillStyle = 'rgba(255,255,255,0.14)';
    context.fillRect(34, 92, 142, 6);
    context.fillStyle = plane.engineOut ? PALETTE.hudRed : PALETTE.hudGreen;
    context.fillRect(34, 92, 142 * plane.throttle, 6);
    // Altitude, right.
    glassPanel(FIELD.width - 190, 20, 170, 86);
    plainText('ALTITUDE', FIELD.width - 176, 44, 13, PALETTE.hudFrame, 'left');
    text(altLabel(feet), FIELD.width - 176, 82, 34, PALETTE.hudText, 'left');
    plainText('FT', FIELD.width - 44, 82, 16, PALETTE.hudAmber, 'left');
    plainText(`VSI ${vsi >= 0 ? '+' : ''}${vsi} FT/MIN`, FIELD.width - 176, 100, 12, vsi < -600 ? PALETTE.hudRed : PALETTE.muted, 'left');
    // On the title screen the compass tape would sit under the title banner,
    // so the banner shows the mission instead and the tape stays hidden.
    if (!opts?.title) drawCompass(state);
    // Attitude indicator, bottom left: a lit glass ball with horizon and pitch ladder.
    const ax = 106;
    const ay = FIELD.height - 106;
    const ar = 62;
    glassPanel(ax - 86, ay - 86, 172, 172);
    context.save();
    context.beginPath();
    context.arc(ax, ay, ar, 0, Math.PI * 2);
    context.clip();
    context.translate(ax, ay);
    context.rotate(-plane.bank * DEG);
    const pitchPx = clamp(plane.pitch, -20, 20) * 2.2;
    context.translate(0, pitchPx);
    context.fillStyle = '#2f6db3';
    context.fillRect(-ar, -ar, ar * 2, ar);
    context.fillStyle = '#8a6a42';
    context.fillRect(-ar, 0, ar * 2, ar);
    context.strokeStyle = '#ffffff';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(-ar, 0);
    context.lineTo(ar, 0);
    context.stroke();
    for (const p of [-10, 10]) {
      context.beginPath();
      context.moveTo(-18, -p * 2.2);
      context.lineTo(18, -p * 2.2);
      context.stroke();
    }
    context.restore();
    context.save();
    context.beginPath();
    context.arc(ax, ay, ar, 0, Math.PI * 2);
    context.clip();
    context.strokeStyle = PALETTE.hudAmber;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(ax - 26, ay);
    context.lineTo(ax - 6, ay);
    context.moveTo(ax + 6, ay);
    context.lineTo(ax + 26, ay);
    context.stroke();
    context.fillStyle = PALETTE.hudAmber;
    context.beginPath();
    context.arc(ax, ay, 4, 0, Math.PI * 2);
    context.fill();
    context.restore();
    context.strokeStyle = PALETTE.hudFrame;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(ax, ay, ar, 0, Math.PI * 2);
    context.stroke();
    plainText('ATTITUDE', ax, ay + ar + 18, 12, PALETTE.hudFrame, 'center');
    // Fuel gauge, bottom right.
    const fx = FIELD.width - 206;
    const fy = FIELD.height - 192;
    glassPanel(fx, fy, 186, 172);
    plainText('FUEL', fx + 16, fy + 26, 13, PALETTE.hudFrame, 'left');
    const fuelColor = plane.engineOut || plane.fuel < 20 ? PALETTE.hudRed : plane.fuel < 45 ? PALETTE.hudAmber : PALETTE.hudGreen;
    text(`${Math.round(plane.fuel)}%`, fx + 16, fy + 62, 30, fuelColor, 'left');
    context.fillStyle = 'rgba(255,255,255,0.14)';
    context.fillRect(fx + 16, fy + 76, 154, 12);
    context.fillStyle = fuelColor;
    context.fillRect(fx + 16, fy + 76, 154 * (plane.fuel / 100), 12);
    plainText(plane.engineOut ? 'ENGINE OUT — GLIDE' : plane.fuel < 20 ? 'LOW FUEL' : 'FLOW NORMAL', fx + 16, fy + 110, 12, fuelColor, 'left');
    plainText(`THR ${Math.round(plane.throttle * 100)}%`, fx + 16, fy + 132, 12, PALETTE.muted, 'left');
    plainText('FLAPS UP · GEAR DOWN', fx + 16, fy + 152, 12, PALETTE.muted, 'left');
    // Mission panel, bottom centre — hidden on the end screens, where the
    // panel already shows the mission and the score (the two used to overlap).
    if (!opts?.over) {
      const ring = state.rings[state.ringIndex];
      const target = ring ? `RING ${state.ringIndex + 1}/${state.rings.length}` : 'LAND ON THE STRIP';
      const dist = ring
        ? Math.round(Math.hypot(ring.x - plane.x, ring.z - plane.z))
        : Math.max(0, Math.round(state.runwayZ - plane.z));
      glassPanel(CX - 170, FIELD.height - 64, 340, 44);
      plainText(state.mission.name.toUpperCase(), CX - 154, FIELD.height - 34, 13, PALETTE.hudFrame, 'left');
      plainText(`${target} · ${dist} m`, CX + 154, FIELD.height - 34, 13, PALETTE.hudAmber, 'right');
      text(scoreLabel(state.score), CX, FIELD.height - 84, 22, PALETTE.hudText, 'center');
      plainText('SCORE', CX, FIELD.height - 102, 11, PALETTE.hudFrame, 'center');
    }
    // Warnings, flashing under the compass.
    const warn = state.warnings;
    if (warn.pullUp || warn.stall || warn.lowFuel) {
      const flash = Math.floor(time * 3) % 2 === 0;
      const msg = warn.pullUp ? '⚠ PULL UP' : warn.stall ? '⚠ STALL — NOSE DOWN, FULL THROTTLE' : '⚠ LOW FUEL';
      if (flash) text(msg, CX, 116, 24, PALETTE.hudRed, 'center');
    }
    // Flight-path marker: where the nose is pointed, just above the plane.
    const horizonY = horizonYFor(state);
    const markerY = horizonY + 27;
    context.strokeStyle = PALETTE.hudGreen;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(CX, markerY, 10, 0, Math.PI * 2);
    context.stroke();
    context.beginPath();
    context.moveTo(CX - 16, markerY);
    context.lineTo(CX - 8, markerY);
    context.moveTo(CX + 8, markerY);
    context.lineTo(CX + 16, markerY);
    context.moveTo(CX, markerY - 16);
    context.lineTo(CX, markerY - 8);
    context.stroke();
  }

  function drawFloaters(floaters) {
    for (const f of floaters) {
      context.globalAlpha = clamp(f.life / f.maxLife, 0, 1);
      text(f.text, f.x, f.y, 30, f.color, 'center');
      context.globalAlpha = 1;
    }
  }

  function drawTouchControls(ui) {
    // On-screen touch controls, drawn on the canvas so they scale with the
    // game: a stick bottom-left (bank + pitch), a throttle slider
    // bottom-right, and a pause button top-right. They only appear after the
    // first touch, so mouse/keyboard players never see them.
    const t = ui.touch;
    if (!t || !t.isTouch) return;
    // Stick: base ring and knob.
    const sx = 170;
    const sy = FIELD.height - 300;
    const sr = 95;
    context.fillStyle = 'rgba(10, 18, 30, 0.45)';
    context.beginPath();
    context.arc(sx, sy, sr, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = 'rgba(143, 184, 216, 0.7)';
    context.lineWidth = 2;
    context.stroke();
    const kx = sx + t.stick.x * (sr - 30);
    const ky = sy + t.stick.y * (sr - 30);
    context.fillStyle = 'rgba(234, 244, 255, 0.85)';
    context.beginPath();
    context.arc(kx, ky, 30, 0, Math.PI * 2);
    context.fill();
    plainText('STICK', sx, sy + sr + 22, 13, PALETTE.hudFrame, 'center');
    // Throttle slider: track, fill from the bottom, thumb, percent.
    const tx = FIELD.width - 140;
    const ty0 = FIELD.height - 460;
    const th = 240;
    context.fillStyle = 'rgba(10, 18, 30, 0.45)';
    roundRect(tx - 27, ty0, 54, th, 12);
    context.fill();
    context.strokeStyle = 'rgba(143, 184, 216, 0.7)';
    context.lineWidth = 2;
    context.stroke();
    const fillH = th * t.throttle;
    context.fillStyle = PALETTE.hudGreen;
    context.fillRect(tx - 21, ty0 + th - fillH, 42, fillH);
    const thumbY = ty0 + th - fillH;
    context.fillStyle = PALETTE.hudText;
    context.beginPath();
    context.arc(tx, thumbY, 20, 0, Math.PI * 2);
    context.fill();
    plainText('THR', tx, ty0 - 12, 13, PALETTE.hudFrame, 'center');
    plainText(`${Math.round(t.throttle * 100)}%`, tx, ty0 + th + 22, 13, PALETTE.hudText, 'center');
    // Pause button, top-right below the altitude panel.
    const px = FIELD.width - 60;
    const py = 170;
    context.fillStyle = 'rgba(10, 18, 30, 0.55)';
    context.beginPath();
    context.arc(px, py, 34, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = 'rgba(143, 184, 216, 0.7)';
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = PALETTE.hudText;
    context.fillRect(px - 11, py - 12, 8, 24);
    context.fillRect(px + 3, py - 12, 8, 24);
  }

  function drawPanel(title, lines, prompt, footer) {
    const w = 660;
    const h = 150 + lines.length * 32 + 64;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    // On a tall portrait field the panel scales up so its text stays readable.
    const panelScale = FIELD.height > 1000 ? 1.5 : 1;
    context.save();
    context.translate(FIELD.width / 2, FIELD.height / 2);
    context.scale(panelScale, panelScale);
    context.translate(-FIELD.width / 2, -FIELD.height / 2);
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, w, h, 14);
    context.fill();
    context.strokeStyle = PALETTE.hudFrame;
    context.lineWidth = 1.5;
    context.stroke();
    text(title, FIELD.width / 2, y + 66, 46, PALETTE.text, 'center');
    for (let i = 0; i < lines.length; i += 1) {
      plainText(lines[i], FIELD.width / 2, y + 116 + i * 32, 20, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + h - 34, 22, PALETTE.hudAmber, 'center');
    if (footer) plainText(footer, FIELD.width / 2, y + h - 8, 13, PALETTE.muted, 'center');
    context.restore();
  }

  function drawTitleBanner(best) {
    // A compact banner across the top: title, tagline, the three missions on
    // one line, the controls and the prompt — small enough that the plane on
    // the strip and the runway ahead stay visible below it. The old full
    // panel hid both, so the cover showed a menu instead of the game.
    const w = 860;
    const h = 196;
    const x = (FIELD.width - w) / 2;
    const y = 24;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, w, h, 14);
    context.fill();
    context.strokeStyle = PALETTE.hudFrame;
    context.lineWidth = 1.5;
    context.stroke();
    text('SKYLINE RUN', FIELD.width / 2, y + 50, 42, PALETTE.text, 'center');
    plainText('A bush plane, a valley, and a strip to bring her home.', FIELD.width / 2, y + 82, 18, PALETTE.muted, 'center');
    plainText('1 · Ring Run — 8 rings  ·  2 · Canyon Run — 10 low gates  ·  3 · Island Hop — 6 rings', FIELD.width / 2, y + 112, 17, PALETTE.text, 'center');
    plainText('↑ ↓ pitch · ← → bank · W / S throttle · P pause · M mute · Mouse: hold and steer', FIELD.width / 2, y + 140, 15, PALETTE.muted, 'center');
    text('Press 1, 2 or 3 to fly — or Space for Ring Run', FIELD.width / 2, y + 174, 21, PALETTE.hudAmber, 'center');
    if (best > 0) plainText(`Best score ${best}`, FIELD.width / 2, y + h - 8, 12, PALETTE.muted, 'center');
  }

  /** Paint one frame: the world, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best, ui) {
    const time = ui.time;
    const plane = state.plane;
    const dt = clamp(time - lastCamTime, 0, 0.1);
    lastCamTime = time;
    // Ease the horizon line toward its target once per frame; every caller
    // below (world, plane, HUD marker) reads this same eased value through
    // horizonYFor(), so the horizon can never bob between them.
    const horizonTarget = horizonYTarget(state);
    if (easedHorizonY === null) easedHorizonY = horizonTarget;
    else easedHorizonY += (horizonTarget - easedHorizonY) * Math.min(1, dt * 4);
    const horizonY = easedHorizonY;
    // Backdrop: only visible where the rotated world leaves a corner bare
    // (steep bank on a tall phone field, or ground quads dropped right by
    // the camera) — a sky-above / valley-green-below gradient split at the
    // horizon, so a bare corner reads as sky or ground instead of a dark
    // navy triangle. The old solid navy backdrop is what made the banked
    // corners look broken on video.
    const t = clamp((view.y + horizonY * view.scale) / Math.max(1, canvas.height), 0.05, 0.95);
    const bg = context.createLinearGradient(0, 0, 0, canvas.height);
    bg.addColorStop(0, PALETTE.skyDeep);
    bg.addColorStop(t * 0.6, PALETTE.skyMid);
    bg.addColorStop(t, PALETTE.horizonGlow);
    bg.addColorStop(Math.min(0.98, t + 0.08), '#6d8f4c');
    bg.addColorStop(1, '#46632f');
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = bg;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    // The world does not roll with the bank and the HUD stays level. The
    // camera roll is 0 (the horizon is dead level) and the camera yaw eases
    // toward the plane's heading, so the world drifts gently when he steers
    // and settles when he lets go — the plane does the banking instead.
    camBank += (0 - camBank) * Math.min(1, dt * 5);
    if (camHeading === null) camHeading = plane.heading;
    camHeading += angleDiff(plane.heading, camHeading) * Math.min(1, dt * 2.5);
    context.save();
    context.translate(CX, horizonY);
    context.rotate(-camBank * DEG);
    context.translate(-CX, -horizonY);
    const proj = makeProjector(state, horizonY);
    drawSky(state, horizonY);
    drawRidges(state, horizonY);
    drawGround(state, proj, horizonY, time);
    drawCloudShadows(state, proj, time);
    drawPlaneShadow(state, proj);
    // No dirt road in the canyon: a road would climb the bare rock walls.
    if (state.mission.wallHeight === 0) drawRoad(state, proj);
    drawRunwayMarkings(state, proj);
    drawRunwayProps(state, proj, time);
    drawClouds(state, proj, time);
    drawBalloons(state, proj, time);
    drawBirds(state, proj, time);
    drawRings(state, proj, time, screen === SCREEN_PLAY || screen === SCREEN_TITLE);
    drawSmoke(state, proj);
    context.restore();
    // Vignette: a soft darkening at the corners, so the frame reads as a
    // camera looking into a valley instead of a flat poster.
    const vg = context.createRadialGradient(CX, FIELD.height * 0.5, FIELD.height * 0.42, CX, FIELD.height * 0.5, FIELD.height * 0.88);
    vg.addColorStop(0, 'rgba(10, 16, 28, 0)');
    vg.addColorStop(1, 'rgba(10, 16, 28, 0.16)');
    context.fillStyle = vg;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    drawPlane(state, time);
    drawSpeedLines(state);
    drawTouchControls(ui);
    if (screen === SCREEN_TITLE) {
      // The cover: instruments lit over the world, the banner on top — the
      // plane on the strip and the runway ahead stay in frame.
      drawHud(state, time, { title: true });
      drawTitleBanner(best);
      return;
    }
    drawHud(state, time, screen === SCREEN_OVER ? { over: true } : null);
    drawFloaters(ui.floaters);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The valley will wait for you.'], 'Press P to keep flying');
    } else if (screen === SCREEN_OVER) {
      if (state.phase === 'done' || state.phase === 'rollout') {
        const l = state.landing;
        const lines = [
          `Mission complete — ${state.mission.name}`,
          `Rings flown ${state.ringsPassed} of ${state.rings.length} · Score ${state.score}`,
          l ? `Landing ${l.total} · centreline +${l.centerBonus} · soft +${l.softBonus} · fuel +${l.fuelBonus} · time +${l.timeBonus}` : '',
          `Best ${Math.max(best, state.score)}`,
        ];
        drawPanel('MISSION COMPLETE', lines, 'Press Space to fly again');
      } else {
        const lines = [
          state.crashReason || 'The flight ended in the valley.',
          `Rings flown ${state.ringsPassed} of ${state.rings.length} · Score ${state.score}`,
          'The SR-7 is tough — she will fly again.',
        ];
        drawPanel('DOWN IN THE VALLEY', lines, 'Press Space to try again');
      }
    }
  }

  // Phones hide/show the browser chrome while you play, which fires resize
  // with a small height-only change — re-laying out then jumps the whole
  // world mid-flight. Ignore those; a real rotation changes the width.
  let lastResizeW = 0;
  let lastResizeH = 0;
  function guardedResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (lastResizeW !== 0 && w === lastResizeW && Math.abs(h - lastResizeH) < lastResizeH * 0.15) return;
    resize();
  }
  resize();
  window.addEventListener('resize', guardedResize);
  return { draw };
}
