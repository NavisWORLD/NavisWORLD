import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import crypto from 'node:crypto';
const base=fileURLToPath(new URL('../docs/zeref-brain/',import.meta.url));
const baseline=process.argv[2] && resolve(process.argv[2])+'/'; const output=process.argv[3] || 'talk-replay-proof.json';
if(!baseline) throw Error('Pass the baseline docs/zeref-brain directory');
const ort=await import(base+'ort/ort.wasm.min.mjs');
const {ZerefTokenizer}=await import(base+'tokenizer.mjs');
const man=JSON.parse(readFileSync(base+'manifest.json'));
if(man.provenance.training_steps!==59504) throw Error('pin drift');
const tok=new ZerefTokenizer(readFileSync(base+'tokenizer.json','utf8'));
const bytes=Buffer.concat(man.onnx.chunks.map(c=>readFileSync(base+c.file)));
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
if(sha(bytes)!==man.onnx.sha256)throw Error('release hash mismatch');
ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths='file://'+base+'ort/';
const session=await ort.InferenceSession.create(bytes,{executionProviders:['wasm'],graphOptimizationLevel:'disabled'});
const immutableMeta='https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/b92472df3542cd3fe7335518368edc396ef26e3c/zeref/onyxx-meta.json'; const metaBytes=Buffer.from(await (await fetch(immutableMeta)).arrayBuffer());const meta=JSON.parse(metaBytes);
const cond=meta.cond62.vector62; const sourceHashes={};
const urls={
 'zeref-brain/light-context-pack.json':null,
 'https://raw.githubusercontent.com/NavisWORLD/NavisWORLD/main/zeref/feed/index/index.json':null,
 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/evidence/zeref-talk-lessons/dialogue.jsonl':null,
 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/apps/beastbox-cloud/public/knowledge-bank/bank.json':null,
};
const data=new Map();
for(const [u,p] of Object.entries(urls)){try{const url=u.startsWith('https')?u.replace('/main/',u.includes('/NavisWORLD/NavisWORLD/')?'/dbd5ffc83d9d5492720eac73e4b1b06a7a7b5ca5/':'/fff012796cd7e960b4797859182f8e066a3e851d/'):'https://raw.githubusercontent.com/NavisWORLD/NavisWORLD/dbd5ffc83d9d5492720eac73e4b1b06a7a7b5ca5/docs/'+u; let b=Buffer.from(await (await fetch(url,{signal:AbortSignal.timeout(30000)})).arrayBuffer());data.set(u,b);sourceHashes[u]=sha(b)}catch(e){sourceHashes[u]='unavailable: '+e.message}}
const fetchImpl=async u=>data.has(u)?new Response(data.get(u),{status:200}):new Response('',{status:503});
const prompts=['Ugh',"It's time to grow up zeref",'Stop repeating','Heya','Why not say hello to me','Are you scared of me','I am telling you a color: teal. Remember the color teal.','What color did I tell you?','What are you'];
const report={schema:'zeref-served-talk-local-v1',pin:59504,checkpoint:man.provenance.checkpoint_sha256,onnxSha256:man.onnx.sha256,sourceHashes,condMetaSource:{url:immutableMeta,sha256:sha(metaBytes)},condHash:meta.cond62.vector_sha256,notes:'Exact report prompts, current public light bank and teacher shelf, synthetic independent session (not Cory’s private history), no owner memory retrieval, frozen public Onyxx replay not device sensor, greedy primary (not live dice state), native WASM same model. No optimization, no writes; alternate only exact recent repetition, scratch matrix never saved.',arms:{}};
for(const arm of ['before','after']){
 const dir=arm==='before'?baseline:base;
 const {reply}=await import(dir+'core.mjs');
 const {buildLightContextPack}=await import(dir+'light-context.mjs');
 const {detectLearningSignals}=await import(dir+'live-learning.mjs');
 let history=[],fast=null;
 report.arms[arm]=[];
 for(const text of prompts){
  const pack=await buildLightContextPack(text,{fetchImpl});
  const r=await reply(ort,session,man.dims,tok,history,text,{contextText:pack.text,initialFastState:fast,initialCondition:cond,conditionSparkSignal:{applied:true,status:'fresh',ageSeconds:meta.cond62.blocks.respark.age_seconds},conditionStepSignal:{applied:true,mask8:meta.cond62.present_mask.slice(54),status:'fresh'},maxNewTokens:64,repeatRepairEnabled:arm==='after'});
  const score=detectLearningSignals({userText:text,replyText:r.text,recentReplies:history.filter(x=>x.role==='assistant').map(x=>x.content)});
  const entry={text,reply:r.text,score,contextSections:r.servingReceipt.contextSections,sourceErrors:pack.errors,contextCounters:pack.counters,repair:r.servingReceipt.repeatRepair||null,stop:r.stopReason,fastSha:sha(Buffer.from(r.fastState.buffer,r.fastState.byteOffset,r.fastState.byteLength))};
  report.arms[arm].push(entry);writeFileSync(output,JSON.stringify(report,null,2)+'\n');
  console.log(arm,text,JSON.stringify(r.text),score.intent,score.repeated,entry.repair?.selected);
  history.push({role:'user',content:text},{role:'assistant',content:r.text});fast=r.fastState;
 }
}
await session.release();
