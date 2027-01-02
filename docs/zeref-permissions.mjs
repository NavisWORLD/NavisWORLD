// Zeref's one permission sheet. Permission != active capture != stored choice.
// Only a contextual tap starts a browser permission request. Status reads,
// reopening, visibility restoration and storage preference changes never do.
import { getLocalSenseStatus, setLocalSense, getLocalBioStatus, setLocalBio } from './onyxx-sender.mjs?v=senses3-bio-sourceage1-bodybio1';
import {getLocalFaceStatus,setLocalFace} from './zeref-bio/face-mapping-controller.mjs?v=bodybio1';
import {bodyFeedbackConsent,setBodyFeedbackConsent} from './zeref-bio/private-body-feedback.mjs?v=1';
import {getLocalVisionStatus,scanLocalVision,stopLocalVision,selectLocalVision} from './zeref-bio/vision-controller.mjs?v=2';

export const PERMISSION_PREF_KEY = 'zeref-permissions-v1';
const FRESH_MS = 5000;
const $ = id => document.getElementById(id);

export function readPermissionPreferences(store) {
  try {
    const p = JSON.parse((store || globalThis.localStorage).getItem(PERMISSION_PREF_KEY) || '{}');
    const allowed = new Set(['granted', 'denied', 'default', 'prompt', 'unavailable', 'ended', 'off']);
    return {
      last: Object.fromEntries(Object.entries(p.last || {}).filter(([k,v]) => ['microphone','camera','motion','notifications','storage'].includes(k) && allowed.has(v))),
      notifications: p.notifications === true,
    };
  } catch { return { last: {}, notifications: false }; }
}

// Query is read-only. Safari may reject a name or not expose Permissions API.
// A recorded result from a previous request is explicitly not a current grant.
export async function queryPermission(navigatorLike, name) {
  try {
    if (typeof navigatorLike?.permissions?.query !== 'function') return null;
    const status = await navigatorLike.permissions.query({ name });
    return ['granted', 'denied', 'prompt'].includes(status?.state) ? status : null;
  } catch { return null; }
}
export function permissionLabel(status, last, supported = true) {
  if (!supported) return 'Unavailable in this browser';
  if (status === 'granted') return 'Granted';
  if (status === 'denied') return 'Denied';
  if (status === 'prompt') return 'Not asked yet / ask again';
  return last ? 'Current permission not exposed · last request: ' + last
              : 'Current permission not exposed · not asked here yet';
}

export function makeMotionController(windowLike, documentLike, onUpdate, now = Date.now) {
  let active = false, pending = false, epoch = 0, result = null, sample = null;
  const source = windowLike.DeviceMotionEvent;
  function reading(event) {
    if (!active || documentLike.hidden) return;
    const a = event.accelerationIncludingGravity || event.acceleration;
    if (!a || ![a.x,a.y,a.z].every(v => typeof v === 'number' && Number.isFinite(v))) return;
    sample = { magnitude: Number(Math.hypot(a.x,a.y,a.z).toFixed(2)), at: now() };
  }
  const status = () => ({ supported: typeof source !== 'undefined', active, pending, lastResult: result,
    sample: active && !documentLike.hidden && sample && now() - sample.at >= 0 && now() - sample.at <= FRESH_MS ? sample : null });
  function stop() {
    epoch++;
    pending = false; active = false; sample = null;
    windowLike.removeEventListener('devicemotion', reading);
    onUpdate?.();
  }
  async function start() {
    if (!source || active || pending || documentLike.hidden ||
        windowLike.navigator?.userActivation?.isActive === false) return status();
    const token = ++epoch;
    pending = true; result = null; onUpdate?.();
    try {
      // iOS requires requestPermission() synchronously within the tap.
      const grant = typeof source.requestPermission === 'function' ? await source.requestPermission() : null;
      if (token !== epoch) return status();
      if (documentLike.hidden) { stop(); return status(); }
      pending = false;
      if (grant !== null && grant !== 'granted') {
        result = grant === 'denied' ? 'denied' : 'default'; onUpdate?.(); return status();
      }
      // With no permission API, a live event is proof of a current sample,
      // not a claimed OS grant. Readings stay local and do not alter cond62.
      result = grant;
      active = true;
      windowLike.addEventListener('devicemotion', reading);
    } catch (err) {
      if (token !== epoch) return status();
      pending = false; active = false;
      result = err?.name === 'NotAllowedError' ? 'denied' : 'unavailable';
    }
    onUpdate?.();
    return status();
  }
  return { status, start, stop };
}

function mountPermissions() {
  const opener = $('zeref-permissions-open');
  if (!opener || $('zeref-permissions-sheet')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'zeref-permissions-sheet';
  dialog.className = 'zeref-permissions';
  dialog.setAttribute('aria-labelledby', 'zeref-permissions-title');
  dialog.innerHTML = `
    <header class="zeref-permissions-header">
      <div><h2 id="zeref-permissions-title">Permissions</h2><p>Only when you choose.</p></div>
      <button type="button" data-close-permissions aria-label="Close Permissions">✕</button>
    </header>
    <p class="zeref-permissions-note">Talk works with everything off. A permission does not mean that Zeref is sensing. Number summaries stay on this device by default; no raw camera images or audio are stored by the senses feed. Mic dictation uses this browser's speech service when you tap Mic.</p>
    <div id="zeref-permission-rows"></div>
    <p class="zeref-permissions-note">On iPhone, if a permission is blocked, open Safari's page menu → Website Settings (or iOS Settings → Apps → Safari → Camera / Microphone), choose Ask or Allow, and return here. Other browsers use the address-bar site permission control. Reopening this sheet never asks again.</p>`;
  const specs = [
    ['microphone', 'Microphone', 'Loudness and pitch numbers only in the local senses feed. Mic / Listen starts dictation separately.'],
    ['camera', 'Camera', 'Live in the visible page until stopped or suspended: brightness, colour, motion and gaze numbers continuously reach the local sensing loop. Pixels stay on this device; separately opt in to teacher observations in Models.'],
    ['light', 'Light / visual senses', 'Uses the camera permission, not a second request. Engine sky values without a fresh camera sample are DERIVED.'],
    ['bio', 'Optional bio preview', 'Separate opt-in on the active camera. If face detection is unavailable, cover the active lens gently with a fingertip in good light, hold still for about 30 seconds. No extra camera request or flashlight. Pulse is ESTIMATE, unvalidated. No raw video, readings, or biometric template saved or sent. Not a trained cond62 channel.'],
    ['face', 'Local facial geometry', 'Separate optional preview: downloads 13.5 MB of verified detector files from jsDelivr and Hugging Face before any face is processed. The isolated detector sees only local camera frames and returns coarse geometry estimates, never raw video, full landmarks or a biometric template. Stop the mouth or helper before starting. No model training or upload in this shadow version.'],
    ['body-feedback', 'Local body feedback', 'Optional: use fresh local face geometry and quality-gated pulse ESTIMATES as a small DERIVED body bias. No emotion, deception or health inference; no raw bio/face values sent to teacher or public training. Derived body state may be saved in this private device brain. Stops on camera revoke or hiding.'],
    ['vision', 'One-frame object preview', 'Uses your existing Beast Box ImageNet classifier. Explicit one-frame local estimate, not a scene description or training. Downloads 28.4 MB of verified detector assets. Stop the mouth or helper first. Ask Zeref uses the selected estimate once in her native local reply, within 15 seconds; she may be wrong. No frame or estimate is uploaded or saved; her ordinary reply stays in local conversation memory.'],
    ['motion', 'Device motion', 'Local acceleration magnitude only; not a new cond62 input. Camera-derived motion uses the camera switch instead.'],
    ['notifications', 'Notifications', 'Optional browser permission. No automatic push alerts are scheduled by this sheet.'],
    ['storage', 'Storage / download', 'Keep the checked mouth and local memory on this device. Wake or the model picker starts downloads, not this sheet.'],
  ];
  const rows = {};
  for (const [key, title, help] of specs) {
    const row = document.createElement('section');
    row.className = 'zeref-permission-row';
    row.dataset.permission = key;
    const h = document.createElement('h3'); h.textContent = title;
    const label = document.createElement('p'); label.className = 'zeref-permission-status'; label.setAttribute('role', 'status');
    const desc = document.createElement('p'); desc.className = 'zeref-permissions-note'; desc.textContent = help;
    const button = document.createElement('button'); button.type = 'button'; button.dataset.permissionAction = key;
    button.setAttribute('aria-label', 'Manage ' + title);
    row.append(h,label,desc,button);
    dialog.querySelector('#zeref-permission-rows').append(row);
    rows[key] = { label, button };
    if(key==='vision'){
      const ask=document.createElement('button');ask.type='button';ask.dataset.permissionAction='vision-ask';
      ask.textContent='Ask Zeref about this estimate';ask.disabled=true;
      row.append(ask);rows[key].ask=ask;
      const cloud=document.createElement('button');cloud.type='button';cloud.textContent='Teach with cloud vision (optional)';
      cloud.addEventListener('click',async()=>{cloud.disabled=true;try{const m=await import('./zeref-bio/cloud-vision-teacher.mjs?v=5-clue1-intent1-pinwire1-activity1');m.mountCloudVision(row,dialog);cloud.remove();}catch{cloud.disabled=false;cloud.textContent='Cloud vision unavailable · try again';}});
      row.append(cloud);
    }
  }
  document.body.append(dialog);

  let prefs = readPermissionPreferences(), open = false, refreshTimer = null, generation = 0;
  const statuses = { microphone: null, camera: null };
  const previous = { microphone: null, camera: null };
  const motion = makeMotionController(window,document, () => render());
  window.__zerefFreshMotion = () => motion.status().sample;
  document.addEventListener('zeref-body-revoke', () => motion.stop());
  let storage = { persistent: null, remaining: null, known: false, pending: false };
  let notificationPending = false;
  const remember = (key, value) => {
    if (value) prefs.last[key] = value;
    try { localStorage.setItem(PERMISSION_PREF_KEY, JSON.stringify(prefs)); } catch {}
  };
  function mediaSummary(kind) {
    const sense = kind === 'camera' ? 'sight' : 'sound';
    const status = getLocalSenseStatus()[sense];
    const callIds = kind === 'camera' ? ['call-camera'] : ['mic','call-listen','call-mic-numbers'];
    const callActive = callIds.some(id => $(id)?.getAttribute('aria-pressed') === 'true');
    const callPending = callIds.some(id => /^Cancel .*request/.test($(id)?.textContent || '')) ||
      (kind === 'microphone' && window.__zerefCall?.mediaStatus?.().pending === true);
    return { sense, active: status.active || callActive, pending: status.pending || callPending,
      fresh: status.fresh, lastResult: status.lastResult, preferred: status.preferred };
  }
  function stopMedia(kind) {
    const sense = kind === 'camera' ? 'sight' : 'sound';
    if(kind==='camera')setBodyFeedbackConsent(false);
    setLocalSense(sense, false);
    if (typeof window.__zerefStopCallMedia === 'function') window.__zerefStopCallMedia(kind);
    else if (kind === 'microphone') window.__zerefCall?.stopMicNumbers?.('Turned off in Permissions.');
    render();
  }
  async function syncMedia() {
    const token = ++generation;
    const [mic, camera] = await Promise.all([
      queryPermission(navigator,'microphone'), queryPermission(navigator,'camera'),
    ]);
    if (token !== generation) return;
    for (const [kind, next] of [['microphone',mic], ['camera',camera]]) {
      const old = statuses[kind];
      if (old && old !== next) old.removeEventListener?.('change', permissionChanged);
      statuses[kind] = next;
      if (next && old !== next) next.addEventListener?.('change', permissionChanged);
      const state = next?.state;
      const local = mediaSummary(kind);
      if ((state === 'denied' || previous[kind] === 'granted' && state === 'prompt') && (local.active || local.pending)) {
        stopMedia(kind);
      }
      previous[kind] = state || null;
    }
    render();
  }
  function permissionChanged() { syncMedia(); }
  window.addEventListener('zeref-bio-preview-state',()=>{if(open)render();});
  window.addEventListener('zeref-face-mapping-state',()=>{if(open)render();});
  window.addEventListener('zeref-local-vision-state',()=>{if(open)render();});
  async function syncStorage() {
    try {
      const manager = navigator.storage;
      if (!manager) return;
      const [estimate, persisted] = await Promise.all([
        manager.estimate?.().catch(() => null),
        manager.persisted?.().catch(() => null),
      ]);
      const remaining = estimate && Number.isFinite(estimate.quota) && Number.isFinite(estimate.usage)
        ? Math.max(0, estimate.quota-estimate.usage) : null;
      storage = { ...storage, remaining, persistent: typeof persisted === 'boolean' ? persisted : null,
        known: !!estimate || typeof persisted === 'boolean' };
    } catch {}
    render();
  }
  function render() {
    const mediaSupported = !!navigator.mediaDevices?.getUserMedia;
    const pendingAny = notificationPending || storage.pending || motion.status().pending ||
      ['camera','microphone'].some(kind=>mediaSummary(kind).pending);
    for (const kind of ['microphone','camera']) {
      const item = mediaSummary(kind), row = rows[kind];
      const local = getLocalSenseStatus()[item.sense];
      const osPermission = statuses[kind]?.state;
      row.label.textContent = permissionLabel(osPermission, item.lastResult || prefs.last[kind], mediaSupported)
        + (item.pending ? ' · request pending' : item.active ? ' · capture on' : ' · capture off')
        + (item.preferred && !item.active && !item.pending ? ' · last used on this device' : '');
      row.button.textContent = item.pending ? 'Cancel request' : item.active ? 'Turn off capture'
        : osPermission === 'denied' ? 'Try after changing settings'
        : mediaSupported ? 'Allow & start numbers' : 'Unavailable';
      row.button.disabled = (!mediaSupported || pendingAny) && !item.active && !item.pending;
      row.button.setAttribute('aria-pressed', String(item.active));
      if (kind === 'camera') {
        const light = rows.light;
        const fresh = local.fresh && window.__zerefOnyxx?.summary?.sight && Date.now() - window.__zerefOnyxx.updatedAt <= FRESH_MS;
        light.label.textContent = fresh
          ? 'MEASURED · brightness ' + window.__zerefOnyxx.summary.sight.brightness
          : 'No fresh device light sample · engine display DERIVED';
        light.button.textContent = item.pending ? 'Cancel camera request' : item.active ? 'Turn off camera senses' : 'Use camera control';
        // When off, focus camera instead of prompting twice.
        light.button.disabled = (!mediaSupported || pendingAny) && !item.active && !item.pending;
      }
    }
    const bio=getLocalBioStatus(),br=rows.bio;
    br.label.textContent=!bio.supported?'Local camera sampling unavailable · no estimate':bio.pending?'Starting local preview':bio.estimate?'ESTIMATE · '+bio.estimate.bpm+' bpm · SQI '+bio.estimate.sqi.toFixed(2)+' · unvalidated'+(bio.choice?' · local shadow '+bio.choice.authentic+' (preview only)':''):bio.active?bio.state:bio.faceDetection?'Bio preview off · face mode available':'Bio preview off · fingertip mode available';
    br.button.textContent=bio.pending?'Cancel bio preview':bio.active?'Stop bio preview':!bio.cameraActive?'Start camera first':bio.faceDetection?'Opt in to local face pulse estimate':'Opt in to fingertip pulse estimate';
    br.button.disabled=!bio.supported||(!bio.cameraActive&&!bio.active&&!bio.pending);
    br.button.setAttribute('aria-pressed',String(bio.active));
    const f=getLocalFaceStatus(),fr=rows.face;
    fr.label.textContent=!f.supported?'Local face mapping unavailable in this browser':f.summary?
      'ESTIMATE · 478 landmarks / 52 coefficients · phase '+f.summary.phaseRad.toFixed(3)+' rad · geometric balance '+(1-Math.abs(f.summary.phaseRad-Math.PI/4)/(Math.PI/4)).toFixed(3)+' · rate '+(f.summary.phaseRateRadS===null?'ABSENT':Math.abs(f.summary.phaseRateRadS).toFixed(3)+' rad/s')+' · geometry only':
      f.active||f.starting?f.state:f.modelBusy?'Stop the loaded mouth or helper first':f.state==='off'?'Face mapping off':f.state;
    fr.button.textContent=f.active||f.starting?'Stop facial geometry':!f.cameraActive?'Start camera first':f.modelBusy?'Stop model first':'Opt in to local face mapping';
    fr.button.disabled=!f.supported||(!f.active&&!f.starting&&(!f.cameraActive||f.modelBusy));
    fr.button.setAttribute('aria-pressed',String(f.active));
    const feedback=rows['body-feedback'],enabled=bodyFeedbackConsent();
    feedback.label.textContent=enabled?'ON · fresh preview estimates may affect the local body only; unavailable channels remain ABSENT.':'OFF · preview only; no private body feedback.';
    feedback.button.textContent=enabled?'Stop local body feedback':'Enable local body feedback';feedback.button.setAttribute('aria-pressed',String(enabled));feedback.button.disabled=!enabled&&!mediaSummary('camera').active;
    const v=getLocalVisionStatus(),vr=rows.vision;
    vr.label.textContent=!v.supported?'Local classifier unavailable in this browser':v.summary?'ESTIMATE · '+v.summary.category+' · score '+v.summary.confidence.toFixed(3)+' · local estimate':v.pending?v.state:v.modelBusy?'Stop the loaded mouth or helper first':v.state==='off'?'Object preview off':v.state;
    vr.button.textContent=v.pending?'Cancel scan':v.summary?'Clear estimate':!v.cameraActive?'Start camera first':v.modelBusy?'Stop model first':'Scan one camera frame';
    vr.button.disabled=!v.supported||(!v.pending&&!v.summary&&(!v.cameraActive||v.modelBusy));
    vr.button.setAttribute('aria-pressed',String(v.pending));
    vr.ask.disabled=!v.summary||v.pending||v.modelBusy||v.selected;
    const ms = motion.status(), m = rows.motion;
    m.label.textContent = permissionLabel(null, ms.lastResult || prefs.last.motion, ms.supported)
      + (ms.pending ? ' · request pending' : ms.sample ? ' · MEASURED ' + ms.sample.magnitude + ' m/s²'
        : ms.active ? ' · waiting for fresh motion sample' : ' · sensing off');
    m.button.textContent = ms.pending ? 'Cancel request' : ms.active ? 'Turn off motion' : 'Allow motion';
    m.button.disabled = !ms.supported || (pendingAny && !ms.active && !ms.pending);
    m.button.setAttribute('aria-pressed', String(ms.active));

    const notification = typeof window.Notification !== 'undefined';
    const ns = notification ? window.Notification.permission : null;
    rows.notifications.label.textContent = permissionLabel(ns === 'default' ? 'prompt' : ns, prefs.last.notifications, notification)
      + (prefs.notifications && ns === 'granted' ? ' · preference on' : ' · preference off');
    rows.notifications.button.textContent = notificationPending ? 'Request pending' : !notification ? 'Unavailable'
      : prefs.notifications && ns === 'granted' ? 'Turn off notifications'
      : ns === 'granted' ? 'Enable preference' : 'Request permission';
    rows.notifications.button.disabled = !notification || notificationPending || pendingAny;
    rows.notifications.button.setAttribute('aria-pressed', String(prefs.notifications && ns === 'granted'));

    rows.storage.label.textContent = (storage.persistent === true ? 'Persistent browser storage granted'
      : storage.persistent === false ? 'Persistent storage not granted (browser can evict)' : 'Persistence state not exposed')
      + (storage.remaining === null ? '' : ' · ' + Math.round(storage.remaining/1048576) + ' MiB estimated remaining');
    rows.storage.button.textContent = storage.pending ? 'Checking storage' : storage.persistent === true ? 'Check storage'
      : typeof navigator.storage?.persist === 'function' ? 'Request persistent storage' : 'Check available space';
    rows.storage.button.disabled = pendingAny;
  }
  function allowTap() {
    return !document.hidden && navigator.userActivation?.isActive !== false;
  }
  async function action(kind) {
    if (kind === 'light') {
      const item = mediaSummary('camera');
      if (item.active || item.pending) stopMedia('camera');
      else rows.camera.button.focus();
      return;
    }
    if (kind === 'camera' || kind === 'microphone') {
      const item = mediaSummary(kind);
      if (item.active || item.pending) { stopMedia(kind); return; }
      if (!allowTap()) return;
      // Do not await anything before setLocalSense, preserving the tap.
      const result = await setLocalSense(item.sense,true);
      remember(kind,result.lastResult);
      await syncMedia();
    } else if (kind === 'bio') {
      const b=getLocalBioStatus();
      if(b.active||b.pending)await setLocalBio(false);
      else if(allowTap())await setLocalBio(true);
    } else if (kind === 'face') {
      const f=getLocalFaceStatus();
      if(f.active||f.starting)await setLocalFace(false);else if(allowTap())await setLocalFace(true);
    } else if (kind === 'body-feedback') {
      if(bodyFeedbackConsent())setBodyFeedbackConsent(false);else if(allowTap()&&mediaSummary('camera').active)setBodyFeedbackConsent(true);
    } else if (kind === 'vision') {
      const v=getLocalVisionStatus();
      if(v.pending||v.summary)stopLocalVision();else if(allowTap())await scanLocalVision();
    } else if (kind === 'motion') {
      if (motion.status().pending || motion.status().active) motion.stop();
      else if (allowTap()) {
        const result = await motion.start();
        remember('motion',result.lastResult);
      }
    } else if (kind === 'notifications') {
      if (typeof window.Notification === 'undefined' || notificationPending || !allowTap()) return;
      if (prefs.notifications && window.Notification.permission === 'granted') prefs.notifications = false;
      else if (window.Notification.permission === 'granted') prefs.notifications = true;
      else if (window.Notification.permission === 'denied') {
        // Browsers will not present a new prompt until user changes OS settings.
        prefs.notifications = false; remember('notifications','denied');
      } else {
        notificationPending = true; render();
        try { const value = await window.Notification.requestPermission(); prefs.notifications = value === 'granted'; remember('notifications',value); }
        catch { prefs.notifications = false; remember('notifications','unavailable'); }
        finally { notificationPending = false; }
      }
      remember('notifications', window.Notification.permission);
    } else if (kind === 'storage') {
      if (!allowTap()) return;
      if (!storage.persistent && typeof navigator.storage?.persist === 'function') {
        storage.pending = true; render();
        try { const result = await navigator.storage.persist(); remember('storage',result ? 'granted' : 'denied'); }
        catch { remember('storage','unavailable'); }
        finally { storage.pending = false; }
      }
      await syncStorage();
    }
    render();
  }
  rows.vision.ask.addEventListener('click',()=>{
    if(!allowTap()||!selectLocalVision())return;
    close();
    // No category or image in the event. The local controller owns the
    // selected evidence; only the native Talk entry point may take it.
    window.dispatchEvent(new CustomEvent('zeref-local-vision-ask'));
  });
  for (const [kind,row] of Object.entries(rows)) row.button.addEventListener('click',() => { action(kind).catch(() => render()); });

  function refresh() {
    if (document.hidden) return;
    const ns = window.Notification?.permission;
    if (prefs.notifications && ns !== 'granted') { prefs.notifications = false; remember('notifications',ns); }
    if (open || ['camera','microphone'].some(k => mediaSummary(k).active || mediaSummary(k).pending)) syncMedia();
    if (open) syncStorage();
    render();
  }
  let focusOpener=opener;
  function close() {
    open = false; clearInterval(refreshTimer); refreshTimer = null;
    dialog.dispatchEvent(new Event('zeref-cloud-vision-close'));
    if (typeof dialog.close === 'function' && dialog.open) dialog.close(); else dialog.removeAttribute('open');
    opener.setAttribute('aria-expanded','false');
    focusOpener?.setAttribute('aria-expanded','false');
    (focusOpener?.isConnected ? focusOpener : opener).focus();
    focusOpener=opener;
  }
  function show(trigger=opener) {
    if (open) return;
    focusOpener=trigger;
    focusOpener.setAttribute('aria-expanded','true');
    open = true;
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open','');
    opener.setAttribute('aria-expanded','true');
    refresh();
    refreshTimer = setInterval(() => { if (open && !document.hidden) render(); }, 1000);
    dialog.querySelector('[data-close-permissions]').focus();
  }
  opener.setAttribute('aria-haspopup','dialog');
  opener.setAttribute('aria-controls',dialog.id);
  opener.setAttribute('aria-expanded','false');
  opener.addEventListener('click',()=>show(opener));
  document.addEventListener('click',event=>{
    const trigger=event.target?.closest?.('[data-permissions-open]');
    if(trigger){trigger.setAttribute('aria-controls',dialog.id);trigger.setAttribute('aria-haspopup','dialog');show(trigger);}
  });
  dialog.querySelector('[data-close-permissions]').addEventListener('click',close);
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  window.addEventListener('focus',refresh);
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) motion.stop();
    else refresh();
  });
  window.addEventListener('pagehide', () => { motion.stop(); clearInterval(refreshTimer); });
  window.addEventListener('zeref-senses-state', e => {
    for (const [sense,kind] of [['sight','camera'], ['sound','microphone']]) {
      if (e.detail?.[sense]?.lastResult) remember(kind,e.detail[sense].lastResult);
    }
    syncMedia();
    render();
  });
  window.addEventListener('zeref-call-media-state',render);
  window.addEventListener('zeref-onyxx-summary',() => { if (open) render(); });
  window.addEventListener('storage', e => {
    if (e.key === PERMISSION_PREF_KEY || e.key === null) { prefs=readPermissionPreferences(); render(); }
  });
  render();
}
if (typeof document !== 'undefined') mountPermissions();
