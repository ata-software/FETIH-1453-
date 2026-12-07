// FETIH 1453 v2.0 RaCH - iOS Safari PWA, Pinch-Zoom, Portrait Guard & Offline Progress
(function () {
  document.addEventListener("contextmenu", function (e) { e.preventDefault(); }, { passive: false });
  ["gesturestart", "gesturechange", "gestureend"].forEach(function (ev) {
    document.addEventListener(ev, function (e) { e.preventDefault(); }, { passive: false });
  });

  // iOS Safari 2-finger pinch-to-zoom bridge for 3D canvas & world map canvas
  var lastPinchDist = 0;
  var pinchTarget = null;
  document.addEventListener("touchstart", function (e) {
    if (e.touches && e.touches.length === 2 && e.target && e.target.tagName === "CANVAS") {
      pinchTarget = e.target;
      lastPinchDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
    }
  }, { passive: true });

  document.addEventListener("touchmove", function (e) {
    if (e.touches && e.touches.length === 2 && pinchTarget && e.target === pinchTarget) {
      e.preventDefault();
      var d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (lastPinchDist > 0) {
        var delta = (lastPinchDist - d) * 2.2;
        if (Math.abs(delta) > 0.5) {
          pinchTarget.dispatchEvent(new WheelEvent("wheel", {
            deltaY: delta,
            clientX: (e.touches[0].clientX + e.touches[1].clientX) * 0.5,
            clientY: (e.touches[0].clientY + e.touches[1].clientY) * 0.5,
            bubbles: true,
            cancelable: true
          }));
        }
      }
      lastPinchDist = d;
    }
  }, { passive: false });

  document.addEventListener("touchend", function (e) {
    if (!e.touches || e.touches.length < 2) {
      lastPinchDist = 0;
      pinchTarget = null;
    }
  }, { passive: true });

  // Portrait orientation guard
  function syncOrientationOverlay() {
    var isPortrait = window.innerHeight > window.innerWidth;
    var ov = document.getElementById("iosPortraitOverlay");
    if (!ov && isPortrait) {
      ov = document.createElement("div");
      ov.id = "iosPortraitOverlay";
      ov.style.cssText = "position:fixed;inset:0;z-index:99999;background:linear-gradient(180deg,#120e0b,#1c1510);color:#f3ead6;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;";
      ov.innerHTML = '<img src="./favicon.ico" alt="FETİH 1453" style="width:72px;height:72px;border-radius:16px;margin-bottom:16px;box-shadow:0 8px 24px rgba(0,0,0,.6);"><div style="font-size:18px;font-weight:700;color:#f2cc6c;margin-bottom:8px;">FETİH 1453</div><div style="font-size:15px;opacity:.92;">Lütfen cihazınızı yatay çevirin</div>';
      document.body.appendChild(ov);
    }
    if (ov) ov.style.display = isPortrait ? "flex" : "none";
  }
  window.addEventListener("resize", syncOrientationOverlay);
  window.addEventListener("orientationchange", syncOrientationOverlay);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", syncOrientationOverlay);
  } else {
    syncOrientationOverlay();
  }

  // Background save
  document.addEventListener("visibilitychange", function () {
    if (document.hidden && typeof save === "function") {
      try { save(); } catch (_) {}
    }
  });
  window.addEventListener("pagehide", function () {
    if (typeof save === "function") {
      try { save(); } catch (_) {}
    }
  });

  // Service Worker registration + offline download progress
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("./sw.js").catch(function () {});
      navigator.serviceWorker.addEventListener("message", function (e) {
        if (!e.data || e.data.type !== "CACHE_PROGRESS") return;
        var bar = document.getElementById("swProgressBanner");
        if (!bar) {
          bar = document.createElement("div");
          bar.id = "swProgressBanner";
          bar.style.cssText = "position:fixed;bottom:12px;left:50%;transform:translateX(-50%);z-index:99998;background:rgba(18,15,12,0.92);border:1px solid rgba(226,184,96,0.55);color:#f3ead6;padding:6px 14px;border-radius:999px;font-size:12px;pointer-events:none;";
          document.body.appendChild(bar);
        }
        if (e.data.done) {
          bar.textContent = "Çevrimdışı hazır (%100)";
          setTimeout(function () { if (bar) bar.remove(); }, 2500);
        } else {
          bar.textContent = "Çevrimdışı önbellek: %" + e.data.pct;
        }
      });
    });
  }
})();
