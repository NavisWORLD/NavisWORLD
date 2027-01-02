// Call-only detailing for the shipped Moonwraith. Coordinates in metres relative
// to her head joint. Reuse the skin, face morphs and existing animation channels.
import * as T from '../robot/vendor/three.module.min.js';

export function detailFace(mesh) {
  const { geometry: g, material: m } = mesh;
  const pos = g.attributes.position;
  if (m.name === 'zeref_moon') {
    // Keep the forehead crescent and chest jewellery. The thin outer horn
    // triangles are replaced in memory by curved ivory horns on the head joint.
    const triangles = [];
    for (let k = 0; k < g.index.count; k += 3) {
      const i = g.index.getX(k);
      if (Math.abs(pos.getX(i)) < 0.39) triangles.push(i, g.index.getX(k + 1), g.index.getX(k + 2));
    }
    g.setIndex(triangles);
  }
  if (m.name === 'zeref_line') {
    m.color.setHex(0x704779);
    m.emissive.setHex(0x20132c);
  }
  if (m.name === 'zeref_brow') {
    m.color.setHex(0x3c2552);
    m.emissive.setHex(0x1c1029);
  }
  if (!['zeref_eye', 'zeref_catch', 'zeref_line', 'zeref_brow'].includes(m.name)) return;
  // Preserve lid closure. Transform relative morph offsets by the linear
  // part of the same map used to narrow the eyes and soften the brow.
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i);
    if (m.name === 'zeref_line' && y < 0.24) continue;
    const center = Math.sign(x) * 0.218;
    pos.setXYZ(
      i,
      center + (x - center) * 0.84,
      0.392 + (y - 0.392) * 0.69 + 0.17 * (Math.abs(x) - 0.218),
      pos.getZ(i),
    );
    for (const delta of g.morphAttributes.position || []) {
      delta.setXYZ(
        i,
        delta.getX(i) * 0.84,
        delta.getY(i) * 0.69 + 0.17 * Math.sign(x) * delta.getX(i),
        delta.getZ(i),
      );
    }
  }
  if (m.name === 'zeref_eye') {
    iris(g, m);
    m.clearcoat = 0.33;
    m.roughness = 0.25;
    m.emissiveIntensity = 0.72;
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
}

export function mooncoat(head) {
  const ivory = new T.MeshStandardMaterial({
    color: 0xffefe8,
    emissive: 0x352847,
    roughness: 0.58,
    side: T.DoubleSide,
  });
  const velvet = new T.MeshStandardMaterial({
    color: 0x372747,
    roughness: 0.93,
    emissive: 0x090314,
    side: T.DoubleSide,
  });
  // Sweep the cheek locks and fluted horns in pairs. Two small buffers in total.
  for (const horn of [true, false]) {
    const points = [],
      triangles = [];
    function sweep(side, knots, width, depth) {
      const curve = new T.CatmullRomCurve3(knots.map(([x, y, z]) => new T.Vector3(x * side, y, z)));
      const rings = horn ? 19 : 7,
        sides = horn ? 14 : 7;
      const start = points.length / 3;
      const { normals, binormals } = curve.computeFrenetFrames(rings, false);
      for (let i = 0; i <= rings; i++) {
        const t = i / rings,
          c = curve.getPointAt(t);
        const r =
          width *
          Math.pow(1 - t, horn ? 0.78 : 0.96) *
          (0.85 + 0.44 * Math.sin(t * Math.PI)) *
          (horn ? 1 + 0.034 * Math.cos(34 * t) : 1);
        for (let k = 0; k < sides; k++) {
          const a = (k * 2 * Math.PI) / sides;
          const v = c
            .clone()
            .addScaledVector(normals[i], r * Math.cos(a))
            .addScaledVector(binormals[i], depth * r * Math.sin(a));
          points.push(...v.toArray());
          if (i < rings) {
            const l = start + i * sides + k,
              b = start + i * sides + ((k + 1) % sides);
            triangles.push(l, b, l + sides, b, b + sides, l + sides);
          }
        }
      }
    }
    for (const side of [-1, 1]) {
      if (horn)
        sweep(
          side,
          [
            [0.183, 0.422, 0.158],
            [0.222, 0.525, 0.178],
            [0.215, 0.624, 0.176],
            [0.143, 0.714, 0.158],
          ],
          0.095,
          1,
        );
      else {
        for (let j = 0; j < 3; j++) {
          const h = 0.164 - j * 0.076;
          sweep(
            side,
            [
              [0.305, h, 0.102],
              [0.445 - j * 0.012, h - 0.032, 0.143],
              [0.573 - j * 0.029, h - 0.012 - j * 0.023, 0.13],
            ],
            0.104,
            0.83,
          );
        }
        sweep(
          side,
          [
            [0.06, 0.398, 0.06],
            [0.085, 0.471, 0.084],
            [0.154, 0.512, 0.062],
          ],
          0.079,
          1,
        );
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    g.setIndex(triangles);
    g.computeVertexNormals();
    head.add(new T.Mesh(g, horn ? ivory : velvet));
  }
}
// Planar iris coordinates use the rest pose, so eyelid morphs close the artwork too.
function iris(g, m) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const c = canvas.getContext('2d');
  const shade = c.createLinearGradient(0, 0, 0, 192);
  ['#110a20', '#40315f', '#ebcffe', '#fff5ff'].forEach((color, i) => shade.addColorStop(i / 3, color));
  c.fillStyle = shade;
  c.fillRect(0, 0, 192, 192);
  function oval(x, y, w, h, paint) {
    c.beginPath();
    c.ellipse(x, y, w, h, 0, 0, 2 * Math.PI);
    c.fillStyle = paint;
    c.fill();
  }
  const violet = c.createLinearGradient(0, 44, 0, 172);
  violet.addColorStop(0, '#20102d');
  violet.addColorStop(0.65, '#8039d8');
  violet.addColorStop(1, '#e29bff');
  oval(99, 96, 69, 88, '#190c24');
  oval(99, 95, 64, 85, violet);
  oval(101, 87, 41, 65, '#10091c');
  oval(135, 134, 6, 9, '#f8e1ff');
  oval(107, 166, 18, 4, '#edaeff');
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  // Only the eye material uses these two maps.
  for (const original of [m.map, m.emissiveMap]) {
    original?.dispose();
    original?.image?.close?.();
  }
  m.map = tex;
  m.emissiveMap = tex;
  m.emissive.setHex(0xffffff);
  const pos = g.attributes.position,
    uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = 0.5 + (pos.getX(i) - Math.sign(pos.getX(i)) * 0.218) / 0.306;
    uv[i * 2 + 1] = 0.5 + (pos.getY(i) - 0.392) / 0.276;
  }
  g.setAttribute('uv', new T.BufferAttribute(uv, 2));
}
