// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred. The world is drawn in a chase
// view from behind the plane: the camera rolls with the bank, so the horizon tilts
// while the plane stays near level, and the ground is projected quad by quad from
// the terrain's own height function. The HUD and panels are drawn unrotated on top.
import { FIELD, FOCAL, FONT, PALETTE, RING, RUNWAY, VIEW_DISTANCE } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const CX = FIELD.width / 2;
const DEG = Math.PI / 180;

const GROUND_SLICES = 34;
const GROUND_HALF = 900;
/** Ground column edges, dense near the centreline so the 32 m strip reads. */
const GROUND_EDGES = [-900, -450, -220, -110, -56, -28, -14, 0, 14, 28, 56, 110, 220, 450, 900];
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

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();
  const spdLabel = cachedLabel('');
  const altLabel = cachedLabel('');
  const scoreLabel = cachedLabel('');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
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

  function glassPanel(x, y, w, h) {
    context.fillStyle = PALETTE.hudGlass;
    roundRect(x, y, w, h, 10);
    context.fill();
    context.strokeStyle = PALETTE.hudFrame;
    context.lineWidth = 1.5;
    context.stroke();
  }

  /** Project a world point into the rotated chase view. Returns null behind the camera. */
  function makeProjector(state, horizonY) {
    const plane = state.plane;
    const camX = plane.x;
    const camAlt = plane.alt + 7;
    const camZ = plane.z - 16;
    const h = plane.heading;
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
    const grad = context.createLinearGradient(0, 0, 0, FIELD.height);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.45, PALETTE.skyMid);
    grad.addColorStop(0.62, PALETTE.skyLow);
    grad.addColorStop(0.63, PALETTE.horizonGlow);
    grad.addColorStop(1, '#7a6a58');
    context.fillStyle = grad;
    context.fillRect(-40, -40, FIELD.width + 80, FIELD.height + 80);
    // The sun sits low in the west; its screen spot drifts with the heading.
    const headingDeg = ((state.plane.heading / DEG) % 360 + 360) % 360;
    let azDiff = 250 - headingDeg;
    while (azDiff > 180) azDiff -= 360;
    while (azDiff < -180) azDiff += 360;
    const sunX = CX + azDiff * 7.5;
    const sunY = horizonY - 150;
    if (sunX > -200 && sunX < FIELD.width + 200) {
      const glow = context.createRadialGradient(sunX, sunY, 4, sunX, sunY, 150);
      glow.addColorStop(0, PALETTE.sunGlow);
      glow.addColorStop(1, 'rgba(255, 214, 140, 0)');
      context.fillStyle = glow;
      context.fillRect(sunX - 150, sunY - 150, 300, 300);
      context.fillStyle = PALETTE.sun;
      context.beginPath();
      context.arc(sunX, sunY, 30, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawRidges(state, horizonY) {
    const headingDeg = ((state.plane.heading / DEG) % 360 + 360) % 360;
    for (let layer = 0; layer < 2; layer += 1) {
      const far = layer === 0;
      const color = far ? PALETTE.mountainFar : PALETTE.mountainNear;
      const base = far ? 92 : 52;
      const shift = (headingDeg / 360) * FIELD.width * (far ? 0.35 : 0.7);
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(-40, horizonY + 2);
      for (let x = -40; x <= FIELD.width + 40; x += 16) {
        const u = (((x + shift) % FIELD.width) + FIELD.width) % FIELD.width / FIELD.width;
        const h = state.terrain.ridgeHeight(u, layer) * (far ? 1 : 0.62);
        context.lineTo(x, horizonY + 2 - base - h * 0.5);
      }
      context.lineTo(FIELD.width + 40, horizonY + 2);
      context.closePath();
      context.fill();
    }
  }

  function stripColor(wx, wz, state) {
    if (Math.abs(wx) <= RUNWAY.halfWidth) {
      if ((wz >= 0 && wz <= RUNWAY.length) || (wz >= state.runwayZ && wz <= state.runwayZ + RUNWAY.length)) {
        if (Math.abs(wx) <= 1.6 && Math.floor(wz / 34) % 2 === 0) return PALETTE.runwayMark;
        return PALETTE.runway;
      }
    }
    return null;
  }

  function drawGround(state, proj, horizonY) {
    const groundHeight = state.groundHeight;
    const slices = [];
    for (let i = 0; i < GROUND_SLICES; i += 1) {
      const t = i / (GROUND_SLICES - 1);
      slices.push(10 + (VIEW_DISTANCE - 10) * t * t);
    }
    for (let s = slices.length - 1; s >= 0; s -= 1) {
      const f0 = slices[s];
      const f1 = s + 1 < slices.length ? slices[s + 1] : f0 * 1.12;
      for (let c = 0; c < GROUND_EDGES.length - 1; c += 1) {
        const r0 = GROUND_EDGES[c];
        const r1 = GROUND_EDGES[c + 1];
        const mid = proj.world((r0 + r1) / 2, (f0 + f1) / 2);
        const corners = [];
        let ok = true;
        for (const [r, f] of [[r0, f0], [r1, f0], [r1, f1], [r0, f1]]) {
          const w = proj.world(r, f);
          const g = groundHeight(w.x, w.z);
          const p = proj.point(w.x, g, w.z);
          if (!p) { ok = false; break; }
          corners.push(p);
        }
        if (!ok) continue;
        const strip = stripColor(mid.x, mid.z, state);
        const base = strip ?? state.terrain.groundColor(mid.x, mid.z);
        const fade = clamp((f0 - 200) / (VIEW_DISTANCE - 200), 0, 0.62);
        context.fillStyle = haze(base, fade);
        context.beginPath();
        context.moveTo(corners[0].x, corners[0].y);
        for (let k = 1; k < 4; k += 1) context.lineTo(corners[k].x, corners[k].y);
        context.closePath();
        context.fill();
      }
      // Pines on the near ground: one per hash cell, as small billboards.
      if (f0 < TREE_RANGE) {
        const step = 64;
        for (let wx = Math.floor((proj.camX - 500) / step) * step; wx < proj.camX + 500; wx += step) {
          const cx = Math.floor(wx / step);
          const cz = Math.floor((proj.camZ + f0) / step);
          const size = state.terrain.treeAt(cx, cz);
          if (!size) continue;
          const w = proj.world(wx - proj.camX, f0);
          const g = groundHeight(w.x, w.z);
          if (stripColor(w.x, w.z, state)) continue;
          const p = proj.point(w.x, g, w.z);
          if (!p) continue;
          const hgt = 13 * size * p.s;
          if (hgt < 2 || hgt > 200) continue;
          const wd = hgt * 0.55;
          context.fillStyle = PALETTE.tree;
          context.fillRect(p.x - wd * 0.08, p.y - hgt * 0.25, wd * 0.16, hgt * 0.25);
          context.fillStyle = PALETTE.treeTop;
          context.beginPath();
          context.moveTo(p.x, p.y - hgt);
          context.lineTo(p.x - wd / 2, p.y - hgt * 0.2);
          context.lineTo(p.x + wd / 2, p.y - hgt * 0.2);
          context.closePath();
          context.fill();
        }
      }
    }
  }

  function drawClouds(state, proj) {
    for (const cloud of state.terrain.clouds) {
      const p = proj.point(cloud.x, cloud.y, cloud.z);
      if (!p || p.f > VIEW_DISTANCE) continue;
      const size = cloud.size * p.s * 0.9;
      if (size < 4) continue;
      const alpha = clamp(1 - p.f / VIEW_DISTANCE, 0.25, 0.9);
      context.globalAlpha = alpha;
      context.fillStyle = PALETTE.cloud;
      context.beginPath();
      context.ellipse(p.x, p.y, size, size * 0.36, 0, 0, Math.PI * 2);
      context.ellipse(p.x - size * 0.55, p.y + size * 0.08, size * 0.6, size * 0.26, 0, 0, Math.PI * 2);
      context.ellipse(p.x + size * 0.55, p.y + size * 0.08, size * 0.6, size * 0.26, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = PALETTE.cloudShade;
      context.beginPath();
      context.ellipse(p.x, p.y + size * 0.16, size * 0.85, size * 0.18, 0, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
    }
  }

  function drawRunwayMarkings(state, proj) {
    // Centreline dashes, threshold bars and edge lines, drawn as projected
    // quads on the strip so the runway reads at any distance.
    function markingQuad(x0, z0, x1, z1, color) {
      const corners = [];
      for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) {
        const g = state.groundHeight(x, z);
        const p = proj.point(x, g + 0.15, z);
        if (!p) return;
        corners.push(p);
      }
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(corners[0].x, corners[0].y);
      for (let k = 1; k < 4; k += 1) context.lineTo(corners[k].x, corners[k].y);
      context.closePath();
      context.fill();
    }
    const strips = [0, state.runwayZ];
    for (const stripZ of strips) {
      const zStart = Math.max(stripZ, proj.camZ + 8);
      const zEnd = Math.min(stripZ + RUNWAY.length, proj.camZ + 1800);
      for (let z = Math.floor(zStart / 34) * 34; z < zEnd; z += 34) {
        if (Math.floor(z / 34) % 2 === 0) markingQuad(-1.6, z, 1.6, z + 17, PALETTE.runwayMark);
      }
      // Threshold bars at the strip's start.
      markingQuad(-14, stripZ + 2, 14, stripZ + 9, PALETTE.runwayMark);
      // Edge lines.
      markingQuad(-15, zStart, -13.5, zEnd, 'rgba(242, 242, 232, 0.7)');
      markingQuad(13.5, zStart, 15, zEnd, 'rgba(242, 242, 232, 0.7)');
    }
  }

  function drawRunwayProps(state, proj) {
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
        context.fillStyle = PALETTE.planeBody;
        context.beginPath();
        context.moveTo(p.x, p.y - hgt);
        context.lineTo(p.x + 7 * p.s, p.y - hgt * 0.82);
        context.lineTo(p.x, p.y - hgt * 0.66);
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

  function drawRings(state, proj, time) {
    for (let i = 0; i < state.rings.length; i += 1) {
      const ring = state.rings[i];
      const p = proj.point(ring.x, ring.y, ring.z);
      if (!p || p.f < 70) continue;
      const radius = Math.min(RING.radius * p.s, 420);
      if (radius < 2.5) continue;
      const isNext = i === state.ringIndex;
      const pulse = isNext ? 1 + 0.08 * Math.sin(time * 5) : 1;
      context.save();
      context.globalAlpha = clamp(1.15 - p.f / VIEW_DISTANCE, 0.35, 1);
      if (isNext) {
        context.shadowColor = PALETTE.ringNextGlow;
        context.shadowBlur = 22;
      }
      context.strokeStyle = ring.passed ? PALETTE.ringDone : ring.missed ? '#8b93a3' : PALETTE.ringNext;
      context.lineWidth = Math.max(2, 5 * p.s * 0.4) * pulse;
      if (ring.missed) context.setLineDash([8, 8]);
      context.beginPath();
      context.arc(p.x, p.y, radius * pulse, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
      context.shadowBlur = 0;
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
      if (isNext && p.f < 2200) {
        plainText(`RING ${i + 1}/${state.rings.length} · ${Math.round(p.f)} m`, p.x, p.y + radius + 26, 20, PALETTE.hudAmber, 'center');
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
      context.fillStyle = '#5a5a58';
      context.beginPath();
      context.arc(p.x, p.y, Math.max(2, size), 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
    }
  }

  function drawPlane(state, time) {
    const plane = state.plane;
    const px = CX + plane.bank * 0.35;
    const py = 452;
    const roll = plane.bank * DEG * 0.16;
    context.save();
    context.translate(px, py);
    context.rotate(roll);
    // Soft shadow on the ground far below, when low.
    const ground = state.groundHeight(plane.x, plane.z);
    const heightAbove = plane.alt - ground;
    if (heightAbove < 120 && !plane.onGround) {
      context.globalAlpha = clamp(0.35 - heightAbove / 400, 0.06, 0.35);
      context.fillStyle = '#101418';
      context.beginPath();
      context.ellipse(0, 236 - heightAbove * 0.4, 90, 12, 0, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
    }
    // Wings: wide, slight dihedral, orange-red with cream tips.
    context.fillStyle = PALETTE.planeBody;
    context.beginPath();
    context.moveTo(-34, -6);
    context.lineTo(-168, -30);
    context.lineTo(-172, -12);
    context.lineTo(-34, 16);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(34, -6);
    context.lineTo(168, -30);
    context.lineTo(172, -12);
    context.lineTo(34, 16);
    context.closePath();
    context.fill();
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
    // Fuselage: tapered body, cream top, red belly stripe, seen from behind-above.
    context.fillStyle = PALETTE.planeCream;
    context.beginPath();
    context.moveTo(-30, -52);
    context.quadraticCurveTo(0, -66, 30, -52);
    context.lineTo(38, 62);
    context.quadraticCurveTo(0, 78, -38, 62);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.planeBody;
    context.beginPath();
    context.moveTo(-38, 62);
    context.quadraticCurveTo(0, 78, 38, 62);
    context.lineTo(30, 34);
    context.lineTo(-30, 34);
    context.closePath();
    context.fill();
    // Cabin windows: two lit panes catching the low sun.
    context.fillStyle = PALETTE.planeGlass;
    roundRect(-22, -44, 17, 20, 4);
    context.fill();
    roundRect(5, -44, 17, 20, 4);
    context.fill();
    context.fillStyle = 'rgba(255,255,255,0.55)';
    context.fillRect(-20, -42, 5, 16);
    context.fillRect(7, -42, 5, 16);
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
    // Registration on the fin.
    plainText('SR-7', 4, 44, 11, PALETTE.planeCream, 'center');
    // Nav lights: red left, green right, white tail strobe blinking.
    context.fillStyle = '#ff3b30';
    context.beginPath();
    context.arc(-170, -20, 4, 0, Math.PI * 2);
    context.fill();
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

  function drawHud(state, time) {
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
    drawCompass(state);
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
    // Mission panel, bottom centre.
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
    // Warnings, flashing under the compass.
    const warn = state.warnings;
    if (warn.pullUp || warn.stall || warn.lowFuel) {
      const flash = Math.floor(time * 3) % 2 === 0;
      const msg = warn.pullUp ? '⚠ PULL UP' : warn.stall ? '⚠ STALL — NOSE DOWN, FULL THROTTLE' : '⚠ LOW FUEL';
      if (flash) text(msg, CX, 116, 24, PALETTE.hudRed, 'center');
    }
    // Flight-path marker: where the nose is pointed, just above the plane.
    context.strokeStyle = PALETTE.hudGreen;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(CX, 452 - 108, 10, 0, Math.PI * 2);
    context.stroke();
    context.beginPath();
    context.moveTo(CX - 16, 452 - 108);
    context.lineTo(CX - 8, 452 - 108);
    context.moveTo(CX + 8, 452 - 108);
    context.lineTo(CX + 16, 452 - 108);
    context.moveTo(CX, 452 - 124);
    context.lineTo(CX, 452 - 116);
    context.stroke();
  }

  function drawFloaters(floaters) {
    for (const f of floaters) {
      context.globalAlpha = clamp(f.life / f.maxLife, 0, 1);
      text(f.text, f.x, f.y, 30, f.color, 'center');
      context.globalAlpha = 1;
    }
  }

  function drawPanel(title, lines, prompt, footer) {
    const w = 660;
    const h = 150 + lines.length * 32 + 64;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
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
  }

  /** Paint one frame: the world, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best, ui) {
    const time = ui.time;
    const plane = state.plane;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    const horizonY = FIELD.height * 0.44 - plane.pitch * 5.5;
    // The world rolls with the bank; the HUD stays level.
    context.save();
    context.translate(CX, horizonY);
    context.rotate(-plane.bank * DEG * 0.85);
    context.translate(-CX, -horizonY);
    const proj = makeProjector(state, horizonY);
    drawSky(state, horizonY);
    drawRidges(state, horizonY);
    drawGround(state, proj, horizonY);
    drawRunwayMarkings(state, proj);
    drawRunwayProps(state, proj);
    drawClouds(state, proj);
    drawRings(state, proj, time);
    drawSmoke(state, proj);
    context.restore();
    drawPlane(state, time);
    drawSpeedLines(state);
    if (screen === SCREEN_TITLE) {
      const lines = [
        'A bush plane, a valley, and a strip to bring her home.',
        '1 · Ring Run — 8 rings, then land on Pine Strip',
        '2 · Canyon Run — 10 low gates through the canyon',
        '3 · Island Hop — 6 rings, then land at Lake Strip',
        '',
        '↑ ↓ pitch · ← → bank · W / S throttle · P pause · M mute',
        'Mouse: hold and steer toward the cursor.',
      ];
      drawPanel('SKYLINE RUN', lines, 'Press 1, 2 or 3 to fly — or Space for Ring Run', best > 0 ? `Best score ${best}` : 'Free flight. No fees, no account — just fly.');
      return;
    }
    drawHud(state, time);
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

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
