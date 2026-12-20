// Terrain: the 12 valleys of the DRUMPOST season. Each valley is a seeded
// heightfield with a river or coast, a home runway, a destination strip and
// a divert strip flattened into the hills, plus named features (lighthouse,
// beacon towers, town) the renderer draws and the courses route between.

import { fbm, hash2 } from './random.js';

export const VALLEYS = [
  { id: 'delta',    name: 'Sable Delta',      keeper: 'Maren Voss',   seed: 1103, amp: 90,  ridge: 0.2, water: 4,  river: 1, time: 'dusk',  low: '#5d8a4e', mid: '#7fa653', high: '#a8a06a', shore: '#d9c184', waterCol: '#3e7f8c' },
  { id: 'coast',    name: 'Gannet Coast',     keeper: 'Tobin Ardle',  seed: 2207, amp: 120, ridge: 0.4, water: 6,  river: 0, time: 'day',   low: '#6b9a52', mid: '#8fae5e', high: '#b5ac74', shore: '#e3cd8f', waterCol: '#39738f' },
  { id: 'ridge',    name: 'Halvard Ridge',    keeper: 'Ingrid Sol',   seed: 3311, amp: 340, ridge: 1.0, water: -20, river: 0, time: 'day',  low: '#7d8b74', mid: '#9aa58e', high: '#eef2f2', shore: '#c9cfc4', waterCol: '#4a7d96' },
  { id: 'canyon',   name: 'Vermilion Canyon', keeper: 'Rosa Quill',   seed: 4417, amp: 260, ridge: 0.8, water: -30, river: 1, time: 'dusk', low: '#b06a3e', mid: '#c47f4a', high: '#e0a468', shore: '#e8c08a', waterCol: '#5d8a7a' },
  { id: 'isles',    name: 'Lantern Isles',    keeper: 'Pell Awan',    seed: 5521, amp: 80,  ridge: 0.1, water: 10, river: 0, time: 'night', low: '#4e7d5a', mid: '#6d9a62', high: '#9ab06e', shore: '#d9c184', waterCol: '#274b63' },
  { id: 'fjord',    name: 'North Fjord',      keeper: 'Sanna Berg',   seed: 6623, amp: 300, ridge: 0.9, water: 2,  river: 1, time: 'day',   low: '#5d7d5e', mid: '#7d9a72', high: '#dfe8e4', shore: '#b9c4b2', waterCol: '#33627d' },
  { id: 'ash',      name: 'Ashen Volcano',    keeper: 'Kiro Tam',     seed: 7727, amp: 280, ridge: 0.7, water: -10, river: 0, time: 'dusk', low: '#6e6258', mid: '#8a7a66', high: '#b8a88e', shore: '#cbb894', waterCol: '#7d5a4a' },
  { id: 'terraces', name: 'Terraced Hills',   keeper: 'Lian Po',      seed: 8831, amp: 170, ridge: 0.5, water: 0,  river: 1, time: 'day',   low: '#6f9a4e', mid: '#93b25c', high: '#c2b878', shore: '#dcc488', waterCol: '#4a8a8c' },
  { id: 'tundra',   name: 'Aurora Tundra',    keeper: 'Nils Aho',     seed: 9937, amp: 140, ridge: 0.3, water: -5, river: 0, time: 'night', low: '#8a9a8e', mid: '#aab8a8', high: '#eef4f4', shore: '#ccd4c8', waterCol: '#2c5468' },
  { id: 'marsh',    name: 'Reed Marsh',       keeper: 'Wren Hallow',  seed: 10439, amp: 40, ridge: 0.0, water: 3,  river: 1, time: 'dawn',  low: '#7d9a58', mid: '#9ab06a', high: '#bcb87e', shore: '#d9c184', waterCol: '#5d8a7d' },
  { id: 'gorge',    name: 'Basalt Gorge',     keeper: 'Orin Slate',   seed: 11543, amp: 320, ridge: 1.0, water: -15, river: 1, time: 'day',  low: '#5e6e5a', mid: '#7d8a6a', high: '#a8a88a', shore: '#c4b894', waterCol: '#3e6e7d' },
  { id: 'archi',    name: 'Dusk Archipelago', keeper: 'Aya Ren',      seed: 12647, amp: 95,  ridge: 0.2, water: 8,  river: 0, time: 'dusk',  low: '#6d8a54', mid: '#8aa862', high: '#b8b078', shore: '#e3cd8f', waterCol: '#35627d' },
];

// Three flattened pads per valley: home, destination, divert. Headings in
// radians clockwise from north. Lengths in metres.
export function padsOf(valley) {
  return [
    { id: 'home', name: valley.name + ' Field', x: 0, z: 0, heading: 0.5, length: 900, width: 46 },
    { id: 'dest', name: valley.name + ' Strip', x: 5200, z: -6800, heading: -0.4, length: 760, width: 40 },
    { id: 'divert', name: valley.name + ' Divert', x: -4600, z: -5200, heading: 1.1, length: 640, width: 36 },
  ];
}

function riverCentreX(valley, z) {
  return Math.sin(z * 0.00045 + valley.seed) * 1400 + Math.sin(z * 0.0016) * 350;
}

export function heightAt(valley, x, z) {
  const s = valley.seed;
  let h = fbm(x * 0.00035, z * 0.00035, s, 4) * valley.amp;
  h += fbm(x * 0.0022, z * 0.0022, s + 77, 3) * valley.amp * 0.16;
  // A ridge wall along the east side gives every valley a recognisable spine.
  const ridgeLine = Math.max(0, (x - 2600) / 3800);
  h += ridgeLine * ridgeLine * valley.amp * valley.ridge * 1.6;
  if (valley.river) {
    const d = Math.abs(x - riverCentreX(valley, z));
    const carve = Math.max(0, 1 - d / 420);
    h -= carve * carve * (valley.amp * 0.55 + 14);
  }
  // Flatten the three runway pads and their approaches.
  for (const pad of padsOf(valley)) {
    const dx = x - pad.x;
    const dz = z - pad.z;
    const dist = Math.hypot(dx, dz);
    const flatR = pad.length * 0.85;
    if (dist < flatR + 500) {
      const t = Math.min(1, Math.max(0, (dist - flatR) / 500));
      const smooth = t * t * (3 - 2 * t);
      h = 12 * (1 - smooth) + h * smooth;
    }
  }
  return h;
}

export function isWater(valley, x, z) {
  return heightAt(valley, x, z) < valley.water;
}

function mixColour(a, b, t) {
  const pa = [parseInt(a.slice(1, 3), 16), parseInt(a.slice(3, 5), 16), parseInt(a.slice(5, 7), 16)];
  const pb = [parseInt(b.slice(1, 3), 16), parseInt(b.slice(3, 5), 16), parseInt(b.slice(5, 7), 16)];
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
  return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
}

export function groundColour(valley, h, slope) {
  if (h < valley.water + 2.5) return valley.shore;
  const t = Math.min(1, Math.max(0, h / (valley.amp * 1.5 + 60)));
  let col = t < 0.55 ? mixColour(valley.low, valley.mid, t / 0.55)
                     : mixColour(valley.mid, valley.high, (t - 0.55) / 0.45);
  if (slope > 0.85) col = mixColour('#8a7a66', '#6e6258', Math.min(1, slope - 0.85));
  return col;
}

// Named features the renderer draws and courses reference: a lighthouse on
// the water side, beacon towers along the route, and a small town by home.
export function featuresOf(valley) {
  const pads = padsOf(valley);
  const feats = [
    { kind: 'lighthouse', x: pads[1].x - 900, z: pads[1].z + 500, name: valley.name + ' Light' },
    { kind: 'town', x: pads[0].x + 700, z: pads[0].z + 600, name: valley.name + ' Town' },
    { kind: 'tower', x: 1800, z: -2600, name: 'Beacon One' },
    { kind: 'tower', x: 3400, z: -4600, name: 'Beacon Two' },
    { kind: 'tower', x: -2200, z: -3400, name: 'Beacon Three' },
  ];
  return feats.map((f) => ({ ...f, y: heightAt(valley, f.x, f.z) }));
}

// Scatter test for trees/rocks: deterministic per lattice cell.
export function scatterAt(valley, gx, gz) {
  const r = hash2(gx, gz, valley.seed + 913);
  if (r > 0.16) return null;
  const x = gx * 42 + (r * 977 % 30);
  const z = gz * 42 + (r * 613 % 30);
  const h = heightAt(valley, x, z);
  if (h < valley.water + 3) return null;
  return { x, z, y: h, kind: r < 0.11 ? 'pine' : 'rock', scale: 0.8 + r * 3 };
}
