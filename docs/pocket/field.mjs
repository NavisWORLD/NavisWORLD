// Perspective cut-paper terrain. The DOM and the optional weather canvas share one Call clock.
import { bridgeView } from './moonbridge.mjs?v=star6-river7';
import { art } from './landscape.mjs?v=star6-river7';
import { spring, surface } from './trails.mjs';
const clip = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export function lens(follow, pan, zoom, base, actor) {
  const sx = 0.96 * zoom,
    sy = 0.255 * zoom,
    skew = 0.26 * pan;
  let cx = 0.5;
  function project({ x, y }) {
    const z = y - 0.5,
      d = 1 - 0.5 * z;
    return [cx + (sx * (x - 0.5 - follow) + skew * z) / d, base + (sy * z) / d, 8 * d];
  }
  const u = project(actor)[0];
  cx += clip(u, 0.245, 0.755) - u;
  function pick(u, v) {
    const t = clip((v - base) / sy, -0.4, 2 / 3),
      z = t / (1 + 0.5 * t);
    return { x: clip(0.5 + follow + ((u - cx) * (1 - 0.5 * z) - skew * z) / sx), y: clip(0.5 + z) };
  }
  // x = px/300 - .55 and y = py/300 - .30 on a 630 x 570 texture.
  // Apply the screen-space centre outside the projective transform. WebKit
  // software compositing can flatten matrix3d to its affine coefficients.
  // Centered coefficients keep ground scale intact on that path too.
  function matrix(w, h) {
    return (
      'matrix3d(' +
      [
        (w * sx) / 300,
        0,
        0,
        0,
        (w * skew) / 300,
        (h * sy) / 300,
        0,
        -0.5 / 300,
        0,
        0,
        1,
        0,
        w * (-sx * (1.05 + follow) - 0.8 * skew),
        -h * 0.8 * sy,
        0,
        1.4,
      ].join(',') +
      ')'
    );
  }
  return { project, pick, matrix, cx };
}
// Phase is measured in complete strides. Never restart it when decisions change.
export function stride(phase, distance) {
  return (phase + distance / 0.212) % 1;
}
export function field(scene) {
  const nodes = [];
  function node(cls, tag = 'div') {
    const n = document.createElement(tag);
    n.className = 'trail ' + cls;
    n.setAttribute('aria-hidden', 'true');
    scene.append(n);
    nodes.push(n);
    return n;
  }
  const sky = node('sky', 'img'),
    trees = node('trees', 'img'),
    bed = node('bed', 'img'),
    near = node('near', 'img');
  const dust = node('dust'),
    curtain = node('aurora'),
    orb = node('planet'),
    clouds = node('clouds'),
    moon = node('satellite'),
    meteor = node('meteor');
  const crossing = bridgeView(node);
  const sun = node('light'),
    cap = node('spring'),
    nest = node('nest'),
    flash = node('flash'),
    falls = node('falls'),
    rays = node('rays');
  const petals = Array.from({ length: 7 }, () => node('petal'));
  const tracks = Array.from({ length: 10 }, () => node('track')),
    motes = Array.from({ length: 12 }, () => node('mote'));
  const moths = Array.from({ length: 3 }, () => node('moth'));
  const tufts = Array.from({ length: 16 }, (_, i) => ({
    node: node('tuft'),
    x: (i * 0.618 + 0.05) % 1,
    y: 0.15 + ((i * 0.29) % 0.84),
  }));
  let overlay,
    ctx,
    region = -1,
    follow = 0,
    base = 0.545,
    last = 0,
    lastPaint = 0,
    mark = 0,
    prevTick = -1,
    prevZ = 0,
    travel = 0,
    serial = 0;
  const caption = scene.parentElement.querySelector('.moon-captions');
  function trim() {
    if (overlay) {
      overlay.width = overlay.height = 1;
      overlay.remove();
      overlay = null;
      ctx = null;
    }
    delete scene.dataset.pixels;
  }
  function release() {
    trim();
    nodes.forEach((n) => n.remove());
    delete scene.dataset.trails;
    delete scene.dataset.footfalls;
    delete scene.dataset.surface;
  }
  function draw(now, p, s, world, pan, zoom, still, extra, alpha = 1) {
    const w = scene.clientWidth,
      h = scene.clientHeight;
    if (!w || !h) return null;
    const id = world?.memory.at ?? 0,
      flight = world?.flight;
    if (id !== region) {
      const data = art(id);
      region = id;
      sky.src = data.distant;
      for (const [n, url] of [
        [dust, data.dust],
        [curtain, data.curtain],
        [orb, data.orbit],
        [clouds, data.clouds],
      ])
        n.style.backgroundImage = 'url("' + url + '")';
      trees.src = data.trees;
      bed.src = data.ground;
      near.src = data.near;
      scene.style.setProperty('--trail-leaf', data.leaf);
      scene.style.setProperty('--trail-gold', data.gold);
      scene.dataset.trails = String(id);
      for (const t of tracks) t.born = null;
    }
    const t = still ? 0 : now / 1000,
      dt = Math.min(0.12, (now - last) * 0.001);
    const blend = last && !still ? 1 - Math.exp(-dt * 6) : 1;
    last = now;
    const top = caption?.offsetTop || h * 0.78;
    const glide = flight && !still ? Math.sin((Math.PI * flight.step) / 26) : 0;
    const scale = clip(zoom, 0.7, 1.23) * (1 - 0.32 * glide);
    follow = still ? 0 : follow + ((p.x - 0.5) * 0.66 + 0.09 * pan - follow) * blend;
    const center = still ? 0.532 : clip(0.535 - (p.y - 0.5) * 0.12, 0.47, 0.59);
    const max = top / h - 0.023 - (0.255 * scale * (p.y - 0.5)) / (1 - 0.5 * (p.y - 0.5));
    base += (clip(Math.min(center, max), 0.365, 0.59) - base) * blend;
    const deck = crossing(world?.bridge?.active ? world.bridge : null, p, w, h, top, still, scale);
    const cam = deck || lens(follow, pan, scale, base, p);
    if (!deck)
      cam.onBridge = (u, v) => {
        const r = trees.getBoundingClientRect(),
          box = scene.getBoundingClientRect();
        const x = (box.left + u * w - r.left) / r.width,
          y = (box.top + v * h - r.top) / r.height;
        const t = (Math.sqrt(498 ** 2 + 524 * (x * 1000 - 207)) - 498) / 262;
        return t >= 0 && t <= 1 && Math.abs(y - (443 + 454 * t - 400 * t * t) / 900) * r.height < 23;
      };
    const shift = follow + 0.19 * pan;
    sky.style.transform = `translate(${-shift * 6}%,${(base - 0.54) * 22}%)`;
    const day = world?.light ?? 0.4;
    const tide = still ? 0 : ((world?.clock ?? 0) - 1 + alpha) * 0.1;
    const drift = still ? 0 : Math.sin(tide * 0.14);
    const arc = still ? 0 : Math.sin(tide * 0.115);
    const x = 0.73 + arc * 0.117 - shift * 0.1,
      y = 0.207 + 0.04 * Math.sin(tide * 0.19);
    orb.style.transform =
      'translate(' +
      w * x +
      'px,' +
      h * y +
      'px) translate(-50%,-50%) rotate(' +
      drift * 9 +
      'deg) scale(' +
      (id === 4 ? 1.28 : 1) +
      ')';
    moon.style.transform =
      'translate(' +
      (w * x + Math.min(90, w * 0.22) * Math.cos(tide * 0.44)) +
      'px,' +
      (h * y - 35 * Math.sin(tide * 0.44)) +
      'px) scale(' +
      (0.82 + 0.24 * Math.sin(tide * 0.44)) +
      ')';
    moon.style.opacity = 0.5 + 0.45 * Math.sin(tide * 0.44);
    dust.style.transform = 'translate(' + (drift * 7 - shift * 4) + '%,' + 3 * arc + '%)';
    dust.style.opacity = 0.86 - 0.33 * day;
    curtain.style.transform =
      'translate(' +
      (-13 * drift - shift * 5) +
      '%,' +
      6 * Math.cos(tide * 0.48) +
      '%) skewY(' +
      Math.sin(tide * 0.58) * 4 +
      'deg)';
    curtain.style.opacity = 0.83 - 0.45 * day + 0.1 * Math.sin(tide);
    clouds.style.transform = 'translate(' + (Math.sin(tide * 0.21) * 12 - shift * 6) + '%,0)';
    const dash = (tide + 3.8) % 9;
    meteor.style.opacity = still || dash > 1.55 ? 0 : Math.sin((dash * Math.PI) / 1.55);
    if (dash <= 1.55)
      meteor.style.transform =
        'translate(' + (0.92 - dash * 0.57) * w + 'px,' + (0.057 + dash * 0.132) * h + 'px) rotate(-21deg)';
    const back = `translate(${-shift * 17}%,${(base - 0.54) * 93 + glide * 14}%)`;
    trees.style.transform = back;
    falls.style.transform = back;
    rays.style.opacity = still ? 0 : 0.17 + 0.15 * day + 0.043 * Math.sin(tide * 0.71);
    rays.style.transform =
      'translateX(' +
      (-9 * shift + 6 * Math.sin(tide * 0.38)) +
      '%) skewX(' +
      (-24 + 4 * Math.sin(tide * 0.25)) +
      'deg)';
    petals.forEach((node, i) => {
      node.hidden = still || !!deck || (!extra && i >= 4);
      if (node.hidden) return;
      const f = (tide * (0.083 + 0.011 * i) + i * 0.618) % 1;
      const x =
        (0.5 +
          0.45 * Math.cos(i * 17) +
          0.116 * Math.sin(f * 12 + i) -
          shift * 0.18 +
          0.18 * (world?.wind ?? 0) * f) *
        w;
      const y = (0.18 + 0.58 * f) * h;
      node.style.transform =
        'translate(' +
        x +
        'px,' +
        y +
        'px) rotate(' +
        (i * 26 + tide * 90) +
        'deg) scale(' +
        (0.55 + 0.7 * f) +
        ',' +
        (0.55 + 0.41 * Math.sin(tide * 4 + i)) +
        ')';
      node.style.opacity = 0.84 * Math.sin(Math.PI * f);
    });
    near.style.transform = `translate(${-shift * 31}%,${(base - 0.54) * 92 + glide * 49}%)`;
    if (!deck) {
      bed.style.left = cam.cx * 100 + '%';
      bed.style.top = base * 100 + '%';
      bed.style.transform = cam.matrix(w, h);
    }
    sun.style.opacity = (world?.light ?? 0.4) * 0.55;
    flash.style.opacity = glide ** 5;
    falls.style.backgroundPosition = '0 ' + ((t * 87) % 80) + 'px';
    function position(n, q, rotate = 0, stretch = 1) {
      const [u, v, d] = cam.project(q);
      n.style.transform = `translate(${u * w}px,${v * h}px) translate(-50%,-100%) scale(${(scale * 8) / d},${(scale * stretch * 8) / d}) rotate(${rotate}deg)`;
    }
    position(nest, { x: 0.25, y: 0.74 });
    position(
      cap,
      spring,
      0,
      still
        ? 1
        : 1 - 0.26 * Math.exp(-Math.max(0, (world?.clock ?? 0) - (world?.cooldown ?? -99) + 18) * 0.31),
    );
    scene.dataset.surface = world?.floor || 'moss';
    if (!deck && prevTick !== s.tick) {
      prevTick = s.tick;
      if (!flight && !still) {
        travel += Math.hypot(s.dx, s.dy);
        const landing = (prevZ > 0 && !s.z) || s.contact === 'landing';
        if (!s.z && (travel >= 0.084 || landing)) {
          const n = tracks[mark++ % tracks.length],
            water = surface(s.x, s.y) === 'brook';
          n.born = now;
          n.point = { x: s.x + (mark % 2 ? 1 : -1) * 0.024, y: s.y };
          n.className = 'trail track ' + (landing ? 'landing' : water ? 'ripple' : 'paw');
          n.angle = (s.angle * 180) / Math.PI + 90;
          travel = 0;
          scene.dataset.footfalls = String(++serial);
        }
      }
      prevZ = s.z;
    }
    for (const n of tracks) {
      if (n.born == null) {
        n.style.opacity = 0;
        continue;
      }
      const a = clip((now - n.born) / 1450);
      n.style.opacity = still ? 0 : 1 - a;
      if (a >= 1) {
        n.born = null;
        continue;
      }
      const [u, v, d] = cam.project(n.point);
      n.style.transform = `translate(${u * w}px,${v * h}px) translate(-50%,-50%) scale(${(8 / d) * scale * (n.classList.contains('paw') ? 1 : 0.45 + a * 3)}) rotate(${n.angle}deg)`;
    }
    for (const q of tufts) {
      const dx = q.x - p.x,
        r = clip(1 - Math.hypot(dx, q.y - p.y) / 0.205);
      position(
        q.node,
        q,
        still ? 0 : (world?.wind || 0) * 19 + Math.sin(t * 1.9 + q.x * 12) * 7 + Math.sign(dx) * r * 47,
        1 - r * 0.54,
      );
      q.node.style.zIndex = q.y > p.y ? '98' : '4';
    }
    const [ax, ay] = cam.project(p);
    motes.forEach((n, i) => {
      const x = 0.09 + ((i * 0.381) % 0.82) + Math.sin(t * 0.73 + i) * 0.077,
        y = 0.28 + ((i * 0.237) % 0.38) + 0.04 * Math.cos(t + i * 2);
      const k = clip(1 - Math.hypot(ax - x, ay - y) / 0.22);
      n.style.transform = `translate(${w * (x + (x - ax) * k * 1.6)}px,${h * (y - k * 0.08)}px) scale(${0.63 + 0.36 * Math.cos(t * 2.4 + i)})`;
      n.style.opacity = 0.48 + 0.48 * Math.sin(t * 1.91 + i * 47);
    });
    // Local lantern moths orbit their flowers, veering away from a paw or a dragged toy.
    const toy = world?.memory.toy[id] ?? { x: 0.76, y: 0.58 };
    moths.forEach((n, i) => {
      const x = 0.19 + i * 0.306 + 0.119 * Math.sin(t * 1.46 + i * 8);
      const y = 0.17 + i * 0.21 + 0.18 * Math.cos(t * 0.99 + i * 3);
      let u = x,
        v = y;
      for (const q of [p, toy]) {
        const dx = x - q.x,
          dy = y - q.y,
          d = Math.hypot(dx, dy);
        const push = (clip((0.25 - d) / 0.25) * 0.24) / Math.max(0.04, d);
        u += dx * push;
        v += dy * push;
      }
      const [a, b, d] = cam.project({ x: clip(u), y: clip(v) });
      n.style.transform = `translate(${a * w}px,${h * b - 46 - 12 * Math.sin(t * 3 + i)}px) rotate(${Math.sin(t * 2 + i) * 27}deg) scale(${((still ? 1 : 0.25 + 0.75 * Math.abs(Math.sin(t * 10 + i))) * 8) / d},${8 / d})`;
    });
    if (!extra) trim();
    else if (!overlay) {
      overlay = document.createElement('canvas');
      overlay.className = 'drift';
      overlay.setAttribute('aria-hidden', 'true');
      ctx = overlay.getContext('2d');
      if (ctx) scene.append(overlay);
    }
    if (ctx && now - lastPaint > 60) {
      lastPaint = now;
      const r = Math.min(1, Math.sqrt(305000 / (w * h)));
      const width = Math.round(w * r),
        height = Math.round(h * r);
      if (overlay.width !== width || overlay.height !== height) {
        overlay.width = width;
        overlay.height = height;
      }
      scene.dataset.pixels = String(width * height);
      ctx.setTransform(r, 0, 0, r, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const rain = world?.rain ?? 0;
      for (let i = 0; i < 28 + rain * 58; i++) {
        const wet = i >= 28;
        const x = w * ((i * 0.618 + t * 0.016 + Math.sin(i + t) * 0.034 + 1) % 1);
        const y = h * ((i * 0.387 + t * (wet ? 0.83 : 0.056)) % 1);
        ctx.fillStyle = wet ? '#b0ebff8c' : i % 2 ? '#fff4b990' : '#ffb7de8c';
        ctx.beginPath();
        ctx.ellipse(x, y, wet ? 0.55 : 1.5, wet ? 6 : 3.1, wet ? 0.18 : i + t, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return cam;
  }
  return { draw, trim, release };
}
