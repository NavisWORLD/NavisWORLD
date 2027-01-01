import { visionLexicalScore } from '../zeref-bio/vision-harness.mjs?v=1';
// Serving-side intent measurement and retrieval hints only. This module
// never supplies or edits a Zeref reply. Exact owner teaching is separate.
export function talkWords(value) {
  return String(value || '').toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
}
export function normalizeTalkReply(value) { return talkWords(value).join(' '); }
// A social opening must not swallow the substantive task that follows.
// Focus only retrieval/intent; the original user message is still generated on.
export function focusTalkQuery(value) {
  const text=String(value||'');
  const prefix=/^\s*(?:hello|hi|hey|heya|hiya|yo|greetings|howdy|good\s+(?:morning|afternoon|evening))\b[\s,!.?;:]*(?:zeref\b[\s,!.?;:]*)?/iu;
  const rest=text.replace(prefix,'').trim();
  return rest!==text.trim()&&/^(?:what|which|who|where|when|why|how|can|could|do|does|did|is|are|tell|explain|define|describe|calculate|list|help|please)\b/iu.test(rest)&&talkWords(rest).length>1?rest:text;
}
export function isDefinitionQuery(value){const q=focusTalkQuery(value).trim();return /^(?:please\s+)?(?:what\s+is\s+(?:a|an)\s+[\p{L}\p{N}'-]+|what\s+does\s+[\p{L}\p{N}'-]+\s+mean)[.!?]?$/iu.test(q)||/^(?:please\s+)?(?:define|meaning\s+of)\s+[\p{L}\p{N}'-]+(?:\s+[\p{L}\p{N}'-]+){0,2}[.!?]?$/iu.test(q);}
export function classifyTalkIntent(value) {
  const words = talkWords(focusTalkQuery(value));
  const text = words.join(' ');
  // A quoted "when I say ... say ..." is a teaching request, not repair.
  if (/\b(when i say|please say|remember that|correct answer|that is wrong|that s wrong)\b/.test(text)) return 'correction';
  if (/\b(stop repeating|repeat yourself|same answer|different answer|another way|quit repeating|say something different|repeating yourself)\b/.test(text)) return 'repair';
  if (/\b(grow up|learn more|keep learning|more mature|keep improving|practice more)\b/.test(text)) return 'growth';
  if (/\b(what (?:color|colour|word|name|number|thing) did i (?:tell|say|give)|what did i (?:tell|say|teach)|do you remember (?:what|the)|recall (?:what|the)|remember our)\b/.test(text)) return 'recall';
  if (/\b(who are you|your name|what are you|who made you|who is cory|who is emeth|which beast)\b/.test(text)) return 'identity';
  if (/\b(how are you|how do you feel|are you scared|why.*scared|what.*scaring|feel scared|i am scared|you are safe|will not hurt|i love you|are you afraid|feel about)\b/.test(text)) return 'feeling';
  if (/\b(what do you (?:sense|see|hear)|(?:do|can|could) you (?:see|hear|sense)|sense right now|(?:describe|what is|what s) (?:the |your )?(?:camera|view|surroundings)|(?:camera|microphone|sensors?) (?:on|active|working))\b/.test(text)) return 'senses';
  if (/^(why|how)\b/.test(text) || /\b(why is|why are|why do|explain why|tell me why|what is reason)\b/.test(text)) return 'why';
  if (/\b(ask me|ask a question|question back|your turn to ask)\b/.test(text)) return 'question_back';
  if (/\b(what do you sense|what do you see|what do you hear|sense right now)\b/.test(text)) return 'senses';
  if (/\b(ugh|frustrat\w*|annoy\w*|bothered|fed up)\b/.test(text)) return 'frustration';
  if (/\b(means|say hello|say hi|do not say|don t say|not say)\b/.test(text)) return 'correction';
  if (/^(hello|hi|hey|heya|hiya|yo|greetings|howdy)\b/.test(text) && words.length <= 8
      || /\bgood (morning|afternoon|evening)\b/.test(text)) return 'greeting';
  if (words.length <= 7 && words.some(w=>['huh','confused','confusing','repeat','understand','lost'].includes(w)) || /\b(say|come) again\b|\bwhat do you mean\b|\bi don t understand\b/.test(text)) return 'confusion';
  return 'general';
}
export function recentExactReplyMeasure(replyText, recentReplies = []) {
  const normalized = normalizeTalkReply(replyText);
  const previous = recentReplies.slice(-3).map(normalizeTalkReply);
  // Empty model output is not a repeated reply.
  return { repeated: Boolean(normalized && previous.includes(normalized)),
    thirdIdentical: Boolean(normalized && previous.length >= 2 && previous.slice(-2).every(x=>x===normalized)),
    repeatCount: normalized ? previous.filter(x=>x===normalized).length : 0 };
}
export function unsolicitedIdentity(reply, intent) {
  return intent !== 'identity' && /\b(i am zeref|i m zeref|my name is zeref)\b/.test(normalizeTalkReply(reply));
}
export function unsolicitedFear(reply, intent) {
  return intent !== 'feeling' && /\b(i am (?:a little )?scared|i m (?:a little )?scared|feel scared|i am afraid|i m afraid)\b/.test(normalizeTalkReply(reply));
}

// One DERIVED, deterministic classical draw for a scratch retry. No QPU,
// no teacher or text rewriting, and no change to the primary dice mode.
export function repeatRepairPick(promptIds) {
  let seed = 0x811c9dc5;
  for (const id of promptIds) seed = Math.imul(seed ^ Number(id), 0x01000193);
  return (logits) => {
    seed = (seed + 0x6D2B79F5) | 0;
    let z = seed;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    const u = ((z ^ (z >>> 14)) >>> 0) / 4294967296;
    let max = -Infinity, last = -1;
    for(let i=0;i<logits.length;i++) if(Number.isFinite(logits[i])){max=Math.max(max,logits[i]);last=i;}
    if (last < 0) throw new Error('repeat repair has no finite native candidates');
    let total=0;
    for (const v of logits) if (Number.isFinite(v)) total += Math.exp((v-max)/0.6);
    let target=u*total;
    for(let i=0;i<logits.length;i++) if(Number.isFinite(logits[i])) {
      target -= Math.exp((logits[i]-max)/0.6);
      if (target<0) return i;
    }
    return last;
  };
}

// These are lexical checks only. They can reject a retry that drifts
// away from the requested answer form, but never certify factual content.
export function intentFormProxy(reply, intent) {
  const n = normalizeTalkReply(reply);
  const patterns = {
    greeting: /\b(hello|hi|hey|heya|howdy)\b/,
    why: /\b(because|reason|since|so that)\b/,
    feeling: /\b(feel|scared|afraid|nervous|happy|sad|uncertain)\b/,
    repair: /\b(repeat|repeating|different|try again|change|sorry|let me)\b/,
    recall: /\b(remember|earlier|you told me|you said)\b/,
    growth: /\b(learn|learning|grow|practice|study|improve)\b/,
    frustration: /\b(sorry|understand|frustrat\w*|help)\b/,
    identity: /\b(zeref|beast)\b/,
    senses: /\b(sense|senses|hear|see|measured|derived|simulated)\b/,
  };
  if (intent==='question_back') return String(reply).includes('?');
  return patterns[intent] ? patterns[intent].test(n) : null;
}
export function repeatRepairScore(text, recent, intent) {
  const repeat = recentExactReplyMeasure(text,recent);
  const identity = unsolicitedIdentity(text,intent);
  const fear = unsolicitedFear(text,intent);
  const formHit = intentFormProxy(text,intent);
  return { ...repeat, unsolicitedIdentity: identity, unsolicitedFear: fear, formHit,
    score: text.trim() ? 0.75*Number(formHit===true)-2*Number(repeat.repeated)-0.75*Number(identity)-0.75*Number(fear) : -Infinity };
}

// Both candidates are native outputs. A failed retry never replaces the
// primary, and all scoring is explicitly lexical rather than proof of intent.
export async function selectRepeatRepair(primary, { decode, history = [], text = '', enabled = false, generateScratch, cloudVisionHarness = null }) {
  const recent = history.filter(m=>m.role==='assistant').slice(-3).map(m=>String(m.content || ''));
  const intent = classifyTalkIntent(text);
  const pText = decode(primary.tokenIds);
  const before = repeatRepairScore(pText,recent,intent);
  const visionBefore=visionLexicalScore(cloudVisionHarness,pText);
  const visionRetry=!!visionBefore&&visionBefore.matched===0;
  const receipt = {schema:'zeref-repeat-repair/v1',label:'DERIVED',intent,enabled,
    attempted:false,selected:'primary',repeatBefore:before.repeated,repeatAfter:before.repeated,
    thirdBefore:before.thirdIdentical,thirdAfter:before.thirdIdentical,scratchCommits:0,
    committedFastStatesExpected:1,policy:'single sequential scratch draw after exact repeat only; lexical measurement, not semantic proof'};
  if(visionBefore)receipt.visionFeedback={label:'DERIVED',source:'ESTIMATE private cloud camera observation',before:visionBefore,after:visionBefore,attempted:false,semanticProof:false};
  if (!enabled || (!before.repeated&&!visionRetry)) return { result: primary, receipt };
  if(visionRetry){receipt.policy='single sequential native scratch after missing teacher observation terms; lexical only';receipt.visionFeedback.attempted=true;}
  receipt.attempted=true;
  try {
    const alt=await generateScratch();
    const altText=decode(alt.tokenIds);
    const after=repeatRepairScore(altText,recent,intent);
    receipt.primary={reply:pText,...before};
    receipt.alternate={reply:altText,...after,temperature:0.6,label:'DERIVED classical native scratch draw'};
    // The development probe found an off-topic alternate on Heya.
    // Do not trade a repeated greeting/recall/etc. for an unrelated
    // sentence. For an explicit repair, changing the whole native reply
    // is itself a user-requested measurement, not proof of understanding.
    const visionAfter=visionLexicalScore(cloudVisionHarness,altText);
    const visionImproved=visionRetry&&!!visionAfter&&visionAfter.matched>visionBefore.matched;
    const maintainsIntent = intent==='repair' || after.formHit===null || after.formHit===true || visionImproved;
    if ((visionRetry?visionImproved:after.score>before.score) && !after.repeated && maintainsIntent
        && !(after.unsolicitedIdentity && !before.unsolicitedIdentity)
        && !(after.unsolicitedFear && !before.unsolicitedFear)) {
      receipt.selected='alternate'; receipt.repeatAfter=after.repeated; receipt.thirdAfter=after.thirdIdentical;
      if(receipt.visionFeedback)receipt.visionFeedback.after=visionAfter;
      return { result:alt,receipt };
    }
    receipt.reason='alternate was empty, repeated, introduced drift, or failed the requested lexical form';
  } catch (error) {receipt.reason='scratch retry unavailable: '+String(error?.message||error).slice(0,200);}
  return {result:primary,receipt};
}
