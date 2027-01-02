import {
  actions,
  advance,
  bodyBias,
  grounding,
  gestures,
  initial,
  measured,
  outcome,
  stones,
} from './zeref-brain/body.mjs?v=trail4-span5-star6-river7';
import {
  cross,
  reverse,
  nextShore,
  places,
  unlocked,
  fly,
  step,
  describe,
} from './pocket/space.mjs?v=trail4-span5-star6-river7';
import { recall, consolidate } from './pocket/visits.mjs?v=trail4-span5-star6-river7';
import { spritePose } from './zeref-avatar.mjs?v=3';

import { field, stride } from './pocket/field.mjs?v=span5-star6-river7';
import { ripples } from './pocket/ripples.mjs';
import { starlight } from './pocket/starlight.mjs';
import { spring } from './pocket/trails.mjs';

const $ = (id) => document.getElementById(id);
const storageKey = 'cst-call-motion-v1';
const clamp = (x) => Math.max(0, Math.min(1, x));
const project = (p) => [0.21 + 0.58 * p.x, 0.48 + 0.235 * p.y];
const reduced = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ||
  document.documentElement.classList.contains('reduced-motion');
function place(node, p, cam) {
  const [x, y, depth] = cam ? cam.project(p) : project(p);
  // Keep a handle on the draggable toy even beyond the camera frustum.
  node.style.left = (node.id === 'moon-toy' ? Math.max(0.09, Math.min(0.91, x)) : x) * 100 + '%';
  node.style.top = y * 100 + '%';
  node.style.zIndex = String(cam ? Math.round(120 - depth * 7) : 1 + Math.round(p.y * 100));
}
// Verified atlas rows. No timers, random states, physics or policy in the renderer.
export function pose(s, gait, facing) {
  const [duration, , speed] = actions[s.action];
  const f = s.elapsed / duration;
  if (speed && Number.isFinite(gait) && Math.hypot(s.dx, s.dy) > 0.001)
    return [facing, Math.floor(gait * 8) % 8];
  if (speed && gait === undefined && Math.hypot(s.vx, s.vy) > 0.035)
    return [s.vx < 0 ? 2 : 1, Math.floor(s.elapsed * (s.action === 'run' ? 1.4 : 0.78)) % 8];
  if (['look', 'turn', 'investigate'].includes(s.action)) {
    const p = spritePose('FRESH', 'ready', s.gaze);
    return [p.row, p.column];
  }
  const [row, frames] = {
    wave: [3, 4],
    jump: [4, 5],
    rest: [5, 8],
    think: [8, 6],
    listen: [6, 6],
    speak: [7, 6],
    play: [3, 4],
    blink: [0, 7],
    idle: [0, 7],
    breathe: [0, 7],
    sit: [5, 4],
  }[s.action] ?? [0, 1];
  return [row, Math.min(frames - 1, Math.floor(f * frames))];
}
// Keep the default Call usable if enhancement loading fails. Move the
// actual controls, including their consent handlers, instead of cloning.
function mount() {
  if ($('moon-scene')) return;
  const root = $('call-screen'),
    img = root.querySelector('.call-avatar');
  const template = document.createElement('template');
  template.innerHTML = `
    <div class="moon-scene" id="moon-scene" tabindex="0" role="group" aria-label="Zeref’s virtual clearing. Tap to look, drag the star, or press Enter to call her back. Press B for the moonbridge.">
      <i class="moon-rock" aria-hidden="true"></i><i class="moon-rock" aria-hidden="true"></i>
      <div id="moon-actor"><slot name="avatar"></slot></div>
      <button type="button" id="starfall" class="star-fx" aria-label="Investigate fallen star" hidden>✦</button>
      <i class="star-fx" aria-hidden="true" id="star-bloom" hidden>✿</i>
      <i class="star-fx" aria-hidden="true" id="star-wisp" hidden></i>
      <i class="star-fx" aria-hidden="true" id="star-crown" hidden>⋆✧✦✧⋆</i>
      <i class="star-fx" aria-hidden="true" id="star-run" hidden>∙⋆✧</i>
      <i class="star-fx" aria-hidden="true" id="star-burst" hidden></i>
      <i id="moon-toy" aria-hidden="true">✦</i>
    </div>
    <header class="moon-head">
      <h2>Zeref</h2>
    <button type="button" id="island-name" aria-label="Open destinations" hidden>Luna Meadow</button><span id="body-status">Moonlit clearing</span>
    </header>
    <div class="moon-captions">
    <div class="moon-transcript">
    <slot name="call-speaker"></slot>
    <slot name="call-user-line"></slot>
    <slot name="call-line"></slot>
    <slot name="call-teacher"></slot>
    <slot name="call-state"></slot>
    <slot name="call-wave"></slot>
    </div>
    <slot name="call-quick-controls"></slot>
    <slot name="call-composer"></slot>
    </div>
    <slot name="call-preview"></slot>
    <div class="moon-dock">
      <label class="moon-control"><slot name="call-listen"></slot><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 11a7 7 0 0 0 14 0M12 18v4"/></svg><span>Mic</span></label>
      <label class="moon-control"><slot name="call-camera"></slot><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h12v12H3zM15 10l6-4v12l-6-4"/></svg><span>Camera</span></label>
      <button type="button" id="moon-settings" aria-expanded="false" aria-controls="moon-drawer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z"/></svg>Settings</button>
      <label class="moon-control"><slot name="call-end"></slot><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 14q10-10 20 0l-3 4-4-2v-3q-3-1-6 0v3l-4 2z"/></svg><span>End call</span></label>
    </div>
    <div id="moon-drawer" hidden>
      <h3>Call settings</h3>
      <fieldset id="world-quality"><legend>World view</legend>
        <div>
          <button type="button" id="full-rig">3D world</button>
          <button type="button" id="valley-toggle">Use 2D</button>
        </div>
        <label>Zeref in 3D
          <select id="world-actor">
            <option value="portrait">Animated portrait</option>
            <option value="rig">Full 3D model</option>
          </select>
        </label>
        <p id="world-reason" role="status"></p>
      </fieldset>
      <fieldset id="routes" hidden><legend>Island paths</legend>
       <button type="button" id="moon-cross">Walk the moonbridge</button>
       <div>Fly to an island</div>
       <div id="destinations"></div>
       <p id="trail"></p>
       <button type="button" id="river-guide">Follow the river fish</button>
       <p id="star-log" aria-live="polite"></p><button type="button" id="star-guide" disabled>Watch the sky…</button>
       <button type="button" id="drop-star">Place a star</button>
       <button type="button" id="follow">Follow Zeref</button>
      </fieldset>
      <div class="view-controls"><button type="button" data-permissions-open aria-haspopup="dialog">Permissions</button><button type="button" data-zeref-voice-preview aria-live="polite">Preview CST voice (nonverbal)</button></div>
      <div class="view-controls">
        <button type="button" id="valley-rest">Visit moon bed</button>
        <label>Orbit <input id="valley-pan" type="range" value="0" min="-1" max="1" step=".05"></label>
        <label>Zoom <input id="valley-zoom" type="range" value="1" min=".58" max="1.26" step=".02"></label>
      </div>
      <p>Tap to explore. Lead Zeref to the pink mushroom to bounce, or across the stream to make ripples. Drag the star to play. Tap Zeref to call her back. Mic uses browser dictation, which may use your device provider. Use Mic or type below. An explicit message wakes Zeref if needed; the device budget still applies.</p>
      <button type="button" id="body-home">Come here</button>
      <div id="body-gestures" aria-label="Request a movement"></div>
      <button type="button" id="body-up">More like this</button>
      <button type="button" id="body-down">Less like this</button>
      <p><label><input id="body-teach" type="checkbox"> Teach from my senses</label></p>
      <p>Allow fresh, enabled summaries to adjust movement preferences in this tab. Turning this off stops Call sensors and motion. No raw recordings or face recognition.</p>
      <div class="call-actions">
      <slot name="call-interrupt"></slot>
      <slot name="call-mic-numbers"></slot>
      <slot name="call-create-voice"></slot>
      <slot name="call-mimic"></slot>
      </div>
    <slot name="call-sense"></slot>
    <slot name="call-measured"></slot>
    <p class="small">Teacher help stays behind glass, labelled TEACHER_NOT_BEAST_VOICE. Device voice is a borrowed mouth.</p>
    <slot name="call-profile-controls"></slot>
    <slot name="call-voice-controls"></slot>
    <slot name="call-receipts"></slot>
      <pre id="body-receipt"></pre>
    </div>
  `;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = 'call-world.css?v=portrait8-autotalk1';
  document.head.append(style);
  for (const slot of template.content.querySelectorAll('slot')) {
    const node = slot.name === 'avatar' ? (img.closest('.za-shell') ?? img) : $(slot.name);
    if (node) slot.replaceWith(node);
    else slot.remove();
  }
  root.replaceChildren(template.content);
  for (const action of gestures) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.gesture = action;
    button.textContent = action[0].toUpperCase() + action.slice(1);
    $('body-gestures').append(button);
  }
  const replay = $('call-replay');
  if (replay) {
    replay.setAttribute('aria-label', 'Replay Zeref’s last reply');
    replay.textContent = 'Replay';
    root.querySelector('.moon-dock').insertBefore(replay, $('moon-settings'));
  }
  $('call-end').focus({ preventScroll: true });
}
export async function openWorld(phase) {
  if (window.__zerefCallBody || $('call-screen').hidden) return;
  mount();
  const scene = $('moon-scene'),
    actor = $('moon-actor'),
    toy = $('moon-toy'),
    drawer = $('moon-drawer'),
    teach = $('body-teach');
  const lifetime = new AbortController(),
    on = (node, type, fn) => node.addEventListener(type, fn, { signal: lifetime.signal });
  const low = (navigator.deviceMemory || 8) <= 2 || window.__zerefSafeMode;
  const water = ripples(scene);
  const light = starlight(scene, actor, on, () => {
    if (universe) {
      placing = false;
      event = { kind: 'star' };
      toggle(false);
    }
  });
  const rocks = scene.querySelectorAll('.moon-rock');
  // A separate Call-only opt-in for the selected teacher. Only the
  // projected SIMULATED body packet can leave the device, not real senses.
  const geometryLabel = document.createElement('label'),
    geometryToggle = document.createElement('input'),
    geometryStatus = document.createElement('p');
  geometryToggle.type = 'checkbox';
  geometryToggle.id = 'virtual-teacher-geometry';
  geometryLabel.className = 'small';
  geometryStatus.className = 'small';
  geometryStatus.setAttribute('role', 'status');
  geometryLabel.append(
    geometryToggle,
    document.createTextNode(
      ' Let the selected cloud teacher help with questions about Zeref’s virtual position and movement during this Call.',
    ),
  );
  geometryStatus.textContent =
    'Off. Only simulated position/action/contact, never camera, audio, face, bio data or chat history. Provider usage may apply.';
  drawer.append(geometryLabel, geometryStatus);
  let geometryModule = null,
    geometryEpoch = 0;
  function stopGeometryTeacher() {
    geometryEpoch++;
    geometryToggle.checked = false;
    geometryModule?.disableVirtualTeacher();
  }
  on(geometryToggle, 'change', async () => {
    if (!geometryToggle.checked) {
      stopGeometryTeacher();
      geometryStatus.textContent = 'Virtual geometry sharing off.';
      return;
    }
    const epoch = ++geometryEpoch;
    try {
      const mod = await import('./zeref-brain/cloud-teacher-virtual.mjs?v=1');
      const t =
        await import('./onyxx-providers.mjs?v=talkfix1-teacher1-gateway1-byok5-persistent-auth2-cf1-publicctx1-private1-sensorcloud1-tutor4-clue1-intent1-pinwire1-activity1');
      if (lifetime.signal.aborted || epoch !== geometryEpoch || !geometryToggle.checked) return;
      geometryModule = mod;
      if (!mod.enableVirtualTeacher(t.configuredTurnTeacher(localStorage))) {
        stopGeometryTeacher();
        geometryStatus.textContent = 'Load a cloud teacher in Settings first.';
        return;
      }
      geometryStatus.textContent =
        'On for this Call. Fresh simulated geometry accompanies relevant world questions, never automatically from each heartbeat.';
    } catch {
      stopGeometryTeacher();
      geometryStatus.textContent = 'Virtual teacher unavailable. Zeref still has her local world.';
    }
  });
  on(window, 'zeref-cloud-teacher-changed', () => {
    if (geometryToggle.checked) {
      stopGeometryTeacher();
      geometryStatus.textContent = 'Teacher changed. Opt in again to share geometry.';
    }
  });
  on(document, 'visibilitychange', () => {
    if (document.hidden && geometryToggle.checked) {
      stopGeometryTeacher();
      geometryStatus.textContent = 'Virtual geometry paused while hidden.';
    }
  });

  let trails = null,
    trailFailed = false,
    gait = 0,
    facing = 1,
    lastFoot = null;
  let cam = null,
    renderer = null,
    flat = false,
    failed = false,
    visible = true,
    slowFrames = 0;
  let settle = 0,
    lean = 0,
    previousLift = 0,
    lastPoseAt = 0;
  let toyPoint = { x: 0.96, y: 0.56 };
  try {
    flat = localStorage.getItem('zeref-world-flat-v2') === '1';
  } catch {}
  // Both Safari tabs and installed Home Screen windows use the same budget.
  const mobile =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const style = $('world-actor');
  const preference = 'zeref-world-view-v8';
  let preferred = '';
  try {
    preferred = localStorage.getItem(preference) || '';
  } catch {}
  const allowed = () =>
    !flat && !low && !failed && !reduced() && !window.__zerefPeakBusy && !document.hidden && visible;
  let universe = null,
    enhanced = null,
    loading = null,
    disable3D = false,
    gpu = true,
    placing = false;
  const badge = $('island-name'),
    routes = $('routes'),
    links = $('destinations');
  let accelerated = null,
    manual = preferred === 'portrait' || preferred === 'rig';
  style.value = manual ? preferred : mobile ? 'portrait' : 'rig';
  const compact = () => style.value === 'portrait' || !!window.__zerefModelResident;
  let pressure = false;
  const privateVisit = !window.__zerefLocalModel?.active;
  const worldReady = recall().then((state) => {
    if (lifetime.signal.aborted || window.__zerefPrivateDeletionActive) return null;
    universe = state;
    toyPoint = state.memory.toy[state.memory.at];
    return state;
  });
  function hardware() {
    if (accelerated !== null) return accelerated;
    try {
      const gl = document
        .createElement('canvas')
        .getContext('webgl2', { failIfMajorPerformanceCaveat: true });
      const info = gl?.getExtension('WEBGL_debug_renderer_info');
      accelerated =
        !!gl &&
        !(info && /software|swiftshader|llvmpipe/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)));
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      accelerated = false;
    }
    return accelerated;
  }
  const canEnhance = () =>
    allowed() &&
    !disable3D &&
    (manual || hardware()) &&
    (!window.__zerefModelResident || mobile || manual) &&
    !window.__zerefLocalModel?.active;
  function shed() {
    trails?.trim();
    loading?.abort();
    loading = null;
    enhanced?.release();
    enhanced = null;
    badge.hidden = routes.hidden = true;
    toy.hidden = false;
    placing = false;
    delete scene.dataset.rig;
    delete scene.dataset.backend;
    renderer?.release();
    renderer = null;
    cam = null;
    scene.dataset.renderer = '2d';
    delete scene.dataset.pixels;
  }
  function options() {
    const enabled = allowed();
    const reason = window.__zerefSafeMode
      ? 'Safe mode'
      : low
        ? 'Low memory device'
        : pressure
          ? 'Memory pressure'
          : reduced()
            ? 'Reduced motion'
            : window.__zerefLocalModel?.active
              ? 'Guest model active'
              : '';
    const active = !!enhanced && !!scene.dataset.backend;
    const message = flat
      ? '2D selected on this device.'
      : reason
        ? 'Light view · ' + reason + '.'
        : window.__zerefPeakBusy
          ? 'Light view during inference. Your view resumes afterwards.'
          : disable3D
            ? 'Graphics unavailable. Try 3D again or stay in light view.'
            : active
              ? '3D · ' +
                scene.dataset.backend +
                (enhanced.portrait ? ' · Animated portrait' : ' · Full model') +
                (window.__zerefModelResident ? '. Full model available after unloading the brain.' : '')
              : loading || enhanced
                ? 'Opening the 3D world…'
                : 'Light view · Tap 3D world to try it here.';
    if ($('world-reason').textContent !== message) $('world-reason').textContent = message;
    $('valley-toggle').disabled = !!reason && flat;
    const switchLabel = flat ? 'Enter 3D' : 'Use 2D';
    if ($('valley-toggle').textContent !== switchLabel) $('valley-toggle').textContent = switchLabel;
    $('full-rig').hidden = active || flat;
    $('full-rig').disabled = !!reason || !!loading || !!enhanced || !!window.__zerefPeakBusy;
    const button = $('full-rig');
    const label = disable3D ? 'Retry 3D' : '3D world';
    if (button.textContent !== label) button.textContent = label;
    style.disabled = !!reason;
    $('valley-pan').disabled = $('valley-zoom').disabled = !enabled;
  }
  function selectView() {
    if (pressure || low || reduced() || window.__zerefLocalModel?.active) return;
    manual = true;
    flat = false;
    disable3D = false;
    try {
      localStorage.setItem(preference, style.value);
      localStorage.setItem('zeref-world-flat-v2', '0');
    } catch {}
    shed();
    loadView();
  }
  on($('full-rig'), 'click', () => {
    selectView();
    toggle(false);
  });
  on(style, 'change', selectView);
  function recover() {
    if (!gpu || enhanced?.portrait) disable3D = true;
    gpu = false;
    shed();
    if (!lifetime.signal.aborted) loadView();
  }
  async function loadView() {
    if (!allowed()) {
      shed();
      options();
      return;
    }
    if ((enhanced && (!canEnhance() || enhanced.portrait !== compact())) || (renderer && canEnhance()))
      shed();
    if (loading || enhanced || renderer) {
      options();
      return;
    }
    if (!canEnhance() && !trailFailed) {
      options();
      return;
    }
    const token = (loading = new AbortController());
    options();
    const live = () => !token.signal.aborted && !lifetime.signal.aborted && allowed();
    if (canEnhance()) {
      try {
        const [{ build }, state] = await Promise.all([import('./pocket/view.mjs?v=portrait8'), worldReady]);
        if (!live() || !state) return;
        if (canEnhance()) {
          const portrait = compact();
          const view = await build(scene, token.signal, recover, gpu && !portrait, manual, portrait);
          if (!live() || !canEnhance() || portrait !== compact()) {
            view.release();
            if (!live()) return;
            loading = null;
            return loadView();
          } else {
            universe = state;
            enhanced = view;
            toyPoint = state.memory.toy[state.memory.at];
            loading = null;
            return;
          }
        }
      } catch (err) {
        if (!live()) return;
        console.warn('Pocket graphics unavailable', err);
        disable3D = true;
      }
    }
    try {
      if (!trailFailed) {
        loading = null;
        options();
        return;
      }
      const { valley } = await import('./moon-valley.mjs?v=2');
      if (live()) {
        renderer = valley(scene);
        failed = !renderer;
      }
    } catch {
      if (live()) failed = true;
    }
    if (live()) {
      loading = null;
      options();
    }
  }
  on(window, 'memorypressure', () => {
    pressure = true;
    disable3D = true;
    shed();
    loadView();
  });
  on($('valley-toggle'), 'click', () => {
    if (flat) return selectView();
    flat = true;
    try {
      localStorage.setItem('zeref-world-flat-v2', '1');
    } catch {}
    loadView();
  });
  // Model unload may happen without a corresponding peak event.
  let resident = !!window.__zerefModelResident,
    stillMode = reduced();
  const observer = new MutationObserver(() => {
    if (resident === !!window.__zerefModelResident && stillMode === reduced()) return;
    resident = !!window.__zerefModelResident;
    stillMode = reduced();
    if (!lifetime.signal.aborted && !$('call-screen').hidden) loadView();
  });
  for (const node of [document.body, document.documentElement])
    observer.observe(node, { attributes: true, attributeFilter: ['class'] });
  on(lifetime.signal, 'abort', () => observer.disconnect());
  on(document, 'zeref-world-budget', loadView);
  on(matchMedia('(prefers-reduced-motion: reduce)'), 'change', loadView);
  function keyboard() {
    const v = window.visualViewport;
    const editing = document.activeElement === $('call-draft');
    const inset = editing && v ? Math.max(0, innerHeight - v.height - v.offsetTop) : 0;
    $('call-screen').style.setProperty('--keyboard', inset + 'px');
    $('call-screen').classList.toggle('composing', editing);
  }
  if (window.visualViewport) {
    on(visualViewport, 'resize', keyboard);
    on(visualViewport, 'scroll', keyboard);
  }
  if ($('call-draft'))
    for (const e of ['focus', 'blur']) on($('call-draft'), e, () => queueMicrotask(keyboard));
  keyboard();
  loadView();
  let weights = null;
  try {
    if (privateVisit) weights = JSON.parse(sessionStorage.getItem(storageKey));
  } catch {}
  let s = initial(weights),
    prev = s,
    frame = 0,
    last = 0,
    painted = 0,
    event = null,
    pointer = null,
    dragging = false;
  let packet = null,
    inputs = {},
    sense = {},
    updated = 0,
    stored = s.updates,
    saved = false;
  const status = $('body-status');
  const address = () => {
    event = { kind: 'home', x: 0.5, y: 0.76 };
  };
  const toggle = (open) => {
    drawer.hidden = !open;
    if (open) {
      options();
      if (universe) travelHUD();
    }
    $('moon-settings').setAttribute('aria-expanded', String(open));
  };
  const receipt = () =>
    !visible ||
    document.hidden ||
    $('call-screen').hidden ||
    Date.now() - updated > 1100 ||
    Date.now() < updated
      ? null
      : packet;
  const save = () => {
    if (
      !privateVisit ||
      window.__zerefLocalModel?.active ||
      stored === s.updates ||
      window.__zerefPrivateDeletionActive
    )
      return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(s.weights));
      stored = s.updates;
      saved = true;
    } catch {
      saved = false;
    }
  };
  function pause() {
    water.hide();
    light.clear();
    if (privateVisit && universe) consolidate(universe);
    shed();
    cancelAnimationFrame(frame);
    trails?.release();
    trails = null;
    lastFoot = null;
    frame = last = 0;
    packet = null;
    inputs = {};
    sense = {};
    event = null;
    pointer = null;
    dragging = false;
    teach.checked = false;
    save();
  }
  function close() {
    water.release();
    stopGeometryTeacher();
    geometryLabel.remove();
    geometryStatus.remove();
    pause();
    $('call-screen').style.removeProperty('--keyboard');
    $('call-screen').classList.remove('composing');
    toggle(false);
    lifetime.abort();
    scene.classList.remove('on-bridge');
    window.__zerefCallBody = null;
  }
  window.__zerefCallBody = { read: receipt, address, close };
  links.replaceChildren();
  for (const [i, place] of places.entries()) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = place.name;
    on(b, 'click', () => {
      if (universe && fly(universe, i)) {
        event = null;
        toggle(false);
        scene.focus({ preventScroll: true });
      }
    });
    links.append(b);
  }
  on($('river-guide'), 'click', () => {
    if (!universe || universe.flight || universe.bridge) return;
    event = { kind: 'river' };
    toggle(false);
    scene.focus({ preventScroll: true });
  });
  const walkBridge = $('moon-cross');
  function travelByFoot() {
    if (!universe || universe.flight) return;
    if (universe.bridge) reverse(universe);
    else if (!cross(universe)) return;
    event = null;
    placing = false;
    toggle(false);
    scene.focus({ preventScroll: true });
  }
  on(walkBridge, 'click', travelByFoot);
  on(badge, 'click', () => {
    toggle(true);
    drawer.scrollTop = 0;
    links.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  });
  on($('drop-star'), 'click', () => {
    placing = true;
    toggle(false);
    scene.focus({ preventScroll: true });
  });
  on($('follow'), 'click', () => {
    $('valley-pan').value = '0';
    $('valley-zoom').value = '1';
    toggle(false);
  });
  function travelHUD() {
    badge.hidden = routes.hidden = false;
    scene.dataset.region = String(universe.memory.at);
    if (!!universe.flight !== scene.classList.contains('in-flight'))
      scene.classList.toggle('in-flight', !!universe.flight);
    const w = universe,
      m = w.memory;
    const b = w.bridge;
    scene.classList.toggle('on-bridge', !!b?.active);
    const name = b
      ? (b.returning ? 'Back to ' : 'To ') + places[b.returning ? m.at : b.to].name
      : w.flight
        ? 'Flying to ' + places[w.flight.to].name
        : placing
          ? 'Tap the ground'
          : places[m.at].name;
    if (badge.textContent !== name) badge.textContent = name;
    if (drawer.hidden) return;
    options();
    light.journal(w);
    $('river-guide').disabled = !!w.flight || !!w.bridge || w.request !== null;
    walkBridge.disabled = !!w.flight || w.request !== null;
    const title = b
      ? b.active
        ? b.returning
          ? 'Continue crossing'
          : 'Turn back'
        : 'Cancel crossing'
      : 'Walk the moonbridge to ' + places[nextShore(m)].name;
    if (walkBridge.textContent !== title) walkBridge.textContent = title;
    $('drop-star').disabled = $('valley-rest').disabled = !!b?.active;
    for (const [i, b] of [...links.children].entries()) {
      b.disabled = !!w.bridge || i === m.at || !!w.flight || !unlocked(m, i);
      const text = unlocked(m, i) ? ((m.visited >> i) & 1 ? '✓ ' : '') + places[i].name : 'Hidden path';
      if (b.textContent !== text) b.textContent = text;
    }
    $('trail').textContent = [
      w.failed ? 'Visit save failed' : w.saved ? 'Private visit #' + w.saved : 'On this device',
      scene.dataset.backend || 'Light view',
      unlocked(m, 4) ? 'Sunseed path open' : 'Touch a crystal in Amethyst Grotto to open the hidden path',
    ].join(' · ');
  }
  on($('moon-settings'), 'click', () => toggle(drawer.hidden));
  on($('body-gestures'), 'click', (e) => {
    const action = e.target.dataset.gesture;
    if (!gestures.includes(action)) return;
    event = { kind: 'gesture', action };
    toggle(false);
  });
  on($('valley-rest'), 'click', () => {
    event = { kind: 'bed', x: 0.25, y: 0.74 };
    toggle(false);
  });
  on($('body-home'), 'click', () => {
    address();
    toggle(false);
  });
  for (const [id, value] of [
    ['up', 1],
    ['down', -1],
  ])
    on($('body-' + id), 'click', () => {
      event = { kind: 'rate', value };
    });
  on(teach, 'change', () => {
    if (!teach.checked) {
      window.__zerefStopCallMedia?.('all');
      document.dispatchEvent(new Event('zeref-body-revoke'));
      sense = {};
      s.privateAction = true;
    }
  });
  on(scene, 'wheel', (e) => {
    if (!enhanced || e.ctrlKey) return;
    e.preventDefault();
    const z = $('valley-zoom');
    z.value = String(+z.value - Math.sign(e.deltaY) * 0.04);
  });
  on(scene, 'keydown', (e) => {
    if (e.key.toLowerCase() === 'b' && !e.altKey && !e.ctrlKey && !e.metaKey && !e.repeat) {
      e.preventDefault();
      travelByFoot();
      return;
    }
    const move = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (move) {
      e.preventDefault();
      event = { kind: 'tap', x: clamp(s.x + move[0] * 0.28), y: clamp(s.y + move[1] * 0.28) };
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      address();
    }
  });
  on(document, 'keydown', (e) => {
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) toggle(false);
  });
  const point = (e) => {
    const rect = scene.getBoundingClientRect(),
      x = (e.clientX - rect.left) / rect.width,
      y = (e.clientY - rect.top) / rect.height;
    const [ax, ay] = cam ? cam.project(s) : project(s);
    const gaze =
      (Math.round(
        (Math.atan2((x - ax) * rect.width, (ay - y) * rect.height - actor.offsetHeight * 0.55) * 8) / Math.PI,
      ) +
        16) %
      16;
    const target = cam?.pick(x, y);
    if (target && !dragging) {
      const close = (q) => Math.hypot(q.x - target.x, q.y - target.y) < 0.092;
      if (close(spring)) return { kind: 'tap', x: spring.x, y: spring.y, gaze };
      const rock = stones.find(close);
      if (rock) return { kind: 'tap', ...rock, gaze };
    }
    if (target && !dragging && Math.hypot(target.x - 0.25, target.y - 0.74) < 0.095)
      return { kind: 'bed', x: 0.25, y: 0.74 };
    return {
      kind: dragging ? 'toy' : 'tap',
      x: target?.x ?? clamp((x - 0.21) / 0.58),
      y: target?.y ?? clamp((y - 0.48) / 0.235),
      gaze,
    };
  };
  on(scene, 'pointerdown', (e) => {
    if (!drawer.hidden) {
      toggle(false);
      return;
    }
    if (pointer !== null) return;
    const box = scene.getBoundingClientRect(),
      u = (e.clientX - box.left) / box.width,
      v = (e.clientY - box.top) / box.height;
    if (universe?.bridge?.active) {
      if (actor.contains(e.target) || cam?.hit?.(u, v)) address();
      else event = { kind: 'tap', x: cam?.pick(u, v)?.x ?? u, y: 0.5 };
      return;
    }
    if (
      !placing &&
      universe &&
      !universe.bridge &&
      !universe.flight &&
      e.target !== toy &&
      !actor.contains(e.target) &&
      cam?.onBridge?.(u, v)
    ) {
      travelByFoot();
      return;
    }
    pointer = e.pointerId;
    scene.setPointerCapture(pointer);
    dragging = e.target === toy;
    const r = scene.getBoundingClientRect();
    if (
      !placing &&
      !dragging &&
      (actor.contains(e.target) || cam?.hit?.((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height))
    )
      address();
    else {
      if (placing) dragging = true;
      event = point(e);
      placing = false;
      if (dragging) toyPoint = event;
    }
  });
  on(scene, 'pointermove', (e) => {
    if (
      pointer !== e.pointerId ||
      (!dragging && Math.abs(e.movementX) + Math.abs(e.movementY) < 1 && e.pointerType === 'mouse')
    )
      return;
    dragging = true;
    event = point(e);
    toyPoint = event;
    place(toy, event, cam);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
    on(scene, name, () => {
      pointer = null;
      dragging = false;
    });
  scene.setAttribute(
    'aria-label',
    'Virtual valley. Tap to look, drag the star, use arrow keys to move or Enter to return.',
  );
  function tick() {
    const now = Date.now();
    if (!s.tick || s.tick % 10 === 0 || s.remaining === 0 || event || inputs.n === undefined)
      inputs =
        privateVisit && !window.__zerefLocalModel?.active
          ? (window.__onyxxPhysicsRuntime?.bodyInputs?.(now) ?? {})
          : {};
    sense = measured(
      { sight: window.__zerefFreshCallSight?.(), sound: window.__zerefCall?.freshAudioSummary?.() },
      window.__zerefFreshMotion?.(),
      now,
    );
    prev = s;
    const input = { ...inputs, event, phase: phase(), senses: sense, teach: teach.checked };
    if (window.__zerefPrivateDeletionActive) {
      universe = null;
    }
    if (universe) {
      s = step(universe, s, input);
      packet = describe(universe, s);
      toyPoint = universe.memory.toy[universe.memory.at];
      travelHUD();
      if (
        privateVisit &&
        universe.dirty &&
        !window.__zerefPeakBusy &&
        (!dragging || s.tick % 15 === 0) &&
        (!universe.failed || s.tick % 100 === 0)
      )
        consolidate(universe);
    } else {
      s = advance(s, input);
      const o = outcome(s);
      packet = { outcome: o, bias: bodyBias(o), grounding: grounding(o) };
    }
    event = null;
    const o = packet.outcome;
    updated = now;
    if (s.updates - stored >= 6 && s.updates !== prev.updates) save();
    const label = universe?.bridge?.active
      ? s.action + ' · moonbridge ' + Math.round(100 * s.x) + '%'
      : (universe?.flight ? 'flying' : s.action) +
        (universe?.river?.contact
          ? ' · splash'
          : s.goal?.kind === 'shoal'
            ? ' · river fish'
            : ' · virtual world');
    const note =
      universe && universe.clock - universe.burst < 30
        ? '✦ ' + packet.outcome.world.stars + '/5 stars · ' + packet.outcome.world.evolution
        : label;
    if (status.textContent !== note) status.textContent = note;
    if (!drawer.hidden && (s.tick % 5 === 1 || s.feedback)) {
      $('body-receipt').textContent = [
        'SIMULATED · ' + o.action + ' · floor ' + o.x + ', ' + o.y + ' · contact ' + (o.contact || 'none'),
        'Energy ' + Math.round(o.energy * 100) + '% · visited ' + o.coverage + '/30 · novelty ' + o.novelty,
        'DERIVED · HER54 ' +
          (inputs.n?.filter(Number.isFinite).length ?? 0) +
          '/54 · condition ' +
          (inputs.mask?.filter(Boolean).length ?? 0) +
          '/62 present',
        'Archive respark · ' + (inputs.mask?.slice(42, 54).some(Boolean) ? 'RECORDED-derived' : 'absent'),
        'MEASURED · ' +
          (['mic', 'light', 'flow', 'acceleration'].filter((k) => Number.isFinite(sense[k])).join(', ') ||
            'none'),
        'Local preference updates ' +
          s.updates +
          ' · ' +
          (saved ? 'tab checkpoint' : 'in memory') +
          ' · ' +
          s.history.join(' → '),
        'Reward ' +
          o.reward +
          ' · bias ' +
          packet.bias.toFixed(4) +
          ' · HER54 fold ' +
          (window.__zerefMicroContinuityReceipt?.head?.slice(0, 12) ?? 'pending'),
        'Action scores (– unavailable)\n' +
          Object.entries(s.scores)
            .map(([k, v]) => k + ' ' + (v?.toFixed(2) ?? '–'))
            .join('  '),
      ].join('\n');
    }
  }
  function render(alpha, still, time) {
    const changed = s.contact === 'landing' || s.contact === 'bridge';
    const lerp = (k) => (changed ? s[k] : prev[k] + (s[k] - prev[k]) * alpha);
    const y = lerp('y'),
      pos = { x: lerp('x'), y };
    if (!universe) {
      light.clear();
      water.hide();
    }
    if (!allowed()) {
      if (renderer || enhanced) shed();
    } else if (enhanced) {
      try {
        cam = enhanced.draw(
          time,
          { ...pos, z: lerp('z') },
          s,
          universe,
          +$('valley-pan').value,
          +$('valley-zoom').value,
          alpha,
          toyPoint,
        );
        if (cam) {
          if (trails) {
            trails.release();
            scene.dataset.pixels = String(enhanced.pixels());
            trails = null;
          }
          if (enhanced.portrait) {
            const [x, y] = cam.actorPoint(0);
            const height = (y - cam.actorPoint(1.68)[1]) * scene.clientHeight;
            actor.style.left = x * 100 + '%';
            actor.style.top = y * 100 + '%';
            actor.style.zIndex = '64';
            actor.style.transform =
              'translate(-50%,-95%) scale(' +
              Math.min(
                height / Math.max(1, actor.offsetHeight),
                (scene.clientWidth * 0.66) / Math.max(1, actor.offsetWidth),
              ) +
              ')';
            animatePortrait(pos, alpha, still, time, true);
          }
          light.draw(universe, cam, pos, s, alpha, still, 1, placing);
          water.draw(universe, cam, alpha, still, slowFrames > 6);
          const [u, v, d] = cam.project(toyPoint);
          toy.style.top = (d > 0 ? Math.max(0.2, Math.min(0.77, v)) : 0.68) * 100 + '%';
          toy.style.left = Math.max(7, Math.min(93, u * 100)) + '%';
          const [ax, ay] = cam.project(pos);
          const overBody =
            Math.abs(u - ax) * scene.clientWidth < 0.21 * scene.clientHeight &&
            v < ay + 0.025 &&
            v > ay - 0.37;
          toy.style.zIndex = '110';
          if (overBody && !dragging) toy.style.left = u >= ax ? '87%' : '13%';
          toy.hidden = !!universe.flight;
        }
        return;
      } catch (error) {
        console.warn('Pocket renderer failed', error);
        recover();
        return;
      }
    } else if (renderer) {
      try {
        cam = renderer.draw(time, pos, +$('valley-pan').value, +$('valley-zoom').value);
      } catch {
        failed = true;
        options();
      }
    }
    if (!renderer && !trailFailed && !window.__zerefSafeMode) {
      try {
        trails ??= field(scene);
        const extra = allowed();
        cam = trails.draw(
          time,
          pos,
          s,
          universe,
          extra ? +$('valley-pan').value : 0,
          extra ? +$('valley-zoom').value : 1,
          still,
          extra,
          alpha,
        );
        scene.dataset.renderer = extra ? 'perspective' : '2d';
      } catch (err) {
        console.warn('Light trails unavailable', err);
        trails?.release();
        trails = null;
        trailFailed = true;
        cam = null;
        loadView();
      }
    }
    rocks.forEach((node, i) => {
      place(node, stones[i], cam);
      node.dataset.lit =
        universe && universe.memory.blooms & (1 << (2 * universe.memory.at + i)) ? 'yes' : 'no';
    });
    place(toy, toyPoint, cam);
    if (trails && cam) {
      const [u, v] = cam.project(toyPoint),
        [x, y] = cam.project(pos);
      const close =
        Math.abs(u - x) * scene.clientWidth < actor.offsetWidth * 0.46 && v > y - 0.21 && v < y + 0.04;
      if (!dragging && close) toy.style.left = u >= x ? '88%' : '12%';
      const captionTop =
        scene.parentElement.querySelector('.moon-captions')?.offsetTop || scene.clientHeight * 0.8;
      toy.style.top =
        Math.min(0.71, Math.max(0.25, v), Math.max(0.22, (captionTop - 26) / scene.clientHeight)) * 100 + '%';
    }
    const depth = cam
      ? Math.min(
          1.12,
          Math.max(0.58, (7.4 / cam.project(pos)[2]) * (allowed() ? +$('valley-zoom').value : 1)),
        )
      : 0.68 + 0.36 * y;
    light.draw(universe, cam, pos, s, alpha, still, depth, placing);
    water.draw(universe, cam, alpha, still, low || window.__zerefPeakBusy || slowFrames > 6);
    place(actor, pos, cam);
    actor.style.transform = 'translate(-50%,-100%) scale(' + depth + ')';
    if (universe?.flight && !still)
      actor.style.transform += ' translateY(' + -39 * Math.sin((Math.PI * universe.flight.step) / 26) + '%)';
    animatePortrait(pos, alpha, still, time, false);
  }
  function animatePortrait(pos, alpha, still, time, projected) {
    const changed = s.contact === 'landing' || s.contact === 'bridge';
    const sprite = actor.querySelector('.za-shell');
    if (!sprite) return;
    if (lastFoot && !universe?.flight && !changed && !s.z) {
      const dx = pos.x - lastFoot.x,
        dy = pos.y - lastFoot.y;
      gait = stride(gait, Math.hypot(dx, dy) * (universe?.bridge?.active ? universe.bridge.length / 8 : 1));
      if (Math.abs(dx) > 0.00035) facing = dx < 0 ? 2 : 1;
    }
    lastFoot = pos;
    const flying = universe?.flight;
    const [row, col] = still
      ? [0, 0]
      : flying
        ? [4, 1 + Math.round(1 + Math.sin(time * 0.014))]
        : pose(s, gait, facing);
    actor.dataset.frame = row + '-' + col;
    actor.style.setProperty('--row', row * 10 + '%');
    actor.style.setProperty('--col', (col * 100) / 7 + '%');
    const stepBeat = row === 1 || row === 2 ? Math.sin(2 * Math.PI * gait) : 0;
    // Continuous inertia over atlas poses. Impulses come from actual contact and landing.
    const lift = changed ? s.z : prev.z + (s.z - prev.z) * alpha,
      dt = Math.min(0.12, (time - lastPoseAt) * 0.001);
    lastPoseAt = time;
    if (!still && previousLift > 0 && !lift) settle = 1;
    previousLift = lift;
    settle = still ? 0 : settle * Math.exp(-dt * 8);
    const flow = universe?.river;
    const kick = flow?.wet ? flow.pressure : 0;
    const watch = s.goal?.kind === 'shoal';
    const speed = Math.hypot(s.vx, s.vy);
    lean +=
      ((watch ? Math.sin(s.tick * 0.29) * 4 : 0) + s.vx * 5 + kick * 4 * (facing === 1 ? 1 : -1) - lean) *
      (1 - Math.exp(-dt * 9));
    const breath =
      0.016 * Math.sin(time * 0.0028) +
      0.024 * Math.abs(stepBeat) -
      0.1 * settle -
      0.047 * kick +
      0.022 * lift;
    const bound = (1.5 + 2.9 * speed) * Math.abs(stepBeat);

    actor.style.setProperty('--weight', String(1 - 0.77 * lift));
    sprite.style.transform = still
      ? 'none'
      : 'translateY(' +
        ((projected ? 0 : -33 * lift) - bound) +
        '%) rotate(' +
        (lean + 3.2 * stepBeat) +
        'deg) scale(' +
        (1 + 0.075 * settle + 0.031 * kick) +
        ',' +
        (1 + breath) +
        ')';
    if (s.elapsed === 1) sprite.title = 'SIMULATED · ' + s.action;
  }
  function animate(time) {
    if (document.hidden || $('call-screen').hidden || window.__zerefPrivateDeletionActive) {
      pause();
      return;
    }
    const still = reduced();
    if (!last) {
      tick();
      last = time;
    }
    // Absorb rAF jitter without replaying time spent hidden or compiling shaders.
    if (time - last > 300) last = time - 100;
    while (time - last >= 100) {
      tick();
      last += 100;
    }
    if (painted && time - painted > 100 && time - painted < 500) slowFrames = Math.min(12, slowFrames + 1);
    if (time - painted >= (still ? 200 : low || window.__zerefPeakBusy || slowFrames > 6 ? 64 : 32)) {
      render(still ? 1 : clamp((time - last) / 100), still, time);
      painted = time;
    }
    frame = requestAnimationFrame(animate);
  }
  function resume() {
    if (!frame && !document.hidden && visible) {
      loadView();
      frame = requestAnimationFrame(animate);
    }
  }
  if (typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver(([entry]) => {
      if (lifetime.signal.aborted) return;
      visible = entry.isIntersecting;
      visible ? resume() : pause();
    });
    io.observe(scene);
    on(lifetime.signal, 'abort', () => io.disconnect());
  }
  on(document, 'visibilitychange', () => (document.hidden ? pause() : resume()));
  on(window, 'pagehide', pause);
  on(window, 'pageshow', resume);
  resume();
  if (!window.__zerefSafeMode && !window.__onyxxPhysicsRuntime)
    await import('./her54-runtime-host.mjs?v=units3-micro1-bio1-body1-sense1-private1-sourceage1-sensorcloud1-bodybio1');
}
