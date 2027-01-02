/* Printable template: one A4 page, geometry in millimetres (origin top-left).
 * The same layout drives the PDF, the on-screen preview and the scanner, so they always agree.
 */
(function () {
  const PAGE = { w: 210, h: 297 };
  const MARK = { size: 12, inner: 7.5, core: 3.6, at: [[16, 16], [194, 16], [16, 281], [194, 281]] };
  const COLS = 6, CELL = 26, GAP = 3.6, LEFT = (PAGE.w - (COLS * CELL + (COLS - 1) * GAP)) / 2, TOP = 50, PITCH = 35;
  const L = "abcdefghijklmnopqrstuvwxyz";

  // Boxes: letters a–z, then 4 word-symbol boxes at the end of the last row.
  const boxes = [];
  for (let i = 0; i < 26; i++) boxes.push({ kind: "letter", key: L[i], col: i % COLS, row: Math.floor(i / COLS) });
  for (let i = 0; i < 4; i++) boxes.push({ kind: "word", key: "w" + i, col: 2 + i, row: 4 });
  boxes.forEach(b => { b.x = LEFT + b.col * (CELL + GAP); b.y = TOP + b.row * PITCH; b.s = CELL; });

  // Drawing operations shared by the PDF and the canvas preview.
  function ops(title) {
    const o = [];
    for (const [cx, cy] of MARK.at) {
      o.push({ t: "rect", x: cx - MARK.size / 2, y: cy - MARK.size / 2, w: MARK.size, h: MARK.size, fill: 0 });
      o.push({ t: "rect", x: cx - MARK.inner / 2, y: cy - MARK.inner / 2, w: MARK.inner, h: MARK.inner, fill: 1 });
      o.push({ t: "rect", x: cx - MARK.core / 2, y: cy - MARK.core / 2, w: MARK.core, h: MARK.core, fill: 0 });
    }
    o.push({ t: "text", x: 28, y: 20, size: 13, gray: .35, s: title });
    o.push({ t: "text", x: 28, y: 26, size: 7.5, gray: .55, s: "Create your alphabet  ·  storia-ding.github.io/create-alphabet" });
    o.push({ t: "text", x: 28, y: 36, size: 8, gray: .45, s: "Draw one symbol per box with a dark pen or marker. The grey lines and letters are ignored." });
    o.push({ t: "text", x: 28, y: 40.5, size: 8, gray: .45, s: "Take the photo from straight above, with all four black corner squares in view." });
    for (const b of boxes) {
      o.push({ t: "rect", x: b.x, y: b.y, w: b.s, h: b.s, stroke: .72 });
      for (const f of [.25, .75]) o.push({ t: "line", x1: b.x + 1.5, y1: b.y + b.s * f, x2: b.x + b.s - 1.5, y2: b.y + b.s * f, gray: .86, dash: true });
      if (b.kind === "letter") o.push({ t: "text", x: b.x + .3, y: b.y - 1.6, size: 8, gray: .55, s: b.key.toUpperCase() });
      else {
        if (b.key === "w0") o.push({ t: "text", x: b.x + .3, y: b.y - 1.6, size: 7, gray: .55, s: "WORD SYMBOLS (optional)" });
        o.push({ t: "line", x1: b.x, y1: b.y + b.s + 7, x2: b.x + b.s, y2: b.y + b.s + 7, gray: .72 });
        o.push({ t: "text", x: b.x, y: b.y + b.s + 10.5, size: 6, gray: .6, s: "write the word" });
      }
    }
    return o;
  }

  function drawCanvas(cv, title) {
    const c = cv.getContext("2d"), k = cv.width / PAGE.w;
    c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height);
    const g = v => `rgb(${v * 255 | 0},${v * 255 | 0},${v * 255 | 0})`;
    for (const op of ops(title)) {
      if (op.t === "rect") {
        if (op.fill !== undefined) { c.fillStyle = g(op.fill); c.fillRect(op.x * k, op.y * k, op.w * k, op.h * k); }
        else { c.strokeStyle = g(op.stroke); c.lineWidth = Math.max(1, .3 * k); c.strokeRect(op.x * k, op.y * k, op.w * k, op.h * k); }
      } else if (op.t === "line") {
        c.strokeStyle = g(op.gray); c.lineWidth = Math.max(1, .25 * k); c.setLineDash(op.dash ? [1.2 * k, 1.2 * k] : []);
        c.beginPath(); c.moveTo(op.x1 * k, op.y1 * k); c.lineTo(op.x2 * k, op.y2 * k); c.stroke(); c.setLineDash([]);
      } else { c.fillStyle = g(op.gray); c.font = `${op.size * .3528 * k}px Helvetica, Arial, sans-serif`; c.fillText(op.s, op.x * k, op.y * k); }
    }
  }

  function pdf(title) {
    const pt = 72 / 25.4, H = PAGE.h * pt, f = v => v.toFixed(2);
    const esc = s => s.replace(/[^\x20-\x7e]/g, "").replace(/[()\\]/g, m => "\\" + m);
    let s = "";
    for (const op of ops(title)) {
      if (op.t === "rect") {
        const x = op.x * pt, y = H - (op.y + op.h) * pt, w = op.w * pt, h = op.h * pt;
        s += op.fill !== undefined ? `${op.fill} g ${f(x)} ${f(y)} ${f(w)} ${f(h)} re f\n` : `${op.stroke} G 0.8 w ${f(x)} ${f(y)} ${f(w)} ${f(h)} re S\n`;
      } else if (op.t === "line") {
        s += `${op.gray} G 0.7 w ${op.dash ? "[3 3] 0 d" : "[] 0 d"} ${f(op.x1 * pt)} ${f(H - op.y1 * pt)} m ${f(op.x2 * pt)} ${f(H - op.y2 * pt)} l S [] 0 d\n`;
      } else s += `BT /F1 ${op.size} Tf ${op.gray} g ${f(op.x * pt)} ${f(H - op.y * pt)} Td (${esc(op.s)}) Tj ET\n`;
    }
    const objs = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(PAGE.w * pt)} ${f(H)}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>`,
      `<< /Length ${s.length} >>\nstream\n${s}endstream`,
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ];
    let out = "%PDF-1.4\n"; const offs = [];
    objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const x = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("");
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
    return new Blob([out], { type: "application/pdf" });
  }

  window.Template = { PAGE, MARK, boxes, drawCanvas, pdf };
})();
