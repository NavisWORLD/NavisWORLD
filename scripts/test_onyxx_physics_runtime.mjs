import assert from 'node:assert/strict';
import { createOnyxxRuntime, projectObservation } from '../docs/onyxx-physics-runtime.mjs';

const observation = {
  ledger: { gain: 1.2, condition54Max: 1.4, condition54Rms: 0.4 },
  receipt: { energyDelta: 0.8, breathing: 0.3, h54: 3.4, h8: 2.0 },
  card: { diaryTick: 12, pinStep: 48304 },
  sparkStep: 50864,
  rho: 1.01,
  messageBias: 0.25,
  senses: { sight: { brightness: 120, hue: 200, motion: 0.2, gazeX: 0.1, gazeY: -0.1 } },
};

const projected = projectObservation(observation, 'hello');
assert.equal(projected.length, 54);
assert.ok(projected.slice(0, 12).some(Number.isFinite));
assert.ok(projected.slice(12, 19).some(Number.isFinite));
assert.equal(projected.slice(19).length, 35);

const runtime = createOnyxxRuntime({ identity: 'bb-deada969' });
const first = runtime.observe(observation, 'hello');
assert.equal(first.dimensions, 54);
assert.equal(first.coreDimensions, 12);
assert.equal(first.expansionDimensions, 42);
assert.equal(first.gain, 1.2);
assert.ok(first.observed > 0);
assert.ok(first.state.filter(Number.isFinite).every((v) => v >= -1 && v <= 1));

const second = runtime.feedback('a guest model response');
assert.equal(second.tick, first.tick + 1);
assert.equal(second.identity, 'bb-deada969');
assert.ok(second.state.slice(12).some(Number.isFinite));
assert.ok(second.state.filter(Number.isFinite).every((v) => v >= -1 && v <= 1));

const tokenFeedback = runtime.feedbackToken('generated token piece');
assert.equal(tokenFeedback.tick, second.tick + 1);
assert.ok(tokenFeedback.state.slice(0, 12).some(Number.isFinite));
assert.ok(tokenFeedback.state.slice(12).some(Number.isFinite));
assert.notDeepEqual(tokenFeedback.state.slice(0, 12), second.state.slice(0, 12));
assert.ok(tokenFeedback.state.filter(Number.isFinite).every((v) => v >= -1 && v <= 1));

const other = createOnyxxRuntime({ identity: 'bb-deada969' });
other.observe(observation, 'hello');
assert.deepEqual(other.snapshot().state, first.state);
assert.match(runtime.context(), /Adapter mode: prompt-conditioned/);
assert.match(runtime.context(), /no model weights changed/);

const saved = runtime.snapshot();
const restored = createOnyxxRuntime({ identity: 'bb-deada969' });
assert.equal(restored.restore(saved), true);
assert.deepEqual(restored.snapshot().state, saved.state);
assert.equal(restored.snapshot().tick, saved.tick);
assert.equal(restored.restore({ ...saved, identity: 'different-id' }), false);
assert.equal(restored.restore({ ...saved, state: [1, 2] }), false);

const sparse = projectObservation({ ledger: {}, receipt: {}, card: {}, senses: {} }, '');
assert.equal(sparse.slice(0, 19).filter(Number.isFinite).length, 0);
assert.equal(sparse.slice(19).filter(Number.isFinite).length, 0);

// HER54 core slots 8 and 10 keep their trained tanh scales and sit
// near zero at current counters; step counters ride condition62
// slots 54-61 separately and never enter this recurrence.
assert.ok(Math.abs(projected[8] - Math.tanh(50864 / 1000000)) < 1e-12);
assert.ok(Math.abs(projected[10] - Math.tanh(48304 / 1000000)) < 1e-12);
assert.ok(Math.abs(projected[8]) < 0.06 && Math.abs(projected[10]) < 0.06,
  'world-step and pin slots near dead at HER54 scale, by design documented');
assert.equal(first.dimensions, 54, 'physics runtime stays HER54, no step slots');

console.log('Onyxx physics runtime: 54D projection, bounded recurrence, deterministic replay, feedback, sparse inputs, and near-dead step slots documented passed.');
