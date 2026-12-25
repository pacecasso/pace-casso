/* "Install app" for every page, the static landing page included. Loaded early:
   the browser offers its install prompt once, often before React is ready, so
   the offer is kept here. States: "" (cannot install, or already installed),
   "prompt" (Chrome, Edge, Android) and "ios" (Safari has no prompt, only
   Share > Add to Home Screen). */
(function () {
  var offer = null;
  var api = { state: "", install: install };
  window.paceInstall = api;
  function set(state) {
    api.state = state;
    window.dispatchEvent(new Event("paceinstall"));
    // plain pages mark their own button; React pages listen for the event
    document.querySelectorAll("[data-pace-install]").forEach(function (b) {
      b.hidden = !state;
    });
  }
  function install() {
    if (api.state === "ios") {
      window.alert("To install PaceCasso: tap the Share button, then Add to Home Screen.");
      return;
    }
    if (!offer) return;
    var o = offer;
    offer = null; // a prompt can be shown once
    o.prompt();
    set("");
  }
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    offer = e;
    set("prompt");
  });
  window.addEventListener("appinstalled", function () {
    offer = null;
    set("");
  });
  document.addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest("[data-pace-install]")) install();
  });
  var installed = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  var ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  function ready() {
    if (ios && !installed) set("ios");
    else set(api.state);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready);
  else ready();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(function () {});
})();
