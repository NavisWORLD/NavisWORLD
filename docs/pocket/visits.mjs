import { appendMemoryEvent, latestPocketVisit } from '../zeref-brain/git-memory.mjs?v=pocket3';
import { createSpace, restore } from './space.mjs?v=trail4-span5-star6-river7';
let pending = Promise.resolve();
const isolated = () => !!globalThis.__zerefLocalModel?.active || !!globalThis.__zerefPrivateDeletionActive;
export async function recall() {
  await pending;
  if (isolated()) return createSpace();
  return createSpace(await latestPocketVisit().catch(() => null));
}
export function consolidate(w) {
  if (!w.dirty || isolated()) return;
  const content = restore(w.memory);
  w.dirty = false;
  pending = pending
    .then(async () => {
      if (isolated()) return;
      const result = await appendMemoryEvent({
        type: 'pocket_visit',
        content,
        metadata: { label: 'SIMULATED', source: 'starfall-v6' },
      });
      w.saved = result.sequence;
    })
    .catch(() => {
      w.dirty = true;
      w.failed = true;
    });
  return pending;
}
