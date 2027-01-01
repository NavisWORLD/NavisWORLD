// A Call-session-only teacher view of Zeref's simulated geometry.
// Never reads device pixels, audio, biometric measurements, chat history or provider keys.
const ACTIONS=new Set(['idle','blink','breathe','look','turn','step','walk','run','jump','sit','rest','approach','retreat','investigate','play','wave','listen','think','speak']);
const CONTACTS=new Set(['edge','crystal','tap','toy','bed','home','frontier','stone','star']);
const match=(a,b)=>a?.providerId===b?.providerId&&a?.endpoint===b?.endpoint&&a?.model===b?.model;
let selected=null;
export function disableVirtualTeacher(){selected=null;}
export function enableVirtualTeacher(active){
 if(!active||typeof active.providerId!=='string'||typeof active.endpoint!=='string'||typeof active.model!=='string')return false;
 selected=Object.freeze({providerId:active.providerId,endpoint:active.endpoint,model:active.model,id:globalThis.crypto.randomUUID()});return true;
}
export function virtualTeacherEnabled(active){return !!selected&&match(selected,active);}
export function virtualWorldQuestion(text){
 const q=String(text||'').trim();
 return q.length<=200&&/\b(?:virtual (?:world|body|room|floor)|moon valley|valley|your (?:body|world|avatar|position|location)|where are you(?: now)?|what are you doing(?: now)?|what are you touching|which direction are you|what can you reach|how are you moving|are you walking|what did you touch)\b/i.test(q);
}
export function virtualScene(packet){
 const o=packet?.outcome,valid=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1;
 if(o?.schema!=='cst-call-body/v1'||o.label!=='SIMULATED'||!Number.isSafeInteger(o.tick)||o.tick<0||!ACTIONS.has(o.action)||!valid(o.x)||!valid(o.y)||!(o.contact===null||CONTACTS.has(o.contact)))return null;
 // Only known simulated fields; no arbitrary strings, signals, energy,
 // private measurements, body bias, feedback or other packet properties.
 return Object.freeze({label:'SIMULATED',tick:o.tick,action:o.action,x:+o.x.toFixed(2),y:+o.y.toFixed(2),contact:o.contact||'none',position:o.x<.35?'left':o.x>.65?'right':'center',depth:o.y>.5?'near':'far'});
}
export async function assistVirtualTeacher({teacher,storage,question,turnOptions={},readScene,fetchImpl=globalThis.fetch,clock=Date.now}){
 if(turnOptions.evaluation||turnOptions.recovered||!turnOptions.turnId||!virtualWorldQuestion(question)||!selected||typeof readScene!=='function')return null;
 const active=teacher.configuredTurnTeacher(storage),copied=selected;
 if(!match(copied,active)||!teacher.publicLessonEligible(question))return null;
 const start=clock(),scene=virtualScene(readScene());if(!scene)return null;
 const request='SIMULATED virtual world only, not physical senses. Zeref action '+scene.action+', position '+scene.position+' '+scene.depth+', normalized floor x '+scene.x+' y '+scene.y+', contact '+scene.contact+'. Explain this virtual geometry briefly as a teacher clue. Question: '+String(question).trim();
 if(!teacher.publicLessonEligible(request))return null;
 // The standard assistTurn supplies its existing one attempt guard,
 // accounting, provider queue, status handling, and native candidate shape.
 // When it actually dispatches, verify consent and the selected fresh sample.
 const stillAllowed=()=>selected?.id===copied.id&&match(copied,teacher.configuredTurnTeacher(storage))&&!!virtualScene(readScene());
 const guardedFetch=(url,opts)=>{
   const age=clock()-start;
   if(!stillAllowed()||age<0||age>1100)throw Object.assign(Error('virtual scene expired'),{name:'AbortError'});
   return fetchImpl(url,opts);
 };
 const result=await teacher.assistTurn(storage,request,{evaluation:turnOptions.evaluation,resumed:turnOptions.recovered,turnId:turnOptions.turnId,readSensors:undefined,fetchImpl:guardedFetch});
 if(!stillAllowed())return {status:'virtual-context-revoked',contextMode:'current-simulated-virtual-scene',model:active.model,candidate:null};
 if(!result?.candidate)return {...result,contextMode:'current-simulated-virtual-scene',candidate:null};
 return {...result,contextMode:'current-simulated-virtual-scene',virtualGeometry:scene,candidate:{...result.candidate,prompt:String(question).trim(),candidate:'SIMULATED virtual-world teacher clue: '+result.candidate.candidate,publicTrainingEligible:false,scope:'local simulated geometry only'}};
}
