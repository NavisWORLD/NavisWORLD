// Parity check for Zeref's in-browser brain (docs/zeref-brain) against the Python ground truth
// written by The-beast-box-/scripts/zeref_onnx_export.py (docs/zeref-brain/parity-reference.json).
//   npm i --no-save onnxruntime-web@1.31.1 && node tools/zeref-brain-parity.mjs
// Checks: chunk + whole-file sha256 vs manifest; JS tokenizer ids/decoding vs Python on every case;
// full pipeline (message assembly -> prompt ids -> greedy token ids -> text) vs the torch Engine,
// using ONNX Runtime Web's WASM backend with the same session options as the page.
// Verdict: a case whose assembly did not change must match the reference exactly; a case whose
// assembly changed under the token-budgeted window passes when its prompt fits the window and the
// reply is non-empty (the reference was generated from the old 6-message / 1900-byte assembly).
import * as ort from 'onnxruntime-web';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { ZerefTokenizer } from '../docs/zeref-brain/tokenizer.mjs';
import { verifyLoop46 } from '../docs/zeref-brain/loop46.mjs';
import { reply, MAX_NEW_TOKENS, resolveConditioningSpec } from '../docs/zeref-brain/core.mjs';
import { currentServingMatch } from '../docs/zeref-brain/current-serving-match.mjs';
import { assembleConditionVector } from '../docs/zeref-brain/conditioning.mjs';
import { evaluateSparkSignal } from '../docs/zeref-brain/spark-signal.mjs';
import { evaluateStepSignal, stepSignalVectorFromCounters } from '../docs/zeref-brain/step-signal.mjs';

const D = fileURLToPath(new URL('../docs/zeref-brain/', import.meta.url));
const man = JSON.parse(fs.readFileSync(D + 'manifest.json', 'utf8'));
const ref = JSON.parse(fs.readFileSync(D + 'parity-reference.json', 'utf8'));
const currentRef = fs.existsSync(D + 'current-serving-reference.json') ? JSON.parse(fs.readFileSync(D + 'current-serving-reference.json', 'utf8')) : null;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
let fail = 0;
const parts = man.onnx.chunks.map((c) => { const b = fs.readFileSync(D + c.file); if (b.length !== c.bytes || sha(b) !== c.sha256) { fail++; console.log('chunk sha FAIL', c.file); } return b; });
const buf = Buffer.concat(parts);
const fileOk = buf.length === man.onnx.bytes && sha(buf) === man.onnx.sha256; fail += !fileOk;
const tokJson = fs.readFileSync(D + man.tokenizer.file); const tokOk = sha(tokJson) === man.tokenizer.sha256; fail += !tokOk;
console.log(`onnx sha256 ${fileOk ? 'OK' : 'FAIL'} (${man.onnx.sha256.slice(0, 12)}), tokenizer sha256 ${tokOk ? 'OK' : 'FAIL'}, chunks ${parts.length}`);

const tok = new ZerefTokenizer(tokJson.toString('utf8'));
let tOk = 0;
for (const c of ref.tokenizer) {
  const same = JSON.stringify(tok.encode(c.text)) === JSON.stringify(c.ids) && tok.decode(c.ids) === c.decoded;
  tOk += same; if (!same) console.log('tokenizer DIFF', JSON.stringify(c.text));
}
console.log(`tokenizer parity ${tOk}/${ref.tokenizer.length}`); fail += ref.tokenizer.length - tOk;

ort.env.wasm.numThreads = man.browser_session_options.numThreads;
const t0 = performance.now();
const session = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'], graphOptimizationLevel: man.browser_session_options.graphOptimizationLevel });
const loop46 = verifyLoop46(man, session.outputNames);
console.log(`session create ${Math.round(performance.now() - t0)} ms`);
let gOk = 0, currentOk = 0, currentCount = 0;
const cases = [];
for (let i = 0; i < ref.greedy.length; i++) {
  const g = ref.greedy[i];
  const t1 = performance.now();
  const r = await reply(ort, session, man.dims, tok, g.history, g.text, {loop46});
  const assemblyChanged = JSON.stringify(r.messages) !== JSON.stringify(g.messages);
  const same = !assemblyChanged && JSON.stringify(r.promptIds) === JSON.stringify(g.prompt_ids)
    && JSON.stringify(r.tokenIds) === JSON.stringify(g.torch_ids) && r.text === g.reply;
  gOk += same;
  const currentMatch = currentServingMatch(currentRef, man, g, r);
  if (currentMatch !== null) { currentCount++; currentOk += currentMatch; if (!currentMatch) fail++; }
  cases.push({ i, current_match: currentMatch, assembly_changed: assemblyChanged, match: same, prompt_tokens: r.promptIds.length, reply: r.text });
  console.log(`${same ? 'OK  ' : assemblyChanged ? 'CHANGED' : 'DIFF'} ${JSON.stringify(g.text.slice(0, 48))} -> ${JSON.stringify(r.text)} (${Math.round(performance.now() - t1)} ms)`);
}
console.log(`greedy full-pipeline parity ${gOk}/${ref.greedy.length} (pin step ${man.provenance.training_steps}, checkpoint ${man.provenance.checkpoint_sha256.slice(0, 12)})`);

console.log(currentCount ? 'matched-current native parity '+currentOk+'/'+currentCount : 'matched-current native parity UNMEASURED for this pin/graph');
// Nonzero conditioning parity case: one fixed vector with HER54,
// spark, and (on a 62 pin) step slots all nonzero, through the same
// browser core the page serves, frozen per turn. When the reference
// fixture carries a conditioning_case with expected token ids (the
// Beast exporter can add one for the first 62 pin), tokens must match
// it exactly. Until then the case is a deterministic replay check:
// the same fixed vector twice must produce identical tokens and an
// identical condition hash, with the nonzero slots receipted. It is
// labelled replay, never dressed up as torch parity.
const spec = resolveConditioningSpec(man);
if (spec) {
  const nowMs = Date.now();
  const her54 = Array.from({ length: 54 }, (_, i) => ((i % 18) - 9) / 20);
  const sparkBlock = {
    schema: 'beastbox-spark-signal/v1', applied: true, presence: 'PRESENT',
    vector36: Array.from({ length: 36 }, (_, i) => (i - 18) / 40),
    mask36: Array(36).fill(true), norm: 2.968, saturation_fraction: 0,
    tick: 84963, tick_age_seconds: 10,
  };
  const sparkEvaluation = evaluateSparkSignal(sparkBlock,
    { publishedAtMs: nowMs, nowMs, manifest: man });
  const counters = { pin_step: man.provenance.training_steps, cycle: 114,
    runner_t: 123456789, lessons: 5749, applied_in_round: 37 };
  const stepVector = stepSignalVectorFromCounters(counters);
  const stepBlock = {
    schema: 'beastbox-step-signal/v1', presence: 'PRESENT',
    vector8: stepVector.vector8, mask8: stepVector.mask8, counters,
    generated_at: new Date(nowMs).toISOString(),
  };
  const stepEvaluation = evaluateStepSignal(stepBlock,
    { publishedAtMs: nowMs, nowMs, manifest: man });
  const condition = assembleConditionVector({ dimensions: spec.dimensions,
    her54, sparkEvaluation, stepEvaluation });
  const nonzero = condition.filter((value) => value !== 0).length;
  const fixture = ref.conditioning_case || null;
  const history = fixture ? fixture.history : ref.greedy[0].history;
  const text = fixture ? fixture.text : ref.greedy[0].text;
  const vector = fixture && Array.isArray(fixture.vector) ? fixture.vector : condition;
  const runCase = () => reply(ort, session, man.dims, tok, history, text, {
    conditioning: spec, initialCondition: vector, loop46,
    conditionSparkSignal: sparkEvaluation,
    conditionStepSignal: spec.dimensions === 62 ? stepEvaluation : null,
  });
  const first = await runCase();
  const second = await runCase();
  const replaySame = JSON.stringify(first.tokenIds) === JSON.stringify(second.tokenIds)
    && first.conditionReceipts.length > 0
    && first.conditionReceipts[0].condition_hash === second.conditionReceipts[0].condition_hash
    && first.conditionReceipts.every((r) => r.frozen_per_turn === true
      && r.per_token_dynamic === false && r.dimensions === spec.dimensions);
  const fixtureSame = fixture && Array.isArray(fixture.expected_ids)
    ? JSON.stringify(first.tokenIds) === JSON.stringify(fixture.expected_ids) : null;
  console.log(`nonzero conditioning ${spec.input} ${spec.dimensions}D: nonzero slots ${nonzero}/${spec.dimensions}, `
    + `tokens ${JSON.stringify(first.tokenIds)}, replay ${replaySame ? 'OK' : 'DIFF'}, `
    + (fixtureSame === null ? 'no fixture expected_ids yet (replay check only)'
      : 'fixture tokens ' + (fixtureSame ? 'OK' : 'DIFF')));
  if (!replaySame || nonzero < 18 || fixtureSame === false) fail++;
}
console.log('SUMMARY ' + JSON.stringify({ tokenizer: tOk + '/' + ref.tokenizer.length, greedy: cases, current_serving: currentCount ? currentOk+'/'+currentCount : 'unmeasured' }));
// Verdict. The reference was generated from the server's old 6-message / 1900-byte assembly, so
// a case whose assembly changed under the new token-budgeted window cannot match the old
// reference and is not a regression. It passes when its prompt fits the window (prompt tokens
// plus the reply budget stay inside max_seq_len) and the reply is non-empty. A case whose
// assembly did not change must still match the reference exactly, token for token.
for (const c of cases) {
  if (!c.assembly_changed) { if (!c.match) fail++; }
  else if (c.prompt_tokens + MAX_NEW_TOKENS > man.dims.max_seq_len || !c.reply.trim()) fail++;
}
process.exit(fail ? 1 : 0);
