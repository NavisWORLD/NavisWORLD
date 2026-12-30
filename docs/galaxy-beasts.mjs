// Read the existing local Live Math beast shelf on demand. Never create an
// archive, write a chain, or load a model. Names and moment counts only.
export const BEAST_SHELF_LIMIT = 8;
export function readBeastShelf(dbFactory = globalThis.indexedDB) {
  if (!dbFactory) return Promise.reject(new Error('Local storage unavailable'));
  return new Promise((resolve, reject) => {
    const req = dbFactory.open('zeref-galaxy-v1');
    req.onupgradeneeded = () => {
      req.transaction.abort();
      resolve([]);
    };
    req.onerror = () => reject(new Error('Local shelf unavailable'));
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('beasts')) { db.close(); resolve([]); return; }
      const tx = db.transaction('beasts', 'readonly');
      const cursor = tx.objectStore('beasts').openCursor();
      const rows = [];
      tx.oncomplete = () => { db.close(); resolve(rows); };
      tx.onabort = tx.onerror = () => { db.close(); reject(new Error('Local shelf unavailable')); };
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (!c || rows.length >= BEAST_SHELF_LIMIT) return;
        const row = c.value;
        if (typeof row?.name === 'string') rows.push({
          name: row.name.slice(0, 80), total: Number.isSafeInteger(row.total) && row.total >= 0 ? row.total : null
        });
        if (rows.length < BEAST_SHELF_LIMIT) c.continue();
      };
    };
  });
}
export async function renderBeastShelf(host) {
  if (!host) return;
  host.replaceChildren();
  const doc = host.ownerDocument;
  const p = doc.createElement('p'); p.textContent = 'Reading your local beasts…'; host.append(p);
  try {
    const rows = await readBeastShelf();
    p.textContent = rows.length ? 'Saved on this device. Open Create to choose a beast.' : 'No local beasts yet. Start one when you are ready.';
    for (const row of rows) {
      const link = doc.createElement('a');
      link.href = 'live-math.html#Create';
      link.textContent = row.name + (row.total === null ? '' : ' · ' + row.total.toLocaleString() + ' moments');
      host.append(link);
    }
  } catch { p.textContent = 'Local shelf unavailable here. Open Create to check storage.'; }
}
