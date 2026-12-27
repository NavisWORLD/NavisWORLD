// Delete only files in the Transformers.js model cache matching the exact
// repository prefix. The pinned Zeref cache, memories and unrelated models
// are outside the scope. No network or model inference.
export const HELPER_CACHE = 'transformers-cache';
export function isHelperModelFile(url, modelId) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(modelId || '')) return false;
  try {
    const u = new URL(url);
    const p = u.pathname.split('/').map(decodeURIComponent);
    const [owner, repo] = modelId.split('/');
    return u.protocol === 'https:' && u.hostname === 'huggingface.co'
      && p[1] === owner && p[2] === repo && p[3] === 'resolve'
      && p.length > 5 && !p.includes('..');
  } catch { return false; }
}
export async function deleteHelperModelCache(modelId, storage = globalThis.caches) {
  if (!storage) throw Error('Browser cache unavailable');
  if (!/^[\w.-]+\/[\w.-]+$/.test(modelId || '')) throw Error('Invalid model repository');
  if (!(await storage.keys()).includes(HELPER_CACHE)) return { matched: 0, deleted: 0, remaining: 0 };
  const cache = await storage.open(HELPER_CACHE);
  const matches = (await cache.keys()).filter(request => isHelperModelFile(request.url, modelId));
  let deleted = 0;
  for (const request of matches) if (await cache.delete(request)) deleted++;
  const remaining = (await cache.keys()).filter(request => isHelperModelFile(request.url, modelId)).length;
  return { matched: matches.length, deleted, remaining };
}
