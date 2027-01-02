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
  $("photo").onclick = () => Photo.open({ glyph, done() { drawPad(); refreshCur(); changed(); say($("padMsg"), "Traced. Undo brings back what was here."); } });
  ReadTest.init({
    build: () => ({ ...InkFont.build(alphabet()), words: words.filter(w => /^[a-z]{2,24}$/.test(w.word) && !w.glyph.empty()).map(w => w.word) }),
    select(ch) { select({ kind: "letter", key: ch }); $("studio").scrollIntoView({ behavior: "smooth", block: "start" }); },
  });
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
      fontSig = await sig(buf); shareState();
    } catch (err) { console.error("font build failed", err); }
  }
  // ---------- share link ----------
  // share: { id, sig, key } of the last published font; key = the edit key derived from its passphrase
  let share = null, fontSig = "";
  // a draft gets its ID when it starts, so a printed template and the link it is published under carry the same one
  let draftId = null;
  function sheetId() {
    if (share) return share.id;
    if (!draftId) { draftId = Share.newId(); if (!loading) save(); }
    return draftId;
  }
  const sig = async buf => [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf)).slice(0, 8)].map(v => v.toString(16).padStart(2, "0")).join("") + ":" + name();
  const shareUrl = id => new URL("../a/?id=" + id, location.href).href;
  // the address says what's in the editor: ?edit=ID while it's a shared alphabet, nothing for a new draft
  function syncUrl() {
    const u = new URL(location.href);
    if (share) u.searchParams.set("edit", share.id); else u.searchParams.delete("edit");
    if (u.href !== location.href) history.replaceState(null, "", u);
  }
  function shareState() {
    syncUrl(); savedNote(); editNote();
    if (share && !share.key) share.key = Share.savedKey(share.id);
    mineList();
    // one field: the passphrase for a new link, the current one if this browser has no key, or an optional new one
    const btn = $("pubBtn"), held = share && share.key, typed = $("pubPass").value.length > 0;
    $("passLabel").textContent = !share ? "Edit passphrase" : held ? "New passphrase (optional)" : "Passphrase for this link";
    $("pubPass").autocomplete = share && !held ? "current-password" : "new-password";
    $("pubPass").placeholder = held ? "Leave empty to keep the current one" : "At least 6 characters";
    $("passNote").textContent = !share
      ? "You'll need it to change this alphabet later, from any device. It can't be recovered, so keep it somewhere safe."
      : held ? "Type a new one only if you want to change it. The link stays the same; other phones and computers will ask for the new one next time."
      : "This browser doesn't hold the key for this link. Enter the passphrase you chose when you made it.";
    if (!share) { btn.textContent = "Publish and get a link"; btn.disabled = false; $("pubOut").hidden = true; return; }
    $("pubOut").hidden = false; $("pubUrl").value = $("pubOpen").href = shareUrl(share.id);
    const fresh = fontSig && share.sig === fontSig;
    const rekey = held && typed;
    btn.textContent = fresh ? (rekey ? "Change passphrase" : "All changes published") : rekey ? "Publish changes and new passphrase" : "Publish changes";
    btn.disabled = fresh && !rekey;
    $("pubNote").className = "note" + (fresh ? "" : " stale");
    $("pubNote").textContent = fresh
      ? "The link shows your latest version. Change anything here, then press Publish changes; the link stays the same. On another device, open the link and choose Edit this alphabet (it asks for the passphrase)."
      : "You've changed your alphabet since it was published. Press Publish changes so the link shows the new version (letters already sent will show the new symbols too).";
  }
  $("pubBtn").onclick = async () => {
    const msg = $("pubMsg"), btn = $("pubBtn"), pass = $("pubPass").value;
    if (!anything()) { say(msg, "Draw at least one letter first."); return; }
    const held = share && share.key;
    if ((!held || pass) && pass.length < 6) {
      say(msg, !share || held ? "Choose a passphrase of at least 6 characters." : "Enter this link's passphrase.", 6000); $("pubPass").focus(); return;
    }
    const newPass = held ? pass : "";
    btn.disabled = true; say(msg, "Publishing…", 0);
    try {
      await fallbackReady;
      const { buf, drawn } = InkFont.build(alphabet());
      const data = { name: name(), ttf: buf, drawn: drawn.join(""), words: words.filter(w => w.word.length > 1 && !w.glyph.empty()).map(w => w.word) };
      const s = await sig(buf);
      let id = share && share.id, key = share && share.key, made = false;
      if (id) {
        try {
          if (!key) key = (await Share.unlock(id, pass)).key;
          key = (await Share.update(id, data, key, newPass)).key;
        } catch (err) {
          const code = err.code || "";
          // a rejected stored key: the link is gone, or the key no longer matches
          const gone = code === "not-found" || (code === "permission-denied" && !(await Share.get(id)));
          if (code === "wrong-passphrase" || (code === "permission-denied" && !gone)) {
            share.key = null; Share.forgetKey(id); shareState(); changed(); btn.disabled = false;
            say(msg, "That passphrase doesn't match this link.", 8000); $("pubPass").select(); return;
          }
          if (!gone) throw err;
          Share.drop(id); share = null; shareState(); changed();
          say(msg, "That link no longer exists. Choose a passphrase to create a new one.", 10000); $("pubPass").focus(); return;
        }
      }
      if (!id) { ({ id, key } = await Share.publish(data, pass, draftId)); made = true; draftId = null; }
      share = { id, sig: s, key }; fontSig = s; $("pubPass").value = ""; Share.rememberKey(id, key); Share.remember(id, data.name); shareState(); changed();
      window.track(made ? "alphabet_publish" : "alphabet_update", { alphabet_id: id, letters: drawn.length, new_passphrase: !!newPass });
      say(msg, made ? "Published. Here's your link" : newPass ? "Published · passphrase changed" : "Changes published", newPass ? 8000 : 3500);
      if (made) $("pubUrl").select();
    } catch (err) {
      console.error(err); btn.disabled = false;
      say(msg, "Couldn't reach the server. Check your connection and try again.", 8000);
    }
  };

  // open an alphabet shared from another device: its font goes back into the editor, letter by letter
  async function renderExact(family, text, g) {   // one em = the N×N square, baseline at 75%: the exact inverse of InkFont
    const c = g.ctx; c.save(); c.clearRect(0, 0, N, N);
    let px = N; c.font = `${px}px "${family}"`;
    let m = c.measureText(text), w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    if (w > N * .96) { px *= N * .96 / w; c.font = `${px}px "${family}"`; m = c.measureText(text); }
    c.fillStyle = "#000"; c.textBaseline = "alphabetic";
    c.fillText(text, N / 2 - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, N * .75);
    c.restore(); g.version++;
  }
  // put a shared alphabet's font back into the editor, letter by letter (replaces what's there)
  async function loadShared(d) {
    const fam = "Shared" + Date.now(), ff = new FontFace(fam, d.ttf);
    await ff.load(); document.fonts.add(ff);
    await document.fonts.load(`${N}px "${fam}"`, "abcdefghijklmnopqrstuvwxyz");
    loading = true;
    try {
      $("aname").value = d.name;
      for (const ch of L) { letters[ch].clear(); scanned.delete(ch); if (d.drawn.includes(ch)) await renderExact(fam, ch, letters[ch]); }
      words.forEach(w => w.row.remove()); words = [];
      for (const word of d.words) { const x = addWord(word); await renderExact(fam, word, x.glyph); }
    } finally { document.fonts.delete(ff); loading = false; }
    render(); refreshAll(); select({ kind: "letter", key: "a" });
    share = { id: d.id, key: d.key, sig: null }; Share.remember(d.id, d.name);
    await updateFont(); share.sig = fontSig; shareState(); changed();
  }
  // the notice above the editor: which shared alphabet this is, or a one-off message from ?edit
  let noteMsg = "";
  function editNote() {
    const n = $("editNote");
    if (share) n.innerHTML = `You're editing <b>${esc(name())}</b>, an alphabet you've already shared. Your changes are saved on this device; press <a href="#share">Publish changes</a> to put them on the link, which stays the same. <a href="../a/?id=${share.id}">Back to the alphabet</a><br>Want to make a different one? <a href="#" data-new>Start a new alphabet</a>`;
    else if (noteMsg) n.innerHTML = noteMsg;
    n.hidden = !share && !noteMsg;
  }
  // ?edit=ID, from "Edit this alphabet" on the alphabet's page (which checked the passphrase and left the key here)
  async function openForEdit(id) {
    const key = Share.savedKey(id);
    const tell = html => { noteMsg = html; shareState(); };
    const back = `<a href="../a/?id=${id}">Back to the alphabet</a>`;
    if (!share && id === draftId) { shareState(); return; }   // this device's own draft, not published yet
    if (share && share.id === id) {            // this browser made it: keep the original drawings
      if (!share.key && key) share.key = key;
      shareState();
    } else {
      if (!key) {
        const live = await Share.get(id).catch(() => true);
        if (live) { tell(`To edit this alphabet, open it and choose <b>Edit this alphabet</b>. ${back}`); return; }
        // not published and not on this device: most likely a sheet from a printed batch, so start it here
        if (!(await newAlphabet(id))) { tell(`Kept ${esc(name())}. Open the sheet's QR code again to start its alphabet.`); return; }
        tell(`This sheet's alphabet is new. Name it, draw in the boxes or upload a photo of the sheet, then publish it to keep it.`);
        window.track("alphabet_sheet_claim", { alphabet_id: id });
        return;
      }
      let d;
      try { d = await Share.open(id, key); }
      catch (err) {
        if (err.code === "wrong-passphrase") Share.forgetKey(id);
        if (err.code === "not-found") Share.drop(id);
        tell(err.code === "not-found" ? `There's no alphabet under that link any more. ${back}` : err.code === "wrong-passphrase" ? `This browser's key for that alphabet no longer works. Open it and enter the passphrase again. ${back}` : `Couldn't reach the server. Reload to try again.`);
        return;
      }
      // the font may not be built yet right after the page loads, so sign what's in the editor now
      const now = share && anything() ? (await fallbackReady, await sig(InkFont.build(alphabet()).buf)) : "";
      const was = name(), unsaved = share ? share.sig !== now : anything();
      const q = share
        ? `Open ${d.name}? Your unpublished changes to ${was} will be lost; its link keeps the last version you published.`
        : `Open ${d.name}? This clears ${was}, which isn't published anywhere, so its drawings will be gone. Download the font first if you want to keep it.`;
      if (unsaved && !confirm(q)) { tell(`Kept ${esc(was)}. ${back}`); return; }
      await loadShared(d);
    }
    noteMsg = ""; shareState();
    window.track("alphabet_edit_open", { alphabet_id: id });
  }
  // the alphabets this browser has published or opened for editing; the editor holds one at a time
  function mineList() {
    const l = Share.mine(), box = $("mine");
    if (!l.length) { box.hidden = true; return; }
    const cur = share && share.id, open = !$("mineMenu") || $("mineMenu").hidden ? false : true;
    if (cur && !(l.find(a => a.id === cur) || {}).name) Share.remember(cur, name(), false);
    const label = cur ? name() : anything() ? name() + " · draft" : "New alphabet";
    const items = [];
    if (!cur && anything()) items.push(`<li><button type="button" role="menuitemradio" aria-checked="true" data-pick="">${esc(name())}<small>draft, not published</small></button></li>`);
    for (const a of l) {
      const me = a.id === cur;
      items.push(`<li><button type="button" role="menuitemradio" aria-checked="${me}" data-pick="${me ? "" : a.id}">${esc(me ? name() : a.name || a.id)}${me ? "<small>editing</small>" : ""}</button></li>`);
    }
    items.push(`<li class="sep" role="separator"></li><li><button type="button" role="menuitem" class="add" data-pick="+new">+ New alphabet</button></li>`);
    box.innerHTML = `<span id="mineLbl">Your alphabets on this device</span>`
      + `<div class="pick"><button type="button" id="mineBtn" aria-haspopup="menu" aria-expanded="${open}" aria-labelledby="mineLbl mineBtn">${esc(label)}</button>`
      + `<ul class="menu" id="mineMenu" role="menu" aria-labelledby="mineLbl"${open ? "" : " hidden"}>${items.join("")}</ul></div>`;
    box.hidden = false;
  }
  const menuItems = () => [...$("mineMenu").querySelectorAll("button")];
  function menu(show, focusFirst) {
    const m = $("mineMenu"); if (!m) return;
    m.hidden = !show; $("mineBtn").setAttribute("aria-expanded", show);
    if (show) { const it = menuItems(), c = it.find(b => b.getAttribute("aria-checked") === "true"); (focusFirst || !c ? it[0] : c).focus(); }
  }
  $("mine").addEventListener("click", async e => {
    if (e.target.closest("#mineBtn")) { menu($("mineMenu").hidden); return; }
    const b = e.target.closest("[data-pick]"); if (!b) return;
    const v = b.dataset.pick; menu(false); $("mineBtn").focus();
    if (v === "+new") await newAlphabet();
    else if (v) { clearTimeout(saveT); await save(); await openForEdit(v); }
  });
  $("mine").addEventListener("keydown", e => {
    const m = $("mineMenu"); if (!m) return;
    if (e.target.id === "mineBtn" && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); menu(true); return; }
    if (m.hidden) return;
    const it = menuItems(), i = it.indexOf(document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); menu(false); $("mineBtn").focus(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); it[(i + 1) % it.length].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); it[(i - 1 + it.length) % it.length].focus(); }
    else if (e.key === "Home") { e.preventDefault(); it[0].focus(); }
    else if (e.key === "End") { e.preventDefault(); it[it.length - 1].focus(); }
    else if (e.key === "Tab") menu(false);
  });
  document.addEventListener("pointerdown", e => { if ($("mineMenu") && !$("mineMenu").hidden && !e.target.closest("#mine .pick")) menu(false); });
  // one alphabet in the editor at a time; shared ones stay online and reopen from the list or their own page
  document.addEventListener("click", e => { if (e.target.closest("[data-new]")) { e.preventDefault(); newAlphabet(); } });
  async function newAlphabet(id) {
    if (anything() || share) {
      const was = name();
      const q = share
        ? `Start a new alphabet? This clears the editor. ${was} stays online at its link, and you can edit it again from its page with Edit this alphabet.`
        : `Start a new alphabet? This clears the editor, and ${was} isn't shared anywhere, so its drawings will be gone. Download the font first if you want to keep it.`;
      if (!confirm(q)) return false;
    }
    loading = true;
    for (const ch of L) { letters[ch].clear(); scanned.delete(ch); }
    words.forEach(w => w.row.remove()); words = [];
    $("aname").value = ""; share = null; draftId = typeof id === "string" ? id : Share.newId(); noteMsg = ""; $("pubPass").value = ""; say($("pubMsg"), "");
    loading = false; render(); refreshAll(); select({ kind: "letter", key: "a" }); shareState(); changed();
    scrollTo({ top: 0, behavior: "smooth" }); $("aname").focus();
    return true;
  }
  const esc = t => t.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  $("pubPass").addEventListener("input", () => { if (share) shareState(); });
  $("pubCopy").onclick = async () => {
    try { await navigator.clipboard.writeText($("pubUrl").value); say($("pubMsg"), "Copied"); } catch (e) { $("pubUrl").select(); say($("pubMsg"), "Select and copy the link by hand"); }
  };
  if (Share.preview) $("share").querySelector("p").insertAdjacentHTML("beforeend", " <b>Preview mode:</b> links open only in this browser.");

  function render() { $("out").textContent = $("src").value; $("nameOut").textContent = $("aname").value.trim() || "your alphabet"; }
  $("src").oninput = render;

  // ---------- storage ----------
  let saveT = 0, loading = true;
  function changed() { scheduleFont(); if (loading) return; clearTimeout(saveT); saveT = setTimeout(save, 800); }
  const savedNote = () => {
    $("saved").innerHTML = share ? "Saved on this device · the link shows them once you press Publish changes"
      : "Saved on this device · nothing is uploaded" + (anything() ? ' · <a href="#" data-new>Start over</a>' : "");
  };
  async function save() {
    const rec = { name: $("aname").value, letters: {}, words: [], share, draftId };
    for (const ch of L) if (!letters[ch].empty()) rec.letters[ch] = await letters[ch].toBlob();
    for (const w of words) rec.words.push({ id: w.id, word: w.word, png: w.glyph.empty() ? null : await w.glyph.toBlob() });
    try { await InkStore.save(rec); savedNote(); }
    catch (err) { console.error(err); $("saved").textContent = "Couldn't save on this device (private browsing?)"; }
  }
  $("aname").oninput = () => { render(); changed(); };   // the name is part of the font, so it re-signs too
  async function load() {
    const rec = await InkStore.load();
    if (rec) {
      $("aname").value = rec.name || ""; share = rec.share || null; draftId = rec.draftId || null;
      for (const ch of L) if (rec.letters && rec.letters[ch]) await letters[ch].load(rec.letters[ch]);
      for (const w of rec.words || []) { const x = addWord(w.word || ""); if (w.png) await x.glyph.load(w.png); }
    }
    loading = false; render(); select({ kind: "letter", key: "a" }); scheduleFont();
    const edit = new URLSearchParams(location.search).get("edit");
    if (edit && /^[A-Za-z0-9]{8}$/.test(edit)) await openForEdit(edit); else shareState();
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
    if (open) Template.drawCanvas($("tpl"), name(), sheetId());
  };
  $("tplBtn").onclick = () => download(Template.pdf(name(), sheetId()), fileName() + "-template.pdf");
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
    // the barcode says which alphabet the sheet was printed for
    let other = "";
    if (res.id && res.id !== sheetId()) {
      const mine = Share.mine().find(a => a.id === res.id);
      if (mine && confirm(`This sheet was printed for ${mine.name || "another of your alphabets"}. Open that alphabet and add the scan there?`)) {
        await save(); await openForEdit(res.id);
        if (!share || share.id !== res.id) { found.className = "found bad"; found.textContent = "Didn't switch alphabets, so nothing was added. Upload the photo again to add it here."; return; }
      } else other = " · this sheet was printed for a different alphabet";
    }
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
    found.textContent = `Found all 4 corners${res.flipped ? " (the photo was upside down)" : ""} · ${got.length} letter${got.length === 1 ? "" : "s"}${added ? ` and ${added} word symbol${added > 1 ? "s" : ""}. Type each word under its symbol in Word symbols` : ""}${other}. Fix anything on the pad.`;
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
