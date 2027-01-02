// Project the same SIMULATED pickup, bloom and rewards into both Call cameras.
import { observeStars } from './starfall.mjs';
export function starlight(scene, actor, on, guide) {
  const by = (id) => document.getElementById(id);
  const star = by('starfall'),
    plant = by('star-bloom'),
    wisp = by('star-wisp'),
    crown = by('star-crown'),
    streak = by('star-run'),
    splash = by('star-burst');
  const nodes = [star, plant, wisp, crown, streak, splash];
  on(star, 'pointerdown', (e) => e.stopPropagation());
  on(star, 'keydown', (e) => e.stopPropagation());
  on(star, 'click', guide);
  on(by('star-guide'), 'click', guide);
  const clear = () => nodes.forEach((n) => (n.hidden = true));
  function journal(w) {
    const a = observeStars(w),
      next = [
        'Find a star to awaken a wisp.',
        'Three stars unlock faster running.',
        'Five stars unlock faster rest.',
        'All five island flowers are glowing.',
      ][a.stage];
    const text = a.name + ' · ' + a.count + '/5 stars. ' + next;
    if (by('star-log').textContent !== text) by('star-log').textContent = text;
    const button = by('star-guide');
    button.disabled = !a.ready;
    const title = !a.active
      ? 'In transit'
      : a.local
        ? 'Island star found'
        : a.ready
          ? 'Investigate fallen star'
          : 'Watch the sky…';
    if (button.textContent !== title) button.textContent = title;
  }
  function draw(w, cam, p, s, alpha, still, depth, placing) {
    if (!w || !cam || w.flight) return clear();
    const a = observeStars(w),
      W = scene.clientWidth,
      H = scene.clientHeight;
    const t = still ? 0 : (w.clock - 1 + alpha) * 0.1;
    const place = (n, x, y, extra = '') => {
      n.style.transform =
        'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) translate(-50%,-50%) ' + extra;
      n.hidden = false;
    };
    const [u, v, d] = cam.project(a.point);
    const tx = u * W,
      ty = v * H;
    const visible = a.active && d > 0 && u > 0.045 && u < 0.955 && v > 0.19 && v < 0.78;
    if (!visible || a.local || !a.fall || (still && !a.ready) || placing) star.hidden = true;
    else {
      const f = still || a.ready ? 1 : Math.max(0, a.fall - (1 - alpha) / 24);
      const x = tx + (W * 0.79 - tx) * (1 - f),
        y = ty - 23 - (ty - 0.185 * H) * (1 - f * f) + 4 * Math.sin(3 * t);
      star.disabled = !a.ready;
      place(star, x, y, 'scale(' + (a.ready ? 1 + 0.06 * Math.cos(3 * t) : 0.68 + 0.32 * f) + ')');
    }
    if (visible && a.local) place(plant, tx, ty - 12, 'rotate(' + 5 * Math.sin(t) + 'deg)');
    else plant.hidden = true;
    const e = (w.clock - w.burst + alpha) / 18;
    if (visible && !still && e >= 0 && e < 1) {
      splash.style.opacity = String(1 - e);
      place(splash, tx, ty - 18, 'scale(' + (0.3 + 2 * Math.sqrt(e)) + ') rotate(' + e * 40 + 'deg)');
    } else splash.hidden = true;
    if (!a.stage) {
      wisp.hidden = crown.hidden = streak.hidden = true;
      return;
    }
    const [ax, ay] = cam.actorPoint?.(0) ?? cam.project(p);
    const h = cam.actorPoint ? (ay - cam.actorPoint(1.6)[1]) * H : actor.offsetHeight * depth;
    const x = ax * W,
      y = ay * H - (cam.actorPoint ? 0 : s.z * 65);
    const side = Math.max(-1, Math.min(1, (0.58 - x / W) * 10));
    const wx = x + side * (h * 0.5 + 9 + 7 * Math.sin(t * 1.6));
    place(
      wisp,
      wx,
      y - 0.64 * h + 9 * Math.cos(t * 2.2) - 0.55 * h * (1 - side * side),
      'rotate(' + 12 * Math.cos(3 * t) + 'deg)',
    );
    wisp.style.setProperty('--flap', String(0.72 + 0.28 * Math.sin(t * 14)));
    if (a.stage >= 3) place(crown, x, y - h - 4 + 3 * Math.sin(t * 2));
    else crown.hidden = true;
    if (!still && a.stage >= 2 && s.action === 'run')
      place(streak, x - Math.sign(s.dx) * h * 0.35, y - 12, 'scaleX(' + (s.dx < 0 ? -1 : 1) + ')');
    else streak.hidden = true;
  }
  return { draw, clear, journal };
}
