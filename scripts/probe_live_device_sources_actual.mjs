// Numeric synthetic controls through the exact local device selector,
// HER54 recurrence, cond62 builder, and the pinned native ONNX graph.
// No teacher, model training, media capture, cloud call or durable state.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {selectFreshDeviceSenses} from '../docs/zeref-device-sense.mjs';
import {createOnyxxRuntime} from '../docs/onyxx-physics-runtime.mjs';
import {assembleCondition62} from '../docs/zeref-brain/conditioning.mjs';
import {generate,formatPrompt} from '../docs/zeref-brain/core.mjs';
import {ZerefTokenizer} from '../docs/zeref-brain/tokenizer.mjs';
const dir=fileURLToPath(new URL('../docs/zeref-brain/',import.meta.url));
const ort=await import(dir+'ort/ort.wasm.min.mjs');
const man=JSON.parse(fs.readFileSync(dir+'manifest.json'));
if(man.conditioning?.dimensions!==62){
  console.log(JSON.stringify({skipped:'not a cond62 pin',pin:man.provenance.training_steps}));process.exit(0);
}
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const chunks=man.onnx.chunks.map(c=>{
  const b=fs.readFileSync(dir+c.file);
  assert.equal(b.length,c.bytes);assert.equal(digest(b),c.sha256);return b;
});
const bytes=Buffer.concat(chunks);
assert.equal(digest(bytes),man.onnx.sha256);
const tokenizerBytes=fs.readFileSync(dir+man.tokenizer.file);
assert.equal(digest(tokenizerBytes),man.tokenizer.sha256);
const tok=new ZerefTokenizer(tokenizerBytes.toString('utf8'));
ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths='file://'+dir+'ort/';
const ses=await ort.InferenceSession.create(bytes,{executionProviders:['wasm']});
const question='What do you see and hear?';
const ids=tok.encode(formatPrompt([{role:'user',content:question}]),true);
const now=10000;
const make=(brightness,hue,loudness)=>selectFreshDeviceSenses(null,
  {label:'MEASURED',loudness,pitchHz:220,updatedAt:9900},now,null,
  {label:'MEASURED',brightness,hue,motion:.2,gazeX:.1,gazeY:.1,saturation:.8,motionObserved:true,updatedAt:9900});
const sources={fixture:make(.2,120,.15),changed:make(.9,240,.8),absent:selectFreshDeviceSenses(null,null,now)};
const arms={};
try{
  for(const [key,sensed] of Object.entries(sources)){
    const rt=createOnyxxRuntime();
    const state=rt.observe({senses:sensed.summary},question).state.map(x=>Number.isFinite(x)?x:0);
    const built=assembleCondition62({her54:state,nowMs:now});
    let logits=[];
    const out=await generate(ort,ses,man.dims,ids,{conditioning:man.conditioning,
      initialCondition:built.vector62,conditionDiagnostics:true,maxNewTokens:1,
      pick:lg=>{logits=Array.from(lg);let k=0;for(let j=1;j<lg.length;j++)if(lg[j]>lg[k])k=j;return k;}});
    assert.equal(out.conditionReceipts[0]?.condition_hash,built.receipt.vector_sha256);
    assert.ok(logits.some(Number.isFinite));
    arms[key]={vector:built.vector62.slice(12,18),hash:built.receipt.vector_sha256,
      observed:sensed.receipt.observation_mask_12_18,token:out.tokenIds[0],
      nativePiece:tok.decode(out.tokenIds),logitShiftVsZeroTensor:out.conditionReceipts[0].max_logit_shift,logits};
  }
  const probs=xs=>{const mx=Math.max(...xs.filter(Number.isFinite));const p=xs.map(v=>Number.isFinite(v)?Math.exp(v-mx):0);const s=p.reduce((a,b)=>a+b,0);return p.map(v=>v/s);};
  const a=probs(arms.fixture.logits);
  const contrast=name=>a.reduce((s,v,i)=>s+Math.abs(v-probsCache[name][i]),0)/2;
  const probsCache={changed:probs(arms.changed.logits),absent:probs(arms.absent.logits)};
  assert.notEqual(arms.fixture.hash,arms.changed.hash);assert.notEqual(arms.fixture.hash,arms.absent.hash);
  const contrasts={changedTV:contrast('changed'),absentTV:contrast('absent')};
  console.log(JSON.stringify({schema:'zeref-synthetic-device-native-probe/v1',label:'SIMULATED FIXTURES',pin:man.provenance.training_steps,onnx:man.onnx.sha256,promptIds:ids,
    arms:Object.fromEntries(Object.entries(arms).map(([name,{logits,...row}])=>[name,row])),contrasts,
    caveat:'Actual graph, synthetic numeric source fixtures. Same prompt/initial fast state; no persistent writes; not physical vision, hearing, or semantic understanding.'}));
}finally{await ses.release();}
