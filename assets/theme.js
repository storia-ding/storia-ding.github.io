/* Theme switch shared by all Storia Lab pages. Load in <head> (not deferred) so the
 * saved theme applies before first paint. Fires "themechange" on window when switched;
 * canvas code can read colours with Theme.rgb("--c1") → "255, 90, 54".
 */
(function () {
  const KEY = "storia-theme", THEMES = [["ember", "Ember"], ["daylight", "Daylight"], ["aurora", "Aurora"]];
  const root = document.documentElement;
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  const set = t => {
    root.dataset.theme = t;
    try { localStorage.setItem(KEY, t); } catch (e) {}
    document.querySelectorAll(".theme-switch button").forEach(b => b.setAttribute("aria-pressed", b.dataset.t === t));
    window.dispatchEvent(new Event("themechange"));
  };
  root.dataset.theme = THEMES.some(([t]) => t === saved) ? saved : "daylight";

  window.Theme = {
    get: () => root.dataset.theme,
    rgb: name => getComputedStyle(root).getPropertyValue(name + "r").trim(),
    color: name => getComputedStyle(root).getPropertyValue(name).trim(),
  };

  document.addEventListener("DOMContentLoaded", () => {
    const box = document.createElement("div");
    box.className = "theme-switch"; box.setAttribute("role", "group"); box.setAttribute("aria-label", "Theme");
    box.innerHTML = THEMES.map(([t, label]) =>
      `<button type="button" data-t="${t}" aria-pressed="${t === root.dataset.theme}" title="${label}"><i></i><span>${label}</span></button>`).join("");
    box.addEventListener("click", e => { const b = e.target.closest("button"); if (b) set(b.dataset.t); });
    document.body.appendChild(box);
  });
})();
