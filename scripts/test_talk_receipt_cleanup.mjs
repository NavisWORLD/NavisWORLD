// Contract: Talk receipts collapsed, reply prominent, log bounded.
import { readFileSync } from 'node:fs';
import assert from 'node:assert';
const chat = readFileSync(new URL('../docs/chat.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../docs/chat.css', import.meta.url), 'utf8');
const index = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
assert.ok(chat.includes("document.createElement('details')"), 'receipts use details');
assert.ok(chat.includes('receipt-details'), 'receipt details class');
assert.ok(!/receiptDetails[\s\S]{0,400}\.open\s*=\s*true/.test(chat), 'receipts collapsed by default');
assert.ok(chat.includes('MAX_LOG_NODES = 40'), 'log bounded at 40 nodes');
assert.ok(chat.includes('folded-turns'), 'old turns fold into a marker');
assert.ok(chat.includes("bubble('him', 'Zeref · ' + (autonomous?'Auto Talk · ':'') + hhmm(new Date()), r.text,{callEpoch:turnOptions.callEpoch,autoEpoch:turnOptions.autoEpoch})"), 'short prominent meta retains verbatim text and labels only autonomous turns');
assert.ok(chat.includes("receiptDetails('step ' + step.toLocaleString('en-US') + ' · receipts'"), 'step and receipts one short line');
assert.ok(chat.includes("receiptLines.push(kept.slice(3))"), 'long bank/memory/teacher summary preserved in receipt body');
assert.ok(chat.includes('TEACHER_NOT_BEAST_VOICE'), 'teacher label exact');
assert.ok(chat.includes('Teacher assist behind glass'), 'teacher behind glass');
assert.ok(chat.includes('Hebbian fast state persisted'), 'hebbian receipt preserved');
assert.ok(chat.includes('Git-ready memory event persisted'), 'memory receipt preserved');
assert.ok(chat.includes('CNS heartbeat persisted'), 'heartbeat receipt preserved');
assert.ok(chat.includes('retrieved context: '), 'context receipt preserved');
assert.ok(!chat.includes("note('That is her whole reply"), 'whole-reply red wall removed from chat flow');
assert.ok(css.includes('.receipt-details>summary'), 'summary styled tap target');
assert.ok(index.includes('chat.js?v=devicewire1'), 'chat.js cache bust');
assert.ok(chat.includes('stepSignalReceiptLine(stepEvaluation)'), 'step receipt line inside collapsed body');
assert.ok(chat.includes('frozen per turn (prefill and every decode step, not per-token dynamic)'), 'frozen contract receipted');
assert.ok(index.includes('chat.css?v=preflight1-profile2'), 'chat.css cache bust');
const models = readFileSync(new URL('../docs/onyxx-models.mjs', import.meta.url), 'utf8');
const boot = readFileSync(new URL('../docs/boot-guard.js', import.meta.url), 'utf8');
const presence = readFileSync(new URL('../docs/talking-presence.mjs', import.meta.url), 'utf8');
assert.ok(!/\?v=(teacher2|serving1|loadfix1|spark1)/.test(index + chat + boot + models + presence), 'stale cache bust tokens gone from Talk graph');
assert.ok(boot.includes('onyxx-device-compute.mjs?v=devicewire1') && presence.includes('onyxx-device-compute.mjs?v=devicewire1'), 'device compute one module instance');
assert.ok(chat.includes('serving prompt kept:'), 'final prompt kept receipt');
assert.ok(chat.includes('pendingTeacherUsed'), 'teacher candidate cleared only after generation');
assert.ok(models.includes('activeGenerationFinish'), 'unload settles in-flight teacher generation');
assert.ok(models.includes("onyxx-model-worker.js?v=galaxy4-tokenbudget"), 'model worker cache bust');
// Lane H refresh root contracts: no unbounded archive or ledger pass
// beside a resident brain, reply lands before durable appends, ORT arena
// does not retain growth across turns, decode yields on a phone.
const brainSrc = readFileSync(new URL('../docs/zeref-brain/brain.mjs', import.meta.url), 'utf8');
const coreSrc = readFileSync(new URL('../docs/zeref-brain/core.mjs', import.meta.url), 'utf8');
const gitMemorySrc = readFileSync(new URL('../docs/zeref-brain/git-memory.mjs', import.meta.url), 'utf8');
const experimentalSrc = readFileSync(new URL('../docs/zeref-brain/experimental-ledger.mjs', import.meta.url), 'utf8');
const tokenInfinitySrc = readFileSync(new URL('../docs/zeref-brain/token-infinity.mjs', import.meta.url), 'utf8');
assert.ok(chat.includes('if (!LIGHT_TALK && transcriptVerifiedRoot !== head.rootHash)'),
  'full archive hash pass deferred on phone');
assert.ok(chat.includes('residentMessages: 6') && chat.includes('folded continuity: '),
  'folded continuity wired with receipt');
assert.ok(chat.indexOf("const b = bubble('him'") < chat.indexOf('await rememberTurn('),
  'verbatim reply lands before durable appends');
assert.ok(chat.includes('yieldBetweenSteps: LIGHT_TALK'), 'phone decode yields');
assert.ok(coreSrc.includes('yieldBetweenSteps'), 'core honors decode yield');
assert.ok(brainSrc.includes('enableCpuMemArena: false') && brainSrc.includes('enableMemPattern: false'),
  'ORT arena and mem pattern off');
assert.ok(gitMemorySrc.includes('walkRecentEvents') && !gitMemorySrc.includes('openCursor()'),
  'bounded memory walks chain newest first, no hash-order cursor');
assert.ok(experimentalSrc.includes('ledgerEntriesScannedBounded')
  && experimentalSrc.includes('maxScan = 120'),
  'experimental retrieval bounded chain walk');
assert.ok(tokenInfinitySrc.includes('foldedCache') && tokenInfinitySrc.includes('residentPagesHashVerified'),
  'folded digest cached by head, resident pages verified');
assert.ok(!chat.includes('location.reload') && !boot.includes('location.reload'),
  'no reload path');
console.log('talk receipt cleanup contract PASS');
