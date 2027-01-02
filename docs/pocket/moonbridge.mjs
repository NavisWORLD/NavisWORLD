// The lightweight camera looks across the same longitudinal coordinate as the 3D deck.
// All art is local. Cache just the active crossing and move its planes as a unit.
import { deck } from './space.mjs?v=trail4-span5-star6-river7';
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const uri = (width, height, body) =>
  'url("data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
      width +
      ' ' +
      height +
      '" preserveAspectRatio="none">' +
      body +
      '</svg>',
  ) +
  '")';
const path = (d, c) => '<path d="' + d + '" fill="' + c + '"/>';
const defs = `<defs>
<linearGradient id="mist" x2="0" y2="1"><stop stop-color="#fcbff0" stop-opacity="0"/><stop offset=".36" stop-color="#ffbadf"/><stop offset=".73" stop-color="#5956ac"/><stop offset="1" stop-color="#142751"/></linearGradient>
<linearGradient id="rock" x2=".7" y2="1"><stop stop-color="#60386f"/><stop offset=".65" stop-color="#27264d"/><stop offset="1" stop-color="#101735"/></linearGradient>
<linearGradient id="silk" x2="0" y2="1"><stop stop-color="#f7ffff"/><stop offset=".42" stop-color="#85fffa" stop-opacity=".8"/><stop offset="1" stop-color="#739aff" stop-opacity="0"/></linearGradient>
<radialGradient id="gold"><stop stop-color="#fff6b1"/><stop offset=".32" stop-color="#ffb45b" stop-opacity=".76"/><stop offset="1" stop-color="#f47067" stop-opacity="0"/></radialGradient>
</defs>`;
const lamp = (x, y, k = 1) => `<g transform="translate(${x} ${y}) scale(${k})">
<circle r="42" fill="url(#gold)"/><path d="M-8 -10L0 -17 8 -10 6 10 0 15 -6 10Z" fill="#582b54"/>
<path d="M-6 -8H6L4 8H-4Z" fill="#ffb558"/><ellipse rx="3.5" ry="7" fill="#fffbd0"/>
<path d="M0 14l2 7 -2 4 -2 -4Z" fill="#ffd67d"/></g>`;
function valley() {
  return uri(
    1150,
    560,
    defs +
      '<rect y="96" width="1150" height="464" fill="url(#mist)"/>' +
      many(4, (j) =>
        path(
          'M0 560' +
            many(
              35,
              (i) =>
                'L' +
                i * 36 +
                ' ' +
                Math.round(227 + j * 49 + 44 * Math.sin(i * 1.73 + j) - 36 * Math.cos(i * 0.35 + 2 * j)),
            ) +
            'V560Z',
          ['#ad77c070', '#684c9baa', '#4b448bcc', '#232556'][j],
        ),
      ) +
      many(8, (i) => {
        const x = i * 159 + 25,
          y = 135 + Math.round(90 * Math.sin(i * 1.59) + (i % 3) * 42);
        return (
          `<g transform="translate(${x} ${y}) scale(${0.54 + (i % 3) * 0.24})">` +
          path('M-76 0L-52 49 -39 32 -22 69 -16 51 4 128 24 58 35 75 68 0Z', 'url(#rock)') +
          many(10, (j) =>
            path('M' + (j * 13 - 66) + ' 0l9 -' + (21 + ((j * 17) % 37)) + ' 11 32Z', '#392858'),
          ) +
          '<ellipse cy="-1" rx="77" ry="10" fill="#437687"/><ellipse cy="-5" rx="67" ry="7" fill="#6fe5da"/>' +
          '<path d="M-19 -4H5L14 265H-26ZM9 -3H13L23 199H8Z" fill="url(#silk)"/>' +
          lamp(35, -13, 0.6) +
          '</g>'
        );
      }) +
      many(
        21,
        (i) =>
          `<ellipse cx="${(i * 63) % 1150}" cy="${310 + ((i * 31) % 180)}" rx="${65 + (i % 4) * 23}" ry="14" fill="#e9d9ff21"/>`,
      ),
  );
}
function crossing(b) {
  const n = Math.ceil(b.length / 0.42),
    width = n * 32;
  const curve = (t) => Math.round(134 - 24 * (deck(b, t)[1] - b.u[1] - (b.v[1] - b.u[1]) * t));
  let body = defs + '<g transform="translate(210 95)">';
  const segment = (i, level, color, thick) => {
    const x = i * 32,
      y = curve(i / n) + level,
      dy = curve((i + 1) / n) - curve(i / n);
    return path(`M${x} ${y}l32 ${dy}v${thick}l-32 ${-dy}Z`, color);
  };
  body += many(
    n,
    (i) =>
      segment(i, -74, '#341f47', 5) +
      segment(i, -74, '#dd986c', 1.7) +
      segment(i, 30, '#38203d', 7) +
      segment(i, 55, '#211632', 5) +
      (i % 3
        ? ''
        : `<g transform="translate(${i * 32} ${curve(i / n)})">` +
          path('M-5 4V-86L0 -93 5 -86V4Z', '#392044') +
          path('M-4 -84H-2V-16H-4Z', '#ca7275') +
          lamp(0, -92, 0.86) +
          path('M3 -72l16 3 -13 20Z', i % 2 ? '#f08193' : '#76dddf') +
          '</g>'),
  );
  body += many(n, (i) => {
    const y = curve(i / n),
      dy = curve((i + 1) / n) - y;
    return (
      `<g transform="translate(${i * 32} ${y}) skewY(${(Math.atan2(dy, 32) * 180) / Math.PI})">` +
      path('M0 -20h32l-1 58H-3Z', '#311936') +
      path('M1 -21h30l-2 44H-3Z', ['#ae6063', '#c2796b', '#a96166', '#d5876d'][i % 4]) +
      path('M2 -21h29v4H2ZM-2 19h30v3H-2Z', '#ffce91') +
      path('M6 -11l-3 25 6 -12 4 4 1 -18 -5 9ZM21 -14l-2 29 5 -13Z', '#61406066') +
      path('M-3 24h32v11H-3Z', '#6b3653') +
      '<circle cx="12" cy="13" r="2" fill="#4a2b43"/><circle cx="14" cy="-12" r="2" fill="#4a2b43"/></g>'
    );
  });
  body += many(n, (i) => (i % 3 ? '' : lamp(i * 32 + 13, curve(i / n) + 59, 0.47)));
  for (const x of [0, width])
    body +=
      `<g transform="translate(${x} ${curve(x / width)})">` +
      path(
        'M-87 0V-73Q-86 -169 0 -200Q86 -169 87 -73V0H66V-73Q66 -151 0 -178Q-66 -151 -66 -73V0Z',
        'url(#rock)',
      ) +
      path(
        'M-66 -8V-73Q-66 -151 0 -178Q66 -151 66 -73V-8H62V-73Q60 -143 0 -172Q-60 -143 -62 -73V-8Z',
        '#ffdb99',
      ) +
      lamp(0, -172) +
      '<g transform="scale(' +
      (x ? -1 : 1) +
      ' 1)">' +
      path('M-260 0H-20L10 37 -55 83 -69 64 -98 159 -150 193 -260 97Z', 'url(#rock)') +
      path('M-260 -13H-23L2 13 -260 30Z', '#366271') +
      '</g></g>';
  return { url: uri(width + 420, 455, body + '</g>'), width, curve };
}
export function bridgeView(node) {
  const canyon = node('canyon'),
    planks = node('planks');
  let last = null,
    shape;
  return (b, p, w, h, top, still, scale) => {
    if (!b) {
      if (last) {
        last = shape = null;
        planks.style.backgroundImage = canyon.style.backgroundImage = 'none';
      }
      return;
    }
    if (last !== b) {
      last = b;
      shape = crossing(b);
      planks.style.backgroundImage = shape.url;
      canyon.style.backgroundImage = valley();
    }
    const t = p.x,
      k = Math.min(1.2, Math.max(0.57, h / 820)) * scale;
    const span = shape.width * k,
      width = still ? 0.63 * w : Math.max(w * 1.28, span);
    const offset = still ? 0.185 * w : (w - width) * t + w * 0.25 * (1 - 2 * t);
    const y = Math.min(top - 0.06 * h, 0.54 * h);
    const v = (y + (shape.curve(t) - 120) * k) / h;
    canyon.style.transform = 'translateX(' + (still ? 0 : -t * 28) + '%)';
    planks.style.width = width * (1 + 420 / shape.width) + 'px';
    planks.style.height = 455 * k + 'px';
    planks.style.transform =
      'translate(' + (offset - (210 * width) / shape.width) + 'px,' + (y - 215 * k) + 'px)';
    return {
      project: (q) => [(offset + q.x * width) / w, v, 8],
      pick: (x) => ({ x: Math.max(0, Math.min(1, (x * w - offset) / width)), y: 0.5 }),
    };
  };
}
