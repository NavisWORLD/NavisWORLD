import * as ort from 'onnxruntime-web';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { ZerefTokenizer } from '../docs/zeref-brain/tokenizer.mjs';
import { verifyLoop46 } from '../docs/zeref-brain/loop46.mjs';
import { reply } from '../docs/zeref-brain/core.mjs';
const dir='docs/zeref-brain/';
const man=JSON.parse(fs.readFileSync(dir+'manifest.json'));
const ref=JSON.parse(fs.readFileSync(dir+'parity-reference.json'));
const hash=(x)=>crypto.createHash('sha256').update(x).digest('hex');
const assert=(p,m)=>{if(!p)throw Error(m)};
assert(man.provenance.training_steps===60464 && man.provenance.checkpoint_sha256==='e7350f7288c0031cadbba1b56e5e461fdc787c2405789a7b32710a864cfdf069','pin');
assert(ref.checkpoint_sha256===man.provenance.checkpoint_sha256,'reference');
const data=Buffer.concat(man.onnx.chunks.map(c=>{const b=fs.readFileSync(dir+c.file);assert(b.length===c.bytes&&hash(b)===c.sha256,c.file);return b}));
assert(data.length===man.onnx.bytes&&hash(data)===man.onnx.sha256,'graph');
const tokJson=fs.readFileSync(dir+man.tokenizer.file);assert(hash(tokJson)===man.tokenizer.sha256,'tokenizer');
const tok=new ZerefTokenizer(tokJson.toString());ort.env.wasm.numThreads=man.browser_session_options.numThreads;
const session=await ort.InferenceSession.create(data,{executionProviders:['wasm'],graphOptimizationLevel:man.browser_session_options.graphOptimizationLevel});
const loop46=verifyLoop46(man,session.outputNames);
let rows=[];
for(const g of ref.greedy){
 const start=performance.now();
 const r=await reply(ort,session,man.dims,tok,g.history,g.text,{loop46});
 rows.push({text:g.text,history:g.history,original_messages:g.messages,original_ids:g.prompt_ids,serving_messages:r.messages,serving_ids:r.promptIds,original_count:g.prompt_ids.length,serving_count:r.promptIds.length,same:JSON.stringify(g.messages)===JSON.stringify(r.messages),fold:r.servingReceipt?.foldedContinuity,historyKept:r.servingReceipt?.historyKept,userShortened:r.servingReceipt?.userShortened,wasm_ids:r.tokenIds,wasm_reply:r.text,seconds:(performance.now()-start)/1000});
 console.log(rows.at(-1).text.slice(0,45),rows.at(-1).serving_count,JSON.stringify(r.text),JSON.stringify(r.tokenIds));
}
await session.release();
fs.writeFileSync('wasm-rows.json',JSON.stringify({schema:'zeref-current-folded-serving-parity-v1',checkpoint:man.provenance.checkpoint_sha256,graph_sha256:man.onnx.sha256,ort:ort.env.versions,setting:'WASM disabled graph optimization, one thread, local Node harness, not physical phone',count:rows.length,rows},null,1)+'\n');
