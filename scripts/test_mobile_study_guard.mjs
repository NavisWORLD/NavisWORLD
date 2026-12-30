import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const boot=readFileSync(new URL('../docs/boot-guard.js',import.meta.url),'utf8');
const chat=readFileSync(new URL('../docs/chat.js',import.meta.url),'utf8');
const studySource=chat.slice(chat.indexOf('  function scheduleAutonomousStudy('),chat.indexOf('\n  try {',chat.indexOf('  function scheduleAutonomousStudy(')));
assert.ok(studySource.includes('study_end'));
function store(){const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};}
const common=store();
function startBoot(sessionStorage=store(),performance={getEntriesByType:()=>[{type:'navigate'}]}){
  const window={addEventListener(){}};
  const document={hidden:false,body:{classList:{toggle(){}}},documentElement:{classList:{add(){}}},getElementById:()=>null,addEventListener(){}};
  vm.runInNewContext(boot,{window,document,sessionStorage,localStorage:common,performance,
    setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,navigator:{userAgent:'iPhone'},location:{search:''}});
  return {window,sessionStorage};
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

function harness({draft='',fail=false}={}){
  let callback,finish,reject,peak=0,releases=0,arms=0,calls=0;
  const ctx={
    document:{hidden:false,getElementById:()=>null},busy:false,studyBusy:false,loading:null,releasing:null,deviceStopPending:false,
    liveLearningStudyCount:0,liveLearningStudyTimer:null,lastLiveLearningStudyAt:0,brainIdleTimer:123,
    msg:{value:draft},send:{disabled:false},
    setTimeout:fn=>(callback=fn,1),clearTimeout(){},
    brain:{conditioning:{dimensions:62},talk:(h,t,o)=>{assert.equal(o.condition.length,62);assert.equal(o.adaptiveCommit,false);calls++;return new Promise((a,b)=>{finish=a;reject=b;});}},
    manifest:{provenance:{training_steps:58224}},
    window:{__onyxxPhysicsRuntime:{prepareTurn(){},snapshot:()=>({state:Array(54).fill(0)})},__zerefPeakBusy:false,__zerefUnloadBrain:async()=>{assert.equal(ctx.busy,false,'release only after study settled');releases++;ctx.brain=null;return true;}},
    sparkSignalForTurn:async()=>({conditioningModule:{assembleConditionVector:()=>Array(62).fill(0),capturePrefillCondition62:()=>({vector62:Array(62).fill(0),receipt:{vector_sha256:'fixture'},presentMask:Array(62).fill(false)})}}),freshSensorSummary:()=>null,
    setPeak(on){peak+=on?1:-1;ctx.window.__zerefPeakBusy=peak>0;},
    guestMouth:()=>false,armBrainIdle(){arms++;},LIGHT_TALK:true,
    loadLiveLearning:async()=>({screenStudyCandidate:()=>({text:'candidate',accepted:true}),liveLearningReceipt:()=>''}),
    recordMemoryEvent:async()=>{},
  };
  vm.runInNewContext(studySource+'\nscheduleAutonomousStudy({prompt:"study",topic:"topic",intent:"general"},null);',ctx);
  const run=()=>callback();
  return {ctx,run,finish:()=>fail?reject(Error('fixture error')):finish({text:'candidate'}),counts:()=>({calls,releases,arms,peak})};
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
