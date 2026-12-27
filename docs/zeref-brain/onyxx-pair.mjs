// The branch CDN can serve latest and meta from different revisions, or
// keep serving the same pair after the producer has published a new one.
// Only fixed public URLs are used. No messages or sensor values leave here.
import {newestRunnerReceipt} from './step-signal.mjs?v=step2d';
const REF = 'https://api.github.com/repos/NavisWORLD/The-beast-box-/git/ref/heads/zeref-onyxx-layer';
const RAW = 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/';
const RUNNER = 'live/zeref_pin_weights.json';
const REF_INTERVAL = 120000;

export function matched(latest, meta) {
  const info = latest?.world_spark?.info;
  const gain = meta?.world_spark?.gain_p;
  return latest?.schema === 'zeref-onyxx-layer-cycle/v1' && latest.chain_verified === true
    && meta?.schema === 'zeref-onyxx-live-meta/v1' && meta.ledger?.verified === true
    && Number.isSafeInteger(latest.tick) && latest.tick === meta.tick
    && Number.isSafeInteger(latest.chain_seq) && latest.chain_seq === meta.chain_seq
    && /^[a-f0-9]{64}$/.test(latest.chain_head) && latest.chain_head === meta.chain_head
    && Number.isSafeInteger(info?.steps) && info.steps === meta.world_spark?.steps
    && Number.isFinite(info.p) && Number.isFinite(gain) && Math.abs(info.p - gain) <= 1e-9
    && Number.isFinite(Date.parse(meta.generated_at_utc));
}

function ages({latest, meta}, now) {
  const elapsed = (now - Date.parse(meta.generated_at_utc)) / 1000;
  const spark = meta.spark_signal || latest.spark_signal;
  const step = meta.step_signal || latest.step_signal;
  return {
    spark: Number.isFinite(spark?.tick_at_epoch) ? now / 1000 - spark.tick_at_epoch
      : Number.isFinite(spark?.tick_age_seconds) ? elapsed + spark.tick_age_seconds : Infinity,
    runner: Number.isFinite(step?.runner_age_seconds) && step.runner_age_seconds >= 0
      && step.mask8?.slice(2, 5).filter(Boolean).length === 3
      ? elapsed + step.runner_age_seconds : Infinity,
    elapsed,
  };
}

// Per document, one matched pair, one small runner receipt, one head lookup.
// The age test here schedules reads only. The turn evaluators still apply
// their own 480 s cutoffs to the original clocks, including on network errors.
export function pairReader() {
  let best = null, lastRef = -Infinity, lastRunner = -Infinity, flight, runnerFlight, receipt;
  function accept(latest, meta, source, now) {
    if (!matched(latest, meta) || Date.parse(meta.generated_at_utc) > now + 60000) return;
    if (best && (meta.tick <= best.meta.tick || meta.chain_seq <= best.meta.chain_seq
        || Date.parse(meta.generated_at_utc) < Date.parse(best.meta.generated_at_utc))) return;
    best = {latest, meta, source};
  }
  return async (latest, meta, read, now = Date.now()) => {
    accept(latest, meta, 'branch', now);
    const a = best && ages(best, now);
    if (!a || a.spark >= 360 || a.spark < 0 || a.runner >= 360 || a.elapsed >= 360) {
      if (!flight && (now < lastRef || now - lastRef >= REF_INTERVAL)) {
        lastRef = now;
        flight = (async () => {
          const ref = await read(REF);
          const sha = ref?.object?.sha;
          if (ref?.object?.type !== 'commit' || !/^[0-9a-f]{40}$/.test(sha)) return;
          const [cycle, stamp] = await Promise.all(['latest', 'meta'].map(
            name => read(RAW + sha + '/zeref/onyxx-' + name + '.json')));
          accept(cycle, stamp, sha, now);
        })().catch(() => {}).finally(() => { flight = null; });
      }
      if (flight) await flight;
    }
    if (!best || ages(best, now).runner >= 420) {
      if (!runnerFlight && (now < lastRunner || now - lastRunner >= REF_INTERVAL)) {
        lastRunner = now;
        runnerFlight = (async () => {
          const r = await read(RUNNER);
          const valid = newestRunnerReceipt([r], now);
          if (!valid) return;
          if (!receipt || valid.spark_live_step >= receipt.spark_live_step &&
              Date.parse(valid.spark_live_step_at) > Date.parse(receipt.spark_live_step_at)) receipt = valid;
        })().catch(() => {}).finally(() => { runnerFlight = null; });
      }
      if (runnerFlight) await runnerFlight;
    }
    return { ...(best || {latest: null, meta: null, source: 'unavailable'}), receipt };
  };
}
export const freshestPair = pairReader();
