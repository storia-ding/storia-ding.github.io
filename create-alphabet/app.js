/* Create your alphabet: wires the pad, letter grid, word symbols, paper scan, live font and storage. */
(function () {
  const $ = id => document.getElementById(id);
  const L = "abcdefghijklmnopqrstuvwxyz", N = Ink.N;
  const letters = {}; for (const ch of L) letters[ch] = new Ink.Glyph();
  let words = [], wid = 0;          // [{ id, word, glyph }]
  let cur = { kind: "letter", key: "a" };
  let size = 14, erasing = false;
  const scanned = new Set();
  const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const name = () => $("aname").value.trim() || "My Alphabet";
  const fileName = () => name().replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "My-Alphabet";
  const download = (blob, fn) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fn; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  const say = (el, t, ms = 3500) => { el.textContent = t; clearTimeout(el._t); if (ms) el._t = setTimeout(() => el.textContent = "", ms); };

  const glyph = () => cur.kind === "letter" ? letters[cur.key] : (words.find(w => w.id === cur.key) || {}).glyph;

  // ---------- letter grid ----------
  const cells = {};
  for (const ch of L) {
    const b = document.createElement("button");
    b.className = "cell"; b.type = "button"; b.setAttribute("aria-label", "Letter " + ch.toUpperCase());
    b.innerHTML = `<span>${ch.toUpperCase()}</span><canvas></canvas><em></em>`;
    b.onclick = () => select({ kind: "letter", key: ch });
    $("cells").append(b); cells[ch] = b;
  }
  function thumb(ch) {
    const c = cells[ch], g = letters[ch], done = !g.empty();
    Ink.show(done ? g : null, c.querySelector("canvas"), css("--fg"));
    c.classList.toggle("done", done); c.classList.toggle("cur", cur.kind === "letter" && cur.key === ch);
    c.querySelector("em").textContent = scanned.has(ch) ? "scan" : "";
  }
  function progress() {
    const n = L.split("").filter(ch => !letters[ch].empty()).length;
    $("prog").textContent = `${n} of 26 drawn`; $("barfill").style.width = n / 26 * 100 + "%";
  }

  // ---------- word symbols ----------
  function addWord(word = "", g = new Ink.Glyph()) {
    const w = { id: "w" + (++wid), word, glyph: g };
    const row = document.createElement("div"); row.className = "word"; w.row = row;
    row.innerHTML = `<input maxlength="24" placeholder="a word, like love" aria-label="Word" autocomplete="off" spellcheck="false"><button type="button" class="mini" aria-label="Draw this word's symbol"><canvas></canvas></button><button type="button" class="del" aria-label="Remove">×</button>`;
    const inp = row.querySelector("input"); inp.value = word;
    inp.oninput = () => {
      const v = inp.value.toLowerCase().replace(/[^a-z]/g, "");
      if (v !== inp.value) { const p = inp.selectionStart; inp.value = v; inp.setSelectionRange(Math.min(p, v.length), Math.min(p, v.length)); }
      w.word = v; if (cur.key === w.id) head(); changed();
    };
    inp.onfocus = () => { if (cur.key !== w.id) select({ kind: "word", key: w.id }, false); };
    row.querySelector(".mini").onclick = () => select({ kind: "word", key: w.id });
    row.querySelector(".del").onclick = () => {
      if (!w.glyph.empty() && !confirm(`Remove the symbol for “${w.word || "this word"}”?`)) return;
      words = words.filter(x => x !== w); row.remove();
      if (cur.key === w.id) words.length ? select({ kind: "word", key: words[0].id }) : select({ kind: "letter", key: "a" });
      changed();
    };
    $("words").append(row); words.push(w);
    return w;
  }
  function wordThumb(w) {
    Ink.show(w.glyph.empty() ? null : w.glyph, w.row.querySelector(".mini canvas"), css("--fg"));
    w.row.classList.toggle("cur", cur.key === w.id);
  }
  $("addw").onclick = () => { const w = addWord(); select({ kind: "word", key: w.id }, false); w.row.querySelector("input").focus(); };

  // ---------- tabs ----------
  function tab(which) {
    $("tab-letters").setAttribute("aria-selected", which === "letters");
    $("tab-words").setAttribute("aria-selected", which === "words");
    $("lettersPane").hidden = which !== "letters"; $("wordsPane").hidden = which !== "words";
    refreshAll();
  }
  $("tab-letters").onclick = () => { if (cur.kind !== "letter") select({ kind: "letter", key: "a" }); else tab("letters"); };
  $("tab-words").onclick = () => {
    if (!words.length) addWord();
    if (cur.kind !== "word") select({ kind: "word", key: words[0].id }); else tab("words");
  };

  // ---------- pad ----------
  function head() {
    const w = cur.kind === "word" && words.find(x => x.id === cur.key);
    $("curL").textContent = w ? (w.word ? `“${w.word}”` : "Word symbol") : cur.key.toUpperCase();
    $("ghost").textContent = w ? w.word : cur.key.toUpperCase();
    $("ghost").classList.toggle("isword", !!w);
  }
  function select(c) {
    cur = c; $("padMsg").textContent = "";
    tab(c.kind === "letter" ? "letters" : "words"); head(); drawPad();
  }
  let raf = 0;
  function drawPad() { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => Ink.show(glyph(), $("cv"), css("--pen"))); }
  function refreshAll() { for (const ch of L) thumb(ch); words.forEach(wordThumb); progress(); drawPad(); }
  function refreshCur() { if (cur.kind === "letter") { scanned.delete(cur.key); thumb(cur.key); progress(); } else { const w = words.find(x => x.id === cur.key); if (w) wordThumb(w); } }

  Ink.pad($("cv"), {
    glyph, size: () => size, erasing: () => erasing,
    changed(done) { drawPad(); if (done) { refreshCur(); changed(); } },
  });
  $("sizes").onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    size = +b.dataset.s; erasing = false; $("eraser").setAttribute("aria-pressed", false);
    for (const x of $("sizes").children) x.setAttribute("aria-pressed", x === b);
  };
  $("eraser").onclick = () => { erasing = !erasing; $("eraser").setAttribute("aria-pressed", erasing); };
  const undo = () => { if (glyph().back()) { drawPad(); refreshCur(); changed(); } else say($("padMsg"), "Nothing to undo"); };
  $("undo").onclick = undo;
  $("clr").onclick = () => { const g = glyph(); if (g.empty()) return; g.clear(); drawPad(); refreshCur(); changed(); };
  $("tidy").onclick = () => {
    const n = glyph().tidy();
    say($("padMsg"), n ? `Removed ${n} speck${n > 1 ? "s" : ""}` : "No specks found");
    if (n) { drawPad(); refreshCur(); changed(); }
  };
  function step(d) {
    if (cur.kind === "letter") select({ kind: "letter", key: L[(L.indexOf(cur.key) + d + 26) % 26] });
    else if (words.length) { const i = words.findIndex(w => w.id === cur.key); select({ kind: "word", key: words[(i + d + words.length) % words.length].id }); }
  }
  $("prev").onclick = () => step(-1); $("next").onclick = () => step(1);
  addEventListener("keydown", e => {
    if (e.target.closest("input,textarea,[contenteditable]")) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); }
    else if (e.key === "ArrowLeft" && !e.altKey) step(-1);
    else if (e.key === "ArrowRight" && !e.altKey) step(1);
  });
  addEventListener("themechange", refreshAll);
  addEventListener("resize", () => { clearTimeout(refreshAll._t); refreshAll._t = setTimeout(refreshAll, 150); });

  // ---------- fallback shapes + font import: render a font's letters into masks ----------
  async function renderLetter(family, ch, g) {
    await document.fonts.load(`100px "${family}"`, ch);
    const c = g.ctx; c.save(); c.clearRect(0, 0, N, N);
    c.font = `100px "${family}"`;
    const cap = c.measureText("H").actualBoundingBoxAscent || 70;
    let px = 100 * (N * .5) / cap;
    c.font = `${px}px "${family}"`;
    const m = c.measureText(ch), w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    if (w > N * .92) { px *= N * .92 / w; c.font = `${px}px "${family}"`; }
    const m2 = c.measureText(ch);
    c.fillStyle = "#000"; c.textBaseline = "alphabetic";
    c.fillText(ch, N / 2 - (m2.actualBoundingBoxRight - m2.actualBoundingBoxLeft) / 2, N * .75);
    c.restore(); g.version++;
  }
  const fallbacks = {};
  const fallbackReady = (async () => {
    try { await document.fonts.load('100px "Patrick Hand"'); } catch (e) {}
    for (const ch of L) { fallbacks[ch] = new Ink.Glyph(); await renderLetter("Patrick Hand", ch, fallbacks[ch]); }
  })();

  $("impBtn").onclick = () => $("impFile").click();
  $("impFile").onchange = async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try {
      const fam = "Imported" + Date.now(), ff = new FontFace(fam, await f.arrayBuffer());
      await ff.load(); document.fonts.add(ff);
      const drawnNow = L.split("").filter(ch => !letters[ch].empty()).length;
      if (drawnNow && !confirm(`Replace your ${drawnNow} drawn letter${drawnNow > 1 ? "s" : ""} with the shapes from ${f.name}? (Undo works per letter.)`)) return;
      for (const ch of L) { letters[ch].snapshot(); await renderLetter(fam, ch, letters[ch]); scanned.delete(ch); }
      const blank = L.split("").filter(ch => letters[ch].empty());
      select({ kind: "letter", key: "a" }); changed();
      say($("fontMsg"), blank.length ? `Imported. This font has no shape for: ${blank.join(" ").toUpperCase()}` : `Imported all 26 letters from ${f.name}`, 8000);
    } catch (err) {
      console.error(err); say($("fontMsg"), "Couldn't read that font file. Try a .ttf, .otf or .woff.", 8000);
    }
  };

  // ---------- live font ----------
  let face = null, fontSeq = 0, fontT = 0;
  const alphabet = () => ({ name: name(), letters, words: words.map(w => ({ word: w.word, glyph: w.glyph })), fallback: ch => fallbacks[ch] });
  const anything = () => L.split("").some(ch => !letters[ch].empty()) || words.some(w => w.word.length > 1 && !w.glyph.empty());
  function scheduleFont() { clearTimeout(fontT); fontT = setTimeout(updateFont, 250); }
  async function updateFont() {
    const out = $("out");
    if (!anything()) { if (face) { document.fonts.delete(face); face = null; } out.style.fontFamily = ""; return; }
    try {
      await fallbackReady;
      const { buf } = InkFont.build(alphabet());
      const seq = ++fontSeq, ff = new FontFace("InkAlphabet" + seq, buf);
      await ff.load(); if (seq !== fontSeq) return;
      document.fonts.add(ff); if (face) document.fonts.delete(face); face = ff;
      out.style.fontFamily = `"InkAlphabet${seq}", "Patrick Hand", cursive`;
    } catch (err) { console.error("font build failed", err); }
  }
  function render() { $("out").textContent = $("src").value; $("nameOut").textContent = $("aname").value.trim() || "your alphabet"; }
  $("src").oninput = render;

  // ---------- storage ----------
  let saveT = 0, loading = true;
  function changed() { scheduleFont(); if (loading) return; clearTimeout(saveT); saveT = setTimeout(save, 800); }
  async function save() {
    const rec = { name: $("aname").value, letters: {}, words: [] };
    for (const ch of L) if (!letters[ch].empty()) rec.letters[ch] = await letters[ch].toBlob();
    for (const w of words) rec.words.push({ id: w.id, word: w.word, png: w.glyph.empty() ? null : await w.glyph.toBlob() });
    try { await InkStore.save(rec); $("saved").textContent = "Saved on this device · nothing is uploaded"; }
    catch (err) { console.error(err); $("saved").textContent = "Couldn't save on this device (private browsing?)"; }
  }
  $("aname").oninput = () => { render(); changed(); };
  async function load() {
    const rec = await InkStore.load();
    if (rec) {
      $("aname").value = rec.name || "";
      for (const ch of L) if (rec.letters && rec.letters[ch]) await letters[ch].load(rec.letters[ch]);
      for (const w of rec.words || []) { const x = addWord(w.word || ""); if (w.png) await x.glyph.load(w.png); }
    }
    loading = false; render(); select({ kind: "letter", key: "a" }); scheduleFont();
  }

  // ---------- font download ----------
  $("dlTtf").onclick = async () => {
    if (!anything()) { say($("fontMsg"), "Draw at least one letter first."); return; }
    await fallbackReady;
    const { buf, drawn, words: nw } = InkFont.build(alphabet());
    download(new Blob([buf], { type: "font/ttf" }), fileName() + ".ttf");
    say($("fontMsg"), `Downloaded: ${drawn.length} letter${drawn.length === 1 ? "" : "s"}${nw ? `, ${nw} word symbol${nw > 1 ? "s" : ""}` : ""}`, 6000);
  };

  // ---------- paper template + scan ----------
  $("paperBtn").onclick = () => {
    const open = $("steps").hidden; $("steps").hidden = !open;
    $("paperBtn").setAttribute("aria-expanded", open); $("paperBtn").textContent = open ? "Hide ▴" : "Use paper ▾";
    if (open) Template.drawCanvas($("tpl"), name());
  };
  $("tplBtn").onclick = () => download(Template.pdf(name()), fileName() + "-template.pdf");
  $("upBtn").onclick = () => $("upFile").click();
  $("upFile").onchange = async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    const found = $("found"); found.className = "found"; found.textContent = "Reading the page…";
    let img;
    try { img = await createImageBitmap(f, { imageOrientation: "from-image" }); }
    catch (err) { found.className = "found bad"; found.textContent = "Couldn't open that image. Try a JPG or PNG photo."; return; }
    await new Promise(r => setTimeout(r, 30));
    const res = await Scan.read(img, N);
    // show the photo with the corners we found
    const cv = $("shotCv"), s = Math.min(1, 900 / Math.max(img.width, img.height));
    cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
    const c = cv.getContext("2d"); c.drawImage(img, 0, 0, cv.width, cv.height); $("shot").hidden = false;
    if (!res.ok) { found.className = "found bad"; found.textContent = "Couldn't find the 4 black corner squares. Take the photo again with the whole page in view, flat and in good light."; return; }
    const q = res.corners.map(([x, y]) => [x * s, y * s]);
    c.strokeStyle = css("--c1") || "#f60"; c.lineWidth = 3; c.beginPath();
    [q[0], q[1], q[3], q[2]].forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.stroke();
    const got = L.split("").filter(ch => res.letters[ch]);
    if (!got.length && !res.words.length) { found.className = "found bad"; found.textContent = "Found the page, but all boxes look empty. Use a darker pen, or more light."; return; }
    const over = got.filter(ch => !letters[ch].empty());
    if (over.length && !confirm(`The photo has ${over.length} letter${over.length > 1 ? "s" : ""} you already drew (${over.join(" ").toUpperCase()}). Replace them with the scanned ones?`)) {
      got.splice(0, got.length, ...got.filter(ch => letters[ch].empty()));
    }
    for (const ch of got) { letters[ch].snapshot(); letters[ch].setAlpha(res.letters[ch]); letters[ch].tidy(); scanned.add(ch); }
    let added = 0;
    for (const a of res.words) {
      let w = words.find(x => x.glyph.empty());
      if (!w) w = addWord();
      w.glyph.snapshot(); w.glyph.setAlpha(a); w.glyph.tidy(); added++;
    }
    found.className = "found";
    found.textContent = `Found all 4 corners${res.flipped ? " (the photo was upside down)" : ""} · ${got.length} letter${got.length === 1 ? "" : "s"}${added ? ` and ${added} word symbol${added > 1 ? "s" : ""}. Type each word under its symbol in Word symbols` : ""}. Fix anything on the pad.`;
    select(added && !got.length ? { kind: "word", key: words.find(w => !w.glyph.empty()).id } : { kind: "letter", key: got[0] || "a" });
    changed();
  };

  // ---------- save image / copy ----------
  $("saveImg").onclick = async () => {
    const text = $("src").value.trim(); if (!text) { say($("msg"), "Type something first."); return; }
    await document.fonts.ready;
    const fam = getComputedStyle($("out")).fontFamily, px = 64, pad = 56, maxW = 1400;
    const c = document.createElement("canvas").getContext("2d");
    c.font = `${px}px ${fam}`;
    const lines = [];
    for (const para of text.split("\n")) {
      let line = "";
      for (const wd of para.split(/ +/)) {
        const t = line ? line + " " + wd : wd;
        if (line && c.measureText(t).width > maxW - pad * 2) { lines.push(line); line = wd; } else line = t;
      }
      lines.push(line);
    }
    const lh = px * 1.45, W = Math.min(maxW, Math.max(480, Math.ceil(Math.max(...lines.map(l => c.measureText(l).width)) + pad * 2)));
    const cv = c.canvas; cv.width = W; cv.height = Math.ceil(lines.length * lh + pad * 2);
    c.fillStyle = css("--bg") || "#fff"; c.fillRect(0, 0, cv.width, cv.height);
    c.font = `${px}px ${fam}`; c.fillStyle = css("--c1") || "#000"; c.textBaseline = "alphabetic";
    lines.forEach((l, i) => c.fillText(l, pad, pad + i * lh + px));
    cv.toBlob(b => download(b, fileName() + ".png"), "image/png");
    say($("msg"), "Image saved");
  };
  $("copy").onclick = async () => {
    try { await navigator.clipboard.writeText($("src").value); say($("msg"), "Copied"); } catch (e) { say($("msg"), "Couldn't copy"); }
  };

  load();
})();
