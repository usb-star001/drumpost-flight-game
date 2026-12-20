// Camera: builds the view basis (forward, right, up) for chase and cockpit
// views and projects world points to the screen. The input mapping and the
// headless playtest both use these exact functions, so what the test
// asserts about screen quadrants is what the player sees.

import { VIEW } from './config.js';
import { clamp } from './aircraft.js';

export function headingVector(heading, pitch) {
  return {
    x: Math.sin(heading) * Math.cos(pitch),
    y: Math.sin(pitch),
    z: -Math.cos(heading) * Math.cos(pitch),
  };
}

export function rightVector(heading) {
  return { x: Math.cos(heading), y: 0, z: Math.sin(heading) };
}

export function cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function normalize(v) {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

// The view basis for an aircraft state. Chase sits behind and above the
// aircraft looking along its heading with a smoothed pitch; cockpit sits
// at the nose. Bank rolls the basis so the horizon tilts with the aircraft.
export function viewBasis(state, mode) {
  // Chase looks slightly down toward the aircraft so it sits near frame
  // centre with the horizon above it; cockpit looks along the nose.
  const lookPitch = mode === 'chase' ? state.pitch * 0.72 - 0.2 : state.pitch * 0.72;
  const fwd = headingVector(state.heading, lookPitch);
  let right = rightVector(state.heading);
  let up = normalize(cross(right, fwd));
  right = normalize(cross(fwd, up));
  // Roll the basis by the bank: right and up rotate around forward.
  const roll = mode === 'cockpit' ? state.bank * 0.9 : state.bank * 0.55;
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  const rolledRight = {
    x: right.x * c + up.x * s,
    y: right.y * c + up.y * s,
    z: right.z * c + up.z * s,
  };
  const rolledUp = {
    x: -right.x * s + up.x * c,
    y: -right.y * s + up.y * c,
    z: -right.z * s + up.z * c,
  };
  let pos;
  if (mode === 'cockpit') {
    pos = {
      x: state.x + fwd.x * 2.2,
      y: state.y + 1.6,
      z: state.z + fwd.z * 2.2,
    };
  } else if (mode === 'wing') {
    pos = {
      x: state.x - fwd.x * 6 + rolledRight.x * 9,
      y: state.y + 2.4,
      z: state.z - fwd.z * 6 + rolledRight.z * 9,
    };
  } else {
    pos = {
      x: state.x - fwd.x * 22,
      y: state.y + 6.4 - state.pitch * 4,
      z: state.z - fwd.z * 22,
    };
  }
  return { pos, forward: fwd, right: rolledRight, up: rolledUp, mode };
}

// Project a world point. Returns screen x/y and depth, or null when the
// point is behind the near plane.
export function project(basis, point, view) {
  const v = view || VIEW;
  const dx = point.x - basis.pos.x;
  const dy = point.y - basis.pos.y;
  const dz = point.z - basis.pos.z;
  const depth = dx * basis.forward.x + dy * basis.forward.y + dz * basis.forward.z;
  if (depth < v.nearPlane) return null;
  const sx = dx * basis.right.x + dy * basis.right.y + dz * basis.right.z;
  const sy = dx * basis.up.x + dy * basis.up.y + dz * basis.up.z;
  return {
    x: v.width / 2 + (sx / depth) * v.focal,
    y: v.height / 2 - (sy / depth) * v.focal,
    depth,
    scale: v.focal / depth,
  };
}

// Screen-space direction of a world direction vector, for tests and for
// off-screen target arrows: project two points along the direction.
export function screenDirection(basis, from, dir, view) {
  const a = project(basis, from, view);
  const b = project(basis, {
    x: from.x + dir.x * 10,
    y: from.y + dir.y * 10,
    z: from.z + dir.z * 10,
  }, view);
  if (!a || !b) return null;
  return { dx: b.x - a.x, dy: b.y - a.y };
}

export function clampPitchForCamera(pitch) {
  return clamp(pitch, -0.5, 0.5);
}
