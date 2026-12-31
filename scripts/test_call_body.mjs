import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { initial, choose, advance, outcome, measured, bodyBias, actions } from '../docs/zeref-brain/body.mjs';
import { createOnyxxRuntime } from '../docs/onyxx-physics-runtime.mjs';
import { assembleConditionVector } from '../docs/zeref-brain/conditioning.mjs';
import { createMicroContinuityClock } from '../docs/zeref-brain/micro-continuity.mjs';
const sha = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const rotate = (v) => v.map((_, i) => v[(i * 17 + 7) % v.length]);
const signature = (o) => [o.tick, o.action, o.x, o.y, o.contact, o.reward];
const cold = initial(),
  before = sha(cold);
for (let i = 0; i < 1000; i++) choose(cold);
assert.equal(sha(cold), before);
assert.equal(Object.keys(actions).length, 19);
for (const action of ['sit', 'turn', 'jump', 'wave']) {
  const requested = advance(initial(), { event: { kind: 'gesture', action } });
  assert.equal(requested.action, action);
}
const refused = advance({ ...initial(), energy: 0 }, { event: { kind: 'gesture', action: 'jump' } });
assert.notEqual(refused.action, 'jump');
assert.deepEqual(advance(initial(), { event: { kind: 'gesture', action: 'camera' } }), advance(initial()));
const summary = { sound: { label: 'MEASURED', updatedAt: 100, loudness: 0.5 } };
assert.equal(measured(summary, null, 3101).active, false);
assert.equal(measured(summary, null, 99).active, false);
assert.equal(measured(summary, null, 3100).active, true);
assert.equal(measured({}, null, 100).active, false);
let privateRun = initial(),
  consentRun = initial();
for (let i = 0; i < 30; i++) {
  const senses = measured(summary, null, 500);
  privateRun = advance(privateRun, { senses });
  consentRun = advance(consentRun, { senses, teach: true });
}
assert.equal(privateRun.updates, 0);
assert.ok(consentRun.updates > 0);
const edge = advance({ ...initial(), x: 1, vx: 0.55, goal: { x: 1, y: 0.66 }, remaining: 2 });
assert.ok(edge.boundary && edge.x === 1 && edge.vx === 0);
const interactions = {
  0: { kind: 'tap', x: 0.8, y: 0.25, gaze: 3 },
  28: { kind: 'toy', x: 0.2, y: 0.8 },
  52: { kind: 'home', x: 0.5, y: 0.76 },
};
let s = initial(),
  sequence = [];
for (let i = 0; i < 113; i++) {
  s = advance(s, {
    event: interactions[i],
    phase: i < 78 ? null : i < 88 ? 'listen' : i < 100 ? 'think' : 'speak',
  });
  if (s.elapsed === 1) sequence.push(signature(outcome(s)));
  if (!i) assert.equal(s.gaze, 3);
}
for (const a of ['look', 'approach', 'play', 'wave', 'listen', 'think', 'speak'])
  assert.ok(
    sequence.some((row) => row[1] === a),
    a + JSON.stringify(sequence),
  );
const N = 1200;
async function simulate(mode) {
  // Identical sensorless reset. The six public scalar drives are simulated
  // fixtures. Never substitute simulated values for real browser measurements.
  const runtime = createOnyxxRuntime(),
    trace = [],
    blocks = [];
  let state = initial(),
    collisions = 0,
    frozen,
    now = 0,
    previous = null;
  const clock = createMicroContinuityClock({
    prepare: async () => {},
    canRun: () => true,
    now: () => now,
    monotonic: () => now,
    snapshot: runtime.snapshot,
    advance: runtime.advanceMicro,
    hash: async (v) => sha(v),
    setTimer: () => 1,
    clearTimer: () => {},
    persist: async (b) => {
      assert.ok(Buffer.byteLength(JSON.stringify(b)) <= 65536);
      blocks.push(b.head);
      return { hash: sha(b), sequence: blocks.length };
    },
    read: () => {
      const body = outcome(state);
      return {
        source: { publicPresentMask: Array(62).fill(false) },
        observation: {
          ledger: { gain: 1, condition54Rms: 1.4 + Math.sin(now / 6400), condition54Max: 2 },
          receipt: { h54: 2.5, h8: 1.3 },
          card: { pinStep: 60144 },
          ...(mode === 'noReturn' ? {} : { body, bodyBias: bodyBias(body) }),
        },
      };
    },
  });
  clock.start();
  for (let i = 0; i < N; i++) {
    if (i % 10 === 0) {
      now = i * 100;
      await clock.step();
      const r = clock.status().last;
      assert.ok(r);
      if (previous) assert.equal(r.previousMicroHash, previous);
      const { receiptSha256, ...content } = r;
      assert.equal(sha(content), receiptSha256);
      previous = receiptSha256;
      assert.equal(r.committedHebbianTokenWrites, 0);
    }
    const n = runtime.snapshot().state,
      c = assembleConditionVector({ dimensions: 62, her54: n.map((x) => x ?? 0) });
    const v = { n, c, mask: c.map((_, j) => j < 18 && Number.isFinite(n[j])) };
    frozen ??= v;
    const input =
      mode === 'frozen'
        ? frozen
        : mode === 'zero'
          ? { n: n.map(() => 0), c: c.map(() => 0), mask: v.mask }
          : mode === 'shuffled'
            ? { n: rotate(n), c: rotate(c), mask: rotate(v.mask) }
            : v;
    state = advance(state, { ...input, learn: mode !== 'noLearning' });
    if (state.elapsed === 1) trace.push(signature(outcome(state)));
    if (![state.x, state.y, state.energy, state.z].every((x) => x >= 0 && x <= 1)) collisions++;
    assert.ok(Object.values(state.weights).every((w) => Math.abs(w) <= 1));
  }
  clock.pause();
  const names = trace.map((a) => a[1]);
  assert.equal(collisions, 0);
  assert.equal(clock.status().executed, N / 10);
  assert.equal(clock.status().persisted, N / 10);
  return {
    ticks: N,
    decisions: names.length,
    unique: new Set(names).size,
    coverage: outcome(state).coverage,
    repeatRate: +(names.slice(1).filter((a, i) => a === names[i]).length / (names.length - 1)).toFixed(4),
    collisions,
    updates: state.updates,
    folds: blocks.length,
    head: previous,
    traceHash: sha(trace),
    trace,
    weights: state.weights,
  };
}
const runs = {};
for (const mode of ['closed', 'noReturn', 'frozen', 'shuffled', 'zero', 'noLearning']) {
  const r = await simulate(mode);
  if (mode !== 'closed')
    assert.notDeepEqual(
      r.trace.map((t) => t[1]),
      runs.closed.trace.map((t) => t[1]),
    );
  runs[mode] = r;
}
const same = await simulate('closed');
assert.deepEqual(same, runs.closed);
const restored = initial(JSON.parse(JSON.stringify(same.weights)));
assert.deepEqual(restored.weights, same.weights);
const probes = (weights) =>
  Array.from(
    { length: 100 },
    (_, i) =>
      choose(
        { ...initial(weights), decisions: i },
        { n: Array.from({ length: 54 }, (_, j) => Math.sin((i + 1) * (j + 1))) },
      ).action,
  );
const pre = probes({}),
  after = probes(restored.weights),
  control = probes(runs.noLearning.weights);
assert.deepEqual(control, pre);
const changed = after.filter((a, i) => a !== pre[i]).length;
assert.ok(changed > 0);
const positive = advance(advance(initial()), { event: { kind: 'rate', value: 1 } });
const negative = advance(advance(initial()), { event: { kind: 'rate', value: -1 } });
assert.ok(positive.weights.walk > negative.weights.walk);
const result = {
  scope: 'SIMULATED deterministic 10 Hz, no device, no language model',
  sequence,
  matched: { changed, controlChanged: 0, total: 100 },
  runs,
};
console.log(JSON.stringify(result));
