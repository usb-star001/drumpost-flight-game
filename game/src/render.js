// Render: the 3D scene. A flat-shaded heightfield valley, water, runway
// strips with lights, target rings, named features, the storm-front wall
// and a built-up aircraft model, all projected through camera.js. Every
// colour comes from the valley palette so the 12 valleys read as one
// world in one style, and every position is seeded so a screenshot is a
// real render of the game's own code, identical on every run.

import { VIEW } from './config.js';
import { project, headingVector, rightVector, cross, normalize } from './camera.js';
import { heightAt, groundColour, scatterAt, padsOf } from './terrain.js';
import { hash2 } from './random.js';
import { clamp } from './aircraft.js';

const SKIES = {
  day:   { top: '#3a6ea8', mid: '#8fc3e8', low: '#dceef5', sun: '#fff3c4', fog: '#cfe4ee' },
  dawn:  { top: '#4a5a8e', mid: '#c98a7d', low: '#f2c184', sun: '#ffd9a0', fog: '#e8c9a8' },
  dusk:  { top: '#33406e', mid: '#b56a6e', low: '#f0a56b', sun: '#ffb03a', fog: '#dfa583' },
  night: { top: '#0c1626', mid: '#1c2f4a', low: '#33506e', sun: '#e8eef5', fog: '#24384e' },
};

function shade(colour, f) {
  const m = colour.match(/\d+/g);
  if (!m) return colour;
  const [r, g, b] = m.map(Number);
  return 'rgb(' + Math.round(clamp(r * f, 0, 255)) + ',' + Math.round(clamp(g * f, 0, 255)) + ',' + Math.round(clamp(b * f, 0, 255)) + ')';
}

// Polygon fill with near-plane clipping: vertices are taken into camera
// space, clipped against depth >= nearPlane (Sutherland-Hodgman), then
// projected. Rejecting whole quads with a corner behind the camera left
// sky-coloured holes in the cockpit view's foreground terrain.
function poly(ctx, basis, pts, fill) {
  const cam = pts.map((p) => {
    const dx = p.x - basis.pos.x;
    const dy = p.y - basis.pos.y;
    const dz = p.z - basis.pos.z;
    return {
      sx: dx * basis.right.x + dy * basis.right.y + dz * basis.right.z,
      sy: dx * basis.up.x + dy * basis.up.y + dz * basis.up.z,
      depth: dx * basis.forward.x + dy * basis.forward.y + dz * basis.forward.z,
    };
  });
  const clipped = [];
  for (let i = 0; i < cam.length; i++) {
    const a = cam[i];
    const b = cam[(i + 1) % cam.length];
    const aIn = a.depth >= VIEW.nearPlane;
    const bIn = b.depth >= VIEW.nearPlane;
    if (aIn) clipped.push(a);
    if (aIn !== bIn) {
      const t = (VIEW.nearPlane - a.depth) / (b.depth - a.depth);
      clipped.push({
        sx: a.sx + (b.sx - a.sx) * t,
        sy: a.sy + (b.sy - a.sy) * t,
        depth: VIEW.nearPlane,
      });
    }
  }
  if (clipped.length < 3) return false;
  ctx.beginPath();
  clipped.forEach((c, i) => {
    const x = VIEW.width / 2 + (c.sx / c.depth) * VIEW.focal;
    const y = VIEW.height / 2 - (c.sy / c.depth) * VIEW.focal;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  return true;
}

function drawSky(ctx, basis, time, valley) {
  const sky = SKIES[time] || SKIES.day;
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  grad.addColorStop(0, sky.top);
  grad.addColorStop(0.55, sky.mid);
  grad.addColorStop(0.78, sky.low);
  grad.addColorStop(1, sky.fog);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Sun or moon: placed by the camera heading so it tracks the view.
  const sunDir = { x: Math.sin(0.9), y: time === 'night' ? 0.55 : 0.34, z: -Math.cos(0.9) };
  const sunPoint = {
    x: basis.pos.x + sunDir.x * 9000,
    y: basis.pos.y + sunDir.y * 9000,
    z: basis.pos.z + sunDir.z * 9000,
  };
  const s = project(basis, sunPoint);
  if (s) {
    ctx.beginPath();
    ctx.arc(s.x, s.y, time === 'night' ? 26 : 44, 0, Math.PI * 2);
    ctx.fillStyle = sky.sun;
    ctx.globalAlpha = 0.95;
    ctx.fill();
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.arc(s.x, s.y, time === 'night' ? 44 : 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (time === 'night') {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 90; i++) {
      const r = hash2(i, 7, valley.seed);
      const x = (r * 977) % VIEW.width;
      const y = (r * 613) % (VIEW.height * 0.5);
      ctx.globalAlpha = 0.35 + r * 0.6;
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.globalAlpha = 1;
    if (valley.id === 'tundra' || valley.id === 'isles') {
      ctx.globalAlpha = 0.28;
      for (let band = 0; band < 3; band++) {
        ctx.beginPath();
        for (let x = 0; x <= VIEW.width; x += 32) {
          const y = 60 + band * 34 + Math.sin(x * 0.008 + band * 2) * 26;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = band === 1 ? '#7fe08a' : '#4ec9a8';
        ctx.lineWidth = 16 - band * 4;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }
}

function drawClouds(ctx, basis, valley, time) {
  const dark = time === 'night' ? 'rgba(40,56,78,0.85)' : 'rgba(255,250,240,0.88)';
  for (let i = 0; i < 26; i++) {
    const gx = Math.floor(basis.pos.x / 900) + (i % 7) - 3;
    const gz = Math.floor(basis.pos.z / 900) + Math.floor(i / 7) - 2;
    const r = hash2(gx, gz, valley.seed + 55);
    if (r < 0.35) continue;
    const p = { x: gx * 900 + r * 500, y: 520 + r * 180, z: gz * 900 + r * 400 };
    const s = project(basis, p);
    if (!s) continue;
    const w = clamp(s.scale * 260, 30, 420);
    ctx.fillStyle = dark;
    // Puffs: overlapping circles of varied size, flatter at the base.
    for (let k = 0; k < 6; k++) {
      const pr = w * (0.16 + ((k * 37) % 10) * 0.016);
      ctx.beginPath();
      ctx.arc(s.x + (k - 2.5) * w * 0.17, s.y - (k % 3) * w * 0.045, pr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(s.x, s.y + w * 0.03, w * 0.52, w * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTerrain(ctx, basis, valley, focus, time) {
  const timeLight = time === 'night' ? 0.42 : time === 'dusk' ? 0.78 : time === 'dawn' ? 0.85 : 1;
  // Far ground plane in haze colour: fills the horizon beyond the detailed
  // disc so low flight over high ground never shows sky below the hills.
  const farY = Math.max(valley.water, 6);
  const R = 24000;
  poly(ctx, basis, [
    { x: focus.x - R, y: farY, z: focus.z - R },
    { x: focus.x + R, y: farY, z: focus.z - R },
    { x: focus.x + R, y: farY, z: focus.z + R },
    { x: focus.x - R, y: farY, z: focus.z + R },
  ], shade(hexToRgb(valley.low), 0.82));
  const step = VIEW.terrainStep;
  const rad = VIEW.terrainRadius;
  const cx = Math.round(focus.x / step);
  const cz = Math.round(focus.z / step);
  const quads = [];
  for (let gz = cz - rad; gz < cz + rad; gz++) {
    for (let gx = cx - rad; gx < cx + rad; gx++) {
      const x0 = gx * step;
      const z0 = gz * step;
      const h00 = heightAt(valley, x0, z0);
      const h10 = heightAt(valley, x0 + step, z0);
      const h01 = heightAt(valley, x0, z0 + step);
      const h11 = heightAt(valley, x0 + step, z0 + step);
      const midH = (h00 + h10 + h01 + h11) / 4;
      const slope = Math.abs(h10 - h00) / step + Math.abs(h01 - h00) / step;
      const depth = Math.hypot(x0 - basis.pos.x, z0 - basis.pos.z);
      quads.push({ x0, z0, h00, h10, h01, h11, midH, slope, depth });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);
  const sky = SKIES.day;
  for (const q of quads) {
    const water = q.midH < valley.water;
    const y = (h) => (water ? valley.water : h);
    const pts = [
      { x: q.x0, y: y(q.h00), z: q.z0 },
      { x: q.x0 + step, y: y(q.h10), z: q.z0 },
      { x: q.x0 + step, y: y(q.h11), z: q.z0 + step },
      { x: q.x0, y: y(q.h01), z: q.z0 + step },
    ];
    let col = water ? valley.waterCol : groundColour(valley, q.midH, q.slope);
    // Patchwork fields in the lowlands and a seeded tone shift per quad
    // keep large flat areas recognisable as farmed valley floor.
    const patch = hash2(Math.round(q.x0 / step), Math.round(q.z0 / step), valley.seed + 31);
    const patchF = q.midH < valley.amp * 0.5 && !water ? 0.92 + patch * 0.18 : 0.97 + patch * 0.06;
    const light = clamp((1.06 - q.slope * 0.16 - q.depth / 26000) * patchF * timeLight, 0.18, 1.15);
    col = shade(col.startsWith('#') ? hexToRgb(col) : col, light);
    poly(ctx, basis, pts, col);
  }
  return sky;
}

function hexToRgb(hex) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

function drawScatter(ctx, basis, valley, focus) {
  const step = VIEW.terrainStep;
  const cx = Math.round(focus.x / step);
  const cz = Math.round(focus.z / step);
  const items = [];
  for (let gz = cz - 14; gz < cz + 14; gz++) {
    for (let gx = cx - 14; gx < cx + 14; gx++) {
      const it = scatterAt(valley, gx, gz);
      if (it) items.push(it);
    }
  }
  items.sort((a, b) => Math.hypot(b.x - basis.pos.x, b.z - basis.pos.z) - Math.hypot(a.x - basis.pos.x, a.z - basis.pos.z));
  for (const it of items) {
    const s = project(basis, { x: it.x, y: it.y, z: it.z });
    if (!s) continue;
    const h = clamp(s.scale * 9 * it.scale, 2, 90);
    if (it.kind === 'pine') {
      ctx.fillStyle = '#2e5a3c';
      ctx.beginPath();
      ctx.moveTo(s.x, s.y - h);
      ctx.lineTo(s.x - h * 0.32, s.y);
      ctx.lineTo(s.x + h * 0.32, s.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#5a4030';
      ctx.fillRect(s.x - 1.5, s.y - h * 0.18, 3, h * 0.18);
    } else {
      ctx.fillStyle = '#8a8478';
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, h * 0.4, h * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawRunway(ctx, basis, valley, pad, sortie) {
  const sinH = Math.sin(pad.heading);
  const cosH = Math.cos(pad.heading);
  const along = { x: sinH, z: -cosH };
  const across = { x: cosH, z: sinH };
  const y = heightAt(valley, pad.x, pad.z) + 0.4;
  const corner = (a, c) => ({
    x: pad.x + along.x * a + across.x * c,
    y,
    z: pad.z + along.z * a + across.z * c,
  });
  const L = pad.length / 2;
  const W = pad.width / 2;
  poly(ctx, basis, [corner(-L, -W), corner(L, -W), corner(L, W), corner(-L, W)], '#3c4248');
  // Centreline dashes and threshold bars.
  ctx.strokeStyle = '#f6ead2';
  for (let a = -L + 40; a < L - 20; a += 70) {
    const p1 = project(basis, corner(a, 0));
    const p2 = project(basis, corner(a + 34, 0));
    if (p1 && p2) {
      ctx.lineWidth = clamp(p1.scale * 1.6, 1, 7);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
  }
  // Edge lights: lit at dusk and night, dimmer with LIGHTS damage.
  const night = sortie && (sortie.course.time === 'night' || sortie.course.time === 'dusk');
  const lightsOk = !sortie || sortie.aircraft.damage.lights > 0.3;
  for (let a = -L; a <= L; a += 90) {
    for (const c of [-W - 3, W + 3]) {
      const p = project(basis, corner(a, c));
      if (!p) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(p.scale * 1.1, 1, 6), 0, Math.PI * 2);
      ctx.fillStyle = night && lightsOk ? '#ffd98a' : '#9aa4ae';
      ctx.fill();
    }
  }
  // PAPI: four lights beside the threshold, white/red by glide angle.
  if (sortie) {
    const ac = sortie.aircraft;
    const dist = Math.hypot(ac.x - pad.x, ac.z - pad.z);
    const glide = Math.atan2(ac.y - y, Math.max(1, dist)) * 57.3;
    const whites = glide > 3.4 ? 4 : glide > 2.9 ? 3 : glide > 2.4 ? 2 : glide > 1.9 ? 1 : 0;
    for (let i = 0; i < 4; i++) {
      const p = project(basis, corner(-L + 30, -W - 14 - i * 7));
      if (!p) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(p.scale * 1.3, 1.5, 7), 0, Math.PI * 2);
      ctx.fillStyle = i < whites ? '#ffffff' : '#ff5040';
      ctx.fill();
    }
  }
  const label = project(basis, corner(0, -W - 30));
  if (label && label.depth < 9000) {
    ctx.font = 'bold ' + clamp(label.scale * 7, 9, 26) + 'px sans-serif';
    ctx.fillStyle = '#f6ead2';
    ctx.textAlign = 'center';
    ctx.fillText(pad.name.toUpperCase(), label.x, label.y);
  }
}

function drawRing(ctx, basis, ring, isNext, time) {
  const seg = 22;
  const pts = [];
  // The ring stands vertical across the route: its plane spans world up
  // and the horizontal right of the route heading, so it reads as a gate
  // to fly through, never as an edge-on ellipse.
  const right = { x: Math.cos(ring.heading || 0), z: Math.sin(ring.heading || 0) };
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    pts.push({
      x: ring.x + right.x * Math.cos(a) * ring.radius,
      y: ring.y + Math.sin(a) * ring.radius,
      z: ring.z + right.z * Math.cos(a) * ring.radius,
    });
  }
  const screen = pts.map((p) => project(basis, p)).filter(Boolean);
  if (screen.length < 4) return;
  const pulse = isNext ? 1 + Math.sin(time * 4) * 0.08 : 1;
  ctx.beginPath();
  ctx.moveTo(screen[0].x, screen[0].y);
  for (const s of screen) ctx.lineTo(s.x, s.y);
  ctx.closePath();
  ctx.strokeStyle = ring.done ? 'rgba(127,224,138,0.55)' : isNext ? '#ffb03a' : 'rgba(246,234,210,0.75)';
  ctx.lineWidth = clamp(screen[0].scale * 2.2 * pulse, 2, 16);
  ctx.stroke();
  if (isNext) {
    ctx.strokeStyle = 'rgba(255,176,58,0.35)';
    ctx.lineWidth = clamp(screen[0].scale * 5, 4, 30);
    ctx.stroke();
  }
  const c = project(basis, ring);
  if (c && c.depth < 7000) {
    ctx.font = 'bold ' + clamp(c.scale * 9, 10, 30) + 'px sans-serif';
    ctx.fillStyle = ring.done ? '#7fe08a' : '#ffb03a';
    ctx.textAlign = 'center';
    ctx.fillText(String(ring.index + 1), c.x, c.y - ring.radius * c.scale * 0.7);
  }
}

function drawFeatures(ctx, basis, sortie) {
  for (const f of sortie.course.features) {
    const s = project(basis, { x: f.x, y: f.y, z: f.z });
    if (!s) continue;
    const h = clamp(s.scale * (f.kind === 'lighthouse' ? 46 : 26), 4, 220);
    if (f.kind === 'lighthouse') {
      ctx.fillStyle = '#e8e0cc';
      ctx.fillRect(s.x - h * 0.09, s.y - h, h * 0.18, h);
      ctx.fillStyle = '#c4503c';
      ctx.fillRect(s.x - h * 0.09, s.y - h * 0.72, h * 0.18, h * 0.16);
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath();
      ctx.arc(s.x, s.y - h * 1.02, h * 0.09, 0, Math.PI * 2);
      ctx.fill();
    } else if (f.kind === 'tower') {
      ctx.strokeStyle = '#4a4238';
      ctx.lineWidth = clamp(s.scale * 1.2, 1, 5);
      ctx.beginPath();
      ctx.moveTo(s.x - h * 0.16, s.y);
      ctx.lineTo(s.x, s.y - h);
      ctx.lineTo(s.x + h * 0.16, s.y);
      ctx.stroke();
      ctx.fillStyle = sortie.course.time === 'night' ? '#ffd98a' : '#ff6b5e';
      ctx.beginPath();
      ctx.arc(s.x, s.y - h, clamp(s.scale * 1.4, 2, 8), 0, Math.PI * 2);
      ctx.fill();
    } else if (f.kind === 'town') {
      for (let i = 0; i < 9; i++) {
        const r = hash2(i, 3, sortie.course.valley.seed);
        const bx = s.x + (r - 0.5) * h * 3.4;
        const bw = h * (0.24 + r * 0.2);
        const bh = h * (0.2 + r * 0.3);
        ctx.fillStyle = i % 2 ? '#c9b896' : '#b8a888';
        ctx.fillRect(bx, s.y - bh, bw, bh);
        ctx.fillStyle = '#8e4a3a';
        ctx.beginPath();
        ctx.moveTo(bx - 2, s.y - bh);
        ctx.lineTo(bx + bw / 2, s.y - bh - bh * 0.4);
        ctx.lineTo(bx + bw + 2, s.y - bh);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
}

function drawFrontWall(ctx, basis, sortie) {
  const front = sortie.course.front;
  const t = sortie.time / Math.max(1, front.closesDestAt);
  if (t < 0.25) return;
  // The wall sweeps in from the east toward the destination strip.
  const dest = sortie.course.dest;
  const wallX = dest.x + 5200 - t * 5200;
  const pts = [
    { x: wallX, y: 0, z: dest.z - 5200 },
    { x: wallX, y: 900, z: dest.z - 5200 },
    { x: wallX, y: 900, z: dest.z + 5200 },
    { x: wallX, y: 0, z: dest.z + 5200 },
  ];
  const screen = pts.map((p) => project(basis, p)).filter(Boolean);
  if (screen.length === 4) {
    ctx.beginPath();
    ctx.moveTo(screen[0].x, screen[0].y);
    for (const s of screen) ctx.lineTo(s.x, s.y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(38,48,66,0.42)';
    ctx.fill();
  }
  // Rain streaks near the wall.
  ctx.strokeStyle = 'rgba(200,220,240,0.5)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 40; i++) {
    const r = hash2(i, Math.floor(sortie.time * 3), 99);
    const x = (r * 1280) % VIEW.width;
    const y = (r * 733 + sortie.time * 260) % VIEW.height;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 4, y + 14);
    ctx.stroke();
  }
}

// Aircraft model: boxes in local space (x right, y up, z back), placed in
// the world with the same basis construction the camera uses: forward is
// the heading vector, right is perpendicular to it, up completes the
// frame, and bank rolls right/up around forward. Building the model from
// the renderer's own basis keeps the nose pointing where the flight
// model flies at every heading.
function localToWorld(state, lx, ly, lz) {
  const fwd = headingVector(state.heading, state.pitch);
  let right = rightVector(state.heading);
  let up = normalize(cross(right, fwd));
  right = normalize(cross(fwd, up));
  const c = Math.cos(state.bank);
  const s = Math.sin(state.bank);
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
  return {
    x: state.x + rolledRight.x * lx + rolledUp.x * ly - fwd.x * lz,
    y: state.y + rolledRight.y * lx + rolledUp.y * ly - fwd.y * lz,
    z: state.z + rolledRight.z * lx + rolledUp.z * ly - fwd.z * lz,
  };
}

function box(ctx, basis, state, cx, cy, cz, sx, sy, sz, colour) {
  const corners = [];
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) for (const dz of [-1, 1]) {
    corners.push(localToWorld(state, cx + (dx * sx) / 2, cy + (dy * sy) / 2, cz + (dz * sz) / 2));
  }
  const faces = [
    [0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3],
  ];
  const drawn = faces.map((f, i) => {
    const pts = f.map((idx) => corners[idx]);
    const depth = pts.reduce((sum, p) => sum + Math.hypot(p.x - basis.pos.x, p.y - basis.pos.y, p.z - basis.pos.z), 0) / 4;
    return { pts, depth, shadeF: [0.82, 1.05, 0.9, 0.72, 0.95, 0.78][i] };
  }).sort((a, b) => b.depth - a.depth);
  for (const d of drawn) poly(ctx, basis, d.pts, shade(hexToRgb(colour), d.shadeF));
}

export function drawAircraft(ctx, basis, state) {
  const af = state.airframe;
  // Fuselage, cabin, wing, tail.
  box(ctx, basis, state, 0, 0, 0.4, 1.7, 1.6, 7.6, af.colour);
  box(ctx, basis, state, 0, 0.85, -1.2, 1.5, 0.9, 2.2, '#2c4a63');
  box(ctx, basis, state, 0, 0.55, -0.4, 11.5, 0.22, 1.9, af.trim);
  box(ctx, basis, state, 0, 0.5, 3.9, 4.2, 0.18, 1.1, af.trim);
  box(ctx, basis, state, 0, 1.15, 4.0, 0.2, 1.5, 1.2, af.trim);
  // Engines and spinning props on the wing.
  for (const side of [-3.4, 3.4]) {
    box(ctx, basis, state, side, 0.35, -0.9, 0.8, 0.8, 1.7, '#3c4248');
    const tip1 = localToWorld(state, side, 0.35 + Math.cos(state.propAngle) * 1.5, -1.85);
    const tip2 = localToWorld(state, side, 0.35 - Math.cos(state.propAngle) * 1.5, -1.85);
    const p1 = project(basis, tip1);
    const p2 = project(basis, tip2);
    if (p1 && p2) {
      ctx.strokeStyle = 'rgba(30,30,34,0.8)';
      ctx.lineWidth = clamp(p1.scale * 0.35, 1, 5);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
  }
  // Drum rack: one visible drum per drum carried.
  for (let i = 0; i < state.drums; i++) {
    const lx = -1.4 + (i % 4) * 0.95;
    const lz = 1.7 + Math.floor(i / 4) * 1.05;
    box(ctx, basis, state, lx, 1.05, lz, 0.8, 0.9, 0.8, i % 2 ? '#b03a2e' : '#d8b25c');
  }
  // Gear legs when down.
  if (state.gearDown) {
    for (const side of [-1.1, 1.1]) box(ctx, basis, state, side, -1.0, -0.6, 0.24, 0.9, 0.24, '#22262c');
    box(ctx, basis, state, 0, -0.95, 3.6, 0.2, 0.7, 0.2, '#22262c');
  }
  // Nav lights.
  const left = project(basis, localToWorld(state, -5.8, 0.55, -0.4));
  const right = project(basis, localToWorld(state, 5.8, 0.55, -0.4));
  if (left) { ctx.fillStyle = '#ff5040'; ctx.beginPath(); ctx.arc(left.x, left.y, 4, 0, Math.PI * 2); ctx.fill(); }
  if (right) { ctx.fillStyle = '#50ff7a'; ctx.beginPath(); ctx.arc(right.x, right.y, 4, 0, Math.PI * 2); ctx.fill(); }
}

export function drawScene(ctx, basis, sortie, time) {
  const valley = sortie.course.valley;
  const ac = sortie.aircraft;
  drawSky(ctx, basis, sortie.course.time, valley);
  drawClouds(ctx, basis, valley, sortie.course.time);
  drawTerrain(ctx, basis, valley, ac, sortie.course.time);
  drawScatter(ctx, basis, valley, ac);
  for (const pad of padsOf(valley)) drawRunway(ctx, basis, valley, pad, sortie);
  drawFeatures(ctx, basis, sortie);
  drawFrontWall(ctx, basis, sortie);
  const next = sortie.course.rings.find((r) => !r.done);
  for (const ring of sortie.course.rings) drawRing(ctx, basis, ring, ring === next, time);
  if (basis.mode !== 'cockpit') drawAircraft(ctx, basis, ac);
  else drawCockpitNose(ctx, basis, ac);
}

function drawCockpitNose(ctx, basis, state) {
  // The nose and wing roots frame the cockpit view, drawn in screen space
  // just above the instrument panel: the nose ahead of the pilot and a
  // wing root at each lower corner, banking with the aircraft.
  const w = VIEW.width;
  const panelTop = VIEW.height - 118;
  const tilt = Math.sin(state.bank) * 26;
  ctx.fillStyle = shade(hexToRgb(state.airframe.trim), 0.75);
  ctx.beginPath();
  ctx.moveTo(w * 0.36, panelTop + 4);
  ctx.lineTo(w * 0.455, panelTop - 52 - tilt * 0.3);
  ctx.lineTo(w * 0.545, panelTop - 52 + tilt * 0.3);
  ctx.lineTo(w * 0.64, panelTop + 4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = shade(hexToRgb(state.airframe.colour), 0.9);
  ctx.beginPath();
  ctx.moveTo(w * 0.455, panelTop - 52 - tilt * 0.3);
  ctx.lineTo(w * 0.545, panelTop - 52 + tilt * 0.3);
  ctx.lineTo(w * 0.525, panelTop - 30);
  ctx.lineTo(w * 0.475, panelTop - 30);
  ctx.closePath();
  ctx.fill();
  for (const side of [0, 1]) {
    const x0 = side === 0 ? 0 : w;
    const x1 = side === 0 ? w * 0.3 : w * 0.7;
    ctx.fillStyle = shade(hexToRgb(state.airframe.trim), 0.65);
    ctx.beginPath();
    ctx.moveTo(x0, panelTop + 4);
    ctx.lineTo(x1, panelTop - 16 + (side === 0 ? tilt : -tilt));
    ctx.lineTo(x1, panelTop + 4);
    ctx.closePath();
    ctx.fill();
  }
}
