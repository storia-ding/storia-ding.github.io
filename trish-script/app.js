(function () {
  const $ = id => document.getElementById(id);
  const FONT = '"Trish Script"';
  const LETTERS = "abcdefghijklmnopqrstuvwxyz";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const flash = (el, t) => { el.textContent = t; clearTimeout(el._t); el._t = setTimeout(() => el.textContent = "", 2200); };
  const copy = async (text, el) => {
    try { await navigator.clipboard.writeText(text); flash(el, "Copied"); } catch { flash(el, "Copy failed — select and copy by hand"); }
  };

  // ---------- tabs
  const tabs = ["enc", "dec", "img"];
  function show(name) {
    tabs.forEach(t => { $("tab-" + t).setAttribute("aria-selected", t === name); $("pane-" + t).hidden = t !== name; });
  }
  tabs.forEach((t, i) => {
    const b = $("tab-" + t);
    b.addEventListener("click", () => show(t));
    b.addEventListener("keydown", e => {
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return;
      const n = tabs[(i + d + tabs.length) % tabs.length]; show(n); $("tab-" + n).focus();
    });
  });

  // ---------- English → Trish
  const src = $("src"), out = $("out");
  const esc = s => s.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  let prev = "";
  function render() {
    const v = src.value; let i = 0;
    while (i < v.length && i < prev.length && v[i] === prev[i]) i++;
    out.innerHTML = v.length > i && !reduce ? esc(v.slice(0, i)) + `<span class="new">${esc(v.slice(i))}</span>` : esc(v);
    prev = v;
    const from = sig();
    if (from && v) out.insertAdjacentHTML("beforeend", `<div class="sign">${esc(from)}</div>`);
  }
  const sig = () => $("letterbox").hidden ? "" : $("lfrom").value.trim();
  src.addEventListener("input", render); render();

  let style = "paper"; out.dataset.look = style;
  document.querySelectorAll(".chip").forEach(c => c.addEventListener("click", () => {
    style = c.dataset.style; out.dataset.look = style;
    document.querySelectorAll(".chip").forEach(o => o.setAttribute("aria-pressed", o === c));
  }));
  $("copy").addEventListener("click", () => copy(src.value, $("msg")));

  function wrap(ctx, text, maxW) {
    const lines = [];
    for (const para of text.split("\n")) {
      let line = "";
      for (const word of para.split(/ +/)) {
        const t = line ? line + " " + word : word;
        if (line && ctx.measureText(t).width > maxW) { lines.push(line); line = word; } else line = t;
      }
      lines.push(line);
    }
    return lines;
  }
  // letter-paper rules: light blue lines under every text line + a red margin.
  // Light enough that the recognizer's threshold ignores them.
  // Neon follows the site theme: "丙火" orange-red under Ember and Daylight (neon needs a dark page,
  // and Daylight's accent is vermilion too), cyan under Aurora. Keep in step with style.css and letter/.
  const NEONS = {
    ember: { bg: "#3a1a26", bg2: "#56243a", rule: "rgba(255,140,100,.2)", margin: "rgba(255,90,60,.42)",
             glow: "rgba(255,92,48,.9)", glowFill: "#ff6a3d", ink: "#ffe9dc" },
    aurora: { bg: "#0d1430", bg2: "#1c1240", rule: "rgba(92,243,255,.18)", margin: "rgba(181,107,255,.5)",
              glow: "rgba(60,230,255,.9)", glowFill: "#5cf3ff", ink: "#e8fdff" },
  };
  const neonHue = () => document.documentElement.dataset.theme === "aurora" ? "aurora" : "ember";
  function ruled(x, W, H, firstY, lh, marginX, rule, margin) {
    x.save(); x.lineWidth = 1.5; x.strokeStyle = rule;
    let y = firstY; while (y - lh > 0) y -= lh;
    for (; y < H; y += lh) { x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke(); }
    x.strokeStyle = margin; x.beginPath(); x.moveTo(marginX, 0); x.lineTo(marginX, H); x.stroke();
    x.restore();
  }
  async function saveImage() {
    const text = src.value.trim();
    if (!text) return flash($("msg"), "Type something first");
    await document.fonts.load(`72px ${FONT}`);
    const k = 2, size = 72, lh = size * 1.5, pad = 70, maxW = 1100;
    const cv = document.createElement("canvas"), x = cv.getContext("2d");
    x.font = `${size}px ${FONT}, "Space Grotesk", sans-serif`;
    const lines = wrap(x, text, maxW), from = sig();
    if (from) lines.push("\u0000" + from);   // marker: right-aligned signature
    const w = Math.min(maxW, Math.max(...lines.map(l => x.measureText(l).width)));
    const extra = lh;
    cv.width = (w + pad * 2) * k; cv.height = (lines.length * lh + pad * 2 - (lh - size) + extra) * k;
    x.scale(k, k);
    const W = cv.width / k, H = cv.height / k, NEON = NEONS[neonHue()];
    if (style === "paper") {
      // warm letter paper: ivory, soft vignette, faint fibres, ochre rules, a thin inset frame.
      // All of it stays far lighter than the ink so Scan's threshold ignores it.
      x.fillStyle = "#f8eedc"; x.fillRect(0, 0, W, H);
      const g = x.createRadialGradient(W / 2, H * .4, 0, W / 2, H * .4, Math.max(W, H) * .75);
      g.addColorStop(0, "rgba(255,252,242,.6)"); g.addColorStop(1, "rgba(160,105,50,.1)");
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      for (let i = 0, n = W * H / 90; i < n; i++) {
        x.fillStyle = `rgba(${110 + Math.random() * 40 | 0},${70 + Math.random() * 30 | 0},30,${Math.random() * .045})`;
        x.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 2.5, .6 + Math.random());
      }
      ruled(x, W, H, pad + size * .9 + 10, lh, -10, "rgba(176,120,64,.2)", "rgba(0,0,0,0)");
      x.strokeStyle = "rgba(176,120,64,.3)"; x.lineWidth = 1; x.strokeRect(14.5, 14.5, W - 29, H - 29);
    } else {
      const g = x.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, NEON.bg); g.addColorStop(1, NEON.bg2);
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      ruled(x, W, H, pad + size * .9 + 10, lh, pad - 26, NEON.rule, NEON.margin);
    }
    x.font = `${size}px ${FONT}, "Space Grotesk", sans-serif`; x.textBaseline = "alphabetic";
    lines.forEach((l, i) => {
      const y = pad + size * .9 + i * lh, isSig = l[0] === "\u0000"; if (isSig) l = l.slice(1);
      const lx = isSig ? W - pad - x.measureText(l).width : pad;
      if (style === "night") {
        x.shadowColor = NEON.glow; x.shadowBlur = 18; x.fillStyle = NEON.glowFill;
        x.fillText(l, lx, y); x.shadowBlur = 0; x.fillStyle = NEON.ink; x.fillText(l, lx, y);
      } else { x.fillStyle = "#5a1f14"; x.fillText(l, lx, y); }
    });
    // filename: short hash of text + style, so the English never shows in the filename
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(style + (style === "night" ? neonHue() : "") + "\n" + text));
    const name = "trish-script-" + [...new Uint8Array(digest).slice(0, 3)].map(v => v.toString(16).padStart(2, "0")).join("") + ".png";
    cv.toBlob(b => {
      const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      flash($("msg"), "Saved " + name);
    }, "image/png");
  }
  $("saveImg").addEventListener("click", saveImage);

  // ---------- Trish → English
  let typed = "";
  function renderTyped() { $("typed").textContent = typed; $("decoded").textContent = typed; }
  const keys = $("keys");
  keys.innerHTML = [...LETTERS].map(c => `<button type="button" data-c="${c}" aria-label="${c.toUpperCase()}"><i>${c.toUpperCase()}</i>${c}</button>`).join("")
    + `<button type="button" class="wide" data-c=" " aria-label="Space">Space</button>`
    + `<button type="button" class="wide2" data-act="back" aria-label="Backspace">⌫</button>`;
  keys.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    typed = b.dataset.act === "back" ? typed.slice(0, -1) : typed + b.dataset.c; renderTyped();
  });
  // physical keyboard while this tab is open
  document.addEventListener("keydown", e => {
    if ($("pane-dec").hidden || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (k.length === 1 && LETTERS.includes(k)) typed += k;
    else if (e.key === " ") { e.preventDefault(); if (e.target.blur && e.target !== document.body) e.target.blur(); typed += " "; }
    else if (e.key === "Backspace") { e.preventDefault(); typed = typed.slice(0, -1); }
    else return;
    renderTyped();
  });
  $("clear").addEventListener("click", () => { typed = ""; renderTyped(); });
  $("copyDec").addEventListener("click", () => copy(typed, $("msgDec")));
  renderTyped();


  // ---------- Image → English
  const drop = $("drop"), file = $("file"), scan = $("scan"), sc = $("scanCanvas"), beam = $("beam");
  let lastText = "";
  drop.addEventListener("click", () => file.click());
  drop.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); file.click(); } });
  file.addEventListener("change", () => file.files[0] && handle(file.files[0]));
  ["dragenter", "dragover"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", e => { const f = [...e.dataTransfer.files].find(f => f.type.startsWith("image/")); if (f) handle(f); });
  document.addEventListener("paste", e => {
    const it = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith("image/"));
    if (it) { e.preventDefault(); show("img"); handle(it.getAsFile()); }
  });

  function loadImage(blob) {
    return new Promise((res, rej) => {
      const img = new Image(); img.onload = () => res(img); img.onerror = rej; img.src = URL.createObjectURL(blob);
    });
  }
  async function handle(blob) {
    let img;
    try { img = await loadImage(blob); } catch { return flash($("msgImg"), "That file is not an image I can read"); }
    const k = Math.min(1, 1400 / Math.max(img.width, img.height));
    sc.width = Math.round(img.width * k); sc.height = Math.round(img.height * k);
    const x = sc.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, sc.width, sc.height); x.drawImage(img, 0, 0, sc.width, sc.height);
    drop.hidden = true; scan.hidden = false;
    $("imgOut").textContent = ""; $("imgInfo").textContent = "Scanning…"; beam.classList.add("on");
    const [r] = await Promise.all([window.TT.recognize(sc), new Promise(r => setTimeout(r, reduce ? 0 : 1100))]);
    beam.classList.remove("on");
    lastText = r.text;
    // overlay: a box and the letter on every glyph found
    x.lineWidth = Math.max(1.5, sc.width / 600);
    // green = sure, amber = unsure (its best guess gets a "?")
    for (const g of r.glyphs) {
      const col = g.low ? "#ffb020" : "#2fcf7a";
      x.strokeStyle = col; x.strokeRect(g.x - 2, g.y - 2, g.w + 4, g.h + 4);
      const fs = Math.max(12, Math.min(28, g.h * .4)), label = (g.ch || "").toUpperCase() + (g.low ? "?" : "");
      x.font = `700 ${fs}px "Space Grotesk", sans-serif`;
      x.fillStyle = "rgba(5,6,13,.85)"; x.fillRect(g.x - 2, g.y - fs - 6, x.measureText(label).width + 6, fs + 4);
      x.fillStyle = col; x.fillText(label, g.x + 1, g.y - 6);
    }
    // the text: unsure symbols become a boxed "?" (copied as ⍰), with the guess on hover
    const out = $("imgOut"); out.textContent = "";
    r.lines.forEach((l, li) => {
      if (li) out.append("\n");
      l.forEach((w, wi) => {
        if (wi) out.append(" ");
        let run = "";
        const flush = () => { if (run) out.append(run.replace(/''/g, '"')); run = ""; };
        for (const g of w) {
          if (!g.low) { run += g.ch; continue; }
          flush();
          const u = document.createElement("span");
          u.className = "unsure"; u.textContent = window.TT.UNSURE; u.title = g.ch ? `Not sure: maybe "${g.ch}"` : "Couldn't read this one";
          out.append(u);
        }
        flush();
      });
    });
    const nLow = r.glyphs.filter(g => g.low).length;
    $("imgInfo").textContent = r.glyphs.length
      ? `Found ${r.glyphs.length} symbol${r.glyphs.length > 1 ? "s" : ""} on ${r.lines.length} line${r.lines.length > 1 ? "s" : ""} · match ${Math.round(r.confidence * 100)}%`
        + (nLow ? ` · ${nLow} unsure, marked ${window.TT.UNSURE}` : "")
      : "No symbols found. Try a sharper, straighter image with a plain background.";
  }
  $("copyImg").addEventListener("click", () => copy(lastText, $("msgImg")));
  $("toEnc").addEventListener("click", () => { src.value = lastText; render(); show("enc"); src.focus(); });
  $("again").addEventListener("click", () => { scan.hidden = true; drop.hidden = false; file.value = ""; drop.focus(); });

  // ---------- Send as a letter → a link that carries the whole letter
  const lf = $("lfrom"), lp = $("lpass"), lh = $("lhint"), box = $("letterbox"), asL = $("asLetter");
  function openBox(open) {
    box.hidden = !open; asL.setAttribute("aria-expanded", open);
    asL.textContent = open ? "Send as a letter ▴" : "Send as a letter ▾";
    render();
  }
  asL.addEventListener("click", () => openBox(box.hidden));
  const stale = () => { $("lhintRow").hidden = !lp.value.trim(); $("linkout").hidden = true; };
  lf.addEventListener("input", () => { render(); stale(); });
  [lp, lh].forEach(el => el.addEventListener("input", stale));
  src.addEventListener("input", stale);
  document.querySelectorAll(".chip").forEach(c => c.addEventListener("click", stale));
  window.addEventListener("themechange", () => { if (style === "night") stale(); });
  $("mklink").addEventListener("click", async () => {
    const text = src.value.replace(/\s+$/, "");
    if (!text.trim()) return flash($("msgL"), "Write something first");
    const d = new Date(), date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const locked = !!lp.value.trim();
    const frag = await Letter.pack({ text, from: lf.value.trim(), date, look: style === "night" ? "neon" : "paper", hue: neonHue() }, lp.value, locked ? lh.value.trim() : "");
    const url = new URL("letter/", location.href); url.hash = frag;
    $("lurl").value = url.href; $("openL").href = url.href; $("linkout").hidden = false;
    $("lnote").textContent = (locked ? "Locked. The passphrase ignores capitals and extra spaces, and can't be recovered if forgotten. " : "Anyone with this link can open it. ")
      + "The letter lives inside the link itself: nothing is uploaded or stored."
      + (url.href.length > 6000 ? " It's a very long link; some chat apps may cut it short." : "");
    $("lurl").select();
  });
  $("copyL").addEventListener("click", () => copy($("lurl").value, $("msgL")));

  // open a tab from the address: #dec, #img, or #write (Encode with the letter open)
  const fromHash = () => {
    const t = location.hash.slice(1);
    if (t === "write") { show("enc"); openBox(true); } else if (tabs.includes(t)) show(t);
  };
  addEventListener("hashchange", fromHash); fromHash();

  // ---------- background: drifting symbols
  const cv = $("bg"), bx = cv.getContext("2d"); let W, H, P = [];
  let C; const readC = () => C = ["--c1", "--c2", "--c3"].map(Theme.rgb); readC();
  addEventListener("themechange", () => { readC(); if (reduce) draw(); });
  function size() {
    const d = devicePixelRatio || 1; W = cv.width = innerWidth * d; H = cv.height = innerHeight * d;
    const n = Math.min(75, Math.round(innerWidth * innerHeight / 17000));
    P = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, z: .3 + Math.random() * .8, c: LETTERS[Math.random() * 26 | 0], r: Math.random() * 6.28, v: (Math.random() - .5) * .0015, h: Math.random() }));
  }
  function draw() {
    const d = devicePixelRatio || 1; bx.clearRect(0, 0, W, H);
    for (const p of P) {
      p.y -= p.z * .15 * d; p.r += p.v; if (p.y < -60) { p.y = H + 60; p.x = Math.random() * W; }
      bx.save(); bx.translate(p.x, p.y); bx.rotate(p.r);
      bx.font = `${(14 + p.z * 28) * d}px ${FONT}`;
      const a = .05 + p.z * .12;
      bx.fillStyle = `rgba(${p.h < .6 ? C[0] : p.h < .85 ? C[1] : C[2]},${a})`;
      bx.fillText(p.c, 0, 0); bx.restore();
    }
    if (!reduce) requestAnimationFrame(draw);
  }
  addEventListener("resize", size); size();
  document.fonts.load(`30px ${FONT}`).then(draw);
  window.TT && window.TT.ready();
})();
