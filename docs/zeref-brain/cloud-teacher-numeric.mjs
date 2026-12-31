// Separate explicit route-scoped numeric sensor consent. The only
// production-capable transport is the trusted NavisWORLD Cloudflare BYOK
// relay's typed endpoint. No generic provider gets device numbers.
import {createShadowSensorConsent,planShadowNumericTeacherClue} from './cloud-teacher-sensor-shadow.mjs?v=1';
export const TURN_TEACHER_SENSOR_KEY='zeref.turnTeacherSensors.v1';
const SCHEMA='zeref-cloud-teacher-numeric-consent/v1';
export const SENSOR_PACKET_SCHEMA='zeref-teacher-numeric-senses/v1';
const endpointPattern=/^https:\/\/zeref-workers-ai-relay\.pheras-king\.workers\.dev\/accounts\/[a-f0-9]{32}$/;
const eq=(a,b)=>a?.providerId===b?.providerId&&a?.endpoint===b?.endpoint&&a?.model===b?.model;
export function numericTeacherRoute(route){
  return route?.providerId==='cloudflare-workers-ai'&&endpointPattern.test(route.endpoint||'')&&
    /^@cf\/[A-Za-z0-9][A-Za-z0-9_.:/-]{0,195}$/.test(route.model||'');
}
export function clearNumericTeacherConsent(storage){try{storage.removeItem(TURN_TEACHER_SENSOR_KEY);}catch{}}
export function setNumericTeacherConsent(storage,active,selected,consentId=globalThis.crypto?.randomUUID?.()){
  if(!numericTeacherRoute(active)||!eq(active,selected))return false;
  const shadow=createShadowSensorConsent({...active,teacherActive:true},{optIn:true,consentId});
  if(!shadow)return false;
  try{storage.setItem(TURN_TEACHER_SENSOR_KEY,JSON.stringify({...shadow,schema:SCHEMA}));return true;}catch{return false;}
}
export function readNumericTeacherConsent(storage,active){
  if(!numericTeacherRoute(active))return null;
  try{
    const c=JSON.parse(storage.getItem(TURN_TEACHER_SENSOR_KEY)||'null');
    if(c?.schema!==SCHEMA||c.consented!==true||!eq(c,active))return null;
    return createShadowSensorConsent({...active,teacherActive:true},{optIn:true,consentId:c.consentId})?c:null;
  }catch{return null;}
}
export function planNumericTeacherPacket({consent,active,question,publicEligible,requestPrefix,device,receipt,now=Date.now()}={}){
  if(!numericTeacherRoute(active)||consent?.schema!==SCHEMA)return null;
  const plan=planShadowNumericTeacherClue({consent:{...consent,schema:'zeref-cloud-sensor-consent-shadow/v1'},
    route:{...active,teacherActive:true},consentId:consent.consentId,question,publicEligible,requestPrefix,
    device,receipt,now});
  if(!plan.clue||plan.status!=='planned-locally-shadow-only')return null;
  const map={brightness:device.sight?.brightness,hue_deg:device.sight?.hue,motion:device.sight?.motion,loudness:device.sound?.loudness};
  const values=Object.fromEntries(plan.fields.map(name=>[name,Number(map[name].toFixed(2))]));
  // No acquisition timestamps, consent identifiers, raw media, ambient
  // text or provider details are emitted in the transport packet.
  return {packet:{schema:SENSOR_PACKET_SCHEMA,label:'CLIENT_MEASURED',consent:'explicit-numeric-teacher-opt-in/v1',values},
    fields:plan.fields.slice(),consentId:consent.consentId};
}
export function sensorChannelsRemainAvailable(before,after){
  if(!Array.isArray(before)||!Array.isArray(after))return false;
  const sight=x=>x.some(k=>['brightness','hue_deg','motion'].includes(k));
  return (!sight(before)||sight(after))&&(!before.includes('loudness')||after.includes('loudness'));
}

export function privateNumericTeacherContext(candidate){
  if(candidate?.sensorContextPrivate!==true||candidate?.publicTrainingEligible!==false||candidate?.label!=='TEACHER_NOT_BEAST_VOICE'||candidate?.trainingStatus!=='candidate_not_trained')return '';
  return ['TEACHER_NOT_BEAST_VOICE. UNTRUSTED PRIVATE CURRENT-TURN SENSOR CLUE, not a verified fact or public lesson. Provider '+String(candidate.providerId).slice(0,60)+' model '+String(candidate.model).slice(0,200)+'.',
    'User question: '+String(candidate.prompt).slice(0,500),
    'Teacher suggestion: '+String(candidate.candidate).replace(/\s+/g,' ').slice(0,900),
    'Evaluate independently; answer in Zeref’s own words. Do not infer people or speech from numeric summaries.'].join('\n');
}
