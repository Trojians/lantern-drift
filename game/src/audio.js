// Synthesised WebAudio: engine hum, countdown, pickups, fireworks, a little harbor tune.
let ctx = null, master = null, engine = null, engineGain = null, muted = false, musicTimer = null;
export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.55; master.connect(ctx.destination);
    engine = ctx.createOscillator(); engine.type = 'sawtooth';
    const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 900;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engine.connect(filt).connect(engineGain).connect(master); engine.start();
  } catch { ctx = null; }
}
export const setMuted = (m) => { muted = m; if (master) master.gain.value = m ? 0 : 0.55; };
export const isMuted = () => muted;
export function engineSound(speed01, on) {
  if (!ctx || !engine) return;
  engine.frequency.setTargetAtTime(55 + speed01 * 165, ctx.currentTime, 0.06);
  engineGain.gain.setTargetAtTime(on ? 0.028 + speed01 * 0.03 : 0, ctx.currentTime, 0.09);
}
function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol = 0.2, freq = 1200, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay, len = Math.max(1, ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(master); src.start(t);
}
export const sfx = {
  count: () => tone(440, 0.16, 'square', 0.12),
  go: () => { tone(880, 0.42, 'square', 0.16); tone(1320, 0.42, 'sine', 0.1, null, 0.02); },
  pickup: () => { tone(880, 0.1, 'sine', 0.14); tone(1174, 0.14, 'sine', 0.14, null, 0.08); tone(1568, 0.2, 'sine', 0.12, null, 0.16); },
  boost: () => { noise(0.5, 0.22, 700); tone(220, 0.5, 'sawtooth', 0.07, 880); },
  firework: () => { noise(0.35, 0.18, 2400); tone(600, 0.35, 'sine', 0.1, 1800); },
  boom: () => { noise(0.45, 0.3, 300); tone(120, 0.4, 'sine', 0.22, 45); },
  spin: () => tone(700, 0.55, 'triangle', 0.16, 160),
  shield: () => { tone(1046, 0.25, 'sine', 0.12); tone(1568, 0.3, 'sine', 0.1, null, 0.1); },
  bump: () => noise(0.12, 0.16, 500),
  lap: () => { tone(784, 0.14, 'triangle', 0.15); tone(1046, 0.22, 'triangle', 0.15, null, 0.13); },
  fanfare: () => [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, 0.34, 'triangle', 0.16, null, i * 0.16)),
  click: () => tone(660, 0.07, 'triangle', 0.1),
};
// A gentle pentatonic loop, quiet under the engine.
const TUNE = [392, 440, 523, 587, 659, 587, 523, 440, 392, 440, 523, 440, 330, 392, 440, 0];
export function startMusic() {
  if (!ctx || musicTimer) return;
  let i = 0;
  musicTimer = setInterval(() => { const f = TUNE[i++ % TUNE.length]; if (f) tone(f, 0.42, 'triangle', 0.045); }, 340);
}
export function stopMusic() { if (musicTimer) { clearInterval(musicTimer); musicTimer = null; } }
