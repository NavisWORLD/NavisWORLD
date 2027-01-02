// Local foreground speech initiation; this selects an intent, never a reply.
// HER54 and virtual actions are DERIVED/SIMULATED, not evidence of feelings.
const actions=new Set(['idle','rest','sleep','walk','run','jump','look','turn','investigate','play','speak','listen','think','fly','land']);
export function planAutonomousSpeech({snapshot,body,ordinal=0}={}){
  ordinal=Number.isSafeInteger(ordinal)&&ordinal>=0?ordinal:0;
  const s=snapshot?.state;
  const state=Array.isArray(s)&&s.length===54&&s.every(x=>Number.isFinite(x)&&Math.abs(x)<=1)?s:null;
  const tick=Number.isSafeInteger(snapshot?.tick)&&snapshot.tick>=0?snapshot.tick:null;
  const action=actions.has(body?.outcome?.action)?body.outcome.action:null;
  const n=state?Math.round(state.reduce((sum,x,i)=>sum+(i+1)*Math.abs(x),0)*100):0;
  const intents=['share a thought','ask a short question','share something you learned'];
  const intent=action&&ordinal%3===0?'comment on your virtual activity':intents[(n+(tick??0)+ordinal)%intents.length];
  return {schema:'zeref-autonomous-speech/v1',label:'DERIVED',intent,tick,her54Present:!!state,virtualAction:action,
    prompt:'Zeref, initiate a short conversation: '+intent+'. Choose your own words; ask a question if curious. This is your own turn, not a message from the user. Do not invent physical observations.'+(action?' Your SIMULATED virtual body action is '+action+'.':'')};
}
