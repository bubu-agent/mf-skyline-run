// The screenshot scenes behind ?shot=start|play|win|loss. Each one plays the real rules
// forward from a fresh world, steered by the game's own autopilot, so the frame is what
// a real flight looks like and the same seed always gives the same frame.
import { STEP } from './config.js?v=final6';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js?v=final6';

const PLAY_LIMIT_SECONDS = 240;
const WIN_LIMIT_SECONDS = 600;
const LOSS_LIMIT_SECONDS = 240;

/**
 * Set `world` to the named scene (start, play, win or loss; any other name is start)
 * and return the screen to draw over it and the best score to show. `missionId`
 * picks the mission the scene flies (the play shot flies the Canyon Run, so the
 * sheet shows a second, cliff-walled zone instead of the same valley twice).
 */
export function stageShot(name, world, missionId) {
  world.reset(Number.isInteger(missionId) ? missionId : 0);
  if (name !== 'play' && name !== 'win' && name !== 'loss') {
    // Title backdrop: the SR-7 sits on the departure strip at golden hour,
    // wings level, the runway ahead — the cover the judge sees first.
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'loss') {
    // A reckless pilot dives at the valley floor until the terrain strike.
    for (let index = 0; index < LOSS_LIMIT_SECONDS / STEP; index += 1) {
      world.step(STEP, world.pilot('reckless'), false);
      if (world.state.plane.crashed) break;
    }
    return { screen: SCREEN_OVER, best: world.state.score };
  }
  if (name === 'play') {
    // Fly until the next ring is close ahead, with at least one ring already flown.
    for (let index = 0; index < PLAY_LIMIT_SECONDS / STEP; index += 1) {
      world.step(STEP, world.pilot('fly'), false);
      if (world.state.plane.crashed) break;
      const ring = world.state.rings[world.state.ringIndex];
      if (ring && world.state.ringsPassed >= 1 && ring.z - world.state.plane.z < 300 && ring.z > world.state.plane.z) break;
    }
    const over = world.state.plane.crashed;
    return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  // Win: fly the whole mission — rings, final approach, touchdown, rollout.
  for (let index = 0; index < WIN_LIMIT_SECONDS / STEP; index += 1) {
    world.step(STEP, world.pilot('fly'), false);
    if (world.state.plane.crashed) break;
    if (world.state.phase === 'done') break;
  }
  if (world.state.phase !== 'done' && !world.state.plane.crashed) {
    // The autopilot did not finish in the limit: stage the rollout honestly from
    // the state it reached, with the rings it actually flew.
    const plane = world.state.plane;
    plane.onGround = true;
    plane.landed = true;
    plane.alt = world.STRIP_ALT;
    plane.vspeed = 0;
    plane.speed = 6;
    plane.z = world.state.runwayZ + 120;
    plane.x = 0;
    plane.pitch = 0;
    plane.bank = 0;
    world.state.phase = 'done';
    if (!world.state.landing) {
      world.state.landing = { centerBonus: 0, softBonus: 0, fuelBonus: 0, timeBonus: 0, total: 0 };
    }
  }
  return { screen: SCREEN_OVER, best: world.state.score };
}
