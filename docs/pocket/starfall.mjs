// Five SIMULATED finds, one per island. Only the bounded bit mask persists.
export const sites = [
  { x: 0.305, y: 0.555 },
  { x: 0.665, y: 0.655 },
  { x: 0.395, y: 0.365 },
  { x: 0.47, y: 0.77 },
  { x: 0.58, y: 0.235 },
];
export const countStars = (bits) => [1, 2, 4, 8, 16].filter((bit) => bits & bit).length;
export function constellation(memory) {
  const bits = memory.stars,
    count = countStars(bits),
    local = !!(bits & (1 << memory.at));
  const stage = count === 5 ? 3 : count >= 3 ? 2 : count ? 1 : 0;
  return {
    bits,
    count,
    stage,
    local,
    name: ['Moonwraith', 'Wisp keeper', 'Star runner', 'Aurora crown'][stage],
  };
}
export const descent = (age) => Math.max(0, Math.min(1, (age - 34) / 24));
export function observeStars(w) {
  const state = constellation(w.memory);
  const active = !w.flight && !w.bridge;
  const point = sites[w.memory.at];
  return {
    ...state,
    point,
    active,
    fall: descent(w.skyAge),
    ready: active && !state.local && w.skyAge >= 58,
  };
}
export function collect(w, s, offer) {
  if (!offer.ready || s.z || Math.hypot(offer.point.x - s.x, offer.point.y - s.y) > 0.12) return;
  w.memory.stars |= 1 << w.memory.at;
  w.dirty = true;
  w.burst = w.clock;
  s.novelty = 1;
  s.contact = 'starlight';
  s.touched = true;
  s.energy = Math.min(1, s.energy + 0.08);
  if (s.target?.kind === 'star') s.target = null;
}
