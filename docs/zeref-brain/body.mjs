// CST embodied policy v1 • Cory Shane Davis. No DOM, storage or model calls.
// A tick is 100 ms. Distances are fractions of the walkable floor.
import { eligibilityUpdate } from './outer-choice.mjs';
export const actions = Object.freeze({
  // duration ticks, energy per complete action, max floor units/s
  idle: [12, -0.025, 0],
  blink: [5, 0, 0],
  breathe: [16, -0.06, 0],
  look: [6, 0.002, 0],
  turn: [6, 0.004, 0],
  step: [7, 0.012, 0.22],
  walk: [17, 0.035, 0.3],
  run: [11, 0.09, 0.65],
  jump: [8, 0.055, 0],
  sit: [14, -0.07, 0],
  rest: [23, -0.21, 0],
  approach: [16, 0.035, 0.42],
  retreat: [9, 0.025, 0.39],
  investigate: [14, 0.03, 0.31],
  play: [9, 0.04, 0.36],
  wave: [10, 0.01, 0],
  listen: [8, 0.003, 0],
  think: [10, 0.003, 0],
  speak: [7, 0.005, 0],
});
const names = Object.keys(actions);
export const gestures = Object.freeze(['sit', 'turn', 'jump', 'wave']);
export const stones = [
  { x: 0.17, y: 0.36 },
  { x: 0.84, y: 0.72 },
];
const clamp = (v, a = 0, b = 1) => (Number.isFinite(v) ? Math.max(a, Math.min(v, b)) : a);
const unit = (v) => clamp(v, -1, 1);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const cell = (o) => Math.min(4, Math.floor(o.y * 5)) * 6 + Math.min(5, Math.floor(o.x * 6));
const zeros = () => Object.fromEntries(names.map((a) => [a, 0]));
export function initial(weights = {}) {
  const w = zeros();
  for (const a of names) if (Number.isFinite(weights?.[a])) w[a] = unit(weights[a]);
  return {
    tick: 0,
    x: 0.5,
    y: 0.66,
    vx: 0,
    vy: 0,
    z: 0,
    angle: 0,
    gaze: 8,
    energy: 0.78,
    novelty: 1,
    boundary: false,
    contact: null,
    attention: 0,
    history: [],
    visited: Array(30).fill(0),
    weights: w,
    eligibility: zeros(),
    action: 'idle',
    elapsed: 0,
    remaining: 0,
    target: null,
    goal: null,
    dx: 0,
    dy: 0,
    reward: 0,
    feedback: 0,
    decisions: 0,
    updates: 0,
  };
}
function frontier(s) {
  let best,
    score = -Infinity;
  for (let i = 0; i < 30; i++) {
    const p = { x: ((i % 6) + 0.5) / 6, y: (Math.floor(i / 6) + 0.5) / 5 };
    const value = -s.visited[i] - Math.abs(dist(p, s) - 0.42) + 0.03 * Math.cos(i + s.gaze);
    if (value > score) {
      best = p;
      score = value;
    }
  }
  return best;
}
export function measured(summary, motion, now) {
  const fresh = (b) =>
    b?.label === 'MEASURED' &&
    Number.isFinite(b.updatedAt) &&
    now >= b.updatedAt &&
    now - b.updatedAt <= 3000;
  const read = (b, k) => (fresh(b) && Number.isFinite(b[k]) ? clamp(b[k]) : null);
  const mic = read(summary?.sound, 'loudness'),
    light = read(summary?.sight, 'brightness'),
    flow = summary?.sight?.motionObserved === true ? read(summary.sight, 'motion') : null;
  const acceleration =
    motion &&
    Number.isFinite(motion.at) &&
    now >= motion.at &&
    now - motion.at <= 3000 &&
    Number.isFinite(motion.magnitude)
      ? clamp(Math.abs(motion.magnitude - 9.81) / 12)
      : null;
  return { mic, light, flow, acceleration, active: [mic, light, acceleration].some(Number.isFinite) };
}
// Pure action evaluation. Absent coordinates contribute zero, including on stale replay.
export function choose(s, input = {}) {
  const { n = [], c = [], mask = [], senses = {}, phase } = input;
  const t = s.target,
    near = t && dist(s, t) < 0.115,
    free = !t,
    tired = s.energy < 0.26;
  const alert = Math.max(senses.flow ?? 0, senses.acceleration ?? 0, senses.mic ?? 0);
  const affordance = {
    idle: 0.16,
    blink: 0.19,
    breathe: 0.15,
    look: t?.kind === 'tap' ? 3 : 0.12 + alert,
    turn: s.boundary ? 1.6 : 0.15,
    step: 0.25,
    walk: 0.42 + s.novelty * 0.18,
    run: 0.2 + s.energy * 0.18,
    jump: s.contact ? 0.78 : 0.23,
    sit: 0.21,
    rest: t?.kind === 'bed' && near ? 4 : tired ? 3 : 0.11 + 0.28 * clamp(input.weather ?? 0),
    approach: t && !near ? 2.6 : null,
    retreat: s.contact || s.boundary ? 0.95 : null,
    investigate: free ? 0.47 + (input.discovery ? 0.16 : 0) + (input.starlight && !tired ? 0.92 : 0) : null,
    play: t?.kind === 'toy' && near ? 3 : null,
    wave: t?.kind === 'home' && near ? 3 : free ? 0.15 : null,
    listen: phase === 'listen' ? 6 : senses.mic > 0.12 ? 1.7 : null,
    think: phase === 'think' ? 6 : null,
    speak: phase === 'speak' ? 6 : null,
  };
  // A shoal is an ephemeral affordance. Speech, travel, energy masks and direct targets take priority.
  const fish = free && !phase && !input.routeGoal && !input.airborne && !tired ? input.shoal : null;
  if (fish) {
    if (fish.near) affordance.play = 1.65 + (fish.guide ? 0.65 : 0);
    else affordance.investigate += fish.guide ? 2.15 : 0.94;
    if (fish.leaping) affordance.look += 0.77;
  }
  if (free && !phase && !input.routeGoal && !tired && input.wake > 0.22) {
    affordance.jump += 0.9 * input.wake;
    affordance.turn += 0.41 * input.wake;
  }
  // Route requests compete with fatigue, HER54, interaction and learned action preferences.
  if (input.routeGoal) {
    affordance.walk += 1.55;
    affordance.run += 1.15 + 0.45 * s.energy;
    if (tired) affordance.rest += 2;
  }
  const scores = {},
    eligible = {};
  for (const [i, a] of names.entries()) {
    const [duration, cost, speed] = actions[a];
    const ok =
      affordance[a] !== null &&
      (cost <= s.energy || a === phase) &&
      !(speed && s.energy < 0.1) &&
      !(a === 'jump' && s.z > 0);
    eligible[a] = ok;
    // Fixed, bounded projection of actual native coordinates and masked condition.
    let drive = 0;
    for (let j = 0; j < 54; j++)
      if (Number.isFinite(n[j])) drive += unit(n[j]) * Math.sin((i + 1) * (j + 1) * 0.73);
    for (let j = 0; j < 62; j++)
      if (mask[j] === true && Number.isFinite(c[j])) drive += unit(c[j]) * Math.cos((i + 2) * (j + 2) * 0.51);
    const recent = s.history.slice(-5).filter((h) => h === a).length;
    // N[11] is the internal bias coordinate shared by words and virtual outcomes.
    const feedbackDrive = Number.isFinite(n[11]) ? 0.27 * n[11] * Math.cos(i * 2.3) : 0;
    const need = (a === 'rest' ? 0.4 * (1 - s.energy) : 0) + (a === 'walk' ? 0.08 * (1 - s.novelty) : 0);
    scores[a] = ok
      ? affordance[a] +
        (a === s.request ? 4 : 0) +
        feedbackDrive +
        0.41 * Math.tanh(drive * 0.4) +
        need +
        0.66 * s.weights[a] -
        0.32 * recent -
        (a === s.action && s.decisions > 0 ? 0.48 : 0) -
        0.65 * cost +
        0.06 * Math.cos(s.decisions * 0.8 + i * 2.1)
      : null;
  }
  const action = names.filter((a) => eligible[a]).sort((a, b) => scores[b] - scores[a])[0];
  const goal =
    action === 'approach' || action === 'play'
      ? (t ?? fish)
      : fish && action === 'look'
        ? fish
        : action === 'investigate'
          ? (input.starlight ?? fish ?? stones[s.decisions % 2])
          : action === 'retreat'
            ? { x: 1 - s.x, y: 1 - s.y }
            : frontier(s);
  return { action, goal: input.routeGoal && actions[action][2] ? input.routeGoal : goal, eligible, scores };
}
function reinforce(s, a, reward) {
  s.weights[a] = unit(0.9995 * s.weights[a] + 0.15 * reward * Math.min(1, s.eligibility[a]));
  s.updates++;
}
// Committed simulation only. A copy allows matched replay without side effects.
export function advance(prev, input = {}) {
  const s = {
    ...prev,
    tick: prev.tick + 1,
    visited: prev.visited.slice(),
    weights: { ...prev.weights },
    eligibility: { ...prev.eligibility },
  };
  const event = input.event;
  if (s.tick > (s.ratingUntil ?? 0)) s.feedback = 0;
  if (input.learn !== false && event?.kind === 'rate' && [1, -1].includes(event.value)) {
    s.feedback = event.value;
    s.ratingUntil = s.tick + 10;
    reinforce(s, s.action, s.feedback);
    s.remaining = 0;
  }
  if (
    ['tap', 'toy', 'home', 'bed', 'star'].includes(event?.kind) &&
    [event.x, event.y].every(Number.isFinite)
  ) {
    s.target = { kind: event.kind, x: clamp(event.x), y: clamp(event.y), until: s.tick + 55 };
    // A fast drag can leave the play radius before the play animation ends.
    // Re-evaluate the target immediately instead of clearing a moved toy on play completion.
    if (
      event.kind !== 'toy' ||
      !(s.action === 'approach' || (s.action === 'play' && dist(s, s.target) < 0.115))
    )
      s.remaining = 0;
    else s.goal = s.target;
  }
  // A long native generation may outlast the approach window.
  if (s.target?.kind === 'home' && input.phase) s.target = { ...s.target, until: s.tick + 55 };
  if (s.target && s.tick > s.target.until) {
    s.target = null;
    s.remaining = 0;
  }
  // A request still passes the energy and affordance checks. No arbitrary
  // strings, browser capabilities or transcript enter the action space.
  if (event?.kind === 'gesture' && gestures.includes(event.action)) {
    s.request = event.action;
    s.remaining = 0;
  }
  if (input.phase !== prev.phase) {
    s.phase = input.phase;
    s.remaining = 0;
  }
  if (s.remaining <= 0) {
    const choice = choose(s, input);
    Object.assign(s, choice);
    if (!input.phase) s.request = null;
    s.decisions++;
    s.elapsed = 0;
    s.remaining = actions[s.action][0];
    s.history = [...s.history, s.action].slice(-12);
    for (const a of names) s.eligibility[a] = eligibilityUpdate(s.eligibility[a], a === s.action ? 1 : 0, 1);
    s.origin = { x: s.x, y: s.y };
    s.newCells = 0;
    s.blocked = false;
    s.touched = false;
    s.privateAction = false;
  }
  const a = s.action,
    [duration, cost, speed] = actions[a];
  if (input.senses?.active && !input.teach) s.privateAction = true;
  s.elapsed++;
  s.remaining--;
  if (s.goal?.kind === 'shoal' && input.shoal && s.action === 'investigate' && !s.target)
    s.goal = {
      ...input.shoal,
      x: 0.74 * s.goal.x + 0.26 * input.shoal.x,
      y: 0.74 * s.goal.y + 0.26 * input.shoal.y,
    };
  const goal = input.route?.(s, s.goal) ?? s.goal,
    range = dist(goal, s),
    dx = goal.x - s.x,
    dy = goal.y - s.y;
  const focus = s.target ?? goal;
  s.gaze =
    event?.kind === 'tap' && Number.isInteger(event.gaze)
      ? clamp(event.gaze, 0, 15)
      : a === 'look' && s.elapsed > 1
        ? s.gaze
        : (Math.round((Math.atan2(focus.x - s.x, s.y - focus.y) * 8) / Math.PI) + 16) % 16;
  s.attention = s.target ? 1 : Math.max(0, s.attention - 0.04);
  if (speed || a === 'turn') s.angle = Math.atan2(dy, dx);
  // Semi-implicit velocity smoothing with a hard bound on remaining distance.
  const boost = input.starRun && a === 'run' ? 1.16 : 1;
  const velocity = (axis) =>
    speed && range > 0.012 ? (axis * speed * boost * (input.routeScale ?? 1)) / range : 0;
  s.vx = 0.52 * s.vx + 0.48 * velocity(dx);
  s.vy = 0.52 * s.vy + 0.48 * velocity(dy);
  const dt = speed ? Math.min(0.1, range / Math.max(0.001, Math.hypot(s.vx, s.vy))) : 0.1;
  const proposed = input.airborne ? { x: s.x, y: s.y } : input.ground?.(s.x + s.vx * dt, s.y + s.vy * dt);
  const x = proposed?.x ?? s.x + s.vx * dt,
    y = proposed?.y ?? s.y + s.vy * dt;
  if (input.airborne) {
    s.vx = s.vy = 0;
    s.privateAction = true;
  }
  if (proposed?.contact) {
    s.vx = dt ? (x - prev.x) / dt : 0;
    s.vy = dt ? (y - prev.y) / dt : 0;
  }
  s.x = clamp(x);
  s.y = clamp(y);
  s.dx = s.x - prev.x;
  s.dy = s.y - prev.y;
  s.boundary = s.x !== x || s.y !== y;
  if (x !== s.x) s.vx = 0;
  if (y !== s.y) s.vy = 0;
  s.z = a === 'jump' ? Math.max(0, 4 * (s.elapsed / duration) * (1 - s.elapsed / duration)) : 0;
  s.contact =
    s.z > 0 || input.airborne
      ? null
      : s.boundary
        ? 'edge'
        : proposed?.contact
          ? proposed.contact
          : s.target && dist(s, s.target) < 0.105
            ? s.target.kind
            : !input.onDeck && stones.some((p) => dist(s, p) < 0.095)
              ? 'crystal'
              : null;
  if (a === 'approach' && s.contact === s.target?.kind) s.remaining = 0;
  s.blocked ||= s.boundary;
  s.touched ||= !!s.contact && !s.boundary;
  s.energy = clamp(s.energy - (cost / duration) * (input.crown && a === 'rest' ? 1.35 : 1));
  const k = cell(s);
  s.novelty = 1 / (1 + s.visited[k]);
  if (!s.visited[k]) s.newCells++;
  s.visited[k] = Math.min(255, s.visited[k] + 1);
  if (s.remaining === 0) {
    s.reward = unit(
      (speed ? 0.18 * Math.min(1, dist(s.origin, s) * 3) : 0) +
        0.29 * Math.min(2, s.newCells) +
        (s.touched ? 0.22 : 0) -
        (s.blocked ? 0.65 : 0) -
        Math.max(0, cost),
    );
    if (!s.privateAction && input.learn !== false) {
      const salience =
        input.teach && input.senses?.active
          ? 0.15 * Math.max(input.senses.flow ?? 0, input.senses.mic ?? 0, input.senses.acceleration ?? 0)
          : 0;
      reinforce(s, a, unit(s.reward + salience));
    }
    if (a === 'look' && s.target?.kind === 'tap') s.target = { ...s.target, kind: 'point' };
    if (
      (a === 'rest' && s.target?.kind === 'bed' && s.touched) ||
      ['play', 'wave'].includes(a) ||
      (['point', 'star'].includes(s.target?.kind) && s.touched)
    )
      s.target = null;
  }
  return s;
}
export function outcome(s) {
  const round = (v) => +v.toFixed(5);
  return {
    schema: 'cst-call-body/v1',
    label: 'SIMULATED',
    tick: s.tick,
    action: s.action,
    x: round(s.x),
    y: round(s.y),
    dx: round(s.dx),
    dy: round(s.dy),
    contact: s.contact,
    boundary: s.boundary,
    attention: round(s.attention),
    novelty: round(s.novelty),
    energy: round(s.energy),
    coverage: s.visited.filter(Boolean).length,
    reward: round(s.reward),
    feedback: s.feedback,
    updates: s.updates,
  };
}
export function bodyBias(o) {
  if (o?.schema !== 'cst-call-body/v1' || o.label !== 'SIMULATED' || !names.includes(o.action)) return null;
  const b =
    0.11 * (o.x - 0.5) +
    0.09 * (o.y - 0.5) +
    0.7 * o.dx +
    0.6 * o.dy +
    0.06 * o.novelty +
    0.06 * o.attention +
    0.08 * o.reward +
    0.13 * o.feedback +
    (o.boundary ? -0.09 : o.contact ? 0.06 : 0) +
    0.05 * (o.energy - 0.5);
  return Number.isFinite(b) ? clamp(b, -0.35, 0.35) : null;
}
export function grounding(o) {
  return bodyBias(o) === null
    ? ''
    : `SIMULATED Call world, tick ${o.tick}. Your action is ${o.action}. You are ${o.x < 0.35 ? 'left' : o.x > 0.65 ? 'right' : 'center'}, ${o.y > 0.5 ? 'near' : 'far'}. Contact: ${o.contact ?? 'none'}. Visited ${o.coverage}/30 cells. This describes a virtual body only.`;
}
