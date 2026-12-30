import assert from 'node:assert/strict';
import { buildIndependentThoughtPrompt } from '../docs/zeref-brain/agency.mjs';

const prompt = buildIndependentThoughtPrompt({
  checkpointStep: 48304,
  adaptiveTurn: 12,
  sensorStatus: 'text-only session; no live device sensors supplied',
});
assert.match(prompt, /one separate, concise contribution/);
assert.match(prompt, /Pinned checkpoint step: 48304/);
assert.match(prompt, /Persisted adaptive-state turn before this contribution: 12/);
assert.match(prompt, /no live device sensors supplied/);
assert.match(prompt, /Do not claim consciousness/);
assert.throws(() => buildIndependentThoughtPrompt({ checkpointStep: -1, adaptiveTurn: 0 }));
assert.throws(() => buildIndependentThoughtPrompt({ checkpointStep: 1, adaptiveTurn: 1.5 }));
process.stdout.write('ZEREF INDEPENDENT THOUGHT TESTS PASSED\n');
