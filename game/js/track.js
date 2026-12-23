// Pasar Malam GP — track geometry and night-market scenery.
// The circuit is a closed Catmull-Rom loop around a ferris wheel, lined with
// market stalls, string lanterns and one risky alley shortcut.
'use strict';
window.PMG = window.PMG || {};

// Deterministic RNG so demo scenes and scenery are stable between runs.
PMG.makeRng = function (seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
PMG.clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
PMG.lerp = (a, b, t) => a + (b - a) * t;
PMG.angleLerp = function (a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};

PMG.TRACK_WIDTH = 168;
PMG.WORLD = { w: 2800, h: 2050 };

// Control points, clockwise from the start/finish straight along the bottom.
const CONTROL = [
  [620, 1560], [1320, 1620], [1980, 1520], [2360, 1120], [2260, 640],
  [1860, 410], [1320, 530], [860, 370], [450, 610], [345, 1060], [430, 1410],
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Build evenly spaced centerline samples with tangent, normal and arc length.
function buildSamples() {
  const raw = [];
  const n = CONTROL.length, per = 140;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < per; j++) raw.push(catmull(p0, p1, p2, p3, j / per));
  }
  const samples = [];
  let length = 0;
  for (let i = 0; i < raw.length; i++) {
    const [x, y] = raw[i];
    const [nx, ny] = raw[(i + 1) % raw.length];
    if (i > 0) length += Math.hypot(x - raw[i - 1][0], y - raw[i - 1][1]);
    const dx = nx - x, dy = ny - y, m = Math.hypot(dx, dy) || 1;
    samples.push({ x, y, tx: dx / m, ty: dy / m, s: length });
  }
  const total = length + Math.hypot(raw[0][0] - raw[raw.length - 1][0], raw[0][1] - raw[raw.length - 1][1]);
  return { samples, total };
}

const built = buildSamples();
PMG.samples = built.samples;
PMG.trackLength = built.total;

// Point at arc length s (wraps), shifted sideways by `lateral` (left positive).
PMG.pointAt = function (s, lateral) {
  const L = PMG.trackLength;
  s = ((s % L) + L) % L;
  const sm = PMG.samples;
  let lo = 0, hi = sm.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (sm[mid].s <= s) lo = mid; else hi = mid - 1; }
  const a = sm[lo], b = sm[(lo + 1) % sm.length];
  const segLen = ((b.s - a.s) + L) % L || 1;
  const t = PMG.clamp((s - a.s) / segLen, 0, 1);
  const x = PMG.lerp(a.x, b.x, t), y = PMG.lerp(a.y, b.y, t);
  const tx = PMG.lerp(a.tx, b.tx, t), ty = PMG.lerp(a.ty, b.ty, t);
  const m = Math.hypot(tx, ty) || 1;
  return { x: x - (ty / m) * lateral, y: y + (tx / m) * lateral, tx: tx / m, ty: ty / m, index: lo };
};

// Nearest centerline sample near a hint index (karts move continuously).
PMG.nearest = function (x, y, hint) {
  const sm = PMG.samples, n = sm.length;
  let best = hint || 0, bestD = Infinity;
  for (let k = -70; k <= 70; k++) {
    const i = ((hint + k) % n + n) % n;
    const dx = x - sm[i].x, dy = y - sm[i].y, d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  const p = sm[best];
  const lateral = -(x - p.x) * p.ty + (y - p.y) * p.tx;
  return { index: best, s: p.s, dist: Math.sqrt(bestD), lateral };
};

// The alley shortcut: a narrow paved chord cutting the eastern bulge,
// guarded by lantern posts you must thread between.
PMG.shortcut = { ax: 2235, ay: 1305, bx: 2130, by: 735, halfWidth: 46 };
PMG.shortcutPosts = [];
for (let i = 0; i < 5; i++) {
  const t = 0.16 + i * 0.17;
  const side = i % 2 === 0 ? 1 : -1;
  const x = PMG.lerp(PMG.shortcut.ax, PMG.shortcut.bx, t);
  const y = PMG.lerp(PMG.shortcut.ay, PMG.shortcut.by, t);
  PMG.shortcutPosts.push({ x: x + side * 26, y, r: 11 });
}
PMG.distToShortcut = function (x, y) {
  const { ax, ay, bx, by } = PMG.shortcut;
  const dx = bx - ax, dy = by - ay;
  const t = PMG.clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
};
PMG.onDrivable = function (x, y, near) {
  return near.dist <= PMG.TRACK_WIDTH / 2 + 6 || PMG.distToShortcut(x, y) <= PMG.shortcut.halfWidth;
};

// ---- Scenery (generated once, seeded) -------------------------------------
const rng = PMG.makeRng(20261223);
const AWNINGS = [
  ['#e84393', '#f8e3ee'], ['#12b5a5', '#e6fff9'], ['#f39c2c', '#fff3df'],
  ['#7c4dff', '#efe9ff'], ['#ef5350', '#ffe9e8'], ['#26a6d8', '#e3f6ff'],
];
PMG.stalls = [];
for (let s = 60; s < PMG.trackLength; s += 118 + rng() * 70) {
  for (const side of [-1, 1]) {
    if (rng() < 0.24) continue;
    const off = side * (PMG.TRACK_WIDTH / 2 + 58 + rng() * 26);
    const p = PMG.pointAt(s + rng() * 40, off);
    if (PMG.distToShortcut(p.x, p.y) < 120) continue; // keep the alley mouth clear
    if (Math.hypot(p.x - 1350, p.y - 1010) < 330) continue; // ferris wheel plaza
    PMG.stalls.push({
      x: p.x, y: p.y, angle: Math.atan2(-p.ty * side, -p.tx * side) + Math.PI / 2,
      w: 86 + rng() * 30, colors: AWNINGS[(rng() * AWNINGS.length) | 0],
      goods: Array.from({ length: 7 }, () => rng()),
    });
  }
}
PMG.lanternStrings = [];
for (let s = 150; s < PMG.trackLength; s += 330) {
  const a = PMG.pointAt(s, -PMG.TRACK_WIDTH / 2 - 30);
  const b = PMG.pointAt(s, PMG.TRACK_WIDTH / 2 + 30);
  PMG.lanternStrings.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, phase: rng() * 6.28 });
}
PMG.groundDots = Array.from({ length: 700 }, () => ({
  x: rng() * PMG.WORLD.w, y: rng() * PMG.WORLD.h, r: 1 + rng() * 2.4, warm: rng() < 0.5,
}));
PMG.wheel = { x: 1350, y: 1010, r: 235 };

// ---- Drawing (world coordinates; caller sets the camera transform) --------
function ribbon(ctx, width, style, dash) {
  ctx.beginPath();
  const sm = PMG.samples;
  ctx.moveTo(sm[0].x, sm[0].y);
  for (let i = 4; i < sm.length; i += 4) ctx.lineTo(sm[i].x, sm[i].y);
  ctx.closePath();
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.lineJoin = 'round';
  ctx.setLineDash(dash || []);
  ctx.stroke();
  ctx.setLineDash([]);
}

PMG.drawGround = function (ctx, view, time) {
  // Deep indigo night ground with a warm plaza glow in the middle.
  ctx.fillStyle = '#1b1650';
  ctx.fillRect(view.x, view.y, view.w, view.h);
  const glow = ctx.createRadialGradient(1350, 1010, 80, 1350, 1010, 1500);
  glow.addColorStop(0, 'rgba(255,170,60,0.20)');
  glow.addColorStop(0.55, 'rgba(120,60,200,0.10)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(view.x, view.y, view.w, view.h);
  ctx.fillStyle = 'rgba(255,214,140,0.5)';
  for (const d of PMG.groundDots) {
    if (d.x < view.x || d.x > view.x + view.w || d.y < view.y || d.y > view.y + view.h) continue;
    ctx.globalAlpha = d.warm ? 0.35 : 0.18;
    ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 6.283); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Alley shortcut paving, under the main ribbon so its mouths blend in.
  const sc = PMG.shortcut;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(sc.ax, sc.ay); ctx.lineTo(sc.bx, sc.by);
  ctx.lineWidth = sc.halfWidth * 2 + 14; ctx.strokeStyle = '#8a5a33'; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(sc.ax, sc.ay); ctx.lineTo(sc.bx, sc.by);
  ctx.lineWidth = sc.halfWidth * 2; ctx.strokeStyle = '#c98d4e'; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(sc.ax, sc.ay); ctx.lineTo(sc.bx, sc.by);
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,240,200,0.75)';
  ctx.setLineDash([16, 20]); ctx.stroke(); ctx.setLineDash([]);

  // Track: warm curb, asphalt, edge lines, dashed center.
  ribbon(ctx, PMG.TRACK_WIDTH + 26, '#b23a6e');
  ribbon(ctx, PMG.TRACK_WIDTH + 14, '#f4e9d8');
  ribbon(ctx, PMG.TRACK_WIDTH, '#33305e');
  ribbon(ctx, PMG.TRACK_WIDTH - 10, '#3b3770');
  ribbon(ctx, 5, 'rgba(255,196,86,0.9)', [2, 0]);
  // dashed racing centerline drawn as offset pair of thin ribbons is costly;
  // instead stamp dashes along samples.
  ctx.fillStyle = 'rgba(255,240,210,0.55)';
  for (let i = 0; i < PMG.samples.length; i += 26) {
    const p = PMG.samples[i];
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(p.ty, p.tx));
    ctx.fillRect(-13, -2.5, 26, 5); ctx.restore();
  }

  // Checkered start/finish line at s = 0.
  const start = PMG.pointAt(0, 0);
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(Math.atan2(start.ty, start.tx));
  const cols = 8, cell = PMG.TRACK_WIDTH / cols;
  for (let r = 0; r < 3; r++) for (let c = 0; c < cols; c++) {
    ctx.fillStyle = (r + c) % 2 ? '#14102e' : '#fdf6e3';
    ctx.fillRect(-cell * 1.5 + r * cell, -PMG.TRACK_WIDTH / 2 + c * cell, cell, cell);
  }
  ctx.restore();

  PMG.drawWheel(ctx, time);
  for (const stall of PMG.stalls) {
    if (stall.x < view.x - 140 || stall.x > view.x + view.w + 140 ||
        stall.y < view.y - 140 || stall.y > view.y + view.h + 140) continue;
    PMG.drawStall(ctx, stall, time);
  }
  // Lantern posts guarding the alley.
  for (const post of PMG.shortcutPosts) PMG.drawLanternPost(ctx, post.x, post.y, time);
};

PMG.drawStall = function (ctx, stall, time) {
  ctx.save();
  ctx.translate(stall.x, stall.y);
  ctx.rotate(stall.angle);
  const w = stall.w, d = 52;
  // Warm light pool.
  const pool = ctx.createRadialGradient(0, 10, 4, 0, 10, w * 0.95);
  pool.addColorStop(0, 'rgba(255,180,70,0.30)');
  pool.addColorStop(1, 'rgba(255,180,70,0)');
  ctx.fillStyle = pool;
  ctx.fillRect(-w, -w, w * 2, w * 2);
  // Counter and goods.
  ctx.fillStyle = '#5d3a1e';
  ctx.fillRect(-w / 2, 6, w, 20);
  const goodsColors = ['#ffd54f', '#ff7043', '#9ccc65', '#4fc3f7', '#f48fb1'];
  stall.goods.forEach((g, i) => {
    ctx.fillStyle = goodsColors[i % goodsColors.length];
    ctx.beginPath();
    ctx.arc(-w / 2 + 10 + g * (w - 20), 12 + (i % 2) * 8, 5.5, 0, 6.283);
    ctx.fill();
  });
  // Striped awning.
  const stripes = 7, sw = w / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = stall.colors[i % 2];
    ctx.beginPath();
    ctx.moveTo(-w / 2 + i * sw, -d / 2);
    ctx.lineTo(-w / 2 + (i + 1) * sw, -d / 2);
    ctx.lineTo(-w / 2 + (i + 1) * sw + 5, 8);
    ctx.lineTo(-w / 2 + i * sw + 5, 8);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = 'rgba(20,10,40,0.25)';
  ctx.fillRect(-w / 2, 4, w, 5);
  // Hanging bulb.
  const flicker = 0.85 + 0.15 * Math.sin(time * 7 + stall.x);
  ctx.fillStyle = `rgba(255,214,120,${flicker})`;
  ctx.beginPath(); ctx.arc(0, 2, 4.5, 0, 6.283); ctx.fill();
  ctx.restore();
};

PMG.drawLanternPost = function (ctx, x, y, time) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#2c2150';
  ctx.beginPath(); ctx.arc(0, 0, 11, 0, 6.283); ctx.fill();
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 44);
  glow.addColorStop(0, 'rgba(255,190,80,0.55)');
  glow.addColorStop(1, 'rgba(255,190,80,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, 44, 0, 6.283); ctx.fill();
  ctx.fillStyle = '#ffb74d';
  ctx.beginPath(); ctx.arc(0, 0, 8, 0, 6.283); ctx.fill();
  ctx.fillStyle = '#fff3d6';
  ctx.beginPath(); ctx.arc(-2, -2, 3, 0, 6.283); ctx.fill();
  ctx.restore();
};

PMG.drawWheel = function (ctx, time) {
  const { x, y, r } = PMG.wheel;
  ctx.save();
  ctx.translate(x, y);
  // Plaza disc.
  ctx.fillStyle = '#241b5e';
  ctx.beginPath(); ctx.arc(0, 0, r + 46, 0, 6.283); ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,86,0.5)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(0, 0, r + 46, 0, 6.283); ctx.stroke();
  const rot = time * 0.07;
  ctx.strokeStyle = '#8f7bff'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.stroke();
  ctx.strokeStyle = 'rgba(143,123,255,0.55)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.66, 0, 6.283); ctx.stroke();
  const cabins = 12, cabinColors = ['#e84393', '#12b5a5', '#f39c2c', '#26a6d8'];
  for (let i = 0; i < cabins; i++) {
    const a = rot + (i / cabins) * Math.PI * 2;
    const cx = Math.cos(a) * r, cy = Math.sin(a) * r;
    ctx.strokeStyle = 'rgba(200,190,255,0.7)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(cx, cy); ctx.stroke();
    ctx.fillStyle = cabinColors[i % cabinColors.length];
    ctx.beginPath(); ctx.arc(cx, cy, 19, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#fff7e0';
    ctx.beginPath(); ctx.arc(cx, cy - 3, 8, 0, 6.283); ctx.fill();
    // Rim bulbs between cabins.
    const ba = a + Math.PI / cabins;
    ctx.fillStyle = i % 2 ? '#ffd54f' : '#ff8ac2';
    ctx.beginPath(); ctx.arc(Math.cos(ba) * r, Math.sin(ba) * r, 6, 0, 6.283); ctx.fill();
  }
  ctx.fillStyle = '#ffd54f';
  ctx.beginPath(); ctx.arc(0, 0, 24, 0, 6.283); ctx.fill();
  ctx.fillStyle = '#7c4a12';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('GP', 0, 1);
  ctx.restore();
};

// String lanterns overhead — drawn after the karts for a canopy feel.
PMG.drawOverhead = function (ctx, view, time) {
  const colors = ['#ffb74d', '#ff8ac2', '#4fe3c1', '#ffd54f', '#8f7bff'];
  for (const str of PMG.lanternStrings) {
    const mx = (str.ax + str.bx) / 2, my = (str.ay + str.by) / 2;
    if (mx < view.x - 220 || mx > view.x + view.w + 220 || my < view.y - 220 || my > view.y + view.h + 220) continue;
    ctx.strokeStyle = 'rgba(15,10,40,0.65)'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(str.ax, str.ay);
    ctx.quadraticCurveTo(mx, my + 26, str.bx, str.by);
    ctx.stroke();
    for (let i = 1; i < 9; i++) {
      const t = i / 9;
      const x = PMG.lerp(PMG.lerp(str.ax, mx, t), PMG.lerp(mx, str.bx, t), t);
      const y = PMG.lerp(PMG.lerp(str.ay, my + 26, t), PMG.lerp(my + 26, str.by, t), t);
      const sway = Math.sin(time * 1.6 + str.phase + i) * 2;
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath(); ctx.ellipse(x + sway, y + 8, 7, 9, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(255,246,220,0.9)';
      ctx.beginPath(); ctx.arc(x + sway - 2, y + 5, 2.4, 0, 6.283); ctx.fill();
    }
  }
};
