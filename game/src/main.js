// Main: the game loop and screens. Title/season map with aircraft and
// refit choices, sortie brief, flight, debrief and lost screens with
// working next actions. Flight itself lives in missions.js; this file
// only wires input, rendering, audio and screen flow together.

import { VIEW, PALETTE, KEYS_HELP, SORTIE_KINDS } from './config.js';
import { VALLEYS } from './terrain.js';
import { AIRCRAFT } from './aircraft.js';
import { buildCourse, REFITS } from './courses.js';
import { createSeason, createSortie, stepSortie, chooseDecision } from './missions.js';
import { viewBasis, project } from './camera.js';
import { createKeyTracker, screenRelativeCommand, consumePress } from './input.js';
import { drawScene } from './render.js';
import { drawHud } from './instruments.js';
import { createAudio } from './audio.js';
import { setupShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW.width;
canvas.height = VIEW.height;

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const tracker = createKeyTracker();
const audio = createAudio();
const season = createSeason();

let screen = 'title'; // title | brief | fly | debrief | lost
let valleyIndex = 0;
let kindIndex = 0;
let aircraftIndex = 1;
let sortie = null;
let viewMode = 'chase';
let paused = false;
let buttons = [];
let shotState = null;

if (shotName) {
  shotState = setupShot(shotName);
  sortie = shotState.sortie;
  viewMode = shotState.viewMode;
  screen = 'fly';
}

function button(x, y, w, h, label, action, active) {
  buttons.push({ x, y, w, h, action });
  ctx.fillStyle = active ? PALETTE.accent : 'rgba(246,234,210,0.12)';
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.stroke();
  ctx.font = 'bold 13px sans-serif';
  ctx.fillStyle = active ? '#16202b' : PALETTE.paper;
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + h / 2 + 5);
}

function canvasMouse() {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((tracker.mouse.px - rect.left) / rect.width) * VIEW.width,
    y: ((tracker.mouse.py - rect.top) / rect.height) * VIEW.height,
  };
}

canvas.addEventListener('click', () => {
  const m = canvasMouse();
  for (const b of buttons) {
    if (m.x >= b.x && m.x <= b.x + b.w && m.y >= b.y && m.y <= b.y + b.h) {
      b.action();
      return;
    }
  }
});

function startBrief() {
  sortie = createSortie(buildCourse(valleyIndex, kindIndex), AIRCRAFT[aircraftIndex], season);
  screen = 'brief';
}

function startFlight() {
  if (!sortie) startBrief();
  sortie.phase = 'fly';
  screen = 'fly';
  paused = false;
}

function drawTitle() {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  grad.addColorStop(0, '#22354e');
  grad.addColorStop(0.6, '#7d5a52');
  grad.addColorStop(1, '#e8a56b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillStyle = PALETTE.paper;
  ctx.fillText('DRUMPOST', VIEW.width / 2, 84);
  ctx.font = 'bold 19px sans-serif';
  ctx.fillStyle = PALETTE.accent;
  ctx.fillText('Your cargo is your fuel — burn the drums you were paid to deliver, or glide in short.', VIEW.width / 2, 116);
  ctx.font = '13px sans-serif';
  ctx.fillStyle = '#f6ead2';
  ctx.fillText('72 sorties · 12 valleys · 5 aircraft · 36 refits · 24 storm fronts · 18 damage parts · 40 feats', VIEW.width / 2, 140);

  // Valley grid.
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.paper;
  ctx.fillText('VALLEY', 60, 176);
  VALLEYS.forEach((v, i) => {
    const x = 60 + (i % 4) * 196;
    const y = 188 + Math.floor(i / 4) * 40;
    const closed = season.closedValleys.has(v.id);
    button(x, y, 184, 32, (closed ? '✕ ' : '') + v.name, () => { valleyIndex = i; }, i === valleyIndex);
  });
  // Sortie kinds.
  ctx.fillStyle = PALETTE.paper;
  ctx.fillText('SORTIE', 60, 336);
  SORTIE_KINDS.forEach((k, i) => {
    const x = 60 + (i % 3) * 262;
    const y = 348 + Math.floor(i / 3) * 40;
    button(x, y, 250, 32, k.name, () => { kindIndex = i; }, i === kindIndex);
  });
  // Aircraft.
  ctx.fillStyle = PALETTE.paper;
  ctx.fillText('AIRCRAFT', 60, 456);
  AIRCRAFT.forEach((a, i) => {
    button(60 + i * 158, 468, 148, 32, a.name + ' · ' + a.drums + ' drums', () => { aircraftIndex = i; }, i === aircraftIndex);
  });
  // Refits shop (next tier per system).
  ctx.fillStyle = PALETTE.paper;
  ctx.fillText('REFITS — ' + season.credits + ' CR', 60, 536);
  ['engine', 'tanks', 'wings', 'gear', 'radio', 'deice'].forEach((sys, i) => {
    const tier = (season.refitTiers[sys] || 0) + 1;
    const refit = REFITS.find((r) => r.system === sys && r.tier === tier);
    const label = refit ? refit.name + ' · ' + refit.cost + ' cr' : sys.toUpperCase() + ' MAX';
    button(60 + i * 196, 548, 184, 32, label, () => {
      if (refit && season.credits >= refit.cost) {
        season.credits -= refit.cost;
        season.refitTiers[sys] = tier;
      }
    }, false);
  });
  const done = season.completed.size;
  ctx.font = '13px sans-serif';
  ctx.fillStyle = '#f6ead2';
  ctx.fillText('Season: ' + done + '/72 sorties · ' + season.feats.size + '/40 feats · ' + season.drumsDelivered + ' drums delivered', 60, 612);
  if (season.log.length) ctx.fillText('Last: ' + season.log[season.log.length - 1], 60, 634);
  button(VIEW.width / 2 - 150, 648, 300, 44, 'BRIEF THE SORTIE  (Enter)', startBrief, true);
  ctx.font = '11px sans-serif';
  ctx.fillStyle = '#dfe6ea';
  ctx.textAlign = 'center';
  ctx.fillText(KEYS_HELP, VIEW.width / 2, 712);
  if (consumePress(tracker, 'Enter')) startBrief();
}

function drawBrief() {
  const course = sortie.course;
  ctx.fillStyle = '#22354e';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillStyle = PALETTE.paper;
  ctx.fillText(course.title, VIEW.width / 2, 110);
  ctx.font = '17px sans-serif';
  ctx.fillStyle = PALETTE.accent;
  ctx.fillText(course.kind.verb + ' — ' + course.valley.keeper + ' is on the radio.', VIEW.width / 2, 146);
  ctx.textAlign = 'left';
  ctx.font = '15px sans-serif';
  ctx.fillStyle = PALETTE.paper;
  let y = 210;
  for (const g of course.goals) {
    ctx.fillText('•  ' + g.text + (g.bonus ? '  (+' + g.bonus + ')' : ''), 340, y);
    y += 30;
  }
  y += 16;
  ctx.fillText('Wind ' + course.wind.fromDeg + '° at ' + course.wind.knots + ' kt · Front closes ' + course.dest.name + ' at ' +
    Math.floor(course.front.closesDestAt / 60) + ':' + String(course.front.closesDestAt % 60).padStart(2, '0'), 340, y);
  y += 30;
  ctx.fillText('Pay ' + course.payPerDrum + ' cr per drum delivered · ' + course.carriageFee + ' cr carriage for a burned drum', 340, y);
  y += 30;
  ctx.fillText('Aircraft ' + sortie.aircraft.airframe.name + ' · ' + sortie.aircraft.drums + ' drums · tank ' + sortie.aircraft.airframe.tank + ' L', 340, y);
  y += 44;
  ctx.font = 'italic 14px sans-serif';
  ctx.fillStyle = '#cfe0ea';
  ctx.fillText(course.radioIntro, 340, y);
  button(VIEW.width / 2 - 150, 560, 300, 46, 'TAKE OFF  (Enter)', startFlight, true);
  button(VIEW.width / 2 - 150, 618, 300, 36, 'Back to season map (Esc)', () => { screen = 'title'; }, false);
  if (consumePress(tracker, 'Enter')) startFlight();
  if (consumePress(tracker, 'Escape')) screen = 'title';
}

function drawResult() {
  const r = sortie.result;
  ctx.fillStyle = r.won ? '#1d3326' : '#3a2020';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.font = 'bold 46px sans-serif';
  ctx.fillStyle = PALETTE.paper;
  ctx.fillText(r.title, VIEW.width / 2, 150);
  if (r.won) {
    ctx.font = 'bold 90px sans-serif';
    ctx.fillStyle = PALETTE.accent;
    ctx.fillText(r.grade, VIEW.width / 2, 280);
    ctx.font = '18px sans-serif';
    ctx.fillStyle = PALETTE.paper;
    ctx.fillText('Landing grade ' + r.grade + ' (' + r.gradeScore + '/100) · ' + r.delivered + ' drums delivered · ' + r.burned + ' burned', VIEW.width / 2, 330);
    ctx.fillText('Pay ' + r.pay + ' cr · Time ' + r.time + ' s · Season ' + season.completed.size + '/72 · ' + season.feats.size + '/40 feats', VIEW.width / 2, 364);
  } else {
    ctx.font = '19px sans-serif';
    ctx.fillStyle = PALETTE.paper;
    ctx.fillText(r.reason, VIEW.width / 2, 240);
    ctx.fillText('The drums are still out there. The valley keeps its weather.', VIEW.width / 2, 280);
  }
  if (season.log.length) {
    ctx.font = '13px sans-serif';
    ctx.fillStyle = '#cfe0ea';
    ctx.fillText(season.log[season.log.length - 1], VIEW.width / 2, 430);
  }
  button(VIEW.width / 2 - 160, 500, 320, 46, r.nextAction + '  (Enter)', () => {
    if (r.won) {
      kindIndex = (kindIndex + 1) % SORTIE_KINDS.length;
      if (kindIndex === 0) valleyIndex = (valleyIndex + 1) % VALLEYS.length;
      startBrief();
    } else {
      startBrief();
    }
  }, true);
  button(VIEW.width / 2 - 160, 558, 320, 36, 'Season map (Esc)', () => { screen = 'title'; }, false);
  if (consumePress(tracker, 'Enter')) {
    if (r.won) {
      kindIndex = (kindIndex + 1) % SORTIE_KINDS.length;
      if (kindIndex === 0) valleyIndex = (valleyIndex + 1) % VALLEYS.length;
    }
    startBrief();
  }
  if (consumePress(tracker, 'Escape')) screen = 'title';
}

function handleFlightKeys() {
  const ac = sortie.aircraft;
  if (consumePress(tracker, 'KeyC')) viewMode = viewMode === 'chase' ? 'cockpit' : viewMode === 'cockpit' ? 'wing' : 'chase';
  if (consumePress(tracker, 'KeyF')) ac.flaps = (ac.flaps + 1) % 3;
  if (consumePress(tracker, 'KeyG')) ac.gearDown = !ac.gearDown;
  if (consumePress(tracker, 'KeyP')) paused = !paused;
  if (consumePress(tracker, 'Digit1')) chooseDecision(sortie, 0);
  if (consumePress(tracker, 'Digit2')) chooseDecision(sortie, 1);
  if (consumePress(tracker, 'KeyX')) {
    if (!sortie.decision) {
      sortie.decision = {
        id: 'drums',
        title: 'BURN A DRUM?',
        options: [
          { label: 'BURN 2 DRUMS', detail: 'lighter, climbs now', action: 'burn' },
          { label: 'CARRY THEM', detail: 'full pay, long landing', action: 'carry' },
        ],
        timer: 9,
      };
    }
  }
  if (consumePress(tracker, 'Escape')) screen = 'title';
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  buttons = [];

  if (shotState) {
    const basis = viewBasis(sortie.aircraft, viewMode);
    drawScene(ctx, basis, sortie, 2.5);
    drawHud(ctx, sortie, basis, project);
    return;
  }

  if (screen === 'title') { drawTitle(); return; }
  if (screen === 'brief') { drawBrief(); return; }
  if (screen === 'debrief' || screen === 'lost') { drawResult(); return; }

  // Flight.
  handleFlightKeys();
  const basis = viewBasis(sortie.aircraft, viewMode);
  if (!paused) {
    const mouseAim = tracker.mouse.down ? { active: true, x: tracker.mouse.x, y: tracker.mouse.y } : null;
    const cmd = screenRelativeCommand(tracker.keys, basis, mouseAim);
    stepSortie(sortie, cmd, dt);
    for (const ev of sortie.events.splice(0)) {
      if (ev.type === 'ring') audio.chime(ev.clean);
      if (ev.type === 'decision' || ev.type === 'damage' || ev.type === 'front-closed') audio.alert();
      if (ev.type === 'win' || ev.type === 'lose') audio.thump();
    }
    audio.update(sortie.aircraft);
    if (sortie.phase === 'debrief') screen = 'debrief';
    if (sortie.phase === 'lost') screen = 'lost';
  }
  drawScene(ctx, basis, sortie, sortie.time);
  drawHud(ctx, sortie, basis, project);
  if (paused) {
    ctx.fillStyle = 'rgba(10,16,24,0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.font = 'bold 40px sans-serif';
    ctx.fillStyle = PALETTE.paper;
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED — P to resume', VIEW.width / 2, VIEW.height / 2);
  }
}

requestAnimationFrame(frame);
