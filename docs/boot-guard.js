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
  // Load guard (2026-12-26 iPhone crash root fix): a model load that
  // gets the tab killed leaves its attempt marker in localStorage,
  // which survives the tab dying. The next boot counts it as a failed
  // load. Two failed loads inside ten minutes engage safe mode: Talk
  // Zeref only, teacher models stay off, nothing retries on its own,
  // and the pinned brain still loads lean on a tap. A clean pagehide
  // during a load is not a failure. Reset path: add ?safe=0 to the
  // address, or tap the reset link in the safe mode note.
  var GUARD_KEY = 'zeref-load-guard-v1';
  var guard = { failures: [], attempt: null, cleanExit: false };
  try { guard = JSON.parse(localStorage.getItem(GUARD_KEY) || 'null') || guard; } catch (e) { /* private mode */ }
  if (!Array.isArray(guard.failures)) guard.failures = [];
  guard.failures = guard.failures.filter(function (at) { return now - at < 600000; });
  var resetSafe = /[?&]safe=0(?:&|$)/.test(location.search);
  if (resetSafe) { guard.failures = []; guard.attempt = null; crashes = 0; }
  else if (guard.attempt && !guard.cleanExit && prev && prev.clean === false
      && now - (guard.attempt.at || 0) < 600000) {
    guard.failures.push(now); // the tab died during that load
    guard.attempt = null;
  } else if (guard.attempt && guard.cleanExit) {
    guard.attempt = null; // the page was closed cleanly, not killed
  }
  function saveGuard() {
    try {
      // Normal visits write nothing: the marker exists only while a
      // load is in flight or after a failed load, so localStorage
      // stays empty for a healthy page.
      if (!guard.attempt && !guard.failures.length) localStorage.removeItem(GUARD_KEY);
      else localStorage.setItem(GUARD_KEY, JSON.stringify(guard));
    } catch (e) { /* private mode */ }
  }
  saveGuard();
  var safe = crashes >= 2 || guard.failures.length >= 2 || /[?&]safe=1(?:&|$)/.test(location.search);
  window.__zerefLoadGuard = {
    begin: function (kind) { guard.attempt = { kind: String(kind || 'model'), at: Date.now() }; guard.cleanExit = false; saveGuard(); },
    succeed: function () { guard.attempt = null; guard.failures = []; saveGuard(); },
    fail: function () { guard.attempt = null; guard.failures.push(Date.now()); saveGuard(); },
    clearAttempt: function () { guard.attempt = null; saveGuard(); },
    reset: function () { guard.failures = []; guard.attempt = null; saveGuard(); },
    state: function () {
      return { failures: guard.failures.length, safeMode: safe,
        attempt: guard.attempt ? guard.attempt.kind : null };
    }
  };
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
  // Resident is per owner, not one shared flag: her brain and a guest
  // teacher each hold their own slot. The old single flag let a guest
  // unload clear the governor while her brain was still resident (and
  // the reverse), so pollers and presence could stack work beside a
  // loaded model until iOS reclaimed the tab. That reclaim is the
  // refresh Cory sees; there is no reload path in this page.
  var residentOwners = {};
  // One resident model claim: a second owner cannot claim while the
  // first still holds the budget. The load paths unload and await the
  // old model, release its claim, then claim for the new one, so two
  // sessions can never stack their peaks on this device.
  window.__zerefClaimResident = function (owner) {
    var key = typeof owner === 'string' && owner ? owner : 'legacy';
    var holders = Object.keys(residentOwners).filter(function (k) { return k !== key; });
    if (holders.length) return false;
    residentOwners[key] = true;
    window.__zerefModelResident = true;
    if (document.body) document.body.classList.toggle('model-resident', true);
    return true;
  };
  window.__zerefSetModelResident = function (on, owner) {
    var key = typeof owner === 'string' && owner ? owner : 'legacy';
    if (on === true) residentOwners[key] = true; else delete residentOwners[key];
    window.__zerefModelResident = Object.keys(residentOwners).length > 0;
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
    if (note) {
      note.textContent = 'Safe mode: model loads kept crashing this tab, so teacher models and heavy layers stay off. Talk to Zeref only: tap Wake and she answers on her own. Nothing retries on its own. ';
      try {
        var reset = document.createElement('a');
        reset.href = location.pathname + '?safe=0';
        reset.textContent = 'Reset safe mode';
        note.appendChild(reset);
      } catch (e) { note.textContent += 'Add ?safe=0 to the address to reset safe mode.'; }
    }
  }
  // Crash honesty: the old guard marked the boot clean after 8 seconds,
  // so a tab iOS killed at 30 seconds beside a resident model counted as
  // a clean exit and safe mode never engaged; the kill loop ran forever.
  // Now the boot stays unclean while the page lives, refreshed as a
  // heartbeat, and only a real pagehide marks it clean. A kill leaves an
  // unclean recent boot behind, two in a row engage safe mode, and safe
  // mode still lets every layer load on its tap, just never on its own.
  window.addEventListener('pagehide', function () {
    save(true);
    // A clean exit during a load is not a crash. Mark it so the next
    // boot does not count the attempt as a failed load. Folded
    // continuity and settings are already saved by the chat script on
    // pagehide, so the next visit restores place without any reload.
    if (guard.attempt) { guard.cleanExit = true; saveGuard(); }
  });
  setInterval(function () { if (!document.hidden) save(false); }, 15000);
  // One group per need. Bounded resident: a layer joins only when its tab
  // or composer is actually used, never all seven at idle on a phone.
  var groups = {
    presence: ['talking-presence.mjs?v=fold1'],
    models: ['onyxx-models.mjs?v=loadfix2'],
    settings: ['onyxx-providers.mjs?v=talkfix1', 'onyxx-device-compute.mjs?v=talkfix1'],
    math: ['onyxx-sender.mjs?v=talkfix1', 'onyxx-ledger.js?v=sections1'],
    ledger: ['onyxx-ledger.js?v=sections1'],
    zeref: ['moonwraith/lazy-panel.mjs?v=talkfix1', 'zeref-brain/git-sync-ui.mjs?v=talkfix1']
  };
  var loaded = {};
  function loadGroup(name) {
    if (loaded[name] || !groups[name]) return;
    loaded[name] = true;
    groups[name].forEach(function (src) { import('./' + src).catch(function () { /* tab stays usable */ }); });
  }
  window.__zerefLoadGroup = loadGroup;
  var tabGroups = { 'tab-models': 'models', 'tab-settings': 'settings', 'tab-math': 'math', 'tab-zeref': 'zeref', 'tab-info': 'ledger' };
  Object.keys(tabGroups).forEach(function (id) {
    var t = document.getElementById(id);
    if (t) t.addEventListener('click', function () { loadGroup(tabGroups[id]); }, { once: true });
  });
  var msg = document.getElementById('msg');
  if (msg && !safe) msg.addEventListener('focus', function () {
    // Presence is a layer beside the composer, never a peak beside a
    // resident model: if a model is already loaded when the composer is
    // first focused, presence waits for a later focus with no model up.
    if (window.__zerefModelResident || window.__zerefPeakBusy) return;
    loadGroup('presence');
  });
  // Bit by bit, even on desktop: idle loads presence only, the layer
  // beside the composer. Models, settings, math, ledger, and her 3D
  // body each load on the tap that opens their section, never all at
  // once beside Talk. That everything-at-once idle load was the
  // bottleneck Cory named.
  if (!light && !safe) {
    var loadPresence = function () { loadGroup('presence'); };
    if ('requestIdleCallback' in window) requestIdleCallback(loadPresence, { timeout: 4000 });
    else setTimeout(loadPresence, 2500);
  }
})();
