// FETIH 1453 v2.0 RaCH - iOS Safari PWA, Pinch-Zoom, Portrait Guard & Offline Progress
(function () {
  document.addEventListener("contextmenu", function (e) { e.preventDefault(); }, { passive: false });
  ["gesturestart", "gesturechange", "gestureend"].forEach(function (ev) {
    document.addEventListener(ev, function (e) { e.preventDefault(); }, { passive: false });
  });

  // Native Pointer Events: one finger rotates/pans, two fingers zoom only.
  // Ratio-based zoom is independent of touch-event frequency.
  function installPinch(canvas) {
    if (!canvas) return;
    const points = new Map();
    let locked = false;
    let baseDistance = 0;
    let anchorX = 0, anchorY = 0;
    const sensitivity = 0.40;
    const deadZone = 3;
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    function stop(e) {
      if (e.cancelable) e.preventDefault();
      e.stopImmediatePropagation();
    }
    function rebase() {
      if (points.size !== 2) { baseDistance = 0; return; }
      const [a, b] = points.values();
      baseDistance = Math.max(1, distance(a, b));
      anchorX = (a.x + b.x) * 0.5;
      anchorY = (a.y + b.y) * 0.5;
    }
    function cancelSingle() {
      canvas.dispatchEvent(new CustomEvent("f1453-pinchstart"));
    }
    canvas.addEventListener("pointerdown", e => {
      if (e.pointerType !== "touch") return;
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      if (points.size >= 2 || locked) {
        if (!locked) { locked = true; cancelSingle(); }
        rebase();
        stop(e);
      }
    }, { capture: true, passive: false });
    canvas.addEventListener("pointermove", e => {
      if (e.pointerType !== "touch" || !points.has(e.pointerId)) return;
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!locked) return;
      stop(e);
      if (points.size !== 2) return;
      const [a, b] = points.values();
      const dist = Math.max(1, distance(a, b));
      if (!baseDistance) { rebase(); return; }
      if (Math.abs(dist - baseDistance) < deadZone) return;
      const factor = Math.pow(dist / baseDistance, sensitivity);
      baseDistance = dist;
      canvas.dispatchEvent(new CustomEvent("f1453-pinchzoom", {
        detail: { factor, clientX: anchorX, clientY: anchorY }
      }));
    }, { capture: true, passive: false });
    function finish(e) {
      if (e.pointerType !== "touch" || !points.has(e.pointerId)) return;
      points.delete(e.pointerId);
      if (!locked && e.type !== "pointerup") cancelSingle();
      if (locked) {
        stop(e);
        rebase();
        // No jump or accidental click if one finger remains after the pinch.
        if (!points.size) locked = false;
      }
    }
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(type => {
      canvas.addEventListener(type, finish, { capture: true, passive: false });
    });
    function reset() {
      if (points.size || locked) cancelSingle();
      points.clear(); locked = false; baseDistance = 0;
    }
    window.addEventListener("blur", reset);
    window.addEventListener("orientationchange", reset);
    document.addEventListener("visibilitychange", () => { if (document.hidden) reset(); });
  }
  installPinch(document.getElementById("c"));
  installPinch(document.getElementById("m"));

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
      navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(function () {});
      navigator.serviceWorker.addEventListener("message", function (e) {
        if (!e.data || e.data.type !== "CACHE_PROGRESS") return;
        var bar = document.getElementById("swProgressBanner");
        if (!bar) {
          bar = document.createElement("div");
          bar.id = "swProgressBanner";
          bar.style.cssText = "position:fixed;bottom:12px;left:50%;transform:translateX(-50%);z-index:99998;background:rgba(18,15,12,0.92);border:1px solid rgba(226,184,96,0.55);color:#f3ead6;padding:6px 14px;border-radius:999px;font-size:12px;pointer-events:none;";
          document.body.appendChild(bar);
        }
        if (e.data.failed) {
          bar.textContent = "Çevrimdışı önbellek eksik (" + e.data.failed + " dosya)";
          setTimeout(function () { if (bar) bar.remove(); }, 5000);
        } else if (e.data.done) {
          bar.textContent = "Çevrimdışı hazır (%100)";
          setTimeout(function () { if (bar) bar.remove(); }, 2500);
        } else {
          bar.textContent = "Çevrimdışı önbellek: %" + e.data.pct;
        }
      });
    });
  }
})();
