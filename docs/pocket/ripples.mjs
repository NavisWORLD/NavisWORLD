// Small screen-space Gaussian splats. Local simulation supplies all positions.
// Sigma is one quarter of the ellipse radius. No external scene or inference.
import { brook } from './trails.mjs';
import { gaussian, density } from './river.mjs';
const kernel =
  'radial-gradient(ellipse closest-side,' +
  Array.from(
    { length: 13 },
    (_, i) => 'rgba(93,255,245,' + gaussian(i / 3, 1).toFixed(4) + ') ' + ((100 * i) / 12).toFixed(2) + '%',
  ).join(',') +
  ')';
const frac = (x) => x - Math.floor(x);
export function ripples(scene) {
  const box = document.createElement('div');
  box.className = 'river-lights';
  box.setAttribute('aria-hidden', 'true');
  scene.append(box);
  const nodes = (n, kind) =>
    Array.from({ length: n }, (_, i) => {
      const el = document.createElement('i');
      el.className = kind;
      if (kind === 'fry') {
        const fins = document.createElement('b');
        el.append(fins);
      }
      if (kind === 'glint') el.style.backgroundImage = kernel;
      box.append(el);
      return el;
    });
  const glints = nodes(24, 'glint'),
    fish = nodes(3, 'fry'),
    rings = nodes(6, 'wake'),
    drops = nodes(10, 'bead');
  const hide = () => (box.hidden = true);
  function draw(w, cam, alpha, still, lean) {
    if (!cam || !w?.river || w.bridge?.active || w.flight || still) return hide();
    const r = w.river;
    box.hidden = false;
    const W = scene.clientWidth,
      H = scene.clientHeight;
    const project = cam.riverPoint ?? cam.project;
    const t = (r.age - 1 + alpha) * 0.1;
    const flow = r.flow - (1 - alpha) * 0.1 * r.current;
    const width = Math.min(1.55, Math.max(0.72, W / 410));
    function put(node, p, rot, sx, sy, opacity, dx = 0, dy = 0) {
      const [u, v, d] = p;
      if (u < -0.08 || u > 1.08 || v < 0.18 || v > 0.82 || d <= 0 || opacity <= 0.01) {
        node.hidden = true;
        return;
      }
      node.hidden = false;
      node.style.opacity = opacity.toFixed(2);
      node.style.transform =
        'translate3d(' +
        (W * u + dx).toFixed(1) +
        'px,' +
        (H * v + dy).toFixed(1) +
        'px,0) translate(-50%,-50%) rotate(' +
        rot.toFixed(3) +
        'rad) scale(' +
        (sx * width).toFixed(2) +
        ',' +
        (sy * width).toFixed(2) +
        ')';
    }
    const slope = (x, p) => {
      const [a, b] = project({ x: x + 0.012, y: brook(x + 0.012) });
      return Math.atan2((b - p[1]) * H, (a - p[0]) * W);
    };
    glints.forEach((el, i) => {
      if (lean && i >= 12) {
        el.hidden = true;
        return;
      }
      const x = 1.4 * frac(i * 0.618033989 + (flow * (i % 2 ? 1 : 1.25)) / 1.4) - 0.2;
      const y = brook(x) + 0.032 * Math.sin(i * 7.15 + t * 1.1);
      const p = project({ x, y }),
        k = density(r, x, y);
      const flash = 0.52 + 0.45 * Math.sin(t * (2 + (i % 3)) + i * 23);
      put(
        el,
        p,
        slope(x, project({ x, y: brook(x) })),
        0.53 + 0.38 * flash + k,
        0.42 + 0.32 * flash + k,
        0.31 + 0.56 * flash,
      );
    });
    fish.forEach((node, i) => {
      const f = r.fish[i];
      const x = f.px + (f.x - f.px) * alpha,
        y = f.py + (f.y - f.py) * alpha;
      const leap = f.leap ? (f.leap - 1 + alpha) / 8 : 0;
      const arc = 4 * leap * (1 - leap);
      const dir = f.vx < 0 ? -1 : 1;
      const size = (0.8 + 0.11 * i) * (1 + 0.27 * arc);
      const angle =
        slope(x, project({ x, y: brook(x) })) +
        dir * (leap ? (2 * leap - 1) * 1.02 : 0.13 * Math.sin(t * 10 + i));
      node.firstChild.style.transform = 'rotate(' + 26 * Math.sin(t * (11 + f.shy * 12) + i) + 'deg)';
      put(node, project({ x, y }), angle, size * dir, size, 0.79 + 0.21 * arc, 0, -arc * 37 * width);
    });
    let latest = null;
    rings.forEach((node, i) => {
      const q = r.tail[i];
      if (!q) {
        node.hidden = true;
        return;
      }
      const a = Math.min(1, (q.age + alpha * 0.1) / 1.6);
      const radius = (0.22 + Math.sqrt(a) * 1.72) * q.power;
      put(node, project(q), 0, radius, radius, (1 - a) ** 1.6);
      if (q.power >= 0.42) latest = q;
    });
    drops.forEach((node, i) => {
      if (!latest || (lean && i > 4)) {
        node.hidden = true;
        return;
      }
      const a = (latest.age + alpha * 0.1) / (0.49 + 0.1 * (i % 3));
      if (a >= 1) {
        node.hidden = true;
        return;
      }
      const dx = Math.cos(i * 2.4) * a * 49 * latest.power;
      const dy = -4 * a * (1 - a) * (23 + 15 * Math.sin(i * 4)) * latest.power;
      put(node, project(latest), (0.6 * dx) / 40, 1, 1.35 - a, 1 - a * a, dx, dy);
    });
  }
  return { draw, hide, release: () => box.remove() };
}
