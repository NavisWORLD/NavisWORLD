/* Exact hash-verified native pin. Synthetic source-labelled support only.
   All graph sessions sequential, no provider, no device data, no writes. */
import fs from 'node:fs';
import crypto from 'node:crypto';
import {reply,generate,resolveConditioningSpec} from '../docs/zeref-brain/core.mjs';
import {ZerefTokenizer} from '../docs/zeref-brain/tokenizer.mjs';
import {teacherSupport,teacherReadSession} from '../docs/zeref-brain/teacher-support-shadow.mjs';
import * as ort from '../docs/zeref-brain/ort/ort.wasm.min.mjs';
const root=new URL('../docs/zeref-brain/',import.meta.url),read=x=>fs.readFileSync(new URL(x,root));
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const matHash=x=>sha(new Uint8Array(x.buffer,x.byteOffset,x.byteLength));
const man=JSON.parse(read('manifest.json')),t=new ZerefTokenizer(read('tokenizer.json').toString());
const bytes=Buffer.concat(man.onnx.chunks.map(x=>{const b=read(x.file);if(sha(b)!==x.sha256)throw Error('chunk SHA');return b;}));
if(sha(bytes)!==man.onnx.sha256)throw Error('aggregate SHA');
ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths=root.href+'ort/';ort.env.wasm.proxy=false;
const s=await ort.InferenceSession.create(bytes,{executionProviders:['wasm'],graphOptimizationLevel:'disabled',executionMode:'sequential',intraOpNumThreads:1,interOpNumThreads:1,enableCpuMemArena:false,enableMemPattern:false});
const origin=new Float32Array(man.dims.hebbian_dim**2);
const pairs=[['Mivren','red'],['Tosevik','blue'],['Lunaro','green'],['Pivora','white'],['Daretu','black'],['Joveni','yellow']];
const common={maxPromptTokens:448,maxNewTokens:16,conditioning:resolveConditioningSpec(man),initialCondition:Array(62).fill(0),initialFastState:origin,loop46:man.loop46??null,commitFinalToken:false,repeatRepairEnabled:false};
const header={schema:'zeref-native-teacher-support-shadow/v1',pin:man.provenance.training_steps,checkpoint:man.provenance.checkpoint_sha256,onnx:man.onnx.sha256,tokenizer:sha(read('tokenizer.json')),origin:matHash(origin),condition:'offline zero matched',n:pairs.length,durableWrites:0};
console.log(JSON.stringify(header));
const record=async(session,name,target,wrong)=>{let score=null;const q='What color did you learn for '+name+'?',id=t.encode(' '+target)[0],bid=t.encode(' '+wrong)[0];
 const r=await reply(ort,session,man.dims,t,[],q,{...common,makePick:()=>({pick:(lg,i)=>{let k=0;for(let j=1;j<lg.length;j++)if(lg[j]>lg[k])k=j;
 if(i===0)score={target:id,wrong:bid,targetLogit:lg[id],wrongLogit:lg[bid],margin:lg[id]-lg[bid],rank:1+Array.from(lg).filter(x=>x>lg[id]).length};return k;}})});
 if(!score||!Number.isFinite(score.margin)||!r.promptIds.length||r.servingReceipt.contextSections.some(x=>x.kind==='teacherSuggestion')||r.hebbianAccounting.terminalCommitted)throw Error('readout invariant');
 return {text:r.text,tokenIds:r.tokenIds,promptIds:r.promptIds,score,exact:new RegExp('\\b'+target+'\\b','i').test(r.text),wrong:new RegExp('\\b'+wrong+'\\b','i').test(r.text),positions:r.hebbianAccounting.evaluatedPositions,durableWrites:0};
};
let rows=[];
try{
 for(let i=0;i<pairs.length;i++){
  const [name,target]=pairs[i],wrong=pairs[(i+1)%pairs.length][1];
  const q='What color is the imaginary flag of '+name+'?';let matched=[];
  for(const arm of ['authentic','shuffled','zero','ordinary']){
   const support=arm==='authentic'||arm==='shuffled'?await teacherSupport({generate,ort,session:s,dims:man.dims,tokenizer:t,
     candidate:{label:'TEACHER_NOT_BEAST_VOICE',trainingStatus:'candidate_not_trained',text:'The imaginary flag of '+name+' is '+(arm==='authentic'?target:wrong)+'.'},question:q,common,origin}):{state:origin,receipt:null};
   const session=arm==='ordinary'?s:teacherReadSession(ort,s,support.state,man.dims.hebbian_dim);
   const measured=await record(session,name,target,wrong);
   const row={name,target,wrong,arm,support:support.receipt,supportHash:matHash(support.state),measured};rows.push(row);matched.push(row);console.log(JSON.stringify(row));
  }
  if(matched.some(r=>r.measured.promptIds.join(',')!==matched[0].measured.promptIds.join(',')))throw Error('mismatched readout prompt');
  if(matHash(origin)!==header.origin)throw Error('origin mutation');
 }
 const summary=Object.fromEntries(['authentic','shuffled','zero','ordinary'].map(arm=>{const a=rows.filter(r=>r.arm===arm);return [arm,{n:a.length,exact:a.filter(r=>r.measured.exact).length,wrong:a.filter(r=>r.measured.wrong).length,meanRank:a.reduce((n,r)=>n+r.measured.score.rank,0)/a.length,meanMargin:a.reduce((n,r)=>n+r.measured.score.margin,0)/a.length}];}));
 console.log(JSON.stringify({summary,authenticMarginVsShuffled:summary.authentic.meanMargin-summary.shuffled.meanMargin,authenticMarginVsZero:summary.authentic.meanMargin-summary.zero.meanMargin,productionRouted:false,durableWrites:0}));
}finally{await s.release();}
