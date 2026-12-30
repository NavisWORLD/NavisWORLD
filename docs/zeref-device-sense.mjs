// Existing numeric sensor meanings only. A fresh opted-in summary may
// enter the shared HER54 adapter; it is not a new trained cond62 channel.
const finite = (x) => Number.isFinite(x);
const age = (now,at,max) => finite(now) && finite(at) && now-at>=0 && now-at<=max ? now-at : null;
const sightKeys = ['brightness','hue','motion','gazeX','gazeY'];
const soundKeys = ['loudness','pitchHz'];
function numericBlock(value, keys) {
  if (!value || value.label!=='MEASURED' || !keys.every(k=>finite(value[k]))) return null;
  return Object.fromEntries([['label','MEASURED'], ...keys.map(k=>[k,value[k]])]);
}
export function selectFreshDeviceSenses(sender, call, now=Date.now(), senderStatus=null, callSight=null) {
  const senderAge=age(now,sender?.updatedAt,5000);
  const s=senderAge!==null ? sender?.summary : null;
  const senderSight=s?.optin?.sight===true && senderStatus?.sight?.active===true && senderStatus?.sight?.fresh===true ? numericBlock(s.sight,sightKeys) : null;
  const callSightAge=age(now,callSight?.updatedAt,3000);
  const liveCallSight=callSightAge!==null ? numericBlock(callSight,sightKeys) : null;
  const useCallSight=Boolean(liveCallSight && (!senderSight || callSightAge<=senderAge));
  const sight=useCallSight ? liveCallSight : senderSight;
  // Optional local-only details are fresh only with the active channel.
  // They are textual grounding, never new trained cond62 slots or a public sensor export.
  const detail=useCallSight?callSight:senderStatus?.sight?.picture;
  const detailAt=useCallSight?callSight?.updatedAt:detail?.at;
  if(sight && age(now,detailAt,useCallSight?3000:5000)!==null && finite(detail?.saturation) && detail.saturation>=0 && detail.saturation<=1){
    sight.saturation=detail.saturation;
    sight.motionObserved=detail.motionObserved===true;
  }
  const senderSound=s?.optin?.sound===true && senderStatus?.sound?.active===true && senderStatus?.sound?.fresh===true ? numericBlock(s.sound,soundKeys) : null;
  const callAge=age(now,call?.updatedAt,3000);
  const callSound=callAge!==null ? numericBlock(call,soundKeys) : null;
  const useCall=Boolean(callSound && (!senderSound || callAge<=senderAge));
  const sound=useCall ? callSound : senderSound;
  const summary=sight||sound ? {schema:'beastbox-onyxx-sensors-v1',sight,sound,world:null,optin:{sight:!!sight,sound:!!sound}} : null;
  return {summary,receipt:{schema:'zeref-device-sense-adapter/v1',label:'DERIVED',captured_at_ms:now,sight:{source:sight?(useCallSight?'opted-in Call camera':'opted-in Onyxx browser'):'absent',label:sight?'MEASURED':'ABSENT',age_s:sight&&useCallSight?callSightAge/1000:null,publication_age_s:sight&&!useCallSight?senderAge/1000:null,source_fresh_at_use:!!sight},
    sound:{source:sound?(useCall?'opted-in Call mic window':'opted-in Onyxx browser'):'absent',label:sound?'MEASURED':'ABSENT',age_s:sound&&useCall?callAge/1000:null,publication_age_s:sound&&!useCall?senderAge/1000:null,source_fresh_at_use:!!sound},
    mapping:'Existing HER54 adapter only: sight brightness/hue/motion/gazeX/gazeY and sound loudness enter HER54 body observations 12-17; pitch is HER54 coordinate 18 and is replaced by Spark at direct cond62 export. Fresh numeric summaries also ground ordinary Talk/Call context; no new trained slots or measured-conditioned superiority claimed.'}};
}
