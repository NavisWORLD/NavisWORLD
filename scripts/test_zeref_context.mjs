import assert from 'node:assert/strict';
import {
  formatKnowledgeContext, knowledgeReceipt, retrieveApprovedFeed, retrieveKnowledge,
} from '../docs/zeref-brain/context.mjs';

const bank = {
  entries: [
    { id: 'ascii-001', domain: 'zeref-lessons', title: 'ASCII art drawing', text: 'Draw a moon cat using printable ASCII characters. Preserve spaces and line breaks so the picture stays aligned.', source: 'approved: ascii-art-lesson.jsonl', license: 'Apache-2.0', version: 1 },
    { id: 'math-001', domain: 'math', title: 'Fractions', text: 'A fraction represents part of a whole. The numerator is above the line and the denominator is below it.', source: 'authored: math.jsonl', license: 'Apache-2.0', version: 1 },
    { id: 'world-001', domain: 'world', title: 'Moon phases', text: 'The Moon appears to change shape as sunlight illuminates different portions of its orbit around Earth.', source: 'open: astronomy.jsonl', license: 'CC-BY-4.0', version: 1 },
    { id: 'english-001', domain: 'english', title: 'Sentence structure', text: 'A sentence has a subject and a verb and expresses a complete thought.', source: 'authored: english.jsonl', license: 'Apache-2.0', version: 1 },
  ],
};
const bankHits = retrieveKnowledge(bank, 'make ASCII art of a moon cat');
assert.equal(bankHits[0]?.id, 'ascii-001');
assert.match(formatKnowledgeContext(bankHits, [], 'make ASCII art of a moon cat'), /printable ASCII characters/);
assert.match(formatKnowledgeContext(bankHits, [], 'make ASCII art of a moon cat'), /ASCII art drawing/);

const feed = {
  docs: [{ id: '23-3ac57a5bb192', title: 'The Raven by Edgar Allan Poe', source_url: 'https://www.gutenberg.org/cache/epub/1065/pg1065.txt', license: 'Public domain', sha256: 'a'.repeat(64) }],
  chunks: [
    { doc: 0, n: 0, text: 'Once upon a midnight dreary, while I pondered, weak and weary. Suddenly there came a tapping at my chamber door.' },
    { doc: 0, n: 1, text: 'Deep into that darkness peering, long I stood there wondering, fearing. Quoth the Raven, Nevermore.' },
  ],
};
const feedHits = retrieveApprovedFeed(feed, 'Raven midnight');
assert.equal(feedHits[0]?.label, 'READ, NOT TRAINED');
assert.equal(feedHits[0]?.license, 'Public domain');
const combined = formatKnowledgeContext(bankHits, feedHits, 'make ASCII art of a moon cat');
assert.match(combined, /APPROVED READING FEED \| READ, NOT TRAINED/);
assert.match(combined, /OPEN-LICENSE KNOWLEDGE/);
assert.match(combined, /printable ASCII characters/);
assert.match(knowledgeReceipt(bankHits, feedHits)[0], /READ, NOT TRAINED/);
assert.ok(knowledgeReceipt(bankHits, feedHits).some(line => line.includes('open-license')));
assert.match(formatKnowledgeContext([], [], 'explain something'), /answer the user's actual request directly/);
process.stdout.write('ZEREF KNOWLEDGE AND APPROVED FEED CONTEXT TESTS PASSED\\n');

// A greeting must not overpower a lexical question, and grammatical filler
// must not retrieve literature unrelated to the question. Direct reading
// requests still retrieve the full available source passages.
import { classifyTalkIntent,focusTalkQuery,isDefinitionQuery } from '../docs/zeref-brain/talk-intent.mjs';
import { lightTerms,retrieveLightBank,retrieveLightFeed } from '../docs/zeref-brain/light-context.mjs';
import { requestedWord,exactLesson } from '../docs/zeref-brain/talk-dictionary.mjs';
import {readFileSync} from 'node:fs';
const q='Hello Zeref. What is a cat?';
assert.equal(focusTalkQuery(q),'What is a cat?');assert.equal(classifyTalkIntent(q),'general');
assert.equal(classifyTalkIntent('Heya'),'greeting');assert.equal(classifyTalkIntent('Hello, who are you?'),'identity');
assert.equal(isDefinitionQuery('What does a bird eat?'),false);assert.deepEqual(lightTerms(q),['cat']);
const fixture={entries:[{id:'cat',title:'Cat: animal category',text:'A cat is a mammal.',source:'authored',license:'Apache-2.0'}, {id:'syntax',title:'Sentence structure',text:'Is this a cat? A sentence needs a verb.',source:'authored',license:'Apache-2.0'}]};
const literary={docs:feed.docs,chunks:[...feed.chunks,{doc:0,n:2,text:'The bird is at the door. Is this a cat?'}]};
assert.deepEqual(retrieveKnowledge(fixture,q).map(x=>x.id),['cat']);assert.deepEqual(retrieveLightBank(fixture.entries,q).map(x=>x.id),['cat']);
assert.deepEqual(retrieveApprovedFeed(literary,q),[]);assert.deepEqual(retrieveLightFeed(literary,q),[]);
assert.ok(retrieveApprovedFeed(literary,'Raven midnight').length>0);assert.ok(retrieveLightFeed(literary,'Raven midnight').length>0);
assert.equal(requestedWord(q),'cat');assert.equal(requestedWord('Good morning, what is a bird?'),'bird');assert.equal(requestedWord('What is a bird doing?'),null);
let hits=0;const files=[];const localFetch=async u=>{hits++;const file=u.pathname.split('/').at(-1);files.push(file);return new Response(readFileSync(new URL('../docs/zeref-brain/lexicon/'+file,import.meta.url)));};
assert.equal(await exactLesson(q,{evaluation:true,fetcher:localFetch}),null);assert.equal(hits,0);
const cat=await exactLesson(q,{fetcher:localFetch});assert.match(cat.definition,/Felidae/);assert.match(cat.context,/TEACHER_NOT_BEAST_VOICE/);assert.equal(hits,2);
const bird=await exactLesson('Good morning, what is a bird?',{fetcher:localFetch});assert.match(bird.definition,/Aves/);
const birdLetter=JSON.parse(readFileSync(new URL('../docs/zeref-brain/lexicon/b.json',import.meta.url)));
const birdPart=birdLetter.parts?.find(p=>p.first<='bird'&&p.last>='bird');
assert.deepEqual(files,['index.json','c.json','index.json','b.json',...(birdLetter.parts?[birdPart.file]:[])]);assert.equal(hits,birdLetter.parts?5:4);
console.log('Mixed greeting, exact topic retrieval, literary controls, hash-verified dictionary and evaluation isolation PASS');
