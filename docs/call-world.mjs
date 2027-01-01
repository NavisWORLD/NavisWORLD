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
} from './zeref-brain/body.mjs?v=valley2';
import { spritePose } from './zeref-avatar.mjs?v=3';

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
export function pose(s) {
  const [duration, , speed] = actions[s.action];
  const f = s.elapsed / duration;
  if (speed && Math.hypot(s.vx, s.vy) > 0.035)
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
    <div class="moon-scene" id="moon-scene" tabindex="0" role="group" aria-label="Zeref’s virtual clearing. Tap to look, drag the star, or press Enter to call her back.">
      <i class="moon-rock" aria-hidden="true"></i><i class="moon-rock" aria-hidden="true"></i>
      <div id="moon-actor"><slot name="avatar"></slot></div>
      <i id="moon-toy" aria-hidden="true">✦</i>
    </div>
    <header class="moon-head">
      <h2>Zeref</h2><span id="body-status">Moonlit clearing</span>
    </header>
    <div class="moon-captions">
    <slot name="call-speaker"></slot>
    <slot name="call-user-line"></slot>
    <slot name="call-line"></slot>
    <slot name="call-teacher"></slot>
    <slot name="call-state"></slot>
    <slot name="call-wave"></slot>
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
      <div class="view-controls"><button type="button" data-permissions-open aria-haspopup="dialog">Permissions</button><button type="button" data-zeref-voice-preview aria-live="polite">Preview CST voice (nonverbal)</button></div>
      <div class="view-controls">
        <button type="button" id="valley-toggle">Switch to 2D</button>
        <button type="button" id="valley-rest">Visit moon bed</button>
        <label>Orbit <input id="valley-pan" type="range" value="0" min="-1" max="1" step=".05"></label>
        <label>Zoom <input id="valley-zoom" type="range" value="1" min=".76" max="1.12" step=".02"></label>
      </div>
      <p>Tap to look. Drag the star to play. Tap Zeref to call her back. Mic uses browser dictation, which may use your device provider. Use Mic or type below. An explicit message wakes Zeref if needed; the device budget still applies.</p>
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
  style.href = 'call-world.css?v=valley2';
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
  const rocks = scene.querySelectorAll('.moon-rock');
  // A separate Call-only opt-in for the selected teacher. Only the
  // projected SIMULATED body packet can leave the device, not real senses.
  const geometryLabel=document.createElement('label'),geometryToggle=document.createElement('input'),geometryStatus=document.createElement('p');
  geometryToggle.type='checkbox';geometryToggle.id='virtual-teacher-geometry';geometryLabel.className='small';geometryStatus.className='small';geometryStatus.setAttribute('role','status');
  geometryLabel.append(geometryToggle,document.createTextNode(' Let the selected cloud teacher help with questions about Zeref’s virtual position and movement during this Call.'));
  geometryStatus.textContent='Off. Only simulated position/action/contact, never camera, audio, face, bio data or chat history. Provider usage may apply.';
  drawer.append(geometryLabel,geometryStatus);
  let geometryModule=null,geometryEpoch=0;
  function stopGeometryTeacher(){geometryEpoch++;geometryToggle.checked=false;geometryModule?.disableVirtualTeacher();}
  on(geometryToggle,'change',async()=>{
    if(!geometryToggle.checked){stopGeometryTeacher();geometryStatus.textContent='Virtual geometry sharing off.';return;}
    const epoch=++geometryEpoch;
    try{
      const mod=await import('./zeref-brain/cloud-teacher-virtual.mjs?v=1');
      const t=await import('./onyxx-providers.mjs?v=talkfix1-teacher1-gateway1-byok5-persistent-auth2-cf1-publicctx1-private1-sensorcloud1-tutor3');
      if(lifetime.signal.aborted||epoch!==geometryEpoch||!geometryToggle.checked)return;
      geometryModule=mod;
      if(!mod.enableVirtualTeacher(t.configuredTurnTeacher(localStorage))){stopGeometryTeacher();geometryStatus.textContent='Load a cloud teacher in Settings first.';return;}
      geometryStatus.textContent='On for this Call. Fresh simulated geometry accompanies relevant world questions, never automatically from each heartbeat.';
    }catch{stopGeometryTeacher();geometryStatus.textContent='Virtual teacher unavailable. Zeref still has her local world.';}
  });
  on(window,'zeref-cloud-teacher-changed',()=>{if(geometryToggle.checked){stopGeometryTeacher();geometryStatus.textContent='Teacher changed. Opt in again to share geometry.';}});
  on(document,'visibilitychange',()=>{if(document.hidden&&geometryToggle.checked){stopGeometryTeacher();geometryStatus.textContent='Virtual geometry paused while hidden.';}});

  let cam = null,
    renderer = null,
    flat = false,
    failed = false,
    visible = true,
    slowFrames = 0;
  let toyPoint = { x: 0.96, y: 0.56 };
  try {
    flat = localStorage.getItem('zeref-world-flat-v2') === '1';
  } catch {}
  const allowed = () =>
    !flat && !low && !failed && !reduced() && !window.__zerefPeakBusy && !document.hidden && visible;
  function shed() {
    renderer?.release();
    cam = null;
    scene.dataset.renderer = '2d';
    delete scene.dataset.pixels;
  }
  function options() {
    const enabled = allowed();
    $('valley-toggle').disabled = !!(low || failed || reduced());
    $('valley-toggle').textContent = enabled
      ? 'Switch to 2D'
      : flat && !low && !reduced()
        ? 'Enter 3D'
        : '2D · adaptive';
    $('valley-pan').disabled = $('valley-zoom').disabled = !enabled;
    if (!enabled) shed();
  }
  async function loadView() {
    options();
    if (allowed() && !renderer) {
      try {
        const { valley } = await import('./moon-valley.mjs?v=2');
        if (!lifetime.signal.aborted && !renderer && allowed()) {
          renderer = valley(scene);
          failed = !renderer;
        }
      } catch {
        failed = true;
      }
      if (!lifetime.signal.aborted) options();
    }
  }
  on($('valley-toggle'), 'click', () => {
    flat = !flat;
    try {
      localStorage.setItem('zeref-world-flat-v2', flat ? '1' : '0');
    } catch {}
    loadView();
  });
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
    weights = JSON.parse(sessionStorage.getItem(storageKey));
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
    if (open) options();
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
    if (stored === s.updates || window.__zerefPrivateDeletionActive) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(s.weights));
      stored = s.updates;
      saved = true;
    } catch {
      saved = false;
    }
  };
  function pause() {
    shed();
    cancelAnimationFrame(frame);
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
    stopGeometryTeacher();geometryLabel.remove();geometryStatus.remove();
    pause();
    $('call-screen').style.removeProperty('--keyboard');
    $('call-screen').classList.remove('composing');
    toggle(false);
    lifetime.abort();
    window.__zerefCallBody = null;
  }
  window.__zerefCallBody = { read: receipt, address, close };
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
  on(scene, 'keydown', (e) => {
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
    pointer = e.pointerId;
    scene.setPointerCapture(pointer);
    dragging = e.target === toy;
    if (actor.contains(e.target)) address();
    else event = point(e);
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
      inputs = window.__onyxxPhysicsRuntime?.bodyInputs?.(now) ?? {};
    sense = measured(
      { sight: window.__zerefFreshCallSight?.(), sound: window.__zerefCall?.freshAudioSummary?.() },
      window.__zerefFreshMotion?.(),
      now,
    );
    prev = s;
    s = advance(s, { ...inputs, event, phase: phase(), senses: sense, teach: teach.checked });
    event = null;
    const o = outcome(s);
    packet = { outcome: o, bias: bodyBias(o), grounding: grounding(o) };
    updated = now;
    if (s.updates - stored >= 6 && s.updates !== prev.updates) save();
    const label = s.action + ' · virtual world';
    if (status.textContent !== label) status.textContent = label;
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
    const lerp = (k) => prev[k] + (s[k] - prev[k]) * alpha;
    const y = lerp('y'),
      pos = { x: lerp('x'), y };
    if (!allowed()) {
      if (cam) shed();
    } else if (renderer) {
      try {
        cam = renderer.draw(time, pos, +$('valley-pan').value, +$('valley-zoom').value);
      } catch {
        failed = true;
        options();
      }
    }
    rocks.forEach((node, i) => place(node, stones[i], cam));
    place(toy, toyPoint, cam);
    const depth = cam
      ? Math.min(1.12, Math.max(0.58, (7.4 / cam.project(pos)[2]) * +$('valley-zoom').value))
      : 0.68 + 0.36 * y;
    place(actor, pos, cam);
    actor.style.transform = 'translate(-50%,-100%) scale(' + depth + ')';
    const sprite = actor.querySelector('.za-shell');
    if (!sprite) return;
    const [row, col] = still ? [0, 0] : pose(s);
    actor.style.setProperty('--row', row * 10 + '%');
    actor.style.setProperty('--col', (col * 100) / 7 + '%');
    const breath = s.action === 'breathe' ? 0.035 * Math.sin((Math.PI * s.elapsed) / actions.breathe[0]) : 0;
    sprite.style.transform = still
      ? 'none'
      : 'translateY(' + -32 * lerp('z') + '%) scaleY(' + (1 + breath) + ')';
    if (s.elapsed === 1) sprite.title = 'SIMULATED · ' + s.action;
  }
  function animate(time) {
    if (document.hidden || $('call-screen').hidden) return;
    const still = reduced();
    if (!last || time - last >= 100) {
      tick();
      last = time;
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
