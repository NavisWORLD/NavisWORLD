// The 3D Moonwraith on the chat page: loads only when the stage is on screen
// and the device can run it; otherwise the canonical 2D portrait stays.
// The play-button tap is forwarded here synchronously so iPhone Safari will
// resume the AudioContext that drives his dance.
import { attachDance, tickDance, applyDanceCSS, DANCE_CAPTION } from './dance.mjs';
import { ensureSignalReadout } from './particles.mjs';
import { mapExpression, applyExpressionCSS, ensureExpressionLegend } from './expression.mjs';
import { startLiveCard } from './live-card.mjs';
import { ensureWorldBackdrop, applyWorldCSS, WORLD_CAPTION } from './world.mjs';

const el = document.getElementById('moonwraith');
const st = document.getElementById('mw-status');
const wakeBtn = document.getElementById('mw-wake');
if (!el) throw new Error('moonwraith stage missing');
ensureSignalReadout(el);
ensureWorldBackdrop(el, 'zeref');

let started = false;
let starting = false;
let view = null;
let moonwraith3D = null;
let stageVisible = false;
let raf2d = 0;

// The wake button is the visible way to wake her body on a tap-to-wake
// device. The crash fix keeps the 3D scene from mounting on its own on
// iOS and low-memory devices; the button is the tap that mounts it, and it
// stays until the body is actually up, so a failed start can be retried.
function showWake(label) {
  if (!wakeBtn) return;
  wakeBtn.textContent = label || 'Wake her body in 3D';
  wakeBtn.hidden = false;
}
function hideWake() { if (wakeBtn) wakeBtn.hidden = true; }
if (wakeBtn) wakeBtn.addEventListener('click', () => { start(); });

// World views: four cameras on the one world (one-universe doctrine).
// The buttons only pick a camera; they never mount the 3D body, so the
// tap-to-wake crash fix still owns mounting. When the 3D body is not on
// screen yet, the choice is remembered and applied when it mounts.
const VIEW_NOTES = {
  living: 'Living view: her home camera.',
  pocket: 'Pocket view: close, at paw level.',
  beach: 'Beach view: wide, low, the whole island.',
  orbit: 'Orbit view: high, slowly circling.',
};
let activeView = 'living';
let pendingView = null;
function applyView(name) {
  const next = VIEW_NOTES[name] ? name : 'living';
  activeView = next;
  for (const b of document.querySelectorAll('[data-world-view]')) {
    b.setAttribute('aria-pressed', String(b.dataset.worldView === next));
  }
  const note = document.getElementById('view-status');
  if (note) note.textContent = VIEW_NOTES[next] + ' One world, four cameras; the views switch the camera, never the world.';
  if (view && typeof view.setView === 'function') view.setView(next);
  else pendingView = next;
}
for (const b of document.querySelectorAll('[data-world-view]')) {
  b.addEventListener('click', () => applyView(b.dataset.worldView));
}

// Crash fix (2026-12-04): on iOS the 3D scene must NOT mount on its own.
// canRun3D() cannot see a low-memory iPhone because Safari does not expose
// navigator.deviceMemory, so every iPhone passed the gate and the scene
// (three.js, the 2.8 MB model, the WebGL context) mounted at the same moment
// the 96.7 MB brain auto-loaded: iOS Safari killed the tab for memory, then
// reloaded the page, which did it all again. On iOS the 2D portrait stays
// until the user taps the stage; the tap mounts the 3D body.
const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent || '') ||
  (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
const LOW_MEMORY = typeof navigator.deviceMemory === 'number' && navigator.deviceMemory < 4;
function needsTapFor3D() { return IS_IOS || LOW_MEMORY; }
let tapArmed = false;
function armTapFor3D() {
  if (tapArmed) return;
  tapArmed = true;
  st.textContent = withWorldCaption('2D portrait · tap her to see her in 3D');
  el.style.cursor = 'pointer';
  showWake();
  el.addEventListener('click', () => { el.style.cursor = ''; start(); }, { once: true });
}

// Own the liveness fetch here (not in chat.js, so the 3-fetch rule stays).
// Overwrites #status / #growth when the public endpoint answers, and falls
// back to the committed zeref/ files if it cannot be read.
startLiveCard({
  document,
  loadFallback: async () => {
    const { loadLive } = await import('./motion.mjs');
    return loadLive();
  },
  onUpdate({ live }) {
    const expr = mapExpression(live || {});
    applyExpressionCSS(el, expr);
    applyWorldCSS(el.querySelector('.mw-world'), live);
    ensureExpressionLegend(el.parentElement || el, expr);
    if (view && typeof view.setLive === 'function') view.setLive(live, expr);
  },
});

window.addEventListener('zeref-song-tap', (e) => {
  const audio = e && e.detail && e.detail.audio;
  if (audio) attachDance(audio);
});

function withWorldCaption(s) {
  const t = String(s || '');
  return t.includes(WORLD_CAPTION) ? t : (t ? t + ' · ' + WORLD_CAPTION : WORLD_CAPTION);
}

function setStatus(s) {
  if (!st) return;
  if (/dancing to Cory's song/.test(String(s))) {
    st.textContent = withWorldCaption(s);
    st.title = withWorldCaption(s);
    return;
  }
  const parts = String(s).split(' · ');
  const last = parts[parts.length - 1];
  const phase = ['listen', 'think', 'reply', 'error'].includes(last) ? last : '';
  st.textContent = withWorldCaption("moves chosen from Zeref's recorded state · SIMULATED motion" + (phase ? ' · ' + phase : ''));
  st.title = s;
}

// A start that fails must be retriable: the old code latched `started`
// before the mount, so one failed mount left the portrait still forever
// with no way back. Now only a successful mount latches `started`; a
// failure clears `starting`, keeps the wake button up with a try-again
// label, and the 2D portrait keeps its live expression tint.
async function start() {
  if (started || starting) return;
  starting = true;
  if (wakeBtn) wakeBtn.disabled = true;
  let three;
  try {
    three = await (moonwraith3D || (moonwraith3D = import('./moonwraith3d.mjs')));
  } catch (err) {
    moonwraith3D = null;
    starting = false;
    if (wakeBtn) wakeBtn.disabled = false;
    showWake('3D renderer unavailable · tap to retry');
    st.textContent = withWorldCaption('2D portrait (3D renderer unavailable) · her canonical Moonwraith art');
    return;
  }
  const c = three.canRun3D();
  if (!c.ok) {
    starting = false;
    if (wakeBtn) wakeBtn.disabled = false;
    hideWake();
    st.textContent = withWorldCaption('2D portrait (' + c.why + ') · her canonical Moonwraith art');
    try {
      const { loadLive } = await import('./motion.mjs');
      const { live } = await loadLive();
      const expr = mapExpression(live || {});
      applyExpressionCSS(el, expr);
      ensureExpressionLegend(el.parentElement || el, expr);
    } catch { /* leave the portrait untinted if the live card cannot be read */ }
    return;
  }
  let storedCalm = false;
  try { storedCalm = localStorage.getItem('zeref-calm-motion') === '1'; } catch { storedCalm = false; }
  const reduced = storedCalm || matchMedia('(prefers-reduced-motion: reduce)').matches;
  try {
    view = await three.mount(el, { onStatus: setStatus, reducedMotion: reduced });
    if (pendingView && typeof view.setView === 'function') { const pv = pendingView; pendingView = null; view.setView(pv); }
    el.querySelector('.portrait')?.remove();
    el.querySelector('.mw-world')?.setAttribute('hidden', '');
    if (reduced) st.textContent = withWorldCaption((view.plan && view.plan.caption ? view.plan.caption + ' · ' : '') + 'still pose (reduced motion is on)');
    started = true;
    starting = false;
    hideWake();
  } catch (err) {
    starting = false;
    if (wakeBtn) wakeBtn.disabled = false;
    showWake('Her 3D body could not start · tap to try again');
    st.textContent = withWorldCaption('2D portrait (3D could not start) · her canonical Moonwraith art');
    try {
      const { loadLive } = await import('./motion.mjs');
      const { live } = await loadLive();
      const expr = mapExpression(live || {});
      applyExpressionCSS(el, expr);
      ensureExpressionLegend(el.parentElement || el, expr);
    } catch { /* leave the portrait untinted if the live card cannot be read */ }
  }
}

window.addEventListener('zeref-chat', (e) => {
  const phase = e && e.detail && e.detail.phase;
  if (view && phase) view.setPhase(phase);
});

new IntersectionObserver((es) => {
  stageVisible = es.some((e) => e.isIntersecting);
  if (stageVisible) {
    if (needsTapFor3D()) armTapFor3D();
    else start();
    if (!view && !raf2d) raf2d = requestAnimationFrame(loop2d);
  } else if (raf2d) {
    cancelAnimationFrame(raf2d);
    raf2d = 0;
  }
}).observe(el);

// 2D fallback: still pulse the portrait from the live bands while the song plays,
// and give her idle life (a slow recorded-energy sway) when it does not.
function loop2d() {
  raf2d = 0;
  if (!stageVisible || view) return;
  const sig = tickDance();
  applyDanceCSS(el, sig);
  el.classList.toggle('idle', !(sig && sig.active));
  if (sig && sig.active && st && !/thinking|reply|listen/.test(st.textContent || '')) {
    st.textContent = withWorldCaption(DANCE_CAPTION);
    st.title = withWorldCaption(DANCE_CAPTION);
  }
  raf2d = requestAnimationFrame(loop2d);
}
