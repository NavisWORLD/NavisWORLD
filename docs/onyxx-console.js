'use strict';
(() => {
  const SOURCES = {
    latest: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-onyxx-layer/zeref/onyxx-latest.json',
    meta: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-onyxx-layer/zeref/onyxx-meta.json',
    appetite: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-appetite-loop/zeref/appetite-state.json',
    study: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-self-study/zeref/self-study-rows.jsonl',
    teacherPR: 'https://api.github.com/repos/NavisWORLD/The-beast-box-/pulls/1202',
    teacherRuns: 'https://api.github.com/repos/NavisWORLD/The-beast-box-/actions/workflows/zeref-idle-teachers.yml/runs?per_page=1',
    trainingRuns: 'https://api.github.com/repos/NavisWORLD/The-beast-box-/actions/workflows/zeref-continuous-learning-006.yml/runs?per_page=1'
  };
  const $ = id => document.getElementById(id);
  const put = (id, value) => { const node = $(id); if (node) node.textContent = value == null ? 'Unavailable' : String(value); };
  const shortHash = value => typeof value === 'string' ? value.slice(0, 16) + '…' : 'Unavailable';
  const number = (value, digits = 5) => typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : 'Unavailable';
  const age = value => {
    const stamp = Date.parse(value || '');
    if (!Number.isFinite(stamp)) return 'timestamp unavailable';
    const delta = Date.now() - stamp;
    if (delta < 0) return 'source timestamp is ahead of this device clock';
    if (delta < 60000) return 'updated less than a minute ago';
    if (delta < 3600000) return 'updated ' + Math.floor(delta / 60000) + ' minutes ago';
    if (delta < 86400000) return 'updated ' + Math.floor(delta / 3600000) + ' hours ago';
    return 'updated ' + Math.floor(delta / 86400000) + ' days ago';
  };
  async function read(url) {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status + ' for ' + url);
    return response.text();
  }
  async function json(url) { return JSON.parse(await read(url)); }
  function parseRows(text) {
    return String(text || '').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
  }
  function setState(id, text, kind) {
    const node = $(id);
    if (!node) return;
    node.textContent = text;
    node.style.color = kind === 'good' ? 'var(--green)' : kind === 'bad' ? 'var(--red)' : 'var(--amber)';
  }
  function renderSensors(latest, meta) {
    const sensor = latest.sensor_simulation || latest.onyxx_sensors || meta.sensor_simulation || {};
    const simulated = sensor.mode === 'simulated-heartbeat' || sensor.device_measurements === false;
    const channels = Array.isArray(sensor.channels) ? sensor.channels : [];
    put('sensor-mode', simulated ? 'SIMULATED HEARTBEAT' : sensor.device_measurements ? 'DEVICE MEASUREMENTS' : 'SENSOR STATUS');
    put('sensor-title', simulated ? 'Heartbeat-derived sensor simulation' : sensor.device_measurements ? 'Device measurements reported' : 'Sensor source not identified');
    put('sensor-detail', simulated
      ? 'These values are generated from the heartbeat seed and recurrence. No camera, microphone or physical sensor measurements were supplied.'
      : sensor.device_measurements ? 'The source reports device measurements. Review permissions and source provenance before interpreting them.' : 'No verified device measurement source is currently available.');
    const root = $('sensor-chips');
    root.replaceChildren();
    (channels.length ? channels : ['No channels']).forEach(channel => {
      const chip = document.createElement('span');
      chip.textContent = channel.replaceAll('_', ' ');
      root.append(chip);
    });
  }
  function renderLearning(appetite, studyRows, latest) {
    const taught = studyRows.filter(row => row && row.label === 'TAUGHT' && row.mode === 'chat' && row.source === 'zeref-self-study-taught');
    const ledger = Array.isArray(appetite.ledger) ? appetite.ledger : [];
    const payloads = ledger.map(item => item && item.payload || {});
    const studyCycles = payloads.filter(item => item.mode === 'study');
    const updates = payloads.filter(item => item.hebbian && item.hebbian.applied === true);
    const fingerprints = studyCycles.map(item => item.study_hash).filter(value => typeof value === 'string' && value);
    const unique = new Set(fingerprints);
    const repeated = fingerprints.length - unique.size;
    put('study-count', taught.length + ' TAUGHT rows');
    put('study-detail', 'Published self-study records. Admission quality is evaluated by the backend, not inferred from this count.');
    setState('study-state', taught.length ? 'ROWS FOUND' : 'NO ROWS', taught.length ? 'good' : 'warn');
    put('appetite-count', ledger.length + ' cycles');
    put('appetite-detail', studyCycles.length + ' historical study cycles in the persisted state ledger.');
    setState('appetite-state', ledger.length ? 'HISTORY FOUND' : 'NO HISTORY', ledger.length ? 'good' : 'warn');
    put('updates-count', updates.length + ' applied');
    put('updates-detail', unique.size + ' unique study fingerprints across ' + fingerprints.length + ' study-cycle references.');
    setState('updates-state', updates.length ? 'RECORDED' : 'NONE', updates.length ? 'good' : 'warn');
    const last = latest.appetite || {};
    const currentApplied = !!(last.hebbian && last.hebbian.applied === true);
    const messages = [];
    if (repeated > 0) messages.push('Historical ledger contains ' + repeated + ' repeated study fingerprint reference(s). Keep the exactly-once deduplication guard in place for future cycles.');
    if (!currentApplied) messages.push('The latest published Appetite cycle is ' + (last.mode || 'unknown') + ' and did not apply a Hebbian update.');
    messages.push('A TAUGHT row is not proof of consumption. A study cycle is not proof of a new parameter update. Each stage is shown separately.');
    put('learning-notice', messages.join(' '));
  }
  function render(latest, meta, appetite, studyText) {
    if (latest.schema !== 'zeref-onyxx-layer-cycle/v1' || meta.schema !== 'zeref-onyxx-live-meta/v1') throw new Error('Unexpected Onyxx feed schema');
    const consistent = latest.chain_verified === true && meta.ledger && meta.ledger.verified === true
      && latest.tick === meta.tick && latest.chain_seq === meta.chain_seq && latest.chain_head === meta.chain_head;
    const connection = $('connection');
    connection.dataset.state = consistent ? 'live' : 'error';
    put('connection-label', consistent ? 'VERIFIED FEED PAIR' : 'FEED PAIR MISMATCH');
    put('identity', latest.genesis || latest.appetite && latest.appetite.genesis || 'Unavailable');
    put('pin', latest.appetite && latest.appetite.pin && latest.appetite.pin.pin_step ? latest.appetite.pin.pin_step.toLocaleString() : latest.appetite && latest.appetite.pin_step ? latest.appetite.pin_step.toLocaleString() : 'See pinned receipt');
    put('tick', latest.tick);
    put('chain', consistent ? 'VERIFIED · #' + latest.chain_seq : 'MISMATCH');
    put('cycle-age', age(meta.generated_at_utc));
    put('spark-steps', latest.world_spark && latest.world_spark.info && latest.world_spark.info.steps);
    put('spark-detail', 'Cycle tick ' + latest.tick + ' · numerical recurrence output');
    put('spark-gain', number(latest.world_spark && latest.world_spark.info && latest.world_spark.info.p, 6));
    put('energy', number(latest.her54 && latest.her54.energy_measured, 6));
    put('entropy', number(latest.her54 && latest.her54.entropy54, 6));
    const values = latest.her54 && latest.her54.output_condition54;
    put('condition', Array.isArray(values) && values.length === 54 ? number(Math.max(...values.map(value => Math.abs(value))), 6) : 'Unavailable');
    put('physics-mode', latest.her54 && latest.her54.execution_mode || 'Unavailable');
    put('hardware-mode', latest.her54 && latest.her54.simulated === true ? 'Classical numerical simulation · no physical jobs' : 'Check execution provenance');
    renderLearning(appetite, parseRows(studyText), latest);
    renderSensors(latest, meta);
    put('workflow', meta.workflow_run_id || 'Unavailable');
    put('source-commit', meta.source_commit || 'Unavailable');
    put('chain-head', shortHash(meta.chain_head));
    put('weights-hash', shortHash(latest.appetite && latest.appetite.hebbian && latest.appetite.hebbian.weights_sha256));
    put('generated', meta.generated_at_utc || 'Unavailable');
    put('external-spark', meta.external_spark_status || 'Unavailable');
    put('updated', 'Last checked: ' + new Date().toLocaleTimeString());
    if (!consistent) throw new Error('Onyxx latest cycle and metadata do not agree on tick, sequence or chain head');
  }
  function runState(run) {
    if (!run) return { label: 'NO RUN FOUND', state: 'unknown' };
    if (run.status !== 'completed') return { label: String(run.status || 'unknown').toUpperCase(), state: 'running' };
    const conclusion = String(run.conclusion || 'unknown');
    return { label: conclusion.toUpperCase(), state: conclusion === 'success' ? 'success' : 'failure' };
  }
  async function renderWorkflowRun(url, prefix, fallback) {
    const pill = $(prefix + '-run-state');
    const link = $(prefix + '-run-link');
    try {
      const data = await json(url);
      const run = Array.isArray(data.workflow_runs) ? data.workflow_runs[0] : null;
      if (!run) {
        put(prefix + '-run-title', fallback);
        put(prefix + '-run-detail', 'No public run was returned for this workflow.');
        pill.textContent = 'NO RUN FOUND';
        pill.dataset.state = 'unknown';
        link.href = url.split('/runs?')[0];
        return;
      }
      const state = runState(run);
      pill.textContent = state.label;
      pill.dataset.state = state.state;
      put(prefix + '-run-title', run.display_title || run.name || fallback);
      put(prefix + '-run-detail', 'Run #' + run.run_number + ' · ' + run.event + ' · ' + new Date(run.created_at).toLocaleString());
      link.href = run.html_url || url.split('/runs?')[0];
    } catch {
      pill.textContent = 'UNAVAILABLE';
      pill.dataset.state = 'unknown';
      put(prefix + '-run-title', fallback);
      put(prefix + '-run-detail', 'GitHub Actions run status could not be fetched. No inference is made about model availability or training.');
    }
  }
  async function renderTeacher() {
    const results = await Promise.allSettled([
      json(SOURCES.teacherPR),
      renderWorkflowRun(SOURCES.teacherRuns, 'teacher', 'Idle teacher workflow'),
      renderWorkflowRun(SOURCES.trainingRuns, 'training', 'Continuous learning workflow')
    ]);
    const prResult = results[0];
    if (prResult.status === 'fulfilled') {
      const pr = prResult.value;
      const merged = pr.merged === true;
      put('teacher-status', merged ? 'SmolLM2 routing merged' : 'Routing PR ' + (pr.state || 'unknown'));
      put('teacher-detail', merged
        ? 'Exact smollm2:360m selection is in main. The workflow below shows teacher generation; an actual lesson and 006 training ingestion remain separate receipts.'
        : 'SmolLM2 360M routing is not merged. Runtime model availability and inference are not verified.');
      $('teacher-pr').href = pr.html_url || SOURCES.teacherPR;
    } else {
      put('teacher-status', 'Routing status unavailable');
      put('teacher-detail', 'GitHub PR status could not be fetched. No model availability is inferred.');
    }
  }
  async function refresh() {
    const button = $('refresh');
    button.disabled = true;
    setState('connection-label', 'FETCHING PUBLIC RECEIPTS', 'warn');
    try {
      const [latest, meta, appetite, studyText] = await Promise.all([
        json(SOURCES.latest), json(SOURCES.meta), json(SOURCES.appetite), read(SOURCES.study)
      ]);
      render(latest, meta, appetite, studyText);
    } catch (error) {
      $('connection').dataset.state = 'error';
      put('connection-label', 'FEED ERROR · ' + (error && error.message ? error.message : 'unknown'));
      put('updated', 'Refresh failed. Previously rendered values may be stale.');
    } finally {
      button.disabled = false;
      await renderTeacher();
    }
  }
  $('refresh').addEventListener('click', refresh);
  refresh();
  window.setInterval(refresh, 300000);
})();