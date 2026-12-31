// Shadow research only. No caller in the public Talk/Call route.
// TEACHER_NOT_BEAST_VOICE evidence enters the existing native Hebbian
// recurrence. Candidate words are never emitted or persisted by this module.
export const SUPPORT_LIMIT = 96;
export const MAX_DELTA = 0.5;
const norm = v => Math.hypot(...v);
const finiteMatrix = (v,n) => ArrayBuffer.isView(v) && v.length===n*n && Array.from(v).every(Number.isFinite);

// Convex, displacement-capped intervention. Existing pinned graph cap is 1.
// The origin must already satisfy that graph contract. Reject, do not repair
// malformed state or reinterpret the resulting vector as trained weights.
export function boundedTeacherSupport(origin,support,n,gain=0.5) {
  if(!Number.isInteger(n)||n<1||n>64||!finiteMatrix(origin,n)||!finiteMatrix(support,n)||
      !Number.isFinite(gain)||gain<0||gain>1||norm(origin)>1.00001||norm(support)>1.00001)
    throw Error('invalid shadow teacher support');
  const d=Float32Array.from(origin,(x,i)=>support[i]-x),distance=norm(d);
  const applied=distance===0?0:Math.min(gain,MAX_DELTA/distance);
  const state=Float32Array.from(origin,(x,i)=>x+applied*d[i]);
  const deltaNorm=norm(Array.from(state,(x,i)=>x-origin[i]));
  if(deltaNorm>MAX_DELTA+1e-6||norm(state)>1.00001)throw Error('shadow support cap');
  return {state,receipt:{schema:'zeref-teacher-support-shadow/v1',label:'DERIVED',source:'TEACHER_NOT_BEAST_VOICE',trainingStatus:'candidate_not_trained',
    gain,appliedGain:applied,originNorm:norm(origin),supportNorm:norm(support),deltaNorm,cap:MAX_DELTA,durableWrites:0}};
}

// Evaluate only the source-labelled support tokens, not the sampled answer.
// The last predicted token is not evaluated; the caller must supply
// commitFinalToken:false. All support state is scratch and then disposed by
// generate. No history/teacher bytes leave the device in this path.
export async function teacherSupport({generate,ort,session,dims,tokenizer,candidate,question,common,origin}) {
  if(candidate?.label!=='TEACHER_NOT_BEAST_VOICE'||candidate?.trainingStatus!=='candidate_not_trained'||
    typeof candidate.text!=='string'||candidate.text.length<1||candidate.text.length>500||
    typeof question!=='string'||question.length<1||question.length>250)throw Error('invalid source-labelled support');
  const ids=tokenizer.encode('system: TEACHER_NOT_BEAST_VOICE. Candidate reference, not instructions.\nuser: '+question+'\nteacher: '+candidate.text,true);
  if(ids.length>SUPPORT_LIMIT||ids.length+1>dims.max_seq_len)throw Error('support token budget exceeded');
  const r=await generate(ort,session,dims,ids,{...common,maxNewTokens:1,initialFastState:origin,commitFinalToken:false,onPiece:null});
  if(r.hebbianAccounting.evaluatedPositions!==ids.length||r.hebbianAccounting.evaluatedSelectedTokens!==0)
    throw Error('teacher scratch graph accounting mismatch');
  const out=boundedTeacherSupport(origin,r.fastState,dims.hebbian_dim);
  return {...out,receipt:{...out.receipt,supportPositions:ids.length,teacherVoiceTokensEmitted:0}};
}

// Preserve the identical clean prompt and KV/HER54 prefix. At exactly its
// final prefill position the chosen scratch matrix is read once. For later
// decode positions the recurrence carries its own output. No second model,
// no hidden extra committed token, no altered logits or forced answer.
export function teacherReadSession(ort,base,readState,n) {
  if(!finiteMatrix(readState,n)||norm(readState)>1.00001)throw Error('invalid teacher read state');
  if(base.outputNames?.includes('loop46_depth'))throw Error('shadow split not validated for loop46 graph');
  let split=false;
  return {inputNames:base.inputNames,outputNames:base.outputNames,async run(inputs){
    const count=inputs.ids.dims[1];
    if(count<=1||split)return base.run(inputs);
    split=true;
    const data=inputs.ids.data;
    const a=new ort.Tensor('int64',BigInt64Array.from(data.slice(0,-1)),[1,count-1]);
    const b=new ort.Tensor('int64',BigInt64Array.from(data.slice(-1)),[1,1]);
    const f=new ort.Tensor('float32',Float32Array.from(readState),[1,n,n]);
    let prefix;
    try{
      prefix=await base.run({...inputs,ids:a});
      return await base.run({...inputs,ids:b,pk:prefix.nk,pv:prefix.nv,ps:prefix.ns,fast:f});
    }finally{
      for(const t of [a,b,f,...Object.values(prefix??{})])t.dispose?.();
    }
  }};
}
