import { syncMemoryWithGitHub } from './git-sync.mjs';

const byId = (id) => document.getElementById(id);
const button = byId('git-memory-sync');
const status = byId('git-memory-sync-status');

if (button && status) {
  button.addEventListener('click', async () => {
    const tokenField = byId('git-memory-token');
    const repoField = byId('git-memory-repo');
    const branchField = byId('git-memory-branch');
    const privateConfirm = byId('git-memory-private-confirm');
    const token = tokenField ? tokenField.value : '';
    const repository = repoField ? repoField.value.trim() : '';
    const branch = branchField && branchField.value.trim() ? branchField.value.trim() : 'main';
    if (!privateConfirm || !privateConfirm.checked) {
      status.textContent = 'Confirm that the destination repository is private before syncing personal memory.';
      return;
    }
    button.disabled = true;
    status.textContent = 'Verifying the local ledger and checking the private GitHub repository…';
    try {
      const result = await syncMemoryWithGitHub({
        token,
        repository,
        branch,
        path: 'memory/zeref-memory.jsonl',
      });
      const labels = {
        created: 'Created the Git memory file',
        pushed: 'Pushed the local append-only ledger',
        pulled: 'Pulled newer verified Git memory',
        'already-current': 'Local and Git memory are already synchronized',
      };
      status.textContent = (labels[result.action] || 'Git memory sync complete') +
        ' · ' + result.total + ' events · head ' + String(result.head).slice(0, 16) + '.';
    } catch (err) {
      status.textContent = 'Git memory sync stopped safely: ' + (err && err.message ? err.message : 'unknown error');
    } finally {
      if (tokenField) tokenField.value = '';
      button.disabled = false;
    }
  });
}
