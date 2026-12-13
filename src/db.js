// IndexedDB storage for captured posts. Shared by the background worker and the dashboard.

const DB_NAME = 'lens';
const DB_VERSION = 1;

// Fields the user sets in the dashboard. A fresh capture must never overwrite them.
const USER_FIELDS = ['saved', 'savedAt', 'tags', 'note', 'read', 'hidden'];

let dbPromise = null;

export function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const posts = req.result.createObjectStore('posts', { keyPath: 'id' });
        posts.createIndex('threadOf', 'threadOf');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function result(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllPosts() {
  const db = await openDb();
  return result(db.transaction('posts').objectStore('posts').getAll());
}

export async function getThread(rootId) {
  const db = await openDb();
  return result(db.transaction('posts').objectStore('posts').index('threadOf').getAll(rootId));
}

export async function updatePosts(ids, changes) {
  const db = await openDb();
  const tx = db.transaction('posts', 'readwrite');
  const store = tx.objectStore('posts');
  for (const id of ids) {
    const req = store.get(id);
    req.onsuccess = () => {
      if (req.result) store.put({ ...req.result, ...changes });
    };
  }
  await done(tx);
}

export const updatePost = (id, changes) => updatePosts([id], changes);

export async function upsertCaptured(posts) {
  if (!posts.length) return;
  const db = await openDb();
  const tx = db.transaction('posts', 'readwrite');
  const store = tx.objectStore('posts');
  for (const post of posts) {
    const req = store.get(post.id);
    req.onsuccess = () => store.put(req.result ? merge(req.result, post) : clean(post));
  }
  await done(tx);
}

function clean(post) {
  const out = {};
  for (const [k, v] of Object.entries(post)) if (v !== undefined) out[k] = v;
  return out;
}

function merge(old, inc) {
  const m = { ...old, ...clean(inc) };
  for (const k of USER_FIELDS) if (old[k] !== undefined) m[k] = old[k];
  // A post seen in a feed is often cut off ("Show more"); its own page has the full text.
  if ((old.text || '').length > (inc.text || '').length) {
    m.text = old.text;
    m.truncated = old.truncated;
  }
  m.firstSeen = old.firstSeen ?? inc.firstSeen;
  m.sourceProfiles = [...new Set([...(old.sourceProfiles || []), ...(inc.sourceProfiles || [])])];
  if (old.threadOf) m.threadOf = old.threadOf;
  const links = new Map();
  for (const l of [...(old.links || []), ...(inc.links || [])]) links.set(l.href, l);
  m.links = [...links.values()];
  m.domains = [...new Set([...(old.domains || []), ...(inc.domains || [])])];
  return m;
}

export async function prune(retentionDays) {
  const cutoff = Date.now() - retentionDays * 86400000;
  return deleteWhere((p) => !p.saved && (p.firstSeen || 0) < cutoff);
}

export const deleteUnsaved = () => deleteWhere((p) => !p.saved);

async function deleteWhere(test) {
  const db = await openDb();
  const tx = db.transaction('posts', 'readwrite');
  let count = 0;
  tx.objectStore('posts').openCursor().onsuccess = (e) => {
    const cursor = e.target.result;
    if (!cursor) return;
    if (test(cursor.value)) {
      cursor.delete();
      count++;
    }
    cursor.continue();
  };
  await done(tx);
  return count;
}
