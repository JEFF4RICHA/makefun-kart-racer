// Cinder Bay Kart Cup — a sunset kart racer in one canvas.
// Pseudo-3D road, 8 karts on a grid, item boxes, drifting, 3 laps,
// and a finish line you can cross first. Keyboard + mouse, fully offline.

import { buildTrack, minimapPoints, SEG_LEN, ROAD_W } from './track.js';
import { RACERS, drawKart, drawScenery, drawGantry, drawItemBox, shade } from './karts.js';

const W = 1280, H = 720;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const CAM_H = 1080;
const CAM_DEPTH = 0.86;
const PLAYER_Z = CAM_H * CAM_DEPTH;
const DRAW_DIST = 115;
const MAX_SPEED = 5400;
const ACCEL = 2600, BRAKE = 5200, DECEL = 900, OFFROAD_LIMIT = 1900;
const TOTAL_LAPS = 3;
const START_SEG = 3;

const track = buildTrack();
const segments = track.segments;
const miniPts = minimapPoints(segments);

const ITEMS = [
  { id: 'pepper', name: 'TURBO PEPPER', short: 'PEPPER', icon: '🌶', color: '#e63b2e' },
  { id: 'soap', name: 'SOAP SLICK', short: 'SOAP', icon: '🫧', color: '#2e9be6' },
  { id: 'firework', name: 'SEEKER FIREWORK', short: 'FIREWORK', icon: '🎆', color: '#9b3de6' },
  { id: 'shield', name: 'BUBBLE SHIELD', short: 'SHIELD', icon: '🛡', color: '#2eb872' },
];

let state = 'grid';           // grid | countdown | race | finish
let stateT = 0;
let raceTime = 0, lapStart = 0, bestLap = null, lastLap = null;
let position = 0;             // player z along track
let playerX = 0.42;
let speed = 0;
let lap = 1;
let skyOffset = 0, hillOffset = 0;
let banner = '', bannerT = 0;
let shake = 0;
let confetti = [];
let slicks = [];              // {z, x}
let fireworks = [];           // {z, x, target}
let particles = [];
let finishedAt = null;
let finalRank = null;
let finalRows = null;

const player = {
  racer: RACERS[0], item: null, boostT: 0, shieldT: 0, spinT: 0,
  drift: 0, driftDir: 0, steerVis: 0, distance: 0, graceT: 0,
};

const rivals = RACERS.slice(1).map((racer, i) => ({
  racer,
  z: 0, x: 0, speed: 0,
  baseSpeed: MAX_SPEED * (0.86 + i * 0.016),
  wobble: Math.random() * Math.PI * 2,
  lap: 1, distance: 0, spinT: 0, boostT: 0, itemT: 4 + Math.random() * 8,
  finished: false,
}));

function segAt(z) {
  return segments[Math.floor(z / SEG_LEN) % segments.length];
}
function wrapZ(z) {
  return ((z % track.length) + track.length) % track.length;
}

function placeGrid() {
  // two columns, four rows; player takes the last slot, pole sitter ahead
  const order = [...rivals].reverse();
  order.forEach((r, i) => {
    const row = Math.floor(i / 2), col = i % 2;
    r.z = wrapZ((START_SEG + 6 + (3 - row) * 3) * SEG_LEN);
    r.x = col === 0 ? -0.42 : 0.42;
    r.speed = 0; r.lap = 1; r.distance = r.z - START_SEG * SEG_LEN;
    r.spinT = 0; r.boostT = 0; r.finished = false; r.itemT = 5 + Math.random() * 8;
  });
  position = START_SEG * SEG_LEN;
  playerX = 0.42;
  speed = 0; lap = 1; raceTime = 0; lapStart = 0;
  bestLap = null; lastLap = null;
  player.item = null; player.boostT = 0; player.shieldT = 0; player.spinT = 0;
  player.distance = 0;
  slicks = []; fireworks = []; particles = []; confetti = [];
  finishedAt = null; finalRank = null;
  for (const seg of segments) for (const b of seg.boxes) b.taken = 0;
}

function rankOf() {
  const all = [{ d: player.distance, me: true },
               ...rivals.map(r => ({ d: r.distance, me: false }))];
  all.sort((a, b) => b.d - a.d);
  return all.findIndex(a => a.me) + 1;
}
function ordinal(n) { return n + (['th', 'st', 'nd', 'rd'][n] || 'th'); }

function say(text, secs = 2.2) { banner = text; bannerT = secs; }

// ---- input ---------------------------------------------------------------
const keys = {};
let mouseSteer = null;
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'Enter' && (state === 'grid' || state === 'finish')) startCountdown();
  if (e.code === 'Space' && state === 'race') useItem();
  initAudio();
});
addEventListener('keyup', e => { keys[e.code] = false; });
canvas.addEventListener('mousemove', e => {
  const r = canvas.getBoundingClientRect();
  mouseSteer = ((e.clientX - r.left) / r.width) * 2 - 1;
});
canvas.addEventListener('mousedown', () => {
  initAudio();
  if (state === 'grid' || state === 'finish') startCountdown();
  else if (state === 'race') useItem();
});

// ---- tiny synth ----------------------------------------------------------
let audio = null;
function initAudio() {
  if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { /* silent */ } }
  if (audio && audio.state === 'suspended') audio.resume();
}
function beep(freq, dur = 0.15, type = 'square', gain = 0.05) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(gain, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
  o.connect(g).connect(audio.destination);
  o.start(); o.stop(audio.currentTime + dur);
}

function startCountdown() {
  placeGrid();
  state = 'countdown'; stateT = 0;
}

// ---- items ---------------------------------------------------------------
function grantItem() {
  const rank = rankOf();
  // trailing racers draw stronger items, leaders draw defence
  const pool = rank >= 5 ? [0, 0, 2, 2, 3] : rank >= 3 ? [0, 1, 2, 3] : [1, 3, 0];
  player.item = ITEMS[pool[Math.floor(Math.random() * pool.length)]];
  say(player.item.name + '!', 1.4);
  beep(880, 0.12, 'triangle', 0.07); setTimeout(() => beep(1320, 0.16, 'triangle', 0.07), 90);
}

function useItem() {
  if (!player.item || player.spinT > 0) return;
  const item = player.item; player.item = null;
  if (item.id === 'pepper') {
    player.boostT = 2.4; say('TURBO PEPPER!', 1.2); beep(300, 0.4, 'sawtooth', 0.04);
  } else if (item.id === 'soap') {
    slicks.push({ z: wrapZ(position - SEG_LEN * 1.5), x: playerX });
    say('SOAP SLICK DROPPED', 1.2);
  } else if (item.id === 'shield') {
    player.shieldT = 9; say('BUBBLE SHIELD UP', 1.2); beep(660, 0.25, 'sine', 0.06);
  } else if (item.id === 'firework') {
    const ahead = rivals.filter(r => r.distance > player.distance)
      .sort((a, b) => a.distance - b.distance)[0];
    fireworks.push({ z: wrapZ(position + SEG_LEN), x: playerX, target: ahead || null, dist: player.distance });
    say('SEEKER FIREWORK AWAY!', 1.2); beep(1200, 0.3, 'sawtooth', 0.03);
  }
}

function spinKart(k, isPlayer) {
  if (isPlayer && player.shieldT > 0) {
    player.shieldT = 0; player.graceT = 2;
    say('SHIELD POPPED!', 1.4); beep(500, 0.2, 'triangle', 0.06);
    return;
  }
  k.spinT = 1.7;
  if (isPlayer) { say('SPUN OUT!', 1.4); shake = 0.5; beep(200, 0.4, 'square', 0.06); }
}

// ---- simulation ----------------------------------------------------------
function update(dt) {
  stateT += dt;
  if (bannerT > 0) bannerT -= dt;
  if (shake > 0) shake -= dt;
  updateParticles(dt);

  if (state === 'countdown') {
    const step = Math.floor(stateT / 0.85);
    if (step !== update.lastStep) {
      update.lastStep = step;
      if (step < 3) beep(440, 0.18);
      if (step === 3) { beep(880, 0.45); say('GO!', 1.1); state = 'race'; stateT = 0; }
    }
    return;
  }
  if (state !== 'race' && state !== 'finish') return;

  raceTime += dt;
  const seg = segAt(position + PLAYER_Z);
  const speedPct = speed / MAX_SPEED;
  const maxNow = MAX_SPEED * (player.boostT > 0 ? 1.42 : 1);

  // steering
  let steer = 0;
  if (keys.ArrowLeft || keys.KeyA) steer -= 1;
  if (keys.ArrowRight || keys.KeyD) steer += 1;
  if (steer === 0 && mouseSteer !== null && Math.abs(mouseSteer) > 0.25 && speed > 100)
    steer = Math.sign(mouseSteer) * Math.min(1, Math.abs(mouseSteer));
  player.steerVis += (steer - player.steerVis) * Math.min(1, dt * 10);

  const drifting = (keys.ShiftLeft || keys.ShiftRight) && steer !== 0 && speedPct > 0.5 && player.spinT <= 0;
  if (drifting) {
    if (player.driftDir === 0) player.driftDir = steer;
    player.drift = Math.min(1.6, player.drift + dt);
    spawnSparks();
  } else {
    if (player.drift > 0.55) { player.boostT = Math.max(player.boostT, 0.7 + player.drift * 0.5); say('DRIFT BOOST!', 1); }
    player.drift = 0; player.driftDir = 0;
  }
  const steerPower = drifting ? 3.1 : 2.15;
  if (player.spinT <= 0) playerX += steer * steerPower * speedPct * dt;
  playerX -= seg.curve * speedPct * dt * 0.30;   // centrifugal push
  playerX = Math.max(-2.3, Math.min(2.3, playerX));

  // throttle
  if (player.graceT > 0) player.graceT -= dt;
  if (player.spinT > 0) {
    player.spinT -= dt;
    if (player.spinT <= 0) player.graceT = 1.6;  // roll clear of the slick
    speed = Math.max(0, speed - BRAKE * 0.7 * dt);
  } else if (keys.ArrowUp || keys.KeyW || state === 'finish') {
    speed = Math.min(maxNow, speed + ACCEL * (player.boostT > 0 ? 1.8 : 1) * dt);
  } else if (keys.ArrowDown || keys.KeyS) {
    speed = Math.max(0, speed - BRAKE * dt);
  } else {
    speed = Math.max(0, speed - DECEL * dt);
  }
  if (Math.abs(playerX) > 1 && player.boostT <= 0 && speed > OFFROAD_LIMIT)
    speed = Math.max(OFFROAD_LIMIT, speed - 3400 * dt);
  if (player.boostT > 0) player.boostT -= dt;
  if (player.shieldT > 0) player.shieldT -= dt;
  if (Math.abs(playerX) > 1 && speed > 600) shake = Math.max(shake, 0.12);

  // advance + lap counting
  const oldPos = position;
  position = wrapZ(position + speed * dt);
  player.distance += speed * dt;
  if (state === 'race' && oldPos > track.length - SEG_LEN * 4 && position < SEG_LEN * 4 && speed > 0) {
    if (lap >= TOTAL_LAPS) finishRace();
    else {
      lap++;
      lastLap = raceTime - lapStart; lapStart = raceTime;
      if (!bestLap || lastLap < bestLap) bestLap = lastLap;
      say(lap === TOTAL_LAPS ? 'FINAL LAP!' : `LAP ${lap}`, 1.8);
      beep(990, 0.2, 'triangle', 0.06);
    }
  }

  updateRivals(dt);
  updatePickups(dt);
  updateHazards(dt);
  collideRivals();
}

function updateRivals(dt) {
  for (const r of rivals) {
    const seg = segAt(r.z);
    // rubber band: keep the pack honest but catchable
    const gap = r.distance - player.distance;
    let target = r.baseSpeed * (gap > 9000 ? 0.94 : gap < -9000 ? 1.05 : 1);
    target *= 1 - Math.min(0.34, Math.abs(seg.curve) * 0.055);
    if (r.boostT > 0) { target *= 1.35; r.boostT -= dt; }
    if (r.spinT > 0) { r.spinT -= dt; target = 500; }
    r.speed += Math.max(-4200 * dt, Math.min(2400 * dt, target - r.speed));
    // racing line: lean into the curve, wander a little
    r.wobble += dt * 0.7;
    const lineX = Math.max(-0.75, Math.min(0.75, -seg.curve * 0.13 + Math.sin(r.wobble) * 0.22));
    r.x += (lineX - r.x) * Math.min(1, dt * 1.6);
    const oldZ = r.z;
    r.z = wrapZ(r.z + r.speed * dt);
    r.distance += r.speed * dt;
    if (oldZ > track.length - SEG_LEN * 4 && r.z < SEG_LEN * 4) {
      r.lap++;
      if (r.lap > TOTAL_LAPS) r.finished = true;
    }
    r.itemT -= dt;
    if (r.itemT <= 0) {
      r.itemT = 6 + Math.random() * 9;
      if (Math.random() < 0.45) r.boostT = 1.6;
      else if (Math.random() < 0.4) slicks.push({ z: wrapZ(r.z - SEG_LEN * 1.5), x: r.x });
    }
  }
}

function updatePickups(dt) {
  const seg = segAt(position + PLAYER_Z * 0.4);
  for (const b of seg.boxes) {
    if (b.taken > 0) { b.taken -= dt; continue; }
    if (!player.item && Math.abs(playerX - b.offset) < 0.24 && speed > 300) {
      b.taken = 6;
      grantItem();
    }
  }
  for (const s of segments) for (const b of s.boxes) if (b.taken > 0) b.taken -= dt * 0.2;
}

function updateHazards(dt) {
  // soap slicks
  for (const s of slicks) {
    if (Math.abs(wrapDelta(s.z, position)) < SEG_LEN * 0.8 && Math.abs(playerX - s.x) < 0.3 && player.spinT <= 0 && player.graceT <= 0)
      spinKart(player, true);
    for (const r of rivals)
      if (Math.abs(wrapDelta(s.z, r.z)) < SEG_LEN * 0.8 && Math.abs(r.x - s.x) < 0.3 && r.spinT <= 0)
        spinKart(r, false);
  }
  // seeker fireworks
  for (const f of fireworks) {
    f.z = wrapZ(f.z + MAX_SPEED * 1.55 * dt);
    f.dist += MAX_SPEED * 1.55 * dt;
    if (f.target) f.x += (f.target.x - f.x) * Math.min(1, dt * 5);
    if (Math.random() < 0.8) particles.push(spark(f));
    if (f.target && f.dist >= f.target.distance - 200) {
      spinKart(f.target, false);
      burst(f);
      say(`${f.target.racer.name} GOT POPPED!`, 1.5);
      f.dead = true;
    }
    if (f.dist > player.distance + 30000) f.dead = true;
  }
  fireworks = fireworks.filter(f => !f.dead);
}

function wrapDelta(a, b) {
  let d = a - b;
  if (d > track.length / 2) d -= track.length;
  if (d < -track.length / 2) d += track.length;
  return d;
}

function collideRivals() {
  for (const r of rivals) {
    const dz = wrapDelta(r.z, position);
    if (Math.abs(dz) < SEG_LEN * 0.9 && Math.abs(r.x - playerX) < 0.34) {
      if (speed > r.speed) { speed = r.speed * 0.92; shake = Math.max(shake, 0.25); beep(160, 0.15, 'square', 0.05); }
      playerX += (playerX < r.x ? -1 : 1) * 0.012;
    }
  }
}

function finishRace() {
  state = 'finish'; stateT = 0;
  finishedAt = raceTime;
  finalRank = rankOf();
  finalRows = [
    { name: 'YOU', body: player.racer.body, d: player.distance, me: true },
    ...rivals.map(r => ({ name: r.racer.name, body: r.racer.body, d: r.distance, me: false })),
  ].sort((a, b) => b.d - a.d);
  lastLap = raceTime - lapStart;
  if (!bestLap || lastLap < bestLap) bestLap = lastLap;
  say(finalRank === 1 ? '🏆 YOU WIN THE CUP!' : `FINISHED ${ordinal(finalRank).toUpperCase()}`, 4);
  for (let i = 0; i < 160; i++) confetti.push({
    x: Math.random() * W, y: -20 - Math.random() * 260,
    vx: (Math.random() - 0.5) * 60, vy: 90 + Math.random() * 130,
    rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 9,
    color: ['#ffd23f', '#e63b2e', '#2e9be6', '#2eb872', '#e63b8c'][i % 5],
    w: 6 + Math.random() * 7,
  });
  beep(784, 0.2, 'triangle', 0.07);
  setTimeout(() => beep(988, 0.2, 'triangle', 0.07), 160);
  setTimeout(() => beep(1319, 0.45, 'triangle', 0.08), 330);
}

// ---- particles -----------------------------------------------------------
function spark(f) {
  return { kind: 'spark', z: f.z, x: f.x, life: 0.5, vx: (Math.random() - 0.5) * 0.4, vy: Math.random() * 0.5 };
}
function burst(f) {
  for (let i = 0; i < 26; i++) particles.push({
    kind: 'burst', z: f.z, x: f.x, life: 0.8,
    vx: (Math.random() - 0.5) * 1.6, vy: Math.random() * 1.4,
    color: ['#ffd23f', '#ff5e1e', '#e63b8c', '#fff'][i % 4],
  });
}
function spawnSparks() {
  particles.push({
    kind: 'drift', z: wrapZ(position - SEG_LEN * 0.4), x: playerX + (Math.random() - 0.5) * 0.3,
    life: 0.4, vx: -player.driftDir * (0.4 + Math.random() * 0.5), vy: Math.random() * 0.6,
    color: player.drift > 1 ? '#ff9a2e' : '#7fd4ff',
  });
}
function updateParticles(dt) {
  for (const p of particles) { p.life -= dt; p.x += p.vx * dt; p.vy -= dt * 1.6; }
  particles = particles.filter(p => p.life > 0);
  for (const c of confetti) {
    c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vr * dt;
    if (c.y > H + 30) { c.y = -20; c.x = Math.random() * W; }
  }
}

// ---- rendering -----------------------------------------------------------
function project(p, camX, camY, camZ) {
  p.camera.x = (p.world.x || 0) - camX;
  p.camera.y = p.world.y - camY;
  p.camera.z = p.world.z - camZ;
  p.screen.scale = CAM_DEPTH / Math.max(1, p.camera.z);
  p.screen.x = Math.round(W / 2 + p.screen.scale * p.camera.x * W / 2);
  p.screen.y = Math.round(H / 2 - p.screen.scale * p.camera.y * H / 2);
  p.screen.w = Math.round(p.screen.scale * ROAD_W * W / 2);
}

function polygon(x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath(); ctx.fill();
}

const PALETTE = [
  { road: '#4a4458', grass: '#e8b06a', rumble: '#e63b2e', lane: '#fff3d6' },
  { road: '#443e52', grass: '#dfa45e', rumble: '#fff3e0', lane: null },
];

function render(now) {
  const baseSeg = segAt(position);
  const basePct = (position % SEG_LEN) / SEG_LEN;
  const playerSeg = segAt(position + PLAYER_Z);
  const playerPct = ((position + PLAYER_Z) % SEG_LEN) / SEG_LEN;
  const playerY = playerSeg.p1.world.y + (playerSeg.p2.world.y - playerSeg.p1.world.y) * playerPct;

  skyOffset += baseSeg.curve * (speed / MAX_SPEED) * 0.0016;
  hillOffset += baseSeg.curve * (speed / MAX_SPEED) * 0.004;

  drawSky(now);
  // ground base (sand) under everything
  ctx.fillStyle = '#e8b06a';
  ctx.fillRect(0, H * 0.52, W, H * 0.48);

  let maxY = H;
  let x = 0, dx = -(baseSeg.curve * basePct);
  const drawn = [];
  for (let n = 0; n < DRAW_DIST; n++) {
    const seg = segments[(baseSeg.index + n) % segments.length];
    seg.looped = seg.index < baseSeg.index;
    seg.fog = Math.pow(n / DRAW_DIST, 2.1);
    seg.clip = maxY;
    const camZ = position - (seg.looped ? track.length : 0);
    project(seg.p1, playerX * ROAD_W - x, playerY + CAM_H, camZ);
    project(seg.p2, playerX * ROAD_W - x - dx, playerY + CAM_H, camZ);
    x += dx; dx += seg.curve;
    if (seg.p1.camera.z <= CAM_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxY)
      continue;
    drawn.push(seg);
    maxY = seg.p1.screen.y;
  }
  for (let n = drawn.length - 1; n >= 0; n--) drawSegment(drawn[n], now);
  for (let n = drawn.length - 1; n >= 0; n--) drawSegmentObjects(drawn[n], now);

  drawPlayerKart(now);
  drawHUD(now);
  if (state === 'grid') drawTitle(now);
  if (state === 'finish') drawResults(now);
  for (const c of confetti) {
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot);
    ctx.fillStyle = c.color; ctx.fillRect(-c.w / 2, -c.w / 4, c.w, c.w / 2);
    ctx.restore();
  }
}

function drawSky(now) {
  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.58);
  grad.addColorStop(0, '#2b1650');
  grad.addColorStop(0.42, '#7a2a6b');
  grad.addColorStop(0.72, '#e85d3d');
  grad.addColorStop(1, '#ffb347');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H * 0.58);
  // sun low over the bay
  const sunX = W * 0.68 - (skyOffset % 1) * 60, sunY = H * 0.47;
  const glow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 260);
  glow.addColorStop(0, 'rgba(255,220,140,.95)');
  glow.addColorStop(0.25, 'rgba(255,160,70,.55)');
  glow.addColorStop(1, 'rgba(255,120,50,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H * 0.62);
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(sunX, sunY, 52, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff7d6';
  ctx.beginPath(); ctx.arc(sunX, sunY, 40, 0, Math.PI * 2); ctx.fill();
  // clouds
  ctx.fillStyle = 'rgba(255,190,150,.5)';
  for (let i = 0; i < 7; i++) {
    const cx = ((i * 337 - skyOffset * 900) % (W + 320) + W + 320) % (W + 320) - 160;
    const cy = 52 + (i % 3) * 44;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 92, 17, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 52, cy + 8, 64, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // sea strip with sun glitter
  const sea = ctx.createLinearGradient(0, H * 0.50, 0, H * 0.58);
  sea.addColorStop(0, '#ff9a5c'); sea.addColorStop(1, '#2e7fa8');
  ctx.fillStyle = sea; ctx.fillRect(0, H * 0.50, W, H * 0.08);
  ctx.fillStyle = 'rgba(255,240,190,.75)';
  for (let i = 0; i < 46; i++) {
    const gx = sunX + Math.sin(i * 12.9898) * 130;
    const gy = H * 0.505 + (i % 9) * 6;
    ctx.fillRect(gx, gy, 14 + (i % 5) * 7, 2.4);
  }
  // mountain silhouettes, two parallax layers
  drawRidge(H * 0.52, 120, '#4a2560', hillOffset * 0.35, 7);
  drawRidge(H * 0.545, 74, '#331a47', hillOffset * 0.8, 11);
}

function drawRidge(baseY, amp, color, offset, seed) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(0, baseY);
  for (let px = 0; px <= W; px += 32) {
    const t = px / W + offset;
    const hgt = amp * (0.45 + 0.55 * Math.abs(Math.sin(t * 9.1 + seed) * Math.cos(t * 4.3 + seed * 2)));
    ctx.lineTo(px, baseY - hgt);
  }
  ctx.lineTo(W, baseY); ctx.closePath(); ctx.fill();
}

function drawSegment(seg, now) {
  const p1 = seg.p1.screen, p2 = seg.p2.screen;
  const c = PALETTE[seg.color];
  const r1 = p1.w / 7, r2 = p2.w / 7;
  const l1 = p1.w / 42, l2 = p2.w / 42;
  ctx.fillStyle = c.grass;
  ctx.fillRect(0, p2.y, W, p1.y - p2.y);
  polygon(p1.x - p1.w - r1, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - p2.w - r2, p2.y, c.rumble);
  polygon(p1.x + p1.w + r1, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x + p2.w + r2, p2.y, c.rumble);
  polygon(p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y, c.road);
  if (c.lane) {
    for (const laneX of [-0.36, 0.36]) {
      polygon(p1.x + laneX * p1.w - l1, p1.y, p1.x + laneX * p1.w + l1, p1.y,
              p2.x + laneX * p2.w + l2, p2.y, p2.x + laneX * p2.w - l2, p2.y, c.lane);
    }
  }
  if (seg.startLine) {
    // checkered start/finish strip
    const cols = 12;
    for (let i = 0; i < cols; i++) {
      const fx1 = -1 + (2 / cols) * i, fx2 = -1 + (2 / cols) * (i + 1);
      polygon(p1.x + fx1 * p1.w, p1.y, p1.x + fx2 * p1.w, p1.y,
              p2.x + fx2 * p2.w, p2.y, p2.x + fx1 * p2.w, p2.y,
              i % 2 ? '#17141f' : '#fff8ec');
    }
  }
  if (seg.fog > 0.02) {
    ctx.fillStyle = `rgba(255,150,90,${(seg.fog * 0.72).toFixed(3)})`;
    ctx.fillRect(0, p2.y, W, p1.y - p2.y);
  }
}

const SPRITE_W = { palm: 2100, board: 2300, rock: 2000, umbrella: 2100, lamp: 850, stand: 1250, lighthouse: 1700 };

function spriteScreen(seg, offset, worldW) {
  const scale = seg.p1.screen.scale;
  const x = seg.p1.screen.x + scale * offset * ROAD_W * W / 2;
  const y = seg.p1.screen.y;
  const w = worldW * scale * W / 2;
  return { x, y, w, scale };
}

function drawSegmentObjects(seg, now) {
  const clipY = seg.clip;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, clipY); ctx.clip();

  for (const s of seg.sprites) {
    if (s.type === 'gantry' || s.type === 'arch') {
      const label = s.type === 'gantry' ? '🏁 CINDER BAY KART CUP 🏁' : 'CINDER BAY';
      const lights = s.type === 'gantry' && state === 'countdown'
        ? Math.min(3, Math.floor(stateT / 0.85)) : (s.type === 'gantry' && state === 'grid' ? 0 : null);
      drawGantry(ctx, seg.p1.screen.x, seg.p1.screen.w, seg.p1.screen.y,
                 Math.max(0.02, seg.p1.screen.w / 560), label, lights);
      continue;
    }
    const { x, y, w } = spriteScreen(seg, s.offset, SPRITE_W[s.type] * s.scale);
    if (w > 4 && x > -w && x < W + w) drawScenery(ctx, s.type, x, y, w);
  }
  for (const b of seg.boxes) {
    if (b.taken > 0) continue;
    const { x, y, w } = spriteScreen(seg, b.offset, 430);
    if (w > 5) drawItemBox(ctx, x, y - w * 0.55, w, now);
  }
  for (const s of slicks) {
    if (segAt(s.z) !== seg) continue;
    const { x, y, w } = spriteScreen(seg, s.x, 760);
    ctx.fillStyle = 'rgba(140,220,255,.55)';
    ctx.beginPath(); ctx.ellipse(x, y, w / 2, w / 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(x + Math.sin(i * 2.4) * w * 0.32, y - w * 0.05 - (i % 3) * w * 0.04, w * 0.045, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const f of fireworks) {
    if (segAt(f.z) !== seg) continue;
    const { x, y, w } = spriteScreen(seg, f.x, 420);
    ctx.fillStyle = '#ff5e1e';
    ctx.beginPath(); ctx.arc(x, y - w * 0.7, w * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(x, y - w * 0.7, w * 0.11, 0, Math.PI * 2); ctx.fill();
  }
  for (const p of particles) {
    if (segAt(p.z) !== seg) continue;
    const { x, y, w } = spriteScreen(seg, p.x, 300);
    ctx.fillStyle = p.color || '#ffd23f';
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
    ctx.beginPath(); ctx.arc(x, y - w * (0.2 + Math.max(0, p.vy) * 0.4), Math.max(1.5, w * 0.09), 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  // rival karts standing on this segment
  for (const r of rivals) {
    if (segAt(r.z) !== seg) continue;
    const frac = (r.z % SEG_LEN) / SEG_LEN;
    const scale = seg.p1.screen.scale + (seg.p2.screen.scale - seg.p1.screen.scale) * frac;
    const baseX = seg.p1.screen.x + (seg.p2.screen.x - seg.p1.screen.x) * frac;
    const baseY = seg.p1.screen.y + (seg.p2.screen.y - seg.p1.screen.y) * frac;
    const roadHalf = seg.p1.screen.w + (seg.p2.screen.w - seg.p1.screen.w) * frac;
    const x = baseX + r.x * roadHalf;
    const w = 620 * scale * W / 2;
    if (w < 6) continue;
    const bounce = Math.abs(Math.sin(now * 22 + r.wobble * 9)) * w * 0.012 * (r.speed / MAX_SPEED);
    drawKart(ctx, x, baseY - bounce, w, r.racer, {
      steer: Math.max(-1, Math.min(1, -seg.curve * 0.16)),
      boost: r.boostT > 0 ? 1 : 0,
      spin: r.spinT > 0 ? (1.7 - r.spinT) * 9 : 0,
    });
    if (w > 80) {
      ctx.font = `800 ${Math.min(19, w * 0.13)}px system-ui`;
      ctx.textAlign = 'center';
      const label = r.racer.name;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(24,12,40,.72)';
      ctx.beginPath();
      ctx.roundRect(x - tw / 2 - 7, baseY - w * 1.14, tw + 14, Math.min(19, w * 0.13) + 8, 8);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(label, x, baseY - w * 1.14 + Math.min(19, w * 0.13) + 1);
    }
  }
  ctx.restore();
}

function drawPlayerKart(now) {
  const bounce = Math.abs(Math.sin(now * 26)) * 3 * (speed / MAX_SPEED);
  const shakeX = shake > 0 ? (Math.random() - 0.5) * 14 * shake : 0;
  const kartW = 300;
  const x = W / 2 + player.steerVis * 26 + shakeX;
  const y = H - 66 - bounce;
  if (player.boostT > 0) {
    // speed streaks
    ctx.strokeStyle = 'rgba(255,240,200,.5)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + now * 2;
      const r1 = 300 + (i % 4) * 60, r2 = r1 + 90;
      ctx.beginPath();
      ctx.moveTo(W / 2 + Math.cos(a) * r1 * 1.5, H / 2 + Math.sin(a) * r1 * 0.62);
      ctx.lineTo(W / 2 + Math.cos(a) * r2 * 1.5, H / 2 + Math.sin(a) * r2 * 0.62);
      ctx.stroke();
    }
  }
  if (player.shieldT > 0) {
    const pulse = 1 + Math.sin(now * 6) * 0.03;
    ctx.fillStyle = 'rgba(110,220,255,.20)';
    ctx.strokeStyle = 'rgba(170,240,255,.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(x, y - kartW * 0.42, kartW * 0.62 * pulse, kartW * 0.55 * pulse, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.beginPath();
    ctx.ellipse(x - kartW * 0.34, y - kartW * 0.72, kartW * 0.13, kartW * 0.06, -0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  drawKart(ctx, x, y, kartW, player.racer, {
    steer: player.steerVis,
    boost: player.boostT > 0 ? 1 : (speed / MAX_SPEED > 0.85 ? 0.35 : 0),
    spin: player.spinT > 0 ? (1.7 - player.spinT) * 9 : 0,
  });
}

// ---- HUD -----------------------------------------------------------------
function plate(x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = `rgba(24,12,40,${alpha})`;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,63,.55)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.stroke();
}

function fmtTime(t) {
  if (t === null || t === undefined) return '--:--.-';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function drawHUD(now) {
  ctx.textBaseline = 'alphabetic';
  // position plate
  if (state !== 'grid') plate(22, 20, 168, 92);
  if (state !== 'grid') {
  ctx.fillStyle = '#ffd23f';
  ctx.font = '900 54px system-ui'; ctx.textAlign = 'left';
  ctx.fillText(ordinal(rankOf()), 38, 78);
  ctx.fillStyle = '#fff'; ctx.font = '700 21px system-ui';
  ctx.fillText('/ 8', 128, 78);
  ctx.font = '700 14px system-ui'; ctx.fillStyle = '#ffc9a3';
  ctx.fillText('POSITION', 40, 100);
  }
  // lap + clock
  if (state !== 'grid') plate(W / 2 - 150, 20, 300, 74);
  ctx.textAlign = 'center';
  if (state !== 'grid') {
  ctx.fillStyle = '#fff'; ctx.font = '900 34px system-ui';
  ctx.fillText(`LAP ${Math.min(lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, W / 2, 58);
  ctx.font = '700 19px ui-monospace, monospace'; ctx.fillStyle = '#ffc9a3';
  ctx.fillText(`${fmtTime(raceTime)}   BEST ${fmtTime(bestLap)}`, W / 2, 84);
  }
  // minimap
  plate(W - 212, 20, 190, 190);
  ctx.save();
  ctx.translate(W - 117, 115);
  ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 7; ctx.lineJoin = 'round';
  ctx.beginPath();
  miniPts.forEach(([px, pz], i) => i === 0 ? ctx.moveTo(px, -pz) : ctx.lineTo(px, -pz));
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = '#4a4458'; ctx.lineWidth = 3.4;
  ctx.beginPath();
  miniPts.forEach(([px, pz], i) => i === 0 ? ctx.moveTo(px, -pz) : ctx.lineTo(px, -pz));
  ctx.closePath(); ctx.stroke();
  const dot = (dist, color, r) => {
    const idx = Math.floor(wrapZ(dist) / SEG_LEN) % segments.length;
    const [px, pz] = miniPts[idx];
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(px, -pz, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.stroke();
  };
  for (const r of rivals) dot(r.z, r.racer.body, 4.6);
  dot(position, '#ffd23f', 6.4);
  ctx.restore();
  ctx.fillStyle = '#ffc9a3'; ctx.font = '700 13px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('CINDER BAY CIRCUIT', W - 117, 200);
  // item slot
  plate(22, H - 132, 112, 112);
  ctx.textAlign = 'center';
  if (player.item) {
    ctx.font = '58px system-ui';
    ctx.fillText(player.item.icon, 78, H - 62);
    ctx.fillStyle = '#ffd23f'; ctx.font = '800 13px system-ui';
    ctx.fillText(player.item.short, 78, H - 34);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.font = '900 44px system-ui';
    ctx.fillText('?', 78, H - 66);
    ctx.font = '700 13px system-ui';
    ctx.fillText('ITEM', 78, H - 34);
  }
  // speedometer
  const cx = W - 118, cy = H - 96, R = 76;
  plate(cx - 96, cy - 92, 192, 172);
  ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 13;
  ctx.beginPath(); ctx.arc(cx, cy, R, Math.PI * 0.78, Math.PI * 2.22); ctx.stroke();
  const pct = Math.min(1.25, speed / MAX_SPEED);
  ctx.strokeStyle = player.boostT > 0 ? '#ff5e1e' : '#ffd23f';
  ctx.beginPath(); ctx.arc(cx, cy, R, Math.PI * 0.78, Math.PI * (0.78 + 1.44 * Math.min(1, pct / 1.25))); ctx.stroke();
  const kmh = Math.round(speed / MAX_SPEED * 148);
  ctx.fillStyle = '#fff'; ctx.font = '900 46px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(String(kmh), cx, cy + 16);
  ctx.font = '700 15px system-ui'; ctx.fillStyle = '#ffc9a3';
  ctx.fillText('km/h', cx, cy + 40);
  // drift meter
  if (player.drift > 0) {
    ctx.fillStyle = 'rgba(24,12,40,.7)';
    ctx.beginPath(); ctx.roundRect(22, 128, 220, 20, 10); ctx.fill();
    ctx.fillStyle = player.drift > 1 ? '#ff9a2e' : '#7fd4ff';
    ctx.beginPath(); ctx.roundRect(26, 132, 212 * Math.min(1, player.drift / 1.3), 12, 6); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '800 14px system-ui';
    ctx.textAlign = 'left'; ctx.fillText('DRIFT!', 26, 166); ctx.textAlign = 'center';
  }
  // banner
  if (bannerT > 0 && banner && state !== 'finish') {
    const pop = 1 + Math.max(0, bannerT - 1.9) * 0.4;
    ctx.save();
    ctx.translate(W / 2, 168); ctx.scale(pop, pop);
    ctx.font = '900 52px system-ui'; ctx.textAlign = 'center';
    ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(36,16,54,.9)';
    ctx.strokeText(banner, 0, 0);
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(banner, 0, 0);
    ctx.restore();
  }
  if (state === 'countdown') {
    const step = Math.min(3, Math.floor(stateT / 0.85));
    ctx.font = '900 120px system-ui'; ctx.textAlign = 'center';
    ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(36,16,54,.9)';
    const label = step < 3 ? String(3 - step) : 'GO!';
    ctx.strokeText(label, W / 2, 300);
    ctx.fillStyle = step < 3 ? '#ff5e4d' : '#2ee66b';
    ctx.fillText(label, W / 2, 300);
  }
  // controls hint
  ctx.fillStyle = 'rgba(255,243,214,.85)';
  ctx.font = '600 16px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('↑ drive · ←→ steer · SHIFT drift · SPACE item · mouse steers, click uses item', W / 2, H - 14);
}

function drawTitle(now) {
  ctx.textAlign = 'center';
  ctx.font = '900 84px system-ui';
  ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(36,16,54,.92)';
  ctx.strokeText('CINDER BAY', W / 2, 150);
  ctx.fillStyle = '#ffd23f';
  ctx.fillText('CINDER BAY', W / 2, 150);
  ctx.font = '900 56px system-ui';
  ctx.strokeText('KART CUP', W / 2, 212);
  ctx.fillStyle = '#fff3e0';
  ctx.fillText('KART CUP', W / 2, 212);
  const blink = Math.sin(now * 4) > -0.2;
  if (blink) {
    plate(W / 2 - 240, 238, 480, 52, 0.78);
    ctx.fillStyle = '#fff'; ctx.font = '800 26px system-ui';
    ctx.fillText('PRESS ENTER OR CLICK TO RACE', W / 2, 273);
  }
  ctx.font = '700 20px system-ui';
  ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(36,16,54,.9)';
  ctx.strokeText('8 karts · 3 laps · item boxes · drift boosts — cross the line first!', W / 2, 330);
  ctx.fillStyle = 'rgba(255,243,214,.98)';
  ctx.fillText('8 karts · 3 laps · item boxes · drift boosts — cross the line first!', W / 2, 330);
}

function drawResults(now) {
  const rows = finalRows || [];
  plate(W / 2 - 270, 96, 540, 368, 0.84);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f'; ctx.font = '900 44px system-ui';
  ctx.fillText(finalRank === 1 ? '🏆 CUP CHAMPION!' : `FINISHED ${ordinal(finalRank).toUpperCase()}`, W / 2, 154);
  ctx.fillStyle = '#ffc9a3'; ctx.font = '700 19px system-ui';
  ctx.fillText(`Race time ${fmtTime(finishedAt)} · Best lap ${fmtTime(bestLap)}`, W / 2, 184);
  rows.forEach((row, i) => {
    const y = 224 + i * 30;
    if (row.me) {
      ctx.fillStyle = 'rgba(255,210,63,.22)';
      ctx.beginPath(); ctx.roundRect(W / 2 - 240, y - 24, 480, 30, 8); ctx.fill();
    }
    ctx.fillStyle = row.body;
    ctx.beginPath(); ctx.arc(W / 2 - 205, y - 8, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '800 21px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`${i + 1}.  ${row.name}`, W / 2 - 182, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = i === 0 ? '#ffd23f' : '#ffc9a3';
    ctx.fillText(['🥇', '🥈', '🥉'][i] || '', W / 2 + 225, y);
    ctx.textAlign = 'center';
  });
  if (Math.sin(now * 4) > -0.2) {
    ctx.fillStyle = '#fff'; ctx.font = '800 21px system-ui';
    ctx.fillText('ENTER / CLICK — RACE AGAIN', W / 2, 452);
  }
}

// ---- screenshot staging ----------------------------------------------------
// ?shot=cover|race|item|finish renders a deterministic staged scene so the
// entry screenshots are real frames of this code at its best moments.
function stage(shot) {
  placeGrid();
  if (shot === 'cover') {
    state = 'grid';
    position = wrapZ(START_SEG * SEG_LEN - SEG_LEN * 9);
    playerX = 0;
  } else if (shot === 'race') {
    state = 'race'; lap = 2; raceTime = 74.6; lapStart = 38.2; bestLap = 36.4;
    position = 96 * SEG_LEN; playerX = -0.18; speed = MAX_SPEED * 0.93;
    player.distance = track.length + 96 * SEG_LEN;
    player.item = ITEMS[2];
    const spots = [[112, -0.5], [108, 0.45], [104, -0.05], [91, 0.55], [88, -0.6], [85, 0.1], [82, -0.35]];
    rivals.forEach((r, i) => {
      r.z = spots[i][0] * SEG_LEN; r.x = spots[i][1];
      r.speed = MAX_SPEED * 0.9; r.lap = 2;
      r.distance = track.length + spots[i][0] * SEG_LEN;
    });
    say('LAP 2', 2);
  } else if (shot === 'item') {
    state = 'race'; lap = 3; raceTime = 112.3; lapStart = 76.0; bestLap = 35.8;
    position = 150 * SEG_LEN; playerX = 0.3; speed = MAX_SPEED * 1.3;
    player.distance = track.length * 2 + 150 * SEG_LEN;
    player.boostT = 1.8; player.drift = 1.2; player.driftDir = 1; player.steerVis = 0.8;
    const spots = [[162, -0.45], [158, 0.5], [145, -0.55], [142, 0.2], [139, -0.2], [136, 0.6], [133, -0.5]];
    rivals.forEach((r, i) => {
      r.z = spots[i][0] * SEG_LEN; r.x = spots[i][1];
      r.speed = MAX_SPEED * 0.92; r.lap = 3;
      r.distance = track.length * 2 + spots[i][0] * SEG_LEN;
    });
    fireworks.push({ z: 156 * SEG_LEN, x: 0.42, target: rivals[1], dist: player.distance + 800 });
    for (let i = 0; i < 18; i++) particles.push({
      kind: 'drift', z: wrapZ(position - SEG_LEN * (0.3 + i * 0.06)),
      x: playerX + (Math.random() - 0.5) * 0.5, life: 0.4,
      vx: 0, vy: Math.random() * 0.7, color: i % 2 ? '#ff9a2e' : '#7fd4ff',
    });
    say('TURBO PEPPER!', 2);
  } else if (shot === 'finish') {
    state = 'race'; lap = 3; raceTime = 118.4; lapStart = 82.6; bestLap = 35.8;
    position = wrapZ(-5 * SEG_LEN); playerX = 0.35; speed = MAX_SPEED * 1.05;
    player.distance = track.length * 3 - 5 * SEG_LEN;
    player.boostT = 1.2;
    const spots = [[246, -0.45], [243, 0.5], [240, -0.1], [237, 0.55], [234, -0.6], [231, 0.15], [228, -0.3]];
    rivals.forEach((r, i) => {
      r.z = spots[i][0] * SEG_LEN; r.x = spots[i][1];
      r.speed = MAX_SPEED * 0.9; r.lap = 3;
      r.distance = track.length * 2 + spots[i][0] * SEG_LEN;
    });
    finishRace();
    stateT = 0.4;
    for (const c of confetti) { c.y = Math.random() * H * 0.85; c.w = 8 + Math.random() * 8; }
  }
}

// ---- main loop -------------------------------------------------------------
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) stage(shot); else placeGrid();

let last = performance.now();
function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  if (!shot) update(dt);
  else { bannerT = Math.max(bannerT, 1.5); updateParticles(0.016); }
  render(t / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
