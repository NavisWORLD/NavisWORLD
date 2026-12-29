// Zeref's motion is a view of existing receipts, not a sensor or a new
// learning path. No model calls, network requests, audio, timers per frame,
// random movement, or persistent owner data. All math here is DERIVED.
const PUBLIC_MAX_MS = 900000;
const TURN_MAX_MS = 120000;
const DIARY_MAX_MS = 5400000;
const SPARK_MAX_MS = 480000;
const HEX = /^[0-9a-f]{64}$/;
const MAX_SKEW_MS = 5000;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const finite = x => typeof x === 'number' && Number.isFinite(x);
const bounded = (x, lo = 0, hi = 1) => finite(x) && x >= lo && x <= hi;
const timestamp = x => finite(x) ? x : typeof x === 'string' ? Date.parse(x) : NaN;
const validVec = (x, n) => Array.isArray(x) && x.length === n && x.every(v => bounded(v, -1, 1));
const validMask = (x, n) => Array.isArray(x) && x.length === n && x.every(v => typeof v === 'boolean');
const rms = xs => Math.sqrt(xs.reduce((n, x) => n + x*x, 0) / xs.length);
const age = (at, now) => finite(at) && at <= now + MAX_SKEW_MS ? Math.max(0, now - at) : Infinity;
const hash = x => typeof x === 'string' && HEX.test(x) ? x : null;
const count = xs => xs.filter(Boolean).length;
function validPublicPair(meta, cycle) {
  if (!meta || !cycle || meta.schema !== 'zeref-onyxx-live-meta/v1'
    || cycle.schema !== 'zeref-onyxx-layer-cycle/v1' || cycle.chain_verified !== true
    || !Number.isInteger(meta.tick) || !Number.isInteger(meta.chain_seq)
    || meta.tick !== cycle.tick || meta.chain_seq !== cycle.chain_seq
    || !hash(meta.chain_head) || meta.chain_head !== cycle.chain_head
    || !validVec(cycle.her54?.output_condition54, 54)) return false;
  const mp = timestamp(meta.generated_at_utc), cp = timestamp(cycle.generated_at_utc);
  const a = meta.her54?.energy_measured, b = cycle.her54?.energy_measured;
  const mx = meta.her54?.condition54_max_abs;
  return finite(mp) && finite(cp) && Math.abs(mp - cp) <= 120000
    && bounded(a) && bounded(b) && Math.abs(a-b) <= 1e-9
    && bounded(mx) && Math.abs(mx - Math.max(...cycle.her54.output_condition54.map(Math.abs))) <= 1e-9;
}
function publicCond(meta, elapsed) {
  const c = meta?.cond62;
  if (!validVec(c?.vector62, 62) || !validMask(c?.present_mask, 62)
      || c.width !== 62 || c.schema !== 'beastbox-cond62/v1') return null;
  const mask = c.present_mask.slice();
  const keys = [['dyn12',0,12,900],['her54_body',12,6,900],['spark_state',18,12,480],
    ['spark_derivative',30,12,480],['respark',42,12,480],['step',54,8,900]];
  let derivative = null;
  const expires = [];
  for (const [key, start, width, limit] of keys) {
    const b = c.blocks?.[key];
    for (let i=0; i<width; i++) {
      const old = key === 'step' && finite(b?.slot_ages_seconds?.[i])
        ? b.slot_ages_seconds[i] : b?.age_seconds;
      const max = key === 'step' && i >= 2 && i <= 6 ? 480 : limit;
      const good = finite(old) && old >= 0 && old + elapsed / 1000 <= max;
      mask[start+i] = mask[start+i] && b?.applied === true && b?.mask?.[i] === true && good;
      if (mask[start+i]) expires.push(max*1000-old*1000-elapsed);
    }
    if (key === 'spark_derivative') {
      const values = c.vector62.slice(start,start+width).filter((_,i) => mask[start+i]);
      if (values.length) derivative = rms(values);
    }
  }
  return { atReceipt: count(c.present_mask), current: count(mask), derivative,
    derivativePresent: count(mask.slice(30,42)), sha256: hash(c.vector_sha256),
    expireInMs: expires.length ? Math.min(...expires) : null };
}
function turnCondition(turn) {
  const c = turn?.cond62;
  const m = c?.presentMask ?? c?.present_mask;
  if (!validMask(m,62) || !validVec(c?.vector62,62)) return null;
  // The breath animation uses this completed turn's actual HER54. These
  // mask counts describe that turn only; without per-slot source ages,
  // they are not today's/current sensor readings.
  return { atReceipt: count(m), current: null, derivative: null, derivativePresent: 0,
    sha256: hash(c.vectorSha256 ?? c.vector_sha256) };
}
function localTurnState(snapshot) {
  const state = snapshot?.state;
  if (!Array.isArray(state) || state.length !== 54 || !Number.isInteger(snapshot?.tick) || snapshot.tick < 0
    || !state.every(value => value === null || bounded(value,-1,1))) return null;
  const mask = state.map(value => value !== null);
  const observed = count(mask);
  if (!observed || (observed < 54 || snapshot.observed !== undefined) && snapshot.observed !== observed) return null;
  // Match the browser mouth's bounded numerical representation. Unknown
  // software coordinates remain absent in the mask; zero is visual math,
  // not an invented sensor value or a claim of current device freshness.
  return { vector: state.map(value => value === null ? 0 : value), observed,
    mask: mask.map(Number).join('') };
}
const MOOD_COLOR = Object.freeze({
  curious: '#b8a2f8', calm: '#a5dcef', sleepy: '#8da5d1', playful: '#f3b3df',
  restless: '#f7c08b', focused: '#c5b5fa', quiet: '#a7b9d6',
});
export function buildAvatarReceipt({ meta, cycle, liveCard, diary, turn, previous, nowMs=Date.now() } = {}) {
  if (!finite(nowMs)) nowMs = Date.now();
  const paired = validPublicPair(meta,cycle);
  const publicAt = paired ? timestamp(meta.generated_at_utc) : NaN;
  const publicAge = age(publicAt,nowMs), publicFresh = paired && publicAge <= PUBLIC_MAX_MS;
  const turnAt = timestamp(turn?.atMs);
  const turnAge = age(turnAt,nowMs);
  const turnState = localTurnState(turn?.her54);
  const turnFresh = turnState && turnAge <= TURN_MAX_MS;
  const state = turnFresh ? turnState.vector : publicFresh ? cycle.her54.output_condition54 : null;
  const source = turnFresh ? 'local completed native Talk turn' : publicFresh ? 'verified public Onyxx cycle' : null;
  const sourceAgeMs = turnFresh ? turnAge : publicFresh ? publicAge : null;
  const fresh = Boolean(state);
  const status = fresh ? 'FRESH' : (paired || turnState) ? 'STALE' : 'ABSENT';
  const publicEnergy = publicFresh ? cycle.her54.energy_measured : null;
  // HER54 energy_readout is a simulation metric, not a body temperature.
  // If the local turn does not publish that metric, compute only RMS of
  // its own explicit state and do not impute an energy measurement.
  const energy = !turnFresh && publicFresh ? publicEnergy : null;
  const stateRms = state ? rms(state) : null;
  const ent = publicFresh && bounded(cycle.her54.entropy54,0,Math.log(54)+1e-7)
    ? clamp(cycle.her54.entropy54/Math.log(54),0,1) : null;
  const previousEntropy = previous?.sources?.entropyNormalized;
  const newEntropySample = previous?.sources?.publicTick !== meta?.tick;
  const entropyRise = ent !== null && bounded(previousEntropy) && newEntropySample
    && previous?.status === 'FRESH' ? clamp(ent - previousEntropy,0,1) : null;
  // A same-tick repeat cannot manufacture a second entropy spike. Keep the
  // already-derived rise packet until its actual source expires.
  const heldEntropyRise = entropyRise !== null ? entropyRise
    : publicFresh && !newEntropySample && bounded(previous?.sources?.entropyRise)
      ? previous.sources.entropyRise : null;
  const localNovelty = turnFresh && bounded(turn.novelty?.score)
      && Number.isInteger(turn.novelty?.comparedAgainst) && turn.novelty.comparedAgainst > 0;
  const novelty = localNovelty ? turn.novelty.score
    : publicFresh && cycle.appetite?.mode === 'study'
      && cycle.appetite.novelty_slot7?.label === 'DERIVED'
      && bounded(cycle.appetite.novelty_slot7?.novelty)
      ? cycle.appetite.novelty_slot7.novelty : null;
  const noveltySource = novelty === null ? null : localNovelty
    ? 'local word-overlap receipt' : 'public Appetite study novelty';
  const pc = publicFresh ? publicCond(meta, publicAge) : null;
  const tc = turnFresh ? turnCondition(turn) : null;
  const cond = tc || pc;
  const h = turn?.hebbian;
  const growth = h?.growth ?? h;
  const verifiedDelta = turnFresh && h?.readback_verified === true && growth?.applied === true
    && bounded(growth.applied_delta_norm,0,2) && Number.isInteger(h?.turn)
    && hash(h?.sha256) ? growth.applied_delta_norm : null;
  const heart = liveCard?.heartbeat;
  const heartAt = timestamp(liveCard?.fetched_at);
  const heartTravel = age(heartAt,nowMs);
  const heartAge = finite(heart?.batch_age_seconds) && heart.batch_age_seconds >= 0
    ? heart.batch_age_seconds*1000 + heartTravel : Infinity;
  const heartFresh = heart?.state === 'CONNECTED' && typeof heart.label === 'string'
    && heart.label.startsWith('SIMULATED') && Number.isInteger(heart.recorded_tick) && heartAge <= PUBLIC_MAX_MS;
  const candidateDiary = diary ?? liveCard?.diary;
  const diaryAt = timestamp(candidateDiary?.last_tick_at);
  const diaryAge = age(diaryAt,nowMs);
  const diaryFresh = typeof candidateDiary?.label === 'string' && candidateDiary.label.startsWith('RECORDED')
    && Number.isInteger(candidateDiary.tick) && diaryAge <= DIARY_MAX_MS;
  const mood = diaryFresh && typeof candidateDiary.mood === 'string' ? candidateDiary.mood : null;
  // Colors and periods are visual mappings, never claims of subjective
  // feelings, biological breathing, or signal frequency. Unknown = null.
  const periodS = fresh ? clamp(7-2.5*stateRms-(energy===null?0:2*Math.sqrt(energy)),3,8) : null;
  const perk = fresh && (novelty!==null || heldEntropyRise!==null)
    ? clamp(Math.max(novelty??0, (heldEntropyRise??0)*4),0,1) : 0;
  const derivative = pc?.derivative ?? null;
  const tailDeg = fresh && derivative !== null ? 2+16*clamp(derivative,0,1) : 0;
  const glowOpacity = fresh && verifiedDelta !== null
    ? clamp(0.12+verifiedDelta*0.7,0.12,0.85) : 0;
  const color = mood && Object.hasOwn(MOOD_COLOR,mood) ? MOOD_COLOR[mood] : '#b8a2f8';
  const expiries = [];
  if (turnFresh) expiries.push(turnAt + TURN_MAX_MS);
  if (publicFresh) expiries.push(publicAt + PUBLIC_MAX_MS);
  if (pc?.expireInMs !== null && pc?.expireInMs !== undefined) expiries.push(nowMs+pc.expireInMs);
  if (heartFresh) expiries.push(nowMs + PUBLIC_MAX_MS-heartAge);
  if (diaryFresh) expiries.push(diaryAt + DIARY_MAX_MS);
  return {
    schema:'zeref-avatar-motion/v1', label:'DERIVED', status, source,
    sourceAgeMs, nextExpiryAtMs:expiries.length ? Math.min(...expiries) : null,
    sources:{
      stateWidth:state ? 54 : null, stateObservedCount:turnFresh?turnState.observed:publicFresh?54:null,
      localStateObservedMask:turnFresh?turnState.mask:null, stateRms, stateHash:!turnFresh&&publicFresh?hash(cycle.her54.output_condition54_sha256):null,
      localTick:turnFresh?turn.her54.tick:null, publicTick:publicFresh?meta.tick:null,
      chainSeq:publicFresh?meta.chain_seq:null, chainHead:publicFresh?meta.chain_head:null,
      publicEnergy, energyUsed:energy, entropyNormalized:ent, entropyRise:heldEntropyRise,
      novelty, noveltySource, appetiteMode:publicFresh?cycle.appetite?.mode??null:null,
      cond62AtReceipt:cond?.atReceipt??null, cond62CurrentPublic:pc?.current??null,
      cond62ReceiptSha256:cond?.sha256??null,
      sparkDerivativeRms:derivative, sparkDerivativePresent:pc?.derivativePresent??0,
      heartbeatTick:heartFresh?heart.recorded_tick:null, heartbeatLabel:heartFresh?'SIMULATED':null,
      diaryTick:diaryFresh?candidateDiary.tick:null, diaryMood:mood, diaryLabel:diaryFresh?'RECORDED':null,
      verifiedFastDelta:verifiedDelta, fastTurn:verifiedDelta!==null?h.turn:null,
      fastSha256:verifiedDelta!==null?h.sha256:null, protectedWarmth:null,
    },
    motion:{
      periodS, breathScale:fresh?0.01+0.035*stateRms:0, earPerkDeg:-10*perk,
      tailDeg, glowOpacity, glowColor:color,
      blinkPeriodS:fresh && heartFresh?5+((heart.recorded_tick%5)*0.7):null,
      blinkDelayS:fresh && heartFresh?-(heart.recorded_tick%7)*0.31:0,
    },
    notes:'Visual mapping only; body/signal values DERIVED from bounded software state. Heartbeat SIMULATED; diary RECORDED; Spark derivative SIMULATED. No biological heartbeat, protected warmth measurement, subjective feeling, or live quantum link. Historical/local turn counts are not current sensor freshness. Sparse local software coordinates are zero-masked for visual RMS only; observed mask identifies known coordinates.',
  };
}

// Small layered SVG, no filter or per-frame JS. The established Moonwraith
// raster image remains visible until this enhancement has mounted.
const SVG = `<svg class="za-art" viewBox="0 0 80 80" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
 <circle cx="40" cy="40" r="38" fill="#17132b" stroke="#65539b" stroke-width="1.4"/>
 <circle cx="40" cy="40" r="34" fill="#211a3a" opacity=".65"/>
 <g class="za-stars" fill="#d9c8f9"><path d="M13 18l1.3 3.8 3.7 1.3-3.7 1.3L13 28l-1.3-3.6L8 23.1l3.7-1.3z"/><circle cx="62" cy="18" r="1.3"/><circle cx="17" cy="57" r="1.2"/></g>
 <g class="za-tail"><path d="M53 60Q70 66 72 50Q74 39 64 43" fill="none" stroke="#0d1023" stroke-width="8" stroke-linecap="round"/><path d="M64 43Q72 40 69 49" fill="none" stroke="#a697e9" stroke-width="2.9" stroke-linecap="round"/></g>
 <g class="za-cat">
 <path d="M25 39Q13 30 10 37Q14 49 12 54L19 52 22 58 30 50M55 39Q67 30 70 37Q66 49 68 54L61 52 58 58 50 50" fill="#343054" stroke="#9282c4" stroke-width="1.25"/>
 <path d="M14 39l4 5-1 5m49-10-4 5 1 5" fill="none" stroke="#c1aef0" stroke-width="1.1"/>
 <path d="M28 45Q20 51 18 61Q25 61 29 66L33 61Q39 69 48 65L53 61 58 65Q65 56 52 46Z" fill="#121527" stroke="#5a4d85" stroke-width="1.3"/>
 <path d="M31 53Q29 61 34 65M49 54Q53 61 48 65" fill="none" stroke="#393851" stroke-width="1.2"/>
 <g class="za-left-ear"><path d="M22 33L18 12Q30 14 35 27Z" fill="#101223" stroke="#7463aa" stroke-width="1.5"/><path d="M23 27l-2-10 8 9z" fill="#936ca8"/><path d="M20 14Q15 7 20 6Q24 6 23 16" fill="#b9b0e4"/></g>
 <g class="za-right-ear"><path d="M58 33L62 12Q50 14 45 27Z" fill="#101223" stroke="#7463aa" stroke-width="1.5"/><path d="M57 27l2-10-8 9z" fill="#936ca8"/><path d="M60 14Q65 7 60 6Q56 6 57 16" fill="#b9b0e4"/></g>
 <path d="M20 31Q26 21 39 23Q54 21 60 33L62 39 59 39 64 44 60 45 59 51Q51 57 40 57Q28 57 21 51L17 46 20 44 17 39 20 38Z" fill="#0a1021" stroke="#7162a3" stroke-width="1.3"/>
 <path d="M43 27a6 6 0 1 0 2 9a5 5 0 1 1-2-9z" fill="#f0dbad"/>
 <g class="za-eyes"><ellipse cx="30.5" cy="41.5" rx="5.6" ry="6.8" fill="#ad8dff"/><ellipse cx="49.5" cy="41.5" rx="5.6" ry="6.8" fill="#ad8dff"/><ellipse cx="31" cy="42.3" rx="2.8" ry="4.4" fill="#271e49"/><ellipse cx="49" cy="42.3" rx="2.8" ry="4.4" fill="#271e49"/><circle cx="29" cy="39" r="1.5" fill="#fff6fa"/><circle cx="48" cy="39" r="1.5" fill="#fff6fa"/></g>
 <path d="M37 49q3-2 6 0l-3 2z" fill="#c5a5cf"/>
 <path class="za-mouth" d="M36 52q4 3 8 0" fill="none" stroke="#b0a5d4" stroke-width="1.5" stroke-linecap="round"/>
 </g>
 <circle class="za-state-dot" cx="68" cy="67" r="5" fill="#78819a" stroke="#17132b" stroke-width="1.6"/><path class="za-stale-mark" d="M66.1 67h3.8" stroke="#17132b" stroke-width="1.6" stroke-linecap="round"/>
 </svg>`;
const selector='[data-zeref-avatar], img.avatar, img.chat-avatar, img.call-avatar';
export function installZerefAvatar(doc=globalThis.document, win=globalThis.window) {
  if (!doc || !win || doc.documentElement.dataset.zerefAvatarInstalled) return null;
  doc.documentElement.dataset.zerefAvatarInstalled='1';
  let meta=null,cycle=null,liveCard=null,diary=null,turn=null,previous=null,timeout=0;
  const hosts = new Map();
  let latestBubble=null;
  const visible = (host, value) => { host.dataset.zaVisible=value?'1':'0'; };
  const observer = typeof win.IntersectionObserver === 'function'
    ? new win.IntersectionObserver(entries => { for (const e of entries) visible(e.target,e.isIntersecting); })
    : null;
  function mount(el, kind) {
    if (!el || el.dataset.zerefAvatarMounted==='1') return;
    if (el.matches('img') && el.closest('.za-shell')) return;
    if (el.closest('.za-shell') && !el.classList.contains('za-shell')) return;
    if (!el.matches('img') && el.querySelector('.za-shell')) return;
    let shell=el;
    let img=null;
    if (el.matches('img')) {
      img=el;
      shell=doc.createElement('span');
      el.before(shell);
      shell.append(el);
      el.dataset.zerefAvatarMounted='1';
    } else img=el.querySelector('img');
    shell.classList.add('za-shell');
    if (kind==='bubble') shell.classList.add('za-bubble');
    if (img) img.classList.add('za-fallback');
    else {
      const fallback=doc.createElement('img');
      fallback.src=new URL('zeref-moonwraith.png',import.meta.url).href;
      fallback.alt='';
      fallback.className='za-fallback';
      fallback.width=kind==='bubble'?24:48;
      fallback.height=fallback.width;
      shell.append(fallback);
    }
    shell.dataset.zerefAvatarMounted='1';
    shell.dataset.zaKind=kind || 'current';
    shell.dataset.zaStatus='ABSENT';
    shell.dataset.zaVisible='0';
    // Keep the img's original accessible text; SVG is decorative. The
    // explicit title says stale/absent instead of impersonating speech.
    shell.insertAdjacentHTML('beforeend',SVG);
    if (kind!=='bubble') {
      const label=doc.createElement('span');
      label.className='za-sr'; label.textContent='Zeref avatar: signal receipt absent.';
      shell.append(label);
    }
    hosts.set(shell,kind || 'current');
    if (observer) observer.observe(shell); else visible(shell,true);
  }
  function bubbleAvatar(message) {
    if (!message?.matches('.msg.him')) return;
    const m=message.querySelector('.meta');
    if (!m || !/^Zeref\b/.test(m.textContent.trim()) || m.querySelector('.za-shell,[data-zeref-avatar]')) return;
    const host=doc.createElement('span');
    host.className='za-bubble-host';
    host.setAttribute('aria-hidden','true');
    m.prepend(host);
    mount(host,'bubble');
    return host;
  }
  function scan(root) {
    if (!(root instanceof win.Element)) return;
    if (root.matches(selector)) mount(root,root.closest('.msg.him')?'bubble':'current');
    for(const el of root.querySelectorAll(selector)) mount(el,el.closest('.msg.him')?'bubble':'current');
    if(root.matches('.msg.him')) bubbleAvatar(root);
    for(const message of root.querySelectorAll('.msg.him')) bubbleAvatar(message);
  }
  function paint() {
    if (timeout) { win.clearTimeout(timeout);timeout=0; }
    const receipt=buildAvatarReceipt({meta,cycle,liveCard,diary,turn,previous});
    previous=receipt;
    win.__zerefAvatarReceipt=receipt;
    for(const [host,kind] of hosts) {
      if (!host.isConnected) { observer?.unobserve(host); hosts.delete(host); continue; }
      const historical=kind==='bubble' && host!==latestBubble;
      host.dataset.zaStatus=historical?'HISTORICAL':receipt.status;
      host.dataset.zaPageVisible=doc.hidden?'0':'1';
      host.title=historical?'Zeref · archived reply avatar':
        receipt.status==='FRESH'?'Zeref · DERIVED motion from '+receipt.source:
        'Zeref · '+receipt.status+' signals · avatar resting';
      const statusLabel=host.querySelector('.za-sr');
      if (statusLabel && statusLabel.textContent!==host.title) statusLabel.textContent=host.title;
      const m=receipt.motion;
      host.style.setProperty('--za-breath',(m.periodS??7)+'s');
      host.style.setProperty('--za-breath-scale',String(1+m.breathScale));
      host.style.setProperty('--za-perk',m.earPerkDeg+'deg');
      host.style.setProperty('--za-tail',m.tailDeg+'deg');
      host.style.setProperty('--za-glow-radius',String(m.glowOpacity*8)+'px');
      host.style.setProperty('--za-accent',m.glowColor+Math.round(m.glowOpacity*255).toString(16).padStart(2,'0'));
      host.style.setProperty('--za-blink',(m.blinkPeriodS??8)+'s');
      host.style.setProperty('--za-blink-delay',m.blinkDelayS+'s');
      host.dataset.zaBlink=m.blinkPeriodS!==null?'1':'0';
      host.dataset.zaTail=m.tailDeg>0?'1':'0';
    }
    doc.dispatchEvent(new win.CustomEvent('zeref-avatar-mapping',{detail:receipt}));
    // An expiry timeout is scheduled only while there is a fresh source.
    // There is no interval, animation frame loop, or hidden-tab polling.
    if (!doc.hidden && finite(receipt.nextExpiryAtMs))
      timeout=win.setTimeout(paint, Math.max(25,receipt.nextExpiryAtMs-Date.now()+25));
  }
  function publicReceipt(e) {
    const d=e.detail??{};
    if ('meta' in d || 'cycle' in d) {
      if (validPublicPair(d.meta,d.cycle)) {
        if (!meta || d.meta.tick >= meta.tick) {meta=d.meta;cycle=d.cycle;}
      } else if (!meta || (finite(d.meta?.tick) && d.meta.tick >= meta.tick)) {
        meta=null;cycle=null;
      }
    }
    if ('liveCard' in d) liveCard=d.liveCard;
    if ('diary' in d) diary=d.diary;
    paint();
  }
  function completedTurn(e) {
    const d=e.detail??{};
    // Ignore malformed or future packets; do not extend freshness falsely.
    if (!finite(d.atMs) || age(d.atMs,Date.now())>TURN_MAX_MS || (turn && d.atMs < turn.atMs)) return;
    turn=d;
    const messages=[...doc.querySelectorAll('.msg.him')];
    const last=messages.reverse().find(m=>/^Zeref\b/.test(m.querySelector('.meta')?.textContent.trim()??''));
    latestBubble=last?.querySelector('.meta .za-shell')??bubbleAvatar(last)??null;
    paint();
  }
  doc.addEventListener('zeref-avatar-public-receipt',publicReceipt);
  doc.addEventListener('zeref-avatar-receipt',completedTurn);
  doc.addEventListener('visibilitychange',paint);
  // Optional bridge to the existing already-fetched public live card.
  liveCard=win.__zerefLiveCard??null;
  scan(doc.documentElement);
  const mutation=new win.MutationObserver(records=>{
    let changed=false;
    for(const r of records) {
      if (r.addedNodes.length||r.removedNodes.length) changed=true;
      for(const n of r.addedNodes) scan(n);
    }
    // Ignore mount changes once they have been reflected. The scan never
    // revisits the log's existing history per token.
    if(changed) {
      let any=false;
      for(const node of hosts.keys()) if (!node.isConnected || !node.title) {any=true;break;}
      if(any) paint();
    }
  });
  mutation.observe(doc.body,{childList:true,subtree:true});
  paint();
  return { dispose() {
    mutation.disconnect();observer?.disconnect();win.clearTimeout(timeout);
    doc.removeEventListener('visibilitychange',paint);
    doc.removeEventListener('zeref-avatar-public-receipt',publicReceipt);
    doc.removeEventListener('zeref-avatar-receipt',completedTurn);
  }};
}
if(typeof document!=='undefined') {
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',()=>installZerefAvatar(),{once:true});
  else installZerefAvatar();
}
