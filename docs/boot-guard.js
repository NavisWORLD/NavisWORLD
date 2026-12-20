// Crash guard + light first paint. Talk must paint before heavy modules
// parse. If this tab died twice in a minute without a clean hide, the
// next boot is safe mode: no blur, no animation, no heavy modules, no
// polling storms. Nothing reloads; safe mode only removes work.
'use strict';
(function () {
  var KEY = 'zeref-boot-v1';
  var now = Date.now();
  var prev = null;
  try { prev = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { prev = null; }
  var crashes = 0;
  if (prev && prev.clean === false && now - (prev.at || 0) < 90000) crashes = (prev.crashes || 0) + 1;
  var safe = crashes >= 2 || /[?&]safe=1(?:&|$)/.test(location.search);
  window.__zerefSafeMode = safe;
  function save(clean) {
    try { sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), clean: !!clean, crashes: clean ? 0 : crashes })); } catch (e) { /* private mode */ }
  }
  save(false);
  if (safe) {
    document.documentElement.classList.add('safe-mode');
    var note = document.getElementById('state');
    if (note) note.textContent = 'Safe mode: this tab crashed twice, so heavy layers are paused. Talk still works. Reload when ready to try full mode.';
  }
  window.addEventListener('pagehide', function () { save(true); });
  setTimeout(function () { save(true); }, 8000);
  if (safe) return;
  // Heavy modules load after first paint, on idle, or on first tab tap,
  // whichever comes first. Talk, composer and counters are already live.
  var loaded = false;
  function loadHeavy() {
    if (loaded) return; loaded = true;
    ['moonwraith/lazy-panel.mjs?v=loadfix1', 'zeref-brain/git-sync-ui.mjs?v=loadfix1',
     'onyxx-sender.mjs?v=loadfix1', 'onyxx-models.mjs?v=loadfix1',
     'onyxx-providers.mjs?v=loadfix1', 'onyxx-device-compute.mjs?v=loadfix1',
     'talking-presence.mjs?v=presence1']
      .forEach(function (src) { import('./' + src).catch(function () { /* tab stays usable */ }); });
  }
  ['tab-zeref', 'tab-models', 'tab-settings', 'tab-math'].forEach(function (id) {
    var t = document.getElementById(id);
    if (t) t.addEventListener('click', loadHeavy, { once: true });
  });
  if ('requestIdleCallback' in window) requestIdleCallback(loadHeavy, { timeout: 4000 });
  else setTimeout(loadHeavy, 2500);
})();
