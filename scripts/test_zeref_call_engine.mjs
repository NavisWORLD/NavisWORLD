import assert from 'node:assert';
import { readFileSync, statSync } from 'node:fs';
import {
  CALL_STATES, CallMachine, MAX_SEGMENTS, SummaryRing, VOICE_PROFILES,
  createVoiceProfile, deriveProsody, isFresh, mimicProfile, senseSlots,
  summarizeFrame, summarizeWindow,
} from '../docs/zeref-call-engine.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const engine = read('../docs/zeref-call-engine.mjs');
const callUi = read('../docs/zeref-call.mjs');
const chat = read('../docs/chat.js');
const index = read('../docs/index.html');

// Determinism: same seed, same text, same state, same profile, same params.
const state = { label: 'DERIVED', her54: Array.from({ length: 54 }, (_, i) => Math.sin(i) * 0.5), senses12: Array(12).fill(0.1), cond62: { pinStep: 55984, sparkNorm: 0.065171, stepNorm: 0.038378 } };
const a = deriveProsody({ text: 'I love this one! Rawr. Are you here?', seed: 'pin-55984', state, profileId: 'zeref-origin' });
const b = deriveProsody({ text: 'I love this one! Rawr. Are you here?', seed: 'pin-55984', state, profileId: 'zeref-origin' });
assert.deepEqual(a, b);
assert.equal(a.receipt, b.receipt);
assert.match(a.receipt, /^[0-9a-f]{16}$/);
const c = deriveProsody({ text: 'I love this one! Rawr. Are you here?', seed: 'pin-1', state, profileId: 'zeref-origin' });
assert.notEqual(a.receipt, c.receipt);
const d = deriveProsody({ text: 'Different words entirely.', seed: 'pin-55984', state, profileId: 'zeref-origin' });
assert.notEqual(a.receipt, d.receipt);
assert.equal(a.speaker, 'Zeref');
assert.equal(a.borrowedMouth, true);
assert.equal(a.teacherLabel, 'TEACHER_NOT_BEAST_VOICE');
assert.equal(a.stateLabel, 'DERIVED');
assert.ok(a.segments.length >= 2 && a.segments.length <= MAX_SEGMENTS);
for (const seg of a.segments) {
  assert.ok(seg.pitch >= 0.6 && seg.pitch <= 1.7, 'pitch bounded');
  assert.ok(seg.rate >= 0.7 && seg.rate <= 1.35, 'rate bounded');
  assert.ok(seg.pauseAfterMs >= 60 && seg.pauseAfterMs <= 650, 'pause bounded');
  assert.equal(seg.contour.length, 4);
}
// Absent state is labelled, never dressed as a measurement.
const bare = deriveProsody({ text: 'Hello.', seed: 's', state: null });
assert.equal(bare.statePresent.her54, false);
assert.equal(bare.energy.source, 'seed-and-text');
const fakeMeasured = deriveProsody({ text: 'Hello.', seed: 's', state: { label: 'MEASURED', her54: Array(54).fill(0) } });
assert.equal(fakeMeasured.stateLabel, 'DERIVED', 'state summary can never claim MEASURED');

// Call state machine: full fluid loop plus barge in.
assert.deepEqual(CALL_STATES, ['idle', 'listening', 'thinking', 'speaking', 'interrupted']);
const m = new CallMachine();
assert.equal(m.dispatch('open').to, 'idle');
assert.equal(m.dispatch('listen').to, 'listening');
assert.equal(m.dispatch('heard_final').to, 'thinking');
assert.equal(m.dispatch('reply_ready').to, 'speaking');
assert.equal(m.dispatch('barge_in').to, 'interrupted');
assert.equal(m.dispatch('listen').to, 'listening');
assert.equal(m.dispatch('heard_final').to, 'thinking');
assert.equal(m.dispatch('reply_ready').to, 'speaking');
assert.equal(m.dispatch('speech_end').to, 'idle');
assert.equal(m.turns, 2);
assert.equal(m.bargeIns, 1);
const bad = m.dispatch('heard_final');
assert.equal(bad.accepted, false);
assert.equal(m.state, 'idle', 'invalid move does not change state');

// Audio senses: summaries only, exact labels, off means no numbers.
const tone = Float32Array.from({ length: 2048 }, (_, i) => Math.sin(2 * Math.PI * 220 * i / 48000) * 0.5);
const frame = summarizeFrame(tone, 48000);
assert.ok(frame.level > 0.3 && frame.level <= 1);
assert.ok(frame.pitchHz > 0 && frame.pitchBand !== 'none');
const silence = summarizeFrame(new Float32Array(2048), 48000);
assert.equal(silence.pause, true);
const win = summarizeWindow([frame, silence, frame, silence], 1000);
assert.ok(win.pauseRatio > 0 && win.tempo >= 0);
assert.equal(senseSlots(win, { optIn: false, fresh: true, source: 'device-mic' }).label, 'OFF');
assert.equal(senseSlots(win, { optIn: false, fresh: true, source: 'device-mic' }).slots, null);
assert.equal(senseSlots(win, { optIn: true, fresh: true, source: 'device-mic' }).label, 'MEASURED');
assert.equal(senseSlots(win, { optIn: true, fresh: false, source: 'device-mic' }).label, 'DERIVED');
assert.equal(senseSlots(win, { optIn: true, fresh: true, source: 'synthetic' }).label, 'SIMULATED');
const slots = senseSlots(win, { optIn: true, fresh: true, source: 'device-mic' });
assert.equal(slots.slots.length, 12);
assert.equal(slots.wired, false);
assert.match(slots.gap, /not wired into cond62/);
assert.equal(isFresh(1000, 2000), true);
assert.equal(isFresh(1000, 9000), false);
const ring = new SummaryRing(4);
for (let i = 0; i < 20; i++) ring.push(frame);
assert.equal(ring.items.length, 4, 'summary memory bounded');

// Voice creation and mimicking: synthetic, consented, provenance kept.
assert.ok(VOICE_PROFILES.length >= 4);
for (const p of VOICE_PROFILES) {
  assert.equal(p.provenance.kind, 'synthetic');
  assert.equal(p.provenance.impersonation, false);
}
const made1 = createVoiceProfile({ name: 'Test voice', seed: 'abc' });
const made2 = createVoiceProfile({ name: 'Test voice', seed: 'abc' });
assert.deepEqual(made1, made2, 'voice creation is deterministic');
assert.throws(() => createVoiceProfile({ name: 'X', kind: 'real-person' }), /consent/);
assert.throws(() => mimicProfile(win, {}), /consent/);
const mimic = mimicProfile(win, { consent: true });
assert.equal(mimic.provenance.fromSummaryOnly, true);
assert.equal(mimic.provenance.impersonation, false);

// No raw audio storage path anywhere in the call lane.
for (const src of [engine, callUi]) {
  assert.doesNotMatch(src, /MediaRecorder/);
  assert.doesNotMatch(src, /indexedDB/);
  assert.doesNotMatch(src, /createObjectURL/);
}
assert.doesNotMatch(engine, /localStorage|fetch\(|document\.|window\./, 'engine is pure');
assert.match(callUi, /getUserMedia\(\{ audio: true, video: false \}\)/);
assert.match(callUi, /stopMicNumbers/);
assert.match(callUi, /TEACHER_NOT_BEAST_VOICE/);
assert.match(callUi, /borrowed mouth/);

// Lazy load: engine and call UI load only from the Call tap path.
assert.match(chat, /import\('\.\/zeref-call\.mjs\?v=permissions1'\)/);
assert.doesNotMatch(index, /zeref-call\.mjs/);
assert.doesNotMatch(index, /zeref-call\.css/);
assert.match(callUi, /zeref-call\.css\?v=call1/);
assert.match(chat, /AudioContext/);
assert.match(chat, /resume\(\)/);
assert.doesNotMatch(callUi, /\.autoplay\s*=/);

// Call screen contract: verbatim caption prominent, receipts collapsed,
// Zeref visible speaker, existing routes and controls preserved.
for (const id of ['call-open', 'call-screen', 'call-state', 'call-line', 'call-user-line',
  'call-speaker', 'call-profile', 'call-listen', 'call-interrupt', 'call-mic-numbers',
  'call-create-voice', 'call-mimic', 'call-camera', 'call-end', 'call-receipts',
  'call-receipt-text', 'call-sense', 'panel-talk', 'mic', 'voice-toggle']) {
  assert.match(index, new RegExp('id="' + id + '"'), 'missing ' + id);
}
assert.match(index, /<details class="call-receipts" id="call-receipts">/);
assert.doesNotMatch(index, /<details class="call-receipts" id="call-receipts" open/);
assert.match(index, /TEACHER_NOT_BEAST_VOICE/);
assert.match(chat, /bargeIn/);
assert.match(chat, /heard_final/);

// DOM and size budget for the lazy call lane.
const callSection = index.slice(index.indexOf('id="call-screen"'), index.indexOf('</section>', index.indexOf('id="call-screen"')));
const nodes = (callSection.match(/<[a-z]/gi) || []).length;
assert.ok(nodes <= 60, 'call screen DOM budget, saw ' + nodes);
const engineBytes = statSync(new URL('../docs/zeref-call-engine.mjs', import.meta.url)).size;
const uiBytes = statSync(new URL('../docs/zeref-call.mjs', import.meta.url)).size;
assert.ok(engineBytes < 24000 && uiBytes < 20000, 'lazy call modules stay phone light');

// No em dashes in the call lane, and no priority claim asserted in UI copy.
for (const src of [engine, callUi, read('../docs/zeref-call.css')]) assert.doesNotMatch(src, /—/);
assert.doesNotMatch(callSection, /—|Emma|I was first/i);
console.log('zeref call engine contract: PASS receipt=' + a.receipt + ' segments=' + a.segments.length + ' callDomNodes=' + nodes);
