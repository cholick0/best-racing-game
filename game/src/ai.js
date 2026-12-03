// ai.js — rival drivers. Each one reads the road ahead, brakes for the
// curve it can see, picks a lane, avoids the car in front, and is gently
// rubber-banded toward the player so the field stays a race, not a parade.

import { MAX_SPEED, SEGMENT_LENGTH, clamp, curveSpeedFactor } from './track.js';

const RUBBER_BAND = 0.055;   // pace swing per 1000 units of gap, capped
const RUBBER_CAP = 0.09;

// Target pace for one rival this frame.
export function aiTargetSpeed(racer, track, player) {
  const roadAhead = curveSpeedFactor(track, racer.z, 16);
  const brave = 0.72 + racer.nerve * 0.28;
  let target = MAX_SPEED * racer.skill * (roadAhead * brave + (1 - brave) * 0.55);
  // Rubber-band: trailing rivals find a little more, leaders ease off.
  const gap = (player.progress - racer.progress) / 1000;
  target *= 1 + clamp(gap * RUBBER_BAND, -RUBBER_CAP, RUBBER_CAP);
  if (racer.finished) target *= 0.55;
  return target;
}

// Lane choice: drift toward a personal line, but step aside for traffic.
export function aiLaneTarget(racer, racers, track, dt) {
  racer.wobble += dt * (0.4 + racer.nerve * 0.3);
  let lane = racer.laneBias + Math.sin(racer.wobble) * 0.22;
  const mySeg = Math.floor(racer.z / SEGMENT_LENGTH);
  for (const other of racers) {
    if (other === racer) continue;
    const oSeg = Math.floor(other.z / SEGMENT_LENGTH);
    let gap = oSeg - mySeg;
    if (gap < -track.segments.length / 2) gap += track.segments.length;
    if (gap > 0 && gap <= 4 && Math.abs(other.offset - racer.offset) < 0.55) {
      lane = other.offset + (racer.offset <= other.offset ? -0.62 : 0.62);
    }
  }
  return clamp(lane, -0.82, 0.82);
}

export function updateAI(racer, racers, track, player, dt) {
  const target = aiTargetSpeed(racer, track, player);
  const accelRate = target > racer.speed ? 0.30 : 0.85; // brakes bite faster
  racer.speed += (target - racer.speed) * Math.min(1, dt * accelRate * 3.2);
  racer.speed = clamp(racer.speed, 0, MAX_SPEED * 1.02);

  racer.laneTarget = aiLaneTarget(racer, racers, track, dt);
  const laneStep = dt * (0.55 + racer.nerve * 0.5);
  const delta = clamp(racer.laneTarget - racer.offset, -laneStep, laneStep);
  racer.offset += delta;
  racer.steerVis += (clamp(delta * 6, -1, 1) - racer.steerVis) * Math.min(1, dt * 6);
  racer.drifting = Math.abs(delta) > laneStep * 0.92 && racer.speed > MAX_SPEED * 0.62;
  racer.offroad = Math.abs(racer.offset) > 1;
  if (racer.bumpTimer > 0) racer.bumpTimer -= dt;
}
