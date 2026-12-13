// Verdigris Wardens — WebAudio synth: no audio files, every sound is a few
// oscillators. A soft clockwork-garden palette: plucked strings, brass ticks,
// water drops, and a slow music-box loop under the battle.

let ctx = null;
let muted = false;
let musicTimer = null;
let step = 0;

// A wistful music-box figure in D major pentatonic, one note per tick.
const MELODY = [587, 0, 740, 880, 0, 740, 659, 0, 587, 0, 494, 587, 0, 440, 494, 0,
  587, 0, 740, 880, 988, 0, 880, 740, 659, 0, 587, 659, 0, 0, 0, 0];
const BASS = [147, 0, 0, 0, 196, 0, 0, 0, 165, 0, 0, 0, 131, 0, 0, 0,
  147, 0, 0, 0, 196, 0, 0, 0, 165, 0, 0, 0, 147, 0, 0, 0];

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
  return ctx;
}

export function setMuted(value) { muted = value; return muted; }
export function isMuted() { return muted; }

function tone(freq, dur, type = 'sine', gain = 0.12, when = 0, slideTo = null) {
  if (!ctx || muted || !freq) return;
  const t0 = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

function noise(dur, gain = 0.08, freq = 1200, when = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + when;
  const len = Math.max(1, (ctx.sampleRate * dur) | 0);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buffer;
  const filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = freq;
  const g = ctx.createGain(); g.gain.value = gain;
  src.connect(filter).connect(g).connect(ctx.destination);
  src.start(t0);
}

export const sfx = {
  select() { tone(880, 0.09, 'triangle', 0.07); tone(1318, 0.12, 'triangle', 0.05, 0.05); },
  step() { noise(0.05, 0.025, 700); },
  move() { tone(392, 0.14, 'triangle', 0.06, 0, 587); },
  swing() { noise(0.16, 0.09, 2400); tone(220, 0.12, 'sawtooth', 0.03, 0, 110); },
  shoot() { tone(1568, 0.1, 'square', 0.045, 0, 784); noise(0.08, 0.05, 3200); },
  hit() { noise(0.14, 0.13, 500); tone(147, 0.18, 'triangle', 0.12, 0, 98); },
  crit() { tone(1046, 0.2, 'triangle', 0.12); tone(1568, 0.26, 'triangle', 0.1, 0.07); noise(0.18, 0.1, 900); },
  miss() { noise(0.14, 0.05, 3600); },
  heal() { [659, 880, 1108].forEach((f, i) => tone(f, 0.3, 'sine', 0.07, i * 0.09)); },
  shield() { tone(523, 0.25, 'triangle', 0.08); tone(784, 0.3, 'triangle', 0.06, 0.06); },
  gust() { noise(0.35, 0.1, 900); tone(330, 0.3, 'sine', 0.05, 0, 660); },
  death() { tone(392, 0.4, 'triangle', 0.1, 0, 131); noise(0.3, 0.07, 600); },
  turn() { tone(1175, 0.12, 'triangle', 0.06); },
  enemyTurn() { tone(311, 0.16, 'triangle', 0.07); tone(233, 0.2, 'triangle', 0.06, 0.1); },
  victory() { [587, 740, 880, 1175, 880, 1175].forEach((f, i) => tone(f, 0.42, 'triangle', 0.1, i * 0.14)); },
  defeat() { [440, 392, 330, 262].forEach((f, i) => tone(f, 0.5, 'triangle', 0.09, i * 0.2)); },
};

export function startMusic() {
  if (!ensureAudio() || musicTimer) return;
  musicTimer = setInterval(() => {
    if (muted || !ctx) return;
    const note = MELODY[step % MELODY.length];
    const bass = BASS[step % BASS.length];
    if (note) { tone(note, 0.55, 'sine', 0.035); tone(note * 2, 0.3, 'sine', 0.012); }
    if (bass) tone(bass, 0.9, 'triangle', 0.045);
    if (step % 4 === 2) noise(0.03, 0.008, 5200); // clockwork tick
    step++;
  }, 330);
}

export function stopMusic() {
  if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
}
