// One-shot local adapter of the existing Beast Box classifier.
// Reuse the active camera and exclusive model governor; never request camera
// permission here, never run alongside a native/borrowed model, never persist.
import {validateSelectedVision} from './vision-evidence.mjs?v=1';
let selected=false;
let pending=false,reason='off',estimate=null,epoch=0,abort=null,lease=false,peak=false;
const video=()=>document.getElementById('senses-preview');
function cameraUsable(){
 const v=video(),track=v?.srcObject?.getVideoTracks?.()[0];
 return !!(v&&track&&track.readyState==='live'&&track.enabled===true&&!track.muted&&!document.hidden&&!window.__zerefPrivateDeletionActive);
}
const supported=()=>!!(window.Worker&&window.OffscreenCanvas&&window.crypto?.subtle&&window.ImageData);
function notify(){window.dispatchEvent(new CustomEvent('zeref-local-vision-state'));}
function release(){
 if(lease){lease=false;window.__zerefClearModelPeak?.('vision-classifier');}
 if(peak){peak=false;window.__zerefSetPeakBusy?.(false);}
}
export function getLocalVisionStatus(){
 const fresh=cameraUsable()&&estimate&&Date.now()-estimate.atMs>=0&&Date.now()-estimate.atMs<=15000?estimate:null;
 if(!fresh&&estimate){estimate=null;selected=false;reason='estimate expired';}
 return {pending,state:reason,selected:selected&&!!fresh,summary:fresh,cameraActive:cameraUsable(),supported:supported(),
  modelBusy:!peak&&(window.__zerefPeakBusy===true||window.__zerefModelResident===true||window.__zerefLocalModel?.active===true)};
}
export function stopLocalVision(){
 epoch++;abort?.abort();estimate=null;selected=false;reason='off';if(!pending)release();notify();
}
export async function scanLocalVision(){
 const state=getLocalVisionStatus();
 if(pending||!state.supported||!state.cameraActive||state.modelBusy||document.hidden||navigator.userActivation?.isActive===false)return state;
 if(window.__zerefSafeMode===true){reason='Classifier off in device safe mode';notify();return getLocalVisionStatus();}
 const session=++epoch;pending=true;estimate=null;selected=false;reason='checking device model slot';abort=new AbortController();
 peak=true;window.__zerefSetPeakBusy?.(true);notify();
 try{
  const ok=typeof window.__zerefAcquireModelLease!=='function'||await window.__zerefAcquireModelLease('vision-classifier');
  if(!ok){reason='Another tab holds the model slot';return getLocalVisionStatus();}
  lease=true;
  if(epoch!==session||!cameraUsable())return getLocalVisionStatus();
  window.__zerefMarkModelPeak?.('vision-classifier','efficientnet-lite0');
  const {classifyOneFrame}=await import('./vision-classifier.mjs?v=1');
  if(epoch!==session||!cameraUsable())return getLocalVisionStatus();
  const result=await classifyOneFrame({source:video,allowed:()=>session===epoch&&cameraUsable(),consent:true,signal:abort.signal,
   onState:s=>{if(epoch===session){reason=s;notify();}}});
  if(epoch===session&&cameraUsable()){
   estimate=result;reason=result?'local category estimate, explicit use only':'no reliable category';
  }
 }catch{if(epoch===session)reason='Local classifier unavailable';}
 finally{abort=null;pending=false;release();notify();}
 return getLocalVisionStatus();
}
// Only the Permissions ask button arms the current, still-fresh estimate.
export function selectLocalVision(){
 if(navigator.userActivation?.isActive===false||!getLocalVisionStatus().summary)return false;
 selected=true;notify();return true;
}
export function hasSelectedLocalVision(){
 return getLocalVisionStatus().selected===true;
}
export function takeSelectedLocalVision(){
 const state=getLocalVisionStatus();
 if(!state.selected||!state.summary)return null;
 const value=Object.freeze({...state.summary,selected:true});
 selected=false;estimate=null;reason='estimate consumed';notify();
 return validateSelectedVision(value)?value:null;
}
if(typeof window!=='undefined'){
 window.addEventListener('zeref-senses-state',()=>{if(!cameraUsable()&&(pending||estimate))stopLocalVision();});
 window.addEventListener('pagehide',stopLocalVision);
 document.addEventListener('zeref-body-revoke',stopLocalVision);
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&(pending||estimate))stopLocalVision();});
}
