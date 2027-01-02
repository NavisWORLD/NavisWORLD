// Moonriver V7. A SIMULATED 8 m stream, integrated by the existing 10 Hz body clock.
// x,y are floor fractions, vx and current in fractions/s. No timer, device or storage.
import { brook, surface } from './trails.mjs';
const sat = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
export const gaussian = (x, sigma) => Math.exp(-0.5 * (x / sigma) ** 2);
export function channel(id) {
  const fish = Array.from({ length: 3 }, (_, i) => {
    const x = 0.18 + 0.31 * i + 0.045 * Math.sin(id * 7 + i);
    return {
      x,
      y: brook(x),
      px: x,
      py: brook(x),
      vx: i === 1 ? -0.06 : 0.08,
      dir: i === 1 ? -1 : 1,
      leap: 0,
      shy: 0,
    };
  });
  return {
    id,
    fish,
    flow: 0,
    current: 0.08,
    age: 0,
    tail: [],
    cool: 0,
    pressure: 0,
    contact: 0,
    focus: 0,
    seek: 0,
    wet: false,
  };
}
function impulse(r, x, y, power, source) {
  if (r.tail.length >= 6) r.tail.shift();
  r.tail.push({ x, y, power, age: 0, source });
}
// Impulses travel downstream, expanding and fading over 1.6 s.
export function density(r, x, y) {
  let sum = 0;
  for (const drop of r.tail) {
    const age = drop.age;
    sum +=
      drop.power * gaussian(Math.hypot(x - drop.x, y - drop.y), 0.049 + age * 0.064) * Math.exp(-age * 2.3);
  }
  return sat(sum);
}
export function drift(w, body, event) {
  const r = (w.river ??= channel(w.memory.at));
  if (w.flight || w.bridge || w.request !== null) {
    r.focus = 0;
    r.tail.length = 0;
    r.seek = 0;
    r.pressure = 0;
    r.wet = false;
    return null;
  }
  r.age++;
  r.current = 0.084 + 0.055 * w.rain + 0.022 * w.wind;
  r.flow = (r.flow + 0.1 * r.current) % 84;
  r.cool = Math.max(0, r.cool - 1);
  r.seek = Math.max(0, r.seek - 1);
  for (const q of r.tail) {
    q.x += r.current * 0.042;
    q.age += 0.1;
  }
  while (r.tail[0]?.age >= 1.6) r.tail.shift();
  const touch =
    ['toy', 'tap'].includes(event?.kind) &&
    Number.isFinite(event.x + event.y) &&
    surface(event.x, event.y) === 'brook';
  if (touch) impulse(r, event.x, event.y, 0.85, 'touch');
  if (event?.kind === 'river') r.seek = 42;
  else if (event?.kind && event.kind !== 'rate') r.seek = 0;
  let best = Infinity;
  for (const [i, f] of r.fish.entries()) {
    f.px = f.x;
    f.py = f.y;
    const d = dist(body, f),
      k = density(r, f.x, f.y);
    const threat = Math.max(k, !body.z && d < 0.14 ? gaussian(d, 0.085) : 0);
    f.shy = Math.max(f.shy * 0.8, threat);
    if (threat > 0.28) f.dir = f.x < (touch ? event.x : body.x) ? -1 : 1;
    if (f.x < 0.085) f.dir = 1;
    if (f.x > 0.915) f.dir = -1;
    const speed = 0.054 + 0.038 * Math.sin(0.102 * r.age + 2 * i) + 0.36 * f.shy;
    f.vx += 0.5 * (f.dir * speed + 0.16 * r.current - f.vx);
    f.x = sat(f.x + f.vx * 0.1, 0.04, 0.96);
    f.y = brook(f.x) + 0.025 * Math.sin(0.173 * r.age + i * 3.2);
    if (f.leap) {
      if (++f.leap > 8) {
        f.leap = 0;
        impulse(r, f.x, f.y, 0.42, 'fish');
      }
    } else if ((r.age + 37 * i + r.id * 17) % 119 === 23) f.leap = 1;
    const score = d + 0.15 * f.shy - 0.14 * (f.leap > 0) - 0.06 * Math.cos(i * 4 + 0.067 * r.age);
    if (score < best) {
      best = score;
      r.focus = i;
    }
  }
  r.pressure = density(r, body.x, body.y);
  const f = r.fish[r.focus];
  if ((r.age < 75 || r.cool || r.age % 107 > 37) && !r.seek) return null;
  const x = sat(f.x + 0.54 * f.vx, 0.08, 0.92);
  return { x, y: brook(x), kind: 'shoal', near: dist(f, body) < 0.161, leaping: !!f.leap, guide: !!r.seek };
}
export function senseRiver(w, s, prev, floor) {
  const r = w.river;
  r.contact = 0;
  if (w.memory.at !== r.id) {
    w.river = channel(w.memory.at);
    return;
  }
  if (w.bridge || w.flight) return;
  const wet = floor === 'brook';
  const impact = wet && (!r.wet || prev.z > 0 || (s.action === 'play' && s.elapsed === 2));
  const stride = wet && Math.hypot(s.dx, s.dy) > 0.012 && r.age % 4 === 0;
  if (impact || stride) {
    r.contact = impact ? sat(0.58 + Math.hypot(s.vx, s.vy) * 0.54 + (prev.z ? 0.26 : 0)) : 0.32;
    impulse(r, s.x, s.y, r.contact, 'paw');
    r.pressure = density(r, s.x, s.y);
    if (impact) {
      r.cool = 26;
      r.seek = 0;
      s.novelty = 1;
    }
  }
  if (s.action === 'play' && s.goal?.kind === 'shoal' && s.elapsed === 1) {
    r.cool = 28;
    r.seek = 0;
    if (!wet && dist(s, s.goal) < 0.17) impulse(r, s.goal.x, s.goal.y, 0.59, 'play');
  }
  r.wet = wet;
}
