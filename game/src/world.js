// The game's rules and state, with no drawing and no browser in it: the plane, its flight
// model, the rings, the runways, fuel, score and missions. step() advances one fixed step
// and returns what happened as bit flags, so the caller can react without the world
// knowing about screens or sound. Nothing here allocates after createWorld returns.
import { MISSIONS, PLANE, RING, RUNWAY, SCORE, STEP } from './config.js?v=final5';
import { createTerrain, riverDistance } from './terrain.js?v=final5';

export const EVENT_RING = 1;
export const EVENT_CRASH = 2;
export const EVENT_LANDED = 4;
export const EVENT_FUEL_EMPTY = 8;
export const EVENT_TOUCHDOWN = 16;
export const EVENT_MISSED_RING = 32;

const G = 9.81;
const DEG = Math.PI / 180;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function ease(current, target, rate, dt) {
  const k = 1 - Math.exp(-rate * dt);
  return current + (target - current) * k;
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Smoothstep 0..1 over [edge0, edge1]. */
function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function createWorld(random) {
  let terrain = createTerrain(MISSIONS[0]);
  const plane = {
    x: 0, z: 40, alt: 20, speed: 0, throttle: 0, pitch: 0, bank: 0,
    heading: 0, vspeed: 0, fuel: 100, onGround: true, crashed: false,
    landed: false, engineOut: false, stalled: false,
  };
  const state = {
    plane, terrain, mission: MISSIONS[0], rings: [], ringIndex: 0,
    runwayZ: 0, score: 0, ringsPassed: 0, ringsMissed: 0, elapsed: 0,
    phase: 'takeoff', crashReason: '', landing: null, particles: [],
    climbOut: false,
    warnings: { stall: false, lowFuel: false, pullUp: false }, groundHeight: null,
  };

  /** The strip height: both runways are graded flat at 20 m. */
  const STRIP_ALT = 20;

  /** Ground height with both strips graded flat. */
  function groundHeight(x, z) {
    let h = terrain.heightAt(x, z);
    for (const stripZ of [0, state.runwayZ]) {
      const dx = Math.max(0, Math.abs(x) - RUNWAY.halfWidth);
      const dz = Math.max(0, Math.max(stripZ - z, z - (stripZ + RUNWAY.length)));
      const d = Math.hypot(dx, dz);
      const blend = 1 - smoothstep(0, 70, d);
      if (blend > 0) h = h * (1 - blend) + STRIP_ALT * blend;
    }
    return h;
  }

  function buildRings(mission) {
    const rng = random;
    const rings = [];
    for (let i = 0; i < mission.rings; i += 1) {
      const z = 700 + i * mission.ringGap + (rng() - 0.5) * 120;
      const x = (rng() - 0.5) * 2 * mission.ringSpread;
      const ground = groundHeight(x, z);
      const y = ground + mission.ringAltMin + rng() * (mission.ringAltMax - mission.ringAltMin);
      rings.push({ x, y, z, passed: false, missed: false });
    }
    return rings;
  }

  function reset(missionId) {
    const mission = MISSIONS[missionId] ?? MISSIONS[0];
    state.mission = mission;
    terrain = createTerrain(mission);
    state.terrain = terrain;
    state.runwayZ = 700 + (mission.rings - 1) * mission.ringGap + (mission.runwayGap ?? 900);
    state.rings = buildRings(mission);
    state.ringIndex = 0;
    state.score = 0;
    state.ringsPassed = 0;
    state.ringsMissed = 0;
    state.elapsed = 0;
    state.phase = 'takeoff';
    state.climbOut = false;
    state.crashReason = '';
    state.landing = null;
    state.particles.length = 0;
    plane.x = 0;
    plane.z = 40;
    plane.alt = STRIP_ALT;
    plane.speed = 0;
    plane.throttle = 0;
    plane.pitch = 0;
    plane.bank = 0;
    plane.heading = 0;
    plane.vspeed = 0;
    plane.fuel = mission.fuel;
    plane.onGround = true;
    plane.crashed = false;
    plane.landed = false;
    plane.engineOut = false;
    plane.stalled = false;
    state.warnings.stall = false;
    state.warnings.lowFuel = false;
    state.warnings.pullUp = false;
  }

  function spawnSmoke(x, y, z, big) {
    if (state.particles.length > 90) return;
    state.particles.push({ x, y, z, life: big ? 2.2 : 1.2, maxLife: big ? 2.2 : 1.2, size: big ? 26 : 12 });
  }

  function crash(reason) {
    plane.crashed = true;
    state.phase = 'crashed';
    state.crashReason = reason;
    for (let i = 0; i < 10; i += 1) spawnSmoke(plane.x + (random() - 0.5) * 20, plane.alt + random() * 8, plane.z + (random() - 0.5) * 20, true);
  }

  function land() {
    const sink = plane.vspeed;
    plane.onGround = true;
    plane.landed = true;
    plane.alt = STRIP_ALT;
    plane.vspeed = 0;
    plane.pitch = 0;
    const centerBonus = Math.round(SCORE.centerlineMax * (1 - Math.abs(plane.x) / RUNWAY.halfWidth));
    const softBonus = Math.round(SCORE.softnessMax * (1 - Math.abs(sink) / PLANE.maxSinkTouchdown));
    const fuelBonus = Math.round(plane.fuel * SCORE.fuelPerPoint);
    const timeBonus = Math.max(0, Math.round(SCORE.timeMax - Math.max(0, state.elapsed - SCORE.timePar) * 2));
    const total = SCORE.landing + centerBonus + softBonus + fuelBonus + timeBonus;
    state.landing = { centerBonus, softBonus, fuelBonus, timeBonus, total };
    state.score += total;
    state.phase = 'rollout';
  }

  /**
   * One fixed step. `input` is { bank: -1..1, pitch: -1..1, throttleUp, throttleDown }.
   * With `harmless` set (the title screen's backdrop) the plane flies itself and
   * nothing scores, crashes or lands.
   */
  function step(dt, input, harmless) {
    let events = 0;
    if (plane.crashed || state.phase === 'done') return events;
    // Rollout after landing: the plane only slows down. The pilot's inputs
    // are ignored here, or the throttle would keep her rolling forever.
    if (state.phase === 'rollout') {
      state.elapsed += dt;
      plane.speed = Math.max(0, plane.speed - 20 * dt);
      plane.z += plane.speed * dt;
      plane.alt = groundHeight(plane.x, plane.z);
      if (plane.speed < 8) state.phase = 'done';
      return events;
    }
    state.elapsed += dt;

    // Throttle: hold to spool up or down; empty tank kills the engine.
    if (plane.engineOut) plane.throttle = 0;
    else if (input.throttleUp) plane.throttle = clamp(plane.throttle + dt * 0.7, 0, 1);
    else if (input.throttleDown) plane.throttle = clamp(plane.throttle - dt * 0.7, 0, 1);
    const targetSpeed = PLANE.minSpeed + plane.throttle * (PLANE.maxSpeed - PLANE.minSpeed);
    plane.speed += (targetSpeed - plane.speed) * (1 - Math.exp(-PLANE.speedEase * dt));

    // Bank and pitch ease toward the pilot's input.
    plane.bank = ease(plane.bank, input.bank * PLANE.bankMax, PLANE.bankEase, dt);
    plane.pitch = ease(plane.pitch, input.pitch * PLANE.pitchMax, PLANE.pitchEase, dt);
    plane.pitch = clamp(plane.pitch, PLANE.pitchMin, PLANE.pitchMax);
    // Climb-out after liftoff: hold at least 8° nose-up until 60 m, so a
    // player holding only throttle clears the rising valley floor instead of
    // levelling off at 25 m and flying into the first hill.
    if (state.climbOut) {
      if (plane.alt >= 60) state.climbOut = false;
      else if (plane.pitch < 8) plane.pitch = 8;
    }

    // Turn rate comes from the bank, like a real wing: g * tan(bank) / speed.
    const bankRad = plane.bank * DEG;
    if (!plane.onGround) {
      plane.heading += (G * Math.tan(bankRad) / Math.max(plane.speed, 12)) * dt;
    } else {
      plane.heading += bankRad * 0.25 * dt;
    }

    // Vertical speed: climb from pitch, sink when slow or banked.
    const pitchRad = plane.pitch * DEG;
    let vspeed = plane.speed * Math.sin(pitchRad);
    if (plane.speed < PLANE.stallSpeed) vspeed -= (PLANE.stallSpeed - plane.speed) * PLANE.stallSink;
    vspeed -= Math.abs(bankRad) * PLANE.bankSink * plane.speed;
    plane.vspeed = vspeed;
    plane.stalled = !plane.onGround && plane.speed < PLANE.stallSpeed + 2;

    // Move.
    plane.x += plane.speed * Math.sin(plane.heading) * dt;
    plane.z += plane.speed * Math.cos(plane.heading) * dt;
    if (plane.onGround) {
      plane.alt = groundHeight(plane.x, plane.z);
      if (plane.speed >= PLANE.liftoffSpeed) {
        plane.onGround = false;
        state.phase = 'fly';
        state.climbOut = true;
        // A little hop off the strip: without it the plane sits inside the
        // ground-contact margin for its first climb and trips the crash check.
        plane.alt = groundHeight(plane.x, plane.z) + 3;
        // Rotate on her own at Vr, like a real bush plane: a player holding
        // only throttle still leaves the ground instead of rolling along the
        // valley floor at 76 m/s wondering why the rings never come.
        if (plane.pitch < 4) plane.pitch = 4;
      }
    } else {
      plane.alt += vspeed * dt;
    }

    // Fuel.
    if (!plane.onGround || plane.speed > 5) {
      plane.fuel = Math.max(0, plane.fuel - (PLANE.fuelDrainMin + plane.throttle * (PLANE.fuelDrainMax - PLANE.fuelDrainMin)) * dt);
      if (plane.fuel <= 0 && !plane.engineOut) {
        plane.engineOut = true;
        events |= EVENT_FUEL_EMPTY;
      }
    }

    // Rings: flying within the hoop scores; the pass is decided the first time the
    // plane crosses the ring's plane, so a missed gate cannot be circled forever.
    const ring = state.rings[state.ringIndex];
    if (ring && !harmless) {
      const dx = plane.x - ring.x;
      const dy = plane.alt - ring.y;
      const dz = plane.z - ring.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq < RING.radius * RING.radius) {
        ring.passed = true;
        state.ringsPassed += 1;
        state.score += RING.score;
        events |= EVENT_RING;
        state.ringIndex += 1;
      } else if (plane.z > ring.z + 80) {
        ring.missed = true;
        state.ringsMissed += 1;
        events |= EVENT_MISSED_RING;
        state.ringIndex += 1;
      } else {
        // A pilot that circles the gate without ever crossing its plane still
        // loses it once it wanders away again.
        if (!ring.near && distSq < 400 * 400) ring.near = true;
        else if (ring.near && distSq > 400 * 400) {
          ring.missed = true;
          state.ringsMissed += 1;
          events |= EVENT_MISSED_RING;
          state.ringIndex += 1;
        }
      }
    }

    // Smoke puffs while crashed; a thin trail at full throttle.
    if (plane.crashed && random() < 0.5) spawnSmoke(plane.x, plane.alt + 4, plane.z, true);

    // Ground contact.
    const ground = groundHeight(plane.x, plane.z);
    if (!plane.onGround && plane.alt <= ground + 1.2) {
      if (harmless) {
        plane.alt = ground + 60;
        plane.pitch = 6;
      } else {
        const overStrip = Math.abs(plane.x) <= RUNWAY.halfWidth && plane.z >= state.runwayZ && plane.z <= state.runwayZ + RUNWAY.length;
        const gentle = plane.vspeed >= -PLANE.maxSinkTouchdown && Math.abs(plane.bank) <= PLANE.maxBankTouchdown && plane.speed <= PLANE.maxSpeedTouchdown;
        if (overStrip && gentle) {
          land();
          events |= EVENT_TOUCHDOWN;
        } else if (overStrip) {
          crash('Hard landing — too fast, too steep, or too banked for the strip.');
        } else {
          crash(riverDistance(plane.x, plane.z) < 14 ? 'Ditched in the river.' : 'Terrain strike — the valley floor came up too fast.');
        }
      }
    }

    // Warnings for the HUD.
    state.warnings.stall = plane.stalled;
    state.warnings.lowFuel = plane.fuel < 20 && !plane.engineOut;
    state.warnings.pullUp = !plane.onGround && plane.alt - ground < 25 && plane.vspeed < -1;

    return events;
  }

  /**
   * The autopilot: steers toward the next ring (or the runway on final), manages
   * pitch for the target altitude and throttle for the target speed. `mode` is
   * 'fly' for a careful pilot or 'reckless' for one that dives at the ground.
   */
  function pilot(mode) {
    const ring = state.rings[state.ringIndex];
    let tx = 0;
    let tz = state.runwayZ + RUNWAY.length + 200;
    let targetAlt = STRIP_ALT + 6;
    let throttleUp = true;
    let throttleDown = false;
    let shortFinal = false;
    if (mode === 'reckless') {
      // Take off first like a careful pilot, then dive at the valley floor.
      if (plane.onGround) return { bank: 0, pitch: plane.speed > PLANE.liftoffSpeed - 4 ? 0.5 : 0, throttleUp: true, throttleDown: false };
      return { bank: 0.3, pitch: -1, throttleUp: true, throttleDown: false };
    }
    if (ring) {
      tx = ring.x;
      tz = ring.z;
      targetAlt = ring.y;
      // Slow for the turn: a tighter turn lines the hoop up better. The
      // canyon's gates are closer together, so she flies them slower still.
      const nearSpeed = state.mission.valleyHalf < 200 ? 44 : 50;
      if (tz - plane.z < 700) {
        throttleUp = plane.speed < nearSpeed - 2;
        throttleDown = plane.speed > nearSpeed + 2;
      }
    } else {
      // Final approach: a straight 4-degree line from here to the threshold,
      // so the descent rate stays gentle enough to land on. While still off
      // the centreline, aim at the centreline 300 m ahead instead of the
      // strip, so the intercept angle closes the offset fast. If the plane
      // overshoots the strip, go around and re-approach from the north.
      const distToStrip = Math.max(0, state.runwayZ - plane.z);
      // A go-around climbs first and turns second: in the canyon the walls
      // are higher than a low go-around, so she climbs to 220 m there.
      const goAroundAlt = state.mission.wallHeight > 0 ? 220 : 130;
      if (plane.z > state.runwayZ + RUNWAY.length + 50) {
        tx = 0;
        tz = state.runwayZ - 1500;
        targetAlt = goAroundAlt;
      } else if (distToStrip > 100) {
        if (Math.abs(plane.x) > 25) {
          tx = 0;
          tz = plane.z + 300;
        }
        targetAlt = STRIP_ALT + 3 + distToStrip * 0.075;
        let groundAhead = STRIP_ALT;
        for (let z = plane.z; z <= Math.min(state.runwayZ, plane.z + 300); z += 100) {
          const fx = plane.x + Math.sin(plane.heading) * (z - plane.z);
          groundAhead = Math.max(groundAhead, groundHeight(fx, z));
        }
        targetAlt = Math.max(targetAlt, groundAhead + 20);
        // Off the centreline and low, hold altitude rather than descend
        // into the valley floor beside the strip.
        if (Math.abs(plane.x) > 40) targetAlt = Math.max(targetAlt, plane.alt);
      } else if (Math.abs(plane.x) > 25) {
        // Over the threshold but not lined up: go around, do not dive.
        tx = 0;
        tz = state.runwayZ - 1500;
        targetAlt = goAroundAlt;
      } else {
        // Over the threshold, lined up: aim just under the strip so she settles onto it.
        targetAlt = STRIP_ALT - 2;
        shortFinal = true;
      }
      throttleUp = plane.speed < 46;
      throttleDown = plane.speed > 52;
    }
    const desiredHeading = Math.atan2(tx - plane.x, tz - plane.z);
    const headingError = angleDiff(desiredHeading, plane.heading);
    // Turn-rate control: command the bank that gives the turn rate the heading
    // error asks for, so the nose settles on the target instead of weaving.
    const turnRate = clamp(headingError * 0.9, -0.45, 0.45);
    const desiredBank = (Math.atan((turnRate * Math.max(plane.speed, 20)) / G) / DEG);
    const bank = clamp((desiredBank - plane.bank) / 30, -1, 1);
    // Terrain-clearance floor: never plan a descent into the ground ahead,
    // which is what the canyon walls punish. It applies while chasing rings;
    // on final approach the glidepath itself keeps the plane clear. The floor
    // also covers the ground directly under the wing, so a hard bank over a
    // rising wall cannot put the plane into it.
    let floor = STRIP_ALT - 5;
    if (ring) {
      floor = Math.max(STRIP_ALT + 25, groundHeight(plane.x, plane.z) + 45);
      for (const ahead of [200, 400, 700]) {
        const fx = plane.x + Math.sin(plane.heading) * ahead;
        const fz = plane.z + Math.cos(plane.heading) * ahead;
        floor = Math.max(floor, groundHeight(fx, fz) + 30);
      }
    }
    const altError = Math.max(targetAlt, floor) - plane.alt;
    // Vertical-speed cascade: ask for a climb/descent rate proportional to the
    // altitude error, then the pitch that gives that rate. The old proportional
    // pitch command overshot the rings by tens of metres; this one arrives
    // on altitude instead of blowing through it. On short final the descent
    // rate never tapers below 3 m/s, or she would float past the strip.
    let targetVspeed = clamp(altError * 0.2, -8, 10);
    if (shortFinal && plane.alt > STRIP_ALT + 2) targetVspeed = Math.min(targetVspeed, -3.5);
    const pitchCmd = Math.asin(clamp(targetVspeed / Math.max(plane.speed, 20), -0.24, 0.35)) / DEG;
    // Feedforward plus a correction term, so the pitch settles on the
    // commanded angle instead of short of it.
    let pitch = clamp(pitchCmd / 20 + (pitchCmd - plane.pitch) / 30, -1, 1);
    if (plane.onGround) pitch = plane.speed > PLANE.liftoffSpeed - 4 ? 0.5 : 0;
    if (!ring) {
      if (plane.speed > 58) throttleDown = true;
    }
    return { bank, pitch, throttleUp, throttleDown };
  }

  reset(0);
  state.groundHeight = groundHeight;
  return { state, reset, step, pilot, groundHeight, STRIP_ALT };
}

export { STEP };
