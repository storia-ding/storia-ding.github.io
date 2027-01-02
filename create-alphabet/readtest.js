/* Readability test: can the scanner read this alphabet back?
 * Writes random words in the alphabet (each drawn letter several times, each word symbol a few
 * times), roughens them up the way a phone photo would (size, a slight tilt, blur, grain, grey
 * paper), reads them back with the same recognizer the alphabet's page uses (TT), lines the
 * answer up with what was written (edit distance), and tallies it. The result is told in plain
 * words: one overall number, a letter grid coloured by how often each letter came back right,
 * and the pairs that get mixed up most, each with a button to redraw one of them.
 * ReadTest.init({ build, select }) — build() → InkFont.build result, select(ch) opens a letter.
 */
(function () {
  const $ = id => document.getElementById(id);
  const L = "abcdefghijklmnopqrstuvwxyz", PER = 10, PER_WORD = 4;
  const rnd = n => Math.floor(Math.random() * n);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  let face = null, opts = null, running = false;

  // random words from the drawn letters, each letter PER times; each word symbol PER_WORD times
  function script(drawn, words) {
    const pool = shuffle([...drawn].flatMap(ch => Array(PER).fill(ch))), out = [];
    while (pool.length) {
      const n = Math.min(pool.length, 3 + rnd(4)); let w = pool.splice(0, n).join("");
      // never spell a word symbol by accident: that would turn into the symbol
      for (const s of words) while (w.includes(s)) w = shuffle([...w]).join("");
      out.push(w);
    }
    for (const s of words) for (let k = 0; k < PER_WORD; k++) out.splice(rnd(out.length + 1), 0, s);
    return out;
  }

  // one "photo": a few lines of words, roughened
  function photo(words, px) {
    const font = `${px}px "Alpha", "Patrick Hand"`, m = document.createElement("canvas").getContext("2d");
    m.font = font;
    const maxW = px * 13, space = px * .6, lines = [[]]; let x = 0;
    for (const w of words) {
      const ww = m.measureText(w).width;
      if (x && x + ww > maxW) { lines.push([]); x = 0; }
      lines[lines.length - 1].push(w); x += ww + space;
    }
    const lh = px * 1.75, W = Math.ceil(maxW + px * 2), H = Math.ceil(lines.length * lh + px * 1.4);
    const t = document.createElement("canvas"); t.width = W; t.height = H;
    const c = t.getContext("2d");
    c.font = font; c.fillStyle = "#1f1f22"; c.textBaseline = "alphabetic";
    lines.forEach((ws, i) => c.fillText(ws.join(" "), px, px * 1.15 + i * lh));
    // paper, tilt, blur
    const o = document.createElement("canvas"); o.width = W; o.height = H;
    const g = o.getContext("2d");
    g.fillStyle = "#efeae0"; g.fillRect(0, 0, W, H);
    g.translate(W / 2, H / 2); g.rotate((Math.random() * 2 - 1) * .025); g.translate(-W / 2, -H / 2);
    g.filter = `blur(${(Math.random() * .5 + .2) * px / 60}px)`; g.drawImage(t, 0, 0); g.filter = "none";
    g.setTransform(1, 0, 0, 1, 0, 0);
    // uneven light and grain
    const sh = g.createLinearGradient(0, 0, W, H); sh.addColorStop(0, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,0,0,.12)");
    g.fillStyle = sh; g.fillRect(0, 0, W, H);
    const im = g.getImageData(0, 0, W, H), d = im.data;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() + Math.random() - 1) * 26; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(im, 0, 0);
    return { cv: o, text: lines.map(ws => ws.join(" ")).join("\n") };
  }

  // What the recognizer came back with, one entry per character: its best guess (even where the
  // page would show ⍰), whether it was unsure, and the runner-up it was unsure against.
  function reading(r) {
    const c = [], low = [], alt = [];
    const push = (t, l, a) => { for (const ch of t) { c.push(ch); low.push(l); alt.push(a); } };
    r.lines.forEach((line, li) => {
      if (li) push("\n", false, "");
      line.forEach((w, wi) => { if (wi) push(" ", false, ""); for (const g of w) if (!g.mark) push(g.ch || "", !!g.low || !!g.unknown, g.alt || ""); });
    });
    return { c, low, alt };
  }

  // Line up what came back with what was written (edit distance) and tally letter by letter.
  // Word symbols are whole words in both texts; a word symbol counts as right if its word came back whole.
  function tally(truth, R, symbols, T) {
    const a = [...truth], b = R.c, n = a.length, m = b.length;
    const D = Array.from({ length: n + 1 }, (_, i) => { const r = new Uint16Array(m + 1); r[0] = i; return r; });
    for (let j = 0; j <= m; j++) D[0][j] = j;
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++)
      D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    const map = new Array(n).fill(-1); // where each written character came back (-1 = nowhere)
    let i = n, j = m;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && D[i][j] === D[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) { map[i - 1] = j - 1; i--; j--; }
      else if (i > 0 && D[i][j] === D[i - 1][j] + 1) { i--; }
      else j--;
    }
    let k = 0;
    for (const w of truth.split(/([ \n])/)) {
      if (w === " " || w === "\n" || !w) { k += w.length; continue; }
      if (symbols.includes(w)) {
        const s = T.words[w] || (T.words[w] = { n: 0, ok: 0 }); s.n++;
        if ([...w].every((ch, q) => map[k + q] >= 0 && b[map[k + q]] === ch && !R.low[map[k + q]])) s.ok++;
      } else for (let q = 0; q < w.length; q++) {
        const ch = w[q], s = T.letters[ch] || (T.letters[ch] = { n: 0, ok: 0, wrong: {}, unsure: {}, missed: 0 }); s.n++;
        const at = map[k + q];
        if (at < 0) { s.missed++; continue; }
        const got = b[at];
        if (got !== ch) s.wrong[got] = (s.wrong[got] || 0) + 1;            // read as another letter
        else if (R.low[at]) { const x = R.alt[at] || "?"; s.unsure[x] = (s.unsure[x] || 0) + 1; } // a ⍰ on the page
        else s.ok++;
      }
      k += w.length;
    }
  }

  async function run() {
    if (running) return; running = true;
    const go = $("rtGo"), msg = $("rtMsg"), out = $("rtOut");
    go.disabled = true; msg.textContent = "Getting ready…";
    try {
      const { buf, drawn, words } = opts.build();
      const letters = [...(drawn || "")].filter(ch => L.includes(ch));
      const symbols = (words || []).map(w => w.word || w).filter(w => /^[a-z]{2,24}$/.test(w));
      if (!letters.length && !symbols.length) { msg.textContent = "Draw a few letters first."; out.hidden = true; return; }
      const ff = new FontFace("Alpha", buf); await ff.load();
      if (face) document.fonts.delete(face); document.fonts.add(ff); face = ff;
      TT.setup({ words: symbols });
      const all = script(letters, symbols), T = { letters: {}, words: {} };
      const chunk = 14, sizes = [40, 56, 72, 96];
      for (let s = 0; s < all.length; s += chunk) {
        msg.textContent = `Reading… ${Math.round(s / all.length * 100)}%`;
        await new Promise(r => setTimeout(r, 0));
        const p = photo(all.slice(s, s + chunk), sizes[rnd(sizes.length)]);
        tally(p.text, reading(await TT.recognize(p.cv)), symbols, T);
      }
      msg.textContent = "";
      show(T, letters);
    } catch (e) { console.error(e); msg.textContent = "The test didn't run. Try again."; }
    finally { running = false; go.disabled = false; go.textContent = "Run again"; }
  }

  const pct = (ok, n) => Math.round(ok / n * 100);
  const band = r => r >= .9 ? "good" : r >= .7 ? "ok" : "bad";
  const glyph = ch => `<span class="rtg">${ch}</span>`;

  function show(T, letters) {
    let ok = 0, n = 0; for (const s of Object.values(T.letters)) { ok += s.ok; n += s.n; }
    const ws = Object.entries(T.words);
    const r = n ? ok / n : 1, p = Math.round(r * 100);
    const line = n ? (r >= .95 ? "Very easy to read back." : r >= .85 ? "Reads back well. A few letters sometimes get mixed up." : r >= .65 ? "Some letters are hard to tell apart. Redrawing them will help." : "Hard to read back. The red letters below get mixed up a lot.") : "";
    // mixed-up pairs, both directions together: read as the other one, or left unsure between the two
    const pairs = new Map();
    for (const [ch, s] of Object.entries(T.letters)) for (const [to, c] of [...Object.entries(s.wrong), ...Object.entries(s.unsure)]) {
      if (to.length !== 1 || !L.includes(to) || to === ch) continue;
      const key = [ch, to].sort().join(""), e = pairs.get(key) || { a: key[0], b: key[1], c: 0, by: {} };
      e.c += c; e.by[ch] = (e.by[ch] || 0) + c; pairs.set(key, e);
    }
    const top = [...pairs.values()].sort((x, y) => y.c - x.c).slice(0, 6);
    const cell = ch => {
      const s = T.letters[ch];
      if (!s) return `<button class="rtc none" data-ch="${ch}" title="${ch}: not drawn yet"><i>${ch}</i><b>–</b></button>`;
      const why = [...Object.entries(s.wrong).map(([k, c]) => `read as ${k} ${c}×`), ...Object.entries(s.unsure).map(([k, c]) => `unsure${L.includes(k) && k.length === 1 ? " (looks like " + k + ")" : ""} ${c}×`), ...(s.missed ? [`missed ${s.missed}×`] : [])].join(", ");
      return `<button class="rtc ${band(s.ok / s.n)}" data-ch="${ch}" title="${ch}: read right ${s.ok} of ${s.n}${why ? " · " + why : ""}">${glyph(ch)}<i>${ch}</i><b>${pct(s.ok, s.n)}%</b></button>`;
    };
    const pairHtml = top.length ? `<h3>These look alike</h3><ul class="rtpairs">` + top.map(e => {
      const tries = (T.letters[e.a]?.n || 0) + (T.letters[e.b]?.n || 0), worse = (e.by[e.a] || 0) >= (e.by[e.b] || 0) ? e.a : e.b;
      return `<li><span class="rtpair">${glyph(e.a)}<span>${e.a}</span><em>↔</em>${glyph(e.b)}<span>${e.b}</span></span><span class="rtwhy">Mixed up ${e.c} of ${tries} times: read as the other one, or shown with a question mark because they look so alike.</span><button class="btn" data-ch="${worse}">Redraw ${worse.toUpperCase()}</button></li>`;
    }).join("") + `</ul>` : (n ? `<p class="note">No two letters got mixed up.</p>` : "");
    const unclear = s => s.missed + Object.entries(s.unsure).filter(([k]) => !(k.length === 1 && L.includes(k))).reduce((t, [, c]) => t + c, 0);
    const lost = Object.entries(T.letters).filter(([, s]) => unclear(s) >= Math.max(2, s.n * .2)).map(([ch]) => ch);
    const lostHtml = lost.length ? `<p class="note">Sometimes not read at all, or only as a question mark: ${lost.map(c => `<b>${c}</b>`).join(", ")}. Strokes that are very thin, very small or far apart are easy to miss.</p>` : "";
    const wordHtml = ws.length ? `<h3>Word symbols</h3><ul class="rtwords">` + ws.map(([w, s]) =>
      `<li class="${band(s.ok / s.n)}">${glyph(w)}<span>${w}</span><b>${s.ok} of ${s.n}</b></li>`).join("") + `</ul>` : "";
    $("rtOut").innerHTML =
      (n ? `<p class="rtbig">Reads back right <b>${p}%</b> of the time</p><p class="rtline">${line}</p>` : "") +
      (n ? `<div class="rtgrid">${[...L].map(cell).join("")}</div><p class="note rtkey"><i class="good"></i>9 in 10 or better <i class="ok"></i>mostly <i class="bad"></i>often wrong · tap a letter to redraw it</p>` : "") +
      pairHtml + lostHtml + wordHtml +
      `<p class="note">Based on ${n} letters${ws.length ? ` and ${ws.reduce((t, [, s]) => t + s.n, 0)} word symbols` : ""} written at different sizes with a slight tilt and blur, like a phone photo. Results vary a little from run to run.</p>`;
    $("rtOut").hidden = false;
  }

  function init(o) {
    opts = o;
    $("rtGo").onclick = run;
    $("rtOut").addEventListener("click", e => {
      const b = e.target.closest("[data-ch]"); if (!b) return; opts.select(b.dataset.ch);
    });
  }
  window.ReadTest = { init, _test: { script, tally, photo, reading } };
})();
