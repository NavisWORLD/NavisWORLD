// Conditioning contract for the pinned browser brain.
//
// Two served geometries are accepted, and only these two:
//   condition54, dimensions 54, path cond54_direct (old pins, rollback)
//   condition62, dimensions 62, path cond62_direct (new pins)
// Slots 0-17 are HER54 DERIVED. Slots 18-53 are the spark_signal
// vector36 (state/derivative SIMULATED, respark RECORDED-derived),
// fresh-gated in spark-signal.mjs. Slots 54-61, on a 62 pin only, are
// the step_signal vector8 (see step-signal.mjs for slot names and
// labels), fresh-gated for the runner and round slots.
// The assembled vector is frozen for the whole turn: it conditions
// prefill and every decode step unchanged. That is the trained
// geometry. A manifest field named per_token_dynamic, true or false,
// does not change it; a true value is a stale export field and the
// receipt says frozen per turn instead of repeating it.
// Any contradictory manifest (input, dimensions, and path disagreeing,
// unknown geometry, negative column norms, a step-live claim on a 54
// pin) is refused here, before any session is built. Missing optional
// metadata is not a contradiction: it is reported unavailable, never
// filled in with a guessed live flag or norm.

export const CONDITIONING_GEOMETRIES = Object.freeze({
  condition54: Object.freeze({ input: 'condition54', dimensions: 54, path: 'cond54_direct' }),
  condition62: Object.freeze({ input: 'condition62', dimensions: 62, path: 'cond62_direct' }),
});

const finite = (value) => typeof value === 'number' && Number.isFinite(value);

function conditioningOf(manifestOrConditioning) {
  if (!manifestOrConditioning || typeof manifestOrConditioning !== 'object') return null;
  if (manifestOrConditioning.conditioning
      && typeof manifestOrConditioning.conditioning === 'object') {
    return manifestOrConditioning.conditioning;
  }
  if (typeof manifestOrConditioning.input === 'string'
      || Number.isInteger(manifestOrConditioning.dimensions)) {
    return manifestOrConditioning;
  }
  return null;
}

function normOrNull(norms, key) {
  if (!norms || typeof norms !== 'object' || !(key in norms)) return null;
  const value = norms[key];
  if (!finite(value) || value < 0) {
    throw new Error('manifest conditioning cond_in_column_norms.' + key
      + ' must be a finite non-negative number');
  }
  return value;
}

function liveFlagOrNull(conditioning, key) {
  if (!(key in conditioning) || conditioning[key] === null
      || conditioning[key] === undefined) return null;
  if (typeof conditioning[key] !== 'boolean') {
    throw new Error('manifest conditioning ' + key + ' must be true or false');
  }
  return conditioning[key];
}

// Resolve a manifest (or its conditioning block) to the one geometry
// the page will serve. Returns null when the manifest declares no
// conditioning at all (a pre-conditioning pin; the caller then refuses
// any condition input the graph happens to carry). Throws on every
// contradiction, so a 62 manifest can never be served into a 54 graph
// or the other way round by accident.
export function resolveConditioningSpec(manifestOrConditioning) {
  const conditioning = conditioningOf(manifestOrConditioning);
  if (!conditioning) return null;
  const geometry = CONDITIONING_GEOMETRIES[conditioning.input];
  if (!geometry) {
    throw new Error('manifest conditioning input '
      + JSON.stringify(conditioning.input ?? null)
      + ' is not a served geometry (condition54 or condition62); refusing');
  }
  if (conditioning.dimensions !== geometry.dimensions) {
    throw new Error('manifest conditioning dimensions '
      + JSON.stringify(conditioning.dimensions ?? null) + ' disagree with input '
      + geometry.input + ' (' + geometry.dimensions + '); refusing');
  }
  if (conditioning.path !== geometry.path) {
    throw new Error('manifest conditioning path '
      + JSON.stringify(conditioning.path ?? null) + ' disagrees with input '
      + geometry.input + ' (' + geometry.path + '); refusing');
  }
  const norms = conditioning.cond_in_column_norms;
  const sparkLive = liveFlagOrNull(conditioning, 'spark_slots_18_53_live');
  const stepLive = liveFlagOrNull(conditioning, 'step_slots_54_61_live');
  if (geometry.dimensions === 54 && stepLive === true) {
    throw new Error('manifest conditioning claims step_slots_54_61_live on a '
      + 'condition54 pin, which has no slots 54-61; refusing');
  }
  return Object.freeze({
    input: geometry.input,
    dimensions: geometry.dimensions,
    path: geometry.path,
    sparkSlotsLive: sparkLive,
    stepSlotsLive: geometry.dimensions === 62 ? stepLive : null,
    columnNorms: Object.freeze({
      slots_0_11: normOrNull(norms, 'slots_0_11'),
      slots_12_17: normOrNull(norms, 'slots_12_17'),
      slots_18_53: normOrNull(norms, 'slots_18_53'),
      slots_54_61: geometry.dimensions === 62 ? normOrNull(norms, 'slots_54_61') : null,
    }),
    stepSlotMap: conditioning.step_slot_map && typeof conditioning.step_slot_map === 'object'
      ? conditioning.step_slot_map : null,
    // The served contract, whatever the export field says.
    frozenPerTurn: true,
    perTokenDynamic: false,
    stalePerTokenDynamicField: conditioning.per_token_dynamic === true,
  });
}

const fmtNorm = (value) => (finite(value) ? value.toFixed(6) : 'unavailable');

// Manifest-driven columns note for spark slots 18-53. This replaces the
// old fixed claim that the columns are zero: at pin 54,704 they are
// trained (norm 0.046310) and the fixed claim was false. The note now
// reads the served pin's own live flag and column norm, and claims
// function-preserving only when the manifest itself says not live
// with a zero or absent norm.
export function sparkColumnsNote(manifestOrConditioningOrSpec) {
  let spec = null;
  try {
    spec = manifestOrConditioningOrSpec
      && typeof manifestOrConditioningOrSpec === 'object'
      && 'sparkSlotsLive' in manifestOrConditioningOrSpec
      ? manifestOrConditioningOrSpec
      : resolveConditioningSpec(manifestOrConditioningOrSpec);
  } catch {
    return 'columns 18-53 live status unavailable (manifest conditioning '
      + 'contradiction); no zero-column claim is made';
  }
  if (!spec) {
    return 'columns 18-53 live status unavailable from the manifest; '
      + 'no zero-column claim is made';
  }
  const norm = spec.columnNorms.slots_18_53;
  if (spec.sparkSlotsLive === true) {
    return 'columns 18-53 are trained live in the served pin '
      + '(spark_slots_18_53_live true, cond_in column norm slots_18_53 '
      + fmtNorm(norm) + '), so feeding them changes the logits';
  }
  if (spec.sparkSlotsLive === false && (norm === null || norm === 0)) {
    return 'columns 18-53 are not live in the served pin '
      + '(spark_slots_18_53_live false, cond_in column norm slots_18_53 '
      + fmtNorm(norm) + '), so feeding them is function-preserving for this pin';
  }
  if (spec.sparkSlotsLive === false) {
    return 'manifest says spark_slots_18_53_live false but cond_in column norm '
      + 'slots_18_53 is ' + fmtNorm(norm) + '; the mismatch is labelled and no '
      + 'function-preserving claim is made';
  }
  return 'columns 18-53 live flag unavailable from the manifest '
    + '(cond_in column norm slots_18_53 ' + fmtNorm(norm)
    + '); no zero-column claim is made';
}

// Manifest-driven columns note for step slots 54-61, 62 pins only.
export function stepColumnsNote(manifestOrConditioningOrSpec) {
  let spec = null;
  try {
    spec = manifestOrConditioningOrSpec
      && typeof manifestOrConditioningOrSpec === 'object'
      && 'stepSlotsLive' in manifestOrConditioningOrSpec
      ? manifestOrConditioningOrSpec
      : resolveConditioningSpec(manifestOrConditioningOrSpec);
  } catch {
    return 'columns 54-61 live status unavailable (manifest conditioning '
      + 'contradiction); no zero-column claim is made';
  }
  if (!spec || spec.dimensions !== 62) {
    return 'no step slots on this pin (condition54 geometry)';
  }
  const norm = spec.columnNorms.slots_54_61;
  if (spec.stepSlotsLive === true) {
    return 'columns 54-61 are trained live in the served pin '
      + '(step_slots_54_61_live true, cond_in column norm slots_54_61 '
      + fmtNorm(norm) + '), so feeding them changes the logits';
  }
  if (spec.stepSlotsLive === false && (norm === null || norm === 0)) {
    return 'columns 54-61 are not live in the served pin '
      + '(step_slots_54_61_live false, cond_in column norm slots_54_61 '
      + fmtNorm(norm) + '), so feeding them is function-preserving for this pin';
  }
  if (spec.stepSlotsLive === false) {
    return 'manifest says step_slots_54_61_live false but cond_in column norm '
      + 'slots_54_61 is ' + fmtNorm(norm) + '; the mismatch is labelled and no '
      + 'function-preserving claim is made';
  }
  return 'columns 54-61 live flag unavailable from the manifest '
    + '(cond_in column norm slots_54_61 ' + fmtNorm(norm)
    + '); no zero-column claim is made';
}

// Manifest-driven columns note for HER54 slots 0-17. The manifest
// carries cond_in column norms for slots 0-11 and 12-17 and no
// her54 live flag, so liveness is read from the norms alone and the
// note says so. Values are DERIVED bounded state in [-1,1] from the
// local HER54 runtime or a fresh Onyxx cycle; a stale source feeds
// exact zeros or stays labelled stale, never held as fresh.
export function her54ColumnsNote(manifestOrConditioningOrSpec) {
  let spec = null;
  try {
    spec = manifestOrConditioningOrSpec
      && typeof manifestOrConditioningOrSpec === 'object'
      && 'columnNorms' in manifestOrConditioningOrSpec
      ? manifestOrConditioningOrSpec
      : resolveConditioningSpec(manifestOrConditioningOrSpec);
  } catch {
    return 'columns 0-17 live status unavailable (manifest conditioning '
      + 'contradiction); no zero-column claim is made';
  }
  if (!spec) {
    return 'columns 0-17 live status unavailable from the manifest; '
      + 'no zero-column claim is made';
  }
  const a = spec.columnNorms.slots_0_11;
  const b = spec.columnNorms.slots_12_17;
  const combined = finite(a) && finite(b) ? Math.hypot(a, b) : null;
  if (combined !== null && combined > 0) {
    return 'columns 0-17 are trained live in the served pin '
      + '(cond_in column norms slots_0_11 ' + fmtNorm(a)
      + ', slots_12_17 ' + fmtNorm(b) + ', combined ' + fmtNorm(combined)
      + '; no her54 live flag in the manifest, read from norms), so '
      + 'feeding HER54 DERIVED state changes the logits';
  }
  if (combined === 0) {
    return 'columns 0-17 are not live in the served pin '
      + '(cond_in column norms slots_0_11 ' + fmtNorm(a)
      + ', slots_12_17 ' + fmtNorm(b)
      + '), so feeding HER54 DERIVED state is function-preserving for this pin';
  }
  return 'columns 0-17 live status unavailable from the manifest '
    + '(cond_in column norms slots_0_11 ' + fmtNorm(a)
    + ', slots_12_17 ' + fmtNorm(b) + '); no zero-column claim is made';
}

function checkedHer54(her54) {
  if (!Array.isArray(her54) || her54.length !== 54
      || !her54.every((value) => finite(value) && Math.abs(value) <= 1)) {
    throw new Error('HER54 state must contain 54 finite values in [-1,1]');
  }
  return her54;
}

// Assemble the exact vector fed to the graph, length matching the
// manifest geometry. HER54 slots 0-17 always. Spark slots 18-53 carry
// the evaluated vector36 only when that evaluation applied (fresh);
// otherwise exact zeros, and HER54 hash features 19-53 are overwritten
// either way, never fed. Step slots 54-61 (62 only) carry the
// evaluated vector8 with its mask already applied by
// evaluateStepSignal; absent or stale slots arrive as exact zeros.
export function assembleConditionVector({ dimensions, her54, sparkEvaluation = null, stepEvaluation = null } = {}) {
  if (dimensions !== 54 && dimensions !== 62) {
    throw new Error('conditioning dimensions must be 54 or 62, got '
      + JSON.stringify(dimensions ?? null));
  }
  const state = checkedHer54(her54);
  const out = Array(dimensions).fill(0);
  for (let i = 0; i < 18; i++) out[i] = state[i];
  const sparkVector = sparkEvaluation && sparkEvaluation.applied === true
    && sparkEvaluation.status === 'fresh'
    && Array.isArray(sparkEvaluation.vector36) && sparkEvaluation.vector36.length === 36
    && sparkEvaluation.vector36.every((value) => finite(value) && Math.abs(value) <= 1)
    ? sparkEvaluation.vector36 : null;
  if (sparkVector) {
    for (let i = 0; i < 36; i++) out[18 + i] = sparkVector[i];
  }
  if (dimensions === 62) {
    const stepVector = stepEvaluation && stepEvaluation.applied === true
      && Array.isArray(stepEvaluation.vector8) && stepEvaluation.vector8.length === 8
      && stepEvaluation.vector8.every((value) => finite(value) && Math.abs(value) <= 1)
      ? stepEvaluation.vector8 : null;
    if (stepVector) {
      const mask = Array.isArray(stepEvaluation.mask8) && stepEvaluation.mask8.length === 8
        ? stepEvaluation.mask8 : null;
      for (let i = 0; i < 8; i++) out[54 + i] = mask && mask[i] !== true ? 0 : stepVector[i];
    }
  }
  return out;
}
