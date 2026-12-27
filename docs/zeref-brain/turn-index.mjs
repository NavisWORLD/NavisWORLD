// A local accelerator. The transcript pages and canonical root are unmodified.
// One index per head. Pre-index archives backfill at most eight pages per turn.
import { residentSecret } from './turn-grounding.mjs?v=user2';
import { foldedCandidatesFromMessages, mergeFoldedCandidates } from './folded-continuity.mjs?v=fold1';

export function addEvidence(index, messages, sequence) {
  let { word = null, conflict = false, candidates = [] } = index || {};
  for (const turn of messages) {
    if (turn.role !== 'user') continue;
    const next = residentSecret([turn], '');
    if (!next && /\bsecret word\b.{0,50}(?:\bis\b|=|:)\s*(?:never|not|no)\b/i.test(turn.content)) conflict = true;
    if (next && word && next.toLowerCase() !== word.toLowerCase()) conflict = true;
    if (next) word = next;
  }
  const snippets = foldedCandidatesFromMessages(messages, {orderOffset: sequence * 2});
  const kept = mergeFoldedCandidates([...candidates, ...snippets], 512).candidates;
  return { word: conflict ? null : word, conflict, candidates: kept };
}

export async function advanceIndex(previous, root, messages, readNode, sha256) {
  const old = previous?.turnIndex;
  if (old && (old.rootHash !== previous.rootHash || old.digest !== await sha256(old.body))) {
    throw new Error('Transcript index digest mismatch');
  }
  let cursor = old ? old.body.cursor : previous?.headNodeId;
  let remaining = old ? old.body.remaining : previous?.pageCount || 0;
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
  const body = {rootHash:root.rootHash, remaining, cursor:cursor || null,
    evidence:addEvidence(evidence, messages, root.pageCount)};
  return {rootHash:root.rootHash, body, digest:await sha256(body)};
}
