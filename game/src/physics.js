// physics.js — how a car moves: throttle, braking, steering, the pull of
// a curve, off-road drag, drifting and the little boost a clean drift earns.
// Everything is in world units per second; dt is the frame step.

import { MAX_SPEED, SEGMENT_LENGTH, clamp, findSegment, wrapZ } from './track.js';

const CENTRIFUGAL = 0.31;      // how hard a curve throws the car outward
const OFFROAD_LIMIT = 0.32;    // top speed fraction while off the tarmac
const OFFROAD_DECEL = 0.55;
const NATURAL_DECEL = 0.12;
const BRAKE_POWER = 1.5;

export function speedPercent(racer) {
  return clamp(racer.speed / MAX_SPEED, 0, 1.15);
}

export function kmh(racer) {
  return Math.round(speedPercent(racer) * (racer.car.topKmh || 270));
}

// Advance one racer along the track, folding lap crossings into progress.
export function advance(racer, track, dt, raceTime) {
  const before = racer.z;
  racer.z = wrapZ(track, racer.z + racer.speed * dt);
  racer.progress += racer.speed * dt;
  if (racer.z < before && racer.speed > 0) {
    // Crossed the start/finish line.
    const lapTime = raceTime - racer.lapStart;
    racer.lapStart = raceTime;
    if (racer.lap >= 1 && lapTime > 3) {
      racer.lastLap = lapTime;
      racer.lapTimes.push(lapTime);
      if (!racer.bestLap || lapTime < racer.bestLap) racer.bestLap = lapTime;
    }
    racer.lap += 1;
    if (racer.lap > track.def.laps && !racer.finished) {
      racer.finished = true;
      racer.finishTime = raceTime;
    }
  }
}

// Player driving model. `input` is {left, right, up, down, drift}.
export function updatePlayer(racer, track, input, dt) {
  const car = racer.car;
  const seg = findSegment(track, racer.z + 0); // segment under the nose
  const speedPct = speedPercent(racer);
  const topSpeed = MAX_SPEED * car.topSpeed * (racer.boostTimer > 0 ? 1.09 : 1);
  const steerPower = dt * (1.5 + speedPct * 1.1) * (0.65 + car.grip * 0.5);

  const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  racer.steerVis += (steer - racer.steerVis) * Math.min(1, dt * 10);

  // Drift: handbrake + steering at speed breaks the rear loose. The car
  // slides wider, keeps most of its pace, and charges a boost.
  const wantDrift = input.drift && steer !== 0 && speedPct > 0.32;
  if (wantDrift && !racer.drifting) racer.driftCharge = 0;
  racer.drifting = wantDrift;
  if (racer.drifting) {
    racer.offset += steer * steerPower * (1.35 + car.drift * 0.5);
    racer.driftCharge = Math.min(1, racer.driftCharge + dt * 0.55);
    racer.speed -= MAX_SPEED * 0.05 * dt * (1.2 - car.drift);
  } else {
    if (racer.driftCharge > 0.45) racer.boostTimer = 0.7 + racer.driftCharge * 0.6;
    racer.driftCharge = 0;
    racer.offset += steer * steerPower;
  }
  if (racer.boostTimer > 0) racer.boostTimer -= dt;

  // The curve throws the car toward the outside; grip fights it.
  racer.offset -= steerPower * speedPct * seg.curve * CENTRIFUGAL * (1.25 - car.grip * 0.45);
  racer.offset = clamp(racer.offset, -2.6, 2.6);

  racer.offroad = Math.abs(racer.offset) > 1;
  if (input.up) {
    const accel = MAX_SPEED * car.accel * 0.37 * (racer.wheelSpin > 0 ? 0.45 : 1);
    racer.speed += accel * dt * (1 - speedPct * 0.55);
  } else if (input.down) {
    racer.speed -= MAX_SPEED * BRAKE_POWER * 0.32 * dt;
  } else {
    racer.speed -= MAX_SPEED * NATURAL_DECEL * 0.32 * dt;
  }
  if (racer.offroad && racer.speed > MAX_SPEED * OFFROAD_LIMIT) {
    racer.speed -= MAX_SPEED * OFFROAD_DECEL * 0.32 * dt;
  }
  if (racer.wheelSpin > 0) racer.wheelSpin -= dt;
  racer.speed = clamp(racer.speed, 0, topSpeed);
  if (racer.bumpTimer > 0) racer.bumpTimer -= dt;
}

// Car-to-car contact: overlapping rivals trade paint and pace. Returns
// true when the player was involved, so the caller can spark and shake.
export function collideWithField(player, racers, track) {
  let hit = false;
  const pSeg = Math.floor(player.z / SEGMENT_LENGTH);
  for (const other of racers) {
    if (other === player) continue;
    const oSeg = Math.floor(other.z / SEGMENT_LENGTH);
    const segGap = Math.min(Math.abs(pSeg - oSeg), track.segments.length - Math.abs(pSeg - oSeg));
    if (segGap <= 1 && Math.abs(player.offset - other.offset) < 0.52 && player.speed > other.speed * 0.6) {
      const closing = player.speed - other.speed;
      if (closing > 500) {
        player.speed = other.speed * 0.9;
        player.bumpTimer = 0.35;
        player.offset += (player.offset < other.offset ? -0.16 : 0.16);
        other.speed = Math.min(MAX_SPEED, other.speed + closing * 0.12);
        hit = true;
      }
    }
  }
  return hit;
}

// Race order: finished cars by time, then everyone else by progress.
export function raceOrder(racers) {
  return [...racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
}

export function playerPosition(racers, player) {
  return raceOrder(racers).indexOf(player) + 1;
}
