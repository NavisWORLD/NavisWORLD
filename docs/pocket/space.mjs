// Cory Shane Davis • CST. Pure SIMULATED island coordinates, no device capabilities.
import { advance, stones, outcome, bodyBias, grounding } from '../zeref-brain/body.mjs?v=trail4';
import { surface, detour } from './trails.mjs';
export const places = [
  { name: 'Luna Meadow', origin: [0, 0, 0], grass: 0x477283, leaf: 0xea80b4, light: 0xffc18b },
  { name: 'Firefly Wood', origin: [-16, 1.6, -13], grass: 0x235f69, leaf: 0x20b9bb, light: 0xffcd57 },
  { name: 'Amethyst Grotto', origin: [-6, -3.4, -32], grass: 0x594881, leaf: 0xd290ff, light: 0x7dffff },
  { name: 'Ribbon Falls', origin: [22, -2, -18], grass: 0x275b83, leaf: 0x7487f3, light: 0x55ffe0 },
  { name: 'Sunseed Isle', origin: [19, 3, 9], grass: 0x96606c, leaf: 0xfa805f, light: 0xffda6e },
];
export const size = 8,
  flightTicks = 26;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const height = (i, x, z) =>
  0.16 * Math.sin(1.08 * x + i + 0.42 * z) +
  0.11 * Math.cos(0.9 * z - 0.55 * x) +
  0.32 * Math.exp(-((x - 2) ** 2 + (z + 2) ** 2) / 3);
export function xyz(i, p) {
  const [u, h, v] = places[i].origin,
    x = (p.x - 0.5) * size,
    z = (p.y - 0.5) * size;
  return [u + x, h + height(i, x, z), v + z];
}
export function limits(i) {
  return [
    ...stones.map((p) => ({ ...p, r: 0.084, kind: 'crystal' })),
    { x: 0.34, y: 0.22, r: 0.074, kind: i === 2 ? 'column' : 'tree' },
    { x: 0.74, y: 0.29, r: 0.066, kind: 'rock' },
  ];
}
export function resolve(i, x, y) {
  let contact = null;
  for (const obj of limits(i)) {
    const dx = x - obj.x,
      dy = y - obj.y,
      d = Math.hypot(dx, dy);
    if (d >= obj.r) continue;
    x = obj.x + obj.r * (d ? dx / d : 1);
    y = obj.y + obj.r * (d ? dy / d : 0);
    contact = obj.kind;
  }
  return { x: clamp(x), y: clamp(y), contact };
}
export function restore(value) {
  const valid = (v) => Number.isInteger(v) && v >= 0 && v < places.length;
  const mask = (v, m) => (Number.isInteger(v) ? v & m : 0);
  const at = valid(value?.at) ? value.at : 0;
  return {
    at,
    visited: mask(value?.visited, 31) | (1 << at),
    blooms: mask(value?.blooms, 1023),
    toy: Array.from({ length: 5 }, (_, i) => {
      const p = value?.toy?.[i];
      return [p?.x, p?.y].every(Number.isFinite) ? { x: clamp(p.x), y: clamp(p.y) } : { x: 0.76, y: 0.58 };
    }),
  };
}
export const unlocked = (m, id) => id !== 4 || !!(m.blooms & 48) || !!(m.visited & 16);
export function createSpace(saved) {
  const memory = restore(saved);
  return {
    memory,
    flight: null,
    clock: 0,
    rain: 0,
    light: 0.48,
    nextTrip: 300,
    dirty: !saved,
    request: null,
  };
}
export function fly(w, id) {
  if (!Number.isInteger(id) || !places[id] || id === w.memory.at || w.flight || !unlocked(w.memory, id))
    return false;
  w.request = id;
  return true;
}
export function locate(w, p, alpha = 1) {
  const a = xyz(w.memory.at, p),
    f = w.flight;
  if (!f) return a;
  const t = clamp((f.step - 1 + alpha) / flightTicks),
    u = t * t * (3 - 2 * t),
    b = xyz(f.to, { x: 0.5, y: 0.66 });
  return f.start.map((v, i) => v + (b[i] - v) * u + (i === 1 ? 4 * 4.4 * t * (1 - t) : 0));
}
export function step(w, prev, input) {
  const m = w.memory,
    id = m.at;
  w.clock++;
  // Bounded daylight and shower fronts run on the visible clock. Real HER54 coordinates
  // only modulate their simulated phase and wind. No weather is labelled measured.
  const n = (k) => (Number.isFinite(input.n?.[k]) ? clamp(input.n[k], -1, 1) : 0);
  w.light = 0.5 + 0.5 * Math.sin(w.clock * 0.0024 - 0.62 + 0.07 * n(7));
  w.rain += 0.045 * (clamp((Math.sin(w.clock * 0.009 + id * 1.3 + 0.08 * n(5)) - 0.58) * 3) - w.rain);
  w.wind = 0.36 * Math.sin(w.clock * 0.033) + 0.15 * n(8);
  if (input.event && !w.flight) w.request = null;
  if (input.event?.kind === 'toy' && !w.flight) {
    const { x, y } = resolve(id, input.event.x, input.event.y);
    if (Number.isFinite(x + y)) {
      m.toy[id] = { x, y };
      w.dirty = true;
    }
  }
  const pending = w.request !== null && !input.phase && prev.energy > 0.12 && !prev.z;
  const launch =
    w.spring && !w.flight && !input.event && !input.phase && !prev.z && prev.target?.kind !== 'tap';
  w.spring = false;
  const proposal = pending || launch ? { kind: 'gesture', action: 'jump' } : input.event;
  let s = advance(prev, {
    ...input,
    event: w.flight ? null : proposal,
    ground: (x, y) => resolve(id, x, y),
    route: (s, goal) => detour(s, goal, limits(id)),
    airborne: !!w.flight,
    weather: w.rain,
    discovery: ((m.blooms >> (2 * id)) & 3) !== 3,
  });
  if (pending && s.action === 'jump' && s.elapsed === 1) {
    w.flight = {
      step: 0,
      to: w.request,
      start: xyz(id, s),
      delta: places[w.request].origin.map((x, i) => x - places[id].origin[i]),
    };
    w.request = null;
  }
  if (w.flight) {
    const f = w.flight;
    f.step++;
    s.energy = clamp(s.energy - 0.003);
    s.target = null;
    s.contact = null;
    if (f.step >= flightTicks) {
      w.flight = null;
      m.at = f.to;
      m.visited |= 1 << f.to;
      w.dirty = true;
      Object.assign(s, {
        x: 0.5,
        y: 0.66,
        dx: 0,
        dy: 0,
        vx: 0,
        vy: 0,
        z: 0,
        remaining: 0,
        visited: Array(30).fill(0),
        contact: 'landing',
        novelty: 1,
      });
      w.nextTrip = w.clock + 300;
    }
  } else {
    for (const [j, p] of stones.entries()) {
      const bit = 1 << (2 * id + j);
      if (!(m.blooms & bit) && Math.hypot(s.x - p.x, s.y - p.y) < 0.112 && !s.z) {
        m.blooms |= bit;
        s.novelty = 1;
        w.dirty = true;
      }
    }
    // An autonomous investigation can lead to a new island. Use the existing
    // masked jump choice as the only takeoff, including for requested trips.
    if (
      w.clock > w.nextTrip &&
      !s.target &&
      !input.event &&
      !input.phase &&
      s.action === 'investigate' &&
      s.elapsed === 1
    ) {
      const options = places.map((_, i) => i).filter((i) => i !== id && unlocked(m, i));
      const score = (i) =>
        ((m.visited >> i) & 1 ? 0 : 1) + 0.35 * n(17 + i) + 0.18 * Math.cos(s.decisions + i);
      fly(w, options.sort((a, b) => score(b) - score(a))[0]);
    }
  }
  const floor = w.flight || s.z ? 'air' : surface(s.x, s.y);
  if (floor === 'spring' && w.floor !== 'spring' && !prev.z && w.clock >= (w.cooldown ?? 0) && !input.phase) {
    w.spring = true;
    w.cooldown = w.clock + 18;
  }
  if (floor === 'brook' && w.floor !== 'brook') s.novelty = 1;
  w.floor = floor;
  return s;
}
export function describe(w, s) {
  const o = outcome(s),
    m = w.memory;
  const round = (x) => Math.round(x * 1000) / 1000;
  const pos = locate(w, s);
  o.world = {
    place: places[m.at].name,
    surface: w.floor ?? surface(s.x, s.y),
    to: w.flight ? places[w.flight.to].name : null,
    elevation: round(pos[1] + (w.flight ? 0 : s.z)),
    rain: round(w.rain),
    daylight: round(w.light),
    lit: (m.blooms >> (2 * m.at)) & 3,
  };
  const bias = clamp(
    bodyBias(o) +
      (w.floor === 'brook' ? 0.016 : w.floor === 'spring' ? 0.025 : 0) +
      0.022 * (2 * w.light - 1) -
      0.024 * w.rain +
      0.025 * Math.tanh(o.world.elevation) +
      0.02 * (w.flight ? 1 : 0),
    -0.35,
    0.35,
  );
  return {
    outcome: o,
    bias,
    grounding:
      grounding(o) + ' SIMULATED ' + o.world.place + (o.world.to ? ' flying to ' + o.world.to : '') + '.',
  };
}
