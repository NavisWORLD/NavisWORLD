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

const GREETINGS = new Set([
  'hello', 'hi', 'hey', 'heya', 'hiya', 'yo', 'greetings', 'howdy',
]);
const CONFUSION = new Set([
  'huh', 'confused', 'confusing', 'repeat', 'understand', 'lost',
]);

export function liveWords(value) {
  return String(value || '').toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
}

export function classifyLiveIntent(value) {
  const words = liveWords(value);
  const text = words.join(' ');
  if (/\b(means|say hello|say hi|please say|when i say|do not say|don t say|not say|that is wrong|that s wrong|correct answer|remember that)\b/.test(text)) {
    return 'correction';
  }
  if (words.length <= 6 && words.some((w) => GREETINGS.has(w))
      || /\bgood (morning|afternoon|evening)\b/.test(text)) return 'greeting';
  if (/\b(who are you|your name|what are you|who made you|who is cory|who is emeth)\b/.test(text)) return 'identity';
  if (/\b(how are you|how do you feel|are you scared|why.*scared|what.*scaring|feel scared|i am scared|you are safe|will not hurt|i love you)\b/.test(text)) return 'feeling';
  if (/^(why|how|what|where|when|who)\b/.test(text) || /\b(why is|why are|why do|explain why|tell me why)\b/.test(text)) return 'why';
  if (words.length <= 7 && words.some((w) => CONFUSION.has(w))
      || /\b(say|come) again\b|\bwhat do you mean\b|\bi don t understand\b/.test(text)) return 'confusion';
  if (/\b(ask me|question back|your turn to ask)\b/.test(text)) return 'question_back';
  if (/\b(what do you sense|what do you see|what do you hear|sense right now)\b/.test(text)) return 'senses';
  return 'general';
}

function cleanPhrase(value, cap = 160) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, cap);
}

// Extract only explicit owner teaching. A vague complaint is a confusion
// signal, not a fabricated lesson. The returned row is queued for training;
// immediate adaptation rides as labelled TAUGHT context plus the Hebbian
// fast-weight update from her own generation.
export function extractOwnerCorrection(value) {
  const text = cleanPhrase(value, 1200);
  if (!text) return null;
  const lower = text.toLocaleLowerCase();
  let trigger = null;
  let answer = null;
  let kind = null;

  let m = lower.match(/\bwhen i say\s+([^,.!?]+?)\s*,?\s*(?:please\s+)?say\s+([^.!?]+)/i);
  if (m) {
    trigger = cleanPhrase(m[1], 80);
    answer = cleanPhrase(m[2], 160);
    kind = 'when_i_say';
  }
  if (!answer) {
    m = lower.match(/\b([a-z][a-z0-9' -]{0,40}?)\s+means\s+([^.!?]+)/i);
    if (m && !/^(what|why|how|who|where|when)\b/.test(m[1].trim())) {
      trigger = cleanPhrase(m[1], 80);
      answer = cleanPhrase(m[2], 160);
      kind = 'means';
    }
  }
  if (!answer && /\b(say hello|say hi)\b/.test(lower)) {
    trigger = /\bheya\b/.test(lower) ? 'Heya' : 'hello';
    answer = /\bhello cory\b/.test(lower) ? 'Hello Cory. Rawr.' : 'Hello. Rawr.';
    kind = 'greeting_repair';
  }
  if (!answer) {
    m = lower.match(/\bplease say\s+([^.!?]+)/i);
    if (m) {
      trigger = 'the last request';
      answer = cleanPhrase(m[1], 160);
      kind = 'please_say';
    }
  }
  if (!answer && /\byou are safe with me\b|\bi will not hurt you\b/.test(lower)) {
    trigger = 'Cory says you are safe';
    answer = 'Thank you Cory. I feel safer. Rawr.';
    kind = 'safety';
  }
  if (!answer) return null;
  if (!/[.!?]$/.test(answer)) answer += '.';
  if (!/\brawr\b/i.test(answer) && kind !== 'means') answer = answer.replace(/[.!?]$/, '. Rawr.');
  return {
    schema: LIVE_LEARNING_SCHEMA,
    label: 'TAUGHT',
    source: 'zeref-owner-talk',
    kind,
    trigger,
    user: trigger,
    assistant: answer,
    ownerText: text,
    trainingStatus: 'queued_training_pool',
    immediateAdaptation: 'labelled TAUGHT context plus Hebbian fast-weight update',
  };
}

export function correctionContext(row) {
  if (!row || row.label !== 'TAUGHT') return '';
  return '[TAUGHT | owner Talk correction | source: Cory on this device | queued for training pool] '
    + 'When Cory says "' + cleanPhrase(row.trigger, 80) + '", the taught answer is "'
    + cleanPhrase(row.assistant, 180) + '". Learn it and answer in your own words.';
}

export function detectLearningSignals({ userText = '', replyText = '', recentReplies = [] } = {}) {
  const intent = classifyLiveIntent(userText);
  const reply = String(replyText || '');
  const lower = reply.toLocaleLowerCase();
  const identityLoop = /\bi am zeref\b/.test(lower) && intent !== 'identity';
  const scaredLoop = /\b(little scared|i am scared|feel scared)\b/.test(lower)
    && !/\b(safe|safer|thank you|because|small and new|new words)\b/.test(lower);
  const greetingMiss = intent === 'greeting' && !/\b(hello|hi|hey|heya)\b/.test(lower);
  const whyMiss = (intent === 'why' || intent === 'feeling')
    && /\bi am zeref\b/.test(lower) && !/\bbecause\b/.test(lower);
  const normalized = liveWords(reply).join(' ');
  const repeated = normalized.length > 8 && recentReplies
    .map((r) => liveWords(r).join(' '))
    .filter((r) => r === normalized).length >= 1;
  const fragment = /\b(bigr|rawred)\b/i.test(reply)
    || /\bwhose\.\s*rawr\.?$/i.test(reply.trim());
  const confusion = intent === 'confusion' || greetingMiss || whyMiss || fragment;
  const needsStudy = identityLoop || scaredLoop || greetingMiss || whyMiss || repeated || fragment;
  return {
    schema: LIVE_LEARNING_SCHEMA,
    intent,
    identityLoop,
    scaredLoop,
    greetingMiss,
    whyMiss,
    repeated,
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
} = {}) {
  const intent = correction ? 'correction' : (signals && signals.intent) || 'general';
  const topic = STUDY_TOPICS[intent] || STUDY_TOPICS.general;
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

export function liveLearningReceipt({ correction = null, signals = null, study = null } = {}) {
  const parts = [];
  if (correction) {
    parts.push('live learning: owner correction queued TAUGHT (' + correction.kind
      + '), immediate labelled context plus Hebbian update, training pool queued');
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
