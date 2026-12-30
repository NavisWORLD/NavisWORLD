// A local accelerator. The transcript pages and canonical root are unmodified.
// One index per head. Pre-index archives backfill at most eight pages per turn.
import { residentSecret } from './turn-grounding.mjs?v=user2';
import { foldedCandidatesFromMessages, retainFoldedIndexCandidates } from './folded-continuity.mjs?v=fold3';

export const FOLD_INDEX_SCHEMA = 'zeref-folded-index/v2';

export function addEvidence(index, messages, sequence) {
  let { word = null, conflict = false, candidates = [] } = index || {};
  for (const turn of messages) {
    if (turn.role !== 'user') continue;
    const next = residentSecret([turn], '');
    if (!next && /\bsecret word\b.{0,50}(?:\bis\b|=|:)\s*(?:never|not|no)\b/i.test(turn.content)) conflict = true;
    if (next && word && next.toLowerCase() !== word.toLowerCase()) conflict = true;
    if (next) word = next;
  }
  const snippets = foldedCandidatesFromMessages(messages, {orderOffset: sequence * 2, pageSequence: sequence});
  const kept = retainFoldedIndexCandidates([...candidates, ...snippets]);
  return { word: conflict ? null : word, conflict, candidates: kept };
}

export async function advanceIndex(previous, root, messages, readNode, sha256) {
  const old = previous?.turnIndex;
  if (old && (old.rootHash !== previous.rootHash || old.digest !== await sha256(old.body))) {
    throw new Error('Transcript index digest mismatch');
  }
  // Legacy sparse top-8 indices are rebuilt incrementally from verified
  // pages. No archive rewrite, and at most eight old pages per append.
  const current = old?.body.schema === FOLD_INDEX_SCHEMA;
  let cursor = current ? old.body.cursor : previous?.headNodeId;
  let remaining = current ? old.body.remaining : previous?.pageCount || 0;
  if (!Number.isSafeInteger(remaining) || remaining < 0 || remaining > (previous?.pageCount || 0)) {
    throw new Error('Transcript index remaining count mismatch');
  }
  let evidence = old?.body.evidence;
  for (let i = 0; i < 8 && remaining > 0; i++) {
    const page = await readNode(cursor);
    if (!page || page.identity !== root.identity || page.sequence !== remaining) throw new Error('Transcript index lineage mismatch');
    const {id, digest, ...data} = page;
    if (id !== cursor || digest !== cursor || await sha256(data) !== digest) throw new Error('Transcript index page digest mismatch');
    evidence = addEvidence(evidence, data.messages, remaining);
    cursor = data.previousDigest;
    remaining--;
  }
  evidence = addEvidence(evidence, messages, root.pageCount);
  // Once every earlier page has been verified, prefer exact page and
  // message coordinates exclusively. A legacy extract never changes the
  // canonical chain and an unindexed source remains in the full archive.
  if (remaining === 0) evidence.candidates = evidence.candidates.filter(c => Number.isSafeInteger(c.pageSequence));
  const body = {schema:FOLD_INDEX_SCHEMA, rootHash:root.rootHash, remaining, cursor:cursor || null, evidence};
  return {rootHash:root.rootHash, body, digest:await sha256(body)};
}
