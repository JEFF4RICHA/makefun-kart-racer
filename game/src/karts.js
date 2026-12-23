// Procedural kart + scenery painters. Everything is drawn with canvas
// shapes at render time: no image files, every kart its own colours.

export const RACERS = [
  { name: 'YOU',    body: '#e63b2e', suit: '#ffd23f', helmet: '#fff3e0', num: 7 },
  { name: 'PICO',   body: '#2e9be6', suit: '#123a5c', helmet: '#bfe8ff', num: 3 },
  { name: 'MIRA',   body: '#9b3de6', suit: '#2c1145', helmet: '#f3d1ff', num: 9 },
  { name: 'TANGO',  body: '#f28c1e', suit: '#5c2e08', helmet: '#ffe3b3', num: 5 },
  { name: 'JUNIPER',body: '#2eb872', suit: '#0d3d24', helmet: '#d2ffe2', num: 2 },
  { name: 'SOL',    body: '#f2d21e', suit: '#6b5300', helmet: '#fff7bf', num: 1 },
  { name: 'VEGA',   body: '#e63b8c', suit: '#4d1030', helmet: '#ffd1e8', num: 8 },
  { name: 'BRUNO',  body: '#3b4de6', suit: '#141c52', helmet: '#ccd4ff', num: 4 },
];

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Rear view of a kart, centred on (x, y) = ground contact, w = width px.
// steer leans the driver, boost adds exhaust flames, spin rotates the kart.
export function drawKart(ctx, x, y, w, racer, opts = {}) {
  const { steer = 0, boost = 0, spin = 0, shadow = true } = opts;
  const u = w / 100; // design unit
  ctx.save();
  ctx.translate(x, y);
  if (spin) ctx.rotate(spin);
  if (shadow) {
    ctx.fillStyle = 'rgba(20,8,30,.38)';
    ctx.beginPath(); ctx.ellipse(0, -2 * u, 52 * u, 9 * u, 0, 0, Math.PI * 2); ctx.fill();
  }
  const lean = steer * 6 * u;
  // exhaust flames
  if (boost > 0) {
    for (const sx of [-26, 26]) {
      const fl = (34 + Math.random() * 22) * u * boost;
      const grad = ctx.createLinearGradient(0, -16 * u, 0, -16 * u + fl);
      grad.addColorStop(0, '#fff6c9'); grad.addColorStop(0.35, '#ffb02e');
      grad.addColorStop(0.75, '#ff5e1e'); grad.addColorStop(1, 'rgba(255,60,20,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(sx * u - 7 * u, -18 * u);
      ctx.lineTo(sx * u + 7 * u, -18 * u);
      ctx.lineTo(sx * u, -18 * u + fl);
      ctx.closePath(); ctx.fill();
    }
  }
  // rear wheels
  for (const sx of [-1, 1]) {
    ctx.fillStyle = '#17141f';
    rr(ctx, sx * 38 * u - 13 * u, -34 * u, 26 * u, 34 * u, 8 * u); ctx.fill();
    ctx.fillStyle = '#2c2739';
    rr(ctx, sx * 38 * u - 13 * u, -34 * u, 26 * u, 10 * u, 5 * u); ctx.fill();
    ctx.fillStyle = '#cfd6e4';
    ctx.beginPath(); ctx.arc(sx * 38 * u, -15 * u, 6.5 * u, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = racer.body;
    ctx.beginPath(); ctx.arc(sx * 38 * u, -15 * u, 3 * u, 0, Math.PI * 2); ctx.fill();
  }
  // chassis + rear bumper
  ctx.fillStyle = shade(racer.body, -38);
  rr(ctx, -40 * u, -30 * u, 80 * u, 18 * u, 7 * u); ctx.fill();
  ctx.fillStyle = racer.body;
  rr(ctx, -36 * u, -44 * u, 72 * u, 26 * u, 10 * u); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.28)';
  rr(ctx, -36 * u, -44 * u, 72 * u, 8 * u, 6 * u); ctx.fill();
  // number plate
  ctx.fillStyle = '#fff8ec';
  rr(ctx, -13 * u, -42 * u, 26 * u, 20 * u, 4 * u); ctx.fill();
  ctx.fillStyle = '#241a33';
  ctx.font = `900 ${17 * u}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(racer.num), 0, -31 * u);
  // exhaust pipes
  ctx.fillStyle = '#8d94a6';
  for (const sx of [-26, 26]) { rr(ctx, sx * u - 5 * u, -20 * u, 10 * u, 8 * u, 3 * u); ctx.fill(); }
  // seat + driver torso
  ctx.fillStyle = shade(racer.suit, -30);
  rr(ctx, -20 * u + lean * 0.4, -72 * u, 40 * u, 34 * u, 12 * u); ctx.fill();
  ctx.fillStyle = racer.suit;
  rr(ctx, -16 * u + lean, -70 * u, 32 * u, 30 * u, 11 * u); ctx.fill();
  // arms to the wheel
  ctx.strokeStyle = racer.suit;
  ctx.lineWidth = 9 * u; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-14 * u + lean, -62 * u); ctx.lineTo(-24 * u + lean + steer * 4 * u, -46 * u);
  ctx.moveTo(14 * u + lean, -62 * u); ctx.lineTo(24 * u + lean + steer * 4 * u, -46 * u);
  ctx.stroke();
  // rear wing on struts
  ctx.fillStyle = shade(racer.body, -55);
  ctx.fillRect(-24 * u, -78 * u, 6 * u, 26 * u);
  ctx.fillRect(18 * u, -78 * u, 6 * u, 26 * u);
  ctx.fillStyle = racer.body;
  rr(ctx, -44 * u, -92 * u, 88 * u, 15 * u, 6 * u); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  rr(ctx, -44 * u, -92 * u, 88 * u, 5 * u, 4 * u); ctx.fill();
  ctx.fillStyle = shade(racer.body, -45);
  rr(ctx, -46 * u, -96 * u, 7 * u, 24 * u, 3 * u); ctx.fill();
  rr(ctx, 39 * u, -96 * u, 7 * u, 24 * u, 3 * u); ctx.fill();
  // helmet
  const hx = lean * 1.25, hy = -84 * u;
  ctx.fillStyle = racer.helmet;
  ctx.beginPath(); ctx.arc(hx, hy, 17 * u, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = racer.body;
  ctx.beginPath(); ctx.arc(hx, hy, 17 * u, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
  ctx.fillRect(hx - 4 * u, hy - 17 * u, 8 * u, 26 * u);
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  ctx.beginPath(); ctx.ellipse(hx - 7 * u, hy - 8 * u, 5 * u, 3 * u, -0.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
  const b = Math.max(0, Math.min(255, (n & 255) + amt));
  return `rgb(${r},${g},${b})`;
}

// ---- scenery -------------------------------------------------------------
export function drawScenery(ctx, type, x, y, w) {
  const u = w / 100;
  ctx.save(); ctx.translate(x, y);
  if (type === 'palm') {
    ctx.strokeStyle = '#7a4a2b'; ctx.lineWidth = 7 * u; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(10 * u, -60 * u, 26 * u, -105 * u); ctx.stroke();
    ctx.strokeStyle = '#1e8f5a'; ctx.lineWidth = 6 * u;
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI * (0.08 + i * 0.14);
      ctx.beginPath();
      ctx.moveTo(26 * u, -105 * u);
      ctx.quadraticCurveTo(26 * u + Math.cos(a) * 42 * u, -105 * u + Math.sin(a) * 30 * u - 12 * u,
                           26 * u + Math.cos(a) * 62 * u, -105 * u + Math.sin(a) * 34 * u + 16 * u);
      ctx.stroke();
    }
    ctx.fillStyle = '#8a5a33';
    ctx.beginPath(); ctx.arc(21 * u, -100 * u, 6 * u, 0, Math.PI * 2); ctx.arc(31 * u, -99 * u, 6 * u, 0, Math.PI * 2); ctx.fill();
  } else if (type === 'board') {
    ctx.fillStyle = '#4a3220'; ctx.fillRect(-4 * u, -52 * u, 8 * u, 52 * u);
    ctx.fillStyle = '#fff3d6'; rr(ctx, -62 * u, -118 * u, 124 * u, 68 * u, 8 * u); ctx.fill();
    ctx.fillStyle = '#e63b2e'; rr(ctx, -62 * u, -118 * u, 124 * u, 24 * u, 8 * u); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `900 ${17 * u}px system-ui`; ctx.textAlign = 'center';
    ctx.fillText('CINDER BAY', 0, -99 * u);
    ctx.fillStyle = '#f28c1e';
    ctx.beginPath(); ctx.arc(-30 * u, -72 * u, 13 * u, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2e9be6';
    ctx.beginPath(); ctx.moveTo(-52 * u, -56 * u);
    for (let i = 0; i <= 8; i++) ctx.lineTo((-52 + i * 13) * u, (-56 - (i % 2) * 7) * u);
    ctx.lineTo(52 * u, -50 * u); ctx.lineTo(-52 * u, -50 * u); ctx.closePath(); ctx.fill();
  } else if (type === 'rock') {
    ctx.fillStyle = '#6d5a73';
    ctx.beginPath();
    ctx.moveTo(-55 * u, 0); ctx.lineTo(-34 * u, -42 * u); ctx.lineTo(-6 * u, -58 * u);
    ctx.lineTo(30 * u, -44 * u); ctx.lineTo(55 * u, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a7591';
    ctx.beginPath();
    ctx.moveTo(-34 * u, -42 * u); ctx.lineTo(-6 * u, -58 * u); ctx.lineTo(12 * u, -30 * u);
    ctx.lineTo(-14 * u, -18 * u); ctx.closePath(); ctx.fill();
  } else if (type === 'umbrella') {
    ctx.strokeStyle = '#e8e2d4'; ctx.lineWidth = 4 * u;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(6 * u, -62 * u); ctx.stroke();
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? '#fff3e0' : '#e63b2e';
      ctx.beginPath(); ctx.moveTo(6 * u, -88 * u);
      ctx.arc(6 * u, -62 * u, 52 * u, Math.PI + i * Math.PI / 6, Math.PI + (i + 1) * Math.PI / 6);
      ctx.closePath(); ctx.fill();
    }
  } else if (type === 'lamp') {
    ctx.fillStyle = '#33254d'; ctx.fillRect(-2.5 * u, -120 * u, 5 * u, 120 * u);
    const glow = ctx.createRadialGradient(0, -124 * u, 2 * u, 0, -124 * u, 30 * u);
    glow.addColorStop(0, 'rgba(255,214,120,.95)'); glow.addColorStop(1, 'rgba(255,180,60,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, -124 * u, 30 * u, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe9b0';
    ctx.beginPath(); ctx.arc(0, -124 * u, 7 * u, 0, Math.PI * 2); ctx.fill();
  } else if (type === 'stand') {
    // grandstand: roof, tiers of crowd dots, banner
    ctx.fillStyle = '#3a2a55'; rr(ctx, -150 * u, -96 * u, 300 * u, 96 * u, 6 * u); ctx.fill();
    const cols = ['#ffd23f', '#e63b2e', '#2e9be6', '#fff3e0', '#2eb872', '#e63b8c'];
    for (let row = 0; row < 5; row++)
      for (let i = 0; i < 34; i++) {
        ctx.fillStyle = cols[(i * 7 + row * 3) % cols.length];
        ctx.beginPath();
        ctx.arc((-140 + i * 8.4 + (row % 2) * 4) * u, (-78 + row * 13) * u, 3.4 * u, 0, Math.PI * 2);
        ctx.fill();
      }
    ctx.fillStyle = '#e63b2e'; rr(ctx, -162 * u, -128 * u, 324 * u, 22 * u, 8 * u); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `900 ${19 * u}px system-ui`; ctx.textAlign = 'center';
    ctx.fillText('★ CINDER BAY KART CUP ★', 0, -111 * u);
    ctx.fillStyle = '#241a38';
    ctx.fillRect(-158 * u, -106 * u, 8 * u, 106 * u); ctx.fillRect(150 * u, -106 * u, 8 * u, 106 * u);
  } else if (type === 'lighthouse') {
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? '#e63b2e' : '#fff6ea';
      const wTop = (34 - i * 2.4) * u, wBot = (34 - (i - 1) * 2.4) * u;
      ctx.beginPath();
      ctx.moveTo(-wBot, -i * 34 * u); ctx.lineTo(wBot, -i * 34 * u);
      ctx.lineTo(wTop, -(i + 1) * 34 * u); ctx.lineTo(-wTop, -(i + 1) * 34 * u);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#241a38'; rr(ctx, -20 * u, -232 * u, 40 * u, 30 * u, 5 * u); ctx.fill();
    const beam = ctx.createRadialGradient(0, -217 * u, 4 * u, 0, -217 * u, 90 * u);
    beam.addColorStop(0, 'rgba(255,240,170,.95)'); beam.addColorStop(1, 'rgba(255,220,120,0)');
    ctx.fillStyle = beam;
    ctx.beginPath(); ctx.arc(0, -217 * u, 90 * u, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e63b2e';
    ctx.beginPath(); ctx.moveTo(-26 * u, -232 * u); ctx.lineTo(26 * u, -232 * u); ctx.lineTo(0, -262 * u); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

// Overhead banner across the road (gantry / arch), drawn in screen space.
export function drawGantry(ctx, cx, roadHalfW, baseY, scale, label, lights) {
  const topY = baseY - 300 * scale;
  const postW = Math.max(3, 26 * scale);
  ctx.fillStyle = '#2c1e47';
  ctx.fillRect(cx - roadHalfW - postW * 1.6, topY, postW, baseY - topY);
  ctx.fillRect(cx + roadHalfW + postW * 0.6, topY, postW, baseY - topY);
  const bw = (roadHalfW + postW * 1.6) * 2;
  const bh = Math.max(10, 74 * scale);
  ctx.fillStyle = '#e63b2e';
  rr(ctx, cx - bw / 2, topY - bh * 0.4, bw, bh, bh * 0.22); ctx.fill();
  ctx.fillStyle = '#ffd23f';
  rr(ctx, cx - bw / 2, topY - bh * 0.4, bw, bh * 0.2, bh * 0.1); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = `900 ${Math.max(9, 44 * scale)}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, topY + bh * 0.12);
  if (lights !== null && lights !== undefined) {
    // start lights: 3 lamps, red -> red -> green
    const ly = topY + bh * 0.85, lr = Math.max(4, 20 * scale);
    ctx.fillStyle = '#1d1430';
    rr(ctx, cx - lr * 3.6, ly - lr * 1.3, lr * 7.2, lr * 2.6, lr); ctx.fill();
    for (let i = 0; i < 3; i++) {
      const on = lights === 3 ? '#2ee66b' : (i < lights ? '#ff3b30' : '#4a2430');
      ctx.fillStyle = on;
      ctx.beginPath(); ctx.arc(cx + (i - 1) * lr * 2.2, ly, lr, 0, Math.PI * 2); ctx.fill();
      if (lights === 3 || i < lights) {
        ctx.fillStyle = 'rgba(255,255,255,.5)';
        ctx.beginPath(); ctx.arc(cx + (i - 1) * lr * 2.2 - lr * 0.3, ly - lr * 0.35, lr * 0.32, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
}

// Floating item box: rotating rainbow crate with a question star.
export function drawItemBox(ctx, x, y, w, t) {
  const u = w / 100;
  const bob = Math.sin(t * 3 + x * 0.01) * 6 * u;
  ctx.save(); ctx.translate(x, y + bob);
  ctx.fillStyle = 'rgba(20,8,30,.30)';
  ctx.beginPath(); ctx.ellipse(0, 34 * u - bob, 30 * u, 7 * u, 0, 0, Math.PI * 2); ctx.fill();
  const hue = (t * 140 + x) % 360;
  const grad = ctx.createLinearGradient(-32 * u, -32 * u, 32 * u, 32 * u);
  grad.addColorStop(0, `hsl(${hue},95%,68%)`);
  grad.addColorStop(0.5, `hsl(${(hue + 70) % 360},95%,60%)`);
  grad.addColorStop(1, `hsl(${(hue + 150) % 360},95%,66%)`);
  ctx.rotate(Math.sin(t * 2.2 + x * 0.02) * 0.14);
  ctx.fillStyle = grad;
  rr(ctx, -32 * u, -32 * u, 64 * u, 64 * u, 12 * u); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 5 * u;
  rr(ctx, -32 * u, -32 * u, 64 * u, 64 * u, 12 * u); ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = `900 ${44 * u}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, 2 * u);
  ctx.restore();
}
