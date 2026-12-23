// Pasar Malam GP — HUD: lap, position, item slot, speed, minimap, banners.
'use strict';

function panel(ctx, x, y, w, h, r) {
  ctx.fillStyle = 'rgba(16,10,48,0.72)';
  ctx.strokeStyle = 'rgba(255,196,86,0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r || 14); ctx.fill(); ctx.stroke();
}
function hudText(ctx, text, x, y, size, color, align) {
  ctx.font = `900 ${size}px system-ui, sans-serif`;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, size / 9);
  ctx.strokeStyle = 'rgba(10,6,36,0.9)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}
PMG.formatTime = function (sec) {
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
};

PMG.drawHud = function (ctx, state, W, H) {
  const player = state.karts[0];
  const pos = state.positionOf(player);

  // Lap + position, top-left.
  panel(ctx, 18, 16, 252, 96);
  hudText(ctx, `LAP ${Math.min(player.lap, state.totalLaps)}/${state.totalLaps}`, 36, 46, 40, '#fff7e0');
  hudText(ctx, `POS ${pos}/8`, 36, 90, 30, '#ffd54f');

  // Race timer, top-center.
  panel(ctx, W / 2 - 92, 16, 184, 52);
  hudText(ctx, PMG.formatTime(state.raceTime), W / 2, 43, 30, '#fff7e0', 'center');

  // Item slot, top-right.
  panel(ctx, W - 196, 16, 178, 96);
  hudText(ctx, 'ITEM [E]', W - 178, 36, 16, '#cfc8ff');
  if (player.item) {
    const def = PMG.ITEMS[player.item];
    ctx.font = '40px system-ui, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(def.icon, W - 182, 78);
    hudText(ctx, def.name.split(' ')[0], W - 128, 66, 24, def.color);
    hudText(ctx, def.name.split(' ')[1] || '', W - 128, 92, 24, def.color);
  } else {
    hudText(ctx, '— empty —', W - 178, 76, 22, '#8f86c9');
  }

  // Speed bar, bottom-left.
  const speed = Math.hypot(player.vx, player.vy);
  panel(ctx, 18, H - 76, 280, 58);
  hudText(ctx, 'SPEED', 36, H - 47, 17, '#cfc8ff');
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(112, H - 58, 164, 22, 11); ctx.fill();
  const frac = PMG.clamp(speed / 590, 0, 1);
  const grad = ctx.createLinearGradient(112, 0, 276, 0);
  grad.addColorStop(0, '#12b5a5'); grad.addColorStop(0.65, '#ffd54f'); grad.addColorStop(1, '#ff5252');
  ctx.fillStyle = grad;
  if (frac > 0.02) { ctx.beginPath(); ctx.roundRect(112, H - 58, 164 * frac, 22, 11); ctx.fill(); }
  if (player.boostTime > 0) hudText(ctx, 'BOOST!', 36, H - 96, 26, '#ff8a3c');
  else if (player.drifting && player.driftCharge > 0.45) hudText(ctx, 'RELEASE FOR BOOST', 36, H - 96, 22, '#4fe3c1');

  PMG.drawMinimap(ctx, state, W, H);

  // Controls hint, bottom-center (fades once racing is underway).
  if (state.raceTime < 9 && state.phase === 'race') {
    hudText(ctx, 'Arrows / WASD drive · Shift drift · E item', W / 2, H - 30, 20,
      'rgba(244,239,255,0.92)', 'center');
  }
  // Event banner.
  if (state.bannerTime > 0 && state.banner) {
    const a = PMG.clamp(state.bannerTime, 0, 1);
    ctx.globalAlpha = a;
    hudText(ctx, state.banner, W / 2, 118, 34, '#ffd54f', 'center');
    ctx.globalAlpha = 1;
  }
};

PMG.drawMinimap = function (ctx, state, W, H) {
  const mw = 218, mh = 162, x0 = W - mw - 18, y0 = H - mh - 18;
  panel(ctx, x0, y0, mw, mh);
  const sx = (mw - 24) / PMG.WORLD.w, sy = (mh - 24) / PMG.WORLD.h;
  const px = (x) => x0 + 12 + x * sx, py = (y) => y0 + 12 + y * sy;
  ctx.strokeStyle = 'rgba(244,233,216,0.85)';
  ctx.lineWidth = 5; ctx.lineJoin = 'round';
  ctx.beginPath();
  PMG.samples.forEach((p, i) => { if (i % 6) return; const X = px(p.x), Y = py(p.y); i === 0 ? ctx.moveTo(X, Y) : ctx.lineTo(X, Y); });
  ctx.closePath(); ctx.stroke();
  // Shortcut hint on the map.
  ctx.strokeStyle = 'rgba(255,196,86,0.9)'; ctx.lineWidth = 3;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(px(PMG.shortcut.ax), py(PMG.shortcut.ay));
  ctx.lineTo(px(PMG.shortcut.bx), py(PMG.shortcut.by));
  ctx.stroke(); ctx.setLineDash([]);
  for (const kart of state.karts) {
    ctx.fillStyle = kart.def.color;
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(10,6,36,0.8)';
    ctx.lineWidth = kart.isPlayer ? 3 : 1.5;
    ctx.beginPath(); ctx.arc(px(kart.x), py(kart.y), kart.isPlayer ? 7 : 5, 0, 6.283);
    ctx.fill(); ctx.stroke();
  }
};

PMG.drawCountdown = function (ctx, state, W, H) {
  const t = state.countdown; // 3.6 .. 0, GO shown briefly after
  let label = null, color = '#ffd54f';
  if (t > 0) label = String(Math.ceil(t));
  else if (state.goTime > 0) { label = 'GO!'; color = '#4fe3c1'; }
  if (!label) return;
  const frac = t > 0 ? 1 - (t % 1) : 1;
  const size = 150 + frac * 40;
  ctx.save();
  ctx.globalAlpha = t > 0 ? 0.55 + frac * 0.45 : PMG.clamp(state.goTime, 0, 1);
  hudText(ctx, label, W / 2, H / 2 - 60, size, color, 'center');
  ctx.restore();
  if (t > 0) hudText(ctx, 'PASAR MALAM GP', W / 2, 96, 44, '#fff7e0', 'center');
};

PMG.drawTitle = function (ctx, state, W, H, time) {
  ctx.fillStyle = 'rgba(12,8,42,0.45)';
  ctx.fillRect(0, 0, W, H);
  hudText(ctx, 'PASAR MALAM GP', W / 2, H / 2 - 150, 84, '#ffd54f', 'center');
  hudText(ctx, 'Night-market kart grand prix · 3 laps · 8 karts', W / 2, H / 2 - 88, 28, '#f4efff', 'center');
  const lines = [
    'Drive: Arrow keys or WASD      Drift: Shift / Space (release for boost)',
    'Item: E or mouse click      Items: Sambal Boost · Durian Drop · Es Teh Shield',
    'Tip: the lantern alley on the east side cuts the corner — if you dare.',
  ];
  lines.forEach((line, i) => hudText(ctx, line, W / 2, H / 2 - 18 + i * 40, 23, '#cfc8ff', 'center'));
  if (Math.sin(time * 3.2) > -0.35) {
    hudText(ctx, 'Press ENTER or click to race', W / 2, H / 2 + 128, 36, '#4fe3c1', 'center');
  }
};

PMG.drawResults = function (ctx, state, W, H) {
  ctx.fillStyle = 'rgba(12,8,42,0.55)';
  ctx.fillRect(0, 0, W, H);
  const playerPos = state.finalPosition;
  const headline = playerPos === 1 ? '🏆 YOU WIN THE PASAR MALAM GP!' : `FINISH — P${playerPos} of 8`;
  hudText(ctx, headline, W / 2, 108, 44, playerPos === 1 ? '#ffd54f' : '#fff7e0', 'center');
  hudText(ctx, `Your time ${PMG.formatTime(state.karts[0].finishTime)}`, W / 2, 156, 28, '#cfc8ff', 'center');
  const rows = state.standings();
  const x0 = W / 2 - 230, y0 = 196, rowH = 44;
  panel(ctx, x0, y0, 460, rows.length * rowH + 24, 18);
  rows.forEach((kart, i) => {
    const y = y0 + 34 + i * rowH;
    ctx.fillStyle = kart.def.color;
    ctx.beginPath(); ctx.arc(x0 + 42, y, 13, 0, 6.283); ctx.fill();
    hudText(ctx, `${i + 1}.`, x0 + 72, y, 27, '#ffd54f');
    hudText(ctx, kart.def.name, x0 + 122, y, 27, kart.isPlayer ? '#ffd54f' : '#f4efff');
    const note = kart.finished ? PMG.formatTime(kart.finishTime) : `lap ${Math.min(kart.lap, state.totalLaps)}`;
    hudText(ctx, note, x0 + 430, y, 24, '#cfc8ff', 'right');
  });
  hudText(ctx, 'Press ENTER to race again', W / 2, y0 + rows.length * rowH + 62, 28, '#4fe3c1', 'center');
};
