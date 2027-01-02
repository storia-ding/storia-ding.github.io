/* Shared alphabets: one Firestore document per alphabet, holding its font and nothing else.
 *   alphabets/{id} = { name, ttf: bytes, drawn: "abc…", words: ["love"], kh, v: 1, created, updated }
 *   edits/{id}     = { k, at }   write-only: the edit key of the latest update (nobody can read it)
 * Letters never come here: they live in the link's #fragment.
 * Editing needs the passphrase chosen when the link was made. The browser stretches it into a key
 * (PBKDF2, salted with the id); the public doc keeps only kh = SHA-256(key). An update is one batch
 * that also writes the key to edits/{id}; the rules hash it and compare with kh. No login, no server.
 * With no config (window.FIREBASE_CONFIG = null) it runs in preview mode on localStorage.
 * Exposed as window.Share: { preview, get(id), newId(), publish(data, pass, id?), update(id, data, key, newPass?) → { id, key }, unlock(id, pass), open(id, key),
 *   savedKey(id), rememberKey(id, key), forgetKey(id),
 *   mine(), remember(id, name, touch), drop(id) } (edit keys and the list of this browser's alphabets live in localStorage).
 * A new passphrase rides on an update: it changes kh, proved with the old key; other devices then need the new one.
 */
(function () {
  const SDK = "https://www.gstatic.com/firebasejs/13.5.1/";
  const cfg = window.FIREBASE_CONFIG;
  // preview: no config, or forced for local testing with localStorage "storia-share-preview" = "1"
  let forced = false; try { forced = localStorage.getItem("storia-share-preview") === "1"; } catch (e) {}
  const preview = !cfg || forced;
  const newId = () => {
    const A = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789", b = crypto.getRandomValues(new Uint8Array(8));
    return [...b].map(v => A[v % A.length]).join("");
  };
  const idOk = id => typeof id === "string" && /^[A-Za-z0-9]{8}$/.test(id);
  const clean = d => ({
    name: String(d.name || "My Alphabet").slice(0, 60),
    drawn: String(d.drawn || "").replace(/[^a-z]/g, "").slice(0, 26),
    words: (d.words || []).filter(w => /^[a-z]{2,24}$/.test(w)).slice(0, 60),
    ttf: new Uint8Array(d.ttf),
  });
  const fail = code => { const e = new Error(code); e.code = code; return e; };

  // ---------- passphrase → edit key ----------
  const enc = new TextEncoder();
  const b64u = u => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  async function keyFor(id, pass) {
    const base = await crypto.subtle.importKey("raw", enc.encode(String(pass).normalize("NFC")), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("storia-alphabet:" + id), iterations: 200000 }, base, 256);
    return b64u(new Uint8Array(bits));                 // 43 characters
  }
  const hashOf = async k => [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(k)))].map(v => v.toString(16).padStart(2, "0")).join("").toUpperCase();
  // check a passphrase against a loaded alphabet; returns the edit key
  async function unlockWith(get, id, pass) {
    const d = await get(id); if (!d) throw fail("not-found");
    const key = await keyFor(id, pass);
    if (await hashOf(key) !== d.kh) throw fail("wrong-passphrase");
    return { ...d, key };
  }
  // an edit key this browser already holds (from making the link, or from a passphrase typed once)
  async function openWithKey(get, id, key) {
    const d = await get(id); if (!d) throw fail("not-found");
    if (!key || await hashOf(key) !== d.kh) throw fail("wrong-passphrase");
    return { ...d, key };
  }
  const LIST = "storia-alphabets";
  const KK = id => "storia-alphabet-key:" + id;
  const keys = {
    savedKey(id) { try { return localStorage.getItem(KK(id)); } catch (e) { return null; } },
    rememberKey(id, key) { try { localStorage.setItem(KK(id), key); } catch (e) {} },
    forgetKey(id) { try { localStorage.removeItem(KK(id)); } catch (e) {} },
    // alphabets published or opened for editing in this browser, newest first
    mine() {
      let l = []; try { l = JSON.parse(localStorage.getItem(LIST)) || []; } catch (e) {}
      try {                                  // keys held from before the list existed
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k.startsWith(KK("")) && !l.some(a => KK(a.id) === k)) l.push({ id: k.slice(KK("").length), name: "", at: 0 });
        }
      } catch (e) {}
      return l.filter(a => /^[A-Za-z0-9]{8}$/.test(a.id));
    },
    remember(id, name, touch = true) {
      const l = keys.mine(), i = l.findIndex(a => a.id === id), old = l[i];
      if (!touch && !old) return;
      const a = { id, name: name || (old && old.name) || "", at: touch ? Date.now() : old.at };
      if (i >= 0) l[i] = a; else l.unshift(a);     // newest first; an alphabet keeps its place after that
      try { localStorage.setItem(LIST, JSON.stringify(l)); } catch (e) {}
    },
    drop(id) { try { localStorage.setItem(LIST, JSON.stringify(keys.mine().filter(a => a.id !== id))); } catch (e) {} keys.forgetKey(id); },
  };

  // ---------- Firebase ----------
  let fb = null;
  const sdk = () => fb || (fb = (async () => {
    const [app, fs] = await Promise.all([import(SDK + "firebase-app.js"), import(SDK + "firebase-firestore.js")]);
    const a = app.initializeApp(cfg);
    return { a, fs, db: fs.getFirestore(a) };
  })());
  const remote = {
    async get(id) {
      const { fs, db } = await sdk();
      const s = await fs.getDoc(fs.doc(db, "alphabets", id));
      if (!s.exists()) return null;
      const d = s.data();
      return { id, name: d.name, drawn: d.drawn, words: d.words || [], kh: d.kh, ttf: d.ttf.toUint8Array().buffer };
    },
    async publish(data, pass, want) {       // want: the draft's own ID (printed on its paper template), if free
      const { fs, db } = await sdk(), c = clean(data);
      for (let id = idOk(want) ? want : newId(), tries = 0; ; id = newId(), tries++) {
        const key = await keyFor(id, pass);
        try {   // creating over an existing alphabet is an update to the rules, so it is refused: take a fresh ID
          await fs.setDoc(fs.doc(db, "alphabets", id), { ...c, ttf: fs.Bytes.fromUint8Array(c.ttf), kh: await hashOf(key), v: 1, created: fs.serverTimestamp(), updated: fs.serverTimestamp() });
          return { id, key };
        } catch (err) { if (err.code !== "permission-denied" || tries) throw err; }
      }
    },
    async update(id, data, key, pass) {
      const { fs, db } = await sdk(), c = clean(data), b = fs.writeBatch(db), next = pass ? await keyFor(id, pass) : null;
      b.update(fs.doc(db, "alphabets", id), { ...c, ttf: fs.Bytes.fromUint8Array(c.ttf), ...(next ? { kh: await hashOf(next) } : {}), updated: fs.serverTimestamp() });
      b.set(fs.doc(db, "edits", id), { k: key, at: fs.serverTimestamp() });
      await b.commit();
      return { id, key: next || key };
    },
    unlock: (id, pass) => unlockWith(remote.get, id, pass),
    open: (id, key) => openWithKey(remote.get, id, key),
  };

  // ---------- preview: this browser only ----------
  const K = id => "storia-share-preview:" + id;
  const b64 = u => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const local = {
    async get(id) {
      const raw = localStorage.getItem(K(id)); if (!raw) return null;
      const d = JSON.parse(raw);
      return { id, name: d.name, drawn: d.drawn, words: d.words, kh: d.kh, ttf: unb64(d.ttf).buffer };
    },
    async publish(data, pass, want) {
      const id = idOk(want) && !localStorage.getItem(K(want)) ? want : newId(), key = await keyFor(id, pass), c = clean(data);
      localStorage.setItem(K(id), JSON.stringify({ ...c, ttf: b64(c.ttf), kh: await hashOf(key) }));
      return { id, key };
    },
    async update(id, data, key, pass) {    // same checks the rules make
      const raw = localStorage.getItem(K(id)); if (!raw) throw fail("not-found");
      const old = JSON.parse(raw);
      if (!key || await hashOf(key) !== old.kh) throw fail("permission-denied");
      const c = clean(data), next = pass ? await keyFor(id, pass) : null;
      localStorage.setItem(K(id), JSON.stringify({ ...c, ttf: b64(c.ttf), kh: next ? await hashOf(next) : old.kh }));
      return { id, key: next || key };
    },
    unlock: (id, pass) => unlockWith(local.get, id, pass),
    open: (id, key) => openWithKey(local.get, id, key),
  };

  window.Share = { preview, newId, ...keys, ...(preview ? local : remote) };
})();
