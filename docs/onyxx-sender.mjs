// Onyxx sender: the missing Stage 2 of the sight and sound pipe.
//
// What was broken: buildOnyxxSummary had no caller, the
// beastbox:onyxx-optin event had no listener, and nothing wrote a sensor
// file or set the env var, so every live cycle recorded onyxx_sensors null.
//
// What this module does, with no server anywhere (the site is a static
// page; the bridge is down by Cory's word):
//   1. A contextual switch tap calls setLocalSense to start or stop just
//      one feed; successful choices are saved and announced. Restored or
//      unsolicited opt-in events may stop capture but never start it.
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
  setSightOptIn,
  setSoundOptIn,
  OPTIN_KEY,
  ONYXX_SCHEMA,
} from './onyxx-sensors.mjs';
import {
  onyxxNote,
  announceOnyxxOptIn,
} from './onyxx-toggles.mjs';
import {
  analyzeFrame,
  analyzeAudio,
  notice,
  noticePrompt,
} from './field-perception.mjs?v=senses2';

import {previewBioChoice} from './zeref-brain/outer-choice.mjs';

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
  pending: false,
  epoch: 0,
  analysisAt: 0,
  lastResult: null,
};
const sound = {
  stream: null,
  audioCtx: null,
  analyser: null,
  buf: null,
  timer: null,
  analysis: null,
  running: false,
  pending: false,
  epoch: 0,
  analysisAt: 0,
  lastResult: null,
};

let bioPreview=null,bioEpoch=0,bioPending=false;
function bioTrack(v){return v?.srcObject?.getVideoTracks?.()[0];}
function bioCamera(){if(document.hidden||window.__zerefPrivateDeletionActive)return null;return [sight.video,document.getElementById('call-preview')].find(v=>{const t=bioTrack(v);return t?.readyState==='live'&&t.enabled&&!t.muted&&v.readyState>=2;})||null;}
function bioNotify(){window.dispatchEvent(new CustomEvent('zeref-bio-preview-state'));}
export function getLocalBioStatus(){
 const b=bioPreview?.status()||{active:false,state:'off',estimate:null,label:'ABSENT',quality:null};
 const last=window.__zerefMicroContinuityReceipt?.last;
 const age=Number.isFinite(last?.atMs)?Date.now()-last.atMs:Infinity;
 const choice=b.active&&b.estimate&&age>=0&&age<=2500?previewBioChoice(last.outerChoice,b.quality,true):null;
 return {...b,pending:bioPending,supported:typeof document.createElement==='function',faceDetection:typeof window.FaceDetector==='function',cameraActive:!!bioCamera(),choice};
}
export async function setLocalBio(on){
 if(!on){bioEpoch++;bioPending=false;bioPreview?.stop();bioPreview=null;bioNotify();return getLocalBioStatus();}
 if(bioPending||bioPreview?.status().active||!bioCamera()||document.hidden||navigator.userActivation?.isActive===false)return getLocalBioStatus();
 const epoch=++bioEpoch;bioPending=true;bioNotify();
 try{
  const {createBioPreview}=await import('./zeref-bio/preview.mjs?v=3');
  if(epoch!==bioEpoch||document.hidden||!bioCamera())return getLocalBioStatus();
  const video=bioCamera(),track=bioTrack(video);
  bioPreview=createBioPreview({mode:typeof window.FaceDetector==='function'?'face':'fingertip',video:()=>video,allowed:()=>bioCamera()===video&&bioTrack(video)===track,visible:()=>!document.hidden,makeDetector:()=>new window.FaceDetector({fastMode:true,maxDetectedFaces:2}),makeCanvas:()=>document.createElement('canvas'),onChange:bioNotify});
  bioPreview.start(true);
 }finally{if(epoch===bioEpoch){bioPending=false;bioNotify();}}
 return getLocalBioStatus();
}
let latestSummary = null;
let latestSummaryAt = 0;
let latestNotice = '';
let latestNoticeAt = 0;
let prevPerception = null;
// The stored choice is a preference, never an OS grant or an active feed.
// On load/reload and after hiding the page all capture is off until a new
// contextual tap. Only channels with an actual live track may be sampled.
const channels = { sight, sound };
const FRESH_MS = 5000;

function live(channel) {
  return channel.running && !!channel.stream &&
    channel.stream.getTracks().some(track => track.readyState === 'live');
}
function usableTrack(channel) {
  return live(channel) && channel.stream.getTracks().some(track =>
    track.readyState === 'live' && track.enabled !== false && track.muted !== true);
}
function freshAnalysis(channel) {
  const age = Date.now() - channel.analysisAt;
  return usableTrack(channel) && channel.analysis && age >= 0 && age <= FRESH_MS
    ? channel.analysis : null;
}
function optIn() {
  return { sight: live(sight), sound: live(sound) };
}
export function getLocalSenseStatus() {
  return Object.fromEntries(Object.entries(channels).map(([key, channel]) => [key, {
    active: live(channel), pending: channel.pending, lastResult: channel.lastResult,
    fresh: !!freshAnalysis(channel), sampleAt: freshAnalysis(channel) ? channel.analysisAt : null, preferred: getOptIn()[key] === true,
    // Local-only picture detail; not part of the external numeric v1 summary.
    picture: key==='sight' && freshAnalysis(channel) ? {saturation:channel.analysis.saturation,motionObserved:channel.analysis.motionObserved===true,at:channel.analysisAt} : null,
  }]));
}
function notify() {
  window.dispatchEvent(new CustomEvent('zeref-senses-state', { detail: getLocalSenseStatus() }));
}
function publish() {
  const sightAnalysis = freshAnalysis(sight);
  const soundAnalysis = freshAnalysis(sound);
  const sampledAt = { sight: sightAnalysis ? sight.analysisAt : null, sound: soundAnalysis ? sound.analysisAt : null };
  const summary = buildOnyxxSummary({
    sightAnalysis,
    soundAnalysis,
    worldLight: null,
    optIn: optIn(),
  });
  if (!isNumericOnyxxSummary(summary)) return;
  latestSummary = summary;
  latestSummaryAt = Date.now();
  try {
    window.__zerefOnyxx = { summary, sampledAt, notice: Date.now() - latestNoticeAt <= FRESH_MS ? latestNotice : '', updatedAt: Date.now() };
    window.dispatchEvent(new CustomEvent('zeref-onyxx-summary', { detail: summary }));
  } catch { /* no window event path: the panel readout below still updates */ }
  renderReadout();
  renderExport();
}

function checkNotice() {
  const p = {};
  const sightNow = freshAnalysis(sight), soundNow = freshAnalysis(sound);
  if (sightNow) Object.assign(p, sightNow);
  if (soundNow) Object.assign(p, soundNow);
  if (!sightNow && !soundNow) return;
  const n = notice(p, prevPerception);
  prevPerception = p;
  if (!n) return;
  latestNotice = noticePrompt(n);
  latestNoticeAt = Date.now();
  try {
    if (window.__zerefOnyxx) window.__zerefOnyxx.notice = latestNotice;
    window.dispatchEvent(new CustomEvent('zeref-onyxx-notice', { detail: { notice: n, text: latestNotice } }));
  } catch { /* notice still shows in the panel below */ }
  const noteEl = $('senses-notice');
  if (noteEl) noteEl.textContent = 'She just noticed: ' + latestNotice;
}

function sightTick() {
  if (!usableTrack(sight) || !sight.video || !sight.ctx) { publish(); return; }
  try {
    if (sight.video.readyState < 2) { publish(); return; }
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
      saturation: a.saturation, motionObserved: a.motionObserved,
    };
    sight.analysisAt = Date.now();
    publish();
    checkNotice();
  } catch { publish(); /* invalid frame is not a new measurement */ }
}

function soundTick() {
  if (!usableTrack(sound) || !sound.analyser || !sound.buf || sound.audioCtx?.state !== 'running') { publish(); return; }
  try {
    sound.analyser.getFloatTimeDomainData(sound.buf);
    const a = analyzeAudio(sound.buf, sound.audioCtx.sampleRate);
    sound.analysis = { loudness: a.loudness, pitchHz: a.pitchHz };
    sound.analysisAt = Date.now();
    publish();
    checkNotice();
  } catch { publish(); /* invalid sample is not a new measurement */ }
}

function persistChoice(name, on) {
  const receipt = name === 'sight' ? setSightOptIn(on) : setSoundOptIn(on);
  announceOnyxxOptIn(receipt);
  return receipt;
}
function stopTracks(stream) {
  stream?.getTracks().forEach(track => track.stop());
}
function stillWanted(channel, epoch) {
  return channel.epoch === epoch && channel.pending && !document.hidden;
}
function listenForEnd(channel, name, epoch) {
  channel.stream.getTracks().forEach(track => track.addEventListener('ended', () => {
    if (channel.epoch === epoch) {
      setLocalSense(name, false);
      channel.lastResult = 'ended';
      notify();
    }
  }, { once: true }));
}
async function startSight(epoch) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: {width:{ideal:320,max:640},height:{ideal:240,max:480},frameRate:{ideal:12,max:15}}, audio: false });
  if (!stillWanted(sight, epoch)) { stopTracks(stream); return false; }
  const video = $('senses-preview');
  if (!video) { stopTracks(stream); throw new Error('Senses panel is missing.'); }
  sight.stream = stream;
  listenForEnd(sight, 'sight', epoch);
  sight.video = video;
  video.srcObject = stream;
  video.hidden = false;
  try { await video.play(); } catch { /* preview best effort */ }
  if (!stillWanted(sight, epoch)) { stopTracks(stream); return false; }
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

async function startSound(epoch) {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) throw new Error('Audio is unavailable in this browser.');
  // Construct and resume on the original user tap, as required by Safari.
  // Do not await resume before invoking the media permission request.
  const audioCtx = new AC();
  sound.audioCtx = audioCtx;
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  if (!stillWanted(sound, epoch)) { stopTracks(stream); if (audioCtx.state !== 'closed') audioCtx.close().catch(() => {}); return false; }
  sound.stream = stream;
  listenForEnd(sound, 'sound', epoch);
  const source = audioCtx.createMediaStreamSource(stream);
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser);
  sound.analyser = analyser;
  sound.buf = new Float32Array(analyser.fftSize);
  sound.analysis = null;
  sound.running = true;
  sound.timer = setInterval(soundTick, SOUND_MS);
  return true;
}

function stopSight() {
  void setLocalBio(false);
  if (sight.timer) { clearInterval(sight.timer); sight.timer = null; }
  stopTracks(sight.stream); sight.stream = null;
  const video = $('senses-preview');
  if (video) { video.pause(); video.removeAttribute('src'); video.srcObject = null; video.hidden = true; }
  sight.video = null;
  if (sight.canvas) { sight.canvas.width = 0; sight.canvas.height = 0; }
  sight.canvas = null;
  sight.ctx = null;
  sight.prevGray = null;
}
function stopSound() {
  if (sound.timer) { clearInterval(sound.timer); sound.timer = null; }
  stopTracks(sound.stream); sound.stream = null;
  if (sound.audioCtx) { const ctx = sound.audioCtx; sound.audioCtx = null; if (ctx.state !== 'closed') ctx.close().catch(() => {}); }
  sound.analyser = null;
  sound.buf = null;
}
function stopChannel(name, preservePreference = false) {
  const channel = channels[name];
  channel.epoch++;
  channel.pending = false;
  channel.running = false;
  channel.analysis = null;
  channel.analysisAt = 0;
  if (name === 'sight') stopSight(); else stopSound();
  if (!preservePreference) persistChoice(name, false);
  prevPerception = null; latestNotice = ''; latestNoticeAt = 0;
  const note = $('senses-notice'); if (note) note.textContent = '';
  renderButtons(); renderStatus(); publish(); notify();
}

// Explicit contextual permission action. Turning a channel off cancels a
// pending request as well as live media; a late grant cannot restart it.
export async function setLocalSense(name, on) {
  const channel = channels[name];
  if (!channel) throw new TypeError('Unknown local sense');
  if (!on) { stopChannel(name); return getLocalSenseStatus()[name]; }
  if (live(channel) || Object.values(channels).some(other => other.pending)) return getLocalSenseStatus()[name];
  if (document.hidden || navigator.userActivation?.isActive === false) return getLocalSenseStatus()[name];
  if (!navigator.mediaDevices?.getUserMedia) {
    channel.lastResult = 'unavailable'; notify(); return getLocalSenseStatus()[name];
  }
  const epoch = ++channel.epoch;
  channel.pending = true;
  channel.lastResult = null;
  renderButtons(); notify();
  const errEl = $('senses-error');
  if (errEl) errEl.hidden = true;
  try {
    const active = await (name === 'sight' ? startSight(epoch) : startSound(epoch));
    if (channel.epoch !== epoch) return getLocalSenseStatus()[name];
    if (!active) { stopChannel(name, true); return getLocalSenseStatus()[name]; }
    channel.pending = false;
    channel.lastResult = 'granted';
    persistChoice(name, true);
  } catch (err) {
    if (channel.epoch !== epoch) return getLocalSenseStatus()[name];
    channel.lastResult = err?.name === 'NotAllowedError' || err?.name === 'SecurityError' ? 'denied' : 'unavailable';
    stopChannel(name);
    if (errEl) {
      errEl.hidden = false;
      errEl.textContent = name === 'sight' ? 'The camera could not start. Sight is off.' : 'The microphone could not start. Sound is off.';
    }
  }
  renderButtons(); renderStatus(); publish(); notify();
  return getLocalSenseStatus()[name];
}

function renderButtons() {
  const o = optIn();
  const st = $('sight-toggle');
  const so = $('sound-toggle');
  if (st) {
    st.setAttribute('aria-pressed', String(o.sight === true));
    st.textContent = sight.pending ? 'Cancel camera request' : 'Sight: ' + (o.sight === true ? 'on' : 'off');
  }
  if (so) {
    so.setAttribute('aria-pressed', String(o.sound === true));
    so.textContent = sound.pending ? 'Cancel microphone request' : 'Sound: ' + (o.sound === true ? 'on' : 'off');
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
  if (o.sight) live.push('sight capture is on');
  if (o.sound) live.push('sound capture is on');
  if (live.length) {
    el.textContent = 'Her senses: ' + live.join(', ') + '. Only numbers leave this device, never images or audio.';
    return;
  }
  const wanted = [];
  const previous = getOptIn();
  if (previous.sight === true) wanted.push('sight');
  if (previous.sound === true) wanted.push('sound');
  if (wanted.length) {
    el.textContent = wanted.join(' and ') + ' was on last time. Tap its switch if you want to restart it.';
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
  publish();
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
  publish();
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
  // Feeds are off on load. Opening the eye never restarts a stored choice;
  // the individual contextual switch must be tapped.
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
    // Opening a panel does not request a device or restart an old choice.
  });

  const sightBtn = $('sight-toggle');
  if (sightBtn) {
    sightBtn.addEventListener('click', () => {
      setLocalSense('sight', !(live(sight) || sight.pending));
    });
  }
  const soundBtn = $('sound-toggle');
  if (soundBtn) {
    soundBtn.addEventListener('click', () => {
      setLocalSense('sound', !(live(sound) || sound.pending));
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
    // Unsolicited or restored opt-in receipts may stop capture but never start it.
    const receipt = e?.detail || getOptIn();
    for (const name of Object.keys(channels)) if (receipt[name] !== true && (live(channels[name]) || channels[name].pending)) stopChannel(name);
  });
  window.addEventListener('storage', e => {
    if (e.key === OPTIN_KEY || e.key === null) {
      const receipt = getOptIn();
      for (const name of Object.keys(channels)) if (receipt[name] !== true && (live(channels[name]) || channels[name].pending)) stopChannel(name, true);
    }
  });
  const suspend = () => {
    for (const name of Object.keys(channels)) if (live(channels[name]) || channels[name].pending) stopChannel(name, true);
  };
  window.addEventListener('pagehide', suspend);
  document.addEventListener('visibilitychange', () => { if (document.hidden) suspend(); });
}

if (typeof document !== 'undefined') init();
