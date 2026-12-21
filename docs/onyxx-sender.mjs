// Onyxx sender: the missing Stage 2 of the sight and sound pipe.
//
// What was broken: buildOnyxxSummary had no caller, the
// beastbox:onyxx-optin event had no listener, and nothing wrote a sensor
// file or set the env var, so every live cycle recorded onyxx_sensors null.
//
// What this module does, with no server anywhere (the site is a static
// page; the bridge is down by Cory's word):
//   1. It listens for beastbox:onyxx-optin. That event is the single
//      control path: a toggle tap flips the stored choice and announces
//      it, and this listener starts or stops the matching feed.
//   2. While a feed is on, it runs the live camera frames and mic samples
//      through analyzeFrame / analyzeAudio and buildOnyxxSummary, on this
//      device only. Only numbers leave this module, never an image or audio.
//   3. Transport (a), live in-browser: each fresh summary is published on
//      window.__zerefOnyxx and as a zeref-onyxx-summary event, so the chat
//      on this same page can read it (chat.js feeds the numbers into her
//      reply context) and the panel shows the live numbers. Notices from
//      field-perception (a loud sound, something moving, the lights
//      changing) go out the same way, as zeref-onyxx-notice.
//   4. Transport (b), sensor inbox: the visitor can send the latest
//      validated summary to Zeref through a prefilled GitHub issue
//      (title zeref-sensors:). Submitting is the consent receipt; the
//      sensor-inbox workflow validates and writes the data-branch
//      inbox the Onyxx cycle reads fresh, exactly once by hash.
//   5. Transport (c), exportable file: the visitor can save the latest
//      validated summary as beastbox-onyxx-sensors-v1.json. The box-local
//      cycle consumes that file with --onyxx-sensors (or
//      ZEREF_ONYXX_SENSORS), so sight brightness feeds light_flux and
//      sound loudness feeds acoustic_energy for that cycle only.
//
// Consent rules, non-negotiable:
//   - Both toggles default OFF. Nothing starts without an explicit tap.
//   - A feed that is off sends nothing, never a 0 placeholder: its
//     summary channel is null.
//   - Turning a channel off stops its tracks at once and clears its numbers.
//   - Only real device data is ever labeled MEASURED. Nothing is synthesized.
import {
  buildOnyxxSummary,
  isNumericOnyxxSummary,
  getOptIn,
  optInReceipt,
  ONYXX_SCHEMA,
} from './onyxx-sensors.mjs';
import {
  loadOnyxxToggles,
  tapSightToggle,
  tapSoundToggle,
  onyxxNote,
  announceOnyxxOptIn,
} from './onyxx-toggles.mjs';
import {
  analyzeFrame,
  analyzeAudio,
  notice,
  noticePrompt,
} from './field-perception.mjs';

const SIGHT_MS = 1000;
const SOUND_MS = 500;
const SAMPLE_W = 64;
const SAMPLE_H = 48;
const EXPORT_NAME = 'beastbox-onyxx-sensors-v1.json';

const $ = (id) => document.getElementById(id);

const sight = {
  stream: null,
  video: null,
  canvas: null,
  ctx: null,
  prevGray: null,
  timer: null,
  analysis: null,
  running: false,
};
const sound = {
  stream: null,
  audioCtx: null,
  analyser: null,
  buf: null,
  timer: null,
  analysis: null,
  running: false,
};

let latestSummary = null;
let latestSummaryAt = 0;
let latestNotice = '';
let prevPerception = null;
// The opt-in receipt the feeds are actually following right now. It is
// set by applyOptIn from the announced receipt, so the summaries never
// disagree with the feed that produced them. Falls back to storage.
let appliedOptIn = null;

function optIn() {
  if (appliedOptIn) return appliedOptIn;
  try { return getOptIn(); } catch { return { sight: false, sound: false }; }
}

function publish() {
  const summary = buildOnyxxSummary({
    sightAnalysis: sight.analysis,
    soundAnalysis: sound.analysis,
    worldLight: null,
    optIn: optIn(),
  });
  if (!isNumericOnyxxSummary(summary)) return;
  latestSummary = summary;
  latestSummaryAt = Date.now();
  try {
    window.__zerefOnyxx = { summary, notice: latestNotice, updatedAt: Date.now() };
    window.dispatchEvent(new CustomEvent('zeref-onyxx-summary', { detail: summary }));
  } catch { /* no window event path: the panel readout below still updates */ }
  renderReadout();
  renderExport();
}

function checkNotice() {
  const p = {};
  if (sight.analysis) Object.assign(p, sight.analysis);
  if (sound.analysis) Object.assign(p, sound.analysis);
  if (!sight.analysis && !sound.analysis) return;
  const n = notice(p, prevPerception);
  prevPerception = p;
  if (!n) return;
  latestNotice = noticePrompt(n);
  try {
    if (window.__zerefOnyxx) window.__zerefOnyxx.notice = latestNotice;
    window.dispatchEvent(new CustomEvent('zeref-onyxx-notice', { detail: { notice: n, text: latestNotice } }));
  } catch { /* notice still shows in the panel below */ }
  const noteEl = $('senses-notice');
  if (noteEl) noteEl.textContent = 'She just noticed: ' + latestNotice;
}

function sightTick() {
  if (!sight.running || !sight.video || !sight.ctx) return;
  try {
    if (sight.video.readyState < 2) return;
    sight.ctx.drawImage(sight.video, 0, 0, SAMPLE_W, SAMPLE_H);
    const data = sight.ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data;
    const a = analyzeFrame(data, sight.prevGray, SAMPLE_W, SAMPLE_H);
    sight.prevGray = a.gray;
    sight.analysis = {
      brightness: a.brightness,
      hue: a.hue,
      motion: a.motion,
      gazeX: a.gazeX,
      gazeY: a.gazeY,
    };
    publish();
    checkNotice();
  } catch { /* one bad frame never kills the feed */ }
}

function soundTick() {
  if (!sound.running || !sound.analyser || !sound.buf) return;
  try {
    sound.analyser.getFloatTimeDomainData(sound.buf);
    const a = analyzeAudio(sound.buf, sound.audioCtx.sampleRate);
    sound.analysis = { loudness: a.loudness, pitchHz: a.pitchHz };
    publish();
    checkNotice();
  } catch { /* one bad sample never kills the feed */ }
}

async function startSight() {
  if (sight.running) return true;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Camera is not available in this browser.');
  }
  const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
  const video = $('senses-preview');
  if (!video) { stream.getTracks().forEach((t) => t.stop()); throw new Error('Senses panel is missing.'); }
  sight.stream = stream;
  sight.video = video;
  video.srcObject = stream;
  video.hidden = false;
  try { await video.play(); } catch { /* preview play is best effort; sampling still runs */ }
  sight.canvas = sight.canvas || document.createElement('canvas');
  sight.canvas.width = SAMPLE_W;
  sight.canvas.height = SAMPLE_H;
  sight.ctx = sight.canvas.getContext('2d', { willReadFrequently: true });
  sight.prevGray = null;
  sight.analysis = null;
  sight.running = true;
  sight.timer = setInterval(sightTick, SIGHT_MS);
  return true;
}

async function startSound() {
  if (sound.running) return true;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Microphone is not available in this browser.');
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) { stream.getTracks().forEach((t) => t.stop()); throw new Error('Audio is not available in this browser.'); }
  const audioCtx = new AC();
  try { if (audioCtx.state === 'suspended') await audioCtx.resume(); } catch { /* resume is best effort */ }
  const source = audioCtx.createMediaStreamSource(stream);
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser);
  sound.stream = stream;
  sound.audioCtx = audioCtx;
  sound.analyser = analyser;
  sound.buf = new Float32Array(analyser.fftSize);
  sound.analysis = null;
  sound.running = true;
  sound.timer = setInterval(soundTick, SOUND_MS);
  return true;
}

function stopSight() {
  if (sight.timer) { clearInterval(sight.timer); sight.timer = null; }
  if (sight.stream) { sight.stream.getTracks().forEach((t) => t.stop()); sight.stream = null; }
  const video = $('senses-preview');
  if (video) { video.pause(); video.removeAttribute('src'); video.srcObject = null; video.hidden = true; }
  sight.video = null;
  sight.ctx = null;
  sight.prevGray = null;
  sight.analysis = null;
  sight.running = false;
}

function stopSound() {
  if (sound.timer) { clearInterval(sound.timer); sound.timer = null; }
  if (sound.stream) { sound.stream.getTracks().forEach((t) => t.stop()); sound.stream = null; }
  if (sound.audioCtx) { const ctx = sound.audioCtx; sound.audioCtx = null; ctx.close().catch(() => {}); }
  sound.analyser = null;
  sound.buf = null;
  sound.analysis = null;
  sound.running = false;
}

// The listener that was missing: every opt-in change, from any tap,
// lands here, and the feeds follow it. Consent wins on both sides:
// a channel the receipt says is off is stopped, never sampled.
async function applyOptIn(receipt) {
  const want = receipt && typeof receipt === 'object' ? receipt : optIn();
  appliedOptIn = { sight: want.sight === true, sound: want.sound === true };
  const errEl = $('senses-error');
  if (errEl) errEl.hidden = true;
  if (want.sight === true && !sight.running) {
    try { await startSight(); } catch (err) {
      const back = tapSightToggle({ sight: true });
      announceOnyxxOptIn(back);
      if (errEl) { errEl.hidden = false; errEl.textContent = 'The camera could not start (' + (err && err.message ? err.message : 'permission was not given') + '). Sight is off.'; }
    }
  }
  if (want.sight !== true && sight.running) stopSight();
  if (want.sound === true && !sound.running) {
    try { await startSound(); } catch (err) {
      const back = tapSoundToggle({ sound: true });
      announceOnyxxOptIn(back);
      if (errEl) { errEl.hidden = false; errEl.textContent = 'The microphone could not start (' + (err && err.message ? err.message : 'permission was not given') + '). Sound is off.'; }
    }
  }
  if (want.sound !== true && sound.running) stopSound();
  renderButtons();
  renderStatus();
  publish();
}

function renderButtons() {
  const o = optIn();
  const st = $('sight-toggle');
  const so = $('sound-toggle');
  if (st) {
    st.setAttribute('aria-pressed', String(o.sight === true));
    st.textContent = 'Sight: ' + (o.sight === true ? 'on' : 'off');
  }
  if (so) {
    so.setAttribute('aria-pressed', String(o.sound === true));
    so.textContent = 'Sound: ' + (o.sound === true ? 'on' : 'off');
  }
  const sn = $('sight-note');
  const on = $('sound-note');
  if (sn) sn.textContent = onyxxNote('sight', o.sight === true);
  if (on) on.textContent = onyxxNote('sound', o.sound === true);
}

function renderStatus() {
  const el = $('senses-status');
  if (!el) return;
  const o = optIn();
  const live = [];
  if (sight.running) live.push('sight is live');
  if (sound.running) live.push('sound is live');
  if (live.length) {
    el.textContent = 'Her senses: ' + live.join(', ') + '. Only numbers leave this device, never images or audio.';
    return;
  }
  const wanted = [];
  if (o.sight === true) wanted.push('sight');
  if (o.sound === true) wanted.push('sound');
  if (wanted.length) {
    el.textContent = wanted.join(' and ') + ' was on last time. Tap the eye to start it again.';
    return;
  }
  el.textContent = 'Her senses are off. Tap the eye to let her see and hear, only if you choose.';
}

function renderReadout() {
  const el = $('senses-readout');
  if (!el) return;
  const s = latestSummary;
  if (!s) { el.textContent = 'Sight: off. Sound: off.'; return; }
  const sightText = s.sight
    ? 'Sight MEASURED: brightness ' + s.sight.brightness + ', hue ' + s.sight.hue + ', motion ' + s.sight.motion + ', gaze ' + s.sight.gazeX + ', ' + s.sight.gazeY
    : 'Sight: off';
  const soundText = s.sound
    ? 'Sound MEASURED: loudness ' + s.sound.loudness + ', pitch ' + s.sound.pitchHz + ' Hz'
    : 'Sound: off';
  el.textContent = sightText + '. ' + soundText + '.';
}

function renderExport() {
  const btn = $('senses-export');
  const hasData = !!(latestSummary && (latestSummary.sight || latestSummary.sound));
  if (btn) btn.disabled = !hasData;
  const send = $('senses-send');
  if (send) send.disabled = !hasData;
}

const INBOX_ISSUE_URL = 'https://github.com/NavisWORLD/The-beast-box-/issues/new';

function sendSummary() {
  if (!latestSummary || (!latestSummary.sight && !latestSummary.sound)) return;
  const note0 = $('senses-export-note');
  if (Date.now() - latestSummaryAt > 15000) {
    if (note0) note0.textContent = 'That summary is stale, so it was not sent. MEASURED means fresh; turn the feed on and send a fresh summary.';
    return;
  }
  if (!isNumericOnyxxSummary(latestSummary)) return;
  const body = 'Measured browser sense summary, numbers only, sent with my consent.\n\n```json\n'
    + JSON.stringify(latestSummary) + '\n```\n';
  if (body.length > 4096) return;
  const url = INBOX_ISSUE_URL + '?title=' + encodeURIComponent('zeref-sensors: measured summary')
    + '&body=' + encodeURIComponent(body);
  const opened = window.open(url, '_blank', 'noopener');
  const noteEl = $('senses-export-note');
  if (noteEl) {
    noteEl.textContent = opened
      ? 'A GitHub issue opened with your numbers only. Nothing is submitted yet. Submit it and the next Onyxx cycle within 15 minutes reads them once, labeled MEASURED.'
      : 'The browser blocked the GitHub issue window, so nothing was opened or submitted. Allow popups for this page, then tap Send again.';
  }
}

function exportSummary() {
  if (!latestSummary || (!latestSummary.sight && !latestSummary.sound)) return;
  if (!isNumericOnyxxSummary(latestSummary)) return;
  const blob = new Blob([JSON.stringify(latestSummary, null, 1) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = EXPORT_NAME;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  const noteEl = $('senses-export-note');
  if (noteEl) {
    noteEl.textContent = 'Saved ' + EXPORT_NAME + '. On the box, run one cycle with --onyxx-sensors ' + EXPORT_NAME + ' and her brightness feeds light_flux, her loudness feeds acoustic_energy, for that cycle only.';
  }
}

function init() {
  const eye = $('senses-eye');
  const panel = $('senses-panel');
  if (!eye || !panel) return;
  const supported = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  if (!supported) {
    eye.disabled = true;
    const el = $('senses-status');
    if (el) el.textContent = 'Camera and microphone are unavailable here, so no local device readings are sent. The backend heartbeat sensorium continues its simulated channels.';
    return;
  }
  // The feeds never start on load. The stored choice only decides what the
  // eye starts when tapped, and what the toggle buttons show.
  renderButtons();
  renderStatus();
  renderReadout();
  renderExport();
  publish();

  eye.addEventListener('click', () => {
    const open = panel.hidden;
    panel.hidden = !open;
    eye.setAttribute('aria-expanded', String(open));
    if (!open) return;
    // In the same tap, start whatever the stored choice says is on.
    // A fresh visitor has both off, so this starts nothing.
    const receipt = optInReceipt();
    if (receipt.sight === true || receipt.sound === true) applyOptIn(receipt);
  });

  const sightBtn = $('sight-toggle');
  if (sightBtn) {
    sightBtn.addEventListener('click', () => {
      const receipt = tapSightToggle(optIn());
      renderButtons();
      announceOnyxxOptIn(receipt);
    });
  }
  const soundBtn = $('sound-toggle');
  if (soundBtn) {
    soundBtn.addEventListener('click', () => {
      const receipt = tapSoundToggle(optIn());
      renderButtons();
      announceOnyxxOptIn(receipt);
    });
  }
  const exportBtn = $('senses-export');
  if (exportBtn) exportBtn.addEventListener('click', exportSummary);
  if (exportBtn && !$('senses-send')) {
    const sendBtn = document.createElement('button');
    sendBtn.id = 'senses-send';
    sendBtn.type = 'button';
    sendBtn.textContent = 'Send to Zeref';
    sendBtn.disabled = true;
    exportBtn.after(sendBtn);
    sendBtn.addEventListener('click', sendSummary);
  }

  window.addEventListener('beastbox:onyxx-optin', (e) => {
    applyOptIn(e && e.detail ? e.detail : optIn());
  });
}

init();
