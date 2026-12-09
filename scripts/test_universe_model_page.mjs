import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../docs/universe-model.html', import.meta.url), 'utf8');
for (const label of ['2D', '4D', '8D', '12D', '42D', '54D']) {
  assert.ok(page.includes(label), 'Missing dimensional layer ' + label);
}
for (const equation of [
  'B₂(t) = fundamental 2D state',
  'B₄(t) = F₄(B₂(t), ΔB₂(t), context)',
  'S₈(t) = F₈(B₂(t), B₄(t))',
  'X₅₄(t) = [ X₁₂(t) || X₄₂(t) ]',
  'N(t+1) = sin(p · N(t) + u(t))',
]) assert.ok(page.includes(equation), 'Missing explicit equation: ' + equation);
assert.ok(page.includes('heartbeat-observatory.html'), 'Missing live telemetry link');
assert.ok(page.includes('exact eight components and generation rule remain an open mathematical definition'));
assert.ok(!page.includes('\u2014'), 'Em dash is not allowed in project source');
console.log('Universe model page: dimensional layers, equations, telemetry link, and open-definition guard passed.');
