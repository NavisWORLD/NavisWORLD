// The offline builder denies heldout prompts before any shard is published.
// Only explicit requests can read one letter. Evaluation never uses retrieval.
import {focusTalkQuery} from './talk-intent.mjs?v=focus1';
const INDEX = '7d82af34be4730c5a1e840f70748d2f0be981f5038f8fd99ae1d06c501e2631b';
const ROOT = new URL('./lexicon/', import.meta.url);

export function requestedWord(text) {
  const query = focusTalkQuery(text).trim().toLowerCase();
  return query.match(/^(?:please )?(?:define |meaning of |what does |use |what is (?:a|an) )([a-z][a-z'-]{1,30})(?: mean| correctly in a sentence| in a sentence)?[.?!]?$/)?.[1] || null;
}

async function verified(name, hash, limit, fetcher, signal) {
  const response = await fetcher(new URL(name, ROOT), {signal});
  if (!response.ok || !response.body?.getReader || Number(response.headers.get('content-length')) > limit) {
    throw Error('dictionary shard unavailable or too large');
  }
  const reader = response.body.getReader();
  const bytes = new Uint8Array(limit);
  let count = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      if (value.length + count > limit) throw Error('dictionary byte budget exceeded');
      bytes.set(value, count);
      count += value.length;
    }
  } finally { await reader.cancel().catch(() => {}); }
  const raw = bytes.subarray(0, count);
  const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)),
    b => b.toString(16).padStart(2, '0')).join('');
  if (sha !== hash) throw Error('dictionary SHA mismatch');
  return JSON.parse(new TextDecoder().decode(raw));
}

export async function exactLesson(query, {evaluation = false, fetcher = fetch} = {}) {
  const word = requestedWord(query);
  if (evaluation || !word) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const index = await verified('index.json', INDEX, 8192, fetcher, controller.signal);
    const letter = index.letters[word[0]];
    if (!letter) return null;
    const data = await verified(word[0] + '.json',letter.sha256,Math.min(65536,letter.bytes),fetcher,controller.signal);
    if (!Object.hasOwn(data,word)) return null;
    const [definition,pos,example,credit,url,rowHash] = data[word];
    const text = word + ' means ' + definition + (example ? ' Example: ' + example : '');
    return {word, definition, pos, example, rowHash, source:url, license:index.license,
      context:'Teacher memory helping with the answer (TEACHER_NOT_BEAST_VOICE, not her words, answer in her own voice): [dictionary-shelf] ' + text,
      receipt:'TAUGHT · TEACHER_NOT_BEAST_VOICE · ' + word + ' (' + (pos || 'part of speech unrecorded') + ') · ' + definition
        + (example ? ' · Example (' + credit + '): ' + example : ' · No screened example')
        + ' · ' + url + ' · Wiktionary contributors · ' + index.license + ' · ' + index.license_url
        + ' · SHA-256 ' + rowHash + ' · shard ' + letter.bytes + ' bytes'};
  } finally { clearTimeout(timer); }
}
