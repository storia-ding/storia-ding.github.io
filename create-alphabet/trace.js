/* Trace an ink mask into font outlines.
 * Input: alpha bytes (N*N, row 0 at the top), threshold 128.
 * Output: contours in y-up pixel units, each a list of [x, y] points meant as TrueType
 * off-curve points (the curve passes through the midpoints, which smooths the pixel
 * staircase). Outer contours run clockwise and holes counter-clockwise, as TrueType wants.
 */
(function () {
  function trace(alpha, N) {
    const ink = (x, r) => x >= 0 && r >= 0 && x < N && r < N && alpha[r * N + x] >= 128;
    // Directed boundary edges with ink on the right-hand side (y-up coordinates).
    const out = new Map(); // start vertex key -> array of [x1, y1, x2, y2]
    const key = (x, y) => y * (N + 1) + x;
    const add = (x1, y1, x2, y2) => { const k = key(x1, y1); (out.get(k) || out.set(k, []).get(k)).push([x1, y1, x2, y2]); };
    for (let r = 0; r < N; r++) for (let x = 0; x < N; x++) {
      if (!ink(x, r)) continue;
      const yt = N - r, yb = N - r - 1;
      if (!ink(x, r - 1)) add(x, yt, x + 1, yt);
      if (!ink(x + 1, r)) add(x + 1, yt, x + 1, yb);
      if (!ink(x, r + 1)) add(x + 1, yb, x, yb);
      if (!ink(x - 1, r)) add(x, yb, x, yt);
    }
    const loops = [];
    for (const [k0, list0] of out) {
      while (list0.length) {
        let e = list0.pop(); const pts = [[e[0], e[1]]];
        for (let guard = 0; guard < 4 * N * N; guard++) {
          const [, , x2, y2] = e;
          if (key(x2, y2) === k0 && pts.length > 1 && x2 === pts[0][0] && y2 === pts[0][1]) break;
          const next = out.get(key(x2, y2));
          if (!next || !next.length) break;
          // At a saddle (two exits), take the right turn so touching diagonals stay apart.
          let j = 0;
          if (next.length > 1) {
            const dx = x2 - e[0], dy = y2 - e[1];
            j = next.findIndex(n => { const ex = n[2] - n[0], ey = n[3] - n[1]; return dx * ey - dy * ex < 0; });
            if (j < 0) j = 0;
          }
          e = next.splice(j, 1)[0];
          pts.push([e[0], e[1]]);
        }
        if (pts.length >= 4) loops.push(pts);
      }
    }
    return loops.map(smooth).filter(p => p.length >= 3 && Math.abs(area(p)) > 6);
  }

  function area(p) { let a = 0; for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; a += x1 * y2 - x2 * y1; } return a / 2; }

  // Staircase -> edge midpoints -> simplified polygon.
  function smooth(pts) {
    const n = pts.length, mid = [];
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; mid.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); }
    // light averaging removes the remaining zigzag
    const avg = mid.map((p, i) => { const a = mid[(i - 1 + n) % n], c = mid[(i + 1) % n]; return [(a[0] + 2 * p[0] + c[0]) / 4, (a[1] + 2 * p[1] + c[1]) / 4]; });
    return rdpClosed(avg, 0.9);
  }

  function rdpClosed(p, eps) {
    if (p.length < 8) return p;
    // split at the two farthest-apart points, simplify each half
    let i0 = 0, i1 = 0, best = -1;
    for (let i = 0; i < p.length; i++) { const d = (p[i][0] - p[0][0]) ** 2 + (p[i][1] - p[0][1]) ** 2; if (d > best) { best = d; i1 = i; } }
    const a = rdp(p.slice(i0, i1 + 1), eps), b = rdp(p.slice(i1).concat([p[0]]), eps);
    return a.slice(0, -1).concat(b.slice(0, -1));
  }
  function rdp(p, eps) {
    if (p.length < 3) return p;
    const [ax, ay] = p[0], [bx, by] = p[p.length - 1], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1;
    let idx = 0, dmax = 0;
    for (let i = 1; i < p.length - 1; i++) { const d = Math.abs((p[i][0] - ax) * dy - (p[i][1] - ay) * dx) / L; if (d > dmax) { dmax = d; idx = i; } }
    if (dmax <= eps) return [p[0], p[p.length - 1]];
    return rdp(p.slice(0, idx + 1), eps).slice(0, -1).concat(rdp(p.slice(idx), eps));
  }

  window.InkTrace = { trace };
})();
