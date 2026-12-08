import fs from 'node:fs';
import { verifyMemoryLedger } from '../docs/zeref-brain/git-memory.mjs';

const path = process.argv[2];
if (!path) throw new Error('usage: node scripts/verify_zeref_git_memory.mjs <bundle.jsonl>');
const lines = fs.readFileSync(path, 'utf8').trim().split(/\\r?\\n/);
if (!lines.length || !lines[0]) throw new Error('memory bundle is empty');
const header = JSON.parse(lines[0]);
const events = lines.slice(1).filter(Boolean).map((line) => JSON.parse(line));
if (header.schema !== 'zeref-git-memory-bundle-v1' || header.identity !== 'bb-deada969') {
  throw new Error('memory bundle schema or canonical identity is invalid');
}
if (header.eventCount !== events.length) throw new Error('memory event count does not match header');
const result = await verifyMemoryLedger(events);
if (!result.valid) throw new Error('memory chain invalid after ' + result.checked + ' events: ' + result.reason);
if (result.head !== header.head) throw new Error('memory head hash does not match header');
process.stdout.write('ZEREF GIT MEMORY VERIFIED ' + events.length + ' events · head ' + result.head + '\\n');
