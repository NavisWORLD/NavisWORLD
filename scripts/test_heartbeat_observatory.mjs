import assert from 'node:assert/strict';
import { parseGitMemoryBundle, extractHeartbeatPoints } from '../docs/zeref-brain/heartbeat-observatory-core.mjs';

const state = Array.from({ length: 54 }, (_, i) => i < 12 ? 0.25 : -0.5);
const events = [{
  sequence: 7,
  timestamp: '2026-12-08T12:00:00.000Z',
  type: 'zeref_heartbeat',
  content: JSON.stringify({
    schema: 'zeref-heartbeat/v1',
    kind: 'zeref',
    tick: 19,
    timestamp: '2026-12-08T12:00:00.000Z',
    state: { observed: 54, after: state, sha256: 'abc123' },
    recurrence: { equation: 'N_next = sin(p*N + u)', gain: 1.2 },
    model: { name: 'Pinned Zeref', conditioning: 'prompt_only' },
    input: { sha256: 'in' },
    output: { sha256: 'out' },
  }),
}];
const point = extractHeartbeatPoints(events)[0];
assert.equal(point.sequence, 7);
assert.equal(point.tick, 19);
assert.equal(point.core, 0.25);
assert.equal(point.expansion, -0.5);
assert.equal(point.rms, Math.sqrt((12 * 0.25 ** 2 + 42 * 0.5 ** 2) / 54));
assert.equal(point.model, 'Pinned Zeref');
assert.equal(point.recurrenceValueRecorded, false);

const header = { schema: 'zeref-git-memory-bundle-v1', identity: 'bb-deada969', eventCount: 1, head: 'test' };
const bundle = parseGitMemoryBundle([JSON.stringify(header), JSON.stringify(events[0])].join('\n'));
assert.equal(bundle.events.length, 1);
assert.throws(() => parseGitMemoryBundle('{"schema":"wrong"}'), /header or identity is invalid/);
assert.equal(extractHeartbeatPoints([{ type: 'zeref_heartbeat', sequence: 8, content: '{"state":{"after":[1,2]}}' }]).length, 0);
console.log('Heartbeat observatory core: bundle parsing, 54D projections, and missing recurrence labeling passed.');
