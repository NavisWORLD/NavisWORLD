import assert from 'node:assert/strict';
import { makeMotionController, permissionLabel, queryPermission, readPermissionPreferences } from '../docs/zeref-permissions.mjs';

assert.equal(await queryPermission({}, 'camera'), null);
assert.equal(await queryPermission({permissions:{query:async()=>{throw new Error('unsupported')}}}, 'camera'), null);
for (const state of ['granted','denied','prompt']) {
  assert.equal((await queryPermission({permissions:{query:async()=>({state})}},'camera')).state,state);
}
assert.equal(permissionLabel(null,'granted'),'Current permission not exposed · last request: granted');
assert.equal(permissionLabel('denied','granted'),'Denied');
assert.match(permissionLabel(null,null,false), /Unavailable/);
assert.deepEqual(readPermissionPreferences({getItem:()=>JSON.stringify({last:{camera:'denied',fake:'granted'},notifications:true})}),
  {last:{camera:'denied'},notifications:true});
assert.deepEqual(readPermissionPreferences({getItem:()=>'{'}),{last:{},notifications:false});

let time=1000, grantResolve, requests=0, listeners={};
const fakeWindow={
  navigator:{userActivation:{isActive:true}},
  DeviceMotionEvent:{requestPermission(){requests++; return new Promise(r=>grantResolve=r)}},
  addEventListener:(name,fn)=>listeners[name]=fn,
  removeEventListener:(name)=>delete listeners[name],
};
const doc={hidden:false};
const motion=makeMotionController(fakeWindow,doc,()=>{},()=>time);
assert.equal(requests,0); assert.equal(motion.status().active,false); assert.equal(motion.status().sample,null);
fakeWindow.navigator.userActivation.isActive=false;
await motion.start(); assert.equal(requests,0);
fakeWindow.navigator.userActivation.isActive=true;
let attempt=motion.start(); assert.equal(requests,1); assert.equal(motion.status().pending,true);
grantResolve('denied'); await attempt; assert.equal(motion.status().active,false); assert.equal(motion.status().lastResult,'denied');
attempt=motion.start(); assert.equal(requests,2); grantResolve('granted'); await attempt;
assert.equal(motion.status().active,true); assert.equal(motion.status().sample,null);
listeners.devicemotion({acceleration:{x:3,y:4,z:0}});
assert.deepEqual(motion.status().sample,{magnitude:5,at:1000});
time=7000; assert.equal(motion.status().sample,null);
motion.stop(); assert.equal(motion.status().active,false); assert.equal(listeners.devicemotion,undefined);
attempt=motion.start(); motion.stop(); grantResolve('granted'); await attempt;
assert.equal(motion.status().active,false); assert.equal(listeners.devicemotion,undefined);
console.log('Permissions pure contract: no prompt on state read; first ask, deny, grant, stale, off, late grant cancellation.');

// Exercise the real sender state machine with deterministic fake tracks in
// Node, separately from the Chromium test. No media or device is accessed.
const originalNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
const originalDateNow=Date.now, originalSetInterval=globalThis.setInterval, originalClearInterval=globalThis.clearInterval;
const map = new Map([['beastbox.onyxx.v1',JSON.stringify({sight:true,sound:false,seq:1})]]);
globalThis.localStorage={getItem:key=>map.get(key)||null,setItem:(key,val)=>map.set(key,val)};
const attrs=()=>{const e=new EventTarget(); e.hidden=false; e.setAttribute=(k,v)=>{e[k]=v}; e.removeAttribute=()=>{};return e};
const eye=attrs(), panel=attrs(), cameraBtn=attrs(), micBtn=attrs(), video=attrs();
panel.hidden=true; video.readyState=2; video.pause=()=>{};video.play=async()=>{};
const elements={'senses-eye':eye,'senses-panel':panel,'sight-toggle':cameraBtn,'sound-toggle':micBtn,'senses-preview':video};
globalThis.document=new EventTarget(); document.hidden=false;document.getElementById=id=>elements[id]||null;
document.createElement=()=>({width:0,height:0,getContext:()=>({drawImage(){},getImageData(){return {data:new Uint8ClampedArray(64*48*4).fill(128)}}})});
globalThis.window=new EventTarget();
class AC {
  constructor(){this.state='running';this.sampleRate=48000}
  createMediaStreamSource(){return {connect(){}}}
  createAnalyser(){return {fftSize:2048,getFloatTimeDomainData(b){b.fill(0.03)}}}
  async close(){this.state='closed'}
}
window.AudioContext=AC;
const timers = new Map(); let timerId=0;
globalThis.setInterval=(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id};
globalThis.clearInterval=id=>timers.delete(id);
time=10000; Date.now=()=>time;
let mediaCalls=0, mode='deny', resolveLate, latestTrack;
function fakeTrack(kind){
  const track = new EventTarget();track.kind=kind;track.readyState='live';track.stop=()=>{track.readyState='ended'};
  return track;
}
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{
  userActivation:{isActive:false},
  mediaDevices:{getUserMedia:async constraints=>{
    mediaCalls++;
    if(mode==='deny') throw Object.assign(new Error('denied'),{name:'NotAllowedError'});
    const track=latestTrack=fakeTrack(constraints.video?'video':'audio');
    const stream={getTracks:()=>[track]};
    if(mode==='pending') return new Promise(resolve=>resolveLate=()=>resolve(stream));
    return stream;
  }},
}});
const sender=await import('../docs/onyxx-sender.mjs?node-permission-fixture');
assert.equal(mediaCalls,0);
eye.dispatchEvent(new Event('click'));assert.equal(mediaCalls,0);
await sender.setLocalSense('sight',true);assert.equal(mediaCalls,0);
navigator.userActivation.isActive=true;
let result=await sender.setLocalSense('sight',true);assert.equal(result.lastResult,'denied');assert.equal(result.active,false);
assert.equal(mediaCalls,1);assert.equal(window.__zerefOnyxx.summary.sight,null);
mode='grant';result=await sender.setLocalSense('sight',true);assert.equal(result.active,true);
const cameraTrack=latestTrack;
for(const t of timers.values())if(t.ms===1000)t.fn();
assert.equal(window.__zerefOnyxx.summary.sight.label,'MEASURED');
result=await sender.setLocalSense('sound',true);assert.equal(result.active,true);
const micTrack=latestTrack;
for(const t of timers.values())if(t.ms===500)t.fn();
assert.equal(window.__zerefOnyxx.summary.sound.label,'MEASURED');
time+=6000;
for(const t of timers.values())if(t.ms===500)t.fn();
assert.equal(window.__zerefOnyxx.summary.sight,null,'fresh mic cannot renew old camera sample');
assert.equal(window.__zerefOnyxx.summary.sound.label,'MEASURED');
await sender.setLocalSense('sound',false);
assert.equal(micTrack.readyState,'ended');assert.equal(window.__zerefOnyxx.summary.sound,null);assert.equal(cameraTrack.readyState,'live');
await sender.setLocalSense('sight',false);
assert.equal(cameraTrack.readyState,'ended');assert.equal(video.srcObject,null);
mode='pending'; const pending=sender.setLocalSense('sight',true);const lateTrack=latestTrack;
await sender.setLocalSense('sight',false); resolveLate();await pending;
assert.equal(lateTrack.readyState,'ended');assert.equal(sender.getLocalSenseStatus().sight.active,false);
mode='grant';await sender.setLocalSense('sight',true);const hiddenTrack=latestTrack;
document.hidden=true;document.dispatchEvent(new Event('visibilitychange'));
assert.equal(hiddenTrack.readyState,'ended');assert.equal(window.__zerefOnyxx.summary.sight,null);
assert.equal(JSON.parse(localStorage.getItem('beastbox.onyxx.v1')).sight,true,'hidden stops but remembers prior choice');
document.hidden=false;
const requestsBefore=mediaCalls;
document.dispatchEvent(new Event('visibilitychange'));assert.equal(mediaCalls,requestsBefore);
assert.equal(timers.size,0);
Object.defineProperty(globalThis,'navigator',originalNavigator);Date.now=originalDateNow;
globalThis.setInterval=originalSetInterval;globalThis.clearInterval=originalClearInterval;
delete globalThis.document;delete globalThis.window;delete globalThis.localStorage;
console.log('Real sender mocked-track matrix: denied, granted, re-ask, separate freshness, off, pending cancellation, hide, no auto restart PASS.');

// Call's read-only bridge returns exactly the existing measured numbers,
// never its separate 12-slot research receipt or an old/stopped frame.
const {freshCallAudioSummary}=await import('../docs/zeref-call.mjs');
const callTrack={kind:'audio',readyState:'live',muted:false,enabled:true};
const callState={stream:{getTracks:()=>[callTrack]},audioCtx:{state:'running'},pending:false,hidden:false,summary:{level:.4,pitchHz:250},at:1000,now:1200};
assert.deepEqual(freshCallAudioSummary(callState),{label:'MEASURED',loudness:.4,pitchHz:250,updatedAt:1000});
for(const change of [{now:4001},{now:999},{hidden:true},{pending:true},{audioCtx:{state:'suspended'}},{summary:null},{stream:null},{summary:{level:Infinity,pitchHz:0}}])
  assert.equal(freshCallAudioSummary({...callState,...change}),null);
for(const change of [{muted:true},{enabled:false},{readyState:'ended'}]){
  Object.assign(callTrack,change);assert.equal(freshCallAudioSummary(callState),null);
  Object.assign(callTrack,{muted:false,enabled:true,readyState:'live'});
}
console.log('Call fresh audio adapter: existing measured units; age, off, muted, disabled, suspended, pending, hidden and invalid all null.');
