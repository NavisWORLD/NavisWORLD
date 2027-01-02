// Actual pinned graph; synthetic original-loop exchanges, no teacher or writes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {recordedTransition,genesis} from '../docs/zeref-brain/lived-exchange.mjs';
import {livedCarryShadow} from '../docs/zeref-brain/lived-carry-shadow.mjs';
import {createOnyxxRuntime} from '../docs/onyxx-physics-runtime.mjs';
import {assembleCondition62} from '../docs/zeref-brain/conditioning.mjs';
import {generate,formatPrompt} from '../docs/zeref-brain/core.mjs';
import {ZerefTokenizer} from '../docs/zeref-brain/tokenizer.mjs';
const dir=fileURLToPath(new URL('../docs/zeref-brain/',import.meta.url));
const man=JSON.parse(fs.readFileSync(dir+'manifest.json'));
if(man.conditioning?.dimensions!==62){console.log('LIVED_CARRY_NATIVE_SHADOW_SKIP '+JSON.stringify({pin:man.provenance.training_steps,reason:'not cond62'}));process.exit(0);}
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const bytes=Buffer.concat(man.onnx.chunks.map(c=>{const b=fs.readFileSync(dir+c.file);assert.equal(b.length,c.bytes);assert.equal(digest(b),c.sha256);return b;}));
assert.equal(digest(bytes),man.onnx.sha256);
const tokenizer=fs.readFileSync(dir+man.tokenizer.file);assert.equal(digest(tokenizer),man.tokenizer.sha256);
const tok=new ZerefTokenizer(tokenizer.toString('utf8'));
const ort=await import(dir+'ort/ort.wasm.min.mjs');ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths='file://'+dir+'ort/';
const ses=await ort.InferenceSession.create(bytes,{executionProviders:['wasm']});
const question='What do you remember?';const ids=tok.encode(formatPrompt([{role:'user',content:question}]),true);
const texts=['A stone is a solid object.','What is a flower?','A flower. Rawr.','Tell me about a tree.','A tree.','Hello Zeref.'];
const baseBias=.125;
const probs=xs=>{const m=Math.max(...xs.filter(Number.isFinite));const p=xs.map(v=>Number.isFinite(v)?Math.exp(v-m):0),s=p.reduce((a,b)=>a+b,0);return p.map(v=>v/s);};
let snap=genesis();const rows=[];
async function arm(bias){
 const rt=createOnyxxRuntime();for(let i=0;i<4;i++)rt.observe({messageBias:(i-1.5)/4},texts[i]);
 const state=rt.observe({messageBias:bias},question).state.map(v=>Number.isFinite(v)?v:0);
 const built=assembleCondition62({her54:state,nowMs:10000});let logits=[];
 const out=await generate(ort,ses,man.dims,ids,{conditioning:man.conditioning,initialCondition:built.vector62,commitFinalToken:false,maxNewTokens:1,pick:lg=>{logits=Array.from(lg);let k=0;for(let j=1;j<lg.length;j++)if(lg[j]>lg[k])k=j;return k;}});
 assert.equal(out.conditionReceipts[0]?.condition_hash,built.receipt.vector_sha256);assert.ok(logits.some(Number.isFinite));assert.ok(logits.every(v=>Number.isFinite(v)||v===-Infinity));
 return {hash:built.receipt.vector_sha256,vector:Array.from(built.vector62),logits,token:out.tokenIds[0],piece:tok.decode(out.tokenIds)};
}
try{
 for(const step of [0,8,64,512]){
  while(snap.step<step){const r=await recordedTransition(snap.state12,snap.weights,texts[snap.step%texts.length],.05,snap.step+1);snap={step:snap.step+1,state12:r.state12,weights:r.weights};}
  const before=JSON.stringify(snap);const shadow=await livedCarryShadow({snapshot:snap,text:question,messageBias:baseBias});assert.equal(JSON.stringify(snap),before);
  assert.equal(shadow.productionRouted,false);assert.equal(shadow.committed,false);assert.ok(Math.abs(shadow.appliedBias)<=.0500000001);
  const a=await arm(shadow.baseBias),b=await arm(shadow.candidateBias);
  const changed=a.vector.flatMap((v,i)=>v===b.vector[i]?[]:[i]);assert.ok(changed.every(i=>i===11));
  assert.ok(a.logits.every((v,i)=>Number.isFinite(v)===Number.isFinite(b.logits[i])));const maxLogitShift=Math.max(...a.logits.map((v,i)=>Number.isFinite(v)?Math.abs(v-b.logits[i]):0));const pa=probs(a.logits),pb=probs(b.logits);const totalVariation=pa.reduce((s,v,i)=>s+Math.abs(v-pb[i]),0)/2;
  if(step===0){assert.equal(shadow.deltaL2,0);assert.equal(a.hash,b.hash);assert.equal(maxLogitShift,0);}
  if(a.hash===b.hash)assert.equal(maxLogitShift,0);
  rows.push({step,shadow,changedSlots:changed,baseHash:a.hash,candidateHash:b.hash,maxLogitShift,totalVariation,baseToken:a.token,candidateToken:b.token,basePiece:a.piece,candidatePiece:b.piece});
 }
 console.log('LIVED_CARRY_NATIVE_SHADOW '+JSON.stringify({schema:'zeref-lived-carry-native-shadow/v1',pin:man.provenance.training_steps,onnx:man.onnx.sha256,promptIds:ids,rows,syntheticExchange:true,teacher:false,durableWrites:0,productionRouted:false,caveat:'Native numerical contrast only; no independent recall or semantic improvement claim.'}));
}finally{await ses.release();}
