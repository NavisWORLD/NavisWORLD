// Pose only the shipped skinned Moonwraith. The simulation owns intent and root translation.
import * as T from '../robot/vendor/three.module.min.js';
import { detailFace, mooncoat } from './mooncoat.mjs';
import { GLTFLoader } from '../robot/vendor/GLTFLoader.js';
import { clamp, height, size, deck } from './space.mjs?v=trail4-span5-star6-river7';

export async function moonwraith(signal, high, gpu) {
  const url = new URL('../moonwraith/zeref.glb', import.meta.url);
  const r = await fetch(url, { signal });
  if (!r.ok) throw Error('Moonwraith asset unavailable');
  const bytes = await r.arrayBuffer();
  if (bytes.byteLength > 3200000) throw Error('Rig over budget');
  const { scene: model } = await new GLTFLoader().parseAsync(bytes, url.href);
  const bones = {},
    morphs = [],
    root = new T.Group();
  root.add(model);
  model.traverse((o) => {
    if (o.isBone) bones[o.name] = { o, q: o.quaternion.clone(), p: o.position.clone() };
    if (o.isMesh) {
      // Expand quantized glTF attributes for WebGPU. Normalized 32-bit integer
      // vertex formats are invalid. Preserve the decoded values and joint indices.
      if (gpu) {
        const expand = (a) => {
          if (!a.normalized) return a;
          const f = new Float32Array(a.count * a.itemSize);
          for (let j = 0; j < a.count; j++)
            for (let k = 0; k < a.itemSize; k++) f[j * a.itemSize + k] = a.getComponent(j, k);
          return new T.BufferAttribute(f, a.itemSize);
        };
        for (const [key, a] of Object.entries(o.geometry.attributes)) o.geometry.setAttribute(key, expand(a));
        for (const [key, attrs] of Object.entries(o.geometry.morphAttributes))
          o.geometry.morphAttributes[key] = attrs.map(expand);
      }
      o.castShadow = high;
      o.frustumCulled = false;
      const m = o.material;
      if (/fur/.test(m.name)) {
        m.roughness = 0.78;
        m.metalness = 0.03;
      }
      if (/moon|glow|gem|catch|eye/.test(m.name)) m.emissiveIntensity = 1.22;
      detailFace(o);
      if (o.morphTargetDictionary) morphs.push(o);
    }
  });
  if (!bones.head || !bones.tail4 || !bones.legL || !bones.pawR)
    throw Error('Unexpected Moonwraith skeleton');
  mooncoat(bones.head.o);
  const rot = new T.Euler(),
    q = new T.Quaternion();
  function pose(key, x, y, z) {
    const b = bones[key];
    b.o.quaternion.copy(b.q).multiply(q.setFromEuler(rot.set(x, y, z)));
  }
  let yaw = 0.18,
    time = 0,
    stride = 0,
    walk = 0,
    rest = 0,
    air = 0,
    tail = 0,
    omega = 0,
    look = 0,
    wave = 0,
    blink = 0,
    mouth = 0;
  const mix = (a, b, dt) => a + (b - a) * (1 - Math.exp(-dt));
  const legDir = new T.Vector3(),
    down = new T.Vector3(0, -1, 0);
  let foot = null;
  function update(s, p, w, dt, cameraYaw = 0) {
    time += dt;
    const a = s.action,
      flying = !!w.flight;
    const route = w.bridge?.active ? w.bridge : null,
      metric = route ? route.length / size : 1;
    const speed = Math.hypot(s.vx, s.vy) * metric;
    walk = mix(walk, flying ? 0 : clamp(speed * 2.9), dt * 12);
    rest = mix(rest, +(a === 'rest' || a === 'sit'), dt * 6);
    wave = mix(wave, +(a === 'wave' || a === 'play'), dt * 10);
    air = mix(air, flying ? 1 : clamp(p.z * 2), dt * 9);
    if (foot && !flying && !p.z && foot.id === w.memory.at && foot.route === route)
      stride =
        (stride + (Math.hypot(p.x - foot.x, p.y - foot.y) * metric * 2 * Math.PI) / 0.212) % (2 * Math.PI);
    foot = { x: p.x, y: p.y, route, id: w.memory.at };
    const goal = ['wave', 'speak', 'listen', 'rest', 'sit'].includes(a)
      ? cameraYaw + 0.06
      : flying
        ? Math.atan2(w.flight.delta[0], w.flight.delta[2])
        : speed > 0.05
          ? route
            ? route.yaw + (s.vx < 0 ? Math.PI : 0)
            : Math.atan2(s.vx, s.vy)
          : a === 'turn' || a === 'look'
            ? Math.PI - (s.gaze * Math.PI) / 8
            : cameraYaw + 0.15;
    const dif = Math.atan2(Math.sin(goal - yaw), Math.cos(goal - yaw));
    yaw += dif * (1 - Math.exp(-dt * 5));
    root.rotation.y = yaw;
    const breath = Math.sin(time * (a === 'breathe' ? 3.6 : 2.4)),
      step = Math.sin(stride) * walk;
    const wet = w.river?.wet ? w.river.pressure : 0;
    const tracking = s.goal?.kind === 'shoal';
    const scan = tracking ? 0.12 * Math.sin(time * 2.9) : 0;
    const nod = wet * 0.17 + (tracking ? 0.19 : 0) + rest * 0.28 + (a === 'investigate' ? 0.18 : 0);
    const gaze = Math.PI - (s.gaze * Math.PI) / 8 - yaw;
    look = mix(
      look,
      a === 'look' || a === 'listen' || a === 'turn'
        ? clamp(Math.atan2(Math.sin(gaze), Math.cos(gaze)), -0.51, 0.51)
        : -0.12 * dif,
      dt * 8,
    );
    pose('head', nod + 0.038 * breath - 0.08 * air, look + scan, 0.04 * step + 0.085 * wave);
    pose('spine', 0.09 * walk + 0.19 * air + wet * 0.08, 0, -0.07 * step);
    bones.chest.o.scale.setScalar(1 + 0.025 * breath);
    bones.spine.o.position.y = bones.spine.p.y + 0.035 * walk * Math.abs(Math.cos(stride)) - 0.105 * rest;
    bones.spine.o.scale.y = 1 - 0.2 * rest;
    const beat = air * Math.sin(time * 11) + 0.11 * Math.sin(time * 3.3) + 0.09 * walk * Math.cos(stride);
    for (const [side, d] of [
      ['L', -1],
      ['R', 1],
    ]) {
      const ear = 0.06 * Math.sin(time * 3 + d) + 0.2 * Math.pow(Math.max(0, Math.sin(time * 2.7 + d)), 16);
      pose('ear0' + side, ear - 0.2 * rest + wet * 0.4 + scan * d, 0, d * (0.19 * rest - ear * 0.43));
      pose('ear1' + side, ear * 0.7, 0, 0);
      pose('wing0' + side, 0.06 * beat, d * 0.19 * air, d * (0.52 * beat + 0.29 * air + wet * 0.54));
      pose('wing1' + side, 0, 0, d * (0.23 * beat + 0.2 * air));
      pose('wing2' + side, 0, 0, d * 0.15 * beat);
      pose(
        'paw' + side,
        -d * step * 0.48 - 0.55 * air + wet * 0.36 * Math.sin(time * 13 + d) + (d === 1 ? wave * 1.12 : 0),
        0,
        d * (0.21 * air + 0.5 * wave * Math.sin(time * 10)),
      );
      // Analytic single-link IK. Each hind leg is a single weighted bone.
      // Transform a local paw target onto the height field, then solve its pitch and extension.
      const x = 0.21 * d,
        z = -0.04 + d * step * 0.115;
      const X = (p.x - 0.5) * size,
        Z = (p.y - 0.5) * size;
      const rise = route
        ? deck(
            route,
            p.x + (z * Math.cos(yaw - route.yaw) - x * Math.sin(yaw - route.yaw)) / route.length,
          )[1] - deck(route, p.x)[1]
        : height(
            w.memory.at,
            X + x * Math.cos(yaw) + z * Math.sin(yaw),
            Z + z * Math.cos(yaw) - x * Math.sin(yaw),
          ) - height(w.memory.at, X, Z);
      const reach = clamp(
        0.258 - rise - 0.085 * Math.max(0, d * Math.cos(stride)) * walk - 0.07 * rest - 0.04 * air,
        0.13,
        0.32,
      );
      legDir.set(0, -reach, z + 0.04);
      const leg = bones['leg' + side];
      leg.o.scale.y = clamp(legDir.length() / 0.258, 0.74, 1.17);
      leg.o.quaternion.copy(q.setFromUnitVectors(down, legDir.normalize())).multiply(leg.q);
    }
    // Damped tail inertia, integrated with bounded substeps.
    const target =
      0.31 * Math.sin(time * 2.7) +
      0.18 * step +
      0.26 * clamp(dif, -1, 1) +
      0.11 * w.wind +
      0.25 * wet * Math.sin(time * 10);
    for (let left = dt; left > 0; left -= 1 / 90) {
      const h = Math.min(left, 1 / 90);
      omega += h * (42 * (target - tail) - 8 * omega);
      tail = clamp(tail + omega * h, -0.68, 0.68);
    }
    for (let i = 0; i < 5; i++)
      pose(
        'tail' + i,
        0.04 * Math.sin(time * 3 - i * 0.5),
        tail * (0.39 + i * 0.1),
        0.08 * Math.sin(time * 3 - i * 0.5),
      );
    blink = mix(blink, a === 'blink' || a === 'rest' ? 1 : 0, dt * 21);
    const voice = globalThis.__zerefSpeechPose?.();
    mouth = voice?.active ? mix(mouth, voice.open, dt * 33) : 0;
    for (const m of morphs)
      for (const [key, value] of [
        ['blink', blink],
        ['sleepy', rest * 0.6],
        ['mouth_o', mouth],
        ['brows_up', Math.abs(look) * 0.8],
      ]) {
        const i = m.morphTargetDictionary[key];
        if (i !== undefined) m.morphTargetInfluences[i] = value;
      }
  }
  return { root, update, model };
}
