/* Image recognizer for a shared alphabet (adapted from Trish Script's) — runs fully in the browser.
 * Templates come from the alphabet's own font ("Alpha", with Patrick Hand for undrawn letters),
 * plus one template per word symbol, so a word symbol reads back as the whole word.
 * Call TT.setup({ words, tuned }) before the first recognize(). Size limits adapt to the alphabet,
 * since hand-drawn letters can be small or thin in ways Trish Script's never are; tuned: true keeps
 * the fixed limits hand-tuned for Trish Script instead (every symbol about 0.95 of a line tall).
 * Steps: grayscale → Otsu threshold → split lines (row projection) → split columns
 * (column projection) → dynamic programming picks how to group column pieces into
 * glyphs (a glyph may have up to 3 separate strokes side by side) by matching each
 * group against templates rendered from the font. Exposed as window.TT.
 */
(function () {
  const FONT = '"Alpha", "Patrick Hand"';
  const LETTERS = "abcdefghijklmnopqrstuvwxyz";
  let WORDS = [], TUNED = false;
  // limits, measured from the templates in ready(): relative to the tallest line the alphabet can make
  const lim = { thin: 0.2, smallH: 0.3, smallW: 0.35, maxW: 2.6, pieces: 3 };
  const S = 32;           // feature grid size
  const MAX_SIDE = 1600;  // downscale big photos first
  let templates = null;

  // ---- feature: crop of a binary mask → S×S blurred, zero-mean, unit-norm vector
  function feature(mask, W, x0, y0, w, h) {
    const f = new Float32Array(S * S);
    const pad = 3, inner = S - 2 * pad;
    const scale = Math.max(w, h) / inner;          // source px per target px
    const ox = (S - w / scale) / 2, oy = (S - h / scale) / 2;
    for (let ty = 0; ty < S; ty++) {
      for (let tx = 0; tx < S; tx++) {
        const sx0 = x0 + (tx - ox) * scale, sy0 = y0 + (ty - oy) * scale;
        const sx1 = sx0 + scale, sy1 = sy0 + scale;
        let a = Math.floor(sx0), b = Math.ceil(sx1), c = Math.floor(sy0), d = Math.ceil(sy1);
        a = Math.max(a, x0); c = Math.max(c, y0); b = Math.min(b, x0 + w); d = Math.min(d, y0 + h);
        if (b <= a || d <= c) continue;
        let sum = 0, n = 0;
        for (let y = c; y < d; y++) { const r = y * W; for (let x = a; x < b; x++) { sum += mask[r + x]; n++; } }
        f[ty * S + tx] = sum / n;
      }
    }
    return normalize(blur(blur(f)));
  }
  function blur(f) {
    const o = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const yy = y + dy, xx = x + dx;
        if (yy >= 0 && yy < S && xx >= 0 && xx < S) { s += f[yy * S + xx]; n++; }
      }
      o[y * S + x] = s / n;
    }
    return o;
  }
  function normalize(f) {
    let m = 0; for (const v of f) m += v; m /= f.length;
    let n = 0; for (let i = 0; i < f.length; i++) { f[i] -= m; n += f[i] * f[i]; }
    n = Math.sqrt(n) || 1; for (let i = 0; i < f.length; i++) f[i] /= n;
    return f;
  }
  function dot(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }

  // ---- templates from the font itself
  function buildTemplates() {
    const px = 120, cv = document.createElement("canvas");
    cv.width = px * 2; cv.height = px * 1.6;
    const x = cv.getContext("2d", { willReadFrequently: true });
    const out = [];
    for (const ch of [...LETTERS, ...WORDS]) {
      cv.width = ch.length > 1 ? Math.round(px * (2 + ch.length * 0.8)) : px * 2;
      x.clearRect(0, 0, cv.width, cv.height);
      x.font = `${px}px ${FONT}`; x.fillStyle = "#000"; x.textBaseline = "alphabetic";
      x.fillText(ch, px * 0.3, px * 1.2);
      const d = x.getImageData(0, 0, cv.width, cv.height).data, W = cv.width, H = cv.height;
      const mask = new Uint8Array(W * H);
      let x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (let i = 0; i < W * H; i++) if (d[i * 4 + 3] > 110) {
        mask[i] = 1; const xx = i % W, yy = (i / W) | 0;
        if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy;
      }
      const w = x1 - x0 + 1, h = y1 - y0 + 1;
      // how many separate pieces (column runs) the symbol has: only those may be read from several pieces
      let pieces = 0, on = false;
      for (let xx = x0; xx <= x1 + 1; xx++) {
        let ink = false; if (xx <= x1) for (let yy = y0; yy <= y1; yy++) if (mask[yy * W + xx]) { ink = true; break; }
        if (ink && !on) pieces++; on = ink;
      }
      if (x1 < 0) continue;              // nothing drawn for this one
      out.push({ ch, f: feature(mask, W, x0, y0, w, h), ar: w / h, hr: h / px, wr: w / px, top: y0 / px, bot: (y1 + 1) / px, pieces });
    }
    // the span a full line of this alphabet covers, and each symbol's share of it
    const top = Math.min(...out.map(t => t.top)), bot = Math.max(...out.map(t => t.bot)), span = bot - top;
    for (const t of out) { t.hl = (t.bot - t.top) / span; t.wl = t.wr / span; }
    if (TUNED) { for (const t of out) t.hl = 0.95; Object.assign(lim, { thin: 0.2, smallH: 0.3, smallW: 0.35, maxW: 2.6, pieces: 3 }); return out; }
    const minH = Math.min(...out.map(t => t.hl)), minW = Math.min(...out.map(t => t.wl));
    lim.thin = Math.min(0.2, minW * 0.6);
    lim.smallH = Math.min(0.3, minH * 0.6); lim.smallW = Math.min(0.35, minW * 0.9);
    lim.maxW = Math.max(2.6, Math.max(...out.map(t => t.wl)) * 1.3);
    lim.pieces = Math.min(8, Math.max(3, ...out.map(t => t.pieces)));
    return out;
  }
  function setup(o) { WORDS = (o && o.words || []).filter(w => /^[a-z]{2,24}$/.test(w)); TUNED = !!(o && o.tuned); templates = null; }
  async function ready() {
    if (templates) return;
    await document.fonts.load(`120px ${FONT}`, LETTERS + WORDS.join(""));
    templates = buildTemplates();
  }

  // ---- binarize: returns {mask, W, H}
  function binarize(src) {
    let W = src.width, H = src.height;
    const k = Math.min(1, MAX_SIDE / Math.max(W, H));
    W = Math.max(1, Math.round(W * k)); H = Math.max(1, Math.round(H * k));
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const x = cv.getContext("2d", { willReadFrequently: true });
    x.fillStyle = "#fff"; x.fillRect(0, 0, W, H);       // transparent PNGs → white paper
    x.drawImage(src, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data;
    const g = new Uint8Array(W * H), hist = new Uint32Array(256);
    for (let i = 0; i < W * H; i++) {
      const v = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000 | 0;
      g[i] = v; hist[v]++;
    }
    // Otsu
    const total = W * H; let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sB = 0, wB = 0, best = 0, t = 128;
    for (let i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue; const wF = total - wB; if (!wF) break;
      sB += i * hist[i]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2;
      if (v > best) { best = v; t = i; }
    }
    const mask = new Uint8Array(W * H); let ink = 0;
    for (let i = 0; i < W * H; i++) if (g[i] <= t) { mask[i] = 1; ink++; }
    if (ink > total / 2) for (let i = 0; i < W * H; i++) mask[i] ^= 1;   // light ink on dark
    stripRules(mask, W, H);
    return { mask, W, H, scale: k };
  }

  // lined paper: erase long horizontal ink runs (ruled lines) so they don't glue
  // text lines together or turn into strokes. Symbols are never this wide.
  function stripRules(mask, W, H) {
    const min = Math.max(120, W * 0.5);
    for (let y = 0; y < H; y++) {
      const r = y * W; let s = -1;
      for (let x = 0; x <= W; x++) {
        const on = x < W && mask[r + x];
        if (on && s < 0) s = x;
        else if (!on && s >= 0) { if (x - s >= min) mask.fill(0, r + s, r + x); s = -1; }
      }
    }
  }

  function runs(arr, min) {           // [start,end) runs where arr[i] >= min
    const r = []; let s = -1;
    for (let i = 0; i <= arr.length; i++) {
      const on = i < arr.length && arr[i] >= min;
      if (on && s < 0) s = i; else if (!on && s >= 0) { r.push([s, i]); s = -1; }
    }
    return r;
  }

  function findLines(mask, W, H) {
    const rows = new Uint32Array(H);
    for (let y = 0; y < H; y++) { let c = 0; const r = y * W; for (let x = 0; x < W; x++) c += mask[r + x]; rows[y] = c; }
    let rs = runs(rows, 1).filter(([a, b]) => b - a >= 2);
    if (!rs.length) return [];
    // merge runs split by small vertical gaps (strokes above/below the body)
    const hs = rs.map(([a, b]) => b - a).sort((a, b) => a - b), med = hs[hs.length >> 1];
    const merged = [rs[0].slice()];
    for (let i = 1; i < rs.length; i++) {
      const last = merged[merged.length - 1];
      if (rs[i][0] - last[1] < med * 0.25) last[1] = rs[i][1]; else merged.push(rs[i].slice());
    }
    const maxH = Math.max(...merged.map(([a, b]) => b - a));
    return merged.filter(([a, b]) => b - a >= Math.max(6, maxH * 0.25));
  }

  function tightRows(mask, W, xa, xb, ya, yb) {
    let t = -1, b = -1;
    for (let y = ya; y < yb; y++) { const r = y * W; for (let x = xa; x < xb; x++) if (mask[r + x]) { if (t < 0) t = y; b = y; break; } }
    return t < 0 ? null : [t, b + 1];
  }

  function classify(mask, W, xa, xb, ya, yb, lineH, k = 1) {
    const tr = tightRows(mask, W, xa, xb, ya, yb); if (!tr) return null;
    const w = xb - xa, h = tr[1] - tr[0];
    const f = feature(mask, W, xa, tr[0], w, h), ar = w / h;
    let best = null, second = Infinity, alt = "";
    for (const t of templates) {
      if (t.pieces < k) continue;
      const cost = (1 - dot(f, t.f)) + 0.35 * Math.abs(Math.log(ar / t.ar)) + 0.25 * Math.abs(Math.log((h / lineH) / t.hl));
      if (!best || cost < best.cost) { if (best && best.cost < second) { second = best.cost; alt = best.ch; } best = { ch: t.ch, cost }; }
      else if (cost < second) { second = cost; alt = t.ch; }
    }
    if (!best) return null;
    // alt: the runner-up, so a readability test can say which symbol this one is mistaken for
    return { ch: best.ch, alt, cost: best.cost, margin: second - best.cost, x: xa, y: tr[0], w, h };
  }

  // Guess a punctuation mark from where a piece sits on the line and how it's built
  // (one blob or two stacked ones). Works for typed and hand-drawn marks; "" = unknown.
  function punct(mask, W, xa, xb, tr, ya, lineH) {
    const w = xb - xa, h = tr[1] - tr[0], top = (tr[0] - ya) / lineH, bot = (tr[1] - ya) / lineH;
    const blobs = [];                       // vertical runs of ink inside the piece
    let s = -1;
    for (let y = tr[0]; y <= tr[1]; y++) {
      let ink = false; if (y < tr[1]) for (let x = xa; x < xb; x++) if (mask[y * W + x]) { ink = true; break; }
      if (ink && s < 0) s = y; else if (!ink && s >= 0) { blobs.push([s, y]); s = -1; }
    }
    const small = h < lineH * lim.smallH && w < lineH * lim.smallW;
    if (blobs.length >= 2) {
      const up = blobs[0], lo = blobs[blobs.length - 1], uh = up[1] - up[0], lh = lo[1] - lo[0];
      if (uh > lh * 2.2) return w < lineH * 0.25 ? "!" : "?";      // a stroke over a dot
      if (w < lineH * 0.25 && uh < lineH * 0.2) return lh > uh * 1.4 ? ";" : ":";
      return "";
    }
    if (h > lineH * 0.8 && w < h * 0.45) return bracket(mask, W, xa, xb, tr);
    if (bot < 0.5 && w < lineH * 0.3 && h < lineH * 0.45) return "'";
    if (h < lineH * 0.15 && w > h * 1.8 && w < lineH * 0.6 && top > 0.3 && bot < 0.85) return "-";
    if (!small) return "";
    if (top > 0.55) return h > w * 1.4 ? "," : ".";
    return "";
  }

  // A tall, narrow piece is a bracket. Which one, from the middle of its stroke at a few heights:
  // "(" bows smoothly, "[" has flat ends as wide as the piece, "{" kinks out at the middle.
  function bracket(mask, W, xa, xb, tr) {
    const w = xb - xa, h = tr[1] - tr[0];
    const at = f => { const y = Math.round(tr[0] + f * (h - 1)); let l = -1, r = -1;
      for (let x = xa; x < xb; x++) if (mask[y * W + x]) { if (l < 0) l = x; r = x; }
      return l < 0 ? null : { c: ((l + r) / 2 - xa) / w, wd: (r - l + 1) / w }; };
    const t = at(0.04), b = at(0.96), r2 = at(0.2), r35 = at(0.35), m = at(0.5);
    if (!t || !b || !r2 || !r35 || !m) return "";
    const open = m.c < (t.c + b.c) / 2;
    if (Math.abs(m.c - r35.c) > 0.2 && Math.abs(r35.c - r2.c) < 0.15) return open ? "{" : "}";
    if (t.wd > 0.8 && b.wd > 0.8 && Math.abs(r2.c - m.c) < 0.1) return open ? "[" : "]";
    return open ? "(" : ")";
  }

  // Punctuation isn't part of the script and is drawn in another font. Symbols are never thinner than
  // ~0.3 of a line ("!", "|", "-" are), and a piece that matches nothing well may be skipped at a cost.
  const SKIP = 0.3, THIN = 0.2, BRACKET = 0.2;
  const LOW_COST = 0.3, LOW_MARGIN = 0.08, UNSURE = "\u2370";   // ⍰
  function readWord(mask, W, segs, ya, yb, lineH) {
    const n = segs.length, dp = new Array(n + 1).fill(Infinity), back = new Array(n + 1);
    dp[0] = 0;
    for (let i = 1; i <= n; i++) {
      if (segs[i - 1].forced) { dp[i] = dp[i - 1]; back[i] = { k: 1, g: null, mark: segs[i - 1].mark }; continue; }
      for (let k = 1; k <= lim.pieces && k <= i; k++) {
        if (segs[i - k].forced) break;
        const xa = segs[i - k][0], xb = segs[i - 1][1];
        if (xb - xa > lineH * lim.maxW) break;          // too wide for one glyph
        const g = classify(mask, W, xa, xb, ya, yb, lineH, k); if (!g || !isFinite(g.cost)) continue;
        const c = dp[i - k] + g.cost;
        if (c < dp[i]) { dp[i] = c; back[i] = { k, g }; }
      }
      const br = segs[i - 1].bracket;
      if (br && dp[i - 1] + BRACKET < dp[i]) { dp[i] = dp[i - 1] + BRACKET; back[i] = { k: 1, g: null, mark: br }; }
      // or skip this piece: punctuation (! ? ; …) is in another font and matches no symbol well
      if (dp[i - 1] + SKIP < dp[i]) { dp[i] = dp[i - 1] + SKIP; back[i] = { k: 1, g: null, mark: segs[i - 1].mark }; }
    }
    const out = []; let i = n;
    while (i > 0 && back[i]) {
      if (back[i].g) out.unshift(back[i].g);
      else if (back[i].mark) out.unshift({ ch: back[i].mark, mark: true });
      else {                                   // a piece we couldn't read: keep its place as unsure
        const sg = segs[i - 1], tr = tightRows(mask, W, sg[0], sg[1], ya, yb);
        if (tr) out.unshift({ ch: "", cost: 0.6, margin: 0, unknown: true, x: sg[0], y: tr[0], w: sg[1] - sg[0], h: tr[1] - tr[0] });
      }
      i -= back[i].k;
    }
    return out;
  }

  /** recognize(source) → { text, lines:[[word:[glyph]]], glyphs, confidence, scale } */
  async function recognize(src) {
    await ready();
    const { mask, W, H, scale } = binarize(src);
    const lines = [], all = [];
    for (const [ya, yb] of findLines(mask, W, H)) {
      const lineH = yb - ya, cols = new Uint32Array(W);
      for (let y = ya; y < yb; y++) { const r = y * W; for (let x = 0; x < W; x++) cols[x] += mask[r + x]; }
      let segs = runs(cols, 1);
      // drop specks
      segs = segs.filter(([a, b]) => { let s = 0; for (let x = a; x < b; x++) s += cols[x]; return s >= lineH * lineH * 0.004 + 2; });
      // punctuation: small or thin pieces are never symbols (every symbol is nearly a full line tall
      // and at least ~0.3 of a line wide); read them as marks instead
      segs = segs.map(sg => {
        const tr = tightRows(mask, W, sg[0], sg[1], ya, yb); if (!tr) return null;
        const w = sg[1] - sg[0], h = tr[1] - tr[0];
        sg.mark = punct(mask, W, sg[0], sg[1], tr, ya, lineH);
        // a bracket looks like a narrow full-height symbol (p, x…): let the reader weigh both
        sg.bracket = /[()[\]{}]/.test(sg.mark) ? sg.mark : "";
        if (sg.bracket) sg.mark = "";
        sg.forced = !!sg.mark || (h < lineH * lim.smallH && w < lineH * lim.smallW) || w < lineH * lim.thin;
        return sg;
      }).filter(Boolean);
      if (!segs.length) continue;
      const words = []; let cur = [segs[0]];
      for (let i = 1; i < segs.length; i++) {
        if (segs[i][0] - segs[i - 1][1] > lineH * 0.35) { words.push(cur); cur = []; }
        cur.push(segs[i]);
      }
      words.push(cur);
      const lw = words.map(ws => readWord(mask, W, ws, ya, yb, lineH)).filter(w => w.length);
      // unsure: costly match, or a close second best. Shown as ⍰ so the reader knows where to look.
      lw.flat().forEach(g => { if (!g.mark) { g.low = g.cost > LOW_COST || g.margin < LOW_MARGIN; all.push(g); } });
      if (lw.length) lines.push(lw);
    }
    const text = lines.map(l => l.map(w => w.map(g => g.low ? UNSURE : g.ch).join("").replace(/''/g, '"')).join(" ")).join("\n");
    const confidence = all.length ? Math.max(0, Math.min(1, 1 - all.reduce((s, g) => s + g.cost, 0) / all.length / 0.6)) : 0;
    const inv = 1 / scale;
    all.forEach(g => { g.x *= inv; g.y *= inv; g.w *= inv; g.h *= inv; });
    return { text, lines, glyphs: all, confidence };
  }

  window.TT = { setup, ready, recognize, LETTERS, FONT, UNSURE };
})();
