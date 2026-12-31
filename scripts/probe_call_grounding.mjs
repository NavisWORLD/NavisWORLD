// Single native WASM session. No teacher, retrieval, sampling or durable writes.
import * as ort from 'onnxruntime-web';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { initial, advance, bodyBias, grounding, outcome } from '../docs/zeref-brain/body.mjs';
import { createOnyxxRuntime } from '../docs/onyxx-physics-runtime.mjs';
import { reply, resolveConditioningSpec } from '../docs/zeref-brain/core.mjs';
import { assembleConditionVector } from '../docs/zeref-brain/conditioning.mjs';
import { ZerefTokenizer } from '../docs/zeref-brain/tokenizer.mjs';
import { verifyLoop46 } from '../docs/zeref-brain/loop46.mjs';
const read = (name) => fs.readFileSync(new URL('../docs/zeref-brain/' + name, import.meta.url));
const m = JSON.parse(read('manifest.json'));
const verify = (v, hash) => {
  assert.equal(createHash('sha256').update(v).digest('hex'), hash);
  return v;
};
const bytes = verify(Buffer.concat(m.onnx.chunks.map((c) => verify(read(c.file), c.sha256))), m.onnx.sha256);
const tok = new ZerefTokenizer(verify(read(m.tokenizer.file), m.tokenizer.sha256).toString());
ort.env.wasm.numThreads = m.browser_session_options.numThreads;
const session = await ort.InferenceSession.create(bytes, {
  executionProviders: ['wasm'],
  graphOptimizationLevel: m.browser_session_options.graphOptimizationLevel,
});
const loop46 = verifyLoop46(m, session.outputNames);
const cases = [];
for (const event of [
  null,
  { kind: 'tap', x: 0.1, y: 0.4 },
  { kind: 'home', x: 0.5, y: 0.66 },
  { kind: 'toy', x: 0.5, y: 0.66 },
]) {
  const body = outcome(advance(initial(), { event }));
  const text = 'What action are you doing in your virtual world? Answer with one verb.';
  for (const enabled of [true, false]) {
    const r = createOnyxxRuntime();
    r.observe(enabled ? { body, bodyBias: bodyBias(body) } : {}, text);
    const result = await reply(ort, session, m.dims, tok, [], text, {
      loop46,
      conditioning: resolveConditioningSpec(m),
      contextText: enabled ? grounding(body) : '',
      conditionProvider: ({ stage, tokenId }) => {
        if (stage !== 'prefill') r.feedbackToken(tok.decode([tokenId]) || 'token:' + tokenId);
        return assembleConditionVector({ dimensions: 62, her54: r.snapshot().state.map((x) => x ?? 0) });
      },
    });
    const inPrompt = result.messages.some((v) => v.content.includes(grounding(body)));
    assert.equal(inPrompt, enabled);
    cases.push({
      enabled,
      expected: body.action,
      inPrompt,
      condition: result.conditionReceipts[0].condition_hash,
      answer: result.text,
      exact: result.text.toLowerCase().replace(/[^a-z]/g, '') === body.action,
    });
  }
}
await session.release();
console.log(
  JSON.stringify(
    { checkpoint: m.provenance.checkpoint_sha256, onnx: m.onnx.sha256, loop46: !!loop46, cases },
    null,
    2,
  ),
);
