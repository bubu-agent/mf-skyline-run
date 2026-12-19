// Keyboard and pointer input. Held keys give steering; one-shot presses (start,
// restart, pause, mission select) are queued as bit flags and taken once by the
// loop, so a press between two frames is never lost and never counted twice.
// The mouse steers too: hold the pointer and the plane banks and pitches toward
// it. Pointer Events cover mouse and touch in one path, and coordinates are
// mapped against the 1280x720 field, so they are correct at any screen density.
import { FIELD } from './config.js?v=final6';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_RESTART = 8;
export const ACTION_MISSION_1 = 16;
export const ACTION_MISSION_2 = 32;
export const ACTION_MISSION_3 = 64;

const PITCH_UP = new Set(['ArrowUp']);
const PITCH_DOWN = new Set(['ArrowDown']);
const BANK_LEFT = new Set(['ArrowLeft', 'KeyA']);
const BANK_RIGHT = new Set(['ArrowRight', 'KeyD']);
const THROTTLE_UP = new Set(['KeyW', 'ShiftLeft', 'ShiftRight']);
const THROTTLE_DOWN = new Set(['KeyS', 'ControlLeft', 'ControlRight']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);
const RESTART = new Set(['KeyR']);
const MISSION_1 = new Set(['Digit1', 'Numpad1']);
const MISSION_2 = new Set(['Digit2', 'Numpad2']);
const MISSION_3 = new Set(['Digit3', 'Numpad3']);

export function createInput(target) {
  let pitchUp = false;
  let pitchDown = false;
  let bankLeft = false;
  let bankRight = false;
  let throttleUp = false;
  let throttleDown = false;
  let actions = 0;
  let steering = false;
  let steerBank = 0;
  let steerPitch = 0;
  // Touch controls (drawn on the canvas by the renderer): a stick bottom-left,
  // a throttle slider bottom-right, a pause button top-right. Positions are in
  // logical 1280xFIELD.height coordinates, matching the renderer.
  let touchSeen = false;
  let stickPointerId = null;
  let throttlePointerId = null;
  let stickX = 0;
  let stickY = 0;
  let throttle = 0;
  let throttleTouched = false;

  const stickCenter = () => ({ x: 170, y: FIELD.height - 300 });
  const stickRadius = () => 110;
  const throttleZone = () => ({ x0: FIELD.width - 190, x1: FIELD.width - 90, y0: FIELD.height - 480, y1: FIELD.height - 200 });
  const pauseButton = () => ({ x: FIELD.width - 60, y: 170, r: 44 });

  function updateStick(p) {
    const c = stickCenter();
    let dx = (p.x - c.x) / 80;
    let dy = (p.y - c.y) / 80;
    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }
    // Radial dead zone: a thumb resting slightly off-centre must not keep
    // the plane turning — without it the world never sits still on a phone,
    // because any tiny stick offset keeps banking and the heading (and the
    // whole world with it) keeps drifting.
    const m = Math.hypot(dx, dy);
    if (m < 0.14) {
      stickX = 0;
      stickY = 0;
      return;
    }
    const scale = ((m - 0.14) / 0.86) / m;
    stickX = dx * scale;
    stickY = -dy * scale;
  }

  function updateThrottle(p) {
    const z = throttleZone();
    throttle = Math.max(0, Math.min(1, 1 - (p.y - z.y0) / (z.y1 - z.y0)));
    throttleTouched = true;
  }

  function toLocal(event) {
    const rect = target.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * FIELD.width,
      y: ((event.clientY - rect.top) / rect.height) * FIELD.height,
    };
  }

  window.addEventListener('keydown', (event) => {
    if (PITCH_UP.has(event.code)) pitchUp = true;
    else if (PITCH_DOWN.has(event.code)) pitchDown = true;
    else if (BANK_LEFT.has(event.code)) bankLeft = true;
    else if (BANK_RIGHT.has(event.code)) bankRight = true;
    else if (THROTTLE_UP.has(event.code)) throttleUp = true;
    else if (THROTTLE_DOWN.has(event.code)) throttleDown = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (MISSION_1.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MISSION_1;
    } else if (MISSION_2.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MISSION_2;
    } else if (MISSION_3.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MISSION_3;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (PITCH_UP.has(event.code)) pitchUp = false;
    else if (PITCH_DOWN.has(event.code)) pitchDown = false;
    else if (BANK_LEFT.has(event.code)) bankLeft = false;
    else if (BANK_RIGHT.has(event.code)) bankRight = false;
    else if (THROTTLE_UP.has(event.code)) throttleUp = false;
    else if (THROTTLE_DOWN.has(event.code)) throttleDown = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    pitchUp = false;
    pitchDown = false;
    bankLeft = false;
    bankRight = false;
    throttleUp = false;
    throttleDown = false;
    steering = false;
    stickPointerId = null;
    throttlePointerId = null;
    stickX = 0;
    stickY = 0;
  });

  /** Per-axis dead zone for mouse steering, same reason as the stick's. */
  function deadZone(v, dz) {
    if (Math.abs(v) < dz) return 0;
    return (v - Math.sign(v) * dz) / (1 - dz);
  }

  function steerTo(event) {
    const p = toLocal(event);
    steerBank = deadZone(Math.max(-1, Math.min(1, (p.x - FIELD.width / 2) / (FIELD.width * 0.32))), 0.10);
    steerPitch = deadZone(Math.max(-1, Math.min(1, -(p.y - FIELD.height * 0.55) / (FIELD.height * 0.3))), 0.10);
  }

  target.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch') {
      touchSeen = true;
      const p = toLocal(event);
      const pb = pauseButton();
      if (Math.hypot(p.x - pb.x, p.y - pb.y) < pb.r) {
        actions |= ACTION_PAUSE;
        return;
      }
      const sc = stickCenter();
      if (Math.hypot(p.x - sc.x, p.y - sc.y) < stickRadius()) {
        stickPointerId = event.pointerId;
        updateStick(p);
        actions |= ACTION_CONFIRM;
        return;
      }
      const tz = throttleZone();
      if (p.x >= tz.x0 && p.x <= tz.x1 && p.y >= tz.y0 && p.y <= tz.y1) {
        throttlePointerId = event.pointerId;
        updateThrottle(p);
        actions |= ACTION_CONFIRM;
        return;
      }
      // A tap anywhere else: start / confirm, but do not steer — steering on
      // touch comes from the stick only.
      actions |= ACTION_CONFIRM;
      return;
    }
    actions |= ACTION_CONFIRM;
    steering = true;
    try {
      target.setPointerCapture(event.pointerId);
    } catch {
      // Capture is a convenience, not a requirement.
    }
    steerTo(event);
  });
  target.addEventListener('pointermove', (event) => {
    if (event.pointerId === stickPointerId) {
      updateStick(toLocal(event));
      return;
    }
    if (event.pointerId === throttlePointerId) {
      updateThrottle(toLocal(event));
      return;
    }
    if (steering) steerTo(event);
  });
  function endSteer(event) {
    if (event.pointerId === stickPointerId) {
      stickPointerId = null;
      stickX = 0;
      stickY = 0;
      return;
    }
    if (event.pointerId === throttlePointerId) {
      // Throttle is a setting, not spring-loaded: it stays where it was left.
      throttlePointerId = null;
      return;
    }
    steering = false;
    steerBank = 0;
    steerPitch = 0;
  }
  target.addEventListener('pointerup', endSteer);
  target.addEventListener('pointercancel', endSteer);
  target.style.touchAction = 'none';

  return {
    /** Steering for this frame: bank and pitch in -1..1, throttle held keys. */
    steering() {
      let out;
      if (stickPointerId !== null) out = { bank: stickX, pitch: stickY, throttleUp, throttleDown };
      else if (steering) out = { bank: steerBank, pitch: steerPitch, throttleUp, throttleDown };
      else {
        out = {
          bank: (bankRight ? 1 : 0) - (bankLeft ? 1 : 0),
          pitch: (pitchUp ? 1 : 0) - (pitchDown ? 1 : 0),
          throttleUp,
          throttleDown,
        };
      }
      // Turn coordination: a banked wing sinks, and a player holding the
      // stick sideways never thinks to pull up — so on every sustained turn
      // the plane sank into the valley wall, the wall filled the frame, the
      // sky vanished and the world read as destroyed ("dunia hancur"), then
      // the plane hit the slope. Feed in nose-up with the bank to hold
      // altitude through the turn: ~3.5 deg at full bank cancels the bank
      // sink at any speed (sink and climb both scale with speed), so a held
      // turn stays in the valley instead of flying into the wall. A
      // deliberate pitch-down still wins — full down + full bank still
      // descends steeply — and the autopilot bypasses this entirely (it
      // calls world.pilot() directly), so the headless tests are unaffected.
      out.pitch = Math.max(-1, Math.min(1, out.pitch + Math.abs(out.bank) * 0.17));
      return out;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** True once the player has touched the screen: the on-screen controls show. */
    isTouch() {
      return touchSeen;
    },
    /** Throttle set by the touch slider (0..1), or null until it is touched —
     *  so keyboard players on touch-capable laptops are never overridden. */
    touchThrottle() {
      return throttleTouched ? throttle : null;
    },
    /** The touch-control state the renderer draws. */
    touchControls() {
      return {
        isTouch: touchSeen,
        stick: { x: stickX, y: stickY, active: stickPointerId !== null },
        throttle,
        throttleActive: throttlePointerId !== null,
      };
    },
  };
}
