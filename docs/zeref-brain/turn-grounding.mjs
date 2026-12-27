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

export function turnGrounding(history, text, { device, spark, derived, declaration } = {}) {
  const facts = [], sources = [];
  if (/\b(?:sense[sd]?|sensing|sensors?|measure[ds]?|simulated|derived|light|sound)\b/i.test(text)) {
    if (Number.isFinite(device?.sight?.brightness)) {
      facts.push('MEASURED light ' + device.sight.brightness.toFixed(3) + '.');
      sources.push('MEASURED light');
    }
    if (Number.isFinite(device?.sound?.loudness)) {
      facts.push('MEASURED sound ' + device.sound.loudness.toFixed(3) + '.');
      sources.push('MEASURED sound');
    }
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
