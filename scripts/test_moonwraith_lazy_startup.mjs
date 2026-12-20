import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [html, loader, panel, boot] = await Promise.all([
  readFile(new URL('../docs/index.html', import.meta.url), 'utf8'),
  readFile(new URL('../docs/moonwraith/lazy-panel.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../docs/moonwraith/panel.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../docs/boot-guard.js', import.meta.url), 'utf8'),
]);

assert.match(boot, /moonwraith\/lazy-panel\.mjs\?v=loadfix1/);
assert.match(html, /src="boot-guard\.js/);
assert.doesNotMatch(html, /src="moonwraith\/panel\.mjs"/);
assert.match(loader, /getElementById\('tab-zeref'\)/);
assert.match(loader, /tab\.addEventListener\('click', loadWhenSelected\)/);
assert.match(loader, /import\('\.\/panel\.mjs'\)/);
assert.match(loader, /panelPromise/);
assert.doesNotMatch(loader, /^import\s+.*panel\.mjs/m);

assert.doesNotMatch(panel, /^import\s+.*moonwraith3d\.mjs/m);
assert.match(panel, /import\('\.\/moonwraith3d\.mjs'\)/);
assert.match(panel, /stageVisible = es\.some/);
assert.match(panel, /cancelAnimationFrame\(raf2d\)/);
assert.match(panel, /if \(!stageVisible \|\| view\) return/);

console.log('PASS: Talk startup defers Moonwraith and Three.js; hidden 2D animation pauses.');
