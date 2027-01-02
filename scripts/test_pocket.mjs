import assert from 'node:assert/strict';
import { initial, stones } from '../docs/zeref-brain/body.mjs?v=trail4-span5-star6-river7';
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
} from '../docs/pocket/space.mjs?v=trail4-span5-star6-river7';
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

const { lens, stride } = await import('../docs/pocket/field.mjs');
const { spring, detour, surface, brook } = await import('../docs/pocket/trails.mjs');
let rays = 0,
  maxError = 0;
for (const pan of [-1, 0, 1])
  for (const z of [0.7, 1, 1.23])
    for (let i = 0; i <= 20; i++)
      for (let j = 0; j <= 20; j++) {
        const actor = { x: i / 20, y: j / 20 };
        const cam = lens((actor.x - 0.5) * 0.66, pan, z, 0.54, actor);
        const [u, v] = cam.project(actor);
        const hit = cam.pick(u, v);
        assert.ok(u >= 0.244 && u <= 0.756);
        maxError = Math.max(maxError, Math.hypot(hit.x - actor.x, hit.y - actor.y));
        rays++;
      }
assert.ok(maxError < 1e-12);
assert.ok(Math.abs(stride(stride(0.2, 0.084), 0.072) - stride(0.2, 0.156)) < 1e-10);
assert.equal(surface(0.3, brook(0.3)), 'brook');
assert.equal(surface(0.5, 0.66), 'moss');
const trial = createSpace();
let walker = initial(),
  jumps = 0;
const frames = [];
for (let i = 0; i < 19; i++) {
  walker = step(trial, walker, { event: i ? null : { kind: 'tap', ...spring } });
  if (walker.action === 'jump' && walker.elapsed === 1) jumps++;
  frames.push([i, walker.action, trial.floor, walker.z]);
}
assert.equal(jumps, 1);
assert.equal(trial.floor, 'spring');
assert.equal(walker.z, 0);
assert.ok(frames.some((row) => row[3] === 1));
const around = detour({ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.2 }, [{ x: 0.4, y: 0.2, r: 0.1 }]);
assert.ok(Math.abs(0.2 - around.y) > 0.1);
const tired = { ...initial(), energy: 0, x: spring.x, y: spring.y };
assert.notEqual(step({ ...createSpace(), spring: true }, tired, {}).action, 'jump');
console.log(JSON.stringify({ rays, maxError, jumps, frames }));
await import('./test_moonbridge.mjs');
await import('./test_starfall.mjs');
await import('./test_moonriver.mjs');
