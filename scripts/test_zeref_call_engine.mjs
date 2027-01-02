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
// Original native words must survive prosody splitting, including the separator.
for(const text of ['! Leading punctuation. Rawr? Another phrase.', 'A long string of ordinary words '.repeat(8)+'end.', 'x'.repeat(89)+'🌙 next.', 'a. '.repeat(85), '  Hello! How are you?  ']){
  const p=deriveProsody({text});
  assert.equal(p.segments.map(x=>x.phrase).join(''),text.slice(0,340),'verbatim prosody');
  assert.ok(p.segments.length<=MAX_SEGMENTS);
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
assert.equal(m.dispatch('heard_final').to,'thinking','typed or queued call send from idle');
assert.equal(m.dispatch('reply_text').to,'idle','muted text-only reply ends turn');
assert.equal(m.turns,3);
const bad = m.dispatch('speech_end');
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
assert.match(chat, /import\('\.\/zeref-call\.mjs\?v=permissions1-callturn1-verbatim1'\)/);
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

// Real Talk/Call handler code, browser speech service events simulated.
// No microphone request or external speech service in this fixture.
const {runInNewContext}=await import('node:vm');
const micSource=chat.slice(chat.indexOf('    function micFeedback('),chat.indexOf('    var micBtn =',chat.indexOf('    function micFeedback(')));
function micHarness({supported=true,draft='',ready=true}={}){
  let instance=null,sent=0,timer=null;
  const n={};for(const key of ['mic','call-listen','call-user-line'])n[key]={textContent:'',setAttribute(){}};
  class SpeechFixture {constructor(){instance=this;}start(){}abort(){this.aborted=true;}}
  const ctx={micStatus:{textContent:''},state:{textContent:''},callOpen:false,callUi:null,busy:false,loading:false,releasing:false,deviceStopPending:false,
    msg:{value:draft,dispatchEvent(){},focus(){}},window:{},brain:ready?{}:null,guestMouth:()=>false,speakingNow:false,bargeIn(){},setCallState(){},
    SR:supported?SpeechFixture:null,recognition:null,listening:false,micStartTimer:null,Event:class {},handsFree:false,stopHandsFree(){},stopAutoTalk(){},
    $:id=>n[id],setTimeout:fn=>(timer=fn,1),clearTimeout(){timer=null;},submitMessage(){sent++;}};
  runInNewContext(micSource+'\nstartListening();',ctx);
  return {ctx,n,instance:()=>instance,sent:()=>sent,timeout:()=>timer?.()};
}
const mic=micHarness();assert.match(mic.ctx.state.textContent,/Starting dictation/);
mic.instance().onstart();assert.match(mic.ctx.state.textContent,/Dictation listening/);assert.equal(mic.n.mic.textContent,'Stop');
mic.instance().onresult({results:[Object.assign([{transcript:'Hello Zeref'}],{isFinal:true})]});assert.equal(mic.sent(),1);assert.equal(mic.ctx.msg.value,'Hello Zeref');
const denied=micHarness();denied.instance().onerror({error:'not-allowed'});assert.match(denied.ctx.state.textContent,/iOS Settings/);assert.equal(denied.sent(),0);assert.equal(denied.n.mic.textContent,'Mic');
const blocked=micHarness({ready:false});blocked.instance().onstart();blocked.instance().onresult({results:[Object.assign([{transcript:'Hello'}],{isFinal:true})]});assert.equal(blocked.sent(),0);assert.match(blocked.ctx.state.textContent,/draft is saved/);assert.equal(blocked.ctx.msg.value,'Hello');
const ended=micHarness();ended.instance().onend();assert.match(ended.ctx.state.textContent,/without a final message/);assert.equal(ended.sent(),0);
const stalled=micHarness();stalled.timeout();assert.match(stalled.ctx.state.textContent,/did not start/);
const missing=micHarness({supported:false});assert.match(missing.ctx.state.textContent,/keyboard microphone/);assert.equal(missing.sent(),0);
const typing=micHarness({draft:'Existing draft'});typing.instance().onstart();typing.instance().onresult({results:[Object.assign([{transcript:'more words'}],{isFinal:true})]});assert.equal(typing.ctx.msg.value,'Existing draft more words');assert.equal(typing.sent(),0);
console.log('Talk/Call dictation lifecycle: 7 fixture paths passed, no real microphone claims.');

// The real hands-free controller is exercised with a deterministic clock.
// No microphone, cloud request, graph allocation or native inference in this fixture.
const autoSource=chat.slice(chat.indexOf('    let handsFree=false,'),chat.indexOf('    let autoTalk=false,'));
function autoHarness(){
  let n=0,stops=0,id=0;const timers=new Map(),button={textContent:'',setAttribute(k,v){this[k]=v}};
  const ctx={window:{speechSynthesis:{speaking:false}},document:{hidden:false},callOpen:true,callVoiceOn:true,callEpoch:1,
    busy:false,loading:false,releasing:false,deviceStopPending:false,callTurnBusy:false,listening:false,speakingNow:false,SR:class{},
    callDraft:()=>({value:''}),$:()=>button,paintCallControls(){},setCallState(){},startListening(flag){assert.equal(flag,true);n++;},stopListening(){stops++;},
    setTimeout(fn,ms){const k=++id;timers.set(k,{fn,ms});return k},clearTimeout(k){timers.delete(k)}};
  runInNewContext(autoSource+'\nwindow.autoTest={toggleHandsFree,rearmHandsFree,stopHandsFree,get active(){return handsFree},set count(v){handsFreeTurns=v}};',ctx);
  const run=ms=>{for(const [k,v] of [...timers])if(v.ms===ms){timers.delete(k);v.fn()}};
  return {ctx,button,auto:ctx.window.autoTest,run,starts:()=>n,stops:()=>stops};
}
const hands=autoHarness();assert.equal(hands.starts(),0);hands.auto.toggleHandsFree();assert(hands.auto.active);assert.equal(hands.starts(),1);
hands.auto.rearmHandsFree();hands.run(650);assert.equal(hands.starts(),2);hands.auto.toggleHandsFree();assert(!hands.auto.active);
hands.auto.rearmHandsFree();hands.run(650);assert.equal(hands.starts(),2);
const hidden=autoHarness();hidden.auto.toggleHandsFree();hidden.auto.rearmHandsFree();hidden.ctx.document.hidden=true;hidden.run(650);assert(!hidden.auto.active);assert.equal(hidden.starts(),1);
const cap=autoHarness();cap.auto.toggleHandsFree();cap.auto.count=12;cap.auto.rearmHandsFree();cap.run(650);assert(!cap.auto.active);assert.equal(cap.starts(),1);
const expiry=autoHarness();expiry.auto.toggleHandsFree();expiry.run(600000);assert(!expiry.auto.active);assert.equal(expiry.stops(),1);
const finishing=autoHarness();finishing.auto.toggleHandsFree();finishing.ctx.busy=true;finishing.auto.rearmHandsFree();finishing.run(650);assert.equal(finishing.starts(),1);finishing.ctx.busy=false;finishing.run(650);assert.equal(finishing.starts(),2);
const busyAuto=autoHarness();busyAuto.ctx.busy=true;busyAuto.auto.toggleHandsFree();assert.equal(busyAuto.starts(),0);
console.log('Hands-free Call state: opt-in, rearm, stop, hidden, cap, expiry, busy passed; no microphone or native inference.');

// Foreground Auto Talk selects a bounded intent from real runtime state, never words.
const {planAutonomousSpeech}=await import('../docs/zeref-brain/autonomous-talk.mjs');
const emptyAuto=planAutonomousSpeech();
assert.equal(emptyAuto.her54Present,false);
assert.match(emptyAuto.prompt,/not a message from the user/);
const worldAuto=planAutonomousSpeech({snapshot:{state:Array(54).fill(.5),tick:7},body:{outcome:{action:'investigate'}}});
assert.equal(worldAuto.virtualAction,'investigate');
assert.equal(worldAuto.her54Present,true);
assert.match(worldAuto.prompt,/SIMULATED/);
assert.notEqual(planAutonomousSpeech({ordinal:1}).intent,emptyAuto.intent);
assert.equal(planAutonomousSpeech({body:{outcome:{action:'unverified'}},snapshot:{state:[NaN]}}).virtualAction,null);
assert.match(chat,/autoTalk:true|autonomous:decision/);
assert.match(chat,/autonomous\?\[\{role:'assistant'/);
assert.match(chat,/!autonomous&&!visionTurn&&!liveCameraRequested&&cloudTurnConfigured/);
console.log('Auto Talk native intent/assistant-only provenance PASS');
