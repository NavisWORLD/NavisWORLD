import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../docs/universe-model.html', import.meta.url), 'utf8');
for (const label of ['4D', '8D', '11D', '12D', '42D', '54D']) {
  assert.ok(page.includes(label), 'Missing CST dimensional layer ' + label);
}
for (const definition of [
  'mass-energy density, golden-ratio scaling, chaos parameter',
  'three velocity components, time, and integrated trajectory',
  'cosmic energy',
  'connectivity / synchronization phase',
  'entity-specific, dimensionless internal state',
]) assert.ok(page.includes(definition), 'Missing paper-defined dimension: ' + definition);
for (const equation of [
  'state(t+1) = F(state(t), input(t), memory(t), neighbors(t), coupling(t), dynamics(t))',
  'ψᵢ = (kineticᵢ + synapticᵢ + gravitationalᵢ + informationalᵢ) / V₁₂D',
  'X₅₄(t) = [ X₁₂(t) || X₄₂(t) ]',
  'memory(t+1) = append(memory(t), event(t))',
]) assert.ok(page.includes(equation), 'Missing published equation: ' + equation);
assert.ok(page.includes('heartbeat-observatory.html'), 'Missing live telemetry link');
assert.ok(page.includes('CST_2026.md'), 'Missing CST source link');
assert.ok(page.includes('CST_Formula_Explanation.markdown'), 'Missing formula source link');
assert.ok(page.includes('hypothesis-generating construct'));
assert.ok(!page.includes('\u2014'), 'Em dash is not allowed in project source');
console.log('Universe model page: 4D/8D/11D/12D progression, HER54 wiring, telemetry, and evidence boundary passed.');
