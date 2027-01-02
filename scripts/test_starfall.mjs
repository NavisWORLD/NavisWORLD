import assert from 'node:assert/strict';
import { createSpace, restore, step, describe } from '../docs/pocket/space.mjs?v=trail4-span5-star6-river7';
import { initial } from '../docs/zeref-brain/body.mjs?v=trail4-span5-star6-river7';
import { sites, observeStars, collect, constellation } from '../docs/pocket/starfall.mjs';
assert.equal(restore({ at: 0, visited: 1 }).stars, 0);
assert.equal(restore({ visited: 1, stars: 31 }).stars, 1);
assert.equal(restore({ visited: 31, stars: -1 }).stars, 0);
const trace = [];
let memory = { visited: 31 };
for (let at = 0; at < 5; at++) {
  const w = createSpace({ ...memory, at });
  const near = { ...initial(), ...sites[at] };
  collect(w, near, observeStars(w));
  assert.equal(w.memory.stars, memory.stars ?? 0);
  const air = createSpace({ at });
  air.skyAge = 58;
  collect(air, { ...near, z: 0.1 }, observeStars(air));
  assert.equal(air.memory.stars, 0);
  let s = initial();
  for (let t = 0; t < 300 && !observeStars(w).local; t++) {
    s = step(w, s, {});
    if (t < 57) assert.ok(!observeStars(w).local);
  }
  assert.equal(s.contact, 'starlight');
  assert.equal(s.z, 0);
  assert.ok(Math.hypot(s.x - sites[at].x, s.y - sites[at].y) <= 0.12);
  const world = describe(w, s).outcome.world;
  trace.push({ at, tick: w.clock, action: s.action, stars: world.stars, stage: world.evolution });
  assert.equal(world.stars, at + 1);
  const before = s.energy;
  collect(w, s, observeStars(w));
  assert.equal(s.energy, before);
  memory = restore(JSON.parse(JSON.stringify(w.memory)));
  assert.equal(memory.stars, (1 << (at + 1)) - 1);
}
assert.equal(constellation(memory).stage, 3);
function compare(action, stars) {
  const s = { ...initial(), energy: 0.4, remaining: 5, phase: null, action, goal: { x: 0.98, y: 0.5 } };
  const w = createSpace({ stars, visited: 31 });
  const next = step(w, s, { phase: null });
  assert.equal(next.action, action);
  return action === 'run' ? Math.hypot(next.dx, next.dy) : next.energy - s.energy;
}
const speed = compare('run', 7) / compare('run', 3);
const gain = compare('rest', 31) / compare('rest', 15);
assert.ok(Math.abs(speed - 1.16) < 1e-8 && Math.abs(gain - 1.35) < 1e-8);
const guided = createSpace();
guided.skyAge = 58;
const aim = step(guided, initial(), { event: { kind: 'star', x: 1, y: 1 } });
assert.equal(aim.target.x, sites[0].x);
assert.equal(aim.target.y, sites[0].y);
console.log(JSON.stringify({ simulation: 'Starfall V6', trace, speed, gain }));
const chase = createSpace();
let cat = initial();
cat = step(chase, cat, { event: { kind: 'toy', x: cat.x, y: cat.y } });
assert.equal(cat.action, 'play');
cat = step(chase, cat, { event: { kind: 'toy', x: 0.08, y: 0.76 } });
assert.equal(cat.action, 'approach');
