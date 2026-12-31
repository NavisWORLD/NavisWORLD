import assert from 'node:assert/strict';
import { camera } from '../docs/moon-valley.mjs';
import { initial, advance } from '../docs/zeref-brain/body.mjs';
let maxError = 0,
  rays = 0;
for (const [w, h] of [
  [320, 568],
  [390, 844],
  [844, 390],
  [1280, 800],
])
  for (const pan of [-1, -0.5, 0, 0.5, 1])
    for (const zoom of [0.76, 1, 1.12]) {
      for (let i = 0; i <= 10; i++)
        for (let j = 0; j <= 10; j++) {
          const actor = { x: i / 10, y: j / 10 };
          const view = camera(w, h, pan, zoom, (actor.x - 0.5) * 1.25, actor);
          const [u, v, d] = view.project(actor);
          const margin = Math.min(0.225, (0.14 * h) / w, 120 / w) * Math.min(1.12, (7.4 * zoom) / d);
          assert.ok(u > margin && u < 1 - margin && v > 0 && v < 1);
          const hit = view.pick(u, v);
          maxError = Math.max(maxError, Math.hypot(hit.x - actor.x, hit.y - actor.y));
          rays++;
        }
    }
assert.ok(maxError < 0.0001, maxError);
let body = advance(initial(), { event: { kind: 'bed', x: 0.25, y: 0.74 } });
for (let i = 0; i < 55 && body.action !== 'rest'; i++) body = advance(body);
assert.equal(body.action, 'rest');
assert.equal(body.contact, 'bed');
console.log(JSON.stringify({ rays, maxError, restTick: body.tick }));
