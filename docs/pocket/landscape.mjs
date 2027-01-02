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
  // Nightglass. Distant mountains stay put while orbital bodies, clouds, aurora
  // curtains and the star field drift independently using the visible Call clock.
  const celestial =
    defs +
    gradient('zenith', ['#030920', '#101847', air, sky, '#ffd4a9']) +
    gradient('bloom', [sky + 'bd', leaf + '44', leaf + '00'], true) +
    gradient('veil', ['#6156ff00', '#57bff637', '#55ffd0ac', '#bffff1ce']) +
    gradient('violet', ['#7e5cff00', '#a76aff30', leaf + '88', '#ffe6f3cc']) +
    gradient('strata', ['#fff3c7', '#ffb28a', leaf, shade, '#180f43']) +
    '<radialGradient id="shadow" cx=".25" cy=".16" r=".82"><stop stop-color="#faf0c0" stop-opacity=".27"/><stop offset=".55" stop-color="#190c49" stop-opacity=".06"/><stop offset="1" stop-color="#0a0938" stop-opacity=".9"/></radialGradient><clipPath id="disc"><circle r="95"/></clipPath>';
  const distant = uri(
    '0 0 1000 1000',
    celestial,
    '<rect width="1000" height="1000" fill="url(#zenith)"/>' +
      many(68, (i) => {
        const x = rnd(1160) - 80,
          y = 518 - 0.42 * x + 60 * Math.sin(x * 0.01) + rnd(155);
        return oval(x, y, 50 + rnd(210), 20 + rnd(94), 'url(#bloom)');
      }) +
      many(4, (j) =>
        path(
          'M-100 1000' +
            many(
              27,
              (i) => 'L' + (i * 46 - 35) + ' ' + round(519 + 65 * j + rnd(137) - Math.abs(11 - i) * 11),
            ) +
            'L1200 1000Z',
          [air + '61', shade + '70', bark + '8f', bark + 'b0'][j],
        ),
      ),
  );
  const dust = uri(
    '0 0 1200 650',
    celestial,
    many(452, (i) => {
      const x = rnd(1200),
        y = rnd(620),
        r = 0.8 + Math.pow(rnd(1), 5) * 2.6;
      return i % 27
        ? oval(x, y, r, r, i % 3 ? '#fffb' : '#b5eaffbb')
        : group(
            x,
            y,
            0.4 + rnd(0.8),
            light(0, 0, 24) + path('M0 -16L3 -3 12 0 3 3 0 16 -3 3 -12 0 -3 -3Z', '#fffce0'),
          );
    }),
  );
  const curtain = uri(
    '0 0 1600 570',
    celestial,
    many(2, (j) => {
      const high = (x) =>
        round(
          254 +
            j * 123 +
            54 * Math.sin(x * 0.009 + j) +
            48 * Math.sin(x * 0.016 + j * 0.7) +
            36 * Math.cos(x * 0.004),
        );
      return (
        many(320, (i) => {
          const x = i * 5,
            y = high(x);
          return path(
            'M' + x + ' ' + y + 'L' + (x + 5) + ' ' + high(x + 5) + 'l48 -' + round(112 + rnd(110)) + 'h-6Z',
            j ? 'url(#veil)' : 'url(#violet)',
            'opacity="' + (0.24 + rnd(0.6)).toFixed(2) + '"',
          );
        }) +
        path(
          'M0 ' + high(0) + many(160, (i) => 'L' + (i * 10 + 10) + ' ' + high(i * 10 + 10)),
          'none',
          'stroke="' + (j ? '#98ffe8' : '#ffd6fc') + '" stroke-width="2" opacity=".45"',
        )
      );
    }),
  );
  const orbit = uri(
    '-229 -201 458 402',
    celestial,
    oval(0, 0, 205, 199, 'url(#bloom)') +
      '<g transform="rotate(-22)">' +
      many(
        6,
        (i) =>
          '<ellipse rx="' +
          (141 + i * 11) +
          '" ry="' +
          (25 + i * 3) +
          '" stroke-width="' +
          (i === 3 ? 7 : 2) +
          '" stroke="#ffdfb95c" fill="none"/>',
      ) +
      '<g clip-path="url(#disc)"><circle r="95" fill="url(#strata)"/>' +
      many(70, (i) =>
        path(
          'M-108 ' + round(rnd(202) - 101) + 'q67 16 114 7t102 0v' + round(rnd(6)) + 'q-85 -13 -134 0Z',
          i % 3 ? '#ffeeb924' : '#79296331',
        ),
      ) +
      '<circle r="95" fill="url(#shadow)"/></g><circle r="95" stroke="#ffecbb9f" stroke-width="2" fill="none"/>' +
      many(6, (i) =>
        path(
          'M-' +
            (141 + i * 11) +
            ' 0a' +
            (141 + i * 11) +
            ' ' +
            (25 + i * 3) +
            ' 0 0 0 ' +
            (282 + i * 22) +
            ' 0',
          'none',
          'stroke="' + (i === 3 ? '#ffdfb9bc' : '#fff0d59c') + '" stroke-width="' + (i === 3 ? 6 : 1.6) + '"',
        ),
      ) +
      light(-158, 19, 17) +
      '</g>',
  );
  const clouds = uri(
    '0 0 1340 410',
    celestial,
    many(12, (i) => {
      const x = rnd(1350),
        y = rnd(143) + 170;
      return group(
        x,
        y,
        0.6 + rnd(0.65),
        many(15, (j) => {
          const h = 18 + rnd(69) * Math.sin((Math.PI * j) / 15);
          return oval(j * 18 - 128, -h * 0.34, 48, h * 0.72, 'url(#bloom)');
        }) + oval(0, 9, 241, 38, 'url(#bloom)'),
      );
    }),
  );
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
    ['#142c47', '#a4f2ec', '#26b1bc', '#126386']
      .map((c, i) => path(river, 'none', `stroke="${c}" stroke-width="${[151, 125, 110, 77][i]}"`))
      .join('') +
    many(9, (i) => {
      const offset = 9 * (i - 4);
      return path(
        'M' +
          many(131, (j) => {
            const x = j * 16 - 540;
            return x + ',' + round(1000 * brook(x * 0.001) + offset + 3 * Math.sin(j * 0.6 + i)) + ' ';
          }),
        'none',
        'stroke="' + (i % 2 ? '#60c5e659' : '#448fc77a') + '" stroke-width="6"',
      );
    }) +
    many(66, (i) => {
      const x = ((i * 541) % 1720) - 360,
        y = 1000 * brook(x * 0.001) + (i % 2 ? -1 : 1) * (68 + 9 * Math.sin(i));
      return (
        oval(x, y + 4, 12, 7, '#183253') +
        oval(x, y, 11, 6, i % 2 ? '#488399' : '#4d7086') +
        oval(x - 2, y - 2, 6, 2, '#acfff4a6')
      );
    }) +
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
  // Bells at the edge of the frame keep the walking lane open.
  border += many(22, (i) => {
    const x = (i * 239) % 1050,
      y = 120 + 34 * Math.sin(i) - Math.abs(500 - x) * 0.12;
    const petal = i % 2 ? '#8dffff' : '#ffcea1';
    return group(
      x,
      y,
      0.55 + 0.33 * Math.sin(2 * i),
      path('M0 97Q24 42 0 0', 'none', 'stroke="#598992" stroke-width="6"') +
        light(0, 0, 68) +
        many(5, (j) =>
          path('M0 0Q-19 -15 0 -35Q19 -15 0 0', petal, 'transform="rotate(' + j * 72 + ')" opacity=".77"'),
        ) +
        oval(0, 0, 10, 10, '#fffde7'),
    );
  });
  return {
    distant,
    dust,
    curtain,
    orbit,
    clouds,
    trees,
    ground,
    near: uri('0 -100 1000 400', defs, border),
    leaf,
    gold,
    moss,
  };
}
