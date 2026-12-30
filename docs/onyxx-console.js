'use strict';
(() => {
  const SOURCES = {
    latest: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-onyxx-layer/zeref/onyxx-latest.json',
    meta: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-onyxx-layer/zeref/onyxx-meta.json',
    appetite: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-appetite-loop/zeref/appetite-state.json',
    study: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-self-study/zeref/self-study-rows.jsonl',
    growth: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-self-study/zeref/self-study-growth.json',
    teacherPR: 'https://api.github.com/repos/NavisWORLD/The-beast-box-/pulls/1202',
    teacherRuns: 'https://api.github.com/repos/NavisWORLD/The-beast-box-/actions/workflows/zeref-idle-teachers.yml/runs?per_page=1&branch=main',
    trainingRuns: 'https://api.github.com/repos/NavisWORLD/The-beast-box-/actions/workflows/zeref-continuous-learning-006.yml/runs?per_page=1&branch=main',
    autolearnRuns: 'https://api.github.com/repos/NavisWORLD/The-beast-box-/actions/workflows/zeref-auto-learn.yml/runs?per_page=1&branch=main',
    pin: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/apps/beastbox-cloud/lib/rawrphos-public-pin.json',
    receipt: 'live/zeref_pin_weights.json',
    ledger: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-self-study/zeref/self-study-ledger.jsonl',
    heart: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/evidence/zeref-heart-seed-v15/ibm-chsh-result-public.json',
    manifest: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-onyxx-layer/zeref/onyxx-ledger-manifest.json',
    lessons: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/evidence/zeref-lessons-006/manifest.json',
    dictionary: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/evidence/zeref-dictionary-shelf/manifest.json',
    cleanTalk: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/evidence/zeref-talk-lessons/dialogue.jsonl',
    talkTurns: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-talk-lessons/zeref/instruct-turns.jsonl',
    talkLedger: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-talk-lessons/zeref/talk-lessons-ledger.jsonl',
    talkRows: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-talk-lessons/zeref/talk-lessons-rows.jsonl',
    talkHebbian: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-talk-lessons/zeref/talk-hebbian-state.json',
    browserManifest: 'zeref-brain/manifest.json',
    lightPack: 'zeref-brain/light-context-pack.json',
    registry: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/models/qc67/guidelines/registry.json',
    respark: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/evidence/zeref-respark/manifest.json',
    primeReceipt: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/evidence/zeref-prime-spectral/receipt.json',
    catechismLedger: 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/evidence/zeref-catechism/ledger.jsonl'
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
    if (delta < 3600000) { const m = Math.floor(delta / 60000); return 'updated ' + m + (m === 1 ? ' minute ago' : ' minutes ago'); }
    if (delta < 86400000) { const h = Math.floor(delta / 3600000); return 'updated ' + h + (h === 1 ? ' hour ago' : ' hours ago'); }
    const d = Math.floor(delta / 86400000); return 'updated ' + d + (d === 1 ? ' day ago' : ' days ago');
  };
  let refreshTimer = null;
  let refreshBusy = false, sectionRefreshPending = false, currentSection = "overview", shellReady = false;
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
    const bust = url + (url.includes('?') ? '&' : '?') + 'v=' + Math.floor(Date.now() / 60000);
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 15000) : null;
    try {
      const response = await fetch(bust, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
      if (!response.ok) throw new Error('HTTP ' + response.status + ' for ' + url);
      return await response.text(); // deadline covers the body, not just headers
    } finally { if (timer) clearTimeout(timer); }
  }
  async function json(url) { return JSON.parse(await read(url)); }
  async function jsonOptional(url) { try { return await json(url); } catch { return null; } }
  const TAIL_BYTES = 131072;
  async function readTail(url) {
    // Bounded read: ask the server for only the last TAIL_BYTES with a
    // Range request, and retain only that tail, so a growing append-only
    // ledger is neither downloaded nor loaded whole on a phone. If the
    // file is smaller than the range the server answers 416 and we read
    // it whole once; it is smaller than the cap by definition then.
    const bust = url + (url.includes('?') ? '&' : '?') + 'v=' + Math.floor(Date.now() / 60000);
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 20000) : null;
    let response;
    try { response = await fetch(bust, { cache: 'no-store', headers: { Range: 'bytes=-' + TAIL_BYTES }, signal: ctrl ? ctrl.signal : undefined }); }
    catch (err) { if (timer) clearTimeout(timer); throw err; }
    if (response.status === 416) {
      if (timer) clearTimeout(timer);
      const ctrl2 = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer2 = ctrl2 ? setTimeout(() => ctrl2.abort(), 20000) : null;
      try { response = await fetch(bust, { cache: 'no-store', signal: ctrl2 ? ctrl2.signal : undefined }); }
      catch (err) { if (timer2) clearTimeout(timer2); throw err; }
      // timer2 stays armed through the body read below via the shared slot
      if (timer2) setTimeout(() => clearTimeout(timer2), 20000);
    } else if (timer) {
      setTimeout(() => clearTimeout(timer), 20000);
    }
    if (!response.ok) throw new Error('HTTP ' + response.status + ' for ' + url);
    const ranged = response.status === 206;
    const rangeTotal = (() => { const m = /\/(\d+)\s*$/.exec(response.headers.get('content-range') || ''); return m ? Number(m[1]) : null; })();
    if (!response.body || !response.body.getReader) {
      const text = await response.text();
      return { text: text.slice(-TAIL_BYTES), totalBytes: ranged ? rangeTotal : text.length, truncated: ranged || text.length > TAIL_BYTES };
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
    return { text: kept.slice(-TAIL_BYTES), totalBytes: ranged ? rangeTotal : totalBytes, truncated: ranged || totalBytes > TAIL_BYTES };
  }
  async function countLines(url) {
    // Count landed rows by streaming and counting newlines. Rows are
    // never retained, so the counter stays light as the file grows.
    const bust = url + (url.includes('?') ? '&' : '?') + 'v=' + Math.floor(Date.now() / 60000);
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 20000) : null;
    let response;
    try { response = await fetch(bust, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined }); }
    catch (err) { if (timer) clearTimeout(timer); throw err; }
    if (timer) setTimeout(() => clearTimeout(timer), 20000); // abort stays armed through the body
    if (!response.ok) throw new Error('HTTP ' + response.status + ' for ' + url);
    if (!response.body || !response.body.getReader) {
      const text = await response.text();
      return text.split(/\r?\n/).filter(line => line.trim()).length;
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let count = 0;
    let pending = '';
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      pending += decoder.decode(chunk.value, { stream: true });
      const parts = pending.split('\n');
      pending = parts.pop();
      count += parts.filter(line => line.trim()).length;
    }
    pending += decoder.decode();
    if (pending.trim()) count += 1;
    return count;
  }
  // Secondary feeds change slowly and some are large or rate limited
  // (the Appetite state is hundreds of KB; api.github.com allows about
  // 60 unauthenticated calls an hour). They are re-read at most every
  // few minutes no matter how fast the main refresh is set, and the
  // cards keep their real source timestamps while they wait.
  const secondaryAt = {};
  function due(key, ms) {
    const now = Date.now();
    if (secondaryAt[key] && now - secondaryAt[key] < ms) return false;
    secondaryAt[key] = now;
    return true;
  }
  let appetiteCache = null;
  async function appetiteThrottled() {
    if (appetiteCache && Date.now() - appetiteCache.at < 1800000) return appetiteCache.value;
    const value = await json(SOURCES.appetite);
    appetiteCache = { at: Date.now(), value };
    return value;
  }
  // Browser manifest, cached five minutes and shared by the spark
  // and step cards, the model card, and the prime card, so the
  // columns-live notes read the served pin without extra fetches.
  let browserManifestCache = null;
  let browserManifestCacheAt = 0;
  async function browserManifestCached() {
    if (browserManifestCache && Date.now() - browserManifestCacheAt < 300000) {
      return browserManifestCache;
    }
    try {
      browserManifestCache = await json(SOURCES.browserManifest);
      browserManifestCacheAt = Date.now();
    } catch { /* keep the last good copy, labelled by its own dates */ }
    return browserManifestCache;
  }
  // Manifest-driven columns notes. Mirrors
  // zeref-brain/conditioning.mjs sparkColumnsNote/stepColumnsNote:
  // live flag and cond_in column norm from the served pin, never a
  // fixed zero-column claim.
  function columnsNote(browserManifest, slots, liveKey, normKey) {
    const conditioning = browserManifest && browserManifest.conditioning
      ? browserManifest.conditioning : null;
    if (!conditioning) {
      return 'Columns ' + slots + ' live status unavailable from the manifest; no zero-column claim is made.';
    }
    if (slots === '54-61' && conditioning.dimensions !== 62) {
      return 'No step slots on this pin (condition54 geometry).';
    }
    const norms = conditioning.cond_in_column_norms || {};
    const norm = typeof norms[normKey] === 'number' && Number.isFinite(norms[normKey])
      ? norms[normKey] : null;
    const normText = norm === null ? 'unavailable' : norm.toFixed(6);
    if (conditioning[liveKey] === true) {
      return 'Columns ' + slots + ' are trained live in the served pin (' + liveKey
        + ' true, cond_in column norm ' + normKey + ' ' + normText
        + '), so feeding them changes the logits.';
    }
    if (conditioning[liveKey] === false && (norm === null || norm === 0)) {
      return 'Columns ' + slots + ' are not live in the served pin (' + liveKey
        + ' false, cond_in column norm ' + normKey + ' ' + normText
        + '), so feeding them is function-preserving for this pin.';
    }
    if (conditioning[liveKey] === false) {
      return 'Manifest says ' + liveKey + ' false but cond_in column norm ' + normKey
        + ' is ' + normText + '; the mismatch is labelled and no function-preserving claim is made.';
    }
    return 'Columns ' + slots + ' live flag unavailable from the manifest (cond_in column norm '
      + normKey + ' ' + normText + '); no zero-column claim is made.';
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
    node.style.color = kind === 'good' ? 'var(--green)' : kind === 'bad' ? 'var(--red)' : kind === 'info' ? '' : 'var(--amber)';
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
    const values = sensor.values && typeof sensor.values === 'object' ? sensor.values : {};
    const byCard = {};
    Object.entries(aliases).forEach(([source, card]) => { if (typeof values[source] === 'number') byCard[card] = values[source]; });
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
        ? ((typeof byCard[card.dataset.channel] === 'number' ? byCard[card.dataset.channel].toFixed(6) + ' · ' : 'value not published · ')
          + (simulated ? 'SIMULATED heartbeat-derived, not physical' : 'source reports a measurement')
          + (typeof sensor.tick === 'number' ? ' · tick ' + sensor.tick : ''))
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
    setState('study-state', taught.length ? 'ROWS FOUND' : 'NO ROWS', taught.length ? 'info' : 'warn');
    put('appetite-count', ledger.length + ' cycles');
    put('appetite-detail', studyCycles.length + ' historical study cycles in the persisted state ledger. Last Appetite cycle ' + (appetite.last_cycle_ts ? appetite.last_cycle_ts + ' · ' + age(appetite.last_cycle_ts) : 'timestamp unavailable') + '. This large state file is re-read at most every 30 minutes on this page.');
    setState('appetite-state', ledger.length ? 'HISTORY FOUND' : 'NO HISTORY', ledger.length ? 'info' : 'warn');
    put('updates-count', updates.length + ' applied');
    put('updates-detail', unique.size + ' unique study fingerprints across ' + fingerprints.length + ' study-cycle references. Latest cycle applied: ' + (latest.appetite && latest.appetite.hebbian && latest.appetite.hebbian.applied === true ? 'yes' : 'no') + '.');
    put('counter-hebbian', updates.length.toLocaleString() + ' applied');
    put('counter-hebbian-detail', 'Applied Hebbian updates in the persisted Appetite ledger, last cycle ' + (appetite.last_cycle_ts || 'timestamp unavailable') + (appetite.last_cycle_ts ? ' · ' + age(appetite.last_cycle_ts) : '') + '. Heartbeat cycles never count.');
    setState('updates-state', updates.length ? 'RECORDED' : 'NONE', updates.length ? 'info' : 'warn');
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
    const latestTs = latest && latest.timestamp;
    const growthStale = latestTs ? (Date.now() - Date.parse(latestTs) > 86400000) : false;
    put('growth-status', (trajectories.length ? 'COMPARABLE REVISITS FOUND' : 'BASELINE / EARLY DATA') + (latestTs ? ' · latest attempt ' + age(latestTs) : ' · attempt timestamp unavailable') + (growthStale ? ' · STALE' : ''));
    put('growth-note', 'Revisit coverage is lexical overlap with the first source excerpt. The source is supplied again during each lesson, so this is not blind retention. Teacher review is a small-model judgment, not independent fact verification. Novelty, unusual wording and imperfect expression are preserved as observations, not treated as failures by themselves.');
  }
  // The dashboard uses the same consumer evaluators as Talk. A source
  // stamp alone cannot establish freshness or a valid signal mask.
  let signalModules = null, signalPair = null;
  async function renderSignals(latest, meta, browserManifest, consistent) {
    if (!signalModules) signalModules = Promise.all([
      import('./zeref-brain/spark-signal.mjs?v=direct1'),
      import('./zeref-brain/step-signal.mjs?v=step3-clock'),
    ]).catch(error => { signalModules = null; throw error; });
    const [sparkModule, stepModule] = await signalModules;
    const options = { publishedAtMs: Date.parse(meta.generated_at_utc || ''),
      nowMs: Date.now(), manifest: browserManifest, her54Receipt: signalPair?.receipt };
    const sparkBlock = consistent ? (meta.spark_signal || latest.spark_signal) : null;
    const stepBlock = consistent ? (meta.step_signal || latest.step_signal) : null;
    const direct = await sparkModule.resolveSparkTransport(sparkBlock, options.publishedAtMs, json, options.nowMs);
    const spark = sparkModule.evaluateSparkSignal(direct.block, {...options,publishedAtMs:direct.publishedAtMs});
    const step = stepModule.evaluateStepSignal(stepBlock, options);
    const signalCoverage = ' · cond62 width 62 · spark '
      + spark.mask36.filter(Boolean).length + '/36 · step ' + step.mask8.filter(Boolean).length
      + '/8 · input preview, no generation'
      + (signalPair?.meta ? ' · Onyxx cycle ' + signalPair.meta.tick + ' · ' + signalPair.source : '');
    const stamp = value => Number.isFinite(value) ? Math.round(value) + 's' : 'age unavailable';
    const sparkNorm = Math.hypot(...spark.vector36);
    put('spark-signal-applied', 'applied ' + spark.applied + ' / ' + spark.status.toUpperCase());
    put('spark-signal-detail', sparkModule.sparkSignalReceiptLine(spark) + signalCoverage + ' ' + columnsNote(browserManifest, '18-53', 'spark_slots_18_53_live', 'slots_18_53'));
    put('spark-signal-norm', number(sparkNorm, 3));
    put('spark-signal-blocks', [0,12,24].map(i => number(Math.hypot(...spark.vector36.slice(i,i+12)), 3)).join(' / '));
    put('spark-signal-saturation', number(spark.saturationFraction, 3));
    put('spark-signal-tick', spark.tick);
    put('spark-signal-age', stamp(spark.ageSeconds));
    put('spark-signal-labels', spark.label);
    put('spark-signal-age-tag', 'spark_signal ' + spark.status + ' · ' + stamp(spark.ageSeconds));
    const conditioning = browserManifest?.conditioning;
    const loop = browserManifest?.loop46;
    const loopPin = browserManifest?.provenance?.checkpoint_sha256;
    const pairedLoop = consistent && loopPin && meta.loop46?.pin === loopPin && meta.loop46.receipt;
    const loopText = loop?.checkpoint_sha256 === loopPin && loop?.probe_parity === true
      ? ' · Layer 46 loop, K up to 4 · ' + (loop.identity_output ? 'zero output influence' : 'checkpoint weights')
          + (pairedLoop ? ' · ' + pairedLoop.updates + ' optimizer updates' : ' · no matching Onyxx update count')
      : ' · No verified loop export';
    const geometry = conditioning?.input ? conditioning.input + ' ' + conditioning.dimensions + 'D ' + (conditioning.path || '') : 'conditioning unavailable from manifest';
    put('step-signal-columns', columnsNote(browserManifest, '54-61',
      'step_slots_54_61_live', 'slots_54_61') + ' Served geometry: ' + geometry + loopText
      + '. Conditioning vector frozen per turn, not per-token dynamic.');
    put('step-signal-applied', 'applied ' + step.applied + ' / ' + step.status.toUpperCase());
    put('step-signal-detail', stepModule.stepSignalReceiptLine(step));
    put('step-signal-vector', step.slots.map(slot => slot.slot + ':' + slot.value.toFixed(3)
      + (slot.masked ? '' : ' (' + slot.status + ', exact zero)')).join(' '));
    const counterText = key => Number.isFinite(step.counters[key]) ? step.counters[key].toLocaleString() : 'unavailable';
    put('step-signal-counters', 'pin ' + counterText('pin_step') + ' · cycle ' + counterText('cycle')
      + ' · runner t ' + counterText('runner_t') + ' · lessons ' + counterText('lessons')
      + ' · applied in round ' + counterText('applied_in_round'));
    put('step-signal-age', stamp(step.ageSeconds));
    put('step-signal-labels', '54 pin DERIVED · 55 cycle DERIVED · 56-58 runner RECORDED-derived · 59-60 round DERIVED · 61 lessons DERIVED');
    put('step-signal-age-tag', 'step_signal ' + step.status + ' · ' + stamp(step.ageSeconds));
  }
  async function render(latest, meta, appetite, studyText, growth, browserManifest) {
    const haveLatest = !!(latest && latest.schema === 'zeref-onyxx-layer-cycle/v1');
    const haveMeta = !!(meta && meta.schema === 'zeref-onyxx-live-meta/v1');
    latest = haveLatest ? latest : {};
    meta = haveMeta ? meta : {};
    const consistent = haveLatest && haveMeta && latest.chain_verified === true && meta.ledger && meta.ledger.verified === true
      && latest.tick === meta.tick && latest.chain_seq === meta.chain_seq && latest.chain_head === meta.chain_head;
    const connection = $('connection');
    const cycleDelta = haveMeta ? ageMs(meta.generated_at_utc) : null;
    const cycleStaleLimit = (meta.cadence && typeof meta.cadence.stale_after_s === 'number' ? meta.cadence.stale_after_s : 900) * 1000;
    const cycleFresh = cycleDelta != null && cycleDelta >= -60000 && cycleDelta <= cycleStaleLimit;
    connection.dataset.state = consistent && cycleFresh ? 'live' : consistent ? 'stale' : 'error';
    put('connection-label', consistent && cycleFresh ? 'VERIFIED FEED PAIR'
      : consistent ? 'VERIFIED FEED PAIR · STALE, shown with its real age'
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
    const info = latest.world_spark?.info;
    const signalConsistent = consistent && Number.isInteger(info?.steps)
      && meta.world_spark?.steps === info.steps && Number.isFinite(info.p)
      && Number.isFinite(meta.world_spark.gain_p)
      && Math.abs(info.p - meta.world_spark.gain_p) <= 1e-9;
    try { await renderSignals(latest, meta, browserManifest, signalConsistent); }
    catch {
      for (const id of ['spark-signal-applied','spark-signal-detail','spark-signal-norm','spark-signal-blocks',
        'spark-signal-saturation','spark-signal-tick','spark-signal-age','spark-signal-labels','spark-signal-age-tag',
        'step-signal-applied','step-signal-detail','step-signal-vector','step-signal-counters','step-signal-age',
        'step-signal-labels','step-signal-columns','step-signal-age-tag']) put(id, 'Unavailable');
    }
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
    if (!canvas || !canvas.getContext || document.body.classList.contains('galaxy-onyxx')) return;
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
      return pin;
    } catch {
      put('pin-steps', 'Unavailable');
      put('pin-release', 'Pin file could not be fetched from Beast Box main. No pin value is inferred.');
      put('pin-checkpoint', 'Unavailable');
      put('pin-nll', 'Unavailable');
      put('pin-source', 'Pin source unavailable');
      return null;
    }
  }
  async function renderGrowthCounters() {
    if (!due('counters', 300000)) return;
    const settled = await Promise.allSettled([json(SOURCES.lessons), json(SOURCES.dictionary), countLines(SOURCES.cleanTalk), read(SOURCES.talkTurns), read(SOURCES.talkLedger), countLines(SOURCES.talkRows), json(SOURCES.talkHebbian), json(SOURCES.lightPack)]);
    const lessons = settled[0].status === 'fulfilled' ? settled[0].value : null;
    const dictionary = settled[1].status === 'fulfilled' ? settled[1].value : null;
    const clean = settled[2].status === 'fulfilled' ? settled[2].value : null;
    const trainRows = lessons && Number.isInteger(lessons.train_rows) ? lessons.train_rows : null;
    put('counter-lessons', trainRows == null ? 'Unavailable' : trainRows.toLocaleString());
    put('counter-lessons-detail', trainRows == null
      ? 'Lessons-006 manifest could not be read. No count is guessed.'
      : 'Landed authored train rows, manifest dated ' + (lessons.date || 'date unavailable') + ', heldout ' + (lessons.heldout_rows ?? 'unavailable') + ' rows kept out of training. Read ' + new Date().toLocaleTimeString() + '.');
    put('counter-clean', clean == null ? 'Unavailable' : clean.toLocaleString());
    put('counter-clean-detail', clean == null
      ? 'Clean talk dialogue could not be counted. No count is guessed.'
      : 'Clean landed talk rows counted from the dialogue file on Beast Box main, read ' + new Date().toLocaleTimeString() + '. The file carries no source timestamp, so no age is invented.');
    put('counter-total', trainRows != null && clean != null ? (trainRows + clean).toLocaleString() : 'Unavailable');
    put('counter-total-detail', trainRows != null && clean != null
      ? trainRows.toLocaleString() + ' lessons-006 rows plus ' + clean.toLocaleString() + ' clean talk rows. This is the page counter. Training rows are not the pinned brain until the gate promotes a candidate.'
      : 'Page counter needs both sources. One source is unavailable, so no total is guessed.');
    const entries = dictionary && Number.isInteger(dictionary.entries) ? dictionary.entries : null;
    const coverage = dictionary && dictionary.coverage ? dictionary.coverage : {};
    const wholeTotal = Number.isInteger(coverage.whole_set_total) ? coverage.whole_set_total : null;
    const landedWhole = Number.isInteger(coverage.landed_in_whole_set) ? coverage.landed_in_whole_set : null;
    // Coverage headline pairs landed_in_whole_set with the whole total.
    // Shelf entries can sit outside the named whole set, so entries over
    // whole total overstated coverage; entries stay in the detail line.
    put('counter-dictionary', landedWhole != null && wholeTotal != null ? landedWhole.toLocaleString() + ' / ' + wholeTotal.toLocaleString() : 'Unavailable');
    put('counter-dictionary-detail', entries == null
      ? 'Dictionary shelf manifest could not be read. No coverage is guessed.'
      : entries.toLocaleString() + ' shelf entries with meanings, tranche ' + (dictionary.tranche ?? 'unavailable') + '. ' + (landedWhole != null ? landedWhole.toLocaleString() + ' of them are inside the named whole set' : 'Whole set overlap unavailable') + (typeof coverage.coverage_percent === 'number' ? ', coverage ' + coverage.coverage_percent.toFixed(2) + '%' : '') + '. Whole dictionary ingested: ' + (dictionary.whole_dictionary_ingested === true ? 'yes' : 'no, not yet') + '. Read ' + new Date().toLocaleTimeString() + '; the manifest carries no timestamp.');
    const vocab = dictionary && dictionary.vocab_gap ? dictionary.vocab_gap : {};
    put('counter-vocab', Number.isInteger(vocab.single_token) && Number.isInteger(vocab.shelf_words) ? vocab.single_token.toLocaleString() + ' / ' + vocab.shelf_words.toLocaleString() : 'Unavailable');
    put('counter-vocab-detail', Number.isInteger(vocab.not_single_token)
      ? vocab.not_single_token.toLocaleString() + ' shelf words are not one token yet in the pinned ' + (vocab.pinned_vocab_size ?? 'unavailable') + ' word vocabulary. They queue for vocabulary growth, they are not dropped.'
      : 'Vocabulary fit unavailable in the dictionary manifest.');
    // Public Talk loop counters, counted from the data branch sources
    // on this page. Rows are counted and released, never retained.
    const countStatus = (text, key, value) => text == null ? null
      : text.split(/\r?\n/).filter(line => line.trim()).reduce((n, line) => {
          try { return n + (JSON.parse(line)[key] === value ? 1 : 0); } catch { return n; }
        }, 0);
    const turnsText = settled[3].status === 'fulfilled' ? settled[3].value : null;
    const ledgerText = settled[4].status === 'fulfilled' ? settled[4].value : null;
    const dataRows = settled[5].status === 'fulfilled' ? settled[5].value : null;
    const talkHeb = settled[6].status === 'fulfilled' ? settled[6].value : null;
    const turnCount = turnsText == null ? null : turnsText.split(/\r?\n/).filter(line => line.trim()).length;
    const turnAdmitted = countStatus(turnsText, 'teacher_status', 'admitted');
    const turnQuality = countStatus(turnsText, 'teacher_status', 'rejected:quality');
    const turnUnparseable = countStatus(turnsText, 'teacher_status', 'rejected:unparseable');
    put('counter-talk-turns', turnCount == null ? 'Unavailable' : turnCount.toLocaleString());
    put('counter-talk-turns-detail', turnCount == null
      ? 'Talk evidence turns could not be read. No count is guessed.'
      : 'Completed Talk turns on the data branch: teacher admitted ' + turnAdmitted + ', rejected quality ' + turnQuality + ', rejected unparseable ' + turnUnparseable + ', rest no teacher status recorded. Read ' + new Date().toLocaleTimeString() + '.');
    const ledgerAdmitted = countStatus(ledgerText, 'status', 'admitted');
    const ledgerRejected = countStatus(ledgerText, 'status', 'rejected');
    put('counter-talk-admission', ledgerAdmitted == null ? 'Unavailable' : ledgerAdmitted.toLocaleString() + ' admitted');
    put('counter-talk-admission-detail', ledgerAdmitted == null
      ? 'Talk ledger could not be read. No admission count is guessed.'
      : ledgerRejected + ' rejected in the same ledger. Data branch rows ' + (dataRows == null ? 'unavailable' : dataRows.toLocaleString()) + ', landed clean on main ' + (clean == null ? 'unavailable' : clean.toLocaleString()) + (dataRows != null && clean != null ? ', not yet landed ' + Math.max(0, dataRows - clean).toLocaleString() + ' including held and invalid rows the landing screen keeps out' : '') + '. Screens and exact PASS unchanged.');
    const hebStep = talkHeb && Number.isInteger(talkHeb.step) ? talkHeb.step : null;
    put('counter-talk-hebbian', hebStep == null ? 'Unavailable' : hebStep.toLocaleString());
    put('counter-talk-hebbian-detail', hebStep == null
      ? 'Talk Hebbian state could not be read. No step is guessed.'
      : 'Carried talk fast weights at step ' + hebStep.toLocaleString() + ', last lesson hash ' + shortHash(talkHeb.last_lesson_hash) + '. One lived-hebb step per admitted lesson. Heartbeat never counts.');
    const pack = settled[7].status === 'fulfilled' ? settled[7].value : null;
    const packCount = pack && Number.isInteger(pack.count) && Array.isArray(pack.entries) && pack.entries.length === pack.count ? pack.count : null;
    put('counter-lightpack', packCount == null ? 'Unavailable' : packCount.toLocaleString() + ' entries');
    put('counter-lightpack-detail', packCount == null
      ? 'Light context pack could not be read from this site. Talk labels that shard unavailable and still serves the rest of the bounded pack; no count is guessed.'
      : 'Compact phone pack of the open-license bank: ' + packCount.toLocaleString() + ' entries, source bank ' + (Number.isInteger(pack.source_bytes) ? pack.source_bytes.toLocaleString() + ' bytes' : 'size unavailable') + ', source sha256 ' + (typeof pack.source_sha256 === 'string' ? pack.source_sha256.slice(0, 12) : 'unavailable') + '. Talk on iOS also reads the landed teacher shelf (' + (clean == null ? 'row count unavailable' : clean.toLocaleString() + ' TEACHER_NOT_BEAST_VOICE rows') + ') and bounded persistent memory, all inside byte caps. Teacher help stays behind glass; Zeref speaks every visible reply verbatim. Read ' + new Date().toLocaleTimeString() + '.');
    put('growth-counters-age', 'Sources read ' + new Date().toLocaleTimeString() + ' · lessons manifest dated ' + (lessons && lessons.date ? lessons.date : 'unavailable'));
  }
  async function renderModel(pin) {
    if (!due('model', 300000)) return;
    const manifest = await browserManifestCached();
    const prov = manifest && manifest.provenance ? manifest.provenance : {};
    const dims = manifest && manifest.dims ? manifest.dims : {};
    const pinStep = pin && Number.isInteger(pin.training_steps) ? pin.training_steps : null;
    const servedStep = Number.isInteger(prov.training_steps) ? prov.training_steps : null;
    put('model-name-detail', 'Pin model id ' + (pin && pin.model_id ? pin.model_id : 'unavailable') + ' · browser schema ' + (manifest && manifest.schema ? manifest.schema : 'unavailable') + ' · classification ' + (manifest && manifest.classification ? manifest.classification : 'unavailable') + '.');
    put('model-pin-step', pinStep == null ? 'Unavailable' : pinStep.toLocaleString());
    put('model-pin-detail', pinStep == null ? 'Pin file could not be read.' : 'Approved checkpoint, release ' + ((pin.promotion || {}).release_tag || 'unavailable') + '. The old 14,000 step baseline in the pin rule text is history, not the served model.');
    put('model-served-step', servedStep == null ? 'Unavailable' : servedStep.toLocaleString());
    put('model-served-detail', servedStep == null
      ? 'Browser manifest could not be read. No served step is guessed.'
      : 'Browser copy exported ' + (prov.exported_at || 'date unavailable') + (prov.exported_at ? ' · ' + age(prov.exported_at) : '') + ', model file ' + (manifest.onnx && manifest.onnx.bytes ? (manifest.onnx.bytes / 1e6).toFixed(1) + ' MB in ' + ((manifest.onnx.chunks || []).length) + ' chunks' : 'size unavailable') + '. Export age alone is not staleness when the checkpoint still matches the pin.');
    const stepMatch = pinStep != null && servedStep != null && pinStep === servedStep;
    const shaMatch = !!(pin && prov.checkpoint_sha256 && pin.checkpoint_sha256 === prov.checkpoint_sha256);
    const releaseMatch = !!(pin && pin.promotion && prov.release_tag && pin.promotion.release_tag === prov.release_tag);
    const allMatch = stepMatch && shaMatch && releaseMatch;
    put('model-match', pinStep == null || servedStep == null ? 'Unavailable' : allMatch ? 'MATCH' : 'MISMATCH');
    put('model-match-detail', pinStep == null || servedStep == null
      ? 'Both sources are needed to compare. Nothing is assumed.'
      : 'Step ' + (stepMatch ? 'agrees' : 'differs') + ' · checkpoint sha256 ' + (shaMatch ? 'agrees' : 'differs') + ' · release tag ' + (releaseMatch ? 'agrees' : 'differs') + '.');
    put('model-reconcile-state', pinStep == null || servedStep == null ? 'Pin or browser manifest unavailable' : allMatch ? 'Pin and browser copy agree at step ' + pinStep.toLocaleString() : 'MISMATCH shown plainly, Talk keeps its verified copy');
    put('model-features', Number.isInteger(dims.state_width) ? dims.state_width + 'D state · ' + (dims.n_layers ?? '?') + ' layers' : 'Unavailable');
    put('model-features-detail', manifest
      ? 'Vocabulary ' + (dims.vocab_size ?? 'unavailable') + ' · heads ' + (dims.n_heads ?? 'unavailable') + ' x ' + (dims.head_dim ?? 'unavailable') + ' · Hebbian width ' + (dims.hebbian_dim ?? 'unavailable') + ' · max sequence ' + (dims.max_seq_len ?? 'unavailable') + ' · senses in browser copy: ' + (manifest.senses || 'unavailable') + '.'
      : 'Feature dimensions unavailable without the browser manifest.');
    const decoding = manifest && manifest.decoding ? manifest.decoding : {};
    put('model-decoding', decoding.mode ? String(decoding.mode).split(' (')[0] : 'Unavailable');
    put('model-decoding-detail', manifest
      ? 'Max new tokens ' + (decoding.max_new_tokens ?? 'unavailable') + ' · repetition penalty ' + (decoding.repetition_penalty ?? 'unavailable') + ' · parity ' + ((manifest.parity || {}).onnxruntime_python_vs_torch_greedy || 'unavailable') + ' token for token. Serve time upgrades: ' + (prov.serve_time_upgrades || 'unavailable') + '.'
      : 'Decoding receipt unavailable without the browser manifest.');
    put('model-note', allMatch
      ? 'Pin and browser copy agree. One model at a time on Talk, woken only on a tap. This console never loads the model, so it adds no model memory peak.'
      : 'One model at a time on Talk, woken only on a tap. This console never loads the model. If the copies differ, the mismatch above is the truth until a new browser export lands.');
  }
async function renderRegistry() {
    if (!due('registry', 300000)) return;
    const readAt = new Date();
    let registry = null;
    try { registry = await json(SOURCES.registry); } catch { registry = null; }
    const guidelines = registry && Array.isArray(registry.guidelines) ? registry.guidelines : null;
    if (!guidelines) {
      ['registry-total','registry-implemented','registry-partial','registry-null','registry-dead','registry-revision'].forEach(id => put(id, 'Unavailable'));
      put('registry-age', 'Registry source unavailable');
      put('registry-list', 'The HF guideline registry could not be read from Beast Box main. No count is guessed and nothing is shown green.');
      return;
    }
    const counted = { implemented: 0, partial: 0, null: 0, dead: 0, other: 0 };
    guidelines.forEach(g => { if (Object.hasOwn(counted, g && g.status)) counted[g.status] += 1; else counted.other += 1; });
    const summary = registry.summary && registry.summary.by_status ? registry.summary.by_status : {};
    const summaryAgrees = registry.summary && registry.summary.total === guidelines.length
      && ['implemented','partial','null','dead'].every(k => summary[k] === counted[k]);
    put('registry-total', guidelines.length.toLocaleString());
    put('registry-total-detail', 'Guidelines counted on this page from the registry array, schema ' + (registry.schema || 'unavailable') + '. Source summary ' + (summaryAgrees ? 'agrees with the counted array.' : 'DISAGREES with the counted array, the counted array is shown.'));
    put('registry-implemented', counted.implemented.toLocaleString());
    put('registry-partial', counted.partial.toLocaleString());
    put('registry-null', counted.null.toLocaleString());
    put('registry-dead', counted.dead.toLocaleString() + (counted.other ? ' (+' + counted.other + ' other status)' : ''));
    put('registry-revision', typeof registry.hf_revision === 'string' ? registry.hf_revision.slice(0, 12) : 'Unavailable');
    put('registry-revision-detail', 'Kit ' + (registry.hf_guideline_repository || 'unavailable') + ' at revision ' + (registry.hf_revision || 'unavailable') + ', canonical pin repository ' + (registry.hf_canonical_pin_repository || 'unavailable') + '. Hugging Face is the guideline source, GitHub main is the implementation and receipts source.');
    // The registry file carries no source timestamp, so its age is
    // unknown. It is labeled with the read time and never shown fresh.
    put('registry-age', 'Read ' + readAt.toLocaleTimeString() + ' · source has no timestamp, age unknown, not shown fresh');
    const lines = guidelines.map(g => (g.id || '?') + ' [' + (g.status || 'unknown') + (g.label ? ' / ' + g.label : '') + '] ' + (g.title || ''));
    put('registry-list', 'All ' + guidelines.length + ' guidelines from the source, read ' + readAt.toLocaleString() + ': ' + lines.join(' · '));
  }

  async function renderPrimeCatechism() {
    if (!due('prime-catechism', 300000)) return;
    const readAt = new Date();
    let receipt = null;
    let runs = null;
    try { receipt = await json(SOURCES.primeReceipt); } catch { receipt = null; }
    const browserManifest = await browserManifestCached();
    const conditioning = browserManifest && browserManifest.conditioning ? browserManifest.conditioning : null;
    try {
      const text = await read(SOURCES.catechismLedger);
      runs = text.split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line));
    } catch { runs = null; }
    const phiOk = receipt && Array.isArray(receipt.phi54) && receipt.phi54.length === 54;
    const condOk = receipt && Array.isArray(receipt.condition54_prime) && receipt.condition54_prime.length === 54;
    if (!phiOk || !condOk) {
      ['prime-label','prime-phi','prime-bias','prime-state','prime-decay','prime-receipt'].forEach(id => put(id, 'Unavailable'));
      put('prime-label-detail', 'The prime-spectral receipt could not be read from Beast Box main. No value is guessed and nothing is shown green.');
    } else {
      put('prime-label', String(receipt.label || 'Unavailable'));
      put('prime-label-detail', 'Source ' + (receipt.source || 'unavailable') + ' · ' + (receipt.shots ?? 'unavailable') + ' recorded counts over ' + (receipt.outcomes ?? 'unavailable') + ' outcomes · prime basis ' + (Array.isArray(receipt.prime_basis) ? receipt.prime_basis.join(', ') : 'unavailable') + '. Label carried through exactly, never upgraded.');
      put('prime-phi', number(receipt.phi_max_abs, 4));
      put('prime-phi-detail', '54 channels counted in the receipt array: 12 core plus 42 log-prime harmonics, centered so uniform projects to zero.');
      put('prime-bias', number(receipt.b0_max_abs, 4) + ' / ' + number(receipt.b0_mean, 6));
      put('prime-bias-detail', 'b0 from the 42x54 prime-spectral synapses. Mean centered at zero, every coordinate bounded by 1.');
      put('prime-state', number(receipt.N_max_abs, 4));
      put('prime-state-detail', 'N after ' + (receipt.steps ?? 'unavailable') + ' steps of sin(P N + b_t). Hebbian P spectral norm ' + number(receipt.hebbian_P_spectral_norm, 4) + ', at or below 1.');
      put('prime-decay', number(receipt.decay_half_life_steps, 1) + ' steps');
      put('prime-decay-detail', 'Decay lambda ' + (receipt.decay ?? 'unavailable') + ' per step. The bias decays while Hebbian P learns; the learned state is what remains.');
      const servingPath = conditioning
        && (conditioning.input === 'condition54' || conditioning.input === 'condition62')
        && typeof conditioning.path === 'string'
        ? conditioning.input + ' ' + conditioning.path : null;
      put('prime-receipt', 'max ' + number(receipt.condition54_max_abs, 4)
        + ' · prime vector ' + (receipt.mouth_wired === true ? 'fed to mouth' : 'receipt only, not fed to mouth')
        + ' · serving mouth ' + (servingPath ? servingPath + ' wired' : 'path unavailable'));
      put('prime-receipt-detail', 'condition54_prime receipt ' + shortHash(receipt.receipt_sha256)
        + ' · gate conditioned: ' + (receipt.gate_conditioned === true ? 'yes' : 'no, gate stays unconditioned')
        + '. Two different wires: the prime-spectral vector is ' + (receipt.mouth_wired === true ? 'fed to the mouth per its receipt' : 'a receipt path only and is not fed to the mouth')
        + ', while the serving mouth reads the conditioning input through ' + (servingPath || 'an unavailable path')
        + ' per the browser brain manifest. Neither label upgrades the other.');
    }
    if (!Array.isArray(runs) || !runs.length) {
      ['catechism-runs','catechism-door','catechism-recollection','catechism-loop'].forEach(id => put(id, 'Unavailable'));
      put('catechism-runs-detail', 'The catechism ledger could not be read from Beast Box main. No count is guessed.');
    } else {
      let checks = 0;
      const taught = { pass: 0, total: 0 };
      const control = { pass: 0, total: 0 };
      runs.forEach(run => (run.checks || []).forEach(check => {
        checks += 1;
        if (check.kind === 'recollection_taught' && check.verdict !== 'not_run') { taught.total += 1; if (check.verdict === 'pass') taught.pass += 1; }
        if (check.kind === 'recollection_control' && check.verdict !== 'not_run') { control.total += 1; if (check.verdict === 'pass') control.pass += 1; }
      }));
      const doorRuns = runs.filter(run => (run.checks || []).some(check => check.kind === 'door'));
      const latest = doorRuns.length ? doorRuns[doorRuns.length - 1] : null;
      const tally = { pass: 0, partial: 0, miss: 0, not_run: 0 };
      if (latest) (latest.checks || []).forEach(check => {
        if ((check.kind === 'door' || check.kind === 'instruct') && Object.hasOwn(tally, check.verdict)) tally[check.verdict] += 1;
      });
      put('catechism-runs', runs.length.toLocaleString() + ' runs · ' + checks.toLocaleString() + ' checks');
      put('catechism-runs-detail', 'Counted on this page from the hash-chained ledger array. Her replies verbatim, teachers labelled TEACHER_NOT_BEAST_VOICE.');
      put('catechism-door', latest ? tally.pass + ' pass · ' + tally.partial + ' partial · ' + tally.miss + ' miss' : 'Unavailable');
      put('catechism-door-detail', latest ? 'Latest door run ' + latest.run_id + ' at pin ' + Number(latest.pin_step).toLocaleString() + ', ' + tally.not_run + ' check(s) not probed and recorded not_run, never invented.' : 'No door run in the ledger yet.');
      put('catechism-recollection', taught.pass + '/' + taught.total + ' taught · ' + control.pass + '/' + control.total + ' control');
      put('catechism-recollection-detail', 'Recollection in her own words against matched untaught controls. Shelf retrieval is not recollection.');
      const stage = latest && latest.round && latest.round.status === 'running' ? 'round running, gate and retest owed'
        : latest && latest.gate && latest.gate.verdict === 'pending' ? 'gate pending, retest owed'
        : 'see ledger for the open stage';
      put('catechism-loop', stage);
      put('catechism-loop-detail', latest && latest.round ? 'Round ' + (latest.round.round_id ?? 'unavailable') + ' · gate bars A 3.368, B 3.500, retention 4.549 unchanged · promotion double-clean only.' : 'Loop stage unavailable without a door run record.');
    }
    put('prime-catechism-age', 'Read ' + readAt.toLocaleTimeString() + ' · sources carry no fresh timestamp, age unknown, not shown fresh');
    put('prime-catechism-note', 'Prime-spectral and catechism state counted from Beast Box main sources, read ' + readAt.toLocaleString() + '. Misses are shown as misses. She is moving, not talking reliably, and not awake until all six door checks pass honestly.');
  }
  async function renderReceipt() {
    try {
      const receipt = await json(SOURCES.receipt);
      const phase2 = receipt.phase2 || {};
      const measurement = receipt.measurement || {};
      const gates = phase2.gates ? Object.entries(phase2.gates).map(([name, value]) => name + ' ' + value).join(' · ') : 'gates unavailable';
      put('receipt-status', 'Phase 2 ' + (phase2.status || 'unknown'));
      // Shared HER54 receipt bound: fresh for 30 minutes (producer
      // cadence about 10 minutes plus slack), same logic as
      // zeref-brain/her54-status.mjs. Phase2 not PASS is never fresh.
      const receiptAgeMs = ageMs(receipt.generated_at_utc);
      const receiptFresh = phase2.status === 'PASS' && receiptAgeMs != null
        && receiptAgeMs >= 0 && receiptAgeMs <= 30 * 60000;
      markStale('receipt-age', receipt.generated_at_utc, 30 * 60000,
        'Receipt ' + age(receipt.generated_at_utc) + ' · ' + (receipt.generated_at_utc || 'timestamp unavailable')
        + (receiptFresh ? ' · FRESH' : ''));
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
      put('memory-ledger', tail.totalBytes == null ? 'Tail read only' : tail.totalBytes.toLocaleString() + ' bytes');
      put('memory-ledger-detail', 'This page read only the last ' + Math.round(TAIL_BYTES / 1024) + ' KB' + (tail.truncated ? '; older entries stayed unloaded.' : '; the whole ledger fits the cap.'));
      put('ledger-status', 'Range tail read capped at ' + Math.round(TAIL_BYTES / 1024) + ' KB' + (tail.totalBytes == null ? ' · total size not exposed by the server to this page, not guessed' : ' · ledger ' + tail.totalBytes.toLocaleString() + ' bytes') + (tail.truncated ? ' · older entries not downloaded' : ' · whole ledger fits the cap'));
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
  async function renderRespark() {
    try {
      const m = await json(SOURCES.respark);
      const c = m.counters || {};
      const shots = c.qc67_shots_by_class || {};
      const et = m.eternity_12x9_T1000 || {};
      const draw = (m.sample_draws || [])[0] || {};
      put('respark-label', m.label || 'Unavailable');
      put('respark-detail', m.definition || 'Definition unavailable.');
      put('respark-age', 'Manifest from Beast Box main, cache-busted');
      put('respark-sources', (c.recorded_sources ?? 'Unavailable') + ' sources, ' + (c.recorded_rounds_total ?? 'unavailable') + ' recorded rounds');
      put('respark-jobs', 'Jobs: ' + ((c.recorded_jobs || []).join(', ') || 'unavailable'));
      put('respark-shots', (shots.measured_ibm_hardware ?? 'unavailable') + ' IBM / ' + (shots.legacy_unlabelled_unverified ?? 'unavailable') + ' UNVERIFIED / ' + (shots.rigetti_simulator_excluded ?? 'unavailable') + ' SIMULATED excluded');
      put('respark-lineage', c.qc67_dice_table_lineage || 'Lineage unavailable.');
      put('eternity-state', 'Psi ' + ((et.shape || []).join('x') || 'unavailable') + ', ' + (et.resident_values ?? 'unavailable') + ' resident, T=' + (et.ticks ?? 'unavailable'));
      put('eternity-detail', 'Default Psi ' + ((m.eternity_default_shape || []).join('x')) + '. Bounded resident, unbounded total by recompute, dropped ' + (et.dropped ?? 'unavailable') + '. Not a literal infinite tensor.');
      put('eternity-diversity', 'div ' + number(et.diversity, 4) + ' / mean ' + number(et.mean, 4));
      put('eternity-counters', 'still ' + (et.still_steps ?? 'unavailable') + ', saturation ' + (et.saturation_frac ?? 'unavailable') + ', checkpoints ' + (et.checkpoints ?? 'unavailable') + ', chain ' + (et.chain_head || 'unavailable') + ', alpha ' + number(et.alpha, 3));
      put('respark-draw', (draw.source_backend || 'unavailable') + ' job ' + (draw.source_job_id || 'unavailable') + ' pos ' + (draw.position ?? 'unavailable') + ' bit ' + (draw.bit ?? 'unavailable') + ' hash ' + shortHash(draw.hash));
    } catch {
      put('respark-label', 'Unavailable');
      put('respark-detail', 'Respark manifest could not be fetched. No counter is guessed.');
      put('respark-age', 'Manifest unavailable');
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
    if (!due('run-' + prefix, 900000)) return;
    const pill = $(prefix + '-run-state');
    const link = $(prefix + '-run-link');
    if (!pill || !link) return;
    try {
      const data = await json(url);
      const run = Array.isArray(data.workflow_runs) ? data.workflow_runs[0] : null;
      if (!run) {
        put(prefix + '-run-title', fallback);
        put(prefix + '-run-detail', 'No public main-branch run was returned for this workflow. Pull-request runs are not shown as the training round.');
        pill.textContent = 'NO RUN FOUND';
        pill.dataset.state = 'unknown';
        link.href = url.split('/runs?')[0];
        return;
      }
      const state = runState(run);
      pill.textContent = state.label;
      pill.dataset.state = state.state;
      put(prefix + '-run-title', run.display_title || run.name || fallback);
      put(prefix + '-run-detail', 'Run #' + (run.run_number || run.id) + ' · branch ' + (run.head_branch || 'unavailable') + ' · ' + (run.event || 'event unavailable') + ' · ' + new Date(run.created_at).toLocaleString() + ' · ' + age(run.created_at) + '. Run status is re-read at most every 15 minutes to respect the GitHub API budget.');
      link.href = run.html_url || url.split('/runs?')[0];
    } catch {
      pill.textContent = 'UNAVAILABLE';
      pill.dataset.state = 'unknown';
      put(prefix + '-run-title', fallback);
      put(prefix + '-run-detail', 'GitHub Actions run status could not be fetched. No inference is made about model availability or training.');
    }
  }
  async function renderTeacher() {
    const prDue = due('teacher-pr', 3600000);
    const results = await Promise.allSettled([
      prDue ? json(SOURCES.teacherPR) : Promise.reject(new Error('throttled')),
      renderWorkflowRun(SOURCES.teacherRuns, 'teacher', 'Idle teacher workflow'),
      renderWorkflowRun(SOURCES.trainingRuns, 'training', 'Continuous learning workflow')
    ]);
    const prResult = results[0];
    if (!prDue) { /* keep the last rendered routing state and its age */ }
    else if (prResult.status === 'fulfilled') {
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
      // Read the small verified pair first. Read study and growth only
      // on their section, one source at a time. Never download the whole
      // dashboard's feed stack just because a visitor opened Overview.
      const wanted = currentSection;
      const settled = await Promise.allSettled([json(SOURCES.latest), json(SOURCES.meta), browserManifestCached()]);
      const val = (i, fallback) => settled[i].status === 'fulfilled' ? settled[i].value : fallback;
      const reader = await import('./zeref-brain/onyxx-pair.mjs?v=3');
      signalPair = await reader.freshestPair(val(0, null), val(1, null), json);
      const latest = signalPair.latest, meta = signalPair.meta;
      if (!latest && !meta) throw new Error('Onyxx latest and metadata sources both unavailable');
      let appetite = latest?.appetite || {}, studyText = '', growth = null;
      const learning = wanted === 'learning' || wanted === 'all';
      if (learning) {
        try { appetite = await appetiteThrottled(); } catch {}
        try { studyText = (await readTail(SOURCES.study)).text; } catch {}
        try { growth = await jsonOptional(SOURCES.growth); } catch {}
      }
      await render(latest, meta, appetite, studyText, growth, val(2, null));
      if (learning || wanted === 'receipts') {
        let ledgerManifest = null;
        try { ledgerManifest = await jsonOptional(SOURCES.manifest); } catch {}
        renderLedgerManifest(ledgerManifest, meta);
      }
      const partial = settled.filter(item => item.status === 'rejected').length;
      if (partial) put('updated', 'Last checked: ' + new Date().toLocaleTimeString() + ' · ' + partial + ' core source(s) unavailable.');
    } catch (error) {
      $('connection').dataset.state = 'error';
      put('connection-label', 'FEED ERROR · ' + (error && error.message ? error.message : 'unknown'));
      put('updated', 'Refresh failed. Previously rendered values may be stale.');
    } finally {
      // Secondary renders stay inside the busy window: clearing the flag
      // first let the interval and visibility refresh overlap them and
      // stack duplicate fetches on a phone.
      try {
        // Bit by bit: secondary receipts run one at a time with a
        // yield between each, never ten fetches at once beside the
        // core render. That everything-at-once stack was the
        // bottleneck. Due gates and labels are unchanged.
        const wanted = currentSection;
        const secondary = [
          [['learning'], () => renderTeacher()],
          [['receipts','learning'], () => due('pin-model', 60000) ? (async () => { const pin = await renderPin(); await renderModel(pin); })() : Promise.resolve()],
          [['learning'], () => renderGrowthCounters()],
          [['receipts'], () => renderRegistry()],
          [['math','receipts','learning'], () => renderPrimeCatechism()],
          [['receipts','math'], () => due('receipt', 300000) ? renderReceipt() : Promise.resolve()],
          [['learning','receipts'], () => due('ledger', 300000) ? renderLedger() : Promise.resolve()],
          [['receipts','math'], () => due('heart', 3600000) ? renderHeart() : Promise.resolve()],
          [['math','receipts'], () => due('respark', 300000) ? renderRespark() : Promise.resolve()],
          [['learning'], () => renderWorkflowRun(SOURCES.autolearnRuns, 'autolearn', 'Auto-learn workflow')]
        ].filter(([groups]) => wanted === 'all' || groups.includes(wanted)).map(([, run]) => run);
        for (const step of secondary) {
          if (currentSection !== wanted || document.hidden) break;
          try { await step(); } catch (error) { /* one source never blocks the rest */ }
          await new Promise(resolve => setTimeout(resolve, 0));
        }
      } finally {
        button.disabled = false;
        refreshBusy = false;
        if (sectionRefreshPending && !document.hidden) { sectionRefreshPending = false; refresh(); }
      }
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
      currentSection = wanted;
      document.querySelectorAll('[data-section]').forEach(section => {
        const groups = String(section.dataset.section || '').split(/\s+/);
        section.classList.toggle('tab-hidden', wanted !== 'all' && !groups.includes(wanted));
      });
      document.body.classList.add('galaxy-ready');
      if (wanted === 'create') import('./galaxy-beasts.mjs?v=1').then(m => m.renderBeastShelf($('onyxx-beast-shelf'))).catch(() => {});
      if (shellReady && !['create','help','planetary','system'].includes(wanted)) {
        if (refreshBusy) sectionRefreshPending = true; else refresh();
      }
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
      const count = Math.min(120, Math.floor(canvas.width * canvas.height / 14000));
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
  // Cosmic sections over the same console tabs, nothing removed.
  document.querySelectorAll('[data-cosmic-section]').forEach(button => {
    button.addEventListener('click', () => {
      document.querySelectorAll('[data-cosmic-section]').forEach(other => other.removeAttribute('aria-current'));
      button.setAttribute('aria-current', 'true');
      const tab = document.querySelector('.tab[data-tab="' + button.dataset.cosmicTab + '"]');
      if (tab) tab.click();
      const note = $('onyxx-section-note');
      if (note) note.textContent = button.textContent + ' section. It opened on your tap, bit by bit. Every old console tab is still here.';
    });
  });
  // Voice loads on first tap or focus in the voice panel, never at
  // page load. The module wires speak, listen, and senses opt-in
  // itself, gesture only, borrowed mouth labelled, Unavailable
  // where this browser has no speech, including some iPhones.
  let voiceLoad = null;
  const loadVoice = () => {
    if (!voiceLoad) {
      voiceLoad = import('./onyxx-voice.mjs?v=sections1').catch(() => {
        voiceLoad = null;
        const status = $('onyxx-voice-status');
        if (status) status.textContent = 'Voice is Unavailable right now. Nothing is speaking or listening. Tap again to retry.';
      });
    }
    return voiceLoad;
  };
  const voicePanel = $('onyxx-voice-panel');
  if (voicePanel) {
    voicePanel.addEventListener('pointerdown', loadVoice, { once: true });
    voicePanel.addEventListener('focusin', loadVoice, { once: true });
  }
  const overviewTab = document.querySelector('.tab[data-tab="overview"]');
  if (overviewTab) overviewTab.click();
  shellReady = true;
  scheduleRefresh();
  refresh();
})();
import('./growth-status.mjs').then(m => m.mountPolicy()).catch(() => {
  document.querySelectorAll('[data-growth-policy] summary').forEach(node => {node.textContent = 'Growth policy unavailable';});
});
