import { readMemoryEvents, verifyMemoryLedger } from './git-memory.mjs';
import { extractHeartbeatPoints } from './heartbeat-observatory-core.mjs';

const $ = (id) => document.getElementById(id);
let busy = false;
let lastSignature = '';

function setText(id, value) {
  const node = $(id);
  if (node) node.textContent = value;
}

function fmt(value, digits = 4) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : 'not recorded';
}

function draw(points) {
  const canvas = $('runtime-heartbeat-graph');
  if (!canvas) return;
  const width = Math.max(320, canvas.clientWidth || 900);
  const height = 220;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const pad = { left: 42, right: 14, top: 14, bottom: 28 };
  const plotWidth = width - pad.left - pad.right;
  const plotHeight = height - pad.top - pad.bottom;
  ctx.strokeStyle = '#344563';
  ctx.fillStyle = '#a9b8d2';
  ctx.font = '11px system-ui';
  for (let i = 0; i <= 4; i += 1) {
    const y = pad.top + plotHeight * i / 4;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();
    ctx.fillText((1 - i / 2).toFixed(1), 8, y + 4);
  }
  const series = [
    { key: 'core', color: '#58d4ef', label: '12D core mean' },
    { key: 'expansion', color: '#b7a0ff', label: '42D expansion mean' },
    { key: 'rms', color: '#ffc46c', label: '54D RMS' },
  ];
  for (const item of series) {
    const valid = points.filter((point) => Number.isFinite(point[item.key]));
    if (!valid.length) continue;
    ctx.beginPath();
    valid.forEach((point, index) => {
      const x = pad.left + (valid.length < 2 ? 0 : index / (valid.length - 1) * plotWidth);
      const value = item.key === 'rms' ? point[item.key] : point[item.key];
      const y = pad.top + (1 - Math.max(-1, Math.min(1, value))) / 2 * plotHeight;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = item.color;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }
  ctx.fillStyle = '#a9b8d2';
  ctx.fillText('Recorded heartbeat order →', pad.left, height - 8);
}

function render(events, verification) {
  const points = extractHeartbeatPoints(events);
  const latest = points[points.length - 1] || null;
  const signature = points.map((point) => point.sequence + ':' + point.stateHash).join('|')
    + ':' + verification.valid + ':' + verification.checked;
  if (signature === lastSignature) return;
  lastSignature = signature;

  setText('runtime-heartbeat-count', String(points.length));
  setText('runtime-heartbeat-tick', latest && latest.tick !== null ? String(latest.tick) : 'not recorded');
  setText('runtime-heartbeat-kind', latest ? latest.kind : 'waiting');
  setText('runtime-heartbeat-model', latest ? latest.model : 'not recorded');
  setText('runtime-heartbeat-conditioning', latest ? latest.conditioning : 'not recorded');
  setText('runtime-heartbeat-observed', latest ? latest.observed + ' / 54' : 'not recorded');
  setText('runtime-heartbeat-core', latest ? fmt(latest.core) : 'not recorded');
  setText('runtime-heartbeat-expansion', latest ? fmt(latest.expansion) : 'not recorded');
  setText('runtime-heartbeat-rms', latest ? fmt(latest.rms) : 'not recorded');
  setText('runtime-heartbeat-time', latest && latest.timestamp
    ? new Date(latest.timestamp).toLocaleString() : 'not recorded');
  setText('runtime-heartbeat-chain', verification.valid
    ? 'SHA-256 chain verified · ' + verification.checked + ' events'
    : 'CHAIN INVALID · ' + verification.reason);
  $('runtime-heartbeat-chain').className = verification.valid ? 'small good' : 'small bad';
  setText('runtime-heartbeat-source', verification.valid
    ? 'ACTUAL ONYXX INDEXEDDB RECORDS · READ ONLY'
    : 'LOCAL RECORDS PRESENT · INTEGRITY CHECK FAILED');
  setText('runtime-heartbeat-note', points.length
    ? 'Showing recorded 54D snapshots only. This stream is separate from the CST demo above.'
    : 'No heartbeat snapshots are recorded in this browser yet. Open Onyxx on this same site origin and complete a turn.');
  draw(points);
}

async function refresh() {
  if (busy) return;
  busy = true;
  try {
    const events = await readMemoryEvents();
    const verification = await verifyMemoryLedger(events);
    render(events, verification);
  } catch (error) {
    setText('runtime-heartbeat-source', 'LOCAL HEARTBEAT LEDGER UNAVAILABLE');
    setText('runtime-heartbeat-chain', error && error.message ? error.message : 'IndexedDB read failed');
    $('runtime-heartbeat-chain').className = 'small bad';
  } finally {
    busy = false;
  }
}

refresh();
setInterval(refresh, 3000);
window.addEventListener('resize', () => {
  lastSignature = '';
  refresh();
}, { passive: true });
