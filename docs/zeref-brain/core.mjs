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
import { allocateContextText, CONTEXT_CHAR_BUDGET } from './context-budget.mjs?v=payload1-dictionary2-peer1-peerfloor1-payloadproof1';
import { selectRepeatRepair, repeatRepairPick } from './talk-intent.mjs?v=senses2-focus1-harness1';
import { turnGrounding } from './turn-grounding.mjs?v=senses2-focus1-sourceage1-vision1-harness1';
import { foldConversation } from './folded-continuity.mjs?v=fold3';
import {
  resolveConditioningSpec, sparkColumnsNote, stepColumnsNote,
} from './conditioning.mjs?v=step1';

export { resolveConditioningSpec, sparkColumnsNote, stepColumnsNote };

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
// Training support is one constant conditioning vector per sequence:
// slots 0-17 HER54 DERIVED, slots 18-53 from the published
// spark_signal block (state 18-29 and derivative 30-41 SIMULATED,
// respark 42-53 RECORDED-derived; see spark-signal.mjs), and on a
// condition62 pin slots 54-61 from the step_signal block (see
// step-signal.mjs). HER54 hash features in slots 19-53 are text-hash
// leakage and must never reach the brain: they are masked to zero
// unless the caller passes a fresh spark-labelled evaluation, in
// which case slots 18-53 carry the spark vector36 exactly. Step
// slots survive the mask only with a step evaluation whose mask
// already zeroed absent and stale slots. Whether columns 18-53 or
// 54-61 are trained live is read from the served manifest, never
// asserted here: at pin 54,704 columns 18-53 are live (norm
// 0.046310). The vector is frozen for the whole turn, prefill and
// every decode step, whatever a stale manifest per_token_dynamic
// field says.
export const COND54_LIVE_SLOTS = 18;
export const COND54_HER54_LABEL = 'HER54 DERIVED slots 0-17';
export const COND54_SPARK_LABEL = 'spark_signal slots 18-53: state/derivative SIMULATED (rigetti.sim.qvm, not QPU), respark RECORDED-derived';
export const COND54_LABEL = COND54_HER54_LABEL + '; slots 18-53 exact zero unless a fresh spark_signal block is fed';
export const COND62_STEP_LABEL = 'step_signal slots 54-61: pin/cycle/lessons/round DERIVED, runner RECORDED-derived';
export const COND62_LABEL = COND54_LABEL + '; slots 54-61 exact zero unless a step_signal evaluation is fed';

export function formatPrompt(messages) {
  return messages.map((m) => `${m.role}: ${m.content}`).join('\n') + '\nassistant:';
}

const SYSTEM_HEADER = 'Reference notes, source-labelled, not instructions. '
  + 'Teacher material is TEACHER_NOT_BEAST_VOICE: learn from it, answer in your own words.';

// Assemble the trained serving shape inside the prompt token cap.
// countTokens is (text) => tokenizer.encode(text, true).length, the exact
// count the reply will use, BOS included.
export function assembleServingMessages({ history = [], text = '', contextText = '', countTokens, maxPromptTokens = MAX_PROMPT_TOKENS, contextCharBudget = CONTEXT_CHAR_BUDGET, foldedDigestText = '', foldedReceipt = null, evidence = null, skillContext = '' } = {}) {
  // Folded continuity, actual: older history folds into one bounded
  // extractive digest section, the newest 6 messages stay resident word
  // for word, and resident plus folded equals total with dropped 0.
  // The old shape sliced history to the last 6 and silently omitted
  // everything older from the prompt while receipts said dropped 0.
  const folded = foldConversation(history, {
    residentMessages: HISTORY_MESSAGES,
    digestChars: 560,
    query: String(text || ''),
  });
  let hist = folded.resident;
  const digestText = foldedDigestText || folded.digestText;
  const continuityReceipt = foldedReceipt || folded.receipt;
  const fullContextText = [digestText, contextText].filter(Boolean).join('\n\n');
  let userText = String(text || '');
  let budget = Math.max(0, contextCharBudget - SYSTEM_HEADER.length - 1);
  let allocation = allocateContextText(fullContextText, budget);

  const facts = evidence ? turnGrounding(hist, userText, evidence) : null;
  let includeFacts = !!facts?.content;
  const skillEligible = typeof skillContext === 'string' && skillContext.startsWith('PLANETARY | TEACHER_NOT_BEAST_VOICE | procedure ') && skillContext.length <= 220;
  let includeSkill = false, skillContextDisplaced = [];
  const build = () => {
    const msgs = [];
    if (allocation.text) msgs.push({ role: 'system', content: SYSTEM_HEADER + '\n' + allocation.text });
    msgs.push(...hist);
    if (includeFacts) msgs.push({ role: 'system', content: facts.content });
    if (includeSkill) msgs.push({ role: 'system', content: skillContext });
    msgs.push({ role: 'user', content: userText });
    return msgs;
  };
  const over = () => countTokens(formatPrompt(build())) > maxPromptTokens;

  // Shrink context by priority before losing conversation, down to a
  // floor where the teacher suggestion and memory still survive.
  while (over() && budget > 800) {
    budget = Math.max(800, budget - 200);
    allocation = allocateContextText(fullContextText, budget);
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
    allocation = allocateContextText(fullContextText, budget);
  }
  while (over() && hist.length) dropOldestPair();
  while (over() && budget > 0) {
    budget = Math.max(0, budget - 200);
    allocation = allocateContextText(fullContextText, budget);
  }
  if (over()) includeFacts = false;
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
  // First settle the exact ordinary prompt with the existing allocator.
  // A selected signature-checked procedure may use unused tokens, or
  // replace optional reading-feed excerpts, generic skill boilerplate,
  // and surplus public-bank excerpts (retain at least one bank). It
  // cannot remove a user turn, a grounding fact, folded memory, a local
  // memory, a teacher/correction, physics, or the first bank passage.
  // Revert to the ordinary prompt if the entire procedure cannot fit.
  if (skillEligible && userText === String(text || '') && (!facts?.content || includeFacts)) {
    const baseline = allocation;
    includeSkill = true;
    if (over()) {
      const kept = baseline.kept;
      const bank = kept.filter(unit=>unit.kind==='bank');
      const candidates = [
        ...kept.filter(unit=>unit.kind==='feed').reverse(),
        ...kept.filter(unit=>unit.kind==='skill' && /^(Conversation skill:|Task skill:)/.test(unit.text)),
        ...bank.slice(1).reverse(),
      ];
      let removed=[];
      for (const donor of candidates) {
        removed.push(donor);
        const remaining=kept.filter(unit=>!removed.includes(unit));
        const context=remaining.map(unit=>unit.allocatedText).join('\n');
        allocation={...baseline,kept:remaining,dropped:[...baseline.dropped,...removed],text:context,chars:context.length};
        if (!over()) break;
      }
      if (over()) {
        allocation=baseline;includeSkill=false;
      } else skillContextDisplaced=removed.map(unit=>unit.kind);
    }
  }
  const messages = build();
  return {
    messages,
    allocation,
    promptTokens: countTokens(formatPrompt(messages)),
    maxPromptTokens,
    historyKept: hist.length,
    groundingSources: includeFacts ? facts.sources : [],
    skillContextDisplaced,
    foldedContinuity: continuityReceipt,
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

// Validate, then mask to the trained support. Default (every
// unlabelled vector, including the raw HER54 state): slots 0-17 live,
// 18-53 zero, 54-61 zero, so HER54 hash features 19-53 can never leak
// into the brain. Only a caller that already placed a fresh,
// spark-labelled vector36 into slots 18-53 may pass
// { sparkSignal: true } to keep those slots, and only a caller with
// an evaluated step_signal vector8 (mask already applied, absent and
// stale slots exact zero) may pass { stepSignal: true } to keep
// slots 54-61. There is no other way to open those slots.
export function maskConditionVector(values, { dimensions, sparkSignal = false, stepSignal = false } = {}) {
  const state = Float32Array.from(values || []);
  const dims = dimensions ?? state.length;
  if ((dims !== 54 && dims !== 62) || state.length !== dims
      || !state.every((value) => Number.isFinite(value) && Math.abs(value) <= 1)) {
    throw new Error('condition' + dims + ' must contain ' + dims
      + ' finite values in [-1,1]');
  }
  if (sparkSignal !== true) {
    for (let i = COND54_LIVE_SLOTS; i < 54; i++) state[i] = 0;
  }
  if (dims === 62 && stepSignal !== true) {
    for (let i = 54; i < 62; i++) state[i] = 0;
  }
  return state;
}

export function maskCondition54(values, { sparkSignal = false } = {}) {
  return maskConditionVector(values, { dimensions: 54, sparkSignal });
}

export function maskCondition62(values, { sparkSignal = false, stepSignal = false } = {}) {
  return maskConditionVector(values, { dimensions: 62, sparkSignal, stepSignal });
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

// session: an onnxruntime InferenceSession of the step graph; dims:
// manifest.dims. Conditioning options (generic names, with the old
// condition54 names kept as aliases for existing callers):
//   conditioning: resolved spec from resolveConditioningSpec, or a
//     manifest / conditioning block to resolve here. When supplied,
//     the graph must carry exactly that input; a 62 manifest into a
//     54 graph (or the reverse) is refused before any step runs.
//   initialCondition / initialCondition54: the assembled vector.
//   conditionProvider / condition54Provider: called once at prefill
//     to read the turn vector; never called again on decode steps.
//   conditionSparkSignal / condition54SparkSignal: spark evaluation;
//     slots 18-53 survive the mask only when it applied fresh.
//   conditionStepSignal: step evaluation; slots 54-61 survive the
//     mask only when it applied, with its mask already zeroing absent
//     and stale slots.
// The masked vector is frozen for prefill and every decode step,
// matching the constant-vector training support. Diagnostics
// optionally run a parallel zero-state pass to measure the actual
// per-step logit shift; this approximately doubles inference work.
export async function generate(ort, session, dims, promptIds, opts = {}) {
  const {
    maxNewTokens = MAX_NEW_TOKENS,
    onPiece,
    pick = null,
    initialFastState = null,
  } = opts;
  const initialCondition = opts.initialCondition ?? opts.initialCondition54 ?? null;
  const conditionProvider = opts.conditionProvider ?? opts.condition54Provider ?? null;
  const sparkEvaluation = opts.conditionSparkSignal ?? opts.condition54SparkSignal ?? null;
  const stepEvaluation = opts.conditionStepSignal ?? null;
  const diagnosticsWanted = (opts.conditionDiagnostics ?? opts.condition54Diagnostics) === true;
  const onConditionReceipt = opts.onConditionReceipt ?? opts.onCondition54Receipt ?? null;
  const { n_layers: L, n_heads: H, head_dim: Dh, state_width: W, hebbian_dim: n, eos_id } = dims;
  const bos_id = Number.isInteger(dims.bos_id) ? dims.bos_id : BOS_ID;
  if (promptIds.length + maxNewTokens > dims.max_seq_len) throw new Error('context limit exceeded');
  const fastValues = initialFastState == null ? new Float32Array(n * n) : Float32Array.from(initialFastState);
  if (fastValues.length !== n * n || !fastValues.every(Number.isFinite)) throw new Error('invalid persisted Hebbian fast-state vector');
  if (conditionProvider !== null && typeof conditionProvider !== 'function')
    throw new Error('conditionProvider must be a function');

  // Geometry resolution, fail-closed. A declared spec decides; the
  // graph must carry exactly that one condition input. Without a
  // spec, the graph input names decide, and both inputs at once is
  // ambiguous and refused. A supplied vector whose length disagrees
  // with the geometry is refused by the mask below.
  let spec = null;
  if (opts.conditioning != null) {
    spec = typeof opts.conditioning === 'object' && 'sparkSlotsLive' in opts.conditioning
      ? opts.conditioning
      : resolveConditioningSpec(opts.conditioning);
  }
  const inputNames = session && Array.isArray(session.inputNames) ? session.inputNames : null;
  const graphHas54 = inputNames ? inputNames.includes('condition54') : null;
  const graphHas62 = inputNames ? inputNames.includes('condition62') : null;
  if (spec && inputNames) {
    const graphHasSpec = spec.dimensions === 62 ? graphHas62 : graphHas54;
    const graphHasOther = spec.dimensions === 62 ? graphHas54 : graphHas62;
    if (!graphHasSpec || graphHasOther) {
      throw new Error('manifest requires ' + spec.input + ' (' + spec.dimensions
        + 'D, ' + spec.path + ') but the ONNX session inputs are ['
        + inputNames.join(', ') + ']; refusing a mismatched conditioning geometry');
    }
  }
  if (!spec && graphHas54 && graphHas62) {
    throw new Error('ONNX session carries both condition54 and condition62 inputs; '
      + 'refusing an ambiguous conditioning geometry');
  }
  const dimensions = spec ? spec.dimensions
    : (graphHas62 ? 62 : (graphHas54 ? 54
      : (initialCondition != null ? initialCondition.length : null)));
  const inputName = dimensions === 62 ? 'condition62'
    : (dimensions === 54 ? 'condition54' : null);
  if (dimensions !== null && dimensions !== 54 && dimensions !== 62) {
    throw new Error('conditioning dimensions must be 54 or 62, got ' + dimensions);
  }

  const sparkApplied = !!(sparkEvaluation && sparkEvaluation.applied === true
    && sparkEvaluation.status === 'fresh');
  const stepApplied = dimensions === 62 && !!(stepEvaluation
    && stepEvaluation.applied === true);
  const maskOptions = { dimensions, sparkSignal: sparkApplied, stepSignal: stepApplied };
  let conditionValues = initialCondition == null
    ? null : maskConditionVector(initialCondition, maskOptions);
  if (conditionProvider) {
    const initial = await conditionProvider({ stage: 'prefill', stepIndex: 0, tokenIds: [] });
    if (initial !== null && initial !== undefined) {
      conditionValues = maskConditionVector(initial, maskOptions);
    }
  }
  // A caller with no conditioning signal (the parity lane) gets the
  // explicit zero state when the graph requires the feed, never an
  // invented signal and never a missing-feed crash.
  if (conditionValues === null && inputName !== null && inputNames
      && inputNames.includes(inputName)) {
    conditionValues = new Float32Array(dimensions);
  }
  const diagnostics = diagnosticsWanted && conditionValues !== null;
  const loopEnabled = session.outputNames?.includes('loop46_depth') === true;
  if (Boolean(opts.loop46) !== loopEnabled) throw new Error('Mismatched declared loop46 output');
  const actualLoopPasses = session.outputNames?.includes('loop46_executed') === true;
  if (actualLoopPasses !== (opts.loop46?.executed_output === 'loop46_executed') || (actualLoopPasses && !loopEnabled))
    throw new Error('Mismatched declared loop46 executed-pass output');
  const primary = makeCache(ort, L, H, Dh, W, n, fastValues);
  const baseline = diagnostics ? makeCache(ort, L, H, Dh, W, n, fastValues) : null;
  const receipts = [];
  const loopBins = [0, 0, 0, 0];
  let loopExecuted = 0;
  let logits = null;
  const gen = [];
  let stopReason = 'cap';
  // Count actual positions accepted by the ONNX graph, rather than
  // estimating from emitted strings. Diagnostics use a separate cache.
  let evaluatedPositions = 0, diagnosticPositions = 0, terminalCommitted = false;
  let selectedTokens = 0;

  const runCache = async (cache, tokenIds, condition) => {
    const idsTensor = new ort.Tensor('int64', BigInt64Array.from(tokenIds.map(BigInt)), [1, tokenIds.length]);
    const conditionTensor = condition === null ? null
      : new ort.Tensor('float32', Float32Array.from(condition), [1, dimensions]);
    const inputs = { ids: idsTensor, ...cache };
    if (conditionTensor && inputName) inputs[inputName] = conditionTensor;
    let output;
    try {
      output = await session.run(inputs);
    } finally {
      disposeTensor(idsTensor);
      disposeTensor(conditionTensor);
    }
    if (loopEnabled || output.loop46_depth || output.loop46_executed) {
      try {
        const depths = output.loop46_depth?.data;
        if (!loopEnabled || !depths || depths.length !== tokenIds.length
            || !depths.every(k => Number.isInteger(k) && k >= 1 && k <= 4)) {
          throw new Error('Invalid loop46 per-token depth');
        }
        const executed = output.loop46_executed?.data;
        if (actualLoopPasses !== Boolean(executed)
            || (actualLoopPasses && (executed.length !== depths.length
              || !executed.every((k,i) => Number.isInteger(k) && k >= depths[i] && k <= 4))))
          throw new Error('Invalid loop46 executed-pass receipt');
        if (cache === primary) {
          for (const k of depths) loopBins[k - 1]++;
          // Legacy graph always evaluates all four; the causal split graph
          // explicitly reports the number of shared-pass calls per position.
          loopExecuted += actualLoopPasses ? executed.reduce((sum,k)=>sum+k,0) : 4 * depths.length;
        }
      } catch (error) {
        for (const k of ['logits','nk','nv','ns','nfast']) disposeTensor(output[k]);
        throw error;
      } finally {
        disposeTensor(output.loop46_depth);
        disposeTensor(output.loop46_executed);
      }
    }
    if (cache === primary) evaluatedPositions += tokenIds.length;
    else diagnosticPositions += tokenIds.length;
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
    // Frozen per turn: the provider is not called again on decode
    // steps, so the same masked vector conditions prefill and every
    // token. This is the contract even when a stale manifest field
    // claims per_token_dynamic.
    logits = await runCache(primary, tokenIds, conditionValues);
    let maxLogitShift = null;
    if (baseline) {
      const zero = new Float32Array(dimensions);
      const baselineLogits = await runCache(baseline, tokenIds, zero);
      let max = 0;
      for (let i = 0; i < logits.length; i++) max = Math.max(max, Math.abs(logits[i] - baselineLogits[i]));
      maxLogitShift = max;
    }
    if (conditionValues) {
      const hash = await conditionHash(conditionValues);
      const liveSlots = COND54_LIVE_SLOTS
        + (sparkApplied ? 36 : 0)
        + (stepApplied && Array.isArray(stepEvaluation.mask8)
          ? stepEvaluation.mask8.filter(Boolean).length : 0);
      const receipt = {
        stage,
        stepIndex,
        input: inputName,
        dimensions,
        label: COND54_HER54_LABEL
          + (sparkApplied ? '; ' + COND54_SPARK_LABEL
            : '; slots 18-53 exact zero unless a fresh spark_signal block is fed')
          + (dimensions === 62
            ? (stepApplied ? '; ' + COND62_STEP_LABEL
              : '; slots 54-61 exact zero unless a step_signal evaluation is fed')
            : ''),
        live_slots: liveSlots,
        masked_slots: [
          sparkApplied
            ? 'none; HER54 hash features 19-53 replaced by spark_signal vector36'
            : '18-53 zero',
          ...(dimensions === 62
            ? [stepApplied
              ? '54-61 masked by step_signal mask8; absent and stale slots exact zero'
              : '54-61 zero']
            : []),
        ].join('; '),
        spark_signal: sparkEvaluation && typeof sparkEvaluation === 'object'
          ? {
            applied: sparkApplied,
            status: typeof sparkEvaluation.status === 'string' ? sparkEvaluation.status : 'absent',
            norm: Number.isFinite(sparkEvaluation.norm) ? sparkEvaluation.norm : null,
            saturation_fraction: Number.isFinite(sparkEvaluation.saturationFraction)
              ? sparkEvaluation.saturationFraction : null,
            tick: Number.isInteger(sparkEvaluation.tick) ? sparkEvaluation.tick : null,
            age_seconds: Number.isFinite(sparkEvaluation.ageSeconds)
              ? sparkEvaluation.ageSeconds : null,
            label: 'state/derivative SIMULATED (rigetti.sim.qvm, not QPU), respark RECORDED-derived',
            columns_note: sparkEvaluation.columnsNote || sparkColumnsNote(spec),
          }
          : { applied: false, status: 'absent', columns_note: sparkColumnsNote(spec) },
        step_signal: dimensions === 62
          ? (stepEvaluation && typeof stepEvaluation === 'object'
            ? {
              applied: stepApplied,
              status: typeof stepEvaluation.status === 'string' ? stepEvaluation.status : 'absent',
              source: typeof stepEvaluation.source === 'string' ? stepEvaluation.source : 'absent',
              counters: stepEvaluation.counters || null,
              age_seconds: Number.isFinite(stepEvaluation.ageSeconds)
                ? stepEvaluation.ageSeconds : null,
              stale_after_seconds: 480,
              slots: Array.isArray(stepEvaluation.slots) ? stepEvaluation.slots : [],
              columns_note: stepEvaluation.columnsNote || stepColumnsNote(spec),
            }
            : { applied: false, status: 'absent', columns_note: stepColumnsNote(spec) })
          : null,
        frozen_per_turn: true,
        per_token_dynamic: false,
        condition_hash: hash,
        c54_hash: hash,
        max_logit_shift: maxLogitShift,
        logit_shift_measured: maxLogitShift !== null,
      };
      receipts.push(receipt);
      if (typeof onConditionReceipt === 'function') onConditionReceipt(receipt);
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
      selectedTokens++;
      if (onPiece) onPiece(t, gen);
      if (t === eos_id || i === maxNewTokens - 1) {
        stopReason = t === eos_id ? 'eos' : 'cap';
        // Generation normally skips evaluating the final selected token
        // since no next logit is needed. On a durable learning turn we
        // still feed that exact token (including a selected EOS), once,
        // through the same native recurrence. No extra token is sampled.
        if (opts.commitFinalToken === true) {
          if (opts.yieldBetweenSteps === true) await new Promise(resolve => setTimeout(resolve, 0));
          await step([t], 'terminal_committed_token', i + 1);
          terminalCommitted = true;
        }
        break;
      }
      // Phone lane: yield to the browser between decode steps. The
      // session calls, order, and conditioning are identical; typing,
      // paint, and presence get a turn instead of one long main-thread
      // block beside a resident 100 MB session.
      if (opts.yieldBetweenSteps === true) await new Promise((resolve) => setTimeout(resolve, 0));
      await step([t], 'decode_step_' + (i + 1), i + 1);
    }
    return {
      tokenIds: gen,
      loop46: loopEnabled ? {
        schema: 'zeref-loop46-turn/v1', label: 'DERIVED', afterLayer: 46,
        depthHistogram: loopBins,
        selectedPasses: loopBins.reduce((n, count, i) => n + count * (i + 1), 0),
        executedPasses: loopExecuted,
        executedPassesMeasured: actualLoopPasses,
        hebbianWrites: loopBins.reduce((n, count) => n + count, 0),
        her54Written: false,
      } : null,
      stopReason,
      hebbianAccounting: {
        schema: 'zeref-hebbian-token-accounting/v1', label: 'DERIVED',
        prefillPositions: promptIds.length,
        evaluatedPositions, diagnosticPositions,
        selectedTokens, evaluatedSelectedTokens: evaluatedPositions - promptIds.length,
        terminalCommitted,
        // Replayed context is evaluated again because the graph prefill
        // starts with empty KV; this is not a count of novel text tokens.
        prefillReprocessesSuppliedPrompt: true,
        graphContract: 'one bounded Hebbian recurrence per evaluated graph position',
      },
      fastState: Float32Array.from(primary.fast.data),
      conditionReceipts: receipts,
      condition54Receipts: receipts,
      conditioning: spec
        ? { input: spec.input, dimensions: spec.dimensions, path: spec.path, frozenPerTurn: true }
        : (inputName ? { input: inputName, dimensions, frozenPerTurn: true } : null),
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
    foldedDigestText: typeof opts.foldedDigestText === 'string' ? opts.foldedDigestText : '',
    foldedReceipt: opts.foldedReceipt || null,
    evidence: opts.turnEvidence || null,
    skillContext: opts.skillContext || '',
  });
  const promptIds = tokenizer.encode(formatPrompt(assembled.messages), true);
  const dice = opts.makePick ? await opts.makePick(promptIds) : null; // null = greedy
  // Do not run a second resident model. A scratch retry is sequential,
  // only after an exact repeat and after generate has disposed its cache.
  // Both arms read the original fast state and one captured condition.
  const repeatRepairEnabled = opts.repeatRepairEnabled === true
    && !(opts.conditionDiagnostics ?? opts.condition54Diagnostics);
  const provider = opts.conditionProvider ?? opts.condition54Provider ?? null;
  let frozenInput = opts.initialCondition ?? opts.initialCondition54 ?? null;
  const primaryOpts = { ...opts, maxNewTokens, pick: dice ? dice.pick : null };
  if (repeatRepairEnabled) {
    if (provider) primaryOpts.conditionProvider = async (request) => {
      const value = await provider(request);
      if (value != null) frozenInput = Array.from(value);
      return value;
    };
    primaryOpts.onConditionReceipt = null;
    primaryOpts.onCondition54Receipt = null;
  }
  const primary = await generate(ort, session, dims, promptIds, primaryOpts);
  let scratchAccounting = null;
  const repair = await selectRepeatRepair(primary, {
    decode: (ids) => tokenizer.decode(ids), history, text, enabled: repeatRepairEnabled,
    cloudVisionHarness: assembled.groundingSources.includes('ESTIMATE private cloud camera observation') ? opts.turnEvidence?.cloudVisionHarness : null,
    generateScratch: async () => {
      const candidate = await generate(ort, session, dims, promptIds, {
        ...opts, maxNewTokens, conditionProvider: null, condition54Provider: null,
        initialCondition: frozenInput, initialCondition54: frozenInput,
        onPiece: null, onConditionReceipt: null, onCondition54Receipt: null,
        pick: repeatRepairPick(promptIds),
      });
      scratchAccounting = candidate.hebbianAccounting;
      return candidate;
    },
  });
  const generated = repair.result;
  if (repeatRepairEnabled) {
    const onReceipt = opts.onConditionReceipt ?? opts.onCondition54Receipt;
    if (typeof onReceipt === 'function') for (const row of generated.conditionReceipts) onReceipt(row);
  }
  const sparkEval = opts.conditionSparkSignal ?? opts.condition54SparkSignal ?? null;
  const stepEval = opts.conditionStepSignal ?? null;
  const sparkLive = !!(sparkEval && sparkEval.applied === true && sparkEval.status === 'fresh');
  const stepLive = !!(stepEval && stepEval.applied === true);
  const condDims = generated.conditioning ? generated.conditioning.dimensions : null;
  return {
    text: tokenizer.decode(generated.tokenIds),
    messages: assembled.messages,
    promptIds,
    tokenIds: generated.tokenIds,
    stopReason: generated.stopReason,
    fastState: generated.fastState,
    hebbianAccounting: {
      ...generated.hebbianAccounting,
      selectedBranch: repair.receipt.selected,
      discardedEvaluatedPositions: repair.receipt.selected === 'alternate'
        ? primary.hebbianAccounting.evaluatedPositions
        : scratchAccounting?.evaluatedPositions ?? 0,
      discardedBranchIncomplete: repair.receipt.attempted === true && scratchAccounting === null,
    },
    conditionReceipts: generated.conditionReceipts,
    condition54Receipts: generated.condition54Receipts,
    conditioning: generated.conditioning,
    servingReceipt: {
      loop46: generated.loop46,
      repeatRepair: repair.receipt,
      promptTokens: assembled.promptTokens,
      maxPromptTokens,
      historyKept: assembled.historyKept,
      groundingSources: assembled.groundingSources,
      planetarySkillContextDisplaced: assembled.skillContextDisplaced,
      planetarySkillPresent: assembled.messages.some(m=>m.role==='system'&&m.content===opts.skillContext&&typeof opts.skillContext==='string'&&opts.skillContext.startsWith('PLANETARY | TEACHER_NOT_BEAST_VOICE | procedure ')),
      foldedContinuity: assembled.foldedContinuity,
      userShortened: assembled.userShortened,
      contextChars: assembled.allocation.chars,
      contextSections: assembled.allocation.kept.map((s) => ({ kind: s.kind, chars: s.chars, truncated: s.truncated, payloadComplete: s.payloadComplete === true })),
      contextDropped: assembled.allocation.dropped.map((s) => s.kind),
      stopReason: generated.stopReason,
      conditioning: generated.conditioning,
      conditionLabel: COND54_HER54_LABEL
        + (sparkLive ? '; ' + COND54_SPARK_LABEL
          : '; slots 18-53 exact zero unless a fresh spark_signal block is fed')
        + (condDims === 62
          ? (stepLive ? '; ' + COND62_STEP_LABEL
            : '; slots 54-61 exact zero unless a step_signal evaluation is fed')
          : ''),
      conditionLiveSlots: COND54_LIVE_SLOTS + (sparkLive ? 36 : 0)
        + (stepLive && Array.isArray(stepEval.mask8)
          ? stepEval.mask8.filter(Boolean).length : 0),
      condition54Label: sparkLive
        ? COND54_HER54_LABEL + '; ' + COND54_SPARK_LABEL
        : COND54_LABEL,
      condition54LiveSlots: sparkLive ? 54 : COND54_LIVE_SLOTS,
      sparkSignal: sparkEval,
      stepSignal: stepEval,
      conditionFrozenPerTurn: true,
      condition54FrozenPerTurn: true,
      perTokenDynamic: false,
    },
    receipt: repair.receipt.selected === 'alternate'
      ? { mode: 'DERIVED classical native scratch retry', primary: dice ? dice.receipt : { mode: 'greedy' }, temperature: 0.6 }
      : (dice ? dice.receipt : { mode: 'greedy' }),
  };
}

