// cars.js — the garage: three player cars with real trade-offs, the rival
// roster, and the racer state every system shares. Silhouettes differ on
// purpose: a wedge, a dart and a buggy read apart even at a glance.

export const CARS = [
  {
    id: 'vandal',
    name: 'Vandal GT',
    blurb: 'Balanced wedge. Forgives, then bites.',
    shape: 'wedge',
    body: '#e23b3b',
    trim: '#ffd23e',
    glass: '#2b3a55',
    topSpeed: 0.94,     // fraction of MAX_SPEED
    accel: 0.62,
    grip: 0.72,
    drift: 0.7,
    topKmh: 268,
  },
  {
    id: 'kestrel',
    name: 'Kestrel R',
    blurb: 'Fastest dart. Loose tail, brave only.',
    shape: 'dart',
    body: '#19b8d8',
    trim: '#eafcff',
    glass: '#17324a',
    topSpeed: 1.0,
    accel: 0.55,
    grip: 0.55,
    drift: 0.95,
    topKmh: 292,
  },
  {
    id: 'badger',
    name: 'Badger 4x4',
    blurb: 'Grippy buggy. Launches like a rumour.',
    shape: 'buggy',
    body: '#f28c28',
    trim: '#2e2e38',
    glass: '#3a2c1c',
    topSpeed: 0.88,
    accel: 0.8,
    grip: 0.9,
    drift: 0.5,
    topKmh: 248,
  },
];

// Rivals: name, paint, silhouette and a personality (pace, nerve, lane habit).
export const RIVALS = [
  { name: 'MIRA', body: '#8e5bd6', trim: '#f2e6ff', shape: 'dart', skill: 0.965, nerve: 0.9, laneBias: -0.3 },
  { name: 'OTTO', body: '#3fae5a', trim: '#eaffea', shape: 'wedge', skill: 0.945, nerve: 0.75, laneBias: 0.25 },
  { name: 'JUNO', body: '#f2f0e6', trim: '#e23b3b', shape: 'wedge', skill: 0.93, nerve: 0.85, laneBias: 0.0 },
  { name: 'PIKE', body: '#37507e', trim: '#ffd23e', shape: 'buggy', skill: 0.915, nerve: 0.65, laneBias: 0.4 },
  { name: 'SABLE', body: '#23232e', trim: '#37e0d8', shape: 'dart', skill: 0.9, nerve: 0.8, laneBias: -0.45 },
  { name: 'ROOK', body: '#c94f30', trim: '#ffe9b0', shape: 'buggy', skill: 0.885, nerve: 0.6, laneBias: 0.15 },
  { name: 'VESK', body: '#d8b13a', trim: '#2e2e38', shape: 'wedge', skill: 0.87, nerve: 0.7, laneBias: -0.15 },
];

// Model names by silhouette, so rival cars read as cars in the results.
export const MODEL_BY_SHAPE = { wedge: 'Vandal GT', dart: 'Kestrel R', buggy: 'Badger 4x4' };

let racerSerial = 0;

// Fresh racer state for one grid slot. `progress` is total race distance
// (laps folded in), which is what positions and rubber-banding compare.
export function makeRacer(spec, isPlayer, gridSlot) {
  return {
    serial: racerSerial++,
    name: isPlayer ? 'YOU' : (spec.name || 'RIVAL'),
    car: spec,
    isPlayer,
    gridSlot,
    z: 0,                 // position within the lap, world units
    offset: 0,            // lateral position, -1..1 across the road
    speed: 0,
    lap: 1,
    progress: 0,
    finished: false,
    finishTime: 0,
    lapStart: 0,
    lastLap: 0,
    bestLap: 0,
    lapTimes: [],
    // AI temperament, jittered per race so fields shuffle.
    skill: spec.skill ?? 1,
    nerve: spec.nerve ?? 0.8,
    laneBias: spec.laneBias ?? 0,
    laneTarget: 0,
    wobble: Math.random() * Math.PI * 2,
    // Feel state.
    steerVis: 0,
    drifting: false,
    driftCharge: 0,
    boostTimer: 0,
    bumpTimer: 0,
    offroad: false,
    wheelSpin: 0,
  };
}

// Grid: two columns behind the line, player starts 4th so the race has
// somewhere to go. Slots stagger back from the start segment.
export function gridPosition(slot) {
  const row = Math.floor(slot / 2);
  const col = slot % 2 === 0 ? -0.42 : 0.42;
  return { back: 3 + row * 2, offset: col };
}

export const FIELD_SIZE = 8; // player + seven rivals
