// Reuse one bounded pair of batches across all routes. Release with the existing scene.
import * as T from '../robot/vendor/three.module.min.js';
import { deck } from './space.mjs?v=trail4-span5-star6-river7';
export function walkway(scene) {
  const solid = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ roughness: 0.79 }),
    512,
  );
  const lamps = new T.InstancedMesh(
    new T.OctahedronGeometry(),
    new T.MeshBasicMaterial({ color: 0xffdf87 }),
    80,
  );
  const pen = new T.Object3D(),
    color = new T.Color();
  let route = null;
  for (const mesh of [solid, lamps]) {
    mesh.visible = false;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  return (b) => {
    if (b === route) return;
    route = b;
    solid.visible = lamps.visible = !!b;
    if (!b) return;
    solid.count = lamps.count = 0;
    const count = Math.ceil(b.length / 0.42);
    function stamp(mesh, pos, across, up, x, y, z, c, pitch = 0) {
      pen.position.fromArray(pos);
      pen.rotation.set(pitch, b.yaw, 0, 'YXZ');
      pen.position.x += Math.cos(b.yaw) * across;
      pen.position.z -= Math.sin(b.yaw) * across;
      pen.position.y += up;
      pen.scale.set(x, y, z);
      pen.updateMatrix();
      const i = mesh.count++;
      mesh.setMatrixAt(i, pen.matrix);
      if (c) mesh.setColorAt(i, color.setHex(c));
    }
    for (let i = 0; i < count; i++) {
      const a = deck(b, i / count),
        d = deck(b, (i + 1) / count);
      const p = a.map((x, k) => (x + d[k]) / 2);
      const dy = d[1] - a[1],
        dz = b.length / count;
      const length = Math.hypot(dy, dz),
        pitch = -Math.atan2(dy, dz);
      stamp(solid, p, 0, -0.068, 1.82, 0.124, length - 0.009, i % 2 ? 0xb16652 : 0xd38b6d, pitch);
      for (const side of [-0.8, 0.8]) {
        stamp(solid, p, side, 0.56, 0.044, 0.043, length + 0.015, 0xf5af77, pitch);
        if (i % 4 === 0 || i === count - 1) {
          stamp(solid, p, side, 0.29, 0.097, 0.8, 0.093, 0x582d46);
          stamp(lamps, p, side, 0.79, 0.092, 0.16, 0.092);
        }
      }
    }
    solid.instanceMatrix.needsUpdate =
      lamps.instanceMatrix.needsUpdate =
      solid.instanceColor.needsUpdate =
        true;
  };
}
