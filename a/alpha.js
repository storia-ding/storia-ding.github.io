/* Load the alphabet this page shows and install its font as "Alpha".
 * A built-in alphabet (Trish Script) is declared by its page as window.ALPHABET = { builtin: true, id, name, ttf: url, ... }:
 * its font lives in the repo and nothing is read from Firestore. Otherwise it's the shared alphabet named by ?id=.
 * window.Alpha is a promise of { id, name, drawn, words, ttf, ...extra } (rejects with .code "noid" | "missing").
 */
(function () {
  const B = window.ALPHABET;
  const install = async ttf => { const ff = new FontFace("Alpha", ttf); await ff.load(); document.fonts.add(ff); };
  window.Alpha = B ? (async () => {
    const r = await fetch(B.ttf); if (!r.ok) throw new Error("font " + r.status);
    const ttf = await r.arrayBuffer(); await install(ttf);
    return { drawn: "abcdefghijklmnopqrstuvwxyz", words: [], ...B, ttf };
  })() : (async () => {
    const id = new URLSearchParams(location.search).get("id") || "";
    if (!/^[A-Za-z0-9]{8}$/.test(id)) throw Object.assign(new Error("no id"), { code: "noid" });
    const d = await window.Share.get(id);
    if (!d) throw Object.assign(new Error("missing"), { code: "missing" });
    await install(d.ttf);
    document.title = d.name + " · storia-ding";
    return d;
  })();
  window.Alpha.catch(() => {});
})();
