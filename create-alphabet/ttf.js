/* Minimal TrueType writer.
 * build({ name, glyphs: [{ name, unicodes: [cp...], advance, contours: [[ [x,y,onCurve], ... ]] }],
 *         ligatures: [{ components: [glyphIndex...], glyph: glyphIndex }],
 *         ascender, descender, unitsPerEm }) -> ArrayBuffer
 * Glyph 0 must be .notdef. Ligatures go into GSUB as "liga" (and "rlig", which most
 * shaping engines apply even when standard ligatures are switched off).
 */
(function () {
  class W {
    constructor() { this.a = []; }
    u8(v) { this.a.push(v & 255); return this; }
    u16(v) { this.a.push((v >> 8) & 255, v & 255); return this; }
    i16(v) { return this.u16(v < 0 ? v + 65536 : v); }
    u32(v) { this.a.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); return this; }
    tag(s) { for (const c of s) this.u8(c.charCodeAt(0)); return this; }
    bytes(b) { for (const v of b) this.a.push(v); return this; }
    pad4() { while (this.a.length % 4) this.a.push(0); return this; }
    get length() { return this.a.length; }
  }

  function glyf(g) {
    const w = new W();
    const cs = g.contours.filter(c => c.length >= 2);
    if (!cs.length) return { bytes: [], box: [0, 0, 0, 0], pts: 0, n: 0 };
    let xMin = 1e9, yMin = 1e9, xMax = -1e9, yMax = -1e9, total = 0;
    for (const c of cs) for (const [x, y] of c) { xMin = Math.min(xMin, x); yMin = Math.min(yMin, y); xMax = Math.max(xMax, x); yMax = Math.max(yMax, y); }
    w.i16(cs.length).i16(xMin).i16(yMin).i16(xMax).i16(yMax);
    for (const c of cs) { total += c.length; w.u16(total - 1); }
    w.u16(0); // no instructions
    for (const c of cs) for (const p of c) w.u8(p[2] ? 1 : 0);
    let px = 0, py = 0;
    for (const c of cs) for (const p of c) { w.i16(p[0] - px); px = p[0]; }
    for (const c of cs) for (const p of c) { w.i16(p[1] - py); py = p[1]; }
    return { bytes: w.pad4().a, box: [xMin, yMin, xMax, yMax], pts: total, n: cs.length };
  }

  function cmap(glyphs) {
    const map = [];
    glyphs.forEach((g, i) => (g.unicodes || []).forEach(u => map.push([u, i])));
    map.sort((a, b) => a[0] - b[0]);
    const segs = map.map(([u, gid]) => [u, u, (gid - u + 65536) % 65536]);
    segs.push([0xffff, 0xffff, 1]);
    const n = segs.length, w = new W();
    w.u16(0).u16(1); // version, one encoding record
    w.u16(3).u16(1).u32(12);
    const len = 16 + n * 8;
    w.u16(4).u16(len).u16(0).u16(n * 2);
    const es = Math.floor(Math.log2(n)), sr = 2 * 2 ** es;
    w.u16(sr).u16(es).u16(n * 2 - sr);
    segs.forEach(s => w.u16(s[1])); w.u16(0);
    segs.forEach(s => w.u16(s[0]));
    segs.forEach(s => w.u16(s[2]));
    segs.forEach(() => w.u16(0));
    return w.a;
  }

  function utf16(s) { const b = []; for (const c of s) { const v = c.charCodeAt(0); b.push(v >> 8, v & 255); } return b; }
  function nameTable(family) {
    const ps = (family.replace(/[^A-Za-z0-9]/g, "") || "MyAlphabet") + "-Regular";
    const recs = [[1, family], [2, "Regular"], [3, ps + ";storia-lab"], [4, family], [5, "Version 1.000"], [6, ps]];
    const strs = recs.map(r => utf16(r[1]));
    const w = new W(); w.u16(0).u16(recs.length).u16(6 + recs.length * 12);
    let off = 0;
    recs.forEach((r, i) => { w.u16(3).u16(1).u16(0x409).u16(r[0]).u16(strs[i].length).u16(off); off += strs[i].length; });
    strs.forEach(s => w.bytes(s));
    return w.a;
  }

  function gsub(ligs) {
    // group by first component; longer ligatures first within a set
    const sets = new Map();
    for (const l of ligs) { if (l.components.length < 2) continue; const f = l.components[0]; (sets.get(f) || sets.set(f, []).get(f)).push(l); }
    const firsts = [...sets.keys()].sort((a, b) => a - b);
    if (!firsts.length) return null;
    // LigatureSubst subtable
    const sub = new W(), setBlobs = firsts.map(f => {
      const ls = sets.get(f).sort((a, b) => b.components.length - a.components.length);
      const w = new W(); w.u16(ls.length);
      let off = 2 + ls.length * 2; const bodies = [];
      ls.forEach(l => { w.u16(off); const b = new W().u16(l.glyph).u16(l.components.length); l.components.slice(1).forEach(c => b.u16(c)); bodies.push(b.a); off += b.length; });
      bodies.forEach(b => w.bytes(b));
      return w.a;
    });
    const cov = new W().u16(1).u16(firsts.length); firsts.forEach(f => cov.u16(f));
    const head = 6 + firsts.length * 2;
    sub.u16(1).u16(head).u16(firsts.length);
    let off = head + cov.length;
    setBlobs.forEach(b => { sub.u16(off); off += b.length; });
    sub.bytes(cov.a); setBlobs.forEach(b => sub.bytes(b));
    // Lookup list: one lookup, type 4
    const lookup = new W().u16(4).u16(0).u16(1).u16(8).bytes(sub.a);
    const lookupList = new W().u16(1).u16(4).bytes(lookup.a);
    // Feature list: liga + rlig -> lookup 0 (sorted by tag)
    const feats = ["liga", "rlig"];
    const fl = new W().u16(feats.length);
    const fBase = 2 + feats.length * 6;
    feats.forEach((t, i) => fl.tag(t).u16(fBase + i * 6));
    feats.forEach(() => fl.u16(0).u16(1).u16(0));
    // Script list: DFLT and latn, default LangSys uses both features
    const scripts = ["DFLT", "latn"];
    const sl = new W().u16(scripts.length);
    const sBase = 2 + scripts.length * 6, sLen = 4 + 6 + feats.length * 2;
    scripts.forEach((t, i) => sl.tag(t).u16(sBase + i * sLen));
    scripts.forEach(() => { sl.u16(4).u16(0); sl.u16(0).u16(0xffff).u16(feats.length); feats.forEach((_, i) => sl.u16(i)); });
    const w = new W(); w.u32(0x00010000);
    const o1 = 10, o2 = o1 + sl.length, o3 = o2 + fl.length;
    w.u16(o1).u16(o2).u16(o3).bytes(sl.a).bytes(fl.a).bytes(lookupList.a);
    return w.a;
  }

  function build(f) {
    const upm = f.unitsPerEm || 1000, asc = f.ascender, desc = f.descender;
    const gl = f.glyphs.map(glyf);
    const num = f.glyphs.length;
    let xMin = 0, yMin = 0, xMax = 0, yMax = 0, maxPts = 0, maxC = 0, advMax = 0, minL = 0, minR = 0, maxExt = 0, first = true;
    gl.forEach((g, i) => {
      const adv = f.glyphs[i].advance; advMax = Math.max(advMax, adv);
      maxPts = Math.max(maxPts, g.pts); maxC = Math.max(maxC, g.n);
      if (!g.n) return;
      const [a, b, c, d] = g.box;
      if (first) { xMin = a; yMin = b; xMax = c; yMax = d; minL = a; minR = adv - c; maxExt = c; first = false; }
      xMin = Math.min(xMin, a); yMin = Math.min(yMin, b); xMax = Math.max(xMax, c); yMax = Math.max(yMax, d);
      minL = Math.min(minL, a); minR = Math.min(minR, adv - c); maxExt = Math.max(maxExt, c);
    });
    const glyfT = new W(), locaT = new W();
    gl.forEach(g => { locaT.u32(glyfT.length); glyfT.bytes(g.bytes); });
    locaT.u32(glyfT.length);
    const head = new W().u32(0x00010000).u32(0x00010000).u32(0).u32(0x5f0f3cf5).u16(0b1011).u16(upm)
      .u32(0).u32(0).u32(0).u32(0) // created / modified
      .i16(xMin).i16(yMin).i16(xMax).i16(yMax).u16(0).u16(8).i16(2).i16(1).i16(0);
    const hhea = new W().u32(0x00010000).i16(asc).i16(desc).i16(0).u16(advMax).i16(minL).i16(minR).i16(maxExt)
      .i16(1).i16(0).i16(0).i16(0).i16(0).i16(0).i16(0).i16(0).u16(num);
    const hmtx = new W(); f.glyphs.forEach((g, i) => hmtx.u16(g.advance).i16(gl[i].n ? gl[i].box[0] : 0));
    const maxp = new W().u32(0x00010000).u16(num).u16(maxPts).u16(maxC).u16(0).u16(0).u16(2)
      .u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0);
    const cps = f.glyphs.flatMap(g => g.unicodes || []);
    const os2 = new W().u16(4).i16(Math.round(advMax / 2)).u16(400).u16(5).u16(0)
      .i16(650).i16(600).i16(0).i16(75).i16(650).i16(600).i16(0).i16(350).i16(50).i16(250).i16(0)
      .bytes([2, 0, 5, 3, 0, 0, 0, 0, 0, 0]) // panose
      .u32(1).u32(0).u32(0).u32(0).tag("STOR").u16(0x40)
      .u16(Math.min(...cps)).u16(Math.max(...cps))
      .i16(asc).i16(desc).i16(0).u16(asc).u16(-desc).u32(1).u32(0)
      .i16(Math.round(asc * .5)).i16(Math.round(asc * .7)).u16(0).u16(32).u16(0);
    const post = new W().u32(0x00030000).u32(0).i16(-100).i16(50).u32(0).u32(0).u32(0).u32(0).u32(0);
    const tables = { "OS/2": os2.a, cmap: cmap(f.glyphs), glyf: glyfT.a, head: head.a, hhea: hhea.a, hmtx: hmtx.a, loca: locaT.a, maxp: maxp.a, name: nameTable(f.name), post: post.a };
    const g = gsub(f.ligatures || []); if (g) tables.GSUB = g;
    const tags = Object.keys(tables).sort();
    const n = tags.length, es = Math.floor(Math.log2(n)), sr = 16 * 2 ** es;
    const w = new W().u32(0x00010000).u16(n).u16(sr).u16(es).u16(n * 16 - sr);
    let off = 12 + n * 16; const body = new W(), recs = [];
    for (const t of tags) {
      const d = tables[t]; recs.push([t, sum(d), off + body.length, d.length]);
      body.bytes(d).pad4();
    }
    recs.forEach(r => w.tag(r[0]).u32(r[1]).u32(r[2]).u32(r[3]));
    w.bytes(body.a);
    const out = new Uint8Array(w.a);
    // checkSumAdjustment
    const headOff = recs.find(r => r[0] === "head")[2];
    const adj = (0xb1b0afba - sum(out)) >>> 0;
    new DataView(out.buffer).setUint32(headOff + 8, adj);
    return out.buffer;
  }

  function sum(b) {
    let s = 0;
    for (let i = 0; i < b.length; i += 4) s = (s + (((b[i] << 24) | ((b[i + 1] || 0) << 16) | ((b[i + 2] || 0) << 8) | (b[i + 3] || 0)) >>> 0)) >>> 0;
    return s;
  }

  window.TTF = { build };
})();
