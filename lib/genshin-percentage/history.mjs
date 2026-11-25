// Keeps the most recent pasted screenshots in IndexedDB (images are too big
// for localStorage). Every call fails soft: no IndexedDB means no history.

const DB_NAME = "genshin-percentage";
const STORE = "images";
export const HISTORY_LIMIT = 10;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// Returns records newest first: { id, blob, createdAt }
export async function listHistory() {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    await done(tx);
    return req.result.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

// Adds a record, trims to HISTORY_LIMIT, and returns the new list.
export async function addHistory(blob) {
  try {
    const db = await openDb();
    const createdAt = Date.now();
    const record = { id: `${createdAt}-${Math.random().toString(36).slice(2)}`, blob, createdAt };
    const all = await listHistory();
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    store.put(record);
    for (const old of all.slice(HISTORY_LIMIT - 1)) store.delete(old.id);
    await done(tx);
  } catch {
    // ignore
  }
  return listHistory();
}
