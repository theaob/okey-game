/**
 * Small synthesized sound cues (Web Audio, no sound files). Every sound is made
 * here from oscillators and filtered noise so the game has its own voice.
 */
import { settings } from "./settings";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

function ac(): AudioContext | null {
  if (!settings.sound) return null;
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    master = ctx.createGain();
    master.gain.value = 0.55;
    // A gentle limiter so stacked cues never clip.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 6;
    master.connect(comp).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** Browsers start audio muted until the first touch; call this from an input handler. */
export function unlockAudio() {
  ac();
}

type Wave = OscillatorType;

function tone(freq: number, dur: number, opts: { type?: Wave; vol?: number; at?: number; slide?: number; attack?: number } = {}) {
  const c = ac();
  if (!c || !master) return;
  const t0 = c.currentTime + (opts.at ?? 0);
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opts.type ?? "triangle";
  o.frequency.setValueAtTime(freq, t0);
  if (opts.slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * opts.slide), t0 + dur);
  const vol = opts.vol ?? 0.3;
  const a = opts.attack ?? 0.004;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function hiss(dur: number, opts: { freq?: number; q?: number; vol?: number; at?: number; type?: BiquadFilterType; sweep?: number } = {}) {
  const c = ac();
  if (!c || !master || !noise) return;
  const t0 = c.currentTime + (opts.at ?? 0);
  const s = c.createBufferSource();
  s.buffer = noise;
  const f = c.createBiquadFilter();
  f.type = opts.type ?? "bandpass";
  f.frequency.setValueAtTime(opts.freq ?? 2000, t0);
  if (opts.sweep) f.frequency.exponentialRampToValueAtTime(opts.freq! * opts.sweep, t0 + dur);
  f.Q.value = opts.q ?? 1.5;
  const g = c.createGain();
  g.gain.setValueAtTime(opts.vol ?? 0.3, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(f).connect(g).connect(master);
  s.start(t0, Math.random() * 0.3);
  s.stop(t0 + dur + 0.02);
}

/** A major-pentatonic ladder, so rising cues always sound pleasant together. */
const LADDER = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];
const note = (base: number, step: number) => base * Math.pow(2, LADDER[Math.min(step, LADDER.length - 1)]! / 12);

export const sfx = {
  /** Picking a tile up off the rack. */
  pick() {
    tone(980, 0.05, { type: "square", vol: 0.05, slide: 1.25 });
    hiss(0.03, { freq: 5200, q: 3, vol: 0.12 });
  },
  /** A tile clacking into a rack slot. */
  place() {
    hiss(0.045, { freq: 2600, q: 4, vol: 0.35 });
    tone(330 + Math.random() * 30, 0.07, { type: "sine", vol: 0.28, slide: 0.6 });
  },
  /** A tile slapped down on the table. */
  slap(big = false) {
    hiss(0.07, { freq: 1500, q: 2.5, vol: big ? 0.55 : 0.4 });
    tone(big ? 150 : 200, 0.11, { type: "sine", vol: big ? 0.45 : 0.3, slide: 0.5 });
  },
  /** Drawing a tile: a quick slide. */
  draw() {
    hiss(0.12, { freq: 900, q: 1.2, vol: 0.18, sweep: 3, type: "bandpass" });
    tone(520, 0.05, { type: "triangle", vol: 0.08, at: 0.08, slide: 1.4 });
  },
  /** One counted tile while scoring a meld; step raises the pitch. */
  count(step: number) {
    tone(note(523, step), 0.09, { type: "square", vol: 0.07 });
    tone(note(1046, step), 0.06, { type: "triangle", vol: 0.06 });
  },
  /** The score lands. */
  score(big = false) {
    tone(196, 0.22, { type: "sine", vol: 0.4, slide: 0.55 });
    hiss(0.12, { freq: 700, q: 0.8, vol: big ? 0.35 : 0.2 });
    const base = big ? 392 : 330;
    [0, 4, 7].forEach((st, i) => tone(base * Math.pow(2, st / 12), 0.18, { type: "triangle", vol: 0.12, at: 0.02 + i * 0.035 }));
  },
  /** Your turn starts. */
  turn() {
    tone(660, 0.12, { type: "sine", vol: 0.14 });
    tone(990, 0.16, { type: "sine", vol: 0.1, at: 0.07 });
  },
  /** Your time is almost up. */
  tick() {
    tone(1150, 0.04, { type: "square", vol: 0.06 });
  },
  /** A rejected move. */
  nope() {
    tone(180, 0.1, { type: "square", vol: 0.08, slide: 0.8 });
    tone(150, 0.12, { type: "square", vol: 0.08, at: 0.08, slide: 0.8 });
  },
  /** Buttons. */
  click() {
    tone(1400, 0.03, { type: "square", vol: 0.05, slide: 0.7 });
    hiss(0.02, { freq: 3500, q: 2, vol: 0.12 });
  },
  /** Water bubbling in a hookah, then a breath out. Softer when it's someone else's. */
  bubble(mine = true) {
    const k = mine ? 1 : 0.45;
    for (let i = 0; i < 9; i++)
      tone(170 + Math.random() * 130, 0.07, { type: "sine", vol: 0.2 * k, at: i * 0.075 + Math.random() * 0.03, slide: 1.7 });
    hiss(0.2, { freq: 1100, q: 0.7, vol: 0.09 * k, at: 0.85, sweep: 0.6 });
  },
  /** You win the round. */
  win() {
    const seq = [0, 4, 7, 12, 16, 19, 24];
    seq.forEach((st, i) => tone(392 * Math.pow(2, st / 12), 0.25, { type: "triangle", vol: 0.14, at: i * 0.07 }));
    tone(98, 0.6, { type: "sine", vol: 0.4, slide: 0.5 });
  },
  /** Someone else wins. */
  lose() {
    [7, 4, 0].forEach((st, i) => tone(262 * Math.pow(2, st / 12), 0.22, { type: "triangle", vol: 0.1, at: i * 0.11 }));
  },
};
