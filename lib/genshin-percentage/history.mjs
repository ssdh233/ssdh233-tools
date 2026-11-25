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

async function hashBlob(blob) {
  const buf = await blob.arrayBuffer();
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest("SHA-256", buf);
    return [...new Uint8Array(digest)]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Insecure context fallback: FNV-1a over the bytes plus the size.
  let h = 0x811c9dc5;
  for (const b of new Uint8Array(buf)) h = Math.imul(h ^ b, 0x01000193);
  return `fnv-${buf.byteLength}-${(h >>> 0).toString(16)}`;
}

// Adds a record (or finds the identical existing one), trims to
// HISTORY_LIMIT, and returns { records, id } where id is the record to show.
export async function addHistory(blob) {
  try {
    const hash = await hashBlob(blob);
    const all = await listHistory();
    for (const r of all) {
      if ((r.hash ?? (await hashBlob(r.blob))) === hash) {
        return { records: all, id: r.id };
      }
    }
    const db = await openDb();
    const createdAt = Date.now();
    const record = {
      id: `${createdAt}-${Math.random().toString(36).slice(2)}`,
      blob,
      hash,
      createdAt,
    };
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    store.put(record);
    for (const old of all.slice(HISTORY_LIMIT - 1)) store.delete(old.id);
    await done(tx);
    return { records: await listHistory(), id: record.id };
  } catch {
    return { records: await listHistory(), id: null };
  }
}

async function write(fn) {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, "readwrite");
    fn(tx.objectStore(STORE));
    await done(tx);
  } catch {
    // ignore
  }
  return listHistory();
}

// Removes one record and returns the new list.
export function deleteHistory(id) {
  return write((store) => store.delete(id));
}

// Puts a previously deleted record back (keeping its id and createdAt) and
// returns the new list.
export function restoreHistory({ id, blob, hash, createdAt }) {
  return write((store) => store.put({ id, blob, hash, createdAt }));
}
