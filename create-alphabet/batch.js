/* Print a batch of templates (for handing out at an event): a quiet footer link, fenced by an
 * authenticator code. This is a fence, not a wall: the site is static, so anyone who edits the
 * page's JavaScript can get past it, and that's fine, since a batch is only blank sheets with
 * fresh random IDs and writes nothing anywhere.
 *
 * The authenticator secret is not in this file in the clear. SEALED is the secret encrypted with a
 * passphrase (PBKDF2-SHA-256 → AES-GCM), so reading the source doesn't give you the codes. The first
 * time on a device you enter the passphrase and a code; after that the device remembers the secret
 * and only asks for a code, until SEALED changes (a new key or passphrase), when it asks again.
 *
 * Set up once: open ?batch-setup, scan the QR with an authenticator app, choose a passphrase,
 * enter a code to confirm, and paste the sealed value it prints into SEALED below.
 */
(function () {
  const SEALED = {"s":"d-lMhcvqjYktI4tiWmJFHw","i":"T2pbxpMoEGs67nt7","c":"veuyYW088PnNimG0MvHkOCJGMg"};   // { s: salt, i: iv, c: ciphertext }, base64url
  const ROUNDS = 400000, MAX = 50, KEEP = "storia-batch-secret";
  const $ = id => document.getElementById(id), enc = new TextEncoder();
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  function base32(bytes) {
    let bits = "", out = "";
    for (const b of bytes) bits += b.toString(2).padStart(8, "0");
    for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)];
    return out;
  }
  function unbase32(text) {
    let bits = "";
    for (const ch of text) bits += B32.indexOf(ch).toString(2).padStart(5, "0");
    return Uint8Array.from({ length: Math.floor(bits.length / 8) }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8), 2));
  }

  // RFC 6238: HMAC-SHA-1 over the 30-second counter, 6 digits
  async function code(secret, counter) {
    const key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
    const msg = new DataView(new ArrayBuffer(8)); msg.setUint32(0, Math.floor(counter / 2 ** 32)); msg.setUint32(4, counter >>> 0);
    const h = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg.buffer)), o = h[19] & 15;
    return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, "0");
  }
  async function codeOk(secret, typed) {
    const t = Math.floor(Date.now() / 30000), v = typed.replace(/\s/g, "");
    if (!/^\d{6}$/.test(v)) return false;
    for (const d of [0, -1, 1]) if (await code(secret, t + d) === v) return true;   // allow a little clock drift
    return false;
  }

  async function keyFrom(pass, salt) {
    const base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: ROUNDS, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function seal(secret, pass) {
    const s = crypto.getRandomValues(new Uint8Array(16)), i = crypto.getRandomValues(new Uint8Array(12));
    const c = await crypto.subtle.encrypt({ name: "AES-GCM", iv: i }, await keyFrom(pass, s), secret);
    return { s: b64(s), i: b64(i), c: b64(c) };
  }
  async function unseal(pass) {
    try {
      return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(SEALED.i) }, await keyFrom(pass, unb64(SEALED.s)), unb64(SEALED.c)));
    } catch (e) { return null; }
  }
  // the secret this device remembers, tied to the sealed value it came from: a new SEALED means asking again
  const kept = () => {
    try { const v = JSON.parse(localStorage.getItem(KEEP)); return v && SEALED && v.c === SEALED.c ? unb64(v.k) : null; } catch (e) { return null; }
  };

  function qrCanvas(text, px) {
    const m = window.QR.matrix(text), n = m.length + 8, u = Math.floor(px / n), cv = document.createElement("canvas");
    cv.width = cv.height = u * n; const c = cv.getContext("2d");
    c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = "#000";
    m.forEach((row, r) => row.forEach((on, k) => { if (on) c.fillRect((k + 4) * u, (r + 4) * u, u, u); }));
    return cv;
  }

  // the dialog
  document.body.insertAdjacentHTML("beforeend", `
    <dialog class="batch" id="batchDlg">
      <form method="dialog" id="batchForm">
        <h3 id="batchTitle">Print a batch</h3>
        <div id="batchBody"></div>
        <p class="note" id="batchMsg" aria-live="polite"></p>
        <div class="row"><button class="btn main" id="batchGo" value="go">Download</button><button class="btn" value="cancel" formnovalidate>Close</button></div>
      </form>
    </dialog>`);
  const dlg = $("batchDlg"), body = $("batchBody");
  // status line; a problem is shown in red with the field it's about marked and focused
  const msg = t => { const m = $("batchMsg"); m.textContent = t; m.classList.remove("bad"); body.querySelectorAll(".bad").forEach(e => e.classList.remove("bad")); };
  const bad = (t, id) => { msg(t); $("batchMsg").classList.add("bad"); const f = id && $(id); if (f) { f.classList.add("bad"); f.focus(); f.select && f.select(); } };
  const field = (id, label, attrs) => `<div class="wide"><label for="${id}">${label}</label><input id="${id}" ${attrs}></div>`;
  let mode = "batch", setupSecret = null;

  function openBatch() {
    mode = "batch"; msg("");
    $("batchTitle").textContent = "Print a batch"; $("batchGo").textContent = "Download";
    if (!SEALED) { body.innerHTML = `<p class="note">Not set up yet. Open this page with <b>?batch-setup</b> first.</p>`; $("batchGo").hidden = true; dlg.showModal(); return; }
    $("batchGo").hidden = false;
    body.innerHTML = `<p class="note">One A4 sheet per new alphabet, each with its own ID and QR code, plus a page listing the IDs.</p><div class="fields">` +
      field("batchN", "How many sheets", `type="number" min="1" max="${MAX}" value="10" required`) +
      (kept() ? "" : field("batchPass", "Batch passphrase (first time on this device)", `type="password" autocomplete="off" required`)) +
      field("batchCode", "Authenticator code", `inputmode="numeric" autocomplete="one-time-code" pattern="\\d{6}" maxlength="6" placeholder="6 digits" required`) + `</div>`;
    dlg.showModal(); $("batchN").focus();
  }

  async function openSetup() {
    mode = "setup"; msg("");
    setupSecret = crypto.getRandomValues(new Uint8Array(20));
    const key = base32(setupSecret), uri = `otpauth://totp/Storia%20Lab:batch?secret=${key}&issuer=Storia%20Lab`;
    $("batchTitle").textContent = "Set up batch printing"; $("batchGo").textContent = "Seal"; $("batchGo").hidden = false;
    body.innerHTML = `<p class="note">1. In your authenticator app, add an account with this setup key (type it in, or scan the code). It's new each time this page opens and isn't saved anywhere.</p>` +
      `<p class="setkey" id="setKey">${key.match(/.{1,4}/g).join(" ")}</p>` +
      `<details><summary>Show as a QR code</summary><div class="qrbox"></div></details>` +
      `<div class="fields">` + field("setOwn", "Or use a key you already have (optional)", `autocomplete="off" spellcheck="false" placeholder="Letters A–Z and digits 2–7"`) +
      field("setPass", "2. Choose a batch passphrase", `type="password" autocomplete="new-password" minlength="8" required placeholder="At least 8 characters"`) +
      field("setPass2", "Again", `type="password" autocomplete="new-password" required`) +
      field("setCode", "3. Code from the app", `inputmode="numeric" pattern="\\d{6}" maxlength="6" placeholder="6 digits" required`) + `</div>` +
      `<textarea id="setOut" rows="3" readonly hidden></textarea>`;
    body.querySelector(".qrbox").append(qrCanvas(uri, 220));
    dlg.showModal();
  }

  $("batchForm").addEventListener("submit", async e => {
    if (e.submitter && e.submitter.value === "cancel") return;
    e.preventDefault(); const go = $("batchGo"); go.disabled = true;
    try {
      if (mode === "setup") {
        if ($("setPass").value !== $("setPass2").value) return bad("The passphrases don't match.", "setPass2");
        const own = $("setOwn").value.toUpperCase().replace(/[\s-]/g, "").replace(/=+$/, "");
        if (own) {
          if (!/^[A-Z2-7]{6,}$/.test(own)) return bad("A setup key uses only letters A–Z and digits 2–7, at least 6 of them.", "setOwn");
          setupSecret = unbase32(own);
        }
        if (!(await codeOk(setupSecret, $("setCode").value))) return bad("That code doesn't match. Check the app has this key, then try the current code.", "setCode");
        msg("Sealing…");
        const out = $("setOut"); out.value = "const SEALED = " + JSON.stringify(await seal(setupSecret, $("setPass").value)) + ";"; out.hidden = false; out.select();
        try { await navigator.clipboard.writeText(out.value); msg("Sealed and copied. Paste it over the SEALED line in create-alphabet/batch.js."); }
        catch (err) { msg("Sealed. Copy it and paste it over the SEALED line in create-alphabet/batch.js."); }
        return;
      }
      const n = Math.round(+$("batchN").value);
      if (!(n >= 1 && n <= MAX)) return bad(`Choose 1 to ${MAX} sheets.`, "batchN");
      let secret = kept();
      if (!secret) {
        msg("Checking…");
        secret = await unseal($("batchPass").value);
        if (!secret) return bad("That passphrase or code isn't right.", "batchPass");
      }
      if (!(await codeOk(secret, $("batchCode").value))) return bad(kept() ? "That code isn't right." : "That passphrase or code isn't right.", "batchCode");
      try { localStorage.setItem(KEEP, JSON.stringify({ c: SEALED.c, k: b64(secret) })); } catch (err) {}
      const ids = new Set(); while (ids.size < n) ids.add(window.Share.newId());
      const a = document.createElement("a");
      a.href = URL.createObjectURL(Template.batchPdf([...ids]));
      a.download = `alphabet-templates-${n}-${new Date().toISOString().slice(0, 10)}.pdf`;
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      msg(`Downloaded ${n} sheets.`);
      window.track && window.track("alphabet_batch_print", { sheets: n });
    } finally { go.disabled = false; }
  });

  const link = $("batchLink");
  if (link) link.onclick = e => { e.preventDefault(); openBatch(); };
  const q = new URLSearchParams(location.search);
  if (q.has("batch-setup")) openSetup(); else if (q.has("batch")) openBatch();
})();
