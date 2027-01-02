// CST Retention & Continuity, Cory Shane Davis. Bounded local adjunct to
// the existing sense -> compute -> act -> learn -> retain loop.
// The append-only correction and native turn are the source of truth.
// Neither this policy nor its exact-word screen modifies a native reply,
// admits training, writes weights, or decides promotion/wake.
const HASH=/^[a-f0-9]{64}$/;
const ID='bb-deada969';
const SCHEMA='cst-retention-feedback/v1';
const STAGES=['same','paraphrase-1','paraphrase-2','paraphrase-3','delayed','reload'];
const normalize=v=>String(v||'').toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu)?.join(' ')||'';
const answerForm=v=>normalize(v).replace(/(?:^| )rawr$/,'').trim();
const hash=v=>typeof v==='string'&&HASH.test(v);
const int=v=>Number.isSafeInteger(v)&&v>0;
const body=r=>{try{return typeof r.content==='string'?JSON.parse(r.content):r.content;}catch{return null;}};
const bounded=(s,n)=>typeof s==='string'&&s.trim().length>0&&s.length<=n&&!/[\r\n]/.test(s);
const pageValid=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
export function retentionScore(expected,reply){
  const target=answerForm(expected),actual=answerForm(reply);
  return target&&actual?target===actual:false;
}
// Reconstruct only from a verified recent window; unavailable != zero.
export function retentionPlan({window,checkpointStep,checkpointSha256,pageSession,enabled=false}={}){
  if(!enabled||!window?.verified||!hash(window.head)||!Array.isArray(window.rows)||window.rows.length>96||
     !int(checkpointStep)||!hash(checkpointSha256)||!pageValid(pageSession))return null;
  const rows=window.rows;
  const turns=rows.filter(r=>r.type==='zeref_turn'&&r.identity===ID&&hash(r.hash)&&int(r.sequence));
  const candidates=new Map();
  for(const row of rows){
    if(row.type!=='correction_lesson'||row.identity!==ID||!hash(row.hash)||!int(row.sequence))continue;
    const c=body(row);
    if(c?.source!=='zeref-owner-talk'||c.label!=='TAUGHT'||!['category_definition','category_followup','category_question_followup','means'].includes(c.kind)||
       !bounded(c.user,100)||!bounded(c.trigger,80)||!bounded(c.assistant,160)||!hash(c.sourceTurnHash)||/\b(?:password|secret|token|address|my|your|his|her|their|our)\b/i.test(c.trigger+' '+c.assistant))continue;
    const source=turns.find(t=>t.hash===c.sourceTurnHash&&t.sequence===c.sourceTurnSequence&&t.sequence<row.sequence);
    const sourceBody=source&&body(source);
    if(!sourceBody||normalize(sourceBody.prompt)!==normalize(c.ownerText)||source.metadata?.source!=='zeref_pinned_brain'||source.metadata?.trainingStatus!=='experience_record'||source.metadata?.checkpointSha256!==c.sourceCheckpointSha256||source.metadata?.checkpointStep!==row.metadata?.checkpointStep)continue;
    // Newer corrections supersede earlier versions for this target, even
    // when a newer correction was authored against a different checkpoint.
    const target=normalize(c.trigger);
    if(target)candidates.set(target,{row,c,target});
  }
  const plans=[];
  for(const {row,c,target} of candidates.values()){
    if(row.metadata?.checkpointStep!==checkpointStep||row.metadata?.checkpointSha256!==checkpointSha256||
       c.sourceCheckpointSha256!==checkpointSha256)continue;
    const history=rows.filter(r=>r.type==='cst_retention_attempt'&&r.identity===ID&&hash(r.hash)&&r.sequence>row.sequence)
      .map(r=>({r,a:body(r)})).filter(({a})=>a?.schema===SCHEMA&&a.correctionHash===row.hash&&
        a.checkpointStep===checkpointStep&&a.checkpointSha256===checkpointSha256&&
        STAGES.includes(a.stage)&&['probe','rehearsal'].includes(a.mode)&&pageValid(a.pageSession)&&
        a.weightsChanged===false&&a.externalRequests===0&&a.trainingAdmission===false&&a.conditionCoreVerified===true&&a.independentRecall===false&&
        (a.mode==='probe'?typeof a.exactMatch==='boolean':a.exactMatch===null));
    let stage=STAGES.find(s=>!history.some(({a})=>a.stage===s&&a.mode==='probe'&&a.exactMatch));
    if(!stage)continue;
    const attempts=history.filter(({a})=>a.stage===stage);
    if(attempts.filter(({a})=>a.mode==='probe').length>=3)continue; // bounded retry, never a growth gate
    const last=history.at(-1),lastForStage=attempts.at(-1);
    const after=last?.r.sequence??row.sequence;
    // Conservative lexical interference count, not semantic topic detection.
    const unrelated=turns.filter(t=>t.sequence>after&&!(' '+normalize(body(t)?.prompt)+' ').includes(' '+target+' ')).length;
    const delayedPass=history.find(({a})=>a.stage==='delayed'&&a.mode==='probe'&&a.exactMatch);
    if(stage==='reload'&&(!delayedPass||delayedPass.a.pageSession===pageSession))continue;
    const min=stage==='delayed'?4:1;
    if(unrelated<min)continue;
    const mode=lastForStage?.a.mode==='probe'&&!lastForStage.a.exactMatch?'rehearsal':'probe';
    const prompt=stage==='paraphrase-1'?'Explain the meaning of '+c.trigger+'.':
      stage==='paraphrase-2'?'Explain '+c.trigger+' in simple words.':
      stage==='paraphrase-3'?'Define '+c.trigger+'.':
      c.kind==='means'?'What does '+c.trigger+' mean?':c.user;
    if(normalize(prompt).includes(normalize(c.assistant)))continue; // do not leak answer in probe
    const priorMisses=attempts.filter(({a})=>a.mode==='probe'&&!a.exactMatch).length;
    // R = min(1, (misses+1)/(attempts+2) + .25*due), measured scheduling
    // pressure, not biological arousal or a semantic accuracy score.
    const pressure=Math.min(1,(priorMisses+1)/(attempts.filter(({a})=>a.mode==='probe').length+2)+.25);
    plans.push({schema:SCHEMA,mode,stage,correctionHash:row.hash,sourceTurnHash:c.sourceTurnHash,
      checkpointStep,checkpointSha256,pageSession,unrelatedTurns:unrelated,pressure,prompt,
      expected:c.assistant,priorAttemptHash:last?.r.hash??null,chainHead:window.head,sourceSequence:row.sequence});
  }
  return plans.sort((a,b)=>b.pressure-a.pressure||a.sourceSequence-b.sourceSequence)[0]??null;
}
export function retentionAttempt(plan,raw,conditionCoreVerified){
  if(plan?.schema!==SCHEMA||typeof raw!=='string'||raw.length>2400||!raw.trim()||conditionCoreVerified!==true||
     !hash(plan.correctionHash)||!hash(plan.sourceTurnHash)||!hash(plan.chainHead)||!hash(plan.checkpointSha256)||
     !int(plan.checkpointStep)||!pageValid(plan.pageSession)||!STAGES.includes(plan.stage)||!['probe','rehearsal'].includes(plan.mode))return null;
  const {mode,stage,correctionHash,sourceTurnHash,checkpointStep,checkpointSha256,pageSession,unrelatedTurns,pressure,priorAttemptHash,chainHead}=plan;
  return {schema:SCHEMA,label:'DERIVED',mode,stage,correctionHash,sourceTurnHash,checkpointStep,checkpointSha256,pageSession,
    unrelatedTurns,pressure,priorAttemptHash,chainHead,nativeRawReply:raw,
    exactMatch:mode==='probe'?retentionScore(plan.expected,raw):null,
    scoring:'normalized exact lexical reply, optional terminal Rawr; not semantic accuracy',
    context:mode==='probe'?'answer-free scratch; native adaptive state and HER54 still resident':'local owner TAUGHT rehearsal',
    independentRecall:false,weightsChanged:false,externalRequests:0,trainingAdmission:false,
    conditionCoreVerified:true,trainingStatus:'candidate_not_trained'};
}
