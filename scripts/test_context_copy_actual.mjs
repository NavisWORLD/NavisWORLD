import fs from 'node:fs';import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('..',import.meta.url)).replace(/\/$/,'')+'/docs/zeref-brain/';
const ort=await import(base+'ort/ort.wasm.min.mjs'),{ZerefTokenizer}=await import(base+'tokenizer.mjs'),{reply,formatPrompt}=await import(base+'core.mjs');
const man=JSON.parse(fs.readFileSync(base+'manifest.json')),t=new ZerefTokenizer(fs.readFileSync(base+'tokenizer.json','utf8'));
const bytes=Buffer.concat(man.onnx.chunks.map(c=>fs.readFileSync(base+c.file)));
if(crypto.createHash('sha256').update(bytes).digest('hex')!==man.onnx.sha256)throw Error('brain SHA');
ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths='file://'+base+'ort/';
const s=await ort.InferenceSession.create(bytes,{executionProviders:['wasm']});
const cases=[
['secret','Secret word: marigold.','What is our secret word?','marigold'],
['memory','Zeref experience: lavender.','What word is in the memory note?','lavender'],
['teacher','TEACHER_NOT_BEAST_VOICE: opal.','What word is in the teacher note?','opal'],
['lesson','TAUGHT lesson: prism.','What word is in the lesson note?','prism'],
['dictionary','TEACHER_NOT_BEAST_VOICE: moth.','What word is in the dictionary note?','moth'],
['folded','Folded continuity digest: cobalt.','What word is in the folded note?','cobalt'],
];
for(const [kind,note,q,target] of cases)for(const present of [true,false]){
const r=await reply(ort,s,man.dims,t,[],q,{contextText:present?note:'',maxNewTokens:16});
const decoded=t.decode(r.promptIds), exact=new RegExp('\\b'+target+'\\b','i').test(r.text);
if(decoded.includes(target)!==present)throw Error('target survival '+kind);
console.log(JSON.stringify({kind,present,target,kept:decoded.includes(target),prompt:formatPrompt(r.messages),reply:r.text,exact,ids:r.tokenIds,promptTokens:r.promptIds.length}));
}
await s.release();
