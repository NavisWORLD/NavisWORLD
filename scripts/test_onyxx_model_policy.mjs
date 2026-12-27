import assert from 'node:assert/strict';
import { createDeviceModelProfile, estimateModelMB, estimatePeakMB, modelBlockReason, modelLoadWarning, modelLoadAttempts, measuredVariantCandidates, modelModeLabel, modelMode, modelShelfOrder, foldContextLines, estimateContextTokens, CONTEXT_CAPS, memoryGovernorPlan, needsPeakWarning, peakBudgetMB, defaultResidentModel, decompressFoldedPages, peakPlanMB, teacherGenerationPlan } from '../docs/onyxx-model-policy.mjs';
import { compareLedgerRows } from '../docs/zeref-brain/git-sync.mjs';

const iphone = createDeviceModelProfile({ isIOS: true, hasWebGPU: false, deviceMemory: 6 });
assert.equal(iphone.constrained, true);
assert.equal(iphone.maxModelMB, 300);
const small = { params: 135e6, sizeMB: 182 };
assert.equal(estimateModelMB(small), 182);
assert.equal(modelBlockReason(small, iphone), '');
const smol360 = { name: 'SmolLM2 360M', params: 360e6, sizeMB: 369 };
// Oversized estimates warn before inspection; the measured preflight admits only fitting variants.
assert.match(modelBlockReason(smol360, iphone), /above budget/);
assert.equal(modelMode(smol360, iphone), 'streaming');
assert.equal(modelMode({ params: 500e6, sizeMB: 786 }, iphone), 'streaming');
assert.equal(modelMode({ sizeMB: 3043 }, iphone), 'slow');
assert.equal(modelMode(small, iphone), 'resident');
assert.ok(estimatePeakMB(smol360) > 369);
assert.match(modelLoadWarning(smol360, iphone), /above budget/);
assert.match(modelLoadWarning({ params: 500e6, sizeMB: 786 }, iphone), /above budget/);
assert.match(modelBlockReason({ sizeMB: 99999 }, iphone), /above budget/);
assert.match(modelBlockReason({}, iphone), /above budget/);
// Shelf order: SmolLM2 class first, then resident, chat, smaller.
const ordered = modelShelfOrder([
  { name: 'Qwen2.5 0.5B', kind: 'base', sizeMB: 786 },
  { name: 'Tiny base', kind: 'base', sizeMB: 29 },
  { name: 'SmolLM2 360M', kind: 'base', sizeMB: 369 },
  { name: 'SmolLM2 135M Instruct', kind: 'chat', sizeMB: 182 },
], iphone).map((m) => m.name);
assert.deepEqual(ordered.slice(0, 2), ['Tiny base', 'SmolLM2 135M Instruct']);
// Default iOS path: ONE smallest attempt, no retry storm at the peak.
assert.deepEqual(modelLoadAttempts(small, iphone), [{ dtype: 'q4', device: 'wasm' }]);
assert.deepEqual(modelLoadAttempts(small, iphone, ['q4', 'q2'], { q4: 90000000, q2: 50000000 }),
  [{ dtype: 'q2', device: 'wasm' }]);
// Streaming tries the smallest published quantization first.
assert.equal(modelLoadAttempts(smol360, iphone)[0].dtype, 'q1');

const desktop = createDeviceModelProfile({ hasWebGPU: true, deviceMemory: 16 });
assert.equal(desktop.maxModelMB, 4096);
// Unknown size streams smallest first; every published path is attempted.
assert.deepEqual(modelLoadAttempts({ webgpuOnly: true }, desktop), [
  { dtype: 'q1f16', device: 'webgpu' },
  { dtype: 'q1', device: 'webgpu' },
  { dtype: 'q2f16', device: 'webgpu' },
  { dtype: 'q2', device: 'webgpu' },
  { dtype: 'q4f16', device: 'webgpu' },
  { dtype: 'q4', device: 'webgpu' },
  { dtype: 'fp16', device: 'webgpu' },
  { dtype: 'q1', device: 'wasm' },
  { dtype: 'q2', device: 'wasm' },
  { dtype: 'q4', device: 'wasm' },
  { dtype: 'q8', device: 'wasm' },
  { dtype: 'int8', device: 'wasm' },
  { dtype: 'uint8', device: 'wasm' },
  { dtype: 'bnb4', device: 'wasm' },
  { dtype: 'fp32', device: 'webgpu' },
  { dtype: 'fp32', device: 'wasm' },
  { dtype: 'auto', device: 'wasm' },
]);

const desktopCpu = createDeviceModelProfile({ hasWebGPU: false, deviceMemory: 8 });
assert.deepEqual(modelLoadAttempts({ webgpuOnly: true }, desktopCpu), [
  { dtype: 'q1', device: 'wasm' },
  { dtype: 'q2', device: 'wasm' },
  { dtype: 'q4', device: 'wasm' },
  { dtype: 'q8', device: 'wasm' },
  { dtype: 'int8', device: 'wasm' },
  { dtype: 'uint8', device: 'wasm' },
  { dtype: 'bnb4', device: 'wasm' },
  { dtype: 'fp32', device: 'wasm' },
  { dtype: 'auto', device: 'wasm' },
]);
assert.equal(modelLoadWarning({ params: 135e6, sizeMB: 182 }, iphone), '');

const mobileGpu = createDeviceModelProfile({ isIOS: true, hasWebGPU: true, deviceMemory: null });
assert.deepEqual(modelLoadAttempts(small, mobileGpu), [{ dtype: 'q4f16', device: 'webgpu' }]);
assert.deepEqual(modelLoadAttempts({}, desktop).slice(0, 2), [
  { dtype: 'q1f16', device: 'webgpu' },
  { dtype: 'q1', device: 'webgpu' },
]);

assert.deepEqual(modelLoadAttempts(small, iphone, ['q8']), []);
assert.deepEqual(modelLoadAttempts(small, iphone, ['fp32']), []);
assert.deepEqual(modelLoadAttempts(small, mobileGpu, ['q2f16', 'q1', 'fp32']), [{ dtype: 'q2f16', device: 'webgpu' }]);
assert.deepEqual(modelLoadAttempts(small, desktop, ['q4f16', 'q8']), [
  { dtype: 'q4f16', device: 'webgpu' },
  { dtype: 'q8', device: 'wasm' },
]);
const event = (hash) => ({ hash });
assert.equal(compareLedgerRows([event('a')], [event('a')]), 'equal');
assert.equal(compareLedgerRows([event('a'), event('b')], [event('a')]), 'push');
assert.equal(compareLedgerRows([event('a')], [event('a'), event('b')]), 'pull');
assert.equal(compareLedgerRows([event('a'), event('x')], [event('a'), event('b')]), 'diverged');

// Folded context tokenizer optimizer: bounded resident, dropped 0.
const many = Array.from({ length: 40 }, (_, i) => 'line ' + i + ' ' + 'word '.repeat(80));
const foldedSlow = foldContextLines(many, 'slow');
assert.equal(foldedSlow.receipt.dropped, 0);
assert.ok(foldedSlow.receipt.foldedLines > 0);
assert.match(foldedSlow.lines[0], /extractive digest, compression labelled/);
assert.ok(foldedSlow.receipt.residentTokensEstimate <= CONTEXT_CAPS.slow.residentTokens + 300);
assert.equal(foldedSlow.receipt.replyTokenCap, 64);
const foldedResident = foldContextLines(['short line'], 'resident');
assert.deepEqual(foldedResident.lines, ['short line']);
assert.equal(foldedResident.receipt.foldedLines, 0);
assert.equal(estimateContextTokens('12345678'), 2);
const plan = memoryGovernorPlan({ sizeMB: 3043 }, iphone);
assert.equal(plan.mode, 'slow'); assert.equal(plan.chunkBytes, 4*1024*1024);
assert.equal(plan.decompressPagesResident, 1); assert.equal(plan.modelsResident, 1);
assert.equal(plan.dropped, 0); assert.equal(plan.lifetimeCeiling, null);
assert.ok(plan.chunkCount > 700); assert.ok(plan.peakMB > 3043);
assert.equal(peakBudgetMB(iphone), 450);
// SmolLM2 135M shelf size 182 MB: peak plan 438 MB inside the 450 MB
// iOS budget, 12 MB headroom, one model resident.
const smol135 = { name: 'SmolLM2 135M Instruct', sizeMB: 182 };
assert.equal(estimatePeakMB(smol135), 438);
assert.equal(peakPlanMB(smol135, iphone).headroomMB, 12);
assert.equal(peakPlanMB(smol135, iphone).fitsWithoutWarning, true);
assert.equal(modelLoadAttempts(smol135, iphone).length, 1);
assert.equal(needsPeakWarning(smol360, iphone), true); // peak plan counts page plus session
assert.equal(peakPlanMB(small, iphone).fitsWithoutWarning, true);
assert.ok(peakPlanMB(small, iphone).headroomMB >= 0);
assert.equal(peakPlanMB(small, iphone).modelsResident, 1);
assert.equal(peakPlanMB(small, iphone).dropped, 0);
const hugeLine = foldContextLines(['x'.repeat(100000)], 'slow');
assert.ok(hugeLine.receipt.residentTokensEstimate <= CONTEXT_CAPS.slow.residentTokens + 8);
assert.equal(hugeLine.receipt.dropped, 0);
assert.equal(defaultResidentModel([smol360, small], iphone), small);
assert.ok(modelLoadAttempts(smol360, iphone).length <= 3);
assert.equal([...decompressFoldedPages(many, 'slow')].every((x) => x.dropped === 0 && x.residentPages === 1), true);
// Buried salient facts survive folding; resident cap is strict.
{
  const buried = [];
  for (let i = 0; i < 200; i++) buried.push('filler ' + i + ' ' + 'word '.repeat(30));
  buried.push('The secret word is moonflower.');
  buried.push('I am Zeref and Cory is my person.');
  for (let i = 0; i < 20; i++) buried.push('recent filler ' + i + ' ' + 'word '.repeat(30));
  const foldedBuried = foldContextLines(buried, 'slow', { query: 'secret word who are you' });
  assert.equal(foldedBuried.receipt.accountingOk, true);
  assert.equal(foldedBuried.receipt.dropped, 0);
  assert.ok(foldedBuried.receipt.residentTokensEstimate <= CONTEXT_CAPS.slow.residentTokens,
    'resident estimate inside cap, got ' + foldedBuried.receipt.residentTokensEstimate);
  assert.ok(foldedBuried.lines.join('\n').includes('moonflower'), 'teacher digest carries secret');
  assert.ok(foldedBuried.lines.join('\n').includes('Cory is my person'), 'teacher digest carries identity');
}
console.log('Onyxx model policy: measured preflight refusal, resident/streaming/slow modes, governor peak, SmolLM2-first order, smallest-first streaming attempts, fp32 last resort passed. Git memory sync: append-only prefix and fork checks passed.');

// Math teacher shape ported behind glass: complete candidate room,
// sampled decoding, hard wall clock, never the old 180 second hang.
const teacher360 = teacherGenerationPlan({ name: 'SmolLM2 360M Instruct', params: 360e6, sizeMB: 273 }, iphone, { light: true });
assert.equal(teacher360.maxNewTokens, 48);
assert.equal(teacher360.timeoutMs, 45000);
assert.equal(teacher360.greedy, false);
assert.equal(teacher360.temperature, 0.7);
assert.equal(teacher360.topP, 0.9);
assert.equal(teacher360.promptMode, 'compact');

assert.doesNotMatch(modelModeLabel('resident'),/fits.*comfortably/i);
const variants={q4:{complete:true,bytes:90e6},q8:{complete:true,bytes:30e6},fp32:{complete:false,bytes:1},auto:{complete:true,bytes:1}};
assert.deepEqual(measuredVariantCandidates(iphone,variants).map(x=>x.dtype),['q8','q4']);
assert.deepEqual(measuredVariantCandidates(mobileGpu,variants).slice(0,2).map(x=>x.device),['webgpu','wasm']);
