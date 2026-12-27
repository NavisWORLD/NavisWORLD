// HER54 freshness contract, one logic for every page surface.
//
// Two different sources, two named bounds, never mixed:
// - The phase2 receipt (docs/live/zeref_pin_weights.json) refreshes
//   from the box loop about every 10 minutes. A page may call it
//   FRESH for 30 minutes (cadence plus run and CDN slack, the same
//   bound the Onyxx console already used). The independent watchdog
//   alarm in Beast Box fires at 90 minutes; that is an alarm bound,
//   not a page label.
// - The Onyxx live cycle meta carries its own cadence contract,
//   stale_after_s 900. A page may call the cycle FRESH for 15
//   minutes, matching the meta and the Onyxx console. The HER54
//   panel used 10 minutes, so the same cycle read FRESH in Onyxx
//   and STALE on the panel for five minutes of every cycle.
// Fail closed: missing, malformed, future dated, wrong schema, or
// phase2 not PASS is never FRESH. The label says STALE or
// unavailable and keeps the age when an age exists. Nothing here
// invents a value, and a stale receipt never feeds conditioning:
// slots 0-17 come from the local HER54 runtime or a fresh Onyxx
// cycle, labelled DERIVED, and stale sources feed exact zeros or
// stay labelled stale on the surface that shows them.

export const HER54_RECEIPT_FRESH_MS = 30 * 60 * 1000;
export const HER54_CYCLE_FRESH_MS = 15 * 60 * 1000;
export const HER54_RECEIPT_SCHEMA = 'onyxx-her54-receipt/v1';

const finite = (value) => typeof value === 'number' && Number.isFinite(value);

export function her54AgeText(ageMs) {
  if (!finite(ageMs) || ageMs < 0) return '';
  const s = Math.floor(ageMs / 1000);
  if (s < 60) return s + 's';
  if (s < 3600) return Math.floor(s / 60) + 'm';
  if (s < 86400) return Math.floor(s / 3600) + 'h' + Math.floor((s % 3600) / 60) + 'm';
  return Math.floor(s / 86400) + 'd' + Math.floor((s % 86400) / 3600) + 'h';
}

// Evaluate the published phase2 receipt at nowMs. Returns a plain
// status object every surface renders the same way.
export function evaluateHer54Receipt(receipt, nowMs = Date.now()) {
  const base = { fresh: false, status: 'unavailable', ageMs: null,
    phase2: null, generatedAt: null, label: 'HER54 receipt unavailable' };
  if (!receipt || typeof receipt !== 'object') return base;
  if (receipt.schema !== HER54_RECEIPT_SCHEMA) {
    return { ...base, status: 'invalid',
      label: 'HER54 receipt invalid, schema not recognised' };
  }
  const phase2 = receipt.phase2 && typeof receipt.phase2.status === 'string'
    ? receipt.phase2.status : null;
  const generatedAt = typeof receipt.generated_at_utc === 'string'
    ? receipt.generated_at_utc : null;
  const born = generatedAt ? Date.parse(generatedAt) : NaN;
  if (!Number.isFinite(born) || !finite(nowMs)) {
    return { ...base, status: 'invalid', phase2, generatedAt,
      label: 'HER54 receipt has no usable timestamp, age not guessed' };
  }
  const ageMs = nowMs - born;
  if (ageMs < 0) {
    return { ...base, status: 'invalid', phase2, generatedAt, ageMs,
      label: 'HER54 receipt is future dated, not shown fresh' };
  }
  const age = her54AgeText(ageMs);
  if (phase2 !== 'PASS') {
    return { ...base, status: 'stale', phase2, generatedAt, ageMs,
      label: 'HER54 phase 2 ' + (phase2 || 'unknown') + ', receipt '
        + age + ' old, STALE' };
  }
  if (ageMs > HER54_RECEIPT_FRESH_MS) {
    return { ...base, status: 'stale', phase2, generatedAt, ageMs,
      label: 'HER54 phase 2 PASS, receipt ' + age + ' old, STALE' };
  }
  return { fresh: true, status: 'fresh', phase2, generatedAt, ageMs,
    label: 'HER54 phase 2 PASS, receipt ' + age + ' old, FRESH' };
}

// Evaluate an Onyxx live cycle timestamp against the meta cadence
// contract (stale_after_s 900).
export function evaluateHer54Cycle(generatedAtUtc, nowMs = Date.now()) {
  const born = typeof generatedAtUtc === 'string' ? Date.parse(generatedAtUtc) : NaN;
  if (!Number.isFinite(born) || !finite(nowMs)) {
    return { fresh: false, status: 'unavailable', ageMs: null,
      label: 'HER54 live cycle unavailable' };
  }
  const ageMs = nowMs - born;
  if (ageMs < 0) {
    return { fresh: false, status: 'invalid', ageMs,
      label: 'HER54 live cycle future dated, not shown fresh' };
  }
  const age = her54AgeText(ageMs);
  const fresh = ageMs <= HER54_CYCLE_FRESH_MS;
  return { fresh, status: fresh ? 'fresh' : 'stale', ageMs,
    label: 'HER54 live cycle ' + age + ' old, ' + (fresh ? 'FRESH' : 'STALE') };
}
