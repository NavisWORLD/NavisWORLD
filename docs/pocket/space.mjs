// Cory Shane Davis • CST. Pure SIMULATED island coordinates, no device capabilities.
import { drift, senseRiver, channel } from './river.mjs';
import { observeStars, collect, constellation } from './starfall.mjs';
import {
  advance,
  stones,
  outcome,
  bodyBias,
  grounding,
} from '../zeref-brain/body.mjs?v=trail4-span5-star6-river7';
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
    stars:
      Number.isInteger(value?.stars) && value.stars >= 0 && value.stars <= 31
        ? value.stars & (mask(value?.visited, 31) | (1 << at))
        : 0,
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
    bridge: null,
    clock: 0,
    river: channel(memory.at),
    skyAge: 0,
    burst: -100,
    rain: 0,
    light: 0.48,
    nextTrip: 300,
    dirty: !saved,
    request: null,
  };
}
export function fly(w, id) {
  if (
    !Number.isInteger(id) ||
    !places[id] ||
    id === w.memory.at ||
    w.flight ||
    w.bridge ||
    !unlocked(w.memory, id)
  )
    return false;
  w.request = id;
  return true;
}
// Moonbridge V5. Coordinates on the deck are fractional span and centreline.
// Land coordinates stay local to each island. Only the landing updates memory.
export function nextShore(m) {
  const next = (m.at + 1) % places.length;
  return unlocked(m, next) ? next : 0;
}
export function cross(w, to = nextShore(w.memory)) {
  const from = w.memory.at;
  if (
    w.bridge ||
    w.flight ||
    w.request !== null ||
    !Number.isInteger(to) ||
    !places[to] ||
    from === to ||
    !unlocked(w.memory, to)
  )
    return false;
  const a = places[from].origin,
    b = places[to].origin;
  const angle = Math.atan2(b[0] - a[0], b[2] - a[2]);
  function gate(i, sign) {
    const { x, y } = resolve(i, 0.5 + sign * 0.48 * Math.sin(angle), 0.5 + sign * 0.48 * Math.cos(angle));
    return { x, y };
  }
  const start = gate(from, 1),
    end = gate(to, -1);
  const u = xyz(from, start),
    v = xyz(to, end);
  const dx = v[0] - u[0],
    dz = v[2] - u[2];
  w.bridge = {
    from,
    to,
    start,
    end,
    u,
    v,
    length: Math.hypot(dx, dz),
    yaw: Math.atan2(dx, dz),
    active: false,
    returning: false,
    reset: true,
  };
  return true;
}
export function reverse(w) {
  const b = w.bridge;
  if (!b) return;
  if (!b.active) w.bridge = null;
  else {
    b.returning = !b.returning;
    b.reset = true;
  }
}
export function deck(b, t) {
  t = clamp(t);
  const pos = b.u.map((x, i) => x + (b.v[i] - x) * t);
  // Raised abutments clear the rocky coast. A hanging centre sags over open air.
  const edge = Math.min(t, 1 - t) * b.length;
  pos[1] +=
    0.085 + Math.min(1, edge / 1.6) * 1.22 - Math.sin(Math.PI * t) ** 2 * Math.min(1.65, b.length * 0.063);
  return pos;
}
export function locate(w, p, alpha = 1) {
  if (w.bridge?.active) return deck(w.bridge, p.x);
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
  if (!w.flight && !w.bridge) w.skyAge = Math.min(58, w.skyAge + 1);
  const stars = observeStars(w);
  if (input.event?.kind === 'star')
    input = { ...input, event: stars.ready ? { kind: 'star', ...stars.point } : null };
  // Bounded daylight and shower fronts run on the visible clock. Real HER54 coordinates
  // only modulate their simulated phase and wind. No weather is labelled measured.
  const n = (k) => (Number.isFinite(input.n?.[k]) ? clamp(input.n[k], -1, 1) : 0);
  w.light = 0.5 + 0.5 * Math.sin(w.clock * 0.0024 - 0.62 + 0.07 * n(7));
  w.rain += 0.045 * (clamp((Math.sin(w.clock * 0.009 + id * 1.3 + 0.08 * n(5)) - 0.58) * 3) - w.rain);
  w.wind = 0.36 * Math.sin(w.clock * 0.033) + 0.15 * n(8);
  if (w.bridge && ['home', 'toy', 'bed', 'tap'].includes(input.event?.kind)) {
    if (!w.bridge.active) w.bridge = null;
    else {
      const b = w.bridge;
      if (input.event.kind === 'home') b.returning = true;
      else if (input.event.kind === 'tap') b.returning = input.event.x < prev.x;
      b.reset = true;
      input = { ...input, event: null };
    }
  }
  const b = w.bridge,
    onDeck = !!b?.active;
  if (b?.reset) {
    prev = { ...prev, target: null, remaining: 0, request: null, vx: 0, vy: 0 };
    b.reset = false;
  }
  if (input.event && !w.flight) w.request = null;
  if (input.event?.kind === 'toy' && !w.flight) {
    const { x, y } = resolve(id, input.event.x, input.event.y);
    if (Number.isFinite(x + y)) {
      m.toy[id] = { x, y };
      w.dirty = true;
    }
  }
  if (input.event?.kind === 'river' && !w.flight && !b && !prev.z) {
    prev = { ...prev, target: null, remaining: 0, request: null };
  }
  const shoal = drift(w, prev, input.event);
  const pending = w.request !== null && !input.phase && prev.energy > 0.12 && !prev.z;
  const launch =
    w.spring && !w.flight && !input.event && !input.phase && !prev.z && prev.target?.kind !== 'tap';
  w.spring = false;
  const proposal = pending || launch ? { kind: 'gesture', action: 'jump' } : input.event;
  let s = advance(prev, {
    ...input,
    event: w.flight ? null : proposal,
    routeGoal: b ? (onDeck ? { x: b.returning ? 0 : 1, y: 0.5 } : b.start) : null,
    routeScale: onDeck ? size / b.length : 1,
    onDeck,
    shoal: stars.ready && !shoal?.guide ? null : shoal,
    wake: w.river.pressure,
    starlight: stars.ready && !shoal?.guide ? stars.point : null,
    starRun: stars.stage >= 2,
    crown: stars.stage === 3,
    ground: onDeck ? (x) => ({ x: clamp(x), y: 0.5 }) : (x, y) => resolve(id, x, y),
    route: onDeck ? null : (s, goal) => detour(s, goal, limits(id)),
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
  if (b) {
    const arrived = onDeck
      ? (b.returning ? s.x : 1 - s.x) * b.length < Math.max(0.11, 0.013 * b.length)
      : Math.hypot(s.x - b.start.x, s.y - b.start.y) < 0.022;
    if (arrived && !s.z && !input.phase) {
      if (onDeck) {
        m.at = b.returning ? b.from : b.to;
        m.visited |= 1 << m.at;
        w.dirty = true;
        w.nextTrip = w.clock + 300;
        w.bridge = null;
      } else {
        b.active = true;
        b.reset = true;
      }
      Object.assign(s, onDeck ? (b.returning ? b.start : b.end) : { x: 0, y: 0.5 }, {
        dx: 0,
        dy: 0,
        vx: 0,
        vy: 0,
        target: null,
        remaining: 0,
        visited: Array(30).fill(0),
        contact: onDeck ? 'landing' : 'bridge',
        novelty: 1,
      });
    }
  } else if (w.flight) {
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
    collect(w, s, stars);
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
      const to = options.sort((a, b) => score(b) - score(a))[0];
      if (to === nextShore(m) && s.energy > 0.48 && n(11) > 0.15) cross(w, to);
      else fly(w, to);
    }
  }
  if (id !== m.at) {
    w.skyAge = 0;
    w.burst = -100;
  }
  const floor = w.flight || s.z ? 'air' : w.bridge?.active ? 'bridge' : surface(s.x, s.y);
  if (
    !w.bridge &&
    floor === 'spring' &&
    w.floor !== 'spring' &&
    !prev.z &&
    w.clock >= (w.cooldown ?? 0) &&
    !input.phase
  ) {
    w.spring = true;
    w.cooldown = w.clock + 18;
  }
  if (floor === 'brook' && w.floor !== 'brook') s.novelty = 1;
  senseRiver(w, s, prev, floor);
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
    stream: {
      speedMps: round(w.river.current * size),
      pressure: round(w.river.pressure),
      splash: round(w.river.contact),
      following: s.goal?.kind === 'shoal',
    },
    stars: constellation(m).count,
    evolution: constellation(m).name,
    surface: w.floor ?? surface(s.x, s.y),
    to: w.flight
      ? places[w.flight.to].name
      : w.bridge
        ? places[w.bridge.returning ? m.at : w.bridge.to].name
        : null,
    ...(w.bridge
      ? {
          route: w.bridge.active ? 'bridge' : 'approach',
          spanMetres: round(w.bridge.length),
          progress: w.bridge.active ? round(s.x) : 0,
        }
      : {}),
    elevation: round(pos[1] + (w.flight ? 0 : s.z)),
    rain: round(w.rain),
    daylight: round(w.light),
    lit: (m.blooms >> (2 * m.at)) & 3,
  };
  const bias = clamp(
    bodyBias(o) +
      0.019 * w.river.contact +
      0.008 * w.river.pressure +
      (s.contact === 'starlight' ? 0.05 : 0) +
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
      grounding(o) +
      ' SIMULATED ' +
      o.world.place +
      (w.river.contact ? ' splashing in the brook' : s.goal?.kind === 'shoal' ? ' tracking river fish' : '') +
      (s.contact === 'starlight' ? ' found a fallen star' : '') +
      (o.world.to ? (w.bridge ? ' via the moonbridge to ' : ' flying to ') + o.world.to : '') +
      '.',
  };
}
