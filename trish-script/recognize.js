/* Trish Script image recognizer — runs fully in the browser, nothing is uploaded.
 * Steps: grayscale → Otsu threshold → split lines (row projection) → split columns
 * (column projection) → dynamic programming picks how to group column pieces into
 * glyphs (a glyph may have up to 3 separate strokes side by side) by matching each
 * group against templates rendered from the font. Exposed as window.TT.
 */
(function () {
  const FONT = "Trish Script";
  const LETTERS = "abcdefghijklmnopqrstuvwxyz";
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
    for (const ch of LETTERS) {
      x.clearRect(0, 0, cv.width, cv.height);
      x.font = `${px}px "${FONT}"`; x.fillStyle = "#000"; x.textBaseline = "alphabetic";
      x.fillText(ch, px * 0.3, px * 1.2);
      const d = x.getImageData(0, 0, cv.width, cv.height).data, W = cv.width, H = cv.height;
      const mask = new Uint8Array(W * H);
      let x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (let i = 0; i < W * H; i++) if (d[i * 4 + 3] > 110) {
        mask[i] = 1; const xx = i % W, yy = (i / W) | 0;
        if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy;
      }
      const w = x1 - x0 + 1, h = y1 - y0 + 1;
      out.push({ ch, f: feature(mask, W, x0, y0, w, h), ar: w / h, hr: h / px });
    }
    return out;
  }
  async function ready() {
    if (templates) return;
    await document.fonts.load(`120px "${FONT}"`);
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

  function classify(mask, W, xa, xb, ya, yb, lineH) {
    const tr = tightRows(mask, W, xa, xb, ya, yb); if (!tr) return null;
    const w = xb - xa, h = tr[1] - tr[0];
    const f = feature(mask, W, xa, tr[0], w, h), ar = w / h;
    let best = null, second = Infinity;
    for (const t of templates) {
      const cost = (1 - dot(f, t.f)) + 0.35 * Math.abs(Math.log(ar / t.ar)) + 0.25 * Math.abs(Math.log((h / lineH) / 0.95));
      if (!best || cost < best.cost) { if (best) second = Math.min(second, best.cost); best = { ch: t.ch, cost }; }
      else if (cost < second) second = cost;
    }
    return { ch: best.ch, cost: best.cost, margin: second - best.cost, x: xa, y: tr[0], w, h };
  }

  function readWord(mask, W, segs, ya, yb, lineH) {
    const n = segs.length, dp = new Array(n + 1).fill(Infinity), back = new Array(n + 1);
    dp[0] = 0;
    for (let i = 1; i <= n; i++) {
      for (let k = 1; k <= 3 && k <= i; k++) {
        const xa = segs[i - k][0], xb = segs[i - 1][1];
        if (xb - xa > lineH * 2.6) break;          // too wide for one glyph
        const g = classify(mask, W, xa, xb, ya, yb, lineH); if (!g) continue;
        const c = dp[i - k] + g.cost;
        if (c < dp[i]) { dp[i] = c; back[i] = { k, g }; }
      }
    }
    const out = []; let i = n;
    while (i > 0 && back[i]) { out.unshift(back[i].g); i -= back[i].k; }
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
      if (!segs.length) continue;
      const words = []; let cur = [segs[0]];
      for (let i = 1; i < segs.length; i++) {
        if (segs[i][0] - segs[i - 1][1] > lineH * 0.35) { words.push(cur); cur = []; }
        cur.push(segs[i]);
      }
      words.push(cur);
      const lw = words.map(ws => readWord(mask, W, ws, ya, yb, lineH)).filter(w => w.length);
      lw.flat().forEach(g => all.push(g));
      if (lw.length) lines.push(lw);
    }
    const text = lines.map(l => l.map(w => w.map(g => g.ch).join("")).join(" ")).join("\n");
    const confidence = all.length ? Math.max(0, Math.min(1, 1 - all.reduce((s, g) => s + g.cost, 0) / all.length / 0.6)) : 0;
    const inv = 1 / scale;
    all.forEach(g => { g.x *= inv; g.y *= inv; g.w *= inv; g.h *= inv; });
    return { text, lines, glyphs: all, confidence };
  }

  window.TT = { ready, recognize, LETTERS, FONT };
})();
