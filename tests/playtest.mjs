// Headless playtest for DRUMPOST. Run: node tests/playtest.mjs
//
// 1. Screen-relative controls: for camera yaws 0/90/180/270 in chase and
//    cockpit views, each key's stick direction (from input.js, derived
//    from the camera basis) and the aircraft's actual velocity change
//    (from aircraft.js) are projected with the renderer's own project()
//    and must land in that key's screen quadrant: W up, S down, A left,
//    D right.
// 2. Win path: the autopilot flies a full delivery sortie through
//    missions.js to a graded landing; the debrief must offer a next
//    action and pay.
// 3. Lose path: a powerless dive must end in the lost screen with a
//    retry action.
// 4. Content scale: 72 sorties, 12 valleys, 5 aircraft, 36 refits,
//    24 storm fronts, 18 damage parts, 40 feats.
// 5. Entry program: main.ts exits 0 twice with identical dossier bytes.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

import { VALLEYS } from '../game/src/terrain.js';
import { AIRCRAFT, DAMAGE_PARTS, createAircraftState, stepFlight } from '../game/src/aircraft.js';
import { ALL_COURSES, REFITS, FEATS, stormFrontsOf, buildCourse } from '../game/src/courses.js';
import { viewBasis, screenDirection, headingVector } from '../game/src/camera.js';
import { screenRelativeCommand } from '../game/src/input.js';
import { createSeason, createSortie, stepSortie, chooseDecision, autopilotCommand } from '../game/src/missions.js';

let failures = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (detail ? '  — ' + detail : ''));
  if (!ok) failures++;
}

// ---- 4. Content scale -------------------------------------------------
check('72 sorties', ALL_COURSES.length === 72, String(ALL_COURSES.length));
check('12 valleys', VALLEYS.length === 12);
check('5 aircraft', AIRCRAFT.length === 5);
check('36 refits', REFITS.length === 36, String(REFITS.length));
check('40 feats', FEATS.length === 40, String(FEATS.length));
check('18 damage parts', DAMAGE_PARTS.length === 18);
const fronts = VALLEYS.reduce((n, v) => n + stormFrontsOf(v).length, 0);
check('24 storm fronts', fronts === 24, String(fronts));

// ---- 1. Screen-relative controls --------------------------------------
const KEY_EXPECT = {
  w: { axis: 'dy', sign: -1, name: 'W up-screen' },
  s: { axis: 'dy', sign: 1, name: 'S down-screen' },
  a: { axis: 'dx', sign: -1, name: 'A left-screen' },
  d: { axis: 'dx', sign: 1, name: 'D right-screen' },
};

function velocityOf(state) {
  const f = headingVector(state.heading, state.pitch);
  return { x: f.x * state.speedKnots, y: f.y * state.speedKnots, z: f.z * state.speedKnots };
}

for (const yawDeg of [0, 90, 180, 270]) {
  for (const mode of ['chase', 'cockpit']) {
    const state = createAircraftState(AIRCRAFT[1], { x: 0, y: 320, z: 0, heading: (yawDeg * Math.PI) / 180 });
    state.speedKnots = 96;
    state.throttle = 0.6;
    state.onGround = false;
    const basis = viewBasis(state, mode);
    const ahead = {
      x: state.x + basis.forward.x * 160,
      y: state.y + basis.forward.y * 160,
      z: state.z + basis.forward.z * 160,
    };
    for (const [key, exp] of Object.entries(KEY_EXPECT)) {
      const keys = { w: false, s: false, a: false, d: false, q: false, e: false, shift: false, ctrl: false };
      keys[key] = true;
      const cmd = screenRelativeCommand(keys, basis, null);
      const stick = screenDirection(basis, ahead, cmd.stickWorld);
      const stickOk = stick && Math.sign(stick[exp.axis]) === exp.sign && Math.abs(stick[exp.axis]) > 0.5;
      // Fly it: one second of the same command through the flight model,
      // then project the velocity change with the same basis.
      const flown = createAircraftState(AIRCRAFT[1], { x: 0, y: 320, z: 0, heading: (yawDeg * Math.PI) / 180 });
      flown.speedKnots = 96;
      flown.throttle = 0.6;
      flown.onGround = false;
      const v0 = velocityOf(flown);
      for (let i = 0; i < 30; i++) {
        stepFlight(flown, cmd, 1 / 30, { groundY: 0, windX: 0, windZ: 0, icingRate: 0, turbulence: 0 });
      }
      const v1 = velocityOf(flown);
      const raw = { x: v1.x - v0.x, y: v1.y - v0.y, z: v1.z - v0.z };
      const len = Math.hypot(raw.x, raw.y, raw.z) || 1;
      const delta = { x: raw.x / len, y: raw.y / len, z: raw.z / len };
      const flownDir = screenDirection(basis, ahead, delta);
      const flownOk = flownDir && Math.sign(flownDir[exp.axis]) === exp.sign && Math.abs(flownDir[exp.axis]) > 0.2;
      check(
        exp.name + ' @ yaw ' + yawDeg + ' ' + mode,
        !!(stickOk && flownOk),
        'stick ' + JSON.stringify(stick) + ' flown ' + JSON.stringify(flownDir),
      );
    }
  }
}

// ---- 2. Win path --------------------------------------------------------
{
  const season = createSeason();
  const sortie = createSortie(buildCourse(0, 0), AIRCRAFT[1], season);
  sortie.phase = 'fly';
  const dt = 1 / 20;
  let steps = 0;
  while (sortie.phase === 'fly' && steps < 20 * 900) {
    if (sortie.decision) chooseDecision(sortie, 0);
    stepSortie(sortie, autopilotCommand(sortie), dt);
    steps++;
  }
  check('win path reaches debrief', sortie.phase === 'debrief', 'phase=' + sortie.phase + ' t=' + Math.round(sortie.time) + 's rings=' + sortie.ringsDone);
  check('win result offers next action', !!(sortie.result && sortie.result.won && sortie.result.nextAction), JSON.stringify(sortie.result));
  check('win pays credits', sortie.pay > 0, 'pay=' + sortie.pay);
  check('landing graded', !!(sortie.grade && sortie.grade.grade), JSON.stringify(sortie.grade));
}

// ---- 3. Lose path -------------------------------------------------------
{
  const season = createSeason();
  const sortie = createSortie(buildCourse(0, 0), AIRCRAFT[1], season);
  sortie.phase = 'fly';
  const ac = sortie.aircraft;
  ac.x = 1500; ac.z = -2000; ac.y = 260;
  ac.speedKnots = 92;
  ac.fuel = 0;
  ac.drums = 0;
  ac.onGround = false;
  const dt = 1 / 20;
  let steps = 0;
  while (sortie.phase === 'fly' && steps < 20 * 240) {
    stepSortie(sortie, { pitch: -1, bank: 0.4, throttleDelta: -1, rudder: 0 }, dt);
    steps++;
  }
  check('lose path reaches lost screen', sortie.phase === 'lost', 'phase=' + sortie.phase);
  check('lose result offers retry', !!(sortie.result && !sortie.result.won && sortie.result.nextAction === 'Fly it again'), JSON.stringify(sortie.result));
}

// ---- 5. Entry program ---------------------------------------------------
{
  const root = new URL('..', import.meta.url).pathname;
  const hashes = [];
  for (let run = 0; run < 2; run++) {
    const out = mkdtempSync(join(tmpdir(), 'drumpost-out-'));
    const proc = spawnSync(process.execPath, ['main.ts'], {
      cwd: root,
      env: { ...process.env, MAKEFUN_OUTPUT_DIR: out },
      encoding: 'utf8',
    });
    check('main.ts run ' + (run + 1) + ' exits 0', proc.status === 0, (proc.stderr || '').trim().slice(0, 160));
    const dossierPath = join(out, 'dossier.json');
    check('main.ts run ' + (run + 1) + ' writes dossier', existsSync(dossierPath));
    if (!existsSync(dossierPath)) continue;
    hashes.push(createHash('sha256').update(readFileSync(dossierPath)).digest('hex'));
    check('main.ts run ' + (run + 1) + ' copies game', existsSync(join(out, 'game', 'index.html')));
  }
  check('identical dossier on two runs', hashes.length === 2 && hashes[0] === hashes[1], hashes.join(' vs '));
}

console.log(failures === 0 ? '\nALL PLAYTEST CHECKS PASSED' : '\n' + failures + ' CHECKS FAILED');
process.exitCode = failures === 0 ? 0 : 1;
