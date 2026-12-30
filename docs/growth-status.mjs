// Policy is separate from runtime observations and from the behavioral scores.
export const policy = Object.freeze({
  version: 'measure-2026-12-27',
  gate_overrides: true, automatic_wake: true, autonomous_growth: true,
  live_hebbian: true, automatic_candidate_promotion: true,
  automatic_live_upgrades: true, continuous_education: true,
  independent_evaluation: true, behavioral_qualification_blockers: false,
  checkpoint_rollback: true, append_only_memory: true,
});
const PIN = 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/apps/beastbox-cloud/lib/rawrphos-public-pin.json';
const labels = { autonomous_growth:'Autonomous growth', live_hebbian:'Live Hebbian learning',
  automatic_candidate_promotion:'Candidate promotion', automatic_live_upgrades:'Live upgrades',
  automatic_wake:'Wake authorization', continuous_education:'Continuous education',
  independent_evaluation:'Independent evaluation' };

export function observation(pin, manifest) {
  const p = pin?.promotion, d = p?.promotion_decision;
  if (!Number.isInteger(pin?.training_steps) || !/^[0-9a-f]{64}$/.test(pin.checkpoint_sha256 || '') ||
      pin.training_steps !== manifest?.provenance?.training_steps ||
      pin.checkpoint_sha256 !== manifest?.provenance?.checkpoint_sha256) {
    return 'Pin and browser checkpoint differ or are unavailable. Upgrade parity unverified.';
  }
  const line = 'Browser and pin match at step ' + pin.training_steps + ' · ' + pin.checkpoint_sha256.slice(0,12);
  if (d?.policy !== policy.version || d.technical_integrity !== true || d.behavioral_qualification_blockers !== false ||
      d.candidate_checkpoint_sha256 !== pin.checkpoint_sha256 || d.promote !== true || d.report_only !== false) {
    return line + '. No matching measurement policy receipt on this pin.';
  }
  const repairs = [...new Set([...(p.corrective_education || []), ...(d.corrective_education || [])].map(r => r.measurement).filter(Boolean))];
  return line + '. Technical proof verified by trainer. NLL change ' + (Number.isFinite(d.delta_vs_pin_nats) ? d.delta_vs_pin_nats.toFixed(6) : 'unavailable')
    + ' · leaks ' + (d.candidate_action_leaks ?? 'unavailable') + '. Corrective education · ' + (repairs.join(', ').replaceAll('_',' ') || 'see training report');
}

export function mountPolicy(doc = document) {
  for (const anchor of doc.querySelectorAll('[data-policy-anchor]')) {
    const details = doc.createElement('details');
    details.className = 'small';
    details.setAttribute('data-growth-policy','');
    anchor.before(details);
  }
  for (const root of doc.querySelectorAll('[data-growth-policy]')) {
    const summary = doc.createElement('summary');
    summary.textContent = 'Growth policy · ENABLED';
    const body = doc.createElement('p');
    body.style.whiteSpace = 'pre-line';
    body.textContent = Object.entries(labels).map(([k,label]) => label + ' · ' + (policy[k] ? 'ENABLED' : 'DISABLED')).join('\n')
      + '\nScores stay visible. Misses trigger corrective education. Authorization does not certify behavior.';
    const status = doc.createElement('p');
    status.textContent = 'Open for checkpoint and measurement receipts.';
    const run = doc.createElement('a');
    run.textContent = 'Training reports';
    run.href = 'https://github.com/NavisWORLD/The-beast-box-/actions/workflows/zeref-continuous-learning-006.yml';
    root.replaceChildren(summary, body, status, run);
    root.addEventListener('toggle', async () => {
      if (!root.open) return;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        status.textContent = 'Checking the current pin…';
        const [pin, manifest] = await Promise.all([PIN, './zeref-brain/manifest.json'].map(async url => {
          const r = await fetch(url, {cache:'no-store',signal:controller.signal});
          if (!r.ok) throw Error('unavailable');
          return r.json();
        }));
        status.textContent = observation(pin, manifest);
        if (/^https:\/\/github\.com\/NavisWORLD\/The-beast-box-\/actions\/runs\/\d+$/.test(pin.promotion?.workflow_run)) run.href = pin.promotion.workflow_run;
      } catch { status.textContent = 'Checkpoint measurements unavailable. Try again after reconnecting.'; }
      finally { clearTimeout(timeout); }
    });
  }
}
