import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {bindTeacherStudyFeedback} from '../docs/zeref-brain/live-learning.mjs';

const boot=readFileSync(new URL('../docs/boot-guard.js',import.meta.url),'utf8');
const chat=readFileSync(new URL('../docs/chat.js',import.meta.url),'utf8');
const studySource=chat.slice(chat.indexOf('  function scheduleAutonomousStudy('),chat.indexOf('\n  try {',chat.indexOf('  function scheduleAutonomousStudy(')));
assert.ok(studySource.includes('study_end'));
function store(){const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};}
const common=store();
function startBoot(sessionStorage=store(),performance={getEntriesByType:()=>[{type:'navigate'}]}){
  const listeners={},timers=[];
  const window={addEventListener:(type,fn)=>{(listeners[type]??=[]).push(fn)}};
  const document={hidden:false,readyState:'loading',body:{classList:{toggle(){}}},documentElement:{classList:{add(){}}},getElementById:()=>null,addEventListener(){}};
  vm.runInNewContext(boot,{window,document,sessionStorage,localStorage:common,performance,
    setTimeout:fn=>(timers.push(fn),timers.length),clearTimeout(){},setInterval:()=>1,navigator:{userAgent:'iPhone'},location:{search:''}});
  return {window,sessionStorage,fire:(type,event={})=>(listeners[type]||[]).forEach(fn=>fn(event)),flush:()=>timers.splice(0).forEach(fn=>fn())};
}
const a=startBoot(),b=startBoot();
a.window.__zerefMarkModelPeak('guest','model');
const active=common.getItem('zeref-model-peak-v1');
assert.ok(active);
b.window.__zerefClearModelPeak('guest');
assert.equal(common.getItem('zeref-model-peak-v1'),active,'another tab empty unload must retain the allocating tab marker');
const c=startBoot(a.sessionStorage);
assert.equal(c.window.__zerefSafeMode,true,'interrupted boot stays safe');
assert.equal(c.window.__zerefReadDeviceProfile().interrupted.kind,'guest');
assert.equal(c.window.__zerefReadDeviceProfile().previousEvents.at(-1).stage,'allocation_started');
assert.equal(c.window.__zerefReadDeviceProfile().events[0].jsHeapBytes,null,'unknown Safari heap not zero');
a.window.__zerefClearModelPeak('guest');
assert.equal(common.getItem('zeref-model-peak-v1'),null);
for(let i=0;i<80;i++)c.window.__zerefRecordModelProfile('test_stage','device',{peakMB:123,secret:'not logged'});
const profile=c.window.__zerefReadDeviceProfile();
assert.equal(profile.events.length,24);
const reloaded=startBoot(c.sessionStorage,{getEntriesByType:()=>[{type:'reload'}]});
assert.equal(reloaded.window.__zerefReadDeviceProfile().reloadCount,1);
assert.equal(profile.events.at(-1).peakEstimateMiB,123);
assert.ok(!JSON.stringify(profile).includes('not logged'));

// Device measurements must survive the bounded event journal and distinguish
// same-document BFCache restoration, actual reloads and unsupported APIs.
const navigation={type:'navigate',domInteractive:100,domContentLoadedEventEnd:115,loadEventEnd:0};
const perf={getEntriesByType:()=>[navigation],memory:{usedJSHeapSize:1048576}};
const d=startBoot(store(),perf);
assert.equal(d.window.__zerefReadDeviceProfile().navigationTiming.loadCompleteMs,null);
navigation.loadEventEnd=200;
d.fire('load');d.flush();
assert.equal(d.window.__zerefReadDeviceProfile().navigationTiming.loadCompleteMs,200);
assert.equal(d.window.__zerefReadDeviceProfile().navigationTiming.domContentLoadedMs,115);
d.window.__zerefRecordModelProfile('resident','brain',{seconds:2.5});
perf.memory.usedJSHeapSize=2*1048576;
d.window.__zerefRecordModelProfile('test_stage','device');
perf.memory.usedJSHeapSize=1048576;
for(let i=0;i<80;i++)d.window.__zerefRecordModelProfile('test_stage','device');
assert.equal(d.window.__zerefReadDeviceProfile().latestMouthLoad.seconds,2.5);
assert.equal(d.window.__zerefReadDeviceProfile().sampledJsHeapPeakBytes,2*1048576);
d.fire('pagehide',{persisted:true});d.fire('pageshow',{persisted:true});
const same=d.window.__zerefReadDeviceProfile();
assert.equal(same.reloadCount,0);
assert.equal(same.bootCount,1);
assert.equal(same.bfcacheRestoreCount,1);
assert.equal(same.events.at(-1).stage,'pageshow_cached');
const dr=startBoot(d.sessionStorage,{getEntriesByType:()=>[{type:'reload'}]});
const next=dr.window.__zerefReadDeviceProfile();
assert.equal(next.bootCount,2);
assert.equal(next.reloadCount,1);
assert.equal(next.bfcacheRestoreCount,1);
assert.equal(next.latestMouthLoad.seconds,2.5);
assert.equal(next.latestMouthLoad.bootAt,same.bootAt);
assert.equal(next.sampledJsHeapPeakBytes,2*1048576);
assert.equal(next.sessionPersistenceVerified,true);
const blocked=startBoot({getItem(){throw Error('blocked storage')},setItem(){throw Error('blocked storage')}});
assert.equal(blocked.window.__zerefReadDeviceProfile().sessionPersistenceVerified,false);
assert.equal(blocked.window.__zerefReadDeviceProfile().reloadCount,null);
assert.equal(blocked.window.__zerefReadDeviceProfile().bootCount,null);
const unknown=startBoot(store(),{getEntriesByType:()=>[]}).window.__zerefReadDeviceProfile();
assert.equal(unknown.reloadCount,null);
assert.equal(unknown.unclassifiedNavigationCount,1);
assert.equal(unknown.navigationTiming.loadCompleteMs,null);
const legacy=startBoot(store(),{navigation:{type:1},timing:{navigationStart:100,domInteractive:125,domContentLoadedEventEnd:145,loadEventEnd:180}}).window.__zerefReadDeviceProfile();
assert.equal(legacy.reloadCount,1);
assert.equal(legacy.navigationTiming.loadCompleteMs,80);

function harness({draft='',fail=false,teacher=false,payloadComplete=true}={}){
  let callback,finish,reject,peak=0,releases=0,arms=0,calls=0;
  const ctx={
    document:{hidden:false,getElementById:()=>null},busy:false,studyBusy:false,loading:null,releasing:null,deviceStopPending:false,
    liveLearningStudyCount:0,liveLearningStudyTimer:null,lastLiveLearningStudyAt:0,brainIdleTimer:123,
    teacherFeedbackEpoch:1,lastTeacherStudyFeedback:null,teacherStudyEnabled:()=>teacher,studyNotesEnabled:()=>false,autonomousStatus:null,
    msg:{value:draft},send:{disabled:false},
    setTimeout:fn=>(callback=fn,1),clearTimeout(){},
    brain:{conditioning:{dimensions:62},talk:(h,t,o)=>{assert.equal(o.condition.length,62);assert.equal(o.adaptiveCommit,false);calls++;return new Promise((a,b)=>{finish=a;reject=b;});}},
    manifest:{provenance:{training_steps:58224}},
    window:{__onyxxPhysicsRuntime:{prepareTurn(){},snapshot:()=>({state:Array(54).fill(0)})},__zerefPeakBusy:false,__zerefUnloadBrain:async()=>{assert.equal(ctx.busy,false,'release only after study settled');releases++;ctx.brain=null;return true;}},
    sparkSignalForTurn:async()=>({conditioningModule:{assembleConditionVector:()=>Array(62).fill(0),capturePrefillCondition62:()=>({vector62:Array(62).fill(0),receipt:{vector_sha256:'fixture'},presentMask:Array(62).fill(false)})}}),freshSensorSummary:()=>null,
    setPeak(on){peak+=on?1:-1;ctx.window.__zerefPeakBusy=peak>0;},
    guestMouth:()=>false,armBrainIdle(){arms++;},LIGHT_TALK:true,
    loadLiveLearning:async()=>({screenStudyCandidate:()=>({text:'candidate',accepted:true}),liveLearningReceipt:()=>'',bindTeacherStudyFeedback,studyNoteForDisplay:()=>null}),
    recordMemoryEvent:async()=>teacher?{hash:'d'.repeat(64)}:null,
  };
  const plan={prompt:'study',topic:'topic',intent:'general',...(teacher?{optionalTeacherStudy:true,teacherFeedbackEpoch:1,teacherProviderId:'cloudflare',teacherModel:'fixture',sourceTurnHash:'a'.repeat(64),teacherCandidateHash:'b'.repeat(64),teacherContext:'teacher clue'}:{})};
  ctx.fixturePlan=plan;
  vm.runInNewContext(studySource+'\nscheduleAutonomousStudy(fixturePlan,null);',ctx);
  const run=()=>callback();
  return {ctx,run,finish:()=>fail?reject(Error('fixture error')):finish({text:'candidate',conditionReceipts:[{stage:'prefill_seq_gt_1',condition_hash:'fixture'}],servingReceipt:{contextSections:[{kind:'teacherSuggestion',payloadComplete}]}}),counts:()=>({calls,releases,arms,peak})};
}
const h=harness(),run=h.run();
assert.equal(h.ctx.busy,true,'Talk must not run on the occupied session');
assert.equal(h.ctx.studyBusy,true);
assert.equal(h.ctx.send.disabled,true);
assert.equal(h.ctx.window.__zerefPeakBusy,true,'helper load and poller must pause');
h.ctx.deviceStopPending=true;
assert.equal(h.counts().releases,0);
await new Promise(r=>setImmediate(r));h.finish();await run;
assert.deepEqual(h.counts(),{calls:1,releases:1,arms:0,peak:0});
assert.equal(h.ctx.deviceStopPending,false);
assert.equal(h.ctx.send.disabled,true);
const error=harness({fail:true}),er=error.run();await new Promise(r=>setImmediate(r));error.finish();await er;
assert.deepEqual(error.counts(),{calls:1,releases:0,arms:1,peak:0});
assert.equal(error.ctx.busy,false);
assert.equal(error.ctx.send.disabled,false);
const typed=harness({draft:'pending message'});await typed.run();
assert.equal(typed.counts().calls,0,'active draft gets priority');
assert.equal(typed.ctx.msg.value,'pending message');
console.log('Mobile study, pressure teardown, cross-tab crash marker, bounded profile: PASS');

const guided=harness({teacher:true}),guidedRun=guided.run();
await new Promise(r=>setImmediate(r));guided.finish();await guidedRun;
assert.equal(guided.ctx.lastTeacherStudyFeedback.studyHash,'d'.repeat(64));
assert.equal(guided.ctx.lastTeacherStudyFeedback.screenAccepted,true);
assert.equal(guided.ctx.lastTeacherStudyFeedback.teacherContext,undefined);
const partial=harness({teacher:true,payloadComplete:false}),partialRun=partial.run();
await new Promise(r=>setImmediate(r));partial.finish();await partialRun;
assert.equal(partial.ctx.lastTeacherStudyFeedback,null,'partial candidate is not counted as learned feedback');
const cancelled=harness({teacher:true});cancelled.ctx.teacherFeedbackEpoch=2;await cancelled.run();
assert.equal(cancelled.counts().calls,0,'revoked teacher epoch cannot dispatch a pending study');
const revoked=harness({teacher:true}),revokedRun=revoked.run();
await new Promise(r=>setImmediate(r));revoked.ctx.teacherFeedbackEpoch=2;revoked.finish();await revokedRun;
assert.equal(revoked.ctx.lastTeacherStudyFeedback,null,'revoked epoch cannot seed a new feedback choice');
console.log('Teacher study dispatch, saved feedback, and revoke-before/during-study verified with simulated mobile runtime');

// Run the actual production scheduler with a simulated resident graph,
// verified local window and explicit mode. No cloud or native claims.
const ret=await import('../docs/zeref-brain/cst-retention.mjs');
const rh=n=>n.toString(16).padStart(64,'0');
const sample={schema:'cst-retention-feedback/v1',mode:'probe',stage:'same',
  checkpointStep:58224,checkpointSha256:rh(300),correctionHash:rh(3),sourceTurnHash:rh(2),
  chainHead:rh(4),pageSession:'00000000-0000-4000-8000-000000000001',prompt:'What is a caterpillar?',
  expected:'a larva',unrelatedTurns:1,pressure:.75,priorAttemptHash:null};
function retentionHarness(mode='probe'){
  const h=harness({teacher:true}),ctx=h.ctx;
  const plan={...sample,mode};let written=[],hook,opts=null;
  ctx.gardenBusy=false;ctx.retentionPageSession=plan.pageSession;
  ctx.URLSearchParams=URLSearchParams;ctx.location={search:''};ctx.IDENTITY_KEY='bb-deada969';
  ctx.manifest.provenance.checkpoint_sha256=sample.checkpointSha256;
  ctx.fixturePlan={prompt:plan.prompt,topic:'CST retention',optionalTeacherStudy:true,teacherFeedbackEpoch:1,retention:plan};
  ctx.fixtureRetention={retentionPlan:()=>plan,retentionAttempt:ret.retentionAttempt};
  ctx.fixtureMem={readGardenWindow:async()=>({verified:true}),appendMemoryEvent:async event=>{
    assert.equal(event.authorize(),true);assert.equal(event.expectedPreviousHash,plan.chainHead);written.push(event);return {hash:rh(5)};
  }};
  ctx.brain.talk=async (history,prompt,options)=>{opts={history,prompt,options};await new Promise(r=>{hook=r;});return {text:'A larva.',conditionReceipts:[{stage:'prefill_seq_gt_1',condition_hash:'fixture'}]};};
  // VM fixture injects deterministic module boundaries; the scheduler body
  // and all branch logic below are the actual browser source.
  const source=studySource.replaceAll("import('./zeref-brain/cst-retention.mjs?v=1')","Promise.resolve(fixtureRetention)")
    .replaceAll("import('./zeref-brain/git-memory.mjs?v=memory1-garden1-retention1-autorecall1-lived1')","Promise.resolve(fixtureMem)");
  vm.runInNewContext(source+'\nscheduleAutonomousStudy(fixturePlan,null);',ctx);
  return {ctx,run:h.run,finish:()=>hook(),written,opts:()=>opts};
}
const rp=retentionHarness(),rr=rp.run();await new Promise(r=>setImmediate(r));
assert.equal(rp.opts().history.length,0);
assert.equal(rp.opts().options.adaptiveCommit,false);
assert.equal(rp.opts().options.contextText,'');
rp.finish();await rr;
assert.equal(rp.written.length,1);assert.equal(rp.written[0].type,'cst_retention_attempt');assert.equal(rp.written[0].content.exactMatch,true);
assert.equal(rp.written[0].content.trainingAdmission,false);
const rehearsal=retentionHarness('rehearsal'),rr2=rehearsal.run();await new Promise(r=>setImmediate(r));
assert.match(rehearsal.opts().options.contextText,/TAUGHT.*a larva/);
rehearsal.finish();await rr2;assert.equal(rehearsal.written[0].content.exactMatch,null);
const revoke=retentionHarness(),rr3=revoke.run();await new Promise(r=>setImmediate(r));revoke.ctx.teacherFeedbackEpoch=2;revoke.finish();await rr3;assert.equal(revoke.written.length,0);
const before=retentionHarness();before.ctx.teacherFeedbackEpoch=2;await before.run();assert.equal(before.opts(),null);
console.log('Retention scheduler fixture: answer-free probe, local rehearsal, exact ledger append, no extra write after revoke.');
