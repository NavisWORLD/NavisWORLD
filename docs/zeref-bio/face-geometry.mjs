const finite=x=>typeof x==='number'&&Number.isFinite(x);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
// CST upper/lower AU geometry (emotional_state_api.py, get_action_units).
// Do not infer deception, authenticity, mood, medical state or identity.
const U=[['browInnerUp'],['browOuterUpLeft','browOuterUpRight'],['browDownLeft','browDownRight'],['eyeWideLeft','eyeWideRight'],['cheekSquintLeft','cheekSquintRight'],['eyeSquintLeft','eyeSquintRight']];
const L=[['mouthSmileLeft','mouthSmileRight'],['mouthFrownLeft','mouthFrownRight'],['jawOpen'],['mouthStretchLeft','mouthStretchRight'],['mouthPressLeft','mouthPressRight']];
export function geometricPhase(blendshapes,{consent=false,ageMs=null,previous=null,atMs=null}={}){
 if(consent!==true||!finite(ageMs)||ageMs<0||ageMs>1500||!blendshapes||!finite(atMs))return null;
 const avg=keys=>keys.every(k=>finite(blendshapes[k])&&blendshapes[k]>=0&&blendshapes[k]<=1)?keys.reduce((s,k)=>s+blendshapes[k],0)/keys.length:null;
 const u=U.map(avg),l=L.map(avg);if([...u,...l].includes(null))return null;
 const upper=Math.hypot(...u),lower=Math.hypot(...l);if(upper+lower<.001)return null;
 const phase=Math.atan2(upper,lower),dt=previous&&finite(previous.atMs)?(atMs-previous.atMs)/1000:null;
 return {label:'ESTIMATE',meaning:'geometric blendshape ratio only',upper,lower,phaseRad:phase,phaseUnit:2*phase/Math.PI,atMs,
  phaseRateRadS:dt!==null&&dt>=.1&&dt<=1.5&&finite(previous.phaseRad)?clamp((phase-previous.phaseRad)/dt,-Math.PI*5,Math.PI*5):null};
}
