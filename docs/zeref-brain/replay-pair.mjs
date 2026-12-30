// Keep the exporter's exact prompt separate from today's folded Talk assembly.
import {reply,generate,formatPrompt} from './core.mjs';

export async function replayPair(ort, session, dims, tok, g) {
  const same = (a,b) => a.length === b.length && a.every((v,i) => v === b[i]);
  const ids = tok.encode(formatPrompt(g.messages), true);
  if (!same(ids,g.prompt_ids)) throw Error('export prompt tokenization mismatch');
  const serving = await reply(ort, session, dims, tok, g.history, g.text);
  const samePrompt = same(ids,serving.promptIds);
  // Neither branch receives persistent state or publishes any write.
  const frozen = samePrompt ? serving : await generate(ort, session, dims, ids);
  return {
    serving, samePrompt,
    servingMatch: samePrompt && same(serving.tokenIds,g.torch_ids),
    frozenMatch: same(frozen.tokenIds,g.torch_ids),
    frozenText: tok.decode(frozen.tokenIds),
    frozenIds: frozen.tokenIds,
  };
}
