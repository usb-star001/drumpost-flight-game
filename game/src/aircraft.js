// Aircraft: the five DRUMPOST airframes, the 18 damageable parts, and the
// pure flight model. stepFlight advances one aircraft state by dt given a
// control command; it touches no DOM so the headless playtest can fly the
// same code the browser runs.

import { FLIGHT } from './config.js';

export const AIRCRAFT = [
  { id: 'wren',   name: 'Wren T1',   drums: 6,  tank: 90,  cruise: 92,  climb: 5.2, handling: 1.15, colour: '#e8e0cc', trim: '#c4503c' },
  { id: 'heron',  name: 'Heron T2',  drums: 8,  tank: 120, cruise: 98,  climb: 5.8, handling: 1.0,  colour: '#dfe6ea', trim: '#2e6e8e' },
  { id: 'kestrel',name: 'Kestrel T3',drums: 8,  tank: 110, cruise: 112, climb: 6.6, handling: 1.05, colour: '#f0d9a8', trim: '#7d4a8e' },
  { id: 'albatross',name:'Albatross T4',drums: 12, tank: 170, cruise: 104, climb: 5.0, handling: 0.85, colour: '#e6eef2', trim: '#3c7d5a' },
  { id: 'condor', name: 'Condor T5', drums: 10, tank: 150, cruise: 122, climb: 7.4, handling: 0.95, colour: '#f2e3c8', trim: '#b03a2e' },
];

// 18 parts. `effect` names how damage to the part changes the flying, not
// just a bar: the flight model reads these every step.
export const DAMAGE_PARTS = [
  { id: 'lflap',   name: 'L FLAP',   effect: 'rolls left when flaps are out' },
  { id: 'rflap',   name: 'R FLAP',   effect: 'rolls right when flaps are out' },
  { id: 'aileron', name: 'AILERON',  effect: 'roll response slows' },
  { id: 'engine',  name: 'ENGINE',   effect: 'power capped' },
  { id: 'prop',    name: 'PROP',     effect: 'thrust pulses at high RPM' },
  { id: 'gear',    name: 'GEAR',     effect: 'landing grade capped' },
  { id: 'brakes',  name: 'BRAKES',   effect: 'rollout runs long' },
  { id: 'radio',   name: 'RADIO',    effect: 'no divert warning' },
  { id: 'tanks',   name: 'TANKS',    effect: 'fuel leaks slowly' },
  { id: 'deice',   name: 'DE-ICE',   effect: 'icing builds faster' },
  { id: 'lights',  name: 'LIGHTS',   effect: 'runway lights dim at night' },
  { id: 'rudder',  name: 'RUDDER',   effect: 'crosswind correction weakens' },
  { id: 'elevator',name: 'ELEVATOR', effect: 'pitch response slows' },
  { id: 'pitot',   name: 'PITOT',    effect: 'airspeed reads low in cloud' },
  { id: 'battery', name: 'BATTERY',  effect: 'gauges flicker under load' },
  { id: 'canopy',  name: 'CANOPY',   effect: 'cockpit view fogs in rain' },
  { id: 'tailwheel',name:'TAILWHEEL',effect: 'ground steering wanders' },
  { id: 'rack',    name: 'DRUM RACK',effect: 'a drum can shift and roll the aircraft' },
];

export function newDamage() {
  const d = {};
  for (const p of DAMAGE_PARTS) d[p.id] = 1; // 1 = whole, 0 = failed
  return d;
}

export function damagePart(state, partId, amount) {
  if (!(partId in state.damage)) return;
  state.damage[partId] = Math.max(0, state.damage[partId] - amount);
}

export function worstDamage(state) {
  let worst = null;
  for (const p of DAMAGE_PARTS) {
    const v = state.damage[p.id];
    if (v < 0.995 && (!worst || v < worst.value)) worst = { part: p, value: v };
  }
  return worst;
}

export function createAircraftState(airframe, start) {
  return {
    airframe,
    x: start.x, y: start.y, z: start.z,
    heading: start.heading || 0,
    pitch: 0, bank: 0,
    speedKnots: 0,
    throttle: 0,
    verticalSpeed: 0,
    fuel: airframe.tank,
    drums: airframe.drums,
    drumsBurned: 0,
    siphon: 0,           // partial drum credit earned from on-speed rings
    flaps: 0,            // 0, 1, 2
    gearDown: true,
    icing: 0,            // 0..1
    engineHeat: 0.3,
    damage: newDamage(),
    onGround: true,
    crashed: false,
    crashReason: '',
    propAngle: 0,
  };
}

// Weight factor: a full drum rack climbs slower and lands longer. Burning
// a drum lightens the aircraft at once, which is the two-sided heart of
// the game: lighter now, poorer at the strip.
export function weightFactor(state) {
  const load = state.drums / Math.max(1, state.airframe.drums);
  return 1 - load * 0.22;
}

export function burnDrum(state) {
  if (state.drums <= 0) return false;
  state.drums -= 1;
  state.drumsBurned += 1;
  state.fuel = Math.min(state.airframe.tank, state.fuel + FLIGHT.drumLitres);
  return true;
}

// Command shape: { pitch: -1..1 (positive = nose up-screen), bank: -1..1
// (positive = bank right-screen), throttleDelta, rudder: -1..1 }.
// env shape: { groundY, windX, windZ, icingRate, turbulence }
export function stepFlight(state, cmd, dt, env) {
  const af = state.airframe;
  const dmg = state.damage;
  const powerCap = 0.45 + 0.55 * dmg.engine;
  state.throttle = clamp(state.throttle + (cmd.throttleDelta || 0) * dt * 0.7, 0, 1);
  const throttle = state.throttle * powerCap;

  // Fuel: tank burns with throttle; a damaged tank leaks; an empty tank
  // means glide until the ground decides.
  if (state.fuel > 0) {
    state.fuel = Math.max(0, state.fuel - FLIGHT.burnPerSecond * (0.25 + throttle) * dt);
  }
  if (dmg.tanks < 0.8) state.fuel = Math.max(0, state.fuel - (0.8 - dmg.tanks) * 0.12 * dt);
  const powered = state.fuel > 0;

  // Icing builds in cold cloud bands, faster with de-ice damage; it lifts
  // the stall speed and dulls the controls.
  const iceRate = (env.icingRate || 0) * (1.6 - dmg.deice);
  state.icing = clamp(state.icing + iceRate * dt - (env.icingRate > 0 ? 0 : dt * 0.02), 0, 1);
  const stall = FLIGHT.stallKnots * (1 + state.icing * 0.35) * (state.flaps ? 0.88 : 1);

  // Speed: thrust against drag and climb, scaled by drum weight.
  const targetSpeed = powered
    ? stall * 0.6 + throttle * (af.cruise * 1.55 - stall * 0.6)
    : Math.max(stall * 0.92, state.speedKnots - dt * 3);
  const climbPenalty = Math.sin(state.pitch) * 14 * (2 - weightFactor(state));
  state.speedKnots += (targetSpeed - climbPenalty - state.speedKnots) * Math.min(1, dt * 0.55);
  state.speedKnots = clamp(state.speedKnots, 0, FLIGHT.maxKnots);

  const stalled = !state.onGround && state.speedKnots < stall;
  const authority = clamp(state.speedKnots / Math.max(1, stall), 0.25, 1.25) * af.handling;

  // Bank and pitch answer the stick, dulled by the parts that move them.
  const rollAuthority = authority * (0.45 + 0.55 * dmg.aileron);
  const pitchAuthority = authority * (0.5 + 0.5 * dmg.elevator);
  let targetBank = clamp(cmd.bank || 0, -1, 1) * FLIGHT.maxBank;
  if (state.flaps > 0) {
    if (dmg.lflap < 0.7) targetBank -= (0.7 - dmg.lflap) * 0.5;
    if (dmg.rflap < 0.7) targetBank += (0.7 - dmg.rflap) * 0.5;
  }
  if (dmg.rack < 0.6) targetBank += Math.sin(state.propAngle * 0.13) * (0.6 - dmg.rack) * 0.12;
  state.bank += clamp(targetBank - state.bank, -FLIGHT.rollRate * rollAuthority * dt, FLIGHT.rollRate * rollAuthority * dt);

  let targetPitch = clamp(cmd.pitch || 0, -1, 1) * FLIGHT.maxPitch;
  if (stalled) targetPitch = -0.28; // the nose drops: a stall reads as a stall
  state.pitch += clamp(targetPitch - state.pitch, -FLIGHT.pitchRate * pitchAuthority * dt, FLIGHT.pitchRate * pitchAuthority * dt);

  // Heading turns with bank; rudder trims the crosswind slide.
  const turn = Math.sin(state.bank) * FLIGHT.turnRate * authority;
  state.heading = wrapAngle(state.heading + turn * dt + (cmd.rudder || 0) * 0.12 * dmg.rudder * dt);

  // Velocity: forward along heading/pitch, plus wind drift and turbulence.
  const speedMs = state.speedKnots * 0.514444;
  const fx = Math.sin(state.heading) * Math.cos(state.pitch);
  const fz = -Math.cos(state.heading) * Math.cos(state.pitch);
  let vy = Math.sin(state.pitch) * speedMs * weightFactor(state) * (af.climb / 5.8);
  if (!powered) vy -= FLIGHT.glideSink;
  if (stalled) vy -= 6;
  vy += (env.turbulence || 0) * Math.sin(state.propAngle * 2.7) * 1.4;
  state.verticalSpeed = vy;

  // Wind drifts a flying aircraft; on its wheels it barely does.
  const windFactor = state.onGround ? 0.08 : 1;
  state.x += (fx * speedMs + (env.windX || 0) * windFactor) * dt;
  state.z += (fz * speedMs + (env.windZ || 0) * windFactor) * dt;
  state.y += vy * dt;
  state.propAngle += dt * (4 + throttle * 40);
  state.engineHeat = clamp(state.engineHeat + (throttle - 0.45) * dt * 0.08, 0.1, 1);

  // Ground contact: gentle on a strip is a landing; anything else at
  // speed is a crash that names what happened.
  const groundY = env.groundY;
  const agl = state.y - groundY;
  // Hysteresis: an aircraft already rolling stays on its wheels over
  // gentle ground undulation instead of relaunching off a crest.
  if (agl <= 1.2 || (state.onGround && agl <= 5)) {
    state.y = groundY + 1.2;
    if (state.onGround) {
      state.verticalSpeed = 0;
      // Ground roll: brakes and drag bleed speed; rotation happens only
      // when the pilot pulls (takeoff), never merely because the wheels
      // are rolling fast after a touchdown.
      const brake = 14 + (1 - state.throttle) * 20 + dmg.brakes * 6;
      state.speedKnots = Math.max(0, state.speedKnots - dt * brake * (state.speedKnots > 2 ? 1 : 0));
      if (state.speedKnots > 34 && (cmd.pitch || 0) > 0.3 && state.throttle > 0.55) state.onGround = false; // rotation
      state.pitch *= 0.8;
    } else {
      const hardSink = vy < -7.5;
      const steepBank = Math.abs(state.bank) > 0.5;
      const tooFast = state.speedKnots > 118;
      if (hardSink || steepBank || tooFast) {
        state.crashed = true;
        state.crashReason = hardSink ? 'hit the ground sinking too fast'
          : steepBank ? 'caught a wingtip on touchdown'
          : 'touched down far too fast and ran off the strip';
      }
      state.onGround = true;
      state.verticalSpeed = 0;
      state.speedKnots = Math.max(0, state.speedKnots - dt * 22 * (0.4 + 0.6 * dmg.brakes));
      if (state.speedKnots < 2) state.speedKnots = 0;
    }
  } else if (agl > 3) {
    state.onGround = false;
  }
  return state;
}

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function headingDegrees(state) {
  let d = Math.round((state.heading * 180) / Math.PI) % 360;
  if (d < 0) d += 360;
  return d;
}
