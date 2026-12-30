import fs from 'node:fs';import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const dir=fileURLToPath(new URL('../docs/zeref-brain/',import.meta.url));
const {generate,formatPrompt}=await import(dir+'core.mjs'),{ZerefTokenizer}=await import(dir+'tokenizer.mjs'),ort=await import(dir+'ort/ort.wasm.min.mjs');
const {projectObservation,createOnyxxRuntime}=await import('../docs/onyxx-physics-runtime.mjs');
const m=JSON.parse(fs.readFileSync(dir+'manifest.json')),meta=JSON.parse(fs.readFileSync(process.argv[2]));const bytes=Buffer.concat(m.onnx.chunks.map(c=>fs.readFileSync(dir+c.file)));
if(crypto.createHash('sha256').update(bytes).digest('hex')!==m.onnx.sha256)throw Error('ONNX hash mismatch');
const hash=v=>crypto.createHash('sha256').update(Buffer.from(Float32Array.from(v).buffer)).digest('hex');
const diff=(a,b)=>Math.sqrt(a.reduce((s,x,i)=>s+(x-b[i])**2,0));
const tv=(a,b)=>{const probs=x=>{let mx=Math.max(...x.filter(Number.isFinite));let p=x.map(v=>Number.isFinite(v)?Math.exp(v-mx):0);const sum=p.reduce((a,b)=>a+b,0);return p.map(z=>z/sum)};const p=probs(a),q=probs(b);return p.reduce((s,x,i)=>s+Math.abs(x-q[i]),0)/2};
ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths='file://'+dir+'ort/';
const ses=await ort.InferenceSession.create(bytes,{executionProviders:['wasm'],graphOptimizationLevel:'disabled'}),tok=new ZerefTokenizer(fs.readFileSync(dir+'tokenizer.json','utf8'));
const fixtures=[{brightness:.1,motion:.02,loudness:.15},{brightness:.9,motion:.8,loudness:.75},{brightness:.4,motion:.32,loudness:.3},{brightness:.76,motion:.21,loudness:.85}];
const rows=[];
for(let i=0;i<fixtures.length;i++){
 const f=fixtures[i],s=fixtures[(i+1)%fixtures.length];
 const ids=tok.encode(formatPrompt([{role:'user',content:'Describe the current light and sound using the measured numbers.'}]),true);
 const arms={};
 for(const name of ['legacy','unit-correct','unit-shuffled','zero-observation']){
  const x=name==='unit-shuffled'?s:f;
  // Equivalent scale correction only at the source, not a new slot.
  const label=name==='legacy'?undefined:'MEASURED';
  const senses=name==='zero-observation'?{}:{sight:{label,brightness:x.brightness,motion:x.motion,hue:100,gazeX:0,gazeY:0},sound:{label,loudness:x.loudness,pitchHz:0}};
  const source=projectObservation({senses},'');const state=Array(54).fill(null);for(let j=12;j<18;j++)state[j]=meta.cond62.vector62[j];
  const runtime=createOnyxxRuntime({initialState:state});const next=runtime.observe({senses},'').state;
  const condition=meta.cond62.vector62.slice();for(let j=12;j<18;j++)condition[j]=next[j]??0;
  let logits=[];
  const out=await generate(ort,ses,m.dims,ids,{maxNewTokens:1,initialCondition:condition,conditionSparkSignal:{applied:true,status:'fresh'},conditionStepSignal:{applied:true,status:'fresh',mask8:meta.cond62.present_mask.slice(54)},pick:(lg)=>{logits=Array.from(lg);let k=0;for(let j=1;j<lg.length;j++)if(lg[j]>lg[k])k=j;return k}});
  arms[name]={condition:condition.slice(12,18),conditionHash:hash(condition),source:source.slice(12,18),fastHash:hash(out.fastState),fastNorm:Math.hypot(...out.fastState),fast:Array.from(out.fastState),logits,token:out.tokenIds[0]};
 }
 const contrasts={};for(const a of ['legacy','unit-shuffled','zero-observation'])contrasts[a]={tv:tv(arms['unit-correct'].logits,arms[a].logits),fastDelta:diff(arms['unit-correct'].fast,arms[a].fast)};
 const row={fixture:f,contrasts,arms:Object.fromEntries(Object.entries(arms).map(([a,v])=>[a,Object.fromEntries(Object.entries(v).filter(([k])=>!['fast','logits'].includes(k)))]))};rows.push(row);console.log(JSON.stringify(row));fs.writeFileSync(process.argv[3]||'sense-scale-receipts.json',JSON.stringify({pin:m.provenance.training_steps,checkpoint:m.provenance.checkpoint_sha256,source:'numeric synthetic fixtures only, actual public cycle2251 anchor, identical prompt token IDs and zero initial fast state; no training or persistence',rows},null,2));
}
await ses.release();
