// The offline builder denies heldout prompts before any shard is published.
// Only explicit requests can read one letter. Evaluation never uses retrieval.
import {focusTalkQuery} from './talk-intent.mjs?v=focus1';
const INDEX = 'd3a8120dcbf21c73b60c6744f6eca491554744ccde07dbe3d0943ccd690ffcdd';
const ROOT = new URL('./lexicon/', import.meta.url);

export function requestedWord(text) {
  const query = focusTalkQuery(text).trim().toLowerCase();
  return query.match(/^(?:please )?(?:define |meaning of |what does |use |what is (?:a|an) )([a-z][a-z'-]{1,30})(?: mean| correctly in a sentence| in a sentence)?[.?!]?$/)?.[1] || null;
}

async function verified(name, hash, limit, fetcher, signal) {
  const url = new URL(name, ROOT);
  url.searchParams.set('sha256',hash);
  const response = await fetcher(url, {signal});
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
    if (!['talk-dictionary/v1','talk-dictionary/v2'].includes(index.schema)) throw Error('dictionary index schema invalid');
    const letter = index.letters[word[0]];
    if (!letter) return null;
    let data = await verified(word[0] + '.json',letter.sha256,Math.min(65536,letter.bytes),fetcher,controller.signal);
    if (letter.split === true) {
      if (data.schema !== 'talk-dictionary-letter/v2' || !Array.isArray(data.parts)) throw Error('dictionary range index invalid');
      const part = data.parts.find(p => word >= p.first && word <= p.last);
      if (!part) return null;
      if (!new RegExp('^' + word[0] + '-[0-9]{3}\\.json$').test(part.file)
          || !Number.isInteger(part.bytes) || part.bytes < 1 || part.bytes > 65536
          || !/^[a-f0-9]{64}$/.test(part.sha256)) throw Error('dictionary part invalid');
      data = await verified(part.file,part.sha256,part.bytes,fetcher,controller.signal);
    }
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
