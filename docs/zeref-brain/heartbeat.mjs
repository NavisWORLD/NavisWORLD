const IDENTITY = 'bb-deada969';

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function safeState(snapshot) {
  if (!isRecord(snapshot) || !Array.isArray(snapshot.state) || snapshot.state.length !== 54) return null;
  return snapshot.state.map((value) => finite(value) ? Math.max(-1, Math.min(1, value)) : null);
}

async function sha256Text(value) {
  const bytes = new TextEncoder().encode(String(value));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Evidence only: the frozen vector was supplied to completed primary
// browser ONNX steps. The hash is the core's Float32 byte hash, not the
// legacy JSON hash of the 54D physics snapshot, and it makes no learning,
// logit-effect, device-measurement, or authority claim.
const MAX_CONDITION_RECEIPTS = 256;

export function summarizeConditionEvidence(conditionMode, receipts) {
  const input = conditionMode === 'onnx_condition62' ? 'condition62'
    : conditionMode === 'onnx_condition54' ? 'condition54' : null;
  const width = input === 'condition62' ? 62 : input === 'condition54' ? 54 : null;
  const absent = (reason) => ({
    schema: 'zeref-condition-evidence/v1',
    label: 'DERIVED',
    scope: 'primary_pinned_talk',
    present: false,
    input: null,
    width: null,
    sha256: null,
    hashEncoding: null,
    prefillSteps: 0,
    decodeSteps: 0,
    frozenPerTurn: null,
    reason,
  });
  if (!input) return absent('not_onnx_conditioned');
  if (!Array.isArray(receipts) || receipts.length === 0)
    return absent('no_completed_step_receipts');
  if (receipts.length > MAX_CONDITION_RECEIPTS)
    return absent('receipt_bound_exceeded');
  const first = receipts[0];
  if (!isRecord(first) || typeof first.condition_hash !== 'string'
      || !/^[a-f0-9]{64}$/.test(first.condition_hash))
    return absent('condition_hash_missing_or_invalid');
  for (let i = 0; i < receipts.length; i++) {
    const receipt = receipts[i];
    const stage = i === 0 ? 'prefill_seq_gt_1' : 'decode_step_' + i;
    if (!isRecord(receipt) || receipt.stage !== stage || receipt.stepIndex !== i
        || receipt.input !== input || receipt.dimensions !== width)
      return absent('receipt_geometry_or_order_mismatch');
    if (receipt.frozen_per_turn !== true || receipt.per_token_dynamic !== false)
      return absent('receipt_not_frozen');
    if (receipt.condition_hash !== first.condition_hash)
      return absent('condition_hash_changed');
  }
  return {
    ...absent(null),
    present: true,
    input,
    width,
    sha256: first.condition_hash,
    hashEncoding: 'float32_bytes_sha256',
    prefillSteps: 1,
    decodeSteps: receipts.length - 1,
    frozenPerTurn: true,
  };
}

export function conditionEvidenceLine(evidence) {
  if (!evidence || !evidence.present)
    return 'conditioning evidence: DERIVED, present false, width unavailable (' +
      (evidence && evidence.reason || 'no_persisted_heartbeat_evidence') + ')';
  return 'conditioning evidence: DERIVED, ' + evidence.input
    + ' present true, width ' + evidence.width
    + ', prefill ' + evidence.prefillSteps + ', decode ' + evidence.decodeSteps
    + ', frozen true, Float32 sha256 ' + evidence.sha256;
}

export async function createHeartbeatRecord({
  identity = IDENTITY,
  kind = 'zeref',
  inputText = '',
  outputText = '',
  physicsBefore = null,
  physicsAfter = null,
  model = {},
  condition54 = null,
  conditionReceipts = undefined,
  feedback = {},
  versions = {},
  timestamp = new Date().toISOString(),
} = {}) {
  if (identity !== IDENTITY) throw new Error('heartbeat identity does not match the canonical Zeref identity');
  if (!['zeref', 'guest'].includes(kind)) throw new Error('unsupported heartbeat kind');
  const before = safeState(physicsBefore);
  const after = safeState(physicsAfter);
  const conditionValues = Array.isArray(condition54) && condition54.length === 54
    && condition54.every((value) => finite(value) && Math.abs(value) <= 1)
    ? condition54.map((value) => Math.fround(value))
    : null;
  const tick = physicsAfter && Number.isInteger(physicsAfter.tick) ? physicsAfter.tick : null;
  const conditionMode = model.conditioning || 'none';
  const conditionHash = conditionMode === 'onnx_condition54' && conditionValues
    ? await sha256Text(JSON.stringify(conditionValues)) : null;
  const inputHash = await sha256Text(inputText);
  const outputHash = await sha256Text(outputText);
  const stateHash = after ? await sha256Text(JSON.stringify(after)) : null;
  return {
    schema: 'zeref-heartbeat/v1',
    identity,
    kind,
    tick,
    timestamp,
    cycle: ['sense', 'transduce', 'integrate', 'infer', 'act', 'remember'],
    input: { sha256: inputHash, characters: String(inputText).length },
    state: {
      dimensions: 54,
      coreDimensions: 12,
      expansionDimensions: 42,
      before,
      after,
      observed: physicsAfter && Number.isInteger(physicsAfter.observed) ? physicsAfter.observed : null,
      gain: physicsAfter && finite(physicsAfter.gain) ? physicsAfter.gain : null,
      sha256: stateHash,
    },
    recurrence: {
      equation: 'N_next = sin(p*N + u)',
      gain: physicsAfter && finite(physicsAfter.gain) ? physicsAfter.gain : null,
      boundedOutput: true,
    },
    model: {
      id: model.id || null,
      name: model.name || null,
      source: model.source || null,
      dtype: model.dtype || null,
      device: model.device || null,
      checkpoint: model.checkpoint || null,
      conditioning: conditionMode,
      condition54Sha256: conditionHash,
      ...(conditionReceipts === undefined ? {} : {
        conditionEvidence: summarizeConditionEvidence(conditionMode, conditionReceipts),
      }),
    },
    body: {
      engine: 'moonwraith',
      observed: !!feedback.moonwraithObserved,
      status: feedback.moonwraithObserved ? 'observed' : 'not_connected_to_this_chat_turn',
    },
    output: { sha256: outputHash, characters: String(outputText).length },
    feedback: {
      runtimeAdvanced: !!feedback.runtimeAdvanced,
      independentThought: !!feedback.independentThought,
    },
    versions: isRecord(versions) ? versions : {},
  };
}
