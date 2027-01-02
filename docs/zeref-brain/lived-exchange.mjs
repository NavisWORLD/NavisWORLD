// Cory Shane Davis / CST: browser port of beastbox/lived_hebb.py and dyn12.py.
// Source 7b562dd309a81f1a1aa20185de122e6f537d2ad5; HF vendor module byte-identical.
// Separate local carried matrix, NOT native token fast weights, measured sensors,
// owner state, or trained cond62. The text drive is a hash-derived numerical signal.
export const RULE='lived-hebb-v1', TUNED='lived-hebb-v1-tuned';
export const SCHEMA='zeref-local-lived-exchange/v1', INDEX_KEY='local-lived-exchange-v1';
const P={[RULE]:[1/16,.86,.05],[TUNED]:[1/4,.93,.2]};
const PROJECTION='text-drive-dyn12-v1', N=12, DT_MAX=.05, THRESHOLD=1e-12;
const finite=Number.isFinite, hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const bounded=(x,lo,hi)=>finite(x)&&x>=lo&&x<=hi;
const vector=x=>Array.isArray(x)&&x.length===N&&x.every(v=>bounded(v,-1,1));
const matrix=x=>Array.isArray(x)&&x.length===N&&x.every(row=>Array.isArray(row)&&row.length===N&&row.every(v=>bounded(v,0,1)));
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
export const genesis=()=>({step:0,state12:Array(N).fill(0),weights:Array.from({length:N},()=>Array(N).fill(0))});
export function validSnapshot(x){return !!x&&Number.isSafeInteger(x.step)&&x.step>=0&&vector(x.state12)&&matrix(x.weights);}
async function driveText(text,scale){
 const enc=new TextEncoder();
 return Promise.all(Array.from({length:N},async(_,i)=>{
  const b=await crypto.subtle.digest('SHA-256',enc.encode(PROJECTION+'\n'+i+'\n'+text));
  const u=Number(new DataView(b).getBigUint64(0,false))/2**64;
  return (u*2-1)*scale;
 }));
}
export async function recordedTransition(state,weights,text,dt,step,{rule=RULE,useWeights=true,sparkFactor=1}={}){
 if(!Object.hasOwn(P,rule)||!vector(state)||!matrix(weights)||typeof text!=='string'||!finite(dt)||!Number.isSafeInteger(step)||step<0)throw Error('invalid lived exchange');
 const [scale,retain,blend]=P[rule],base=await driveText(text,scale);
 const drive=base.map((x,i)=>x+(useWeights?blend*weights[i].reduce((a,w,j)=>a+w*state[j],0)/N:0));
 const next=state.map((x,i)=>Math.tanh(retain*x+.14*drive[i]+.015*Math.sin((step+1)*(i+1)*.17320508075688773)));
 const pre=state.map(Math.abs),post=next.map(Math.abs),clip=clamp(dt,0,DT_MAX),factor=finite(sparkFactor)?clamp(sparkFactor,1,2):1;
 let intended=0,applied=0,clipped=0;
 const out=weights.map((row,i)=>row.map((w,j)=>{const d=clip*factor*(.5*pre[i]*post[j]-.5*w),raw=w+d,v=clamp(raw,0,1);intended+=d*d;applied+=(v-w)**2;clipped+=Number(raw!==v);return v;}));
 const ni=Math.sqrt(intended),na=Math.sqrt(applied);
 return {state12:next,weights:out,drive,pre_activation:pre,post_activation:post,dt:clip,dt_eff:clip*factor,spark_factor:factor,drive_label:'computed',rule,basis:'dyn12-v1',version:1,projection:PROJECTION,
  hebbian_receipt:{intended_delta_norm:ni,applied_delta_norm:na,applied:na>THRESHOLD,applied_threshold:THRESHOLD,clip_fraction:clipped/144,zero_reason:na>THRESHOLD?null:ni>THRESHOLD?'saturated_or_zero_delta':'zero_intended_delta'}};
}
// Native exchange records alone drive the local loop. Teacher candidates,
// autonomous instruction scaffolding, user sensor data, and guest rows never enter.
export function isNativeExchange(type,metadata,data){
 return !!data&&typeof data.response==='string'&&data.response.trim().length>0&&
 ((type==='zeref_turn'&&metadata?.source==='zeref_pinned_brain'&&typeof data.prompt==='string'&&data.prompt.trim().length>0)||
 (type==='zeref_autonomous_turn'&&metadata?.source==='zeref_autonomous_speech'&&data.prompt===null&&data.autonomousIntent?.schema==='zeref-autonomous-speech/v1'));
}
export function validLived(x){
 return x?.schema===SCHEMA&&x.scope==='local-device'&&x.label==='DERIVED'&&x.productionRouted===false&&
   x.pinnedWeightsChanged===false&&x.rule===RULE&&validSnapshot(x.snapshot)&&
   (x.previous===null||hex(x.previous))&&Array.isArray(x.roles)&&x.roles.length>=1&&x.roles.length<=2&&
   x.roles.every((r,i)=>r===(x.roles.length===2&&i===0?'user':'assistant'))&&
   Array.isArray(x.receipts)&&x.receipts.length===x.roles.length&&x.receipts.every(r=>finite(r.applied_delta_norm)&&r.applied_delta_norm>=0&&typeof r.applied==='boolean')&&
   Number.isSafeInteger(x.fromStep)&&x.fromStep>=0&&x.snapshot.step===x.fromStep+x.roles.length;
}
export async function carryExchange(prior,previous,type,metadata,data){
 if(!isNativeExchange(type,metadata,data))return null;
 const before=prior??genesis();
 if(!validSnapshot(before)||((previous===null)!==(prior===null))||(previous!==null&&!hex(previous)))throw Error('invalid prior lived snapshot');
 let snap=before;const roles=[],receipts=[];
 for(const [role,text] of (type==='zeref_turn'?[['user',data.prompt],['assistant',data.response]]:[['assistant',data.response]])){
  const r=await recordedTransition(snap.state12,snap.weights,text,DT_MAX,snap.step+1);
  snap={step:snap.step+1,state12:r.state12,weights:r.weights};
  roles.push(role);receipts.push(r.hebbian_receipt);
 }
 return {schema:SCHEMA,scope:'local-device',label:'DERIVED',rule:RULE,previous,fromStep:before.step,roles,receipts,snapshot:snap,
  productionRouted:false,pinnedWeightsChanged:false,sparkFactor:1,sparkProvenance:'no verified bridge amplitude in this route'};
}
