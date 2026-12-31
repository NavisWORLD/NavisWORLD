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
} from './zeref-brain/body.mjs';
import { spritePose } from './zeref-avatar.mjs?v=3';

const $ = (id) => document.getElementById(id);
const storageKey = 'cst-call-motion-v1';
const clamp = (x) => Math.max(0, Math.min(1, x));
const project = (p) => [0.21 + 0.58 * p.x, 0.48 + 0.235 * p.y];
const reduced = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ||
  document.documentElement.classList.contains('reduced-motion');
function place(node, p) {
  const [x, y] = project(p);
  node.style.left = x * 100 + '%';
  node.style.top = y * 100 + '%';
  node.style.zIndex = String(1 + Math.round(p.y * 100));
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
  style.href = 'call-world.css?v=1-callturn1';
  document.head.append(style);
  for (const slot of template.content.querySelectorAll('slot')) {
    const node=slot.name==='avatar'?(img.closest('.za-shell')??img):$(slot.name);
    if(node)slot.replaceWith(node);else slot.remove();
  }
  root.replaceChildren(template.content);
  for (const action of gestures) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.gesture = action;
    button.textContent = action[0].toUpperCase() + action.slice(1);
    $('body-gestures').append(button);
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
    $('moon-settings').setAttribute('aria-expanded', String(open));
  };
  const receipt = () =>
    document.hidden || $('call-screen').hidden || Date.now() - updated > 1100 || Date.now() < updated
      ? null
      : packet;
  const save = () => {
    if (stored === s.updates) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(s.weights));
      stored = s.updates;
      saved = true;
    } catch {
      saved = false;
    }
  };
  function pause() {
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
    pause();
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
    if (e.key === 'Enter') {
      e.preventDefault();
      address();
    }
  });
  on(document, 'keydown', (e) => {
    if (e.key === 'Escape') toggle(false);
  });
  const point = (e) => {
    const rect = scene.getBoundingClientRect(),
      x = (e.clientX - rect.left) / rect.width,
      y = (e.clientY - rect.top) / rect.height;
    const [ax, ay] = project(s);
    const gaze =
      (Math.round(
        (Math.atan2((x - ax) * rect.width, (ay - y) * rect.height - actor.offsetHeight * 0.55) * 8) / Math.PI,
      ) +
        16) %
      16;
    return {
      kind: dragging ? 'toy' : 'tap',
      x: clamp((x - 0.21) / 0.58),
      y: clamp((y - 0.48) / 0.235),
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
    place(toy, event);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
    on(scene, name, () => {
      pointer = null;
      dragging = false;
    });
  scene.querySelectorAll('.moon-rock').forEach((node, i) => place(node, stones[i]));
  place(toy, { x: 0.96, y: 0.56 });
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
  function render(alpha, still) {
    const lerp = (k) => prev[k] + (s[k] - prev[k]) * alpha;
    const y = lerp('y'),
      depth = 0.68 + 0.36 * y;
    place(actor, { x: lerp('x'), y });
    actor.style.transform = 'translate(-50%,-100%) scale(' + depth + ')';
    const sprite = actor.querySelector('.za-shell');
    if (!sprite) return;
    const [row, col] = pose(s);
    actor.style.setProperty('--row', row * 10 + '%');
    actor.style.setProperty('--col', (col * 100) / 7 + '%');
    const breath = s.action === 'breathe' ? 0.035 * Math.sin((Math.PI * s.elapsed) / actions.breathe[0]) : 0;
    sprite.style.transform = still
      ? 'none'
      : 'translateY(' + -32 * lerp('z') + '%) scaleY(' + (1 + breath) + ')';
    sprite.title = 'SIMULATED · ' + s.action;
  }
  function animate(time) {
    if (document.hidden || $('call-screen').hidden) return;
    const still = reduced();
    if (!last || time - last >= 100) {
      tick();
      last = time;
    }
    if (time - painted >= (still ? 200 : low || window.__zerefPeakBusy ? 64 : 32)) {
      render(still ? 1 : clamp((time - last) / 100), still);
      painted = time;
    }
    frame = requestAnimationFrame(animate);
  }
  function resume() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(animate);
  }
  on(document, 'visibilitychange', () => (document.hidden ? pause() : resume()));
  on(window, 'pagehide', pause);
  on(window, 'pageshow', resume);
  resume();
  if (!window.__zerefSafeMode && !window.__onyxxPhysicsRuntime)
    await import('./her54-runtime-host.mjs?v=units3-micro1-bio1-body1-sense1-private1-sourceage1-sensorcloud1');
}
