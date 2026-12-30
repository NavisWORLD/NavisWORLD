// Explicit, append-only synchronization between the local Zeref ledger and a
// user-selected private GitHub repository. Tokens are never stored by this module.
import {
  exportGitMemoryBundle,
  importGitMemoryBundle,
  verifyMemoryLedger,
} from './git-memory.mjs';

function parseBundle(value) {
  const lines = String(value || '').trim().split(/\r?\n/);
  if (!lines[0]) throw new Error('memory bundle is empty');
  let header;
  let rows;
  try {
    header = JSON.parse(lines[0]);
    rows = lines.slice(1).filter(Boolean).map((line) => JSON.parse(line));
  } catch {
    throw new Error('Git memory file is not valid JSONL');
  }
  if (!header || header.schema !== 'zeref-git-memory-bundle-v1' ||
      header.identity !== 'bb-deada969' || header.eventCount !== rows.length) {
    throw new Error('Git memory header or canonical identity is invalid');
  }
  return { header, rows };
}

export function compareLedgerRows(localRows, remoteRows) {
  const shared = Math.min(localRows.length, remoteRows.length);
  for (let i = 0; i < shared; i++) {
    if (localRows[i].hash !== remoteRows[i].hash) return 'diverged';
  }
  if (localRows.length === remoteRows.length) return 'equal';
  return localRows.length > remoteRows.length ? 'push' : 'pull';
}

function encodeBase64(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function decodeBase64(value) {
  const binary = atob(String(value || '').replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function validateTarget(repository, branch, path) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) {
    throw new Error('Repository must use owner/repository format');
  }
  if (!/^[A-Za-z0-9_.\/-]+$/.test(branch) || branch.includes('..')) {
    throw new Error('Branch name is invalid');
  }
  if (!path || path.startsWith('/') || path.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new Error('Memory file path is invalid');
  }
}

async function githubRequest(url, token, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + token,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(options.headers || {}),
    },
  });
  return response;
}

export async function syncMemoryWithGitHub({ token, repository, branch = 'main', path = 'memory/zeref-memory.jsonl' }) {
  const secret = String(token || '').trim();
  validateTarget(String(repository || '').trim(), String(branch || 'main').trim(), path);
  if (!secret) throw new Error('Enter a GitHub token with Contents read and write permission');
  const localText = await exportGitMemoryBundle();
  const local = parseBundle(localText);
  const repositoryResponse = await githubRequest('https://api.github.com/repos/' + repository, secret);
  if (!repositoryResponse.ok) throw new Error('Could not verify the destination repository (HTTP ' + repositoryResponse.status + ')');
  const repositoryInfo = await repositoryResponse.json();
  if (repositoryInfo.private !== true) throw new Error('The destination repository is public. Choose a private repository so personal memory is not published.');
  const apiBase = 'https://api.github.com/repos/' + repository + '/contents/' +
    path.split('/').map(encodeURIComponent).join('/');
  const getUrl = apiBase + '?ref=' + encodeURIComponent(branch);
  const remoteResponse = await githubRequest(getUrl, secret);
  if (remoteResponse.status === 404) {
    const createResponse = await githubRequest(apiBase, secret, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Create append-only Zeref memory ledger',
        content: encodeBase64(localText),
        branch,
      }),
    });
    if (!createResponse.ok) throw new Error('GitHub could not create the memory file (HTTP ' + createResponse.status + ')');
    return { action: 'created', total: local.rows.length, head: local.header.head };
  }
  if (!remoteResponse.ok) {
    throw new Error('GitHub memory read failed (HTTP ' + remoteResponse.status + '). Check repository access and token permissions.');
  }
  const remoteFile = await remoteResponse.json();
  let remoteText = '';
  if (remoteFile.encoding === 'base64' && remoteFile.content) {
    remoteText = decodeBase64(remoteFile.content);
  } else if (remoteFile.download_url) {
    const download = await githubRequest(remoteFile.download_url, secret);
    if (!download.ok) throw new Error('GitHub memory download failed (HTTP ' + download.status + ')');
    remoteText = await download.text();
  } else {
    throw new Error('GitHub returned no readable memory file content');
  }
  const remote = parseBundle(remoteText);
  const verified = await verifyMemoryLedger(remote.rows);
  if (!verified.valid || verified.head !== remote.header.head) {
    throw new Error('Remote Git memory failed SHA-256 chain verification: ' + (verified.reason || 'head mismatch'));
  }
  const direction = compareLedgerRows(local.rows, remote.rows);
  if (direction === 'equal') return { action: 'already-current', total: local.rows.length, head: local.header.head };
  if (direction === 'diverged') {
    throw new Error('Local and Git ledgers have diverged. Nothing was overwritten. Preserve both bundles and resolve the fork before syncing.');
  }
  if (direction === 'pull') {
    const result = await importGitMemoryBundle(remoteText);
    return { action: 'pulled', imported: result.imported, total: result.total, head: result.head };
  }
  if (!remoteFile.sha) throw new Error('GitHub did not return the file SHA required for a safe append update');
  const updateResponse = await githubRequest(apiBase, secret, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'Append Zeref memory ledger through sequence ' + local.rows.length,
      content: encodeBase64(localText),
      sha: remoteFile.sha,
      branch,
    }),
  });
  if (!updateResponse.ok) throw new Error('GitHub could not append the memory file (HTTP ' + updateResponse.status + ')');
  return { action: 'pushed', total: local.rows.length, head: local.header.head };
}
