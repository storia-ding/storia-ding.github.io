/* Letters that live entirely inside a link.
 * The letter (JSON) is deflated and base64url-encoded into the URL fragment (#…),
 * which browsers never send to the server: nothing is stored anywhere.
 *   #1p.<data>          plain letter
 *   #1l.<hint>.<data>   locked: AES-GCM with a key from the passphrase (PBKDF2-SHA256)
 * Passphrases ignore case and extra spaces, so "Melbourne " opens "melbourne".
 * Exposed as window.Letter.
 */
(function () {
  const ITER = 150000;           // slows guessing a little; still instant on phones
  const enc = new TextEncoder(), dec = new TextDecoder();

  const b64u = bytes => {
    let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };
  const unb64u = str => {
    const s = atob(str.replace(/-/g, "+").replace(/_/g, "/"));
    const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b;
  };
  async function pipe(bytes, stream) {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  }
  const deflate = b => pipe(b, new CompressionStream("deflate-raw"));
  const inflate = b => pipe(b, new DecompressionStream("deflate-raw"));

  const norm = p => p.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  async function key(pass, salt) {
    const base = await crypto.subtle.importKey("raw", enc.encode(norm(pass)), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITER }, base,
      { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }

  /** letter: {text, from, date, look: "paper"|"neon", hue?: "ember"|"aurora"} → fragment string without '#'.
   *  k: "n" = Neon in ember (also every Neon letter made before hues existed), "na" = Neon in aurora. */
  async function pack(letter, pass, hint) {
    const body = await deflate(enc.encode(JSON.stringify(Object.assign({ t: letter.text, f: letter.from || "", d: letter.date || "" }, letter.look === "neon" ? { k: letter.hue === "aurora" ? "na" : "n" } : {}))));
    if (!pass || !norm(pass)) return "1p." + b64u(body);
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(pass, salt), body));
    const all = new Uint8Array(28 + ct.length); all.set(salt); all.set(iv, 16); all.set(ct, 28);
    return "1l." + b64u(enc.encode(hint || "")) + "." + b64u(all);
  }

  /** fragment → {locked:false, letter} | {locked:true, hint, open(pass)} ; throws on garbage */
  async function read(frag) {
    frag = (frag || "").replace(/^#/, "");
    const fromBody = async b => { const o = JSON.parse(dec.decode(await inflate(b))); return { text: o.t || "", from: o.f || "", date: o.d || "", look: o.k === "n" || o.k === "na" ? "neon" : "paper", hue: o.k === "na" ? "aurora" : "ember" }; };
    if (frag.startsWith("1p.")) return { locked: false, letter: await fromBody(unb64u(frag.slice(3))) };
    if (frag.startsWith("1l.")) {
      const [hint, data] = frag.slice(3).split(".");
      const all = unb64u(data || "");
      return {
        locked: true, hint: dec.decode(unb64u(hint || "")),
        async open(pass) {   // resolves to the letter, or null for a wrong passphrase
          try {
            const body = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.subarray(16, 28) }, await key(pass, all.subarray(0, 16)), all.subarray(28));
            return await fromBody(new Uint8Array(body));
          } catch { return null; }
        }
      };
    }
    throw new Error("not a letter");
  }

  window.Letter = { pack, read };
})();
