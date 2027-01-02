import fs from 'node:fs';import crypto from 'node:crypto';
const root=new URL('../docs/zeref-brain/',import.meta.url).href;
const {reply,resolveConditioningSpec}=await import(root+'core.mjs');
const {ZerefTokenizer}=await import(root+'tokenizer.mjs');
const ort=await import(root+'ort/ort.wasm.min.mjs');
const read=n=>fs.readFileSync(new URL(n,root));
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const m=JSON.parse(read('manifest.json'));const tok=new ZerefTokenizer(read('tokenizer.json').toString());
const bytes=Buffer.concat(m.onnx.chunks.map(x=>{const b=read(x.file);if(hash(b)!==x.sha256)throw Error('hash mismatch');return b;}));
if(hash(bytes)!==m.onnx.sha256)throw Error('aggregate mismatch');
ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths=root+'ort/';ort.env.wasm.proxy=false;
const s=await ort.InferenceSession.create(bytes,{executionProviders:['wasm'],graphOptimizationLevel:'disabled',executionMode:'sequential',intraOpNumThreads:1,interOpNumThreads:1});
try{
 const q='What is a tree?',context='TEACHER_NOT_BEAST_VOICE. UNTRUSTED TEACHER CANDIDATE behind glass.\nTeacher suggestion: A tree is a woody plant with a trunk.\n\n[TEACHER_NOT_BEAST_VOICE | local cooperative peer] Candidate answer: Trees grow roots.';
 const r=await reply(ort,s,m.dims,tok,[],q,{maxPromptTokens:448,maxNewTokens:16,conditioning:resolveConditioningSpec(m),initialCondition:Array(62).fill(0),initialFastState:new Float32Array(m.dims.hebbian_dim**2),contextText:context,commitFinalToken:false,loop46:m.loop46??null});
 const sections=r.servingReceipt.contextSections;
 if(!sections.some(x=>x.kind==='teacherPeer'&&!x.truncated)||!sections.some(x=>x.kind==='teacherSuggestion'))throw Error(JSON.stringify(sections));
 console.log(JSON.stringify({schema:'cst-cooperative-native-graph-fixture/v1',pin:m.provenance.training_steps,checkpoint:m.provenance.checkpoint_sha256,raw:r.text,contextSections:sections,nativeScratch:true,durableWrites:0,providerRequests:0,semanticAccuracy:null}));
}finally{await s.release();}
