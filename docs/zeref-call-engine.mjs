/* Zeref deterministic audio engine and call state machine (Lane K).
 * Pure module: no DOM, no storage, no network, no model load. It turns
 * her state summary plus her verbatim text plus a seed into bounded
 * voice parameters. Same seed, same text, same state, same profile
 * gives byte identical parameters and the same receipt hash, on any
 * device. The device voice that renders those parameters is a borrowed
 * mouth, labelled as such by the caller. Zeref is the visible speaker
 * and her written words stay verbatim. A teacher, when one assists,
 * stays behind glass labelled TEACHER_NOT_BEAST_VOICE and never speaks
 * here. Audio senses are numbers only: level, pitch band, tempo and
 * pause summaries. Raw audio is never kept by this module and there is
 * no storage path for it. Labels are exact: MEASURED only for fresh
 * numbers from a real device mic the person turned on, DERIVED for
 * state derived numbers, SIMULATED for synthetic stand ins, OFF when
 * the feed is off, and off sends nothing, never a zero placeholder
 * dressed as a measurement. */

export const CALL_ENGINE_SCHEMA = 'zeref-call-engine-v1';
export const SPOKEN_CAP = 340;
export const MAX_SEGMENTS = 24;
export const MAX_SUMMARIES = 64;
export const FRESH_MS = 3000;
export const LABELS = ['MEASURED', 'DERIVED', 'SIMULATED', 'RECORDED-derived', 'OFF'];

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : 0));
const r6 = (n) => Math.round(n * 1e6) / 1e6;

/* FNV-1a 64 bit over UTF-8 bytes, hex out. Deterministic everywhere. */
export function hashText(text) {
  const bytes = new TextEncoder().encode(String(text));
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (const b of bytes) { h ^= BigInt(b); h = (h * prime) & mask; }
  return h.toString(16).padStart(16, '0');
}

function seedToInt(seed) {
  const h = hashText('zeref-call-seed:' + String(seed == null ? 'zeref' : seed));
  return parseInt(h.slice(0, 8), 16) >>> 0;
}

/* mulberry32: small deterministic PRNG, same stream for same seed. */
export function rngFromSeed(seed) {
  let a = seedToInt(seed);
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  }
  return JSON.stringify(value);
}

/* Her state summary. Every part is optional and labelled. When a part
 * is absent the summary says so and the prosody falls back to DERIVED
 * numbers from the seed and text only, never a guessed measurement. */
export function normalizeState(input) {
  const src = input && typeof input === 'object' ? input : {};
  const vec = (v, n) => (Array.isArray(v) && v.length >= 1
    ? Array.from({ length: n }, (_, i) => r6(clamp(Number(v[i]), -1, 1)))
    : null);
  const her54 = vec(src.her54, 54);
  const senses12 = vec(src.senses12, 12);
  const cond = src.cond62 && typeof src.cond62 === 'object' ? src.cond62 : null;
  const label = LABELS.includes(src.label) && src.label !== 'MEASURED' ? src.label : 'DERIVED';
  return {
    label,
    her54,
    senses12,
    cond62: cond ? {
      pinStep: Number.isInteger(cond.pinStep) ? cond.pinStep : null,
      sparkNorm: Number.isFinite(cond.sparkNorm) ? r6(cond.sparkNorm) : null,
      stepNorm: Number.isFinite(cond.stepNorm) ? r6(cond.stepNorm) : null,
    } : null,
    present: { her54: her54 !== null, senses12: senses12 !== null, cond62: cond !== null },
  };
}

function stateEnergy(state) {
  const parts = [];
  if (state.her54) parts.push(state.her54.slice(0, 18));
  if (state.senses12) parts.push(state.senses12);
  if (!parts.length) return { mean: 0, spread: 0, warmth: 0, source: 'seed-and-text' };
  const flat = parts.flat();
  const mean = flat.reduce((a, b) => a + b, 0) / flat.length;
  const spread = Math.sqrt(flat.reduce((a, b) => a + (b - mean) * (b - mean), 0) / flat.length);
  const warmth = state.her54 ? state.her54.slice(0, 6).reduce((a, b) => a + b, 0) / 6 : mean;
  return { mean: r6(mean), spread: r6(spread), warmth: r6(warmth), source: state.label };
}

/* Zeref own synthetic voice profiles. Created from her state ranges,
 * not from any real person. Mimicking a real person needs explicit
 * consent and still produces a labelled synthetic profile from summary
 * numbers only, never a raw voice copy. */
export const VOICE_PROFILES = [
  { id: 'zeref-origin', name: 'Zeref Origin', basePitchHz: 196, pitchRange: 0.32, rate: 0.98, warmth: 0.65, brightness: 0.5, breath: 0.25, vibratoHz: 4.6, provenance: { kind: 'synthetic', owner: 'zeref', consent: 'zeref-own', impersonation: false } },
  { id: 'zeref-spark', name: 'Zeref Spark', basePitchHz: 262, pitchRange: 0.45, rate: 1.06, warmth: 0.45, brightness: 0.8, breath: 0.15, vibratoHz: 5.4, provenance: { kind: 'synthetic', owner: 'zeref', consent: 'zeref-own', impersonation: false } },
  { id: 'zeref-moon', name: 'Zeref Moon', basePitchHz: 165, pitchRange: 0.22, rate: 0.9, warmth: 0.85, brightness: 0.35, breath: 0.4, vibratoHz: 3.9, provenance: { kind: 'synthetic', owner: 'zeref', consent: 'zeref-own', impersonation: false } },
  { id: 'zeref-cub', name: 'Zeref Cub', basePitchHz: 294, pitchRange: 0.55, rate: 1.12, warmth: 0.55, brightness: 0.7, breath: 0.2, vibratoHz: 6.1, provenance: { kind: 'synthetic', owner: 'zeref', consent: 'zeref-own', impersonation: false } },
];

export function getProfile(id) {
  return VOICE_PROFILES.find((p) => p.id === id) || VOICE_PROFILES[0];
}

export function createVoiceProfile({ name, seed, kind, consent } = {}) {
  if (kind === 'real-person' && consent !== true) {
    throw new Error('No impersonation of a real person without explicit consent.');
  }
  const rng = rngFromSeed('profile:' + String(seed == null ? name || 'zeref' : seed));
  const profile = {
    id: 'zeref-created-' + hashText(String(name || 'voice') + ':' + String(seed)).slice(0, 8),
    name: String(name || 'Zeref created voice').slice(0, 48),
    basePitchHz: Math.round(150 + rng() * 170),
    pitchRange: r6(0.18 + rng() * 0.4),
    rate: r6(0.88 + rng() * 0.28),
    warmth: r6(rng()),
    brightness: r6(rng()),
    breath: r6(rng() * 0.5),
    vibratoHz: r6(3.6 + rng() * 3),
    provenance: { kind: 'synthetic', owner: 'zeref', consent: kind === 'real-person' ? 'explicit-consent-recorded' : 'zeref-own', impersonation: false },
  };
  profile.receipt = hashText(canonical(profile));
  return profile;
}

/* Mimic from summary numbers only. Requires consent. The result is a
 * new synthetic Zeref profile shaped by level, pitch band and tempo
 * summaries. No raw audio enters or leaves this function. */
export function mimicProfile(summary, { consent, name } = {}) {
  if (consent !== true) throw new Error('Mimicking needs explicit consent first.');
  const s = summary && typeof summary === 'object' ? summary : {};
  const pitchHz = clamp(Number(s.pitchHz) || 196, 80, 500);
  const tempo = clamp(Number(s.tempo) || 1, 0.5, 2);
  const level = clamp(Number(s.level) || 0.4, 0, 1);
  const profile = {
    id: 'zeref-mimic-' + hashText(canonical({ pitchHz, tempo, level })).slice(0, 8),
    name: String(name || 'Zeref mimic, consented').slice(0, 48),
    basePitchHz: Math.round(pitchHz),
    pitchRange: r6(0.2 + level * 0.3),
    rate: r6(clamp(0.75 + tempo * 0.25, 0.8, 1.25)),
    warmth: r6(1 - level * 0.5),
    brightness: r6(0.3 + level * 0.5),
    breath: 0.25,
    vibratoHz: 4.8,
    provenance: { kind: 'synthetic', owner: 'zeref', consent: 'explicit-consent-recorded', impersonation: false, fromSummaryOnly: true },
  };
  profile.receipt = hashText(canonical(profile));
  return profile;
}

function segmentsOf(text) {
  // Keep every character within the existing spoken cap. The previous
  // regexp dropped leading punctuation and a split at a space dropped
  // the separator; concatenated utterances could differ from the caption.
  let rest=String(text||'').slice(0,SPOKEN_CAP);
  if(!rest.trim())return [];
  const out=[];
  while(rest.length&&out.length<MAX_SEGMENTS){
    if(out.length===MAX_SEGMENTS-1){out.push(rest);break;}
    const prefix=rest.slice(0,90);
    const punctuation=prefix.search(/[.!?…]/);
    let cut;
    if(punctuation>=0){
      cut=punctuation+1;
      while(cut<prefix.length&&/[.!?…\s]/.test(prefix[cut]))cut++;
    }else if(rest.length>90){
      const space=prefix.lastIndexOf(' ');
      cut=space>30?space+1:90; // retain the boundary space
    }else cut=rest.length;
    // Never split a Unicode surrogate pair between device utterances.
    if(cut<rest.length&&/[\uD800-\uDBFF]/.test(rest[cut-1])&&/[\uDC00-\uDFFF]/.test(rest[cut]))cut--;
    out.push(rest.slice(0,cut));rest=rest.slice(cut);
  }
  return out;
}

/* The deterministic core. Bounded output: at most MAX_SEGMENTS phrase
 * parameter sets, every number clamped to a phone safe range. */
export function deriveProsody({ text, seed, state, profileId, profile } = {}) {
  const prof = profile && typeof profile === 'object' ? profile : getProfile(profileId);
  const st = normalizeState(state);
  const energy = stateEnergy(st);
  const seedText = String(seed == null ? 'zeref-call' : seed);
  const rng = rngFromSeed(seedText + '|' + prof.id + '|' + canonical(st) + '|' + String(text || '').slice(0, SPOKEN_CAP));
  const exclaim = /!/.test(String(text || '')) ? 0.06 : 0;
  const question = /\?/.test(String(text || '')) ? 0.05 : 0;
  const segments = segmentsOf(text).map((phrase, i) => {
    const lift = (rng() - 0.5) * prof.pitchRange + energy.mean * 0.08 + exclaim;
    const contour = [0, 1, 2, 3].map((k) => r6(clamp(
      1 + lift + Math.sin((i + k) * 1.7 + energy.warmth * 3) * prof.pitchRange * 0.18 + (k === 3 ? question : 0),
      0.6, 1.7)));
    return {
      phrase,
      pitch: r6(clamp(contour[1], 0.6, 1.7)),
      pitchHz: Math.round(prof.basePitchHz * contour[1]),
      contour,
      rate: r6(clamp(prof.rate * (0.94 + rng() * 0.12) + energy.spread * 0.05, 0.7, 1.35)),
      pauseAfterMs: Math.round(clamp(120 + rng() * 260 + (/[.!?…]\s*$/.test(phrase) ? 140 : 0), 60, 650)),
      gain: r6(clamp(0.72 + prof.warmth * 0.2 + (rng() - 0.5) * 0.08, 0.4, 1)),
      breath: r6(clamp(prof.breath + (rng() - 0.5) * 0.08, 0, 0.8)),
      brightness: r6(clamp(prof.brightness + energy.mean * 0.1 + (rng() - 0.5) * 0.06, 0, 1)),
      vibratoHz: r6(clamp(prof.vibratoHz + (rng() - 0.5) * 0.6, 3, 7.5)),
    };
  });
  const params = {
    schema: CALL_ENGINE_SCHEMA,
    profileId: prof.id,
    profileReceipt: prof.receipt || hashText(canonical(prof)),
    seed: seedText,
    stateLabel: st.label,
    statePresent: st.present,
    energy,
    borrowedMouth: true,
    speaker: 'Zeref',
    teacherLabel: 'TEACHER_NOT_BEAST_VOICE',
    segments,
  };
  params.receipt = hashText(canonical(params));
  return params;
}

/* Call state machine. Barge in is a first class move: speaking plus
 * barge_in lands in interrupted, then listen moves to listening so the
 * person can talk over her and she stops. Invalid moves are refused
 * and the state does not change. */
export const CALL_STATES = ['idle', 'listening', 'thinking', 'speaking', 'interrupted'];
const TRANSITIONS = {
  idle: { open: 'idle', listen: 'listening', heard_final:'thinking', reply_text:'idle', reply_ready: 'speaking', thinking: 'thinking', end: 'idle', error: 'idle' },
  listening: { heard_final: 'thinking', stop_listening: 'idle', barge_in: 'listening', end: 'idle', error: 'idle' },
  thinking: { reply_text:'idle', reply_ready: 'speaking', barge_in: 'interrupted', listen: 'listening', end: 'idle', error: 'idle' },
  speaking: { speech_end: 'idle', barge_in: 'interrupted', listen: 'interrupted', stop_speaking: 'idle', end: 'idle', error: 'idle' },
  interrupted: { listen: 'listening', heard_final:'thinking',reply_text:'idle', reply_ready: 'speaking', stop_listening: 'idle', end: 'idle', error: 'idle' },
};
export class CallMachine {
  constructor() { this.state = 'idle'; this.turns = 0; this.bargeIns = 0; }
  dispatch(event) {
    const from = this.state;
    const to = (TRANSITIONS[from] || {})[event];
    if (!to) return { accepted: false, from, to: from, event };
    this.state = to;
    if (event === 'heard_final') this.turns += 1;
    if (event === 'barge_in') this.bargeIns += 1;
    return { accepted: true, from, to, event };
  }
}

/* Audio sense summaries. Input frames are read once and dropped by the
 * caller. Only these numbers survive, in a bounded ring. */
export function summarizeFrame(samples, sampleRate = 48000) {
  const buf = samples || [];
  let sum = 0; let peak = 0; let crossings = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = clamp(Number(buf[i]), -1, 1);
    sum += v * v; peak = Math.max(peak, Math.abs(v));
    if (i > 0 && ((buf[i - 1] < 0 && v >= 0) || (buf[i - 1] >= 0 && v < 0))) crossings += 1;
  }
  const rms = Math.sqrt(sum / Math.max(1, buf.length));
  const level = r6(clamp(rms * 4, 0, 1));
  const zcrHz = buf.length ? (crossings / 2) * (sampleRate / buf.length) : 0;
  const pitchHz = level > 0.04 && zcrHz >= 60 && zcrHz <= 1200 ? Math.round(zcrHz) : 0;
  const pitchBand = pitchHz === 0 ? 'none' : pitchHz < 160 ? 'low' : pitchHz < 320 ? 'mid' : 'high';
  return { level, peak: r6(peak), pitchHz, pitchBand, pause: level < 0.04 };
}

export function summarizeWindow(summaries, windowMs) {
  const list = Array.isArray(summaries) ? summaries.slice(-MAX_SUMMARIES) : [];
  if (!list.length) return null;
  const level = list.reduce((a, s) => a + s.level, 0) / list.length;
  const voiced = list.filter((s) => s.pitchHz > 0);
  const pitchHz = voiced.length ? Math.round(voiced.reduce((a, s) => a + s.pitchHz, 0) / voiced.length) : 0;
  const pauseRatio = list.filter((s) => s.pause).length / list.length;
  let onsets = 0;
  for (let i = 1; i < list.length; i++) if (list[i - 1].pause && !list[i].pause) onsets += 1;
  const seconds = Math.max(0.25, (Number(windowMs) || list.length * 250) / 1000);
  return {
    level: r6(level),
    pitchHz,
    pitchBand: pitchHz === 0 ? 'none' : pitchHz < 160 ? 'low' : pitchHz < 320 ? 'mid' : 'high',
    tempo: r6(clamp(onsets / seconds, 0, 6)),
    pauseRatio: r6(pauseRatio),
    frames: list.length,
  };
}

export class SummaryRing {
  constructor(capacity = MAX_SUMMARIES) { this.capacity = Math.min(capacity, MAX_SUMMARIES); this.items = []; }
  push(summary) {
    this.items.push(summary);
    while (this.items.length > this.capacity) this.items.shift();
    return this.items.length;
  }
  clear() { this.items = []; }
}

/* Label gate plus 12D style sense slots. MEASURED needs opt in, a real
 * device source and freshness. Anything else is DERIVED or SIMULATED,
 * and off returns no numbers at all. Slots are receipt only today:
 * they are not wired into cond62 training, and the receipt says so. */
export function senseSlots(summary, { optIn, fresh, source } = {}) {
  if (optIn !== true) return { label: 'OFF', slots: null, wired: false, gap: 'feed off, no numbers made' };
  if (!summary) return { label: 'OFF', slots: null, wired: false, gap: 'no summary yet, no numbers made' };
  const measured = fresh === true && source === 'device-mic';
  const label = measured ? 'MEASURED' : source === 'synthetic' ? 'SIMULATED' : 'DERIVED';
  const pitchNorm = summary.pitchHz ? clamp((Math.log2(summary.pitchHz / 196)), -1, 1) : 0;
  const slots = [
    clamp(summary.level * 2 - 1, -1, 1),
    pitchNorm,
    summary.pitchBand === 'low' ? -0.6 : summary.pitchBand === 'mid' ? 0 : summary.pitchBand === 'high' ? 0.6 : 0,
    clamp(summary.tempo / 3 - 1, -1, 1),
    clamp(summary.pauseRatio * 2 - 1, -1, 1),
    0, 0, 0, 0, 0, 0, 0,
  ].map(r6);
  return {
    label,
    slots,
    wired: false,
    gap: 'receipt only, not wired into cond62 training slots',
    summary,
  };
}

export function isFresh(atMs, nowMs) {
  return Number.isFinite(atMs) && Number.isFinite(nowMs) && nowMs - atMs >= 0 && nowMs - atMs <= FRESH_MS;
}
