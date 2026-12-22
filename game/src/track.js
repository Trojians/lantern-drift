// Mist Harbor circuit: a closed Catmull-Rom loop sampled into a centerline.
// Everything (racing line, progress, off-track tests, minimap) reads these samples.
export const TRACK_W = 196;                 // asphalt width in world units
const CTRL = [
  [420, 1420], [920, 1480], [1420, 1420], [1860, 1260], [2120, 960],
  [1960, 660], [2160, 360], [1760, 190], [1310, 390], [960, 210],
  [610, 350], [350, 660], [660, 920], [410, 1170],
];
const PER = 42;                              // samples per control segment
export const SAMPLES = [];
for (let i = 0; i < CTRL.length; i++) {
  const p0 = CTRL[(i - 1 + CTRL.length) % CTRL.length], p1 = CTRL[i];
  const p2 = CTRL[(i + 1) % CTRL.length], p3 = CTRL[(i + 2) % CTRL.length];
  for (let j = 0; j < PER; j++) {
    const t = j / PER, t2 = t * t, t3 = t2 * t;
    const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    SAMPLES.push({ x: f(p0[0], p1[0], p2[0], p3[0]), y: f(p0[1], p1[1], p2[1], p3[1]) });
  }
}
export const N = SAMPLES.length;
for (let i = 0; i < N; i++) {
  const a = SAMPLES[(i - 1 + N) % N], b = SAMPLES[(i + 1) % N];
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
  SAMPLES[i].tx = dx / len; SAMPLES[i].ty = dy / len;      // tangent
  SAMPLES[i].nx = -dy / len; SAMPLES[i].ny = dx / len;     // normal
}
for (let i = 0; i < N; i++) {
  const c = SAMPLES[(i + 14) % N];
  SAMPLES[i].curve = Math.abs(Math.atan2(c.ty, c.tx) - Math.atan2(SAMPLES[i].ty, SAMPLES[i].tx));
  if (SAMPLES[i].curve > Math.PI) SAMPLES[i].curve = 2 * Math.PI - SAMPLES[i].curve;
}
export let TRACK_LEN = 0;
for (let i = 0; i < N; i++) {
  const a = SAMPLES[i], b = SAMPLES[(i + 1) % N];
  TRACK_LEN += Math.hypot(b.x - a.x, b.y - a.y);
}
// Start/finish sits on the harbor straight, near control point 1.
export const START_IDX = (() => {
  let best = 0, bd = 1e18;
  SAMPLES.forEach((s, i) => { const d = (s.x - 920) ** 2 + (s.y - 1480) ** 2; if (d < bd) { bd = d; best = i; } });
  return best;
})();
export const at = (idx, lane = 0) => {
  const s = SAMPLES[((Math.round(idx) % N) + N) % N];
  return { x: s.x + s.nx * lane, y: s.y + s.ny * lane, angle: Math.atan2(s.ty, s.tx), s };
};
// Nearest sample index near a hint (window search keeps progress unwrap honest).
export function nearest(x, y, hint, win = 46) {
  let best = hint, bd = 1e18;
  for (let k = -win; k <= win; k++) {
    const i = (((hint + k) % N) + N) % N, s = SAMPLES[i];
    const d = (s.x - x) ** 2 + (s.y - y) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return { idx: best, dist: Math.sqrt(bd) };
}
export const BOUNDS = (() => {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const s of SAMPLES) { x0 = Math.min(x0, s.x); y0 = Math.min(y0, s.y); x1 = Math.max(x1, s.x); y1 = Math.max(y1, s.y); }
  return { x0: x0 - 220, y0: y0 - 220, x1: x1 + 220, y1: y1 + 220 };
})();
// Deterministic scenery (seeded, so screenshots and play agree).
export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
