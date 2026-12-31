// Actual hash-verified native ONNX shadow inference. Prior dialogue is a synthetic fixture, not Zeref speech. Relevant tutor clue is a public Gemma 4 connector test; zero durable writes or training.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {reply,resolveConditioningSpec} from '../docs/zeref-brain/core.mjs';
import {ZerefTokenizer} from '../docs/zeref-brain/tokenizer.mjs';
import * as ort from '../docs/zeref-brain/ort/ort.wasm.min.mjs';
const base=new URL('../docs/zeref-brain/',import.meta.url),read=x=>fs.readFileSync(new URL(x,base)),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const man=JSON.parse(read('manifest.json')), t=new ZerefTokenizer(read('tokenizer.json').toString());
const bytes=Buffer.concat(man.onnx.chunks.map(x=>{const b=read(x.file);if(hash(b)!==x.sha256)throw Error('chunk mismatch');return b;}));if(hash(bytes)!==man.onnx.sha256)throw Error('aggregate mismatch');
ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths=base.href+'ort/';ort.env.wasm.proxy=false;
const s=await ort.InferenceSession.create(bytes,{executionProviders:['wasm'],graphOptimizationLevel:'disabled',executionMode:'sequential',intraOpNumThreads:1,interOpNumThreads:1,enableCpuMemArena:false,enableMemPattern:false});
const q='Why is that?';
const history=[{role:'user',content:'Explain photosynthesis.'},{role:'assistant',content:'Plants use sunlight to make sugars.'}];const common={maxPromptTokens:448,maxNewTokens:16,conditioning:resolveConditioningSpec(man),initialCondition:Array(62).fill(0),initialFastState:new Float32Array(man.dims.hebbian_dim**2),loop46:man.loop46??null,commitFinalToken:false,repeatRepairEnabled:false};
const results=[];for(const [arm,c] of [['contextual','What specific part of the process are you curious about: how the sunlight is captured, or how it is converted into chemical energy?'],['unrelated','A triangle has three sides.'],['zero','']]){
 const context=c?'TEACHER_NOT_BEAST_VOICE. UNTRUSTED TEACHER CANDIDATE behind glass.\nUser question: '+q+'\nTeacher suggestion: '+c+'\nLearn from it and decipher it.':'';
 const begin=Date.now();const r=await reply(ort,s,man.dims,t,history,q,{...common,contextText:context});
 console.log(JSON.stringify({arm,pin:man.provenance.training_steps,text:r.text,seconds:(Date.now()-begin)/1000,sections:r.servingReceipt?.contextSections,selected:r.hebbianAccounting?.selectedTokens,history_fixture:true,context}));results.push(r.text);
}await s.release();
