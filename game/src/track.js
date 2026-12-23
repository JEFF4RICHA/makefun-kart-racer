// Cinder Bay circuit: a sunset coastal loop built from road sections.
// Each section adds segments with a curve and a hill profile; scenery and
// item-box rows are pinned to segment indexes once the loop is closed.

export const SEG_LEN = 200;          // world units per segment
export const ROAD_W = 2100;          // half-width of the asphalt
export const RUMBLE = 3;             // segments per rumble stripe

const sections = [
  // [segments, curve, hill]  curve: -6..6, hill: total rise over the section
  [26, 0, 0],      // start straight past the grandstand
  [18, 2, 600],    // gentle right climbing away from the bay
  [14, 0, 900],
  [20, -4, 0],     // lighthouse hairpin approach
  [16, -5, -700],
  [22, 0, -900],   // downhill run to the beach
  [18, 3, 0],      // palm sweeper
  [14, 5, 500],    // cliff esses
  [14, -5, 500],
  [20, 0, 0],      // boardwalk straight
  [18, 4, -600],
  [16, 0, -400],
  [20, -3, 0],     // final corner onto the home straight
  [18, 0, 0],
];

function easeIn(a, b, t) { return a + (b - a) * t * t; }
function easeInOut(a, b, t) { return a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5); }

export function buildTrack() {
  const segments = [];
  let y = 0;
  const addSegment = (curve, y1, y2) => {
    const n = segments.length;
    segments.push({
      index: n,
      curve,
      p1: { world: { y: y1, z: n * SEG_LEN }, camera: {}, screen: {} },
      p2: { world: { y: y2, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },
      sprites: [],
      karts: [],
      boxes: [],
      color: Math.floor(n / RUMBLE) % 2,
      fog: 0,
      clip: 0,
      looped: false,
    });
  };
  for (const [count, curve, hill] of sections) {
    const startY = y;
    const endY = y + hill;
    const enter = Math.floor(count * 0.35);
    const leave = Math.floor(count * 0.35);
    const hold = count - enter - leave;
    for (let n = 0; n < enter; n++)
      addSegment(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / count), easeInOut(startY, endY, (n + 1) / count));
    for (let n = 0; n < hold; n++)
      addSegment(curve, easeInOut(startY, endY, (enter + n) / count), easeInOut(startY, endY, (enter + n + 1) / count));
    for (let n = 0; n < leave; n++)
      addSegment(easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / count), easeInOut(startY, endY, (enter + hold + n + 1) / count));
    y = endY;
  }
  // close the loop back to the start height
  const total = segments.length;
  const drift = segments[total - 1].p2.world.y;
  for (let n = 0; n < total; n++) {
    const t = n / total;
    segments[n].p1.world.y -= drift * t;
    segments[n].p2.world.y -= drift * ((n + 1) / total);
  }
  decorate(segments);
  return { segments, length: total * SEG_LEN, count: total };
}

// Deterministic pseudo-random so every load grows the same bay.
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function decorate(segments) {
  const rand = rng(20261223);
  const total = segments.length;
  const put = (i, type, offset, scale = 1) =>
    segments[((i % total) + total) % total].sprites.push({ type, offset, scale });
  for (let i = 0; i < total; i++) {
    const seg = segments[i];
    if (i % 4 === 0) put(i, 'palm', -2.6 - rand() * 2.5, 0.9 + rand() * 0.5);
    if (i % 5 === 2) put(i, 'palm', 2.7 + rand() * 2.5, 0.9 + rand() * 0.5);
    if (i % 17 === 8) put(i, 'board', i % 34 === 8 ? -3.4 : 3.4, 1);
    if (i % 23 === 11) put(i, 'rock', (rand() > 0.5 ? 1 : -1) * (3.6 + rand() * 3), 0.7 + rand() * 0.7);
    if (i % 29 === 14) put(i, 'umbrella', 3.2 + rand() * 2, 1);
    if (i % 7 === 3) put(i, 'lamp', -1.45, 1);
    if (i % 7 === 6) put(i, 'lamp', 1.45, 1);
    // item box rows: five boxes across the road
    if (i % 36 === 20) for (const off of [-0.72, -0.36, 0, 0.36, 0.72]) seg.boxes.push({ offset: off, taken: 0 });
  }
  // start/finish furniture
  put(16, 'gantry', 0, 1);
  put(12, 'stand', -4.4, 1);
  put(19, 'stand', -4.4, 1);
  put(26, 'stand', 4.4, 1);
  put(58, 'lighthouse', -5.2, 1);
  put(120, 'arch', 0, 1);
  put(190, 'arch', 0, 1);
  segments[3].startLine = true;
}

// Minimap outline: integrate heading from curve so the loop shape is honest.
export function minimapPoints(segments) {
  const pts = [];
  let x = 0, z = 0, heading = 0;
  const totalCurve = segments.reduce((a, s) => a + s.curve, 0);
  const turn = (Math.PI * 2) / Math.max(1, Math.abs(totalCurve)) * Math.sign(totalCurve || 1);
  for (const seg of segments) {
    heading += seg.curve * turn;
    x += Math.sin(heading) * 10;
    z += Math.cos(heading) * 10;
    pts.push([x, z]);
  }
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const [px, pz] of pts) {
    minX = Math.min(minX, px); maxX = Math.max(maxX, px);
    minZ = Math.min(minZ, pz); maxZ = Math.max(maxZ, pz);
  }
  const scale = 150 / Math.max(maxX - minX, maxZ - minZ);
  return pts.map(([px, pz]) => [(px - (minX + maxX) / 2) * scale, (pz - (minZ + maxZ) / 2) * scale]);
}
