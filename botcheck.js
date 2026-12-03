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
           MC_TURNSTILE_SITE_KEY && MC_TURNSTILE_SITE_KEY.indexOf("PASTE_") !== 0 &&
           typeof MC_API_URL !== "undefined" && MC_API_URL;
  }

  function hasValidPass() {
    try {
      var saved = JSON.parse(localStorage.getItem(PASS_KEY));
      return !!(saved && saved.pass && saved.exp > Date.now());
    } catch (e) { return false; }
  }

  var started = false;
  var verifying = false;
  var overlay = null;
  var hideStyle = null;
  var widgetId = null;
  var msgEl = null;

  function hidePage() {
    if (!hideStyle) {
      hideStyle = document.createElement("style");
      hideStyle.id = "mc-hide-style";
      hideStyle.textContent = "body{visibility:hidden !important}";
      document.head.appendChild(hideStyle);
    }
  }

  function showPage() {
    if (hideStyle && hideStyle.parentNode) {
      hideStyle.parentNode.removeChild(hideStyle);
    }
    hideStyle = null;
    if (overlay && overlay.parentNode) {
      overlay.parentNode.removeChild(overlay);
    }
    overlay = null;
    started = false;
    verifying = false;
  }

  function start() {
    if (started || !enabled()) {
      showPage();
      return;
    }
    started = true;
    hidePage();

    if (document.body) buildOverlay();
    else document.addEventListener("DOMContentLoaded", buildOverlay);
  }

  function buildOverlay() {
    if (overlay) return;
    overlay = document.createElement("div");
    overlay.id = "mc-botcheck-overlay";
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
      if (!window.turnstile || !document.getElementById("mc-ts-box")) return;
      if (widgetId !== null) {
        try { turnstile.remove(widgetId); } catch (e) {}
        widgetId = null;
      }
      widgetId = turnstile.render("#mc-ts-box", {
        sitekey: MC_TURNSTILE_SITE_KEY,
        callback: verify,
        "error-callback": function () {
          verifying = false;
          offerSkip("The check could not load. You can refresh, or continue.");
        },
        "expired-callback": function () {
          verifying = false;
          say("The check expired. Please tick it again.");
        }
      });
    };

    if (!document.getElementById("mc-turnstile-script")) {
      var s = document.createElement("script");
      s.id = "mc-turnstile-script";
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=mcTurnstileReady";
      s.async = true;
      s.onerror = function () {
        verifying = false;
        offerSkip("The check could not load. Please check your connection, or continue.");
      };
      document.head.appendChild(s);
    } else if (window.turnstile) {
      window.mcTurnstileReady();
    }
  }

  function say(text) {
    if (msgEl) msgEl.textContent = text;
  }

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
      showPage();
    };
    msgEl.parentNode.appendChild(btn);
  }

  function verify(token) {
    if (verifying || !token) return;
    verifying = true;
    say("Verifying...");

    var cb = "mcVisitorCb" + Date.now() + "_" + Math.floor(Math.random() * 1000);
    var tag = document.createElement("script");
    var finished = false;

    var timer = setTimeout(function () {
      if (finished) return;
      finished = true;
      verifying = false;
      cleanup();
      offerSkip("Could not reach the server. You can try again or continue.");
      if (window.turnstile && widgetId !== null) {
        try { turnstile.reset(widgetId); } catch (e) {}
      }
    }, 10000);

    function cleanup() {
      clearTimeout(timer);
      try { delete window[cb]; } catch (e) { window[cb] = undefined; }
      if (tag && tag.parentNode) tag.parentNode.removeChild(tag);
    }

    window[cb] = function (r) {
      if (finished) return;
      finished = true;
      cleanup();

      if (r && r.ok && r.pass) {
        try {
          localStorage.setItem(PASS_KEY, JSON.stringify({
            pass: r.pass,
            exp: Date.now() + PASS_HOURS * 3600 * 1000
          }));
        } catch (e) {}
        say("Verified!");
        showPage();
        if (typeof window.mcOnVisitorVerified === "function") {
          try { window.mcOnVisitorVerified(r.pass); } catch (e) {}
        }
      } else {
        verifying = false;
        say((r && r.error) || "Check failed. Please try again.");
        if (window.turnstile && widgetId !== null) {
          try { turnstile.reset(widgetId); } catch (e) {}
        }
      }
    };

    var sep = MC_API_URL.indexOf("?") === -1 ? "?" : "&";
    tag.src = MC_API_URL + sep + "action=visitor&cf=" + encodeURIComponent(token) + "&callback=" + encodeURIComponent(cb);
    tag.onerror = function () {
      if (finished) return;
      finished = true;
      cleanup();
      verifying = false;
      offerSkip("Could not reach the server. You can try again or continue.");
      if (window.turnstile && widgetId !== null) {
        try { turnstile.reset(widgetId); } catch (e) {}
      }
    };
    document.head.appendChild(tag);
  }

  window.mcNeedVerify = function () {
    try { localStorage.removeItem(PASS_KEY); } catch (e) {}
    if (!enabled() || skipped()) {
      showPage();
      return false;
    }
    start();
    return true;
  };

  if (enabled() && !hasValidPass() && !skipped()) {
    start();
  }
})();
