import { classifyTalkIntent } from './talk-intent.mjs?v=senses2-focus1';
// Local, bounded evidence for the last system message in the trained Talk
// format. It never reads retrieved text, another speaker or a folded summary.
// The decoder alone supplies every output token.
const filler = '(?:for|in|of|to|this|that|our|the|a|an|talk|chat|conversation|today|now|us|we|you|me|please|remember|picked|chose|chosen|agreed|shared|special|magic|one|word)';
const declaration = new RegExp('\\bsecret word\\b(?:\\s+' + filler +
  '){0,6}?\\s*(?:is\\b(?:\\s+going\\s+to\\s+be)?|will\\s+be\\b|:|=)\\s*["“”\\x27]?([a-z][a-z-]{0,47})(?![\\w-])', 'gi');
const reject = new Set('a an and for is it me never no not our please secret talk that the this unknown us what word you'.split(' '));

export function residentSecret(history, text) {
  const turns = history.slice(-6).filter(t => t.role === 'user').map(t => t.content);
  let word = null;
  for (const value of [...turns, text]) {
    const input = String(value || '').slice(0, 4096);
    for (const match of input.matchAll(declaration)) {
      const next = match[1].replace(/-+$/, '');
      const before = input.slice(0, match.index).split(/[.!?\n]/).pop();
      if (reject.has(next.toLowerCase()) || /\b(?:is|isn't|not|never|if|guess|maybe|whether)\b/i.test(before)
          || /^[”"']?\s*\?/.test(input.slice(match.index + match[0].length))) return null;
      if (word && next.toLowerCase() !== word.toLowerCase()) return null;
      word = next;
    }
  }
  return word;
}

// Only a fresh opt-in numeric snapshot, never raw media or recognition.
export function sensorObservations(device, text) {
  const sightAsked = /\b(see|sight|camera|view|look|describe|light|colour|color)\b/i.test(text);
  const soundAsked = /\b(hear|sound|mic|microphone)\b/i.test(text);
  const unit = v => Number.isFinite(v) && v >= 0 && v <= 1;
  const facts = [], sources = [];
  if (device?.sight?.label === 'MEASURED' && unit(device.sight.brightness)) {
    const s = device.sight;
    facts.push('MEASURED light ' + s.brightness.toFixed(3) + ' (' + (s.brightness < .25 ? 'dark' : s.brightness < .55 ? 'dim' : 'bright') + ' camera view).');
    sources.push('MEASURED light');
    if (unit(s.saturation) && s.saturation >= .15 && Number.isFinite(s.hue) && s.hue >= 0 && s.hue <= 360) {
      const colors=['red','orange','yellow','green','cyan','blue','violet','pink'];
      const c= s.hue < 15 || s.hue >= 345 ? colors[0] : s.hue < 45 ? colors[1] : s.hue < 75 ? colors[2] : s.hue < 165 ? colors[3] : s.hue < 195 ? colors[4] : s.hue < 255 ? colors[5] : s.hue < 300 ? colors[6] : colors[7];
      facts.push('MEASURED overall ' + c + ' tint.');
    }
    if (s.motionObserved === true && unit(s.motion)) facts.push('MEASURED frame motion ' + s.motion.toFixed(3) + '.');
    if (sightAsked) facts.push('Numeric camera measurements cannot identify people or objects.');
  } else if (sightAsked) facts.push('No current MEASURED camera observation; people and objects cannot be identified.');
  if (device?.sound?.label === 'MEASURED' && unit(device.sound.loudness)) {
    facts.push('MEASURED sound ' + device.sound.loudness.toFixed(3) + '.');
    sources.push('MEASURED sound');
  } else if (soundAsked) facts.push('No current MEASURED microphone observation.');
  return { facts, sources };
}

export function turnGrounding(history, text, { device, spark, derived, declaration } = {}) {
  const facts = [], sources = [];
  if (classifyTalkIntent(text) === 'senses' || /\b(?:sense[sd]?|sensing|sensors?|measure[ds]?|simulated|derived|light|sound)\b/i.test(text)) {
    const observed = sensorObservations(device, text);
    facts.push(...observed.facts); sources.push(...observed.sources);
    if (spark?.applied === true && spark.status === 'fresh') {
      if (spark.mask36?.slice(0, 24).some(Boolean)) {
        facts.push('SIMULATED Rigetti state and change.');
        sources.push('SIMULATED');
      }
      if (spark.mask36?.slice(24, 36).some(Boolean)) {
        facts.push('RECORDED-derived IBM respark.');
        sources.push('RECORDED-derived');
      }
    }
    if (derived) {
      facts.push('DERIVED local HER54 state.');
      sources.push('DERIVED');
    }
  }
  if (/\b(?:secret word|remember|recall|which word|what word)\b/i.test(text)) {
    const local = residentSecret(history, text);
    const saved = declaration?.complete && !declaration.conflict ? declaration.word : null;
    const stored = /^[a-z][a-z-]{0,47}$/i.test(saved || '') ?
      residentSecret([{ role:'user', content:'Secret word: ' + saved }], text) : null;
    const word = declaration?.conflict || (declaration && !declaration.complete) ? null :
      saved ? (stored && (!local || local.toLowerCase() === stored.toLowerCase()) ? stored : null) : local;
    if (word) {
      facts.push('In your own words: I remember, the secret word is ' + word + '.');
      sources.push(local ? 'resident user declaration' : 'indexed user declaration');
    }
  }
  return { content: facts.length ? 'Grounded facts, answer in your own words. Full sentences are welcome, keep your Rawr voice: ' + facts.join(' ') : '', sources };
}
