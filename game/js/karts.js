// Pasar Malam GP — karts: physics, drift-boost, AI drivers, rendering.
'use strict';

PMG.KART_DEFS = [
  { name: 'YOU', color: '#ffd54f', dark: '#c4901a', helmet: '#e84393' },
  { name: 'SARI', color: '#e84393', dark: '#a81e63', helmet: '#fdf6e3' },
  { name: 'BIMO', color: '#12b5a5', dark: '#0a7a6e', helmet: '#ffd54f' },
  { name: 'RINA', color: '#7c4dff', dark: '#4a2bb3', helmet: '#4fe3c1' },
  { name: 'AGUS', color: '#ef5350', dark: '#b02a27', helmet: '#fdf6e3' },
  { name: 'DEWI', color: '#26a6d8', dark: '#156a8f', helmet: '#ff8ac2' },
  { name: 'JOKO', color: '#9ccc3c', dark: '#5f8a1d', helmet: '#33305e' },
  { name: 'MAYA', color: '#ff8a3c', dark: '#c75a14', helmet: '#12b5a5' },
];

PMG.makeKart = function (def, index, isPlayer) {
  return {
    def, index, isPlayer,
    x: 0, y: 0, angle: 0, vx: 0, vy: 0,
    hint: 0, s: 0, lateral: 0, progress: 0, lapBase: 0, lap: 1, finished: false, finishTime: 0,
    drifting: false, driftCharge: 0, boostTime: 0, spinTime: 0, shield: false,
    item: null, offTrack: false, aiOffset: 0, aiSkill: 1, wheelSpin: 0,
  };
};

// Place the field on the starting grid behind the line (s = 0), two abreast.
PMG.placeGrid = function (karts) {
  karts.forEach((kart, i) => {
    const row = Math.floor(i / 2), col = i % 2;
    const p = PMG.pointAt(-70 - row * 64, col === 0 ? -38 : 38);
    kart.x = p.x; kart.y = p.y;
    kart.angle = Math.atan2(p.ty, p.tx);
    kart.vx = kart.vy = 0;
    const near = PMG.nearest(kart.x, kart.y, p.index);
    kart.hint = near.index; kart.s = near.s; kart.lateral = near.lateral;
    kart.lapBase = -PMG.trackLength;
    kart.progress = kart.lapBase + kart.s;
    kart.lap = 1; kart.finished = false; kart.item = null;
    kart.drifting = false; kart.driftCharge = 0; kart.boostTime = 0;
    kart.spinTime = 0; kart.shield = false;
  });
};

const MAX_SPEED = 430;      // px/s on the racing surface
const BOOST_SPEED = 590;
const ACCEL = 340;

// input: {throttle -1..1, steer -1..1, drift bool}
PMG.updateKart = function (kart, input, dt, race) {
  const near = PMG.nearest(kart.x, kart.y, kart.hint);
  kart.hint = near.index; kart.s = near.s; kart.lateral = near.lateral;
  kart.offTrack = !PMG.onDrivable(kart.x, kart.y, near);

  if (kart.spinTime > 0) {
    kart.spinTime -= dt;
    kart.angle += dt * 11;
    kart.vx *= Math.pow(0.12, dt); kart.vy *= Math.pow(0.12, dt);
    kart.x += kart.vx * dt; kart.y += kart.vy * dt;
    return;
  }

  const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
  const forwardSpeed = kart.vx * fx + kart.vy * fy;
  const speedRatio = PMG.clamp(Math.abs(forwardSpeed) / MAX_SPEED, 0, 1);

  // Steering: sharper while drifting, useless at a standstill.
  const wantDrift = input.drift && Math.abs(input.steer) > 0.1 && forwardSpeed > 150;
  if (wantDrift && !kart.drifting) { kart.drifting = true; kart.driftDir = Math.sign(input.steer); }
  if (kart.drifting && (!input.drift || forwardSpeed < 110)) {
    kart.drifting = false;
    if (kart.driftCharge > 0.45) {
      kart.boostTime = Math.max(kart.boostTime, 0.55 + kart.driftCharge * 0.8);
      if (kart.isPlayer) PMG.sound && PMG.sound.boost();
    }
    kart.driftCharge = 0;
  }
  const turnRate = (kart.drifting ? 2.65 : 1.95) * PMG.clamp(speedRatio * 1.7, 0, 1);
  kart.angle += input.steer * turnRate * dt * (forwardSpeed < 0 ? -1 : 1);
  if (kart.drifting) kart.driftCharge = Math.min(1.4, kart.driftCharge + dt);

  // Grip: velocity is pulled toward the facing direction; drifting loosens it.
  const grip = kart.drifting ? 2.1 : 7.5;
  const targetVx = fx * forwardSpeed, targetVy = fy * forwardSpeed;
  const blend = 1 - Math.exp(-grip * dt);
  kart.vx += (targetVx - kart.vx) * blend;
  kart.vy += (targetVy - kart.vy) * blend;

  // Engine, boost and surface drag.
  let cap = kart.boostTime > 0 ? BOOST_SPEED : MAX_SPEED;
  if (kart.offTrack) cap = Math.min(cap, 175);
  if (kart.boostTime > 0) kart.boostTime -= dt;
  const nfx = Math.cos(kart.angle), nfy = Math.sin(kart.angle);
  if (input.throttle > 0) {
    const push = ACCEL * (kart.boostTime > 0 ? 1.5 : 1) * dt;
    kart.vx += nfx * push; kart.vy += nfy * push;
  } else if (input.throttle < 0) {
    kart.vx -= nfx * 300 * dt; kart.vy -= nfy * 300 * dt;
  }
  const drag = kart.offTrack ? 1.9 : 0.55;
  const dragF = Math.exp(-drag * dt);
  kart.vx *= dragF; kart.vy *= dragF;
  const speed = Math.hypot(kart.vx, kart.vy);
  if (speed > cap) { kart.vx *= cap / speed; kart.vy *= cap / speed; }
  // Reverse is for recovering, not for racing backwards: cap it hard.
  const fwdNow = kart.vx * nfx + kart.vy * nfy;
  if (fwdNow < -130) {
    kart.vx -= nfx * (fwdNow + 130);
    kart.vy -= nfy * (fwdNow + 130);
  }

  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.wheelSpin += forwardSpeed * dt * 0.09;

  // Lantern posts in the alley are solid.
  for (const post of PMG.shortcutPosts) {
    const dx = kart.x - post.x, dy = kart.y - post.y;
    const d = Math.hypot(dx, dy), min = post.r + 15;
    if (d > 0.01 && d < min) {
      kart.x = post.x + (dx / d) * min;
      kart.y = post.y + (dy / d) * min;
      kart.vx *= 0.45; kart.vy *= 0.45;
      if (kart.isPlayer) PMG.sound && PMG.sound.bump();
    }
  }
  // Keep everyone inside the world.
  kart.x = PMG.clamp(kart.x, 30, PMG.WORLD.w - 30);
  kart.y = PMG.clamp(kart.y, 30, PMG.WORLD.h - 30);

  // Race progress: lap base + arc length, with wrap detection at the line.
  // (Accumulating per-frame deltas desyncs when the nearest-sample hint
  // jumps, which once sent AI karts chasing a target behind them.)
  const after = PMG.nearest(kart.x, kart.y, kart.hint);
  kart.hint = after.index;
  const L = PMG.trackLength;
  if (kart.s > L * 0.75 && after.s < L * 0.25) kart.lapBase += L;
  else if (kart.s < L * 0.25 && after.s > L * 0.75) kart.lapBase -= L;
  kart.s = after.s; kart.lateral = after.lateral;
  kart.progress = kart.lapBase + kart.s;
  const newLap = Math.floor(kart.progress / PMG.trackLength) + 1;
  if (newLap !== kart.lap) {
    kart.lap = newLap;
    if (race) race.onLap(kart);
  }
};

// AI: chase a lookahead point on the racing line with a personal offset,
// easing off for corners and rubber-banding gently toward the player.
PMG.aiInput = function (kart, player, dt, time) {
  const speed = Math.hypot(kart.vx, kart.vy);
  const lookahead = 120 + speed * 0.42;
  const wobble = Math.sin(time * 0.35 + kart.index * 2.1) * 16;
  const target = PMG.pointAt(kart.progress + lookahead, kart.aiOffset + wobble);
  const desired = Math.atan2(target.y - kart.y, target.x - kart.x);
  let diff = (desired - kart.angle) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  const steer = PMG.clamp(diff * 2.4, -1, 1);
  // Wrong-way recovery (e.g. after a durian spin): at low speed, swing the
  // nose back toward the racing line instead of driving the circuit backwards.
  if (Math.abs(diff) > 0.95 && speed < 90) {
    kart.angle = PMG.angleLerp(kart.angle, desired, Math.min(1, dt * 3.2));
    return { throttle: 0.65, steer: 0, drift: false };
  }
  if (Math.abs(diff) > 1.95) {
    // Facing backwards at speed: brake to a stop, then low-speed recovery turns us.
    const fwd = kart.vx * Math.cos(kart.angle) + kart.vy * Math.sin(kart.angle);
    return { throttle: fwd > 30 ? -0.9 : 0, steer: Math.sign(diff), drift: false };
  }
  let throttle = Math.abs(diff) > 0.85 ? 0.25 : 1;
  // Rubber-band: a touch faster when behind the player, slower when ahead.
  const gap = player.progress - kart.progress;
  const band = PMG.clamp(gap / 2600, -0.07, 0.09);
  throttle *= kart.aiSkill + band;
  const drift = Math.abs(diff) > 0.62 && Math.abs(diff) < 1.05 && speed > 260;
  return { throttle, steer, drift };
};

// ---- Particles (drift smoke, boost flames, pickup sparkles) ---------------
PMG.particles = [];
PMG.spawnParticle = function (x, y, vx, vy, life, size, color, grow) {
  if (PMG.particles.length > 420) PMG.particles.shift();
  PMG.particles.push({ x, y, vx, vy, life, maxLife: life, size, color, grow: grow || 0 });
};
PMG.updateParticles = function (dt) {
  for (let i = PMG.particles.length - 1; i >= 0; i--) {
    const p = PMG.particles[i];
    p.life -= dt;
    if (p.life <= 0) { PMG.particles.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= Math.exp(-1.6 * dt); p.vy *= Math.exp(-1.6 * dt);
    p.size += p.grow * dt;
  }
};
PMG.drawParticles = function (ctx) {
  for (const p of PMG.particles) {
    ctx.globalAlpha = PMG.clamp(p.life / p.maxLife, 0, 1) * 0.85;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.5, p.size), 0, 6.283); ctx.fill();
  }
  ctx.globalAlpha = 1;
};

// Exhaust effects driven by kart state, called once per frame per kart.
PMG.kartEffects = function (kart, rng) {
  const bx = kart.x - Math.cos(kart.angle) * 20;
  const by = kart.y - Math.sin(kart.angle) * 20;
  if (kart.boostTime > 0) {
    const spread = (rng() - 0.5) * 0.5;
    const a = kart.angle + Math.PI + spread;
    PMG.spawnParticle(bx, by, Math.cos(a) * 260, Math.sin(a) * 260,
      0.32, 9 + rng() * 7, rng() < 0.5 ? '#ff7043' : '#ffd54f', -14);
  } else if (kart.drifting) {
    const boostReady = kart.driftCharge > 0.45;
    PMG.spawnParticle(bx, by, (rng() - 0.5) * 60, (rng() - 0.5) * 60,
      0.55, 6 + rng() * 5, boostReady ? '#4fe3c1' : '#cfc8ff', 16);
    // Once the drift can pay out a boost, throw a second gold spark off the
    // rear tyre so the release moment is readable without watching the HUD.
    if (boostReady) {
      const kick = kart.angle + Math.PI + (rng() - 0.5) * 0.9;
      PMG.spawnParticle(bx, by, Math.cos(kick) * 150, Math.sin(kick) * 150,
        0.28, 3 + rng() * 3, '#ffd54f', -6);
    }
  }
};

// ---- Kart rendering ---------------------------------------------------------
PMG.drawKart = function (ctx, kart, time) {
  const { color, dark, helmet } = kart.def;
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Soft shadow.
  ctx.fillStyle = 'rgba(8,5,30,0.45)';
  ctx.beginPath(); ctx.ellipse(3, 6, 24, 15, kart.angle, 0, 6.283); ctx.fill();
  ctx.rotate(kart.angle);
  // Wheels.
  ctx.fillStyle = '#191430';
  for (const [wx, wy] of [[13, -15], [13, 15], [-14, -15], [-14, 15]]) {
    ctx.save(); ctx.translate(wx, wy);
    ctx.fillRect(-7, -4.5, 14, 9);
    ctx.fillStyle = '#4a4378'; ctx.fillRect(-2, -4.5, 4, 9);
    ctx.restore(); ctx.fillStyle = '#191430';
  }
  // Body: rounded nose, side pods, rear wing.
  ctx.fillStyle = dark;
  ctx.beginPath(); ctx.ellipse(-2, 0, 23, 15, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.ellipse(0, 0, 22, 13.5, 0, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.ellipse(12, 0, 13, 8.5, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = '#fdf6e3';
  ctx.fillRect(-4, -3, 20, 6); // racing stripe
  ctx.fillStyle = dark;
  ctx.fillRect(-24, -16, 7, 32); // rear wing
  ctx.fillStyle = color;
  ctx.fillRect(-24, -16, 7, 6); ctx.fillRect(-24, 10, 7, 6);
  // Seat and driver.
  ctx.fillStyle = '#241b4e';
  ctx.beginPath(); ctx.ellipse(-6, 0, 10, 9, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = helmet;
  ctx.beginPath(); ctx.arc(-5, 0, 8.5, 0, 6.283); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(-2.5, -3, 3, 0, 6.283); ctx.fill();
  ctx.fillStyle = '#241b4e';
  ctx.fillRect(0, -5.5, 4, 11); // visor
  // Steering wheel.
  ctx.strokeStyle = '#191430'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(6, 0, 5, 0, 6.283); ctx.stroke();
  ctx.restore();

  // Name tag + player marker + shield bubble, always upright.
  ctx.save();
  ctx.translate(kart.x, kart.y);
  if (kart.shield) {
    const pulse = 30 + Math.sin(time * 5) * 2.5;
    ctx.strokeStyle = 'rgba(120,230,255,0.9)'; ctx.lineWidth = 3;
    ctx.fillStyle = 'rgba(120,230,255,0.14)';
    ctx.beginPath(); ctx.arc(0, 0, pulse, 0, 6.283); ctx.fill(); ctx.stroke();
  }
  if (kart.isPlayer) {
    const bob = Math.sin(time * 4) * 3;
    ctx.fillStyle = '#ffd54f';
    ctx.beginPath();
    ctx.moveTo(0, -34 + bob); ctx.lineTo(-8, -46 + bob); ctx.lineTo(8, -46 + bob);
    ctx.closePath(); ctx.fill();
  }
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(10,6,36,0.55)';
  const label = kart.def.name;
  const w = ctx.measureText(label).width + 10;
  ctx.beginPath(); ctx.roundRect(-w / 2, 20, w, 16, 8); ctx.fill();
  ctx.fillStyle = kart.isPlayer ? '#ffd54f' : '#f4efff';
  ctx.fillText(label, 0, 32);
  ctx.restore();
};
