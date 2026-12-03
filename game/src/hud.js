// hud.js — everything that floats over the road: lap counter, position
// tower, speedometer, minimap, countdown lights and race messages.
// Panels hug the corners so the road itself stays clear.

import { VIEW_W, VIEW_H, drawCarShape } from './render.js';
import { clamp } from './track.js';
import { kmh, raceOrder } from './physics.js';

export function formatTime(t) {
  if (!t || t <= 0) return '--:--.-';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function panel(ctx, x, y, w, h, radius = 12) {
  ctx.fillStyle = 'rgba(9,11,24,0.72)';
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill(); ctx.stroke();
}

function label(ctx, text, x, y, size, color = '#fff', align = 'left', weight = 'bold') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px Trebuchet MS, Verdana, sans-serif`;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

// Top-left: lap counter and the clock. Top-right: position tower.
// Bottom-right: speedometer. Bottom-left: minimap.
export function drawHud(ctx, state) {
  const { player, track, raceTime } = state;
  const totalLaps = track.def.laps;
  const lapShown = Math.min(player.lap, totalLaps);

  panel(ctx, 18, 16, 252, 108);
  label(ctx, `LAP ${lapShown}/${totalLaps}`, 36, 52, 34, '#ffd23e');
  label(ctx, `TIME  ${formatTime(Math.max(raceTime, 0.01))}`, 36, 82, 17, '#dfe6ff', 'left', 'normal');
  label(ctx, `BEST  ${formatTime(player.bestLap)}`, 36, 106, 17, '#9fb4e8', 'left', 'normal');
  if (player.lastLap) label(ctx, `LAST  ${formatTime(player.lastLap)}`, 150, 106, 17, '#9fb4e8', 'left', 'normal');

  const order = raceOrder(state.racers);
  const pos = order.indexOf(player) + 1;
  panel(ctx, VIEW_W - 196, 16, 178, 44 + order.length * 21);
  label(ctx, `POS ${pos}/${order.length}`, VIEW_W - 178, 50, 26, '#fff');
  order.forEach((r, i) => {
    const y = 76 + i * 21;
    ctx.fillStyle = r.car.body;
    ctx.fillRect(VIEW_W - 178, y - 11, 10, 10);
    label(ctx, `${i + 1}. ${r.name}`, VIEW_W - 162, y, 14, r.isPlayer ? '#ffd23e' : '#dfe6ff');
  });

  drawSpeedometer(ctx, state);
  drawMinimap(ctx, state);

  if (player.drifting) {
    label(ctx, 'DRIFT!', VIEW_W / 2, VIEW_H - 168, 30, '#37e0d8', 'center');
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(VIEW_W / 2 - 90, VIEW_H - 158, 180, 8);
    ctx.fillStyle = '#37e0d8';
    ctx.fillRect(VIEW_W / 2 - 90, VIEW_H - 158, 180 * player.driftCharge, 8);
  } else if (player.boostTimer > 0) {
    label(ctx, 'BOOST!', VIEW_W / 2, VIEW_H - 168, 30, '#ffb36b', 'center');
  }
  if (player.offroad && player.speed > 800) {
    label(ctx, 'OFF ROAD', VIEW_W / 2, 64, 22, '#ff8a7a', 'center');
  }
}

function drawSpeedometer(ctx, state) {
  const { player } = state;
  const cx = VIEW_W - 118, cy = VIEW_H - 96, r = 82;
  panel(ctx, cx - r - 14, cy - r - 14, (r + 14) * 2, (r + 14) * 2, 18);
  const pct = clamp(player.speed / (player.car.topSpeed * 12000), 0, 1.08);
  const start = Math.PI * 0.78, sweep = Math.PI * 1.44;
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 10;
  ctx.beginPath(); ctx.arc(cx, cy, r - 12, start, start + sweep); ctx.stroke();
  ctx.strokeStyle = pct > 0.9 ? '#ff5a4e' : '#ffd23e';
  ctx.beginPath(); ctx.arc(cx, cy, r - 12, start, start + sweep * Math.min(1, pct)); ctx.stroke();
  const needle = start + sweep * Math.min(1, pct);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needle) * (r - 26), cy + Math.sin(needle) * (r - 26));
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fill();
  label(ctx, String(kmh(player)), cx, cy + 40, 34, '#fff', 'center');
  label(ctx, 'km/h', cx, cy + 60, 14, '#9fb4e8', 'center', 'normal');
}

// Circuit outline with a dot per car; the player's dot pulses.
export function drawMinimap(ctx, state, box = null) {
  const { track, player, racers } = state;
  const w = box?.w ?? 210, h = box?.h ?? 150;
  const x = box?.x ?? 18, y = box?.y ?? VIEW_H - h - 18;
  panel(ctx, x, y, w, h, 12);
  label(ctx, track.def.name.toUpperCase(), x + 12, y + 22, 13, '#9fb4e8');
  const pts = track.outline.points;
  const pad = 16, top = 30;
  const sx = u => x + pad + u * (w - pad * 2);
  const sy = v => y + top + v * (h - top - 12);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  pts.forEach((p, i) => { if (i === 0) ctx.moveTo(sx(p.u), sy(p.v)); else ctx.lineTo(sx(p.u), sy(p.v)); });
  ctx.closePath(); ctx.stroke();
  // Start/finish tick.
  const s0 = pts[0];
  ctx.fillStyle = '#ffd23e';
  ctx.fillRect(sx(s0.u) - 3, sy(s0.v) - 3, 6, 6);
  for (const r of racers) {
    const idx = Math.floor(r.z / 200) % pts.length;
    const p = pts[idx];
    ctx.fillStyle = r.isPlayer ? '#ffd23e' : r.car.body;
    ctx.beginPath(); ctx.arc(sx(p.u), sy(p.v), r.isPlayer ? 5 : 3.5, 0, Math.PI * 2); ctx.fill();
    if (r.isPlayer) {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sx(p.u), sy(p.v), 8, 0, Math.PI * 2); ctx.stroke();
    }
  }
}

// Five-light start gantry shown in the middle of the frame.
export function drawCountdown(ctx, state) {
  const t = state.countdown; // seconds remaining, 3.4 .. 0
  const lit = t > 2.6 ? 1 : t > 1.9 ? 2 : t > 1.2 ? 3 : t > 0.5 ? 4 : t > 0 ? 5 : 0;
  const cx = VIEW_W / 2, cy = 150;
  panel(ctx, cx - 150, cy - 42, 300, 84, 16);
  for (let i = 0; i < 5; i++) {
    const on = t <= 0 ? false : i < lit;
    ctx.fillStyle = t <= 0 ? '#3fae5a' : on ? '#e23b3b' : '#3a2030';
    ctx.beginPath(); ctx.arc(cx - 104 + i * 52, cy, 19, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2; ctx.stroke();
  }
  label(ctx, t <= 0 ? 'GO!' : 'GET READY', cx, cy + 72, 30, t <= 0 ? '#3fae5a' : '#fff', 'center');
  label(ctx, 'Hold UP to rev — jump the lights and you bog down', cx, cy + 98, 15, '#dfe6ff', 'center', 'normal');
}

// Big centre banners: FINAL LAP, WRONG WAY never happens here, FINISH.
export function drawBanner(ctx, text, sub, color = '#ffd23e') {
  ctx.fillStyle = 'rgba(9,11,24,0.55)';
  ctx.fillRect(0, VIEW_H * 0.3, VIEW_W, 120);
  label(ctx, text, VIEW_W / 2, VIEW_H * 0.3 + 62, 58, color, 'center');
  if (sub) label(ctx, sub, VIEW_W / 2, VIEW_H * 0.3 + 94, 20, '#dfe6ff', 'center', 'normal');
}

// Title / garage / circuit select / results screens.
export function drawTitle(ctx, state) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#2b1b4d'); g.addColorStop(0.55, '#7a2d63'); g.addColorStop(1, '#e8604c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(VIEW_W * 0.78, 190, 56, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3d1d4e';
  ctx.beginPath();
  ctx.moveTo(0, VIEW_H);
  for (let x = 0; x <= VIEW_W; x += 40) ctx.lineTo(x, 470 - Math.abs(Math.sin(x / 190)) * 90);
  ctx.lineTo(VIEW_W, VIEW_H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#23232e';
  ctx.beginPath();
  ctx.moveTo(0, VIEW_H); ctx.lineTo(VIEW_W * 0.38, 500); ctx.lineTo(VIEW_W * 0.62, 500); ctx.lineTo(VIEW_W, VIEW_H);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#f6e7c8'; ctx.lineWidth = 5; ctx.setLineDash([26, 22]);
  ctx.beginPath(); ctx.moveTo(VIEW_W / 2, 505); ctx.lineTo(VIEW_W / 2, VIEW_H); ctx.stroke();
  ctx.setLineDash([]);

  label(ctx, 'EMBERLINE GP', VIEW_W / 2, 150, 92, '#fff', 'center');
  label(ctx, 'A pocket grand prix — 3 circuits, 3 cars, 8 racers, no mercy on the brakes', VIEW_W / 2, 192, 21, '#ffe9b0', 'center', 'normal');

  ctx.save();
  ctx.translate(VIEW_W / 2, 640);
  drawCarShape(ctx, state.selectedCar, 340, 0, false, false);
  ctx.restore();

  const items = ['START RACE', 'HOW TO PLAY'];
  items.forEach((text, i) => {
    const y = 250 + i * 58;
    const active = state.menuIndex === i;
    panel(ctx, VIEW_W / 2 - 170, y - 34, 340, 48, 12);
    if (active) { ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(VIEW_W / 2 - 170, y - 34, 340, 48, 12); ctx.stroke(); }
    label(ctx, text, VIEW_W / 2, y, 24, active ? '#ffd23e' : '#fff', 'center');
  });
  label(ctx, 'Arrow keys + Enter, or click', VIEW_W / 2, 392, 15, '#dfe6ff', 'center', 'normal');
}

export function drawGarage(ctx, state) {
  ctx.fillStyle = '#10142e'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  label(ctx, 'CHOOSE YOUR CAR', VIEW_W / 2, 84, 44, '#fff', 'center');
  state.cars.forEach((car, i) => {
    const x = 90 + i * 390, y = 140, w = 340, h = 420;
    const active = state.carIndex === i;
    panel(ctx, x, y, w, h, 16);
    if (active) { ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.stroke(); }
    ctx.save(); ctx.translate(x + w / 2, y + 190); drawCarShape(ctx, car, 260, 0, false, false); ctx.restore();
    label(ctx, car.name, x + w / 2, y + 244, 28, '#fff', 'center');
    label(ctx, car.blurb, x + w / 2, y + 272, 15, '#9fb4e8', 'center', 'normal');
    const stats = [['TOP SPEED', car.topSpeed], ['ACCEL', car.accel], ['GRIP', car.grip], ['DRIFT', car.drift]];
    stats.forEach(([name, v], s) => {
      const sy = y + 302 + s * 26;
      label(ctx, name, x + 26, sy + 4, 13, '#dfe6ff');
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(x + 130, sy - 8, 180, 10);
      ctx.fillStyle = car.body;
      ctx.fillRect(x + 130, sy - 8, 180 * v, 10);
    });
  });
  label(ctx, 'Left / Right to browse — Enter to confirm', VIEW_W / 2, 620, 18, '#dfe6ff', 'center', 'normal');
}

export function drawCircuitSelect(ctx, state) {
  ctx.fillStyle = '#10142e'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  label(ctx, 'CHOOSE YOUR CIRCUIT', VIEW_W / 2, 84, 44, '#fff', 'center');
  state.tracks.forEach((track, i) => {
    const x = 90 + i * 390, y = 140, w = 340, h = 420;
    const active = state.trackIndex === i;
    panel(ctx, x, y, w, h, 16);
    if (active) { ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.stroke(); }
    const fakeState = { track, player: state.racers?.[0] ?? { z: 0 }, racers: [] };
    drawMinimap(ctx, fakeState, { x: x + 24, y: y + 24, w: w - 48, h: 220 });
    label(ctx, track.def.name, x + w / 2, y + 292, 27, '#fff', 'center');
    label(ctx, track.def.blurb, x + w / 2, y + 322, 15, '#9fb4e8', 'center', 'normal');
    label(ctx, `${track.def.laps} LAPS · 8 RACERS`, x + w / 2, y + 356, 16, '#ffd23e', 'center');
  });
  label(ctx, 'Left / Right to browse — Enter to race', VIEW_W / 2, 620, 18, '#dfe6ff', 'center', 'normal');
}

export function drawHowTo(ctx) {
  ctx.fillStyle = '#10142e'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  label(ctx, 'HOW TO PLAY', VIEW_W / 2, 96, 44, '#fff', 'center');
  const lines = [
    ['UP / W', 'Accelerate'],
    ['DOWN / S', 'Brake — early braking wins corners'],
    ['LEFT / RIGHT', 'Steer (or A / D)'],
    ['SPACE', 'Handbrake drift — hold it, then release for boost'],
    ['P', 'Pause'],
    ['R', 'Restart the race'],
    ['M', 'Mute'],
    ['Mouse', 'Click menus; hold left/right of the car to steer'],
  ];
  lines.forEach(([key, what], i) => {
    const y = 170 + i * 46;
    panel(ctx, 300, y - 30, 680, 40, 10);
    label(ctx, key, 330, y, 19, '#ffd23e');
    label(ctx, what, 560, y, 19, '#fff', 'left', 'normal');
  });
  label(ctx, 'Brake before the hairpin, drift the sweepers, and mind the paintwork.', VIEW_W / 2, 580, 19, '#9fb4e8', 'center', 'normal');
  label(ctx, 'Press Enter to go back', VIEW_W / 2, 630, 17, '#dfe6ff', 'center', 'normal');
}

export function drawResults(ctx, state) {
  ctx.fillStyle = 'rgba(5,6,15,0.82)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const order = raceOrder(state.racers);
  const pos = order.indexOf(state.player) + 1;
  label(ctx, pos === 1 ? 'VICTORY!' : `FINISHED ${pos}${pos === 2 ? 'ND' : pos === 3 ? 'RD' : 'TH'}`, VIEW_W / 2, 110, 56, pos === 1 ? '#ffd23e' : '#fff', 'center');
  label(ctx, `${state.track.def.name} — final classification`, VIEW_W / 2, 146, 20, '#9fb4e8', 'center', 'normal');
  panel(ctx, VIEW_W / 2 - 330, 176, 660, 60 + order.length * 44, 16);
  const winnerTime = order[0].finishTime || state.raceTime;
  order.forEach((r, i) => {
    const y = 224 + i * 44;
    if (r.isPlayer) { ctx.fillStyle = 'rgba(255,210,62,0.14)'; ctx.fillRect(VIEW_W / 2 - 318, y - 30, 636, 40); }
    label(ctx, String(i + 1), VIEW_W / 2 - 290, y, 24, i === 0 ? '#ffd23e' : '#fff');
    ctx.fillStyle = r.car.body;
    ctx.fillRect(VIEW_W / 2 - 252, y - 16, 16, 16);
    label(ctx, r.name, VIEW_W / 2 - 224, y, 22, r.isPlayer ? '#ffd23e' : '#fff');
    label(ctx, r.car.name || 'Rival car', VIEW_W / 2 - 60, y, 17, '#9fb4e8', 'left', 'normal');
    const gap = r.finished ? (i === 0 ? formatTime(r.finishTime) : `+${(r.finishTime - winnerTime).toFixed(1)}s`) : 'DNF';
    label(ctx, gap, VIEW_W / 2 + 290, y, 20, '#dfe6ff', 'right');
  });
  label(ctx, `Your best lap: ${formatTime(state.player.bestLap)}`, VIEW_W / 2, 176 + 60 + order.length * 44 + 44, 20, '#ffd23e', 'center');
  label(ctx, 'Enter — race again      Esc — title screen', VIEW_W / 2, VIEW_H - 48, 18, '#dfe6ff', 'center', 'normal');
}

export function drawPause(ctx) {
  ctx.fillStyle = 'rgba(5,6,15,0.7)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  label(ctx, 'PAUSED', VIEW_W / 2, VIEW_H / 2 - 10, 56, '#fff', 'center');
  label(ctx, 'P to resume · R to restart · Esc for title', VIEW_W / 2, VIEW_H / 2 + 36, 19, '#dfe6ff', 'center', 'normal');
}
