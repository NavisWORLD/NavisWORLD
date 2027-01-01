// Hand-built island scenery. Render each depth plane once per visit, independent of the model.
import { brook } from './trails.mjs';
const palettes = [
  ['#6551a5', '#f9a7dc', '#ea77ba', '#803e95', '#2e245f', '#459d9d', '#16365a', '#ffe6ac'],
  ['#235b83', '#70e1dc', '#4cdea9', '#286583', '#122d51', '#53b798', '#102d4b', '#ffdf77'],
  ['#553d96', '#eda3fc', '#bd7eff', '#653caa', '#24195c', '#7666b6', '#2a1c58', '#81f7ff'],
  ['#4066ae', '#9cebf5', '#82ceff', '#3767a8', '#242659', '#5cbdc5', '#193d72', '#b6ffff'],
  ['#a54e91', '#ffc994', '#ffae58', '#bc436b', '#512354', '#b58676', '#48265c', '#fff3a3'],
];
const many = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const round = Math.round;
function gradient(name, colors, radial = false) {
  const kind = radial ? 'radialGradient' : 'linearGradient';
  return `<${kind} id="${name}" ${radial ? '' : 'x2="0" y2="1"'}>${colors.map((c, i) => `<stop offset="${i / (colors.length - 1)}" stop-color="${c}" />`).join('')}</${kind}>`;
}
function uri(box, defs, content) {
  return (
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" preserveAspectRatio="none"><defs>${defs}</defs>${content}</svg>`,
    )
  );
}
const oval = (x, y, a, b, color) =>
  `<ellipse cx="${round(x)}" cy="${round(y)}" rx="${round(a)}" ry="${round(b)}" fill="${color}"/>`;
const path = (d, color, extra = '') => `<path d="${d}" fill="${color}" ${extra}/>`;
const group = (x, y, scale, body) =>
  `<g transform="translate(${round(x)} ${round(y)}) scale(${scale})">${body}</g>`;
export function art(id) {
  let seed = 3951 + id * 271;
  const rnd = (n) => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * n;
  const [air, sky, leaf, shade, bark, moss, floor, gold] = palettes[id];
  const defs =
    gradient('night', ['#080e29', '#212357', air, sky, '#ffd8be']) +
    gradient('canopy', [leaf, shade, bark]) +
    gradient('mist', [air, sky]) +
    gradient('planet', ['#ffefce', leaf, shade, '#433079']) +
    gradient('grass', [moss, floor, '#101632']) +
    gradient('ice', ['#e4ffff', '#8ce8ff', '#8063f5', bark]) +
    gradient('fall', ['#defffd', '#66ddecaa', '#d1faff00']) +
    gradient('halo', [gold, gold + '66', gold + '00'], true);
  const light = (x, y, r) => oval(x, y, r, r, 'url(#halo)') + oval(x, y, r * 0.14, r * 0.17, '#fffbd6');
  const crystal = (x, y, k) =>
    group(
      x,
      y,
      k,
      path('M-21 0L-31 -79 -7 -132 24 -88 16 0Z', 'url(#ice)') +
        path('M-7 -132L-4 -76 -21 0 -31 -79Z', '#fff9') +
        path('M-4 -76L24 -88 16 0Z', '#3136936b'),
    );
  const pine = (x, y, h, c) =>
    group(
      x,
      y,
      h / 100,
      path('M0 -100L-16 -53 -9 -56 -24 -27 -13 -31 -30 0 31 0 13 -31 24 -27 8 -57 15 -54Z', c),
    );
  const tree = (x, y, k) =>
    group(
      x,
      y,
      k,
      path(
        'M-63 0Q21 -22 -11 -173L-76 -244 -7 -203 13 -297 17 -190 91 -226Q9 -166 16 -98Q19 -13 63 0Z',
        bark,
      ) +
        path('M-45 -4Q9 -20 -6 -158Q19 -26 -45 -4', shade) +
        many(13, (i) => {
          let x = round(rnd(200) - 100),
            y = -207 - round(rnd(69)) + Math.abs(x) * 0.4;
          return (
            oval(x, y, 38 + rnd(38), 37 + rnd(35), 'url(#canopy)') + oval(x - 11, y - 34, 23, 10, leaf + 'ab')
          );
        }) +
        many(7, (i) => {
          let a = round(rnd(212)) - 106,
            y = round(rnd(90)) - 152;
          return (
            path(`M${a} -211q-7 38 0 ${211 + y}`, 'none', 'stroke="' + leaf + '99" stroke-width="2"') +
            light(a, y, 16)
          );
        }),
    );
  function isle(x, y, k, arch) {
    return group(
      x,
      y,
      k,
      path('M-149 0L-106 54 -80 47 -49 114 -15 74 6 145 38 67 50 83 91 32 112 45 145 0Z', 'url(#canopy)') +
        path('M-149 0L-80 47 -49 114 -46 25 6 145 21 19 50 83 80 16 112 45 145 0Z', bark + '9e') +
        oval(0, 0, 146, 20, moss) +
        oval(0, -4, 119, 13, leaf) +
        (arch
          ? path(
              'M-59 -6V-65Q-58 -134 0 -151Q58 -134 59 -65V-6H34V-61Q31 -104 0 -116Q-34 -104 -34 -61V-6Z',
              bark,
            ) + light(0, -57, 45)
          : tree(-17, -8, 0.61)) +
        many(5, (i) => pine(i * 52 - 110, -4, 42 + rnd(52), bark)) +
        `<rect x="34" width="28" height="310" fill="url(#fall)"/><rect x="66" width="7" height="240" fill="url(#fall)"/>`,
    );
  }
  let horizon =
    `<rect width="1000" height="1000" fill="url(#night)"/>` +
    many(150, () => oval(rnd(1000), rnd(648), 0.5 + rnd(2), 1 + rnd(2), '#fff9')) +
    group(
      704,
      327,
      id === 4 ? 1.36 : 1,
      oval(0, 0, 181, 181, 'url(#halo)') +
        oval(0, 0, 99, 99, 'url(#planet)') +
        path('M-95 -28Q0 0 98 -18L98 -13Q46 13 -97 -19Z', '#fff4') +
        path(
          'M-77 -62C-339 -26 -21 52 188 -9Q248 -38 80 -62Q313 -43 181 2C-83 77 -345 -44 -77 -62',
          '#fff1c4dd',
          'transform="rotate(-19)"',
        ),
    ) +
    many(3, (j) =>
      path(
        'M-100 1000' +
          many(20, (i) => 'L' + (i * 65 - 55) + ' ' + round(515 + 75 * j + rnd(130) - Math.abs(8 - i) * 12)) +
          'L1200 1000Z',
        [air + '71', shade + '79', bark + '81'][j],
      ),
    );
  const distant = uri('0 0 1000 1000', defs, horizon);
  let grove = many(36, (i) => pine(i * 32 - 45, 804, 55 + rnd(190), bark + '77'));
  if (id === 2)
    grove +=
      many(19, (i) =>
        group(i * 57, 0, 1, `<g transform="scale(1 -1)">${crystal(0, 0, 1.2 + rnd(1.9))}</g>`),
      ) + many(12, (i) => crystal(i * 96, 797, 1 + rnd(2)));
  const gap = id === 3 ? 86 : 24;
  grove +=
    path(
      'M207 459Q456 686 836 513',
      'none',
      'stroke="' + bark + '" stroke-width="15" stroke-dasharray="15 3"',
    ) +
    path(
      'M207 422Q456 650 836 476M207 456Q456 686 836 511',
      'none',
      'stroke="' + bark + '" stroke-width="4"',
    ) +
    many(14, (i) => {
      let t = i / 13,
        x = round(207 + 498 * t + 131 * t * t),
        y = round(423 + 454 * t - 400 * t * t);
      return path(`M${x} ${y}v35`, 'none', 'stroke="' + bark + '" stroke-width="4"') + light(x, y, 10);
    }) +
    isle(224, 456, 0.83, id % 2 === 0) +
    isle(826, 506, 0.62, id % 2 === 1) +
    isle(438, 321, 0.29, false) +
    `<rect x="250" y="457" width="${gap}" height="352" fill="url(#fall)"/>` +
    path('M0 778Q176 720 389 769T1000 728V900H0Z', 'url(#grass)') +
    (id === 2
      ? crystal(100, 780, 4.4) + crystal(905, 790, 3.4)
      : tree(74, 790, 1.77) + tree(936, 795, 1.61)) +
    many(75, (i) => oval(rnd(1000), 786 + rnd(58), 6 + rnd(29), 9 + rnd(22), i % 2 ? floor : moss)) +
    many(44, () => light(rnd(1000), 750 + rnd(90), 6 + rnd(13)));
  const trees = uri('0 0 1000 900', defs, grove);
  // World-space texture extends beyond the walkable square to hide camera edges.
  const river =
    'M' +
    many(85, (i) => {
      let x = i * 25 - 550;
      return x + ',' + round(brook(x / 1000) * 1000) + ' ';
    });
  let bed =
    `<rect x="-550" y="-300" width="2100" height="1900" fill="url(#grass)"/>` +
    many(380, (i) =>
      oval(rnd(1850) - 450, rnd(1440) - 185, 3 + rnd(23), 1 + rnd(12), i % 2 ? '#9ef9de35' : '#08102944'),
    ) +
    ['#16294b', '#82e4e2', '#397d9b', '#59bcda']
      .map((c, i) => path(river, 'none', `stroke="${c}" stroke-width="${[151, 125, 110, 77][i]}"`))
      .join('') +
    many(90, () => {
      const x = rnd(1800) - 400;
      return oval(x, 1000 * brook(x / 1000) + rnd(89) - 45, rnd(16) + 2, 2, '#d9ffff99');
    }) +
    many(22, (i) => {
      let y = i * 67 - 102,
        x = 460 + Math.sin(y / 210) * 133 + (i % 2 ? 41 : -41);
      return (
        oval(x, y + 16, 62, 32, bark) +
        oval(x, y, 61, 30, i % 2 ? '#a3acbe' : '#938caa') +
        oval(x - 9, y - 13, 37, 9, '#fff5')
      );
    }) +
    many(176, (i) => {
      const x = round(rnd(1640) - 320),
        y = round(rnd(1270) - 90);
      if (Math.abs(brook(x / 1000) - y / 1000) < 0.07) return '';
      return group(
        x,
        y,
        0.8,
        path('M0 0L-24 -31 -4 -12 6 -44 7 -10 20 -27 13 0Z', moss) + (i % 3 ? '' : light(4, -31, 18)),
      );
    });
  const ground = uri('-550 -300 2100 1900', defs, bed);
  let border = many(45, (i) => {
    const x = round(i * 24),
      y = round(185 + rnd(78) - Math.abs(500 - x) * 0.28);
    return group(
      x,
      y,
      0.46 + rnd(0.83),
      many(7, (j) =>
        path(
          'M0 0Q-45 -57 0 -113Q36 -52 0 0',
          j % 2 ? 'url(#grass)' : floor,
          'transform="rotate(' + (j * 24 - 72) + ')"',
        ),
      ) +
        (i % 3
          ? light(0, -57, 15)
          : group(
              0,
              0,
              0.76,
              path('M-13 4Q-25 -39 -3 -75L8 -74Q2 -24 21 4Z', '#ffd9cb') +
                oval(0, -72, 52, 18, '#ffddb9') +
                path('M-52 -71Q-20 -151 52 -71Q26 -50 -52 -71', 'url(#canopy)') +
                light(0, -62, 43),
            )),
    );
  });
  return { distant, trees, ground, near: uri('0 -100 1000 400', defs, border), leaf, gold, moss };
}
