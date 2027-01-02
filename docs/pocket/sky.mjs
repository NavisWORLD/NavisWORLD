// Periodic value noise for an original stitched sky, generated once per view.
import * as T from '../robot/vendor/three.module.min.js';
export function seed(a) {
  return () => (a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296;
}
export function texture(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
export function haloMap() {
  return texture(128, 128, (g) => {
    const d = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [x, v] of [
      [0, 1],
      [0.09, 0.76],
      [0.32, 0.24],
      [0.62, 0.065],
      [1, 0],
    ])
      d.addColorStop(x, 'rgba(255,255,255,' + v + ')');
    g.fillStyle = d;
    g.fillRect(0, 0, 128, 128);
  });
}
export function sky(scene, high) {
  const rng = seed(4229),
    W = high ? 2048 : 1024;
  const stars = texture(W, W / 2, (g, w, h) => {
    const field = Array.from({ length: 65536 }, rng);
    const smooth = (a) => a * a * (3 - 2 * a),
      lerp = (x, y, q) => x + q * (y - x);
    function noise(x, y, n) {
      const a = Math.floor(x),
        b = Math.floor(y),
        u = smooth(x - a),
        v = smooth(y - b);
      const f = (i, j) => field[((j & 255) << 8) + (i % n)];
      return lerp(lerp(f(a, b), f(a + 1, b), u), lerp(f(a, b + 1), f(a + 1, b + 1), u), v);
    }
    const im = g.createImageData(w, h),
      data = im.data;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const x = i / w,
          y = j / h;
        let q = 0;
        for (let n = 8, k = 0.53; n <= 256; n *= 2, k *= 0.54) q += noise(x * n, y * n, n) * k;
        const u = Math.exp(
          -(((y - 0.428 - 0.06 * Math.sin(6 * Math.PI * x + 1) + 0.08 * (q - 0.5)) / 0.055) ** 2),
        );
        const mist = Math.max(0, q - 0.29) * u,
          dusk = Math.exp(-(((y - 0.531) / 0.069) ** 2));
        const k = 4 * (j * w + i);
        data[k] = 9 + 168 * dusk + mist * 135;
        data[k + 1] = 10 + 96 * dusk + mist * 87;
        data[k + 2] = 40 + 138 * dusk + mist * 185;
        data[k + 3] = 255;
      }
    g.putImageData(im, 0, 0);
    for (let i = 0; i < 4900; i++) {
      const x = rng() * w,
        y = rng() * h * 0.55,
        r = ((0.43 + rng() ** 7 * 2.34) * w) / 2048;
      g.fillStyle = i % 5 ? '#f9edff' : '#88f9ff';
      g.globalAlpha = 0.27 + rng() * 0.73;
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
      if (r > 1.09) {
        g.fillRect(x - 0.4, y - r * 3, 0.8, r * 6);
        g.fillRect(x - r * 2, y - 0.4, r * 4, 0.8);
      }
    }
  });
  const dome = new T.Mesh(
    new T.SphereGeometry(90, 48, 32),
    new T.MeshBasicMaterial({ map: stars, side: T.BackSide, fog: false, depthWrite: false }),
  );
  dome.renderOrder = -4;
  scene.add(dome);
  const veil = texture(1024, 128, (g, w, h) => {
    for (let i = 0; i < w; i++) {
      const a = (i * Math.PI * 2) / w,
        y = 74 + 15 * Math.sin(9 * a) + 7 * Math.sin(23 * a);
      const ribbon = g.createLinearGradient(0, 0, 0, y + 11);
      ribbon.addColorStop(0, '#6933a000');
      ribbon.addColorStop(0.48, '#bc58ff51');
      ribbon.addColorStop(0.78, '#5bffe9b2');
      ribbon.addColorStop(0.91, '#ffd9ff3a');
      ribbon.addColorStop(1, '#d548ff00');
      g.fillStyle = ribbon;
      g.globalAlpha = (0.35 + 0.65 * rng()) * (0.73 + 0.26 * Math.sin(6 * a));
      g.fillRect(i, 0, 1, h);
    }
  });
  veil.wrapS = T.RepeatWrapping;
  const curtain = new T.Mesh(
    new T.CylinderGeometry(67, 67, 30, 64, 1, true),
    new T.MeshBasicMaterial({
      map: veil,
      transparent: true,
      side: T.BackSide,
      depthWrite: false,
      fog: false,
      blending: T.AdditiveBlending,
    }),
  );
  curtain.renderOrder = -3;
  scene.add(curtain);
  const group = new T.Group();
  scene.add(group);
  const map = texture(512, 256, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    ['#fff5cd', '#ffb194', '#b764af', '#533799', '#241c58'].forEach((c, i) => grad.addColorStop(i / 4, c));
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 320; i++) {
      g.strokeStyle = i % 2 ? '#ffecbe22' : '#552f7519';
      g.lineWidth = rng() * 4;
      g.beginPath();
      const y = rng() * h;
      for (let j = 0; j <= 96; j++)
        g.lineTo(
          (w * j) / 96,
          y + Math.sin((j * Math.PI) / 24 + y * 0.074) * 2 + Math.cos((j * Math.PI) / 12 + y * 0.08),
        );
      g.stroke();
    }
  });
  const moon = new T.Mesh(new T.SphereGeometry(5.7, 60, 40), new T.MeshBasicMaterial({ map, fog: false }));
  group.add(moon);
  for (const [a, b, opacity] of [
    [6.6, 6.72, 0.7],
    [6.95, 8.84, 0.31],
    [7.5, 8.4, 0.19],
    [9.1, 9.21, 0.78],
    [9.4, 9.48, 0.35],
  ]) {
    const ring = new T.Mesh(
      new T.RingGeometry(a, b, 128),
      new T.MeshBasicMaterial({
        color: 0xffdaa3,
        fog: false,
        side: T.DoubleSide,
        transparent: true,
        opacity,
        depthWrite: false,
      }),
    );
    ring.rotation.set(1.28, -0.26, -0.2);
    group.add(ring);
  }
  const moonlet = new T.Mesh(
    new T.SphereGeometry(1.18, 24, 16),
    new T.MeshStandardMaterial({ color: 0xb1c5ff, fog: false }),
  );
  moonlet.position.set(-23, 1, -4);
  group.add(moonlet);
  return (cam, t, day) => {
    dome.position.copy(cam.position);
    dome.rotation.y = t * 0.009;
    curtain.position.copy(cam.position);
    curtain.position.y += 6 + 1.3 * Math.sin(t * 0.24);
    veil.offset.x = t * 0.006;
    curtain.material.opacity = 0.64 + 0.18 * Math.cos(t * 0.35);
    moonlet.position.set(-11 * Math.cos(0.145 * t), 3.7 * Math.sin(t * 0.145), 10 * Math.sin(0.145 * t));
    dome.material.color.setRGB(0.65 + 0.55 * day, 0.74 + 0.8 * day, 1);
    group.position.set(
      (cam.aspect < 0.82 ? 4.1 : 11) + 3.3 * Math.sin(t * 0.068) + cam.position.x * 0.86,
      3.14 + 1.4 * Math.cos(t * 0.091) + cam.position.y * 0.87,
      -44 + cam.position.z * 0.86,
    );
    moon.rotation.y = t * 0.077;
  };
}
