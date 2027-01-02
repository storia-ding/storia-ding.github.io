/* Trace a photo into the current glyph.
 * The picture is shrunk to a small working size. The subject is cut out by colour:
 * either grown from the spot you tap, or everything not connected to the picture's
 * border. Lines are colour edges (Canny). "Outline" draws the subject's silhouette plus
 * its strongest inner lines; "Sketch" draws every edge in and around it. Lines are
 * thinned to one pixel, short bits are dropped, and the rest is drawn with the pen
 * size into the glyph, fitted between the top guide and the baseline.
 * Everything runs in the page; the picture is never uploaded.
 */
(function () {
  const N = 384, WORK = 256, TOP = N * .25, BASE = N * .75, MAXW = N * .84;
  const $ = id => document.getElementById(id);

  // ---------- image maths (all on Float32Array / Uint8Array of w*h) ----------
  function boxes(sigma, n) { // box widths whose repeated blur approximates a Gaussian
    const wi = Math.sqrt(12 * sigma * sigma / n + 1); let wl = Math.floor(wi); if (wl % 2 === 0) wl--;
    const m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
    return Array.from({ length: n }, (_, i) => (i < m ? wl : wl + 2));
  }
  function boxPass(src, dst, w, h, r, horiz) {
    const len = horiz ? w : h, lines = horiz ? h : w, k = 1 / (2 * r + 1);
    for (let l = 0; l < lines; l++) {
      const at = i => horiz ? l * w + i : i * w + l;
      const v = i => src[at(Math.min(len - 1, Math.max(0, i)))];
      let acc = 0; for (let i = -r; i <= r; i++) acc += v(i);
      for (let i = 0; i < len; i++) { dst[at(i)] = acc * k; acc += v(i + r + 1) - v(i - r); }
    }
  }
  function blur(a, w, h, sigma) {
    if (sigma <= 0) return Float32Array.from(a);
    let s = Float32Array.from(a), t = new Float32Array(a.length);
    for (const b of boxes(sigma, 3)) { const r = (b - 1) / 2; boxPass(s, t, w, h, r, true); boxPass(t, s, w, h, r, false); }
    return s;
  }
  // connected components (8-neighbour) of on-pixels; returns label array and sizes
  function comps(on, w, h) {
    const lab = new Int32Array(w * h).fill(-1), size = [], q = new Int32Array(w * h);
    for (let i = 0; i < on.length; i++) {
      if (!on[i] || lab[i] >= 0) continue;
      const id = size.length; let head = 0, tail = 0, n = 0; q[tail++] = i; lab[i] = id;
      while (head < tail) {
        const p = q[head++], x = p % w, y = (p - x) / w; n++;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx; if (on[j] && lab[j] < 0) { lab[j] = id; q[tail++] = j; }
        }
      }
      size.push(n);
    }
    return { lab, size };
  }
  function dilate(m, w, h, r) {
    const inv = new Uint8Array(w * h); for (let i = 0; i < inv.length; i++) inv[i] = m[i] ? 0 : 1;
    const e = erode(inv, w, h, r), out = new Uint8Array(w * h); for (let i = 0; i < out.length; i++) out[i] = e[i] ? 0 : 1;
    return out;
  }
  function erode(m, w, h, r) {
    let a = m;
    for (let k = 0; k < r; k++) {
      const b = new Uint8Array(w * h);
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x; b[i] = a[i] && a[i - 1] && a[i + 1] && a[i - w] && a[i + w] ? 1 : 0;
      }
      a = b;
    }
    return a;
  }
  // Zhang–Suen thinning: lines become one pixel wide
  function thin(m, w, h) {
    const a = Uint8Array.from(m); let changed = true; const del = [];
    const P = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : a[y * w + x]);
    while (changed) {
      changed = false;
      for (let pass = 0; pass < 2; pass++) {
        del.length = 0;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          if (!a[y * w + x]) continue;
          const p = [P(x, y - 1), P(x + 1, y - 1), P(x + 1, y), P(x + 1, y + 1), P(x, y + 1), P(x - 1, y + 1), P(x - 1, y), P(x - 1, y - 1)];
          const B = p.reduce((s, v) => s + v, 0); if (B < 2 || B > 6) continue;
          let A = 0; for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) A++;
          if (A !== 1) continue;
          if (pass === 0 ? (p[0] && p[2] && p[4]) || (p[2] && p[4] && p[6]) : (p[0] && p[2] && p[6]) || (p[0] && p[4] && p[6])) continue;
          del.push(y * w + x);
        }
        if (del.length) { changed = true; for (const i of del) a[i] = 0; }
      }
    }
    return a;
  }

  // ---------- the picture ----------
  // Shrink to the working size and precompute smoothed colour and grey.
  function prepare(bmp) {
    const s = Math.min(1, WORK / Math.max(bmp.width, bmp.height));
    const w = Math.max(8, Math.round(bmp.width * s)), h = Math.max(8, Math.round(bmp.height * s));
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const c = cv.getContext("2d", { willReadFrequently: true });
    c.fillStyle = "#fff"; c.fillRect(0, 0, w, h); c.drawImage(bmp, 0, 0, w, h);
    const d = c.getImageData(0, 0, w, h).data, n = w * h;
    const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n);
    for (let i = 0; i < n; i++) { R[i] = d[i * 4]; G[i] = d[i * 4 + 1]; B[i] = d[i * 4 + 2]; }
    return { w, h, cv, r: blur(R, w, h, 1.2), g: blur(G, w, h, 1.2), b: blur(B, w, h, 1.2) };
  }
  const dist = (P, i, j) => { const dr = P.r[i] - P.r[j], dg = P.g[i] - P.g[j], db = P.b[i] - P.b[j]; return Math.sqrt(dr * dr + dg * dg + db * db); };

  // Subject mask. tap = [x, y] in working pixels, or null for "not the background".
  function mask(P, tap, tol) {
    const { w, h } = P, n = w * h, T = tol;
    const q = new Int32Array(n), ref = new Int32Array(n), hit = new Uint8Array(n);
    let head = 0, tail = 0;
    const grow = () => {
      while (head < tail) {
        const p = q[head++], x = p % w, y = (p - x) / w;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx; if (hit[j]) continue;
          const dr = dist(P, j, ref[p]);
          // close to the seed colour, or a small step from a neighbour that still isn't far off
          if (dr < T || (dist(P, j, p) < T * .2 && dr < T * 1.5)) { hit[j] = 1; ref[j] = ref[p]; q[tail++] = j; }
        }
      }
    };
    let m;
    if (tap) {
      const s = Math.min(w - 1, Math.max(0, Math.round(tap[0]))) + Math.min(h - 1, Math.max(0, Math.round(tap[1]))) * w;
      hit[s] = 1; ref[s] = s; q[tail++] = s; grow(); m = hit;
    } else {
      for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { const i = y * w + x; if (!hit[i]) { hit[i] = 1; ref[i] = i; q[tail++] = i; } }
      for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { const i = y * w + x; if (!hit[i]) { hit[i] = 1; ref[i] = i; q[tail++] = i; } }
      grow(); m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = hit[i] ? 0 : 1;
    }
    // keep the biggest piece (or the tapped one), fill its holes, then round off the edge
    let { lab, size } = comps(m, w, h);
    if (!size.length) return null;
    let keep = tap ? lab[Math.round(tap[1]) * w + Math.round(tap[0])] : size.indexOf(Math.max(...size));
    if (keep < 0) keep = size.indexOf(Math.max(...size));
    const k = new Uint8Array(n); for (let i = 0; i < n; i++) k[i] = lab[i] === keep ? 1 : 0;
    const out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = k[i] ? 0 : 1;
    const bg = comps(out, w, h), edge = new Set();
    for (let x = 0; x < w; x++) { edge.add(bg.lab[x]); edge.add(bg.lab[(h - 1) * w + x]); }
    for (let y = 0; y < h; y++) { edge.add(bg.lab[y * w]); edge.add(bg.lab[y * w + w - 1]); }
    for (let i = 0; i < n; i++) if (!k[i] && !edge.has(bg.lab[i])) k[i] = 1;
    const sm = blur(k, w, h, 1.6); for (let i = 0; i < n; i++) k[i] = sm[i] > .5 ? 1 : 0;
    let area = 0; for (let i = 0; i < n; i++) area += k[i];
    return { m: k, area: area / n };
  }

  // Canny edges on the smoothed colour picture: strongest channel's gradient, thinned to
  // its ridge, kept where it is strong or joined to something strong.
  function canny(P, hi) {
    const { w, h } = P, n = w * h, key = "c";
    if (!P[key]) {
      const mag = new Float32Array(n), dir = new Uint8Array(n);
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x; let best = 0, bx = 0, by = 0;
        for (const ch of [P.r, P.g, P.b]) {
          const gx = (ch[i - w + 1] + 2 * ch[i + 1] + ch[i + w + 1] - ch[i - w - 1] - 2 * ch[i - 1] - ch[i + w - 1]) / 8;
          const gy = (ch[i + w - 1] + 2 * ch[i + w] + ch[i + w + 1] - ch[i - w - 1] - 2 * ch[i - w] - ch[i - w + 1]) / 8;
          const m = gx * gx + gy * gy; if (m > best) { best = m; bx = gx; by = gy; }
        }
        mag[i] = Math.sqrt(best);
        const a = (Math.atan2(by, bx) + Math.PI) % Math.PI; // 0..π
        dir[i] = a < Math.PI / 8 || a >= 7 * Math.PI / 8 ? 0 : a < 3 * Math.PI / 8 ? 1 : a < 5 * Math.PI / 8 ? 2 : 3;
      }
      const nms = new Float32Array(n), off = [1, w + 1, w, w - 1];
      for (let i = w; i < n - w; i++) { const o = off[dir[i]]; if (mag[i] >= mag[i - o] && mag[i] > mag[i + o]) nms[i] = mag[i]; }
      P[key] = nms;
    }
    const m = P[key], lo = hi * .45, out = new Uint8Array(n), q = [];
    for (let i = 0; i < n; i++) if (m[i] >= hi) { out[i] = 1; q.push(i); }
    while (q.length) {
      const p = q.pop(), x = p % w;
      for (const d of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) {
        const j = p + d; if (j < 0 || j >= n || Math.abs((j % w) - x) > 1 || out[j] || m[j] < lo) continue; out[j] = 1; q.push(j);
      }
    }
    return out;
  }

  // The line drawing, as one-pixel lines in working pixels.
  function lines(P, o) {
    const { w, h } = P, n = w * h, d = o.detail; // detail 0..1
    const M = o.mask ? o.mask.m : new Uint8Array(n).fill(1);
    const sketch = o.style === "sketch";
    // Outline: the silhouette plus the strongest lines inside it. Sketch: every edge in and
    // just around the subject, a lower bar, no silhouette drawn on top.
    const area = !o.mask ? M : sketch ? dilate(M, w, h, 3) : erode(M, w, h, 3);
    const E = canny(P, sketch ? 11 - 9 * d : 18 - 15 * d), L0 = new Uint8Array(n);
    for (let i = 0; i < n; i++) L0[i] = area[i] && E[i];
    let L = L0;
    L = thin(L, w, h);
    const minLen = Math.round((sketch ? 24 : 34) - (sketch ? 20 : 28) * d);
    const c = comps(L, w, h);
    for (let i = 0; i < n; i++) if (L[i] && c.size[c.lab[i]] < minLen) L[i] = 0;
    if (o.mask && !sketch) { // the silhouette
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x; if (!M[i]) continue;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !M[i - 1] || !M[i + 1] || !M[i - w] || !M[i + w]) L[i] = 1;
      }
      L = thin(L, w, h);
    }
    return L;
  }

  // Draw the lines into an N×N alpha mask, fitted between the guides.
  function render(L, w, h, pen) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (L[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return null;
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, room = BASE - TOP - pen, s = Math.min(room / bh, (MAXW - pen) / bw);
    const ox = N / 2 - (x0 + bw / 2) * s, oy = (TOP + BASE) / 2 - (y0 + bh / 2) * s;
    const cv = document.createElement("canvas"); cv.width = cv.height = N;
    const c = cv.getContext("2d", { willReadFrequently: true });
    c.strokeStyle = c.fillStyle = "#000"; c.lineWidth = pen; c.lineCap = c.lineJoin = "round";
    c.beginPath();
    const X = x => ox + (x + .5) * s, Y = y => oy + (y + .5) * s;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!L[y * w + x]) continue;
      let lone = true;
      for (const [dx, dy] of [[1, 0], [1, 1], [0, 1], [-1, 1]]) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || nx >= w || ny >= h || !L[ny * w + nx]) continue;
        c.moveTo(X(x), Y(y)); c.lineTo(X(nx), Y(ny)); lone = false;
      }
      if (lone && !(L[y * w + x - 1] || (y > 0 && (L[(y - 1) * w + x] || L[(y - 1) * w + x - 1] || L[(y - 1) * w + x + 1])))) { c.moveTo(X(x) + .01, Y(y)); c.lineTo(X(x), Y(y)); }
    }
    c.stroke();
    // soften the pixel staircase: blur, then sharpen the edge back to pen-like ink
    const px = c.getImageData(0, 0, N, N).data, f = new Float32Array(N * N);
    for (let i = 0; i < f.length; i++) f[i] = px[i * 4 + 3] / 255;
    const sm = blur(f, N, N, Math.max(1.5, pen * .28)), a = new Uint8Array(N * N);
    for (let i = 0; i < a.length; i++) a[i] = Math.round(255 * Math.min(1, Math.max(0, (sm[i] - .42) * 4 + .5)));
    return a;
  }

  // ---------- the dialog ----------
  document.body.insertAdjacentHTML("beforeend", `
    <dialog class="batch photo" id="phDlg">
      <h3>Trace a photo</h3>
      <p class="note">Choose a picture, then tap the thing you want traced. One clear subject on a plain background works best, and simpler lines read back better.</p>
      <div class="row"><label class="btn" id="phPick">Choose a picture<input type="file" id="phFile" accept="image/*" hidden></label><span class="note" id="phName"></span></div>
      <div class="phgrid" id="phGrid" hidden>
        <figure><canvas id="phSrc" aria-label="Your picture. Tap the subject."></canvas><figcaption>Tap the subject</figcaption></figure>
        <figure><canvas id="phOut" aria-label="Preview"></canvas><figcaption>Preview</figcaption></figure>
      </div>
      <div class="phctl" id="phCtl" hidden>
        <span class="sizes phstyle" id="phStyle" role="group" aria-label="Style"><button type="button" data-m="outline" aria-pressed="true">Outline</button><button type="button" data-m="sketch" aria-pressed="false">Sketch</button></span>
        <span class="sizes" id="phPen" role="group" aria-label="Line"><button type="button" data-s="8" aria-label="Thin"><i style="width:5px;height:5px"></i></button><button type="button" data-s="14" aria-label="Medium"><i style="width:9px;height:9px"></i></button><button type="button" data-s="22" aria-label="Thick"><i style="width:14px;height:14px"></i></button></span>
        <label>Detail <input type="range" id="phDetail" min="0" max="100" value="50"></label>
        <label>Cut-out <input type="range" id="phTol" min="8" max="90" value="34" title="How far the colour can drift from the spot you tapped"></label>
        <button type="button" class="btn" id="phAll">Whole picture</button>
      </div>
      <p class="note" id="phMsg" aria-live="polite"></p>
      <div class="row"><button type="button" class="btn main" id="phUse" disabled>Use it</button><button type="button" class="btn" id="phCancel">Cancel</button></div>
    </dialog>`);
  const dlg = $("phDlg");
  let P = null, tap = null, whole = false, style = "outline", pen = 8, M = null, maskKey = "", result = null, opts = null, raf = 0;
  const css = k => getComputedStyle(document.documentElement).getPropertyValue(k).trim();

  function update() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (!P) return;
      const tol = +$("phTol").value, key = whole ? "all" : (tap ? tap.join(",") : "auto") + "|" + tol;
      if (key !== maskKey) { maskKey = key; M = whole ? null : mask(P, tap, tol); }
      let note = "";
      if (M && (M.area < .02 || M.area > .96)) { note = tap ? "That spot didn't cut out well. Try another spot, or move Cut-out." : "Couldn't find a clear subject, so this uses the whole picture. Tap the subject to cut it out."; if (!tap) M = null; }
      const L = lines(P, { mask: M, style, detail: +$("phDetail").value / 100 });
      result = render(L, P.w, P.h, pen);
      $("phMsg").textContent = result ? note : "No lines found. Try more Detail.";
      $("phUse").disabled = !result;
      drawSrc(); drawOut();
    });
  }
  function fit(cv, w, h) {
    const d = devicePixelRatio || 1, r = cv.getBoundingClientRect();
    cv.width = Math.round(r.width * d); cv.height = Math.round(r.width * d * h / w);
    return cv.getContext("2d");
  }
  function drawSrc() {
    const cv = $("phSrc"); cv.style.aspectRatio = P.w + "/" + P.h;
    const c = fit(cv, P.w, P.h), W = cv.width, H = cv.height;
    c.drawImage(P.cv, 0, 0, W, H);
    if (M) { // dim what isn't the subject
      const o = document.createElement("canvas"); o.width = P.w; o.height = P.h;
      const oc = o.getContext("2d"), img = oc.createImageData(P.w, P.h);
      const [r, g, b] = (css("--c1r") || "255,90,54").split(",").map(Number), m = M.m, w = P.w;
      for (let i = 0; i < m.length; i++) {
        const x = i % w, edge = m[i] && (x === 0 || x === w - 1 || !m[i - 1] || !m[i + 1] || !m[i - w] || !m[i + w]);
        if (edge) { img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255; }
        else if (!m[i]) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = 205; }
      }
      oc.putImageData(img, 0, 0); c.imageSmoothingEnabled = true; c.drawImage(o, 0, 0, W, H);
    }
    if (tap) { const x = tap[0] / P.w * W, y = tap[1] / P.h * H, r = 7 * (devicePixelRatio || 1); c.lineWidth = r / 3; c.strokeStyle = "#fff"; c.fillStyle = css("--c1") || "#e0457b"; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.stroke(); }
  }
  function drawOut() {
    const cv = $("phOut"), c = fit(cv, 1, 1), W = cv.width;
    c.clearRect(0, 0, W, W);
    c.strokeStyle = css("--line") || "#ccc"; c.lineWidth = 1; c.setLineDash([4, 4]);
    for (const g of [.25, .75]) { c.beginPath(); c.moveTo(0, g * W); c.lineTo(W, g * W); c.stroke(); }
    c.setLineDash([]);
    if (!result) return;
    const o = document.createElement("canvas"); o.width = o.height = N;
    const oc = o.getContext("2d"), img = oc.createImageData(N, N);
    for (let i = 0; i < result.length; i++) img.data[i * 4 + 3] = result[i];
    oc.putImageData(img, 0, 0); oc.globalCompositeOperation = "source-in"; oc.fillStyle = css("--pen") || "#222"; oc.fillRect(0, 0, N, N);
    c.drawImage(o, 0, 0, W, W);
  }

  async function load(file) {
    if (!file) return;
    try {
      const bmp = await createImageBitmap(file);
      P = prepare(bmp); tap = null; whole = false; maskKey = ""; M = null;
      $("phName").textContent = file.name || "";
      $("phGrid").hidden = $("phCtl").hidden = false; update();
    } catch { $("phMsg").textContent = "Couldn't open that picture. Try a JPEG or PNG."; }
  }
  $("phFile").onchange = e => { load(e.target.files[0]); e.target.value = ""; };
  $("phSrc").addEventListener("click", e => {
    if (!P) return; const r = e.currentTarget.getBoundingClientRect();
    tap = [(e.clientX - r.left) / r.width * P.w, (e.clientY - r.top) / r.height * P.h]; whole = false; update();
  });
  $("phAll").onclick = () => { whole = true; tap = null; update(); };
  $("phStyle").onclick = e => {
    const b = e.target.closest("button"); if (!b) return; style = b.dataset.m;
    for (const x of $("phStyle").children) x.setAttribute("aria-pressed", x === b); update();
  };
  const penUI = () => { for (const x of $("phPen").children) x.setAttribute("aria-pressed", +x.dataset.s === pen); };
  $("phPen").onclick = e => { const b = e.target.closest("button"); if (!b) return; pen = +b.dataset.s; penUI(); update(); };
  $("phDetail").oninput = $("phTol").oninput = update;
  $("phCancel").onclick = () => dlg.close();
  $("phUse").onclick = () => {
    const g = opts.glyph(); if (!g || !result) return;
    g.snapshot(); g.setAlpha(result); dlg.close(); opts.done();
  };
  // paste a picture while the dialog is open
  document.addEventListener("paste", e => { if (!dlg.open) return; const f = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith("image/")); if (f) load(f); });

  function open(o) {
    opts = o; $("phMsg").textContent = ""; penUI();
    if (P) { $("phGrid").hidden = $("phCtl").hidden = false; }
    dlg.showModal(); if (P) update(); else $("phPick").focus();
  }

  window.Photo = { open, _test: { prepare, mask, lines, render, state: () => ({ P, M, tap }) } };
})();
