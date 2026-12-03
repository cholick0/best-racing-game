// ai.js — rival drivers. Each one reads the road ahead, brakes for the
// curve it can see, picks a lane, avoids the car in front, and is gently
// rubber-banded toward the player so the field stays a race, not a parade.

import { MAX_SPEED, SEGMENT_LENGTH, clamp, curveSpeedFactor } from './track.js';

const RUBBER_BAND = 0.055;   // pace swing per 1000 units of gap, capped
const RUBBER_CAP = 0.12;

// Target pace for one rival this frame.
export function aiTargetSpeed(racer, track, player) {
  const roadAhead = curveSpeedFactor(track, racer.z, 22);
  const brave = 0.72 + racer.nerve * 0.28;
  // 0.90 leaves headroom for a player who brakes late and drifts well;
  // the rubber band below keeps the field honest either way. Tight
  // curves cost rivals a little extra (roadAhead^1.15).
  let target = MAX_SPEED * racer.skill * 0.90 * (Math.pow(roadAhead, 1.15) * brave + (1 - brave) * 0.55);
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
    if (gap > 0 && gap <= 5 && Math.abs(other.offset - racer.offset) < 0.55) {
      // Close enough and carrying more speed: commit to the pass on the
      // side with room, instead of merely stepping aside.
      const passing = racer.speed > other.speed * 1.02 && racer.nerve > 0.55;
      const room = passing ? 0.78 : 0.62;
      lane = other.offset + (racer.offset <= other.offset ? -room : room);
    }
  }
  return clamp(lane, -0.82, 0.82);
}

// Traffic is real for everyone: a rival tucked behind a slower car is
// capped near its pace until the lane change completes, just as the
// player's bumps cap theirs.
export function aiTrafficCap(racer, racers, track) {
  let cap = MAX_SPEED * 1.02;
  const mySeg = Math.floor(racer.z / SEGMENT_LENGTH);
  for (const other of racers) {
    if (other === racer) continue;
    const oSeg = Math.floor(other.z / SEGMENT_LENGTH);
    let gap = oSeg - mySeg;
    if (gap < -track.segments.length / 2) gap += track.segments.length;
    if (gap >= 0 && gap <= 2 && Math.abs(other.offset - racer.offset) < 0.5) {
      cap = Math.min(cap, other.speed * 0.97 + 120);
    }
  }
  return cap;
}

export function updateAI(racer, racers, track, player, dt) {
  const target = Math.min(aiTargetSpeed(racer, track, player), aiTrafficCap(racer, racers, track));
  // Acceleration matched to the player's car (about 0.4/s toward target),
  // braking much sharper — rivals must earn their pace like the player.
  const rate = target > racer.speed ? 0.42 : 1.5;
  racer.speed += (target - racer.speed) * Math.min(1, dt * rate);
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
