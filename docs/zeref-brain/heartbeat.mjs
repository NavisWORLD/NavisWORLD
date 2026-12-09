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

export async function createHeartbeatRecord({
  identity = IDENTITY,
  kind = 'zeref',
  inputText = '',
  outputText = '',
  physicsBefore = null,
  physicsAfter = null,
  model = {},
  condition54 = null,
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
