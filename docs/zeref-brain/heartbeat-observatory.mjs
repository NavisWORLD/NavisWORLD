import { readMemoryEvents, verifyMemoryLedger } from './zeref-brain/git-memory.mjs';
import { parseGitMemoryBundle, extractHeartbeatPoints } from './heartbeat-observatory-core.mjs';

const $ = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));
let importedEvents = null;
let lastSignature = '';

function fmt(value, digits = 4) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : 'not recorded';
}
function setText(id, value) { $(id).textContent = value; }

function polyline(points, key, width, height, pad, min, max) {
  const valid = points.filter((point) => Number.isFinite(point[key]));
  if (valid.length < 2) return '';
  const span = Math.max(1e-9, max - min);
  return valid.map((point, index) => {
    const x = pad + index * (width - pad * 2) / Math.max(1, valid.length - 1);
    const y = height - pad - ((point[key] - min) / span) * (height - pad * 2);
    return x.toFixed(1) + ',' + y.toFixed(1);
  }).join(' ');
}

function renderProjection(points) {
  const svg = $('projection');
  const valid = points.filter((p) => Number.isFinite(p.core) && Number.isFinite(p.expansion) && Number.isFinite(p.rms));
  const projected = valid.map((p) => ({
    x: 360 + p.core * 205 - p.expansion * 205,
    y: 175 + p.core * 72 + p.expansion * 72 - p.rms * 125,
  }));
  const path = projected.map((p) => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ');
  const latest = projected[projected.length - 1];
  svg.innerHTML = '<line x1="360" y1="175" x2="650" y2="245" class="axis"/>' +
    '<line x1="360" y1="175" x2="70" y2="245" class="axis"/>' +
    '<line x1="360" y1="175" x2="360" y2="22" class="axis"/>' +
    '<polyline points="' + path + '" class="trajectory"/>' +
    (latest ? '<circle cx="' + latest.x + '" cy="' + latest.y + '" r="6" class="latest"/>' : '') +
    '<text x="654" y="258">12D core</text><text x="18" y="258">42D expansion</text>' +
    '<text x="370" y="24">54D RMS</text>';
}

function renderSeries(points) {
  const svg = $('series');
  const width = 720, height = 220, pad = 26;
  const values = points.flatMap((p) => [p.core, p.expansion, p.rms]).filter(Number.isFinite);
  const min = values.length ? Math.min(-1, ...values) : -1;
  const max = values.length ? Math.max(1, ...values) : 1;
  const grid = [0, 1, 2, 3, 4].map((i) => {
    const y = pad + i * (height - pad * 2) / 4;
    return '<line x1="' + pad + '" y1="' + y + '" x2="' + (width - pad) + '" y2="' + y + '" class="gridline"/>';
  }).join('');
  svg.innerHTML = grid +
    '<polyline points="' + polyline(points, 'core', width, height, pad, min, max) + '" class="line-core"/>' +
    '<polyline points="' + polyline(points, 'expansion', width, height, pad, min, max) + '" class="line-expansion"/>' +
    '<polyline points="' + polyline(points, 'rms', width, height, pad, 0, Math.max(1, max)) + '" class="line-rms"/>';
}

function renderEvents(points, events) {
  const latest = points[points.length - 1];
  setText('event-count', String(points.length));
  setText('latest-tick', latest && latest.tick !== null ? String(latest.tick) : 'not recorded');
  setText('latest-kind', latest ? latest.kind : 'waiting');
  setText('latest-model', latest ? latest.model : 'not recorded');
  setText('latest-gain', latest ? fmt(latest.gain, 3) : 'not recorded');
  setText('latest-observed', latest ? latest.observed + ' / 54' : 'not recorded');
  setText('latest-conditioning', latest ? latest.conditioning : 'not recorded');
  setText('latest-time', latest && latest.timestamp ? new Date(latest.timestamp).toLocaleString() : 'not recorded');
  setText('recurrence-value', latest && latest.recurrenceValueRecorded ? 'A recurrence value field exists in this record.' : 'N is not stored as a separate heartbeat field in v1.');
  const rows = points.slice(-8).reverse();
  $('events').innerHTML = rows.length ? rows.map((p) =>
    '<article class="event"><strong>#' + p.sequence + ' · ' + escapeHtml(p.kind) + '</strong>' +
    '<span>tick ' + (p.tick === null ? 'not recorded' : p.tick) + ' · ' + escapeHtml(p.timestamp || 'time unavailable') + '</span>' +
    '<span>core ' + fmt(p.core) + ' · expansion ' + fmt(p.expansion) + ' · RMS ' + fmt(p.rms) + '</span>' +
    '<span>model ' + escapeHtml(p.model) + ' · ' + escapeHtml(p.conditioning) + '</span>' +
    '<span class="hash">state SHA-256 ' + escapeHtml(p.stateHash || 'not recorded') + '</span></article>'
  ).join('') : '<p>No heartbeat records found in this ledger yet. Open Onyxx in this browser and complete a turn.</p>';
}

function render(events, verification, source) {
  const points = extractHeartbeatPoints(events);
  const signature = points.map((p) => p.sequence + ':' + p.stateHash).join('|') + ':' + source;
  if (signature === lastSignature) return;
  lastSignature = signature;
  setText('source-status', source);
  setText('chain-status', verification.valid
    ? 'Verified · ' + verification.checked + ' chained events'
    : 'Chain verification failed: ' + verification.reason);
  $('chain-status').className = verification.valid ? 'good' : 'bad';
  renderEvents(points, events);
  renderProjection(points);
  renderSeries(points);
  setText('plot-count', points.length + ' heartbeat snapshots plotted');
}

async function loadLocal() {
  if (importedEvents) return;
  try {
    const events = await readMemoryEvents();
    const verification = await verifyMemoryLedger(events);
    render(events, verification, 'LOCAL BROWSER LEDGER · refreshes every 3 seconds');
  } catch (error) {
    setText('source-status', 'Could not read this browser ledger: ' + error.message);
    setText('chain-status', 'Unavailable');
    $('chain-status').className = 'bad';
  }
}

$('use-local').addEventListener('click', () => {
  importedEvents = null;
  lastSignature = '';
  loadLocal();
});
$('bundle-file').addEventListener('change', async (event) => {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  try {
    const bundle = parseGitMemoryBundle(await file.text());
    const verification = await verifyMemoryLedger(bundle.events);
    if (!verification.valid || verification.head !== bundle.header.head) {
      throw new Error('The imported memory chain did not verify.');
    }
    importedEvents = bundle.events;
    lastSignature = '';
    render(bundle.events, verification, 'IMPORTED VERIFIED BUNDLE · ' + file.name);
  } catch (error) {
    setText('source-status', 'Import rejected: ' + error.message);
  } finally {
    event.target.value = '';
  }
});

loadLocal();
setInterval(loadLocal, 3000);
