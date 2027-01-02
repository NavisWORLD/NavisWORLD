import { brook, spring } from './trails.mjs';
import * as T from '../robot/vendor/three.module.min.js';
import { places, height, limits } from './space.mjs?v=trail4-span5-star6-river7';
import { texture, seed } from './sky.mjs?v=star6';

const tau = 2 * Math.PI;
export function scenery(scene, high, halo, env) {
  const rocks = new T.DodecahedronGeometry(1, 0),
    pebble = new T.IcosahedronGeometry(1, 0),
    stem = new T.CylinderGeometry(0.55, 1, 1, 6),
    gem = new T.OctahedronGeometry(1),
    bud = new T.SphereGeometry(1, 6, 4);
  const solid = new T.MeshStandardMaterial({ roughness: 0.84, flatShading: true });
  const bright = new T.MeshBasicMaterial();
  const rng = seed(2819),
    islands = [];
  const dummy = new T.Object3D();
  const tint = (base, a) => new T.Color(base).multiplyScalar(a);
  const stream = texture(128, 256, (g, w, h) => {
    g.fillStyle = '#6ebfeb';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 440; i++) {
      g.fillStyle = i % 2 ? '#dfffff73' : '#695ed944';
      g.fillRect(rng() * w, rng() * h, 1 + rng() * 4, 5 + rng() * 65);
    }
  });
  stream.wrapS = stream.wrapT = T.RepeatWrapping;
  const wet = new T.MeshStandardMaterial({
    map: stream,
    envMap: env,
    envMapIntensity: 1.8,
    roughness: 0.19,
    metalness: 0.32,
    emissive: 0x17689b,
    transparent: true,
    opacity: 0.78,
    side: T.DoubleSide,
  });
  // A separate, tileable longitudinal current on the ribbon, independent of the vertical falls.
  const silk = texture(512, 64, (g, w, h) => {
    const gradient = g.createLinearGradient(0, 0, 0, h);
    ['#dbffff', '#36c6cd', '#106496', '#117ba6', '#52d7de', '#ecffff'].forEach((c, i) =>
      gradient.addColorStop(i / 5, c),
    );
    g.fillStyle = gradient;
    g.fillRect(0, 0, w, h);
    const random = seed(761);
    for (let i = 0; i < 100; i++) {
      g.strokeStyle = i % 3 ? '#d4ffff59' : '#10337966';
      const x = random() * w,
        y = random() * h,
        length = 12 + random() * 56;
      for (const dx of [0, -w]) {
        g.beginPath();
        g.moveTo(x + dx, y);
        g.quadraticCurveTo(x + dx + length * 0.6, y - 3, x + dx + length, y);
        g.stroke();
      }
    }
  });
  silk.wrapS = T.RepeatWrapping;
  silk.repeat.x = 4;
  const current = wet.clone();
  current.map = silk;
  for (const [id, place] of places.entries()) {
    const root = new T.Group();
    root.position.set(...place.origin);
    scene.add(root);
    const details = new T.Group();
    root.add(details);
    const batches = new Map(),
      lights = [],
      blooms = [],
      blockers = [];
    let group = null;
    function foreground(x, z, r) {
      const node = new T.Group();
      node.position.set(x, ground(x, z), z);
      details.add(node);
      blockers.push({ x, z, r, node });
      return node;
    }
    const ground = (x, z) => height(id, x, z);
    function add(geo, c, x, y, z, a, b, d, rz = 0, ry = 0, m = solid, parent = details) {
      if (group && parent === details) {
        parent = group;
        x -= group.position.x;
        y -= group.position.y;
        z -= group.position.z;
      }
      const key = geo.uuid + m.uuid + parent.uuid;
      if (!batches.has(key)) batches.set(key, { geo, m, parent, items: [] });
      dummy.position.set(x, y, z);
      dummy.scale.set(a, b, d);
      dummy.rotation.set(0, ry, rz);
      dummy.updateMatrix();
      batches.get(key).items.push([dummy.matrix.clone(), new T.Color(c)]);
    }
    function glow(x, y, z, color, r) {
      const sprite = new T.Sprite(
        new T.SpriteMaterial({
          color,
          map: halo,
          blending: T.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          opacity: 0.74,
        }),
      );
      sprite.position.set(x, y, z);
      sprite.scale.setScalar(r);
      if (group) {
        sprite.position.sub(group.position);
        group.add(sprite);
      } else details.add(sprite);
      lights.push(sprite);
    }
    const floor = new T.BufferGeometry();
    // Concentric strips follow the collision height field, with a scalloped coast.
    const coords = [0, ground(0, 0), 0],
      colors = [],
      index = [],
      rings = high ? 35 : 22,
      n = high ? 88 : 56;
    function path(z) {
      return 1.42 * Math.sin(z * 0.86 + id);
    }
    function color(x, z) {
      const dist = Math.abs(x - path(z)),
        vein = 0.5 + 0.5 * Math.sin(5 * x + z * 3);
      const c = tint(place.grass, 0.53 + 0.28 * vein + 0.32 * rng()).lerp(new T.Color(0x211937), 0.26);
      c.lerp(new T.Color(id === 2 ? 0x8574b0 : 0xb68aa0), Math.max(0, 0.95 - dist) * 0.71);
      colors.push(c.r, c.g, c.b);
    }
    color(0, 0);
    for (let j = 1; j <= rings; j++)
      for (let k = 0; k < n; k++) {
        const a = (tau * k) / n,
          r = (j / rings) * (6.06 + 0.18 * Math.cos(9 * a) + 0.17 * Math.sin(5 * a)),
          x = r * Math.cos(a),
          z = r * Math.sin(a);
        coords.push(x, ground(x, z), z);
        color(x, z);
        const at = 1 + (j - 1) * n + k,
          b = 1 + (j - 1) * n + ((k + 1) % n);
        if (j === 1) index.push(0, b, at);
        else index.push(at - n, b, at, at - n, b - n, b);
      }
    floor.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
    floor.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    floor.setIndex(index);
    floor.computeVertexNormals();
    const land = new T.Mesh(floor, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }));
    land.receiveShadow = high;
    root.add(land);
    for (let k = 0; k < 37; k++) {
      const a = (tau * k) / 37,
        x = 5.35 * Math.cos(a),
        z = 5.35 * Math.sin(a),
        depth = 0.9 + 1.6 * rng();
      add(
        rocks,
        k % 2 ? 0x483a66 : 0x303160,
        x,
        ground(x, z) - depth,
        z,
        1,
        depth * 1.08,
        1,
        0.07,
        a,
        solid,
        root,
      );
      add(gem, place.leaf, x * 0.85, -2.7, z * 0.85, 0.44, 0.6 + 2 * rng(), 0.5, 0.25, a, solid, root);
    }
    add(rocks, 0x302448, 0, -3.48, 0, 5.9, 3.05, 5.9, 0, 0, solid, root);
    function tree(x, z, h) {
      group = foreground(x, z, 0.83);
      const y = ground(x, z);
      add(stem, 0x392344, x, y + h * 0.36, z, 0.092 * h, 0.8 * h, 0.085 * h, 0.07);
      for (let j = 0; j < 7; j++) {
        const a = j * 2.4,
          l = (0.12 + rng() * 0.22) * h,
          u = x + l * Math.cos(a),
          v = z + l * Math.sin(a),
          b = y + h * (0.69 + 0.27 * rng());
        add(
          stem,
          0x482850,
          (x + u) / 2,
          b - h * 0.13,
          (z + v) / 2,
          0.035 * h,
          h * 0.45,
          0.033 * h,
          -0.82,
          -a,
        );
        add(rocks, tint(place.leaf, 0.45 + rng() * 0.66), u, b, v, h * 0.245, h * 0.177, h * 0.24, 0.13, a);
        if (high)
          for (let m = 0; m < 8; m++) {
            const phi = m * 0.785;
            add(
              pebble,
              tint(place.leaf, 0.75 + 0.45 * rng()),
              u + 0.17 * h * Math.cos(phi),
              b + 0.05 * h,
              v + 0.17 * h * Math.sin(phi),
              h * 0.109,
              h * 0.11,
              h * 0.113,
              0.14,
              phi,
            );
          }
        if (j % 2)
          add(rocks, tint(place.leaf, 1.32), u, b + 0.095 * h, v, h * 0.19, h * 0.115, h * 0.17, 0.1, a);
        for (let k = 0; k < (high ? 5 : 2); k++) {
          const ax = u + (rng() - 0.5) * h * 0.37,
            az = v + (rng() - 0.5) * h * 0.37,
            drop = h * (0.14 + 0.28 * rng());
          add(stem, tint(place.leaf, 0.74), ax, b - drop / 2, az, 0.014, drop, 0.017);
          add(bud, place.light, ax, b - drop, az, 0.029, 0.06, 0.029, 0, 0, bright);
        }
      }
      group = null;
    }
    for (let j = 0; j < 14; j++) {
      const a = (tau * j) / 14 + 0.06,
        x = 5.33 * Math.cos(a),
        z = 5.33 * Math.sin(a);
      if (id === 2) {
        if ((z < -0.9 || Math.abs(x) > 4.4) && Math.abs(x) > 1.7) {
          group = foreground(x, z, 1.6);
          add(rocks, 0x40305a, x, 1.25, z, 1.22, 2.45, 1.22, 0.14, a);
          add(rocks, 0x493763, x * 0.71, 3.54, z * 0.71, 2.3, 1.3, 1.65, -0.2, a);
          add(gem, 0xbd73ff, x * 0.51, 2.86, z * 0.51, 0.21, 0.8, 0.23, 0.2, a, bright);
          group = null;
        }
      } else if ((Math.abs(x) > 4.35 || z < -4.35) && (j % 3 !== 2 || id === 1) && Math.abs(x) > 1.2)
        tree(x, z, 1.8 + rng() * 2.2 + (id === 1 ? 1.1 : 0));
    }
    const objects = limits(id);
    for (const [j, obj] of objects.entries()) {
      const x = (obj.x - 0.5) * 8,
        z = (obj.y - 0.5) * 8,
        y = ground(x, z);
      if (obj.kind === 'tree') {
        tree(x, z, 2.15);
        continue;
      }
      group = foreground(x, z, 0.57);
      if (obj.kind === 'rock') {
        add(rocks, 0x536099, x, y + 0.16, z, 0.51, 0.55, 0.49);
        group = null;
        continue;
      }
      for (let k = -1; k <= 1; k++) {
        add(
          gem,
          k === 0 ? 0x68efff : 0x946eed,
          x + 0.24 * k,
          y + 0.44,
          z + 0.1 * k,
          0.23,
          k ? 0.52 : 0.98,
          0.24,
          -k * 0.34,
          0.5,
          solid,
        );
        add(gem, 0xe3fcff, x + 0.28 * k, y + 0.54, z + 0.19, 0.05, 0.3, 0.043, -k * 0.34, 0.5, bright);
      }
      glow(x, y + 0.82, z, 0x58ffff, 1.68);
      group = null;
      if (j < 2) {
        const flower = new T.Group();
        flower.position.set(0, 1.34, 0);
        flower.scale.setScalar(0.55);
        blockers.at(-1).node.add(flower);
        blooms.push(flower);
        for (let n = 0; n < 6; n++)
          add(
            gem,
            0xffcf67,
            0.24 * Math.cos((tau * n) / 6),
            0.24 * Math.sin((tau * n) / 6),
            0,
            0.085,
            0.18,
            0.085,
            Math.PI / 2 + (tau * n) / 6,
            0,
            bright,
            flower,
          );
      }
    }
    // Stepping stones and a crescent sleeping nest.
    for (let j = 0; j < 27; j++) {
      const z = j * 0.345 - 4.7,
        x = path(z) + (rng() - 0.5) * 0.5;
      add(
        rocks,
        tint(0xc4aeb5, 0.55 + 0.35 * rng()),
        x,
        ground(x, z) + 0.007,
        z,
        0.27 + rng() * 0.16,
        0.029,
        0.18,
        0.02,
        rng(),
      );
    }
    for (let j = 0; j < 27; j++) {
      const a = (tau * j) / 27,
        x = -2 + 0.76 * Math.cos(a),
        z = 1.92 + 0.69 * Math.sin(a);
      add(bud, 0xffdd91, x, ground(x, z) + 0.055, z, 0.057, 0.046, 0.057, 0, 0, bright);
    }
    add(rocks, place.leaf, -2, ground(-2, 1.92), 1.92, 0.68, 0.102, 0.64);
    for (let j = 0; j < (high ? 490 : 210); j++) {
      const a = rng() * tau,
        r = Math.sqrt(rng()) * 5.9,
        x = r * Math.cos(a),
        z = r * Math.sin(a),
        y = ground(x, z);
      if (Math.abs(x - path(z)) < 0.58 || Math.hypot(x + 2, z - 1.92) < 0.83) continue;
      const h = 0.08 + 0.12 * rng();
      for (let k = -1; k < 2; k++)
        add(
          pebble,
          tint(place.grass, 0.68 + rng() * 1.42),
          x + 0.06 * k,
          y + h * 0.44,
          z,
          0.045,
          h,
          0.039,
          -k * 0.47,
          rng(),
        );
      if (j % 3 === 0) {
        const c = j % 2 ? place.light : 0x78fce7;
        add(stem, 0x367876, x, y + h, z, 0.018, h * 2, 0.014);
        add(bud, c, x, y + 2 * h, z, 0.06, h * 0.52, 0.06, 0.21, 0, bright);
        if (j % 12 === 0) glow(x, y + h * 2, z, c, 0.75);
      }
    }
    // Same strip and spring footprint that the body samples on the 8 m floor.
    const ribbon = new T.PlaneGeometry(1, 1, 60, 4);
    const verts = ribbon.attributes.position;
    for (let i = 0; i < verts.count; i++) {
      const x = verts.getX(i) * 9.7,
        z = 8 * (brook(x / 8 + 0.5) - 0.5) + verts.getY(i) * 0.864;
      verts.setXYZ(i, x, ground(x, z) + 0.038, z);
    }
    ribbon.computeVertexNormals();
    details.add(new T.Mesh(ribbon, current));
    const cap = new T.Group();
    const sx = (spring.x - 0.5) * 8,
      sz = (spring.y - 0.5) * 8;
    cap.position.set(sx, ground(sx, sz), sz);
    details.add(cap);
    add(stem, 0xffd095, 0, 0.14, 0, 0.18, 0.38, 0.18, 0, 0, solid, cap);
    add(bud, 0xf43971, 0, 0.32, 0, 0.58, 0.21, 0.58, 0, 0, solid, cap);
    add(bud, 0xffcca8, 0, 0.265, 0, 0.59, 0.064, 0.59, 0, 0, bright, cap);
    for (let i = 0; i < 7; i++)
      add(
        bud,
        0xfff5c8,
        0.37 * Math.cos(i * 0.898),
        0.47,
        0.37 * Math.sin(i * 0.898),
        0.065,
        0.034,
        0.065,
        0,
        0,
        bright,
        cap,
      );
    const grove = new T.InstancedMesh(bud, solid, 26);
    const stems = Array.from({ length: grove.count }, (_, i) => {
      const x = 4.6 * Math.sin(i * 17.22),
        z = 4.2 * Math.cos(i * 4.8);
      grove.setColorAt(i, new T.Color(i % 3 ? place.grass : place.leaf));
      return { x, z, y: ground(x, z) };
    });
    grove.frustumCulled = false;
    details.add(grove);
    // Animated reflective pool and a vertical stream leaving the far lip.
    const waterfall = new T.Mesh(new T.PlaneGeometry(id === 3 ? 2.6 : 1.15, 10), wet);
    waterfall.position.set(0.1, -4.77, -6.18);
    root.add(waterfall);
    const pool = new T.Mesh(new T.CircleGeometry(1, 44), wet);
    pool.rotation.x = -Math.PI / 2;
    pool.scale.set(id === 3 ? 2.5 : 1.38, 1.14, 1);
    pool.position.set(0, 0.117, -5.06);
    details.add(pool);
    if (id === 3 || id === 0) {
      for (const d of [-1, 1]) add(rocks, 0x535080, 1.55 * d, 1.46, -5.68, 0.76, 2.2, 1.04, 0.16 * d);
      const mist = waterfall.clone();
      mist.name = 'cascade';
      mist.scale.set(1, 0.35, 1);
      mist.position.set(0, 1.74, -5.53);
      details.add(mist);
      add(rocks, 0x577888, 0, 3.55, -5.83, 2, 0.52, 1);
      glow(0, 0.25, -5.43, 0x73efff, 3.1);
    }
    for (const { geo, m, parent, items } of batches.values()) {
      const inst = new T.InstancedMesh(geo, m, items.length);
      items.forEach(([matrix, c], i) => {
        inst.setMatrixAt(i, matrix);
        inst.setColorAt(i, c);
      });
      inst.castShadow = high && m === solid && geo !== pebble;
      inst.receiveShadow = high && m === solid;
      parent.add(inst);
    }
    islands.push({ root, details, ribbon, land, lights, blooms, pool, blockers, cap, grove, stems });
  }
  return {
    islands,
    update(w, t, quality, cam, actor) {
      stream.offset.y = t * 0.62;
      silk.offset.x = (-w.river.flow * 4 * 8) / 9.7;
      for (const [id, o] of islands.entries()) {
        const near = id === w.memory.at || id === w.flight?.to || id === w.bridge?.to;
        o.root.visible = near || quality > 0.58;
        o.details.visible = near;
        // Keep the line between the camera and the body clear. Only scenery
        // in this narrow cone retracts, collision coordinates stay unchanged.
        if (near) {
          const v = o.ribbon.attributes.position;
          for (let i = 0; i < v.count; i++) {
            const x = v.getX(i),
              z = v.getZ(i);
            const wave = 0.012 * Math.sin(x * 7 - t * 4 + z) + 0.008 * Math.cos(z * 14 - t * 3);
            v.setY(i, height(id, x, z) + 0.052 + wave);
          }
          v.needsUpdate = true;
          const since = w.clock - (w.cooldown ?? -60) + 18;
          const press =
            id === w.memory.at ? Math.exp(-Math.max(0, since) * 0.24) * Math.cos(since * 0.75) : 0;
          o.cap.scale.set(1 + 0.14 * press, 1 - 0.43 * press, 1 + 0.14 * press);
          o.grove.visible = quality > 0.57;
          if (o.grove.visible) {
            o.stems.forEach(({ x, y, z }, i) => {
              const dx = o.root.position.x + x - actor.x,
                dz = o.root.position.z + z - actor.z;
              const brush = Math.max(0, 1 - Math.hypot(dx, dz) / 1.0);
              dummy.position.set(x, y + 0.18, z);
              dummy.rotation.set(
                0.2 * Math.sin(t + i) + brush * Math.sign(dz),
                i,
                0.17 * Math.cos(t * 2 + i) + (w.wind || 0) * 0.56 - brush * Math.sign(dx),
              );
              dummy.scale.set(0.08, 0.31 + 0.095 * Math.sin(i), 0.05);
              dummy.updateMatrix();
              o.grove.setMatrixAt(i, dummy.matrix);
            });
            o.grove.instanceMatrix.needsUpdate = true;
          }
          const dx = cam.x - actor.x,
            dz = cam.z - actor.z,
            dist = Math.hypot(dx, dz) || 1;
          for (const { node, x, z, r } of o.blockers) {
            const u = x + o.root.position.x - actor.x,
              v = z + o.root.position.z - actor.z;
            const ahead = (u * dx + v * dz) / dist,
              side = Math.abs(u * dz - v * dx) / dist;
            const k =
              ahead > -0.05 && ahead < dist + r
                ? Math.min(1, Math.max(0.12, (side - r * 0.74 - 0.24) * 2.4))
                : 1;
            node.scale.set(k, k, k);
          }
          const fall = o.details.getObjectByName('cascade');
          if (fall) fall.visible = dz > 0;
        }
        o.lights.forEach((l, i) => {
          l.visible = quality > 0.72 || i < 2;
          l.material.opacity = 0.62 + Math.sin(t * 2 + i) * 0.17;
        });
        o.blooms.forEach((b, j) => {
          b.visible = !!(w.memory.blooms & (1 << (2 * id + j)));
          b.rotation.y = t;
        });
        o.pool.position.y = 0.117 + 0.018 * Math.sin(t * 2);
      }
    },
  };
}
