import assert from 'node:assert/strict';
import { initial, stones } from '../docs/zeref-brain/body.mjs?v=pocket3';
import {
  createSpace,
  step,
  describe,
  restore,
  fly,
  locate,
  limits,
  unlocked,
  flightTicks,
} from '../docs/pocket/space.mjs';
import { createOnyxxRuntime } from '../docs/onyxx-physics-runtime.mjs';
const w = createSpace(),
  replay = [],
  counts = {},
  places = new Set();
let s = initial(),
  worst = 0,
  flight = 0,
  collisions = 0;
assert.equal(fly(w, 4), false);
assert.equal(fly(w, 999), false);
assert.equal(restore({ at: -2, visited: Infinity }).at, 0);
const runtime = createOnyxxRuntime();
for (let t = 0; t < 2400; t++) {
  if (t === 0) assert.ok(fly(w, 2));
  const event =
    t === 35 ? { kind: 'toy', ...stones[0] } : t === 100 ? { kind: 'bed', x: 0.25, y: 0.74 } : null;
  const n = runtime.snapshot().state;
  s = step(w, s, { event, n });
  const observation = describe(w, s);
  if (t % 10 === 0) runtime.advanceMicro({ body: observation.outcome, bodyBias: observation.bias });
  assert.ok(Number.isFinite(observation.bias) && Math.abs(observation.bias) <= 0.35);
  assert.ok(locate(w, s).every(Number.isFinite));
  for (const v of [s.x, s.y, s.z, s.energy, w.light, w.rain]) assert.ok(v >= 0 && v <= 1, v);
  if (w.flight) flight++;
  places.add(w.memory.at);
  for (const o of limits(w.memory.at)) worst = Math.max(worst, o.r - Math.hypot(s.x - o.x, s.y - o.y));
  if (s.contact === 'crystal' || s.contact === 'tree' || s.contact === 'rock') collisions++;
  counts[s.action] = (counts[s.action] || 0) + 1;
  if (s.elapsed === 1 || s.contact === 'landing')
    replay.push([t, s.action, w.memory.at, s.contact, +s.energy.toFixed(3), observation.bias]);
  if (t === flightTicks) assert.equal(w.memory.at, 2);
  if (t === 90) {
    assert.ok(unlocked(w.memory, 4));
    assert.deepEqual(restore(JSON.parse(JSON.stringify(w.memory))), w.memory);
  }
  if (t === 160) assert.ok(fly(w, 4));
}
assert.ok(worst < 1e-7 && collisions > 0);
assert.ok(places.size >= 3);
assert.ok(flight >= 2 * (flightTicks - 1));
console.log(
  JSON.stringify({
    scope: 'SIMULATED 10 Hz, local HER54 feedback each second, no hardware input',
    ticks: s.tick,
    places: [...places],
    flight,
    collisions,
    worstPenetration: worst,
    counts,
    replay,
  }),
);
