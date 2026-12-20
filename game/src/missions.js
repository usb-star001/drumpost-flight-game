// Missions: the sortie state machine. It flies a course from courses.js
// with the flight model from aircraft.js: rings, beacons, storm-front
// timers, drum decisions, damage events, graded landings, pay and feats.
// Pure logic with no DOM, so the headless playtest drives real win and
// lose paths through the same code the browser runs.

import { FLIGHT } from './config.js';
import { createAircraftState, stepFlight, burnDrum, damagePart, clamp, wrapAngle } from './aircraft.js';
import { heightAt, padsOf } from './terrain.js';
import { mulberry32 } from './random.js';

export function createSeason() {
  return {
    credits: 600,
    refitTiers: {},
    completed: new Set(),
    closedValleys: new Set(),
    feats: new Set(),
    log: [],
    drumsDelivered: 0,
    sortiesFlown: 0,
  };
}

export function applyRefits(airframe, season) {
  const t = season.refitTiers;
  const out = { ...airframe };
  out.cruise += (t.engine || 0) * 2;
  out.climb += (t.engine || 0) * 0.25;
  out.tank += (t.tanks || 0) * 12;
  out.handling += (t.wings || 0) * 0.03;
  return out;
}

export function createSortie(course, airframe, season) {
  const home = course.home;
  const groundY = heightAt(course.valley, home.x, home.z);
  const ac = createAircraftState(applyRefits(airframe, season), {
    x: home.x, y: groundY + 1.2, z: home.z, heading: home.heading,
  });
  const rng = mulberry32(course.valley.seed + course.rings.length * 131);
  return {
    course, season, aircraft: ac, rng,
    phase: 'brief',          // brief -> fly -> debrief | lost
    time: 0,
    score: 0,
    streak: 0,
    ringsDone: 0,
    photosDone: 0,
    decision: null,          // { id, title, options:[{label,detail}], timer }
    decisionCooldown: 0,
    destClosed: false,
    divertClosed: false,
    landedAt: null,
    grade: null,
    pay: 0,
    events: [],
    radio: course.radioIntro,
    radioTimer: 9,
    damageTaken: false,
    touchdown: null,
    result: null,
  };
}

function windVector(course) {
  const rad = (course.wind.fromDeg * Math.PI) / 180;
  const ms = course.wind.knots * 0.514444;
  return { x: -Math.sin(rad) * ms, z: Math.cos(rad) * ms };
}

function icingRateAt(sortie) {
  const cold = ['ridge', 'tundra', 'fjord'].includes(sortie.course.valley.id);
  const alt = sortie.aircraft.y;
  if (!cold) return 0;
  return alt > 380 && alt < 760 ? 0.05 : -0.01;
}

function nextRing(sortie) {
  return sortie.course.rings.find((r) => !r.done) || null;
}

function ringPassed(sortie, ring, prev) {
  const ac = sortie.aircraft;
  const dNow = Math.hypot(ac.x - ring.x, ac.y - ring.y, ac.z - ring.z);
  const dPrev = Math.hypot(prev.x - ring.x, prev.y - ring.y, prev.z - ring.z);
  return dPrev > ring.radius && dNow <= ring.radius * 1.6 && dNow < dPrev;
}

function onSpeed(sortie, ring) {
  const s = sortie.aircraft.speedKnots;
  return s >= ring.speedBand[0] && s <= ring.speedBand[1];
}

function offerDecision(sortie, decision) {
  if (sortie.decision || sortie.decisionCooldown > 0) return;
  sortie.decision = { ...decision, timer: 9 };
  sortie.events.push({ type: 'decision', id: decision.id });
}

export function chooseDecision(sortie, optionIndex) {
  const d = sortie.decision;
  if (!d) return;
  const opt = d.options[optionIndex] || d.options[0];
  sortie.decision = null;
  sortie.decisionCooldown = 14;
  if (d.id === 'drums' && opt.action === 'burn') {
    burnDrum(sortie.aircraft);
    burnDrum(sortie.aircraft);
    sortie.radio = 'Two drums in the tanks. Lighter already — climb when ready.';
    sortie.events.push({ type: 'burn' });
  } else if (d.id === 'drums') {
    sortie.radio = 'Carrying them whole. Mind the long landing.';
  } else if (d.id === 'front' && opt.action === 'divert') {
    sortie.radio = 'Diverting. The strip will still be there tomorrow.';
    sortie.events.push({ type: 'divert' });
  } else if (d.id === 'front') {
    sortie.radio = 'Pushing on. Land before the wall, or not at all.';
  }
  sortie.radioTimer = 7;
}

function checkRings(sortie, prev) {
  const ring = nextRing(sortie);
  if (!ring) return;
  const ac = sortie.aircraft;
  if (ring.beacon && sortie.course.kind.id === 'lighthouse' && !ring.lit) {
    // Lighthouse beacons light in sequence as each is threaded.
  }
  if (!ringPassed(sortie, ring, prev)) return;
  ring.done = true;
  ring.lit = true;
  sortie.ringsDone += 1;
  const clean = onSpeed(sortie, ring);
  ring.clean = clean;
  let points = clean ? 200 : 90;
  if (clean) {
    sortie.streak += 1;
    // Siphon credit: an on-speed ring refills part of a drum. Partial on
    // purpose — it softens the burn decision, never erases it.
    ac.siphon += 0.25;
    if (ac.siphon >= 1) {
      ac.siphon -= 1;
      ac.fuel = Math.min(ac.airframe.tank, ac.fuel + FLIGHT.drumLitres * 0.6);
      sortie.events.push({ type: 'siphon' });
    }
  } else {
    sortie.streak = 0;
  }
  if (ring.altBand && ac.y >= ring.altBand[0] && ac.y <= ring.altBand[1]) {
    sortie.photosDone += 1;
    points += 120;
    sortie.events.push({ type: 'photo' });
  }
  sortie.score += points;
  sortie.events.push({ type: 'ring', clean, index: ring.index });
}

function padUnder(sortie) {
  const ac = sortie.aircraft;
  for (const pad of padsOf(sortie.course.valley)) {
    const dx = ac.x - pad.x;
    const dz = ac.z - pad.z;
    const along = dx * Math.sin(pad.heading) - dz * Math.cos(pad.heading);
    const across = dx * Math.cos(pad.heading) + dz * Math.sin(pad.heading);
    if (Math.abs(along) < pad.length / 2 && Math.abs(across) < pad.width / 2) {
      return { pad, along, across };
    }
  }
  return null;
}

export function gradeLanding(sortie, touchdown) {
  const ac = sortie.aircraft;
  let score = 100;
  score -= Math.max(0, Math.abs(touchdown.sink) - 1.5) * 7;
  score -= Math.max(0, touchdown.speed - 72) * 0.7;
  score -= Math.abs(touchdown.across) * 0.9;
  score -= touchdown.crosswind * 1.1;
  if (ac.damage.gear < 0.7) score = Math.min(score, 55);
  score = clamp(Math.round(score), 5, 100);
  const grade = score >= 90 ? 'S' : score >= 78 ? 'A' : score >= 62 ? 'B' : score >= 45 ? 'C' : 'D';
  return { score, grade };
}

function finishSortie(sortie, landedPad) {
  const ac = sortie.aircraft;
  const course = sortie.course;
  const grade = sortie.grade || { score: 40, grade: 'D' };
  const delivered = ac.drums;
  let pay = delivered * course.payPerDrum + ac.drumsBurned * course.carriageFee;
  pay += sortie.score;
  pay += grade.score * 2;
  if (ac.fuel > 4) pay += 150;
  if (!sortie.damageTaken) pay += 200;
  if (sortie.time <= course.parSeconds) pay += 180;
  sortie.pay = Math.round(pay);
  sortie.phase = 'debrief';
  sortie.result = {
    won: true,
    title: 'Delivered to ' + landedPad.name,
    grade: grade.grade,
    gradeScore: grade.score,
    delivered,
    burned: ac.drumsBurned,
    pay: sortie.pay,
    time: Math.round(sortie.time),
    nextAction: 'Next sortie',
  };
  const s = sortie.season;
  s.credits += sortie.pay;
  s.completed.add(course.id);
  s.drumsDelivered += delivered;
  s.sortiesFlown += 1;
  s.log.push(course.title + ' — grade ' + grade.grade + ', ' + delivered + ' drums, ' + sortie.pay + ' cr');
  awardFeats(sortie);
  sortie.events.push({ type: 'win' });
}

function loseSortie(sortie, reason) {
  sortie.phase = 'lost';
  sortie.result = {
    won: false,
    title: 'Sortie lost',
    reason,
    delivered: 0,
    burned: sortie.aircraft.drumsBurned,
    pay: 0,
    time: Math.round(sortie.time),
    nextAction: 'Fly it again',
  };
  sortie.season.sortiesFlown += 1;
  sortie.season.log.push(sortie.course.title + ' — lost: ' + reason);
  sortie.events.push({ type: 'lose' });
}

function awardFeats(sortie) {
  const s = sortie.season;
  const ac = sortie.aircraft;
  const add = (name) => s.feats.add(name);
  add('First delivery');
  if (s.drumsDelivered >= 10) add('Ten drums home');
  if (s.drumsDelivered >= 50) add('Fifty drums home');
  if (s.drumsDelivered >= 100) add('A hundred drums home');
  if (sortie.ringsDone >= sortie.course.rings.length) add('Clean ring run');
  if (sortie.streak >= 5) add('On-speed streak x5');
  if (sortie.streak >= 12) add('On-speed streak x12');
  if (ac.drumsBurned === 0) add('Drum miser');
  if (ac.drumsBurned >= 3) add('Drum burner');
  if (!sortie.damageTaken) add('No damage sortie');
  if (sortie.course.kind.id === 'night') add('Night landing');
  if (sortie.course.kind.id === 'divert') add('Beat the front');
  if (sortie.grade && sortie.grade.grade === 'S') add('Feather touchdown');
  if (s.completed.size >= 6) add('Valley cleared');
  if (s.completed.size >= 72) add('Season complete');
}

function damageEvents(sortie, dt) {
  const ac = sortie.aircraft;
  const rng = sortie.rng;
  const agl = ac.y - heightAt(sortie.course.valley, ac.x, ac.z);
  // Bird strike: low over the town side of the valley.
  if (agl > 8 && agl < 90 && rng() < dt * 0.012) {
    damagePart(ac, 'lflap', 0.34);
    sortie.damageTaken = true;
    sortie.radio = 'Bird strike — left flap is bent. She will roll with flaps out.';
    sortie.radioTimer = 8;
    sortie.events.push({ type: 'damage', part: 'lflap' });
  }
  // Lightning near the front wall.
  const front = sortie.course.front;
  if (front.lightning && sortie.time > front.closesDestAt - 90 && rng() < dt * 0.02) {
    damagePart(ac, 'engine', 0.28);
    sortie.damageTaken = true;
    sortie.radio = 'Lightning! Engine is rough — power is capped.';
    sortie.radioTimer = 8;
    sortie.events.push({ type: 'damage', part: 'engine' });
  }
}

export function stepSortie(sortie, cmd, dt) {
  if (sortie.phase === 'brief') sortie.phase = 'fly';
  if (sortie.phase !== 'fly') return sortie;
  const ac = sortie.aircraft;
  const course = sortie.course;
  sortie.time += dt;
  sortie.decisionCooldown = Math.max(0, sortie.decisionCooldown - dt);
  sortie.radioTimer = Math.max(0, sortie.radioTimer - dt);

  const prev = { x: ac.x, y: ac.y, z: ac.z };
  const groundY = heightAt(course.valley, ac.x, ac.z);
  const wind = windVector(course);
  const front = course.front;
  const nearFront = sortie.time > front.closesDestAt - 120;
  const env = {
    groundY,
    windX: wind.x, windZ: wind.z,
    icingRate: icingRateAt(sortie),
    turbulence: nearFront ? 0.7 : 0.15,
  };
  const wasAirborne = !ac.onGround;
  const sinkBefore = ac.verticalSpeed;
  stepFlight(ac, cmd, dt, env);

  // Touchdown capture for grading.
  if (wasAirborne && ac.onGround && !ac.crashed) {
    const under = padUnder(sortie);
    sortie.touchdown = {
      sink: sinkBefore,
      speed: ac.speedKnots,
      across: under ? under.across : 60,
      crosswind: course.wind.knots * 0.4,
      pad: under ? under.pad : null,
    };
    if (sinkBefore < -5) {
      damagePart(ac, 'gear', 0.3);
      sortie.damageTaken = true;
    }
  }

  if (ac.crashed) {
    loseSortie(sortie, 'The aircraft ' + ac.crashReason + '.');
    return sortie;
  }

  checkRings(sortie, prev);
  damageEvents(sortie, dt);

  // Storm front: closes the destination, then the divert.
  if (!sortie.destClosed && sortie.time >= front.closesDestAt) {
    sortie.destClosed = true;
    sortie.radio = course.dest.name + ' is closed by the front. Divert or put down rough.';
    sortie.radioTimer = 9;
    sortie.events.push({ type: 'front-closed' });
    if (ac.damage.radio > 0.4) {
      offerDecision(sortie, {
        id: 'front',
        title: 'FRONT CLOSED ' + course.dest.name.toUpperCase(),
        options: [
          { label: 'DIVERT to ' + course.divert.name, detail: 'safe strip, half pay', action: 'divert' },
          { label: 'PUSH ON and land rough', detail: 'full pay if you stop in one piece', action: 'push' },
        ],
      });
    }
  }
  if (!sortie.divertClosed && sortie.time >= front.closesDivertAt) {
    sortie.divertClosed = true;
    sortie.radio = 'The divert is closed too. Any flat ground will have to do.';
    sortie.radioTimer = 9;
  }
  if (!sortie.destClosed && front.closesDestAt - sortie.time < 70 && front.closesDestAt - sortie.time > 0 && ac.damage.radio > 0.4) {
    offerDecision(sortie, {
      id: 'front',
      title: 'FRONT IN ' + Math.ceil(front.closesDestAt - sortie.time) + ' S — YOUR CALL',
      options: [
        { label: 'LAND NOW at ' + course.dest.name, detail: 'beat the wall, full pay', action: 'push' },
        { label: 'DIVERT to ' + course.divert.name, detail: 'safe strip, half pay', action: 'divert' },
      ],
    });
  }

  // Drum decision: low tank with drums still on the rack.
  if (ac.fuel < ac.airframe.tank * 0.24 && ac.drums >= 2 && !ac.onGround) {
    offerDecision(sortie, {
      id: 'drums',
      title: 'TANK LOW — ' + ac.drums + ' DRUMS ON THE RACK',
      options: [
        { label: 'BURN 2 DRUMS', detail: 'lighter, climbs now, carriage fee only', action: 'burn' },
        { label: 'CARRY THEM', detail: 'full pay, long landing, glide if she quits', action: 'carry' },
      ],
    });
  }

  if (sortie.decision) {
    sortie.decision.timer -= dt;
    if (sortie.decision.timer <= 0) chooseDecision(sortie, 0);
  }

  // Goals.
  for (const g of course.goals) {
    if (g.id === 'takeoff' && ac.y - groundY > 90) g.done = true;
    if (g.id === 'rings') { g.count = sortie.ringsDone; g.done = sortie.ringsDone >= g.total; }
    if (g.id === 'drums') g.done = ac.drums > 0;
    if (g.id === 'photos') g.done = sortie.photosDone >= course.rings.length;
    if (g.id === 'beacons') g.done = sortie.ringsDone >= course.rings.length;
    if (g.id === 'front') g.done = !sortie.destClosed;
    if (g.id === 'bonus-fuel') g.done = ac.fuel > 4;
    if (g.id === 'bonus-clean') g.done = !sortie.damageTaken;
  }

  // Stopped: on a pad is a delivery; off a pad is a rough arrival or a loss.
  if (ac.onGround && ac.speedKnots < 2 && sortie.time > 6) {
    const under = padUnder(sortie);
    if (sortie.touchdown) sortie.grade = gradeLanding(sortie, sortie.touchdown);
    if (under && under.pad.id !== 'home') {
      const closed = (under.pad.id === 'dest' && sortie.destClosed) || (under.pad.id === 'divert' && sortie.divertClosed);
      if (closed && sortie.grade && sortie.grade.score < 45) {
        loseSortie(sortie, 'Put down on a closed strip in the storm and slid off the end.');
      } else {
        if (under.pad.id === 'divert') sortie.score = Math.round(sortie.score * 0.5);
        finishSortie(sortie, under.pad);
      }
    } else if (under && under.pad.id === 'home' && sortie.ringsDone > 0) {
      loseSortie(sortie, 'Turned back and landed at home with the drums undelivered.');
    } else if (!under && sortie.ringsDone > 0) {
      if (sortie.grade && sortie.grade.score >= 45) {
        finishSortie(sortie, { name: 'rough ground' });
      } else {
        loseSortie(sortie, 'Put down in the rough and broke the gear.');
      }
    }
  }
  return sortie;
}

// Simple autopilot used by the playtest and the attract-mode title flight:
// steers toward the next ring or the destination pad using the same
// screen-relative command shape a player produces.
export function autopilotCommand(sortie, basis) {
  const ac = sortie.aircraft;
  const ring = nextRing(sortie);
  if (ring) {
    const dx = ring.x - ac.x;
    const dz = ring.z - ac.z;
    const diff = wrapAngle(Math.atan2(dx, -dz) - ac.heading);
    return {
      pitch: clamp((ring.y - ac.y) / 90, -0.8, 0.8),
      bank: clamp(diff * 1.6, -1, 1),
      throttleDelta: ac.speedKnots < 92 ? 1 : ac.speedKnots > 104 ? -1 : 0,
      rudder: 0,
      _basis: basis || null,
    };
  }
  // On the ground after touchdown: throttle closed, wings level, roll out.
  if (ac.onGround) {
    return { pitch: 0, bank: 0, throttleDelta: -1, rudder: 0, _basis: basis || null };
  }
  // Landing, flown like a landing: first to an approach fix on the strip
  // centreline, then down a 3-degree glide slope to the touchdown point
  // with wings near level, correcting cross-track with small banks.
  const dest = sortie.course.dest;
  const stripY = heightAt(sortie.course.valley, dest.x, dest.z);
  const axis = { x: Math.sin(dest.heading), z: -Math.cos(dest.heading) };
  const right = { x: Math.cos(dest.heading), z: Math.sin(dest.heading) };
  const fix = { x: dest.x - axis.x * 2200, z: dest.z - axis.z * 2200 };
  const touch = { x: dest.x + axis.x * 80, z: dest.z + axis.z * 80 };
  const relFix = { x: ac.x - fix.x, z: ac.z - fix.z };
  const along = relFix.x * axis.x + relFix.z * axis.z;
  const lateral = relFix.x * right.x + relFix.z * right.z;
  const distTouch = Math.hypot(touch.x - ac.x, touch.z - ac.z);
  const onFinal = along > -150 && along < 2400 && Math.abs(lateral) < 520;
  if (!onFinal) {
    const dx = fix.x - ac.x;
    const dz = fix.z - ac.z;
    const diff = wrapAngle(Math.atan2(dx, -dz) - ac.heading);
    return {
      pitch: clamp((stripY + 130 - ac.y) / 70, -0.8, 0.8),
      bank: clamp(diff * 1.6, -1, 1),
      throttleDelta: ac.speedKnots < 84 ? 1 : ac.speedKnots > 96 ? -1 : 0,
      rudder: 0,
      _basis: basis || null,
    };
  }
  // Cross-track correction strong enough to crab through the wind drift:
  // a gentle gain settles into a parallel offset beside the strip.
  const desiredHeading = dest.heading - clamp(lateral / 60, -0.65, 0.65);
  const diff = wrapAngle(desiredHeading - ac.heading);
  // The slope reaches strip height 40 m before the touchdown point, and
  // pitch carries the glide angle as feed-forward: proportional-only
  // pitch lags the slope and floats past the strip.
  const desiredAlt = stripY + clamp((distTouch - 40) * 0.052, 0, 130);
  const agl = ac.y - heightAt(sortie.course.valley, ac.x, ac.z);
  let pitch;
  if (agl < 9 && distTouch < 420) {
    pitch = -0.09; // settle onto the strip
  } else {
    pitch = clamp((desiredAlt - ac.y) / 25, -0.4, 0.4) - 0.055;
  }
  return {
    pitch,
    bank: clamp(diff * 1.4, -0.38, 0.38),
    throttleDelta: ac.speedKnots < 64 ? 1 : ac.speedKnots > 78 ? -1 : 0,
    rudder: 0,
    _basis: basis || null,
  };
}
