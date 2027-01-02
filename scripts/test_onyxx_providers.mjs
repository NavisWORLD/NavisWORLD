// Contract tests: modular providers, key privacy, folded context.
import assert from 'node:assert';
import {
  PROVIDERS, defaultProviderSettings, loadProviderSettings,
  saveProviderSettings, loadProviderKey, saveProviderKey, clearProviderKeys,
  validateEndpoint, foldContext, generateRequest, listModelsRequest,
  parseModelList, parseStreamChunk, generate, redactKey, describeProviderFailure, providerLessonCandidate,
  loadProviderProfile, exactCatalogSelection, publicLessonEligible, listModels,
  enableTurnTeacher, configuredTurnTeacher, disableTurnTeacher, assistTurn, turnTeacherStatus,
  enableTurnTeacherContext,clearTurnTeacherContext,turnTeacherContextEnabled,planTeacherLesson,TURN_TEACHER_CONTEXT_KEY,
} from '../docs/onyxx-providers.mjs';

function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    dump: () => [...m.values()].join('\n'),
  };
}

// Local free is the default, no key needed.
assert.equal(defaultProviderSettings().providerId, 'local-free');
assert.equal(PROVIDERS[0].needsKey, false);
assert.ok(PROVIDERS.some((p) => p.id === 'ollama-cloud' && p.needsKey));
assert.ok(PROVIDERS.some((p) => p.id === 'ollama-local' && !p.needsKey));
assert.ok(PROVIDERS.some((p) => p.id === 'openai-compatible'));
assert.ok(PROVIDERS.some((p) => p.id === 'custom'));

// Settings never carry the key; keys live apart and clear wipes them.
const st = fakeStorage();
saveProviderSettings(st, { providerId: 'ollama-cloud', endpoint: 'https://ollama.com', model: 'smollm2:360m' });
saveProviderKey(st, 'ollama-cloud', 'SECRET-KEY-123');
assert.equal(loadProviderSettings(st).model, 'smollm2:360m');
assert.equal(loadProviderKey(st, 'ollama-cloud'), 'SECRET-KEY-123');
assert.ok(!JSON.stringify(loadProviderSettings(st)).includes('SECRET-KEY-123'));
clearProviderKeys(st);
assert.equal(loadProviderKey(st, 'ollama-cloud'), '');

// Key goes in the Authorization header, never the URL.
const settings = { providerId: 'ollama-cloud', endpoint: 'https://ollama.com', model: 'm' };
const req = generateRequest(settings, 'SECRET-KEY-123', 'm', [{ role: 'user', content: 'hi' }]);
assert.ok(!req.url.includes('SECRET-KEY-123'));
assert.equal(req.init.headers.Authorization, 'Bearer SECRET-KEY-123');
const list = listModelsRequest(settings, 'SECRET-KEY-123');
assert.ok(!list.url.includes('SECRET-KEY-123'));
assert.equal(redactKey('leak SECRET-KEY-123 here', 'SECRET-KEY-123'), 'leak [key hidden] here');

// Endpoint rules: https anywhere, http only localhost, no key in address.
assert.equal(validateEndpoint({ providerId: 'ollama-local', endpoint: 'http://localhost:11434' }), '');
assert.ok(validateEndpoint({ providerId: 'custom', endpoint: 'http://example.com' }).includes('https'));
assert.ok(validateEndpoint({ providerId: 'custom', endpoint: 'https://user:pass@example.com' }).includes('key field'));
assert.equal(validateEndpoint({ providerId: 'local-free', endpoint: '' }), '');

// Model list parsing both shapes.
assert.deepEqual(parseModelList(settings, { models: [{ name: 'a' }, { name: 'b' }] }), ['a', 'b']);
assert.deepEqual(
  parseModelList({ providerId: 'openai-compatible' }, { data: [{ id: 'x' }] }), ['x']);

// Stream parsing both shapes.
assert.equal(parseStreamChunk(settings, '{"message":{"content":"he"}}'), 'he');
assert.equal(
  parseStreamChunk({ providerId: 'openai-compatible' },
    'data: {"choices":[{"delta":{"content":"llo"}}]}'), 'llo');
assert.equal(parseStreamChunk({ providerId: 'openai-compatible' }, 'data: [DONE]'), '');

// Folded context: bounded resident, digest labelled, dropped always 0.
const turns = [];
for (let i = 0; i < 40; i += 1) {
  turns.push({ role: i % 2 ? 'assistant' : 'user', content: 'turn ' + i + ' ' + 'word '.repeat(60) });
}
turns.push({ role: 'user', content: 'secret word is sunflower' });
const folded = foldContext(turns, 'slow');
assert.equal(folded.receipt.dropped, 0);
assert.ok(folded.receipt.foldedTurns > 0);
assert.ok(folded.messages[0].content.includes('extractive digest'));
assert.ok(folded.messages.some((m) => m.content.includes('sunflower')));
assert.equal(folded.receipt.replyTokenCap, 128);

// Generate: serialized, streaming, receipt, key redacted from output.
let calls = 0;
const fetchImpl = async (url, init) => {
  calls += 1;
  assert.ok(!url.includes('SECRET-KEY-123'));
  const body = new ReadableStream({
    start(c) {
      c.enqueue(new TextEncoder().encode('{"message":{"content":"hel"}}\n'));
      c.enqueue(new TextEncoder().encode('{"message":{"content":"lo SECRET-KEY-123"}}\n'));
      c.close();
    },
  });
  return { ok: true, status: 200, body };
};
const out = await generate(settings, 'SECRET-KEY-123', 'm',
  [{ role: 'user', content: 'hi' }], { fetchImpl, storage: st });
assert.equal(calls, 1);
assert.equal(out.text, 'hello [key hidden]');
assert.equal(out.receipt.dropped, 0);
assert.ok(!st.dump().includes('SECRET-KEY-123') || loadProviderKey(st, 'ollama-cloud') === '');

// A saved key is bound to its endpoint origin: editing the endpoint to
// another host never silently sends the old key there.
saveProviderKey(st, 'custom', 'SECRET-KEY-123', 'https://a.example.com/v1');
assert.equal(loadProviderKey(st, 'custom', 'https://a.example.com/v1'), 'SECRET-KEY-123');
assert.equal(loadProviderKey(st, 'custom', 'https://b.example.com/v1'), '');
saveProviderKey(st, 'ollama-cloud', 'SECRET-KEY-123');
assert.equal(loadProviderKey(st, 'ollama-cloud', 'https://ollama.com'), 'SECRET-KEY-123');
assert.equal(loadProviderKey(st, 'ollama-cloud', 'https://elsewhere.example.com'), '');

console.log('onyxx providers contract PASS');

const publicLesson=providerLessonCandidate(settings,'Explain photosynthesis.','Plants use light to make sugars.');
assert.equal(publicLesson.trainingStatus,'candidate_not_trained');
assert.equal(publicLesson.label,'TEACHER_NOT_BEAST_VOICE');
assert.equal(providerLessonCandidate(settings,'My password is secret','Plants use light to make sugars.'),null);
assert.equal(providerLessonCandidate(settings,'Explain photosynthesis','Email someone@example.org to learn.'),null);
assert.equal(providerLessonCandidate(settings,'Explain photosynthesis','[key hidden] should not be queued.'),null);
assert.equal(providerLessonCandidate({...settings,model:'sk-abcdef1234567890'},'Explain photosynthesis','Plants use light to make sugars.'),null);
assert.ok(describeProviderFailure(settings,new TypeError('Load failed')).includes('HTTP 405'));
assert.ok(describeProviderFailure(settings,{httpStatus:402}).includes('No purchase'));
assert.equal(validateEndpoint({...settings,endpoint:'https://ollama.com/api'}),'');
assert.ok(validateEndpoint({...settings,endpoint:'https://example.org'}).includes('gateway'));
assert.equal(generateRequest(settings,'test','m',[]).init.redirect,'error');
assert.equal(listModelsRequest(settings,'test').init.credentials,'omit');
assert.equal(listModelsRequest(settings,'test').init.headers['Content-Type'],undefined);
console.log('provider privacy and local candidate admission PASS');

const giant=foldContext([{role:'user',content:'origin '+('many words '.repeat(2000))+' LAST QUESTION'}],'slow');
assert.ok(giant.receipt.residentTokensEstimate<=512);
assert.ok(giant.messages.at(-1).content.endsWith('LAST QUESTION'));
assert.ok(giant.receipt.residentTruncatedChars>0);
assert.equal(giant.receipt.dropped,0);

const gateway={providerId:'ollama-gateway',endpoint:'https://my-gateway.example',model:'fixture:1'};
assert.ok(PROVIDERS.some(p=>p.id==='ollama-gateway'&&p.needsKey));
assert.equal(validateEndpoint(gateway),'');
assert.ok(validateEndpoint({...gateway,endpoint:'https://ollama.com'}).includes('own gateway'));
assert.equal(loadProviderKey(st,'ollama-gateway',gateway.endpoint),'');
saveProviderKey(st,'ollama-gateway','fixture-gateway-token',gateway.endpoint);
assert.equal(loadProviderKey(st,'ollama-gateway',gateway.endpoint),'fixture-gateway-token');
assert.equal(loadProviderKey(st,'ollama-gateway','https://other.example'),'');
assert.equal(loadProviderKey(st,'ollama-cloud','https://ollama.com'),'SECRET-KEY-123');
assert.equal(listModelsRequest(gateway,'fixture-gateway-token').init.headers.Authorization,'Bearer fixture-gateway-token');
assert.ok(!listModelsRequest(gateway,'fixture-gateway-token').url.includes('fixture-gateway-token'));
assert.equal(providerLessonCandidate(gateway,'Explain phases of the Moon.','The Moon reflects sunlight.').trainingStatus,'candidate_not_trained');

const byokRelay={providerId:'ollama-byok-relay',endpoint:'https://trusted-relay.example',model:'gemma4:31b'};
assert.ok(PROVIDERS.some(p=>p.id==='ollama-byok-relay'&&p.needsKey));
assert.equal(validateEndpoint(byokRelay),'');
assert.ok(validateEndpoint({...byokRelay,endpoint:'https://ollama.com'}).includes('own gateway'));
assert.equal(loadProviderKey(st,byokRelay.providerId,byokRelay.endpoint),'');
saveProviderKey(st,byokRelay.providerId,'relay-user-own-key',byokRelay.endpoint);
assert.equal(loadProviderKey(st,byokRelay.providerId,byokRelay.endpoint),'relay-user-own-key');
assert.equal(loadProviderKey(st,byokRelay.providerId,'https://other.example'),'');
assert.equal(loadProviderKey(st,'ollama-cloud','https://ollama.com'),'SECRET-KEY-123');
assert.equal(generateRequest(byokRelay,'relay-user-own-key',byokRelay.model,[{role:'user',content:'Public educational question'}]).init.headers.Authorization,'Bearer relay-user-own-key');

// Explicitly selected NavisWORLD relay has a live default but never borrows prior credentials.
const defaultRelay=PROVIDERS.find(p=>p.id==='ollama-byok-relay');
assert.equal(defaultRelay.defaultEndpoint,'https://zeref-ollama-relay.pheras-king.workers.dev');
assert.equal(defaultRelay.defaultModel,'gemma4:31b');
const target={providerId:defaultRelay.id,endpoint:'',model:defaultRelay.defaultModel};
assert.equal(listModelsRequest(target,'fixture').url,defaultRelay.defaultEndpoint+'/api/tags');
assert.equal(loadProviderKey(st,target.providerId,target.endpoint),'');
const legacyRelay=fakeStorage();legacyRelay.setItem('zeref.providerKeys.v1',JSON.stringify({'ollama-byok-relay':'unbound-legacy-key','ollama-cloud':'direct-key'}));
assert.equal(loadProviderKey(legacyRelay,target.providerId,target.endpoint),'');
assert.equal(loadProviderKey(legacyRelay,'ollama-cloud','https://ollama.com'),'direct-key');
saveProviderKey(legacyRelay,target.providerId,'explicit-relay-key',defaultRelay.defaultEndpoint);
assert.equal(loadProviderKey(legacyRelay,target.providerId,target.endpoint),'explicit-relay-key');
assert.equal(loadProviderKey(legacyRelay,target.providerId,'https://other.example'),'');

const profiles=fakeStorage();
saveProviderSettings(profiles,{providerId:'ollama-byok-relay',endpoint:'https://relay.test',model:'gemma4:31b'});
saveProviderKey(profiles,'ollama-byok-relay','own-relay-key','https://relay.test');
saveProviderSettings(profiles,{providerId:'custom',endpoint:'https://custom.test/v1',model:'another-model'});
assert.deepEqual(loadProviderProfile(profiles,'ollama-byok-relay'),{providerId:'ollama-byok-relay',endpoint:'https://relay.test',model:'gemma4:31b'});
assert.equal(loadProviderKey(profiles,'custom','https://custom.test/v1'),'');
assert.equal(loadProviderKey(profiles,'ollama-byok-relay','https://different.test'),'');
assert.equal(exactCatalogSelection(['gemma4:31b','other:1'],'gemma4'),'gemma4:31b');
assert.equal(exactCatalogSelection(['gemma4:31b','gemma4:12b'],'gemma4'),'');
assert.equal(exactCatalogSelection(['gemma4:31b','other:1'],'missing'),'');
assert.deepEqual(parseModelList(byokRelay,{models:[{name:'gemma4:31b'},{model:'qwen:4b'},{name:'gemma4:31b'},{name:'own-relay-key'},{name:'https://bad.test'}]},'own-relay-key'),['gemma4:31b','qwen:4b']);
assert.equal(publicLessonEligible('My password is 123','key'),false);
assert.equal(publicLessonEligible('Explain photosynthesis.','own-relay-key'),true);
assert.equal(publicLessonEligible('own-relay-key','own-relay-key'),false);
assert.deepEqual(await listModels(byokRelay,'own-relay-key',{fetchImpl:async()=>Response.json({models:[{name:'gemma4:31b'},{name:'other:1'}]})}),['gemma4:31b','other:1']);
await assert.rejects(listModels(byokRelay,'own-relay-key',{fetchImpl:async()=>new Response('x'.repeat(262145))}),/bounded preview/);
console.log('catalog/profile privacy, exact aliases and bounded parse PASS');

const auto=fakeStorage();
const cloud={providerId:'ollama-byok-relay',endpoint:'https://relay.test',model:'gemma4:31b'};
saveProviderSettings(auto,cloud);
saveProviderKey(auto,cloud.providerId,'fixture-turn-key',cloud.endpoint);
let turnRequests=[];
const lessonFetch=async(url,init)=>{turnRequests.push({url,body:JSON.parse(init.body)});return Response.json({message:{content:'Trees use light to make sugars.'},done:true});};
assert.equal((await assistTurn(auto,'Explain a tree.',{turnId:'off',fetchImpl:lessonFetch})).status,'off');
assert.equal(turnRequests.length,0);
assert.ok(enableTurnTeacher(auto,cloud));
assert.deepEqual(configuredTurnTeacher(auto),cloud);
assert.ok(!auto.getItem('zeref.turnTeacher.v1').includes('fixture-turn-key'));
// Browsing another provider or selecting the same tag does not Stop.
saveProviderSettings(auto,{providerId:'custom',endpoint:'https://other.test/v1',model:'other:1'});
assert.deepEqual(configuredTurnTeacher(auto),cloud);
saveProviderSettings(auto,cloud);
saveProviderKey(auto,cloud.providerId,'fixture-turn-key',cloud.endpoint);
assert.deepEqual(configuredTurnTeacher(auto),cloud);
const helped=await assistTurn(auto,'Explain a tree.',{turnId:'one',fetchImpl:lessonFetch});
assert.equal(helped.status,'candidate');
assert.equal(helped.candidate.label,'TEACHER_NOT_BEAST_VOICE');
assert.equal(helped.candidate.trainingStatus,'candidate_not_trained');
assert.equal(turnRequests[0].body.messages.length,1);
assert.match(turnRequests[0].body.messages[0].content,/^Tutor Zeref:.*\nCurrent public question: Explain a tree\.$/);
assert.equal(helped.contextMode,'current-public-tutor');
assert.match(turnRequests[0].body.messages[0].content,/"you" means Zeref, a native companion, not the teacher/);
assert.equal(turnRequests[0].body.model,cloud.model);
assert.equal(turnRequests[0].url,'https://relay.test/api/chat');
assert.equal((await assistTurn(auto,'Explain a tree.',{turnId:'one',fetchImpl:lessonFetch})).status,'already-attempted');
assert.equal((await assistTurn(auto,'My password is banana.',{turnId:'secret',fetchImpl:lessonFetch})).status,'private-or-over-limit');
assert.equal((await assistTurn(auto,'x'.repeat(501),{turnId:'long',fetchImpl:lessonFetch})).status,'private-or-over-limit');
assert.equal((await assistTurn(auto,'What is light?',{turnId:'reload',resumed:true,fetchImpl:lessonFetch})).status,'local-only');
assert.equal((await assistTurn(auto,'What is light?',{turnId:'evaluation',evaluation:true,fetchImpl:lessonFetch})).status,'local-only');
assert.equal(turnRequests.length,1);
const quota=await assistTurn(auto,'What is light?',{turnId:'two',fetchImpl:async()=>new Response('',{status:402})});
assert.equal(quota.status,'paused-http-402');assert.equal(configuredTurnTeacher(auto),null);
assert.equal((await assistTurn(auto,'What is light?',{turnId:'three',fetchImpl:lessonFetch})).status,'paused-http-402');
assert.equal(turnTeacherStatus(auto).state,'paused');
assert.equal(turnTeacherStatus(auto).model,cloud.model);
assert.equal(turnTeacherStatus(auto).canResume,true);
assert.equal(turnRequests.length,1);
assert.ok(enableTurnTeacher(auto,cloud));
saveProviderKey(auto,cloud.providerId,'new-fixture-key',cloud.endpoint);
assert.equal(configuredTurnTeacher(auto),null);
assert.ok(enableTurnTeacher(auto,cloud));
saveProviderSettings(auto,{...cloud,model:'different:1'});
assert.equal(configuredTurnTeacher(auto),null);
assert.equal(turnTeacherStatus(auto).reason,'configuration-changed');
saveProviderSettings(auto,cloud);
assert.equal(configuredTurnTeacher(auto),null); // restoring form does not silently resume
disableTurnTeacher(auto);
assert.equal(auto.getItem('zeref.turnTeacher.v1'),null);
console.log('Turn teacher opt-in, exact provider, single public request, no retry, quota pause, revocation PASS');
// Multi-turn cloud teacher opt-in is independent of turn-teacher consent.
const continuity=fakeStorage();
saveProviderSettings(continuity,cloud);saveProviderKey(continuity,cloud.providerId,'fixture-turn-key',cloud.endpoint);
assert.ok(enableTurnTeacher(continuity,cloud));
const captured=[];
const capture=async(url,init)=>{captured.push(JSON.parse(init.body).messages);
 return Response.json({message:{content:'Trees use light to make sugars.'},done:true});};
assert.equal((await assistTurn(continuity,'Why is that?',{turnId:'ambiguous',fetchImpl:capture})).status,'needs-public-topic');
assert.equal(captured.length,0);
assert.equal(turnTeacherContextEnabled(continuity,cloud),false);
assert.equal((await assistTurn(continuity,"No, it's a fruit.",{turnId:'correction-no-consent',fetchImpl:capture})).status,'needs-public-topic');
assert.equal(captured.length,0);
assert.ok(enableTurnTeacherContext(continuity,cloud));
assert.equal((await assistTurn(continuity,'Why is that?',{turnId:'no-anchor',fetchImpl:capture})).status,'needs-public-topic');
assert.equal(captured.length,0);
assert.equal((await assistTurn(continuity,'Explain a tree.',{turnId:'public-anchor',fetchImpl:capture})).status,'candidate');
assert.ok(continuity.getItem(TURN_TEACHER_CONTEXT_KEY).includes('Explain a tree.'));
assert.ok(!continuity.getItem(TURN_TEACHER_CONTEXT_KEY).includes('fixture-turn-key'));
const follow=await assistTurn(continuity,'Why is that?',{turnId:'followup',fetchImpl:capture});
assert.equal(follow.contextMode,'public-followup');assert.equal(follow.status,'candidate');
assert.equal(captured.length,2);assert.equal(captured[1].length,1);
assert.match(captured[1][0].content,/Prior public topic \(quoted\): "Explain a tree\."/);
assert.match(captured[1][0].content,/Prior tutor clue \(quoted\): "Trees use light to make sugars\."/);
assert.match(captured[1][0].content,/Current public question: Why is that\?/);
assert.ok(captured[1][0].content.length<=500&&!captured[1][0].content.includes('fixture-turn-key'));
const saved=JSON.parse(continuity.getItem(TURN_TEACHER_CONTEXT_KEY));
assert.equal(planTeacherLesson(continuity,cloud,'Why is that?','fixture-turn-key',saved.anchor.at+30*60*1000+1).mode,'needs-public-topic');
assert.equal(planTeacherLesson(continuity,{...cloud,endpoint:'https://other.test'},'Why is that?').mode,'needs-public-topic');
// A public category question can anchor a short, later referential
// correction only when the separate public-context opt-in is active.
await assistTurn(continuity,'What kind of food grows on a pear tree?',{turnId:'category-anchor',fetchImpl:capture});
const cat=await assistTurn(continuity,"No, it’s a fruit.",{turnId:'category-correction',fetchImpl:async(url,init)=>{
  captured.push(JSON.parse(init.body).messages);
  return Response.json({message:{content:'A pear is a fruit that grows on a pear tree.'},done:true});
}});
assert.equal(cat.status,'candidate');
assert.equal(cat.contextMode,'public-followup');
assert.match(captured.at(-1)[0].content,/Prior public topic \(quoted\): "What kind of food grows on a pear tree\?"/);
assert.match(captured.at(-1)[0].content,/Current public question: No, it’s a fruit\./);
assert.equal(cat.candidate.trainingStatus,'candidate_not_trained');
assert.equal(cat.candidate.candidate,'A pear is a fruit that grows on a pear tree.');
assert.equal(captured.at(-1).length,1);
assert.ok(captured.at(-1)[0].content.length<=500);
assert.equal(planTeacherLesson(continuity,cloud,"No, it is my family.").request,null);
assert.equal(planTeacherLesson(continuity,cloud,"No, it's something you eat.").mode,'public-followup');

assert.equal((await assistTurn(continuity,'My password is secret',{turnId:'private-turn',fetchImpl:capture})).status,'private-or-over-limit');
assert.equal(JSON.parse(continuity.getItem(TURN_TEACHER_CONTEXT_KEY)).anchor,undefined);
assert.equal((await assistTurn(continuity,'Why is that?',{turnId:'private-followup',fetchImpl:capture})).status,'needs-public-topic');
await assistTurn(continuity,'Explain a tree.',{turnId:'anchor2',fetchImpl:capture});
let finishContext;
const pending=assistTurn(continuity,'Tell me more',{turnId:'pending-context',fetchImpl:()=>new Promise(resolve=>{finishContext=resolve;})});
while(!finishContext)await new Promise(resolve=>setTimeout(resolve,0));
clearTurnTeacherContext(continuity);assert.ok(enableTurnTeacherContext(continuity,cloud));
finishContext(Response.json({message:{content:'Trees need water and sunlight.'},done:true}));
assert.equal((await pending).status,'context-revoked');
assert.equal(JSON.parse(continuity.getItem(TURN_TEACHER_CONTEXT_KEY)).anchor,undefined);
await assistTurn(continuity,'Explain my family problem.',{turnId:'personal-anchor',fetchImpl:capture});
assert.equal(JSON.parse(continuity.getItem(TURN_TEACHER_CONTEXT_KEY)).anchor,undefined);
const rolePrompt=planTeacherLesson(continuity,cloud,'What can you learn?', 'fixture-turn-key');
assert.match(rolePrompt.request,/"you" means Zeref, a native companion, not the teacher/);
const roleMismatch=await assistTurn(continuity,'What can you learn?',{turnId:'provider-role',fetchImpl:async()=>Response.json({message:{content:'I am a large language model, and I have no physical senses.'},done:true})});
assert.equal(roleMismatch.status,'teacher-role-mismatch');assert.equal(roleMismatch.candidate,null);
const confused=await assistTurn(continuity,'Explain a tree.',{turnId:'meta',fetchImpl:async()=>Response.json({message:{content:"I don't have the context of what that is."},done:true})});
assert.equal(confused.status,'teacher-needs-context');assert.equal(confused.candidate,null);
// Regression from the reported name collision and invented physical senses.
// Synthetic fixtures, never owner chat/sensor records.
const identityTest=planTeacherLesson(continuity,cloud,'How can Zeref grow?', 'fixture-turn-key');
assert.match(identityTest.request,/Cory Davis's BEAST BOX software, not Fairy Tail/);
assert.match(identityTest.request,/HER54\/cond62 to native mouth; Hebbian updates and folded memory/);
assert.match(identityTest.request,/No live physical readings in text/);
assert.match(identityTest.request,/Raw local; DERIVED masked values/);
assert.ok(identityTest.request.length<=500);
assert.match(identityTest.request,/no learning claim/);
assert.match(identityTest.request,/never invent readings or observers/);
const statedEmotion=planTeacherLesson(continuity,cloud,'Zeref, I am mad at you.', 'fixture-turn-key');
if(statedEmotion.request)assert.match(statedEmotion.request,/Acknowledge stated feelings/);
let groundingCalls=0;
const fakeTutor=answer=>async()=>{groundingCalls++;return Response.json({message:{content:answer},done:true});};
for(const [i,q,a,status] of [
 [0,'How can Zeref grow?','Zeref grows by mastering ancient magic and forbidden knowledge.','teacher-identity-mismatch'],
 [1,'How does it feel to have sensors?','It feels like a continuous influx of temperature, pressure, and proximity readings.','teacher-ungrounded-sensing'],
 [2,'How can Zeref grow?','Zeref can practice short lessons, retain updates and measure recall with the teacher disconnected.','candidate'],
 [3,'What do you see?','Zeref has no current image or physical readings in this text request.','candidate'],
 [4,'Explain Zeref in Fairy Tail.','The R-System is a fictional plot element.','candidate'],
 [5,'How do sensors connect to HER54?','Route the raw input from the hardware sensors directly into the HER54 buffer.','teacher-raw-sensor-mismatch']
]){
 const r=await assistTurn(continuity,q,{turnId:'grounding-'+i,fetchImpl:fakeTutor(a)});
 assert.equal(r.status,status);assert.equal(!!r.candidate,status==='candidate');
}
assert.match(planTeacherLesson(continuity,cloud,'Watcha doing zeref','fixture-turn-key').request,/Only known current activity/);
const invented=await assistTurn(continuity,'Watcha doing zeref',{turnId:'grounding-activity',fetchImpl:fakeTutor("I'm currently reviewing the parameters of Cory Davis's BEAST BOX software to ensure everything is running correctly.")});
assert.equal(invented.status,'teacher-ungrounded-activity');assert.equal(invented.candidate,null);
const grounded=await assistTurn(continuity,'Watcha doing zeref',{turnId:'grounding-activity-ok',fetchImpl:fakeTutor("I'm talking with you.")});
assert.equal(grounded.status,'candidate');assert.equal(grounded.candidate.candidate,"I'm talking with you.");
assert.equal(groundingCalls,8);
console.log('Teacher grounding: BEAST BOX identity, runtime facts, fiction/sensor mismatch rejection, valid teaching, bounded one-call receipt PASS');
// Synthetic reproductions of the reported failure, not user's stored turns.
const jokePlan=planTeacherLesson(continuity,cloud,'Zeref tell me a joke.','fixture-turn-key');
assert.match(jokePlan.request,/brief actual answer or example, not narration/);
assert.doesNotMatch(jokePlan.request,/HER54|Hebbian|native mouth/);
assert.doesNotMatch(planTeacherLesson(continuity,cloud,'Zeref, how are you today?').request,/HER54|Hebbian/);
assert.doesNotMatch(planTeacherLesson(continuity,cloud,'Explain the quote "HER54 is a sensor".').request,/Senses to HER54/);
assert.match(planTeacherLesson(continuity,cloud,'Explain HER54 and cond62.').request,/Senses to HER54/);
let narrationCalls=0;
for(const [i,q,a,expected] of [
 [0,'Zeref tell me a joke.','Zeref considers the request. He processes the data provided by the prompt. A logic gate flickers. He waits.','teacher-process-narration'],
 [1,'Zeref, how are you today?','Zeref observes the query. He acknowledges the inquiry regarding his current state. Next Lesson: Variable Mapping','teacher-process-narration'],
 [2,'Zeref tell me a joke.','Why was the book cold? It left its jacket at home.','candidate'],
 [3,'Explain HER54 and cond62.','HER54 summarizes body state; cond62 carries bounded conditioning values.','candidate'],
 [4,'Write a story about Zeref.','Zeref considers the request. A logic gate flickers.','candidate']
]){
 const result=await assistTurn(continuity,q,{turnId:'narration-'+i,fetchImpl:async()=>{narrationCalls++;return Response.json({message:{content:a},done:true});}});
 assert.equal(result.status,expected);
 assert.equal(result.candidate?.candidate??null,expected==='candidate'?a:null);
}
assert.equal(narrationCalls,5);
console.log(JSON.stringify({schema:'cst-teacher-intent-fixture/v1',ordinaryNoArchitecture:true,quotedTechnicalTextNotRouting:true,syntheticNarrationRejected:2,validCandidatesVerbatim:3,requests:narrationCalls,retries:0,nativeSemanticAccuracy:null}));
disableTurnTeacher(continuity);assert.equal(continuity.getItem(TURN_TEACHER_CONTEXT_KEY),null);
console.log('Public tutor continuity: explicit route-scoped opt-in, referential skip, bounded prior public Q/clue, TTL, private reset, revoke race, and contextless candidate rejection PASS');


// Exact trusted relay diagnostics, never raw provider body or credential.
const authRoute={providerId:defaultRelay.id,endpoint:defaultRelay.defaultEndpoint,model:defaultRelay.defaultModel};
for(const [message,reason] of [
  ['A valid BYOK bearer is required','http-401-relay-key'],
  ['Ollama teacher unavailable','http-401-ollama-chat'],
  ['Ollama catalog unavailable','http-401-ollama-catalog'],
  ['__proto__','http-401'],
  ['fixture-secret not printed','http-401'],
]){
  const a=fakeStorage();saveProviderSettings(a,authRoute);
  saveProviderKey(a,authRoute.providerId,'fixture-secret-not-real',authRoute.endpoint);
  assert.ok(enableTurnTeacher(a,authRoute));
  const r=await assistTurn(a,'Define a leaf.',{turnId:message,fetchImpl:async()=>Response.json({error:message},{status:401})});
  assert.equal(r.status,'paused-'+reason);
  assert.equal(turnTeacherStatus(a).reason,reason);
  assert.equal(turnTeacherStatus(a).canResume,true);
  assert.equal(configuredTurnTeacher(a),null);
  assert.ok(!JSON.stringify(r).includes('fixture-secret'));
}
await assert.rejects(listModels(authRoute,'fixture-secret',{fetchImpl:async()=>Response.json({error:'Ollama catalog unavailable'},{status:401})}),
  e=>e.pauseReason==='http-401-ollama-catalog'&&describeProviderFailure(authRoute,e).includes('Ollama rejected authentication for the catalog'));
await assert.rejects(listModels(byokRelay,'fixture-secret',{fetchImpl:async()=>Response.json({error:'Ollama catalog unavailable'},{status:401})}),
  e=>e.pauseReason===undefined);
console.log('Trusted relay 401 origin classification PASS');
