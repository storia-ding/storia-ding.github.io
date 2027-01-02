/* A small eye button inside every passphrase field: tap to show what you typed, tap again to hide it. */
(function () {
  const css = `.pw{position:relative;display:block;flex:1 1 200px;min-width:0}
.pw>input{width:100%;box-sizing:border-box;padding-right:48px!important}
.pw>button{position:absolute;top:50%;right:6px;transform:translateY(-50%);width:36px;height:36px;display:grid;place-items:center;border:0;border-radius:999px;background:transparent;color:var(--soft);cursor:pointer;padding:0}
.pw>button:hover,.pw>button:focus-visible{color:var(--c1);background:rgba(var(--c1r),.08)}
.pw>button svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.pw>button .off{display:none}.pw>button[aria-pressed=true] .on{display:none}.pw>button[aria-pressed=true] .off{display:block}`;
  const icon = `<svg viewBox="0 0 24 24" aria-hidden="true"><g class="on"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></g>`
    + `<g class="off"><path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a10 10 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></g></svg>`;
  function add(input) {
    if (input.parentNode.classList.contains("pw")) return;
    const wrap = document.createElement("span"), btn = document.createElement("button");
    wrap.className = "pw"; input.before(wrap); wrap.append(input, btn);
    btn.type = "button"; btn.innerHTML = icon;
    const set = show => {
      input.type = show ? "text" : "password";
      btn.setAttribute("aria-pressed", show); btn.setAttribute("aria-label", show ? "Hide passphrase" : "Show passphrase"); btn.title = btn.getAttribute("aria-label");
    };
    set(false);
    btn.onclick = () => { const at = input.selectionStart; set(input.type === "password"); input.focus(); try { input.setSelectionRange(at, at); } catch (e) {} };
    input.form && input.form.addEventListener("submit", () => set(false));   // hidden again once it's used
  }
  function run() {
    const s = document.createElement("style"); s.textContent = css; document.head.append(s);
    document.querySelectorAll("input[type=password]").forEach(add);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run); else run();
})();
