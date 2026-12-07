// 7 birlik tipi (Hisar, Yel, Doruk, Sur/Topçu, Bora, Sarp, Zırh) + 6 sivil kıyafet (Elif, Deniz, Yusuf),
// yiyeceksiz eğitim, tekil GLB bağlama + yedek prosedürel görünüm.
const UT = {
  piyade: { n: "Acemi Piyade", lv: 1, c: { altin: 30 },  a: 6,  d: 5,  h: 48,  range: 1.8,  spd: 3.1, tSec: 7,  cap: 1, crew: 1 },
  okcu:   { n: "Okçu",         lv: 2, c: { altin: 45 },  a: 9,  d: 3,  h: 36,  range: 12.0, spd: 3.0, tSec: 7,  cap: 1, ranged: true, crew: 1 },
  mizrak: { n: "Mızraklı",     lv: 3, c: { altin: 55 },  a: 8,  d: 8,  h: 62,  range: 2.2,  spd: 2.9, tSec: 12, cap: 2, crew: 1 },
  atli:   { n: "Atlı Akıncı",  lv: 4, c: { altin: 65 },  a: 15, d: 6,  h: 86,  range: 2.2,  spd: 4.8, tSec: 16, cap: 3, mounted: true, crew: 1 },
  tufek:  { n: "Tüfekçi",      lv: 5, c: { altin: 100 }, a: 22, d: 4,  h: 44,  range: 13.5, spd: 2.9, tSec: 20, cap: 4, ranged: true, firearm: true, crew: 1 },
  agir:   { n: "Ağır Süvari",  lv: 6, c: { altin: 110 }, a: 26, d: 15, h: 138, range: 2.3,  spd: 4.3, tSec: 24, cap: 5, mounted: true, crew: 1 },
  topcu:  { n: "Sur Topçusu",  lv: 7, c: { altin: 120 }, a: 48, d: 8,  h: 95,  range: 15.5, spd: 2.2, tSec: 36, cap: 8, ranged: true, artillery: true, crew: 2 }
};
const UTK = Object.keys(UT);

// Tek tip altın/pirinç çizimli SVG simgeleri
const UNIT_SVG = {
  piyade: `<svg viewBox="0 0 24 24" class="u-ico"><path d="M5 19l5-5m9-9l-9 9m0 0l-2-2m2 2l2 2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M14 5h5v5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  okcu:   `<svg viewBox="0 0 24 24" class="u-ico"><path d="M7 19c4-3 6-7 6-14M5 19L19 5M14 5h5v5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  mizrak: `<svg viewBox="0 0 24 24" class="u-ico"><path d="M4 20L18 6M15 4l5 1-1 5-4-6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  topcu:  `<svg viewBox="0 0 24 24" class="u-ico"><circle cx="10" cy="16" r="3.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M6 12l12-4 1.5 3.5-10 3.5M18 7l2-1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  atli:   `<svg viewBox="0 0 24 24" class="u-ico"><path d="M6 19h12M8 19l1-5-2-3 4-5 3 1 4 3-2 3h-3l1 6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  tufek:  `<svg viewBox="0 0 24 24" class="u-ico"><path d="M3 16l6-2 11-8M9 14l-2 4M15 9l2 2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  agir:   `<svg viewBox="0 0 24 24" class="u-ico"><path d="M12 3l6 4v5c0 4-2.5 7-6 9-3.5-2-6-5-6-9V7l6-4z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 10h8M12 6v11" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>`
};

function getUnitLevel(type, stateObj) {
  const st = stateObj || (typeof S !== "undefined" ? S : null);
  const k = type === "kilic" ? "topcu" : type;
  return CFG.clampCombatLevel(st && st.unitLevels && st.unitLevels[k]);
}

function getUnitStats(type, levelOverride) {
  const k = type === "kilic" ? "topcu" : type;
  const base = UT[k] || UT.piyade;
  const lv = CFG.clampCombatLevel(levelOverride ?? getUnitLevel(k));
  const atkRate = typeof CFG !== "undefined" ? CFG.SCALING.unitAtkPerLv : 0.10;
  const hpRate = typeof CFG !== "undefined" ? CFG.SCALING.unitHpPerLv : 0.15;
  const defRate = typeof CFG !== "undefined" ? CFG.SCALING.unitDefPerLv : 0.12;
  const cap = typeof CFG !== "undefined" ? (CFG.UNIT_CAP[k] || base.cap || 1) : (base.cap || 1);
  const tSec = typeof CFG !== "undefined" ? CFG.trainDurationForCap(cap) : base.tSec;
  // Bölüm 27.1: Her tamamlanmış seviyede hem azami can hem hasar yuvarlama sonrası KESİNLİKLE artar!
  const a = Math.max(base.a + (lv - 1), Math.round(base.a * (1 + atkRate * (lv - 1))));
  const d = Math.max(base.d + Math.floor((lv - 1) * 0.5), Math.round(base.d * (1 + defRate * (lv - 1))));
  const h = Math.max(base.h + (lv - 1) * 3, Math.round(base.h * (1 + hpRate * (lv - 1))));
  const trainGold = typeof CFG !== "undefined" && CFG.trainCostForUnit ? CFG.trainCostForUnit(k, lv) : base.c.altin;
  const finishFee = typeof CFG !== "undefined" && CFG.finishFeeForUnit ? CFG.finishFeeForUnit(k) : 3;
  const displayName = (typeof I18N !== "undefined" && I18N.unitName) ? I18N.unitName(k, base.n) : base.n;
  return {
    type: k,
    n: displayName,
    lv,
    unlockLv: base.lv,
    a,
    d,
    h,
    cap,
    range: base.range,
    spd: base.spd,
    ranged: !!base.ranged,
    firearm: !!base.firearm,
    artillery: !!base.artillery,
    mounted: !!base.mounted,
    crew: base.crew || 1,
    c: { altin: trainGold },
    finishFee,
    tSec,
    // Ek yükseltme bedeli mevcut seviyeye göre: 1→2 +300, 2→3 +500, … 9→10 +1900.
    upgradeCost: Math.round(base.c.altin * 5.5 * lv) + 300 + 200 * (lv - 1)
  };
}

const limb = (g, s, px, py, len, c, r) => {
  const q = new THREE.Group();
  q.position.set(px * s, py * s, 0);
  cyl(r * s, r * s, len * s, c, 0, -len / 2 * s, 0, q, 6, true);
  g.add(q);
  return q;
};

const RING_MATS = {};
function getRingMat(hex) {
  return RING_MATS[hex] || (RING_MATS[hex] = new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide, transparent: true, opacity: 0.82 }));
}

function horse(g, u, col, armor) {
  const h = new THREE.Group();
  g.add(h);
  box(0.7, 0.7, 1.7, col, 0, 1, 0, h);
  cyl(0.2, 0.28, 0.9, col, 0, 1.45, 0.9, h, 6, true).rotation.x = 0.6;
  box(0.26, 0.3, 0.55, col, 0, 1.9, 1.3, h, true);
  box(0.12, 0.5, 0.2, 0x2a1d12, 0, 1.1, -0.95, h, true);
  box(0.1, 0.35, 0.1, 0x2a1d12, 0, 1.9, 0.95, h, true);
  if (armor) {
    box(0.8, 0.5, 1.2, 0x8a8f96, 0, 1.25, 0, h, true);
    box(0.3, 0.35, 0.4, 0x8a8f96, 0, 1.95, 1.3, h, true);
  }
  u.lg = [[-0.25, 0.65], [0.25, 0.65], [-0.25, -0.65], [0.25, -0.65]].map(([x, z]) => {
    const q = new THREE.Group();
    q.position.set(x, 0.7, z);
    cyl(0.09, 0.12, 0.7, 0x3a2a1a, 0, -0.35, 0, q, 5, true);
    h.add(q);
    return q;
  });
}

// Yedek prosedürel sivil (yalnızca GLB henüz yüklenmediyse veya yükleme başarısızsa görünür)
function buildFallbackVillager(col, s, u, hasCrate) {
  const fb = new THREE.Group();
  u.L = limb(fb, s, -0.12, 0.55, 0.55, 0x3a2f26, 0.09);
  u.R = limb(fb, s, 0.12, 0.55, 0.55, 0x3a2f26, 0.09);
  u.AL = limb(fb, s, -0.34, 1.05, 0.5, col, 0.07);
  u.AR = limb(fb, s, 0.34, 1.05, 0.5, col, 0.07);
  cyl(0.26 * s, 0.3 * s, 0.62 * s, col, 0, 0.86 * s, 0, fb, 8);
  cyl(0.31 * s, 0.31 * s, 0.07 * s, 0x3a2512, 0, 0.68 * s, 0, fb, 8, true);
  const h = new THREE.Mesh(FX.getSphereGeo(0.2 * s, 8, 6), M(0xd8b48a));
  h.position.y = 1.32 * s;
  fb.add(h);
  cyl(0.1 * s, 0.3 * s, 0.1 * s, 0xc9a24a, 0, 1.47 * s, 0, fb, 8, true);
  return fb;
}

// Şehir ve kişi kimliğiyle sabit kıyafetli sivil (Elif, Deniz, Yusuf — 6 kıyafet dengeli dağıtılır!)
function villager(cityKey, residentIdx, x, z) {
  const variant = typeof MODELS !== "undefined" ? MODELS.pickCivilianVariant(cityKey, residentIdx) : null;
  const seed = (typeof CASTLE !== "undefined" ? CASTLE.hashKey(String(cityKey || "c") + "#" + residentIdx) : residentIdx * 31);
  const hasCrate = (seed % 3) === 0; // Yük taşıma davranışı korunur!
  const s = 0.96;
  const col = [0x8a6a3a, 0x6a7a4a, 0x7a4a4a, 0x5a6a8a][residentIdx % 4];

  const g = new THREE.Group();
  const u = {
    s,
    isCivilian: true,
    residentId: residentIdx,
    variantId: variant ? variant.id : "fallback",
    person: variant ? variant.person : "Sakin",
    hasCrate,
    ph: (seed % 628) / 100,
    sp: hasCrate ? 0.95 : 1.15,
    tx: x,
    tz: z,
    state: "walk",
    idleTimer: 0,
    isGlb: false
  };

  // Yük taşıma sandığı (GLB ve yedek görünümde birlikte korunur)
  if (hasCrate) {
    box(0.36, 0.32, 0.28, 0x8a6436, 0, 0.95, -0.26, g, true);
  }

  const fb = buildFallbackVillager(col, s, u, hasCrate);
  g.add(fb);
  u.fallback = fb;
  g.position.set(x, TERRAIN.heightAt(x, z), z);
  g.userData = u;
  npcs.add(g);

  if (variant && typeof MODELS !== "undefined") {
    MODELS.attachToHolder(g, variant.url, { scale: 0.98, initialClip: "Walk" });
  }
  return g;
}

// Yedek prosedürel asker (yalnızca GLB yüklenirken veya yükleme başarısız olduğunda görünür)
function buildFallbackSoldier(t, s, u, bannerColor, mountedAllowed) {
  const fb = new THREE.Group();
  const r = new THREE.Group();
  fb.add(r);
  const m = mountedAllowed && (t === "atli" || t === "agir");
  const baseColors = {
    piyade: 0x7c5833, okcu: 0x396839, mizrak: 0x8d4a2b,
    topcu: 0x5f2822, atli: 0x2d4e78, tufek: 0x22418a, agir: 0x9aa0a8
  };
  const C = baseColors[t] || 0x7c5833;

  if (t === "topcu") {
    // 2 mürettebat + 1 top yedek prosedürel görünümü
    box(0.75, 0.26, 1.3, 0x4a2f1a, 0, 0.3, 0, fb);
    const bar = cyl(0.14, 0.2, 1.45, 0x2f3238, 0, 0.62, 0.25, fb, 8);
    bar.rotation.x = Math.PI / 2 - 0.08;
    [-0.65, 0.65].forEach((ox) => {
      cyl(0.22, 0.26, 0.7, C, ox, 0.85, -0.2, fb, 7);
      const hd = new THREE.Mesh(FX.getSphereGeo(0.18, 7, 5), M(0xd8b48a));
      hd.position.set(ox, 1.32, -0.2);
      fb.add(hd);
    });
    return fb;
  }

  if (m) {
    r.position.y = 1.05;
    horse(fb, u, t === "agir" ? 0x5a5a5e : 0x6b3e1e, t === "agir");
  } else {
    u.L = limb(r, s, -0.12, 0.55, 0.55, 0x3a2f26, 0.09);
    u.R = limb(r, s, 0.12, 0.55, 0.55, 0x3a2f26, 0.09);
  }
  u.AL = limb(r, s, -0.34, 1.05, 0.5, C, 0.07);
  u.AR = limb(r, s, 0.34, 1.05, 0.5, C, 0.07);
  cyl(0.26 * s, 0.3 * s, 0.62 * s, C, 0, 0.86 * s, 0, r, 8);
  cyl(0.31 * s, 0.31 * s, 0.07 * s, 0x3a2512, 0, 0.68 * s, 0, r, 8, true);

  const hd = new THREE.Mesh(FX.getSphereGeo(0.2 * s, 8, 6), M(0xd8b48a));
  hd.position.y = 1.32 * s;
  r.add(hd);
  const cap = (c, rad, ph = 1.6) => {
    const q = new THREE.Mesh(FX.getSphereGeo(rad * s, 8, 6, 0, 6.28, 0, ph), M(c));
    q.position.y = 1.34 * s;
    r.add(q);
    return q;
  };
  const disc = (p, c, rad) => {
    const q = cyl(rad, rad, 0.05, c, 0, -0.2, 0.12, p, 10, true);
    q.rotation.z = Math.PI / 2;
    q.position.x = -0.08;
  };

  if (t === "piyade") {
    cap(0x6b4a2a, 0.23); disc(u.AL, 0x8a6a3a, 0.3); box(0.06, 0.65, 0.06, 0xcccccc, 0, -0.5, 0.2, u.AR, true);
  } else if (t === "okcu") {
    cyl(0, 0.25 * s, 0.4 * s, 0x3d6a3a, 0, 1.55 * s, 0, r, 8, true);
    const b = new THREE.Mesh(FX.getTorusGeo(0.4, 0.025, 5, 10, 3.1), M(0x5a3d22));
    b.rotation.z = Math.PI / 2 + 1.55; b.position.set(-0.05, -0.3, 0.2); u.AL.add(b);
  } else if (t === "mizrak") {
    cyl(0, 0.2 * s, 0.45 * s, 0x8a8f96, 0, 1.62 * s, 0, r, 8, true);
    box(0.5, 0.8, 0.06, bannerColor, -0.05, -0.3, 0.18, u.AL, true);
    cyl(0.025, 0.025, 2.5 * s, 0x6b4a2a, 0, -0.2, 0.15, u.AR, 5, true);
  } else if (t === "atli") {
    cyl(0.22 * s, 0.26 * s, 0.3 * s, 0x3a2a1a, 0, 1.52 * s, 0, r, 8, true);
    disc(u.AL, 0x2f4f7a, 0.28);
    cyl(0.025, 0.025, 2.4 * s, 0x6b4a2a, 0, -0.2, 0.2, u.AR, 5, true);
  } else if (t === "tufek") {
    cyl(0.16 * s, 0.2 * s, 0.55 * s, 0xf2efe6, 0, 1.65 * s, 0, r, 8, true);
    cyl(0.03, 0.03, 1.5 * s, 0x2a2a2a, 0, -0.4, 0.3, u.AR, 5, true);
  } else if (t === "agir") {
    cap(0xb8bcc4, 0.27, 2.4);
    cyl(0.3 * s, 0.33 * s, 0.65 * s, 0xb8bcc4, 0, 0.88 * s, 0, r, 8, true);
    cyl(0.025, 0.025, 2.6 * s, 0x6b4a2a, 0, -0.2, 0.2, u.AR, 5, true);
    disc(u.AL, 0xb8bcc4, 0.3);
  }
  return fb;
}

// Yeniden kullanılabilir 3B asker/topçu modeli üreticisi (GLB modeli + otomatik yedek görünüm!)
function buildSoldierMesh(rawType, opts = {}) {
  const t = rawType === "kilic" ? "topcu" : rawType;
  const mountedAllowed = opts.mountedAllowed !== false;
  const m = mountedAllowed && (t === "atli" || t === "agir");
  const s = opts.scale || 1.0;
  const g = new THREE.Group();
  const u = {
    s,
    ph: rd() * 6,
    sp: t === "topcu" ? 1.45 : (m ? 2.7 : 1.7),
    type: t,
    isGlb: false
  };
  const bannerColor = opts.bannerColor || (typeof S !== "undefined" && S && S.p ? S.p.color : "#8c1d2c");

  // Yedek prosedürel görünüm (GLB yüklenmezse kalır, yüklenince otomatik çıkarılır)
  const fb = buildFallbackSoldier(t, s, u, bannerColor, mountedAllowed);
  g.add(fb);
  u.fallback = fb;

  // Canlı kuşatmada taraf ayrımı için zarif zemin halkası
  if (opts.ringColor != null) {
    const radIn = t === "topcu" ? 0.95 : (m ? 0.72 : 0.48);
    const ring = new THREE.Mesh(FX.getRingGeo(radIn, radIn + 0.16, 14), getRingMat(opts.ringColor));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.07;
    ring.castShadow = false;
    ring.receiveShadow = false;
    g.add(ring);
  }

  g.userData = u;

  // GLB bağla (paylaşımlı geometri/malzeme, bağımsız iskelet ve AnimationMixer!)
  const glbUrl = typeof MODELS !== "undefined" && MODELS.UNIT_GLB[t];
  if (glbUrl) {
    const glbScale = opts.glbScale != null
      ? opts.glbScale
      : (t === "topcu" ? (mountedAllowed ? 0.92 : 0.56) : (m ? 0.88 : 0.96)) * s;
    MODELS.attachToHolder(g, glbUrl, { scale: glbScale, initialClip: opts.initialClip || "Idle", staggered: !!opts.staggered, liteShadow: !!opts.liteShadow });
  }
  return g;
}
window.buildSoldierMesh = buildSoldierMesh;

function soldier(t, x, z, home, patrolRoute) {
  const g = buildSoldierMesh(t, { initialClip: t === "topcu" ? "March" : "Walk" });
  g.userData.home = home;
  g.userData.tx = x;
  g.userData.tz = z;
  if (patrolRoute) {
    g.userData.route = patrolRoute;
    g.userData.routeIdx = 0;
  }
  g.position.set(x, TERRAIN.heightAt(x, z), z);
  npcs.add(g);
  return g;
}

// Eski uzuv güncellemesi YALNIZCA yedek prosedürel görünümde çalışır; GLB iskeletine ASLA uygulanmaz!
function animUnit(u, w, n, baseY = 0) {
  if (u.isGlb) {
    n.position.y = baseY;
    return;
  }
  if (u.lg) {
    u.lg[0].rotation.x = u.lg[3].rotation.x = w;
    u.lg[1].rotation.x = u.lg[2].rotation.x = -w;
    n.position.y = baseY + Math.abs(w) * 0.06;
  } else if (u.L && u.R) {
    u.L.rotation.x = w;
    u.R.rotation.x = -w;
    if (u.AL) u.AL.rotation.x = -w * 0.75;
    if (u.AR) u.AR.rotation.x = w * 0.75;
    n.position.y = baseY + Math.abs(w) * 0.05;
  }
}

function kpos(cityOverride) {
  const list = (cityOverride && cityOverride.b) || (typeof S !== "undefined" && S && S.b) || [];
  const k = list.find((b) => b.t === "kisla");
  return k ? { x: k.x, z: k.z } : { x: 5.8, z: -8.6 };
}

// Bölüm 3 & 6: Bir kalenin gerçek ordu, personel, kapasite, burç muhafızı, serbest garnizon ve sefer ayrımı!
function getCityArmyBreakdown(city, cityKey, stateObj) {
  const st = stateObj || (typeof S !== "undefined" ? S : null);
  const byType = {};
  UTK.forEach((t) => { byType[t] = { free: 0, bastion: 0, expedition: 0, queue: 0, total: 0, personnel: 0, cap: 0 }; });
  if (!city) {
    return {
      totalUnits: 0, totalPersonnel: 0, usedCapacity: 0, queueCapacity: 0, maxCapacity: 250,
      freeUnits: 0, bastionUnits: 0, expeditionUnits: 0, byType, estimatedPower: 0
    };
  }
  if (typeof CASTLE !== "undefined" && CASTLE.ensureFourBastions) CASTLE.ensureFourBastions(city);

  // 1. Serbest garnizon
  for (const t of UTK) {
    byType[t].free = Math.max(0, Math.floor((city.ut && city.ut[t]) || 0));
  }
  // 2. Kalıcı 4 köşe burcu muhafızları (sefer/takviye dışıdır, ancak gerçek orduya ve kapasiteye dahildir!)
  for (const b of city.bastions || []) {
    if (b && b.unitType && byType[b.unitType] && (b.state === "stationed" || b.state === "enroute" || b.state === "relieving")) {
      byType[b.unitType].bastion++;
    }
  }
  // 3. Bu kaleden çıkmış aktif seferler ve geçici takviyeler (kaynak kalenin kapasitesinde sayılır!)
  if (st && cityKey) {
    for (const e of st.exp || []) {
      if (!e || e.phase === "finished" || e.from !== cityKey) continue;
      const srcMap = e.liveUt || e.sentUt || {};
      for (const t of UTK) {
        byType[t].expedition += Math.max(0, Math.floor(srcMap[t] || 0));
      }
    }
    for (const r of st.reinforcements || []) {
      if (!r || r.done || r.from !== cityKey) continue;
      const srcMap = r.ut || {};
      for (const t of UTK) {
        byType[t].expedition += Math.max(0, Math.floor(srcMap[t] || 0));
      }
    }
  }
  // 4. Eğitim kuyruğunda ayrılmış kapasite
  let queueCapacity = 0;
  for (const q of city.trainQueue || []) {
    const k = q.type === "kilic" ? "topcu" : q.type;
    const cnt = Math.max(0, Math.floor(q.count || 0));
    if (byType[k]) byType[k].queue += cnt;
    queueCapacity += cnt * (CFG.UNIT_CAP[k] || 1);
  }

  let totalUnits = 0, totalPersonnel = 0, usedCapacity = 0;
  let freeUnits = 0, bastionUnits = 0, expeditionUnits = 0;
  const lvMap = (city.ownerId === "player" && st && st.unitLevels) ? st.unitLevels : (city.unitLevels || (st && st.unitLevels) || {});
  let estimatedPower = 0;

  for (const t of UTK) {
    const row = byType[t];
    const crew = (UT[t] && UT[t].crew) || 1;
    const unitCap = CFG.UNIT_CAP[t] || 1;
    row.total = row.free + row.bastion + row.expedition;
    row.personnel = row.total * crew;
    row.cap = row.total * unitCap;
    totalUnits += row.total;
    totalPersonnel += row.personnel;
    usedCapacity += row.cap;
    freeUnits += row.free;
    bastionUnits += row.bastion;
    expeditionUnits += row.expedition;
    if (row.free + row.bastion > 0) {
      estimatedPower += (row.free + row.bastion) * CFG.computeUnitPower(t, lvMap[t] || 1, 1);
    }
  }
  const maxCapacity = CFG.keepLevelInfo(city.lvl || 1).cap;
  return {
    totalUnits,
    totalPersonnel,
    usedCapacity: usedCapacity + queueCapacity,
    activeCapacity: usedCapacity,
    queueCapacity,
    maxCapacity,
    freeUnits,
    bastionUnits,
    expeditionUnits,
    byType,
    estimatedPower: Math.round(estimatedPower)
  };
}
window.getCityArmyBreakdown = getCityArmyBreakdown;

// Bölüm 5.1, 5.2, 5.2.1 & 27.3: 4 Sabit Köşe Burcu Görev Yönetimi (Otomatik Öncelik & Elle Yönetim)
function hasActiveSiegeOnCity(cityKey) {
  if (!S || !cityKey) return false;
  return (S.exp || []).some((e) => e && e.to === cityKey && (e.phase === "siege" || e.phase === "marching"));
}
window.hasActiveSiegeOnCity = hasActiveSiegeOnCity;

function reconcileBastions(city, cityKey, opts = {}) {
  if (!city) return false;
  CASTLE.ensureFourBastions(city);
  if (cityKey && hasActiveSiegeOnCity(cityKey)) return false;

  const isPlayer = city.ownerId === "player" || (S && S.own && S.own[cityKey]);
  const lvMap = isPlayer && S && S.unitLevels ? S.unitLevels : (city.unitLevels || {});
  const prioRank = (t) => {
    const i = CFG.BASTION_AUTO_PRIORITY.indexOf(t);
    return i >= 0 ? (10 - i) : -1; // topcu=10, tufek=9, okcu=8
  };
  let changed = false;

  const takeFree = (type) => {
    if ((city.ut[type] || 0) <= 0) return false;
    city.ut[type]--;
    if (S && cityKey === S.cur && S.ut) S.ut[type] = city.ut[type];
    return true;
  };
  const giveFree = (type) => {
    if (!type) return;
    city.ut[type] = (city.ut[type] || 0) + 1;
    if (S && cityKey === S.cur && S.ut) S.ut[type] = city.ut[type];
  };

  if (city.defenseMode === "manual") {
    // Elle yönetimde yalnızca kayıp yüzünden boşalmış ve kayıtlı preferredType'ı olan yuvayı aynı türle doldur;
    // başka bir türle ASLA kendiliğinden değiştirme!
    for (const slot of city.bastions) {
      if (slot.destroyed) continue;
      if (!slot.unitType && slot.preferredType && CFG.BASTION_ALLOWED_TYPES.includes(slot.preferredType)) {
        if (takeFree(slot.preferredType)) {
          slot.unitType = slot.preferredType;
          slot.level = CFG.clampCombatLevel(lvMap[slot.preferredType]);
          slot.unitId = "bg_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5);
          slot.state = opts.instant ? "stationed" : "enroute";
          changed = true;
        }
      }
    }
  } else {
    // Otomatik mod: Sur Topçusu (Sur) > Tüfekçi (Sarp) > Okçu (Yel)
    // 1) Önce boş burçları en yüksek öncelikli mevcut serbest birlikle doldur
    for (const slot of city.bastions) {
      if (slot.destroyed || slot.unitType) continue;
      for (const t of CFG.BASTION_AUTO_PRIORITY) {
        if (takeFree(t)) {
          slot.unitType = t;
          slot.level = CFG.clampCombatLevel(lvMap[t]);
          slot.unitId = "bg_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5);
          slot.state = opts.instant ? "stationed" : "enroute";
          changed = true;
          break;
        }
      }
    }
    // 2) Ardından daha yüksek öncelikli yeni eğitimli birlik varsa en düşük öncelikli muhafızı devral!
    for (const hiType of CFG.BASTION_AUTO_PRIORITY) {
      while ((city.ut[hiType] || 0) > 0) {
        let victim = null, lowestRank = prioRank(hiType);
        for (const slot of city.bastions) {
          if (slot.destroyed || !slot.unitType) continue;
          const r = prioRank(slot.unitType);
          if (r < lowestRank) { lowestRank = r; victim = slot; }
        }
        if (!victim) break;
        const oldType = victim.unitType;
        if (!takeFree(hiType)) break;
        // Eski muhafızı serbest garnizona kayıpsız iade et, yenisini burca yönlendir
        giveFree(oldType);
        victim.prevUnitType = oldType;
        victim.unitType = hiType;
        victim.level = CFG.clampCombatLevel(lvMap[hiType]);
        victim.unitId = "bg_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5);
        victim.state = opts.instant ? "stationed" : "enroute";
        changed = true;
      }
    }
  }

  if (changed && S && cityKey === S.cur && typeof syncPeaceCastleUnits === "function") {
    syncPeaceCastleUnits(city, cityKey, { animateNew: !opts.instant });
  }
  return changed;
}
window.reconcileBastions = reconcileBastions;

// Bölüm 5.2.1: "Savunmayı Yönet" Uygula atomik doğrulama ve atama (4 nokta birlikte doğrulanır!)
function applyManualBastionPlan(city, cityKey, desiredTypes, modeChoice) {
  if (!city) return { ok: false, reason: "Şehir bulunamadı." };
  if (hasActiveSiegeOnCity(cityKey)) return { ok: false, reason: "Aktif kuşatma sırasında sur görevleri değiştirilemez." };
  CASTLE.ensureFourBastions(city);

  if (modeChoice === "auto") {
    city.defenseMode = "auto";
    city.bastions.forEach((b) => { b.preferredType = null; });
    reconcileBastions(city, cityKey, { instant: false });
    if (S && cityKey === S.cur) syncPeaceCastleUnits(city, cityKey, { animateNew: true });
    return { ok: true };
  }

  // Havuz: mevcut serbest garnizon + şu an burçlarda oturan birlikler (yeniden dağıtım ve yer değişimine izin ver!)
  const pool = { okcu: city.ut.okcu || 0, tufek: city.ut.tufek || 0, topcu: city.ut.topcu || 0 };
  for (const b of city.bastions) {
    if (b.unitType && pool[b.unitType] != null) pool[b.unitType]++;
  }

  const kl = Math.max(0, city.kl || 0);
  const need = { okcu: 0, tufek: 0, topcu: 0 };
  for (let i = 0; i < 4; i++) {
    const t = desiredTypes[i] || null;
    if (!t) continue;
    if (!CFG.BASTION_ALLOWED_TYPES.includes(t)) return { ok: false, reason: `Burç ${i + 1} için geçersiz birlik türü.` };
    if (UT[t].lv > kl && pool[t] <= 0) return { ok: false, reason: `${UT[t].n} için Kışla Seviye ${UT[t].lv} gerekli.` };
    need[t]++;
    if (need[t] > pool[t]) {
      return { ok: false, reason: `Yeterli ${UT[t].n} yok (mevcut: ${pool[t]}, istenen: ${need[t]}).` };
    }
  }

  // Doğrulama geçti -> atomik olarak uygula!
  const lvMap = (S && S.unitLevels) || city.unitLevels || {};
  city.defenseMode = "manual";
  // Önce tüm eski burç birliklerini geçici havuza geri yaz
  for (const b of city.bastions) {
    if (b.unitType) {
      city.ut[b.unitType] = (city.ut[b.unitType] || 0) + 1;
    }
  }
  for (let i = 0; i < 4; i++) {
    const b = city.bastions[i];
    const t = desiredTypes[i] || null;
    const same = b.unitType === t;
    b.preferredType = t;
    if (t) {
      city.ut[t]--;
      b.unitType = t;
      b.level = CFG.clampCombatLevel(lvMap[t]);
      if (!same || !b.unitId) {
        b.unitId = "bg_" + Date.now() + "_" + i + "_" + Math.random().toString(36).slice(2, 4);
        b.state = "enroute";
      }
    } else {
      b.unitType = null;
      b.unitId = null;
      b.state = "empty";
    }
  }
  if (S && cityKey === S.cur && S.ut) {
    UTK.forEach((k) => { S.ut[k] = city.ut[k] || 0; });
    syncPeaceCastleUnits(city, cityKey, { animateNew: true });
  }
  return { ok: true };
}
window.applyManualBastionPlan = applyManualBastionPlan;

// Bölüm 28: 3B Burca Doğrudan Tıklama Tek Tık Atama (Otomatik modu kapatır, yalnızca o burcu günceller!)
function assignSingleBastionQuick(city, cityKey, slotId, newType) {
  if (!city) return { ok: false, reason: "Şehir bulunamadı." };
  CASTLE.ensureFourBastions(city);
  const plan = city.bastions.map((b) => (b.slotId === slotId ? newType : b.unitType));
  return applyManualBastionPlan(city, cityKey, plan, "manual");
}
window.assignSingleBastionQuick = assignSingleBastionQuick;

function getBarracksDoorSpawn(city, laneOffset = 0, rowOffset = 0) {
  const kp = kpos(city);
  const keepLv = (city && city.lvl) || 1;
  const keepClearX = (keepLv >= 6 ? 4.8 : keepLv >= 4 ? 3.8 : 2.9) + 0.72;
  let sx = kp.x + laneOffset;
  if (Math.abs(sx) < keepClearX && Math.abs(kp.z + 3.45 + rowOffset) < keepClearX) {
    sx = Math.max(sx, keepClearX);
  }
  let sz = kp.z + 3.45 + rowOffset; // Kışla çarpışma sınırının güvenli dışı
  if (typeof NAV !== "undefined") {
    if (!NAV.isWalkable(sx, sz, 0.42)) {
      const pushed = NAV.pushOutOfObstacles(sx, sz, 0.46);
      sx = pushed.x;
      sz = pushed.z;
    }
    if (!NAV.isWalkable(sx, sz, 0.42)) {
      outer: for (let stepZ = 0.0; stepZ <= 4.0; stepZ += 0.5) {
        for (const lx of [0, 0.8, -0.8, 1.6, -1.6]) {
          const cx = kp.x + lx;
          const cz = kp.z + 3.45 + stepZ;
          if (NAV.isWalkable(cx, cz, 0.42)) {
            sx = cx;
            sz = cz;
            break outer;
          }
        }
      }
    }
  }
  return { x: sx, z: sz };
}

function reserveBarracksExitSlot(city, burstCounter) {
  const idx = burstCounter.value++;
  const lane = ((idx % 3) - 1) * 0.75;
  const row = Math.floor(idx / 3) % 2 * 0.55;
  const pos = getBarracksDoorSpawn(city, lane, row);
  // Toplu çıkışta ilk 3 birlik hemen çıkar; diğerleri kışla içinde sırasını bekleyip kapıdan temiz yürüyüşle çıkar
  const queueDelay = idx >= 3 ? Math.min(4.0, (idx - 2) * 0.22) : 0;
  return { pos, queueDelay };
}

// ---- Barış Kalesi Artımlı Aktör Yöneticisi (Her tür için en fazla 2 dolaşan + 6 görünür bekleyen; fazlası varınca gizlenir!)
function spawnBastionActor(city, slot, animateFromBarracks) {
  const info = CASTLE.getBastionGeometryInfo(city, slot.slotId);
  if (!info || !slot.unitType) return null;
  const g = buildSoldierMesh(slot.unitType, {
    scale: slot.unitType === "topcu" ? 0.86 : 0.94,
    mountedAllowed: false,
    initialClip: animateFromBarracks ? (slot.unitType === "topcu" ? "March" : "Walk") : (slot.unitType === "topcu" ? "Prepare" : "Idle")
  });
  const u = g.userData;
  u.role = "bastion";
  u.slotId = slot.slotId;
  u.unitId = slot.unitId;
  u.bastionInfo = info;

  if (animateFromBarracks && slot.state === "enroute") {
    const startPos = getBarracksDoorSpawn(city, 0);
    g.position.set(startPos.x, TERRAIN.heightAt(startPos.x, startPos.z), startPos.z);
    u.bastionPhase = "walkToStair";
    u.path = typeof NAV !== "undefined" ? (NAV.findPath(startPos.x, startPos.z, info.stairFoot.x, info.stairFoot.z, { stayInside: true }) || [{ x: info.stairFoot.x, z: info.stairFoot.z }]) : [{ x: info.stairFoot.x, z: info.stairFoot.z }];
    u.pathIdx = 0;
    u.climbT = 0;
  } else {
    slot.state = "stationed";
    g.position.set(info.x, info.topY, info.z);
    g.rotation.y = info.outYaw;
    u.bastionPhase = "stationed";
  }
  npcs.add(g);
  return g;
}

function syncPeaceCastleUnits(city, cityKey, opts = {}) {
  if (typeof npcs === "undefined" || !city) return;
  if (typeof S !== "undefined" && S && cityKey && cityKey !== S.cur) return;
  CASTLE.ensureFourBastions(city);
  if (typeof TERRAIN !== "undefined" && TERRAIN.updateArmyYardSigns) TERRAIN.updateArmyYardSigns(city);

  const kp = kpos(city);
  const animateNew = !!opts.animateNew;
  const burstCounter = { value: 0 };

  // 1. Kalıcı 4 Köşe Burcu aktörlerini senkronize et (her burçta en fazla 1 aktör!)
  const existingBastionActors = new Map();
  for (const ch of [...npcs.children]) {
    if (ch.userData && ch.userData.role === "bastion") {
      existingBastionActors.set(ch.userData.slotId, ch);
    }
  }
  for (const slot of city.bastions) {
    const curActor = existingBastionActors.get(slot.slotId);
    if (!slot.unitType || slot.destroyed) {
      if (curActor) {
        if (typeof MODELS !== "undefined") MODELS.releaseHolder(curActor);
        npcs.remove(curActor);
      }
      continue;
    }
    if (curActor && curActor.userData.unitId === slot.unitId && curActor.userData.type === slot.unitType) {
      continue; // Zaten doğru burç aktörü var!
    }
    if (curActor) {
      if (typeof MODELS !== "undefined") MODELS.releaseHolder(curActor);
      npcs.remove(curActor);
    }
    spawnBastionActor(city, slot, animateNew && slot.state === "enroute");
  }

  // 2. Serbest garnizon aktörlerini senkronize et:
  // - Her birlik türü için bağımsız: en fazla 2 serbest dolaşan (roam)
  // - Bekleme alanında en fazla 6 birlik SÜREKLİ GÖRÜNÜR (sayı artsa bile gizlenmez!)
  // - 6'dan fazlası kışladan kendi bekleme alanına yürür ve ulaştıktan sonra görsel olarak gizlenir (tabelada sayılır!).
  const prevSynced = city._syncedUt || (city._syncedUt = {});
  for (const type of UTK) {
    const N = Math.max(0, Math.floor((city.ut && city.ut[type]) || 0));
    const prevN = prevSynced[type] != null ? prevSynced[type] : N;
    const addedCount = animateNew ? Math.max(0, N - prevN) : 0;
    prevSynced[type] = N;

    const wantRoam = Math.min(N, 2);
    const waitingTotal = Math.max(0, N - wantRoam);
    const wantVisibleYard = Math.min(6, waitingTotal);

    const roamActors = [];
    const yardActors = [];
    const walkingToHide = [];
    for (const ch of npcs.children) {
      const u = ch.userData;
      if (!u || u.isCivilian || u.role === "bastion" || u.type !== type) continue;
      if (u.role === "roam") roamActors.push(ch);
      else if (u.role === "yard") {
        if (u.hideOnArrive) walkingToHide.push(ch);
        else yardActors.push(ch);
      }
    }

    while (roamActors.length > wantRoam) {
      const rem = roamActors.pop();
      if (typeof MODELS !== "undefined") MODELS.releaseHolder(rem);
      npcs.remove(rem);
    }

    // Bekleme alanında fazla görünür model yalnızca waitingTotal < 6 olduğunda azaltılır (6 görünür ASLA gizlenmez!).
    while (yardActors.length > wantVisibleYard) {
      const rem = yardActors.pop();
      if (typeof MODELS !== "undefined") MODELS.releaseHolder(rem);
      npcs.remove(rem);
    }
    if (!animateNew || waitingTotal <= 6) {
      while (walkingToHide.length > 0) {
        const rem = walkingToHide.pop();
        if (typeof MODELS !== "undefined") MODELS.releaseHolder(rem);
        npcs.remove(rem);
      }
    }

    // Eksik serbest dolaşan askerleri (min(N,2)) kışla kapısı önünden doğrudan avluya yürüt (bekleme alanlarına girmezler!)
    let spawnedRoamNow = 0;
    while (roamActors.length < wantRoam) {
      const roamOpts = { stayInside: true, avoidWaitingBays: true };
      let pos, queueDelay = 0;
      if (animateNew) {
        const slotEx = reserveBarracksExitSlot(city, burstCounter);
        pos = slotEx.pos;
        queueDelay = slotEx.queueDelay;
      } else {
        pos = typeof NAV !== "undefined" ? NAV.pickRandomInteriorPoint(0, 0, 5.5, rd, roamOpts) : { x: kp.x, z: kp.z + 4 };
      }
      const goal = typeof NAV !== "undefined" ? NAV.pickRandomInteriorPoint(pos.x, pos.z, 7.0, rd, roamOpts) : { x: 0, z: 6 };
      const g = buildSoldierMesh(type, { initialClip: type === "topcu" ? "March" : (type === "atli" || type === "agir" ? "Trot" : "Walk"), staggered: !animateNew && roamActors.length >= 1 });
      g.userData.role = "roam";
      g.userData.navVer = typeof NAV !== "undefined" ? NAV.getVersion() : 0;
      g.userData.path = animateNew && typeof NAV !== "undefined"
        ? (NAV.findPath(pos.x, pos.z, goal.x, goal.z, roamOpts) || [{ x: goal.x, z: goal.z }])
        : null;
      g.userData.pathIdx = 0;
      g.userData.idleTimer = animateNew ? 0 : rd() * 2.2;
      g.userData.doorQueueDelay = queueDelay;
      if (queueDelay > 0) g.visible = false;
      g.position.set(pos.x, TERRAIN.heightAt(pos.x, pos.z), pos.z);
      npcs.add(g);
      roamActors.push(g);
      spawnedRoamNow++;
    }

    // Eksik görünür bekleme alanı birliklerini (1..6) doldur (kışladan gelir ya da gizlenen havuzdan yeri doldurulur)
    let spawnedYardNow = 0;
    while (yardActors.length < wantVisibleYard) {
      const slotIdx = yardActors.length;
      const slot = TERRAIN.getArmyYardSlot(type, slotIdx);
      const fromOverflowRefill = walkingToHide.length > 0;
      if (fromOverflowRefill) {
        // Yürümekte olan gizlenecek birliği görünür bekleme slotuna terfi ettir!
        const promoted = walkingToHide.pop();
        promoted.userData.hideOnArrive = false;
        promoted.userData.yardSlotIdx = slotIdx;
        promoted.userData.yardGoal = slot;
        promoted.userData.yardWalking = true;
        promoted.userData._reroutes = 0;
        promoted.userData._stuckT = 0;
        promoted.userData.path = typeof NAV !== "undefined"
          ? (NAV.findPath(promoted.position.x, promoted.position.z, slot.x, slot.z, { stayInside: true }) || [{ x: slot.x, z: slot.z }])
          : [{ x: slot.x, z: slot.z }];
        promoted.userData.pathIdx = 0;
        yardActors.push(promoted);
        continue;
      }

      const useStagger = !animateNew && slotIdx >= 1;
      const g = buildSoldierMesh(type, { initialClip: animateNew ? (type === "topcu" ? "March" : "Walk") : "Idle", staggered: useStagger });
      g.userData.role = "yard";
      g.userData.hideOnArrive = false;
      g.userData.yardSlotIdx = slotIdx;
      g.userData.yardGoal = slot;
      if (animateNew) {
        const slotEx = reserveBarracksExitSlot(city, burstCounter);
        const sp = slotEx.pos;
        g.position.set(sp.x, TERRAIN.heightAt(sp.x, sp.z), sp.z);
        g.userData.doorQueueDelay = slotEx.queueDelay;
        if (slotEx.queueDelay > 0) g.visible = false;
        g.userData.yardWalking = true;
        g.userData._reroutes = 0;
        g.userData._stuckT = 0;
        g.userData.navVer = typeof NAV !== "undefined" ? NAV.getVersion() : 0;
        g.userData.path = typeof NAV !== "undefined" ? (NAV.findPath(sp.x, sp.z, slot.x, slot.z, { stayInside: true }) || [{ x: slot.x, z: slot.z }]) : [{ x: slot.x, z: slot.z }];
        g.userData.pathIdx = 0;
      } else {
        g.position.set(slot.x, TERRAIN.heightAt(slot.x, slot.z), slot.z);
        g.rotation.y = slot.yaw; // Dünya koordinatında sabit sola (-X) bakış!
        g.userData.yardWalking = false;
      }
      npcs.add(g);
      yardActors.push(g);
      spawnedYardNow++;
    }
    yardActors.forEach((a, idx) => {
      a.userData.yardSlotIdx = idx;
      a.userData.yardGoal = TERRAIN.getArmyYardSlot(type, idx);
    });

    // 6'dan fazla yeni eğitilen asker varsa kışladan kendi alanına yürür, ulaştıktan sonra görsel olarak gizlenir!
    const overflowJustTrained = (animateNew && waitingTotal > 6)
      ? Math.max(0, addedCount - spawnedRoamNow - spawnedYardNow)
      : 0;
    const maxExtraWalkers = Math.min(overflowJustTrained, Math.max(0, 4 - walkingToHide.length));
    for (let oi = 0; oi < maxExtraWalkers; oi++) {
      const bay = (typeof TERRAIN !== "undefined" && TERRAIN.getArmyYardLayout && TERRAIN.getArmyYardLayout()?.bays?.[type]) || null;
      const goal = bay ? { x: bay.cx, z: bay.cz, yaw: -Math.PI / 2 } : TERRAIN.getArmyYardSlot(type, 0);
      const slotEx = reserveBarracksExitSlot(city, burstCounter);
      const sp = slotEx.pos;
      const g = buildSoldierMesh(type, { initialClip: type === "topcu" ? "March" : "Walk" });
      g.userData.role = "yard";
      g.userData.hideOnArrive = true;
      g.userData.yardGoal = goal;
      g.userData.yardWalking = true;
      g.userData._reroutes = 0;
      g.userData._stuckT = 0;
      g.userData.doorQueueDelay = slotEx.queueDelay;
      if (slotEx.queueDelay > 0) g.visible = false;
      g.userData.navVer = typeof NAV !== "undefined" ? NAV.getVersion() : 0;
      g.userData.path = typeof NAV !== "undefined" ? (NAV.findPath(sp.x, sp.z, goal.x, goal.z, { stayInside: true }) || [{ x: goal.x, z: goal.z }]) : [{ x: goal.x, z: goal.z }];
      g.userData.pathIdx = 0;
      g.position.set(sp.x, TERRAIN.heightAt(sp.x, sp.z), sp.z);
      npcs.add(g);
      walkingToHide.push(g);
    }
  }
  if (typeof TERRAIN !== "undefined" && TERRAIN.updateArmyYardSigns) TERRAIN.updateArmyYardSigns(city);
}
window.syncPeaceCastleUnits = syncPeaceCastleUnits;

// Bölüm 11: Seferden sağ dönen birliklerin büyük sur kapısından girip kendi bekleme alanlarına yürümesi!
function spawnReturningUnitsThroughGate(city, survMap) {
  if (!city || !survMap || typeof npcs === "undefined") return;
  const gInfo = (typeof TERRAIN !== "undefined" && TERRAIN.getGateInfo) ? TERRAIN.getGateInfo() : { x: 0, z: 14, dirX: 0, dirZ: 1 };
  let spawned = 0;
  for (const type of UTK) {
    const cnt = Math.max(0, Math.floor(survMap[type] || 0));
    if (!cnt) continue;
    const N = Math.max(0, Math.floor((city.ut && city.ut[type]) || 0));
    const wantVisibleYard = Math.min(6, Math.max(0, N - Math.min(N, 2)));
    let curVisibleYard = 0;
    for (const ch of npcs.children) {
      const u = ch.userData;
      if (u && !u.isCivilian && u.role === "yard" && !u.hideOnArrive && u.type === type) curVisibleYard++;
    }
    const walkers = Math.min(cnt, 4); // Görsel yürüyen temsilciler (gerçek tüm adetler city.ut + tabelada korunur!)
    const bay = (typeof TERRAIN !== "undefined" && TERRAIN.getArmyYardLayout && TERRAIN.getArmyYardLayout()?.bays?.[type]) || null;
    const bayGoal = bay ? { x: bay.cx, z: bay.cz, yaw: -Math.PI / 2 } : TERRAIN.getArmyYardSlot(type, 0);
    for (let i = 0; i < walkers && spawned < 18; i++) {
      const needsVisibleSlot = curVisibleYard < wantVisibleYard;
      const slotIdx = curVisibleYard;
      const goal = needsVisibleSlot ? TERRAIN.getArmyYardSlot(type, slotIdx) : bayGoal;
      if (needsVisibleSlot) curVisibleYard++;
      const sx = gInfo.x + gInfo.dirX * (3.5 + i * 1.4) + (-gInfo.dirZ) * ((i % 2 === 0 ? -0.6 : 0.6));
      const sz = gInfo.z + gInfo.dirZ * (3.5 + i * 1.4) + gInfo.dirX * ((i % 2 === 0 ? -0.6 : 0.6));
      const g = buildSoldierMesh(type, { initialClip: type === "topcu" ? "March" : "Walk" });
      g.userData.role = "return";
      g.userData.hideOnArrive = !needsVisibleSlot;
      g.userData.yardSlotIdx = needsVisibleSlot ? slotIdx : undefined;
      g.userData.yardGoal = goal;
      g.userData.yardWalking = true;
      g.userData.path = [
        { x: gInfo.x - gInfo.dirX * 3.5, z: gInfo.z - gInfo.dirZ * 3.5 },
        { x: goal.x, z: goal.z }
      ];
      g.userData.pathIdx = 0;
      g.position.set(sx, TERRAIN.heightAt(sx, sz), sz);
      npcs.add(g);
      spawned++;
    }
  }
  if (spawned > 0 && typeof setExpeditionGateOverride === "function") {
    setExpeditionGateOverride(true);
  }
  if (typeof TERRAIN !== "undefined" && TERRAIN.updateArmyYardSigns) TERRAIN.updateArmyYardSigns(city);
}
window.spawnReturningUnitsThroughGate = spawnReturningUnitsThroughGate;

function spawnNpcs() {
  if (typeof npcs === "undefined") return;
  if (typeof MODELS !== "undefined") MODELS.releaseSubtree(npcs);
  FX.clearGroupDisposing(npcs);
  if (!S) return;

  const cityKey = S.cur || "demo";
  const city = S.cs && S.cs[cityKey];
  const houses = ((city && city.b) || S.b || []).filter((b) => b.t === "ev" && (b.left || 0) <= 0).length;
  // Dekoratif sivil nüfus kotası korunur (6 kıyafet dengeli dağıtılır, binlerce model doğurulmaz!)
  const civCount = Math.min(20, 12 + houses * 2);
  for (let i = 0; i < civCount; i++) {
    const pt = typeof NAV !== "undefined"
      ? NAV.pickRandomInteriorPoint(0, 0, 5.2, FX.seeded((city ? city.seed : 1453) + i * 79))
      : { x: Math.cos((i / civCount) * Math.PI * 2) * 8, z: Math.sin((i / civCount) * Math.PI * 2) * 8 };
    villager(cityKey, i, pt.x, pt.z);
  }

  if (city) {
    syncPeaceCastleUnits(city, cityKey, { animateNew: false });
  }
}
