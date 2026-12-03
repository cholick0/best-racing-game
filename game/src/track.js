// track.js — circuit definitions and the segment builder.
// A track is a loop of fixed-length road segments. Each segment carries a
// curve (how hard the road bends) and a world height, so straights, sweepers,
// hairpins and crests are all just data. The same segment list drives the
// renderer, the AI speed targets, lap timing and the minimap outline.

export const SEGMENT_LENGTH = 200;      // world units per segment
export const RUMBLE_LENGTH = 3;         // segments per rumble-strip band
export const ROAD_WIDTH = 2100;         // half-width of the road in world units
export const LANES = 3;
export const DRAW_DISTANCE = 170;       // segments drawn ahead of the camera
export const CAMERA_HEIGHT = 1050;
export const CAMERA_DEPTH = 0.84;
export const PLAYER_Z = CAMERA_HEIGHT * CAMERA_DEPTH;
export const FOG_DENSITY = 4.2;
export const MAX_SPEED = SEGMENT_LENGTH * 60; // world units per second at full tilt

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const easeInOut = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);
const easeIn = (a, b, t) => a + (b - a) * t * t;

// One circuit: name, mood, palette and the road recipe (enter/hold/leave
// segment counts, curve strength, height change) that shapes the lap.
export const TRACKS = [
  {
    id: 'coral-coast',
    name: 'Coral Coast',
    blurb: 'Sunset sweepers, one brave hairpin.',
    laps: 3,
    sky: ['#2b1b4d', '#7a2d63', '#e8604c', '#ffb36b'],
    sun: '#ffd98a',
    far: '#5b2a5e',
    near: '#3d1d4e',
    groundA: '#8a5a44',
    groundB: '#7c4f3c',
    roadA: '#4a4a58',
    roadB: '#43434f',
    rumbleA: '#f2f0e6',
    rumbleB: '#d8443c',
    lane: '#f6e7c8',
    fog: '#e88a5f',
    decor: 'palm',
    // Map shape: start at the bottom, hairpin notch top-right.
    mapShape: [[0.50, 0.92], [0.78, 0.85], [0.90, 0.62], [0.84, 0.38], [0.62, 0.30], [0.55, 0.12], [0.38, 0.06], [0.20, 0.16], [0.12, 0.38], [0.22, 0.55], [0.14, 0.72], [0.28, 0.88]],
    recipe: [
      [30, 30, 30, 0, 0], [40, 40, 40, 2, 6], [30, 30, 30, -3, -4],
      [50, 50, 50, 1, 10], [25, 25, 25, 5, 0], [40, 40, 40, 0, -8],
      [35, 35, 35, -2, 4], [20, 30, 20, 6, 2], [45, 45, 45, -1, -6],
      [30, 30, 30, 3, 8], [25, 25, 25, -5, 0], [40, 40, 40, 0, 0],
    ],
  },
  {
    id: 'dust-devil',
    name: 'Dust Devil Canyon',
    blurb: 'Crest, brake, turn. Repeat until brave.',
    laps: 3,
    sky: ['#7ec8e3', '#a8dcf0', '#f7e3ae', '#ffd98a'],
    sun: '#fff3c4',
    far: '#b06a3b',
    near: '#8a4f2a',
    groundA: '#d9a05b',
    groundB: '#cd934f',
    roadA: '#5c5148',
    roadB: '#544a41',
    rumbleA: '#f2f0e6',
    rumbleB: '#c94f30',
    lane: '#ffe9b0',
    fog: '#f0c98a',
    decor: 'cactus',
    // Map shape: angular canyon loop with a kinked west side.
    mapShape: [[0.50, 0.90], [0.85, 0.80], [0.92, 0.45], [0.70, 0.35], [0.75, 0.12], [0.45, 0.08], [0.25, 0.25], [0.08, 0.20], [0.10, 0.55], [0.30, 0.62], [0.25, 0.82]],
    recipe: [
      [25, 25, 25, 0, 8], [30, 30, 30, -4, 14], [20, 20, 20, 4, -18],
      [35, 35, 35, 2, 6], [18, 28, 18, -6, 0], [40, 40, 40, 0, 12],
      [28, 28, 28, 5, -10], [22, 22, 22, -3, 16], [45, 45, 45, 1, -14],
      [20, 30, 20, 6, 4], [30, 30, 30, -2, -6], [35, 35, 35, 0, 0],
    ],
  },
  {
    id: 'neon-mile',
    name: 'Neon Mile',
    blurb: 'Midnight S-curves under the signs.',
    laps: 3,
    sky: ['#05060f', '#101736', '#2a1b52', '#4d2a6e'],
    sun: '#e8ecff',
    far: '#141b38',
    near: '#0c1128',
    groundA: '#1d2340',
    groundB: '#191f38',
    roadA: '#33354d',
    roadB: '#2d2f45',
    rumbleA: '#37e0d8',
    rumbleB: '#e83e8c',
    lane: '#bfe9ff',
    fog: '#241a4a',
    decor: 'neon',
    // Map shape: tight city loop, S-wiggle down the east side.
    mapShape: [[0.50, 0.92], [0.82, 0.80], [0.90, 0.52], [0.68, 0.38], [0.72, 0.15], [0.45, 0.07], [0.18, 0.16], [0.10, 0.45], [0.30, 0.58], [0.22, 0.78]],
    recipe: [
      [22, 22, 22, 0, 0], [18, 24, 18, 5, 3], [18, 24, 18, -5, -3],
      [30, 30, 30, 2, 6], [16, 26, 16, -6, 0], [16, 26, 16, 6, 0],
      [35, 35, 35, 0, -5], [20, 28, 20, 4, 4], [20, 28, 20, -4, -4],
      [28, 28, 28, 3, 2], [18, 24, 18, -6, 0], [30, 30, 30, 0, 0],
    ],
  },
];

function lastY(segments) {
  return segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y;
}

function addSegment(segments, curve, y) {
  const n = segments.length;
  segments.push({
    index: n,
    curve,
    sprites: [],
    cars: [],
    p1: { world: { x: 0, y: lastY(segments), z: n * SEGMENT_LENGTH }, camera: {}, screen: {} },
    p2: { world: { x: 0, y, z: (n + 1) * SEGMENT_LENGTH }, camera: {}, screen: {} },
    fog: 0,
    clip: 0,
    looped: false,
    band: Math.floor(n / RUMBLE_LENGTH) % 2,
  });
}

function addRoad(segments, enter, hold, leave, curve, y) {
  const startY = lastY(segments);
  const endY = startY + y * SEGMENT_LENGTH;
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n++) addSegment(segments, easeInOut(0, curve, n / enter), easeInOut(startY, endY, n / total));
  for (let n = 0; n < hold; n++) addSegment(segments, curve, easeInOut(startY, endY, (enter + n) / total));
  for (let n = 0; n < leave; n++) addSegment(segments, easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
}

// Roadside dressing: billboards, palms, cacti or neon signs at fixed offsets.
function addDecor(segments, decorKind) {
  const kinds = {
    palm: ['palm', 'palm', 'sign', 'rock', 'palm', 'lamp'],
    cactus: ['cactus', 'rock', 'cactus', 'sign', 'bones', 'cactus'],
    neon: ['neon-sign', 'lamp', 'neon-sign', 'tower', 'lamp', 'neon-sign'],
  }[decorKind];
  for (let n = 8; n < segments.length; n += 3) {
    const seg = segments[n];
    const kind = kinds[(n / 3) % kinds.length | 0];
    const side = (n % 2 === 0) ? -1 : 1;
    seg.sprites.push({ kind, offset: side * (2.1 + ((n * 37) % 10) / 14), seed: n * 2654435761 % 997 });
    if (n % 9 === 0) seg.sprites.push({ kind: kinds[(n / 3 + 2) % kinds.length | 0], offset: -side * 2.6, seed: n * 40503 % 991 });
  }
  // Start gantry legs flank the finish line.
  segments[2].sprites.push({ kind: 'gantry', offset: 0, seed: 7 });
}

// Minimap outline: each circuit has a hand-drawn map shape (control
// points in the track definition). A closed Catmull-Rom spline through
// them, sampled once per segment, gives a circuit you can recognise at
// a glance and a dot position for every car.
function buildOutline(def, segments) {
  const ctrl = def.mapShape;
  const m = ctrl.length;
  const catmull = (p0, p1, p2, p3, t) => {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  };
  const points = segments.map(seg => {
    const f = (seg.index / segments.length) * m;
    const i = Math.floor(f) % m;
    const t = f - Math.floor(f);
    const p0 = ctrl[(i - 1 + m) % m], p1 = ctrl[i], p2 = ctrl[(i + 1) % m], p3 = ctrl[(i + 2) % m];
    return {
      u: catmull(p0[0], p1[0], p2[0], p3[0], t),
      v: catmull(p0[1], p1[1], p2[1], p3[1], t),
      index: seg.index,
    };
  });
  return { points, aspect: 1.4 };
}

// Build a playable circuit from its recipe: segments, length, outline.
export function buildTrack(def) {
  const segments = [];
  for (const [enter, hold, leave, curve, y] of def.recipe) addRoad(segments, enter, hold, leave, curve, y);
  addDecor(segments, def.decor);
  // Paint the start/finish band so the line reads at speed.
  for (let n = 0; n < 3; n++) segments[n].startLine = true;
  const trackLength = segments.length * SEGMENT_LENGTH;
  return { def, segments, trackLength, outline: buildOutline(def, segments) };
}

export function findSegment(track, z) {
  const n = track.segments.length;
  const idx = Math.floor(z / SEGMENT_LENGTH) % n;
  return track.segments[idx < 0 ? idx + n : idx];
}

export function wrapZ(track, z) {
  const len = track.trackLength;
  return ((z % len) + len) % len;
}

// How fast a careful driver takes the road just ahead: 1 on a straight,
// easing down as the coming curve tightens. AI and hints both read this.
export function curveSpeedFactor(track, z, lookahead = 14) {
  let worst = 0;
  const base = Math.floor(z / SEGMENT_LENGTH);
  for (let i = 2; i < lookahead; i++) {
    const seg = track.segments[(base + i) % track.segments.length];
    worst = Math.max(worst, Math.abs(seg.curve));
  }
  return clamp(1 - worst * 0.055, 0.42, 1);
}

export { clamp, easeInOut, easeIn };
