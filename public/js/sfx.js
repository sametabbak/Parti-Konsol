// Dosya gerektirmeyen küçük ses efektleri (Web Audio ile üretilir).
let ctx = null;

export function unlockAudio() {
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
  } catch {}
}

function tone({ freq = 440, to = null, dur = 0.08, type = 'square', vol = 0.15, delay = 0 }) {
  if (!ctx || ctx.state !== 'running') return;
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise({ dur = 0.4, vol = 0.3, freq = 800, delay = 0 }) {
  if (!ctx || ctx.state !== 'running') return;
  const t0 = ctx.currentTime + delay;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(t0);
}

let lastHit = 0;
let lastThud = 0;
export const sfx = {
  hit(power = 0.5) {
    const now = performance.now();
    if (now - lastHit < 40) return;
    lastHit = now;
    tone({ freq: 380 + power * 500, to: 180, dur: 0.07, type: 'triangle', vol: 0.12 + power * 0.18 });
  },
  wall() { tone({ freq: 240, to: 140, dur: 0.05, type: 'triangle', vol: 0.08 }); },
  goal() { [523, 659, 784, 1046].forEach((f, i) => tone({ freq: f, dur: 0.16, type: 'square', vol: 0.1, delay: i * 0.09 })); },
  join() { tone({ freq: 660, to: 990, dur: 0.12, type: 'sine', vol: 0.12 }); },
  win() { [523, 659, 784, 659, 784, 1046].forEach((f, i) => tone({ freq: f, dur: 0.2, type: 'square', vol: 0.1, delay: i * 0.13 })); },
  count() { tone({ freq: 880, dur: 0.09, type: 'sine', vol: 0.12 }); },
  // Sallanan Kule
  drop() { tone({ freq: 520, to: 260, dur: 0.18, type: 'sine', vol: 0.12 }); },
  thud(power = 0.5) {
    const now = performance.now();
    if (now - lastThud < 70) return;
    lastThud = now;
    tone({ freq: 120 + power * 60, to: 60, dur: 0.12, type: 'triangle', vol: 0.12 + power * 0.2 });
    noise({ dur: 0.08, vol: 0.05 + power * 0.1, freq: 600 });
  },
  perfect() { [784, 988, 1318].forEach((f, i) => tone({ freq: f, dur: 0.12, type: 'sine', vol: 0.12, delay: i * 0.07 })); },
  crash() { noise({ dur: 1.2, vol: 0.35, freq: 500 }); tone({ freq: 200, to: 50, dur: 0.9, type: 'sawtooth', vol: 0.08 }); },
  boom() { noise({ dur: 0.9, vol: 0.5, freq: 900 }); tone({ freq: 90, to: 30, dur: 0.6, type: 'sine', vol: 0.3 }); },
  card() { tone({ freq: 300, to: 900, dur: 0.25, type: 'sawtooth', vol: 0.07 }); },
  tick() { tone({ freq: 1200, dur: 0.04, type: 'sine', vol: 0.06 }); },
};
