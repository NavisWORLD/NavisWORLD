// Actual client provider + production-capable Worker handler, no actual
// network or user credentials. Synthetic sensor fixture only.
import assert from 'node:assert/strict';
import {handle,ORIGIN} from '../workers/zeref-workers-ai-relay.mjs';
import {providerById,saveProviderKey,saveProviderSettings,enableTurnTeacher,disableTurnTeacher,
  enableTurnTeacherContext,assistTurn,turnTeacherStatus,verifyNumericTeacherRelay,
  enableTurnTeacherNumericSensors,disableTurnTeacherNumericSensors,turnTeacherNumericSensorsEnabled,
  privateNumericTeacherContext,TURN_TEACHER_SENSOR_KEY,TURN_TEACHER_CONTEXT_KEY} from '../docs/onyxx-providers.mjs';
import {assembleServingMessages} from '../docs/zeref-brain/core.mjs';
globalThis.fetch=()=>{throw Error('Unexpected real network call');};
const account='a'.repeat(32),key='fixture_cloudflare_sensor_key1234';
const p=providerById('cloudflare-workers-ai'),endpoint=p.defaultEndpoint.replace('ACCOUNT_ID',account),model=p.defaultModel;
const settings={providerId:p.id,endpoint,model};
const mem=new Map(),storage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)};
saveProviderSettings(storage,settings);saveProviderKey(storage,p.id,key,endpoint);
let routeCalls=[],upstreamCalls=[],reads=0,upstreamFailure=null,revokeInFlight=false;
const upstream=async(url,init)=>{
  upstreamCalls.push({url,body:JSON.parse(init.body),auth:init.headers.Authorization});
  assert.equal(url,'https://api.cloudflare.com/client/v4/accounts/'+account+'/ai/run/'+model);
  assert.equal(init.headers.Authorization,'Bearer '+key);
  if(upstreamFailure)return Response.json({}, {status:upstreamFailure});
  const b=JSON.parse(init.body);
  assert.equal(b.store,false);assert.equal(b.stream,false);assert.equal(b.max_tokens,128);
  assert.equal(b.messages.length,1);assert.equal(b.messages[0].role,'user');
  assert.ok([...b.messages[0].content].length<=500);
  assert.doesNotMatch(JSON.stringify(b),/PRIVATE|fixture_cloudflare_sensor_key|gaze|pitch|face/);
  return Response.json({success:true,result:{choices:[{message:{content:'The numbers indicate bright light and a moderate sound level.'}}]}});
};
const fetchImpl=async(url,init)=>{
  routeCalls.push({url,body:init.body&&JSON.parse(init.body)});
  const res=await handle(new Request(url,{...init,headers:{...init.headers,Origin:ORIGIN}}),upstream);
  if(revokeInFlight&&url.endsWith('/sensor-chat/completions'))disableTurnTeacherNumericSensors(storage);
  return res;
};
const sample=(stale=false)=>{
  reads++;
  return {summary:{optin:{sight:true,sound:true},sight:{label:'MEASURED',brightness:.7,hue:225,saturation:.9,motion:.2,motionObserved:true,gazeX:.9,face:'PRIVATE-FACE',raw:'PRIVATE-IMAGE'},sound:{label:'MEASURED',loudness:.4,pitchHz:200,raw:'PRIVATE-AUDIO'}},
    receipt:{captured_at_ms:Date.now()-(stale?5000:0),sight:{label:'MEASURED',source_fresh_at_use:true,source_time_verified:true,age_s:.1},sound:{label:'MEASURED',source_fresh_at_use:true,source_time_verified:true,age_s:.2}}};
};
const question='What do you see?';
const turn=(id,readSensors=()=>sample())=>assistTurn(storage,question,{turnId:id,fetchImpl,readSensors});
assert.equal(enableTurnTeacher(storage,settings),true);
assert.equal(turnTeacherNumericSensorsEnabled(storage,settings),false);
assert.equal((await turn('off')).status,'candidate');
assert.equal(reads,0);assert.equal(routeCalls.at(-1).url,endpoint+'/chat/completions');assert.equal(routeCalls.at(-1).body.sensor_context,undefined);
const beforeCapability=upstreamCalls.length;
assert.equal(await verifyNumericTeacherRelay(settings,key,{fetchImpl}),true);
assert.equal(upstreamCalls.length,beforeCapability);assert.equal(routeCalls.at(-1).url,endpoint+'/sensor-capabilities');
assert.equal(enableTurnTeacherContext(storage,settings),true);
assert.equal(enableTurnTeacherNumericSensors(storage,settings),true);
const consent=JSON.parse(storage.getItem(TURN_TEACHER_SENSOR_KEY));assert.equal(consent.endpoint,endpoint);assert.equal(consent.model,model);assert.ok(!JSON.stringify(consent).includes(key));
const active=await turn('on');
assert.equal(active.status,'candidate');assert.equal(active.contextMode,'current-public-numeric-sensor');
assert.equal(active.candidate.sensorContextPrivate,true);assert.equal(active.candidate.publicTrainingEligible,false);
assert.deepEqual(active.numericSensorFields,['brightness','hue_deg','motion','loudness']);assert.equal(reads,2);
assert.equal(routeCalls.at(-1).url,endpoint+'/sensor-chat/completions');
assert.match(routeCalls.at(-1).body.messages[0].content,/^Tutor Zeref: give one brief relevant clue/);
const packet=routeCalls.at(-1).body.sensor_context;
assert.deepEqual(packet,{schema:'zeref-teacher-numeric-senses/v1',label:'CLIENT_MEASURED',consent:'explicit-numeric-teacher-opt-in/v1',values:{brightness:.7,hue_deg:225,motion:.2,loudness:.4}});
assert.match(upstreamCalls.at(-1).body.messages[0].content,/Client-reported current local MEASURED numeric summaries only, not objects or speech: brightness=0.7, hue_deg=225, motion=0.2, loudness=0.4/);
assert.equal(JSON.parse(storage.getItem(TURN_TEACHER_CONTEXT_KEY)).anchor,undefined);
const native=assembleServingMessages({history:[],text:question,contextText:privateNumericTeacherContext(active.candidate),countTokens:v=>Math.ceil(v.length/3)});
assert.ok(native.allocation.kept.some(x=>x.kind==='teacherSuggestion'));
assert.ok(native.messages.some(x=>x.content.includes('The numbers indicate bright light')));
const alias=await assistTurn(storage,'Use your camera senses what do you see through the camera',{turnId:'camera-alias',fetchImpl,readSensors:()=>sample()});
assert.equal(alias.contextMode,'current-public-numeric-sensor');assert.equal(alias.candidate.sensorContextPrivate,true);
assert.match(routeCalls.at(-1).body.messages[0].content,/Current public question: What do you see\?$/);
assert.equal(alias.candidate.prompt,'Use your camera senses what do you see through the camera');
const old=await turn('stale',()=>sample(true));assert.equal(old.contextMode,'current-public-tutor');assert.equal(routeCalls.at(-1).url,endpoint+'/chat/completions');
assert.match(routeCalls.at(-1).body.messages[0].content,/^Tutor Zeref: "you" means Zeref/);
assert.equal((await assistTurn(storage,'Why is that?',{turnId:'followup',fetchImpl,readSensors:()=>sample()})).status,'needs-public-topic');
revokeInFlight=true;
const revoked=await turn('revoke');assert.equal(revoked.status,'numeric-sensors-revoked-or-stale');assert.equal(revoked.candidate,null);assert.equal(storage.getItem(TURN_TEACHER_SENSOR_KEY),null);
revokeInFlight=false;
assert.equal(enableTurnTeacherNumericSensors(storage,settings),true);
upstreamFailure=401;
assert.equal((await turn('auth')).status,'paused-http-401');assert.equal(storage.getItem(TURN_TEACHER_SENSOR_KEY),null);
const pausedCount=routeCalls.length;assert.equal((await turn('paused')).status,'paused-http-401');assert.equal(routeCalls.length,pausedCount);
assert.equal(turnTeacherStatus(storage).state,'paused');
upstreamFailure=null;assert.equal(enableTurnTeacher(storage,settings),true);assert.equal(enableTurnTeacherNumericSensors(storage,settings),true);
disableTurnTeacher(storage);assert.equal(storage.getItem(TURN_TEACHER_SENSOR_KEY),null);
// Direct adversarial requests to the actual typed relay: none may
// reach the mock upstream. The old path rejects even a valid packet.
const request=(path,body,origin=ORIGIN,token=key)=>new Request(endpoint+path,{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
const base={model,messages:[{role:'user',content:'What do you see?'}],sensor_context:packet,max_tokens:999};
const noCalls=upstreamCalls.length;
for(const body of [{...base,sensor_context:undefined},{...base,sensor_context:{...packet,consent:'none'}},{...base,sensor_context:{...packet,values:{brightness:.4,face:1}}},{...base,sensor_context:{...packet,values:{brightness:1.1}}},{...base,sensor_context:{...packet,values:{motion:.2}}},{...base,sensor_context:{...packet,values:{brightness:'0.4'}}},{...base,messages:[{role:'user',content:'What do you see about my face?'}]},{...base,messages:[{role:'user',content:'Explain light at 123 Main Street.'}]},{...base,messages:[{role:'user',content:'Prior public topic: private. Current public question: What do you see?'}]},{...base,history:['PRIVATE-HISTORY']},{...base,messages:[{role:'user',content:'What do you see?',raw:'PRIVATE-IMAGE'}]}]){
  assert.equal((await handle(request('/sensor-chat/completions',body),upstream)).status,400);
}
assert.equal((await handle(request('/chat/completions',base),upstream)).status,400);
assert.equal((await handle(request('/sensor-chat/completions',base,'https://evil.test'),upstream)).status,403);
assert.equal((await handle(request('/sensor-chat/completions',base,ORIGIN,'bad'),upstream)).status,401);
assert.equal(upstreamCalls.length,noCalls);
console.log(JSON.stringify({schema:'zeref-cloud-numeric-teacher-fixture/v1',label:'SIMULATED',fields:active.numericSensorFields,strict_route:true,default_off:true,capability_upstream_requests:0,revoke_and_auth_pause:true,native_teacher_context_kept:true,no_public_candidate:true,real_network_calls:0}));
