// Pasar Malam GP — race flow, input, camera, sound and demo scenes.
// Top-down kart racing around an Indonesian night market: 8 karts, 3 laps,
// drift-boosts, item boxes and a lantern-lit alley shortcut.
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let W = 1280, H = 720;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.dataset.dpr = dpr;
}
window.addEventListener('resize', resize);
resize();

// ---- Tiny WebAudio bleeps (no audio files) ---------------------------------
PMG.sound = (() => {
  let ac = null;
  function tone(freq, dur, type, vol, slideTo) {
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'square';
      o.frequency.setValueAtTime(freq, ac.currentTime);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + dur);
      g.gain.setValueAtTime(vol || 0.05, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
      o.connect(g).connect(ac.destination);
      o.start(); o.stop(ac.currentTime + dur);
    } catch (e) { /* sound is optional */ }
  }
  return {
    count: () => tone(440, 0.16, 'square', 0.06),
    go: () => tone(880, 0.4, 'square', 0.07),
    pickup: () => { tone(740, 0.09, 'sine', 0.07); setTimeout(() => tone(1180, 0.12, 'sine', 0.07), 70); },
    boost: () => tone(300, 0.45, 'sawtooth', 0.045, 980),
    drop: () => tone(520, 0.18, 'sine', 0.06, 180),
    shield: () => tone(660, 0.25, 'sine', 0.06, 990),
    shieldPop: () => tone(990, 0.2, 'triangle', 0.07, 440),
    spin: () => tone(700, 0.5, 'square', 0.05, 140),
    bump: () => tone(140, 0.12, 'square', 0.06),
    lap: () => { tone(880, 0.12, 'sine', 0.07); setTimeout(() => tone(1320, 0.18, 'sine', 0.07), 110); },
    finish: () => [660, 880, 990, 1320].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'triangle', 0.08), i * 150)),
  };
})();

// ---- Race state --------------------------------------------------------------
const params = new URLSearchParams(location.search);
const DEMO = params.get('demo') === '1';
const SCENE = params.get('scene') || 'race';

const state = {
  phase: 'title', // title | countdown | race | finished
  karts: PMG.KART_DEFS.map((def, i) => PMG.makeKart(def, i, i === 0)),
  boxes: PMG.makeItemBoxes(),
  hazards: [],
  rng: PMG.makeRng(DEMO ? 424242 : (Math.random() * 1e9) | 0),
  totalLaps: 3,
  raceTime: 0, countdown: 0, goTime: 0, lastCount: 4,
  banner: '', bannerTime: 0,
  finalPosition: 0,
  time: 0,
};
state.karts.forEach((kart, i) => {
  kart.aiOffset = [-34, 30, -14, 40, -42, 12, -24, 36][i];
  kart.aiSkill = [1, 0.985, 0.975, 0.99, 0.965, 0.98, 0.955, 0.97][i];
});
state.standings = () => [...state.karts].sort((a, b) =>
  (b.finished - a.finished) || (a.finished && b.finished ? a.finishTime - b.finishTime : b.progress - a.progress));
state.positionOf = (kart) => state.standings().indexOf(kart) + 1;
state.onLap = function (kart) {
  if (kart.lap > state.totalLaps && !kart.finished) {
    kart.finished = true;
    kart.finishTime = state.raceTime;
    if (kart.isPlayer) {
      state.finalPosition = state.positionOf(kart);
      state.phase = 'finished';
      PMG.sound.finish();
      statusEl.textContent = `Finished P${state.finalPosition} of 8 in ${PMG.formatTime(kart.finishTime)}`;
    }
  } else if (kart.isPlayer && state.phase === 'race') {
    state.banner = kart.lap === state.totalLaps ? 'FINAL LAP!' : `LAP ${kart.lap}`;
    state.bannerTime = 1.8;
    PMG.sound.lap();
    statusEl.textContent = `Lap ${kart.lap} of ${state.totalLaps}, position ${state.positionOf(kart)} of 8`;
  }
};

function resetRace() {
  PMG.placeGrid(state.karts);
  state.boxes = PMG.makeItemBoxes();
  state.hazards = [];
  PMG.particles = [];
  state.raceTime = 0;
  state.banner = ''; state.bannerTime = 0;
  state.finalPosition = 0;
}
function startCountdown() {
  resetRace();
  state.phase = 'countdown';
  state.countdown = 3.6;
  state.lastCount = 4;
  state.goTime = 0;
}
resetRace();

// ---- Input -------------------------------------------------------------------
const keys = {};
let itemQueued = false;
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.code === 'KeyE' || e.code === 'Enter' && state.phase === 'race') itemQueued = true;
  if (e.code === 'Enter') {
    if (state.phase === 'title' || state.phase === 'finished') startCountdown();
  }
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
canvas.addEventListener('pointerdown', () => {
  if (state.phase === 'title' || state.phase === 'finished') startCountdown();
  else itemQueued = true;
});
function playerInput() {
  const up = keys.ArrowUp || keys.KeyW, down = keys.ArrowDown || keys.KeyS;
  const left = keys.ArrowLeft || keys.KeyA, right = keys.ArrowRight || keys.KeyD;
  return {
    throttle: up ? 1 : down ? -0.8 : 0,
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    drift: !!(keys.ShiftLeft || keys.ShiftRight || keys.Space),
  };
}

// ---- Demo / autopilot scenes (deterministic, for screenshots) ---------------
function stageKart(kart, progress, lateral, speed) {
  const p = PMG.pointAt(progress, lateral);
  kart.x = p.x; kart.y = p.y;
  kart.angle = Math.atan2(p.ty, p.tx);
  kart.vx = p.tx * speed; kart.vy = p.ty * speed;
  const near = PMG.nearest(kart.x, kart.y, p.index);
  kart.hint = near.index; kart.s = near.s; kart.lateral = near.lateral;
  kart.lapBase = Math.floor(progress / PMG.trackLength) * PMG.trackLength;
  kart.progress = kart.lapBase + kart.s;
  kart.lap = Math.floor(progress / PMG.trackLength) + 1;
}
function setupDemo(scene) {
  const L = PMG.trackLength;
  if (scene === 'grid') {
    startCountdown();
    state.countdown = 1.55; // shows "2" over the full grid
    return;
  }
  if (scene === 'finish') {
    const order = [0, 3, 1, 5, 2, 7, 4, 6];
    order.forEach((kartIdx, place) => {
      const kart = state.karts[kartIdx];
      stageKart(kart, 3 * L + 130 - place * 55, place % 2 ? 34 : -34, 0);
      kart.finished = place < 5;
      kart.finishTime = 148.2 + place * 2.7;
      kart.lap = 4;
    });
    state.raceTime = 148.2;
    state.finalPosition = 1;
    state.phase = 'finished';
    return;
  }
  // race / item: mid-race pack, player P3 on lap 2 heading for item boxes.
  const base = (scene === 'item' ? 0.50 : 0.285) * L + L; // lap 2
  const offsets = [0, 150, -120, 70, -230, -330, -450, -580];
  const laterals = [0, -36, 34, 30, -30, 38, -38, 10];
  state.karts.forEach((kart, i) => stageKart(kart, base + offsets[i], laterals[i], 385));
  state.raceTime = 74.6;
  state.phase = 'race';
  state.goTime = 0;
  if (scene === 'race') {
    state.karts[0].item = 'sambal';
  } else {
    const player = state.karts[0];
    player.boostTime = 1.6;
    player.shield = true;
    const ahead = PMG.pointAt(base + 210, -18);
    state.hazards.push({ x: ahead.x, y: ahead.y, owner: state.karts[3], age: 5, life: 25 });
    const behind = PMG.pointAt(base - 95, 40);
    state.hazards.push({ x: behind.x, y: behind.y, owner: player, age: 5, life: 25 });
    state.banner = 'SAMBAL BOOST!';
    state.bannerTime = 2.5;
  }
}
if (DEMO) setupDemo(SCENE);

// ---- Simulation ---------------------------------------------------------------
function update(dt) {
  state.time += dt;
  if (state.bannerTime > 0) state.bannerTime -= dt;
  if (state.goTime > 0) state.goTime -= dt;

  if (state.phase === 'countdown') {
    if (!DEMO) {
      state.countdown -= dt;
      const c = Math.ceil(state.countdown);
      if (c !== state.lastCount && c >= 1 && c <= 3) { state.lastCount = c; PMG.sound.count(); }
      if (state.countdown <= 0) {
        state.phase = 'race';
        state.goTime = 0.9;
        PMG.sound.go();
        statusEl.textContent = 'Race started, lap 1 of 3';
      }
    }
    PMG.updateParticles(dt);
    return;
  }
  if (state.phase === 'title') { PMG.updateParticles(dt); return; }

  // race or finished: everyone keeps driving; finished AI cruise home.
  if (state.phase === 'race') state.raceTime += dt;
  const player = state.karts[0];
  for (const kart of state.karts) {
    let input;
    if (kart.isPlayer && !DEMO && state.phase === 'race') {
      input = playerInput();
      if (itemQueued) { PMG.useItem(state, kart); itemQueued = false; }
    } else {
      input = PMG.aiInput(kart, player, dt, state.time);
      if (kart.finished) input.throttle *= 0.55;
      if (!kart.isPlayer) PMG.aiItemLogic(state, kart, dt);
    }
    PMG.updateKart(kart, input, dt, state);
    PMG.kartEffects(kart, state.rng);
  }
  // Soft kart-to-kart bumps.
  for (let i = 0; i < state.karts.length; i++) {
    for (let j = i + 1; j < state.karts.length; j++) {
      const a = state.karts[i], b = state.karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 34) {
        const push = (34 - d) / 2, ux = dx / d, uy = dy / d;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
      }
    }
  }
  PMG.updateItems(state, dt);
  PMG.updateParticles(dt);
  // Keep the item demo scene lively for its screenshot.
  if (DEMO && SCENE === 'item' && player.boostTime < 0.5) player.boostTime = 1.4;
}

// ---- Rendering ------------------------------------------------------------------
function render() {
  const dpr = Number(canvas.dataset.dpr || 1);
  const player = state.karts[0];
  const zoom = PMG.clamp(Math.min(W / 1180, H / 740), 0.5, 1.12);
  let camX, camY;
  if (state.phase === 'title') {
    // Slow orbit over the ferris wheel behind the title.
    camX = PMG.wheel.x + Math.cos(state.time * 0.08) * 260;
    camY = PMG.wheel.y + Math.sin(state.time * 0.08) * 180;
  } else {
    camX = player.x + player.vx * 0.32;
    camY = player.y + player.vy * 0.32;
  }
  const view = { x: camX - W / zoom / 2, y: camY - H / zoom / 2, w: W / zoom, h: H / zoom };
  ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * (W / 2 - camX * zoom), dpr * (H / 2 - camY * zoom));
  PMG.drawGround(ctx, view, state.time);
  PMG.drawItemBoxes(ctx, state.boxes, state.time);
  PMG.drawHazards(ctx, state.hazards, state.time);
  PMG.drawParticles(ctx);
  const sorted = [...state.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) PMG.drawKart(ctx, kart, state.time);
  PMG.drawOverhead(ctx, view, state.time);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (state.phase === 'title') PMG.drawTitle(ctx, state, W, H, state.time);
  else {
    PMG.drawHud(ctx, state, W, H);
    if (state.phase === 'countdown' || state.goTime > 0) PMG.drawCountdown(ctx, state, W, H);
    if (state.phase === 'finished') PMG.drawResults(ctx, state, W, H);
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 1 / 30);
  last = now;
  update(dt / 2);
  update(dt / 2);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Exposed for headless verification (autopilot completion checks).
window.PMG_STATE = state;
