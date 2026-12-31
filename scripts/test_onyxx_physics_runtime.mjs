import assert from 'node:assert/strict';
import { createOnyxxRuntime, projectObservation } from '../docs/onyxx-physics-runtime.mjs';

const observation = {
  ledger: { gain: 1.2, condition54Max: 1.4, condition54Rms: 0.4 },
  receipt: { energyDelta: 0.8, breathing: 0.3, h54: 3.4, h8: 2.0 },
  card: { diaryTick: 12, pinStep: 48304 },
  sparkStep: 50864,
  rho: 1.01,
  messageBias: 0.25,
  senses: { sight: { brightness: 120, hue: 200, motion: 0.2, gazeX: 0.1, gazeY: -0.1 } },
};

const projected = projectObservation(observation, 'hello');
assert.equal(projected.length, 54);
assert.ok(projected.slice(0, 12).some(Number.isFinite));
assert.ok(projected.slice(12, 19).some(Number.isFinite));
assert.equal(projected.slice(19).length, 35);

const runtime = createOnyxxRuntime({ identity: 'bb-deada969' });
const first = runtime.observe(observation, 'hello');
assert.equal(first.dimensions, 54);
assert.equal(first.coreDimensions, 12);
assert.equal(first.expansionDimensions, 42);
assert.equal(first.gain, 1.2);
assert.ok(first.observed > 0);
assert.ok(first.state.filter(Number.isFinite).every((v) => v >= -1 && v <= 1));

const second = runtime.feedback('a guest model response');
assert.equal(second.tick, first.tick + 1);
assert.equal(second.identity, 'bb-deada969');
assert.ok(second.state.slice(12).some(Number.isFinite));
assert.ok(second.state.filter(Number.isFinite).every((v) => v >= -1 && v <= 1));

const tokenFeedback = runtime.feedbackToken('generated token piece');
assert.equal(tokenFeedback.tick, second.tick + 1);
assert.ok(tokenFeedback.state.slice(0, 12).some(Number.isFinite));
assert.ok(tokenFeedback.state.slice(12).some(Number.isFinite));
assert.notDeepEqual(tokenFeedback.state.slice(0, 12), second.state.slice(0, 12));
assert.ok(tokenFeedback.state.filter(Number.isFinite).every((v) => v >= -1 && v <= 1));

const other = createOnyxxRuntime({ identity: 'bb-deada969' });
other.observe(observation, 'hello');
assert.deepEqual(other.snapshot().state, first.state);
assert.match(runtime.context(), /Adapter mode: prompt-conditioned/);
assert.match(runtime.context(), /no model weights changed/);

const saved = runtime.snapshot();
const restored = createOnyxxRuntime({ identity: 'bb-deada969' });
assert.equal(restored.restore(saved), true);
assert.deepEqual(restored.snapshot().state, saved.state);
assert.equal(restored.snapshot().tick, saved.tick);
assert.equal(restored.restore({ ...saved, identity: 'different-id' }), false);
assert.equal(restored.restore({ ...saved, state: [1, 2] }), false);

const sparse = projectObservation({ ledger: {}, receipt: {}, card: {}, senses: {} }, '');
assert.equal(sparse.slice(0, 19).filter(Number.isFinite).length, 0);
assert.equal(sparse.slice(19).filter(Number.isFinite).length, 0);

// HER54 core slots 8 and 10 keep their trained tanh scales and sit
// near zero at current counters; step counters ride condition62
// slots 54-61 separately and never enter this recurrence.
assert.ok(Math.abs(projected[8] - Math.tanh(50864 / 1000000)) < 1e-12);
assert.ok(Math.abs(projected[10] - Math.tanh(48304 / 1000000)) < 1e-12);
assert.ok(Math.abs(projected[8]) < 0.06 && Math.abs(projected[10]) < 0.06,
  'world-step and pin slots near dead at HER54 scale, by design documented');
assert.equal(first.dimensions, 54, 'physics runtime stays HER54, no step slots');

console.log('Onyxx physics runtime: 54D projection, bounded recurrence, deterministic replay, feedback, sparse inputs, and near-dead step slots documented passed.');

const {selectFreshDeviceSenses}=await import('../docs/zeref-device-sense.mjs');
const sensor={updatedAt:9000,sampledAt:{sight:9000,sound:9000},summary:{optin:{sight:true,sound:true},sight:{label:'MEASURED',brightness:.70,hue:120,motion:0.3,gazeX:0.1,gazeY:0.2},sound:{label:'MEASURED',loudness:0.4,pitchHz:250}}};
const liveStatus={sight:{active:true,fresh:true,sampleAt:9000,picture:{at:9000,saturation:.7,motionObserved:true}},sound:{active:true,fresh:true,sampleAt:9000}};
let selected=selectFreshDeviceSenses(sensor,{label:'MEASURED',loudness:0.7,pitchHz:400,updatedAt:9500},10000,liveStatus);
assert.equal(selected.summary.sound.loudness,0.7);
assert.equal(selected.receipt.sound.source,'opted-in Call mic window');
assert.equal(selected.summary.sight.hue,120);
selected=selectFreshDeviceSenses(sensor,{label:'MEASURED',loudness:0.7,pitchHz:400,updatedAt:6000},10000,liveStatus);
assert.equal(selected.summary.sound.loudness,0.4);
assert.equal(selectFreshDeviceSenses(sensor,null,15001,liveStatus).summary,null);
assert.equal(selectFreshDeviceSenses({updatedAt:9999,summary:{...sensor.summary,optin:{sight:false,sound:false}}},null,10000,liveStatus).summary,null);
assert.equal(selectFreshDeviceSenses(null,{label:'DERIVED',loudness:1,pitchHz:100,updatedAt:9999},10000).summary,null);
assert.equal(selectFreshDeviceSenses(sensor,null,10000,null).summary,null,'no fresh sensor status, no measured block');
console.log('Fresh shared device and Call sense gating tested');

const camera={label:'MEASURED',brightness:.32,hue:119,motion:0,gazeX:0,gazeY:0,updatedAt:9500};
selected=selectFreshDeviceSenses(sensor,null,10000,liveStatus,camera);
assert.equal(selected.summary.sight.hue,119);
assert.equal(selected.receipt.sight.source,'opted-in Call camera');
assert.equal(selectFreshDeviceSenses(null,null,13001,null,camera).summary,null);

const device=projectObservation({senses:{sight:{label:'MEASURED',brightness:.9,motion:.8},sound:{label:'MEASURED',loudness:.75}}},'');
assert.equal(device[12],Math.tanh(.9));assert.equal(device[14],Math.tanh(.8));assert.equal(device[17],Math.tanh(.75));
const invalid=projectObservation({senses:{sight:{label:'MEASURED',brightness:120,motion:-1},sound:{label:'MEASURED',loudness:2}}},'');
assert.equal(invalid[12],null);assert.equal(invalid[14],null);assert.equal(invalid[17],null);
assert.equal(projected[12],Math.tanh(120/255),'legacy caller retained');
console.log('Fresh measured source normalized exactly once; invalid bounds absent; legacy preserved');

 // The published timestamp can move when the OTHER channel is sampled.
 const crossChannel={...sensor,updatedAt:9999,sampledAt:{sight:8000,sound:9999}};
 const crossStatus={sight:{active:true,fresh:true,sampleAt:8000,picture:{at:8000,saturation:.7,motionObserved:true}},sound:{active:true,fresh:true,sampleAt:9999}};
 const recentCall={...camera,updatedAt:9500,saturation:.8,motionObserved:false};
 const actual=selectFreshDeviceSenses(crossChannel,null,10000,crossStatus,recentCall);
 assert.equal(actual.receipt.sight.source,'opted-in Call camera','genuinely newer acquisition wins over sender publication');
 assert.equal(actual.receipt.sight.age_s,.5);
 assert.equal(actual.receipt.sound.age_s,.001);
 assert.deepEqual(actual.receipt.observation_mask_12_18,[true,true,false,false,false,true,true]);
 const invalidSource={...sensor,summary:{...sensor.summary,sight:{...sensor.summary.sight,brightness:70},sound:{...sensor.summary.sound,pitchHz:-1}}};
 assert.equal(selectFreshDeviceSenses(invalidSource,null,10000,liveStatus).summary,null);
 const stale={...crossChannel,sampledAt:{sight:4000,sound:4000}};
 assert.equal(selectFreshDeviceSenses(stale,null,10000,{sight:{active:true,fresh:true,sampleAt:4000},sound:{active:true,fresh:true,sampleAt:4000}}).summary,null);
 assert.equal(selectFreshDeviceSenses(crossChannel,null,10000,{sight:{active:false,fresh:true,sampleAt:8000},sound:{active:false,fresh:true,sampleAt:9999}}).summary,null);
 assert.equal(selectFreshDeviceSenses({...sensor,sampledAt:undefined},null,10000,liveStatus).summary,null,'no acquisition evidence, no measured channel');
 const neutral=selectFreshDeviceSenses(null,{label:'MEASURED',loudness:0,pitchHz:0,updatedAt:9500},10000,null,{...recentCall,saturation:0,motion:0,motionObserved:true});
 assert.deepEqual(neutral.receipt.observation_mask_12_18,[true,false,true,false,false,true,false]);
 assert.deepEqual(projectObservation({senses:neutral.summary},'').slice(12,19),[Math.tanh(.32),null,0,null,null,0,null]);
 const recurrence=createOnyxxRuntime();
 const absent=createOnyxxRuntime();
 const shuffled=createOnyxxRuntime();
 const flags=actual.receipt.observation_mask_12_18;
 const projectedTurn=projectObservation({senses:actual.summary},'eyes and ears').slice(12,19);
 assert.deepEqual(projectedTurn.map(Number.isFinite),flags);
 recurrence.observe({senses:actual.summary},'eyes and ears');
 absent.observe({},'eyes and ears');
 shuffled.observe({senses:{...actual.summary,sight:{...actual.summary.sight,brightness:.9},sound:{...actual.summary.sound,loudness:.8}}},'eyes and ears');
 const stateOf=rt=>rt.snapshot().state.map(x=>Number.isFinite(x)?x:0);
 const {assembleCondition62}=await import('../docs/zeref-brain/conditioning.mjs');
 const auth=assembleCondition62({her54:stateOf(recurrence),nowMs:10000});
 const zero=assembleCondition62({her54:stateOf(absent),nowMs:10000});
 const changed=assembleCondition62({her54:stateOf(shuffled),nowMs:10000});
 assert.notEqual(auth.vector62[12],zero.vector62[12]);
 assert.notEqual(auth.vector62[17],zero.vector62[17]);
 assert.notEqual(auth.vector62[12],changed.vector62[12]);
 assert.notEqual(auth.vector62[17],changed.vector62[17]);
 assert.deepEqual(auth.vector62.slice(18),zero.vector62.slice(18),'existing absent Spark/Step slots untouched');
 const {sampledAt:ignored,...legacySender}=sensor;
 const oldStatus={sight:{active:true,fresh:true,picture:{at:9000,saturation:.7,motionObserved:true}},sound:{active:true,fresh:true}};
 const old=selectFreshDeviceSenses(legacySender,null,10000,oldStatus);
 assert.equal(old.receipt.sight.age_s,1);
 assert.equal(old.receipt.sound.age_s,null);
 assert.equal(old.receipt.sound.source_time_verified,false);
 assert.equal(old.receipt.sound.source_fresh_at_use,true);
 assert.equal(old.summary.sound.loudness,.4);
 assert.equal(selectFreshDeviceSenses(legacySender,{label:'MEASURED',loudness:.8,pitchHz:200,updatedAt:8000},10000,oldStatus).receipt.sound.source,'opted-in Call mic window');
 assert.equal(selectFreshDeviceSenses(legacySender,null,10000,{sight:{active:false,fresh:true},sound:{active:true,fresh:false}}).summary,null);
 console.log('Local camera/mic acquisition time, invalid/stale/revoked rejection, observation mask, source controls, genuine HER54->cond62 body changes tested; fixture only.');
