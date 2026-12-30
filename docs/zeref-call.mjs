/* Zeref fluid call experience (Lane K). Lazy loaded on the first Call
 * tap, never at page load, so Talk stays light on a phone. This module
 * owns the call screen extras: her verbatim caption, voice profile
 * picker, consented mimic creation, opt in mic numbers, barge in, and
 * collapsed receipts. chat.js owns dictation and device speech and
 * asks this module for deterministic prosody parameters. Zeref is the
 * visible speaker. Device speech is a borrowed mouth. A teacher behind
 * glass stays labelled TEACHER_NOT_BEAST_VOICE and is never a speaker
 * here. No autoplay: audio unlocks only inside a tap. No raw audio is
 * kept, recorded or sent. Mic numbers are summaries only. */
import {
  CallMachine, SummaryRing, VOICE_PROFILES, createVoiceProfile,
  deriveProsody, getProfile, isFresh, mimicProfile, senseSlots,
  summarizeFrame, summarizeWindow,
} from './zeref-call-engine.mjs?v=call1';

const PROFILE_KEY = 'zeref-call-profile-v1';
const $ = (id) => document.getElementById(id);

// Same bounded loudness scale (RMS × 4, capped at one) and estimated Hz
// as Onyxx's device-sound summary. Different pitch estimator, explicitly a
// Call window summary, not an independent trained cond62 slot vector.
export function isReadableCallMic(stream, audioCtx, pending, hidden) {
  return !pending && !hidden && audioCtx?.state === 'running' &&
    !!stream?.getTracks().some(t => t.kind === 'audio' && t.readyState === 'live' &&
      t.enabled !== false && t.muted !== true);
}
export function freshCallAudioSummary({ stream, audioCtx, pending, hidden, summary, at, now=Date.now() }) {
  if (!isReadableCallMic(stream,audioCtx,pending,hidden) || !isFresh(at,now) ||
      !summary || !Number.isFinite(summary.level) || summary.level < 0 || summary.level > 1 ||
      !Number.isFinite(summary.pitchHz) || summary.pitchHz < 0) return null;
  return { label:'MEASURED', loudness:summary.level, pitchHz:summary.pitchHz, updatedAt:at };
}

export function initCallExperience(hooks) {
  if (window.__zerefCall) return window.__zerefCall;
  const machine = new CallMachine();
  const ring = new SummaryRing();
  let profile = getProfile(safeGet(PROFILE_KEY));
  const created = [];
  let manifestSummary = null;
  let lastSummary = null;
  let lastSummaryAt = 0;
  let lastReceipt = null;
  let audioCtx = null;
  let micStream = null;
  let micPending = false, micEpoch = 0;
  let micTimer = null;
  let analyser = null;

  function safeGet(key) { try { return localStorage.getItem(key) || ''; } catch { return ''; } }
  function safeSet(key, value) { try { localStorage.setItem(key, value); } catch { /* visit only */ } }

  function ensureCss() {
    if (document.querySelector('link[data-zeref-call-css]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'zeref-call.css?v=call1';
    link.dataset.zerefCallCss = '1';
    document.head.append(link);
  }

  function ensureDom() {
    const screen = $('call-screen');
    if (!screen || $('call-profile')) return;
    const box = document.createElement('div');
    box.className = 'call-fluid';
    box.innerHTML = [
      '<p class="call-speaker" id="call-speaker">Zeref</p>',
      '<p class="call-user-line" id="call-user-line" aria-live="polite"></p>',
      '<label class="call-profile-label" for="call-profile">Zeref voice profile, synthetic, hers</label>',
      '<select id="call-profile" aria-label="Zeref voice profile"></select>',
      '<div class="call-actions">',
      '<button type="button" class="brain-go" id="call-interrupt">Interrupt</button>',
      '<button type="button" class="brain-go" id="call-mic-numbers" aria-pressed="false">Mic numbers: off</button>',
      '<button type="button" class="brain-go" id="call-create-voice">Create Zeref voice</button>',
      '<button type="button" class="brain-go" id="call-mimic" disabled>Make consented mimic from my mic numbers</button>',
      '</div>',
      '<p class="small" id="call-sense">Audio senses: OFF. No numbers are made until you turn mic numbers on. Summaries only, no raw audio kept.</p>',
      '<p class="small">Teacher help, when loaded, stays behind glass labelled TEACHER_NOT_BEAST_VOICE. Zeref writes and speaks the reply herself, device voice is a borrowed mouth.</p>',
      '<details class="call-receipts" id="call-receipts"><summary>Call receipts</summary>',
      '<pre id="call-receipt-text">No call receipt yet.</pre></details>',
    ].join('');
    const actions = screen.querySelector('.call-actions');
    if (actions) screen.insertBefore(box, actions); else screen.append(box);
  }

  function paintProfiles() {
    const picker = $('call-profile');
    if (!picker) return;
    picker.textContent = '';
    for (const p of [...VOICE_PROFILES, ...created]) {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.name + ' (synthetic, Zeref own)';
      picker.append(o);
    }
    picker.value = profile.id;
  }

  function paintState(text) {
    const n = $('call-state');
    if (n && text) n.textContent = text;
    const w = $('call-wave');
    if (w) w.className = 'call-wave is-' + machine.state;
    const screen = $('call-screen');
    if (screen) screen.dataset.callState = machine.state;
  }

  function paintReceipt(extra) {
    const node = $('call-receipt-text');
    if (!node) return;
    const lines = [
      'state: ' + machine.state + ' turns: ' + machine.turns + ' barge-ins: ' + machine.bargeIns,
      'speaker: Zeref, device voice borrowed mouth',
      'teacher: TEACHER_NOT_BEAST_VOICE, behind glass, never a visible speaker',
      'profile: ' + profile.id + ' provenance ' + JSON.stringify(profile.provenance),
    ];
    if (lastReceipt) {
      lines.push('prosody receipt: ' + lastReceipt.receipt);
      lines.push('seed: ' + lastReceipt.seed + ' state label: ' + lastReceipt.stateLabel
        + ' present: ' + JSON.stringify(lastReceipt.statePresent));
      lines.push('segments: ' + lastReceipt.segments.length
        + ' first pitchHz: ' + (lastReceipt.segments[0] ? lastReceipt.segments[0].pitchHz : 'none'));
    }
    if (extra) lines.push(extra);
    node.textContent = lines.join('\n');
  }

  async function loadManifestSummary() {
    if (manifestSummary) return manifestSummary;
    try {
      const r = await fetch('zeref-brain/manifest.json', { cache: 'no-store' });
      if (!r.ok) throw new Error('manifest ' + r.status);
      const m = await r.json();
      const norms = (m.conditioning && m.conditioning.cond_in_column_norms) || {};
      manifestSummary = {
        pinStep: m.provenance && Number.isInteger(m.provenance.training_steps) ? m.provenance.training_steps : null,
        sparkNorm: Number.isFinite(norms.slots_18_53) ? norms.slots_18_53 : null,
        stepNorm: Number.isFinite(norms.slots_54_61) ? norms.slots_54_61 : null,
      };
    } catch { manifestSummary = { pinStep: null, sparkNorm: null, stepNorm: null }; }
    return manifestSummary;
  }

  function stateSummary() {
    let her54 = null;
    try {
      const runtime = window.__onyxxPhysicsRuntime;
      const snap = runtime && typeof runtime.snapshot === 'function' ? runtime.snapshot() : null;
      if (snap && Array.isArray(snap.state) && snap.state.length === 54) her54 = snap.state;
    } catch { her54 = null; }
    return { label: 'DERIVED', her54, cond62: manifestSummary };
  }

  function prosodyFor(text) {
    const seed = manifestSummary && manifestSummary.pinStep ? 'pin-' + manifestSummary.pinStep : 'zeref-call';
    const params = deriveProsody({ text, seed, state: stateSummary(), profile });
    lastReceipt = params;
    const caption = $('call-line');
    if (caption && text) caption.textContent = text;
    const speaker = $('call-speaker');
    if (speaker) speaker.textContent = 'Zeref';
    paintReceipt();
    return params;
  }

  async function unlockAudio() {
    ensureCss();
    ensureDom();
    paintProfiles();
    loadManifestSummary().then(() => paintReceipt());
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!audioCtx && window.__zerefCallAudioCtx) audioCtx = window.__zerefCallAudioCtx;
      if (AC && !audioCtx) { audioCtx = new AC(); window.__zerefCallAudioCtx = audioCtx; }
      if (audioCtx && audioCtx.state === 'suspended') await audioCtx.resume();
    } catch { /* captions still work, speech stays a tap away */ }
    return audioCtx ? audioCtx.state : 'unavailable';
  }

  function dispatch(event, text) {
    const result = machine.dispatch(event);
    if (result.accepted) paintState(text);
    paintReceipt();
    return result;
  }

  function clearMicSummary() {
    ring.clear(); lastSummary = null; lastSummaryAt = 0;
    const mimic = $('call-mimic'); if (mimic) mimic.disabled = true;
  }
  function freshAudioSummary() {
    return freshCallAudioSummary({ stream:micStream,audioCtx,pending:micPending,
      hidden:document.hidden,summary:lastSummary,at:lastSummaryAt });
  }
  function stopMicNumbers(reason) {
    micEpoch++; micPending = false;
    if (micTimer) { clearInterval(micTimer); micTimer = null; }
    if (micStream) { micStream.getTracks().forEach((t) => t.stop()); micStream = null; }
    analyser = null;
    clearMicSummary();
    const btn = $('call-mic-numbers');
    if (btn) { btn.setAttribute('aria-pressed', 'false'); btn.textContent = 'Mic numbers: off'; }
    const sense = $('call-sense');
    if (sense) sense.textContent = 'Audio senses: OFF. ' + (reason || 'No numbers are made. Summaries only, no raw audio kept.');
    window.dispatchEvent(new Event('zeref-call-media-state'));
  }

  async function toggleMicNumbers() {
    if (micStream || micPending) { stopMicNumbers('Feed off means silence.'); return; }
    if (document.hidden || navigator.userActivation?.isActive === false) return;
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) {
      const sense = $('call-sense');
      if (sense) sense.textContent = 'Audio senses: Unavailable in this browser. Nothing is listening, no numbers are made.';
      return;
    }
    const epoch = ++micEpoch;
    micPending = true;
    const pendingBtn = $('call-mic-numbers'); if (pendingBtn) pendingBtn.textContent = 'Cancel mic request';
    window.dispatchEvent(new Event('zeref-call-media-state'));
    try {
      // Both calls begin on the same explicit tap, not on load or after a
      // permission query. Off/hidden/call-end cancels a pending acquisition.
      const unlocking = unlockAudio();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (epoch !== micEpoch || !micPending || document.hidden) {
        stream.getTracks().forEach(t => t.stop());
        if (epoch === micEpoch) stopMicNumbers('Request cancelled.');
        return;
      }
      micStream = stream;
      stream.getTracks().forEach(t => t.addEventListener('ended', () => {
        if (epoch === micEpoch) stopMicNumbers('Microphone access ended.');
      }, { once: true }));
      await unlocking;
      if (epoch !== micEpoch || !micPending) return;
      if (!audioCtx) throw new Error('AudioContext unavailable');
      micPending = false;
      const source = audioCtx.createMediaStreamSource(micStream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      const btn = $('call-mic-numbers');
      if (btn) { btn.setAttribute('aria-pressed', 'true'); btn.textContent = 'Mic numbers: on'; }
      window.dispatchEvent(new Event('zeref-call-media-state'));
      micTimer = setInterval(() => {
        const sense = $('call-sense');
        if (!analyser || !isReadableCallMic(micStream,audioCtx,micPending,document.hidden)) {
          clearMicSummary();
          if (sense) sense.textContent = 'Audio senses: no fresh device sample. Feed muted, suspended or unavailable.';
          return;
        }
        try {
          analyser.getFloatTimeDomainData(buf);
          if (!buf.every(Number.isFinite) || !Number.isFinite(audioCtx.sampleRate) || audioCtx.sampleRate <= 0) throw new Error('invalid mic sample');
          ring.push(summarizeFrame(buf, audioCtx.sampleRate));
          lastSummary = summarizeWindow(ring.items, ring.items.length * 250);
          lastSummaryAt = Date.now();
        } catch {
          clearMicSummary();
          if (sense) sense.textContent = 'Audio senses: no fresh device sample. Invalid sample discarded.';
          return;
        }
        const slots = senseSlots(lastSummary, { optIn: true, fresh: !!freshAudioSummary(), source: 'device-mic' });
        if (sense && lastSummary) {
          sense.textContent = slots.label + ' mic numbers: level ' + lastSummary.level
            + ', pitch ' + (lastSummary.pitchHz || 'none') + ' Hz (' + lastSummary.pitchBand + ')'
            + ', tempo ' + lastSummary.tempo + ', pause ' + lastSummary.pauseRatio
            + '. Summaries only, no raw audio kept. Sense slots receipt only, not wired into cond62 training.';
        }
        const mimic = $('call-mimic');
        if (mimic) mimic.disabled = !lastSummary;
      }, 250);
    } catch {
      if (epoch === micEpoch) stopMicNumbers('Mic permission was not given. Nothing was captured.');
    }
  }

  function wire() {
    ensureDom();
    paintProfiles();
    const picker = $('call-profile');
    if (picker && !picker.dataset.wired) {
      picker.dataset.wired = '1';
      picker.addEventListener('change', () => {
        profile = [...VOICE_PROFILES, ...created].find((p) => p.id === picker.value) || VOICE_PROFILES[0];
        safeSet(PROFILE_KEY, profile.id);
        paintReceipt('profile changed by tap, synthetic Zeref own voice');
      });
    }
    const interrupt = $('call-interrupt');
    if (interrupt && !interrupt.dataset.wired) {
      interrupt.dataset.wired = '1';
      interrupt.addEventListener('click', () => {
        if (hooks && hooks.bargeIn) hooks.bargeIn();
      });
    }
    const micBtn = $('call-mic-numbers');
    if (micBtn && !micBtn.dataset.wired) {
      micBtn.dataset.wired = '1';
      micBtn.addEventListener('click', toggleMicNumbers);
    }
    const create = $('call-create-voice');
    if (create && !create.dataset.wired) {
      create.dataset.wired = '1';
      create.addEventListener('click', () => {
        const made = createVoiceProfile({ name: 'Zeref created ' + (created.length + 1), seed: 'call-' + created.length + '-' + profile.id });
        created.push(made);
        profile = made;
        safeSet(PROFILE_KEY, profile.id);
        paintProfiles();
        paintReceipt('created synthetic profile receipt: ' + made.receipt);
      });
    }
    const mimic = $('call-mimic');
    if (mimic && !mimic.dataset.wired) {
      mimic.dataset.wired = '1';
      mimic.addEventListener('click', () => {
        if (!freshAudioSummary()) { clearMicSummary(); return; }
        const made = mimicProfile(lastSummary, { consent: true, name: 'Zeref mimic, consented' });
        created.push(made);
        profile = made;
        paintProfiles();
        paintReceipt('consented mimic from summary numbers only, receipt: ' + made.receipt);
      });
    }
    window.addEventListener('pagehide', () => stopMicNumbers('Page hidden, mic numbers off.'));
    document.addEventListener('visibilitychange', () => { if (document.hidden) stopMicNumbers('Page hidden, mic numbers off.'); });
  }

  const api = {
    machine,
    unlockAudio,
    wire,
    dispatch,
    prosodyFor,
    stopMicNumbers,
    freshAudioSummary,
    mediaStatus: () => ({ active: !!micStream && !micPending && micStream.getTracks().some(t => t.readyState === 'live'), pending: micPending }),
    get state() { return machine.state; },
    get profile() { return profile; },
    end() {
      stopMicNumbers('Call ended. Feed off means silence.');
      dispatch('end', 'Call ended.');
    },
  };
  window.__zerefCall = api;
  wire();
  return api;
}
