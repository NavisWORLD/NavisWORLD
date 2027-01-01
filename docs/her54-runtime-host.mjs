// Shared HER54 runtime host. One small module owns her 54D state so every
// mouth reads the same body: Talk pinned brain (chat.js), guest voices
// (onyxx-models.mjs), and any later surface. Before this host existed the
// runtime lived inside the guest shelf module, which on iOS loads only on
// a Models tab tap, so a pinned-brain hello on a phone got no condition54
// and failed closed. Talk now loads this host directly; it carries no
// guest shelf, no worker, and no model, so it is safe at the Talk peak.
// Values come from pollers the page already runs. A value the page does
// not have stays unavailable; nothing here invents a number.
import { createOnyxxRuntime,projectObservation } from './onyxx-physics-runtime.mjs?v=units3-micro1-body1-frame1-biofeedback1';
import {bodyFeedbackConsent,deriveBodyFeedback,bodyFeedbackReceipt,scorePrivateBodyChoice} from './zeref-bio/private-body-feedback.mjs?v=1';
import {createMicroContinuityClock,microObservation,validateMicroPublicPair} from './zeref-brain/micro-continuity.mjs?v=2-choice-body1-private1-biofeedback1';
import { selectFreshDeviceSenses } from './zeref-device-sense.mjs?v=senses3-sourceage1';

export const physicsRuntime = createOnyxxRuntime({ identity: 'bb-deada969' });

let physicsRestorePromise = null;
let lastDeviceSenseReceipt = null;
let lastTurnDeviceSenses = null;
let senseStatusReader = null,bioStatusReader=null,lastTurnPrivateBody=null,lastTurnPrivateReceipt=null;
let senseModulePromise = null;
async function prepareSenseProvider() {
  if (!senseModulePromise) senseModulePromise = import('./onyxx-sender.mjs?v=senses3-bio-sourceage1-bodybio1')
    .then(module => { senseStatusReader = module.getLocalSenseStatus || null; bioStatusReader=module.getLocalBioStatus||null; })
    .catch(() => { senseStatusReader = null; });
  await senseModulePromise;
}
function currentSenses(now=Date.now()) {
  let sender=null, call=null, status=null, callSight=null;
  try { sender=window.__zerefOnyxx || null; } catch { /* absent */ }
  try { call=window.__zerefCall?.freshAudioSummary?.() || null; } catch { /* absent */ }
  try { callSight=window.__zerefFreshCallSight?.() || null; } catch { /* absent */ }
  try { status=senseStatusReader?.() || null; } catch { /* absent */ }
  return selectFreshDeviceSenses(sender,call,now,status,callSight);
}
export function freshSenses(now=Date.now()) { return currentSenses(now).summary; }
function privateBodyAt(now=Date.now()){
 if(!bodyFeedbackConsent()||document.hidden||window.__zerefPrivateDeletionActive||!globalThis.crypto?.subtle)return null;
 return deriveBodyFeedback({consent:true,now,face:window.__zerefReadFaceStatus?.()||null,bio:bioStatusReader?.()||null});
}
async function hashPrivate(value){const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join('');}

async function restorePhysicsRuntime() {
  if (!physicsRestorePromise) {
    physicsRestorePromise = (async () => {
      try {
        const memory = await import('./zeref-brain/git-memory.mjs');
        const latest = await memory.latestPhysicsSnapshotBounded();
        if (latest && physicsRuntime.restore(latest.snapshot)) return true;
      } catch { /* runtime starts clean when no saved snapshot is available */ }
      return false;
    })();
  }
  return physicsRestorePromise;
}

// A single active Call can contribute virtual outcomes. No device control
// or memory writer is exposed to the policy.
function bodyObservation(packet=window.__zerefCallBody?.read?.()) {
  return packet ? {body:packet.outcome, bodyBias:packet.bias} : {};
}
export async function prepareRuntimeTurn(text, messageBias, body = {}) {
  await restorePhysicsRuntime();
  await prepareSenseProvider();
  const sensed=currentSenses();
  lastDeviceSenseReceipt=sensed.receipt;
  lastTurnDeviceSenses=sensed.summary ? structuredClone(sensed.summary) : null;
  const observation = {
    ...body,
    ledger: liveLedger(),
    receipt: liveReceipt(),
    card: liveCard(),
    rho: liveRho(),
    sparkStep: liveStep(),
    senses: sensed.summary,
    messageBias: Number.isFinite(messageBias) ? messageBias : null,
  };
  lastTurnPrivateBody=privateBodyAt();lastTurnPrivateReceipt=null;
  if(lastTurnPrivateBody)observation.privateBody=lastTurnPrivateBody;
  const prior=lastTurnPrivateBody?projectObservation({...observation,privateBody:null},text)[11]:null;
  const actual=lastTurnPrivateBody?projectObservation(observation,text)[11]:null;
  physicsRuntime.observe(observation, text);
  if(lastTurnPrivateBody)lastTurnPrivateReceipt=bodyFeedbackReceipt(lastTurnPrivateBody,await hashPrivate(lastTurnPrivateBody),(actual??0)-(prior??0));
  return physicsRuntime.context();
}

// A message hashed to one bias number, bounded [-1, 1], the way the
// Live Math space hashes each message into her Spark as bias. FNV-1a,
// deterministic: the same words always give the same number, and no
// randomness is ever used here.
export function hashBias(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  const hex = ('0000000' + h.toString(16)).slice(-8);
  const bias = (h / 4294967296) * 2 - 1;
  return { hex, bias: Math.round(bias * 1e6) / 1e6 };
}

// Live readers. Every value comes from a poller the page already runs:
// the ledger strip (onyxx-ledger.js), the HER54 receipt (onyxx-her54.js),
// the live card (onyxx-her54.js), the Spark timer (chat.js), and the
// opted-in senses summary (onyxx-sender.mjs). Nothing is fetched here,
// and a value the page does not have stays unavailable.
export function liveLedger() { try { return window.__zerefLiveLedger || null; } catch { return null; } }
export function liveReceipt() { try { return window.__zerefLiveReceipt || null; } catch { return null; } }
export function liveCard() { try { return window.__zerefLiveCard || null; } catch { return null; } }
export function liveStep() {
  try { if (Number.isInteger(window.__zerefWorldSparkStep)) return window.__zerefWorldSparkStep; } catch { /* fall through */ }
  const r = liveReceipt();
  if (r && Number.isInteger(r.sparkStep)) return r.sparkStep;
  const l = liveLedger();
  if (l && Number.isInteger(l.sparkStep)) return l.sparkStep;
  try { if (Number.isInteger(window.__zerefSparkStep)) return window.__zerefSparkStep; } catch { /* fall through */ }
  return null;
}
export function liveRho() {
  try { if (typeof window.__zerefRho === 'number' && isFinite(window.__zerefRho)) return window.__zerefRho; } catch { /* fall through */ }
  const l = liveLedger();
  return l && typeof l.rho === 'number' ? l.rho : null;
}

// The handle the chat script reads. Installing it here, in the small host,
// means Talk never depends on the guest shelf having loaded first.
window.__onyxxPhysicsRuntime = {
  prepareTurn(text, packet=null) {
    const hashed = hashBias(text);
    return prepareRuntimeTurn(text, hashed.bias, bodyObservation(packet));
  },
  feedback(text) {
    physicsRuntime.feedback(text);
    return physicsRuntime.context();
  },
  feedbackToken(tokenText) {
    return physicsRuntime.feedbackToken(tokenText);
  },
  snapshot() { return physicsRuntime.snapshot(); },
  freshSenses,
  // Separate cloud numeric consent may read this current source packet.
  // No permission request, no new sampling or stored history.
  prepareSenses: prepareSenseProvider,
  freshSensorPacket(now=Date.now()) {
    if(document.hidden||window.__zerefPrivateDeletionActive)return selectFreshDeviceSenses(null,null,now);
    return currentSenses(now);
  },
  // The exact opt-in snapshot that entered this turn’s recurrence. It is
  // measured at capture, not a new sensor reading at receipt time.
  turnSenses() { return lastTurnDeviceSenses ? structuredClone(lastTurnDeviceSenses) : null; },
  bodyInputs(now=Date.now()) {
    const packet=microObservation(microPair,null,liveCard(),now);
    const n=physicsRuntime.snapshot().state;
    const c=packet.condition?.slice() ?? Array(62).fill(0);
    const mask=packet.source.publicPresentMask.slice();
    for(let i=0;i<18;i++){mask[i]=Number.isFinite(n[i]);c[i]=mask[i]?n[i]:0;}
    return {n,c,mask,source:packet.source.publicVectorAtUse};
  },
  turnPrivateBodyReceipt(){return lastTurnPrivateReceipt;},
  async turnPrivateBodyChoice(base){return bodyFeedbackConsent()?scorePrivateBodyChoice(base,lastTurnPrivateBody,hashPrivate):null;},
  sensorReceipt() { return {...lastDeviceSenseReceipt,...(lastTurnPrivateReceipt?{privateBodyFeedback:lastTurnPrivateReceipt}:{}),observationNormalization:"device-unit-v1: MEASURED luma/motion/loudness already in [0,1]; tanh(value), same HER54 coordinates; legacy callers unchanged"}; },
};

// The visible document has one micro-continuity clock, independent of the
// native mouth and existing study scheduler. Keep the latest verified pair
// already delivered by Talk; there is no new network poll or sensor request.
let microPair=validateMicroPublicPair(window.__zerefVerifiedPublicPair?.meta,window.__zerefVerifiedPublicPair?.cycle);
let microReceipt=null;
export const microContinuityClock=createMicroContinuityClock({
  prepare:restorePhysicsRuntime,
  // Tiny numerical clock only may run at a separately consented exclusive face preview.
  // Native/helper residency gate stays unchanged.
  canRun:()=>!document.hidden && !window.__zerefSafeMode && !window.__zerefPrivateDeletionActive && (!window.__zerefPeakBusy || (bodyFeedbackConsent()&&window.__zerefFaceOnlyPeak?.()===true&&!window.__zerefModelResident&&!window.__zerefLocalModel?.active)),
  read:now=>{
    const sample=at=>{
      const packet=microObservation(microPair,currentSenses(at),liveCard(),at);
      Object.assign(packet.observation,bodyObservation());
      const privateBody=privateBodyAt(at);if(privateBody)packet.observation.privateBody=privateBody;
      return packet;
    };
    return {...sample(now),refresh:()=>sample(Date.now())};
  },
  advance:observation=>physicsRuntime.advanceMicro(observation),
  snapshot:()=>physicsRuntime.snapshot(),
  choiceCapabilities:()=>window.__zerefShadowChoiceCapabilities?.()||{},
  persist:async block=>{
    const {appendMemoryEvent}=await import('./zeref-brain/git-memory.mjs');
    return appendMemoryEvent({type:'her54_micro_fold',content:block,
      metadata:{source:'local_visible_her54_microclock',label:'DERIVED',trainingStatus:'experience_record',
        firstMicroIndex:block.first,lastMicroIndex:block.last,foldHead:block.head,committedHebbianTokenWrites:0}});
  },
  onReceipt:receipt=>{
    microReceipt=receipt;window.__zerefMicroContinuityReceipt=receipt;
    document.dispatchEvent(new CustomEvent('zeref-micro-continuity',{detail:receipt}));
  },
});
function microVisibility(){
  if(document.hidden||window.__zerefSafeMode||window.__zerefPrivateDeletionActive)microContinuityClock.pause();
  else microContinuityClock.start();
}
document.addEventListener('zeref-avatar-public-receipt',event=>{
  const next=validateMicroPublicPair(event.detail?.meta,event.detail?.cycle);
  if(next&&(!microPair||next.meta.tick>=microPair.meta.tick))microPair=next;
});
document.addEventListener('visibilitychange',microVisibility);
window.addEventListener('pagehide',()=>microContinuityClock.pause());
window.addEventListener('pageshow',microVisibility);
window.__onyxxPhysicsRuntime.microContinuityReceipt=()=>microReceipt;
microVisibility();
