// Lantern Drift — Mist Harbor Kart Cup.
// Top-down kart racing on a sampled centerline: 8 karts, 3 laps, drift boosts,
// lantern-box items (firework / ink / bubble / boost / star), AI rivals with
// mild rubber-banding, countdown grid, standings, minimap and a results table.
import { SAMPLES, N, TRACK_W, START_IDX, BOUNDS, at, nearest, rng } from './track.js';
import { initAudio, setMuted, isMuted, engineSound, sfx, startMusic, stopMusic } from './audio.js';

const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
const W = 1280, H = 800, LAPS = 3;
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrapPi = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const fmt = (t) => { if (!isFinite(t)) return '--:--.-'; const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(1).padStart(4, '0')}`; };
const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

const RACERS = [
  { name: 'You', color: '#ffcf3f', suit: '#e4572e', num: 1 },
  { name: 'Mina', color: '#ef476f', suit: '#7b2d8b', num: 7 },
  { name: 'Bodhi', color: '#06d6a0', suit: '#0b6e4f', num: 3 },
  { name: 'Pippa', color: '#4cc9f0', suit: '#22577a', num: 9 },
  { name: 'Old Ren', color: '#f4845f', suit: '#6d3b47', num: 5 },
  { name: 'Suki', color: '#b388ff', suit: '#4a2c82', num: 2 },
  { name: 'Marco', color: '#90e07a', suit: '#386641', num: 8 },
  { name: 'Wren', color: '#ffd6a5', suit: '#9c6644', num: 4 },
];
const ITEMS = {
  boost: { icon: '⚡', label: 'Boost' }, firework: { icon: '🚀', label: 'Firework' },
  ink: { icon: '🛢', label: 'Ink slick' }, bubble: { icon: '🫧', label: 'Bubble shield' },
  star: { icon: '⭐', label: 'Lantern star' },
};

let phase = 'title';            // title | countdown | racing | paused | finished
let prevPhase = 'title', difficulty = 0;   // 0 friendly, 1 spicy
let karts = [], boxes = [], shots = [], slicks = [], parts = [], skids = [];
let raceTime = 0, countT = 0, countStep = 9, message = '', msgT = 0, shake = 0, simT = 0;
let bestLap = +(localStorage.getItem('lantern-drift-best-lap') || 0) || Infinity;
let bestPos = +(localStorage.getItem('lantern-drift-best-pos') || 0) || 0;
const keys = {}, mouse = { down: false, x: W / 2, y: H / 2 };
const shotPose = new URLSearchParams(location.search).get('shot');

function makeKart(i, gridPos) {
  const row = Math.floor(gridPos / 2), lane = gridPos % 2 ? 46 : -46;
  const p = at(START_IDX - 10 - row * 9, lane);
  return {
    ...RACERS[i], ai: i > 0, x: p.x, y: p.y, angle: p.angle, speed: 0,
    idx: ((START_IDX - 10 - row * 9) % N + N) % N, prog: -10 - row * 9, lap: 1,
    item: null, itemT: 0, boostT: 0, shieldT: 0, starT: 0, spinT: 0, drift: 0, driftDir: 0,
    skill: 0.9 + rng(100 + i)() * 0.14, lanePref: (rng(200 + i)() - 0.5) * 90,
    laneNow: lane, laneT: rng(300 + i)() * 4, finished: 0, lapStart: 0, lastLap: 0, bestLap: Infinity,
    offroad: false, wheel: 0,
  };
}
function resetRace() {
  karts = RACERS.map((_, i) => makeKart(i, i === 0 ? 5 : (i < 5 ? i - 1 + (i > 5 ? 1 : 0) : i)));
  // grid order: rivals fill slots, player starts 6th — a race to win, not a parade
  const order = [1, 2, 3, 4, 5, 0, 6, 7];
  karts = order.map((ri, slot) => makeKart(ri, slot));
  boxes = [];
  for (const f of [0.07, 0.2, 0.34, 0.47, 0.6, 0.73, 0.85])
    for (const lane of [-52, 0, 52]) {
      const p = at(START_IDX + f * N, lane);
      boxes.push({ x: p.x, y: p.y, idx: Math.round(START_IDX + f * N) % N, lane, t: 0 });
    }
  shots = []; slicks = []; parts = []; skids = [];
  raceTime = 0; message = ''; msgT = 0; shake = 0;
}
const player = () => karts.find(k => !k.ai);
function standings() {
  return [...karts].sort((a, b) =>
    (a.finished && b.finished) ? a.finished - b.finished
    : a.finished ? -1 : b.finished ? 1 : b.prog - a.prog);
}
const positionOf = (k) => standings().indexOf(k) + 1;
function say(text, secs = 2.2) { message = text; msgT = secs; }

function rollItem(k) {
  const pos = positionOf(k), r = Math.random();
  if (pos <= 2) return r < 0.45 ? 'ink' : r < 0.8 ? 'bubble' : 'boost';
  if (pos <= 5) return r < 0.34 ? 'firework' : r < 0.62 ? 'boost' : r < 0.84 ? 'bubble' : 'ink';
  return r < 0.3 ? 'star' : r < 0.62 ? 'boost' : r < 0.88 ? 'firework' : 'bubble';
}
function useItem(k) {
  if (!k.item || k.spinT > 0) return;
  const item = k.item; k.item = null;
  if (item === 'boost') { k.boostT = Math.max(k.boostT, 2.1); if (!k.ai) sfx.boost(); }
  if (item === 'bubble') { k.shieldT = 9; if (!k.ai) sfx.shield(); }
  if (item === 'star') { k.starT = 5.5; k.boostT = Math.max(k.boostT, 5.5); if (!k.ai) sfx.fanfare(); }
  if (item === 'ink') {
    slicks.push({ x: k.x - Math.cos(k.angle) * 34, y: k.y - Math.sin(k.angle) * 34, t: 22, owner: k });
    if (!k.ai) say('🛢 Ink slick dropped!', 1.4);
  }
  if (item === 'firework') {
    const ahead = standings().filter(o => o !== k && o.prog > k.prog && o.prog - k.prog < N * 0.35)
      .sort((a, b) => a.prog - b.prog)[0] || null;
    shots.push({ x: k.x + Math.cos(k.angle) * 30, y: k.y + Math.sin(k.angle) * 30,
      angle: k.angle, speed: 760, owner: k, target: ahead, t: 4.5 });
    if (!k.ai) { sfx.firework(); say(ahead ? `🚀 Firework away — chasing ${ahead.name}!` : '🚀 Firework away!', 1.6); }
  }
}
function hitKart(k, by) {
  if (k.starT > 0 || k.finished) return false;
  if (k.shieldT > 0) { k.shieldT = 0; burst(k.x, k.y, '#bfe9ff', 16); if (!k.ai) { sfx.shield(); say('🫧 Bubble popped — you are safe!', 1.6); } return true; }
  k.spinT = 1.25; k.speed *= 0.25; k.drift = 0;
  burst(k.x, k.y, '#ffd166', 20);
  if (!k.ai) { sfx.spin(); shake = 0.45; say(by ? `💥 ${by} got you!` : '💥 You spun out!', 1.8); }
  else if (by === 'You') say(`🎯 You spun ${k.name}!`, 1.8);
  return true;
}
function burst(x, y, color, n, spd = 190) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = spd * (0.3 + Math.random());
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0.5 + Math.random() * 0.5, color, r: 2 + Math.random() * 3.5 });
  }
}

// ---------- simulation ----------
function stepKart(k, dt, input) {
  const near = nearest(k.x, k.y, k.idx);
  let dIdx = near.idx - k.idx;
  if (dIdx > N / 2) dIdx -= N; if (dIdx < -N / 2) dIdx += N;
  if (phase === 'racing') k.prog += dIdx;
  k.idx = near.idx;
  k.offroad = near.dist > TRACK_W / 2 - 6;
  // barrier: soft wall at the kerb edge keeps everyone in the harbor
  if (near.dist > TRACK_W / 2 + 66) {
    const s = SAMPLES[near.idx], dx = k.x - s.x, dy = k.y - s.y, d = Math.hypot(dx, dy) || 1;
    k.x = s.x + dx / d * (TRACK_W / 2 + 66); k.y = s.y + dy / d * (TRACK_W / 2 + 66);
    k.speed *= 0.72;
    // scrape along the wall instead of sticking to it: bend heading to the tangent
    const tang = Math.atan2(s.ty, s.tx);
    const tangAlt = tang + Math.PI;
    const pick = Math.abs(wrapPi(tang - k.angle)) < Math.abs(wrapPi(tangAlt - k.angle)) ? tang : tangAlt;
    k.angle += wrapPi(pick - k.angle) * 0.45;
    if (!k.ai) { sfx.bump(); shake = Math.max(shake, 0.18); }
  }
  const newLap = clamp(Math.floor(k.prog / N) + 1, 1, LAPS + 1);
  if (phase === 'racing' && newLap > k.lap) {
    k.lastLap = raceTime - k.lapStart; k.bestLap = Math.min(k.bestLap, k.lastLap); k.lapStart = raceTime;
    if (!k.ai) {
      if (newLap === LAPS) { say('🏁 FINAL LAP!', 2.4); sfx.lap(); }
      else if (newLap <= LAPS) { say(`Lap ${newLap} — last lap ${fmt(k.lastLap)}`, 2.2); sfx.lap(); }
      if (k.bestLap < bestLap) { bestLap = k.bestLap; localStorage.setItem('lantern-drift-best-lap', String(bestLap)); }
    }
    k.lap = newLap;
    if (k.prog >= LAPS * N && !k.finished) {
      k.finished = raceTime;
      if (!k.ai) finishRace();
      else say(`🏁 ${k.name} finished ${ORD[positionOf(k) - 1]}`, 2);
    }
  }
  if (k.spinT > 0) {
    k.spinT -= dt; k.angle += dt * 9; k.speed = Math.max(0, k.speed - 320 * dt);
  } else if (phase === 'racing' || phase === 'finished') {
    const boosting = k.boostT > 0 || k.starT > 0;
    let top = (k.ai ? 468 * k.skill * (difficulty ? 1.045 : 0.985) : 492);
    if (k.offroad && !boosting) top = Math.min(top, 235);
    if (boosting) top = 640;
    if (k.finished) top = Math.min(top, 300);
    const accel = boosting ? 430 : 300;
    if (input.gas) k.speed += accel * dt * (k.speed < top ? 1 : 0.25);
    if (input.brake) k.speed -= (k.speed > 8 ? 520 : 190) * dt;
    k.speed -= k.speed * (input.gas ? 0.14 : 0.55) * dt;
    if (k.offroad) k.speed -= k.speed * 0.9 * dt;
    k.speed = clamp(k.speed, -120, Math.max(top, k.speed - 260 * dt));
    // steering + drift
    const steerAuthority = clamp(Math.abs(k.speed) / 210, Math.abs(k.speed) > 24 ? 0.38 : 0, 1) * (k.speed < 0 ? -1 : 1);
    const drifting = input.drift && Math.abs(input.steer) > 0.1 && k.speed > 240;
    if (drifting) {
      if (k.driftDir === 0) k.driftDir = Math.sign(input.steer);
      k.drift = Math.min(1.6, k.drift + dt);
      k.angle += k.driftDir * 2.55 * steerAuthority * dt;
      if (Math.random() < 0.75) parts.push({ x: k.x - Math.cos(k.angle) * 16, y: k.y - Math.sin(k.angle) * 16,
        vx: -Math.cos(k.angle) * 40 + (Math.random() - 0.5) * 60, vy: -Math.sin(k.angle) * 40 + (Math.random() - 0.5) * 60,
        t: 0.55, color: k.drift > 0.9 ? '#ffb65c' : '#dfe9ff', r: 3.2 });
      if (Math.random() < 0.6) skids.push({ x: k.x, y: k.y, a: k.angle, t: 5 });
    } else {
      if (k.drift > 0.55) { k.boostT = Math.max(k.boostT, 0.55 + k.drift * 0.75); if (!k.ai) { sfx.boost(); say('🔥 Drift boost!', 1.1); } }
      k.drift = 0; k.driftDir = 0;
      k.angle += input.steer * 2.05 * steerAuthority * dt;
    }
  }
  k.boostT = Math.max(0, k.boostT - dt); k.shieldT = Math.max(0, k.shieldT - dt); k.starT = Math.max(0, k.starT - dt);
  k.x += Math.cos(k.angle) * k.speed * dt;
  k.y += Math.sin(k.angle) * k.speed * dt;
  k.wheel += k.speed * dt / 9;
  if ((k.boostT > 0 || k.starT > 0) && Math.random() < 0.9)
    parts.push({ x: k.x - Math.cos(k.angle) * 24, y: k.y - Math.sin(k.angle) * 24,
      vx: -Math.cos(k.angle) * 190, vy: -Math.sin(k.angle) * 190, t: 0.32,
      color: k.starT > 0 ? '#ffe66d' : '#ff8c42', r: 4.5 });
  // item boxes
  if (!k.item && phase === 'racing') for (const b of boxes) {
    if (b.t <= 0 && Math.hypot(b.x - k.x, b.y - k.y) < 36) {
      b.t = 6; k.item = rollItem(k); k.itemT = k.ai ? 1.2 + Math.random() * 3.2 : 0;
      burst(b.x, b.y, '#ffe3a3', 14, 150);
      if (!k.ai) { sfx.pickup(); say(`${ITEMS[k.item].icon} ${ITEMS[k.item].label} — SPACE to use`, 1.8); }
      break;
    }
  }
  if (k.ai && k.item && phase === 'racing') { k.itemT -= dt; if (k.itemT <= 0) useItem(k); }
  // ink slicks
  for (const s of slicks) {
    if (s.owner !== k && k.spinT <= 0 && Math.hypot(s.x - k.x, s.y - k.y) < 27) {
      if (hitKart(k, s.owner.name)) s.t = Math.min(s.t, 0.01);
    }
  }
}
function aiInput(k, dt) {
  k.laneT -= dt;
  if (k.laneT <= 0) { k.laneT = 2.5 + Math.random() * 3; k.laneNow = clamp(k.lanePref + (Math.random() - 0.5) * 70, -58, 58); }
  // aim at a point ahead on the racing line; ease off for sharp bends
  const look = 16 + Math.abs(k.speed) / 22;
  const tgt = at(k.idx + look, k.laneNow);
  const want = Math.atan2(tgt.y - k.y, tgt.x - k.x);
  const diff = wrapPi(want - k.angle);
  let curve = 0;
  for (let i = 6; i < 34; i += 4) curve = Math.max(curve, SAMPLES[(k.idx + i) % N].curve);
  const me = player();
  const gap = clamp((me.prog - k.prog) / (N * 0.5), -1, 1);      // gentle rubber-band
  const pace = clamp(1.06 - curve * 0.85, 0.52, 1) * (1 + gap * (difficulty ? 0.035 : 0.055));
  const targetSpeed = 468 * k.skill * pace * (difficulty ? 1.0 : 0.93);
  return {
    gas: k.speed < targetSpeed, brake: k.speed > targetSpeed + 95,
    steer: clamp(diff * 2.4, -1, 1),
    drift: Math.abs(diff) > 0.62 && k.speed > 330 && Math.random() < 0.9,
  };
}
function playerInput() {
  let steer = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
  let gas = !!(keys.ArrowUp || keys.KeyW);
  if (mouse.down) {
    gas = true;
    const dx = mouse.x - W / 2;
    if (Math.abs(dx) > 46) steer = clamp(dx / 260, -1, 1);
  }
  return { gas, brake: !!(keys.ArrowDown || keys.KeyS), steer,
    drift: !!(keys.ShiftLeft || keys.ShiftRight || keys.KeyX) };
}
function step(dt) {
  simT += dt;
  if (msgT > 0) msgT -= dt;
  shake = Math.max(0, shake - dt * 1.6);
  for (const b of boxes) b.t = Math.max(0, b.t - dt);
  for (const s of slicks) s.t -= dt;
  slicks = slicks.filter(s => s.t > 0);
  for (const p of parts) { p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  parts = parts.filter(p => p.t > 0);
  for (const s of skids) s.t -= dt;
  skids = skids.filter(s => s.t > 0).slice(-420);

  if (phase === 'countdown') {
    countT -= dt;
    const stepNow = Math.ceil(countT);
    if (stepNow !== countStep && stepNow >= 1 && stepNow <= 3) { countStep = stepNow; sfx.count(); }
    if (countT <= 0) {
      phase = 'racing'; raceTime = 0; sfx.go();
      const me = player();
      if (keys.ArrowUp || keys.KeyW || mouse.down) { me.boostT = 1.15; say('🟢 GO! Launch boost!', 1.8); }
      else say('🟢 GO!', 1.4);
      for (const k of karts) k.lapStart = 0;
    }
    return;
  }
  if (phase !== 'racing' && phase !== 'finished') return;
  if (phase === 'racing') raceTime += dt;
  for (const k of karts) stepKart(k, dt, k.ai ? aiInput(k, dt) : playerInput());
  // kart-to-kart bumps
  for (let i = 0; i < karts.length; i++) for (let j = i + 1; j < karts.length; j++) {
    const a = karts[i], b = karts[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d > 0.01 && d < 40) {
      const push = (40 - d) / 2, ux = dx / d, uy = dy / d;
      a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
      const rel = Math.abs(a.speed - b.speed);
      if (a.starT > 0 && b.spinT <= 0) hitKart(b, a.name);
      else if (b.starT > 0 && a.spinT <= 0) hitKart(a, b.name);
      else { const t = a.speed; a.speed = b.speed * 0.94; b.speed = t * 0.94; }
      if (rel > 130 && (!a.ai || !b.ai)) { sfx.bump(); shake = Math.max(shake, 0.16); }
    }
  }
  // fireworks
  for (const s of shots) {
    s.t -= dt;
    if (s.target && !s.target.finished) {
      const want = Math.atan2(s.target.y - s.y, s.target.x - s.x);
      s.angle += clamp(wrapPi(want - s.angle), -2.6 * dt, 2.6 * dt);
    }
    s.x += Math.cos(s.angle) * s.speed * dt; s.y += Math.sin(s.angle) * s.speed * dt;
    parts.push({ x: s.x, y: s.y, vx: (Math.random() - 0.5) * 70, vy: (Math.random() - 0.5) * 70, t: 0.4, color: '#ffb65c', r: 3 });
    for (const k of karts) {
      if (k !== s.owner && Math.hypot(k.x - s.x, k.y - s.y) < 34) {
        hitKart(k, s.owner.name); burst(s.x, s.y, '#ff8c42', 26, 260); sfx.boom(); s.t = 0; break;
      }
    }
  }
  shots = shots.filter(s => s.t > 0);
  const me = player();
  engineSound(clamp(Math.abs(me.speed) / 640, 0, 1), phase === 'racing');
}
function finishRace() {
  phase = 'finished'; engineSound(0, false); stopMusic(); sfx.fanfare();
  const me = player(), pos = positionOf(me);
  if (!bestPos || pos < bestPos) { bestPos = pos; localStorage.setItem('lantern-drift-best-pos', String(pos)); }
  const rows = standings().map((k, i) => {
    const t = k.finished ? fmt(k.finished)
      : '+' + Math.max(0, (LAPS * N - k.prog) / N * 62).toFixed(1) + 's';
    return `<tr class="${k === me ? 'me' : ''}"><td>${ORD[i]}</td><td><span style="color:${k.color}">●</span> ${k.name}</td><td>${t}</td><td>${k.bestLap < Infinity ? fmt(k.bestLap) : '—'}</td></tr>`;
  }).join('');
  $('resTitle').textContent = pos === 1 ? '🏆 You win the Mist Harbor Cup!' : `🏁 Finished ${ORD[pos - 1]}`;
  $('resBody').innerHTML =
    `<p>Your time <b>${fmt(me.finished)}</b> · best lap <b>${fmt(me.bestLap)}</b>` +
    (bestPos ? ` · best finish ever <b>${ORD[bestPos - 1]}</b>` : '') + `</p>` +
    `<table><tr><th>Pos</th><th>Racer</th><th>Time</th><th>Best lap</th></tr>${rows}</table>`;
  setTimeout(() => { if (phase === 'finished') $('results').classList.add('on'); }, shotPose ? 0 : 900);
}

// ---------- rendering ----------
const decor = (() => {
  const r = rng(20261223), items = [];
  for (let i = 0; i < 260; i++) {
    const x = BOUNDS.x0 + r() * (BOUNDS.x1 - BOUNDS.x0), y = BOUNDS.y0 + r() * (BOUNDS.y1 - BOUNDS.y0);
    let dMin = 1e9;
    for (let j = 0; j < N; j += 6) { const s = SAMPLES[j]; dMin = Math.min(dMin, (s.x - x) ** 2 + (s.y - y) ** 2); }
    if (dMin > (TRACK_W / 2 + 46) ** 2) items.push({ x, y, kind: r(), s: 0.7 + r() * 0.9, hue: r() });
  }
  return items;
})();
function path(samples, close = true) {
  ctx.beginPath();
  samples.forEach((s, i) => i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y));
  if (close) ctx.closePath();
}
function drawWorld(cam) {
  // dusk grass + harbor water to the south/east
  const g = ctx.createLinearGradient(0, BOUNDS.y0, 0, BOUNDS.y1);
  g.addColorStop(0, '#3d7a52'); g.addColorStop(0.62, '#2e5d4b'); g.addColorStop(1, '#27506b');
  ctx.fillStyle = g; ctx.fillRect(cam.x - W / 2 - 60, cam.y - H / 2 - 60, W + 120, H + 120);
  ctx.fillStyle = '#ffffff10';
  for (let i = 0; i < 90; i++) {
    const x = BOUNDS.x0 + ((i * 733) % (BOUNDS.x1 - BOUNDS.x0)), y = BOUNDS.y0 + ((i * 389) % (BOUNDS.y1 - BOUNDS.y0));
    ctx.fillRect(x, y, 26, 3);
  }
  // kerbs, asphalt, edge lines, center dashes
  ctx.lineJoin = 'round';
  path(SAMPLES); ctx.strokeStyle = '#e4572e'; ctx.lineWidth = TRACK_W + 26; ctx.stroke();
  path(SAMPLES); ctx.strokeStyle = '#f4f1de'; ctx.lineWidth = TRACK_W + 12; ctx.stroke();
  path(SAMPLES); ctx.strokeStyle = '#3a4157'; ctx.lineWidth = TRACK_W; ctx.stroke();
  path(SAMPLES); ctx.strokeStyle = '#454e68'; ctx.lineWidth = TRACK_W - 34; ctx.stroke();
  ctx.setLineDash([26, 30]); path(SAMPLES);
  ctx.strokeStyle = '#ffe3a3aa'; ctx.lineWidth = 5; ctx.stroke(); ctx.setLineDash([]);
  // start/finish checker + grid slots
  const s0 = SAMPLES[START_IDX];
  ctx.save(); ctx.translate(s0.x, s0.y); ctx.rotate(Math.atan2(s0.ty, s0.tx));
  for (let rI = 0; rI < 2; rI++) for (let cI = 0; cI < 12; cI++) {
    ctx.fillStyle = (rI + cI) % 2 ? '#14161f' : '#f8f9fa';
    ctx.fillRect(-13 + rI * 13, -TRACK_W / 2 + cI * (TRACK_W / 12), 13, TRACK_W / 12);
  }
  ctx.restore();
  ctx.strokeStyle = '#ffffff88'; ctx.lineWidth = 3;
  for (let slot = 0; slot < 8; slot++) {
    const p = at(START_IDX - 10 - Math.floor(slot / 2) * 9, slot % 2 ? 46 : -46);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle);
    ctx.strokeRect(-26, -17, 52, 34); ctx.restore();
  }
  // scenery: pines, lantern posts, harbor houses
  for (const d of decor) {
    if (Math.abs(d.x - cam.x) > W / 2 + 90 || Math.abs(d.y - cam.y) > H / 2 + 90) continue;
    if (d.kind < 0.55) {
      ctx.fillStyle = '#00000030'; ctx.beginPath(); ctx.ellipse(d.x + 7, d.y + 9, 26 * d.s, 12 * d.s, 0, 0, 7); ctx.fill();
      ctx.fillStyle = d.hue < 0.5 ? '#1f5138' : '#2a6b45';
      ctx.beginPath(); ctx.arc(d.x, d.y, 24 * d.s, 0, 7); ctx.fill();
      ctx.fillStyle = '#3f9263'; ctx.beginPath(); ctx.arc(d.x - 7 * d.s, d.y - 8 * d.s, 15 * d.s, 0, 7); ctx.fill();
    } else if (d.kind < 0.8) {
      ctx.fillStyle = '#5b3a29'; ctx.fillRect(d.x - 26 * d.s, d.y - 16 * d.s, 52 * d.s, 34 * d.s);
      ctx.fillStyle = ['#b4532a', '#7b2d8b', '#22577a'][Math.floor(d.hue * 3)];
      ctx.beginPath(); ctx.moveTo(d.x - 32 * d.s, d.y - 14 * d.s); ctx.lineTo(d.x, d.y - 38 * d.s); ctx.lineTo(d.x + 32 * d.s, d.y - 14 * d.s); ctx.fill();
      ctx.fillStyle = '#ffd98a'; ctx.fillRect(d.x - 14 * d.s, d.y - 4 * d.s, 9 * d.s, 10 * d.s); ctx.fillRect(d.x + 7 * d.s, d.y - 4 * d.s, 9 * d.s, 10 * d.s);
    } else {
      const glow = ctx.createRadialGradient(d.x, d.y, 2, d.x, d.y, 44 * d.s);
      glow.addColorStop(0, '#ffd98acc'); glow.addColorStop(1, '#ffd98a00');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(d.x, d.y, 44 * d.s, 0, 7); ctx.fill();
      ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(d.x, d.y + 20 * d.s); ctx.lineTo(d.x, d.y - 14 * d.s); ctx.stroke();
      ctx.fillStyle = d.hue < 0.5 ? '#ff9f45' : '#ef476f';
      ctx.beginPath(); ctx.ellipse(d.x, d.y - 20 * d.s, 11 * d.s, 14 * d.s, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.ellipse(d.x, d.y - 20 * d.s, 5 * d.s, 8 * d.s, 0, 0, 7); ctx.fill();
    }
  }
  // skid marks, ink, item boxes
  ctx.strokeStyle = '#14161f55'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  for (const s of skids) { ctx.globalAlpha = clamp(s.t / 5, 0, 1) * 0.7; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - Math.cos(s.a) * 14, s.y - Math.sin(s.a) * 14); ctx.stroke(); }
  ctx.globalAlpha = 1;
  for (const s of slicks) {
    ctx.fillStyle = '#17122bee'; ctx.beginPath(); ctx.ellipse(s.x, s.y, 26, 18, 0.6, 0, 7); ctx.fill();
    ctx.fillStyle = '#4a3aff88'; ctx.beginPath(); ctx.ellipse(s.x - 6, s.y - 5, 10, 6, 0.6, 0, 7); ctx.fill();
  }
  for (const b of boxes) {
    if (b.t > 0) continue;
    const bob = Math.sin(simT * 3.4 + b.idx) * 4;
    const glow = ctx.createRadialGradient(b.x, b.y + bob, 2, b.x, b.y + bob, 46);
    glow.addColorStop(0, '#ffe3a3dd'); glow.addColorStop(1, '#ffe3a300');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(b.x, b.y + bob, 46, 0, 7); ctx.fill();
    ctx.save(); ctx.translate(b.x, b.y + bob); ctx.rotate(Math.sin(simT * 2 + b.idx) * 0.22);
    ctx.fillStyle = '#ff9f45'; ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(-17, -17, 34, 34, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff8ea'; ctx.font = 'bold 24px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 1); ctx.restore();
  }
}
function drawKart(k) {
  ctx.save(); ctx.translate(k.x, k.y);
  ctx.fillStyle = '#00000042'; ctx.beginPath(); ctx.ellipse(4, 8, 27, 15, k.angle, 0, 7); ctx.fill();
  ctx.rotate(k.angle);
  if (k.starT > 0) {
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 52);
    glow.addColorStop(0, '#ffe66dcc'); glow.addColorStop(1, '#ffe66d00');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, 52, 0, 7); ctx.fill();
  }
  // wheels
  ctx.fillStyle = '#191c26';
  for (const [wx, wy] of [[15, -16], [15, 16], [-15, -17], [-15, 17]]) {
    ctx.save(); ctx.translate(wx, wy); ctx.rotate(k.wheel * 0.12);
    ctx.beginPath(); ctx.roundRect(-8, -5, 16, 10, 4); ctx.fill(); ctx.restore();
  }
  // body + nose + spoiler
  ctx.fillStyle = k.color; ctx.strokeStyle = '#00000055'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(-24, -15, 48, 30, 11); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(18, -10); ctx.lineTo(33, 0); ctx.lineTo(18, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = k.suit; ctx.beginPath(); ctx.roundRect(-29, -19, 9, 38, 4); ctx.fill();
  ctx.fillStyle = '#ffffffdd'; ctx.beginPath(); ctx.arc(8, 0, 9, 0, 7); ctx.fill();
  ctx.fillStyle = '#222'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(k.num), 8, 0.5);
  // driver: suit + helmet
  ctx.fillStyle = k.suit; ctx.beginPath(); ctx.arc(-7, 0, 10.5, 0, 7); ctx.fill();
  ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(-7, 0, 8, 0, 7); ctx.fill();
  ctx.fillStyle = '#22304a'; ctx.beginPath(); ctx.roundRect(-4, -6.5, 6, 13, 3); ctx.fill();
  ctx.restore();
  if (k.shieldT > 0) {
    ctx.strokeStyle = '#bfe9ffcc'; ctx.lineWidth = 3.5;
    ctx.fillStyle = '#bfe9ff2e'; ctx.beginPath(); ctx.arc(k.x, k.y, 36 + Math.sin(simT * 6) * 2.5, 0, 7); ctx.fill(); ctx.stroke();
  }
  // name tag
  ctx.font = k.ai ? '600 13px sans-serif' : '800 14px sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = '#00000088'; const label = k.ai ? k.name : '▼ YOU';
  const tw = ctx.measureText(label).width + 12;
  ctx.beginPath(); ctx.roundRect(k.x - tw / 2, k.y - 52, tw, 19, 9); ctx.fill();
  ctx.fillStyle = k.ai ? '#fff8ea' : '#ffe3a3'; ctx.fillText(label, k.x, k.y - 38);
  if (k.spinT > 0) { ctx.font = '20px sans-serif'; ctx.fillText('💫', k.x + 18, k.y - 58); }
}
function panel(x, y, w, h, r = 14) {
  ctx.fillStyle = '#141d33d9'; ctx.strokeStyle = '#ffd98a66'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.stroke();
}
function drawHUD() {
  const me = player(), pos = positionOf(me);
  // position + lap (top left)
  panel(18, 16, 218, 104);
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffe3a3';
  ctx.font = '900 52px sans-serif'; ctx.fillText(ORD[pos - 1], 34, 72);
  ctx.font = '700 17px sans-serif'; ctx.fillStyle = '#cfe3ff';
  ctx.fillText(`of ${karts.length} racers`, 128, 56);
  ctx.font = '800 21px sans-serif'; ctx.fillStyle = '#fff8ea';
  ctx.fillText(`LAP ${Math.min(me.lap, LAPS)}/${LAPS}`, 34, 104);
  // standings (left, under position)
  panel(18, 132, 176, 26 + karts.length * 24);
  ctx.font = '800 15px sans-serif'; ctx.fillStyle = '#ffd98a'; ctx.fillText('STANDINGS', 32, 154);
  standings().forEach((k, i) => {
    ctx.font = k === me ? '800 16px sans-serif' : '600 16px sans-serif';
    ctx.fillStyle = k === me ? '#ffe3a3' : '#e8eefc';
    ctx.fillText(`${i + 1}. ${k.name}`, 32, 180 + i * 24);
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(178, 174 + i * 24, 6, 0, 7); ctx.fill();
  });
  // time + speed (top right)
  panel(W - 246, 16, 228, 104);
  ctx.textAlign = 'right'; ctx.fillStyle = '#fff8ea'; ctx.font = '900 34px sans-serif';
  ctx.fillText(fmt(raceTime), W - 36, 58);
  ctx.font = '600 15.5px sans-serif'; ctx.fillStyle = '#cfe3ff';
  ctx.fillText(`best lap ${bestLap < Infinity ? fmt(bestLap) : '--:--.-'}`, W - 36, 84);
  ctx.font = '900 30px sans-serif'; ctx.fillStyle = '#ffe3a3';
  ctx.fillText(`${Math.round(Math.abs(me.speed) * 0.42)}`, W - 96, 114);
  ctx.font = '700 15px sans-serif'; ctx.fillText('km/h', W - 36, 114);
  // item slot (bottom right)
  panel(W - 158, H - 158, 140, 140, 18);
  ctx.textAlign = 'center'; ctx.font = '600 14px sans-serif'; ctx.fillStyle = '#cfe3ff';
  ctx.fillText('ITEM · SPACE', W - 88, H - 132);
  if (me.item) {
    ctx.font = '58px sans-serif'; ctx.fillText(ITEMS[me.item].icon, W - 88, H - 66);
    ctx.font = '800 16px sans-serif'; ctx.fillStyle = '#ffe3a3';
    ctx.fillText(ITEMS[me.item].label, W - 88, H - 34);
  } else {
    ctx.font = '40px sans-serif'; ctx.globalAlpha = 0.4; ctx.fillText('🏮', W - 88, H - 70); ctx.globalAlpha = 1;
    ctx.font = '600 14px sans-serif'; ctx.fillStyle = '#8fa3c8'; ctx.fillText('grab a ? box', W - 88, H - 36);
  }
  if (me.shieldT > 0 || me.starT > 0) {
    ctx.font = '800 16px sans-serif'; ctx.fillStyle = '#bfe9ff';
    ctx.fillText(me.starT > 0 ? `⭐ STAR ${me.starT.toFixed(0)}s` : `🫧 SHIELD ${me.shieldT.toFixed(0)}s`, W - 88, H - 172);
  }
  // drift meter
  if (me.drift > 0.05) {
    panel(W / 2 - 130, H - 66, 260, 34, 17);
    ctx.fillStyle = me.drift > 0.9 ? '#ffb65c' : '#7fd4ff';
    ctx.beginPath(); ctx.roundRect(W / 2 - 120, H - 56, 240 * clamp(me.drift / 1.4, 0, 1), 14, 7); ctx.fill();
    ctx.font = '800 14px sans-serif'; ctx.fillStyle = '#fff8ea';
    ctx.fillText(me.drift > 0.55 ? 'RELEASE SHIFT — BOOST!' : 'DRIFTING…', W / 2, H - 72);
  }
  // minimap (bottom left)
  const mw = 252, mh = 176, mx = 18, my = H - mh - 18;
  panel(mx, my, mw, mh);
  const sx = (mw - 28) / (BOUNDS.x1 - BOUNDS.x0), sy = (mh - 28) / (BOUNDS.y1 - BOUNDS.y0), sc = Math.min(sx, sy);
  const ox = mx + mw / 2 - (BOUNDS.x0 + BOUNDS.x1) / 2 * sc, oy = my + mh / 2 - (BOUNDS.y0 + BOUNDS.y1) / 2 * sc;
  ctx.beginPath();
  SAMPLES.forEach((s, i) => i ? ctx.lineTo(ox + s.x * sc, oy + s.y * sc) : ctx.moveTo(ox + s.x * sc, oy + s.y * sc));
  ctx.closePath(); ctx.strokeStyle = '#8fa3c8'; ctx.lineWidth = 7; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.strokeStyle = '#e8eefc'; ctx.lineWidth = 2.5; ctx.stroke();
  const s0 = SAMPLES[START_IDX];
  ctx.fillStyle = '#fff'; ctx.fillRect(ox + s0.x * sc - 5, oy + s0.y * sc - 5, 10, 10);
  for (const k of karts) {
    ctx.fillStyle = k.color; ctx.strokeStyle = k === me ? '#fff' : '#141d33'; ctx.lineWidth = k === me ? 2.5 : 1.2;
    ctx.beginPath(); ctx.arc(ox + k.x * sc, oy + k.y * sc, k === me ? 6.5 : 5, 0, 7); ctx.fill(); ctx.stroke();
  }
  ctx.font = '700 13px sans-serif'; ctx.fillStyle = '#cfe3ff'; ctx.textAlign = 'left';
  ctx.fillText('MIST HARBOR', mx + 14, my + 20);
  // center message / countdown
  if (phase === 'countdown') {
    const n = Math.ceil(countT);
    ctx.textAlign = 'center';
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < 4 - n ? '#ff4757' : '#3a4157';
      ctx.strokeStyle = '#fff8ea'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(W / 2 - 70 + i * 70, 150, 27, 0, 7); ctx.fill(); ctx.stroke();
    }
    ctx.font = '900 92px sans-serif'; ctx.fillStyle = '#ffe3a3';
    ctx.strokeStyle = '#b4532a'; ctx.lineWidth = 10;
    const label = n >= 1 ? String(n) : 'GO!';
    ctx.strokeText(label, W / 2, 300); ctx.fillText(label, W / 2, 300);
    ctx.font = '700 21px sans-serif'; ctx.fillStyle = '#fff8ea';
    ctx.fillText('Hold W — launch boost at GO!', W / 2, 342);
  } else if (msgT > 0 && message) {
    ctx.textAlign = 'center'; ctx.font = '900 40px sans-serif';
    ctx.strokeStyle = '#141d33'; ctx.lineWidth = 8;
    ctx.strokeText(message, W / 2, 108); ctx.fillStyle = '#ffe3a3'; ctx.fillText(message, W / 2, 108);
  }
}
function render() {
  const me = player();
  let cam = { x: me.x, y: me.y };
  if (phase === 'title') {
    const c = SAMPLES[Math.floor(simT * 22) % N];
    cam = { x: c.x, y: c.y };
  }
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  const shx = shake ? (Math.random() - 0.5) * shake * 22 : 0, shy = shake ? (Math.random() - 0.5) * shake * 22 : 0;
  ctx.translate(W / 2 - cam.x + shx, H / 2 - cam.y + shy);
  drawWorld(cam);
  for (const s of shots) {
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.angle);
    ctx.font = '30px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🚀', 0, 0); ctx.restore();
  }
  for (const p of parts) {
    ctx.globalAlpha = clamp(p.t * 1.8, 0, 1); ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  [...karts].sort((a, b) => a.y - b.y).forEach(drawKart);
  ctx.restore();
  // dusk vignette
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  v.addColorStop(0, '#00000000'); v.addColorStop(1, '#10182755');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  if (phase !== 'title') drawHUD();
}

// ---------- flow, input, staged screenshot poses ----------
function show(id) {
  for (const o of ['title', 'help', 'pause', 'results']) $(o).classList.toggle('on', o === id);
}
function startRace() {
  initAudio(); resetRace(); show(null);
  phase = 'countdown'; countT = 3.4; countStep = 9; startMusic();
}
function toTitle() { phase = 'title'; engineSound(0, false); stopMusic(); resetRace(); show('title'); }
$('btnStart').onclick = () => { sfx.click(); startRace(); };
$('btnAgain').onclick = () => { sfx.click(); startRace(); };
$('btnHelp').onclick = () => { initAudio(); show('help'); };
$('btnHelpBack').onclick = () => show(phase === 'title' ? 'title' : null);
$('btnDiff').onclick = (e) => { difficulty = 1 - difficulty; e.target.textContent = 'Rivals: ' + (difficulty ? 'Spicy 🌶' : 'Friendly'); };
$('btnSound').onclick = (e) => { initAudio(); setMuted(!isMuted()); e.target.textContent = 'Sound: ' + (isMuted() ? 'off' : 'on'); };
$('btnResume').onclick = () => { phase = prevPhase; show(null); };
$('btnRestart').onclick = () => startRace();
$('btnQuit').onclick = () => toTitle();
$('btnTitle2').onclick = () => toTitle();

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys[e.code] = true; initAudio();
  if ((e.code === 'Space' || e.code === 'KeyE') && phase === 'racing') useItem(player());
  if (e.code === 'KeyM') setMuted(!isMuted());
  if (e.code === 'KeyH') { if ($('help').classList.contains('on')) show(phase === 'title' ? 'title' : null); else show('help'); }
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (phase === 'racing' || phase === 'countdown') { prevPhase = phase; phase = 'paused'; show('pause'); engineSound(0, false); }
    else if (phase === 'paused') { phase = prevPhase; show(null); }
  }
  if (e.code === 'KeyR' && phase !== 'title') startRace();
  if (e.code === 'Enter' && phase === 'title') startRace();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
const stage = $('stage');
stage.addEventListener('pointermove', (e) => {
  const r = stage.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) / r.width * W; mouse.y = (e.clientY - r.top) / r.height * H;
});
cv.addEventListener('pointerdown', (e) => {
  initAudio(); mouse.down = true;
  if (phase === 'racing' && e.shiftKey) useItem(player());
});
addEventListener('pointerup', () => { mouse.down = false; });
cv.addEventListener('dblclick', () => { if (phase === 'racing') useItem(player()); });

// Staged poses for screenshots: real game state, arranged so each frame reads clearly.
function place(k, prog, lane, speed) {
  const p = at(START_IDX + prog, lane);
  k.x = p.x; k.y = p.y; k.angle = p.angle; k.speed = speed;
  k.idx = ((Math.round(START_IDX + prog) % N) + N) % N; k.prog = prog;
  k.lap = clamp(Math.floor(prog / N) + 1, 1, LAPS);
}
function stagePose(name) {
  resetRace(); show(null); simT = 7.3;
  const me = player(), rivals = karts.filter(k => k.ai);
  if (name === 'grid') {
    phase = 'countdown'; countT = 2.4; countStep = 3;
    return;
  }
  phase = 'racing';
  if (name === 'cover') {
    // Lap 2, running 3rd in a pack on the harbor straight, item boxes ahead.
    const base = N + 6;
    raceTime = 84.6;
    place(rivals[0], base + 46, -34, 452); place(rivals[1], base + 30, 38, 448);
    place(me, base, -6, 466); me.item = 'firework'; me.boostT = 0.9;
    place(rivals[2], base - 34, 44, 455); place(rivals[3], base - 58, -48, 441);
    place(rivals[4], base - 96, 8, 436); place(rivals[5], base - 140, -30, 428);
    place(rivals[6], base - 186, 36, 420);
    rivals[2].shieldT = 6; say('Lap 2 — chasing Mina and Bodhi!', 9);
    for (let i = 0; i < 26; i++) parts.push({ x: me.x - 30 - i * 4, y: me.y + (Math.random() - 0.5) * 16,
      vx: -160, vy: 0, t: 0.3 + Math.random() * 0.3, color: '#ff8c42', r: 4.5 });
  } else if (name === 'boost') {
    const base = N * 0.42;
    raceTime = 47.2;
    place(me, base, 0, 612); me.boostT = 1.6; me.drift = 1.15;
    place(rivals[0], base + 58, -30, 458); rivals[0].shieldT = 5;
    place(rivals[1], base + 24, 46, 449);
    place(rivals[2], base - 44, -42, 452); place(rivals[3], base - 92, 20, 440);
    place(rivals[4], base - 150, -12, 431); place(rivals[5], base - 205, 40, 424);
    place(rivals[6], base - 262, -36, 416);
    shots.push({ x: me.x + Math.cos(me.angle) * 120, y: me.y + Math.sin(me.angle) * 120,
      angle: me.angle, speed: 760, owner: me, target: rivals[0], t: 3 });
    const ink = at(START_IDX + base - 30, 26);
    slicks.push({ x: ink.x, y: ink.y, t: 18, owner: me });
    say('🚀 Firework away — chasing Mina!', 9);
    for (let i = 0; i < 30; i++) parts.push({ x: me.x - 30 - i * 5, y: me.y + (Math.random() - 0.5) * 18,
      vx: -190, vy: 0, t: 0.3 + Math.random() * 0.3, color: i % 3 ? '#ff8c42' : '#ffe66d', r: 4.5 });
  } else if (name === 'finish') {
    const base = LAPS * N;
    raceTime = 186.4;
    place(me, base + 26, 0, 380); me.finished = 186.4; me.bestLap = 58.7; me.lap = LAPS;
    rivals.forEach((k, i) => {
      place(k, base - 40 - i * 52, [-40, 36, -18, 48, -52, 12, -30][i], 430 - i * 6);
      k.bestLap = 59.4 + i * 1.7;
    });
    phase = 'finished'; finishRace(); phase = 'finished';
    $('results').classList.add('on');
  } else if (name === 'title') {
    phase = 'title'; show('title');
    const base = N * 0.9;
    place(me, base, 0, 460);
    rivals.forEach((k, i) => place(k, base + 40 - i * 34, [-38, 40, -50, 22, -14, 52, -30][i], 445));
  }
}
resetRace();
if (shotPose) stagePose(shotPose); else show('title');

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
  if (!shotPose) step(dt); else simT += dt * 0.15;
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Hooks for headless play-testing (same functions the keyboard/mouse call).
window.__lanternDrift = {
  get phase() { return phase; }, get raceTime() { return raceTime; },
  player, standings, positionOf, startRace, useItem, stagePose, step, karts: () => karts,
  giveItem: (item) => { player().item = item; },
  teleport: (prog, lane = 0, speed = 460) => place(player(), prog, lane, speed),
  state: () => ({ phase, pos: positionOf(player()), lap: player().lap, prog: Math.round(player().prog),
    speed: Math.round(player().speed), item: player().item, finished: player().finished }),
};
