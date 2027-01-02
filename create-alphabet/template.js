/* Printable template: one A4 page, geometry in millimetres (origin top-left).
 * The same layout drives the PDF, the on-screen preview and the scanner, so they always agree.
 */
(function () {
  const PAGE = { w: 210, h: 297 };
  const MARK = { size: 12, inner: 7.5, core: 3.6, at: [[16, 16], [194, 16], [16, 281], [194, 281]] };
  const L = "abcdefghijklmnopqrstuvwxyz";
  // Two sections: letters a–z on top (7 a row), word symbols below (same size, 7 a row, 2 rows).
  // The divider between them: the alphabet's ID as a Code 128 barcode at both ends, the ID in text between
  // (the scanner reads either barcode to tell which alphabet a photo belongs to; two in case one is smudged).
  // The two free places after Z hold a QR code of the alphabet's edit link.
  const QRBOX = { s: 42 };                             // after Z: top-aligned with Z, right-aligned, reaching down beside the divider
  const LET = { cols: 7, cell: 24.5, gap: 3, top: 38, pitch: 32 };
  const WRD = { cols: 7, cell: 24.5, gap: 3, top: 179, pitch: 41, n: 14 };
  const SPLIT = 165;                                     // y of the divider between the sections
  const left = g => (PAGE.w - (g.cols * g.cell + (g.cols - 1) * g.gap)) / 2;
  const boxes = [];
  for (let i = 0; i < 26; i++) boxes.push({ kind: "letter", key: L[i], g: LET, col: i % LET.cols, row: Math.floor(i / LET.cols) });
  for (let i = 0; i < WRD.n; i++) boxes.push({ kind: "word", key: "w" + i, g: WRD, col: i % WRD.cols, row: Math.floor(i / WRD.cols) });
  boxes.forEach(b => { const g = b.g; b.x = left(g) + b.col * (g.cell + g.gap); b.y = g.top + b.row * g.pitch; b.s = g.cell; delete b.g; });
  // keep clear of boxes: the scanner reads these two strips to tell an upright page from an upside-down one
  const TITLE = [28, 16, 150, 23];                     // the instruction line: ink here and none in its mirror = page is upright

  // Code 128 (set B): widths of bar, space, bar, space, bar, space for values 0–106; 106 is stop (7 widths).
  const C128 = ("212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112").split(" ");
  const BAR = { module: .5, h: 6, quiet: 5 };        // mm; quiet = blank space either side
  // value list for an ID: start B, characters, check, stop
  function code128(text) {
    const v = [104, ...[...text].map(c => c.charCodeAt(0) - 32)];
    v.push(v.reduce((s, x, i) => s + x * (i || 1), 0) % 103, 106);
    return v;
  }
  const barWidth = text => (code128(text).length * 11 + 2) * BAR.module;   // the stop is 13 modules
  function barcode(text, x, y) {
    const o = []; let m = 0;
    for (const val of code128(text)) [...C128[val]].forEach((w, i) => { if (i % 2 === 0) o.push({ t: "rect", x: x + m * BAR.module, y: y - BAR.h / 2, w: +w * BAR.module, h: BAR.h, fill: 0 }); m += +w; });
    return o;
  }

  // x of the two ID barcodes: one at the left margin, one ending a quiet zone before the QR
  const bars = () => [left(LET), PAGE.w - left(LET) - QRBOX.s - 2 - barWidth("XXXXXXXX")];
  // the edit link, as this page is served (storia-ding.github.io, or a local preview)
  const editUrl = id => location.origin + location.pathname.replace(/[^/]*$/, "") + "?edit=" + id;
  // QR code with a quiet zone of 3 modules inside size×size; a caption in the free box to its left
  function qr(text, x, y, size, capX) {
    const m = window.QR.matrix(text), n = m.length, u = size / (n + 6), o = [];
    m.forEach((row, r) => {
      for (let c = 0; c < n; c++) if (row[c]) {
        let e = c; while (e + 1 < n && row[e + 1]) e++;
        o.push({ t: "rect", x: x + (c + 3) * u, y: y + (r + 3) * u, w: (e - c + 1) * u + .01, h: u + .01, fill: 0 }); c = e;
      }
    });
    ["Scan to", "open on", "a phone"].forEach((s, i) => o.push({ t: "text", x: capX, y: y + 6 + i * 3.4, size: 6.5, gray: .5, s }));
    return o;
  }

  // Drawing operations shared by the PDF and the canvas preview.
  function ops(title, id) {
    const o = [];
    for (const [cx, cy] of MARK.at) {
      o.push({ t: "rect", x: cx - MARK.size / 2, y: cy - MARK.size / 2, w: MARK.size, h: MARK.size, fill: 0 });
      o.push({ t: "rect", x: cx - MARK.inner / 2, y: cy - MARK.inner / 2, w: MARK.inner, h: MARK.inner, fill: 1 });
      o.push({ t: "rect", x: cx - MARK.core / 2, y: cy - MARK.core / 2, w: MARK.core, h: MARK.core, fill: 0 });
    }
    o.push({ t: "text", x: 28, y: 21, size: 8, gray: .45, s: "Dark pen, one symbol per box. Photograph from above with all four corner squares in view." });
    const x0 = left(LET), x1 = PAGE.w - x0;
    o.push({ t: "text", x: x0, y: 30, size: 8.5, gray: .2, s: "LETTERS" });
    if (id) {                                          // QR after Z · barcode · ID · barcode, the right one left of the QR
      o.push(...qr(editUrl(id), x1 - QRBOX.s, boxes[25].y, QRBOX.s, boxes[25].x + LET.cell + LET.gap));
      const [a, b] = bars(), w = barWidth(id), mid = (a + w + b) / 2;
      o.push(...barcode(id, a, SPLIT), ...barcode(id, b, SPLIT));
      o.push({ t: "text", x: mid - 5, y: SPLIT + 1, size: 6.5, gray: .45, s: id });
    } else o.push({ t: "line", x1: x0, y1: SPLIT, x2: x1, y2: SPLIT, gray: .72 });
    o.push({ t: "text", x: x0, y: SPLIT + 9.5, size: 8.5, gray: .2, s: "WORD SYMBOLS (optional)" });
    for (const b of boxes) {
      o.push({ t: "rect", x: b.x, y: b.y, w: b.s, h: b.s, stroke: .72 });
      for (const f of [.25, .75]) o.push({ t: "line", x1: b.x + 1.5, y1: b.y + b.s * f, x2: b.x + b.s - 1.5, y2: b.y + b.s * f, gray: .86, dash: true });
      if (b.kind === "letter") o.push({ t: "text", x: b.x + .3, y: b.y - 1.6, size: 8, gray: .55, s: b.key.toUpperCase() });
      else {
        o.push({ t: "line", x1: b.x, y1: b.y + b.s + 7, x2: b.x + b.s, y2: b.y + b.s + 7, gray: .72 });
        o.push({ t: "text", x: b.x, y: b.y + b.s + 10.5, size: 6, gray: .6, s: "write the word" });
      }
    }
    return o;
  }

  function drawCanvas(cv, title, id) {
    const c = cv.getContext("2d"), k = cv.width / PAGE.w;
    c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height);
    const g = v => `rgb(${v * 255 | 0},${v * 255 | 0},${v * 255 | 0})`;
    for (const op of ops(title, id)) {
      if (op.t === "rect") {
        if (op.fill !== undefined) { c.fillStyle = g(op.fill); c.fillRect(op.x * k, op.y * k, op.w * k, op.h * k); }
        else { c.strokeStyle = g(op.stroke); c.lineWidth = Math.max(1, .3 * k); c.strokeRect(op.x * k, op.y * k, op.w * k, op.h * k); }
      } else if (op.t === "line") {
        c.strokeStyle = g(op.gray); c.lineWidth = Math.max(1, .25 * k); c.setLineDash(op.dash ? [1.2 * k, 1.2 * k] : []);
        c.beginPath(); c.moveTo(op.x1 * k, op.y1 * k); c.lineTo(op.x2 * k, op.y2 * k); c.stroke(); c.setLineDash([]);
      } else { c.fillStyle = g(op.gray); c.font = `${op.size * .3528 * k}px Helvetica, Arial, sans-serif`; c.fillText(op.s, op.x * k, op.y * k); }
    }
  }

  // A PDF with one page per list of drawing operations.
  function pdfOf(pages) {
    const pt = 72 / 25.4, H = PAGE.h * pt, f = v => v.toFixed(2);
    const esc = s => s.replace(/[^\x20-\x7e]/g, "").replace(/[()\\]/g, m => "\\" + m);
    const streams = pages.map(list => {
      let s = "";
      for (const op of list) {
        if (op.t === "rect") {
          const x = op.x * pt, y = H - (op.y + op.h) * pt, w = op.w * pt, h = op.h * pt;
          s += op.fill !== undefined ? `${op.fill} g ${f(x)} ${f(y)} ${f(w)} ${f(h)} re f\n` : `${op.stroke} G 0.8 w ${f(x)} ${f(y)} ${f(w)} ${f(h)} re S\n`;
        } else if (op.t === "line") {
          s += `${op.gray} G 0.7 w ${op.dash ? "[3 3] 0 d" : "[] 0 d"} ${f(op.x1 * pt)} ${f(H - op.y1 * pt)} m ${f(op.x2 * pt)} ${f(H - op.y2 * pt)} l S [] 0 d\n`;
        } else s += `BT /F1 ${op.size} Tf ${op.gray} g ${f(op.x * pt)} ${f(H - op.y * pt)} Td (${esc(op.s)}) Tj ET\n`;
      }
      return s;
    });
    // objects: 1 catalog, 2 pages, 3 font, then a page and its contents for each page
    const n = pages.length, kids = streams.map((_, i) => `${4 + i * 2} 0 R`).join(" ");
    const objs = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Kids [${kids}] /Count ${n} >>`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
    streams.forEach((s, i) => objs.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(PAGE.w * pt)} ${f(H)}] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
      `<< /Length ${s.length} >>\nstream\n${s}endstream`));
    let out = "%PDF-1.4\n"; const offs = [];
    objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const x = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("");
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
    return new Blob([out], { type: "application/pdf" });
  }
  const pdf = (title, id) => pdfOf([ops(title, id)]);
  // A batch for handing out: one sheet per ID, then a page listing the IDs to keep.
  function batchPdf(ids) {
    const list = [{ t: "text", x: 20, y: 24, size: 13, gray: .2, s: `Template batch, ${ids.length} sheets` },
      { t: "text", x: 20, y: 31, size: 8, gray: .45, s: `Printed ${new Date().toISOString().slice(0, 10)}. Each sheet's QR code opens its alphabet; unpublished until someone publishes it.` }];
    ids.forEach((id, i) => {
      const col = i < 40 ? 0 : 1, row = i % 40, x = 20 + col * 95, y = 42 + row * 6;
      list.push({ t: "text", x, y, size: 8, gray: .2, s: `${String(i + 1).padStart(2, " ")}.  ${id}` },
        { t: "text", x: x + 22, y, size: 7, gray: .5, s: editUrl(id).replace(/^https?:\/\//, "") });
    });
    return pdfOf([...ids.map(id => ops("", id)), list]);
  }

  window.Template = { PAGE, MARK, TITLE, boxes, drawCanvas, pdf, batchPdf, C128, BAR, SPLIT, barWidth, bars };
})();
