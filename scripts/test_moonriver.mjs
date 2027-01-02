import assert from 'node:assert/strict';
import { initial, choose } from '../docs/zeref-brain/body.mjs?v=trail4-span5-star6-river7';
import { step, describe, createSpace, fly } from '../docs/pocket/space.mjs?v=trail4-span5-star6-river7';
import { brook } from '../docs/pocket/trails.mjs';
import { gaussian, density, drift } from '../docs/pocket/river.mjs';
import { createOnyxxRuntime } from '../docs/onyxx-physics-runtime.mjs';
assert.equal(gaussian(0, 0.08), 1);
assert.ok(Math.abs(gaussian(0.08, 0.08) - Math.exp(-0.5)) < 1e-10);
const w = createSpace(),
  dry = createSpace();
const first = initial();
const target = { ...w.river.fish[0] };
const wet = step(w, first, { event: { kind: 'tap', ...target } });
const control = step(dry, first, {});
assert.equal(wet.action, 'look');
assert.ok(w.river.fish[0].shy > dry.river.fish[0].shy);
assert.ok(density(w.river, target.x, target.y) > 0.8);
assert.ok(!density(dry.river, target.x, target.y));
const matched = initial();
const before = choose(matched, { wake: 0 }),
  after = choose(matched, { wake: 0.9 });
assert.notEqual(after.action, before.action);
assert.equal(choose(matched, { wake: 0.9, phase: 'speak', shoal: { near: true } }).action, 'speak');
assert.equal(choose({ ...matched, energy: 0.04 }, { wake: 0.9, shoal: { near: true } }).action, 'rest');
for (let i = 0; i < 75; i++) drift(w, first, { kind: 'toy', x: 0.32, y: brook(0.32) });
assert.equal(w.river.tail.length, 6);
const demo = createSpace();
let s = step(demo, first, { event: { kind: 'river' } });
assert.equal(s.goal.kind, 'shoal');
assert.ok(fly(demo, 1));
for (let i = 0; i < 27; i++) s = step(demo, s, {});
assert.equal(demo.river.id, 1);
assert.equal(demo.river.seek, 0);
function run(mode) {
  const w = createSpace(),
    runtime = createOnyxxRuntime(),
    frozen = runtime.snapshot().state.slice();
  let s = initial(),
    contacts = 0,
    pursuits = 0,
    play = 0,
    peak = 0,
    repeats = 0,
    decisions = 0;
  const actions = new Set(),
    places = new Set(),
    trace = [],
    sequence = [];
  let prior = null;
  for (let t = 0; t < 3000; t++) {
    const n = mode === 'zero' ? Array(54).fill(0) : mode === 'frozen' ? frozen : runtime.snapshot().state;
    s = step(w, s, { n: mode === 'shuffled' ? n.slice().reverse() : n });
    const o = describe(w, s);
    const q = o.outcome.world.stream;
    if (t % 10 === 0) runtime.advanceMicro({ body: o.outcome, bodyBias: o.bias });
    assert.ok(q.pressure >= 0 && q.pressure <= 1 && q.splash >= 0 && q.splash <= 1);
    assert.ok(q.speedMps > 0 && q.speedMps < 1.42 && Math.abs(o.bias) <= 0.35);
    assert.ok(w.river.tail.length <= 6);
    for (const f of w.river.fish) assert.ok(f.x >= 0 && f.x <= 1 && Math.abs(f.y - brook(f.x)) <= 0.026);
    assert.ok(!('river' in w.memory));
    peak = Math.max(peak, w.river.tail.length);
    if (q.splash) contacts++;
    if (q.following && s.elapsed === 1) {
      pursuits++;
      if (s.action === 'play') play++;
    }
    if (s.elapsed === 1) {
      repeats += Number(prior === s.action);
      decisions++;
      prior = s.action;
    }
    if (q.splash || (q.following && s.elapsed === 1))
      trace.push([t, w.memory.at, s.action, q.pressure, q.splash]);
    places.add(w.memory.at);
    actions.add(s.action);
    sequence.push(s.action);
  }
  return {
    sequence,
    stats: {
      mode,
      contacts,
      pursuits,
      play,
      peak,
      decisions,
      repeats,
      places: places.size,
      actions: actions.size,
    },
    trace,
  };
}
const live = run('live');
assert.ok(live.stats.contacts > 0 && live.stats.pursuits > 0);
console.log(
  JSON.stringify({
    ticks: 3000,
    units: '10 Hz SIMULATED',
    matched: [before.action, after.action],
    ...live.stats,
    trace: live.trace,
  }),
);
for (const mode of ['zero', 'frozen', 'shuffled']) {
  const { sequence, stats } = run(mode);
  const changes = sequence.filter((x, i) => x !== live.sequence[i]).length;
  assert.ok(changes > 0);
  console.log(JSON.stringify({ ...stats, changes }));
}
