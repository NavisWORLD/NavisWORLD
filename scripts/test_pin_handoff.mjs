import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const chat=readFileSync(new URL('../docs/chat.js',import.meta.url),'utf8');
const segment=chat.slice(chat.indexOf('  const PIN_POLL_MS ='),chat.indexOf('  // Long text (a story'));
const header=chat.slice(chat.indexOf('  function paintChatStatus()'),chat.indexOf('  function shortAge('));
const mk=(step,x)=>({onnx:{sha256:x.repeat(64)},provenance:{training_steps:step,checkpoint_sha256:x.repeat(64)}});
const a=mk(61744,'a'),b=mk(62064,'b');
function harness({candidate=b,pin={training_steps:62064,checkpoint_sha256:'b'.repeat(64)},resident=true,busy=false,racing=false}={}){
 const script=Function('a','candidate','pin','resident','busy','racing',`
 let manifest=a,brain=resident?{}:null,loading=null,pendingCandidate=null,liveStep=61744;
 let lastDiaryChip={at:new Date().toISOString()},priorVisit=null,thisDay='today';
 let labels={},reads=[],poll=null,hf=0,loadingCalls=0;
 const document={hidden:false},location={href:'https://example.test/'},PIN_URL='pin';
 const peakBusy=()=>busy,guestMouth=()=>null,bLine={textContent:''},bGo={hidden:true,textContent:'Wake'};
 const fetchFresh=async u=>{reads.push(String(u));if(racing)busy=true;return{ok:true,json:async()=>u===PIN_URL?pin:candidate};};
 const setInterval=(fn,ms)=>{poll=fn;assertUnused=ms},refreshHFSplit=()=>{hf++},paintMouthChip=()=>{};
 let assertUnused;
 const setChip=(key,text)=>labels[key]=text,$=()=>null;
 ${header}
 ${segment}
 return {refreshApprovedPin,paintChatStatus,read:()=>({pendingCandidate,manifest,liveStep,labels,reads,button:bGo,loadingCalls,hf}),poll:()=>poll()};
 `);
 return script(a,candidate,pin,resident,busy,racing);
}
for(const resident of [true,false]){
 const x=harness({resident});await x.refreshApprovedPin();
 const r=x.read();assert.equal(r.pendingCandidate,b);assert.equal(r.manifest,a);assert.equal(r.liveStep,62064);
 assert.equal(r.button.textContent,resident?'Switch':'Wake new pin');assert.equal(r.loadingCalls,0);
 assert.match(r.labels['chat-status'],/61,744 · approved 62,064/);assert.equal(r.reads.length,2);
}
const lag=harness({candidate:a});await lag.refreshApprovedPin();assert.equal(lag.read().pendingCandidate,null);assert.match(lag.read().labels['chat-status'],/mouth 61,744 · approved 62,064/);
const mismatch=harness({pin:{training_steps:62064,checkpoint_sha256:'c'.repeat(64)}});await mismatch.refreshApprovedPin();assert.equal(mismatch.read().pendingCandidate,null);
const active=harness({busy:true});await active.refreshApprovedPin();assert.equal(active.read().reads.length,0);
const race=harness({racing:true});await race.refreshApprovedPin();assert.equal(race.read().pendingCandidate,null);
assert.doesNotMatch(segment,/\b(?:loadBrain|unloadResidentForBrain|location\.reload)\s*\(/);
assert.match(segment,/void refreshApprovedPin\(\)/);assert.doesNotMatch(segment,/!modelResident\(\).*refreshApprovedPin/);
console.log(JSON.stringify({schema:'cst-pin-handoff-fixture/v1',residentIdleOffer:true,unloadedOffer:true,exportLagHonest:true,canonicalMismatchRejected:true,activeAndRaceNoSwitch:true,graphLoads:0,documentReloads:0}));
