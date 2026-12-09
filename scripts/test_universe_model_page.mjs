import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../docs/universe-model.html', import.meta.url), 'utf8');
for (const label of ['11D', '12D', '42D', '54D', 'ψ']) {
  assert.ok(page.includes(label), 'Missing CST architecture element ' + label);
}
for (const equation of [
  'state(t+1) = F(state(t), input(t), memory(t), neighbors(t), coupling(t), dynamics(t))',
  'ψᵢ = (kineticᵢ + synapticᵢ + gravitationalᵢ + informationalᵢ) / V₁₂D',
  'X₅₄(t) = [ X₁₂(t) || X₄₂(t) ]',
  'memory(t+1) = append(memory(t), event(t))',
]) assert.ok(page.includes(equation), 'Missing published equation: ' + equation);
assert.ok(page.includes('heartbeat-observatory.html'), 'Missing live telemetry link');
assert.ok(page.includes('docs/CST_2026.md') || page.includes('CST_2026.md'), 'Missing CST source link');
assert.ok(page.includes('CST_Formula_Explanation.markdown'), 'Missing formula source link');
assert.ok(page.includes('informational contribution is a hypothesis-generating construct'));
assert.ok(!page.includes('\u2014'), 'Em dash is not allowed in project source');
console.log('Universe model page: published CST state, formula, HER54 wiring, telemetry, and evidence boundary passed.');
