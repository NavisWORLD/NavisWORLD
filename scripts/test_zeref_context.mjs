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
