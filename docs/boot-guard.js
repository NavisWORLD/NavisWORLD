// Crash guard + bounded-resident boot (Cory math): Talk paints and stays
// light first. On iOS the heavy modules are NOT idle-loaded at all; each
// loads only on the tap that needs it, so the worst moment (model placed,
// typing, send) never also carries every other layer resident. Desktop
// keeps the idle load. Nothing reloads; safe mode only removes work.
'use strict';
(function () {
  var KEY = 'zeref-boot-v1';
  var now = Date.now();
  var prev = null;
  try { prev = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { prev = null; }
  var crashes = 0;
  if (prev && prev.clean === false && now - (prev.at || 0) < 90000) crashes = (prev.crashes || 0) + 1;
  var safe = crashes >= 2 || /[?&]safe=1(?:&|$)/.test(location.search);
  var isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var light = safe || isIOS;
  window.__zerefSafeMode = safe;
  window.__zerefLightTalk = light;
  window.__zerefPeakBusy = false;
  // Resident governor: while any model is loaded on this device, typing
  // must do near-zero work beside it. Pollers, ledger verification, and
  // receipt refreshes check this flag on light devices and wait, instead
  // of stacking fetches and hashing on top of a resident session until
  // iOS reclaims the tab mid-keystroke. No reload path exists here.
  window.__zerefModelResident = false;
  window.__zerefSetModelResident = function (on) {
    window.__zerefModelResident = on === true;
    if (document.body) document.body.classList.toggle('model-resident', window.__zerefModelResident);
  };
  // Peak is a count, not a flag: Talk, a guest generation, and a load can
  // nest inside one turn, and the first to finish must not unpause the
  // pollers while the outer turn is still at its peak.
  var peakCount = 0;
  window.__zerefSetPeakBusy = function (on) {
    peakCount = Math.max(0, peakCount + (on ? 1 : -1));
    window.__zerefPeakBusy = peakCount > 0;
  };
  function save(clean) {
    try { sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), clean: !!clean, crashes: clean ? 0 : crashes })); } catch (e) { /* private mode */ }
  }
  save(false);
  if (light) document.documentElement.classList.add('ios-light');
  if (safe) {
    document.documentElement.classList.add('safe-mode');
    var note = document.getElementById('state');
    if (note) note.textContent = 'Safe mode: this tab crashed twice, so heavy layers are paused. Talk still works. Reload when ready to try full mode.';
  }
  window.addEventListener('pagehide', function () { save(true); });
  setTimeout(function () { save(true); }, 8000);
  if (safe) return;
  // One group per need. Bounded resident: a layer joins only when its tab
  // or composer is actually used, never all seven at idle on a phone.
  var groups = {
    presence: ['talking-presence.mjs?v=presence1'],
    models: ['onyxx-models.mjs?v=teacher1'],
    settings: ['onyxx-providers.mjs?v=peak2', 'onyxx-device-compute.mjs?v=peak2'],
    math: ['onyxx-sender.mjs?v=peak2'],
    zeref: ['moonwraith/lazy-panel.mjs?v=peak2', 'zeref-brain/git-sync-ui.mjs?v=peak2']
  };
  var loaded = {};
  function loadGroup(name) {
    if (loaded[name] || !groups[name]) return;
    loaded[name] = true;
    groups[name].forEach(function (src) { import('./' + src).catch(function () { /* tab stays usable */ }); });
  }
  window.__zerefLoadGroup = loadGroup;
  var tabGroups = { 'tab-models': 'models', 'tab-settings': 'settings', 'tab-math': 'math', 'tab-zeref': 'zeref' };
  Object.keys(tabGroups).forEach(function (id) {
    var t = document.getElementById(id);
    if (t) t.addEventListener('click', function () { loadGroup(tabGroups[id]); }, { once: true });
  });
  var msg = document.getElementById('msg');
  if (msg) msg.addEventListener('focus', function () { loadGroup('presence'); }, { once: true });
  if (!light) {
    var loadHeavy = function () {
      Object.keys(groups).forEach(loadGroup);
    };
    if ('requestIdleCallback' in window) requestIdleCallback(loadHeavy, { timeout: 4000 });
    else setTimeout(loadHeavy, 2500);
  }
})();
