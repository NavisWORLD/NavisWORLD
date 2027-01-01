// Uses the existing opted-in camera track; never requests a device.
function trackOf(v){return v?.srcObject?.getVideoTracks?.()[0];}
function localVideo(){return ['senses-preview','call-preview'].map(id=>document.getElementById(id)).find(v=>v&&cameraUsable(v))||null;}
function cameraUsable(v=null){
 if(!v)v=['senses-preview','call-preview'].map(id=>document.getElementById(id)).find(x=>{const t=trackOf(x);return t?.readyState==='live'&&t.enabled&&!t.muted;})||null;
 const track=trackOf(v);
 return !!(v&&track&&track.readyState==='live'&&track.enabled===true&&!track.muted&&!document.hidden);
}
// A separately opted-in detector allocation, never co-resident with a mouth.
// It is released on camera stop, hidden page, error or explicit Stop.
let facePreview=null,faceStarting=false,faceEpoch=0,faceReason='off',facePeak=false,faceLease=false;
function faceNotify(){window.dispatchEvent(new CustomEvent('zeref-face-mapping-state'));}
function faceRelease(){
 if(faceLease){faceLease=false;window.__zerefClearModelPeak?.('face-mapping');}
 if(facePeak){facePeak=false;window.__zerefSetPeakBusy?.(false);}
}
export function getLocalFaceStatus(){
 const f=facePreview?.status();
 return {...(f||{active:false,state:faceReason,summary:null,label:'ABSENT'}),starting:faceStarting,cameraActive:cameraUsable(),
  supported:!!(window.Worker&&window.OffscreenCanvas&&window.crypto?.subtle&&window.ImageData),
  modelBusy:!facePeak&&(window.__zerefPeakBusy===true||window.__zerefModelResident===true||window.__zerefLocalModel?.active===true)};
}
export async function setLocalFace(on){
 if(!on){faceEpoch++;faceReason='off';if(facePreview){const p=facePreview;p.stop();facePreview=null;}
   else if(!faceStarting)faceRelease();faceNotify();return getLocalFaceStatus();}
 const current=getLocalFaceStatus();
 if(faceStarting||current.active||!current.supported||!current.cameraActive||current.modelBusy||document.hidden||navigator.userActivation?.isActive===false)
   return current;
 if(window.__zerefSafeMode===true){faceReason='Detector off in device safe mode';faceNotify();return getLocalFaceStatus();}
 const epoch=++faceEpoch;faceStarting=true;faceReason='checking device model slot';facePeak=true;window.__zerefSetPeakBusy?.(true);faceNotify();
 try{
  const leased=typeof window.__zerefAcquireModelLease!=='function'||await window.__zerefAcquireModelLease('face-mapping');
  if(!leased){faceReason='Another tab holds the model slot';return getLocalFaceStatus();}
  faceLease=true;
  if(epoch!==faceEpoch||!cameraUsable()||document.hidden)return getLocalFaceStatus();
  window.__zerefMarkModelPeak?.('face-mapping','mediapipe-0.10.21');
  const {createFaceMappingPreview}=await import('./face-landmark-runtime.mjs?v=1');
  if(epoch!==faceEpoch||!cameraUsable()||document.hidden)return getLocalFaceStatus();
  const video=localVideo(),track=trackOf(video);
  const p=createFaceMappingPreview({video:()=>video,allowed:()=>!!video&&cameraUsable(video)&&trackOf(video)===track,onChange:status=>{faceReason=status.state;faceNotify();},
   onReleased:()=>{faceRelease();if(facePreview===p)facePreview=null;}});
  facePreview=p;await p.start(true);
 }catch{faceReason='Local face mapping unavailable';}
 finally{faceStarting=false;if(!facePreview?.status().active)faceRelease();faceNotify();}
 return getLocalFaceStatus();
}
// The sender clears its existing track before publishing this event on revoke.
if(typeof window!=='undefined'){
window.addEventListener?.('zeref-senses-state',()=>{if(!cameraUsable()&&(facePreview||faceStarting))void setLocalFace(false);});
window.addEventListener?.('pagehide',()=>{void setLocalFace(false);});
window.__zerefStopFaceMapping=()=>setLocalFace(false);
window.__zerefReadFaceStatus=()=>getLocalFaceStatus();
window.__zerefFaceOnlyPeak=()=>facePeak===true&&faceLease===true&&facePreview?.status()?.summary!=null;
}
