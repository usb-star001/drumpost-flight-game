// Input: keyboard and mouse mapped screen-relatively through the camera
// basis. W always pitches the nose up-screen, S down-screen, A banks the
// aircraft toward screen-left and D toward screen-right, at every camera
// orientation, because the command is built from the basis vectors the
// renderer projects with — never from a hand-copied table.

import { normalize } from './camera.js';

// keys: { w, s, a, d, q, e, shift, ctrl } booleans.
// basis: the view basis from camera.viewBasis.
// Returns a flight command plus the world-space stick direction the
// command asks for, which the playtest projects back to the screen.
export function screenRelativeCommand(keys, basis, mouseAim) {
  const pitchInput = (keys.w ? 1 : 0) - (keys.s ? 1 : 0);
  const bankInput = (keys.d ? 1 : 0) - (keys.a ? 1 : 0);
  let pitch = pitchInput;
  let bank = bankInput;
  if (mouseAim && mouseAim.active) {
    // Mouse aim: the reticle offset from screen centre, in [-1,1].
    pitch = clampUnit(pitch + mouseAim.y);
    bank = clampUnit(bank + mouseAim.x);
  }
  const throttleDelta = (keys.shift ? 1 : 0) - (keys.ctrl ? 1 : 0);
  const rudder = (keys.e ? 1 : 0) - (keys.q ? 1 : 0);
  // The world direction the stick asks the nose to move toward: up-screen
  // is basis.up, right-screen is basis.right. This is the derivation the
  // playtest checks against the renderer's own projection.
  const stickWorld = normalize({
    x: basis.right.x * bank + basis.up.x * pitch,
    y: basis.right.y * bank + basis.up.y * pitch,
    z: basis.right.z * bank + basis.up.z * pitch,
  });
  return { pitch, bank, throttleDelta, rudder, stickWorld };
}

export function clampUnit(v) {
  return Math.min(1, Math.max(-1, v));
}

// Browser-side key tracking. Guarded so importing this module in Node
// (the headless playtest) never touches the document.
export function createKeyTracker() {
  const keys = { w: false, s: false, a: false, d: false, q: false, e: false, shift: false, ctrl: false };
  const pressed = new Set();
  if (typeof window === 'undefined') return { keys, pressed, mouse: { x: 0, y: 0, down: false } };
  const map = {
    KeyW: 'w', KeyS: 's', KeyA: 'a', KeyD: 'd', KeyQ: 'q', KeyE: 'e',
    ShiftLeft: 'shift', ShiftRight: 'shift', ControlLeft: 'ctrl', ControlRight: 'ctrl',
    ArrowUp: 'w', ArrowDown: 's', ArrowLeft: 'a', ArrowRight: 'd',
  };
  window.addEventListener('keydown', (ev) => {
    if (map[ev.code]) keys[map[ev.code]] = true;
    pressed.add(ev.code);
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(ev.code)) ev.preventDefault();
  });
  window.addEventListener('keyup', (ev) => {
    if (map[ev.code]) keys[map[ev.code]] = false;
  });
  const mouse = { x: 0, y: 0, down: false, px: 0, py: 0 };
  window.addEventListener('mousemove', (ev) => {
    mouse.px = ev.clientX;
    mouse.py = ev.clientY;
    mouse.x = clampUnit((ev.clientX / window.innerWidth - 0.5) * 2.4);
    mouse.y = clampUnit((0.5 - ev.clientY / window.innerHeight) * 2.4);
  });
  window.addEventListener('mousedown', () => { mouse.down = true; });
  window.addEventListener('mouseup', () => { mouse.down = false; });
  return { keys, pressed, mouse };
}

export function consumePress(tracker, code) {
  if (tracker.pressed.has(code)) {
    tracker.pressed.delete(code);
    return true;
  }
  return false;
}
