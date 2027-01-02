/* Load the shared alphabet named by ?id= and install its font as "Alpha".
 * window.Alpha is a promise of { id, name, drawn, words, ttf } (rejects with .code "noid" | "missing").
 */
(function () {
  const id = new URLSearchParams(location.search).get("id") || "";
  window.Alpha = (async () => {
    if (!/^[A-Za-z0-9]{8}$/.test(id)) throw Object.assign(new Error("no id"), { code: "noid" });
    const d = await window.Share.get(id);
    if (!d) throw Object.assign(new Error("missing"), { code: "missing" });
    const ff = new FontFace("Alpha", d.ttf);
    await ff.load(); document.fonts.add(ff);
    document.title = d.name + " · storia-ding";
    return d;
  })();
  window.Alpha.catch(() => {});
})();
