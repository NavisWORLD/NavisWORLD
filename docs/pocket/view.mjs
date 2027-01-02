import * as T from '../robot/vendor/three.module.min.js';
import { walkway } from './bridge-mesh.mjs?v=star6-river7';
import { sky, haloMap, seed, texture } from './sky.mjs?v=star6';
import { scenery } from './islands.mjs?v=trail4-span5-star6-river7';

import { locate, places, clamp, xyz } from './space.mjs?v=trail4-span5-star6-river7';

async function backend(high, allowGPU) {
  if (allowGPU && navigator.gpu) {
    let gpu;
    try {
      if (await navigator.gpu.requestAdapter({ powerPreference: 'low-power' })) {
        const { WebGPURenderer } = await import('../robot/vendor/three.webgpu.min.js');
        gpu = new WebGPURenderer({ antialias: high, powerPreference: 'low-power' });
        await gpu.init();
        return gpu;
      }
    } catch {
      gpu?.dispose();
    }
  }
  return new T.WebGLRenderer({ antialias: high, powerPreference: 'low-power', alpha: false });
}
function dispose(scene, renderer) {
  const assets = new Set();
  scene.traverse((o) => {
    if (o.geometry) assets.add(o.geometry);
    if (o.isInstancedMesh) assets.add(o);
    if (o.skeleton) assets.add(o.skeleton);
    if (o.shadow) assets.add(o.shadow);
    if (o.material)
      for (const m of [].concat(o.material)) {
        assets.add(m);
        for (const v of Object.values(m)) if (v?.isTexture) assets.add(v);
      }
  });
  for (const a of assets) {
    a.dispose();
    if (a.isTexture) a.image?.close?.();
  }
  renderer.domElement.remove();
  renderer.dispose();
  renderer.forceContextLoss?.();
}
export async function build(container, signal, lost, allowGPU = true, manual = false, portrait = false) {
  const high =
    !portrait &&
    innerWidth >= 850 &&
    (navigator.deviceMemory || 8) >= 6 &&
    !matchMedia('(pointer:coarse)').matches;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(48, 1, 0.09, 112);
  const renderer = await backend(high, allowGPU);
  const canvas = renderer.domElement,
    gpu = !!renderer.backend?.isWebGPUBackend;
  let closed = false,
    fence = null,
    waiting = false;
  const gl = renderer.isWebGLRenderer ? renderer.getContext() : null;
  function release() {
    if (closed) return;
    closed = true;
    if (fence) gl.deleteSync(fence);
    dispose(scene, renderer);
  }
  try {
    signal.throwIfAborted();
    // On phones the animated original atlas uses this same 3D anchor. No GLB, skin
    // textures or morph targets have to share memory with native generation.
    const rig = portrait
      ? { root: new T.Group(), update() {} }
      : await (await import('./rig.mjs?v=portrait8')).moonwraith(signal, high, gpu);
    scene.add(rig.root);
    signal.throwIfAborted();
    canvas.setAttribute('aria-hidden', 'true');
    canvas.className = 'sky-window';
    canvas.addEventListener(
      'webglcontextlost',
      (e) => {
        if (!closed) {
          e.preventDefault();
          lost();
        }
      },
      { signal },
    );
    if (gpu)
      renderer.onDeviceLost = () => {
        if (!closed) lost();
      };
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.shadowMap.enabled = high;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    const skyUpdate = sky(scene, high),
      halo = haloMap();
    const env = texture(128, 64, (g, x, y) => {
      const d = g.createLinearGradient(0, 0, 0, y);
      ['#483a8c', '#fff2f8', '#63c8fb', '#232351'].forEach((c, i) => d.addColorStop(i / 3, c));
      g.fillStyle = d;
      g.fillRect(0, 0, x, y);
    });
    env.mapping = T.EquirectangularReflectionMapping;
    const land = scenery(scene, high, halo, env);
    const fur =
      high && !gpu
        ? (await import('../moonwraith/fur.mjs')).enrichFur(T, rig.model, {
            seedHex: 'f7fac5ce',
            quality: 'med',
          })
        : null;
    const ambient = new T.HemisphereLight(0xffedff, 0xaa7dd9, 1.58);
    const key = new T.DirectionalLight(0xffe6be, 2.1),
      rim = new T.DirectionalLight(0xb589ff, 2.9);
    key.castShadow = high;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.1, far: 25 });
    key.shadow.normalBias = 0.032;
    rim.position.set(3, 3, -4);
    scene.add(key, key.target, ambient, rim);
    scene.fog = new T.FogExp2(0x9276cc, 0.043);
    const shadow = new T.Mesh(
      new T.PlaneGeometry(1.8, 1.35),
      new T.MeshBasicMaterial({ map: halo, color: 0x0a031e, transparent: true, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    scene.add(shadow);
    const prints = Array.from({ length: 8 }, () => {
      const ring = new T.Mesh(
        new T.RingGeometry(0.76, 1, 14),
        new T.MeshBasicMaterial({
          transparent: true,
          depthWrite: false,
          side: T.DoubleSide,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      scene.add(ring);
      return ring;
    });
    const trackPos = new T.Vector3();
    let mark = 0,
      wet = false,
      hadAir = false;
    const rng = seed(8532),
      dustSize = high ? 172 : 65;
    const mote = new T.InstancedMesh(
      new T.OctahedronGeometry(1),
      new T.MeshBasicMaterial({ color: 0xffe4a4 }),
      dustSize,
    );
    const drift = Array.from({ length: dustSize }, () => [
      rng() * 12 - 6,
      rng() * 4,
      rng() * 12 - 6,
      rng() * 7,
    ]);
    mote.frustumCulled = false;
    scene.add(mote);
    const dummy = new T.Object3D();
    // Thin mist columns use several translucent, intersecting light planes.
    const shafts = new T.Group();
    scene.add(shafts);
    const beam = texture(64, 128, (g, x, y) => {
      const d = g.createLinearGradient(0, 0, x, 0);
      d.addColorStop(0, '#ffffff00');
      d.addColorStop(0.5, '#fff');
      d.addColorStop(1, '#ffffff00');
      g.fillStyle = d;
      g.fillRect(0, 0, x, y);
    });
    for (let j = 0; j < (high ? 7 : 3); j++) {
      const m = new T.Mesh(
        new T.PlaneGeometry(0.36 + rng() * 1.3, 9),
        new T.MeshBasicMaterial({
          color: 0xffc2ed,
          map: beam,
          transparent: true,
          depthWrite: false,
          opacity: 0.092,
          blending: T.AdditiveBlending,
          side: T.DoubleSide,
        }),
      );
      m.position.set(-4 + j * 1.7, 3, -4 + rng() * 1.4);
      m.rotation.z = -0.38;
      shafts.add(m);
    }
    let bridge = null;
    const target = new T.Vector3(),
      center = new T.Vector3(),
      ray = new T.Raycaster(),
      tmp = new T.Vector3();
    const caster = (u, v) => ray.setFromCamera({ x: u * 2 - 1, y: 1 - v * 2 }, camera);
    const project = (p) => {
      tmp.fromArray(xyz(current, p));
      if (p.kind === 'toy' || p === toy) tmp.y += 0.32;
      tmp.project(camera);
      return [(1 + tmp.x) / 2, (1 - tmp.y) / 2, 8];
    };
    let route = null,
      progress = 0;
    let current = 0,
      toy = null;
    const picker = {
      project,
      riverPoint(p) {
        tmp.fromArray(xyz(current, p));
        tmp.y += 0.085;
        tmp.project(camera);
        return [(1 + tmp.x) / 2, (1 - tmp.y) / 2, Math.abs(tmp.z) <= 1 ? 8 : -1];
      },
      actorPoint(height) {
        tmp.copy(rig.root.position);
        tmp.y += height;
        tmp.project(camera);
        return [(1 + tmp.x) / 2, (1 - tmp.y) / 2];
      },
      pick(u, v) {
        if (route?.active)
          return { x: clamp(progress + (u - 0.5) * Math.cos(pan - route.yaw + Math.PI / 2)), y: 0.5 };
        caster(u, v);
        const hit = ray.intersectObject(land.islands[current].land, false)[0];
        if (!hit) return null;
        const p = hit.point,
          o = places[current].origin;
        return { x: clamp(0.5 + (p.x - o[0]) / 8), y: clamp(0.5 + (p.z - o[2]) / 8) };
      },
      hit(u, v) {
        tmp.copy(rig.root.position);
        tmp.y += 0.67;
        caster(u, v);
        return ray.ray.distanceToPoint(tmp) < 0.61;
      },
    };
    let frames = 0,
      time = 0,
      last = 0,
      quality = 1,
      samples = 0,
      bad = 0,
      pan = 0,
      zoom = 1,
      first = true;
    function draw(now, p, s, w, orbit, magnify, alpha, star) {
      // Never queue a second expensive frame while the GPU is still busy.
      if (waiting) return picker;
      if (fence) {
        if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return picker;
        gl.deleteSync(fence);
        fence = null;
      }
      const dt = clamp((now - last) / 1000, 0, 0.09);
      if (last && ++samples <= 12) {
        if (now - last > 94) bad++;
        if (samples === 12) {
          if (bad >= 5 && quality > 0.55) {
            quality *= 0.78;
            fur?.setQuality('low');
            renderer.shadowMap.enabled = false;
          }
          samples = bad = 0;
        }
      }
      last = now;
      time += dt;
      current = w.memory.at;
      toy = star;
      const width = container.clientWidth,
        h = container.clientHeight;
      if (!width || !h) return null;
      const ratio =
        Math.min(
          devicePixelRatio || 1,
          high ? 1.6 : 1.35,
          Math.sqrt(
            (portrait
              ? window.__zerefModelResident
                ? 265000
                : 430000
              : manual
                ? high
                  ? 920000
                  : 440000
                : high
                  ? 1750000
                  : 490000) /
              (width * h),
          ),
        ) * quality;
      const a = Math.round(width * ratio),
        b = Math.round(h * ratio);
      if (a !== canvas.width || b !== canvas.height) {
        renderer.setSize(a, b, false);
        camera.aspect = width / h;
        camera.updateProjectionMatrix();
        container.dataset.pixels = String(a * b);
      }
      route = w.bridge;
      progress = p.x;
      if (route && !bridge) bridge = walkway(scene);
      bridge?.(route);
      const pos = locate(w, p, alpha);
      const airborne = w.flight ? 0 : p.z;
      rig.root.position.fromArray(pos);
      rig.root.position.y += airborne;
      const onGround = !w.flight && !airborne;
      if (onGround && (hadAir || trackPos.distanceTo(rig.root.position) > 0.62)) {
        const ring = prints[mark++ % prints.length];
        trackPos.copy(rig.root.position);
        ring.position.copy(trackPos);
        ring.position.y += 0.058;
        ring.position.x += mark % 2 ? 0.105 : -0.105;
        ring.userData.at = time;
        wet = w.floor === 'brook';
        ring.userData.splash = wet || hadAir;
        ring.material.color.setHex(wet ? 0xb4faff : 0xffd383);
        ring.visible = mark > 1;
      }
      hadAir = !onGround;
      for (const ring of prints)
        if (ring.visible) {
          const a = clamp((time - ring.userData.at) / 1.1);
          ring.material.opacity = 0.74 * (1 - a);
          ring.scale.setScalar(ring.userData.splash ? 0.12 + 0.51 * a : 0.085);
          ring.visible = a < 1;
        }
      rig.update(s, p, w, dt, pan);
      fur?.update(time, null, { dt });
      shadow.position.fromArray(pos);
      shadow.position.y += 0.025;
      shadow.material.opacity = 0.83 - 0.38 * airborne;
      shadow.visible = !w.flight;
      target.fromArray(pos);
      target.y += 0.75 + 0.23 * airborne;
      const blend = first || s.contact === 'landing' ? 1 : 1 - Math.exp(-dt * (w.flight ? 16 : 7));
      center.lerp(target, blend);
      const aim = orbit * Math.PI + (route?.active ? route.yaw - Math.PI / 2 : 0);
      pan += Math.atan2(Math.sin(aim - pan), Math.cos(aim - pan)) * blend;
      zoom += (magnify - zoom) * blend;
      const narrow = width / h < 0.82;
      const dist =
        (narrow ? 5.92 : 4.68) / zoom + (w.flight ? Math.sin((Math.PI * w.flight.step) / 26) * 2 : 0);
      camera.position.set(
        center.x + dist * Math.sin(pan),
        center.y + dist * (0.151 + 0.012 * Math.sin(time * 0.48)),
        center.z + dist * Math.cos(pan),
      );
      camera.lookAt(center);
      camera.updateMatrixWorld();
      const day = w.light;
      skyUpdate(camera, time, day);
      land.update(w, time, quality, camera.position, rig.root.position);
      ambient.intensity = 1.37 + day * 0.9;
      key.intensity = 1.38 + day * 1.5;
      key.target.position.copy(center);
      key.position.copy(center).add(tmp.set(-3, 6, 4));
      shafts.position.fromArray(places[current].origin);
      shafts.visible = quality > 0.58 && !w.flight && !route?.active;
      scene.fog.density = 0.031 + 0.023 * w.rain + 0.014 * (1 - quality);
      const rain = w.rain,
        drops = rain > 0.38;
      mote.count = Math.floor(dustSize * quality);
      mote.material.color.setHex(drops ? 0x98eaff : 0xffe9a8);
      mote.position.fromArray(places[current].origin);
      for (let i = 0; i < mote.count; i++) {
        const [x, y, z, q] = drift[i];
        dummy.position.set(x + w.wind * 0.4, y + 0.28 * Math.sin(time + q), z);
        if (drops) dummy.position.y = 5 - ((time * 4 + q) % 5);
        dummy.rotation.z = drops ? w.wind * 0.4 : time * 0.62;
        const r = 0.014 + 0.006 * Math.sin(q + time * 2);
        dummy.scale.set(drops ? 0.004 : r, drops ? 0.097 : r * 1.37, r * 0.6);
        dummy.updateMatrix();
        mote.setMatrixAt(i, dummy.matrix);
      }
      mote.instanceMatrix.needsUpdate = true;
      renderer.render(scene, camera);
      if (gl) {
        fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
      }
      if (gpu) {
        waiting = true;
        renderer.backend.device.queue.onSubmittedWorkDone().then(
          () => {
            waiting = false;
          },
          () => {
            if (!closed) lost();
          },
        );
      }
      canvas.dataset.frames = String(++frames);
      if (first) {
        first = false;
        container.prepend(canvas);
        container.dataset.rig = portrait ? 'portrait' : 'moonwraith';
        container.dataset.renderer = 'perspective';
        container.dataset.backend = gpu ? 'WebGPU' : 'WebGL2';
      }
      return picker;
    }
    return { draw, release, portrait, pixels: () => canvas.width * canvas.height };
  } catch (e) {
    release();
    throw e;
  }
}
