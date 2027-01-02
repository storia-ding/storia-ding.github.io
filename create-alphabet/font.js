/* Build a TrueType font from ink glyphs.
 * Units: the N×N square is 1400 units tall; baseline at 75% down, so the square spans
 * 1050 above the baseline and 350 below it. Word symbols become ligatures of their letters.
 */
(function () {
  const EM = 1400, ASC = 1050, DESC = -350, SIDE = 70;
  const cache = new WeakMap(); // glyph -> { version, contours }

  function outline(g) {
    const c = cache.get(g);
    if (c && c.version === g.version) return c.contours;
    const N = window.Ink.N, k = EM / N;
    const contours = window.InkTrace.trace(g.alpha(), N).map(loop => loop.map(([x, y]) => [x * k, y * k - (EM - ASC)]));
    cache.set(g, { version: g.version, contours });
    return contours;
  }

  function place(contours) {
    if (!contours.length) return { advance: 480, contours: [] };
    let x0 = Infinity, x1 = -Infinity;
    for (const c of contours) for (const [x] of c) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
    const dx = SIDE - x0;
    return { advance: Math.round(x1 - x0 + SIDE * 2), contours: contours.map(c => c.map(([x, y]) => [Math.round(x + dx), Math.round(y), 0])) };
  }

  // alphabet: { name, letters: {a: Glyph}, words: [{ word, glyph }], fallback?(ch) → Glyph for undrawn letters a word needs }
  function build(alphabet) {
    const L = "abcdefghijklmnopqrstuvwxyz";
    const drawn = ch => alphabet.letters[ch] && !alphabet.letters[ch].empty();
    const words = alphabet.words.filter(w => /^[a-z]{2,24}$/.test(w.word) && !w.glyph.empty());
    // letters used by a word must exist in the font so the ligature can match
    const need = new Set(words.flatMap(w => [...w.word]));
    const glyphs = [{ name: ".notdef", advance: 500, contours: [] }, { name: "space", unicodes: [32], advance: 380, contours: [] }];
    const gid = {};
    for (const ch of L) {
      if (!drawn(ch) && !need.has(ch)) continue;
      gid[ch] = glyphs.length;
      glyphs.push({ name: ch, unicodes: [ch.charCodeAt(0), ch.toUpperCase().charCodeAt(0)], ...(drawn(ch) ? place(outline(alphabet.letters[ch])) : alphabet.fallback ? place(outline(alphabet.fallback(ch))) : { advance: 480, contours: [] }) });
    }
    const ligatures = [];
    words.forEach((w, i) => {
      ligatures.push({ components: [...w.word].map(ch => gid[ch]), glyph: glyphs.length });
      glyphs.push({ name: "word" + i, ...place(outline(w.glyph)) });
    });
    const buf = window.TTF.build({ name: alphabet.name || "My Alphabet", glyphs, ligatures, unitsPerEm: EM, ascender: ASC, descender: DESC });
    return { buf, drawn: L.split("").filter(drawn), words: words.length };
  }

  window.InkFont = { build, EM, ASC, DESC };
})();
