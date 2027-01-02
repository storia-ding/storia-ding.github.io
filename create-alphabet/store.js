/* Keep the alphabet on this device (IndexedDB). Nothing is uploaded.
 * Record: { name, letters: {a: Blob(png)}, words: [{ id, word, png }] }
 */
(function () {
  const DB = "storia-create-alphabet", STORE = "alphabets", KEY = "current";
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const d = await db();
    return new Promise((res, rej) => { const t = d.transaction(STORE, mode), q = fn(t.objectStore(STORE)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); });
  };
  window.InkStore = {
    load: () => tx("readonly", s => s.get(KEY)).catch(() => null),
    save: rec => tx("readwrite", s => s.put(rec, KEY)),
  };
})();
