// CST / Cory Shane Davis. Read-only counterfactual of original carried W12.
// No new state, learned gains, sensor labels or production routing. Project
// actual one-step W-dependent change onto the fixed mean direction; do not
// amplify a tiny numerical effect to force a measured native answer change.
import {recordedTransition,validSnapshot} from './lived-exchange.mjs?v=1';
export async function livedCarryShadow({snapshot,text,messageBias}){
 if(!validSnapshot(snapshot)||typeof text!=='string'||!Number.isFinite(messageBias)||Math.abs(messageBias)>1)throw Error('invalid lived shadow input');
 if(snapshot.step>=Number.MAX_SAFE_INTEGER)throw Error('lived step overflow');
 const [retained,ablated]=await Promise.all([
  recordedTransition(snapshot.state12,snapshot.weights,text,.05,snapshot.step+1,{useWeights:true}),
  recordedTransition(snapshot.state12,snapshot.weights,text,.05,snapshot.step+1,{useWeights:false})]);
 const delta=retained.state12.map((x,i)=>x-ablated.state12[i]);
 const mean=delta.reduce((a,v)=>a+v,0)/12;
 const projected=Math.max(-.05,Math.min(.05,mean));
 const candidateBias=Math.max(-1,Math.min(1,messageBias+projected));
 return {schema:'zeref-lived-carry-shadow/v1',label:'DERIVED',fromStep:snapshot.step,projection:'unamplified signed mean of retained-minus-ablated dyn12 next-state',deltaL2:Math.hypot(...delta),projected,baseBias:messageBias,candidateBias,appliedBias:candidateBias-messageBias,productionRouted:false,pinnedWeightsChanged:false,committed:false};
}
