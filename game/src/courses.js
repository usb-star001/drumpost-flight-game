// Courses: the 72 sorties of the season (12 valleys x 6 sortie kinds),
// the 24 storm-front scripts that close fields, the 36 refits bought
// between sorties, and the 40 feats of the season log. A course is pure
// data built from a seed; missions.js flies it.

import { SORTIE_KINDS } from './config.js';
import { VALLEYS, padsOf, featuresOf, heightAt } from './terrain.js';
import { mulberry32, range } from './random.js';

export const REFIT_SYSTEMS = [
  { id: 'engine', name: 'Engine',   part: 'engine',  blurb: 'more power, less heat' },
  { id: 'tanks',  name: 'Tanks',    part: 'tanks',   blurb: 'bigger tank, sealed lines' },
  { id: 'wings',  name: 'Wings',    part: 'aileron', blurb: 'crisper roll, kinder stall' },
  { id: 'gear',   name: 'Gear',     part: 'gear',    blurb: 'softer touchdowns, stronger brakes' },
  { id: 'radio',  name: 'Radio',    part: 'radio',   blurb: 'earlier front warnings' },
  { id: 'deice',  name: 'De-ice',   part: 'deice',   blurb: 'boots and heated pitot' },
];

export const REFITS = [];
for (const sys of REFIT_SYSTEMS) {
  for (let tier = 1; tier <= 6; tier++) {
    REFITS.push({
      id: sys.id + '-' + tier,
      system: sys.id,
      tier,
      name: sys.name + ' Mk ' + tier,
      cost: 120 * tier * tier,
      blurb: sys.blurb,
    });
  }
}

export const FEATS = [
  'First delivery', 'Ten drums home', 'Fifty drums home', 'A hundred drums home',
  'Clean ring run', 'On-speed streak x5', 'On-speed streak x12', 'Siphon master',
  'Glide-in landing', 'Dead-stick arrival', 'Storm diverted', 'Beat the front',
  'Night landing', 'Beacon chain lit', 'Lighthouse relief', 'Photo ace',
  'Feather touchdown', 'Crosswind landing', 'Short-strip stop', 'Heavy arrival',
  'Light arrival', 'No damage sortie', 'One-wing wonder', 'Iced but home',
  'Valley cleared', 'Three valleys cleared', 'Six valleys cleared', 'Season complete',
  'First refit', 'Full refit set', 'Season rich', 'Par beater',
  'Photo survey perfect', 'Ring centurion', 'Drum miser', 'Drum burner',
  'Low pass', 'High survey', 'Dawn patrol', 'Last light arrival',
];

// 24 storm-front scripts: two per valley. A front is a wall of weather
// moving across the valley on a timer; when it reaches a strip, that strip
// closes. `closesAt` is seconds into the sortie.
export function stormFrontsOf(valley) {
  const rng = mulberry32(valley.seed + 4242);
  return [0, 1].map((i) => ({
    id: valley.id + '-front-' + i,
    name: (i === 0 ? 'First front' : 'Second front') + ' over ' + valley.name,
    closesDestAt: Math.round(range(rng, 240, 420)),
    closesDivertAt: Math.round(range(rng, 420, 620)),
    windKnots: Math.round(range(rng, 14, 30)),
    windFrom: Math.round(range(rng, 0, 359)),
    lightning: rng() > 0.45,
  }));
}

function routePoints(valley, kind, rng) {
  const pads = padsOf(valley);
  const home = pads[0];
  const dest = pads[1];
  const divert = pads[2];
  const feats = featuresOf(valley);
  const points = [];
  const legs = kind.id === 'rings' ? 12 : 9;
  for (let i = 1; i <= legs; i++) {
    const t = i / (legs + 1);
    const bend = Math.sin(t * Math.PI * (1.2 + rng() * 0.8)) * range(rng, 500, 1300);
    const x = home.x + (dest.x - home.x) * t + bend * 0.6;
    const z = home.z + (dest.z - home.z) * t - bend * 0.4;
    const ground = heightAt(valley, x, z);
    const alt = kind.id === 'survey' ? ground + range(rng, 260, 340)
      : kind.id === 'lighthouse' ? ground + range(rng, 90, 150)
      : ground + range(rng, 150, 300);
    points.push({ x, z, y: alt, ground });
  }
  return { home, dest, divert, feats, points };
}

export function buildCourse(valleyIndex, kindIndex) {
  const valley = VALLEYS[valleyIndex % VALLEYS.length];
  const kind = SORTIE_KINDS[kindIndex % SORTIE_KINDS.length];
  const rng = mulberry32(valley.seed * 31 + kindIndex * 7717);
  const route = routePoints(valley, kind, rng);
  const front = stormFrontsOf(valley)[kindIndex % 2];
  const time = kind.id === 'night' ? 'night' : valley.time;
  const windFrom = (front.windFrom + Math.round(range(rng, -30, 30)) + 360) % 360;
  const rings = route.points.map((p, i) => {
    const prev = i > 0 ? route.points[i - 1] : route.home;
    return {
    index: i,
    x: p.x, y: p.y, z: p.z,
    heading: Math.atan2(p.x - prev.x, -(p.z - prev.z)),
    radius: kind.id === 'rings' ? 34 : 42,
    speedBand: [72, 108],       // on-speed band: discipline, not raw speed
    altBand: kind.id === 'survey' ? [p.y - 40, p.y + 40] : null,
    beacon: kind.id === 'lighthouse' || kind.id === 'night',
    lit: kind.id !== 'lighthouse',
    done: false,
    clean: false,
    };
  });
  const goals = buildGoals(kind, rings, front);
  return {
    id: valley.id + '-' + kind.id,
    valley, kind, time,
    title: valley.name + ' — ' + kind.name,
    home: route.home, dest: route.dest, divert: route.divert,
    features: route.feats,
    rings,
    front,
    wind: { fromDeg: windFrom, knots: front.windKnots },
    parSeconds: Math.round(range(rng, 300, 460)),
    payPerDrum: Math.round(range(rng, 90, 150)),
    carriageFee: 18,            // a burned drum still earns this much
    goals,
    radioIntro: radioLine(valley, kind),
  };
}

function buildGoals(kind, rings, front) {
  const goals = [
    { id: 'takeoff', text: 'Take off and climb to 300 ft', done: false },
    { id: 'rings', text: 'Thread the rings ' + rings.length + '/' + rings.length, done: false, count: 0, total: rings.length },
  ];
  if (kind.id === 'delivery') goals.push({ id: 'drums', text: 'Deliver drums unburned', done: false });
  if (kind.id === 'lighthouse') goals.push({ id: 'beacons', text: 'Light every beacon in sequence', done: false });
  if (kind.id === 'survey') goals.push({ id: 'photos', text: 'Frame each landmark in its altitude band', done: false });
  if (kind.id === 'divert') goals.push({ id: 'front', text: 'Land before the front closes the strip', done: false });
  goals.push({ id: 'land', text: 'Land and stop on the strip', done: false });
  goals.push({ id: 'bonus-fuel', text: 'Bonus: land with fuel in the tank', done: false, bonus: 150 });
  goals.push({ id: 'bonus-clean', text: 'Bonus: no new damage', done: false, bonus: 200 });
  return goals;
}

function radioLine(valley, kind) {
  const lines = {
    delivery: valley.keeper + ': drums are waiting at ' + valley.name + ' Strip. Bring them home whole if you can.',
    rings: valley.keeper + ': rings are up over ' + valley.name + '. On speed, not flat out.',
    lighthouse: valley.keeper + ': the beacons are dark. Light them in sequence and the boats will follow.',
    divert: valley.keeper + ': a front is coming for ' + valley.name + '. Land before it closes us, or divert.',
    survey: valley.keeper + ': survey wants each landmark framed in its band. Steady hands.',
    night: valley.keeper + ': beacon chain is lit. Follow the lights home.',
  };
  return lines[kind.id] || lines.delivery;
}

export const ALL_COURSES = [];
for (let v = 0; v < VALLEYS.length; v++) {
  for (let k = 0; k < SORTIE_KINDS.length; k++) {
    ALL_COURSES.push(buildCourse(v, k));
  }
}
