/* Read a photo of the printed template.
 * 1. find the four corner squares (black ring + black core), 2. map the page with a
 * homography (handles tilt and perspective), 3. cut out each box as an N×N ink mask,
 * dropping the light-grey guides and box borders.
 */
(function () {
  const { PAGE, MARK, TITLE, boxes, C128, BAR, SPLIT, barWidth, bars } = window.Template;

  function grayOf(img, maxSide) {
    const s = Math.min(1, maxSide / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const c = cv.getContext("2d", { willReadFrequently: true }); c.drawImage(img, 0, 0, w, h);
    const d = c.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
    for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114) / 255;
    return { g, w, h, s, cv };
  }

  function otsu(g) {
    const hist = new Float64Array(256); for (const v of g) hist[Math.min(255, v * 255 | 0)]++;
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let wB = 0, sB = 0, best = 0, t = 128;
    for (let i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue; const wF = g.length - wB; if (!wF) break;
      sB += i * hist[i]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2;
      if (v > best) { best = v; t = i; }
    }
    return t / 255;
  }

  // Dark connected components with bounding boxes.
  function components(g, w, h, thr) {
    const lab = new Int32Array(w * h).fill(-1), out = [];
    for (let i = 0; i < g.length; i++) {
      if (g[i] >= thr || lab[i] >= 0) continue;
      const id = out.length, st = [i]; lab[i] = id;
      let n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0, sx = 0, sy = 0;
      while (st.length) {
        const p = st.pop(), x = p % w, y = (p / w) | 0; n++; sx += x; sy += y;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && lab[p - 1] < 0 && g[p - 1] < thr) { lab[p - 1] = id; st.push(p - 1); }
        if (x < w - 1 && lab[p + 1] < 0 && g[p + 1] < thr) { lab[p + 1] = id; st.push(p + 1); }
        if (y > 0 && lab[p - w] < 0 && g[p - w] < thr) { lab[p - w] = id; st.push(p - w); }
        if (y < h - 1 && lab[p + w] < 0 && g[p + w] < thr) { lab[p + w] = id; st.push(p + w); }
      }
      out.push({ n, x0, y0, x1, y1, bw: x1 - x0 + 1, bh: y1 - y0 + 1, cx: sx / n, cy: sy / n });
    }
    return out;
  }

  function findMarks(gr) {
    const thr = Math.min(otsu(gr.g), .55);
    const cs = components(gr.g, gr.w, gr.h, thr);
    const minSide = Math.max(8, Math.min(gr.w, gr.h) * .012);
    const rings = cs.filter(c => c.bw >= minSide && c.bh >= minSide && c.bw / c.bh > .55 && c.bw / c.bh < 1.8 && c.n / (c.bw * c.bh) > .3 && c.n / (c.bw * c.bh) < .82);
    const cores = cs.filter(c => c.bw >= 2 && c.n / (c.bw * c.bh) > .55);
    const cand = [];
    for (const r of rings) {
      const mx = (r.x0 + r.x1) / 2, my = (r.y0 + r.y1) / 2, side = Math.max(r.bw, r.bh);
      const core = cores.find(k => k !== r && Math.hypot(k.cx - mx, k.cy - my) < side * .18 && k.bw > side * .12 && k.bw < side * .55);
      if (core) cand.push({ x: (mx + core.cx) / 2, y: (my + core.cy) / 2, side });
    }
    if (cand.length < 4) return null;
    const top = cand.sort((a, b) => b.side - a.side).slice(0, 12);
    let best = null, bestA = 0;
    for (let a = 0; a < top.length; a++) for (let b = a + 1; b < top.length; b++) for (let c = b + 1; c < top.length; c++) for (let d = c + 1; d < top.length; d++) {
      const q = [top[a], top[b], top[c], top[d]], sides = q.map(p => p.side);
      if (Math.max(...sides) / Math.min(...sides) > 2.2) continue;
      const o = order(q), A = quadArea(o);
      if (A > bestA) { bestA = A; best = o; }
    }
    return best;
  }
  // TL, TR, BL, BR by position
  function order(q) {
    const s = [...q].sort((a, b) => (a.x + a.y) - (b.x + b.y));
    const tl = s[0], br = s[3], rest = [s[1], s[2]].sort((a, b) => (b.x - b.y) - (a.x - a.y));
    return [tl, rest[0], rest[1], br];
  }
  function quadArea([tl, tr, bl, br]) {
    const p = [tl, tr, br, bl]; let a = 0;
    for (let i = 0; i < 4; i++) { const u = p[i], v = p[(i + 1) % 4]; a += u.x * v.y - v.x * u.y; }
    return Math.abs(a / 2);
  }

  // Homography mapping src points to dst points (4 pairs).
  function homography(src, dst) {
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
    }
    const h = b.map((v, i) => v / A[i][i]);
    return (x, y) => { const z = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / z, (h[3] * x + h[4] * y + h[5]) / z]; };
  }

  function sampler(gr) {
    return (x, y) => {
      if (x < 0 || y < 0 || x >= gr.w - 1 || y >= gr.h - 1) return 1;
      const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * gr.w + x0, g = gr.g;
      return (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + gr.w] * (1 - fx) + g[i + gr.w + 1] * fx) * fy;
    };
  }

  // The ID barcodes (Code 128 set B) at both ends of the divider: read a few lines across each,
  // take the first that checks out.
  const BY = new Map(C128.map((p, v) => [p, v]));
  function readBar(H, at) {
    const [l, r] = bars(), w = barWidth("XXXXXXXX");
    for (const x0 of [r, l]) { const id = readOne(H, at, x0 - 3, x0 + w + 3); if (id) return id; }
    return null;
  }
  function readOne(H, at, x0, x1) {
    const step = .04;
    for (const dy of [0, -1.5, 1.5, -2.5, 2.5, -.8, .8]) {
      const v = [];
      for (let x = x0; x <= x1; x += step) { const [u, w] = H(x, SPLIT + dy); v.push(at(u, w)); }
      const lo = Math.min(...v), hi = Math.max(...v); if (hi - lo < .2) continue;
      const t = (lo + hi) / 2, runs = [];
      let dark = v[0] < t, n = 0;
      for (const l of v) { if ((l < t) === dark) n++; else { runs.push([dark, n]); dark = !dark; n = 1; } }
      runs.push([dark, n]);
      while (runs.length && !runs[0][0]) runs.shift();
      while (runs.length && !runs[runs.length - 1][0]) runs.pop();
      const w = runs.map(r => r[1]);
      if (w.length < 13 || (w.length - 7) % 6) continue;
      const vals = [];
      for (let i = 0; i + 6 <= w.length - 7; i += 6) {
        const g = w.slice(i, i + 6), m = g.reduce((a, b) => a + b, 0) / 11;
        vals.push(BY.get(g.map(x => Math.max(1, Math.min(4, Math.round(x / m)))).join("")));
      }
      const stop = w.slice(-7), ms = stop.reduce((a, b) => a + b, 0) / 13;
      if (stop.map(x => Math.max(1, Math.min(4, Math.round(x / ms)))).join("") !== C128[106]) continue;
      const data = vals.slice(1, -1), check = vals[vals.length - 1];
      if (vals[0] !== 104 || check === undefined || data.some(x => x === undefined || x > 94)) continue;
      if (data.reduce((s, x, i) => s + x * (i + 1), 104) % 103 !== check) continue;
      const id = data.map(x => String.fromCharCode(x + 32)).join("");
      if (/^[A-Za-z0-9]{8}$/.test(id)) return id;
    }
    return null;
  }

  async function read(img, N) {
    const small = grayOf(img, 1100);
    const m = findMarks(small);
    if (!m) return { ok: false };
    const big = grayOf(img, 3200), k = big.s / small.s;
    let pts = m.map(p => [p.x * k, p.y * k]);
    const H0 = homography(MARK.at, pts), at = sampler(big);
    // upright or upside down? The title area is darker than the empty space opposite it.
    // Measured as the share of pixels clearly darker than that area's own paper, so uneven light doesn't fool it.
    const dark = (map, x0, y0, x1, y1) => {
      const v = [];
      for (let y = y0; y <= y1; y += .5) for (let x = x0; x <= x1; x += .5) { const [u, w] = map(x, y); v.push(at(u, w)); }
      const paper = Float32Array.from(v).sort()[Math.floor(v.length * .9)];
      return v.filter(l => l < paper * .8).length / v.length;
    };
    const [tx0, ty0, tx1, ty1] = TITLE;          // the title strip, and where it would be if the page were upside down
    const top = dark(H0, tx0, ty0, tx1, ty1), bottom = dark(H0, PAGE.w - tx1, PAGE.h - ty1, PAGE.w - tx0, PAGE.h - ty0);
    const flipped = bottom > .01 && bottom > top * 2;
    if (flipped) pts = [pts[3], pts[2], pts[1], pts[0]];
    const H = flipped ? homography(MARK.at, pts) : H0;
    const res = { ok: true, flipped, id: readBar(H, at), corners: pts.map(([x, y]) => [x / big.s, y / big.s]), letters: {}, words: [] };
    for (const b of boxes) {
      const a = new Uint8Array(N * N), lum = new Float32Array(N * N);
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        const [u, v] = H(b.x + (c + .5) / N * b.s, b.y + (r + .5) / N * b.s);
        lum[r * N + c] = at(u, v);
      }
      const sorted = Float32Array.from(lum).sort(), paper = sorted[Math.floor(sorted.length * .85)];
      const edge = Math.round(1.1 / b.s * N);
      let n = 0;
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        if (r < edge || c < edge || r >= N - edge || c >= N - edge) continue;
        const v = Math.max(0, Math.min(1, (paper * .6 - lum[r * N + c]) / (paper * .14)));
        a[r * N + c] = v * 255; if (v > .5) n++;
      }
      const filled = n > N * N * .0015;
      if (b.kind === "letter") res.letters[b.key] = filled ? a : null;
      else if (filled) res.words.push(a);
    }
    return res;
  }

  window.Scan = { read };
})();
