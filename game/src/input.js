// Keyboard and pointer input. Held keys give steering; one-shot presses (start,
// restart, pause, mission select) are queued as bit flags and taken once by the
// loop, so a press between two frames is never lost and never counted twice.
// The mouse steers too: hold the pointer and the plane banks and pitches toward
// it. Pointer Events cover mouse and touch in one path, and coordinates are
// mapped against the 1280x720 field, so they are correct at any screen density.
import { FIELD } from './config.js';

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
  });

  function steerTo(event) {
    const p = toLocal(event);
    steerBank = Math.max(-1, Math.min(1, (p.x - FIELD.width / 2) / (FIELD.width * 0.32)));
    steerPitch = Math.max(-1, Math.min(1, -(p.y - FIELD.height * 0.55) / (FIELD.height * 0.3)));
  }

  target.addEventListener('pointerdown', (event) => {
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
    if (steering) steerTo(event);
  });
  function endSteer() {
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
      if (steering) return { bank: steerBank, pitch: steerPitch, throttleUp, throttleDown };
      return {
        bank: (bankRight ? 1 : 0) - (bankLeft ? 1 : 0),
        pitch: (pitchUp ? 1 : 0) - (pitchDown ? 1 : 0),
        throttleUp,
        throttleDown,
      };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
