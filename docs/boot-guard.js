// Crash guard + bounded-resident boot (Cory math): Talk paints and stays
// light first. On iOS the heavy modules are NOT idle-loaded at all; each
// loads only on the tap that needs it, so the worst moment (model placed,
// typing, send) never also carries every other layer resident. Desktop
// keeps the idle load. Nothing reloads; safe mode only removes work.
'use strict';
(function () {
  var KEY = 'zeref-boot-v1', PEAK_KEY = 'zeref-model-peak-v1';
  var now = Date.now();
  var prev = null;
  try { prev = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { prev = null; }
  var crashes = 0;
  if (prev && prev.clean === false && now - (prev.at || 0) < 90000) crashes = (prev.crashes || 0) + 1;
  var interrupted = null;
  try { interrupted = JSON.parse(sessionStorage.getItem(PEAK_KEY) || 'null'); } catch (_) {}
  // A killed allocation is enough to enter safe mode, not two retries.
  // Session marker survives a Safari reload; a local marker is a fallback
  // when Safari discarded the tab session itself.
  if (!interrupted) try { interrupted = JSON.parse(localStorage.getItem(PEAK_KEY) || 'null'); } catch (_) {}
  var safe = !!interrupted || crashes >= 2 || /[?&]safe=1(?:&|$)/.test(location.search);
  window.__zerefAllowSmallHelperOnce = false;
  var releaseLease=null,leaseOwner=null,leaseReleaseTimer=null;
  // Each boot owns only the marker it actually wrote. An empty unload
  // in another tab must not erase the interrupted allocation evidence.
  var ownPeak = null, markerNonce = Math.random().toString(36).slice(2);
  var PROFILE_KEY='zeref-device-profile-v1', priorProfile=null;
  var persistence=false;
  try { priorProfile=JSON.parse(sessionStorage.getItem(PROFILE_KEY)||'null'); persistence=true; } catch (_) {}
  function navEntry() {
    return typeof performance!=='undefined' && performance.getEntriesByType
      ? performance.getEntriesByType('navigation')[0] : null;
  }
  function navType() {
    var entry=navEntry();
    if(entry && ['navigate','reload','back_forward','prerender'].includes(entry.type))return entry.type;
    // Older WebKit may expose only Navigation Timing Level 1.
    var legacy=typeof performance!=='undefined'&&performance.navigation;
    return legacy ? ({0:'navigate',1:'reload',2:'back_forward'}[legacy.type]||null) : null;
  }
  var finite=function(v){return typeof v==='number'&&Number.isFinite(v)?v:null};
  var positive=function(v){return finite(v)!==null&&v>0?v:null};
  var counter=function(v){return Number.isSafeInteger(v)&&v>=0?v:null};
  function readNavigationTiming(){
    var entry=navEntry(), timing=typeof performance!=='undefined'&&performance.timing;
    var relative=function(key){
      if(entry)return positive(entry[key]);
      return timing&&positive(timing[key])&&positive(timing.navigationStart)
        ?positive(timing[key]-timing.navigationStart):null;
    };
    return {type:navType(),domInteractiveMs:relative('domInteractive'),
      domContentLoadedMs:relative('domContentLoadedEventEnd'),
      loadCompleteMs:relative('loadEventEnd'),
      basis:entry?'Navigation Timing Level 2':timing?'Navigation Timing Level 1':'unavailable'};
  }
  var observedType=navType(), priorCount=function(key){return priorProfile?counter(priorProfile[key]):0};
  function accumulate(key,n){var prior=priorCount(key);return prior===null?null:prior+n}
  var previousMouth=priorProfile?.latestMouthLoad;
  if(!previousMouth&&Array.isArray(priorProfile?.events)){
    var lastResident=[...priorProfile.events].reverse().find(e=>e.stage==='resident'&&e.owner==='brain'&&positive(e.loadSeconds)!==null);
    if(lastResident)previousMouth={seconds:lastResident.loadSeconds,at:lastResident.at,bootAt:priorProfile.bootAt};
  }
  var profile={schema:'zeref-device-profile/v1',bootAt:now,
    navigationType:observedType,navigationTiming:readNavigationTiming(),
    reloadCount:observedType?accumulate('reloadCount',observedType==='reload'?1:0):null,
    bootCount:accumulate('bootCount',1),
    // v1 did not count bfcache restores or unclassified navigations. Start
    // these observations on upgrade, without inventing older events.
    bfcacheRestoreCount:(counter(priorProfile?.bfcacheRestoreCount)??0),
    unclassifiedNavigationCount:(counter(priorProfile?.unclassifiedNavigationCount)??0)+(observedType?0:1),
    previousClean:prev?prev.clean===true:null,previousBootAt:priorProfile&&priorProfile.bootAt||null,
    previousEvents:priorProfile&&Array.isArray(priorProfile.events)?priorProfile.events.slice(-24):[],
    interrupted:interrupted?{kind:interrupted.kind,at:interrupted.at}:null,
    latestMouthLoad:previousMouth&&positive(previousMouth.seconds)!==null
      ?{seconds:previousMouth.seconds,at:finite(previousMouth.at),bootAt:finite(previousMouth.bootAt)}:null,
    sampledJsHeapPeakBytes:positive(priorProfile?.sampledJsHeapPeakBytes),
    events:[]};
  function persistProfile(){
    if(!persistence)return;
    try {
      var data=JSON.stringify(profile);
      sessionStorage.setItem(PROFILE_KEY,data);
      persistence=sessionStorage.getItem(PROFILE_KEY)===data;
    } catch (_) {persistence=false}
  }
  window.__zerefRecordModelProfile=function(stage,owner,details){
    // No chat text, identity, credentials or device fingerprint. Numeric
    // stages only; no polling, allocation or network request.
    details=details||{};
    var memory=typeof performance!=='undefined'&&performance.memory;
    var heap=positive(memory&&memory.usedJSHeapSize), at=Date.now();
    if(heap!==null)profile.sampledJsHeapPeakBytes=Math.max(profile.sampledJsHeapPeakBytes??0,heap);
    if(stage==='resident'&&owner==='brain'&&positive(details.seconds)!==null)
      profile.latestMouthLoad={seconds:details.seconds,at:at,bootAt:profile.bootAt};
    profile.navigationTiming=readNavigationTiming();
    profile.events.push({at:at,stage:String(stage).slice(0,48),owner:owner,
      jsHeapBytes:heap,jsHeapLimit:finite(memory&&memory.jsHeapSizeLimit),
      peakEstimateMiB:finite(details.peakMB),budgetMiB:finite(details.budgetMB),
      storageAvailableBytes:finite(details.storageAvailable),downloadBytes:finite(details.downloadBytes),
      loadSeconds:finite(details.seconds)});
    profile.events=profile.events.slice(-24);
    persistProfile();
    if(typeof Event==='function'&&typeof window.dispatchEvent==='function')window.dispatchEvent(new Event('zeref-device-profile-change'));
  };
  window.__zerefReadDeviceProfile=function(){
    return { ...profile,navigationTiming:readNavigationTiming(),
      // Null, not a fictitious zero, if an unknown navigation or blocked
      // session store prevents an honest same-tab cumulative count.
      reloadCount:persistence?profile.reloadCount:null,
      bootCount:persistence?profile.bootCount:null,
      bfcacheRestoreCount:persistence?profile.bfcacheRestoreCount:null,
      unclassifiedNavigationCount:persistence?profile.unclassifiedNavigationCount:null,
      sessionPersistenceVerified:persistence,
      counterBasis:'Observed in this retained tab session only; cannot count lost sessions, unobserved OS process exits or other tabs.',
      safeMode:window.__zerefSafeMode===true,
      memoryBasis:'Browser JS heap samples only when exposed, not physical process RAM; null means unavailable.',
      pressureBasis:'Observable browser events, not iOS jetsam diagnostics.',
      userAgentFamily:/iPhone|iPad|iPod/.test(navigator.userAgent||'')?'iOS-like':'other'};
  };
  // Web Locks (where exposed) are an origin-wide exclusive model lease.
  // No claim is made about OS memory or other origins. Without Web Locks
  // the explicit per-tab governor and unclean marker still apply.
  window.__zerefAcquireModelLease=function(kind){
    if(leaseOwner){if(leaseOwner===kind&&leaseReleaseTimer){clearTimeout(leaseReleaseTimer);leaseReleaseTimer=null}return Promise.resolve(leaseOwner===kind)}
    if(!navigator.locks||typeof navigator.locks.request!=='function')return Promise.resolve(true);
    return new Promise(function(resolve){
      navigator.locks.request('zeref-model-resident-v1',{mode:'exclusive',ifAvailable:true},function(lock){
        if(!lock){resolve(false);return}
        leaseOwner=kind;resolve(true);
        return new Promise(function(done){releaseLease=done});
      }).catch(function(){resolve(false)});
    });
  };
  window.__zerefMarkModelPeak = function(kind,id){
    var value=JSON.stringify({kind:kind,id:String(id||''),at:Date.now(),nonce:markerNonce});
    ownPeak=value;
    window.__zerefRecordModelProfile('allocation_started',kind);
    try{sessionStorage.setItem(PEAK_KEY,value)}catch(_){}
    try{localStorage.setItem(PEAK_KEY,value)}catch(_){}
  };
  window.__zerefClearModelPeak = function(kind){
    if(leaseOwner===kind&&releaseLease&&!leaseReleaseTimer){leaseReleaseTimer=setTimeout(function(){releaseLease();releaseLease=null;leaseOwner=null;leaseReleaseTimer=null},isIOS?1800:500)}
    if(ownPeak){
      try{
        if(JSON.parse(ownPeak).kind!==kind)return;
        [function(){return sessionStorage},function(){return localStorage}].forEach(function(get){
          try{var store=get();if(store.getItem(PEAK_KEY)===ownPeak)store.removeItem(PEAK_KEY)}catch(_){}
        });
        ownPeak=null;
        window.__zerefRecordModelProfile('allocation_released',kind);
      }catch(_){}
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
  window.__zerefSetModelResident = function (on, owner) {
    var key = typeof owner === 'string' && owner ? owner : 'legacy';
    if(on===true)window.__zerefDeviceCompute?.pauseForModel?.();
    if (on === true) residentOwners[key] = true; else delete residentOwners[key];
    window.__zerefModelResident = Object.keys(residentOwners).length > 0;
    if (document.body) document.body.classList.toggle('model-resident', window.__zerefModelResident);
  };
  // Peak is a count, not a flag: Talk, a guest generation, and a load can
  // nest inside one turn, and the first to finish must not unpause the
  // pollers while the outer turn is still at its peak.
  var peakCount = 0;
  window.__zerefSetPeakBusy = function (on) {
    if(on===true)window.__zerefDeviceCompute?.pauseForModel?.();
    peakCount = Math.max(0, peakCount + (on ? 1 : -1));
    window.__zerefPeakBusy = peakCount > 0;
    document.dispatchEvent(new Event('zeref-world-budget'));
    if (!window.__zerefPeakBusy) loadMicroHost();
  };
  function save(clean) {
    try { sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), clean: !!clean, crashes: clean ? 0 : crashes })); } catch (e) { /* private mode */ }
  }
  save(false);
  window.__zerefRecordModelProfile('boot','device');
  if (light) document.documentElement.classList.add('ios-light');
  if (safe) {
    document.documentElement.classList.add('safe-mode');
    var note = document.getElementById('state');
    if (note) note.textContent = 'Safe mode: a previous model session ended unexpectedly. Talk stays light; helpers are off.';
    var banner=document.getElementById('safe-model-banner');if(banner)banner.hidden=false;
  }
  // Crash honesty: the old guard marked the boot clean after 8 seconds,
  // so a tab iOS killed at 30 seconds beside a resident model counted as
  // a clean exit and safe mode never engaged; the kill loop ran forever.
  // Now the boot stays unclean while the page lives, refreshed as a
  // heartbeat, and only a real pagehide marks it clean. A kill leaves an
  // unclean recent boot behind, two in a row engage safe mode, and safe
  // mode still lets every layer load on its tap, just never on its own.
  window.addEventListener('pagehide', function (event) {
    window.__zerefRecordModelProfile(event.persisted?'pagehide_cached':'pagehide','device'); save(true);
  });
  window.addEventListener('pageshow',function(event){
    if(!event.persisted)return;
    profile.bfcacheRestoreCount++;
    // BFCache restoration is the original document, not a reload.
    save(false);
    window.__zerefRecordModelProfile('pageshow_cached','device');
  });
  function recordNavigationComplete(){
    // loadEventEnd is unavailable until the load event has returned.
    setTimeout(function(){window.__zerefRecordModelProfile('navigation_load_complete','device')},0);
  }
  if(document.readyState==='complete')recordNavigationComplete();
  else window.addEventListener('load',recordNavigationComplete,{once:true});
  if(document.addEventListener)document.addEventListener('visibilitychange',function(){
    window.__zerefRecordModelProfile(document.hidden?'hidden':'visible','device');
  });
  var profileDetail=document.getElementById('device-profile-read');
  var profileText=document.getElementById('device-profile-receipt');
  var profileIntro=profileText&&profileText.textContent;
  function renderProfileReceipt(){
    if(profileDetail?.open&&profileText)profileText.textContent=profileIntro+
      '\n\nLocal load and refresh receipt (copy after phone test; physical process RAM is unavailable in Safari):\n'+
      JSON.stringify(window.__zerefReadDeviceProfile(),null,2);
  }
  if(profileDetail)profileDetail.addEventListener('toggle',renderProfileReceipt);
  window.addEventListener('zeref-device-profile-change',renderProfileReceipt);
  setInterval(function () { if (!document.hidden) save(false); }, 15000);
  // One group per need. Bounded resident: a layer joins only when its tab
  // or composer is actually used, never all seven at idle on a phone.
  var groups = {
    presence: ['talking-presence.mjs?v=devicewire1'],
    models: ['onyxx-models.mjs?v=devicewire1-profile2-repair1-units3-micro1-budget1-empty1-cloudturn3-auth2-body1-cf1-sense1-publicctx1-private1-sourceage1-sensorcloud1-tutor4-bodybio1-clue1-intent1-pinwire1-activity1'],
    settings: ['onyxx-device-compute.mjs?v=devicewire1-study1-face1'],
    providers: ['onyxx-providers.mjs?v=talkfix1-teacher1-gateway1-byok5-persistent-auth2-cf1-publicctx1-private1-sensorcloud1-tutor4-clue1-intent1-pinwire1-activity1'],
    memory: ['zeref-brain/git-sync-ui.mjs?v=talkfix1'],
    math: ['onyxx-sender.mjs?v=senses3-bio-sourceage1-bodybio1', 'onyxx-ledger.js?v=sections1'],
    ledger: ['onyxx-ledger.js?v=sections1'],
    zeref: ['onyxx-sender.mjs?v=senses3-bio-sourceage1-bodybio1', 'moonwraith/lazy-panel.mjs?v=atlas2']
  };
  var loaded = {};
  function loadGroup(name) {
    if (loaded[name] || !groups[name]) return;
    if (safe && name==='models' && !window.__zerefAllowSmallHelperOnce) return;
    loaded[name] = true;
    groups[name].forEach(function (src) { import('./' + src).catch(function () { /* tab stays usable */ }); });
  }
  window.__zerefLoadGroup = loadGroup;
  // Only restore the explicitly saved device-help preference. Default-off
  // visitors never load the auxiliary worker module on first paint.
  function restoreDeviceHelp(){try{if(!safe&&!document.hidden&&!window.__zerefPeakBusy&&JSON.parse(localStorage.getItem('zeref-device-compute-v1')||'null')?.enabled===true)loadGroup('settings')}catch{}}
  setTimeout(restoreDeviceHelp,3000);
  if(typeof document.addEventListener==='function')document.addEventListener('visibilitychange',restoreDeviceHelp);
  var tabGroups = { 'tab-settings': 'settings', 'tab-math': 'math', 'tab-zeref': 'zeref', 'tab-info': 'ledger' };
  Object.keys(tabGroups).forEach(function (id) {
    var t = document.getElementById(id);
    if (t) t.addEventListener('click', function () { loadGroup(tabGroups[id]); }, { once: true });
  });
  [['model-shelf-settings','models'],['advanced-providers','providers'],['advanced-memory','memory']].forEach(function (pair) {
    var detail = document.getElementById(pair[0]);
    if (detail) detail.addEventListener('toggle', function () { if (detail.open) loadGroup(pair[1]); });
  });
  // A visible shortcut for the cloud provider. The exact same lazy provider
  // module owns profiles/consent. This is configuration only: no token
  // migration, no teacher activation, no generation and no page reload.
  var cloudSetup=document.getElementById('settings-cloudflare-setup');
  var cloudSetupStatus=document.getElementById('settings-cloudflare-status');
  if(cloudSetup)cloudSetup.addEventListener('click',async function(){
    cloudSetup.disabled=true;
    var detail=document.getElementById('advanced-providers');
    if(detail)detail.open=true;
    if(cloudSetupStatus)cloudSetupStatus.textContent='Opening Cloudflare connection settings…';
    try{
      await import('./'+groups.providers[0]);
      var select=document.getElementById('provider-select');
      if(!select||!Array.from(select.options).some(function(option){return option.value==='cloudflare-workers-ai';}))throw Error('Cloudflare controls unavailable');
      if(select.value!=='cloudflare-workers-ai'){select.value='cloudflare-workers-ai';select.dispatchEvent(new Event('change'));}
      if(cloudSetupStatus)cloudSetupStatus.textContent='Cloudflare setup open. Add your own account ID and scoped token, then test the connection.';
      select.scrollIntoView({block:'center',behavior:'smooth'});
      select.focus({preventScroll:true});
    }catch(error){
      if(cloudSetupStatus)cloudSetupStatus.textContent='Cloudflare controls did not load. Open the latest site in Safari again; do not clear app storage.';
      var status=document.getElementById('provider-status');
      if(status)status.textContent='Cloudflare setup not loaded. Reopen the latest site; saved memory is unchanged.';
    }finally{cloudSetup.disabled=false;}
  });
  var recover = document.getElementById('safe-small-model');
  if(recover)recover.addEventListener('click',function(){window.__zerefAllowSmallHelperOnce=true;var t=document.getElementById('tab-settings');if(t)t.click();var shelf=document.getElementById('model-shelf-settings');if(shelf)shelf.open=true;loadGroup('models')});
  var msg = document.getElementById('msg');
  if (msg && !safe) msg.addEventListener('focus', function () {
    // Presence is a layer beside the composer, never a peak beside a
    // resident model: if a model is already loaded when the composer is
    // first focused, presence waits for a later focus with no model up.
    if (window.__zerefModelResident || window.__zerefPeakBusy) return;
    loadGroup('presence');
  });
  // Tiny shared HER54 host only: the one second DERIVED microclock does
  // not load a model, allocate a second mouth, fetch, or request sensors.
  // Safe mode and hidden pages do not start it; the host owns pause/resume.
  var microHostRequested=false;
  function loadMicroHost(){
    if(microHostRequested||safe||document.hidden||window.__zerefPeakBusy)return;
    microHostRequested=true;
    import('./her54-runtime-host.mjs?v=units3-micro1-bio1-body1-sense1-private1-sourceage1-sensorcloud1-bodybio1').catch(function(){microHostRequested=false;});
  }
  if(!safe){
    setTimeout(loadMicroHost,2500);
    if (typeof document.addEventListener==='function') document.addEventListener('visibilitychange',loadMicroHost);
  }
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
