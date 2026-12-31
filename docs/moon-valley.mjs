// CST Moon Valley v2. CPU perspective renderer. No textures, models, events or sensors.
// World coordinates are metres in the simulation. Near = decreasing Z.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const terrain = (x, z) => 0.1 * Math.sin(x * 1.4 + z * 0.7) + 0.07 * Math.cos(1.7 * z - x * 0.6);
const ground = (u, v) => [(u - 0.5) * 5.6, (0.5 - v) * 5.6];
export function camera(width, height, pan = 0, zoom = 1, follow = 0, actor = null) {
  const f = Math.min(width * 0.95, height * 0.87) * zoom;
  const base = height * 0.5;
  const yaw = pan * 0.36,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  let center = width * 0.5;
  function view(x, h, z) {
    const dx = x - follow,
      depth = 9 + z * c + dx * s;
    const k = f / depth;
    return [center + (dx * c - z * s) * k, base + ((4 - h) * k - (4 * f) / 9), depth, k];
  }
  function project(p) {
    const [x, z] = ground(p.x, p.y);
    const [u, v, d, k] = view(x, terrain(x, z), z);
    return [u / width, v / height, d, k];
  }
  // Preserve a sprite-width safe frame near the edge. All rays share this shift.
  if (actor) {
    const u = project(actor)[0],
      margin = Math.min(0.285, (0.17 * height) / width + 0.03);
    center += width * (clamp(u, margin, 1 - margin) - u);
  }
  // Intersect the screen ray with the bounded, gently varying height field.
  function pick(u, v) {
    let h = 0,
      x = 0,
      z = 0;
    for (let i = 0; i < 14; i++) {
      const depth = clamp(((4 - h) * f) / Math.max(0.001, v * height - base + (4 * f) / 9), 4.4, 14);
      const side = ((u * width - center) * depth) / f;
      x = side * c + (depth - 9) * s + follow;
      z = -side * s + (depth - 9) * c;
      h = terrain(x, z);
    }
    return { x: clamp(0.5 + x / 5.6), y: clamp(0.5 - z / 5.6) };
  }
  return { view, project, pick };
}
export function valley(scene) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return null;
  let seed = 35641;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const stars = Array.from({ length: 175 }, () => [rnd(), rnd() * 0.44, 0.3 + rnd() * 1.1]);
  const tufts = Array.from({ length: 180 }, () => [rnd() * 15 - 7.5, rnd() * 9 - 5.5, rnd()]);
  const peaks = Array.from({ length: 3 }, () => Array.from({ length: 33 }, () => rnd()));
  let cam,
    last = 0,
    key = '',
    w = 0,
    h = 0,
    quality = 1,
    slow = 0;
  function path(points, color, stroke = false) {
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    if (stroke) {
      ctx.strokeStyle = color;
      ctx.stroke();
    } else {
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }
  }
  function dot(x, y, r, color, b = r) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, r, b, 0, 0, 2 * Math.PI);
    ctx.fill();
  }
  function glow(x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'transparent');
    dot(x, y, r, g);
  }
  function paint(pan) {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.52);
    for (const [a, b] of [
      [0, '#080d29'],
      [0.37, '#27377a'],
      [0.62, '#7967ae'],
      [0.84, '#e9aacf'],
      [1, '#876ab7'],
    ])
      sky.addColorStop(a, b);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    for (const [x, y, r] of stars) dot((x * w + pan * 5 + w) % w, y * h, r, '#f9ebffd0');
    const mx = w * (0.63 - pan * 0.075),
      my = h * 0.233,
      mr = Math.min(w * 0.076, h * 0.064);
    glow(mx, my, mr * 3.5, '#ffeece88');
    dot(mx, my, mr, '#fff1d5');
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(-0.26);
    ctx.strokeStyle = '#ffddbf77';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, mr * 1.8, mr * 0.35, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    const ridge = h * 0.407;
    for (let j = 0; j < 3; j++) {
      const points = [[0, h]];
      for (let n = 0; n < 33; n++) {
        const x = (n - 4) / 24 + pan * 0.024 * (j + 1),
          y = ridge - h * (0.04 + peaks[j][n] * 0.095 - j * 0.041 + Math.abs(x - 0.5) * 0.08);
        points.push([w * x, y]);
      }
      path([...points, [w, h]], ['#7265a6', '#4c4784', '#272c5a'][j]);
      for (let n = 1; n < 33; n += 2)
        path([points[n], points[n + 1], [(points[n][0] + points[n + 1][0]) * 0.5, ridge]], '#b9a9f31c');
    }
    const lake = ctx.createLinearGradient(0, ridge, 0, h * 0.61);
    lake.addColorStop(0, '#aa8ecf');
    lake.addColorStop(0.48, '#425096');
    lake.addColorStop(1, '#19274c');
    ctx.fillStyle = lake;
    ctx.fillRect(0, ridge, w, h);
    for (let i = 0; i < 60; i++)
      dot(mx + Math.sin(i * 39) * i * 1.7, ridge + i * h * 0.0019, 3 + (i % 11) * 1.5, '#ffe5c968', 0.65);
    // Tree clusters are outside the reachable floor. Scale and parallax follow depth.
    const tree = (x, z, size) => {
      const [u, y, , k] = cam.view(x, 0, z),
        l = k * size;
      for (let j = 0; j < 5; j++) {
        const r = l * (0.1 + 0.027 * j),
          t = y - l * (1 - j * 0.16);
        path(
          [
            [u, t],
            [u - r, t + l * 0.4],
            [u + r, t + l * 0.4],
          ],
          j % 2 ? '#1a2046' : '#121937',
        );
        path(
          [
            [u, t],
            [u - r, t + l * 0.4],
            [u - 0.17 * r, t + l * 0.34],
          ],
          '#41477a',
        );
      }
    };
    for (let i = 0; i < 14; i++)
      for (const sign of [-1, 1]) tree(sign * (4.4 + i * 0.72), 3.6 + i * 0.37, 1.6 + ((i * 19) % 7) * 0.38);
    // Triangulated, perspective-divided terrain with a directional light and moon pool.
    const mesh = [];
    for (let j = 0; j <= 15; j++) {
      const row = [];
      for (let i = 0; i <= 30; i++) {
        const x = (i - 15) * 0.72,
          z = 3.45 - j * 0.625;
        const v = cam.view(x, terrain(x, z), z);
        row.push(v);
        if (!i || !j) continue;
        const a = mesh[j - 1][i - 1],
          b = mesh[j - 1][i],
          d = row[i - 1];
        if (Math.min(v[2], a[2], b[2], d[2]) < 1) continue;
        const light = Math.round(
          13 + 17 * Math.exp(-0.043 * (x * x + z * z)) + 4 * Math.cos(x * 1.7 + z * 0.6),
        );
        const color = 'hsl(' + (240 + (i % 4) * 3) + ' 37% ' + light + '%)';
        ctx.lineWidth = 1.6;
        path([a, b, v, d, a], color, true);
        path([a, b, v], color);
        path([a, v, d], 'hsl(242 37% ' + (light + 1.5) + '%)');
      }
      mesh.push(row);
    }
    for (const [x, z, t] of tufts) {
      const [u, y, d, k] = cam.view(x, terrain(x, z), z);
      if (d < 2 || u < 0 || u > w || y > h) continue;
      const r = k * (0.025 + t * 0.06);
      if (Math.abs(x) > 2.9 || Math.abs(z) > 2.75)
        path(
          [
            [u - r, y - r],
            [u, y],
            [u + r, y - r * 2],
            [u + 0.4 * r, y + 0.2 * r],
            [u - r, y],
          ],
          '#6d88b1',
        );
      if (t > 0.79) {
        glow(u, y - r, r * 3.5, '#60d6ff4a');
        dot(u, y - r, 1.25, '#a2ffef');
      }
    }
    // Shallow glowing rings outline the clearing and the rest spot.
    for (const [u, v, r, color] of [
      [0.5, 0.5, 3.45, '#bbb4ff4a'],
      [0.5, 0.5, 3.54, '#aaa7ff40'],
      [0.25, 0.74, 0.58, '#ffd696db'],
      [0.25, 0.74, 0.48, '#ffd69688'],
    ]) {
      const [x, z] = ground(u, v),
        loop = [];
      for (let i = 0; i <= 56; i++) {
        const a = (i * Math.PI) / 28,
          X = x + r * Math.cos(a),
          Z = z + r * Math.sin(a);
        loop.push(cam.view(X, terrain(X, Z) + 0.022, Z));
      }
      ctx.lineWidth = 1.2;
      path(loop, color, true);
    }
    const [rx, ry] = cam.project({ x: 0.25, y: 0.74 });
    glow(rx * w, ry * h, 34, '#ffd69177');
    ctx.fillStyle = '#ffe6bb';
    ctx.font = '18px Georgia';
    ctx.fillText('☾', rx * w - 7, ry * h);
    const fog = ctx.createLinearGradient(0, h * 0.54, 0, h * 0.88);
    fog.addColorStop(0, '#11132a00');
    fog.addColorStop(1, '#090d21');
    ctx.fillStyle = fog;
    ctx.fillRect(0, 0, w, h);
  }
  function release() {
    canvas.remove();
    canvas.width = canvas.height = 1;
    cam = null;
    key = '';
    scene.dataset.renderer = '2d';
  }
  function draw(now, actor, pan, zoom) {
    if (cam && now - last < (quality < 1 ? 180 : 110)) return cam;
    last = now;
    w = scene.clientWidth;
    h = scene.clientHeight;
    if (!w || !h) return null;
    const follow = (Math.round((actor.x - 0.5) * 18) / 18) * 1.25;
    const next = [w, h, pan, zoom, follow, Math.round(actor.y * 15), quality].join(',');
    if (next === key) return cam;
    key = next;
    const start = performance.now(),
      scale = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(620000 / (w * h))) * quality;
    const width = Math.round(w * scale),
      height = Math.round(h * scale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    if (!canvas.isConnected) scene.prepend(canvas);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    cam = camera(w, h, pan, zoom, follow, actor);
    paint(pan);
    scene.dataset.renderer = 'perspective';
    scene.dataset.pixels = String(width * height);
    if (performance.now() - start > 12 && ++slow >= 3) quality = 0.67;
    return cam;
  }
  return { draw, release };
}
