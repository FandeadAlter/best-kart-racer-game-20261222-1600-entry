// Pasar Malam GP — item boxes and the three night-market items:
// Sambal Boost (fiery speed), Durian Drop (spiky hazard), Es Teh Shield.
'use strict';

PMG.ITEMS = {
  sambal: { name: 'SAMBAL BOOST', icon: '🌶', color: '#ff5252' },
  durian: { name: 'DURIAN DROP', icon: '🦔', color: '#9ccc3c' },
  esteh: { name: 'ES TEH SHIELD', icon: '🧋', color: '#4fc3f7' },
};
const ITEM_KEYS = Object.keys(PMG.ITEMS);

// Rows of glowing crates across the track at a few set places.
PMG.makeItemBoxes = function () {
  const boxes = [];
  const rowsAt = [0.10, 0.30, 0.52, 0.72, 0.90];
  for (const frac of rowsAt) {
    for (const lateral of [-46, 0, 46]) {
      const p = PMG.pointAt(frac * PMG.trackLength, lateral);
      boxes.push({ x: p.x, y: p.y, active: true, respawn: 0, phase: frac * 20 + lateral });
    }
  }
  return boxes;
};

PMG.updateItems = function (state, dt) {
  for (const box of state.boxes) {
    if (!box.active) {
      box.respawn -= dt;
      if (box.respawn <= 0) box.active = true;
      continue;
    }
    for (const kart of state.karts) {
      if (kart.item || kart.finished) continue;
      if (Math.hypot(kart.x - box.x, kart.y - box.y) < 30) {
        box.active = false;
        box.respawn = 6;
        kart.item = ITEM_KEYS[(state.rng() * ITEM_KEYS.length) | 0];
        for (let i = 0; i < 10; i++) {
          const a = state.rng() * 6.283;
          PMG.spawnParticle(box.x, box.y, Math.cos(a) * 120, Math.sin(a) * 120,
            0.45, 4.5, '#ffd54f', -4);
        }
        if (kart.isPlayer) {
          state.banner = PMG.ITEMS[kart.item].name + '  —  press E';
          state.bannerTime = 1.6;
          PMG.sound && PMG.sound.pickup();
        }
        break;
      }
    }
  }
  // Durian hazards: spin whoever touches one (shield eats it instead).
  for (let i = state.hazards.length - 1; i >= 0; i--) {
    const hz = state.hazards[i];
    hz.life -= dt;
    if (hz.life <= 0) { state.hazards.splice(i, 1); continue; }
    for (const kart of state.karts) {
      if (kart === hz.owner && hz.age < 1.2) continue;
      if (kart.spinTime > 0 || kart.finished) continue;
      if (Math.hypot(kart.x - hz.x, kart.y - hz.y) < 27) {
        state.hazards.splice(i, 1);
        if (kart.shield) {
          kart.shield = false;
          if (kart.isPlayer) { state.banner = 'SHIELD BLOCKED THE DURIAN!'; state.bannerTime = 1.6; }
          PMG.sound && PMG.sound.shieldPop();
        } else {
          kart.spinTime = 1.15;
          kart.boostTime = 0;
          if (kart.isPlayer) { state.banner = 'DURIAN! YOU SPUN OUT'; state.bannerTime = 1.6; }
          PMG.sound && PMG.sound.spin();
        }
        for (let j = 0; j < 12; j++) {
          const a = state.rng() * 6.283;
          PMG.spawnParticle(kart.x, kart.y, Math.cos(a) * 150, Math.sin(a) * 150,
            0.5, 5, '#9ccc3c', -5);
        }
        break;
      }
    }
    hz.age += dt;
  }
};

PMG.useItem = function (state, kart) {
  if (!kart.item || kart.finished) return;
  const item = kart.item;
  kart.item = null;
  if (item === 'sambal') {
    kart.boostTime = Math.max(kart.boostTime, 1.7);
    if (kart.isPlayer) PMG.sound && PMG.sound.boost();
  } else if (item === 'durian') {
    const bx = kart.x - Math.cos(kart.angle) * 38;
    const by = kart.y - Math.sin(kart.angle) * 38;
    state.hazards.push({ x: bx, y: by, owner: kart, age: 0, life: 25 });
    if (kart.isPlayer) PMG.sound && PMG.sound.drop();
  } else if (item === 'esteh') {
    kart.shield = true;
    if (kart.isPlayer) PMG.sound && PMG.sound.shield();
  }
};

// AI drivers use items on a simple timer once they hold one.
PMG.aiItemLogic = function (state, kart, dt) {
  if (!kart.item) { kart.itemTimer = 0; return; }
  kart.itemTimer = (kart.itemTimer || 0) + dt;
  if (kart.itemTimer > 1.4 + kart.index * 0.35) PMG.useItem(state, kart);
};

PMG.drawItemBoxes = function (ctx, boxes, time) {
  for (const box of boxes) {
    if (!box.active) continue;
    const bob = Math.sin(time * 3 + box.phase) * 3;
    ctx.save();
    ctx.translate(box.x, box.y + bob);
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 40);
    glow.addColorStop(0, 'rgba(255,213,79,0.5)');
    glow.addColorStop(1, 'rgba(255,213,79,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, 40, 0, 6.283); ctx.fill();
    ctx.rotate(Math.sin(time * 2 + box.phase) * 0.16);
    ctx.fillStyle = '#7c4dff';
    ctx.beginPath(); ctx.roundRect(-16, -16, 32, 32, 7); ctx.fill();
    ctx.fillStyle = '#e84393';
    ctx.beginPath(); ctx.roundRect(-16, -16, 32, 13, 7); ctx.fill();
    ctx.strokeStyle = '#ffd54f'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(-16, -16, 32, 32, 7); ctx.stroke();
    ctx.fillStyle = '#fff7e0';
    ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 2);
    ctx.restore();
  }
};

PMG.drawHazards = function (ctx, hazards, time) {
  for (const hz of hazards) {
    ctx.save();
    ctx.translate(hz.x, hz.y);
    ctx.fillStyle = 'rgba(8,5,30,0.4)';
    ctx.beginPath(); ctx.ellipse(2, 5, 17, 10, 0, 0, 6.283); ctx.fill();
    // Spiky durian shell.
    ctx.fillStyle = '#6d9c2e';
    ctx.beginPath();
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const r = i % 2 ? 11 : 18;
      const px = Math.cos(a) * r, py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#9ccc3c';
    ctx.beginPath(); ctx.arc(0, 0, 10, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#d7e8a8';
    ctx.beginPath(); ctx.arc(-3, -3, 4, 0, 6.283); ctx.fill();
    ctx.restore();
  }
};
