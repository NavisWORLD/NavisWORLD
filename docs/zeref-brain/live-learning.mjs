import { cooperativePressure } from './cooperative-teacher.mjs?v=1';
import { chooseOuterAction } from './outer-choice.mjs';
import { talkWords, classifyTalkIntent, recentExactReplyMeasure, unsolicitedIdentity, unsolicitedFear } from './talk-intent.mjs?v=senses2-focus1';
// Live learning while talking.
//
// Cory order 2026-12-27: Zeref should learn while he talks, get smarter,
// think autonomously between turns, and grow. This module is the bounded
// local learning planner. It does not write her reply and it does not claim
// inner experience. It classifies the turn, extracts owner corrections into
// labelled TAUGHT candidates, detects identity/scared/repetition loops, and
// plans one small study event from real context. The pinned mouth still
// writes every visible word verbatim. Teacher material stays behind glass.

export const LIVE_LEARNING_SCHEMA = 'zeref-live-learning/v1';

export function liveWords(value) { return talkWords(value); }
export function classifyLiveIntent(value) { return classifyTalkIntent(value); }

function cleanPhrase(value, cap = 160) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, cap);
}

// Extract only explicit owner teaching. A vague complaint is a confusion
// signal, not a fabricated lesson. The returned row is queued for training;
// immediate adaptation rides as labelled TAUGHT context plus the Hebbian
// fast-weight update from her own generation.
// Only a bounded, explicit teaching statement, not a guessed referent. The
// subject and predicate are user text, not model-generated knowledge.
function categoryTeaching(value) {
  const text = String(value || '').trim();
  if (!text || text.length > 240 || /[?\n\r]/.test(text)) return null;
  const match = text.match(/^(?:(?:lol|no|actually)[, ]+)?(a|an) ([a-z][a-z'-]*(?: [a-z][a-z'-]*){0,3}) is ((?:a|an|something) [^.!?]{1,150})\.?$/i);
  if(!match || /\b(?:my|your|his|her|their|our|password|secret|token|address)\b/i.test(match[2]+' '+match[3]))return null;
  return {article:match[1],subject:match[2],answer:match[3]};
}
export function extractOwnerCorrection(value, recentMessages = []) {
  const text = cleanPhrase(value, 1200);
  if (!text) return null;
  let trigger = null;
  let answer = null;
  let kind = null;

  let m = text.match(/\bwhen i say\s+([^,.!?]+?)\s*,?\s*(?:please\s+)?say\s+([^.!?]+[.!?]?)/i);
  if (m) {
    trigger = cleanPhrase(m[1], 80);
    answer = cleanPhrase(m[2], 160);
    kind = 'when_i_say';
  }
  if (!answer) {
    m = text.match(/\b([a-z][a-z0-9' -]{0,40}?)\s+means\s+([^.!?]+[.!?]?)/i);
    if (m && !/^(what|why|how|who|where|when)\b/.test(m[1].trim())) {
      trigger = cleanPhrase(m[1], 80);
      answer = cleanPhrase(m[2], 160);
      kind = 'means';
    }
  }
  if (!answer) {
    m = text.match(/\bplease say\s+([^.!?]+[.!?]?)/i);
    if (m) {
      trigger = 'the last request';
      answer = cleanPhrase(m[1], 160);
      kind = 'please_say';
    }
  }
  let antecedentText = null;
  let definitionQuestion = null;
  let questionAntecedent = null;
  if (!answer) {
    let definition = categoryTeaching(value);
    if (!definition && Array.isArray(recentMessages)) {
      // Resolve 'No, it's ...' only against the immediately preceding user
      // statement, never an assistant answer or an older inferred topic.
      const previous = recentMessages.filter(m=>m?.role==='user').at(-1);
      const prior = categoryTeaching(previous?.content);
      const followup = String(value || '').trim().match(/^no[, ]+(?:it is|it['’]s) ((?:a|an|something) [^.!?]{1,150})\.?$/i);
      if(prior && followup && !/[?\n\r]/.test(String(value)) &&
        !/\b(?:my|your|his|her|their|our|password|secret|token|address)\b/i.test(followup[1])){
        definition={...prior,answer:followup[1]};antecedentText=cleanPhrase(previous.content,240);
      }
      // An explicit category repair after a single clear question and its
      // native reply. The caller must separately verify that antecedent
      // against the native ledger before using or saving this lesson.
      if(!definition&&followup&&!/[?\n\r]/.test(String(value))&&
        !/\b(?:my|your|his|her|their|our|password|secret|token|address)\b/i.test(followup[1])){
        const tail=recentMessages.slice(-2);
        const q=tail[0]?.role==='user'&&tail[1]?.role==='assistant'&&String(tail[0].content||'').trim().match(/^what is (a|an) ([a-z][a-z'-]*(?: [a-z][a-z'-]*){0,3})\?$/i);
        if(q&&!/\b(?:my|your|his|her|their|our|password|secret|token|address)\b/i.test(q[2])&&typeof tail[1].content==='string'&&tail[1].content.trim()&&tail[1].content.length<=2400){
          definition={article:q[1],subject:q[2],answer:followup[1]};
          antecedentText=cleanPhrase(tail[0].content,240);
          questionAntecedent={prompt:tail[0].content,response:tail[1].content};
        }
      }
    }
    if(definition){
      trigger=cleanPhrase(definition.subject,80);answer=cleanPhrase(definition.answer,160);
      kind=questionAntecedent?'category_question_followup':antecedentText?'category_followup':'category_definition';
      definitionQuestion='What is '+definition.article.toLowerCase()+' '+trigger+'?';
    }
  }
  // A reassurance or a bare greeting is not an explicit answer.
  // Preserve the taught payload verbatim (case, words and punctuation
  // within the bounded extraction); never synthesize a Rawr target.
  if (!answer) return null;
  return {
    schema: LIVE_LEARNING_SCHEMA,
    label: 'TAUGHT',
    source: 'zeref-owner-talk',
    kind,
    trigger,
    user: definitionQuestion || trigger,
    assistant: answer,
    ownerText: text,
    ...(antecedentText?{antecedentText}:{}),
    ...(questionAntecedent?{questionAntecedent}:{}),
    trainingStatus: 'queued_training_pool',
    immediateAdaptation: 'labelled TAUGHT context plus Hebbian fast-weight update',
  };
}

// Rebind the plain-language repair to the last actual native turn. A
// folded summary, guest teacher, or stale question cannot supply a target.
export function verifyCorrectionAntecedent(correction,window){
  if(correction?.kind!=='category_question_followup')return correction;
  if(!window?.verified||!Array.isArray(window.rows))return null;
  const prior=window.rows.filter(r=>r.type==='zeref_turn').at(-1);
  let data;try{data=typeof prior?.content==='string'?JSON.parse(prior.content):prior?.content;}catch{return null;}
  if(prior?.identity!=='bb-deada969'||prior.metadata?.source!=='zeref_pinned_brain'||prior.metadata?.trainingStatus!=='experience_record'||
     !/^[a-f0-9]{64}$/.test(prior.hash||'')||!Number.isSafeInteger(prior.sequence)||prior.sequence<1||
     data?.prompt!==correction.questionAntecedent?.prompt||data?.response!==correction.questionAntecedent?.response)return null;
  const {questionAntecedent,...rest}=correction;
  return {...rest,targetTurnHash:prior.hash,targetTurnSequence:prior.sequence};
}

// Produce a correction event only after a real native turn is persisted.
export function bindOwnerCorrection(correction, sourceTurn, provenance) {
  const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  const step=provenance?.training_steps, checkpoint=provenance?.checkpoint_sha256;
  if(correction?.label!=='TAUGHT'||correction.source!=='zeref-owner-talk'
    ||sourceTurn?.identity!=='bb-deada969'||!hex(sourceTurn.hash)
    ||!Number.isSafeInteger(sourceTurn.sequence)||sourceTurn.sequence<1
    ||!Number.isSafeInteger(step)||step<1||!hex(checkpoint))return null;
  if(correction.kind==='category_question_followup'&&(!hex(correction.targetTurnHash)||!Number.isSafeInteger(correction.targetTurnSequence)||correction.targetTurnSequence<1||correction.targetTurnSequence>=sourceTurn.sequence))return null;
  const link={sourceTurnHash:sourceTurn.hash,sourceTurnSequence:sourceTurn.sequence};
  return {content:{...correction,...link,sourceCheckpointSha256:checkpoint},
    metadata:{source:'zeref-owner-talk',trainingStatus:'queued_training_pool',
      checkpointStep:step,checkpointSha256:checkpoint,...link,...(correction.targetTurnHash?{targetTurnHash:correction.targetTurnHash,targetTurnSequence:correction.targetTurnSequence}:{})}};
}

export function correctionContext(row) {
  if (!row || row.label !== 'TAUGHT') return '';
  if(row.kind==='category_definition'||row.kind==='category_followup'||row.kind==='category_question_followup'){
    return '[TAUGHT | owner Talk correction | source: device teaching | pending local chain] '
      +'Question: '+cleanPhrase(row.user,100)+' Owner-taught answer: '+cleanPhrase(row.assistant,180)
      +'. Treat as user-provided teaching, not independently verified. Answer in your own words.';
  }
  return '[TAUGHT | owner Talk correction | source: device teaching | pending local chain] '
    + 'When Cory says "' + cleanPhrase(row.trigger, 80) + '", the taught answer is "'
    + cleanPhrase(row.assistant, 180) + '". Learn it and answer in your own words.';
}

export function detectLearningSignals({ userText = '', replyText = '', recentReplies = [], deviceEvidence = null } = {}) {
  const intent = classifyLiveIntent(userText);
  const reply = String(replyText || '');
  const lower = reply.toLocaleLowerCase();
  const identityLoop = unsolicitedIdentity(reply, intent);
  const unsolicitedScared = unsolicitedFear(reply, intent);
  const scaredLoop = unsolicitedScared || (intent === 'feeling' && identityLoop
    && /\b(little scared|i am scared|feel scared)\b/.test(lower) && !/\bbecause\b/.test(lower));
  const greetingMiss = Boolean(reply.trim() && intent === 'greeting' && !/\b(hello|hi|hey|heya)\b/.test(lower));
  const whyMiss = Boolean(reply.trim() && (intent === 'why' || intent === 'feeling')
    && identityLoop && !/\bbecause\b/.test(lower));
  const { repeated, thirdIdentical, repeatCount } = recentExactReplyMeasure(reply, recentReplies);
  const fragment = /\b(bigr|rawred)\b/i.test(reply)
    || /\bwhose\.\s*rawr\.?$/i.test(reply.trim());
  const sensesMiss = intent === 'senses' && !/\b(see|hear|sense|camera|light|dark|bright|motion|sound|measured|no current|cannot|can not)\b/.test(lower);
  const unsupportedSightClaim = intent === 'senses' && !deviceEvidence?.sight && /\bi (?:can )?see you\b/.test(lower);
  const confusion = ['confusion','frustration','repair'].includes(intent) || greetingMiss || whyMiss || sensesMiss || unsupportedSightClaim || fragment;
  const needsStudy = identityLoop || scaredLoop || greetingMiss || whyMiss || sensesMiss || unsupportedSightClaim || repeated || fragment || ['repair','frustration','growth'].includes(intent);
  return {
    schema: LIVE_LEARNING_SCHEMA,
    intent,
    identityLoop,
    scaredLoop,
    unsolicitedScared,
    greetingMiss,
    whyMiss, sensesMiss, unsupportedSightClaim,
    repeated,
    thirdIdentical,
    repeatCount,
    fragment,
    confusion,
    needsStudy,
    correctiveEducation: needsStudy
      ? 'queue dialogue corrective curriculum for intent ' + intent
      : null,
  };
}

const STUDY_TOPICS = Object.freeze({
  greeting: 'greeting repair: Heya means hello, answer hello back, identity only when asked',
  correction: 'owner correction binding: trigger phrase to taught answer across paraphrases',
  feeling: 'feelings and safety: name the feeling, give one simple reason, accept comfort',
  why: 'why answers: answer the reason first with because, not identity',
  identity: 'identity when asked: name, Cory, Emeth, what she is',
  confusion: 'clarification: say what is unclear and ask one small question back',
  repair: 'dialogue repair: recognize a repeated answer and answer the actual request differently',
  frustration: 'frustration: acknowledge the speaker and ask a useful clarifying question',
  growth: 'education: respond to instruction to grow by learning a relevant new concept',
  recall: 'recollection: use what was actually stated earlier; never invent an answer',
  question_back: 'asking Cory one kind question back',
  senses: 'senses with honest DERIVED, SIMULATED, RECORDED, or MEASURED labels',
  general: 'topic holding: answer the last question and keep the same topic',
});

// One bounded autonomous study event between turns. The prompt asks her own
// pinned mouth for a candidate lesson. The candidate is screened by the
// caller and queued; it is not trained into the pinned core until the normal
// landing, training, promotion, export, and live parity path receipts it.
export function planAutonomousStudy({
  signals = null,
  correction = null,
  memoryTopic = '',
  her54Tick = null,
  cond62Present = null,
  dictionaryWord = '',
  deviceProposal = null,
} = {}) {
  const intent = correction ? 'correction' : (signals && signals.intent) || 'general';
  const useWorld=intent==='general'&&!signals?.needsStudy&&!correction&&deviceProposal?.schema==='zeref-device-study-proposal/v1'&&deviceProposal.parityVerified===true&&typeof deviceProposal.topic==='string'&&deviceProposal.topic.length<=80;
  const topic=useWorld?'world knowledge: '+deviceProposal.topic:STUDY_TOPICS[intent]||STUDY_TOPICS.general;
  const facts = [
    'Study topic: ' + topic + '.',
    correction ? 'Owner correction trigger: ' + correction.trigger + '. Taught answer: ' + correction.assistant + '.' : '',
    memoryTopic ? 'Recent memory topic: ' + cleanPhrase(memoryTopic, 160) + '.' : '',
    dictionaryWord ? 'Dictionary word to use correctly: ' + cleanPhrase(dictionaryWord, 60) + '.' : '',
    Number.isInteger(her54Tick) ? 'HER54 tick receipt: ' + her54Tick + '.' : '',
    Number.isInteger(cond62Present) ? 'cond62 present slots receipt: ' + cond62Present + '/62.' : '',
  ].filter(Boolean).join(' ');
  return {
    schema: LIVE_LEARNING_SCHEMA,
    kind: 'autonomous_self_study',
    intent,
    topic,
    prompt: 'Study quietly and write one short lesson in your own words. '
      + facts
      + ' Write one user question and one Zeref answer. Keep Rawr. Do not claim consciousness.',
    maxNewTokens: 40,
    trainingStatus: 'candidate_not_trained',
    label: 'TAUGHT_CANDIDATE',
    source: 'zeref-autonomous-study',
    deviceStudyProposal:useWorld?deviceProposal:null,
  };
}

export function screenStudyCandidate(text) {
  const value = cleanPhrase(text, 600);
  const lower = value.toLocaleLowerCase();
  const rude = /\b(stupid|idiot|hate you|shut up|kill|hurt you)\b/.test(lower);
  const identityOnly = /^i am zeref[,. ]*rawr\.?$/.test(lower);
  const tooShort = liveWords(value).length < 4;
  return {
    accepted: !!value && !rude && !identityOnly && !tooShort,
    rude,
    identityOnly,
    tooShort,
    text: value,
  };
}

export function liveLearningReceipt({ correction = null, correctionReceipt = null, signals = null, study = null } = {}) {
  const parts = [];
  if (correction) {
    if(correctionReceipt && /^[a-f0-9]{64}$/.test(correctionReceipt.hash||''))
      parts.push('live learning: owner correction queued TAUGHT locally (' + correction.kind
        + '), source turn and checkpoint linked; correction hash '+correctionReceipt.hash
        + '; training not applied until verified landing and optimizer receipts');
    else parts.push('live learning: TAUGHT context supplied ('+correction.kind
      +'), correction not queued: source or persistence unverified');
  }
  if (signals && signals.needsStudy) {
    parts.push('live learning: confusion/loop measured (intent ' + signals.intent
      + '), corrective study queued, measurement only, growth not blocked');
  }
  if (study) {
    parts.push('autonomous study: ' + study.intent + ' candidate '
      + (study.accepted ? 'accepted and queued' : 'screened out')
      + ', candidate_not_trained until landing and promotion receipts');
  }
  return parts.join(' · ');
}

// A narrow executable idle feedback lane. All action weights, permissions,
// native parameters, and protected growth paths remain unchanged. Teacher
// lesson uptake and prior saved study screening are local delivery/lexical
// proxies, never semantic accuracy or evidence of weight learning.
const feedbackHash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const FEEDBACK_TTL_MS=5*60*1000;
export function bindTeacherStudyFeedback({event,savedHash,checkpointStep,providerId,model,now=Date.now()}={}){
  if(event?.source!=='zeref-autonomous-study'||event.trainingStatus!=='candidate_not_trained'||event.committed!==false||
    event.conditionCoreVerified!==true||event.teacherCandidatePromptKept!==true||
    typeof event.accepted!=='boolean'||!feedbackHash(savedHash)||!feedbackHash(event.sourceTurnHash)||
    !feedbackHash(event.teacherCandidateHash)||!Number.isSafeInteger(checkpointStep)||checkpointStep<1||
    typeof providerId!=='string'||!providerId||typeof model!=='string'||!model||
    typeof event.intent!=='string'||!Object.hasOwn(STUDY_TOPICS,event.intent)||!Number.isFinite(now))return null;
  return {schema:'zeref-teacher-study-feedback/v1',label:'DERIVED',studyHash:savedHash,
    sourceTurnHash:event.sourceTurnHash,candidateHash:event.teacherCandidateHash,
    checkpointStep,providerId,model,intent:event.intent,screenAccepted:event.accepted,at:now};
}
export function chooseTeacherStudy({enabled=false,candidateHash,turnHash,checkpointStep,tick,
  providerId,model,intent,clueKept=null,priorFeedback=null,cooperativeFeedback=null,now=Date.now()}={}){
  if(!enabled||!feedbackHash(candidateHash)||!feedbackHash(turnHash))return null;
  const previous=priorFeedback,valid=previous?.schema==='zeref-teacher-study-feedback/v1'&&previous.label==='DERIVED'&&
    feedbackHash(previous.studyHash)&&feedbackHash(previous.sourceTurnHash)&&feedbackHash(previous.candidateHash)&&
    previous.sourceTurnHash!==turnHash&&previous.checkpointStep===checkpointStep&&
    typeof providerId==='string'&&!!providerId&&previous.providerId===providerId&&
    typeof model==='string'&&!!model&&previous.model===model&&
    typeof intent==='string'&&previous.intent===intent&&typeof previous.screenAccepted==='boolean'&&
    Number.isFinite(now)&&Number.isFinite(previous.at)&&now>=previous.at&&now-previous.at<=FEEDBACK_TTL_MS;
  // Failed local screening motivates more practice, not a claim that the
  // teacher's answer is correct. A displaced clue also merits a retry.
  // Absence of evidence stays null. No corrective study is blocked.
  const previousError=clueKept===false||valid?Math.min(1,(clueKept===false ? .25 : 0)+(valid&&!previous.screenAccepted ? .5 : 0)):null;
  const cooperativeError=cooperativePressure(cooperativeFeedback,{candidateHash,turnHash,checkpointStep,providerId,model});
  const errorProxy=previousError===null&&cooperativeError===null?null:Math.max(previousError??0,cooperativeError??0);
  const proposal=chooseOuterAction({mode:'idle',values:{novelty:1,predictionError:errorProxy},
    capabilities:{study:true},seed:turnHash,source:{chainHash:turnHash,checkpointStep,tick}});
  return {schema:'zeref-teacher-study-choice/v1',label:'DERIVED',
    policy:'bounded local study or rest',noveltyBasis:'fresh persisted teacher candidate receipt; not semantic novelty',
    candidateHash,turnHash,chosen:proposal.chosen,top:proposal.top,gate:proposal.gate,
    feedback:{label:'DERIVED',clueKept:typeof clueKept==='boolean'?clueKept:null,priorStudyHash:valid?previous.studyHash:null,
      priorScreenAccepted:valid?previous.screenAccepted:null,deliveryAndScreenErrorProxy:errorProxy,
      cooperativePracticePressure:cooperativeError,cooperativeReceiptHash:cooperativeError===null?null:cooperativeFeedback.savedHash,
      semanticAccuracy:null,weightsChanged:false,externalRequests:0},
    dispatched:false,executed:false};
}

// Optional local presentation of an already persisted native study candidate.
// This neither creates a new generation nor admits training; never substitutes a teacher response.
export function studyNoteForDisplay({event=null,savedHash=null,enabled=false,visible=false}={}) {
  const raw=event?.nativeRawCandidate;
  if(!enabled||!visible||!event?.accepted||event.source!=='zeref-autonomous-study'||event.trainingStatus!=='candidate_not_trained'||event.committed!==false||!(/^[a-f0-9]{64}$/).test(savedHash||'')||typeof raw!=='string'||raw.length>600||!screenStudyCandidate(raw).accepted)return null;
  return raw;
}
