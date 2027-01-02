/* Visitor counts for Storia Lab (Google Analytics 4, the "storia-lab" Firebase project).
 * Runs only on the live site. Sends the page path and ?id= only, never the #fragment,
 * because letters live there. window.track(name, params) logs a custom event (no-op elsewhere).
 */
(function () {
  const ID = "G-5D50CPHFNZ";
  window.track = () => {};
  if (location.hostname !== "storia-ding.github.io") return;
  window.dataLayer = window.dataLayer || [];
  function gtag() { dataLayer.push(arguments); }
  gtag("js", new Date());
  gtag("config", ID, { page_location: location.origin + location.pathname + location.search });
  window.track = (name, params) => { try { gtag("event", name, params || {}); } catch (e) {} };
  const s = document.createElement("script");
  s.async = true; s.src = "https://www.googletagmanager.com/gtag/js?id=" + ID;
  document.head.appendChild(s);
})();
