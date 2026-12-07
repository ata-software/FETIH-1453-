// %100 Çevrimdışı Dünya Haritası: Gerçek Admin-0 ülke ve Admin-1 il/eyalet idari sınırları,
// güncel siyasi sahip rengi ve sancağı (Bölüm 2, 23, 24, 31). Veri: Natural Earth (Kamu Malı, yerel paket).
const W = {
  C: null,
  P: null,
  A1: null, // Eşleştirilmiş gerçek Admin-1 idari poligonları
  byKey: {},
  polyByCityKey: {},
  coverageReport: null,
  ready: null,
  loadError: null,
  v: { x: 35, y: -39, z: 12 },
  sel: null,
  onPick: () => {},
  state: () => 0,
  cstate: () => 0,
  _cacheCv: null,
  _cacheKey: "",
  _lastFullSig: ""
};

const MIL = Object.fromEntries(
  "CN:2035,IN:1450,US:1330,KP:1280,RU:1100,UA:900,PK:650,IR:610,KR:500,VN:480,EG:440,MM:400,ID:400,BR:360,TH:360,TR:355,CO:290,MX:270,JP:247,SA:225,PL:200,FR:200,MA:200,IQ:200,LK:200,DE:180,IL:170,TW:170,SY:170,IT:165,BD:160,GB:150,PH:150,AF:150,GR:140,ET:140,DZ:140,NG:140,CD:135,ES:120,SD:120,VE:120,MY:110,JO:100,AO:100,NP:95,PE:81,CL:77,ZA:75,RO:70,AR:70,UZ:68,CA:68,AE:63,LB:60,AU:60,SG:51,OM:43,UG:45,YE:40,TN:35,NL:35,BG:30,RS:30,HU:30,KE:25,PT:25,BE:25,CZ:25,SE:25,NO:23,AT:22,CH:20,LY:20,FI:19,KW:17,DK:15,GH:15,QA:12,IE:9,NZ:9"
    .split(",")
    .map((s) => { const [a, b] = s.split(":"); return [a, +b]; })
);
const ZERO = new Set("IS,CR,PA,LI,AD,MC,SM,VA,KI,NR,TV,PW,MH,FM,GD,DM,LC,VC,KN,AG,BS,SB,VU,WS,TO".split(","));
const ar = (r) => { let a = 0; for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a / 2); };

function milOf(iso, pop, gdp) {
  iso = String(iso || "").toUpperCase();
  if (MIL[iso]) return MIL[iso];
  if (ZERO.has(iso)) return 0.3;
  const pc = (gdp * 1e6) / Math.max(pop, 1);
  return Math.max(0.3, Math.min(400, (pop * 0.0015 * Math.min(1.3, 0.3 + pc / 25000)) / 1000));
}

function normAdmName(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[ıİ]/g, "i")
    .replace(/[şŞ]/g, "s")
    .replace(/[ğĞ]/g, "g")
    .replace(/[üÜ]/g, "u")
    .replace(/[öÖ]/g, "o")
    .replace(/[çÇ]/g, "c")
    .replace(/[^a-z0-9]/g, "");
}

function pointInRing(px, py, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-12) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

function pointInPolys(px, py, polys) {
  for (const pl of polys) {
    if (pointInRing(px, py, pl[0])) return true;
  }
  return false;
}

async function fetchLocalJson(relPath) {
  const res = await fetch(relPath);
  if (!res.ok) throw new Error(`Yerel harita dosyası eksik veya okunamadı: ${relPath} (HTTP ${res.status})`);
  return res.json();
}

W.load = () => {
  if (W.ready) return W.ready;
  const badge = document.getElementById("mapLoadBadge");
  if (badge) { badge.textContent = "Yerel harita hazırlanıyor…"; badge.hidden = false; }

  W.ready = Promise.all([
    fetchLocalJson("assets/data/countries.geojson"),
    fetchLocalJson("assets/data/places.geojson"),
    fetchLocalJson("assets/data/admin1.geojson")
  ]).then(([c, p, a1]) => {
    // 1. Ülke Poligonları (Admin-0) — KKTC (CYN) kalıcı kimliği korunur, Kıbrıs Cumhuriyeti (CYP) korunur!
    W.C = c.features
      .filter((f) => f.properties.ADMIN !== "Antarctica")
      .map((f) => {
        const q = f.properties, g = f.geometry, polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
        let best = polys[0], ba = 0;
        polys.forEach((pl) => { const a = ar(pl[0]); if (a > ba) { ba = a; best = pl; } });
        let sx = 0, sy = 0;
        let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
        best[0].forEach((k) => { sx += k[0]; sy += k[1]; });
        polys.forEach((pl) => pl.forEach((r) => r.forEach(([px, py]) => {
          if (px < minX) minX = px; if (px > maxX) maxX = px;
          if (py < minY) minY = py; if (py > maxY) maxY = py;
        })));
        const n = best[0].length, path = new Path2D();
        polys.forEach((pl) => pl.forEach((r) => { r.forEach((k, i) => (i ? path.lineTo(k[0], -k[1]) : path.moveTo(k[0], -k[1]))); path.closePath(); }));
        const isKktc = typeof CFG !== "undefined" && CFG.isKktcCountry(q);
        const rawIso = (q.ISO_A2_EH && q.ISO_A2_EH !== "-99" ? q.ISO_A2_EH : q.ISO_A2 || "").toLowerCase();
        const iso = isKktc ? "kktc" : rawIso;
        const name = isKktc ? "Kuzey Kıbrıs Türk Cumhuriyeti" : (q.NAME_TR || q.NAME || q.ADMIN);
        return {
          a3: q.ADM0_A3,
          iso,
          isKktc,
          name,
          aliases: isKktc ? ["kktc", "kuzey kıbrıs", "northern cyprus", "n. cyprus"] : [String(q.ADMIN || "").toLowerCase()],
          cx: sx / n, cy: sy / n, ba, path, minX, maxX, minY, maxY,
          h: [...q.ADM0_A3].reduce((s, ch) => s * 31 + ch.charCodeAt(0), 7) % 360,
          mil: milOf(iso || "zz", q.POP_EST || 1e6, q.GDP_MD || 1e3)
        };
      });

    // 2. Oynanabilir Şehirler (Places)
    W.P = p.features
      .map((f) => ({
        n: f.properties.name,
        a3: f.properties.adm0_a3,
        adm1: f.properties.adm1name || "",
        pop: f.properties.pop_max || 0,
        x: f.geometry.coordinates[0],
        y: f.geometry.coordinates[1],
        cap: /capital/i.test(f.properties.featurecla || "")
      }))
      .sort((a, b) => b.pop - a.pop);

    // Sinop'un şehir kaydı eksikse yalnızca bir kez ekle; mevcut kayıt/anahtar korunur.
    let sinop = W.P.find((q) => q.a3 === "TUR" && ["sinop", "sinope"].includes(normAdmName(q.n)));
    if (!sinop) {
      // Yerel Places dosyasında bulunmayan il merkezi için yaklaşık oyun verisi.
      const x = 35.153, y = 42.027;
      sinop = W.P.find((q) => q.a3 === "TUR" && q.x.toFixed(2) === x.toFixed(2) && q.y.toFixed(2) === y.toFixed(2));
      if (!sinop) {
        sinop = { n: "Sinop", a3: "TUR", adm1: "Sinop", pop: 65000, x, y, cap: false };
        W.P.push(sinop);
      }
    }
    sinop.n = "Sinop";
    W.P.sort((a, b) => b.pop - a.pop);

    W.byKey = {};
    const by = {};
    W.P.forEach((q) => {
      q._priorityProvinceLabel = q.a3 === "TUR" && (normAdmName(q.n) === "kayseri" || q === sinop);
      q.k = q.x.toFixed(2) + "," + q.y.toFixed(2);
      W.byKey[q.k] = q;
      (by[q.a3] = by[q.a3] || []).push(q);
      q.g0 = 0;
    });
    W.C.forEach((c0) => {
      const L = by[c0.a3] || [], w = (q) => Math.pow(q.pop || 2e4, 0.7) * (q.cap ? 3 : 1), sw = L.reduce((s, q) => s + w(q), 0), T = c0.mil * 10;
      L.forEach((q) => (q.g0 = Math.round((T * w(q)) / Math.max(1, sw))));
      if (L.length && T >= 1) { const cp = L.find((q) => q.cap) || L[0]; if (!cp.g0) cp.g0 = 1; }
      c0.n = L.length; c0.tot = L.reduce((s, q) => s + q.g0, 0); c0.avg = L.length ? Math.round(c0.tot / L.length) : 0;
    });
    [...W.C].sort((a, b) => b.mil - a.mil).forEach((c0, i) => (c0.rank = i + 1));

    // 3. Gerçek İdari Sınırlar (Admin-1: 81 Türkiye ili + dünya eyalet/il poligonları — SAHTE KARE/VORONOİ YOK!)
    W.A1 = [];
    W.polyByCityKey = {};
    const admByCountry = {};
    for (const f of a1.features) {
      if (!f.geometry) continue;
      const q = f.properties;
      const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
      let best = polys[0], ba = 0;
      let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      polys.forEach((pl) => {
        const a = ar(pl[0]);
        if (a > ba) { ba = a; best = pl; }
        pl[0].forEach(([x, y]) => {
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        });
      });
      let sx = 0, sy = 0;
      best[0].forEach(([x, y]) => { sx += x; sy += y; });
      const path = new Path2D();
      polys.forEach((pl) => pl.forEach((r) => { r.forEach(([x, y], i) => (i ? path.lineTo(x, -y) : path.moveTo(x, -y))); path.closePath(); }));
      const rec = {
        a3: q.adm0_a3,
        name: q.name_tr || q.name || q.name_local || "",
        normName: normAdmName(q.name_tr || q.name || q.name_local || ""),
        iso: q.iso_3166_2 || "",
        polys,
        path,
        cx: sx / best[0].length,
        cy: sy / best[0].length,
        ba,
        minX, maxX, minY, maxY,
        cityKey: null
      };
      W.A1.push(rec);
      (admByCountry[rec.a3] = admByCountry[rec.a3] || []).push(rec);
    }

    // Her Admin-1 gerçek idari poligonunu oynanabilir şehir kimliğine eşleştir (önce ad, sonra poligon içi nokta!)
    let matchedPolys = 0, turkeyMatched = 0;
    const assignedCityKeys = new Set();
    for (const a3 of Object.keys(admByCountry)) {
      const countryPolys = admByCountry[a3];
      const countryCities = by[a3] || [];
      for (const poly of countryPolys) {
        let bestCity = null;
        // Sinop ili her zaman kendi il merkezine bağlansın (başka ilçeye değil).
        if (a3 === "TUR" && (poly.normName === "sinop" || poly.normName === "sinope" || poly.iso === "TR-57")) {
          bestCity = sinop;
        }
        // 1) Poligon içindeki en kalabalık şehir (böylece her il kendi il merkezi şehrine bağlanır!)
        for (const ct of (bestCity ? [] : countryCities)) {
          if (ct.x < poly.minX || ct.x > poly.maxX || ct.y < poly.minY || ct.y > poly.maxY) continue;
          if (pointInPolys(ct.x, ct.y, poly.polys)) {
            if (!bestCity || normAdmName(ct.n) === poly.normName || (!assignedCityKeys.has(ct.k) && ct.pop > bestCity.pop)) {
              bestCity = ct;
              if (normAdmName(ct.n) === poly.normName) break;
            }
          }
        }
        // 2) Ad eşleşmesi (kıyı adaları vb.)
        if (!bestCity && poly.normName) {
          bestCity = countryCities.find((ct) => normAdmName(ct.adm1) === poly.normName || normAdmName(ct.n) === poly.normName) || null;
        }
        if (bestCity) {
          poly.cityKey = bestCity.k;
          if (!W.polyByCityKey[bestCity.k]) W.polyByCityKey[bestCity.k] = poly;
          assignedCityKeys.add(bestCity.k);
          matchedPolys++;
          if (a3 === "TUR") turkeyMatched++;
        }
      }
    }

    W.coverageReport = {
      source: "Natural Earth 50m Admin-0 + 10m Places + 10m Admin-1 (Public Domain, Local Offline)",
      countries: W.C.length,
      places: W.P.length,
      admin1Total: W.A1.length,
      admin1MatchedToCities: matchedPolys,
      turkeyProvincesTotal: (admByCountry.TUR || []).length,
      turkeyProvincesMatched: turkeyMatched,
      unmatchedAdmin1: W.A1.length - matchedPolys
    };

    W._cacheKey = "";
    if (badge) badge.hidden = true;
  }).catch((err) => {
    W.loadError = String(err && err.message ? err.message : err);
    if (badge) { badge.textContent = W.loadError; badge.hidden = false; }
    throw err;
  });
  return W.ready;
};

W.init = (cv) => {
  W.cv = cv;
  W.g = cv.getContext("2d");
  let d0 = null, mv = 0;
  cv.addEventListener("pointerdown", (e) => { d0 = { x: e.clientX, y: e.clientY }; mv = 0; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener("pointermove", (e) => {
    if (!d0) return;
    const dx = e.clientX - d0.x, dy = e.clientY - d0.y;
    mv += Math.abs(dx) + Math.abs(dy);
    W.v.x -= dx / W.v.z;
    W.v.y -= dy / W.v.z;
    W.v.y = Math.max(-85, Math.min(85, W.v.y));
    d0 = { x: e.clientX, y: e.clientY };
  });
  cv.addEventListener("pointerup", (e) => { if (d0 && mv < 6) W.click(e.clientX, e.clientY); d0 = null; });
  const cancelDrag = () => { d0 = null; mv = 0; };
  cv.addEventListener("pointercancel", cancelDrag);
  cv.addEventListener("f1453-pinchstart", cancelDrag);
  function zoomAt(factor, clientX, clientY) {
    const rect = cv.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1 || !Number.isFinite(factor) || factor <= 0) return;
    const v = W.v, mx = clientX - rect.left - rect.width / 2, my = clientY - rect.top - rect.height / 2;
    const wx = v.x + mx / v.z, wy = v.y + my / v.z;
    v.z = Math.max(rect.width / 380, Math.min(200, v.z * factor));
    v.x = wx - mx / v.z;
    v.y = wy - my / v.z;
  }
  cv.addEventListener("wheel", (e) => {
    zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
  }, { passive: true });
  cv.addEventListener("f1453-pinchzoom", (e) => {
    zoomAt(e.detail.factor, e.detail.clientX, e.detail.clientY);
  });
};

W.focus = (lon, lat, z) => { W.v.x = lon; W.v.y = -lat; W.v.z = z; };
W.invalidateCache = () => { W._cacheKey = ""; W._lastFullSig = ""; };
const thr = (z) => (z < 6 ? 5e6 : z < 10 ? 2e6 : z < 18 ? 7e5 : z < 34 ? 2e5 : z < 70 ? 5e4 : 0);

// Bir şehrin güncel siyasi sahibi, rengi ve sancağını tek kaynaktan döndür (Bölüm 23.2!)
function getCityOwnerDisplay(cityKey) {
  if (typeof S === "undefined" || !S) return null;
  if (S.own && S.own[cityKey]) {
    return { ownerId: "player", name: S.p.name, color: S.p.color, flagProfile: S.p };
  }
  const c = S.cs && S.cs[cityKey];
  if (c && c.ownerId && c.ownerId !== "neutral" && S.bots && S.bots[c.ownerId]) {
    const b = S.bots[c.ownerId];
    return {
      ownerId: b.id,
      name: b.name,
      color: b.color,
      flagProfile: { flagId: b.flagId, iso: b.iso, flagIso: b.iso, a3: b.homeA3, color: b.color }
    };
  }
  return null;
}
W.getCityOwnerDisplay = getCityOwnerDisplay;
W.isCanakkaleKey = (k) => {
  if (!k || !W.byKey) return false;
  const p = W.byKey[k];
  return !!(p && p.a3 === "TUR" && normAdmName(p.n) === "canakkale");
};
function isCanakkalePoly(a1) {
  return !!(a1 && a1.a3 === "TUR" && a1.normName === "canakkale");
}

W.draw = () => {
  const c = W.cv, g = W.g;
  if (!c) return;
  const rect = c.getBoundingClientRect();
  const cw = Math.round(rect.width), ch = Math.round(rect.height);
  if (cw < 1 || ch < 1) return;
  const d = Math.min(devicePixelRatio || 1, 1.5);
  const pw = Math.round(cw * d), ph = Math.round(ch * d);
  if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; W._cacheKey = ""; W._cacheView = null; }
  const { x, y, z } = W.v, s = z * d;
  const sc = (a, b) => [(a - x) * z + cw / 2, (-b - y) * z + ch / 2];

  const ownSig = typeof S !== "undefined" && S && S.own ? Object.keys(S.own).length + ":" + (S.conquestCount || 0) : "";
  const botSig = typeof S !== "undefined" && S && S.bots ? Object.keys(S.bots).length + ":" + (S.territoryShiftCount || 0) : 0;
  const selSig = W.sel ? (W.sel.k || W.sel.a3 || "") : "";
  const colSig = typeof S !== "undefined" && S && S.p ? `${S.p.color}|${S.p.flagId}` : "";
  const langSig = typeof I18N !== "undefined" ? I18N.getLang() : "tr";
  const staticSig = `${pw}x${ph}|${selSig}|${ownSig}|${botSig}|${colSig}|${langSig}|${W.C ? W.C.length : 0}`;
  const cacheKey = `${staticSig}|${x.toFixed(4)}|${y.toFixed(4)}|${z.toFixed(4)}`;
  const expCount = typeof S !== "undefined" && S && S.exp ? S.exp.length : 0;
  let expSig = "0";
  if (expCount > 0) {
    let accExp = 0;
    for (let ei = 0; ei < expCount; ei++) {
      const ee = S.exp[ei];
      if (!ee || ee.phase === "finished") continue;
      const isPlayerExp = (ee.attackerOwnerId || "player") === "player" || !!(S.own && S.own[ee.to]);
      if (!isPlayerExp) continue;
      accExp = (accExp + Math.round((ee.travelElapsed || 0) * 10) + (ee.phase === "siege" ? 1 : 0)) | 0;
    }
    expSig = expCount + ":" + accExp;
  }
  const fullSig = cacheKey + "|" + expSig;
  if (W._cacheKey === cacheKey && W._lastFullSig === fullSig && W._cacheCv) {
    return; // Haritada görsel değişiklik yokken boşta yeniden çizim yapılmaz!
  }
  W._lastFullSig = fullSig;

  // Sürükleme (pan) sırasında z sabitken mevcut cache'i GPU üzerinden kaydırarak 60 FPS akıcılık sağla
  const cv = W._cacheView;
  const canPanBlit = !!(
    W._cacheCv && cv && cv.staticSig === staticSig && cv.z === z &&
    Math.abs((x - cv.x) * z) < cw * 0.22 && Math.abs((y - cv.y) * z) < ch * 0.22
  );

  if (!W._cacheCv) W._cacheCv = document.createElement("canvas");
  if (W._cacheKey !== cacheKey && !canPanBlit) {
    W._cacheKey = cacheKey;
    W._cacheView = { staticSig, x, y, z };
    const cc = W._cacheCv;
    if (cc.width !== pw || cc.height !== ph) { cc.width = pw; cc.height = ph; }
    const cg = cc.getContext("2d");
    cg.setTransform(1, 0, 0, 1, 0, 0);
    cg.fillStyle = "#193648";
    cg.fillRect(0, 0, pw, ph);

    if (W.C) {
      const minLon = x - (cw / 2) / z - 3, maxLon = x + (cw / 2) / z + 3;
      const minLat = -y - (ch / 2) / z - 3, maxLat = -y + (ch / 2) / z + 3;
      cg.setTransform(s, 0, 0, s, pw / 2 - x * s, ph / 2 - y * s);
      cg.lineJoin = "round";

      // 1. Ülkeler nötr coğrafi taban (görünür alan dışındakiler atlanır)
      for (let ci = 0; ci < W.C.length; ci++) {
        const k = W.C[ci];
        if (k.maxX < minLon || k.minX > maxLon || k.maxY < minLat || k.minY > maxLat) continue;
        cg.fillStyle = k._fill || (k._fill = `hsl(${k.h},16%,${24 + (k.h % 4) * 2}%)`);
        cg.fill(k.path, "evenodd");
      }

      // 2. Gerçek Admin-1 Şehir/İl Sınırları + Sahipli Şehir Dolguları + Çanakkale Türk Bayrağı Silüeti
      if (W.A1 && W.A1.length) {
        const ownerSig = ownSig + "|" + botSig;
        if (W._a1OwnerSig !== ownerSig) {
          W._a1OwnerSig = ownerSig;
          for (let i = 0; i < W.A1.length; i++) {
            const a1 = W.A1[i];
            a1._owner = a1.cityKey ? getCityOwnerDisplay(a1.cityKey) : null;
          }
        }
        cg.lineWidth = 0.55 / z;
        const drawUnownedStroke = z > 12;
        const minAreaPx = 18;
        const invZ2 = minAreaPx / (z * z);
        for (let i = 0; i < W.A1.length; i++) {
          const a1 = W.A1[i];
          if (a1.maxX < minLon || a1.minX > maxLon || a1.maxY < minLat || a1.minY > maxLat) continue;
          if (isCanakkalePoly(a1)) {
            cg.save();
            cg.clip(a1.path, "evenodd");
            cg.fillStyle = "#e30a17";
            cg.fillRect(a1.minX, -a1.maxY, a1.maxX - a1.minX, a1.maxY - a1.minY);
            const trImg = typeof FX !== "undefined" && FX.getFlagImageForCanvas ? FX.getFlagImageForCanvas({ flagId: "tr", iso: "tr" }) : null;
            if (trImg && trImg.complete && trImg.naturalWidth > 0) {
              cg.drawImage(trImg, a1.minX, -a1.maxY, a1.maxX - a1.minX, a1.maxY - a1.minY);
            }
            cg.restore();
            cg.strokeStyle = "rgba(255,215,122,0.78)";
            cg.stroke(a1.path);
            continue;
          }
          const owner = a1._owner;
          if (owner) {
            cg.fillStyle = owner.color;
            cg.globalAlpha = 0.72;
            cg.fill(a1.path, "evenodd");
            cg.globalAlpha = 1;
            cg.strokeStyle = "rgba(255,244,210,0.48)";
            cg.stroke(a1.path);
          } else if (drawUnownedStroke && a1.ba >= invZ2) {
            cg.strokeStyle = "rgba(210,196,160,0.22)";
            cg.stroke(a1.path);
          }
        }
      }

      // 3. Ülke Dış Sınırları (yalnızca görünür çerçeve içi!)
      cg.lineWidth = 1.45 / z;
      for (let ci = 0; ci < W.C.length; ci++) {
        const k = W.C[ci];
        if (k.maxX < minLon || k.minX > maxLon || k.maxY < minLat || k.minY > maxLat) continue;
        cg.strokeStyle = W.sel && W.sel.a3 === k.a3 && !W.sel.n ? "#f2cc6c" : "rgba(222,204,158,0.68)";
        cg.stroke(k.path);
      }

      // 4. Ekran koordinatlarında Inter fontlu etiketler, sahipli şehir minyatür sancakları ve noktalar
      cg.setTransform(d, 0, 0, d, 0, 0);
      cg.textAlign = "center";
      cg.lineJoin = "round";
      const occ = [];
      const free = (a, b, w, h) => {
        if (occ.length >= 160) return false;
        for (let oi = 0; oi < occ.length; oi++) {
          const o = occ[oi];
          if (a < o[0] + o[2] && a + w > o[0] && b < o[1] + o[3] && b + h > o[1]) return false;
        }
        occ.push([a, b, w, h]);
        return true;
      };
      const txt = (t, px, py, f, col) => {
        cg.font = f;
        cg.lineWidth = 3;
        cg.strokeStyle = "rgba(10,9,8,.88)";
        cg.strokeText(t, px, py);
        cg.fillStyle = col;
        cg.fillText(t, px, py);
      };

      // Ülke isimleri (Inter bold!)
      for (let ci = 0; ci < W.C.length; ci++) {
        const k = W.C[ci];
        if (k.maxX < minLon || k.minX > maxLon || k.maxY < minLat || k.minY > maxLat) continue;
        const a = k.ba * z * z;
        if (a < 550) continue;
        const [px, py] = sc(k.cx, k.cy);
        if (px < -80 || px > cw + 80 || py < -20 || py > ch + 20) continue;
        const fs = Math.max(10, Math.min(20, Math.sqrt(a) * 0.10));
        const w = k.name.length * fs * 0.58;
        if (free(px - w / 2, py - fs, w, fs * 1.2)) {
          txt(k.name, px, py, `700 ${fs}px Inter, system-ui, sans-serif`, "#efe6cf");
        }
      }

      // Şehirler + Güncel Sahibin Seçili Sancağı (ekran dışı şehirler sahibi sorgulanmadan elenir!)
      const th = thr(z);
      W.vis = [];
      const provinceLabels = [];
      const provinceZoom = z > 14;
      for (let pi = 0; pi < W.P.length; pi++) {
        const p = W.P[pi];
        if (p.x < minLon || p.x > maxLon || p.y < minLat || p.y > maxLat) continue;
        const owner = getCityOwnerDisplay(p.k);
        const isOwned = !!owner;
        // İl merkezleri şehir detay seviyesinde seçilebilir; dünya görünümünde özel muafiyet yok.
        const priority = p._priorityProvinceLabel;
        if (!isOwned && p.pop < th && !(p.cap && z > 8) && !(priority && provinceZoom)) continue;
        const [px, py] = sc(p.x, p.y);
        if (px < -10 || px > cw + 10 || py < -10 || py > ch + 10) continue;
        W.vis.push([px, py, p]);

        if (isOwned) {
          const isPlayer = owner.ownerId === "player";
          const bw = isPlayer ? 20 : (z > 16 ? 16 : 12);
          const bh = Math.round(bw * 0.65);
          const canDrawBanner = isPlayer || z > 10 || free(px - bw / 2, py - bh / 2, bw + 2, bh + 2);
          if (canDrawBanner) {
            const img = FX.getFlagImageForCanvas(owner.flagProfile);
            cg.fillStyle = owner.color;
            cg.fillRect(px - bw / 2 - 1, py - bh / 2 - 1, bw + 2, bh + 2);
            if (img && img.complete && img.naturalWidth > 0) {
              cg.drawImage(img, px - bw / 2, py - bh / 2, bw, bh);
            }
            cg.strokeStyle = isPlayer ? "#ffd77a" : "rgba(255,245,220,0.85)";
            cg.lineWidth = isPlayer ? 1.6 : 1;
            cg.strokeRect(px - bw / 2 - 1, py - bh / 2 - 1, bw + 2, bh + 2);
          } else {
            cg.fillStyle = owner.color;
            cg.beginPath(); cg.arc(px, py, 3.6, 0, Math.PI * 2); cg.fill();
          }
          const dispName = typeof I18N !== "undefined" ? I18N.cityName(p.n) : p.n;
          if (priority) {
            if (provinceZoom) provinceLabels.push({ name: dispName, px, py, gap: bh / 2 + 5, color: isPlayer ? "#ffd77a" : "#f6f0e2" });
          } else if (isPlayer || (z > 14 && free(px - 30, py - bh / 2 - 14, dispName.length * 6.5, 13))) {
            txt(dispName, px, py - bh / 2 - 5, `${isPlayer ? 700 : 600} 11.5px Inter, system-ui, sans-serif`, isPlayer ? "#ffd77a" : "#f6f0e2");
          }
        } else {
          const dispName = typeof I18N !== "undefined" ? I18N.cityName(p.n) : p.n;
          cg.fillStyle = p.cap ? "#e6c36a" : "#d8d2c4";
          cg.beginPath(); cg.arc(px, py, p.cap ? 3.2 : 2.3, 0, Math.PI * 2); cg.fill();
          if (priority) {
            if (provinceZoom) provinceLabels.push({ name: dispName, px, py, gap: 7, color: "#ece6d6" });
          } else if (free(px + 5, py - 11, dispName.length * 6.2, 13)) {
            txt(dispName, px, py - 7, "500 11px Inter, system-ui, sans-serif", "#ece6d6");
          }
        }
      }
      // Yalnızca şehir detay yakınlaştırmasında Kayseri ve Sinop etiketlerini yerleştir.
      for (const { name, px, py, gap, color } of provinceLabels) {
        const font = "600 11.5px Inter, system-ui, sans-serif";
        cg.font = font;
        const tw = Math.ceil(cg.measureText(name).width) + 6;
        const candidates = [[px, py - gap], [px, py + gap + 10], [px + tw / 2 + 10, py + 4], [px - tw / 2 - 10, py + 4]];
        const inside = ([lx, ly]) => lx - tw / 2 >= 0 && lx + tw / 2 <= cw && ly >= 13 && ly + 4 <= ch;
        const chosen = candidates.find(([lx, ly]) => inside([lx, ly]) && free(lx - tw / 2, ly - 12, tw, 16))
          || candidates.find(inside)
          || [Math.max(tw / 2, Math.min(cw - tw / 2, px)), Math.max(13, Math.min(ch - 4, py - gap))];
        txt(name, chosen[0], chosen[1], font, color);
      }
    }
  }

  g.setTransform(1, 0, 0, 1, 0, 0);
  if (canPanBlit) {
    g.fillStyle = "#193648";
    g.fillRect(0, 0, pw, ph);
    g.drawImage(W._cacheCv, Math.round((cv.x - x) * s), Math.round((cv.y - y) * s));
    clearTimeout(W._panRedrawTimer);
    W._panRedrawTimer = setTimeout(() => {
      W._cacheView = null;
      W._cacheKey = "";
      W._lastFullSig = "";
      if (typeof mode !== "undefined" && mode === "map") W.draw();
    }, 90);
  } else {
    g.drawImage(W._cacheCv, 0, 0);
  }

  // Hareketli sefer ve kuşatma işaretleri (oyuncu + görünür bot seferleri!)
  if (typeof S !== "undefined" && S && S.exp && S.exp.length) {
    g.setTransform(d, 0, 0, d, 0, 0);
    g.textAlign = "center";
    g.lineJoin = "round";
    for (const e of S.exp) {
      if (e.phase === "finished") continue;
      const isPlayer = (e.attackerOwnerId || "player") === "player";
      const targetsPlayer = !!(S.own && S.own[e.to]);
      if (!isPlayer && !targetsPlayer) continue;
      const f = e.phase === "siege" ? 1 : Math.min(1, e.travelTotalSec ? (e.travelElapsed || 0) / e.travelTotalSec : 0.5);
      const [ax, ay] = sc(e.fx, e.fy), [bx, by] = sc(e.tx, e.ty);
      const botColor = !isPlayer && S.bots && S.bots[e.attackerOwnerId] ? S.bots[e.attackerOwnerId].color : "#e0655b";
      g.strokeStyle = isPlayer ? "rgba(240,204,114,.9)" : targetsPlayer ? "rgba(224,101,91,.9)" : "rgba(200,200,200,.45)";
      g.lineWidth = isPlayer || targetsPlayer ? 1.8 : 1.1;
      g.setLineDash([6, 5]);
      g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
      g.setLineDash([]);
      const px = ax + (bx - ax) * f, py = ay + (by - ay) * f;
      const liveN = e.liveUt ? Object.values(e.liveUt).reduce((a, b) => a + b, 0) : (e.n || 0);
      g.fillStyle = e.phase === "siege" ? "#c9382e" : (isPlayer ? S.p.color : botColor);
      g.strokeStyle = "#ffd77a";
      g.lineWidth = 1.8;
      g.beginPath(); g.arc(px, py, e.phase === "siege" ? 7.5 : 5.5, 0, Math.PI * 2); g.fill(); g.stroke();
      if (isPlayer || targetsPlayer || z > 18) {
        g.font = "700 11.5px Inter, system-ui, sans-serif";
        g.lineWidth = 3;
        g.strokeStyle = "rgba(10,9,8,.88)";
        const label = e.phase === "siege" ? `⚔ Kuşatma (${liveN})` : `${liveN} birlik`;
        g.strokeText(label, px, py - 10);
        g.fillStyle = targetsPlayer && !isPlayer ? "#ffb3aa" : "#ffd77a";
        g.fillText(label, px, py - 10);
      }
    }
  }
};

W.click = (mx, my) => {
  const rect = W.cv.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return;
  mx -= rect.left;
  my -= rect.top;
  const v = W.vis || [];
  let b = null, bd = 14;
  for (const [px, py, p] of v) {
    const dd = Math.hypot(px - mx, py - my);
    if (dd < bd) { bd = dd; b = p; }
  }
  if (b) { W.sel = b; W.onPick("city", b); return; }

  const c = W.cv, g = W.g, d = Math.min(devicePixelRatio || 1, 1.5), { x, y, z } = W.v, s = z * d;
  const wLon = x + (mx - Math.round(rect.width) / 2) / z;
  const wLat = -y - (my - Math.round(rect.height) / 2) / z;
  g.setTransform(s, 0, 0, s, c.width / 2 - x * s, c.height / 2 - y * s);
  // 1) Önce gerçek Admin-1 idari il/eyalet poligonunu test et (sınır kutusuyla O(1) hızlı eleme!)
  if (W.A1 && z > 8) {
    for (let i = 0; i < W.A1.length; i++) {
      const a1 = W.A1[i];
      if (!a1.cityKey) continue;
      if (wLon < a1.minX || wLon > a1.maxX || wLat < a1.minY || wLat > a1.maxY) continue;
      if (g.isPointInPath(a1.path, mx * d, my * d, "evenodd")) {
        const place = W.byKey[a1.cityKey];
        if (place) { W.sel = place; W.onPick("city", place); return; }
      }
    }
  }
  // 2) Ardından ülke poligonu (sınır kutusuyla O(1) eleme!)
  for (const k of W.C || []) {
    if (wLon < k.minX || wLon > k.maxX || wLat < k.minY || wLat > k.maxY) continue;
    if (g.isPointInPath(k.path, mx * d, my * d, "evenodd")) {
      W.sel = k;
      W.onPick("country", k);
      return;
    }
  }
};
