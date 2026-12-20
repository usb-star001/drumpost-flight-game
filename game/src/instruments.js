// Instruments: everything the pilot reads. Big SPEED / ALTITUDE / HEADING
// numerals, a bottom panel of lit round gauges with warning lamps, the
// goals checklist, the drum-and-damage panel, the chart, the radio line,
// and the live decision panel that appears only while a decision is open.
// Panels live at the edges so the centre flight path stays clear.

import { VIEW, PALETTE, SEASON } from './config.js';
import { headingDegrees, worstDamage, clamp } from './aircraft.js';
import { padsOf } from './terrain.js';

function panel(ctx, x, y, w, h, title) {
  ctx.fillStyle = PALETTE.panel;
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
  if (title) {
    ctx.font = 'bold 11px sans-serif';
    ctx.fillStyle = PALETTE.accent;
    ctx.textAlign = 'left';
    ctx.fillText(title, x + 10, y + 16);
  }
}

function bigReadout(ctx, x, y, label, value, unit, sub) {
  panel(ctx, x, y, 150, 74);
  ctx.textAlign = 'left';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillStyle = PALETTE.accent;
  ctx.fillText(label, x + 10, y + 17);
  ctx.font = 'bold 40px sans-serif';
  ctx.fillStyle = PALETTE.paper;
  ctx.fillText(value, x + 10, y + 56);
  ctx.font = 'bold 13px sans-serif';
  ctx.fillStyle = PALETTE.accent;
  ctx.fillText(unit, x + 112, y + 56);
  if (sub) {
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#cfe0ea';
    ctx.fillText(sub, x + 10, y + 69);
  }
}

function gauge(ctx, cx, cy, r, label, value, min, max, unit, dangerFrom) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.gaugeFace;
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  const a0 = Math.PI * 0.75;
  const a1 = Math.PI * 2.25;
  ctx.strokeStyle = '#7d8a96';
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= 8; i++) {
    const a = a0 + (i / 8) * (a1 - a0);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
    ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
    ctx.stroke();
  }
  if (dangerFrom !== undefined) {
    const da = a0 + ((dangerFrom - min) / (max - min)) * (a1 - a0);
    ctx.strokeStyle = PALETTE.bad;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.86, da, a1);
    ctx.stroke();
  }
  const t = clamp((value - min) / (max - min), 0, 1);
  const a = a0 + t * (a1 - a0);
  ctx.strokeStyle = PALETTE.gaugeNeedle;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.paper;
  ctx.fill();
  ctx.font = 'bold 10px sans-serif';
  ctx.fillStyle = PALETTE.gaugeText;
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy + r + 13);
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(Math.round(value) + unit, cx, cy + r * 0.55);
}

function attitudeGauge(ctx, cx, cy, r, pitch, bank) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#2c6ea8';
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-bank);
  ctx.translate(0, pitch * r * 1.4);
  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(-r, 0, r * 2, r * 1.6);
  ctx.fillStyle = '#f6ead2';
  ctx.fillRect(-r, -1.5, r * 2, 3);
  ctx.restore();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#ffb03a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.5, cy);
  ctx.lineTo(cx - r * 0.14, cy);
  ctx.moveTo(cx + r * 0.14, cy);
  ctx.lineTo(cx + r * 0.5, cy);
  ctx.stroke();
  ctx.font = 'bold 10px sans-serif';
  ctx.fillStyle = PALETTE.gaugeText;
  ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', cx, cy + r + 13);
}

function lamp(ctx, x, y, label, on, colour) {
  ctx.fillStyle = on ? colour : '#2a343e';
  ctx.beginPath();
  ctx.roundRect(x, y, 62, 18, 4);
  ctx.fill();
  ctx.font = 'bold 10px sans-serif';
  ctx.fillStyle = on ? '#16202b' : '#7d8a96';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + 31, y + 13);
}

export function drawInstrumentPanel(ctx, sortie) {
  const ac = sortie.aircraft;
  const y = VIEW.height - 118;
  panel(ctx, 0, y, VIEW.width, 118);
  const flicker = ac.damage.battery < 0.5 && Math.sin(sortie.time * 17) > 0.6;
  if (!flicker) {
    gauge(ctx, 86, y + 52, 40, 'AIRSPEED KT', ac.speedKnots, 0, 180, '', 150);
    attitudeGauge(ctx, 196, y + 52, 40, ac.pitch, ac.bank);
    gauge(ctx, 306, y + 52, 40, 'ALTITUDE FT', ac.y * 3.281, 0, 4000, '');
    gauge(ctx, 416, y + 52, 40, 'HEADING', headingDegrees(ac), 0, 360, '°');
    gauge(ctx, 526, y + 52, 40, 'VERT FPM', ac.verticalSpeed * 197, -2000, 2000, '');
    gauge(ctx, 636, y + 52, 40, 'RPM x100', 8 + ac.throttle * 16, 0, 26, '', 23);
    gauge(ctx, 746, y + 52, 40, 'TANK L', ac.fuel, 0, ac.airframe.tank, '', undefined);
    gauge(ctx, 856, y + 52, 40, 'ENG TEMP', ac.engineHeat * 100, 0, 100, '', 85);
  }
  const stalled = ac.speedKnots < 46 && !ac.onGround;
  lamp(ctx, 936, y + 18, 'STALL', stalled, PALETTE.bad);
  lamp(ctx, 1004, y + 18, 'GEAR', ac.gearDown, PALETTE.good);
  lamp(ctx, 1072, y + 18, 'FLAPS ' + ac.flaps, ac.flaps > 0, PALETTE.warn);
  lamp(ctx, 1140, y + 18, 'LOW FUEL', ac.fuel < ac.airframe.tank * 0.24, PALETTE.bad);
  lamp(ctx, 936, y + 44, 'ICE', ac.icing > 0.25, '#9ad6ff');
  lamp(ctx, 1004, y + 44, 'DMG', !!worstDamage(ac), PALETTE.bad);
  lamp(ctx, 1072, y + 44, 'FRONT', sortie.destClosed, PALETTE.warn);
  lamp(ctx, 1140, y + 44, 'SIPHON', ac.siphon > 0.2, PALETTE.good);
  // Throttle bar and drum rack.
  ctx.font = 'bold 10px sans-serif';
  ctx.fillStyle = PALETTE.accent;
  ctx.textAlign = 'left';
  ctx.fillText('THROTTLE', 936, y + 82);
  ctx.fillStyle = '#2a343e';
  ctx.fillRect(936, y + 88, 150, 12);
  ctx.fillStyle = PALETTE.accent;
  ctx.fillRect(936, y + 88, 150 * ac.throttle, 12);
  ctx.fillText('DRUMS ' + ac.drums + '  SIPHON ' + Math.round(ac.siphon * 100) + '%', 1100, y + 98);
}

function drawGoals(ctx, sortie) {
  const course = sortie.course;
  panel(ctx, 14, 14, 300, 196, course.title.toUpperCase());
  ctx.textAlign = 'left';
  ctx.font = '11px sans-serif';
  ctx.fillStyle = '#cfe0ea';
  ctx.fillText('PAR ' + Math.floor(course.parSeconds / 60) + ':' + String(course.parSeconds % 60).padStart(2, '0') +
    '   TIME ' + Math.floor(sortie.time / 60) + ':' + String(Math.floor(sortie.time % 60)).padStart(2, '0') +
    '   SCORE ' + sortie.score, 24, 48);
  let y = 70;
  for (const g of course.goals) {
    ctx.font = 'bold 13px sans-serif';
    ctx.fillStyle = g.done ? PALETTE.good : PALETTE.paper;
    const box = g.done ? '☑' : '☐';
    let text = g.text;
    if (g.id === 'rings') text = 'Thread the rings ' + sortie.ringsDone + '/' + g.total;
    ctx.fillText(box + ' ' + text, 24, y);
    if (g.bonus) {
      ctx.fillStyle = PALETTE.accent;
      ctx.fillText('+' + g.bonus, 268, y);
    }
    y += 19;
  }
  const front = course.front;
  const left = Math.max(0, front.closesDestAt - sortie.time);
  ctx.font = 'bold 13px sans-serif';
  ctx.fillStyle = sortie.destClosed ? PALETTE.bad : PALETTE.warn;
  ctx.fillText(sortie.destClosed ? 'STRIP CLOSED — DIVERT' : 'FRONT CLOSES STRIP IN ' + Math.floor(left / 60) + ':' + String(Math.floor(left % 60)).padStart(2, '0'), 24, y + 6);
}

function drawDrumsAndDamage(ctx, sortie) {
  const ac = sortie.aircraft;
  panel(ctx, VIEW.width - 314, 14, 300, 196, 'DRUMS · FUEL · DAMAGE');
  ctx.textAlign = 'left';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillStyle = PALETTE.paper;
  ctx.fillText('DRUMS ' + ac.drums + ' / ' + ac.airframe.drums + '   BURNED ' + ac.drumsBurned, VIEW.width - 304, 48);
  ctx.font = '11px sans-serif';
  ctx.fillStyle = '#cfe0ea';
  ctx.fillText('Full rack: slow climb, long landing.', VIEW.width - 304, 66);
  ctx.fillText('Burn a drum: lighter now, carriage fee only.', VIEW.width - 304, 82);
  // Drum pips.
  for (let i = 0; i < ac.airframe.drums; i++) {
    ctx.fillStyle = i < ac.drums ? '#d8b25c' : '#2a343e';
    ctx.fillRect(VIEW.width - 304 + i * 22, 92, 16, 20);
  }
  ctx.font = 'bold 13px sans-serif';
  ctx.fillStyle = ac.fuel < ac.airframe.tank * 0.24 ? PALETTE.bad : PALETTE.paper;
  ctx.fillText('TANK ' + Math.round(ac.fuel) + ' L', VIEW.width - 304, 134);
  ctx.fillStyle = '#2a343e';
  ctx.fillRect(VIEW.width - 304, 142, 280, 10);
  ctx.fillStyle = ac.fuel < ac.airframe.tank * 0.24 ? PALETTE.bad : PALETTE.good;
  ctx.fillRect(VIEW.width - 304, 142, 280 * (ac.fuel / ac.airframe.tank), 10);
  const worst = worstDamage(ac);
  ctx.font = 'bold 12px sans-serif';
  if (worst) {
    ctx.fillStyle = PALETTE.bad;
    ctx.fillText(worst.part.name + ' ' + Math.round(worst.value * 100) + '% — ' + worst.part.effect, VIEW.width - 304, 176);
  } else {
    ctx.fillStyle = PALETTE.good;
    ctx.fillText('AIRFRAME WHOLE — 18 PARTS GREEN', VIEW.width - 304, 176);
  }
  ctx.font = '11px sans-serif';
  ctx.fillStyle = '#cfe0ea';
  ctx.fillText('WIND ' + sortie.course.wind.fromDeg + '° ' + sortie.course.wind.knots + ' KT   ICE ' + Math.round(ac.icing * 100) + '%', VIEW.width - 304, 196);
}

function drawChart(ctx, sortie) {
  const x = VIEW.width - 196;
  const y = 318;
  const r = 82;
  ctx.beginPath();
  ctx.arc(x + r, y + r, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20,40,58,0.9)';
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.stroke();
  const scale = r / 9000;
  const cx = x + r;
  const cy = y + r;
  const plot = (wx, wz) => ({
    x: cx + (wx - sortie.aircraft.x) * scale,
    y: cy + (wz - sortie.aircraft.z) * scale,
  });
  for (const pad of padsOf(sortie.course.valley)) {
    const p = plot(pad.x, pad.z);
    ctx.fillStyle = pad.id === 'dest' ? '#ffd98a' : pad.id === 'divert' ? '#9ad6ff' : '#7fe08a';
    ctx.fillRect(p.x - 4, p.y - 2, 8, 4);
  }
  ctx.strokeStyle = 'rgba(246,234,210,0.5)';
  ctx.beginPath();
  sortie.course.rings.forEach((ring, i) => {
    const p = plot(ring.x, ring.z);
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();
  for (const ring of sortie.course.rings) {
    const p = plot(ring.x, ring.z);
    ctx.fillStyle = ring.done ? PALETTE.good : PALETTE.accent;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Front wall on the chart.
  const front = sortie.course.front;
  const t = sortie.time / Math.max(1, front.closesDestAt);
  if (t > 0.2) {
    const wallX = sortie.course.dest.x + 5200 - t * 5200;
    const p = plot(wallX, sortie.aircraft.z);
    ctx.strokeStyle = PALETTE.bad;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, cy - r + 6);
    ctx.lineTo(p.x, cy + r - 6);
    ctx.stroke();
  }
  // Aircraft arrow.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(sortie.aircraft.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(5, 7);
  ctx.lineTo(-5, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.font = 'bold 10px sans-serif';
  ctx.fillStyle = PALETTE.accent;
  ctx.textAlign = 'center';
  ctx.fillText('CHART', cx, y + r * 2 + 14);
}

function drawRadio(ctx, sortie) {
  if (sortie.radioTimer <= 0) return;
  panel(ctx, 14, VIEW.height - 196, 430, 66, 'RADIO · ' + sortie.course.valley.keeper.toUpperCase());
  ctx.font = '13px sans-serif';
  ctx.fillStyle = PALETTE.paper;
  ctx.textAlign = 'left';
  wrapText(ctx, sortie.radio, 24, VIEW.height - 162, 410, 16);
}

function wrapText(ctx, text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, yy);
      yy += lineH;
      line = w;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
}

export function drawDecision(ctx, sortie) {
  const d = sortie.decision;
  if (!d) return;
  const w = 560;
  const x = (VIEW.width - w) / 2;
  const y = 72;
  panel(ctx, x, y, w, 128);
  ctx.textAlign = 'center';
  ctx.font = 'bold 19px sans-serif';
  ctx.fillStyle = PALETTE.warn;
  ctx.fillText(d.title, VIEW.width / 2, y + 30);
  ctx.font = '11px sans-serif';
  ctx.fillStyle = '#cfe0ea';
  ctx.fillText('YOUR CALL — ' + Math.ceil(d.timer) + ' s', VIEW.width / 2, y + 48);
  d.options.forEach((opt, i) => {
    const ox = x + 16 + i * (w / 2);
    ctx.fillStyle = i === 0 ? 'rgba(255,176,58,0.18)' : 'rgba(159,214,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(ox, y + 56, w / 2 - 24, 62, 8);
    ctx.fill();
    ctx.font = 'bold 15px sans-serif';
    ctx.fillStyle = PALETTE.paper;
    ctx.fillText((i + 1) + '  ' + opt.label, ox + (w / 2 - 24) / 2, y + 82);
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#cfe0ea';
    ctx.fillText(opt.detail, ox + (w / 2 - 24) / 2, y + 102);
  });
}

function drawCountsStrip(ctx, sortie) {
  const s = sortie.season;
  const text = SEASON.sorties + ' SORTIES · ' + SEASON.valleys + ' VALLEYS · ' + SEASON.aircraft + ' AIRCRAFT · ' +
    SEASON.refits + ' REFITS · ' + SEASON.stormFronts + ' FRONTS · ' + SEASON.damageParts + ' PARTS · ' +
    SEASON.feats + ' FEATS · DONE ' + s.completed.size + ' · ' + s.credits + ' CR';
  ctx.font = 'bold 12px sans-serif';
  const w = ctx.measureText(text).width + 24;
  panel(ctx, (VIEW.width - w) / 2, VIEW.height - 146, w, 24);
  ctx.fillStyle = PALETTE.paper;
  ctx.textAlign = 'center';
  ctx.fillText(text, VIEW.width / 2, VIEW.height - 130);
}

function drawNextTarget(ctx, sortie, basis, projectFn) {
  const ac = sortie.aircraft;
  const ring = sortie.course.rings.find((r) => !r.done);
  const target = ring || sortie.course.dest;
  const dist = Math.hypot(target.x - ac.x, target.z - ac.z);
  const label = ring
    ? 'RING ' + (ring.index + 1) + '/' + sortie.course.rings.length + ' · ' + Math.round(dist) + ' M · BAND ' + ring.speedBand[0] + '–' + ring.speedBand[1] + ' KT'
    : (sortie.destClosed ? 'DIVERT ' : 'RUNWAY ') + target.name.toUpperCase() + ' · ' + (dist / 1852).toFixed(1) + ' NM';
  const p = projectFn(basis, { x: target.x, y: ring ? ring.y : ac.y, z: target.z });
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  if (p && p.x > 0 && p.x < VIEW.width && p.y > 0 && p.y < VIEW.height) {
    // Label sits below a ring (clear of the decision panel at top centre)
    // and above a runway threshold.
    const labelY = ring ? p.y + ring.radius * p.scale * 0.85 + 8 : p.y - 52;
    ctx.fillStyle = 'rgba(18,28,40,0.75)';
    const w = ctx.measureText(label).width + 18;
    ctx.beginPath();
    ctx.roundRect(p.x - w / 2, labelY, w, 24, 6);
    ctx.fill();
    ctx.fillStyle = PALETTE.accent;
    ctx.fillText(label, p.x, labelY + 16);
  } else {
    ctx.fillStyle = PALETTE.accent;
    ctx.fillText(label + '  →', VIEW.width / 2, 84);
  }
}

export function drawHud(ctx, sortie, basis, projectFn) {
  const ac = sortie.aircraft;
  drawGoals(ctx, sortie);
  drawDrumsAndDamage(ctx, sortie);
  bigReadout(ctx, 14, 222, 'SPEED', String(Math.round(ac.speedKnots)), 'KT', ac.speedKnots < 46 && !ac.onGround ? 'STALL' : 'BAND 72–108');
  bigReadout(ctx, VIEW.width - 164, 222, 'ALTITUDE', String(Math.round(ac.y * 3.281)), 'FT', 'V/S ' + Math.round(ac.verticalSpeed * 197) + ' FPM');
  // Heading tape across the top centre.
  panel(ctx, VIEW.width / 2 - 190, 14, 380, 56);
  ctx.font = 'bold 11px sans-serif';
  ctx.fillStyle = PALETTE.accent;
  ctx.textAlign = 'center';
  ctx.fillText('HEADING', VIEW.width / 2, 30);
  ctx.font = 'bold 32px sans-serif';
  ctx.fillStyle = PALETTE.paper;
  ctx.fillText(String(headingDegrees(ac)).padStart(3, '0') + '°', VIEW.width / 2, 62);
  drawChart(ctx, sortie);
  drawRadio(ctx, sortie);
  drawDecision(ctx, sortie);
  drawNextTarget(ctx, sortie, basis, projectFn);
  drawCountsStrip(ctx, sortie);
  drawInstrumentPanel(ctx, sortie);
}
