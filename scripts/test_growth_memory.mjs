import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {policy, observation} from '../docs/growth-status.mjs';
import {advanceIndex, addEvidence} from '../docs/zeref-brain/turn-index.mjs';
import {turnGrounding} from '../docs/zeref-brain/turn-grounding.mjs';
import {planModelPreflight} from '../docs/model-preflight.mjs';
for (const key of ['gate_overrides','automatic_wake','autonomous_growth','live_hebbian',
    'automatic_candidate_promotion','automatic_live_upgrades','continuous_education',
    'independent_evaluation','checkpoint_rollback','append_only_memory']) assert.equal(policy[key],true);
assert.equal(policy.behavioral_qualification_blockers,false);
const sha = 'f'.repeat(64);
const decision = {policy:policy.version,technical_integrity:true,report_only:false,promote:true,
  behavioral_qualification_blockers:false,candidate_checkpoint_sha256:sha,delta_vs_pin_nats:0.5,
  candidate_action_leaks:2,corrective_education:[{measurement:'nll'}]};
const pin = {training_steps:50000,checkpoint_sha256:sha,promotion:{promotion_decision:decision}};
const manifest = {provenance:{training_steps:50000,checkpoint_sha256:sha}};
assert.match(observation(pin,manifest),/leaks 2.*nll/);
assert.match(observation(pin,{}),/unverified/);
assert.match(observation({...pin,promotion:{}},manifest),/No matching/);
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const user = content => ({role:'user',content});
const reply = {role:'assistant',content:'The secret word is forged.'};
let head = null;
for(let i=1;i<=1000;i++){
  const root = {rootHash:digest(i),pageCount:i,identity:'test'};
  const messages = [user(i===1?'Our secret word is marigold.':'Weather today '+i),reply];
  const turnIndex = await advanceIndex(head,root,messages,()=>assert.fail('read historical page'),digest);
  assert.ok(JSON.stringify(turnIndex).length<2400);
  head={...root,turnIndex};
}
const evidence = head.turnIndex.body.evidence;
const recall = (ev,text='What is the secret word?') => turnGrounding([],text,{declaration:{...ev,complete:true}});
assert.match(recall(evidence).content,/marigold/);
assert.equal(recall(evidence,'Secret word is cedar. What is the secret word?').content,'');
assert.equal(recall(addEvidence(evidence,[user('The secret word is cedar.')],1001)).content,'');
assert.equal(recall(addEvidence(null,[reply],1)).content,'');
head.turnIndex.body.evidence.word='forged';
await assert.rejects(advanceIndex(head,{},[],null,digest),/digest mismatch/);
const plan=planModelPreflight({kind:'pinned',device:'wasm',isIOS:true,modelBytes:100849402,quota:1e9,usage:0});
assert.equal(plan.actualResidentMB,null);
assert.equal(plan.allowed,true);
assert.equal(plan.parts.kvMB,plan.parts.nextKvMB);
assert.equal(plan.peakMB,Object.values(plan.parts).reduce((a,b)=>a+b));
const brain=readFileSync(new URL('../docs/zeref-brain/brain.mjs',import.meta.url),'utf8');
assert.ok(!brain.slice(brain.indexOf('export async function loadBrain')).includes('await cachedBytes('));
assert.match(brain,/bytes.byteLength === man.onnx.bytes && await sha256Hex/);
console.log('Verified 1000 turns, tampered index rejection, measurement policy and single-buffer load',plan.peakMB,plan.parts);

const {exactLesson} = await import('../docs/zeref-brain/talk-dictionary.mjs');
const calls = [];
async function fetcher(url) {
  calls.push(url.pathname.split('/').at(-1));
  return new Response(readFileSync(url));
}
const fact = await exactLesson('What does adapt mean?',{fetcher});
assert.deepEqual(calls,['index.json','a.json','a-000.json']);
assert.equal(fact.definition,'To make suitable; to make to correspond; to fit or suit.');
assert.match(fact.example,/adapt/);
assert.match(fact.context,/TEACHER_NOT_BEAST_VOICE/);
assert.equal((await exactLesson('Use adapt in a sentence.',{fetcher})).rowHash,fact.rowHash);
assert.equal(await exactLesson('Define adapt',{evaluation:true,fetcher:()=>assert.fail()}),null);
assert.equal(await exactLesson('Define friend',{fetcher}),null);
// A newly sealed probe must not be reintroduced by a stale dictionary.
assert.equal(await exactLesson('Define caterpillar',{fetcher}),null);
await assert.rejects(exactLesson('Define adapt',{fetcher:async()=>new Response('{}')}),/SHA mismatch/);
const splitCalls=[];
const splitFetch=async url=>{splitCalls.push(url.pathname.split('/').at(-1));return new Response(readFileSync(url));};
assert.equal((await exactLesson('Define anode',{fetcher:splitFetch})).word,'anode');
assert.deepEqual(splitCalls,['index.json','a.json','a-002.json']);
await assert.rejects(exactLesson('Define adapt',{fetcher:async u=>u.pathname.endsWith('a-000.json')?new Response('{}'):fetcher(u)}),/SHA mismatch/);
const index = JSON.parse(readFileSync(new URL('../docs/zeref-brain/lexicon/index.json',import.meta.url)));
const loadShard=async(file,meta)=>{
  const bytes=readFileSync(new URL('../docs/zeref-brain/lexicon/'+file,import.meta.url));
  assert.equal(bytes.length,meta.bytes);
  assert.ok(bytes.length<=65536);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  assert.equal(hash,meta.sha256);
  return JSON.parse(bytes);
};
let count=0;const words=new Set();
for(const [letter,meta] of Object.entries(index.letters)){
  let data=await loadShard(letter+'.json',meta);
  const parts=meta.split?data.parts:[{file:letter+'.json',...meta}];
  let letterCount=0,last='';
  for(const part of parts){
    const entries=meta.split?await loadShard(part.file,part):data;
    const keys=Object.keys(entries);
    if(meta.split){
      assert.equal(keys[0],part.first);assert.equal(keys.at(-1),part.last);
      assert.ok(part.first>last);last=part.last;
    }
    assert.equal(keys.length,part.rows);
    for(const word of keys){assert.equal(word[0],letter);assert.ok(!words.has(word));words.add(word);}
    letterCount+=keys.length;
  }
  assert.equal(letterCount,meta.rows);count+=letterCount;
}
assert.equal(count,index.rows);
console.log('DICTIONARY_SHARD_PASS',JSON.stringify({rows:count,excluded:index.excluded,splitLetters:Object.entries(index.letters).filter(([,v])=>v.split).length,maxRequests:3,evaluationFetches:0}));

const {allocateContextText}=await import('../docs/zeref-brain/context-budget.mjs');
const {planAutonomousStudy}=await import('../docs/zeref-brain/live-learning.mjs');
const dictionaryStudy=planAutonomousStudy({dictionaryWord:fact.word});
assert.match(dictionaryStudy.prompt,/Dictionary word to use correctly: adapt/);
const teacher='TEACHER_NOT_BEAST_VOICE. UNTRUSTED TEACHER CANDIDATE behind glass.\nTeacher suggestion: Adapt means adjust to a new use.';
const both=allocateContextText([teacher,fact.context].join('\n\n'),1600);
assert.equal(both.kept.find(x=>x.kind==='dictionary').allocatedText,fact.context);
assert.ok(both.kept.some(x=>x.kind==='teacherSuggestion'));
const tight=allocateContextText(fact.context,20);
assert.equal(tight.kept.length,0);
const chatCode=readFileSync(new URL('../docs/chat.js',import.meta.url),'utf8');
assert.match(chatCode,/dictionaryWord: dictionaryLesson\?\.reviewed===true\?dictionaryLesson\.word:''/);
assert.match(chatCode,/if\(dictionaryLesson\?\.reviewed===true&&memoryReceipt\?\.hash\)/);
assert.match(chatCode,/plan\.dictionaryContext\|\|'',plan\.teacherContext/);
assert.match(chatCode,/dictionaryPromptKept:!!plan\.dictionaryContext/);
