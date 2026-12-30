import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  HER54_RECEIPT_FRESH_MS, HER54_CYCLE_FRESH_MS,
  evaluateHer54Receipt, evaluateHer54Cycle,
} from '../docs/zeref-brain/her54-status.mjs';
import { her54ColumnsNote, assembleConditionVector } from '../docs/zeref-brain/conditioning.mjs';

const now = Date.parse('2026-12-27T03:40:00Z');
const receipt = (ageMs, phase2 = 'PASS', schema = 'onyxx-her54-receipt/v1') => ({
  schema,
  generated_at_utc: new Date(now - ageMs).toISOString(),
  phase2: { status: phase2 },
});

// Fresh inside the 30 minute page bound, stale past it, never fresh
// on a failed phase2, a wrong schema, or a future stamp.
assert.equal(evaluateHer54Receipt(receipt(6 * 60000), now).status, 'fresh');
assert.match(evaluateHer54Receipt(receipt(6 * 60000), now).label, /FRESH/);
assert.equal(evaluateHer54Receipt(receipt(HER54_RECEIPT_FRESH_MS), now).fresh, true);
assert.equal(evaluateHer54Receipt(receipt(HER54_RECEIPT_FRESH_MS + 1000), now).status, 'stale');
assert.match(evaluateHer54Receipt(receipt(2 * 3600000), now).label, /STALE/);
assert.equal(evaluateHer54Receipt(receipt(60000, 'FAIL'), now).fresh, false);
assert.equal(evaluateHer54Receipt(receipt(60000, 'PASS', 'other/v1'), now).status, 'invalid');
assert.equal(evaluateHer54Receipt(receipt(-60000), now).fresh, false);
assert.equal(evaluateHer54Receipt(null, now).status, 'unavailable');
assert.equal(evaluateHer54Receipt({}, now).status, 'invalid');

// Cycle bound matches the meta cadence contract, stale_after_s 900.
assert.equal(HER54_CYCLE_FRESH_MS, 900000);
assert.equal(evaluateHer54Cycle(new Date(now - 12 * 60000).toISOString(), now).fresh, true);
assert.equal(evaluateHer54Cycle(new Date(now - 16 * 60000).toISOString(), now).status, 'stale');
assert.equal(evaluateHer54Cycle('not a date', now).status, 'unavailable');

// Columns 0-17 note reads the served pin norms, DERIVED, no live
// flag invented: the manifest carries norms for these slots and no
// her54 live flag.
const manifest = JSON.parse(fs.readFileSync('docs/zeref-brain/manifest.json', 'utf8'));
assert.equal(manifest.conditioning.dimensions, 62);
const note = her54ColumnsNote(manifest);
assert.match(note, /columns 0-17 are trained live/);
assert.match(note, /DERIVED/);
assert.ok(manifest.conditioning.cond_in_column_norms.slots_0_11 > 0);
assert.ok(manifest.conditioning.cond_in_column_norms.slots_12_17 > 0);

// Assembled cond62 keeps HER54 slots 0-17 and zeroes gated blocks.
const her54 = Array.from({ length: 54 }, (_, i) => (i - 27) / 54);
const out = assembleConditionVector({ dimensions: 62, her54 });
assert.equal(out.length, 62);
assert.deepEqual(out.slice(0, 18), her54.slice(0, 18).map((v) => Math.fround(v)));
assert.ok(out.slice(18).every((v) => v === 0));

// Surface parity: Create light area, main Create area, Onyxx
// console and the HER54 panel all use the shared bounds or words.
const liveMath = fs.readFileSync('docs/live-math.html', 'utf8');
assert.match(liveMath, /her54-status\.mjs/);
assert.match(liveMath, /HER54 0-17 norm/);
assert.ok(!liveMath.includes("stat(light,'HER54','54 bounded values')"));
const index = fs.readFileSync('docs/index.html', 'utf8');
assert.match(index, /id="her54-create-stat"/);
const chat = fs.readFileSync('docs/chat.js', 'utf8');
assert.match(chat, /her54-status\.mjs/);
assert.match(chat, /her54-create-stat/);
const panel = fs.readFileSync('docs/onyxx-her54.js', 'utf8');
assert.match(panel, /const FRESH_MS = 15 \* 60 \* 1000/);
const consoleJs = fs.readFileSync('docs/onyxx-console.js', 'utf8');
assert.match(consoleJs, /HER54_RECEIPT_FRESH_MS|30 \* 60000/);
assert.match(consoleJs, /FRESH/);

console.log('HER54 receipt and cycle freshness, columns 0-17 note, cond62 assembly and surface parity passed.');
