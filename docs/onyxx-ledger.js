// Onyxx ledger strip, math card rho, and dimension rows on the index page.
// The page polls a compact latest-cycle snapshot and metadata pointer.
// The append-only JSONL ledger remains public for audit but is not downloaded
// on every browser refresh, so the page stays lightweight.
// No number is invented: a missing field shows as unavailable. The
// sensorium line separates heartbeat simulation from measured browser input.
// The bio packet age uses its published commit date, 2026-11-09T20:03:55Z,
// because the packet itself carries no timestamp inside it.
'use strict';
(function () {
  var LATEST_URL = 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-onyxx-layer/zeref/onyxx-latest.json';
  var META_URL = 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-onyxx-layer/zeref/onyxx-meta.json';
  var RECEIPT_URL = 'https://raw.githubusercontent.com/NavisWORLD/NavisWORLD/main/docs/live/zeref_pin_weights.json';
  var LIVE_URL = 'https://raw.githubusercontent.com/NavisWORLD/NavisWORLD/main/zeref/live.json';
  var BIO_PACKET_PUBLISHED = Date.parse('2026-11-09T20:03:55Z');
  var LIGHT = window.__zerefLightTalk === true;
  var POLL_MS = LIGHT ? 5 * 60 * 1000 : 60 * 1000;
  var allowedSensorChannels = ['light_flux', 'acoustic_energy', 'flow_rate', 'thermal_gradient', 'magnetic_drift'];

  function $(id) { return document.getElementById(id); }
  function fetchFresh(url) {
    var bust = url + (url.indexOf('?') >= 0 ? '&' : '?') + 'v=' + Date.now();
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 12000) : null;
    // Deadline covers the body read, not just headers, so a stalled body
    // cannot leave the poller busy forever.
    return fetch(bust, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then(function (response) {
        return response.text().then(function (text) {
          return { ok: response.ok, status: response.status,
            text: function () { return Promise.resolve(text); },
            json: function () { return Promise.resolve(JSON.parse(text)); } };
        });
      })
      .finally(function () { if (timer) clearTimeout(timer); });
  }
  function set(id, text) { var n = $(id); if (n) n.textContent = text; }
  function fmtInt(v) { return Number.isInteger(v) ? v.toLocaleString('en-US') : 'unavailable'; }
  function fmtFixed(v, digits) {
    return (typeof v === 'number' && isFinite(v)) ? v.toFixed(digits) : 'unavailable';
  }

  // Short age for a timestamp (ms since epoch): '45s', '8m', '6h12m', '25d3h'.
  // Empty when the timestamp is missing, so no age is ever shown from a
  // value we do not have.
  function ageText(ms) {
    if (!Number.isFinite(ms)) return '';
    var s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (s < 60) return s + 's';
    if (s < 3600) return Math.floor(s / 60) + 'm';
    if (s < 86400) return Math.floor(s / 3600) + 'h' + Math.floor((s % 3600) / 60) + 'm';
    return Math.floor(s / 86400) + 'd' + Math.floor((s % 86400) / 3600) + 'h';
  }

  function lastCycle(text) {
    var lines = String(text || '').split('\n');
    for (var i = lines.length - 1; i >= 0; i--) {
      var line = lines[i].trim();
      if (!line) continue;
      try { return JSON.parse(line); } catch (e) { return null; }
    }
    return null;
  }

  function render(cycle) {
    var app = (cycle && cycle.appetite) || {};
    var inj = (cycle && cycle.injector) || {};
    var spark = app.spark_live || {};
    var sensorSimulation = (cycle && cycle.sensor_simulation) || {};
    var allowedSensorChannels = ['light_flux', 'acoustic_energy', 'flow_rate', 'thermal_gradient', 'magnetic_drift'];
    var simulatedChannels = Array.isArray(sensorSimulation.channels)
      ? sensorSimulation.channels.filter(function (name) { return allowedSensorChannels.indexOf(name) !== -1; })
      : [];
    var simulatedSensorValues = {};
    simulatedChannels.forEach(function (name) {
      var value = sensorSimulation.values && sensorSimulation.values[name];
      if (typeof value === 'number' && isFinite(value) && value >= 0 && value <= 1) {
        simulatedSensorValues[name] = value;
      }
    });
    var simulatedReadings = simulatedChannels.map(function (name) {
      return name + (Object.prototype.hasOwnProperty.call(simulatedSensorValues, name)
        ? ' ' + simulatedSensorValues[name].toFixed(3) : '');
    });
    var measuredSensors = cycle && cycle.onyxx_sensors;
    var hasMeasuredSensors = !!(measuredSensors && (measuredSensors.sight || measuredSensors.sound));
    var sensorStatus = simulatedChannels.length && hasMeasuredSensors ? 'hybrid'
      : simulatedChannels.length ? 'simulated_heartbeat'
      : hasMeasuredSensors ? 'recorded' : 'off';
    var worldSpark = (cycle && cycle.world_spark) || {};
    var worldInfo = worldSpark.info || {};
    var her54 = (cycle && cycle.her54) || {};
    var condition = Array.isArray(her54.output_condition54) ? her54.output_condition54 : [];
    var conditionValid = condition.length === 54 && condition.every(function (v) { return typeof v === 'number' && isFinite(v); });
    var conditionMax = conditionValid ? Math.max.apply(null, condition.map(function (v) { return Math.abs(v); })) : null;
    var conditionRms = conditionValid ? Math.sqrt(condition.reduce(function (sum, v) { return sum + v * v; }, 0) / 54) : null;
    var drawn = app.spark || {};

    set('ledger-tick', Number.isInteger(cycle.tick) ? 'tick ' + cycle.tick : 'unavailable');
    set('ledger-chain', (cycle.chain_verified === true ? 'verified' : 'not verified') +
      (Number.isInteger(cycle.chain_seq) ? ' · seq ' + cycle.chain_seq : '') +
      (cycle.genesis ? ' · genesis ' + cycle.genesis : ''));
    if (drawn.drawn === true) {
      set('ledger-dice', 'bit ' + drawn.bit + ' · position ' + fmtInt(drawn.position) +
        (drawn.table_sha256 ? ' · table ' + String(drawn.table_sha256).slice(0, 12) : ''));
    } else {
      set('ledger-dice', 'no verified dice table on this tick');
    }
    set('ledger-injector', inj && Number.isInteger(inj.seq)
      ? 'seq ' + inj.seq + ' · branch ' + fmtFixed(inj.branch_value, 8) + ' · step ' + fmtInt(inj.live_step)
      : 'unavailable · no verified external injector receipt');
    set('ledger-runner', 'world Spark step ' + fmtInt(worldInfo.steps) + ' · gain p ' + fmtFixed(worldInfo.p, 6));
    if (sensorStatus === 'simulated_heartbeat') {
      set('ledger-sensors', 'simulated from heartbeat · ' + simulatedReadings.join(', ') + ' · no device access');
    } else if (sensorStatus === 'hybrid') {
      set('ledger-sensors', 'hybrid · measured browser inputs plus heartbeat simulation: ' + simulatedReadings.join(', '));
    } else if (sensorStatus === 'recorded') {
      set('ledger-sensors', 'on · opted-in browser sensor summary recorded in the ledger');
    } else {
      set('ledger-sensors', 'off · no measured or simulated sensor receipt in this cycle');
    }

    var sparkGain = worldInfo.p;
    var rhoText = 'Live world Spark gain p from the ledger: ' + fmtFixed(sparkGain, 6) +
      ' (theoretical spectral boundary rho(P) = 1).';
    set('math-rho', rhoText);
    // The Settings tab shows the same live number as the Math tab.
    set('math-rho-settings', rhoText);
    // Her live rho, for the guest-voice system line (onyxx-models.mjs).
    // Null until a real ledger cycle lands, never a number we do not have.
    try {
      window.__zerefRho = null;
      window.__zerefSparkGain = (typeof sparkGain === 'number' && isFinite(sparkGain)) ? sparkGain : null;
      window.__zerefWorldSparkStep = Number.isInteger(worldInfo.steps) ? worldInfo.steps : null;
    } catch (e) { /* no window global */ }
    // The full live ledger snapshot, for the guest-voice prompt
    // (onyxx-models.mjs). One object, same cycle as the strip above:
    // dice draw, gain, condition54, pin, rms values, heart seed.
    // Null until a real cycle lands, never a number we do not have.
    try {
      window.__zerefLiveLedger = {
        tick: Number.isInteger(cycle.tick) ? cycle.tick : null,
        chainVerified: cycle.chain_verified === true,
        chainSeq: Number.isInteger(cycle.chain_seq) ? cycle.chain_seq : null,
        genesis: typeof cycle.genesis === 'string' ? cycle.genesis : null,
        rho: null,
        sparkGain: (typeof sparkGain === 'number' && isFinite(sparkGain)) ? sparkGain : null,
        sparkStep: Number.isInteger(worldInfo.steps) ? worldInfo.steps : null,
        sparkActivity: (typeof worldInfo.activity === 'number' && isFinite(worldInfo.activity)) ? worldInfo.activity : null,
        sparkMaxAbs: (typeof worldInfo.spark_max_abs === 'number' && isFinite(worldInfo.spark_max_abs)) ? worldInfo.spark_max_abs : null,
        sparkStateSha: typeof worldSpark.state_sha256 === 'string' ? worldSpark.state_sha256 : null,
        diceDrawn: drawn.drawn === true,
        diceBit: (drawn.drawn === true && (drawn.bit === 0 || drawn.bit === 1)) ? drawn.bit : null,
        dicePosition: Number.isInteger(drawn.position) ? drawn.position : null,
        diceTableSha: typeof drawn.table_sha256 === 'string' ? drawn.table_sha256 : null,
        gain: (typeof sparkGain === 'number' && isFinite(sparkGain)) ? sparkGain : null,
        injectorGain: (typeof inj.gain === 'number' && isFinite(inj.gain)) ? inj.gain : null,
        condition54Max: conditionMax,
        condition54Rms: conditionRms,
        injectorSeq: Number.isInteger(inj.seq) ? inj.seq : null,
        injectorFresh: inj.fresh === true,
        rms12d: (typeof app.rms_12d === 'number' && isFinite(app.rms_12d)) ? app.rms_12d : null,
        rms42d: (typeof app.rms_42d === 'number' && isFinite(app.rms_42d)) ? app.rms_42d : null,
        pinStep: (app.pin && Number.isInteger(app.pin.pin_step)) ? app.pin.pin_step : null,
        heartSeed: typeof app.heart_seed === 'string' ? app.heart_seed : null,
        heartSeedSha: typeof app.heart_seed_sha256 === 'string' ? app.heart_seed_sha256 : null,
        mode: typeof cycle.mode === 'string' ? cycle.mode : null,
        sensorStatus: sensorStatus,
        sensorSimulationMode: sensorSimulation.mode || null,
        simulatedSensorChannels: simulatedChannels,
        simulatedSensorValues: simulatedSensorValues,
        sensorDeviceMeasurements: sensorSimulation.device_measurements === true,
        externalSparkStatus: Number.isInteger(spark.step) ? 'recorded' : 'unavailable'
      };
    } catch (e) { /* no window global */ }
    var bioAge = ageText(BIO_PACKET_PUBLISHED);
    set('dim-12d', 'rms ' + fmtFixed(app.rms_12d, 4) + ' (live, from the ledger) · bio packet: 12 recorded numbers, pulse 100.5 BPM, recorded 2026-11-09' +
      (bioAge ? ', ' + bioAge + ' old' : '') + '.');
    set('dim-42d', 'rms ' + fmtFixed(app.rms_42d, 4) + ' (live, from the ledger).');
    set('dim-54d', 'world Spark step ' + fmtInt(worldInfo.steps) + ' · gain p ' + fmtFixed(worldInfo.p, 6) + '.');

    var now = new Date().toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' });
    set('ledger-checked', 'Ledger checked ' + now + ' Chicago time.');
    set('ledger-status', 'Latest persisted GitHub Actions cycle' +
      (Number.isInteger(cycle.tick) ? ' · tick ' + cycle.tick : '') +
      (typeof cycle.mode === 'string' ? ' · ' + cycle.mode : '') + '.');
    pollMeta();
    pollLiveCard();
  }

  var lastMeta = null;
  var lastLiveCard = null;

  function pollMeta() {
    if (!lastGood) return;
    Promise.all([
      fetchFresh(META_URL),
      fetchFresh(RECEIPT_URL)
    ]).then(function (responses) {
      if (!responses[0].ok || !responses[1].ok) throw new Error('live metadata unavailable');
      return Promise.all([responses[0].json(), responses[1].json()]);
    }).then(function (values) {
      var meta = values[0];
      var receipt = values[1];
      var h = lastGood.her54 || {};
      var w = lastGood.world_spark || {};
      var info = w.info || {};
      var condition = Array.isArray(h.output_condition54) ? h.output_condition54 : [];
      var finite = function (value) { return typeof value === 'number' && isFinite(value); };
      var conditionValid = condition.length === 54 && condition.every(finite);
      var conditionMax = conditionValid ? Math.max.apply(null, condition.map(function (v) { return Math.abs(v); })) : null;
      var updatedAt = Date.parse(meta.generated_at_utc || '');
      if (!Number.isFinite(updatedAt) || lastGood.chain_verified !== true || meta.schema !== 'zeref-onyxx-live-meta/v1'
          || meta.tick !== lastGood.tick
          || meta.chain_seq !== lastGood.chain_seq
          || meta.chain_head !== lastGood.chain_head
          || !Number.isInteger(info.steps)
          || meta.world_spark.steps !== info.steps
          || !finite(info.p) || !finite(meta.world_spark.gain_p)
          || !finite(h.energy_measured) || !finite(meta.her54.energy_measured)
          || !finite(h.entropy54) || !finite(meta.her54.entropy54)
          || !finite(h.polarity_entropy8) || !finite(meta.her54.polarity_entropy8)
          || !conditionValid || !finite(meta.her54.condition54_max_abs)
          || Math.abs(info.p - meta.world_spark.gain_p) > 1e-9
          || Math.abs(h.energy_measured - meta.her54.energy_measured) > 1e-9
          || Math.abs(h.entropy54 - meta.her54.entropy54) > 1e-9
          || Math.abs(h.polarity_entropy8 - meta.her54.polarity_entropy8) > 1e-9
          || Math.abs(conditionMax - meta.her54.condition54_max_abs) > 1e-9) {
        throw new Error('live metadata does not match the verified cycle');
      }
      lastMeta = meta;
      var measurement = receipt.measurement || {};
      var phase = receipt.phase2 || {};
      window.__zerefLiveReceipt = {
        energyDelta: null,
        energyLimit: (typeof measurement.energy_gate_limit === 'number' && isFinite(measurement.energy_gate_limit)) ? measurement.energy_gate_limit : null,
        breathing: null,
        h54: meta.her54.entropy54,
        h8: meta.her54.polarity_entropy8,
        condition54Max: meta.her54.condition54_max_abs,
        phase2: phase.status || null,
        sparkStep: info.steps,
        generatedAt: meta.generated_at_utc,
        fresh: (Date.now() - updatedAt) >= 0 && (Date.now() - updatedAt) < 10 * 60 * 1000,
        cycleAgeSeconds: Math.max(0, Math.floor((Date.now() - updatedAt) / 1000)),
        energyMeasured: meta.her54.energy_measured,
        energyDeterministic: (typeof meta.her54.energy_deterministic === 'number' && isFinite(meta.her54.energy_deterministic)) ? meta.her54.energy_deterministic : null,
        worldSparkGain: meta.world_spark.gain_p,
        worldSparkActivity: (typeof meta.world_spark.activity === 'number' && isFinite(meta.world_spark.activity)) ? meta.world_spark.activity : null,
        worldSparkMaxAbs: (typeof meta.world_spark.max_abs === 'number' && isFinite(meta.world_spark.max_abs)) ? meta.world_spark.max_abs : null,
        mode: meta.mode || null,
        sensorStatus: meta.sensor_status || 'off',
        sensorSimulationMode: (meta.sensor_simulation && meta.sensor_simulation.mode) || null,
        simulatedSensorChannels: (meta.sensor_simulation && Array.isArray(meta.sensor_simulation.channels))
          ? meta.sensor_simulation.channels.filter(function (name) { return allowedSensorChannels.indexOf(name) !== -1; }) : [],
        sensorDeviceMeasurements: !!(meta.sensor_simulation && meta.sensor_simulation.device_measurements === true),
        externalSparkStatus: meta.external_spark_status || 'unavailable'
      };
      window.__zerefSparkGain = meta.world_spark.gain_p;
      window.__zerefWorldSparkStep = info.steps;
      window.__zerefRho = null;
    }).catch(function () {
      if (!lastMeta) {
        window.__zerefLiveReceipt = null;
        return;
      }
      if (window.__zerefLiveReceipt) {
        var age = Date.now() - Date.parse(lastMeta.generated_at_utc || '');
        window.__zerefLiveReceipt.fresh = Number.isFinite(age) && age >= 0 && age < 10 * 60 * 1000;
        window.__zerefLiveReceipt.cycleAgeSeconds = Number.isFinite(age) && age >= 0 ? Math.floor(age / 1000) : null;
      }
    });
  }

  function pollLiveCard() {
    fetchFresh(LIVE_URL)
      .then(function (response) { if (!response.ok) throw new Error('live card unavailable'); return response.json(); })
      .then(function (data) {
        var diary = data && data.diary;
        var brain = data && data.brain;
        var snapshotAt = Date.parse((data && data.fetched_at) || '');
        var snapshotElapsed = Number.isFinite(snapshotAt) ? Math.max(0, (Date.now() - snapshotAt) / 1000) : null;
        var batchAge = data && data.heartbeat && typeof data.heartbeat.batch_age_seconds === 'number' && snapshotElapsed !== null
          ? data.heartbeat.batch_age_seconds + snapshotElapsed : null;
        lastLiveCard = {
          diaryTick: diary && Number.isInteger(diary.tick) ? diary.tick : null,
          mood: diary && typeof diary.mood === 'string' ? diary.mood : null,
          stage: diary && typeof diary.stage_name === 'string' ? diary.stage_name : null,
          place: diary && typeof diary.place === 'string' ? diary.place : null,
          pinStep: brain && Number.isInteger(brain.pin_step) ? brain.pin_step : null,
          pinSha: brain && typeof brain.pin_sha_prefix === 'string' ? brain.pin_sha_prefix : null,
          liveStep: brain && Number.isInteger(brain.live_step) ? brain.live_step : null,
          heartbeatState: data && data.heartbeat ? data.heartbeat.state : null,
          heartbeatLabel: data && data.heartbeat ? data.heartbeat.label : null,
          heartbeatBatchAgeSeconds: batchAge,
          sparkTick: data && data.spark && Number.isInteger(data.spark.tick) ? data.spark.tick : null,
          sparkState: data && data.spark ? data.spark.state : null,
          sparkSource: data && data.spark ? data.spark.source : null,
          sparkLabel: data && data.spark ? data.spark.label : null,
          sparkSourceUpdatedAt: data && data.spark ? data.spark.source_updated_at : null,
          fetchedAt: data && typeof data.fetched_at === 'string' ? data.fetched_at : null,
          diaryUpdatedAt: diary && typeof diary.last_tick_at === 'string' ? diary.last_tick_at : null
        };
        window.__zerefLiveCard = lastLiveCard;
      })
      .catch(function () {
        if (!lastLiveCard) window.__zerefLiveCard = null;
      });
  }

  var lastGood = null;
  var pollBusy = false;
  function poll() {
    if (pollBusy || window.__zerefPeakBusy || (LIGHT && window.__zerefModelResident)) return; // one read at a time, never beside a model
    pollBusy = true;
    fetchFresh(LATEST_URL)
      .then(function (response) { if (!response.ok) throw new Error('latest cycle unavailable'); return response.json(); })
      .then(function (cycle) {
        if (!cycle || cycle.schema !== 'zeref-onyxx-layer-cycle/v1' || cycle.chain_verified !== true) throw new Error('unexpected or unverified latest cycle schema');
        lastGood = cycle;
        render(cycle);
      })
      .catch(function () {
        if (lastGood) {
          set('ledger-status', 'Latest cycle source unreachable · showing the last good cycle.');
        } else {
          set('ledger-status', 'Latest cycle source unreachable right now.');
          set('ledger-tick', 'unavailable');
          set('ledger-chain', 'unavailable');
          set('ledger-dice', 'unavailable');
          set('ledger-injector', 'unavailable');
          set('ledger-runner', 'unavailable');
          set('ledger-sensors', 'unavailable');
          set('math-rho', 'Live world Spark gain p: unavailable (cycle source unreachable).');
          set('math-rho-settings', 'Live world Spark gain p: unavailable (cycle source unreachable).');
          try { window.__zerefRho = null; window.__zerefSparkGain = null; window.__zerefWorldSparkStep = null; } catch (e) { /* no window global */ }
          try { window.__zerefLiveLedger = null; } catch (e) { /* no window global */ }
          set('dim-12d', 'unavailable (cycle source unreachable).');
          set('dim-42d', 'unavailable (cycle source unreachable).');
          set('dim-54d', 'unavailable (cycle source unreachable).');
        }
      })
      .finally(function () { pollBusy = false; });
  }

  // Light devices: first ledger read waits for Info/Math tap or 30s idle,
  // so boot and first hello carry Talk only. Counters stay honest: the
  // strip shows its loading/unavailable text until a real cycle lands.
  if (LIGHT) {
    var started = false;
    var startLedger = function () { if (started) return; if (window.__zerefPeakBusy || window.__zerefModelResident) { setTimeout(startLedger, 60000); return; } started = true; poll(); };
    ['tab-info', 'tab-math', 'tab-settings'].forEach(function (id) {
      var t = document.getElementById(id);
      if (t) t.addEventListener('click', startLedger, { once: true });
    });
    // This file now loads on the tap that opens its section, so if
    // that section is already open, read now instead of waiting.
    var openPanel = ['panel-info', 'panel-math', 'panel-settings'].some(function (id) {
      var n = document.getElementById(id); return n && !n.hidden;
    });
    if (openPanel) startLedger(); else setTimeout(startLedger, 30000);
  } else poll();
  if (!window.__zerefSafeMode) setInterval(function () { if (!document.hidden && !(LIGHT && (window.__zerefPeakBusy || window.__zerefModelResident))) poll(); }, POLL_MS);
  window.addEventListener('online', function () { if (!LIGHT) poll(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !LIGHT) poll(); });
})();
