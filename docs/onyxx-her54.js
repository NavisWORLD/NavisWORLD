function fetchFresh(url) {
  const bust = url + (url.includes('?') ? '&' : '?') + 'v=' + Date.now();
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 12000) : null;
  return fetch(bust, {cache: "no-store", signal: ctrl ? ctrl.signal : undefined})
    .finally(() => { if (timer) clearTimeout(timer); });
}
const RECEIPT_URL = "https://raw.githubusercontent.com/NavisWORLD/NavisWORLD/main/docs/live/zeref_pin_weights.json";
const LATEST_URL = "https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-onyxx-layer/zeref/onyxx-latest.json";
const LIVE_URL = "https://raw.githubusercontent.com/NavisWORLD/NavisWORLD/main/zeref/live.json";
const META_URL = "https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-onyxx-layer/zeref/onyxx-meta.json";
const POLL_MS = 30000;
// Live cycle fresh bound matches the Onyxx meta cadence contract
// (stale_after_s 900) and the Onyxx console. The old 10 minute
// bound labelled the same cycle STALE here while Onyxx still
// called it fresh. See zeref-brain/her54-status.mjs.
const FRESH_MS = 15 * 60 * 1000;
let lastReceipt = null;
let lastLiveMeta = null;

const el = (id) => document.getElementById(id);
const fmt = (v, digits = 5) => Number.isFinite(Number(v)) ? Number(v).toFixed(digits) : "Unavailable";
const setText = (id, value) => { el(id).textContent = value; };
const fmtInt = (v) => Number.isInteger(v) ? v.toLocaleString("en-US") : "Unavailable";

// World Spark steps are read from the latest persisted GitHub Actions cycle.
// They are not interpolated between cycles. The external forever-runner feed
// is a separate optional source and is never substituted for this recurrence.
const SPARK_STALE_MS = 15 * 60 * 1000;
let sparkLast = null;
let sparkFeedText = "";

// Short age for a timestamp (ms since epoch): '45s', '8m', '6h12m'.
// Empty when the timestamp is missing, so no age is ever shown from a
// value we do not have.
function ageText(ms) {
  if (!Number.isFinite(ms)) return "";
  const s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (s < 60) return s + "s";
  if (s < 3600) return Math.floor(s / 60) + "m";
  if (s < 86400) return Math.floor(s / 3600) + "h" + Math.floor((s % 3600) / 60) + "m";
  return Math.floor(s / 86400) + "d" + Math.floor((s % 86400) / 3600) + "h";
}

function updateFreshness() {
  const updatedAt = Date.parse((lastLiveMeta && lastLiveMeta.generated_at_utc) || "");
  const age = Date.now() - updatedAt;
  const fresh = !!lastLiveMeta && Number.isFinite(age) && age >= 0 && age < FRESH_MS;
  const dot = el("fresh-dot");
  if (dot) dot.className = "dot " + (fresh ? "fresh" : "offline");
  if (fresh) {
    setText("fresh-label", "LIVE CYCLE FRESH · " + (ageText(updatedAt) || "just now") + " old");
    setText("offline-note", "GitHub Actions cycle " + fmtInt(lastLiveMeta.tick)
      + " is fresh. World Spark, HER54, and CNS are classical numerical simulations.");
  } else if (lastLiveMeta && Number.isFinite(age) && age >= 0) {
    setText("fresh-label", "LIVE CYCLE STALE · " + (ageText(updatedAt) || "old"));
    setText("offline-note", "The last GitHub Actions cycle is stale. Phase 2 gate and matrix values below remain from the separately dated verified receipt.");
  } else {
    setText("fresh-label", "WAITING FOR LIVE CYCLE");
    setText("offline-note", "No live Onyxx cycle metadata is available yet. The Phase 2 receipt is a separate historical verification.");
  }
}

function sparkRender() {
  const valueEl = el("spark-steps");
  const detailEl = el("spark-steps-detail");
  if (!valueEl || !detailEl) return;
  if (!sparkLast) {
    valueEl.textContent = "Waiting for GitHub cycle";
    detailEl.textContent = "The persistent 54D world Spark step appears after the next verified cycle." + (sparkFeedText ? " " + sparkFeedText : "");
    return;
  }
  const age = Date.now() - sparkLast.at;
  const receiptAge = ageText(sparkLast.at);
  valueEl.textContent = fmtInt(sparkLast.step);
  if (age > SPARK_STALE_MS || age < 0) {
    detailEl.textContent = "Stale cycle. Last verified world Spark step " + fmtInt(sparkLast.step)
      + (receiptAge ? ", " + receiptAge + " old." : ".")
      + (sparkFeedText ? " " + sparkFeedText : "");
    return;
  }
  detailEl.textContent = "Persistent 54D world Spark recurrence on GitHub Actions. Gain p "
    + fmt(sparkLast.gain, 6) + ". Cycle " + (receiptAge ? receiptAge + " old." : "timestamp unavailable.")
    + (sparkFeedText ? " " + sparkFeedText : "");
}

function drawBars(values) {
  const root = el("polarity-bars");
  root.replaceChildren();
  if (!Array.isArray(values) || values.length !== 8 || values.some(v => !Number.isFinite(Number(v)))) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "No verified eight-entity polarity snapshot.";
    root.append(empty);
    return;
  }
  const scale = Math.max(1, ...values.map(v => Math.abs(Number(v))));
  values.forEach((value, index) => {
    const v = Number(value);
    const bar = document.createElement("div");
    bar.className = "bar";
    const valueLabel = document.createElement("span");
    valueLabel.className = "bar-value";
    valueLabel.textContent = v.toFixed(3);
    const track = document.createElement("div");
    track.className = "bar-track";
    const fill = document.createElement("div");
    fill.className = "bar-fill" + (v < 0 ? " negative" : "");
    fill.style.height = Math.round(Math.abs(v) / scale * 100) + "%";
    track.append(fill);
    const label = document.createElement("span");
    label.className = "bar-label";
    label.textContent = "E" + (index + 1);
    bar.append(valueLabel, track, label);
    root.append(bar);
  });
}

function render(data) {
  const m = data.measurement || {};
  const phase = data.phase2 || {};
  drawBars(m.polarity_snapshot_8);
  setText("polarity-age", data.generated_at_utc || "date unavailable");
  if (!lastLiveMeta) {
    setText("energy", "Unavailable");
    setText("energy-detail", "Waiting for the latest GitHub Actions cycle");
    setText("breathing", "Not emitted");
    setText("breathing-detail", "The live cycle does not emit a 1,000-sample breathing mean.");
    setText("h54", "Unavailable");
    setText("h8", "Unavailable");
    setText("condition", "Unavailable");
  }
  setText("gates", phase.status === "PASS" ? "6 / 6 PASS" : "Not verified");

  const matrix = phase.python_matrix;
  if (matrix && typeof matrix === "object" && ["3.10", "3.11", "3.12"].every(v => matrix[v] && matrix[v].conclusion === "success")) {
    setText("matrix", "3 versions PASS");
    setText("matrix-detail", ["3.10", "3.11", "3.12"].map(v => v + ": " + matrix[v].passed + " passed").join(" | "));
  } else {
    setText("matrix", "Not verified");
    setText("matrix-detail", "Separate Product CI matrix receipt required");
  }

  if (data.run_url) {
    const a = document.createElement("a");
    a.href = data.run_url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = data.run_id || "Unavailable";
    el("run").replaceChildren(a);
  } else setText("run", data.run_id || "Unavailable");
  setText("commit", data.commit || "Unavailable");
  setText("timestamp", data.generated_at_utc || "Unavailable");
  setText("source", data.source || "Unavailable");
  setText("receipt-status", (data.title || "HER54 receipt loaded") + " · historical Phase 2 verification");

  if (!lastLiveMeta) {
    try {
      window.__zerefLiveReceipt = {
        energyDelta: null,
        energyLimit: (typeof m.energy_gate_limit === "number" && isFinite(m.energy_gate_limit)) ? m.energy_gate_limit : null,
        breathing: null, h54: null, h8: null, condition54Max: null,
        phase2: phase.status || null, sparkStep: null, generatedAt: null,
        energyMeasured: null, energyDeterministic: null, worldSparkGain: null,
        mode: null, sensorStatus: null
      };
    } catch { /* no window global */ }
  }
  updateFreshness();
}

async function poll() {
  try {
    const response = await fetchFresh(RECEIPT_URL);
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    if (data.schema !== "onyxx-her54-receipt/v1") throw new Error("Unexpected receipt schema");
    lastReceipt = data;
    render(data);
  } catch {
    el("fresh-dot").className = "dot offline";
    setText("fresh-label", "OFFLINE - last known receipt");
    setText("offline-note", "OFFLINE - last known receipt. Network or receipt validation failed. No simulated motion or fabricated values are shown.");
    if (lastReceipt) render(lastReceipt, true);
    else setText("receipt-status", "No receipt available yet.");
  }
}

// Live rho estimate from the onyxx ledger (last line wins), and the pin
// from the live status feed, so the footer never hardcodes a step or a
// cadence. Both fail soft to Unavailable; nothing here is invented.
function lastCycle(text) {
  const lines = String(text || "").split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line) continue;
    try { return JSON.parse(line); } catch { return null; }
  }
  return null;
}

async function pollLedger() {
  try {
    const [ledgerResponse, metaResponse] = await Promise.all([
      fetchFresh(LATEST_URL),
      fetchFresh(META_URL)
    ]);
    if (!ledgerResponse.ok || !metaResponse.ok) throw new Error("live cycle source unavailable");
    const cycle = await ledgerResponse.json();
    const meta = await metaResponse.json();
    if (!cycle || cycle.schema !== "zeref-onyxx-layer-cycle/v1" || cycle.chain_verified !== true || meta.schema !== "zeref-onyxx-live-meta/v1") throw new Error("unexpected or unverified live cycle");
    if (meta.tick !== cycle.tick || meta.chain_seq !== cycle.chain_seq || meta.chain_head !== cycle.chain_head) {
      throw new Error("live metadata does not match the append-only cycle ledger");
    }
    const her54 = cycle.her54 || {};
    const worldSpark = cycle.world_spark || {};
    const info = worldSpark.info || {};
    const output = her54.output_condition54;
    const updatedAt = Date.parse(meta.generated_at_utc || "");
    const finite = value => typeof value === "number" && Number.isFinite(value);
    if (!Number.isFinite(updatedAt) || !Number.isInteger(info.steps)
        || !finite(info.p) || !finite(her54.energy_measured)
        || !finite(her54.entropy54) || !finite(her54.polarity_entropy8)
        || !Array.isArray(output) || output.length !== 54
        || output.some(value => !finite(value))) {
      throw new Error("live cycle metrics failed numeric validation");
    }
    const conditionMax = Math.max(...output.map(value => Math.abs(value)));
    if (meta.world_spark.steps !== info.steps
        || !finite(meta.world_spark.gain_p)
        || !finite(meta.her54.energy_measured)
        || !finite(meta.her54.entropy54)
        || !finite(meta.her54.polarity_entropy8)
        || !finite(meta.her54.condition54_max_abs)
        || Math.abs(conditionMax - meta.her54.condition54_max_abs) > 1e-9
        || Math.abs(info.p - meta.world_spark.gain_p) > 1e-9
        || Math.abs(her54.energy_measured - meta.her54.energy_measured) > 1e-9
        || Math.abs(her54.entropy54 - meta.her54.entropy54) > 1e-9
        || Math.abs(her54.polarity_entropy8 - meta.her54.polarity_entropy8) > 1e-9) {
      throw new Error("live metadata metrics do not match the cycle");
    }

    lastLiveMeta = meta;
    setText("energy", fmt(her54.energy_measured));
    setText("energy-detail", "Cycle " + fmtInt(cycle.tick) + " · deterministic " + fmt(her54.energy_deterministic) + " · classical simulation");
    setText("breathing", "Not emitted");
    setText("breathing-detail", "The current cycle does not emit a 1,000-sample breathing mean.");
    setText("h54", fmt(her54.entropy54));
    setText("h8", fmt(her54.polarity_entropy8));
    setText("condition", fmt(conditionMax));
    setText("gates", lastReceipt && lastReceipt.phase2 && lastReceipt.phase2.status === "PASS" ? "6 / 6 PASS" : "Not verified");
    setText("rho", fmt(info.p, 6));
    setText("rho-detail", "World Spark gain p · theoretical rho(P) = 1 boundary · GitHub Actions simulation");
    setText("live-cycle", "tick " + fmtInt(cycle.tick) + " · " + String(cycle.mode || "unknown"));
    setText("live-chain", "seq " + fmtInt(cycle.chain_seq) + " · " + String(cycle.chain_head || "").slice(0, 12));
    setText("live-updated", meta.generated_at_utc);
    if (meta.workflow_run_url) {
      const link = document.createElement("a");
      link.href = meta.workflow_run_url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = meta.workflow_run_id || "Open workflow run";
      el("live-run").replaceChildren(link);
    } else {
      setText("live-run", "Unavailable");
    }

    sparkLast = {step: info.steps, at: updatedAt, gain: Number(info.p)};
    const sensorSimulation = meta.sensor_simulation || {};
    const allowedSensorChannels = ["light_flux", "acoustic_energy", "flow_rate", "thermal_gradient", "magnetic_drift"];
    const simulatedChannels = Array.isArray(sensorSimulation.channels)
      ? sensorSimulation.channels.filter(name => allowedSensorChannels.includes(name)) : [];
    sparkFeedText = "GitHub Actions 54D recurrence · classical simulation · external Spark "
      + String(meta.external_spark_status || "unavailable")
      + " · sensorium " + String(meta.sensor_status || "off")
      + (simulatedChannels.length ? " · heartbeat channels " + simulatedChannels.join(", ") : "");
    sparkRender();

    try {
      window.__zerefLiveReceipt = {
        energyDelta: null,
        energyLimit: lastReceipt && lastReceipt.measurement ? lastReceipt.measurement.energy_gate_limit : null,
        breathing: null,
        h54: Number(her54.entropy54),
        h8: Number(her54.polarity_entropy8),
        condition54Max: conditionMax,
        phase2: lastReceipt && lastReceipt.phase2 ? lastReceipt.phase2.status : null,
        sparkStep: info.steps,
        generatedAt: meta.generated_at_utc,
        fresh: (Date.now() - updatedAt) >= 0 && (Date.now() - updatedAt) < FRESH_MS,
        energyMeasured: Number(her54.energy_measured),
        energyDeterministic: finite(her54.energy_deterministic) ? her54.energy_deterministic : null,
        worldSparkGain: info.p,
        worldSparkActivity: finite(info.activity) ? info.activity : null,
        worldSparkMaxAbs: finite(info.spark_max_abs) ? info.spark_max_abs : null,
        mode: cycle.mode || null,
        sensorStatus: meta.sensor_status || "off",
        sensorSimulationMode: sensorSimulation.mode || null,
        simulatedSensorChannels: simulatedChannels,
        sensorDeviceMeasurements: sensorSimulation.device_measurements === true,
        externalSparkStatus: meta.external_spark_status || "unavailable"
      };
    } catch { /* no window global */ }
    updateFreshness();
  } catch {
    updateFreshness();
    if (!lastLiveMeta) {
      setText("energy", "Unavailable");
      setText("h54", "Unavailable");
      setText("h8", "Unavailable");
      setText("condition", "Unavailable");
      setText("rho", "Unavailable");
      setText("live-cycle", "Unavailable");
      setText("live-chain", "Unavailable");
      setText("live-updated", "Unavailable");
      setText("live-run", "Unavailable");
    }
  }
}

async function pollPin() {
  try {
    const response = await fetchFresh(LIVE_URL);
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    const pin = data && data.brain && data.brain.pin_step;
    if (Number.isInteger(pin)) {
      setText("pin-line", "Pin " + pin.toLocaleString("en-US") + " (approved public pin) · separate live status feed · Onyxx cycle refreshes every 5 minutes.");
    }
    // Her live card, for the guest-voice prompt (onyxx-models.mjs): diary
    // tick, mood, stage, place, pin. Same file as the pin line above.
    // Null until a real card lands, never a number we do not have.
    try {
      const diary = data && data.diary;
      const brain = data && data.brain;
      const snapshotAt = Date.parse((data && data.fetched_at) || "");
      const snapshotElapsed = Number.isFinite(snapshotAt) ? Math.max(0, (Date.now() - snapshotAt) / 1000) : null;
      const batchAge = data && data.heartbeat && typeof data.heartbeat.batch_age_seconds === "number" && snapshotElapsed !== null
        ? data.heartbeat.batch_age_seconds + snapshotElapsed : null;
      window.__zerefLiveCard = {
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
    } catch { /* no window global */ }
  } catch { /* footer keeps its honest fallback text */ }
}

poll();
pollLedger();
pollPin();
// Pollers pause while hidden: no background fetches, no reload.
setInterval(() => { if (!document.hidden) poll(); }, POLL_MS);
setInterval(() => { if (!document.hidden) pollLedger(); }, 60 * 1000);
setInterval(() => { if (!document.hidden) pollPin(); }, 60 * 1000);
setInterval(() => { if (!document.hidden) sparkRender(); }, 1000);
