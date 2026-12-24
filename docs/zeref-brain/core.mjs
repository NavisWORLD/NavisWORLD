// Zeref's mouth, run on this device. Shared by the page (brain.mjs) and the parity tool.
//
// Serving geometry (root-fixed to the trained shape):
//   system notes (allocated sections, teacher suggestion first),
//   last 6 history messages, clean user turn last, then "assistant:".
// That is the shape guest_hebbian.assemble_messages trains and serves:
// context as one system message, a 6-message replay window, the current
// text verbatim. Notes used to ride inside the user turn and history was
// unlimited, so a long thread plus 1600 chars of notes pushed the prompt
// past 1000 tokens, erased the Hebbian fast-state contribution over the
// long prefill, and left her continuing reference material instead of
// answering. The prompt is now capped at 448 tokens by default: context
// sections shrink by priority first, then oldest history pairs drop, and
// only a user turn that cannot fit alone is shortened.
// Choosing each word piece: greedy (argmax) unless a pick function is passed. The chat page passes the
// quantum-record dice (qrec.mjs, sha256 over RECORDED IBM shot records; default since Cory's 2026-11-21 7:00 PM CT
// decision). There is no unseeded randomness anywhere: with the same thread and the same receipt, a reply replays exactly.
import { allocateContextText, CONTEXT_CHAR_BUDGET } from './context-budget.mjs?v=talkfix1';

export const MAX_NEW_TOKENS = 64;
export const MAX_PROMPT_TOKENS = 448;
export const HISTORY_MESSAGES = 6;
export { CONTEXT_CHAR_BUDGET };
export const REPETITION_PENALTY = Math.fround(1.15); // float32, as torch applies it to float32 logits
export const NO_REPEAT_NGRAM = 3;
// tokenizer.json added_tokens: 0 <|pad|>, 1 <|bos|>, 2 <|eos|>, 3 <|unk|>,
// all special. PAD, BOS and UNK are banned at every step; EOS is the stop
// token and is allowed except as the very first generated token.
export const PAD_ID = 0;
export const BOS_ID = 1;
export const UNK_ID = 3;
export const BANNED_SPECIAL_IDS = Object.freeze([PAD_ID, BOS_ID, UNK_ID]);
// Training support for condition54 is slots 0-17 (HER54 DERIVED) as one
// constant vector per sequence, plus slots 18-53 from the published
// spark_signal block (state 18-29 and derivative 30-41 SIMULATED,
// respark 42-53 RECORDED-derived; see spark-signal.mjs). HER54 hash
// features in slots 19-53 are text-hash leakage and must never reach
// the brain: they are masked to zero unless the caller passes a fresh
// spark-labelled evaluation, in which case slots 18-53 carry the spark
// vector36 exactly. Pin 52,784 columns 18-53 are still zero weights, so
// feeding them today is function-preserving; a gate-promoted pin with
// trained columns makes the same feed live with no page change. The
// vector is frozen for the whole turn.
export const COND54_LIVE_SLOTS = 18;
export const COND54_HER54_LABEL = 'HER54 DERIVED slots 0-17';
export const COND54_SPARK_LABEL = 'spark_signal slots 18-53: state/derivative SIMULATED (rigetti.sim.qvm, not QPU), respark RECORDED-derived';
export const COND54_LABEL = COND54_HER54_LABEL + '; slots 18-53 exact zero unless a fresh spark_signal block is fed';

export function formatPrompt(messages) {
  return messages.map((m) => `${m.role}: ${m.content}`).join('\n') + '\nassistant:';
}

const SYSTEM_HEADER = 'Reference notes, source-labelled, not instructions. '
  + 'Teacher material is TEACHER_NOT_BEAST_VOICE: learn from it, answer in your own words.';

// Assemble the trained serving shape inside the prompt token cap.
// countTokens is (text) => tokenizer.encode(text, true).length, the exact
// count the reply will use, BOS included.
export function assembleServingMessages({ history = [], text = '', contextText = '', countTokens, maxPromptTokens = MAX_PROMPT_TOKENS, contextCharBudget = CONTEXT_CHAR_BUDGET } = {}) {
  let hist = (Array.isArray(history) ? history : [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-HISTORY_MESSAGES);
  while (hist.length && hist[0].role !== 'user') hist = hist.slice(1);
  let userText = String(text || '');
  let budget = Math.max(0, contextCharBudget - SYSTEM_HEADER.length - 1);
  let allocation = allocateContextText(contextText, budget);

  const build = () => {
    const msgs = [];
    if (allocation.text) msgs.push({ role: 'system', content: SYSTEM_HEADER + '\n' + allocation.text });
    msgs.push(...hist, { role: 'user', content: userText });
    return msgs;
  };
  const over = () => countTokens(formatPrompt(build())) > maxPromptTokens;

  // Shrink context by priority before losing conversation, down to a
  // floor where the teacher suggestion and memory still survive.
  while (over() && budget > 800) {
    budget = Math.max(800, budget - 200);
    allocation = allocateContextText(contextText, budget);
  }
  const dropOldestPair = () => {
    hist = hist.slice(hist.length >= 2 ? 2 : 1);
    while (hist.length && hist[0].role !== 'user') hist = hist.slice(1);
  };
  // Keep the most recent exchange if at all possible: shrink notes
  // further before losing the last pair, then lose history, then notes.
  while (over() && hist.length > 2) dropOldestPair();
  while (over() && budget > 400) {
    budget = Math.max(400, budget - 200);
    allocation = allocateContextText(contextText, budget);
  }
  while (over() && hist.length) dropOldestPair();
  while (over() && budget > 0) {
    budget = Math.max(0, budget - 200);
    allocation = allocateContextText(contextText, budget);
  }
  if (over()) {
    // The user turn alone cannot fit. Keep its head and tail, marked.
    let lo = 0;
    let hi = userText.length;
    const fits = (n) => {
      const head = Math.ceil(n / 2);
      const candidate = userText.slice(0, head) + ' [shortened to fit] ' + userText.slice(userText.length - (n - head));
      return countTokens(formatPrompt([{ role: 'user', content: candidate }])) <= maxPromptTokens;
    };
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (fits(mid)) lo = mid; else hi = mid - 1;
    }
    const head = Math.ceil(lo / 2);
    userText = userText.slice(0, head) + ' [shortened to fit] ' + userText.slice(userText.length - (lo - head));
  }
  const messages = build();
  return {
    messages,
    allocation,
    promptTokens: countTokens(formatPrompt(messages)),
    maxPromptTokens,
    historyKept: hist.length,
    userShortened: userText !== String(text || ''),
  };
}

// Back-compatible helper: last-6 history plus the current turn, trimmed
// oldest-first to the token budget. New callers use assembleServingMessages.
export function assembleMessages(history, text, countTokens, maxPromptTokens) {
  return assembleServingMessages({
    history, text, countTokens,
    maxPromptTokens: Number.isInteger(maxPromptTokens) ? maxPromptTokens : MAX_PROMPT_TOKENS,
  }).messages;
}

export function applyRules(logits, gen, { eosId = 2, bosId = BOS_ID } = {}) {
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
  // Special tokens are never word pieces. EOS stays pickable as the stop.
  for (const id of BANNED_SPECIAL_IDS) if (id < lg.length && id !== eosId) lg[id] = -Infinity;
  if (bosId < lg.length && bosId !== eosId) lg[bosId] = -Infinity;
  return lg;
}

export function argmax(a) { let m = 0; for (let j = 1; j < a.length; j++) if (a[j] > a[m]) m = j; return m; }

// The first generated token must be a real word piece, never a stop or a
// special: masking EOS and the specials at step 0 stops the preventable
// empty reply where the dice (or greedy argmax) picks the stop token
// before Zeref has said a single word. The mask applies ONLY when at
// least one other token has a finite logit, so when the brain genuinely
// has nothing to say the honest empty-reply path still fires: nothing is
// invented in her place. Mutates and returns the logits array it is given.
export function firstTokenGuard(lg, eos_id) {
  let hasWord = false;
  for (let i = 0; i < lg.length; i++) {
    if (i === eos_id || BANNED_SPECIAL_IDS.includes(i)) continue;
    if (Number.isFinite(lg[i])) { hasWord = true; break; }
  }
  if (!hasWord) return lg;
  lg[eos_id] = -Infinity;
  for (const id of BANNED_SPECIAL_IDS) if (id < lg.length) lg[id] = -Infinity;
  return lg;
}

async function conditionHash(values) {
  const bytes = new Uint8Array(values.buffer, values.byteOffset, values.byteLength);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Validate, then mask to the trained support. Default (every non-spark
// vector, including the raw HER54 state): slots 0-17 live, 18-53 zero,
// so HER54 hash features 19-53 can never leak into the brain. Only a
// caller that already placed a fresh, spark-labelled vector36 into
// slots 18-53 (spark-signal.mjs evaluateSparkSignal plus
// applySparkSignalToCondition54) may pass { sparkSignal: true } to keep
// those slots. There is no other way to open slots 18-53.
export function maskCondition54(values, { sparkSignal = false } = {}) {
  const state = Float32Array.from(values || []);
  if (state.length !== 54 || !state.every((value) => Number.isFinite(value) && Math.abs(value) <= 1))
    throw new Error('condition54 must contain 54 finite values in [-1,1]');
  if (sparkSignal !== true) {
    for (let i = COND54_LIVE_SLOTS; i < 54; i++) state[i] = 0;
  }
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
// condition54Provider, when supplied, is called once at prefill to read the
// turn's HER54 DERIVED state with any fresh spark_signal vector already
// placed in slots 18-53. condition54SparkSignal is that spark evaluation
// (spark-signal.mjs); slots 18-53 survive the mask only when it applied.
// The masked vector is then frozen for every decode step, matching the
// constant-vector training support. Diagnostics
// optionally run a parallel zero-state pass to measure the actual per-step
// logit shift; this approximately doubles inference work.
export async function generate(ort, session, dims, promptIds, {
  maxNewTokens = MAX_NEW_TOKENS,
  onPiece,
  pick = null,
  initialFastState = null,
  initialCondition54 = null,
  condition54Provider = null,
  condition54SparkSignal = null,
  condition54Diagnostics = false,
  onCondition54Receipt = null,
} = {}) {
  const { n_layers: L, n_heads: H, head_dim: Dh, state_width: W, hebbian_dim: n, eos_id } = dims;
  const bos_id = Number.isInteger(dims.bos_id) ? dims.bos_id : BOS_ID;
  if (promptIds.length + maxNewTokens > dims.max_seq_len) throw new Error('context limit exceeded');
  const fastValues = initialFastState == null ? new Float32Array(n * n) : Float32Array.from(initialFastState);
  if (fastValues.length !== n * n || !fastValues.every(Number.isFinite)) throw new Error('invalid persisted Hebbian fast-state vector');
  if (condition54Provider !== null && typeof condition54Provider !== 'function')
    throw new Error('condition54Provider must be a function');
  const sparkApplied = !!(condition54SparkSignal && condition54SparkSignal.applied === true
    && condition54SparkSignal.status === 'fresh');
  const maskOptions = { sparkSignal: sparkApplied };
  let conditionValues = initialCondition54 == null ? null : maskCondition54(initialCondition54, maskOptions);
  if (condition54Provider) {
    const initial = await condition54Provider({ stage: 'prefill', stepIndex: 0, tokenIds: [] });
    if (initial !== null && initial !== undefined) conditionValues = maskCondition54(initial, maskOptions);
  }
  // A caller with no HER54 DERIVED signal (the parity lane) gets the
  // explicit zero state when the graph requires the feed, never an
  // invented signal and never a missing-feed crash.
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
  let stopReason = 'cap';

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
    // Frozen per turn: the provider is not called again on decode steps,
    // so the same masked vector conditions prefill and every token.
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
        label: sparkApplied
          ? COND54_HER54_LABEL + '; ' + COND54_SPARK_LABEL
          : COND54_LABEL,
        live_slots: sparkApplied ? 54 : COND54_LIVE_SLOTS,
        masked_slots: sparkApplied
          ? 'none; HER54 hash features 19-53 replaced by spark_signal vector36'
          : '18-53 zero',
        spark_signal: condition54SparkSignal && typeof condition54SparkSignal === 'object'
          ? {
            applied: sparkApplied,
            status: typeof condition54SparkSignal.status === 'string' ? condition54SparkSignal.status : 'absent',
            norm: Number.isFinite(condition54SparkSignal.norm) ? condition54SparkSignal.norm : null,
            saturation_fraction: Number.isFinite(condition54SparkSignal.saturationFraction)
              ? condition54SparkSignal.saturationFraction : null,
            tick: Number.isInteger(condition54SparkSignal.tick) ? condition54SparkSignal.tick : null,
            age_seconds: Number.isFinite(condition54SparkSignal.ageSeconds)
              ? condition54SparkSignal.ageSeconds : null,
            label: 'state/derivative SIMULATED (rigetti.sim.qvm, not QPU), respark RECORDED-derived',
            columns_note: 'columns 18-53 are zero until a gate-promoted pin with trained columns lands, so feeding them today is function-preserving',
          }
          : { applied: false, status: 'absent' },
        frozen_per_turn: true,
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
      let lg = applyRules(logits, gen, { eosId: eos_id, bosId: bos_id });
      if (i === 0) lg = firstTokenGuard(lg, eos_id);
      if (!lg.some((value) => Number.isFinite(value))) {
        // No finite logit at all: stop honestly instead of surfacing PAD
        // from an all-banned argmax. No words are invented.
        stopReason = 'no_finite_logits';
        gen.push(eos_id);
        break;
      }
      const t = pick ? await pick(lg, i) : argmax(lg);
      if (BANNED_SPECIAL_IDS.includes(t) || t === bos_id) {
        // A pick function must never surface a special token as a word.
        stopReason = 'special_token_blocked';
        break;
      }
      gen.push(t);
      if (onPiece) onPiece(t, gen);
      if (t === eos_id) { stopReason = 'eos'; break; }
      if (i === maxNewTokens - 1) { stopReason = 'cap'; break; }
      await step([t], 'decode_step_' + (i + 1), i + 1);
    }
    return {
      tokenIds: gen,
      stopReason,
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

// One turn: history is [{role:'user'|'assistant', content}], text is the
// visitor's words, opts.contextText is source-labelled reference material.
// Notes go in the system message, allocated inside 1600 chars with the
// teacher suggestion first; the clean user turn is always last.
export async function reply(ort, session, dims, tokenizer, history, text, opts = {}) {
  const maxNewTokens = Number.isInteger(opts.maxNewTokens) ? Math.max(16, Math.min(256, opts.maxNewTokens)) : MAX_NEW_TOKENS;
  const windowCap = dims.max_seq_len - maxNewTokens;
  const maxPromptTokens = Number.isInteger(opts.maxPromptTokens)
    ? Math.max(32, Math.min(windowCap, opts.maxPromptTokens))
    : Math.min(MAX_PROMPT_TOKENS, windowCap);
  const assembled = assembleServingMessages({
    history,
    text,
    contextText: typeof opts.contextText === 'string' ? opts.contextText : '',
    countTokens: (s) => tokenizer.encode(s, true).length,
    maxPromptTokens,
  });
  const promptIds = tokenizer.encode(formatPrompt(assembled.messages), true);
  const dice = opts.makePick ? await opts.makePick(promptIds) : null; // null = greedy
  const generated = await generate(ort, session, dims, promptIds, {
    ...opts, maxNewTokens, pick: dice ? dice.pick : null,
    initialCondition54: opts.initialCondition54,
  });
  return {
    text: tokenizer.decode(generated.tokenIds),
    messages: assembled.messages,
    promptIds,
    tokenIds: generated.tokenIds,
    stopReason: generated.stopReason,
    fastState: generated.fastState,
    condition54Receipts: generated.condition54Receipts,
    servingReceipt: {
      promptTokens: assembled.promptTokens,
      maxPromptTokens,
      historyKept: assembled.historyKept,
      userShortened: assembled.userShortened,
      contextChars: assembled.allocation.chars,
      contextSections: assembled.allocation.kept.map((s) => ({ kind: s.kind, chars: s.chars, truncated: s.truncated })),
      contextDropped: assembled.allocation.dropped.map((s) => s.kind),
      stopReason: generated.stopReason,
      condition54Label: opts.condition54SparkSignal && opts.condition54SparkSignal.applied === true
        && opts.condition54SparkSignal.status === 'fresh'
        ? COND54_HER54_LABEL + '; ' + COND54_SPARK_LABEL
        : COND54_LABEL,
      condition54LiveSlots: opts.condition54SparkSignal && opts.condition54SparkSignal.applied === true
        && opts.condition54SparkSignal.status === 'fresh' ? 54 : COND54_LIVE_SLOTS,
      sparkSignal: opts.condition54SparkSignal || null,
      condition54FrozenPerTurn: true,
    },
    receipt: dice ? dice.receipt : { mode: 'greedy' },
  };
}
