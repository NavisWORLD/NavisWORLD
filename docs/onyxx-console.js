'use strict';
(() => {
  const SOURCES = {
    latest: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-onyxx-layer/zeref/onyxx-latest.json',
    meta: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-onyxx-layer/zeref/onyxx-meta.json',
    appetite: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-appetite-loop/zeref/appetite-state.json',
    study: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-self-study/zeref/self-study-rows.jsonl',
    growth: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-self-study/zeref/self-study-growth.json',
    teacherPR: 'https://api.github.com/repos/NavisWORLD/The-beast-box-/pulls/1202',
    teacherRuns: 'https://api.github.com/repos/NavisWORLD/The-beast-box-/actions/workflows/zeref-idle-teachers.yml/runs?per_page=1',
    trainingRuns: 'https://api.github.com/repos/NavisWORLD/The-beast-box-/actions/workflows/zeref-continuous-learning-006.yml/runs?per_page=1',
    autolearnRuns: 'https://api.github.com/repos/NavisWORLD/The-beast-box-/actions/workflows/zeref-auto-learn.yml/runs?per_page=1',
    pin: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/apps/beastbox-cloud/lib/rawrphos-public-pin.json',
    receipt: 'live/zeref_pin_weights.json',
    ledger: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-self-study/zeref/self-study-ledger.jsonl',
    heart: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/evidence/zeref-heart-seed-v15/ibm-chsh-result-public.json',
    manifest: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-onyxx-layer/zeref/onyxx-ledger-manifest.json'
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
  let refreshTimer = null;
  let refreshBusy = false;
  let autoRefresh = true;
  let pauseWhenHidden = true;
  let refreshInterval = 300000;
  let largerText = false;
  let compact = false;
  const SETTINGS_KEY = 'onyxx-console-settings-v1';
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ autoRefresh, pauseWhenHidden, refreshInterval, largerText, compact })); } catch { /* settings stay for this visit */ }
  }
  function loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
      if (!saved || typeof saved !== 'object') return;
      if (typeof saved.autoRefresh === 'boolean') autoRefresh = saved.autoRefresh;
      if (typeof saved.pauseWhenHidden === 'boolean') pauseWhenHidden = saved.pauseWhenHidden;
      if ([60000, 120000, 300000].includes(saved.refreshInterval)) refreshInterval = saved.refreshInterval;
      largerText = saved.largerText === true;
      compact = saved.compact === true;
    } catch { /* defaults stand */ }
  }
  function applyDisplay() {
    document.body.classList.toggle('larger-text', largerText);
    document.body.classList.toggle('compact', compact);
  }
  loadSettings();
  async function read(url) {
    const bust = url + (url.includes('?') ? '&' : '?') + 'v=' + Date.now();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 15000) : null;
    let response;
    try { response = await fetch(bust, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined }); }
    finally { if (timer) clearTimeout(timer); }
    if (!response.ok) throw new Error('HTTP ' + response.status + ' for ' + url);
    return response.text();
  }
  async function json(url) { return JSON.parse(await read(url)); }
  async function jsonOptional(url) { try { return await json(url); } catch { return null; } }
  const TAIL_BYTES = 131072;
  async function readTail(url) {
    // Bounded read: stream the body and retain only the last TAIL_BYTES,
    // so a growing append-only ledger never loads whole into memory.
    const bust = url + (url.includes('?') ? '&' : '?') + 'v=' + Date.now();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 20000) : null;
    let response;
    try { response = await fetch(bust, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined }); }
    finally { if (timer) clearTimeout(timer); }
    if (!response.ok) throw new Error('HTTP ' + response.status + ' for ' + url);
    if (!response.body || !response.body.getReader) {
      const text = await response.text();
      return { text: text.slice(-TAIL_BYTES), totalBytes: text.length, truncated: text.length > TAIL_BYTES };
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let kept = '';
    let totalBytes = 0;
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      totalBytes += chunk.value.byteLength;
      kept += decoder.decode(chunk.value, { stream: true });
      if (kept.length > TAIL_BYTES * 2) kept = kept.slice(-TAIL_BYTES);
    }
    kept += decoder.decode();
    return { text: kept.slice(-TAIL_BYTES), totalBytes, truncated: totalBytes > TAIL_BYTES };
  }
  function ageMs(value) {
    const stamp = Date.parse(value || '');
    return Number.isFinite(stamp) ? Date.now() - stamp : null;
  }
  function markStale(id, value, limitMs, label) {
    const node = $(id);
    if (!node) return;
    const delta = ageMs(value);
    const stale = delta != null && (delta > limitMs || delta < -60000); // future stamp is a feed or clock mismatch, never fresh
    node.classList.toggle('stale', stale);
    put(id, label + (stale ? ' · STALE' : ''));
  }
  function parseRows(text) {
    const rows = [];
    String(text || '').split(/\r?\n/).filter(Boolean).slice(-400).forEach(line => {
      try { rows.push(JSON.parse(line)); } catch { /* partial line skipped, rest still renders */ }
    });
    return rows;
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
    const raw = Array.isArray(sensor.channels) ? sensor.channels : [];
    const aliases = {
      light_flux: 'sight', acoustic_energy: 'hearing', flow_rate: 'flow',
      thermal_gradient: 'thermal', magnetic_drift: 'magnetic'
    };
    const channels = new Set(raw.map(value => aliases[value]).filter(Boolean));
    put('sensor-mode', simulated ? 'SIMULATED HEARTBEAT' : sensor.device_measurements ? 'DEVICE MEASUREMENTS' : 'SENSOR STATUS');
    put('sensor-title', simulated ? 'Five channels derived from the heartbeat simulation' : sensor.device_measurements ? 'Device measurements reported' : 'Sensor source not identified');
    put('sensor-detail', simulated
      ? 'Sight, hearing, flow, thermal and magnetic channels are represented in the published sensor simulation. No camera, microphone or physical sensor measurements were supplied.'
      : sensor.device_measurements ? 'The source reports device measurements. Review permissions and source provenance before interpreting them.' : 'No verified device measurement source is currently available.');
    const root = $('sensor-chips');
    root.replaceChildren();
    (raw.length ? raw : ['No channels']).forEach(channel => {
      const chip = document.createElement('span');
      chip.textContent = channel.replaceAll('_', ' ');
      root.append(chip);
    });
    const cards = $('sensor-grid');
    if (cards) cards.querySelectorAll('[data-channel]').forEach(card => {
      const present = channels.has(card.dataset.channel);
      const state = card.querySelector('.sensor-state');
      const detail = card.querySelector('p');
      if (state) state.textContent = present ? (simulated ? 'SIMULATED' : 'REPORTED') : 'NO RECEIPT';
      if (detail) detail.textContent = present
        ? (simulated ? 'Heartbeat-derived input · not physical' : 'Source reports a measurement')
        : 'No published channel value';
      card.dataset.state = present ? (simulated ? 'simulated' : 'reported') : 'missing';
    });
  }
  function renderVectors(latest, meta) {
    const values = latest.her54 && latest.her54.output_condition54;
    const spark = meta.world_spark || latest.world_spark && latest.world_spark.info || {};
    put('math-steps', spark.steps);
    put('math-gain', number(spark.gain_p ?? spark.p, 6));
    put('math-activity', number(spark.activity, 6));
    put('math-energy', number(latest.her54 && latest.her54.energy_measured, 6));
    const valid = Array.isArray(values) && values.length === 54 && values.every(value => typeof value === 'number' && Number.isFinite(value));
    put('vector-meta', valid ? '54 / 54 VALUES VERIFIED IN FEED' : '54D VECTOR UNAVAILABLE');
    const draw = (id, slice, offset) => {
      const root = $(id);
      if (!root) return;
      root.replaceChildren();
      if (!valid) { root.textContent = 'Waiting for a valid 54-value output vector.'; return; }
      slice.forEach((value, index) => {
        const cell = document.createElement('span');
        cell.className = 'vector-cell ' + (value < 0 ? 'negative' : 'positive');
        cell.style.setProperty('--level', String(Math.min(1, Math.abs(value))));
        cell.title = 'D' + (offset + index + 1) + ': ' + value.toFixed(6);
        cell.tabIndex = 0;
        cell.setAttribute('role', 'img');
        cell.setAttribute('aria-label', 'Dimension ' + (offset + index + 1) + ', ' + value.toFixed(6));
        root.append(cell);
      });
    };
    if (valid) {
      draw('core-vector', values.slice(0, 12), 0);
      draw('body-vector', values.slice(12), 12);
      drawWaveform(values);
      put('vector-caption', 'All 54 bars are drawn from the latest published output_condition54 array. Hover or focus a bar to inspect its exact value. HER54 execution mode: ' + (latest.her54.execution_mode || 'unspecified') + '.');
    } else {
      drawWaveform(null);
      draw('core-vector', [], 0);
      draw('body-vector', [], 12);
      put('vector-caption', 'The published feed does not contain a valid 54-number output vector. No values are synthesized.');
    }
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
    put('exactly-once', repeated > 0
      ? 'Exactly-once check: ' + repeated + ' repeated study fingerprint reference(s) in the persisted Appetite history, ' + unique.size + ' unique. The deduplication guard must stay in place; repeated references are historical receipts, not new learning.'
      : 'Exactly-once check: ' + unique.size + ' unique study fingerprint(s), no repeats in the persisted Appetite history window. A heartbeat cycle is never counted as a consumed lesson.');
  }

  function renderGrowth(growth) {
    if (!growth || growth.schema !== 'zeref-growth-metrics/v1') {
      ['growth-attempts','growth-reviews','growth-review-rate','growth-trajectories','growth-source-coverage','growth-diversity'].forEach(id => put(id, 'Not published'));
      put('growth-status', 'WAITING FOR MEASURED FEED');
      put('growth-note', 'The backend growth summary is not published yet. No synthetic score is shown. Raw Zeref attempts remain preserved in the self-study diary.');
      return;
    }
    if (growth.ledger_chain_verified !== true) {
      ['growth-attempts','growth-reviews','growth-review-rate','growth-trajectories','growth-source-coverage','growth-diversity'].forEach(id => put(id, 'Unverified'));
      put('growth-status', 'DIARY CHAIN UNVERIFIED');
      put('growth-note', 'The growth summary did not confirm the source diary hash chain. Metrics are withheld until the append-only ledger verifies.');
      return;
    }
    const counts = growth.counts || {};
    const attempts = Array.isArray(growth.latest_attempts) ? growth.latest_attempts : [];
    const trajectories = Array.isArray(growth.trajectories) ? growth.trajectories : [];
    const latest = attempts.length ? attempts[attempts.length - 1] : null;
    const revisitCoverage = trajectories.map(item => item.revisit_source_term_coverage).filter(value => typeof value === 'number' && Number.isFinite(value));
    const averageRevisitCoverage = revisitCoverage.length ? revisitCoverage.reduce((sum, value) => sum + value, 0) / revisitCoverage.length : null;
    const rate = typeof counts.teacher_review_pass_rate === 'number' ? counts.teacher_review_pass_rate * 100 : null;
    const diversity = latest && typeof latest.lexical_diversity === 'number' ? latest.lexical_diversity * 100 : null;
    put('growth-attempts', counts.native_attempts ?? 0);
    put('growth-reviews', counts.teacher_reviews ?? 0);
    put('growth-review-rate', rate == null ? 'No reviews' : rate.toFixed(1) + '%');
    put('growth-trajectories', counts.comparable_topic_trajectories ?? 0);
    put('growth-source-coverage', averageRevisitCoverage == null ? 'Baseline needed' : (averageRevisitCoverage * 100).toFixed(1) + '%');
    put('growth-diversity', diversity == null ? 'Unavailable' : diversity.toFixed(1) + '%');
    put('growth-status', trajectories.length ? 'COMPARABLE REVISITS FOUND' : 'BASELINE / EARLY DATA');
    put('growth-note', 'Revisit coverage is lexical overlap with the first source excerpt. The source is supplied again during each lesson, so this is not blind retention. Teacher review is a small-model judgment, not independent fact verification. Novelty, unusual wording and imperfect expression are preserved as observations, not treated as failures by themselves.');
  }
  function render(latest, meta, appetite, studyText, growth) {
    const haveLatest = !!(latest && latest.schema === 'zeref-onyxx-layer-cycle/v1');
    const haveMeta = !!(meta && meta.schema === 'zeref-onyxx-live-meta/v1');
    latest = haveLatest ? latest : {};
    meta = haveMeta ? meta : {};
    const consistent = haveLatest && haveMeta && latest.chain_verified === true && meta.ledger && meta.ledger.verified === true
      && latest.tick === meta.tick && latest.chain_seq === meta.chain_seq && latest.chain_head === meta.chain_head;
    const connection = $('connection');
    connection.dataset.state = consistent ? 'live' : 'error';
    put('connection-label', consistent ? 'VERIFIED FEED PAIR'
      : haveLatest && haveMeta ? 'FEED PAIR MISMATCH · values shown unverified'
      : 'PARTIAL FEED · ' + (!haveLatest && !haveMeta ? 'latest and metadata unavailable'
        : !haveLatest ? 'latest cycle unavailable, metadata shown' : 'metadata unavailable, latest cycle shown'));
    put('identity', latest.genesis || latest.appetite && latest.appetite.genesis || 'Unavailable');
    put('pin', latest.appetite && latest.appetite.pin && latest.appetite.pin.pin_step ? latest.appetite.pin.pin_step.toLocaleString() : latest.appetite && latest.appetite.pin_step ? latest.appetite.pin_step.toLocaleString() : 'See pinned receipt');
    put('tick', typeof latest.tick === 'number' ? latest.tick : (typeof meta.tick === 'number' ? meta.tick : 'Unavailable'));
    put('chain', consistent ? 'VERIFIED · #' + latest.chain_seq : haveLatest && haveMeta ? 'MISMATCH' : 'PARTIAL');
    const staleAfterS = meta.cadence && typeof meta.cadence.stale_after_s === 'number' ? meta.cadence.stale_after_s : 900;
    if (haveMeta) markStale('cycle-age', meta.generated_at_utc, staleAfterS * 1000,
      'Onyxx cycle ' + age(meta.generated_at_utc) + ' · expected every ' + Math.round((meta.cadence && meta.cadence.expected_interval_s || 300) / 60) + ' min, STALE after ' + Math.round(staleAfterS / 60) + ' min');
    else put('cycle-age', 'Cycle timestamp unavailable · metadata feed missing, age not guessed');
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
    renderGrowth(growth);
    renderSensors(latest, meta);
    renderVectors(latest, meta);
    put('workflow', meta.workflow_run_id || 'Unavailable');
    put('source-commit', meta.source_commit || 'Unavailable');
    put('chain-head', shortHash(meta.chain_head));
    put('weights-hash', shortHash(latest.appetite && latest.appetite.hebbian && latest.appetite.hebbian.weights_sha256));
    put('generated', meta.generated_at_utc || 'Unavailable');
    put('external-spark', meta.external_spark_status || 'Unavailable');
    put('cns-tick', typeof latest.tick === 'number' ? latest.tick : 'Unavailable');
    put('cns-chain', consistent ? 'VERIFIED · #' + latest.chain_seq : haveLatest && haveMeta ? 'MISMATCH' : 'PARTIAL');
    put('cns-chain-detail', consistent ? 'Cycle and metadata agree on tick, sequence and chain head.' : 'Cycle and metadata do not agree. Treat values as unverified.');
    put('updated', 'Last checked: ' + new Date().toLocaleTimeString()
      + (consistent ? '' : ' · partial or mismatched feed, unverified values labeled, nothing guessed.'));
  }
  function runState(run) {
    if (!run) return { label: 'NO RUN FOUND', state: 'unknown' };
    if (run.status !== 'completed') return { label: String(run.status || 'unknown').toUpperCase(), state: 'running' };
    const conclusion = String(run.conclusion || 'unknown');
    return { label: conclusion.toUpperCase(), state: conclusion === 'success' ? 'success' : 'failure' };
  }

  function drawWaveform(values) {
    const canvas = $('her54-canvas');
    if (!canvas || !canvas.getContext) return;
    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(195,189,228,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();
    if (!Array.isArray(values) || values.length !== 54) {
      ctx.fillStyle = '#9d96c4';
      ctx.font = '28px ui-monospace, monospace';
      ctx.fillText('54D vector unavailable in feed', 28, height / 2 - 16);
      return;
    }
    const step = width / 54;
    values.forEach((value, index) => {
      const clamped = Math.max(-1.5, Math.min(1.5, value));
      const barHeight = Math.abs(clamped) / 1.5 * (height / 2 - 14);
      const x = index * step + 2;
      const y = clamped >= 0 ? height / 2 - barHeight : height / 2;
      ctx.fillStyle = index < 12 ? '#f5cf6b' : clamped >= 0 ? '#4fc4a8' : '#e06c5a';
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 8;
      ctx.fillRect(x, y, Math.max(3, step - 5), Math.max(2, barHeight));
    });
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#c3bde4';
    ctx.font = '22px ui-monospace, monospace';
    ctx.fillText('12D core (gold)', 14, 30);
    ctx.fillText('42D body (teal / rose)', width - 330, 30);
  }
  async function renderPin() {
    try {
      const pin = await json(SOURCES.pin);
      const promotion = pin.promotion || {};
      put('pin-steps', typeof pin.training_steps === 'number' ? pin.training_steps.toLocaleString() : 'Unavailable');
      put('pin', typeof pin.training_steps === 'number' ? pin.training_steps.toLocaleString() + ' steps' : 'See pinned receipt');
      put('pin-release', 'Release ' + (promotion.release_tag || 'unavailable') + ' · model ' + (pin.model_id || 'unavailable') + ' · fetched ' + new Date().toLocaleTimeString());
      put('pin-checkpoint', pin.checkpoint_sha256 || 'Unavailable');
      const candidate = promotion.candidate_ref_nll;
      const baseline = promotion.baseline_ref_nll;
      put('pin-nll', typeof candidate === 'number' ? candidate.toFixed(4) : 'Unavailable');
      put('pin-nll-detail', typeof candidate === 'number' && typeof baseline === 'number'
        ? 'Candidate ' + candidate.toFixed(4) + ' versus baseline ' + baseline.toFixed(4) + ' · leaks ' + (promotion.candidate_leaks ?? 'unavailable') + ' · chat not worse: ' + (promotion.chat_not_worse === true ? 'yes' : 'not stated')
        : 'Promotion eval values unavailable in the pin file.');
      put('pin-source', 'Pin source: Beast Box main · rawrphos-public-pin.json');
    } catch {
      put('pin-steps', 'Unavailable');
      put('pin-release', 'Pin file could not be fetched from Beast Box main. No pin value is inferred.');
      put('pin-checkpoint', 'Unavailable');
      put('pin-nll', 'Unavailable');
      put('pin-source', 'Pin source unavailable');
    }
  }
  async function renderReceipt() {
    try {
      const receipt = await json(SOURCES.receipt);
      const phase2 = receipt.phase2 || {};
      const measurement = receipt.measurement || {};
      const gates = phase2.gates ? Object.entries(phase2.gates).map(([name, value]) => name + ' ' + value).join(' · ') : 'gates unavailable';
      put('receipt-status', 'Phase 2 ' + (phase2.status || 'unknown'));
      markStale('receipt-age', receipt.generated_at_utc, 30 * 60000,
        'Receipt ' + age(receipt.generated_at_utc) + ' · ' + (receipt.generated_at_utc || 'timestamp unavailable'));
      put('receipt-energy', number(measurement.energy_delta, 6));
      put('receipt-gates', gates + ' · classical simulation receipt, refreshes from the live loop.');
      put('receipt-spark', typeof receipt.spark_live_step === 'number' ? receipt.spark_live_step.toLocaleString() : 'Unavailable');
      put('receipt-h54', 'H54 final ' + number(measurement.H54_final, 4) + ' of max ' + number(measurement.H54_max_theoretical, 4) + ' · spark step at ' + (receipt.spark_live_step_at || 'unavailable'));
    } catch {
      put('receipt-status', 'Unavailable');
      put('receipt-age', 'HER54 receipt file could not be fetched. No receipt values are inferred.');
      put('receipt-energy', 'Unavailable');
      put('receipt-spark', 'Unavailable');
    }
  }
  async function renderLedger() {
    const list = $('ledger-list');
    try {
      const tail = await readTail(SOURCES.ledger);
      const lines = tail.text.split(/\r?\n/).filter(Boolean);
      const entries = [];
      for (const line of lines.slice(-40)) {
        try { entries.push(JSON.parse(line)); } catch { /* partial first line of a tail read */ }
      }
      const latest = entries.slice(-5).reverse();
      list.replaceChildren();
      if (!latest.length) {
        const item = document.createElement('li');
        item.textContent = 'No parseable ledger entries in the capped tail read.';
        list.append(item);
      }
      latest.forEach(entry => {
        const item = document.createElement('li');
        const pill = document.createElement('span');
        const status = String(entry.status || entry.label || 'recorded');
        pill.className = 'ledger-pill';
        pill.dataset.kind = status === 'taught' || status === 'TAUGHT' || entry.label === 'TAUGHT' ? 'good' : status.includes('failed') ? 'bad' : 'warn';
        pill.textContent = status.toUpperCase();
        const topic = document.createElement('span');
        topic.className = 'ledger-topic';
        topic.textContent = entry.topic || entry.question || 'untitled entry';
        const when = document.createElement('span');
        when.className = 'ledger-when';
        when.textContent = (entry.ts || 'timestamp unavailable') + ' · ' + age(entry.ts);
        item.append(pill, topic, when);
        list.append(item);
      });
      put('memory-ledger', tail.totalBytes.toLocaleString() + ' bytes');
      put('memory-ledger-detail', 'This page read only the last ' + Math.round(TAIL_BYTES / 1024) + ' KB' + (tail.truncated ? '; older entries stayed unloaded.' : '; the whole ledger fits the cap.'));
      put('ledger-status', 'Tail read capped at ' + Math.round(TAIL_BYTES / 1024) + ' KB · ledger ' + tail.totalBytes.toLocaleString() + ' bytes' + (tail.truncated ? ' · older entries not loaded' : ' · whole ledger fits the cap'));
    } catch {
      list.replaceChildren();
      const item = document.createElement('li');
      item.textContent = 'Self-study ledger could not be fetched. No entries are inferred.';
      list.append(item);
      put('memory-ledger', 'Unavailable');
      put('memory-ledger-detail', 'The ledger could not be fetched, so its size is not guessed.');
      put('ledger-status', 'Ledger unavailable');
    }
  }
  async function renderHeart() {
    try {
      const heart = await json(SOURCES.heart);
      const quantum = heart.quantum || {};
      put('heart-rate', typeof quantum.win_rate === 'number' ? quantum.win_rate.toFixed(4) : 'Unavailable');
      put('heart-detail', 'RECORDED IBM hardware CHSH win rate over ' + (quantum.rounds ?? 'unavailable') + ' rounds, classical bound ' + (heart.classical_bound ?? 'unavailable') + ', recorded ' + (heart.recorded_utc || 'date unavailable') + '. A recorded seed, never a live link.');
      put('heart-job', (heart.backend || 'backend unavailable') + ' · job ' + (heart.job_id || 'unavailable') + ' · ' + (heart.source_class || 'source class unavailable'));
    } catch {
      put('heart-rate', 'Unavailable');
      put('heart-detail', 'Recorded heartbeat receipt could not be fetched. No anchor value is inferred.');
      put('heart-job', 'Unavailable');
    }
  }
  function renderLedgerManifest(manifest, meta) {
    const fromManifest = manifest && manifest.schema === 'zeref-onyxx-ledger-manifest/v1' ? manifest : null;
    const counters = fromManifest || (meta && meta.ledger) || {};
    const totalRecords = typeof counters.total_records === 'number' ? counters.total_records : null;
    const totalBytes = typeof counters.total_bytes === 'number' ? counters.total_bytes : null;
    const segments = typeof counters.segment_count === 'number' ? counters.segment_count : null;
    put('growing-cycles', totalRecords == null ? 'Unavailable' : totalRecords.toLocaleString() + ' cycles');
    put('growing-cycles-detail', totalRecords == null
      ? 'Ledger manifest not published yet. The count is not guessed; it appears after the next Onyxx cycle publishes the manifest.'
      : 'Append-only Onyxx cycles, growing with every cycle. Heartbeat cycles are anchors, never counted as learning.');
    put('growing-segments', segments == null ? 'Unavailable' : segments.toLocaleString() + ' archived');
    put('growing-segments-detail', segments == null
      ? 'Segment count unavailable until the manifest publishes.'
      : 'Immutable rotated segments plus one bounded active file. Nothing is deleted; the active file rotates before it can grow without bound.');
    put('growing-bytes', totalBytes == null ? 'Unavailable' : totalBytes.toLocaleString() + ' bytes');
    put('growing-bytes-detail', totalBytes == null
      ? 'Total ledger size unavailable until the manifest publishes.'
      : 'Total across all segments and the active file. This page reads only the small manifest, never the whole ledger.');
    const cadence = meta && meta.cadence;
    const staleAfterS = cadence && typeof cadence.stale_after_s === 'number' ? cadence.stale_after_s : 900;
    const delta = meta ? ageMs(meta.generated_at_utc) : null;
    const stale = delta != null && delta > staleAfterS * 1000;
    put('cadence-status', !meta || delta == null ? 'Unavailable' : stale ? 'STALE' : 'FRESH');
    put('cadence-detail', !meta || delta == null
      ? 'Cycle timestamp unavailable, so freshness is not guessed.'
      : 'Expected every ' + Math.round(((cadence && cadence.expected_interval_s) || 300) / 60)
        + ' minutes from schedule plus appetite and diary triggers. GitHub can throttle scheduled runs; older than '
        + Math.round(staleAfterS / 60) + ' minutes is labeled STALE with its real age.');
  }
  async function renderWorkflowRun(url, prefix, fallback) {
    const pill = $(prefix + '-run-state');
    const link = $(prefix + '-run-link');
    if (!pill || !link) return;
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
      put(prefix + '-run-detail', 'Run #' + (run.run_number || run.id) + ' · ' + (run.event || 'event unavailable') + ' · ' + new Date(run.created_at).toLocaleString());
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
    if (refreshBusy || (pauseWhenHidden && document.hidden)) return;
    refreshBusy = true;
    const button = $('refresh');
    button.disabled = true;
    setState('connection-label', 'FETCHING PUBLIC RECEIPTS', 'warn');
    try {
      const settled = await Promise.allSettled([
        json(SOURCES.latest), json(SOURCES.meta), json(SOURCES.appetite), readTail(SOURCES.study).then(tail => tail.text), jsonOptional(SOURCES.growth), jsonOptional(SOURCES.manifest)
      ]);
      const val = (i, fallback) => settled[i].status === 'fulfilled' ? settled[i].value : fallback;
      const latest = val(0, null), meta = val(1, null);
      if (!latest && !meta) throw new Error('Onyxx latest and metadata sources both unavailable');
      render(latest, meta, val(2, {}), val(3, ''), val(4, null));
      renderLedgerManifest(val(5, null), meta);
      const partial = settled.filter(item => item.status === 'rejected').length;
      if (partial) put('updated', 'Last checked: ' + new Date().toLocaleTimeString() + ' · ' + partial + ' secondary source(s) unavailable, shown as empty rather than guessed.');
    } catch (error) {
      $('connection').dataset.state = 'error';
      put('connection-label', 'FEED ERROR · ' + (error && error.message ? error.message : 'unknown'));
      put('updated', 'Refresh failed. Previously rendered values may be stale.');
    } finally {
      button.disabled = false;
      refreshBusy = false;
      await Promise.allSettled([renderTeacher(), renderPin(), renderReceipt(), renderLedger(), renderHeart(), renderWorkflowRun(SOURCES.autolearnRuns, 'autolearn', 'Auto-learn workflow')]);
    }
  }
  function scheduleRefresh() {
    if (refreshTimer) window.clearInterval(refreshTimer);
    refreshTimer = autoRefresh ? window.setInterval(refresh, refreshInterval) : null;
    const status = $('settings-status');
    if (status) status.textContent = autoRefresh
      ? 'Automatic refresh on · every ' + Math.round(refreshInterval / 60000) + ' minute(s)' + (pauseWhenHidden ? ' · pauses in background' : '') + '. No page reloads.'
      : 'Automatic refresh off · use Refresh feeds when you want an update. No page reloads.';
  }
  function wireToggle(id, readValue, writeValue) {
    const button = $(id);
    if (!button) return;
    const paint = () => { button.setAttribute('aria-pressed', readValue() ? 'true' : 'false'); button.textContent = readValue() ? 'On' : 'Off'; };
    button.addEventListener('click', () => { writeValue(!readValue()); paint(); applyDisplay(); saveSettings(); scheduleRefresh(); });
    paint();
  }
  wireToggle('auto-refresh', () => autoRefresh, value => { autoRefresh = value; });
  wireToggle('pause-hidden', () => pauseWhenHidden, value => { pauseWhenHidden = value; });
  wireToggle('text-size', () => largerText, value => { largerText = value; });
  wireToggle('density', () => compact, value => { compact = value; });
  applyDisplay();
  const intervalSelect = $('refresh-interval');
  if (intervalSelect) {
    intervalSelect.value = String(refreshInterval);
    intervalSelect.addEventListener('change', () => { refreshInterval = Number(intervalSelect.value) || 60000; saveSettings(); scheduleRefresh(); });
  }
  const resetButton = $('settings-reset');
  if (resetButton) resetButton.addEventListener('click', () => {
    autoRefresh = true; pauseWhenHidden = true; refreshInterval = 300000; largerText = false; compact = false;
    try { localStorage.removeItem(SETTINGS_KEY); } catch { /* defaults still apply */ }
    if (intervalSelect) intervalSelect.value = '300000';
    [['auto-refresh', true], ['pause-hidden', true], ['text-size', false], ['density', false]].forEach(([id, on]) => {
      const b = $(id); if (b) { b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.textContent = on ? 'On' : 'Off'; }
    });
    applyDisplay(); scheduleRefresh();
  });
  document.querySelectorAll('[data-goto-tab]').forEach(button => {
    button.addEventListener('click', () => {
      const tab = document.querySelector('.tab[data-tab="' + button.dataset.gotoTab + '"]');
      if (tab) tab.click();
    });
  });
  if (navigator.storage && navigator.storage.estimate) {
    navigator.storage.estimate().then(estimate => {
      const used = typeof estimate.usage === 'number' ? Math.round(estimate.usage / 1024).toLocaleString() + ' KB used' : 'Unavailable';
      put('memory-device', used);
      put('memory-device-detail', typeof estimate.quota === 'number'
        ? 'Browser estimate for this site. Quota about ' + Math.round(estimate.quota / 1048576).toLocaleString() + ' MB. Settings save in this storage.'
        : 'Browser estimate for this site. Settings save in this storage.');
    }).catch(() => { put('memory-device', 'Unavailable'); });
  } else {
    put('memory-device', 'Unavailable');
    put('memory-device-detail', 'This browser does not share a storage estimate. Settings still save on this device when storage is allowed.');
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && autoRefresh) refresh(); });
  $('refresh').addEventListener('click', refresh);

  document.querySelectorAll('.tab').forEach(button => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(other => other.classList.toggle('active', other === button));
      const wanted = button.dataset.tab;
      document.querySelectorAll('[data-section]').forEach(section => {
        const groups = String(section.dataset.section || '').split(/\s+/);
        section.classList.toggle('tab-hidden', wanted !== 'all' && !groups.includes(wanted));
      });
    });
  });
  (function starfield() {
    const canvas = $('starfield');
    if (!canvas || !canvas.getContext) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    let stars = [];
    let frame = null;
    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      const count = Math.min(220, Math.floor(canvas.width * canvas.height / 9000));
      stars = Array.from({ length: count }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        r: Math.random() * 1.4 + 0.3,
        phase: Math.random() * Math.PI * 2,
        speed: 0.008 + Math.random() * 0.02
      }));
    }
    function draw(time) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      stars.forEach(star => {
        const alpha = 0.35 + 0.4 * (0.5 + 0.5 * Math.sin(star.phase + time * star.speed * 0.06));
        ctx.fillStyle = 'rgba(242,239,255,' + alpha.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
        ctx.fill();
      });
      frame = window.requestAnimationFrame(draw);
    }
    function start() { if (frame == null && !document.hidden) frame = window.requestAnimationFrame(draw); }
    function stop() { if (frame != null) { window.cancelAnimationFrame(frame); frame = null; } }
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });
    resize();
    start();
  })();
  scheduleRefresh();
  refresh();
})();