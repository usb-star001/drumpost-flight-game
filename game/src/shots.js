// Shots: deterministic screenshot scenes. Each ?shot= scene builds a real
// sortie and places the aircraft mid-flight at a moment that shows the
// game: the cover proves the complete game in one frame (ring ahead,
// runway beyond, live drum decision, damage, front timer, lit gauges);
// the others show a cockpit final, a storm-front call and a night landing.
// The scenes run the same renderer and HUD as play, with the clock held.

import { buildCourse } from './courses.js';
import { createSortie, createSeason } from './missions.js';
import { AIRCRAFT, damagePart } from './aircraft.js';
import { heightAt } from './terrain.js';

function placeAtRing(sortie, ringIndex, backoff, speed) {
  const course = sortie.course;
  const ring = course.rings[ringIndex];
  const prev = ringIndex > 0 ? course.rings[ringIndex - 1] : course.home;
  const dx = ring.x - prev.x;
  const dz = ring.z - prev.z;
  const len = Math.hypot(dx, dz) || 1;
  const ac = sortie.aircraft;
  ac.x = ring.x - (dx / len) * backoff;
  ac.z = ring.z - (dz / len) * backoff;
  ac.y = ring.y - 6;
  ac.heading = Math.atan2(dx, -dz);
  ac.speedKnots = speed;
  ac.throttle = 0.62;
  ac.bank = 0.32;
  ac.pitch = 0.04;
  ac.onGround = false;
  ac.gearDown = false;
  for (let i = 0; i < ringIndex; i++) {
    course.rings[i].done = true;
    course.rings[i].clean = true;
    course.rings[i].lit = true;
  }
  sortie.ringsDone = ringIndex;
  sortie.streak = 4;
  sortie.score = ringIndex * 210;
  return ring;
}

function placeOnFinal(sortie, distance, speed, altAboveStrip) {
  const course = sortie.course;
  const dest = course.dest;
  const ac = sortie.aircraft;
  const back = { x: -Math.sin(dest.heading), z: Math.cos(dest.heading) };
  ac.x = dest.x + back.x * distance;
  ac.z = dest.z + back.z * distance;
  // Clear the en-route terrain as well as the strip: a final flown at
  // hill height reads as a hillside, not an approach.
  ac.y = Math.max(
    heightAt(course.valley, dest.x, dest.z) + altAboveStrip,
    heightAt(course.valley, ac.x, ac.z) + 80,
  );
  ac.heading = dest.heading;
  ac.speedKnots = speed;
  ac.throttle = 0.34;
  ac.bank = 0.06;
  ac.pitch = -0.05;
  ac.onGround = false;
  ac.gearDown = true;
  ac.flaps = 2;
  for (const ring of course.rings) { ring.done = true; ring.lit = true; }
  sortie.ringsDone = course.rings.length;
  sortie.score = 1980;
}

function setGoals(sortie, doneIds) {
  for (const g of sortie.course.goals) {
    if (doneIds.includes(g.id)) g.done = true;
    if (g.id === 'rings') g.count = sortie.ringsDone;
  }
}

export function setupShot(name) {
  const season = createSeason();
  season.credits = 2840;
  season.completed = new Set(['delta-delivery', 'delta-rings', 'coast-delivery', 'coast-rings', 'ridge-delivery', 'canyon-delivery']);
  let sortie;
  let viewMode = 'chase';

  if (name === 'cover') {
    sortie = createSortie(buildCourse(0, 0), AIRCRAFT[1], season);
    sortie.phase = 'fly';
    placeAtRing(sortie, 6, 460, 96);
    const ac = sortie.aircraft;
    ac.drums = 5;
    ac.drumsBurned = 2;
    ac.fuel = 26;
    ac.siphon = 0.5;
    damagePart(ac, 'lflap', 0.42);
    sortie.damageTaken = true;
    sortie.time = sortie.course.front.closesDestAt - 150;
    sortie.decision = {
      id: 'drums',
      title: 'TANK LOW — 5 DRUMS ON THE RACK',
      options: [
        { label: 'BURN 2 DRUMS', detail: 'lighter, climbs now, carriage fee only', action: 'burn' },
        { label: 'CARRY THEM', detail: 'full pay, long landing, glide if she quits', action: 'carry' },
      ],
      timer: 7,
    };
    sortie.radio = 'Maren Voss: front is two minutes behind you. Burn or glide, pilot — your call.';
    sortie.radioTimer = 99;
    setGoals(sortie, ['takeoff', 'drums', 'bonus-fuel']);
  } else if (name === 'cockpit') {
    sortie = createSortie(buildCourse(1, 1), AIRCRAFT[2], season);
    sortie.phase = 'fly';
    placeOnFinal(sortie, 750, 79, 55);
    const ac = sortie.aircraft;
    ac.drums = 6;
    ac.fuel = 44;
    damagePart(ac, 'rudder', 0.3);
    sortie.damageTaken = true;
    sortie.time = 286;
    sortie.radio = 'Tobin Ardle: Gannet Light is lit, wind 040 at 13 gusting 19. Runway 09 is yours.';
    sortie.radioTimer = 99;
    setGoals(sortie, ['takeoff', 'rings', 'bonus-fuel']);
    viewMode = 'cockpit';
  } else if (name === 'storm') {
    sortie = createSortie(buildCourse(2, 3), AIRCRAFT[3], season);
    sortie.phase = 'fly';
    placeAtRing(sortie, 5, 320, 88);
    const ac = sortie.aircraft;
    ac.drums = 8;
    ac.drumsBurned = 1;
    ac.fuel = 58;
    ac.icing = 0.42;
    damagePart(ac, 'engine', 0.3);
    sortie.damageTaken = true;
    sortie.time = sortie.course.front.closesDestAt - 42;
    sortie.decision = {
      id: 'front',
      title: 'FRONT IN 42 S — YOUR CALL',
      options: [
        { label: 'LAND NOW at ' + sortie.course.dest.name, detail: 'beat the wall, full pay', action: 'push' },
        { label: 'DIVERT to ' + sortie.course.divert.name, detail: 'safe strip, half pay', action: 'divert' },
      ],
      timer: 8,
    };
    sortie.radio = 'Ingrid Sol: squall hits the ridge in 42 seconds. Land now or divert — your call.';
    sortie.radioTimer = 99;
    setGoals(sortie, ['takeoff', 'front', 'bonus-fuel']);
  } else {
    // night
    sortie = createSortie(buildCourse(4, 5), AIRCRAFT[1], season);
    sortie.phase = 'fly';
    placeOnFinal(sortie, 950, 76, 70);
    const ac = sortie.aircraft;
    ac.drums = 7;
    ac.fuel = 38;
    sortie.time = sortie.course.front.closesDestAt - 210;
    sortie.radio = 'Pell Awan: beacon chain is lit all the way home. Follow the lights.';
    sortie.radioTimer = 99;
    setGoals(sortie, ['takeoff', 'rings', 'beacons', 'bonus-fuel', 'bonus-clean']);
  }
  return { sortie, viewMode };
}
