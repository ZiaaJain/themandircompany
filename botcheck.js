/* =====================================================
   botcheck.js  —  "Are you human?" check for shoppers
   Put it right after products.js, inside <head>, on every
   customer page. It shows a short branded screen the first
   time someone visits (and again after ~5 hours). Most real
   people just see "Verifying..." for a second.
   Needs MC_API_URL and MC_TURNSTILE_SITE_KEY from products.js
   ===================================================== */
(function () {
  var PASS_KEY = "mc_visitor_pass";
  var PASS_HOURS = 5.5;          // server keeps a pass for 6 hours
  var SKIP_KEY = "mc_skip_check"; // set if the check itself could not load (blocked / offline)

  function skipped() {
    try { return sessionStorage.getItem(SKIP_KEY) === "1"; } catch (e) { return false; }
  }

  function enabled() {
    return typeof MC_TURNSTILE_SITE_KEY !== "undefined" &&
           MC_TURNSTILE_SITE_KEY && MC_TURNSTILE_SITE_KEY.indexOf("PASTE_") !== 0;
  }

  function hasValidPass() {
    try {
      var saved = JSON.parse(localStorage.getItem(PASS_KEY));
      return !!(saved && saved.pass && saved.exp > Date.now());
    } catch (e) { return false; }
  }

  var started = false, overlay = null, hideStyle = null, widgetId = null, msgEl = null;

  function start() {
    if (started || !enabled()) return;
    started = true;

    // keep the page hidden until the check is passed
    hideStyle = document.createElement("style");
    hideStyle.textContent = "body{visibility:hidden !important}";
    document.head.appendChild(hideStyle);

    if (document.body) buildOverlay();
    else document.addEventListener("DOMContentLoaded", buildOverlay);
  }

  function buildOverlay() {
    overlay = document.createElement("div");
    overlay.setAttribute("style",
      "visibility:visible;position:fixed;inset:0;z-index:99999;background:#fff6ea;" +
      "display:flex;align-items:center;justify-content:center;padding:20px;" +
      "font-family:'Plus Jakarta Sans',Arial,sans-serif;");
    overlay.innerHTML =
      '<div style="background:#fff;border:1px solid rgba(196,160,146,.25);border-radius:16px;' +
      'padding:36px 28px;max-width:380px;width:100%;text-align:center;' +
      'box-shadow:0 4px 18px rgba(196,160,146,.18);">' +
        '<div style="font-size:30px;margin-bottom:8px;">🪔</div>' +
        '<h2 style="margin:0 0 6px;font-size:22px;font-weight:600;color:#c4a092;">The Mandir Company</h2>' +
        '<p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#a37d6f;">' +
          'One moment, we are checking that you are a real person.</p>' +
        '<div id="mc-ts-box" style="display:flex;justify-content:center;min-height:65px;"></div>' +
        '<p id="mc-ts-msg" style="margin:12px 0 0;font-size:13px;color:#a37d6f;min-height:20px;"></p>' +
      '</div>';
    document.body.appendChild(overlay);
    msgEl = document.getElementById("mc-ts-msg");

    window.mcTurnstileReady = function () {
      widgetId = turnstile.render("#mc-ts-box", {
        sitekey: MC_TURNSTILE_SITE_KEY,
        callback: verify,
        "error-callback": function () { offerSkip("The check could not load. You can refresh, or continue."); },
        "expired-callback": function () { say("The check expired. Please tick it again."); }
      });
    };
    var s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=mcTurnstileReady";
    s.async = true;
    s.onerror = function () { offerSkip("The check could not load. Please check your connection, or continue."); };
    document.head.appendChild(s);
  }

  function say(text) { if (msgEl) msgEl.textContent = text; }

  // The check itself could not load (ad blocker, offline, wrong key...):
  // let the shopper carry on with the basic site instead of being stuck.
  function offerSkip(text) {
    say(text);
    if (!msgEl || document.getElementById("mc-skip-btn")) return;
    var btn = document.createElement("button");
    btn.id = "mc-skip-btn";
    btn.type = "button";
    btn.textContent = "Continue to the website";
    btn.setAttribute("style",
      "display:block;margin:14px auto 0;background:#c4a092;color:#fff;border:none;" +
      "border-radius:8px;padding:10px 20px;font-size:14px;font-weight:600;cursor:pointer;");
    btn.onclick = function () {
      try { sessionStorage.setItem(SKIP_KEY, "1"); } catch (e) {}
      location.reload();
    };
    msgEl.parentNode.appendChild(btn);
  }

  // Ask our server to confirm the check, and get a pass
  function verify(token) {
    say("Verifying...");
    var cb = "mcVisitorCb" + Date.now();
    var tag = document.createElement("script");
    window[cb] = function (r) {
      try { delete window[cb]; } catch (e) { window[cb] = undefined; }
      tag.remove();
      if (r && r.ok && r.pass) {
        try {
          localStorage.setItem(PASS_KEY, JSON.stringify({ pass: r.pass, exp: Date.now() + PASS_HOURS * 3600 * 1000 }));
        } catch (e) {}
        location.reload();   // reload so the page loads with the pass
      } else {
        say((r && r.error) || "Check failed. Please try again.");
        if (window.turnstile && widgetId !== null) turnstile.reset(widgetId);
      }
    };
    tag.src = MC_API_URL + "?action=visitor&cf=" + encodeURIComponent(token) + "&callback=" + cb;
    tag.onerror = function () {
      say("Could not reach the server. Please try again.");
      if (window.turnstile && widgetId !== null) turnstile.reset(widgetId);
    };
    document.head.appendChild(tag);
  }

  // Called by products.js when the server says the pass is missing / expired.
  // Returns true if the check is now showing.
  window.mcNeedVerify = function () {
    try { localStorage.removeItem(PASS_KEY); } catch (e) {}
    if (!enabled() || skipped()) return false;
    start();
    return true;
  };

  // First visit (or pass run out): show the check straight away
  if (enabled() && !hasValidPass() && !skipped()) start();
})();
