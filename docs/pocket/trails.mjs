// In island floor units. A spring only requests a normal, energy-masked jump.
export const spring = { x: 0.64, y: 0.46, r: 0.084 };
export const brook = (x) => 0.42 + 0.13 * Math.cos(6 * x + 0.4);
export const surface = (x, y) =>
  Math.hypot(x - spring.x, y - spring.y) < spring.r
    ? 'spring'
    : Math.abs(y - brook(x)) < 0.054
      ? 'brook'
      : 'moss';

// Intersect the direct path with inflated obstacle disks, then steer around the
// nearest obstruction on the short side. Targets inside a disk are touchable.
export function detour(s, goal, objects) {
  const dx = goal.x - s.x,
    dy = goal.y - s.y,
    L = Math.hypot(dx, dy);
  if (L < 0.02) return goal;
  let best = L,
    result = goal;
  const ux = dx / L,
    uy = dy / L;
  for (const b of objects) {
    const x = b.x - s.x,
      y = b.y - s.y,
      a = x * ux + y * uy,
      offset = x * uy - y * ux;
    if (
      a <= 0 ||
      a >= best ||
      Math.abs(offset) > b.r + 0.008 ||
      Math.hypot(goal.x - b.x, goal.y - b.y) < b.r + 0.001
    )
      continue;
    const side = (offset < 0 ? -1 : 1) * (b.r + 0.032);
    best = a;
    result = { x: b.x - uy * side, y: b.y + ux * side };
  }
  return result;
}
