// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the mission layout. ?shot=start|play|win|loss (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js?v=final7';
import { createRandom } from './random.js?v=final7';
import { createWorld, EVENT_CRASH, EVENT_FUEL_EMPTY, EVENT_LANDED, EVENT_RING, EVENT_TOUCHDOWN } from './world.js?v=final7';
import { ACTION_CONFIRM, ACTION_MISSION_1, ACTION_MISSION_2, ACTION_MISSION_3, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js?v=final7';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js?v=final7';
import { createSound } from './sound.js?v=final7';
import { stageShot } from './shots.js?v=final7';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const missionParam = Number.parseInt(params.get('mission') ?? '', 10);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const sound = createSound();

/** Floating score popups: screen-space text that rises and fades. */
const floaters = [];
function addFloater(textValue, color) {
  floaters.push({ text: textValue, x: 640, y: 300, life: 1.6, maxLife: 1.6, color });
}
function stepFloaters(dt) {
  for (let i = floaters.length - 1; i >= 0; i -= 1) {
    const f = floaters[i];
    f.life -= dt;
    f.y -= 34 * dt;
    if (f.life <= 0) floaters.splice(i, 1);
  }
}

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world, missionParam);
  window.__shotState = () => ({
    screen: scene.screen,
    phase: world.state.phase,
    score: world.state.score,
    ringsPassed: world.state.ringsPassed,
    alt: world.state.plane.alt,
    speed: world.state.plane.speed,
    x: world.state.plane.x,
    z: world.state.plane.z,
  });
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, { time: 3.2, floaters: [], touch: null });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let time = 0;
  let stallBeepAt = 0;
  let selectedMission = Number.isInteger(missionParam) && missionParam >= 0 && missionParam <= 2 ? missionParam : 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each ring.
  function announce(message) {
    status.textContent = message;
  }

  function startGame(missionId) {
    world.reset(missionId);
    selectedMission = missionId;
    accumulator = 0;
    screen = SCREEN_PLAY;
    sound.unlock();
    sound.click();
    announce(`Flying ${world.state.mission.name}. ${world.state.mission.brief}`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(world.state.plane.crashed ? `Down in the valley. Score ${world.state.score}.` : `Mission complete. Score ${world.state.score}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = sound.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_OVER)) {
      startGame(selectedMission);
      return;
    }
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_MISSION_1) startGame(0);
      else if (actions & ACTION_MISSION_2) startGame(1);
      else if (actions & ACTION_MISSION_3) startGame(2);
      else if (actions & ACTION_CONFIRM) startGame(0);
    } else if (screen === SCREEN_OVER) {
      if (actions & ACTION_CONFIRM) startGame(selectedMission);
    } else if (screen === SCREEN_PLAY) {
      if (actions & ACTION_PAUSE) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      }
    } else if (screen === SCREEN_PAUSED) {
      if (actions & (ACTION_PAUSE | ACTION_CONFIRM)) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      // Title backdrop: fly straight and level down the valley (full throttle,
      // no banking) so the backdrop never reads as a tilted, broken world —
      // on a tall phone screen a banked title backdrop looks like a bug.
      world.step(STEP, { bank: 0, pitch: 0, throttleUp: true, throttleDown: false }, true);
      return;
    }
    const steeringInput = input.steering();
    // Touch throttle: drive the throttle toward the slider's setting, using
    // the same throttle-up/down mechanics as the keyboard.
    const touchThrottle = input.touchThrottle();
    if (touchThrottle !== null) {
      steeringInput.throttleUp = touchThrottle > world.state.plane.throttle + 0.03;
      steeringInput.throttleDown = touchThrottle < world.state.plane.throttle - 0.03;
    }
    const events = world.step(STEP, steeringInput, false);
    if (events & EVENT_RING) {
      addFloater('+100 RING', '#58d68d');
      sound.ring();
      announce(`Ring ${world.state.ringsPassed} of ${world.state.rings.length}. Score ${world.state.score}.`);
    }
    if (events & EVENT_TOUCHDOWN) {
      addFloater('TOUCHDOWN', '#ffb02e');
      sound.touchdown();
    }
    if (events & EVENT_FUEL_EMPTY) announce('Fuel empty — engine out. Glide to the strip.');
    if (events & EVENT_CRASH) {
      sound.crash();
      endGame();
      return;
    }
    if (world.state.phase === 'done') {
      addFloater(`MISSION COMPLETE +${world.state.landing?.total ?? 0}`, '#ffb02e');
      sound.ring();
      endGame();
      return;
    }
    if (world.state.warnings.stall && time - stallBeepAt > 0.8) {
      stallBeepAt = time;
      sound.stall();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    time += dt;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      accumulator += dt;
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    stepFloaters(dt);
    const plane = world.state.plane;
    sound.update(plane.speed, plane.throttle, plane.onGround, screen === SCREEN_PLAY);
    renderer.draw(world.state, screen, best, { time, floaters, touch: input.touchControls() });
  }

  // Leaving the tab pauses a running game rather than letting the valley fly by unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // Test handles for the automated play-through (read-only state).
  window.__skylineState = () => ({
    screen,
    phase: world.state.phase,
    score: world.state.score,
    ringsPassed: world.state.ringsPassed,
    ringIndex: world.state.ringIndex,
    speed: world.state.plane.speed,
    alt: world.state.plane.alt,
    fuel: world.state.plane.fuel,
    throttle: world.state.plane.throttle,
    bank: world.state.plane.bank,
    pitch: world.state.plane.pitch,
    crashed: world.state.plane.crashed,
    x: world.state.plane.x,
    z: world.state.plane.z,
  });

  announce('Skyline Run. Press 1, 2 or 3 to pick a mission, or Space to fly Ring Run.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
