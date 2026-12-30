import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {verifySkillCatalog,routeSkillCatalog,skillReceipt} from '../docs/zeref-brain/local-skills.mjs';
import {assembleServingMessages} from '../docs/zeref-brain/core.mjs';
import {ZerefTokenizer} from '../docs/zeref-brain/tokenizer.mjs';
const raw=fs.readFileSync(new URL('../docs/zeref-brain/local-skill-catalog.json',import.meta.url),'utf8');
const c=await verifySkillCatalog(raw);
const table=[
 ['Can you describe the camera light?','sense'],['Please calculate the sum','calculate'],
 ['What did I tell you earlier about books?','remember'],['Define the word tundra','define'],
 ['Compare the difference between the two materials','compare'],['Explain how the pump works','explain'],
 ['Summarize this article','summarize'],['Clarify what my question meant','clarify']
];
for(const [q,id] of table){
 const r=await routeSkillCatalog(c,q);
 assert.equal(r.skill,id);assert.equal(r.status,'selected');assert.equal(r.signature_verified,true);
 assert.equal(r.guidance_sha256,createHash('sha256').update(r.guidance).digest('hex'));
 assert.equal(r.external_calls,0);assert.equal(r.new_hebbian_writes,0);assert.equal(r.training_admission,'none');
}
for(const [q,status] of [['Hello Zeref','heldout_screened'],['camera','no_match'],['What is two plus two?','heldout_screened'],['My secret word is hazel','private_or_unsupported_query'],['test@example.com','private_or_unsupported_query'],['Describe camera at 1234567890','private_or_unsupported_query'],['PLANETARY sample compare between two','private_or_unsupported_query']]){
 const r=await routeSkillCatalog(c,q);assert.equal(r.status,status);assert.ok(!r.guidance);
}
assert.equal((await routeSkillCatalog(c,'Can you describe the camera light?',{evaluation:true})).status,'evaluation_disabled');
const forged=JSON.parse(raw);forged.payload=forged.payload.replace('Use the fresh signal','Use the forged signal');forged.sha256=createHash('sha256').update(forged.payload).digest('hex');await assert.rejects(()=>verifySkillCatalog(JSON.stringify(forged)));
const tk=new ZerefTokenizer(JSON.parse(fs.readFileSync(new URL('../docs/zeref-brain/tokenizer.json',import.meta.url),'utf8')));
const query=table[0][0],r=await routeSkillCatalog(c,query),config={text:query,history:[{role:'user',content:'Hello'},{role:'assistant',content:'Rawr.'}],contextText:'HER54 state DERIVED: brightness 0.2',countTokens:s=>tk.encode(s,true).length,maxPromptTokens:448,skillContext:r.guidance};
const native=assembleServingMessages(config);assert.equal(native.messages.at(-1).content,query);assert.equal(native.messages.at(-2).content,r.guidance);assert.ok(native.promptTokens<=448);
assert.equal(skillReceipt(r,true).status,'attached');assert.equal(skillReceipt(r,false).status,'budget_dropped');assert.ok(!('guidance' in skillReceipt(r,true)));
const small=assembleServingMessages({...config,maxPromptTokens:40});assert.ok(!small.messages.some(m=>m.content===r.guidance));
console.log('Local signed CST procedure: 8/8 positive routes, 7/7 controls deny attachment, 1/1 signature tamper rejected; native tokenizer prompt',native.promptTokens,'/448; tiny budget drops procedure; no external calls, writes or answers.');
