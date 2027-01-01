import {test} from 'node:test';import assert from 'node:assert/strict';
import {enableVirtualTeacher,disableVirtualTeacher,virtualTeacherEnabled,virtualScene,assistVirtualTeacher} from '../docs/zeref-brain/cloud-teacher-virtual.mjs';
const active={providerId:'cloudflare-workers-ai',endpoint:'https://relay.example/accounts/fixture',model:'gemma-fixture'};
const packet={outcome:{schema:'cst-call-body/v1',label:'SIMULATED',tick:12,action:'walk',x:.25,y:.72,contact:'crystal',energy:.7,privateCamera:'DO_NOT_SEND'},grounding:'DO_NOT_SEND',bias:.25,rawMic:'DO_NOT_SEND'};
function fixture(){
 let attempts=0,sent=0,request=null,current=active,scene=packet,time=100000,before=null,after=null;
 const teacher={configuredTurnTeacher:()=>current,publicLessonEligible:q=>q.length<=500&&!q.includes('password'),assistTurn:async(storage,q,opts)=>{
  attempts++;request=q;await before?.();try{await opts.fetchImpl('https://relay.example/chat',{body:q});}catch{return {status:'deadline',candidate:null}}
  await after?.();return {model:active.model,candidate:{candidate:'The simulated body is walking by a crystal.'}};
 }};
 return {teacher,options:()=>({teacher,storage:{},question:'Where are you in your virtual world?',turnOptions:{turnId:'fixture'},readScene:()=>scene,clock:()=>time,fetchImpl:async()=>{sent++;return new Response('{}')}}),get request(){return request},get attempts(){return attempts},get sent(){return sent},setBefore:f=>before=f,setAfter:f=>after=f,setActive:a=>current=a,setScene:s=>scene=s,setTime:t=>time=t};
}
test('opt-in only, fixed simulated geometry, ordinary teacher single request without raw sensors',async()=>{
 disableVirtualTeacher();const f=fixture();
 let sceneReads=0;
 assert.equal(await assistVirtualTeacher({...f.options(),readScene:()=>{sceneReads++;return packet;}}),null);assert.equal(f.attempts,0);assert.equal(sceneReads,0);
 assert.equal(enableVirtualTeacher(active),true);
 const r=await assistVirtualTeacher(f.options());assert.equal(f.attempts,1);assert.equal(f.sent,1);
 assert.equal(r.contextMode,'current-simulated-virtual-scene');assert.equal(r.virtualGeometry.label,'SIMULATED');
 assert.equal(r.virtualGeometry.position,'left');assert.equal(r.virtualGeometry.depth,'near');
 assert.equal(r.candidate.prompt,'Where are you in your virtual world?');assert.equal(r.candidate.publicTrainingEligible,false);
 assert.match(r.candidate.candidate,/^SIMULATED virtual-world teacher clue:/);assert.match(f.request,/action walk.*left near.*floor x 0.25 y 0.72.*contact crystal/);
 assert.doesNotMatch(f.request,/DO_NOT_SEND|energy|rawMic|privateCamera/);
 assert.deepEqual(Object.keys(virtualScene(packet)).sort(),['action','contact','depth','label','position','tick','x','y'].sort());
 disableVirtualTeacher();
});
test('not virtual, invalid scene, missing consent, recovered and expired selection never send',async()=>{
 disableVirtualTeacher();const f=fixture();enableVirtualTeacher(active);
 let unrelatedReads=0;
 assert.equal(await assistVirtualTeacher({...f.options(),question:'Tell me a joke',readScene:()=>{unrelatedReads++;return packet;}}),null);assert.equal(unrelatedReads,0);
 assert.equal(await assistVirtualTeacher({...f.options(),question:'Where are you? password here'}),null);
 assert.equal(await assistVirtualTeacher({...f.options(),turnOptions:{turnId:'fixture',recovered:true}}),null);
 f.setScene({outcome:{...packet.outcome,x:NaN}});assert.equal(await assistVirtualTeacher(f.options()),null);
 f.setScene(packet);f.setBefore(()=>f.setTime(101101));const result=await assistVirtualTeacher(f.options());assert.equal(result.candidate,null);assert.equal(f.sent,0);
 disableVirtualTeacher();
});
test('turn-off or teacher change while queued or in flight discards geometry clue',async()=>{
 const f=fixture();enableVirtualTeacher(active);
 f.setBefore(()=>disableVirtualTeacher());const a=await assistVirtualTeacher(f.options());assert.equal(a.candidate,null);assert.equal(f.sent,0);
 enableVirtualTeacher(active);f.setBefore(null);f.setAfter(()=>f.setActive({...active,model:'another'}));
 const b=await assistVirtualTeacher(f.options());assert.equal(b.candidate,null);assert.equal(b.status,'virtual-context-revoked');assert.equal(f.sent,1);assert.equal(virtualTeacherEnabled({...active,model:'another'}),false);
 disableVirtualTeacher();
});

test('actual provider and relay fixture: one text request, no raw data, native context kept, no public lesson',async()=>{
 const t=await import('../docs/onyxx-providers.mjs');
 const {handle,ORIGIN}=await import('../workers/zeref-workers-ai-relay.mjs');
 const {assembleServingMessages}=await import('../docs/zeref-brain/core.mjs');
 const account='a'.repeat(32),key='fixture_cloudflare_virtual_key1234';
 const p=t.providerById('cloudflare-workers-ai'),endpoint=p.defaultEndpoint.replace('ACCOUNT_ID',account),settings={providerId:p.id,endpoint,model:p.defaultModel};
 const mem=new Map(),storage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)};
 t.saveProviderSettings(storage,settings);t.saveProviderKey(storage,p.id,key,endpoint);
 assert.equal(t.enableTurnTeacher(storage,settings),true);assert.equal(t.enableTurnTeacherContext(storage,settings),true);
 assert.equal(enableVirtualTeacher(t.configuredTurnTeacher(storage)),true);
 let upstream=0,relay=0;
 const fetchImpl=async(url,init)=>{relay++;assert.equal(url,endpoint+'/chat/completions');const body=JSON.parse(init.body);assert.equal(body.sensor_context,undefined);assert.equal(body.messages.length,1);
  assert.match(body.messages[0].content,/SIMULATED virtual world only/);assert.doesNotMatch(body.messages[0].content,/DO_NOT_SEND|energy|rawMic|privateCamera/);
  return handle(new Request(url,{...init,headers:{...init.headers,Origin:ORIGIN}}),async(url2,options)=>{
   upstream++;assert.equal(url2,'https://api.cloudflare.com/client/v4/accounts/'+account+'/ai/run/'+settings.model);
   const b=JSON.parse(options.body);assert.equal(b.store,false);assert.equal(b.max_tokens,128);assert.equal(b.messages.length,1);
   return Response.json({success:true,result:{choices:[{message:{content:'The simulated body is walking near a crystal on the left.'}}]}});
  });
 };
 try{
  const r=await assistVirtualTeacher({teacher:t,storage,question:'Where are you in your virtual world?',turnOptions:{turnId:'actual-virtual-fixture'},readScene:()=>packet,fetchImpl});
  assert.equal(r.status,'candidate');assert.equal(r.candidate.publicTrainingEligible,false);assert.equal(relay,1);assert.equal(upstream,1);
  assert.equal(JSON.parse(storage.getItem(t.TURN_TEACHER_CONTEXT_KEY)).anchor,undefined);
  const assembled=assembleServingMessages({history:[],text:r.candidate.prompt,contextText:'TEACHER_NOT_BEAST_VOICE. Teacher suggestion: '+r.candidate.candidate,countTokens:v=>Math.ceil(v.length/3)});
  assert.ok(assembled.allocation.kept.some(x=>x.kind==='teacherSuggestion'));
  // A duplicate recovered turn cannot request again.
  const duplicate=await assistVirtualTeacher({teacher:t,storage,question:'Where are you in your virtual world?',turnOptions:{turnId:'actual-virtual-fixture'},readScene:()=>packet,fetchImpl});
  assert.equal(duplicate.candidate,null);assert.equal(relay,1);
 }finally{disableVirtualTeacher();}
});
