// render.js — the pseudo-3D view: sky, layered hills, the projected road,
// roadside dressing, rival cars and the player's own car. Everything is
// drawn with canvas paths at draw time; there are no image assets to load.

import {
  CAMERA_DEPTH, CAMERA_HEIGHT, DRAW_DISTANCE, FOG_DENSITY, PLAYER_Z,
  ROAD_WIDTH, SEGMENT_LENGTH, clamp, findSegment, wrapZ,
} from './track.js';
import { speedPercent } from './physics.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;

function project(p, cameraX, cameraY, cameraZ, width, height) {
  p.camera.x = (p.world.x || 0) - cameraX;
  p.camera.y = (p.world.y || 0) - cameraY;
  p.camera.z = (p.world.z || 0) - cameraZ;
  p.screen.scale = CAMERA_DEPTH / Math.max(1, p.camera.z);
  p.screen.x = Math.round(width / 2 + (p.screen.scale * p.camera.x * width) / 2);
  p.screen.y = Math.round(height / 2 - (p.screen.scale * p.camera.y * height) / 2);
  p.screen.w = Math.round((p.screen.scale * ROAD_WIDTH * width) / 2);
}

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath(); ctx.fill();
}

function fogAlpha(distance, density) {
  const d = distance / DRAW_DISTANCE;
  return clamp(1 - Math.exp(-density * d * d * 2.2), 0, 1);
}

function withFog(color, fogColor, amount) {
  if (amount <= 0.01) return color;
  const mix = (a, b) => Math.round(a + (b - a) * amount);
  const pa = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map(i => parseInt(fogColor.slice(i, i + 2), 16));
  return `rgb(${mix(pa[0], pb[0])},${mix(pa[1], pb[1])},${mix(pa[2], pb[2])})`;
}

// Sky gradient, sun or moon, and two parallax hill silhouettes whose phase
// follows the road's accumulated curve so corners feel like turning.
export function drawBackdrop(ctx, track, skyShift, time) {
  const def = track.def;
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H * 0.62);
  grad.addColorStop(0, def.sky[0]);
  grad.addColorStop(0.45, def.sky[1]);
  grad.addColorStop(0.78, def.sky[2]);
  grad.addColorStop(1, def.sky[3]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Sun (or moon on the night track) low over the horizon.
  const sunX = VIEW_W * 0.72 - skyShift * 0.12;
  const sunY = VIEW_H * 0.30;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 150);
  glow.addColorStop(0, def.sun);
  glow.addColorStop(0.25, def.sun + '55');
  glow.addColorStop(1, def.sun + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 160, sunY - 160, 320, 320);
  ctx.fillStyle = def.sun;
  ctx.beginPath(); ctx.arc(sunX, sunY, 34, 0, Math.PI * 2); ctx.fill();

  if (def.decor === 'neon') {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 70; i++) {
      const sx = ((i * 173) % VIEW_W + VIEW_W) % VIEW_W;
      const sy = (i * 97) % 240;
      ctx.fillRect(sx, sy, 2, 2);
    }
  }

  const hills = (baseY, amp, color, phase, span) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, VIEW_H);
    for (let x = 0; x <= VIEW_W; x += 32) {
      const y = baseY - Math.abs(Math.sin((x + phase) / span)) * amp - Math.sin((x + phase) / (span * 0.37)) * amp * 0.3;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(VIEW_W, VIEW_H);
    ctx.closePath(); ctx.fill();
  };
  hills(VIEW_H * 0.52, 90, def.far, skyShift * 0.35, 260);
  hills(VIEW_H * 0.58, 60, def.near, skyShift * 0.8, 170);
}

// One roadside object, drawn as a little vector vignette. `u` is its
// size unit in pixels (derived from the road's projected half-width),
// x/y its ground point.
export function drawSprite(ctx, kind, x, y, u, seed, def) {
  if (u < 3) return;
  ctx.save();
  ctx.translate(x, y);
  if (kind === 'palm') {
    ctx.strokeStyle = '#5a4030'; ctx.lineWidth = Math.max(1, u * 0.05);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(u * 0.1, -u * 0.5, u * 0.22, -u * 0.85); ctx.stroke();
    ctx.strokeStyle = '#2e7d4f'; ctx.lineWidth = Math.max(1, u * 0.045);
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI * (0.15 + i * 0.16);
      ctx.beginPath(); ctx.moveTo(u * 0.22, -u * 0.85);
      ctx.quadraticCurveTo(u * 0.22 + Math.cos(a) * u * 0.4, -u * 0.85 + Math.sin(a) * u * 0.3 - u * 0.08,
        u * 0.22 + Math.cos(a) * u * 0.62, -u * 0.85 + Math.sin(a) * u * 0.34 + u * 0.12);
      ctx.stroke();
    }
  } else if (kind === 'cactus') {
    ctx.fillStyle = '#3e7d46';
    const w = u * 0.16, h = u * 0.9;
    ctx.fillRect(-w / 2, -h, w, h);
    ctx.fillRect(-w * 1.7, -h * 0.62, w * 0.8, w * 0.7);
    ctx.fillRect(-w * 1.7, -h * 0.62, w * 1.3, w * 0.7);
    ctx.fillRect(w * 0.9, -h * 0.78, w * 0.8, w * 0.7);
    ctx.fillRect(w * 0.4, -h * 0.78, w * 1.3, w * 0.7);
    ctx.fillStyle = '#e8604c';
    ctx.beginPath(); ctx.arc(0, -h - u * 0.03, u * 0.05, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'rock') {
    ctx.fillStyle = def.decor === 'cactus' ? '#9c5a33' : '#6b5a6e';
    ctx.beginPath();
    ctx.moveTo(-u * 0.4, 0); ctx.lineTo(-u * 0.25, -u * 0.3); ctx.lineTo(u * 0.05, -u * 0.42);
    ctx.lineTo(u * 0.38, -u * 0.18); ctx.lineTo(u * 0.42, 0); ctx.closePath(); ctx.fill();
  } else if (kind === 'bones') {
    ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = Math.max(1, u * 0.04);
    for (let i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.arc(-u * 0.3 + i * u * 0.18, 0, u * 0.22, Math.PI, Math.PI * 2); ctx.stroke();
    }
  } else if (kind === 'sign') {
    ctx.fillStyle = '#3a3a44'; ctx.fillRect(-u * 0.03, -u * 0.7, u * 0.06, u * 0.7);
    ctx.fillStyle = '#f2b63e'; ctx.fillRect(-u * 0.3, -u * 0.95, u * 0.6, u * 0.3);
    ctx.fillStyle = '#2e2e38';
    ctx.beginPath();
    const dir = seed % 2 === 0 ? 1 : -1;
    ctx.moveTo(-dir * u * 0.16, -u * 0.86); ctx.lineTo(dir * u * 0.14, -u * 0.8); ctx.lineTo(-dir * u * 0.16, -u * 0.74);
    ctx.closePath(); ctx.fill();
  } else if (kind === 'lamp') {
    ctx.strokeStyle = '#2c2c38'; ctx.lineWidth = Math.max(1, u * 0.04);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -u * 0.95); ctx.lineTo(u * 0.22, -u * 1.02); ctx.stroke();
    ctx.fillStyle = def.decor === 'neon' ? '#bfe9ff' : '#ffe9a8';
    ctx.beginPath(); ctx.arc(u * 0.24, -u * 1.0, u * 0.06, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'neon-sign') {
    const hues = ['#37e0d8', '#e83e8c', '#ffd23e', '#7CFC9A'];
    const c = hues[seed % hues.length];
    ctx.fillStyle = '#14142a'; ctx.fillRect(-u * 0.34, -u * 1.15, u * 0.68, u * 1.15);
    ctx.strokeStyle = c; ctx.lineWidth = Math.max(1, u * 0.035);
    ctx.strokeRect(-u * 0.3, -u * 1.1, u * 0.6, u * 0.5);
    ctx.fillStyle = c;
    ctx.font = `bold ${Math.max(6, u * 0.22)}px Trebuchet MS, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(['GP', 'BAR', '24H', 'HOTEL'][seed % 4], 0, -u * 0.78);
    ctx.fillRect(-u * 0.3, -u * 0.45, u * 0.6, u * 0.05);
  } else if (kind === 'tower') {
    ctx.fillStyle = '#10142e'; ctx.fillRect(-u * 0.3, -u * 1.5, u * 0.6, u * 1.5);
    ctx.fillStyle = '#ffd98a';
    for (let r = 0; r < 6; r++) for (let cix = 0; cix < 3; cix++) {
      if ((seed + r * 3 + cix) % 3 !== 0) ctx.fillRect(-u * 0.22 + cix * u * 0.18, -u * 1.4 + r * u * 0.2, u * 0.09, u * 0.11);
    }
  } else if (kind === 'gantry') {
    // Drawn across the road by the segment renderer, not as a side sprite.
  }
  ctx.restore();
}

// A car seen from behind-three-quarter. Three silhouettes share wheels and
// shading but keep their own outline, wing and roofline.
export function drawCarShape(ctx, car, w, steerVis, braking, boosting) {
  const h = w * 0.42;
  ctx.save();
  ctx.translate(0, 0);
  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(0, -h * 0.04, w * 0.52, h * 0.14, 0, 0, Math.PI * 2); ctx.fill();
  // Wheels
  ctx.fillStyle = '#15151c';
  const wheelW = w * 0.13, wheelH = h * 0.34;
  ctx.fillRect(-w * 0.5, -wheelH, wheelW, wheelH);
  ctx.fillRect(w * 0.5 - wheelW, -wheelH, wheelW, wheelH);
  ctx.fillStyle = '#3c3c48';
  ctx.fillRect(-w * 0.5 + wheelW * 0.25, -wheelH * 0.8, wheelW * 0.5, wheelH * 0.45);
  ctx.fillRect(w * 0.5 - wheelW * 0.75, -wheelH * 0.8, wheelW * 0.5, wheelH * 0.45);

  const body = car.body, trim = car.trim, glass = car.glass || '#22304a';
  if (car.shape === 'wedge') {
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-w * 0.48, -h * 0.18); ctx.lineTo(-w * 0.46, -h * 0.52);
    ctx.lineTo(-w * 0.3, -h * 0.62); ctx.lineTo(w * 0.3, -h * 0.62);
    ctx.lineTo(w * 0.46, -h * 0.52); ctx.lineTo(w * 0.48, -h * 0.18);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.moveTo(-w * 0.3, -h * 0.62); ctx.lineTo(-w * 0.24, -h * 0.92);
    ctx.lineTo(w * 0.24, -h * 0.92); ctx.lineTo(w * 0.3, -h * 0.62);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = body;
    ctx.fillRect(-w * 0.26, -h * 1.0, w * 0.52, h * 0.1);
    // Big rear wing
    ctx.fillStyle = '#1c1c24';
    ctx.fillRect(-w * 0.34, -h * 0.78, w * 0.05, h * 0.2);
    ctx.fillRect(w * 0.29, -h * 0.78, w * 0.05, h * 0.2);
    ctx.fillStyle = trim;
    ctx.fillRect(-w * 0.5, -h * 0.86, w, h * 0.09);
  } else if (car.shape === 'dart') {
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-w * 0.44, -h * 0.16); ctx.quadraticCurveTo(-w * 0.5, -h * 0.5, -w * 0.34, -h * 0.58);
    ctx.lineTo(w * 0.34, -h * 0.58); ctx.quadraticCurveTo(w * 0.5, -h * 0.5, w * 0.44, -h * 0.16);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = glass;
    ctx.beginPath(); ctx.ellipse(0, -h * 0.72, w * 0.22, h * 0.24, 0, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.moveTo(-w * 0.06, -h * 0.58); ctx.lineTo(0, -h * 1.02); ctx.lineTo(w * 0.06, -h * 0.58);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1c1c24';
    ctx.fillRect(-w * 0.42, -h * 0.66, w * 0.84, h * 0.06);
  } else { // buggy
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-w * 0.46, -h * 0.2); ctx.lineTo(-w * 0.4, -h * 0.55);
    ctx.lineTo(w * 0.4, -h * 0.55); ctx.lineTo(w * 0.46, -h * 0.2);
    ctx.closePath(); ctx.fill();
    // Roll cage
    ctx.strokeStyle = '#1c1c24'; ctx.lineWidth = Math.max(1.5, w * 0.03);
    ctx.beginPath();
    ctx.moveTo(-w * 0.3, -h * 0.55); ctx.lineTo(-w * 0.22, -h * 0.98);
    ctx.lineTo(w * 0.22, -h * 0.98); ctx.lineTo(w * 0.3, -h * 0.55);
    ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-w * 0.22, -h * 0.98); ctx.lineTo(w * 0.3, -h * 0.55); ctx.stroke();
    // Spare wheel on the back
    ctx.fillStyle = '#15151c';
    ctx.beginPath(); ctx.arc(0, -h * 0.52, w * 0.13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = trim;
    ctx.beginPath(); ctx.arc(0, -h * 0.52, w * 0.055, 0, Math.PI * 2); ctx.fill();
    // Roof light bar
    ctx.fillStyle = '#ffe9a8';
    for (let i = -1; i <= 1; i++) ctx.fillRect(i * w * 0.14 - w * 0.04, -h * 1.06, w * 0.08, h * 0.07);
  }

  // Tail lights: bright when braking, exhaust flame when boosting.
  ctx.fillStyle = braking ? '#ff5a4e' : '#a02c26';
  ctx.fillRect(-w * 0.42, -h * 0.4, w * 0.16, h * 0.1);
  ctx.fillRect(w * 0.26, -h * 0.4, w * 0.16, h * 0.1);
  if (boosting) {
    ctx.fillStyle = '#ffb36b';
    ctx.beginPath();
    ctx.moveTo(-w * 0.2, -h * 0.12); ctx.lineTo(-w * 0.16, h * 0.16); ctx.lineTo(-w * 0.11, -h * 0.12);
    ctx.moveTo(w * 0.11, -h * 0.12); ctx.lineTo(w * 0.16, h * 0.16); ctx.lineTo(w * 0.2, -h * 0.12);
    ctx.fill();
  }
  ctx.restore();
}

// The full road pass: project DRAW_DISTANCE segments, paint far-to-near,
// then sprites and rival cars back-to-front, then the player's car.
export function renderRace(ctx, state) {
  const { track, player, racers, time } = state;
  const def = track.def;
  const position = player.z;
  const baseSegment = findSegment(track, position);
  const basePercent = (position % SEGMENT_LENGTH) / SEGMENT_LENGTH;
  const playerSegment = findSegment(track, position + PLAYER_Z);
  const playerPercent = ((position + PLAYER_Z) % SEGMENT_LENGTH) / SEGMENT_LENGTH;
  const playerY = playerSegment.p1.world.y + (playerSegment.p2.world.y - playerSegment.p1.world.y) * playerPercent;
  const maxY = VIEW_H;

  drawBackdrop(ctx, track, state.skyShift, time);

  let x = 0, dx = -(baseSegment.curve * basePercent);
  const drawn = [];
  for (let n = 0; n < DRAW_DISTANCE; n++) {
    const seg = track.segments[(baseSegment.index + n) % track.segments.length];
    seg.looped = seg.index < baseSegment.index;
    seg.fog = fogAlpha(n, FOG_DENSITY);
    seg.clip = maxY;
    const camZ = position - (seg.looped ? track.trackLength : 0);
    project(seg.p1, player.offset * ROAD_WIDTH - x, playerY + CAMERA_HEIGHT, camZ, VIEW_W, VIEW_H);
    project(seg.p2, player.offset * ROAD_WIDTH - x - dx, playerY + CAMERA_HEIGHT, camZ, VIEW_W, VIEW_H);
    x += dx; dx += seg.curve;
    seg.drawX = x;
    if (seg.p1.camera.z <= CAMERA_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxY) continue;
    drawn.push(seg);
  }

  // Paint segments far to near.
  for (let i = drawn.length - 1; i >= 0; i--) {
    const seg = drawn[i];
    const p1 = seg.p1.screen, p2 = seg.p2.screen;
    const band = seg.band;
    const fogC = def.fog;
    const ground = withFog(band ? def.groundA : def.groundB, fogC, seg.fog);
    ctx.fillStyle = ground;
    ctx.fillRect(0, p2.y, VIEW_W, p1.y - p2.y);

    const r1 = p1.w * 0.14, r2 = p2.w * 0.14;
    const l1 = p1.w * 0.03, l2 = p2.w * 0.03;
    const rumble = withFog(band ? def.rumbleA : def.rumbleB, fogC, seg.fog);
    polygon(ctx, p1.x - p1.w - r1, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - p2.w - r2, p2.y, rumble);
    polygon(ctx, p1.x + p1.w + r1, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x + p2.w + r2, p2.y, rumble);
    polygon(ctx, p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y,
      withFog(band ? def.roadA : def.roadB, fogC, seg.fog));

    if (seg.startLine) {
      // Checkerboard finish strip across the road.
      const cells = 10;
      for (let c = 0; c < cells; c++) {
        const fx1 = p1.x - p1.w + (2 * p1.w * c) / cells;
        const fx2 = p1.x - p1.w + (2 * p1.w * (c + 1)) / cells;
        const gx1 = p2.x - p2.w + (2 * p2.w * c) / cells;
        const gx2 = p2.x - p2.w + (2 * p2.w * (c + 1)) / cells;
        polygon(ctx, fx1, p1.y, fx2, p1.y, gx2, p2.y, gx1, p2.y, c % 2 ? '#f2f0e6' : '#1c1c24');
      }
    } else if (band === 0) {
      const laneW1 = (p1.w * 2) / 3, laneW2 = (p2.w * 2) / 3;
      for (let lane = 1; lane < 3; lane++) {
        const lx1 = p1.x - p1.w + laneW1 * lane;
        const lx2 = p2.x - p2.w + laneW2 * lane;
        polygon(ctx, lx1 - l1 / 2, p1.y, lx1 + l1 / 2, p1.y, lx2 + l2 / 2, p2.y, lx2 - l2 / 2, p2.y,
          withFog(def.lane, fogC, seg.fog));
      }
    }
  }

  // Sprites and cars, far to near, clipped by the hill crest line.
  for (let i = drawn.length - 1; i >= 0; i--) {
    const seg = drawn[i];
    for (const spr of seg.sprites) {
      if (spr.kind === 'gantry') continue;
      const destX = seg.p1.screen.x + spr.offset * seg.p1.screen.w;
      const destY = seg.p1.screen.y;
      drawSprite(ctx, spr.kind, destX, destY, seg.p1.screen.w * 0.42, spr.seed, def);
    }
    for (const racer of racers) {
      if (racer === player) continue;
      const rSeg = findSegment(track, racer.z);
      if (rSeg.index !== seg.index) continue;
      // Interpolate within the segment so rivals glide instead of popping,
      // and size them like the player's car (about a quarter of the road's
      // half-width). Cars closer than the camera plane are skipped.
      const pct = (racer.z % SEGMENT_LENGTH) / SEGMENT_LENGTH;
      const ix = seg.p1.screen.x + (seg.p2.screen.x - seg.p1.screen.x) * pct;
      const iy = seg.p1.screen.y + (seg.p2.screen.y - seg.p1.screen.y) * pct;
      const iw = seg.p1.screen.w + (seg.p2.screen.w - seg.p1.screen.w) * pct;
      const w = iw * 0.26;
      if (w > 540) continue;
      const destX = ix + racer.offset * iw;
      const destY = iy;
      ctx.save();
      ctx.translate(destX, destY);
      ctx.rotate(clamp(racer.steerVis, -1, 1) * -0.05);
      drawCarShape(ctx, racer.car, w, racer.steerVis, false, false);
      ctx.restore();
      if (w > 46) {
        ctx.fillStyle = 'rgba(10,12,24,0.72)';
        ctx.font = `bold ${Math.min(15, w * 0.16)}px Trebuchet MS, sans-serif`;
        ctx.textAlign = 'center';
        const label = racer.name;
        const tw = ctx.measureText(label).width + 10;
        ctx.fillRect(destX - tw / 2, destY - w * 0.62, tw, 18);
        ctx.fillStyle = '#fff';
        ctx.fillText(label, destX, destY - w * 0.62 + 13);
      }
    }
  }

  // Start gantry: banner over the line when it is in view.
  for (const seg of drawn) {
    if (!seg.sprites.some(s => s.kind === 'gantry')) continue;
    const p = seg.p1.screen;
    const postH = p.w * 0.85;
    ctx.fillStyle = '#23232e';
    ctx.fillRect(p.x - p.w - 6, p.y - postH, Math.max(3, p.w * 0.05), postH);
    ctx.fillRect(p.x + p.w, p.y - postH, Math.max(3, p.w * 0.05), postH);
    ctx.fillStyle = '#e23b3b';
    ctx.fillRect(p.x - p.w - 6, p.y - postH, p.w * 2 + 12, Math.max(8, p.w * 0.16));
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.max(9, p.w * 0.11)}px Trebuchet MS, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('EMBERLINE GP', p.x, p.y - postH + Math.max(8, p.w * 0.13));
  }

  drawParticles(ctx, state);
  drawPlayerCar(ctx, state);
  drawSpeedFx(ctx, state);
}

// Drift smoke, off-road dust and bump sparks, simulated in main.js.
function drawParticles(ctx, state) {
  for (const p of state.particles) {
    const a = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color.replace('A', String(a * 0.55));
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, Math.PI * 2); ctx.fill();
  }
}

function drawPlayerCar(ctx, state) {
  const { player, input } = state;
  const speedPct = speedPercent(player);
  const bounce = Math.sin(state.time * 31) * speedPct * 2.2 + (player.offroad ? Math.sin(state.time * 57) * 3.4 : 0);
  const shake = player.bumpTimer > 0 ? Math.sin(state.time * 90) * 4 * player.bumpTimer : 0;
  const carW = 300;
  const x = VIEW_W / 2 + player.steerVis * 26 + shake;
  const y = VIEW_H - 26 + bounce;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(player.steerVis * -0.035 + (player.drifting ? player.steerVis * -0.06 : 0));
  drawCarShape(ctx, player.car, carW, player.steerVis, input.down, player.boostTimer > 0);
  ctx.restore();
}

// Vignette streaks at the frame edges once the pace gets serious.
function drawSpeedFx(ctx, state) {
  const pct = speedPercent(state.player);
  if (pct < 0.55) return;
  const strength = (pct - 0.55) / 0.45;
  ctx.strokeStyle = `rgba(255,255,255,${0.10 + strength * 0.16})`;
  ctx.lineWidth = 2;
  for (let i = 0; i < 14; i++) {
    const side = i % 2 === 0 ? 0 : VIEW_W;
    const y = ((i * 137 + state.time * 900) % VIEW_H);
    const len = 40 + strength * 90;
    ctx.beginPath();
    ctx.moveTo(side, y);
    ctx.lineTo(side + (side === 0 ? len : -len), y + len * 0.18);
    ctx.stroke();
  }
  const vig = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.85);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, `rgba(0,0,0,${0.16 + strength * 0.2})`);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

export { project, polygon };
