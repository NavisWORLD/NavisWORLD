const RECEIPT_URL = "https://raw.githubusercontent.com/NavisWORLD/NavisWORLD/main/docs/live/zeref_pin_weights.json";
const LEDGER_URL = "https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-onyxx-layer/zeref/onyxx-cycles.jsonl";
const LIVE_URL = "https://raw.githubusercontent.com/NavisWORLD/NavisWORLD/main/zeref/live.json";
const META_URL = "https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-onyxx-layer/zeref/onyxx-meta.json";
const POLL_MS = 30000;
const FRESH_MS = 10 * 60 * 1000;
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

function render(data, networkFailure = false) {
  const m = data.measurement || {};
  const phase = data.phase2 || {};
  drawBars(m.polarity_snapshot_8);
  setText("energy", fmt(m.energy_delta));
  setText("energy-detail", "Last mean " + fmt(m.energy_last_500_mean) + " | limit " + fmt(m.energy_gate_limit, 2));
  setText("breathing", fmt(m.breathing_last_1000_mean));
  setText("h54", fmt(m.H54_final));
  setText("h8", fmt(m.H8_final));
  setText("condition", fmt(m.condition54_max_abs));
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
  setText("receipt-status", data.title || "HER54 receipt loaded");
  sparkFromReceipt(data);
  sparkFeedFromReceipt(data);
  // Her live receipt math, for the guest-voice prompt (onyxx-models.mjs).
  // Same receipt as the card above, no second fetch. Null until a real
  // receipt lands, never a number we do not have.
  try {
    window.__zerefLiveReceipt = {
      energyDelta: (typeof m.energy_delta === 'number' && isFinite(m.energy_delta)) ? m.energy_delta : null,
      energyLimit: (typeof m.energy_gate_limit === 'number' && isFinite(m.energy_gate_limit)) ? m.energy_gate_limit : null,
      breathing: (typeof m.breathing_last_1000_mean === 'number' && isFinite(m.breathing_last_1000_mean)) ? m.breathing_last_1000_mean : null,
      h54: (typeof m.H54_final === 'number' && isFinite(m.H54_final)) ? m.H54_final : null,
      h8: (typeof m.H8_final === 'number' && isFinite(m.H8_final)) ? m.H8_final : null,
      condition54Max: (typeof m.condition54_max_abs === 'number' && isFinite(m.condition54_max_abs)) ? m.condition54_max_abs : null,
      phase2: phase.status || null,
      sparkStep: Number.isInteger(data.spark_live_step) ? data.spark_live_step : null,
      generatedAt: data.generated_at_utc || null
    };
  } catch { /* no window global */ }

  const age = Date.now() - Date.parse(data.generated_at_utc || "");
  const fresh = !networkFailure && Number.isFinite(age) && age >= 0 && age < FRESH_MS;
  el("fresh-dot").className = "dot " + (fresh ? "fresh" : "offline");
  setText("fresh-label", fresh ? "RECEIPT FRESH · " + Math.floor(age / 1000) + "s old" : "OFFLINE - last known receipt");
  setText("offline-note", fresh ? "Receipt timestamp is within the 10 minute freshness window. Values are static measurements, not animated." : "OFFLINE - last known receipt. Timestamp is outside the freshness window. No simulated motion or fabricated values are shown.");
}

async function poll() {
  try {
    const response = await fetch(RECEIPT_URL, {cache: "no-store"});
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
    const response = await fetch(LEDGER_URL, {cache: "no-store"});
    if (!response.ok) throw new Error("HTTP " + response.status);
    const cycle = lastCycle(await response.text());
    const rho = cycle && cycle.appetite && cycle.appetite.spark_live && cycle.appetite.spark_live.rho_estimate;
    setText("rho", Number.isFinite(Number(rho)) ? Number(rho).toFixed(10) : "Unavailable");
    setText("rho-detail", Number.isFinite(Number(rho))
      ? "Live, from the onyxx ledger · tick " + (cycle.tick != null ? cycle.tick : "?") + " · rho(P) = 1 is the boundary"
      : "Live, from the onyxx ledger · rho(P) = 1 is the boundary");
  } catch {
    setText("rho", "Unavailable");
  }
}

async function pollPin() {
  try {
    const response = await fetch(LIVE_URL, {cache: "no-store"});
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    const pin = data && data.brain && data.brain.pin_step;
    if (Number.isInteger(pin)) {
      setText("pin-line", "Pin " + pin.toLocaleString("en-US") + " (approved public pin) · receipt publisher refreshes every 5 minutes · this receipt shows its own age above.");
    }
    // Her live card, for the guest-voice prompt (onyxx-models.mjs): diary
    // tick, mood, stage, place, pin. Same file as the pin line above.
    // Null until a real card lands, never a number we do not have.
    try {
      const diary = data && data.diary;
      const brain = data && data.brain;
      window.__zerefLiveCard = {
        diaryTick: diary && Number.isInteger(diary.tick) ? diary.tick : null,
        mood: diary && typeof diary.mood === 'string' ? diary.mood : null,
        stage: diary && typeof diary.stage_name === 'string' ? diary.stage_name : null,
        place: diary && typeof diary.place === 'string' ? diary.place : null,
        pinStep: brain && Number.isInteger(brain.pin_step) ? brain.pin_step : null,
        pinSha: brain && typeof brain.pin_sha_prefix === 'string' ? brain.pin_sha_prefix : null
      };
    } catch { /* no window global */ }
  } catch { /* footer keeps its honest fallback text */ }
}

poll();
pollLedger();
pollPin();
setInterval(poll, POLL_MS);
setInterval(pollLedger, 60 * 1000);
setInterval(pollPin, 60 * 1000);
setInterval(sparkRender, 1000);
