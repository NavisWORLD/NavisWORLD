// Same 10 Hz state and HER54 recurrence as Call. No browser actions or durable writes.
import assert from 'node:assert/strict';
import {
  cross,
  reverse,
  createSpace,
  fly,
  locate,
  step,
  nextShore,
  describe,
  restore,
  limits,
  places,
} from '../docs/pocket/space.mjs?v=trail4-span5-star6-river7';
import { initial } from '../docs/zeref-brain/body.mjs?v=trail4-span5-star6-river7';
import { createOnyxxRuntime } from '../docs/onyxx-physics-runtime.mjs';
import { walkway } from '../docs/pocket/bridge-mesh.mjs';
import { Scene } from '../docs/robot/vendor/three.module.min.js';
const scene = new Scene(),
  show = walkway(scene);
const locked = createSpace({ at: 3 });
assert.equal(nextShore(locked.memory), 0);
for (const id of [-1, 3, 4, 99, null]) assert.equal(cross(locked, id), false);
let completed = 0,
  ticks = 0,
  peak = 0,
  rested = 0,
  frames = 0,
  overlap = 0;
const trace = [];
for (let at = 0; at < places.length; at++)
  for (let k = 0; k < 25; k++) {
    const w = createSpace({ at, blooms: 1023 }),
      r = createOnyxxRuntime();
    const dest = nextShore(w.memory);
    let s = { ...initial(), x: ((k % 5) + 0.5) / 5, y: (Math.floor(k / 5) + 0.5) / 5, energy: k ? 0.82 : 0 };
    assert.ok(cross(w));
    assert.ok(!fly(w, dest) && !cross(w));
    show(w.bridge);
    assert.equal(scene.children.length, 2);
    for (const mesh of scene.children) assert.ok(mesh.count <= mesh.instanceMatrix.count);
    let read = false,
      rest = false;
    for (let t = 0; t < 400; t++) {
      const n = r.snapshot().state;
      s = step(w, s, { n });
      if (s.action === 'rest') rest = true;
      const o = describe(w, s);
      assert.equal(o.outcome.label, 'SIMULATED');
      assert.ok(Math.abs(o.bias) <= 0.35 && locate(w, s).every(Number.isFinite));
      if (t % 10 === 0) r.advanceMicro({ body: o.outcome, bodyBias: o.bias });
      if (at === 0 && k === 12 && (s.elapsed === 1 || s.contact === 'landing'))
        trace.push([t, s.action, o.outcome.world.surface, s.x, s.y, s.energy, o.bias]);
      ticks++;
      if (w.bridge?.active) {
        assert.equal(w.memory.at, at);
        assert.equal(s.y, 0.5);
        assert.ok(s.x >= 0 && s.x <= 1 && s.energy >= 0 && s.energy <= 1);
        assert.equal(o.outcome.world.surface, 'bridge');
        frames++;
        read = true;
      } else
        for (const obj of limits(w.memory.at))
          overlap = Math.max(overlap, obj.r - Math.hypot(s.x - obj.x, s.y - obj.y));
      if (!w.bridge) {
        assert.equal(w.memory.at, dest);
        assert.equal(s.contact, 'landing');
        assert.ok(restore(w.memory).visited & (1 << dest));
        completed++;
        peak = Math.max(t + 1, peak);
        break;
      }
    }
    assert.ok(read && !w.bridge);
    if (!k) {
      assert.ok(rest);
      rested++;
    }
    show(null);
    assert.ok(scene.children.every((mesh) => !mesh.visible));
  }
assert.ok(overlap < 1e-7);
const w = createSpace();
cross(w);
let s = initial(),
  rev = false,
  paused = false;
for (let t = 0; t < 220; t++) {
  if (w.bridge?.active && s.x > 0.34 && !rev) {
    for (let j = 0; j < 10; j++) s = step(w, s, { phase: 'speak' });
    assert.equal(s.action, 'speak');
    paused = true;
    reverse(w);
    rev = true;
  }
  s = step(w, s, {});
  if (!w.bridge) break;
}
assert.ok(rev && paused && !w.bridge && w.memory.at === 0 && w.memory.visited === 1);
console.log(
  JSON.stringify({ completed, ticks, peak, rested, frames, overlap, turnedBack: rev, speech: paused, trace }),
);
// No events. Only the existing body-return channel is present in this sparse fixture.
function wander(feedback) {
  const r = createOnyxxRuntime(),
    world = createSpace();
  let p = initial(),
    crossings = 0,
    bridgeTicks = 0,
    landings = 0;
  const path = [],
    actions = [];
  for (let t = 0; t < 2400; t++) {
    const hadBridge = !!world.bridge;
    p = step(world, p, { n: r.snapshot().state });
    const o = describe(world, p);
    if (t % 10 === 0) r.advanceMicro(feedback ? { body: o.outcome, bodyBias: o.bias } : {});
    if (!hadBridge && world.bridge) {
      crossings++;
      path.push([t, 'bridge', world.bridge.to]);
    }
    if (world.flight?.step === 1) path.push([t, 'flight', world.flight.to]);
    if (world.bridge?.active) bridgeTicks++;
    if (hadBridge && p.contact === 'landing') landings++;
    actions.push(p.action);
  }
  return { crossings, bridgeTicks, landings, path, actions };
}
const { actions, ...closed } = wander(true),
  { actions: control, ...open } = wander(false);
const changed = actions.filter((a, i) => a !== control[i]).length;
assert.ok(closed.crossings > 0 && closed.landings > 0 && changed > 0);
console.log(JSON.stringify({ closed, open, changed }));
