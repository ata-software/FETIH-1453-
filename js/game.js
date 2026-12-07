// Ana 3B motor, sahne, ışıklandırma, kamera, duvar/ağaç/arazi etkileşimi ve oyun döngüsü.
const $ = (s) => document.querySelector(s);
const RN = { altin: "Altın", odun: "Odun", tas: "Taş", yiyecek: "Yiyecek" };
const BD = {
  ev: { n: "Ev", c: { altin: 80 }, p: {} },
  ciftlik: { n: "Çiftlik", c: { altin: 90 }, p: { yiyecek: 2 } },
  oduncu: { n: "Oduncu", c: { altin: 80 }, p: { odun: 2 } },
  tasocagi: { n: "Taş Ocağı", c: { altin: 90 }, p: { tas: 1.5 } },
  pazar: { n: "Pazar", c: { altin: 120 }, p: {} },
  kisla: { n: "Kışla", c: { altin: 200 } },
  demirci: { n: "Demirci", c: { altin: 160 } },
  ahir: { n: "Ahır", c: { altin: 180 } }
};
const LV = CASTLE.KEEP_INFO.map((k) => k.name);

let S = null;
const speed = 1; // Oyun her zaman normal hızda çalışır (1x/3x/duraklatma kaldırıldı)
let rd = Math.random;
let mode = "menu"; // "menu" | "castle" | "map" | "depart" | "siege"
let selectedWallId = null;
let selectedTreeId = null;
let editMode = null; // null | { kind: "placeNew"|"placeInv"|"moveWall"|"moveDefense"|"expand", ... }
let dragWallStart = null;
let dragWallCells = [];

const toast = (m) => {
  const t = $("#toast");
  if (!t) return;
  t.textContent = m;
  t.className = "on";
  clearTimeout(toast.h);
  toast.h = setTimeout(() => (t.className = ""), 2600);
};

// ---- IndexedDB (Tekil önbellekli bağlantı: her kayıtta yeniden veritabanı açmaz!)
let _idbConnPromise = null;
const idb = () => {
  if (_idbConnPromise) return _idbConnPromise;
  _idbConnPromise = new Promise((r, j) => {
    const q = indexedDB.open("fetih1453", 1);
    q.onupgradeneeded = () => {
      if (!q.result.objectStoreNames.contains("s")) q.result.createObjectStore("s");
    };
    q.onsuccess = () => {
      const db = q.result;
      db.onclose = () => { _idbConnPromise = null; };
      r(db);
    };
    q.onerror = () => {
      _idbConnPromise = null;
      j(q.error);
    };
  });
  return _idbConnPromise;
};

async function idbSet(k, v) {
  try {
    const d = await idb();
    return await new Promise((r, j) => {
      const t = d.transaction("s", "readwrite");
      t.objectStore("s").put(v, k);
      t.oncomplete = () => r(true);
      t.onerror = j;
    });
  } catch (e) {
    return null;
  }
}

async function idbGet(k) {
  try {
    const d = await idb();
    return await new Promise((r, j) => {
      const q = d.transaction("s", "readonly").objectStore("s").get(k);
      q.onsuccess = () => r(q.result);
      q.onerror = j;
    });
  } catch (e) {
    return null;
  }
}

// ---- Three.js Sahnesi (Sıcak gün ışığı, yumuşak gölgeler, mavi göl/su YOK!)
const ren = new THREE.WebGLRenderer({ antialias: true, canvas: $("#c"), powerPreference: "high-performance" });
ren.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
ren.shadowMap.enabled = true;
ren.shadowMap.autoUpdate = false;
ren.shadowMap.needsUpdate = true;
ren.shadowMap.type = THREE.PCFSoftShadowMap;
let _shadowDirty = true;
let _shadowFrame = 0;
if (THREE.sRGBEncoding) ren.outputEncoding = THREE.sRGBEncoding;
ren.toneMapping = THREE.ACESFilmicToneMapping;
ren.toneMappingExposure = 0.90;

const scene = new THREE.Scene();
const HORIZON_COL = new THREE.Color(0xdcd2bc);
scene.background = HORIZON_COL;
scene.fog = new THREE.Fog(0xdcd2bc, 175, 470);

// Bölüm 1: Yumuşak çevrimdışı PBR ortam ışığı (PMREM) — tüm birlik GLB zırh ve materyalleri hiçbir açıda siyah kalmaz!
(function initSoftEnvironment() {
  if (!THREE.PMREMGenerator) return;
  try {
    const ec = document.createElement("canvas");
    ec.width = 64; ec.height = 32;
    const eg = ec.getContext("2d");
    const gr = eg.createLinearGradient(0, 0, 0, 32);
    gr.addColorStop(0.0, "#eef4f8");
    gr.addColorStop(0.48, "#efe3c9");
    gr.addColorStop(0.55, "#b7a685");
    gr.addColorStop(1.0, "#6d624a");
    eg.fillStyle = gr;
    eg.fillRect(0, 0, 64, 32);
    const eTex = new THREE.CanvasTexture(ec);
    eTex.mapping = THREE.EquirectangularReflectionMapping;
    if (THREE.sRGBEncoding) eTex.encoding = THREE.sRGBEncoding;
    const pmrem = new THREE.PMREMGenerator(ren);
    pmrem.compileEquirectangularShader();
    scene.environment = pmrem.fromEquirectangular(eTex).texture;
    eTex.dispose();
    pmrem.dispose();
  } catch {}
})();

const cam = new THREE.PerspectiveCamera(48, 1, 0.5, 920);
const hemi = new THREE.HemisphereLight(0xfff3db, 0x6b5b40, 0.65);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff0d4, 0.98);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0005;
Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 5, far: 220 });
scene.add(sun, sun.target);

const fillLight = new THREE.DirectionalLight(0xe6dfd0, 0.20);
fillLight.position.set(-40, 28, -32);
scene.add(fillLight);

// Geriye uyumlu basit malzeme önbelleği (units.js / eski çağrılar için)
const MC = {};
const M = (c) => MC[c] || (MC[c] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, metalness: 0.05 }));
function box(w, h, d, c, x, y, z, p, noShadow) {
  const m = new THREE.Mesh(FX.getBoxGeo(w, h, d), M(c));
  m.position.set(x, y, z);
  m.castShadow = !noShadow;
  m.receiveShadow = !noShadow;
  p && p.add(m);
  return m;
}
function cyl(r1, r2, h, c, x, y, z, p, seg = 10, noShadow) {
  const m = new THREE.Mesh(FX.getCylGeo(r2, r1, h, seg), M(c));
  m.position.set(x, y, z);
  m.castShadow = !noShadow;
  p && p.add(m);
  return m;
}

// Kesintisiz doğal kara arazisi (eski mavi lake tamamen kaldırıldı!)
const ground = TERRAIN.buildTerrain(scene);
const castle = new THREE.Group();
const keepHolder = new THREE.Group();
const wallsGroup = new THREE.Group();
castle.add(keepHolder, wallsGroup);

// Tekrar kullanılan sur seçim vurgusu (seçim değişince tüm surları yeniden inşa etmez!)
const wallSelectPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(1, 1),
  new THREE.MeshBasicMaterial({ color: 0xf6cf65, transparent: true, opacity: 0.34, side: THREE.DoubleSide })
);
wallSelectPlane.rotation.x = -Math.PI / 2;
wallSelectPlane.visible = false;
scene.add(wallSelectPlane);

// Bölüm 28: Seçili 3B yuvarlak köşe burcu için geçici kontur vurgusu
const bastionHighlightRing = new THREE.Mesh(
  new THREE.RingGeometry(2.15, 2.55, 28),
  new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
);
bastionHighlightRing.rotation.x = -Math.PI / 2;
bastionHighlightRing.visible = false;
scene.add(bastionHighlightRing);

function highlightBastion(info) {
  if (!info) {
    bastionHighlightRing.visible = false;
    return;
  }
  bastionHighlightRing.position.set(info.x, info.topY + 0.08, info.z);
  bastionHighlightRing.visible = true;
}
window.highlightBastion = highlightBastion;

function rebuildNavForCity(city) {
  if (typeof NAV === "undefined" || !city) return;
  NAV.rebuild(city, (w) => isGatePassable(w.id));
}
window.rebuildNavForCity = rebuildNavForCity;

const bgrp = new THREE.Group();
const npcs = new THREE.Group();
const ghostGroup = new THREE.Group();
scene.add(castle, bgrp, npcs, ghostGroup);

let currentKeep = null;
let flag = null;
let gateDoors = null; // Geriye uyumlu ana kapı referansı
let gateDoorList = []; // Çoklu kapı destekli birleşik kapı listesi [{ wallId, left, right, x, z, dirX, dirZ, rot, openAmt, targetOpen, closePending, destroyed }]
let doorOpen = 0;
let doorTarget = 0;
let expeditionGateOverride = false;
let loadedSceneKey = null;
let loadedSceneIsTarget = false;
let activeWatchedCastleKey = null;
const castleSceneStates = new Map();

function deactivateCastleVisuals(prevKey) {
  for (const [ck, st] of castleSceneStates.entries()) {
    if (st && st.active) {
      castleSceneStates.set(ck, { ...st, active: false, pausedAt: typeof S !== "undefined" && S ? (S.simSec || 0) : 0 });
    }
  }
  if (prevKey && !castleSceneStates.has(prevKey)) {
    castleSceneStates.set(prevKey, { active: false, pausedAt: typeof S !== "undefined" && S ? (S.simSec || 0) : 0 });
  }
  if (typeof SMK !== "undefined") {
    for (let i = 0; i < SMK.length; i++) SMK[i].visible = false;
  }
  if (typeof MODELS !== "undefined") {
    MODELS.releaseSubtree(npcs);
    MODELS.bumpSceneGen();
  }
  if (typeof WILDLIFE !== "undefined") WILDLIFE.clear();
  activeWatchedCastleKey = null;
}

function activateWatchedCastle(key, sceneModeLabel = "castle") {
  if (!key) return;
  if (activeWatchedCastleKey && activeWatchedCastleKey !== key) {
    deactivateCastleVisuals(activeWatchedCastleKey);
  }
  for (const [ck, st] of castleSceneStates.entries()) {
    if (st && st.active && ck !== key) {
      castleSceneStates.set(ck, { ...st, active: false, pausedAt: typeof S !== "undefined" && S ? (S.simSec || 0) : 0 });
    }
  }
  castleSceneStates.set(key, {
    active: true,
    activatedAt: typeof S !== "undefined" && S ? (S.simSec || 0) : 0,
    mode: sceneModeLabel
  });
  activeWatchedCastleKey = key;
}
window.activateWatchedCastle = activateWatchedCastle;
window.deactivateWatchedCastle = () => deactivateCastleVisuals(activeWatchedCastleKey);
window.getCastleActivitySummary = () => {
  const castles = {};
  let activeCount = 0;
  for (const [ck, st] of castleSceneStates.entries()) {
    castles[ck] = { ...st };
    if (st && st.active) activeCount++;
  }
  return { activeCastleKey: activeWatchedCastleKey, activeCount, mode, loadedSceneKey, castles };
};

function getWorkingGates() {
  return gateDoorList.filter((g) => !g.destroyed && g.left && g.right);
}

function isEntityInGatePassage(g) {
  if (!g) return false;
  const checkPt = (px, pz, pad) => {
    const dx = px - g.x, dz = pz - g.z;
    const along = Math.abs(dx * g.dirX + dz * g.dirZ);
    const across = Math.abs(-dx * g.dirZ + dz * g.dirX);
    return along < (2.5 + pad) && across < (2.2 + pad);
  };
  // 1. Kaledeki sivil, asker, at veya topçu NPC'leri (uzaktakiler hızlı sınırla elenir!)
  if (typeof npcs !== "undefined" && npcs) {
    for (let i = 0; i < npcs.children.length; i++) {
      const n = npcs.children[i];
      if (!n.visible) continue;
      if (Math.abs(n.position.x - g.x) > 5.2 || Math.abs(n.position.z - g.z) > 5.2) continue;
      const u = n.userData || {};
      const pad = u.type === "topcu" ? 1.5 : (u.type === "atli" || u.type === "agir" ? 1.0 : 0.6);
      if (checkPt(n.position.x, n.position.z, pad)) return true;
    }
  }
  // 2. Sefer çıkışındaki birlikler (topçu/atlı dahil — sıfır dizi ayırma!)
  if (typeof SIEGE !== "undefined" && SIEGE.isAnyDepartActorInGate && SIEGE.isAnyDepartActorInGate(g)) {
    return true;
  }
  return false;
}
window.isEntityInGatePassage = isEntityInGatePassage;

// Kapının çarpışma ve yol bulma durumu, görsel durumuyla tek kaynaktan bağlı!
function isGatePassable(wallIdOrGate) {
  const g = typeof wallIdOrGate === "string"
    ? gateDoorList.find((x) => x.wallId === wallIdOrGate)
    : wallIdOrGate;
  if (!g) return true;
  if (g.destroyed) return true;
  return g.openAmt > 0.55;
}
window.isGatePassable = isGatePassable;

function applyCityGateTarget(wantOpen) {
  const working = getWorkingGates();
  for (const g of working) {
    if (wantOpen) {
      g.closePending = false;
      g.targetOpen = 1;
    } else {
      if (isEntityInGatePassage(g)) {
        g.closePending = true;
        g.targetOpen = 1;
      } else {
        g.closePending = false;
        g.targetOpen = 0;
      }
    }
  }
  doorTarget = wantOpen ? 1 : 0;
}

function setCastleGatesOpen(wantOpen, opts = {}) {
  const city = getActiveCity();
  if (!city) return false;
  if (!opts.temporaryOverride) {
    city.gatePrefOpen = !!wantOpen;
    if (!expeditionGateOverride) {
      applyCityGateTarget(!!wantOpen);
    }
    if (typeof syncGateButtonUi === "function") syncGateButtonUi();
  } else {
    applyCityGateTarget(!!wantOpen);
  }
  return true;
}
window.setCastleGatesOpen = setCastleGatesOpen;

function toggleCastleGates() {
  if (!S || (mode !== "castle" && mode !== "depart") || !S.own || !S.own[S.cur]) return false;
  const city = getActiveCity();
  if (!city) return false;
  const working = getWorkingGates();
  if (!working.length) return false;
  // Sefer çıkışı sürerken tıklama oyuncunun en güncel tercihini günceller (son birlik çıkınca uygulanır).
  // Birden çok kapı farklı durumdaysa ilk basış hepsini açar!
  let nextOpen;
  if (expeditionGateOverride) {
    nextOpen = !city.gatePrefOpen;
  } else {
    const anyClosed = working.some((g) => g.targetOpen < 0.5 || g.closePending || (!city.gatePrefOpen && g.openAmt < 0.5));
    nextOpen = anyClosed ? true : false;
  }
  setCastleGatesOpen(nextOpen);
  return nextOpen;
}
window.toggleCastleGates = toggleCastleGates;

function setExpeditionGateOverride(active) {
  expeditionGateOverride = !!active;
  if (active) {
    applyCityGateTarget(true);
  } else {
    const city = getActiveCity();
    const pref = !!(city && city.gatePrefOpen);
    applyCityGateTarget(pref);
  }
  if (typeof syncGateButtonUi === "function") syncGateButtonUi();
}
window.setExpeditionGateOverride = setExpeditionGateOverride;

function getGateControlState() {
  const city = getActiveCity();
  const working = getWorkingGates();
  const pref = !!(city && city.gatePrefOpen);
  const anyClosed = working.some((g) => g.targetOpen < 0.5 || g.closePending);
  const isOpen = expeditionGateOverride ? pref : (working.length ? (!anyClosed && pref) : pref);
  return {
    enabled: !!S && (mode === "castle" || mode === "depart") && !!(S.own && S.own[S.cur]) && working.length > 0,
    isOpen,
    workingCount: working.length,
    anyClosePending: working.some((g) => g.closePending),
    gateStates: working.map((g) => ({ wallId: g.wallId, openAmt: +g.openAmt.toFixed(2), targetOpen: g.targetOpen, closePending: g.closePending }))
  };
}
window.getGateControlState = getGateControlState;

function updateWallSelectionVisual(city) {
  if (!selectedWallId || !city) {
    wallSelectPlane.visible = false;
    return;
  }
  const w = (city.walls || []).find((x) => x.id === selectedWallId);
  if (!w) {
    wallSelectPlane.visible = false;
    return;
  }
  const rot = ((w.rot || 0) % 4 + 4) % 4;
  const sw = w.kind === "gate" ? (rot % 2 === 0 ? 6.2 : 2.3) : 2.2;
  const sd = w.kind === "gate" ? (rot % 2 === 0 ? 2.3 : 6.2) : 2.2;
  const wx = w.gx * CASTLE.WALL_STEP, wz = w.gz * CASTLE.WALL_STEP;
  wallSelectPlane.scale.set(sw, sd, 1);
  wallSelectPlane.position.set(wx, TERRAIN.heightAt(wx, wz) + 0.14, wz);
  wallSelectPlane.visible = true;
}
window.updateWallSelectionVisual = updateWallSelectionVisual;

function updateCurrentKeepFlag(flagProfile) {
  if (currentKeep && currentKeep.userData && currentKeep.userData.setFlag) {
    currentKeep.userData.setFlag(flagProfile);
  }
}
window.updateCurrentKeepFlag = updateCurrentKeepFlag;

function getActiveCity() {
  if (!S || !S.cs) return null;
  return S.cs[S.cur] || null;
}

function rebuildWallsOnly(city, wallListOverride, isSiegeView = false) {
  const prevById = new Map(gateDoorList.map((g) => [g.wallId, g]));
  if (typeof MODELS !== "undefined") MODELS.releaseSubtree(wallsGroup);
  FX.clearGroupDisposing(wallsGroup);
  gateDoors = null;
  gateDoorList = [];
  const walls = wallListOverride || (city && city.walls) || [];
  const occMap = CASTLE.buildOccupancyMap(walls);
  const simGateOpen = isSiegeView && typeof SIEGE !== "undefined" && SIEGE.getWatchedSimGateOpen
    ? SIEGE.getWatchedSimGateOpen()
    : false;
  const prefOpen = isSiegeView ? (simGateOpen ? 1 : 0) : (city && city.gatePrefOpen ? 1 : 0);

  for (const w of walls) {
    if (w.kind === "gate" && !w.id) w.id = "w_gate_" + w.gx + "_" + w.gz;
    const pieceForMesh = isSiegeView
      ? { ...w, defenders: [], _breached: !!w.breached }
      : w;
    const mesh = CASTLE.buildWallSegmentMesh(pieceForMesh, occMap, false);
    if (w.kind === "gate") {
      const destroyed = !!pieceForMesh._breached;
      const dir = CASTLE.gateDirection(w.rot);
      const prev = prevById.get(w.id);
      const targetVal = destroyed ? 0 : (expeditionGateOverride ? 1 : (prev ? prev.targetOpen : prefOpen));
      const openVal = destroyed ? 0 : (prev ? prev.openAmt : prefOpen);
      const gRec = {
        wallId: w.id,
        left: mesh.userData.doorLeft || null,
        right: mesh.userData.doorRight || null,
        x: w.gx * CASTLE.WALL_STEP,
        z: w.gz * CASTLE.WALL_STEP,
        dirX: dir.dirX,
        dirZ: dir.dirZ,
        rot: w.rot || 0,
        openAmt: openVal,
        targetOpen: targetVal,
        _lastRenderedAmt: openVal,
        closePending: prev ? !!prev.closePending : false,
        destroyed
      };
      if (gRec.left && gRec.right) {
        const ang = gRec.openAmt * 1.42;
        gRec.left.rotation.y = -ang;
        gRec.right.rotation.y = ang;
        if (!gateDoors) gateDoors = { left: gRec.left, right: gRec.right };
      }
      gateDoorList.push(gRec);
    }
    wallsGroup.add(mesh);
  }
  doorOpen = gateDoorList.length ? gateDoorList[0].openAmt : 0;
  doorTarget = gateDoorList.length ? gateDoorList[0].targetOpen : 0;
  // Tüm statik sur taş/mazgal/kule geometrisini malzemeye göre birleştir (~5 draw call!)
  FX.mergeStaticChildren(wallsGroup);
  _shadowDirty = true;
  if (!isSiegeView) {
    updateWallSelectionVisual(city);
    rebuildNavForCity(city);
  } else {
    wallSelectPlane.visible = false;
  }
  if (typeof syncGateButtonUi === "function") syncGateButtonUi();
}

function rebuildCastle(cityOverride, flagOverride, opts = {}) {
  const city = cityOverride || getActiveCity();
  const lvl = city ? city.lvl : (S ? S.lvl : 3);
  const flagProf = flagOverride || (S ? S.p : { flagId: "osmanli", color: "#8c1d2c" });
  const nextKey = S ? S.cur : "demo";
  const isSceneSwitch = !!opts.forceSceneSwitch || loadedSceneKey !== nextKey || loadedSceneIsTarget;
  if (isSceneSwitch) {
    deactivateCastleVisuals(activeWatchedCastleKey);
    gateDoorList = [];
  }
  activateWatchedCastle(nextKey, mode === "menu" ? "menu" : "castle");

  FX.clearGroupDisposing(keepHolder);
  currentKeep = CASTLE.buildMainKeep(lvl, flagProf);
  keepHolder.add(currentKeep);
  flag = currentKeep.userData.flagMesh;

  const walls = (city && city.walls) || CASTLE.createDefaultWalls(1, 0, 1);
  rebuildWallsOnly(city, walls, false);

  TERRAIN.rebuildCourtyard(city);
  const gateInfo = CASTLE.findMainGateInfo(walls);
  TERRAIN.buildCurvedRoad(gateInfo);
  NATURE.rebuild(city, scene);
  rebuildNavForCity(city);
  if (typeof WILDLIFE !== "undefined") WILDLIFE.rebuild(city, scene);
  loadedSceneKey = nextKey;
  loadedSceneIsTarget = false;
  _shadowDirty = true;
  if (isSceneSwitch) {
    try { ren.compile(scene, cam); } catch {}
  }
}

// Hedef şehrin gerçek 3B kale düzenini canlı kuşatma sahnesine yükle (mavi alan yok!)
function renderTargetCastleScene(targetCity, simWalls, defFlagProfile) {
  deactivateCastleVisuals(activeWatchedCastleKey);
  const targetKey = (typeof SIEGE !== "undefined" && SIEGE.getWatchedExp && SIEGE.getWatchedExp()?.to) || targetCity.key || "target_siege";
  activateWatchedCastle(targetKey, "siege");
  gateDoorList = [];
  FX.clearGroupDisposing(keepHolder);
  currentKeep = CASTLE.buildMainKeep(targetCity.lvl || 1, defFlagProfile);
  keepHolder.add(currentKeep);
  flag = currentKeep.userData.flagMesh;

  rebuildWallsOnly(targetCity, simWalls, true);
  TERRAIN.rebuildCourtyard(targetCity);
  const gateInfo = CASTLE.findMainGateInfo(simWalls);
  TERRAIN.buildCurvedRoad(gateInfo);
  NATURE.rebuild(targetCity, scene);
  rebuildNavForCity(targetCity);
  if (typeof WILDLIFE !== "undefined") {
    WILDLIFE.rebuild(targetCity, scene);
    WILDLIFE.setRoadClearanceActive(true);
  }

  // Hedef kalenin kışla ve binaları
  FX.clearGroupDisposing(bgrp);
  (targetCity.b || []).forEach((b) => {
    const m = mk(b.t, b.t === "kisla" ? targetCity.kl || 1 : 1);
    m.position.set(b.x, TERRAIN.heightAt(b.x, b.z), b.z);
    bgrp.add(m);
  });
  FX.clearGroupDisposing(npcs);
  doorTarget = 0;
  doorOpen = 0;
  loadedSceneIsTarget = true;
  _shadowDirty = true;
  try { ren.compile(scene, cam); } catch {}
}
window.renderTargetCastleScene = renderTargetCastleScene;

function rebuildSiegeCastleWalls(exp) {
  if (!exp || !exp.sim) return;
  const targetCity = S.cs[exp.to];
  rebuildWallsOnly(targetCity, exp.sim.walls, true);
}
window.rebuildSiegeCastleWalls = rebuildSiegeCastleWalls;

function placeAll() {
  FX.clearGroupDisposing(bgrp);
  if (!S) return;
  const city = getActiveCity();
  const list = (city && city.b) || S.b || [];
  list.forEach((b) => {
    const m = mk(b.t, b.t === "kisla" ? (city ? city.kl : S.kl) || 1 : 1);
    m.position.set(b.x, TERRAIN.heightAt(b.x, b.z), b.z);
    b.m = m;
    if (b.left > 0) m.scale.y = 0.1;
    bgrp.add(m);
  });
}

// ---- Duvar yerleştirme çakışma kontrolü (ağaç, bina, başka duvar, kapalı arazi engellenir!)
function canPlacePieceAt(city, kind, gx, gz, rot, excludeWallId = null) {
  if (!city) return { ok: false, reason: "Şehir bulunamadı." };
  const cells = CASTLE.pieceOccupiedCells({ kind, gx, gz, rot });
  const occMap = CASTLE.buildOccupancyMap(city.walls, excludeWallId);

  for (const [cx, cz] of cells) {
    const wx = cx * CASTLE.WALL_STEP;
    const wz = cz * CASTLE.WALL_STEP;
    if (!TERRAIN.isInsideTerritory(city, wx, wz)) {
      return { ok: false, reason: "Bu alan kale sınırlarının dışında." };
    }
    if (Math.abs(wx) < 5.6 && Math.abs(wz) < 5.2) {
      return { ok: false, reason: "Ana Başkent Binası ile çakışıyor." };
    }
    for (const b of city.b || []) {
      if (Math.abs(wx - b.x) < 3.4 && Math.abs(wz - b.z) < 3.0) {
        return { ok: false, reason: "Kale içi bina ile çakışıyor." };
      }
    }
    if (occMap.has(`${cx},${cz}`)) {
      return { ok: false, reason: "Başka bir duvar veya kule ile çakışıyor." };
    }
    if (NATURE.hasTreeAt(wx, wz, 1.55)) {
      return { ok: false, reason: "Ağaç ile çakışıyor! Önce ağacı kaldır." };
    }
  }
  return { ok: true };
}
window.canPlacePieceAt = canPlacePieceAt;

// ---- Yarı saydam duvar önizlemesi
function clearGhost() {
  FX.clearGroupDisposing(ghostGroup);
}

function updateGhostPreview(cellsList) {
  FX.clearGroupDisposing(ghostGroup);
  if (!editMode || !cellsList || !cellsList.length) return;
  const city = getActiveCity();
  if (!city) return;

  const excludeId = editMode.kind === "moveWall" ? editMode.wallId : null;
  const wallKind = editMode.wallKind || "wall";
  const rot = editMode.rot || 0;

  for (const { gx, gz } of cellsList) {
    const check = canPlacePieceAt(city, wallKind, gx, gz, rot, excludeId);
    const col = check.ok ? 0x5ad47a : 0xe04f4f;
    const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.48 });
    mat.userData = { disposable: true };
    const h = CASTLE.wallHeightForLevel(editMode.level || 1);
    let geo;
    if (wallKind === "gate") {
      geo = rot % 2 === 0 ? FX.getBoxGeo(5.8, h + 1.2, 1.7) : FX.getBoxGeo(1.7, h + 1.2, 5.8);
    } else if (wallKind === "tower") {
      geo = FX.getCylGeo(1.3, 1.4, h + 1.4, 12);
    } else {
      geo = rot % 2 === 1 ? FX.getBoxGeo(1.25, h, 2.0) : FX.getBoxGeo(2.0, h, 1.25);
    }
    const mesh = new THREE.Mesh(geo, mat);
    const wx = gx * CASTLE.WALL_STEP, wz = gz * CASTLE.WALL_STEP;
    mesh.position.set(wx, TERRAIN.heightAt(wx, wz) + h / 2, wz);
    ghostGroup.add(mesh);

    // Dış yön oku (döndürme yönü net görülsün!)
    const dir = CASTLE.gateDirection(rot);
    const aMat = new THREE.MeshBasicMaterial({ color: 0xffe082 });
    aMat.userData = { disposable: true };
    const arrow = new THREE.Mesh(FX.getConeGeo(0.32, 0.7, 4), aMat);
    arrow.position.set(wx + dir.dirX * 1.4, h + 0.6, wz + dir.dirZ * 1.4);
    arrow.rotation.x = dir.dirZ !== 0 ? (dir.dirZ > 0 ? Math.PI / 2 : -Math.PI / 2) : 0;
    arrow.rotation.z = dir.dirX !== 0 ? (dir.dirX > 0 ? -Math.PI / 2 : Math.PI / 2) : 0;
    ghostGroup.add(arrow);
  }
}

function buildLineCells(g0, g1, maxCount = 30) {
  const dx = g1.gx - g0.gx;
  const dz = g1.gz - g0.gz;
  const cells = [];
  if (Math.abs(dx) >= Math.abs(dz)) {
    const step = dx >= 0 ? 1 : -1;
    const n = Math.min(maxCount - 1, Math.abs(dx));
    for (let i = 0; i <= n; i++) cells.push({ gx: g0.gx + i * step, gz: g0.gz, autoRot: 0 });
  } else {
    const step = dz >= 0 ? 1 : -1;
    const n = Math.min(maxCount - 1, Math.abs(dz));
    for (let i = 0; i <= n; i++) cells.push({ gx: g0.gx, gz: g0.gz + i * step, autoRot: 1 });
  }
  return cells;
}

// ---- Kamera ve Girdi Kontrolleri (Bölüm 27: Ana kale binası gerçek odak, yakınlaştırma ve dönüş merkezi!)
const keepDefCenter = typeof CASTLE !== "undefined" && CASTLE.getKeepCenter ? CASTLE.getKeepCenter(1) : { x: 0, z: -0.35, y: 1.55 };
const cs = { yaw: 0.52, pit: 0.78, d: 46, x: keepDefCenter.x, z: keepDefCenter.z, y: keepDefCenter.y, targetYaw: 0.52, targetPit: 0.78 };
function resetCameraToKeepCenter(cityOverride, instant = true) {
  const c = cityOverride || (typeof getActiveCity === "function" ? getActiveCity() : null);
  const kc = typeof CASTLE !== "undefined" && CASTLE.getKeepCenter ? CASTLE.getKeepCenter(c) : { x: 0, z: -0.35, y: 1.55 };
  cs.x = kc.x;
  cs.z = kc.z;
  cs.y = kc.y;
  if (instant) {
    stopCameraSmoothing();
    cs.d = 46;
    cs.pit = 0.78;
    cs.targetPit = 0.78;
    cs.targetYaw = cs.yaw;
  }
}
window.resetCameraToKeepCenter = resetCameraToKeepCenter;
const keys = {};
const cv = $("#c");
const ray = new THREE.Raycaster();
let draggingCam = false;
let _camSmoothActive = false;
let _camTouchRotation = false;
let _camZoomTarget = null;
let _camLastYaw = cs.yaw, _camLastPit = cs.pit, _camLastDist = cs.d;
let _camSmoothMode = mode;
let _camSmoothScene = loadedSceneKey;

// Keep direct camera changes (castle switches, scripted siege cameras) authoritative.
function stopCameraSmoothing() {
  _camSmoothActive = false;
  _camZoomTarget = null;
  cs.targetYaw = cs.yaw;
  cs.targetPit = cs.pit;
  _camLastYaw = cs.yaw; _camLastPit = cs.pit; _camLastDist = cs.d;
  _camSmoothMode = mode; _camSmoothScene = loadedSceneKey;
}
function syncCameraSmoothingContext() {
  if (_camSmoothMode !== mode || _camSmoothScene !== loadedSceneKey) {
    stopCameraSmoothing();
    return;
  }
  if (_camSmoothActive && (cs.yaw !== _camLastYaw || cs.pit !== _camLastPit)) {
    _camSmoothActive = false;
    cs.targetYaw = cs.yaw; cs.targetPit = cs.pit;
  }
  if (_camZoomTarget !== null && cs.d !== _camLastDist) _camZoomTarget = null;
}
function stepCameraSmoothing(dt) {
  syncCameraSmoothingContext();
  if (_camSmoothActive) {
    // VanillaCam 2.0: stronger touch rotation smoothing; mouse and zoom unchanged.
    const rate = _camTouchRotation ? (draggingCam ? 11 : 9) : 32;
    const blend = 1 - Math.exp(-rate * (_camTouchRotation ? dt : Math.min(0.05, dt)));
    const dy = cs.targetYaw - cs.yaw, dp = cs.targetPit - cs.pit;
    cs.yaw += dy * blend; cs.pit += dp * blend;
    if (Math.abs(cs.targetYaw - cs.yaw) < 0.0005 && Math.abs(cs.targetPit - cs.pit) < 0.0005) {
      cs.yaw = cs.targetYaw; cs.pit = cs.targetPit;
      _camSmoothActive = false;
    }
    _camLastYaw = cs.yaw; _camLastPit = cs.pit;
  }
  if (_camZoomTarget !== null) {
    const blend = 1 - Math.exp(-18 * dt);
    cs.d += (_camZoomTarget - cs.d) * blend;
    if (Math.abs(_camZoomTarget - cs.d) < 0.005) {
      cs.d = _camZoomTarget; _camZoomTarget = null;
    }
    _camLastDist = cs.d;
  }
}
let downPt = null;
let lastCamPt = null;
let dragButton = 0;

addEventListener("keydown", (e) => {
  keys[e.code] = 1;
  if (document.activeElement && (document.activeElement.tagName === "INPUT" || document.activeElement.tagName === "SELECT")) return;
  if (mode === "castle") {
    if (e.code === "KeyR") {
      // Yalnızca yeni / envanter parçası ilk yerleştirilmeden önce döndürülebilir; yerleşik duvarlar sabittir!
      if (editMode && (editMode.kind === "placeNew" || editMode.kind === "placeInv")) {
        editMode.rot = ((editMode.rot || 0) + 1) % 4;
        toast("Duvar yönü döndürüldü.");
        if (typeof renderEditBar === "function") renderEditBar();
        if (dragWallCells.length) updateGhostPreview(dragWallCells);
      }
    } else if (e.code === "Escape") {
      if (editMode && typeof cancelEditMode === "function") cancelEditMode();
      else if (selectedWallId || selectedTreeId) {
        selectedWallId = null;
        selectedTreeId = null;
        NATURE.highlightTree(null);
        updateWallSelectionVisual(getActiveCity());
        if (typeof renderContextBar === "function") renderContextBar();
      }
    }
  }
});
addEventListener("keyup", (e) => (keys[e.code] = 0));

cv.addEventListener("contextmenu", (e) => e.preventDefault());
cv.addEventListener(
  "wheel",
  (e) => {
    if (mode === "map" || mode === "menu") return;
    _camZoomTarget = null;
    cs.d = Math.max(13, Math.min(115, cs.d * (1 + Math.sign(e.deltaY) * 0.1)));
  },
  { passive: true }
);

function raycastGround(e) {
  const rect = cv.getBoundingClientRect();
  ray.setFromCamera({ x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, y: -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1 }, cam);
  const h = ray.intersectObject(ground)[0];
  return h ? h.point : null;
}

function snapGrid(pt) {
  return {
    gx: Math.round(pt.x / CASTLE.WALL_STEP),
    gz: Math.round(pt.z / CASTLE.WALL_STEP)
  };
}

cv.addEventListener("pointerdown", (e) => {
  if (mode === "menu" || mode === "map") return;
  stopCameraSmoothing();
  downPt = { x: e.clientX, y: e.clientY };
  lastCamPt = { x: e.clientX, y: e.clientY };
  cs.targetYaw = cs.yaw;
  cs.targetPit = cs.pit;
  dragButton = e.button;
  draggingCam = false;

  // Duvar sürükleyerek hat çizme (sol tık + duvar yerleştirme modu!)
  if (
    mode === "castle" &&
    e.button === 0 &&
    editMode &&
    (editMode.kind === "placeNew" || editMode.kind === "placeInv") &&
    editMode.wallKind === "wall"
  ) {
    const pt = raycastGround(e);
    if (pt) {
      dragWallStart = snapGrid(pt);
      dragWallCells = [dragWallStart];
      updateGhostPreview(dragWallCells);
    }
  }
});

cv.addEventListener("pointermove", (e) => {
  if (mode === "menu" || mode === "map") return;

  // Sürükleyerek sur hattı uzatma
  if (dragWallStart && (e.buttons & 1) && editMode) {
    const pt = raycastGround(e);
    if (pt) {
      const curG = snapGrid(pt);
      const maxLen = editMode.kind === "placeInv" ? Math.max(1, editMode.availCount || 1) : 24;
      dragWallCells = buildLineCells(dragWallStart, curG, maxLen);
      if (dragWallCells.length > 1) {
        const dx = Math.abs(curG.gx - dragWallStart.gx);
        const dz = Math.abs(curG.gz - dragWallStart.gz);
        // Sürükleme yönüne hizala (kullanıcı R ile tersine çevirebilir)
        if (dx > dz && editMode.rot % 2 === 1) editMode.rot = 0;
        else if (dz > dx && editMode.rot % 2 === 0) editMode.rot = 1;
      }
      updateGhostPreview(dragWallCells);
    }
    return;
  }

  // Kamera döndürme (fare + dokunmatik: clientX/clientY farkı + rAF bazlı akıcı sönümleme, 1000Hz fare sıçraması yok!)
  const camButtons = (e.buttons & 1) || (e.buttons & 2) || e.pointerType === "touch";
  if (downPt && camButtons) {
    const dxTotal = e.clientX - downPt.x;
    const dyTotal = e.clientY - downPt.y;
    if (dxTotal * dxTotal + dyTotal * dyTotal > 25) draggingCam = true;
    if (draggingCam && lastCamPt) {
      if (mode === "depart") window.__departCamUserDragged = true;
      const dmx = e.clientX - lastCamPt.x;
      const dmy = e.clientY - lastCamPt.y;
      syncCameraSmoothingContext();
      _camTouchRotation = e.pointerType === "touch";
      _camLastYaw = cs.yaw; _camLastPit = cs.pit;
      const sensitivity = e.pointerType === "touch" ? 0.0052 : 0.0055;
      cs.targetYaw = (_camSmoothActive ? cs.targetYaw : cs.yaw) - dmx * sensitivity;
      cs.targetPit = Math.max(0.24, Math.min(1.36, (_camSmoothActive ? cs.targetPit : cs.pit) + dmy * sensitivity));
      _camSmoothActive = true;
    }
    if (lastCamPt) { lastCamPt.x = e.clientX; lastCamPt.y = e.clientY; }
  }

  // Yerleştirme önizlemesi (yalnızca yeni/envanter parçaları — yerleşik duvar taşınamaz!)
  if (mode === "castle" && editMode && (editMode.kind === "placeNew" || editMode.kind === "placeInv")) {
    const pt = raycastGround(e);
    if (pt) {
      const g = snapGrid(pt);
      dragWallCells = [g];
      updateGhostPreview(dragWallCells);
    }
  }
});

cv.addEventListener("pointerup", (e) => {
  if (mode === "menu" || mode === "map") { downPt = null; return; }

  if (dragWallStart && editMode) {
    const cells = dragWallCells.length ? [...dragWallCells] : [dragWallStart];
    dragWallStart = null;
    dragWallCells = [];
    if (typeof commitWallPlacementCells === "function") {
      commitWallPlacementCells(cells);
    }
    downPt = null;
    return;
  }

  if (downPt && !draggingCam && e.button === 0 && mode === "castle") {
    handleCastleClick(e);
  }
  downPt = null;
  lastCamPt = null;
  draggingCam = false;
});

// Pinch başlangıcında mevcut tek parmak sürüklemesini/yerleştirmeyi güvenle iptal et.
function cancelCanvasDrag() {
  downPt = null;
  lastCamPt = null;
  draggingCam = false;
  stopCameraSmoothing();
  if (dragWallStart) {
    dragWallStart = null;
    dragWallCells = [];
    clearGhost();
  }
}
cv.addEventListener("f1453-pinchstart", cancelCanvasDrag);
cv.addEventListener("pointercancel", cancelCanvasDrag);
cv.addEventListener("f1453-pinchzoom", (e) => {
  if (mode === "map" || mode === "menu") return;
  const factor = e.detail.factor;
  if (!Number.isFinite(factor) || factor <= 0) return;
  syncCameraSmoothingContext();
  // Accumulate the same pinch ratios on the target, not the lagging camera.
  const base = _camZoomTarget === null ? cs.d : _camZoomTarget;
  _camZoomTarget = Math.max(13, Math.min(115, base / factor));
  _camLastDist = cs.d;
  if (mode === "depart") window.__departCamUserDragged = true;
});

// Hızlı AABB ışın kesişimiyle birleştirilmiş surlardan parça seçimi (mesh taraması yok!)
const _tmpBox = new THREE.Box3();
const _tmpHit = new THREE.Vector3();
function pickWallByRay(raycaster, city) {
  if (!city || !city.walls) return null;
  let best = null, bestDist = 1e9;
  for (let i = 0; i < city.walls.length; i++) {
    const w = city.walls[i];
    const rot = ((w.rot || 0) % 4 + 4) % 4;
    const wx = w.gx * CASTLE.WALL_STEP, wz = w.gz * CASTLE.WALL_STEP;
    const wy = TERRAIN.heightAt(wx, wz);
    const h = CASTLE.wallHeightForLevel(w.level || 1) + (w.kind === "tower" ? 2.0 : w.kind === "gate" ? 1.8 : 0.7);
    const hx = w.kind === "gate" ? (rot % 2 === 0 ? 3.1 : 1.05) : (w.kind === "tower" ? 1.45 : 1.08);
    const hz = w.kind === "gate" ? (rot % 2 === 0 ? 1.05 : 3.1) : (w.kind === "tower" ? 1.45 : 1.08);
    _tmpBox.min.set(wx - hx, wy, wz - hz);
    _tmpBox.max.set(wx + hx, wy + h, wz + hz);
    const pt = raycaster.ray.intersectBox(_tmpBox, _tmpHit);
    if (pt) {
      const d = raycaster.ray.origin.distanceTo(pt);
      if (d < bestDist) { bestDist = d; best = w; }
    }
  }
  return best;
}

function handleCastleClick(e) {
  const city = getActiveCity();
  if (!city) return;
  const rect = cv.getBoundingClientRect();
  ray.setFromCamera({ x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, y: -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1 }, cam);

  // Eski genişletme modu artık kullanılamaz.
  if (editMode && editMode.kind === "expand") {
    if (typeof cancelEditMode === "function") cancelEditMode();
    return;
  }

  // 2. Yeni / envanter duvarı ilk yerleştirme onayı (yerleşik duvar taşınamaz!)
  if (editMode && (editMode.kind === "placeNew" || editMode.kind === "placeInv")) {
    const pt = raycastGround(e);
    if (pt && typeof commitWallPlacementCells === "function") {
      commitWallPlacementCells([snapGrid(pt)]);
    }
    return;
  }

  // 3. Sur savunma asker/ekipmanını başka sura taşıma modu
  if (editMode && editMode.kind === "moveDefense") {
    const picked = pickWallByRay(ray, city);
    if (picked && typeof completeMoveDefense === "function") {
      completeMoveDefense(picked.id);
      return;
    }
    toast("Taşımak için hedef bir sur veya kuleye tıkla.");
    return;
  }

  // 4A. Bölüm 28: Doğrudan 3B yuvarlak köşe burcuna tıklayarak savunma atama menüsü (YALNIZCA 4 köşe burcu!)
  if (typeof hideBastionMenu === "function") hideBastionMenu();
  highlightBastion(null);
  const pickedBastion = CASTLE.pickBastionByRay(ray, city);
  if (pickedBastion) {
    selectedTreeId = null;
    selectedWallId = null;
    NATURE.highlightTree(null);
    updateWallSelectionVisual(city);
    if (typeof renderContextBar === "function") renderContextBar();
    highlightBastion(pickedBastion);
    if (typeof openBastionQuickMenu === "function") openBastionQuickMenu(pickedBastion, e.clientX, e.clientY);
    return;
  }

  // 4B. Normal modda düz duvar/kapı tıklaması (yalnızca yükseltme/ekipman çubuğu — burç menüsü açmaz!)
  const pickedWall = pickWallByRay(ray, city);
  if (pickedWall) {
    selectedTreeId = null;
    NATURE.highlightTree(null);
    selectedWallId = pickedWall.id;
    updateWallSelectionVisual(city);
    if (typeof renderContextBar === "function") renderContextBar();
    return;
  }

  // 5. Normal modda tekil ağaç tıklaması (InstancedMesh üzerinde hızlı matematiksel ışın testi)
  const pickedTree = NATURE.pickTree(ray);
  if (pickedTree) {
    selectedWallId = null;
    updateWallSelectionVisual(city);
    selectedTreeId = pickedTree.id;
    NATURE.highlightTree(pickedTree.id);
    if (typeof renderContextBar === "function") renderContextBar();
    return;
  }

  // 6. Boş araziye tıklandı -> seçimi temizle
  if (selectedWallId || selectedTreeId) {
    selectedWallId = null;
    selectedTreeId = null;
    NATURE.highlightTree(null);
    updateWallSelectionVisual(city);
    if (typeof renderContextBar === "function") renderContextBar();
  }
}

// ---- Ana Döngü
let last = performance.now();
let acc = 0;
let tickCount = 0;

let _renderWidth = 0, _renderHeight = 0;
function resize() {
  const rect = cv.getBoundingClientRect();
  const width = Math.round(rect.width), height = Math.round(rect.height);
  if (width < 1 || height < 1) return;
  if (width === _renderWidth && height === _renderHeight) return;
  _renderWidth = width;
  _renderHeight = height;
  ren.setSize(width, height, false);
  cam.aspect = width / height;
  cam.updateProjectionMatrix();
  _shadowDirty = true;
}
// Safari can settle its viewport several times after launch/rotation.
let _resizeFrame = 0, _resizeTimers = [];
function scheduleViewportResize() {
  if (_resizeFrame) cancelAnimationFrame(_resizeFrame);
  _resizeFrame = requestAnimationFrame(() => {
    _resizeFrame = 0;
    resize();
  });
}
function settleViewportResize() {
  scheduleViewportResize();
  _resizeTimers.forEach(clearTimeout);
  _resizeTimers = [100, 300, 700, 1200].map(ms => setTimeout(scheduleViewportResize, ms));
}
addEventListener("resize", settleViewportResize);
addEventListener("orientationchange", settleViewportResize);
addEventListener("pageshow", settleViewportResize);
addEventListener("load", settleViewportResize);
if (window.visualViewport) window.visualViewport.addEventListener("resize", settleViewportResize);
if (typeof ResizeObserver !== "undefined") {
  const canvasSizeObserver = new ResizeObserver(scheduleViewportResize);
  canvasSizeObserver.observe(cv);
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) settleViewportResize();
});
resize();
settleViewportResize();

// Hafif kumaş hareketi: fizik simülasyonu yok, tek mevcut render döngüsü.
function animateCastleFlag(mesh, t) {
  if (!mesh || !mesh.userData.basePos) return;
  const geo = mesh.geometry;
  const p = geo.attributes.position;
  const b = mesh.userData.basePos;
  const arr = p.array;
  const gust = 0.85 + 0.15 * Math.sin(t * 0.95);
  const phase = t * 3.6;
  // Hafif kumaş ağırlığı: rüzgâr kuvvetliyken doğrulur, hafifleyince uç biraz sarkar.
  const gravitySag = 0.15 + (1 - gust) * 0.20;
  for (let i = 0; i < arr.length; i += 3) {
    const x = b[i], y = b[i + 1];
    const u = Math.max(0, Math.min(1, (x + 1.35) / 2.7));
    const v = y / 0.85;
    const strength = u * (0.55 + 0.45 * u);
    const primary = u * 7.8 - phase + v * 0.35;
    const secondary = u * 15.2 - t * 5.1 - v * 1.15;
    // Kenar direğe sabit; serbest uçta kıvrım, hafif sarkma ve çırpınma.
    arr[i] = x - u * u * (0.09 + 0.035 * Math.cos(primary));
    arr[i + 1] = y - gravitySag * u * u + strength * 0.045 * Math.sin(primary - 0.7);
    arr[i + 2] = strength * gust * (0.29 * Math.sin(primary) + 0.065 * Math.sin(secondary));
  }
  p.needsUpdate = true;
  // Mevcut ışıkla kumaşın kıvrımlarını göster; yalnızca 320 üçgen.
  geo.computeVertexNormals();
}

function loop(now) {
  requestAnimationFrame(loop);
  const rawDt = Math.min(0.10, Math.max(0.001, (now - last) / 1000));
  const dt = Math.min(0.05, rawDt);
  last = now;
  const t = now / 1000;

  // Frame-rate independent camera transitions; no additional animation loop.
  stepCameraSmoothing(rawDt);

  const canKeyMove =
    (mode === "castle" || mode === "siege" || mode === "depart") &&
    (!document.activeElement || (document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "SELECT"));

  if (S && mode !== "menu" && !S.gameOver) {
    const sp = 20 * dt * (cs.d / 42);
    const fx = -Math.sin(cs.yaw), fz = -Math.cos(cs.yaw);
    const rx = Math.cos(cs.yaw), rz = -Math.sin(cs.yaw);
    if (canKeyMove && (keys.KeyW || keys.ArrowUp)) { cs.x += fx * sp; cs.z += fz * sp; if (mode === "depart") window.__departCamUserDragged = true; }
    if (canKeyMove && (keys.KeyS || keys.ArrowDown)) { cs.x -= fx * sp; cs.z -= fz * sp; if (mode === "depart") window.__departCamUserDragged = true; }
    if (canKeyMove && (keys.KeyD || keys.ArrowRight)) { cs.x += rx * sp; cs.z += rz * sp; if (mode === "depart") window.__departCamUserDragged = true; }
    if (canKeyMove && (keys.KeyA || keys.ArrowLeft)) { cs.x -= rx * sp; cs.z -= rz * sp; if (mode === "depart") window.__departCamUserDragged = true; }
    cs.x = Math.max(-68, Math.min(68, cs.x));
    cs.z = Math.max(-68, Math.min(68, cs.z));

    let remSim = Math.min(0.08, rawDt) * speed;
    S.day += remSim * 0.5;
    while (remSim > 0) {
      const stepDt = Math.min(0.05, remSim);
      remSim -= stepDt;
      if (typeof tickTrainingQueues === "function") tickTrainingQueues(stepDt);
      if (typeof BOTS !== "undefined") BOTS.tick(stepDt);
      if (typeof SIEGE !== "undefined") SIEGE.tick(stepDt, t);
    }
    const g = rawDt * speed;

    const curCity = getActiveCity();
    if (curCity && curCity.b) {
      curCity.b.forEach((b) => {
        if (b.left > 0) {
          b.left -= g;
          if (b.m) b.m.scale.y = Math.min(1, 0.1 + 0.9 * (1 - b.left / 5));
          if (b.left <= 0) {
            b.left = 0;
            if (b.m) b.m.scale.y = 1;
            rebuildNavForCity(curCity);
          }
        }
      });
    }

    acc += g;
    while (acc >= 1) {
      acc -= 1;
      // Bölüm 20: Eski pasif altın artışı TAMAMEN kaldırıldı! Yeni altın yalnızca 5 dk vergi zamanlayıcısından gelir.
      if (S.res) {
        const curB = (curCity && curCity.b) || [];
        curB.forEach((b) => {
          if (b.left <= 0 && BD[b.t] && BD[b.t].p) {
            for (const k in BD[b.t].p) {
              if (k !== "altin") S.res[k] = (S.res[k] || 0) + BD[b.t].p[k];
            }
          }
        });
      }
      if (typeof updateAttackAlert === "function") updateAttackAlert();
      tickCount++;
      if (tickCount % 25 === 0 && typeof save === "function") save();
    }
  } else {
    cs.yaw += dt * 0.1;
    cs.targetYaw = cs.yaw;
  }

  // Harita modundayken görünmeyen 3B sahnenin çizim/animasyon maliyeti tamamen durdurulur (izlenmeyen kale animasyonları pasif!)
  if (mode === "map") {
    if (activeWatchedCastleKey !== null) {
      for (const [ck, st] of castleSceneStates.entries()) {
        if (st && st.active) castleSceneStates.set(ck, { ...st, active: false, pausedAt: S ? (S.simSec || 0) : 0 });
      }
      activeWatchedCastleKey = null;
    }
    W.draw();
    return;
  }

  const watchedExp = (typeof SIEGE !== "undefined" && SIEGE.getWatchedExp) ? SIEGE.getWatchedExp() : null;
  const expectedActiveKey = mode === "castle" ? (S ? S.cur : "demo")
    : mode === "depart" ? (watchedExp ? watchedExp.from : activeWatchedCastleKey)
    : mode === "siege" ? (watchedExp ? watchedExp.to : activeWatchedCastleKey)
    : mode === "menu" ? loadedSceneKey
    : null;
  // Menü, kayıtlı bir şehri de önizleyebilir; gerçek yüklenen anahtarı kullan.
  // MODELS.tick hem animasyonları hem de bekleyen GLB ekleme kuyruğunu işler.
  const isActiveWatchedScene = expectedActiveKey !== null && activeWatchedCastleKey === expectedActiveKey &&
    ((mode !== "castle" && mode !== "menu") || (loadedSceneKey === expectedActiveKey && !loadedSceneIsTarget));

  // Güneş pozisyonu (tam sayı adımla sabit gündüz gölge kararlılığı)
  const sx = Math.round(cs.x * 0.5) * 2;
  const sz = Math.round(cs.z * 0.5) * 2;
  sun.position.set(sx + 36, 66, sz + 28);
  sun.target.position.set(sx, 0, sz);

  if (isActiveWatchedScene) {
    // Yalnızca aktif kalenin bayrağı: doğal kumaş dalgası, sabit direk kenarı.
    animateCastleFlag(flag, t);

    swayTrees(t);
    smokeTick(dt);
    if (typeof TERRAIN !== "undefined" && TERRAIN.tickStream) TERRAIN.tickStream(dt, t);
    if (typeof MODELS !== "undefined") MODELS.tick(dt);
    if (typeof WILDLIFE !== "undefined") WILDLIFE.tick(dt, t, cam.position);
  }

  // Birleşik çoklu kapı sistemi (yalnızca izlenen aktif kale / kuşatma sahnesi!): O(1) kapı geçidi + FPS'ten bağımsız akıcı animasyon
  if (isActiveWatchedScene && mode === "siege" && typeof SIEGE !== "undefined" && SIEGE.getWatchedSimGateOpen) {
    const siegeWantOpen = SIEGE.getWatchedSimGateOpen() ? 1 : 0;
    for (let i = 0; i < gateDoorList.length; i++) {
      if (!gateDoorList[i].destroyed) {
        gateDoorList[i].closePending = false;
        gateDoorList[i].targetOpen = siegeWantOpen;
      }
    }
  } else if (expeditionGateOverride) {
    let anyReturningAtGate = false;
    if (mode === "castle" && typeof npcs !== "undefined" && npcs && gateDoorList.length) {
      const mg = (typeof TERRAIN !== "undefined" && TERRAIN.getGateInfo) ? TERRAIN.getGateInfo() : gateDoorList[0];
      for (let i = 0; i < npcs.children.length; i++) {
        const nu = npcs.children[i].userData;
        if (nu && nu.role === "return" && nu.yardWalking) {
          const npos = npcs.children[i].position;
          const along = (npos.x - mg.x) * (mg.dirX || 0) + (npos.z - mg.z) * (mg.dirZ || 1);
          if (along > -2.5) { anyReturningAtGate = true; break; }
        }
      }
    }
    const departBusy = mode === "depart" && typeof SIEGE !== "undefined" && SIEGE.hasDepartUnitsInOrBeforeGate && SIEGE.hasDepartUnitsInOrBeforeGate();
    if (!departBusy && !anyReturningAtGate) {
      setExpeditionGateOverride(false);
    }
  }
  let uiGateChanged = false;
  let gatePassabilityChanged = false;
  const gateBlend = 1 - Math.exp(-5.4 * dt);
  if (isActiveWatchedScene) for (let i = 0; i < gateDoorList.length; i++) {
    const g = gateDoorList[i];
    if (g.destroyed || !g.left || !g.right) continue;
    if (!g.closePending && Math.abs(g.targetOpen - g.openAmt) < 0.0005 && g._lastRenderedAmt === g.openAmt) {
      continue;
    }
    const wasPass = isGatePassable(g);
    if (g.closePending && !expeditionGateOverride) {
      if (!isEntityInGatePassage(g)) {
        g.closePending = false;
        g.targetOpen = 0;
        uiGateChanged = true;
      } else {
        g.targetOpen = 1;
      }
    }
    const diff = g.targetOpen - g.openAmt;
    if (Math.abs(diff) <= 0.001) {
      g.openAmt = g.targetOpen;
    } else {
      g.openAmt += diff * gateBlend;
    }
    const nowPass = isGatePassable(g);
    if (nowPass !== wasPass) {
      if (typeof NAV === "undefined" || !NAV.setGateOpen || !NAV.setGateOpen(g.wallId, nowPass)) {
        gatePassabilityChanged = true;
      }
    }
    if (g._lastRenderedAmt !== g.openAmt) {
      g._lastRenderedAmt = g.openAmt;
      const ang = g.openAmt * 1.42;
      g.left.rotation.y = -ang;
      g.right.rotation.y = ang;
      _shadowDirty = true;
    }
  }
  if (gatePassabilityChanged) rebuildNavForCity(getActiveCity());
  if (gateDoorList.length) {
    doorOpen = gateDoorList[0].openAmt;
    doorTarget = gateDoorList[0].targetOpen;
  }
  if (uiGateChanged && typeof syncGateButtonUi === "function") syncGateButtonUi();

  // Bölüm 4, 5.1, 5.3 & 18.6: Birleşik NAV çarpışmasız hareket — yalnızca izlenen aktif kalede çalıştırılır!
  if (isActiveWatchedScene && (mode === "castle" || mode === "depart" || mode === "menu")) {
    const curNavVer = typeof NAV !== "undefined" ? NAV.getVersion() : 0;
    const stepAlongNavPath = (n, u, spd, moveClip, navOpts = null) => {
      if (!u.path || u.pathIdx >= u.path.length) {
        u._pathBlocked = false;
        return true;
      }
      const wp = u.path[u.pathIdx];
      const dx = wp.x - n.position.x, dz = wp.z - n.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.42) {
        u.pathIdx++;
        u._pathBlocked = false;
        return u.pathIdx >= u.path.length;
      }
      const step = Math.min(d, spd * dt);
      const vx = dx / d, vz = dz / d;
      let nx = n.position.x + vx * step;
      let nz = n.position.z + vz * step;
      let moveX = dx, moveZ = dz;
      if (typeof NAV !== "undefined" && !NAV.isWalkable(nx, nz, 0.28, navOpts)) {
        // Kenar çarpmasında yolu hemen iptal etmek yerine teğet/alternatif açılardan akıcı kayma dene
        const slideDirs = [
          [vx * 0.82 - vz * 0.57, vz * 0.82 + vx * 0.57],
          [vx * 0.82 + vz * 0.57, vz * 0.82 - vx * 0.57],
          [vx * 0.34 - vz * 0.94, vz * 0.34 + vx * 0.94],
          [vx * 0.34 + vz * 0.94, vz * 0.34 - vx * 0.94],
          [-vz, vx],
          [vz, -vx]
        ];
        let slid = false;
        for (let si = 0; si < slideDirs.length; si++) {
          const sx = n.position.x + slideDirs[si][0] * step;
          const sz = n.position.z + slideDirs[si][1] * step;
          if (NAV.isWalkable(sx, sz, 0.28, navOpts)) {
            nx = sx; nz = sz;
            moveX = slideDirs[si][0]; moveZ = slideDirs[si][1];
            slid = true;
            break;
          }
        }
        if (!slid) {
          let pushed = NAV.pushOutOfObstacles(n.position.x, n.position.z, 0.36);
          if (navOpts && navOpts.avoidWaitingBays && NAV.isPointInWaitingBay(pushed.x, pushed.z, 0.28)) {
            pushed = NAV.pushOutOfWaitingBays(pushed.x, pushed.z, 0.38);
          }
          n.position.set(pushed.x, TERRAIN.heightAt(pushed.x, pushed.z), pushed.z);
          u.path = null;
          u._pathBlocked = true;
          return true;
        }
      }
      u._pathBlocked = false;
      n.position.x = nx;
      n.position.z = nz;
      n.rotation.y = Math.atan2(moveX, moveZ);
      if (typeof MODELS !== "undefined") MODELS.setClip(n, moveClip);
      animUnit(u, Math.sin(t * 6.5 + (u.ph || 0)) * 0.62, n, TERRAIN.heightAt(nx, nz));
      return false;
    };

    const curCity = getActiveCity();
    npcs.children.forEach((n) => {
      const u = n.userData;
      if (!u || u.stand) return;
      if (u.doorQueueDelay && u.doorQueueDelay > 0) {
        u.doorQueueDelay -= dt;
        if (u.doorQueueDelay <= 0) {
          u.doorQueueDelay = 0;
          n.visible = true;
          if (u.yardGoal && typeof NAV !== "undefined") {
            u.path = NAV.findPath(n.position.x, n.position.z, u.yardGoal.x, u.yardGoal.z, { stayInside: u.role === "yard", maxNodes: 3200 }) || [{ x: u.yardGoal.x, z: u.yardGoal.z }];
            u.pathIdx = 0;
          }
        } else {
          return;
        }
      }
      if (u._rerouteCd > 0) u._rerouteCd = Math.max(0, u._rerouteCd - dt);
      const by = TERRAIN.heightAt(n.position.x, n.position.z);

      if (u.role === "bastion") {
        const info = u.bastionInfo;
        if (!info) return;
        const moveClip = u.type === "topcu" ? "March" : "Walk";
        if (u.bastionPhase === "walkToStair") {
          const arrived = stepAlongNavPath(n, u, (u.sp || 1.9) * 1.15, moveClip);
          if (arrived && u._pathBlocked && (u._reroutes || 0) < 10 && typeof NAV !== "undefined") {
            if (u._rerouteCd <= 0) {
              u._reroutes = (u._reroutes || 0) + 1;
              u._rerouteCd = 0.25;
              u.path = NAV.findPath(n.position.x, n.position.z, info.stairFoot.x, info.stairFoot.z, { stayInside: true }) || [{ x: info.stairFoot.x, z: info.stairFoot.z }];
              u.pathIdx = 0;
            }
          } else if (arrived) {
            u.bastionPhase = "climbStair";
            u.climbT = 0;
          }
        } else if (u.bastionPhase === "climbStair") {
          u.climbT = Math.min(1, (u.climbT || 0) + dt * 0.65);
          const f = u.climbT;
          const x = info.stairFoot.x + (info.x - info.stairFoot.x) * f;
          const z = info.stairFoot.z + (info.z - info.stairFoot.z) * f;
          const y = info.stairFoot.y + (info.topY - info.stairFoot.y) * f;
          n.position.set(x, y, z);
          n.rotation.y = Math.atan2(info.x - info.stairFoot.x, info.z - info.stairFoot.z);
          if (typeof MODELS !== "undefined") MODELS.setClip(n, moveClip);
          if (u.climbT >= 1) {
            u.bastionPhase = "stationed";
            n.position.set(info.x, info.topY, info.z);
            n.rotation.y = info.outYaw;
            const slot = curCity && (curCity.bastions || []).find((b) => b.slotId === u.slotId);
            if (slot) slot.state = "stationed";
            if (typeof MODELS !== "undefined") MODELS.setClip(n, u.type === "topcu" ? "Prepare" : "Idle");
          }
        } else {
          n.position.set(info.x, info.topY, info.z);
          n.rotation.y = info.outYaw;
          if (typeof MODELS !== "undefined") MODELS.setClip(n, u.type === "topcu" ? "Prepare" : "Idle");
        }
        return;
      }

      if (u.role === "yard" || u.role === "return") {
        const slot = u.yardGoal;
        if (!slot) return;
        const moveClip = u.type === "topcu" ? "March" : (u.type === "atli" || u.type === "agir" ? "Trot" : "Walk");
        if (u.yardWalking) {
          if (u.navVer !== curNavVer && typeof NAV !== "undefined" && u.role === "yard") {
            u.navVer = curNavVer;
            u.path = NAV.findPath(n.position.x, n.position.z, slot.x, slot.z, { stayInside: true, maxNodes: 3200 }) || [{ x: slot.x, z: slot.z }];
            u.pathIdx = 0;
          }
          const done = stepAlongNavPath(n, u, u.sp || 1.9, moveClip);
          const distToSlot = Math.hypot(slot.x - n.position.x, slot.z - n.position.z);
          // Takılma algılama: aynı noktada 1.2 sn ilerleme olmazsa güvenli alternatif güzergâh seç
          if (u._lastProgD == null || distToSlot < u._lastProgD - 0.15) {
            u._lastProgD = distToSlot;
            u._stuckT = 0;
          } else {
            u._stuckT = (u._stuckT || 0) + dt;
          }
          const needReroute = (done && (u._pathBlocked || distToSlot > 0.95)) || (u._stuckT > 1.2 && distToSlot > 1.0);
          if (needReroute && (u._reroutes || 0) < 12 && typeof NAV !== "undefined") {
            if (u._rerouteCd <= 0) {
              u._reroutes = (u._reroutes || 0) + 1;
              u._rerouteCd = 0.2;
              u._stuckT = 0;
              const pushed = NAV.pushOutOfObstacles(n.position.x, n.position.z, 0.42);
              n.position.set(pushed.x, TERRAIN.heightAt(pushed.x, pushed.z), pushed.z);
              const fp = NAV.findPath(n.position.x, n.position.z, slot.x, slot.z, { stayInside: u.role === "yard", maxNodes: 3400 });
              u.path = fp || [{ x: slot.x, z: slot.z }];
              u.pathIdx = 0;
            }
          } else if (done || distToSlot <= (u.hideOnArrive ? 1.35 : 0.78)) {
            u.yardWalking = false;
            if (u.hideOnArrive) {
              if (typeof MODELS !== "undefined") MODELS.releaseHolder(n);
              n.visible = false;
              n.userData._removeAfter = true;
              if (curCity && typeof TERRAIN !== "undefined" && TERRAIN.updateArmyYardSigns) {
                TERRAIN.updateArmyYardSigns(curCity);
              }
            } else {
              u.role = "yard";
              n.position.set(slot.x, TERRAIN.heightAt(slot.x, slot.z), slot.z);
              n.rotation.y = slot.yaw;
              if (typeof MODELS !== "undefined") MODELS.setClip(n, "Idle");
              if (curCity && typeof TERRAIN !== "undefined" && TERRAIN.updateArmyYardSigns) {
                TERRAIN.updateArmyYardSigns(curCity);
              }
            }
          }
        } else {
          n.rotation.y = slot.yaw;
          if (typeof MODELS !== "undefined") MODELS.setClip(n, "Idle");
          animUnit(u, 0, n, by);
        }
        return;
      }

      if (u.isCivilian) {
        if (u.state === "idle") {
          u.idleTimer -= dt;
          if (u.idleTimer <= 0) {
            u.state = "walk";
            const goal = typeof NAV !== "undefined" ? NAV.pickRandomInteriorPoint(n.position.x, n.position.z, 4.5) : { x: (rd() - 0.5) * 18, z: (rd() - 0.5) * 18 };
            u.path = typeof NAV !== "undefined" ? NAV.findPath(n.position.x, n.position.z, goal.x, goal.z, { stayInside: true }) : [goal];
            u.pathIdx = 0;
            u.navVer = curNavVer;
            if (typeof MODELS !== "undefined") MODELS.setClip(n, "Walk");
          }
          animUnit(u, 0, n, by);
          return;
        }
        if (u.navVer !== curNavVer) { u.path = null; u.navVer = curNavVer; }
        const done = stepAlongNavPath(n, u, u.sp || 1.15, "Walk");
        if (done) {
          u.state = "idle";
          u.idleTimer = 2.2 + rd() * 2.8;
          if (typeof MODELS !== "undefined") {
            const roll = rd();
            if (roll < 0.25) MODELS.setClip(n, "Greet", { oneShot: true });
            else if (roll < 0.50) MODELS.setClip(n, "Talk", { oneShot: true });
            else MODELS.setClip(n, "Idle");
          }
          animUnit(u, 0, n, by);
        }
        return;
      }

      // Yalnızca serbest dolaşan birlikler (role === "roam") bekleme alanlarına KESİNLİKLE girmez!
      const roamOpts = { stayInside: true, avoidWaitingBays: true };
      if (typeof NAV !== "undefined" && NAV.isPointInWaitingBay && NAV.isPointInWaitingBay(n.position.x, n.position.z, 0.2)) {
        const out = NAV.pushOutOfWaitingBays(n.position.x, n.position.z, 0.38);
        n.position.set(out.x, TERRAIN.heightAt(out.x, out.z), out.z);
        u.path = null;
      }
      const moveClip = u.type === "topcu" ? "March" : (u.type === "atli" || u.type === "agir" ? "Trot" : "Walk");
      if ((u.idleTimer || 0) > 0) {
        u.idleTimer -= dt;
        if (typeof MODELS !== "undefined") MODELS.setClip(n, "Idle");
        animUnit(u, 0, n, by);
        return;
      }
      if (!u.path || u.navVer !== curNavVer) {
        const goal = typeof NAV !== "undefined" ? NAV.pickRandomInteriorPoint(n.position.x, n.position.z, 5.5, rd, roamOpts) : { x: 0, z: 8 };
        u.path = typeof NAV !== "undefined" ? (NAV.findPath(n.position.x, n.position.z, goal.x, goal.z, roamOpts) || [{ x: goal.x, z: goal.z }]) : [goal];
        u.pathIdx = 0;
        u.navVer = curNavVer;
      }
      const done = stepAlongNavPath(n, u, u.sp || 1.65, moveClip, roamOpts);
      if (done) {
        u.path = null;
        if (u._pathBlocked) {
          u.idleTimer = 0; // Engel çarpmasında kışla önünde duraklama yapmadan yeni rota seç!
        } else {
          u.idleTimer = 1.4 + rd() * 2.6;
          if (typeof MODELS !== "undefined") MODELS.setClip(n, "Idle");
        }
      }
    });
    for (let ri = npcs.children.length - 1; ri >= 0; ri--) {
      if (npcs.children[ri].userData && npcs.children[ri].userData._removeAfter) {
        npcs.remove(npcs.children[ri]);
      }
    }
  }

  // Bölüm 27: Akıcı kamera geçişi ve gerçek ana kale merkezli yörünge/yakınlaştırma
  const activeCity = getActiveCity();
  const targetLookY = (mode === "castle" || mode === "menu") && typeof CASTLE !== "undefined" && CASTLE.getKeepCenter
    ? CASTLE.getKeepCenter(activeCity).y
    : 1.25;
  if (typeof cs.y !== "number") cs.y = targetLookY;
  cs.y += (targetLookY - cs.y) * Math.min(1, dt * 6);
  const groundY = TERRAIN.heightAt(cs.x, cs.z);
  const lookY = groundY + cs.y;
  const camY = Math.max(groundY + 1.6, lookY + cs.d * Math.sin(cs.pit));
  cam.position.set(
    cs.x + cs.d * Math.sin(cs.yaw) * Math.cos(cs.pit),
    camY,
    cs.z + cs.d * Math.cos(cs.yaw) * Math.cos(cs.pit)
  );
  cam.lookAt(cs.x, lookY, cs.z);

  if (mode === "map") {
    W.draw();
  } else {
    // 2048px gölge kalitesini koruyarak yoğun sahne ve kamera dönüşlerinde dengeli gölge güncellemesi
    _shadowFrame++;
    const denseScene = (ren.info.render.calls > 260) || mode === "siege" || mode === "depart";
    const period = denseScene ? 2 : 3;
    if (_shadowDirty || (_shadowFrame % period) === 0) {
      ren.shadowMap.needsUpdate = true;
      _shadowDirty = false;
    }
    ren.render(scene, cam);
  }
}
