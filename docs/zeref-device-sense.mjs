// Local source selection for the existing numeric HER54 sensor meanings.
// No new trained cond62 channels, no raw media, and no derived source can
// masquerade as a current device measurement.
const finite = x => Number.isFinite(x);
const age = (now,at,max) => finite(now) && finite(at) && now-at>=0 && now-at<=max ? now-at : null;
const within=(x,min,max)=>finite(x)&&x>=min&&x<=max;
const sightBounds={brightness:[0,1],hue:[0,360],motion:[0,1],gazeX:[-1,1],gazeY:[-1,1]};
const soundBounds={loudness:[0,1],pitchHz:[0,4000]};
function numericBlock(value, bounds) {
  if (!value || value.label!=='MEASURED' || !Object.entries(bounds).every(([k,[min,max]])=>within(value[k],min,max))) return null;
  return Object.fromEntries([['label','MEASURED'], ...Object.keys(bounds).map(k=>[k,value[k]])]);
}
function senderSample(sender,status,key,now) {
  const publishedAge=age(now,sender?.updatedAt,5000);
  if(publishedAge===null||sender?.summary?.optin?.[key]!==true||
     status?.[key]?.active!==true||status?.[key]?.fresh!==true) return null;
  // Publication is not acquisition: an audio tick can republish a camera
  // sample. Require its matching per-channel acquisition timestamp.
  const versioned=Object.hasOwn(sender,'sampledAt')||Object.hasOwn(status[key],'sampleAt');
  if(!versioned){
    // A cached pre-upgrade sender already validates actual sample age
    // inside getLocalSenseStatus().fresh. Its sight detail has acquisition
    // time; sound does not. Preserve that bounded source, never make up
    // an age, and prefer any competing timestamped Call measurement.
    const sampledAt=key==='sight'?status[key].picture?.at:null;
    const sampleAge=age(now,sampledAt,5000);
    if(sampledAt!==null&&sampledAt!==undefined&&(sampleAge===null||sampledAt>sender.updatedAt))return null;
    return {value:sender.summary[key],sampleAge,publishedAge,sampledAt,legacy:true};
  }
  const sampledAt=sender.sampledAt?.[key];
  const sampleAge=age(now,sampledAt,5000);
  if(sampleAge===null||sampledAt!==status[key].sampleAt||sampledAt>sender.updatedAt) return null;
  return {value:sender.summary[key],sampleAge,publishedAge,sampledAt,legacy:false};
}
export function selectFreshDeviceSenses(sender, call, now=Date.now(), senderStatus=null, callSight=null) {
  const ss=senderSample(sender,senderStatus,'sight',now);
  const senderSight=numericBlock(ss?.value,sightBounds);
  const callSightAge=age(now,callSight?.updatedAt,3000);
  const liveCallSight=callSightAge!==null ? numericBlock(callSight,sightBounds) : null;
  const useCallSight=Boolean(liveCallSight && (!senderSight || callSightAge<=(ss.sampleAge??Infinity)));
  const sight=useCallSight ? liveCallSight : senderSight;
  // Motion and chromatic tint details belong to the same actual frame.
  // Do not report motion on its first frame or a colour on achromatic data.
  const detail=useCallSight?callSight:senderStatus?.sight?.picture;
  const detailAt=useCallSight?callSight?.updatedAt:detail?.at;
  const selectedSightAt=useCallSight?callSight.updatedAt:ss?.sampledAt;
  if(sight){
    const sameFrame=finite(selectedSightAt)&&detailAt===selectedSightAt;
    sight.saturation=sameFrame&&within(detail?.saturation,0,1)?detail.saturation:null;
    sight.motionObserved=sameFrame&&detail?.motionObserved===true;
  }
  const as=senderSample(sender,senderStatus,'sound',now);
  const senderSound=numericBlock(as?.value,soundBounds);
  const callAge=age(now,call?.updatedAt,3000);
  const callSound=callAge!==null ? numericBlock(call,soundBounds) : null;
  const useCall=Boolean(callSound && (!senderSound || callAge<=(as.sampleAge??Infinity)));
  const sound=useCall ? callSound : senderSound;
  const summary=sight||sound ? {schema:'beastbox-onyxx-sensors-v1',sight,sound,world:null,optin:{sight:!!sight,sound:!!sound}} : null;
  const chromatic=!!sight&&within(sight.saturation,.15,1);
  const motion=!!sight&&sight.motionObserved===true;
  const centroid=motion&&sight.motion>0;
  const pitch=!!sound&&sound.pitchHz>0;
  const seconds=ms=>finite(ms)?ms/1000:null;
  const observationMask=[!!sight,chromatic,motion,centroid,centroid,!!sound,pitch];
  return {summary,receipt:{schema:'zeref-device-sense-adapter/v1',source_time_contract:'per-channel-acquisition/v1',label:'DERIVED',captured_at_ms:now,
    sight:{source:sight?(useCallSight?'opted-in Call camera':'opted-in Onyxx browser'):'absent',label:sight?'MEASURED':'ABSENT',age_s:sight?seconds(useCallSight?callSightAge:ss.sampleAge):null,publication_age_s:sight&&!useCallSight?seconds(ss.publishedAge):null,source_fresh_at_use:!!sight,source_time_verified:!!sight&&(useCallSight||finite(ss?.sampleAge))},
    sound:{source:sound?(useCall?'opted-in Call mic window':'opted-in Onyxx browser'):'absent',label:sound?'MEASURED':'ABSENT',age_s:sound?seconds(useCall?callAge:as.sampleAge):null,publication_age_s:sound&&!useCall?seconds(as.publishedAge):null,source_fresh_at_use:!!sound,source_time_verified:!!sound&&(useCall||finite(as?.sampleAge))},
    observation_mask_12_18:observationMask,mask_semantics:'current observation drive only; HER54 recurrent state may carry derived prior state',
    mapping:'Existing HER54 adapter only: sight brightness/hue/motion/gazeX/gazeY and sound loudness enter HER54 body observations 12-17; pitch is HER54 coordinate 18 and is replaced by Spark at direct cond62 export. Gaze coordinates are motion centroid, not eye tracking. Fresh numeric summaries also ground ordinary Talk/Call context; no new trained slots or measured-conditioned superiority claimed.'}};
}
