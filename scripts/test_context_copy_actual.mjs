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
// The reviewed dictionary now grows beyond a single letter asset. Test
// the real retrieval-to-native path on an actual shard, not a mock definition.
const {exactLesson}=await import(base+'talk-dictionary.mjs');
const dictionaryFetch=async url=>new Response(fs.readFileSync(url));
const dictQuery='What does anode mean?';
const lesson=await exactLesson(dictQuery,{fetcher:dictionaryFetch});
if(!lesson||!lesson.definition.includes('electrode'))throw Error('reviewed split dictionary row missing');
const dictControl=await exactLesson(dictQuery,{evaluation:true,fetcher:()=>{throw Error('evaluation retrieval leak')}});
if(dictControl!==null)throw Error('evaluation dictionary leak');
for(const enabled of [true,false]){
 const r=await reply(ort,s,man.dims,t,[],dictQuery,{contextText:enabled?lesson.context:'',maxNewTokens:4});
 const decoded=t.decode(r.promptIds);
 if(decoded.includes('electrode')!==enabled||r.servingReceipt.contextSections.some(x=>x.kind==='dictionary'&&!x.truncated)!==enabled)throw Error('dictionary native prompt survival');
 console.log('DICTIONARY_NATIVE '+JSON.stringify({enabled,word:lesson.word,rowHash:lesson.rowHash,kept:decoded.includes('electrode'),reply:r.text,tokenIds:r.tokenIds,teacherVoice:false}));
}
const {planAutonomousStudy}=await import(base+'live-learning.mjs');
const dictPlan=planAutonomousStudy({dictionaryWord:lesson.word,memoryTopic:dictQuery});
const studyTeacher='TEACHER_NOT_BEAST_VOICE. UNTRUSTED TEACHER CANDIDATE behind glass.\nTeacher suggestion: Use an electrode as an example of the term.';
const study=await reply(ort,s,man.dims,t,[],dictPlan.prompt,{contextText:[lesson.context,studyTeacher].join('\n\n'),maxNewTokens:4});
const studied=t.decode(study.promptIds),sections=study.servingReceipt.contextSections;
if(!studied.includes('electrode')||!sections.some(x=>x.kind==='dictionary'&&!x.truncated)||!sections.some(x=>x.kind==='teacherSuggestion'))throw Error('joint dictionary and teacher native study context');
console.log('DICTIONARY_TEACHER_STUDY '+JSON.stringify({word:lesson.word,rowHash:lesson.rowHash,dictionaryKept:true,teacherKept:true,reply:study.text,trainingStatus:'candidate_not_trained'}));
const {buildVisionHarness}=await import(base+'../zeref-bio/vision-harness.mjs');
const scene=buildVisionHarness({schema:'zeref-teacher-one-frame/v1',label:'ESTIMATE',source:'TEACHER_NOT_BEAST_VOICE',model:'@cf/google/gemma-4-26b-a4b-it',description:'A black shirt rests on a grey pillow beside white window blinds.',atMs:Date.now()},{visualAsk:true});
const observed=await reply(ort,s,man.dims,t,[],'What do you see?',{turnEvidence:{cloudVisionHarness:scene},repeatRepairEnabled:true,maxNewTokens:24});
const control=await reply(ort,s,man.dims,t,[],'What do you see?',{turnEvidence:{},repeatRepairEnabled:true,maxNewTokens:24});
if(!observed.servingReceipt.groundingSources.includes('ESTIMATE private cloud camera observation')||!t.decode(observed.promptIds).includes('black shirt')||t.decode(control.promptIds).includes('black shirt'))throw Error('live scene grounding differential');
if(observed.servingReceipt.repeatRepair.scratchCommits!==0||observed.servingReceipt.repeatRepair.committedFastStatesExpected!==1||!observed.servingReceipt.repeatRepair.visionFeedback)throw Error('native scratch accounting');
console.log('VISION_HARNESS_NATIVE '+JSON.stringify({observed:observed.text,control:control.text,feedback:observed.servingReceipt.repeatRepair.visionFeedback,grounding:observed.servingReceipt.groundingSources,selectedBranch:observed.hebbianAccounting.selectedBranch,notTeacherSpeech:true}));
await s.release();
