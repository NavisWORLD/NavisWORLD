import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [html, css, js, index, chatCss] = await Promise.all([
  readFile(new URL('../docs/onyxx-console.html', import.meta.url), 'utf8'),
  readFile(new URL('../docs/onyxx-console.css', import.meta.url), 'utf8'),
  readFile(new URL('../docs/onyxx-console.js', import.meta.url), 'utf8'),
  readFile(new URL('../docs/index.html', import.meta.url), 'utf8'),
  readFile(new URL('../docs/chat.css', import.meta.url), 'utf8')
]);

assert.match(html, /Content-Security-Policy/);
assert.match(html, /onyxx-console\.css/);
assert.match(html, /onyxx-console\.js/);
assert.match(html, /id="refresh"/);
assert.match(html, /href="index\.html"/);
assert.match(index, /href="onyxx-console\.html"/);
assert.match(chatCss, /\.command-link/);

for (const id of [
  'connection-label','identity','pin','tick','chain','spark-steps','spark-gain',
  'energy','entropy','condition','physics-mode','study-count','appetite-count',
  'updates-count','learning-notice','growth-status','growth-attempts','growth-reviews','growth-review-rate','growth-trajectories','growth-source-coverage','growth-diversity','growth-note','sensor-mode','sensor-title','sensor-detail',
  'sensor-chips','teacher-status','teacher-detail','teacher-run-state','teacher-run-title','teacher-run-detail','training-run-state','training-run-title','training-run-detail','workflow','source-commit',
  'chain-head','weights-hash','generated','external-spark','updated'
]) assert.ok(html.includes('id="' + id + '"'), 'missing dashboard element: ' + id);

assert.match(js, /zeref-onyxx-layer-cycle\/v1/);
assert.match(js, /zeref-onyxx-live-meta\/v1/);
assert.match(js, /latest\.chain_verified === true/);
assert.match(js, /meta\.ledger && meta\.ledger\.verified === true/);
assert.match(js, /latest\.chain_head === meta\.chain_head/);
assert.match(js, /cache: 'no-store'/);
assert.match(js, /hebbian\.applied === true/);
assert.match(js, /study_hash/);
assert.match(js, /physical jobs/);
assert.match(js, /pulls\/1202/);
assert.match(js, /actions\/workflows\/zeref-idle-teachers\.yml\/runs/);
assert.match(js, /actions\/workflows\/zeref-continuous-learning-006\.yml\/runs/);
assert.match(js, /function runState\(run\)/);
assert.match(js, /refreshInterval = 300000/);
assert.doesNotMatch(js, /innerHTML/);
assert.match(css, /@media\(max-width:720px\)/);
assert.match(css, /@media\(max-width:390px\)/);

console.log('Onyxx Command static contract: PASS');
