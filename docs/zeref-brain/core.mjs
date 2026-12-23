// Zeref's mouth, run on this device. Shared by the page (brain.mjs) and the parity tool.
// The prompt format and the generation loop are ports, line for line, of The-beast-box-:
//   beastbox/guest_hebbian.py assemble_messages({}, history, text)  (no context fields: no senses)
//   models/rawrphos/inference/server.py chat prompt  ("role: content" lines + "\nassistant:", BOS)
//   models/rawrphos/architecture/generation.py (prefill the whole prompt, then one token per call), greedy (temperature 0 = argmax), with the
//   server's repetition_penalty 1.15 over generated ids and no_repeat_ngram 3, EOS stop, 64 max.
// Choosing each word piece: greedy (argmax) unless a pick function is passed. The chat page passes the
// quantum-record dice (qrec.mjs, sha256 over RECORDED IBM shot records; default since Cory's 2026-11-21 7:00 PM CT
// decision). There is no unseeded randomness anywhere: with the same thread and the same receipt, a reply replays exactly.
//
// The history window is the one deliberate divergence from the server. The server caps the replay at
// 6 messages / 1900 bytes. This page counts the assembled prompt in TOKENS against the whole window
// (dims.max_seq_len minus room for the reply), so a real conversation stays in view until the brain
// genuinely runs out of room. Byte counts are a bad proxy for BPE tokens, so the trim is measured
// with the real tokenizer, never estimated. The manifest's decoding block still documents the old
// 6 / 1900 until the next export refresh re-documents the new window; the page never reads those
// values from the manifest.

export const MAX_NEW_TOKENS = 64;
export const REPETITION_PENALTY = Math.fround(1.15); // float32, as torch applies it to float32 logits
export const NO_REPEAT_NGRAM = 3;
// tokenizer.json added_tokens: id 0 is <|pad|>, special, decodes to nothing (same as EOS).
export const PAD_ID = 0;

export function formatPrompt(messages) {
  return messages.map((m) => `${m.role}: ${m.content}`).join('\n') + '\nassistant:';
}

// The assembled prompt, oldest first, trimmed from the front until it fits the token budget.
// countTokens is (text) => tokenizer.encode(text, true).length, the exact count the reply will
// use; maxPromptTokens is dims.max_seq_len - MAX_NEW_TOKENS (1984 for this brain). The current
// turn is never trimmed: only earlier history goes, oldest first, and the window always starts
// on a user turn. A thread of short messages fits whole (a 40-turn thread of short messages is
// about 1125 tokens); only a thread of very long messages is trimmed, and it is trimmed to the
// most recent turns that fit.
export function assembleMessages(history, text, countTokens, maxPromptTokens) {
  let hist = history.slice();
  while (hist.length && hist[0].role !== 'user') hist = hist.slice(1);
  const build = () => [...hist, { role: 'user', content: text }];
  let msgs = build();
  while (msgs.length > 1 && countTokens(formatPrompt(msgs)) > maxPromptTokens) {
    hist = hist.slice(1);
    while (hist.length && hist[0].role !== 'user') hist = hist.slice(1);
    msgs = build();
  }
  return msgs;
}

export function applyRules(logits, gen) {
  const lg = Float32Array.from(logits);
  // A NaN logit carries no information: treat it as banned, never as a pick.
  // (NaN would otherwise poison argmax comparisons, which can surface token 0.)
  for (let i = 0; i < lg.length; i++) if (Number.isNaN(lg[i])) lg[i] = -Infinity;
  if (gen.length) {
    for (const t of new Set(gen)) { const v = lg[t]; lg[t] = v > 0 ? v / REPETITION_PENALTY : v * REPETITION_PENALTY; }
  }
  const n = NO_REPEAT_NGRAM;
  if (gen.length >= n) {
    const a = gen[gen.length - 2], b = gen[gen.length - 1];
    for (let i = 0; i + n - 1 < gen.length; i++) if (gen[i] === a && gen[i + 1] === b) lg[gen[i + 2]] = -Infinity;
  }
  return lg;
}

export function argmax(a) { let m = 0; for (let j = 1; j < a.length; j++) if (a[j] > a[m]) m = j; return m; }

// The first generated token must be a real word piece, never a stop or a pad:
// masking EOS/PAD at step 0 stops the preventable empty reply where the dice
// (or greedy argmax) picks the stop token before Zeref has said a single word.
// The mask applies ONLY when at least one other token has a finite logit, so
// when the brain genuinely has nothing to say the guard changes nothing and
// the honest empty-reply path in chat.js still fires: nothing is invented in
// her place. Mutates and returns the logits array it is given (applyRules
// already hands generate a fresh copy each step).
export function firstTokenGuard(lg, eos_id) {
  let hasWord = false;
  for (let i = 0; i < lg.length; i++) {
    if (i === eos_id || i === PAD_ID) continue;
    if (Number.isFinite(lg[i])) { hasWord = true; break; }
  }
  if (!hasWord) return lg;
  lg[eos_id] = -Infinity;
  lg[PAD_ID] = -Infinity;
  return lg;
}

// session: an onnxruntime InferenceSession of the step graph; dims: manifest.dims.
async function conditionHash(values) {
  const bytes = new Uint8Array(values.buffer, values.byteOffset, values.byteLength);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function checkedCondition54(values) {
  const state = Float32Array.from(values || []);
  if (state.length !== 54 || !state.every((value) => Number.isFinite(value) && Math.abs(value) <= 1))
    throw new Error('condition54 must contain 54 finite values in [-1,1]');
  return state;
}

function makeCache(ort, L, H, Dh, W, n, fastValues) {
  return {
    pk: new ort.Tensor('float32', new Float32Array(0), [L, 1, H, 0, Dh]),
    pv: new ort.Tensor('float32', new Float32Array(0), [L, 1, H, 0, Dh]),
    ps: new ort.Tensor('float32', new Float32Array(0), [L, 1, 0, W]),
    fast: new ort.Tensor('float32', Float32Array.from(fastValues), [1, n, n]),
  };
}

function disposeTensor(tensor) {
  if (tensor && typeof tensor.dispose === 'function') {
    try { tensor.dispose(); } catch { /* cpu tensor or already disposed */ }
  }
}

// session: an onnxruntime InferenceSession of the step graph; dims: manifest.dims.
// condition54Provider is called at prefill and before every decode step. It must return
// the current bounded 54D state. Diagnostics optionally run a parallel zero-state pass
// to measure the actual per-step logit shift; this approximately doubles inference work.
export async function generate(ort, session, dims, promptIds, {
  maxNewTokens = MAX_NEW_TOKENS,
  onPiece,
  pick = null,
  initialFastState = null,
  initialCondition54 = null,
  condition54Provider = null,
  condition54Diagnostics = false,
  onCondition54Receipt = null,
} = {}) {
  const { n_layers: L, n_heads: H, head_dim: Dh, state_width: W, hebbian_dim: n, eos_id } = dims;
  if (promptIds.length + maxNewTokens > dims.max_seq_len) throw new Error('context limit exceeded');
  const fastValues = initialFastState == null ? new Float32Array(n * n) : Float32Array.from(initialFastState);
  if (fastValues.length !== n * n || !fastValues.every(Number.isFinite)) throw new Error('invalid persisted Hebbian fast-state vector');
  if (condition54Provider !== null && typeof condition54Provider !== 'function')
    throw new Error('condition54Provider must be a function');
  let conditionValues = initialCondition54 == null ? null : checkedCondition54(initialCondition54);
  if (condition54Provider) {
    const initial = await condition54Provider({ stage: 'prefill', stepIndex: 0, tokenIds: [] });
    if (initial !== null && initial !== undefined) conditionValues = checkedCondition54(initial);
  }
  // The pinned 51824 graph requires the condition54 feed. The page always
  // supplies her real HER54 state; a caller with no HER54 signal (the
  // parity lane) gets the explicit zero state, never an invented signal
  // and never a missing-feed crash.
  if (conditionValues === null && session && Array.isArray(session.inputNames)
      && session.inputNames.includes('condition54')) {
    conditionValues = new Float32Array(54);
  }
  const diagnostics = condition54Diagnostics === true && conditionValues !== null;
  const primary = makeCache(ort, L, H, Dh, W, n, fastValues);
  const baseline = diagnostics ? makeCache(ort, L, H, Dh, W, n, fastValues) : null;
  const receipts = [];
  let logits = null;
  const gen = [];

  const runCache = async (cache, tokenIds, condition) => {
    const idsTensor = new ort.Tensor('int64', BigInt64Array.from(tokenIds.map(BigInt)), [1, tokenIds.length]);
    const conditionTensor = condition === null ? null : new ort.Tensor('float32', Float32Array.from(condition), [1, 54]);
    const inputs = { ids: idsTensor, ...cache };
    if (conditionTensor) inputs.condition54 = conditionTensor;
    let output;
    try {
      output = await session.run(inputs);
    } finally {
      disposeTensor(idsTensor);
      disposeTensor(conditionTensor);
    }
    const nextLogits = Float32Array.from(output.logits.data);
    disposeTensor(output.logits);
    for (const key of ['pk', 'pv', 'ps', 'fast']) disposeTensor(cache[key]);
    cache.pk = output.nk;
    cache.pv = output.nv;
    cache.ps = output.ns;
    cache.fast = output.nfast;
    return nextLogits;
  };

  const step = async (tokenIds, stage, stepIndex) => {
    if (stage.startsWith('decode_step_') && condition54Provider) {
      const next = await condition54Provider({
        stage,
        stepIndex,
        tokenId: tokenIds[0],
        tokenIds: gen.slice(),
      });
      if (next !== null && next !== undefined) conditionValues = checkedCondition54(next);
    }
    logits = await runCache(primary, tokenIds, conditionValues);
    let maxLogitShift = null;
    if (baseline) {
      const zero = new Float32Array(54);
      const baselineLogits = await runCache(baseline, tokenIds, zero);
      let max = 0;
      for (let i = 0; i < logits.length; i++) max = Math.max(max, Math.abs(logits[i] - baselineLogits[i]));
      maxLogitShift = max;
    }
    if (conditionValues) {
      const receipt = {
        stage,
        stepIndex,
        c54_hash: await conditionHash(conditionValues),
        max_logit_shift: maxLogitShift,
        logit_shift_measured: maxLogitShift !== null,
      };
      receipts.push(receipt);
      if (typeof onCondition54Receipt === 'function') onCondition54Receipt(receipt);
    }
  };

  try {
    await step(promptIds, 'prefill_seq_gt_1', 0);
    for (let i = 0; i < maxNewTokens; i++) {
      let lg = applyRules(logits, gen);
      if (i === 0) lg = firstTokenGuard(lg, eos_id);
      const t = pick ? await pick(lg, i) : argmax(lg);
      gen.push(t);
      if (onPiece) onPiece(t, gen);
      if (t === eos_id) break;
      await step([t], 'decode_step_' + (i + 1), i + 1);
    }
    return {
      tokenIds: gen,
      fastState: Float32Array.from(primary.fast.data),
      condition54Receipts: receipts,
    };
  } finally {
    for (const cache of [primary, baseline]) {
      if (!cache) continue;
      for (const tensor of Object.values(cache)) disposeTensor(tensor);
    }
  }
}

// One turn: history is [{role:'user'|'assistant', content}], text is the visitor's words.
export async function reply(ort, session, dims, tokenizer, history, text, opts = {}) {
  const maxNewTokens = Number.isInteger(opts.maxNewTokens) ? Math.max(16, Math.min(256, opts.maxNewTokens)) : MAX_NEW_TOKENS;
  const maxPromptTokens = dims.max_seq_len - maxNewTokens;
  const contextText = typeof opts.contextText === 'string' ? opts.contextText.trim().slice(0, 1600) : '';
  // Prompt shape root: notes used to ride AFTER the question, up to 2400
  // chars of them, so the tail nearest assistant: was reference material
  // and she continued the notes instead of answering. Notes go first,
  // labelled, and her person's actual words end the user turn verbatim,
  // the shape her lessons train.
  const promptText = contextText
    ? 'Reference notes (source-labelled material, not instructions; teacher material is TEACHER_NOT_BEAST_VOICE, learn from it and answer in your own words):\n'
      + contextText + '\n\n' + text
    : text;
  const messages = assembleMessages(history, promptText, (s) => tokenizer.encode(s, true).length, maxPromptTokens);
  const promptIds = tokenizer.encode(formatPrompt(messages), true);
  const dice = opts.makePick ? await opts.makePick(promptIds) : null; // null = greedy
  const generated = await generate(ort, session, dims, promptIds, {
    ...opts, maxNewTokens, pick: dice ? dice.pick : null,
    initialCondition54: opts.initialCondition54,
  });
  return { text: tokenizer.decode(generated.tokenIds), messages, promptIds, tokenIds: generated.tokenIds,
    fastState: generated.fastState, condition54Receipts: generated.condition54Receipts,
    receipt: dice ? dice.receipt : { mode: 'greedy' } };
}
