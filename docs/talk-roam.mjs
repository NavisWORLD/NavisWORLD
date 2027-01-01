// A read-only projection of the local body policy onto safe Talk ledges.
// Only the message gutter is in bounds. Never traverse the page over text.
import { choose, initial } from './zeref-brain/body.mjs?v=pocket3';

const $ = (id) => document.getElementById(id);
const log = $('log'),
  calm = $('motion-toggle'),
  reduce = matchMedia('(prefers-reduced-motion: reduce)');
const stillKey = 'zeref-header-only-v2';
const button = document.createElement('button');
button.id = 'header-only';
button.type = 'button';
button.className = calm.className;
calm.after(button);
let still = false,
  active,
  delay,
  timer,
  decisions = 0,
  history = [],
  pending = false;
try {
  still = localStorage.getItem(stillKey) === '1';
} catch {}
function paint() {
  button.textContent = still ? 'Talk avatar stays in header' : 'Talk avatar can explore';
  button.setAttribute('aria-pressed', String(still));
}
paint();
button.addEventListener('click', () => {
  still = !still;
  paint();
  stop();
  try {
    localStorage.setItem(stillKey, still ? '1' : '0');
  } catch {}
});
const allowed = () =>
  !still &&
  !reduce.matches &&
  !document.documentElement.classList.contains('reduced-motion') &&
  !document.hidden &&
  !window.__zerefPeakBusy &&
  !window.__zerefSafeMode &&
  !window.__zerefLocalModel?.active &&
  $('call-screen').hidden &&
  !document.querySelector('dialog[open]') &&
  log.clientHeight > 0;
function home() {
  clearTimeout(timer);
  if (!active) return;
  if (active.badge) active.badge.style.opacity = '';
  active.node.remove();
  active.header.style.opacity = '';
  active.bubble.style.position = active.position;
  active.ro?.disconnect();
  active = null;
}
function stop() {
  pending = false;
  clearTimeout(delay);
  home();
}
function landing(bubble) {
  const r = bubble.getBoundingClientRect(),
    l = log.getBoundingClientRect(),
    v = visualViewport;
  const left = bubble.classList.contains('me');
  const room = left
    ? r.left - Math.max(l.left, v.offsetLeft)
    : Math.min(l.right, v.width + v.offsetLeft) - r.right;
  const top = Math.max(l.top, v.offsetTop, r.top) + 3;
  const bottom = Math.min(l.bottom, v.offsetTop + v.height, r.bottom) - 3;
  const size = Math.floor(Math.min(44, room - 6, ((bottom - top - 6) * 128) / 139));
  if (size < 21) return null;
  const x = left ? r.left - size - 3 : r.right + 3;
  // Reject overlapping controls, sticky composer, open sheets and any foreign content.
  for (const dx of [0, size / 2, size])
    for (const dy of [0, size * 0.55, (size * 139) / 128 + 6])
      if (document.elementFromPoint(x + dx, top + dy) !== log) return null;
  // Also keep the full hop envelope clear of controls in clipped disclosure panels.
  for (const control of document.querySelectorAll('button,textarea,summary,input,select,[role=button]')) {
    const b = control.getBoundingClientRect();
    if (
      b.width &&
      b.height &&
      b.right > x - 2 &&
      b.left < x + size + 2 &&
      b.bottom > top - 2 &&
      b.top < top + (size * 139) / 128 + 8
    )
      return null;
  }
  return { bubble, left, size, offset: top - r.top + 6 };
}
function visit(second = false) {
  home();
  if (!allowed()) return;
  const header = document.querySelector('.chat-top .za-shell[data-za-atlas="ready"]');
  const obs = window.__onyxxPhysicsRuntime?.bodyInputs?.(Date.now());
  if (!header || !obs?.n?.length || !window.visualViewport) return;
  const ledges = Array.from(log.querySelectorAll(':scope > .msg.me,:scope > .msg.him'))
    .slice(-8)
    .reverse()
    .map(landing)
    .filter(Boolean);
  if (!ledges.length) return;
  let weights;
  try {
    weights = JSON.parse(sessionStorage.getItem('cst-call-motion-v1'));
  } catch {}
  const state = { ...initial(weights), decisions, history };
  if (!second) state.target = { kind: 'home', x: 0, y: 0 };
  const { action, goal } = choose(state, obs);
  decisions++;
  history = [...history.slice(-4), action];
  if (['rest', 'idle', 'sit', 'blink', 'breathe'].includes(action)) return;
  const { bubble, left, size, offset } =
    ledges[second ? Math.min(ledges.length - 1, 1 + Math.floor((goal?.x || 0) * (ledges.length - 1))) : 0];
  const node = document.createElement('span');
  node.setAttribute('aria-hidden', 'true');
  node.dataset.moonPerch = action;
  const position = bubble.style.position;
  bubble.style.position = 'relative';
  Object.assign(node.style, {
    position: 'absolute',
    pointerEvents: 'none',
    userSelect: 'none',
    width: size + 'px',
    height: (size * 139) / 128 + 'px',
    top: offset + 'px',
    [left ? 'right' : 'left']: 'calc(100% + 3px)',
    backgroundImage: header.style.getPropertyValue('--za-atlas'),
    backgroundSize: '800% 1100%',
    backgroundPositionY: action === 'jump' ? '40%' : action === 'wave' ? '30%' : left ? '10%' : '20%',
    transformOrigin: 'bottom center',
  });
  bubble.append(node);
  header.style.opacity = '0';
  const ro =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
          if (active?.node === node && !landing(bubble)) stop();
        })
      : null;
  const badge = bubble.querySelector('.meta .za-shell');
  if (badge) badge.style.opacity = '0';
  active = { bubble, header, node, position, ro, badge };
  ro?.observe(bubble);
  ro?.observe(log);
  const frames = action === 'jump' ? 5 : action === 'wave' ? 4 : 8;
  node.animate([{ backgroundPositionX: '0%' }, { backgroundPositionX: (100 * frames) / 7 + '%' }], {
    duration: 840,
    iterations: 2,
    easing: 'steps(' + frames + ')',
  });
  node.animate(
    [
      { transform: 'scale(.56)', opacity: 0 },
      { transform: 'translateY(-6px) scale(.84)', opacity: 1, offset: 0.13 },
      { transform: 'scale(1)', offset: 0.27 },
      { transform: 'scale(.97)', opacity: 1, offset: 0.82 },
      { transform: 'scale(.58)', opacity: 0 },
    ],
    { duration: 1680, fill: 'both' },
  );
  timer = setTimeout(() => {
    home();
    if (!second && ledges.length > 1) visit(true);
  }, 1680);
}
function schedule() {
  home();
  clearTimeout(delay);
  if (!pending) return;
  delay = setTimeout(() => {
    if (window.__zerefPeakBusy) return;
    pending = false;
    visit();
  }, 380);
}
new MutationObserver((records) => {
  if (
    records.some((r) => Array.from(r.addedNodes).some((n) => n.matches?.('.msg.me,.msg.him'))) &&
    $('call-screen').hidden
  ) {
    pending = true;
    schedule();
  }
}).observe(log, { childList: true });
log.addEventListener('scroll', schedule, { passive: true });
document.addEventListener('zeref-world-budget', schedule);
for (const [node, name] of [
  [window, 'resize'],
  [window, 'pagehide'],
  [document, 'visibilitychange'],
  [document, 'pointerdown'],
  [document, 'keydown'],
  [document, 'input'],
  [reduce, 'change'],
  [window.visualViewport, 'resize'],
])
  node?.addEventListener(name, stop, true);
