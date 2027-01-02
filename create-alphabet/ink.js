/* Ink glyphs: every symbol is an N×N ink mask (black on transparent) held in a canvas.
 * Drawing, erasing, scanning and importing all write into the same mask; the font is
 * traced from it. Layout inside the square: the "top" guide sits at 25%, the baseline at 75%.
 */
(function () {
  const N = 384;

  class Glyph {
    constructor() {
      this.cv = document.createElement("canvas"); this.cv.width = this.cv.height = N;
      this.ctx = this.cv.getContext("2d", { willReadFrequently: true });
      this.version = 0; this.undo = [];
    }
    snapshot() { this.undo.push(this.ctx.getImageData(0, 0, N, N)); if (this.undo.length > 30) this.undo.shift(); }
    back() { const s = this.undo.pop(); if (!s) return false; this.ctx.putImageData(s, 0, 0); this.version++; return true; }
    clear() { this.snapshot(); this.ctx.clearRect(0, 0, N, N); this.version++; }
    alpha() { const d = this.ctx.getImageData(0, 0, N, N).data, a = new Uint8Array(N * N); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]; return a; }
    setAlpha(a) {
      const img = this.ctx.createImageData(N, N);
      for (let i = 0; i < a.length; i++) { img.data[i * 4 + 3] = a[i]; }
      this.ctx.putImageData(img, 0, 0); this.version++;
    }
    inkCount() { const a = this.alpha(); let n = 0; for (const v of a) if (v >= 128) n++; return n; }
    empty() { return this.inkCount() < 12; }
    async toBlob() { return new Promise(r => this.cv.toBlob(r, "image/png")); }
    async load(blob) {
      const bmp = await createImageBitmap(blob);
      this.ctx.clearRect(0, 0, N, N); this.ctx.drawImage(bmp, 0, 0, N, N); this.version++;
    }
    // Remove specks: components much smaller than the biggest one.
    tidy() {
      const a = this.alpha(), seen = new Int32Array(N * N).fill(-1), comps = [];
      for (let i = 0; i < a.length; i++) {
        if (a[i] < 60 || seen[i] >= 0) continue;
        const id = comps.length, stack = [i], px = []; seen[i] = id;
        while (stack.length) {
          const p = stack.pop(); px.push(p); const x = p % N, y = (p / N) | 0;
          for (const q of [x > 0 ? p - 1 : -1, x < N - 1 ? p + 1 : -1, y > 0 ? p - N : -1, y < N - 1 ? p + N : -1])
            if (q >= 0 && seen[q] < 0 && a[q] >= 60) { seen[q] = id; stack.push(q); }
        }
        comps.push(px);
      }
      if (!comps.length) return 0;
      const big = Math.max(...comps.map(c => c.length));
      const lim = Math.min(160, big * .04);
      let removed = 0;
      for (const c of comps) if (c.length < lim) { removed++; for (const p of c) a[p] = 0; }
      if (removed) { this.snapshot(); this.setAlpha(a); }
      return removed;
    }
  }

  // Paint a glyph into a visible canvas in a given colour.
  function show(g, cv, color) {
    const d = devicePixelRatio || 1, r = cv.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const c = cv.getContext("2d"); c.clearRect(0, 0, w, h);
    if (!g) return;
    const s = Math.min(w, h);
    c.globalCompositeOperation = "source-over"; c.drawImage(g.cv, (w - s) / 2, (h - s) / 2, s, s);
    c.globalCompositeOperation = "source-in"; c.fillStyle = color; c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = "source-over";
  }

  // Drawing pad: pointer strokes into the current glyph.
  function pad(cv, opts) {
    let pts = null;
    const toN = e => { const r = cv.getBoundingClientRect(), s = Math.min(r.width, r.height); return [(e.clientX - r.left - (r.width - s) / 2) / s * N, (e.clientY - r.top - (r.height - s) / 2) / s * N]; };
    const seg = (g, a, b, m) => {
      const c = g.ctx; c.save();
      c.globalCompositeOperation = opts.erasing() ? "destination-out" : "source-over";
      c.strokeStyle = "#000"; c.lineCap = c.lineJoin = "round";
      c.lineWidth = opts.size() * (opts.erasing() ? 2.2 : 1);
      c.beginPath(); c.moveTo(a[0], a[1]);
      if (m) c.quadraticCurveTo(m[0], m[1], b[0], b[1]); else c.lineTo(b[0] + .01, b[1]);
      c.stroke(); c.restore();
    };
    cv.addEventListener("pointerdown", e => {
      const g = opts.glyph(); if (!g || e.button > 0) return;
      e.preventDefault(); cv.setPointerCapture(e.pointerId);
      g.snapshot(); pts = [toN(e)]; seg(g, pts[0], pts[0]); g.version++; opts.changed(false);
    });
    cv.addEventListener("pointermove", e => {
      if (!pts) return; const g = opts.glyph();
      let evs = e.getCoalescedEvents ? e.getCoalescedEvents() : []; if (!evs.length) evs = [e];
      for (const ev of evs) {
        const p = toN(ev), n = pts.length, last = pts[n - 1];
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 1.2) continue;
        pts.push(p);
        // smooth: draw from the previous midpoint to this midpoint, bending through the last point
        const a = n >= 2 ? [(pts[n - 2][0] + last[0]) / 2, (pts[n - 2][1] + last[1]) / 2] : last;
        const b = [(last[0] + p[0]) / 2, (last[1] + p[1]) / 2];
        seg(g, a, b, last);
      }
      g.version++; opts.changed(false);
    });
    const end = () => {
      if (!pts) return; const g = opts.glyph();
      if (pts.length > 1) { const n = pts.length; seg(g, [(pts[n - 2][0] + pts[n - 1][0]) / 2, (pts[n - 2][1] + pts[n - 1][1]) / 2], pts[n - 1]); }
      pts = null; g.version++; opts.changed(true);
    };
    cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
  }

  window.Ink = { N, Glyph, show, pad };
})();
