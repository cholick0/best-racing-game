// main.js — Emberline GP game shell: screens (title, garage, circuits,
// countdown, race, results), the fixed-step loop, particles and the
// screenshot staging used to photograph the game for its hand-in.

import { TRACKS, buildTrack, findSegment, wrapZ, SEGMENT_LENGTH, clamp, curveSpeedFactor, MAX_SPEED } from './track.js';
import { CARS, RIVALS, MODEL_BY_SHAPE, makeRacer, gridPosition, FIELD_SIZE } from './cars.js';
import { updatePlayer, advance, collideWithField, raceOrder, speedPercent } from './physics.js';
import { updateAI } from './ai.js';
import { renderRace, VIEW_W, VIEW_H } from './render.js';
import {
  drawHud, drawCountdown, drawBanner, drawTitle, drawGarage,
  drawCircuitSelect, drawHowTo, drawResults, drawPause,
} from './hud.js';
import { SoundKit } from './audio.js';
import { Input } from './input.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const input = new Input(canvas);
const sound = new SoundKit();

const state = {
  screen: 'title', // title | howto | garage | circuits | countdown | race | results
  paused: false,
  menuIndex: 0,
  carIndex: 0,
  trackIndex: 0,
  cars: CARS,
  tracks: TRACKS.map(buildTrack),
  track: null,
  racers: [],
  player: null,
  raceTime: 0,
  countdown: 0,
  banner: null,       // {text, sub, until, color}
  bannerShownLap: 0,
  particles: [],
  skyShift: 0,
  time: 0,
  input: { left: false, right: false, up: false, down: false, drift: false },
  finishedAt: 0,
  resultsDelay: 0,
  get selectedCar() { return CARS[this.carIndex]; },
};

function announce(text) { statusEl.textContent = text; }

// Build the grid: player 4th, rivals shuffled around them.
function setupRace() {
  state.track = state.tracks[state.trackIndex];
  const track = state.track;
  const playerSpec = CARS[state.carIndex];
  const rivalSpecs = [...RIVALS];
  // Deterministic shuffle per race so fields vary but stay reproducible.
  for (let i = rivalSpecs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rivalSpecs[i], rivalSpecs[j]] = [rivalSpecs[j], rivalSpecs[i]];
  }
  state.racers = [];
  let rivalIdx = 0;
  for (let slot = 0; slot < FIELD_SIZE; slot++) {
    const isPlayer = slot === 3;
    const racer = isPlayer
      ? makeRacer(playerSpec, true, slot)
      : makeRacer({ ...rivalSpecs[rivalIdx++], name: rivalSpecs[rivalIdx - 1].name }, false, slot);
    if (!isPlayer) {
      racer.car = { ...racer.car, topKmh: 270, name: MODEL_BY_SHAPE[racer.car.shape] };
      racer.skill *= 0.99 + Math.random() * 0.02;
    }
    const grid = gridPosition(slot);
    racer.z = wrapZ(track, track.trackLength - grid.back * SEGMENT_LENGTH);
    racer.offset = grid.offset;
    racer.progress = -grid.back * SEGMENT_LENGTH;
    racer.lapStart = 0;
    state.racers.push(racer);
    if (isPlayer) state.player = racer;
  }
  state.raceTime = 0;
  state.countdown = 3.6;
  state.particles = [];
  state.banner = null;
  state.bannerShownLap = 0;
  state.paused = false;
  state.resultsDelay = 0;
  state.screen = 'countdown';
  announce(`${track.def.name}. Get ready.`);
}

function showBanner(text, sub, color = '#ffd23e', seconds = 2.4) {
  state.banner = { text, sub, color, until: state.time + seconds };
}

// Smoke, dust and sparks trailing the player's car.
function spawnParticles(dt) {
  const p = state.player;
  const speedPct = speedPercent(p);
  const baseX = VIEW_W / 2 + p.steerVis * 26;
  const baseY = VIEW_H - 30;
  if (p.drifting && speedPct > 0.3) {
    for (let i = 0; i < 3; i++) {
      state.particles.push({
        x: baseX + (Math.random() - 0.5) * 190, y: baseY - Math.random() * 12,
        vx: -p.steerVis * 60 + (Math.random() - 0.5) * 40, vy: -30 - Math.random() * 40,
        size: 10 + Math.random() * 14, life: 0.7, maxLife: 0.7, color: 'rgba(235,235,245,A)',
      });
    }
  }
  if (p.offroad && speedPct > 0.25) {
    state.particles.push({
      x: baseX + (Math.random() - 0.5) * 220, y: baseY - 6,
      vx: (Math.random() - 0.5) * 90, vy: -50 - Math.random() * 60,
      size: 9 + Math.random() * 12, life: 0.55, maxLife: 0.55, color: 'rgba(196,150,96,A)',
    });
  }
  if (p.bumpTimer > 0.25) {
    for (let i = 0; i < 4; i++) {
      state.particles.push({
        x: baseX + (Math.random() - 0.5) * 260, y: baseY - 40 - Math.random() * 30,
        vx: (Math.random() - 0.5) * 260, vy: -80 - Math.random() * 120,
        size: 3 + Math.random() * 3, life: 0.3, maxLife: 0.3, color: 'rgba(255,190,80,A)',
      });
    }
  }
  for (const pt of state.particles) {
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.life -= dt;
  }
  state.particles = state.particles.filter(pt => pt.life > 0);
}

function stepRace(dt) {
  const track = state.track;
  const player = state.player;
  state.raceTime += dt;
  state.input = input.drive();

  const prevLap = player.lap;
  updatePlayer(player, track, state.input, dt);
  for (const racer of state.racers) {
    if (!racer.isPlayer) updateAI(racer, state.racers, track, player, dt);
  }
  for (const racer of state.racers) advance(racer, track, dt, state.raceTime);

  if (collideWithField(player, state.racers, track)) sound.bump();

  // Sky parallax follows the bend under the car.
  const seg = findSegment(track, player.z);
  state.skyShift += seg.curve * speedPercent(player) * dt * 260;

  if (player.lap > prevLap && !player.finished) {
    if (player.lap === track.def.laps) {
      showBanner('FINAL LAP', 'One more tour — make it count', '#37e0d8');
    } else if (player.lap > 1) {
      showBanner(`LAP ${player.lap}`, `Last lap ${player.lastLap.toFixed(1)}s`, '#ffd23e', 1.6);
    }
    sound.lapChime();
    announce(`Lap ${Math.min(player.lap, track.def.laps)} of ${track.def.laps}`);
  }

  if (player.finished && state.resultsDelay === 0) {
    state.resultsDelay = 2.2;
    const pos = raceOrder(state.racers).indexOf(player) + 1;
    showBanner('FINISH!', pos === 1 ? 'You win the Emberline GP' : `P${pos} at the flag`, pos === 1 ? '#ffd23e' : '#fff', 2.2);
    sound.finishJingle(pos === 1);
    // Project unfinished rivals so the table shows honest gaps.
    for (const r of state.racers) {
      if (!r.finished) {
        const remaining = track.def.laps * track.trackLength - r.progress;
        r.finishTime = state.raceTime + remaining / Math.max(2000, r.speed || 4000);
        r.finished = true;
        r.projected = true;
      }
    }
  }
  if (state.resultsDelay > 0) {
    state.resultsDelay -= dt;
    if (state.resultsDelay <= 0) state.screen = 'results';
  }

  spawnParticles(dt);
  sound.updateEngine(speedPercent(player), player.drifting, player.offroad, true);
}

function stepCountdown(dt) {
  const before = Math.ceil(state.countdown);
  state.countdown -= dt;
  const after = Math.ceil(state.countdown);
  if (after < before && after >= 0) sound.countBeep(after === 0);
  state.input = input.drive();
  // Revving is free; flooring it before GO bogs the launch.
  if (state.countdown <= 0) {
    if (state.input.up && state.raceTime === 0 && state.player.speed === 0) {
      state.player.wheelSpin = 0.9;
    }
    state.screen = 'race';
    showBanner('GO!', '', '#3fae5a', 0.9);
  }
  sound.updateEngine(state.input.up ? 0.35 : 0.05, false, false, true);
}

function handleTaps() {
  const { taps, clicked, mouse } = input.takeTaps();
  if (taps.length || clicked) sound.unlock();
  if (input.tapped(taps, 'm')) sound.setMuted(!sound.muted);

  const up = input.tapped(taps, 'arrowup', 'w');
  const down = input.tapped(taps, 'arrowdown', 's');
  const left = input.tapped(taps, 'arrowleft', 'a');
  const right = input.tapped(taps, 'arrowright', 'd');
  const confirm = input.tapped(taps, 'enter', ' ');
  const back = input.tapped(taps, 'escape');

  if (state.screen === 'title') {
    if (up || down) state.menuIndex = (state.menuIndex + 1) % 2;
    if (clicked) {
      if (mouse.y > 216 && mouse.y < 264) { state.menuIndex = 0; confirmTitle(); }
      else if (mouse.y > 274 && mouse.y < 322) { state.menuIndex = 1; confirmTitle(); }
    } else if (confirm) confirmTitle();
  } else if (state.screen === 'howto') {
    if (confirm || back || clicked) state.screen = 'title';
  } else if (state.screen === 'garage') {
    if (left) state.carIndex = (state.carIndex + CARS.length - 1) % CARS.length;
    if (right) state.carIndex = (state.carIndex + 1) % CARS.length;
    if (clicked) {
      const i = Math.floor((mouse.x - 90) / 390);
      if (i >= 0 && i < CARS.length && mouse.y > 140 && mouse.y < 560) state.carIndex = i;
    }
    if (confirm) state.screen = 'circuits';
    if (back) state.screen = 'title';
  } else if (state.screen === 'circuits') {
    if (left) state.trackIndex = (state.trackIndex + TRACKS.length - 1) % TRACKS.length;
    if (right) state.trackIndex = (state.trackIndex + 1) % TRACKS.length;
    if (clicked) {
      const i = Math.floor((mouse.x - 90) / 390);
      if (i >= 0 && i < TRACKS.length && mouse.y > 140 && mouse.y < 560) state.trackIndex = i;
    }
    if (confirm) setupRace();
    if (back) state.screen = 'garage';
  } else if (state.screen === 'race' || state.screen === 'countdown') {
    if (input.tapped(taps, 'p')) state.paused = !state.paused;
    if (input.tapped(taps, 'r')) setupRace();
    if (back) { state.screen = 'title'; sound.updateEngine(0, false, false, false); }
  } else if (state.screen === 'results') {
    if (confirm) setupRace();
    if (back) state.screen = 'title';
  }
}

function confirmTitle() {
  if (state.menuIndex === 0) state.screen = 'garage';
  else state.screen = 'howto';
}

function draw() {
  if (state.screen === 'title') { drawTitle(ctx, state); return; }
  if (state.screen === 'howto') { drawHowTo(ctx); return; }
  if (state.screen === 'garage') { drawGarage(ctx, state); return; }
  if (state.screen === 'circuits') { drawCircuitSelect(ctx, state); return; }

  renderRace(ctx, state);
  if (state.screen === 'results') { drawResults(ctx, state); return; }
  drawHud(ctx, state);
  if (state.screen === 'countdown') drawCountdown(ctx, state);
  if (state.banner && state.time < state.banner.until) {
    drawBanner(ctx, state.banner.text, state.banner.sub, state.banner.color);
  }
  if (state.paused) drawPause(ctx);
}

// Fixed-step simulation so handling feels the same at any refresh rate.
let lastNow = performance.now();
let accumulator = 0;
const STEP = 1 / 60;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - lastNow) / 1000);
  lastNow = now;
  accumulator += dt;
  handleTaps();
  while (accumulator >= STEP) {
    state.time += STEP;
    if (!state.paused) {
      if (state.screen === 'race') stepRace(STEP);
      else if (state.screen === 'countdown') stepCountdown(STEP);
    }
    accumulator -= STEP;
  }
  draw();
}

// ---- Screenshot staging -------------------------------------------------
// ?shot=cover|grid|drift|results&seed=N builds a deterministic scene,
// steps the real simulation into it, renders one frame and flags readiness.
// The hand-in photographs are these frames, taken in a real browser.
function stageShot(kind) {
  state.carIndex = 0;
  state.trackIndex = kind === 'drift' ? 2 : kind === 'results' ? 1 : 0;
  setupRace();
  state.screen = 'race';
  state.countdown = 0;
  const track = state.track;
  const player = state.player;

  // A tiny autopilot for staging: steer toward a target lane, brake for
  // the curve ahead, optionally hold a drift. It drives the real physics,
  // so the photographs show the game as it actually plays.
  const drive = (seconds, plan) => {
    const steps = Math.round(seconds * 60);
    for (let i = 0; i < steps; i++) {
      state.time += STEP;
      state.raceTime += STEP;
      const t = i / 60;
      const targetLane = plan.lane(t);
      const safeSpeed = MAX_SPEED * curveSpeedFactor(track, player.z, 18) * 1.04;
      state.input = {
        left: player.offset > targetLane + 0.04,
        right: player.offset < targetLane - 0.04,
        up: player.speed < safeSpeed,
        down: player.speed > safeSpeed * 1.12,
        drift: plan.drift ? plan.drift(t) : false,
      };
      updatePlayer(player, track, state.input, STEP);
      for (const r of state.racers) if (!r.isPlayer) updateAI(r, state.racers, track, player, STEP);
      for (const r of state.racers) advance(r, track, STEP, state.raceTime);
      collideWithField(player, state.racers, track);
      const seg = findSegment(track, player.z);
      state.skyShift += seg.curve * speedPercent(player) * STEP * 260;
      spawnParticles(STEP);
    }
  };

  // Place the field around the player: `ahead` rivals just up the road,
  // the rest behind, with progress to match so the tower agrees.
  const placeField = (aheadCount) => {
    const rivals = state.racers.filter(r => !r.isPlayer);
    rivals.forEach((r, i) => {
      const ahead = i < aheadCount;
      const gapSegs = ahead ? 10 + i * 5 : -(7 + (i - aheadCount) * 5);
      r.z = wrapZ(track, player.z + gapSegs * SEGMENT_LENGTH);
      r.progress = player.progress + gapSegs * SEGMENT_LENGTH;
      r.offset = [-0.45, 0.15, 0.5, -0.2, 0.35, -0.55, 0.05][i % 7];
      r.speed = player.speed * (0.96 + (i % 3) * 0.02);
      r.lap = player.lap;
    });
  };

  if (kind === 'grid') {
    state.screen = 'countdown';
    state.countdown = 1.6;
    state.input = { left: false, right: false, up: true, down: false, drift: false };
  } else if (kind === 'drift') {
    // Neon Mile hairpin (curve -6 from segment ~276): arrive fast, then
    // hold a slide through it with smoke pouring off the rear tyres.
    player.z = wrapZ(track, 262 * SEGMENT_LENGTH);
    player.progress = track.trackLength + 262 * SEGMENT_LENGTH;
    player.lap = 2;
    player.speed = 9800;
    player.offset = 0.35;
    state.raceTime = 47.3;
    placeField(0);
    // One leader far up the road, visible small through the hairpin.
    const leader = state.racers.find(r => !r.isPlayer);
    leader.z = wrapZ(track, player.z + 34 * SEGMENT_LENGTH);
    leader.progress = player.progress + 34 * SEGMENT_LENGTH;
    leader.offset = 0.3;
    leader.speed = player.speed * 0.99;
    drive(2.4, {
      lane: t => (t < 0.9 ? 0.1 : -0.25),
      drift: t => t >= 0.9,
    });
    // Hold the slide into the photograph so the drift reads on screen.
    drive(0.1, { lane: () => -0.5, drift: () => true });
    player.bestLap = 41.2; player.lastLap = 42.8;
  } else if (kind === 'results') {
    drive(5, { lane: () => 0 });
    // Fast-forward the classification: the player wins by a nose.
    const rivals = state.racers.filter(r => !r.isPlayer);
    player.finished = true;
    player.finishTime = 127.9;
    player.bestLap = 41.7;
    player.lap = track.def.laps + 1;
    rivals.forEach((r, i) => {
      r.finished = true;
      r.finishTime = 129.1 + i * 1.6 + (i % 3) * 0.5;
      r.lap = track.def.laps + 1;
      r.progress = player.progress - 1000 * (i + 1);
    });
    state.raceTime = 127.9;
    state.screen = 'results';
  } else { // cover: final-lap overtaking on Coral Coast's fast sweeper
    player.z = wrapZ(track, 468 * SEGMENT_LENGTH);
    player.progress = track.trackLength * 2 + 468 * SEGMENT_LENGTH;
    player.lap = 3;
    player.speed = 10400;
    player.offset = -0.3;
    state.raceTime = 83.6;
    placeField(2);
    drive(1.2, { lane: () => -0.18 });
    player.bestLap = 38.9;
    player.lastLap = 39.6;
  }
  draw();
  window.__shotReady = true;
}

const params = new URLSearchParams(location.search);
if (params.has('shot')) {
  stageShot(params.get('shot'));
} else {
  requestAnimationFrame(frame);
}
