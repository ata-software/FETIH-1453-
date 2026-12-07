// Arayüz, oyun durumu, üst bar, sağ üst asker kutusu, inşaat/birlik/savunma pencereleri, harita, sefer ve kayıt.
let pk = { c: null, s: null, l: [], flagId: "country" };
let curStep = 1;
let rs = [];
let activeBuildTab = "upgrades";
let activeUnitTab = "train";
const trainQty = Object.fromEntries(UTK.map((k) => [k, 1]));
let defenseModalWallId = null;

const fmt = (n) => Math.round(n || 0).toLocaleString("tr-TR");
const L2 = (s) => (s || "").toLocaleLowerCase("tr");
const FL = (countryOrIso, a3Hint) => (typeof CFG !== "undefined" ? CFG.resolveCountryFlagPath(countryOrIso, a3Hint) : "");
const show = (id, on) => {
  const el = $(id);
  if (el) el.classList.toggle("on", !!on);
};
const sum = (o) => Object.values(o || {}).reduce((a, b) => a + (b || 0), 0);
const WALL_NAMES = { wall: "Kale Duvarı", tower: "Köşe Kulesi", gate: "Ana Kapı" };
const WALL_BUILD_COST = { wall: 40, tower: 180, gate: 240 };
const PREVIEW_IMG = {
  keep: "assets/previews/keep_lv1.png",
  kisla: "assets/previews/kisla_lv1.png",
  wall: "assets/previews/wall_lv1.png",
  tower: "assets/previews/tower_lv1.png",
  gate: "assets/previews/gate_lv1.png"
};
const GATE_SVG_CLOSED = `<path d="M4 20V11a8 8 0 0 1 16 0v9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 3.2V20M7 12.5h10M7 16.5h10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`;
const GATE_SVG_OPEN = `<path d="M4 20V11a8 8 0 0 1 16 0v9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 11l3.6 2v7M20 11l-3.6 2v7M9.5 19.8h5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;

function thumbHtml(key, alt, actId, disabled) {
  const src = PREVIEW_IMG[key];
  if (!src) return "";
  return `<button type="button" class="card-thumb ${disabled ? "off" : ""}" data-thumb-for="${actId}" title="${alt}"><img src="${src}" alt="${alt}" loading="lazy" onerror="this.parentElement.classList.add('thumb-miss')"><span class="thumb-lv">Sv. 1</span></button>`;
}

let _lastGateUiKey = "";
function syncGateButtonUi() {
  const btn = $("#bGate");
  if (!btn) return;
  const st = typeof getGateControlState === "function" ? getGateControlState() : { enabled: false, isOpen: false };
  const key = (st.enabled ? "1" : "0") + (st.isOpen ? "1" : "0");
  if (key === _lastGateUiKey) return;
  _lastGateUiKey = key;
  btn.disabled = !st.enabled;
  btn.classList.toggle("active", st.enabled && st.isOpen);
  const label = st.isOpen ? "Kapıları Kapat" : "Kapıları Aç";
  btn.title = label;
  btn.setAttribute("aria-label", label);
  const sr = $("#bGateSr");
  if (sr) sr.textContent = label;
  const svg = $("#bGateSvg");
  if (svg) svg.innerHTML = st.isOpen ? GATE_SVG_OPEN : GATE_SVG_CLOSED;
}
window.syncGateButtonUi = syncGateButtonUi;

const km = (a, b, c, d) => {
  const r = Math.PI / 180;
  const x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(x)));
};

let topNoticeTimer = null;
function showTopNotice(msg) {
  const el = $("#topNotice");
  if (!el) { toast(msg); return; }
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(topNoticeTimer);
  topNoticeTimer = setTimeout(() => { el.hidden = true; }, 3000);
}
window.showTopNotice = showTopNotice;

const info = (t, b) => {
  $("#iT").textContent = t;
  $("#iB").innerHTML = b;
  show("#info", 1);
};
$("#iX").onclick = () => show("#info", 0);

// ---- Şehir ve Yerel Hazine Yardımcıları (Her şehrin bakiyesi kesin olarak ayrıdır!)
function cityNameOf(cityKey) {
  let raw = null;
  if (typeof W !== "undefined" && W.byKey && W.byKey[cityKey]) raw = W.byKey[cityKey].n;
  else if (S && S.p && cityKey === S.cur) raw = S.p.city || "Başkent";
  else return "Kale";
  return typeof I18N !== "undefined" ? I18N.cityName(raw) : raw;
}

function cityObj(cityKey = S && S.cur) {
  if (!S || !S.cs || !cityKey) return null;
  return S.cs[cityKey] || null;
}

function cityGold(cityKey = S && S.cur) {
  const c = cityObj(cityKey);
  if (!c) return 0;
  c.treasury = c.treasury || { altin: 0 };
  return Math.max(0, Math.floor(c.treasury.altin || 0));
}

function missingGold(cost, cityKey = S && S.cur) {
  return Math.max(0, Math.ceil(cost) - cityGold(cityKey));
}

function spendCityGold(cost, cityKey = S && S.cur) {
  const c = cityObj(cityKey);
  if (!c) return false;
  c.treasury = c.treasury || { altin: 0 };
  const bal = Math.floor(c.treasury.altin || 0);
  if (bal < cost) return false;
  c.treasury.altin = bal - cost;
  return true;
}

function refundCityGold(amount, cityKey = S && S.cur) {
  const c = cityObj(cityKey);
  if (!c) return;
  c.treasury = c.treasury || { altin: 0 };
  c.treasury.altin = Math.floor(c.treasury.altin || 0) + Math.floor(amount);
}

function resBalance(resKey, cityKey = S && S.cur) {
  if (resKey === "altin") return cityGold(cityKey);
  const c = cityObj(cityKey);
  if (c && c.treasury && typeof c.treasury[resKey] === "number") {
    return Math.max(0, Math.floor(c.treasury[resKey]));
  }
  return Math.max(0, Math.floor((S && S.res && S.res[resKey]) || 0));
}

function missingCostEntries(costObj, qty = 1, cityKey = S && S.cur) {
  const miss = [];
  for (const k of Object.keys(costObj || {})) {
    if (k === "yiyecek") continue; // Yiyecek şartı eğitimde asla kontrol edilmez!
    const need = Math.ceil((costObj[k] || 0) * qty);
    const have = resBalance(k, cityKey);
    if (have < need) miss.push({ k, need, have, diff: need - have });
  }
  return miss;
}

function spendResourceCost(costObj, qty = 1, cityKey = S && S.cur) {
  if (missingCostEntries(costObj, qty, cityKey).length > 0) return false;
  const c = cityObj(cityKey);
  for (const k of Object.keys(costObj || {})) {
    if (k === "yiyecek") continue;
    const need = Math.ceil((costObj[k] || 0) * qty);
    if (k === "altin") {
      spendCityGold(need, cityKey);
    } else if (c && c.treasury && typeof c.treasury[k] === "number") {
      c.treasury[k] = Math.max(0, Math.floor(c.treasury[k]) - need);
    } else if (S && S.res) {
      S.res[k] = Math.max(0, Math.floor(S.res[k] || 0) - need);
    }
  }
  return true;
}

function refundResourceCost(costObj, qty = 1, cityKey = S && S.cur) {
  const c = cityObj(cityKey);
  for (const k of Object.keys(costObj || {})) {
    if (k === "yiyecek") continue;
    const amt = Math.ceil((costObj[k] || 0) * qty);
    if (k === "altin") {
      refundCityGold(amt, cityKey);
    } else if (c && c.treasury && typeof c.treasury[k] === "number") {
      c.treasury[k] = Math.floor(c.treasury[k] || 0) + amt;
    } else if (S && S.res) {
      S.res[k] = Math.floor(S.res[k] || 0) + amt;
    }
  }
}

function formatCostObj(costObj, qty = 1) {
  return Object.keys(costObj || {})
    .filter((k) => k !== "yiyecek" && costObj[k] > 0)
    .map((k) => `${fmt(costObj[k] * qty)} ${RN[k] || k}`)
    .join(", ");
}

function treasuryBannerHtml(cityKey = S && S.cur) {
  return `Ödeme: <b>${cityNameOf(cityKey)} Hazinesi</b> · Kullanılabilir Bakiye: <b>${fmt(cityGold(cityKey))} Altın</b>`;
}

// ---- Kaleye Özel Altın, Ordu, Nüfus ve Askerî Güç Özeti (Tamamı aktif kaleye aittir!)
function getRealArmySummary() {
  const byType = {};
  const personnelByType = {};
  UTK.forEach((t) => { byType[t] = 0; personnelByType[t] = 0; });
  if (!S) {
    return {
      total: 0, totalTeams: 0, totalGold: 0, totalPop: 0, totalPower: 0,
      usedCapacity: 0, totalCapacity: 250,
      freeUnits: 0, bastionUnits: 0, expeditionUnits: 0, byType, personnelByType
    };
  }

  // Altın, asker, kapasite, nüfus ve askerî güç YALNIZCA bulunulan aktif kaleye (S.cur) aittir!
  const activeKey = S.cur;
  const activeCity = (S.cs && S.cs[activeKey]) || null;
  const totalGold = activeCity ? cityGold(activeKey) : 0;
  let totalPop = 0, totalPower = 0, totalCapacity = 250;
  let freeUnits = 0, bastionUnits = 0, expeditionUnits = 0;

  if (activeCity) {
    totalPop = Math.max(0, Math.floor(activeCity.pop || CFG.keepLevelInfo(activeCity.lvl || 1).pop));
    totalCapacity = Math.max(250, CFG.keepLevelInfo(activeCity.lvl || 1).cap);
    const brk = getCityArmyBreakdown(activeCity, activeKey, S);
    freeUnits = brk.freeUnits;
    bastionUnits = brk.bastionUnits;
    expeditionUnits = brk.expeditionUnits;
    for (const t of UTK) {
      byType[t] = brk.byType[t].total;
    }
  }

  const lvMap = (activeCity && activeCity.ownerId === "player" && S.unitLevels)
    ? S.unitLevels
    : ((activeCity && activeCity.unitLevels) || S.unitLevels || {});

  let total = 0, totalTeams = 0, usedCapacity = 0;
  UTK.forEach((t) => {
    const crew = (UT[t] && UT[t].crew) || 1;
    const uCap = (CFG.UNIT_CAP && CFG.UNIT_CAP[t]) || 1;
    const lv = lvMap[t] || 1;
    personnelByType[t] = byType[t] * crew;
    total += personnelByType[t];
    totalTeams += byType[t];
    usedCapacity += byType[t] * uCap;
    if (byType[t] > 0) {
      totalPower += byType[t] * CFG.computeUnitPower(t, lv, 1);
    }
  });
  return {
    total,
    totalTeams,
    totalGold,
    totalPop,
    totalPower: Math.round(totalPower),
    usedCapacity,
    totalCapacity,
    freeUnits,
    bastionUnits,
    expeditionUnits,
    byType,
    personnelByType
  };
}

function garOf(cityKey) {
  const c = S && S.cs && S.cs[cityKey];
  if (c) {
    const brk = getCityArmyBreakdown(c, cityKey, S);
    return brk.freeUnits + brk.bastionUnits;
  }
  if (S && S.gar && S.gar[cityKey] != null) return S.gar[cityKey];
  return (W.byKey && W.byKey[cityKey] ? W.byKey[cityKey].g0 : 0) || 0;
}

function garrisonAvailableCount(cityKey) {
  const c = cityObj(cityKey);
  if (!c) return 0;
  const ut = cityKey === S.cur && S.ut ? S.ut : c.ut;
  return sum(ut);
}

// ---- Bölüm 30: Üst Bar ([Bayrak] Ülke adı • Beylik adı • Hükümdar adı — yalnızca değişiklikte güncellenir!)
let _lastTopSig = "";
function updateTopBar() {
  if (!S || !S.p) return;
  const countryTxt = String(S.p.country || "").trim();
  const beylikTxt = String(S.p.name || "").trim();
  const rulerTxt = String(S.p.ruler || "").trim();
  const defOk = !!(mode === "castle" && S.own && S.own[S.cur]);
  const bOn = $("#modalBuild").classList.contains("on");
  const uOn = $("#modalUnits").classList.contains("on");
  const sig = `${S.cur}|${mode}|${S.p.flagId}|${S.p.iso}|${S.p.color}|${countryTxt}|${beylikTxt}|${rulerTxt}|${defOk ? 1 : 0}|${bOn ? 1 : 0}|${uOn ? 1 : 0}`;
  if (sig === _lastTopSig) {
    syncGateButtonUi();
    return;
  }
  _lastTopSig = sig;
  const img = $("#hFlag");
  const nextFlagSrc = FX.getFlagUrlForProfile(S.p);
  if (img.getAttribute("data-src") !== nextFlagSrc) {
    img.setAttribute("data-src", nextFlagSrc);
    img.src = nextFlagSrc;
    img.onerror = () => { img.src = FX.renderFlagCanvas(S.p).toDataURL(); };
  }
  $("#hCountry").textContent = countryTxt;
  $("#hBeylik").textContent = beylikTxt;
  const rEl = $("#hRuler");
  const rSep = $("#hRulerSep");
  if (rEl) rEl.textContent = rulerTxt || "Hükümdar belirtilmedi";
  if (rSep) rSep.hidden = false;
  const idWrap = $("#hIdentity");
  if (idWrap) {
    idWrap.title = [countryTxt, beylikTxt, rulerTxt || "Hükümdar belirtilmedi"].filter(Boolean).join(" • ");
  }
  $("#hCityChip").textContent = cityNameOf(S.cur);

  const defBtn = $("#bManageDef");
  if (defBtn) defBtn.disabled = !defOk;

  $("#bMap").classList.toggle("active", mode === "map");
  $("#bBuild").classList.toggle("active", bOn);
  $("#bUnits").classList.toggle("active", uOn);
  syncGateButtonUi();
  if (typeof resetCameraToKeepCenter === "function") resetCameraToKeepCenter(c, true);
}

let _lastArmySig = "";
function updateArmyBox() {
  const box = $("#armyBox");
  if (!box) return;
  const shouldShow = !!S && mode === "castle";
  box.classList.toggle("on", shouldShow);
  if (!shouldShow) return;

  const { total, totalTeams, totalGold, totalPop, totalPower, usedCapacity, totalCapacity, freeUnits, bastionUnits, expeditionUnits, byType, personnelByType } = getRealArmySummary();
  const lang = typeof I18N !== "undefined" ? I18N.getLang() : "tr";
  const ownedTypes = UTK.filter((t) => byType[t] > 0);
  const sig = `${S.cur}|${lang}|${total}|${usedCapacity}/${totalCapacity}|${totalPower}|${totalTeams}|${totalGold}|${totalPop}|${freeUnits}|${bastionUnits}|${expeditionUnits}|` + ownedTypes.map((t) => t + ":" + byType[t] + "/" + personnelByType[t]).join(",");
  if (sig === _lastArmySig) return;
  _lastArmySig = sig;

  $("#armyTotal").textContent = `${fmt(usedCapacity)} / ${fmt(totalCapacity)}`;
  const pwrEl = $("#powerTotal"), gEl = $("#goldTotal"), pEl = $("#popTotal"), spEl = $("#armySplitMeta");
  if (pwrEl) pwrEl.textContent = fmt(totalPower);
  if (gEl) gEl.textContent = fmt(totalGold);
  if (pEl) pEl.textContent = fmt(totalPop);
  if (spEl) {
    spEl.textContent = `Personel: ${fmt(total)} · Sur: ${fmt(bastionUnits)} · Serbest: ${fmt(freeUnits)}${expeditionUnits > 0 ? ` · Seferde: ${fmt(expeditionUnits)}` : ""}`;
  }
  if (!ownedTypes.length) {
    $("#armyRows").innerHTML = `<div class="army-empty">${typeof I18N !== "undefined" ? I18N.t("no_units") : "Henüz birlik eğitilmedi"}</div>`;
  } else {
    $("#armyRows").innerHTML = ownedTypes
      .map((t) => {
        const crew = (UT[t] && UT[t].crew) || 1;
        const uName = typeof I18N !== "undefined" ? I18N.unitName(t, UT[t].n) : UT[t].n;
        const label = crew > 1 ? `${uName} (${fmt(byType[t])} tk)` : uName;
        return `<div class="army-row">${UNIT_SVG[t]}<span class="army-name">${label}</span><span class="army-cnt">${fmt(personnelByType[t])}</span></div>`;
      })
      .join("");
  }
}
window.updateArmyBox = updateArmyBox;

// ---- Kale Yükleme / Senkronizasyon / Eski Kayıt Göçü
function commit() {
  if (!S || !S.cur || !S.cs || !S.cs[S.cur]) return;
  const c = S.cs[S.cur];
  c.lvl = Math.max(1, Math.min(10, S.lvl || c.lvl || 1));
  if (S.ut) c.ut = { ...S.ut };
  if (S.b) c.b = S.b.map((b) => ({ t: b.t, x: b.x, z: b.z, left: b.left || 0 }));
  const hasK = (c.b || []).some((b) => b.t === "kisla");
  const rawKl = S.kl != null ? S.kl : (c.kl != null ? c.kl : 0);
  c.kl = hasK ? Math.max(1, Math.min(CFG.MAX_BARRACKS_LV, rawKl || 1)) : 0;
}

function loadCastle(k) {
  if (!S.cs[k]) {
    const place = (typeof W !== "undefined" && W.byKey && W.byKey[k]) || null;
    S.cs[k] = CASTLE.createCityState(k, place, { isPlayerStart: false });
  }
  const c = S.cs[k];
  S.cur = k;
  S.lvl = Math.max(1, Math.min(10, c.lvl || 1));
  S.b = (c.b || []).map((b) => ({ ...b, left: b.left || 0 }));
  const hasK = S.b.some((b) => b.t === "kisla");
  c.kl = hasK ? Math.max(1, Math.min(CFG.MAX_BARRACKS_LV, c.kl || 1)) : 0;
  S.kl = c.kl;
  S.ut = { ...(c.ut || {}) };
  c.ut = S.ut;
  c.b = S.b;

  selectedWallId = null;
  selectedTreeId = null;
  cancelEditMode(true);
  expeditionGateOverride = false;
  doorTarget = c.gatePrefOpen ? 1 : 0;

  rebuildCastle(c, S.p, { forceSceneSwitch: true });
  placeAll();
  spawnNpcs();
  updateTopBar();
  updateArmyBox();
  renderContextBar();
  syncGateButtonUi();
  if (typeof resetCameraToKeepCenter === "function") resetCameraToKeepCenter(c, true);
}

function findIstanbulKey() {
  if (typeof W === "undefined" || !W.P) return "28.97,41.02";
  const ist = W.P.find((p) => p.a3 === "TUR" && /^istanbul$/i.test(String(p.n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")));
  return ist ? ist.k : "28.97,41.02";
}

function newGame(p) {
  const k = p.lon.toFixed(2) + "," + p.lat.toFixed(2);
  const worldSeed = p.worldSeed || (Date.now() & 0x7fffffff) || 1453;
  const place = (typeof W !== "undefined" && W.byKey && W.byKey[k]) || { n: p.city, pop: 150000, cap: true };
  const startCity = CASTLE.createCityState(k, place, { isPlayerStart: true, worldSeed });
  const unitLevels = Object.fromEntries(UTK.map((t) => [t, 1]));

  S = {
    saveVersion: 4,
    kilicMigrated: true,
    keepHpBonusVersion: 2,
    worldSeed,
    simSec: 0,
    conquestCount: 0,
    gameOver: false,
    startCityKey: k,
    capitalKey: k,
    istanbulKey: findIstanbulKey(),
    istanbulCardShown: false,
    p: { ...p, ruler: String(p.ruler || "").trim() },
    res: { yiyecek: 200, odun: 600, tas: 400 },
    lvl: startCity.lvl,
    kl: startCity.kl,
    b: startCity.b,
    ut: startCity.ut,
    day: 0,
    own: { [k]: 1 },
    gar: {},
    war: {},
    cs: { [k]: startCity },
    cur: k,
    unitLevels,
    exp: [],
    reinforcements: [],
    bots: {},
    botsInitialized: false,
    playerAttackLock: { expId: null, cooldownUntil: CFG.BOT.playerGraceSec },
    processedConquests: {},
    log: []
  };
  if (typeof BOTS !== "undefined" && typeof W !== "undefined" && W.C && W.P) {
    BOTS.initWorldBots(S);
  }
  return S;
}

// Eski kayıtlardaki artık desteklenmeyen savunma ekipmanlarını bir defa temizle.
function cleanCityEquipment(city) {
  if (!city) return;
  for (const w of city.walls || []) if (w) w.equip = [];
  city.equipInventory = [];
  for (const w of city.wallInventory || []) {
    if (w && Array.isArray(w.equip)) w.equip = [];
  }
}

// Tek seferlik kayıt normalizasyonu; render döngüsünde çalışmaz.
function normalizeCombatLevels(state) {
  const clamp = CFG.clampCombatLevel;
  const map = (m) => {
    if (m && typeof m === "object") for (const k of Object.keys(m)) m[k] = clamp(m[k]);
  };
  const piece = (w) => {
    if (!w) return;
    w.level = clamp(w.level);
    for (const df of w.defenders || []) if (df) df.level = clamp(df.level);
  };
  const resizeHp = (obj, maxHp) => {
    const oldMax = Number(obj.maxHp);
    if (Number.isFinite(obj.hp)) {
      const ratio = oldMax > 0 ? obj.hp / oldMax : obj.hp / maxHp;
      const alive = obj.alive !== false && !obj.breached && obj.hp > 0;
      obj.hp = alive ? Math.max(1, Math.min(maxHp, Math.round(maxHp * ratio))) : 0;
    }
    obj.maxHp = maxHp;
  };
  map(state.unitLevels);
  for (const city of Object.values(state.cs || {})) {
    if (!city) continue;
    map(city.unitLevels);
    city.wallTier = clamp(city.wallTier);
    for (const w of city.walls || []) piece(w);
    for (const w of city.wallInventory || []) piece(w);
    for (const b of city.bastions || []) if (b) b.level = clamp(b.level);
    for (const q of city.trainQueue || []) if (q) {
      if (q.level != null) q.level = clamp(q.level);
      if (q.lv != null) q.lv = clamp(q.lv);
    }
  }
  for (const bot of Object.values(state.bots || {})) if (bot) map(bot.unitLevels);
  for (const e of state.exp || []) {
    const sim = e && e.sim;
    if (!sim) continue;
    map(sim.defLevels);
    for (const w of sim.walls || []) {
      if (!w) continue;
      const old = Number(w.level);
      piece(w);
      if (old > CFG.MAX_COMBAT_LEVEL) resizeHp(w, CASTLE.wallMaxHp(w));
    }
    for (const u of [...(sim.attackers || []), ...(sim.defenders || [])]) {
      if (!u) continue;
      const old = Number(u.lv);
      u.lv = clamp(u.lv);
      if (old > CFG.MAX_COMBAT_LEVEL) {
        const st = getUnitStats(u.type, u.lv);
        resizeHp(u, st.h);
        u.a = st.a; u.d = st.d;
      }
    }
  }
}

// Tek seferlik can göçü: hasar oranını korur, yeni bonusu tekrar tekrar eklemez.
function rescaleKeepHp(hp, lv, oldVersion, recordedMax) {
  const maxHp = CASTLE.keepMaxHp(lv);
  const oldMax = Number.isFinite(recordedMax) && recordedMax > 0
    ? recordedMax : Math.max(1, maxHp - lv * (oldVersion < 1 ? 700 : 400));
  if (hp <= 0) return 0;
  return Math.max(1, Math.min(maxHp, Math.round(maxHp * hp / oldMax)));
}

function migrateSave(d) {
  if (!d || !d.p) return null;
  d.p.flagId = d.p.flagId || "country";
  d.own = d.own || {};
  d.gar = d.gar || {};
  d.war = d.war || {};
  d.cs = d.cs || {};
  d.exp = d.exp || [];
  d.log = d.log || [];
  d.res = d.res || { yiyecek: 150, odun: 200, tas: 150 };
  d.processedConquests = d.processedConquests || {};
  d.unitLevels = d.unitLevels || {};
  UTK.forEach((t) => {
    if (!d.unitLevels[t] || d.unitLevels[t] < 1) d.unitLevels[t] = 1;
  });

  if (!d.cur || !d.own[d.cur]) {
    d.cur = Object.keys(d.own)[0] || (d.p.lon.toFixed(2) + "," + d.p.lat.toFixed(2));
    d.own[d.cur] = 1;
  }

  const legacyGold = d.saveVersion >= 2 ? null : Math.max(2000, Math.floor((d.res && d.res.altin) || 3000));

  // Eski kilic kayıtlarını kalelerde ve aktif seferlerde YALNIZCA BİR KEZ topcu yuvasına dönüştür!
  const doKilicMigration = !d.kilicMigrated;
  const migrateUtMap = (ut) => {
    if (!ut || !ut.kilic) return;
    ut.topcu = (ut.topcu || 0) + (ut.kilic || 0);
    delete ut.kilic;
  };
  if (doKilicMigration && d.unitLevels && d.unitLevels.kilic) {
    d.unitLevels.topcu = Math.max(d.unitLevels.topcu || 1, d.unitLevels.kilic);
    delete d.unitLevels.kilic;
  }

  for (const k of Object.keys(d.cs)) {
    const c = d.cs[k];
    const place = (typeof W !== "undefined" && W.byKey && W.byKey[k]) || null;
    const isOwned = !!d.own[k];
    c.lvl = Math.max(1, Math.min(10, c.lvl || 1));
    // Eski kayıtları koru; ancak yeni v4+ sürümde kışlasız (kl=0) başlamış kaleye zorla kışla ekleme!
    const isLegacySave = !d.saveVersion || d.saveVersion < 4;
    c.kl = isLegacySave ? Math.max(1, Math.min(7, c.kl || 1)) : Math.max(0, Math.min(7, c.kl != null ? c.kl : 0));
    c.wallTier = CFG.clampCombatLevel(c.wallTier);
    c.seed = c.seed || CASTLE.hashKey(k);
    if (!Array.isArray(c.walls) || !c.walls.length) {
      c.walls = CASTLE.createDefaultWalls(c.wallTier, 0, isOwned ? 1 : c.seed);
    }
    // Kaydedilmiş yarım duvar taşıması varsa parçayı kayıpsız ve tek kopya olarak geri yükle!
    const pendingMv = c.pendingMoveWall || c.movingWall;
    if (pendingMv && typeof pendingMv.gx === "number" && typeof pendingMv.gz === "number") {
      const exists = c.walls.some(
        (w) => (pendingMv.id && w.id === pendingMv.id) || (w.gx === pendingMv.gx && w.gz === pendingMv.gz)
      );
      if (!exists) {
        c.walls.push({
          id: pendingMv.id || "w_rec_" + Math.random().toString(36).slice(2, 6),
          kind: pendingMv.kind || "wall",
          gx: pendingMv.gx,
          gz: pendingMv.gz,
          rot: pendingMv.rot || 0,
          level: pendingMv.level || 1,
          defenders: Array.isArray(pendingMv.defenders) ? pendingMv.defenders : [],
          equip: Array.isArray(pendingMv.equip) ? pendingMv.equip : []
        });
      }
      delete c.pendingMoveWall;
      delete c.movingWall;
    }
    if (doKilicMigration) {
      migrateUtMap(c.ut);
      (c.walls || []).forEach((w) => {
        (w.defenders || []).forEach((df) => {
          if (df.unitType === "kilic") df.unitType = "topcu";
        });
      });
      (c.trainQueue || []).forEach((q) => {
        if (q.type === "kilic") q.type = "topcu";
      });
    }
    if (typeof c.gatePrefOpen !== "boolean") c.gatePrefOpen = false;
    c.wallInventory = Array.isArray(c.wallInventory) ? c.wallInventory : [];
    cleanCityEquipment(c);
    c.expandedParcels = Array.isArray(c.expandedParcels) && c.expandedParcels.length ? c.expandedParcels : [...TERRAIN.DEFAULT_PARCELS];
    c.removedTrees = Array.isArray(c.removedTrees) ? c.removedTrees : [];
    c.trainQueue = Array.isArray(c.trainQueue) ? c.trainQueue : [];
    c.b = Array.isArray(c.b) ? c.b : [];
    if (isLegacySave && !c.b.some((b) => b.t === "kisla")) c.b.push({ t: "kisla", x: 8, z: -7, left: 0 });
    if (!c.b.some((b) => b.t === "kisla")) c.kl = 0;
    c.ut = c.ut || {};
    if (!c.treasury || typeof c.treasury.altin !== "number") {
      c.treasury = {
        altin: k === d.cur && legacyGold != null ? legacyGold : CASTLE.computeInitialCityGold(place)
      };
    }
  }

  if (!d.cs[d.cur]) {
    const place = (typeof W !== "undefined" && W.byKey && W.byKey[d.cur]) || null;
    d.cs[d.cur] = CASTLE.createCityState(d.cur, place, { isPlayerStart: true });
    if (legacyGold != null) d.cs[d.cur].treasury.altin = legacyGold;
  }

  // Eski kayıt seferlerini yeni canlı yapıya dönüştür (kilic -> topcu tek seferlik!)
  d.exp = d.exp
    .filter((e) => e && e.to && e.phase !== "finished" && !d.processedConquests[e.id])
    .map((e, idx) => {
      const sentUt = { ...(e.sentUt || e.ut || { piyade: e.n || 1 }) };
      const liveUt = { ...(e.liveUt || sentUt) };
      if (doKilicMigration) {
        migrateUtMap(sentUt);
        migrateUtMap(liveUt);
      }
      return {
        ...e,
        id: e.id || "exp_mig_" + idx,
        sentUt,
        liveUt,
        phase: e.phase === "departing" ? "marching" : (e.phase || "marching"),
        travelTotalSec: e.travelTotalSec || 3,
        travelElapsed: e.travelElapsed || 0,
        lootProcessed: !!e.lootProcessed
      };
    });

  for (const e of d.exp) {
    if (e.sim && Array.isArray(e.sim.walls)) for (const w of e.sim.walls) if (w) w.equip = [];
  }
  d.kilicMigrated = true;
  d.worldSeed = d.worldSeed || 1453;
  d.simSec = typeof d.simSec === "number" ? d.simSec : 0;
  d.conquestCount = d.conquestCount || 0;
  d.gameOver = !!d.gameOver;
  d.startCityKey = d.startCityKey || d.cur;
  d.capitalKey = d.capitalKey || d.cur;
  d.istanbulKey = d.istanbulKey || findIstanbulKey();
  d.istanbulCardShown = !!d.istanbulCardShown;
  d.reinforcements = Array.isArray(d.reinforcements) ? d.reinforcements : [];
  d.bots = d.bots || {};
  d.territoryShiftCount = d.territoryShiftCount || 0;
  d.territoryRngState = d.territoryRngState || ((d.worldSeed ^ 0x9e3779b9) >>> 0);
  d.nextTerritoryShiftAt = typeof d.nextTerritoryShiftAt === "number" ? d.nextTerritoryShiftAt : ((d.simSec || 0) + 22);
  d.playerAttackLock = d.playerAttackLock || { expId: null, cooldownUntil: CFG.BOT.playerGraceSec };
  // Eski kayıtlardaki botlar arası savaşları güvenli biçimde temizle (oyuncu savaşları ve oyuncuya gelen saldırılar korunur)
  d.exp = (Array.isArray(d.exp) ? d.exp : []).filter((e) => {
    if (!e || e.phase === "finished") return false;
    return (e.attackerOwnerId || "player") === "player" || !!(d.own && d.own[e.to]);
  });
  const keptExpIds = new Set(d.exp.map((e) => e.id));
  for (const bk of Object.keys(d.bots)) {
    const bt = d.bots[bk];
    if (bt && bt.activeCampaignId && !keptExpIds.has(bt.activeCampaignId)) {
      bt.activeCampaignId = null;
    }
  }
  if (d.p && typeof CFG !== "undefined" && CFG.isKktcCountry(d.p)) {
    d.p.a3 = "CYN";
    d.p.iso = "kktc";
  }
  const oldKeepHpVersion = Number(d.keepHpBonusVersion) || 0;
  for (const k of Object.keys(d.cs)) {
    const c = d.cs[k];
    if (typeof c.pop !== "number" || c.pop <= 0) c.pop = CFG.keepLevelInfo(c.lvl || 1).pop;
    if (typeof c.taxElapsed !== "number") c.taxElapsed = 0;
    const lv = Math.max(1, Math.min(10, Math.round(c.lvl || 1)));
    const newMaxHp = CASTLE.keepMaxHp(lv);
    if (typeof c.keepHp !== "number" || c.keepHp <= 0) {
      c.keepHp = newMaxHp;
    } else if (oldKeepHpVersion < 2) {
      c.keepHp = rescaleKeepHp(c.keepHp, lv, oldKeepHpVersion);
    } else {
      c.keepHp = Math.min(newMaxHp, c.keepHp);
    }
    if (!c.ownerId) c.ownerId = d.own[k] ? "player" : "neutral";
    CASTLE.ensureFourBastions(c);
  }
  if (oldKeepHpVersion < 2) {
    for (const exp of d.exp || []) {
      const target = d.cs[exp.to];
      if (!target) continue;
      const lv = CFG.clampCombatLevel(target.lvl);
      if (Number.isFinite(exp.liveKeepHp)) exp.liveKeepHp = rescaleKeepHp(exp.liveKeepHp, lv, oldKeepHpVersion);
      if (exp.sim && Number.isFinite(exp.sim.keepHp)) {
        exp.sim.keepHp = rescaleKeepHp(exp.sim.keepHp, lv, oldKeepHpVersion, exp.sim.keepMaxHp);
        exp.sim.keepMaxHp = CASTLE.keepMaxHp(lv);
      }
    }
  }
  d.keepHpBonusVersion = 2;
  if (!d.botsInitialized && typeof BOTS !== "undefined" && typeof W !== "undefined" && W.C && W.P) {
    BOTS.initWorldBots(d);
  } else if (typeof BOTS !== "undefined" && BOTS.normalizeBotFlags) {
    BOTS.normalizeBotFlags(d);
  }
  normalizeCombatLevels(d);
  d.saveVersion = 4;
  return d;
}

W.state = (p) => (S && S.own && S.own[p.k] ? 1 : S && S.war && S.war[p.a3] ? 2 : 0);
W.cstate = (c) => (!S || !S.p ? 0 : c.a3 === S.p.a3 ? 1 : S.war && S.war[c.a3] ? 2 : 0);

// ---- Kayıt (Sıralı kuyruklu yazım: tekil önbellekli yazım + gereksiz çift kopyalama yok!)
let _saveInFlight = false;
let _savePending = false;
let _saveManualPending = false;
let _saveWaiters = [];
let _saveBackupSeq = 0;

function buildSavePayload() {
  commit();
  const csClean = {};
  for (const k of Object.keys(S.cs || {})) {
    const c = S.cs[k];
    csClean[k] = {
      lvl: c.lvl,
      kl: c.kl,
      wallTier: c.wallTier || 1,
      keepHp: c.keepHp != null ? c.keepHp : CASTLE.keepMaxHp(c.lvl || 1),
      pop: c.pop != null ? c.pop : CFG.keepLevelInfo(c.lvl || 1).pop,
      taxElapsed: c.taxElapsed || 0,
      ownerId: c.ownerId || (S.own && S.own[k] ? "player" : "neutral"),
      defenseMode: c.defenseMode === "manual" ? "manual" : "auto",
      bastions: (c.bastions || []).map((b) => ({ ...b })),
      unitLevels: c.unitLevels ? { ...c.unitLevels } : undefined,
      seed: c.seed || CASTLE.hashKey(k),
      gatePrefOpen: !!c.gatePrefOpen,
      walls: (c.walls || []).map((w) => ({
        id: w.id,
        kind: w.kind,
        bastionId: w.bastionId || null,
        gx: w.gx,
        gz: w.gz,
        rot: w.rot,
        level: w.level || 1,
        defenders: (w.defenders || []).map((df) => ({ id: df.id, unitType: df.unitType, level: df.level || 1 })),
        equip: []
      })),
      wallInventory: (c.wallInventory || []).map((x) => ({ ...x, ...(Array.isArray(x.equip) ? { equip: [] } : {}) })),
      equipInventory: [],
      expandedParcels: [...(c.expandedParcels || TERRAIN.DEFAULT_PARCELS)],
      removedTrees: [...(c.removedTrees || [])],
      b: (c.b || []).map((b) => ({ t: b.t, x: b.x, z: b.z, left: b.left || 0 })),
      ut: { ...(c.ut || {}) },
      trainQueue: (c.trainQueue || []).map((q) => ({ ...q })),
      treasury: { ...(c.treasury || { altin: 0 }) }
    };
  }
  const expClean = (S.exp || []).map((e) => ({
    id: e.id,
    attackerOwnerId: e.attackerOwnerId || "player",
    attackerName: e.attackerName || "",
    from: e.from,
    to: e.to,
    fromName: e.fromName,
    toName: e.toName,
    fx: e.fx,
    fy: e.fy,
    tx: e.tx,
    ty: e.ty,
    sentUt: { ...(e.sentUt || {}) },
    liveUt: { ...(e.liveUt || {}) },
    liveDefUt: e.liveDefUt ? { ...e.liveDefUt } : undefined,
    liveDefBastions: Array.isArray(e.liveDefBastions) ? [...e.liveDefBastions] : undefined,
    liveKeepHp: typeof e.liveKeepHp === "number" ? e.liveKeepHp : undefined,
    n: e.n,
    t0: e.t0,
    dur: e.dur,
    phase: e.phase === "departing" ? "marching" : e.phase,
    travelTotalSec: e.travelTotalSec,
    travelElapsed: e.travelElapsed,
    rngSeed: e.rngSeed,
    lootProcessed: !!e.lootProcessed
  }));

  return {
    saveVersion: 4,
    kilicMigrated: true,
    keepHpBonusVersion: 2,
    worldSeed: S.worldSeed || 1453,
    simSec: S.simSec || 0,
    conquestCount: S.conquestCount || 0,
    gameOver: !!S.gameOver,
    startCityKey: S.startCityKey || S.cur,
    capitalKey: S.capitalKey || S.cur,
    istanbulKey: S.istanbulKey || findIstanbulKey(),
    istanbulCardShown: !!S.istanbulCardShown,
    p: S.p,
    res: S.res,
    day: S.day,
    own: S.own,
    gar: S.gar,
    war: S.war,
    cs: csClean,
    cur: S.cur,
    unitLevels: S.unitLevels,
    exp: expClean,
    reinforcements: (S.reinforcements || []).map((r) => ({ ...r, ut: { ...(r.ut || {}) } })),
    bots: S.bots || {},
    botsInitialized: !!S.botsInitialized,
    territoryShiftCount: S.territoryShiftCount || 0,
    territoryRngState: S.territoryRngState || 0,
    nextTerritoryShiftAt: typeof S.nextTerritoryShiftAt === "number" ? S.nextTerritoryShiftAt : 22,
    playerAttackLock: S.playerAttackLock || { expId: null, cooldownUntil: CFG.BOT.playerGraceSec },
    processedConquests: S.processedConquests || {},
    log: (S.log || []).slice(0, 35)
  };
}

// Bölüm 29: Atomik yerel IndexedDB kaydı + son geçerli yerel yedek (auto_backup) — uzak sunucuya kayıt YOK!
async function flushSaveQueue() {
  if (_saveInFlight) return;
  _saveInFlight = true;
  let lastOk = true;
  try {
    while (_savePending) {
      _savePending = false;
      const isManual = _saveManualPending;
      _saveManualPending = false;
      if (!S || mode === "menu") continue;
      const payload = buildSavePayload();
      lastOk = await idbSet("auto", payload);
      if (lastOk !== null && (isManual || (++_saveBackupSeq % 4 === 1))) {
        await idbSet("auto_backup", payload);
      }
      if (isManual) {
        toast(lastOk === null ? "Yerel kayıt yazma hatası! Önceki yedek korundu." : "Oyun yerel olarak kaydedildi.");
      }
    }
  } catch (err) {
    lastOk = null;
    if (_saveManualPending) toast("Yerel kayıt yazma hatası!");
  } finally {
    _saveInFlight = false;
    const waiters = _saveWaiters;
    _saveWaiters = [];
    waiters.forEach((r) => r(lastOk));
  }
}

async function loadLocalSaveWithBackup() {
  try {
    const primary = await idbGet("auto");
    if (primary && primary.p && primary.cs) return { data: primary, fromBackup: false };
  } catch {}
  try {
    const backup = await idbGet("auto_backup");
    if (backup && backup.p && backup.cs) return { data: backup, fromBackup: true };
  } catch {}
  return { data: null, fromBackup: false };
}
window.loadLocalSaveWithBackup = loadLocalSaveWithBackup;

function save(manual) {
  if (!S || mode === "menu") return Promise.resolve(null);
  _savePending = true;
  if (manual) _saveManualPending = true;
  const p = new Promise((res) => _saveWaiters.push(res));
  flushSaveQueue();
  return p;
}
window.save = save;

// ---- Modalları Yönet (Kapatıldığında kamera konumu KESİNLİKLE korunur!)
function closeAllModals() {
  ["#modalBuild", "#modalUnits", "#modalBastions", "#modalDefense", "#modalExp", "#modalReinforce", "#modalResult", "#modalSys", "#modalSecretGold", "#info"].forEach((id) =>
    show(id, 0)
  );
  if (typeof hideBastionMenu === "function") hideBastionMenu();
  updateTopBar();
}
window.closeAllModals = closeAllModals;

document.querySelectorAll("[data-close]").forEach((btn) => {
  btn.onclick = () => {
    show("#" + btn.dataset.close, 0);
    updateTopBar();
  };
});

// ---- 5. İNŞAAT PENCERESİ (Yükseltmeler: yalnızca Ana Başkent Binası, Kışla, Kale Duvarları; Duvar Düzeni; Arazi)
function openBuildModal(tab) {
  if (!S) return;
  if (mode === "map") returnToCastle(true);
  if (mode !== "castle") return;
  if (tab) activeBuildTab = tab;
  closeAllModals();
  show("#modalBuild", 1);
  renderBuildModal();
  updateTopBar();
}

function countControlledConquests() {
  if (!S || !S.own) return 0;
  return Object.keys(S.own).filter((k) => k !== S.startCityKey).length;
}

function getKeepUpgradeChecklist(city, targetLv) {
  const req = typeof CFG !== "undefined" && CFG.PLAYER_KEEP_UPGRADE_REQ ? CFG.PLAYER_KEEP_UPGRADE_REQ[targetLv] : null;
  if (!req) return { ok: true, rows: [] };
  const rows = [];
  const conqHave = countControlledConquests();
  rows.push({ label: `Fetih: ${conqHave} / ${req.conquests}`, ok: conqHave >= req.conquests });
  if (req.wall && req.wall > 1) {
    const wHave = city.wallTier || 1;
    rows.push({ label: `Duvar Sv.${wHave} / ${req.wall}`, ok: wHave >= req.wall });
  }
  if (req.barracks && req.barracks >= 1) {
    const kHave = city.kl || 0;
    rows.push({ label: `Kışla Sv.${kHave} / ${req.barracks}`, ok: kHave >= req.barracks });
  }
  if (req.units) {
    for (const [utKey, reqLv] of Object.entries(req.units)) {
      const uHave = (S && S.unitLevels && S.unitLevels[utKey]) || 1;
      const uName = typeof I18N !== "undefined" ? I18N.unitName(utKey, UT[utKey]?.n) : (UT[utKey]?.n || utKey);
      rows.push({ label: `${uName} Sv.${uHave} / ${reqLv}`, ok: uHave >= reqLv });
    }
  }
  return { ok: rows.every((r) => r.ok), rows };
}

// Ortak sur yükseltme şartı: ana kale hedef seviyede olmalı. Ana kalenin
// bir önceki genel sur seviyesini istemesiyle döngüsel kilit oluşturmaz.
function wallUpgradeStatus(city, piece = null) {
  const lv = CFG.clampCombatLevel(piece ? piece.level : city.wallTier);
  const target = lv + 1;
  if (lv >= CFG.MAX_COMBAT_LEVEL) return { ok: false, max: true, reason: "En Yüksek Seviye (10/10)", lv, target };
  const keep = CFG.clampCombatLevel(city.lvl);
  const tier = CFG.clampCombatLevel(city.wallTier);
  const reqTier = Math.max(1, target - 2);
  const reasons = [];
  if (keep < target) reasons.push(`Ana Kale Sv.${target} gerekli (${keep}/${target}).`);
  if (piece && tier < reqTier) reasons.push(`Genel Sur Sv.${reqTier} gerekli (${tier}/${reqTier}).`);
  return { ok: reasons.length === 0, reason: reasons.join(" · "), lv, target };
}

function cityHasReadyBarracks(city = cityObj()) {
  if (!city || (city.kl || 0) < 1) return false;
  return (city.b || []).some((b) => b.t === "kisla" && (b.left || 0) <= 0);
}

// Tüm oyuncu birlik yükseltme girişleri için ortak, işlem anında da kullanılan kural.
function unitUpgradeStatus(type, city = cityObj()) {
  const def = UT[type];
  if (!def || !S || !city) return { ok: false, locked: true, reason: "Birlik veya kale bulunamadı." };
  if (!cityHasReadyBarracks(city) || def.lv > (city.kl || 0)) {
    return { ok: false, locked: true, reason: `Kışla Seviye ${def.lv} gerekli.` };
  }
  const lv = getUnitLevel(type);
  if (lv >= CFG.MAX_COMBAT_LEVEL) return { ok: false, max: true, reason: "En Yüksek Seviye (10/10)" };
  const index = CFG.BARRACKS_UNLOCKS.findIndex((row) => row.unit === type);
  const prev = index > 0 ? CFG.BARRACKS_UNLOCKS[index - 1].unit : null;
  if (lv === CFG.MAX_COMBAT_LEVEL - 1 && prev && getUnitLevel(prev) < 8) {
    const name = typeof I18N !== "undefined" && I18N.unitName ? I18N.unitName(prev, UT[prev].n) : UT[prev].n;
    return { ok: false, prerequisite: true, reason: `${name} en az Seviye 8 olmalı (${getUnitLevel(prev)}/8).` };
  }
  return { ok: true };
}

function renderBuildModal() {
  const city = cityObj();
  if (!city) return;
  $("#buildTreasury").innerHTML = treasuryBannerHtml();

  document.querySelectorAll("#buildTabs .tab").forEach((b) => {
    b.classList.toggle("on", b.dataset.btab === activeBuildTab);
  });

  const body = $("#buildBody");
  const bal = cityGold();

  if (activeBuildTab === "upgrades") {
    // 1. Ana Başkent Binası (Seviye 1..10 — Oyuncuya özel Bölüm 18 şartları + maliyet!)
    const curLv = Math.max(1, Math.min(10, city.lvl || 1));
    const isMaxKeep = curLv >= 10;
    const nextKeep = !isMaxKeep ? CASTLE.KEEP_INFO[curLv] : null;
    const keepCost = nextKeep ? nextKeep.cost : 0;
    const keepMiss = nextKeep ? missingGold(keepCost) : 0;
    const keepCheck = !isMaxKeep ? getKeepUpgradeChecklist(city, curLv + 1) : { ok: true, rows: [] };
    const keepLocked = isMaxKeep || keepMiss > 0 || !keepCheck.ok;
    const keepReqHtml = !isMaxKeep && keepCheck.rows.length
      ? `<div class="item-meta">${keepCheck.rows.map((r) => `<span class="${r.ok ? "ok-txt" : "miss-txt"}" style="margin-right:8px">${r.ok ? "✓" : "✗"} ${r.label}</span>`).join("")}</div>`
      : "";

    // 2. Kışla (Bölüm 5: İnşa edilmemişse kl=0, şart/kaynak YOK ve yalnızca "İnşa Et"; inşa sonrası "Yükselt" + şartlar!)
    const hasBarracksBuilt = (city.b || []).some((b) => b.t === "kisla");
    const kl = hasBarracksBuilt ? Math.max(1, Math.min(CFG.MAX_BARRACKS_LV, city.kl || 1)) : 0;
    if (city.kl !== kl) {
      city.kl = kl;
      if (S.cs && S.cs[S.cur] === city) S.kl = kl;
    }
    const isMaxBarracks = kl >= CFG.MAX_BARRACKS_LV;
    const nextKl = kl + 1;
    const reqKeepForBarracks = kl > 0 && !isMaxBarracks ? CFG.requiredKeepForBarracks(nextKl) : 0;
    const keepLowForBarracks = kl > 0 && !isMaxBarracks && curLv < reqKeepForBarracks;
    const kCost = kl === 0 ? 0 : 350 * kl + (kl >= 5 ? (kl - 4) * 350 : 0);
    const kMiss = kl > 0 && !isMaxBarracks ? missingGold(kCost) : 0;
    const nextUnlockUnits = UTK.filter((t) => UT[t].lv === nextKl).map((t) => (typeof I18N !== "undefined" ? I18N.unitName(t, UT[t].n) : UT[t].n));
    const kEffect = kl === 0
      ? `Kışla inşa edilir ve ${nextUnlockUnits.join(", ")} eğitimi açılır.`
      : nextUnlockUnits.length
      ? `Yeni birlik açılır: ${nextUnlockUnits.join(", ")} · Eğitim hızı +%12`
      : `Eğitim hızı +%12 artar`;
    const kDisabled = isMaxBarracks || (kl > 0 && (kMiss > 0 || keepLowForBarracks));

    // 3. Kale Duvarları (Seviye 1+)
    const wt = CFG.clampCombatLevel(city.wallTier);
    const isMaxWall = wt >= CFG.MAX_COMBAT_LEVEL;
    const wCost = 420 * wt;
    const wMiss = missingGold(wCost);
    const wCheck = wallUpgradeStatus(city);
    const wLocked = !wCheck.ok || wMiss > 0;

    body.innerHTML = `
      <div class="item-card">
        ${thumbHtml("keep", "Ana Başkent Binası Sv. 1", "uKeep", keepLocked)}
        <div class="item-info">
          <div class="item-title">Ana Başkent Binası <span class="badge">Seviye ${curLv} / 10</span></div>
          <div class="item-desc">${CASTLE.KEEP_INFO[curLv - 1].name} — ${CASTLE.KEEP_INFO[curLv - 1].desc}</div>
          ${
            isMaxKeep
              ? `<div class="item-meta ok-txt">En Yüksek Seviye (10/10) — Başkent sarayı tamamlandı.</div>`
              : `<div class="item-desc"><b>Sonraki (Seviye ${curLv + 1}):</b> ${nextKeep.name} — ${nextKeep.desc}</div>
                 ${keepReqHtml}
                 <div class="item-meta">Maliyet: <b>${fmt(keepCost)} Altın</b> · Bakiye: <b>${fmt(bal)} Altın</b>${
                   keepMiss > 0 ? `<span class="miss-txt">Eksik: ${fmt(keepMiss)} Altın</span>` : ""
                 }</div>`
          }
        </div>
        <div class="item-act">
          ${
            isMaxKeep
              ? `<button class="btn off" disabled>En Yüksek Seviye</button>`
              : `<button class="btn btn-gold ${keepLocked ? "off" : ""}" id="uKeep" ${keepLocked ? "disabled" : ""}>Seviye ${curLv + 1}'e Yükselt</button>`
          }
        </div>
      </div>

      <div class="item-card">
        ${thumbHtml("kisla", "Kışla Sv. 1", "uBarracks", kDisabled)}
        <div class="item-info">
          <div class="item-title">Kışla <span class="badge">${kl === 0 ? "Seviye 0" : `Seviye ${kl} / 7`}</span></div>
          ${
            kl === 0
              ? `<div class="item-desc">${kEffect}</div>`
              : isMaxBarracks
              ? `<div class="item-meta ok-txt">En Yüksek Seviye (7/7) — Tüm birlikler açıldı.</div>`
              : `<div class="item-desc"><b>Sonraki (Seviye ${nextKl}):</b> ${kEffect}</div>
                 <div class="item-meta">Gerekli Ana Kale: <b class="${keepLowForBarracks ? "miss-txt" : "ok-txt"}">Sv.${reqKeepForBarracks}</b> · Maliyet: <b>${fmt(kCost)} Altın</b> · Bakiye: <b>${fmt(bal)} Altın</b>${
                   kMiss > 0 ? `<span class="miss-txt">Eksik: ${fmt(kMiss)} Altın</span>` : ""
                 }</div>`
          }
        </div>
        <div class="item-act">
          ${
            isMaxBarracks
              ? `<button class="btn off" disabled>En Yüksek Seviye</button>`
              : kl === 0
              ? `<button class="btn btn-gold" id="uBarracks">İnşa Et</button>`
              : `<button class="btn btn-gold ${kDisabled ? "off" : ""}" id="uBarracks" ${kDisabled ? "disabled" : ""}>Yükselt</button>`
          }
        </div>
      </div>

      <div class="item-card">
        ${thumbHtml("wall", "Kale Duvarları Sv. 1", "uWalls", wLocked)}
        <div class="item-info">
          <div class="item-title">Kale Duvarları <span class="badge">Seviye ${wt} / ${CFG.MAX_COMBAT_LEVEL}</span></div>
          ${isMaxWall ? `<div class="item-meta ok-txt">En Yüksek Seviye (10/10)</div>` : `<div class="item-desc"><b>Sonraki (Seviye ${wt + 1}):</b> Tüm surlar, kuleler ve kapı en az Seviye ${wt + 1} olur · Dayanıklılık artar.</div>
          <div class="item-meta ${wCheck.ok ? "ok-txt" : "miss-txt"}">${wCheck.ok ? `✓ Ana Kale Sv.${wt + 1} şartı tamam` : wCheck.reason}</div>
          <div class="item-meta">Maliyet: <b>${fmt(wCost)} Altın</b> · Bakiye: <b>${fmt(bal)} Altın</b>${wMiss > 0 ? `<span class="miss-txt">Eksik: ${fmt(wMiss)} Altın</span>` : ""}</div>`}
        </div>
        <div class="item-act">
          ${isMaxWall ? `<button class="btn off" disabled>En Yüksek Seviye</button>` : `<button class="btn btn-gold ${wLocked ? "off" : ""}" id="uWalls" ${wLocked ? "disabled" : ""}>Seviye ${wt + 1}'e Yükselt</button>`}
        </div>
      </div>
    `;

    const uk = $("#uKeep");
    if (uk) uk.onclick = () => {
      if (city.lvl >= 10) return;
      if (!getKeepUpgradeChecklist(city, city.lvl + 1).ok) { toast("Ana kale yükseltme şartları henüz tamamlanmadı."); return; }
      if (!spendCityGold(keepCost)) { toast("Bu kalenin hazinesi yetersiz."); return; }
      const oldMaxHp = CASTLE.keepMaxHp(city.lvl || 1);
      const hpRatio = city.keepHp != null ? Math.max(0.05, Math.min(1, city.keepHp / Math.max(1, oldMaxHp))) : 1;
      city.lvl = Math.min(10, (city.lvl || 1) + 1);
      S.lvl = city.lvl;
      city.pop = CFG.keepLevelInfo(city.lvl).pop;
      city.keepHp = Math.round(CASTLE.keepMaxHp(city.lvl) * hpRatio);
      rebuildCastle(city, S.p);
      updateArmyBox();
      save();
      toast(`Ana Başkent Binası Seviye ${city.lvl} oldu (Nüfus: ${fmt(city.pop)}, Kapasite: ${CFG.keepLevelInfo(city.lvl).cap})`);
      renderBuildModal();
    };

    const ub = $("#uBarracks");
    if (ub) ub.onclick = () => {
      const hasBarracksNow = (city.b || []).some((b) => b.t === "kisla");
      const curK = hasBarracksNow ? Math.max(1, city.kl || 1) : 0;
      if (curK >= CFG.MAX_BARRACKS_LV) return;
      if (curK === 0) {
        // İlk inşa: hiçbir ön koşul, kale seviyesi veya kaynak şartı aranmaz; aynı kışla 2. kez kurulmaz!
        city.b = city.b || [];
        city.b.push({ t: "kisla", x: 5.8, z: -8.6, left: 0 });
        S.b = city.b;
        city.kl = 1;
        S.kl = 1;
      } else {
        const reqK = CFG.requiredKeepForBarracks(curK + 1);
        if ((city.lvl || 1) < reqK) { toast(`Önce Ana Kale Seviye ${reqK} gerekli.`); return; }
        if (!spendCityGold(kCost)) { toast("Bu kalenin hazinesi yetersiz."); return; }
        city.kl = curK + 1;
        S.kl = city.kl;
      }
      placeAll();
      rebuildNavForCity(city);
      save();
      toast(curK === 0 ? "Kışla inşa edildi (Seviye 1)!" : `Kışla Seviye ${city.kl} oldu.`);
      renderBuildModal();
    };

    const uw = $("#uWalls");
    if (uw) uw.onclick = () => {
      const status = wallUpgradeStatus(city);
      if (!status.ok) { if (!status.max) toast(status.reason); return; }
      if (!spendCityGold(420 * status.lv)) { toast("Bu kalenin hazinesi yetersiz."); return; }
      city.wallTier = status.target;
      city.walls.forEach((w) => {
        if ((w.level || 1) < city.wallTier) w.level = city.wallTier;
      });
      rebuildWallsOnly(city);
      save();
      toast(`Kale duvarları Seviye ${city.wallTier}'e yükseltildi.`);
      renderBuildModal();
    };

    // Görsele tıklamak kartın normal yükseltme işlemini tetikler!
    body.querySelectorAll("[data-thumb-for]").forEach((th) => {
      th.onclick = () => {
        const targetBtn = $("#" + th.dataset.thumbFor);
        if (targetBtn && !targetBtn.disabled) targetBtn.click();
      };
    });
  } else if (activeBuildTab === "walls") {
    // Önceden envantere alınmış parçalar (eski kayıt uyumluluğu: bir kez yerleştirildikten sonra sabitlenir!)
    const inv = city.wallInventory || [];
    const groups = new Map();
    for (const item of inv) {
      const gk = item.kind + "|" + (item.level || 1);
      if (!groups.has(gk)) groups.set(gk, { kind: item.kind, level: item.level || 1, count: 0 });
      groups.get(gk).count++;
    }
    const invHtml = groups.size
      ? `<h3 style="font-size:14px">Önceden Envanterdeki Parçalar</h3>` +
        [...groups.values()]
          .map(
            (g, idx) => `
          <div class="item-card">
            ${thumbHtml(g.kind, `${WALL_NAMES[g.kind] || g.kind} Sv. 1`, `pinv_${idx}`, false)}
            <div class="item-info">
              <div class="item-title">${WALL_NAMES[g.kind] || g.kind} <span class="badge">Seviye ${g.level}</span> <span class="badge">Adet: ${g.count}</span></div>
              <div class="item-desc">Önceden envantere alınmış bu parça yerleştirildikten sonra konumunda sabit kalır.</div>
            </div>
            <div class="item-act">
              <button class="btn btn-gold" id="pinv_${idx}" data-place-inv="${g.kind}|${g.level}">Yerleştir (Ücretsiz)</button>
            </div>
          </div>`
          )
          .join("")
      : "";

    const newBuildHtml = ["wall", "tower", "gate"]
      .map((kind) => {
        const c = WALL_BUILD_COST[kind];
        const miss = missingGold(c);
        const hint =
          kind === "wall"
            ? "Yerleştirmeden önce R ile döndürebilir, sürükleyerek sur hattı uzatabilirsiniz. Yerleştirilen sur sabit kalır."
            : kind === "tower"
            ? "Üzerine savunma askeri ve top/kızgın yağ kazanı yerleştirebilirsiniz. Yerleştirilen kule sabit kalır."
            : "Ana kapının konumu ve yönü taş yolun başlangıcını belirler. Yerleştirilen kapı sabit kalır.";
        return `
        <div class="item-card">
          ${thumbHtml(kind, `${WALL_NAMES[kind]} Sv. 1`, `pnew_${kind}`, miss > 0)}
          <div class="item-info">
            <div class="item-title">Yeni ${WALL_NAMES[kind]} <span class="badge">Sv. 1</span></div>
            <div class="item-desc">${hint}</div>
            <div class="item-meta">Maliyet: <b>${fmt(c)} Altın</b> · Bakiye: <b>${fmt(bal)} Altın</b>${
              miss > 0 ? `<span class="miss-txt">Eksik: ${fmt(miss)} Altın</span>` : ""
            }</div>
          </div>
          <div class="item-act">
            <button class="btn ${miss > 0 ? "off" : ""}" id="pnew_${kind}" data-place-new="${kind}">Yerleştir</button>
          </div>
        </div>`;
      })
      .join("");

    body.innerHTML = `
      ${invHtml}
      <h3 style="font-size:14px;${invHtml ? "margin-top:8px" : ""}">Yeni Sur Parçası İnşa Et</h3>
      ${newBuildHtml}
    `;

    body.querySelectorAll("[data-place-inv]").forEach((btn) => {
      btn.onclick = () => {
        const [kind, lvStr] = btn.dataset.placeInv.split("|");
        const lv = +lvStr;
        const cnt = (city.wallInventory || []).filter((x) => x.kind === kind && (x.level || 1) === lv).length;
        closeAllModals();
        startEditMode({ kind: "placeInv", wallKind: kind, level: lv, rot: 0, availCount: cnt });
      };
    });
    body.querySelectorAll("[data-place-new]").forEach((btn) => {
      btn.onclick = () => {
        const kind = btn.dataset.placeNew;
        closeAllModals();
        startEditMode({ kind: "placeNew", wallKind: kind, level: 1, rot: 0, cost: WALL_BUILD_COST[kind] });
      };
    });
    body.querySelectorAll("[data-thumb-for]").forEach((th) => {
      th.onclick = () => {
        const targetBtn = $("#" + th.dataset.thumbFor);
        if (targetBtn && !targetBtn.disabled) targetBtn.click();
      };
    });
  } else {
    // Arazi sekmesi: yalnızca ağaç kaldırma; yeni parsel satın alma kapalı.
    const removedCount = (city.removedTrees || []).length;
    body.innerHTML = `
      <div class="item-card">
        <div class="item-info">
          <div class="item-title">Ağaç Kaldırma <span class="badge">${removedCount} Ağaç Kaldırıldı</span></div>
          <div class="item-desc">Kale sahnesinde herhangi bir ağaca doğrudan tıklayarak "Ağacı Kaldır" işlemini açabilirsiniz. Kaldırılan ağacın yeri anında boşalır ve oraya duvar yerleştirebilirsiniz.</div>
        </div>
      </div>
    `;


  }
}

$("#buildTabs").onclick = (e) => {
  const t = e.target.closest(".tab");
  if (!t) return;
  activeBuildTab = t.dataset.btab;
  renderBuildModal();
};

// ---- 6 & 7. DÜZENLEME MODU, DUVAR YERLEŞTİRME, SÜRÜKLEYEREK HAT ÇİZME, GENİŞLETME VE AĞAÇ KALDIRMA
function startEditMode(cfg) {
  if (cfg && cfg.kind === "expand") return false;
  const city = cityObj();
  if (!city) return false;
  // İşlem katmanında yerleşik duvar taşımayı kesin olarak engelle!
  if (!cfg || cfg.kind === "moveWall") {
    toast("Yerleştirilmiş duvarlar taşınamaz.");
    return false;
  }
  selectedWallId = null;
  selectedTreeId = null;
  NATURE.highlightTree(null);
  editMode = cfg;
  clearGhost();
  TERRAIN.hideExpandOverlays();

  if (cfg.kind === "placeNew" || cfg.kind === "placeInv") {
    TERRAIN.setEditGridVisible(true, city);
  } else if (cfg.kind === "moveDefense") {
    TERRAIN.setEditGridVisible(false);
  }
  updateWallSelectionVisual(city);
  renderEditBar();
  return true;
}

function cancelEditMode(silent) {
  const city = cityObj();
  editMode = null;
  dragWallStart = null;
  dragWallCells = [];
  clearGhost();
  TERRAIN.setEditGridVisible(false);
  TERRAIN.hideExpandOverlays();
  if (city && !silent) {
    updateWallSelectionVisual(city);
    renderContextBar();
  } else {
    renderContextBar();
  }
}
window.cancelEditMode = cancelEditMode;

function commitWallPlacementCells(cells) {
  const city = cityObj();
  if (!city || !editMode || !cells.length) return false;

  // İşlem katmanında yerleşik duvarın koordinat değişimini kesin olarak reddet!
  if (editMode.kind === "moveWall") {
    cancelEditMode();
    toast("Yerleştirilmiş duvarlar taşınamaz.");
    return false;
  }

  let placed = 0;
  let lastReason = "";
  let gateTouched = false;

  for (const cell of cells) {
    const rot = editMode.rot || 0;
    const check = canPlacePieceAt(city, editMode.wallKind, cell.gx, cell.gz, rot, null);
    if (!check.ok) {
      lastReason = check.reason;
      continue;
    }

    if (editMode.kind === "placeInv") {
      const idx = (city.wallInventory || []).findIndex(
        (x) => x.kind === editMode.wallKind && (x.level || 1) === (editMode.level || 1)
      );
      if (idx < 0) { lastReason = "Envanterde bu parçadan kalmadı."; break; }
      city.wallInventory.splice(idx, 1);
      city.walls.push({
        id: "w_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        kind: editMode.wallKind,
        gx: cell.gx,
        gz: cell.gz,
        rot,
        level: CFG.clampCombatLevel(editMode.level),
        defenders: [],
        equip: []
      });
      placed++;
      if (editMode.wallKind === "gate") gateTouched = true;
    } else if (editMode.kind === "placeNew") {
      const cost = editMode.cost || WALL_BUILD_COST[editMode.wallKind];
      if (!spendCityGold(cost)) {
        lastReason = `Bu kalenin hazinesi yetersiz (Eksik: ${fmt(missingGold(cost))} Altın).`;
        break;
      }
      city.walls.push({
        id: "w_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        kind: editMode.wallKind,
        gx: cell.gx,
        gz: cell.gz,
        rot,
        level: 1,
        defenders: [],
        equip: []
      });
      placed++;
      if (editMode.wallKind === "gate") gateTouched = true;
    }
  }

  if (placed > 0) {
    if (gateTouched) rebuildCastle(city, S.p);
    else rebuildWallsOnly(city);
    save();
    toast(`${placed} adet ${WALL_NAMES[editMode.wallKind]} yerleştirildi.`);
    if (editMode.kind === "placeInv") {
      const rem = (city.wallInventory || []).filter(
        (x) => x.kind === editMode.wallKind && (x.level || 1) === (editMode.level || 1)
      ).length;
      editMode.availCount = rem;
      if (rem <= 0) cancelEditMode();
      else renderEditBar();
    } else if (editMode.wallKind !== "wall") {
      cancelEditMode();
    } else {
      renderEditBar();
    }
  } else if (lastReason) {
    toast(lastReason);
  }
}
window.commitWallPlacementCells = commitWallPlacementCells;

// Yerleştirilmiş duvarlar sabittir: işlem katmanında koordinat değiştirme ve envantere alma engellidir!
function movePlacedWall() {
  toast("Yerleştirilmiş duvarlar taşınamaz.");
  return false;
}
window.movePlacedWall = movePlacedWall;

function rotateSelectedWall() {
  toast("Yerleştirilmiş duvarlar sabittir; yeni parçaları yerleştirmeden önce R ile döndürebilirsiniz.");
  return false;
}
window.rotateSelectedWall = rotateSelectedWall;

function storeSelectedWallToInventory() {
  toast("Yerleştirilmiş duvarlar envantere alınamaz.");
  return false;
}
window.storeSelectedWallToInventory = storeSelectedWallToInventory;

function syncOwnedGuardLevels(type) {
  const lv = getUnitLevel(type);
  for (const ck of Object.keys(S.own || {})) {
    const c = S.cs[ck];
    if (!c) continue;
    for (const b of c.bastions || []) if (b && b.unitType === type) b.level = lv;
    for (const w of c.walls || []) for (const df of w.defenders || []) if (df && df.unitType === type) df.level = lv;
  }
}

function upgradeSelectedWall() {
  const city = cityObj();
  if (!city || !selectedWallId) return;
  const wall = city.walls.find((w) => w.id === selectedWallId);
  if (!wall) return;
  const status = wallUpgradeStatus(city, wall);
  if (!status.ok) { if (!status.max) toast(status.reason); return; }
  const lv = status.lv;
  const cost = 120 * lv;
  const miss = missingGold(cost);
  if (miss > 0) {
    toast(`Hazine yetersiz! Eksik: ${fmt(miss)} Altın (${cityNameOf(S.cur)} Hazinesi)`);
    return;
  }
  if (!spendCityGold(cost)) return;
  wall.level = status.target;
  rebuildWallsOnly(city);
  save();
  toast(`${WALL_NAMES[wall.kind]} Seviye ${wall.level} oldu.`);
  renderContextBar();
}

// ---- Bağlamsal Alt Çubuk (Duvar 5 eylem, Ağaç Kaldır, Düzenleme / Genişletme onayı)
function renderEditBar() {
  renderContextBar();
}
window.renderEditBar = renderEditBar;

function renderContextBar() {
  const bar = $("#ctxBar");
  if (!bar) return;
  if (!S || mode !== "castle") {
    bar.classList.remove("on");
    bar.innerHTML = "";
    return;
  }
  const city = cityObj();
  if (!city) return;

  if (editMode) {
    if (editMode.kind === "expand") { cancelEditMode(); return; }

    if (editMode.kind === "moveDefense") {
      bar.innerHTML = `
        <div class="ctx-label">Savunmayı Taşı</div>
        <div class="ctx-sub">Hedef sur veya kuleye tıklayın.</div>
        <button class="btn btn-ghost" id="ctxCancel">İptal</button>
      `;
      bar.classList.add("on");
      $("#ctxCancel").onclick = () => cancelEditMode();
      return;
    }

    const label =
      editMode.kind === "moveWall"
        ? `${WALL_NAMES[editMode.wallKind]} Taşı`
        : editMode.kind === "placeInv"
        ? `Envanterden ${WALL_NAMES[editMode.wallKind]} (Sv.${editMode.level}) · Kalan: ${editMode.availCount}`
        : `Yeni ${WALL_NAMES[editMode.wallKind]} (${fmt(editMode.cost)} Altın · Hazine: ${fmt(cityGold())})`;

    const dirs = ["Güney", "Doğu", "Kuzey", "Batı"];
    bar.innerHTML = `
      <div>
        <div class="ctx-label">${label}</div>
        <div class="ctx-sub">Yön: <b>${dirs[editMode.rot || 0]}</b> · ${
          editMode.wallKind === "wall" && editMode.kind !== "moveWall"
            ? "Sürükleyerek sur hattı çizebilirsiniz."
            : "Yerleştirmek için zemine tıklayın."
        }</div>
      </div>
      <button class="btn btn-ghost" id="ctxRot">Döndür (R)</button>
      <button class="btn btn-danger" id="ctxCancel">İptal</button>
    `;
    bar.classList.add("on");
    $("#ctxRot").onclick = () => {
      editMode.rot = ((editMode.rot || 0) + 1) % 4;
      renderEditBar();
    };
    $("#ctxCancel").onclick = () => cancelEditMode();
    return;
  }

  if (selectedWallId) {
    const wall = city.walls.find((w) => w.id === selectedWallId);
    if (!wall) { selectedWallId = null; bar.classList.remove("on"); return; }
    const lv = CFG.clampCombatLevel(wall.level);
    const isMaxWall = lv >= CFG.MAX_COMBAT_LEVEL;
    const upCost = 120 * lv;
    const miss = missingGold(upCost);
    const defCnt = (wall.defenders || []).length;
    const wCheck = wallUpgradeStatus(city, wall);
    const wLocked = !wCheck.ok || miss > 0;
    bar.innerHTML = `
      <div>
        <div class="ctx-label">${WALL_NAMES[wall.kind]} · Seviye ${lv}</div>
        <div class="ctx-sub">Dayanıklılık: ${CASTLE.wallMaxHp(wall)} HP · Hazine: ${fmt(cityGold())} Altın</div>
        ${!wCheck.ok && !wCheck.max ? `<div class="ctx-sub miss-txt">${wCheck.reason}</div>` : ""}
      </div>
      <button class="btn btn-sm btn-gold ${wLocked ? "off" : ""}" id="wActUp" ${wLocked ? "disabled" : ""} title="${!wCheck.ok ? wCheck.reason : miss > 0 ? "Eksik: " + fmt(miss) + " Altın" : ""}">${isMaxWall ? "En Yüksek Seviye (10/10)" : `Yükselt (${fmt(upCost)})`}</button>
      <button class="btn btn-sm" id="wActDef">Savunma</button>
    `;
    bar.classList.add("on");
    $("#wActUp").onclick = () => upgradeSelectedWall();
    $("#wActDef").onclick = () => openDefenseModal(wall.id);
    return;
  }

  if (selectedTreeId) {
    bar.innerHTML = `
      <div>
        <div class="ctx-label">Doğal Ağaç</div>
        <div class="ctx-sub">Kaldırılan ağacın yeri anında duvar ve yapılaşmaya açılır.</div>
      </div>
      <button class="btn btn-gold" id="bRemoveTree">Ağacı Kaldır</button>
      <button class="btn btn-ghost" id="bCancelTree">Kapat</button>
    `;
    bar.classList.add("on");
    $("#bRemoveTree").onclick = () => {
      NATURE.removeTree(city, selectedTreeId);
      selectedTreeId = null;
      if (typeof rebuildNavForCity === "function") rebuildNavForCity(city);
      save();
      toast("Ağaç kaldırıldı. Alan duvar yerleştirilmeye hazır.");
      renderContextBar();
    };
    $("#bCancelTree").onclick = () => {
      selectedTreeId = null;
      NATURE.highlightTree(null);
      renderContextBar();
    };
    return;
  }

  bar.classList.remove("on");
  bar.innerHTML = "";
}
window.renderContextBar = renderContextBar;

// ---- 7B. SUR SAVUNMASINI YÖNET PENCERESİ
// Bölüm 27.3: Düz duvarlarda asker yuvası YOKTUR; muhafız ataması yalnızca 4 yuvarlak köşe burcundan yapılır!
function wallSlotLimits(wall) {
  return { soldiers: 0 };
}

function openDefenseModal(wallId) {
  const city = cityObj();
  if (!city) return;
  const wall = city.walls.find((w) => w.id === wallId);
  if (!wall) return;
  defenseModalWallId = wallId;
  closeAllModals();
  show("#modalDefense", 1);
  renderDefenseModal();
}

function renderDefenseModal() {
  const city = cityObj();
  if (!city || !defenseModalWallId) return;
  const wall = city.walls.find((w) => w.id === defenseModalWallId);
  if (!wall) { show("#modalDefense", 0); return; }

  cleanCityEquipment(city);
  const limits = wallSlotLimits(wall);
  const defs = wall.defenders || [];

  $("#defTitle").textContent = `${WALL_NAMES[wall.kind]} (Sv.${wall.level || 1}) · Savunmayı Yönet`;
  $("#defTreasury").innerHTML = treasuryBannerHtml();

  // 1. Atanmış askerler
  const assignedSoldiersHtml = defs.length
    ? defs
        .map((df) => {
          const st = getUnitStats(df.unitType, getUnitLevel(df.unitType));
          const rule = unitUpgradeStatus(df.unitType, city);
          const miss = missingGold(st.upgradeCost);
          return `
          <div class="item-card">
            <div class="item-info">
              <div class="item-title">${UNIT_SVG[df.unitType]} ${st.n} <span class="badge">Sv.${st.lv}</span></div>
              <div class="item-desc">Saldırı ${st.a} · Savunma ${st.d} · Can ${st.h}</div>
            </div>
            <div class="item-act">
              ${!rule.ok ? `<button class="btn btn-sm off" disabled>${rule.reason}</button>` : `<button class="btn btn-sm btn-gold ${miss > 0 ? "off" : ""}" data-def-up-u="${df.unitType}">Yükselt (${fmt(st.upgradeCost)})</button>`}
              <button class="btn btn-sm btn-ghost" data-def-mv="defender|${df.id}">Taşı</button>
              <button class="btn btn-sm btn-danger" data-def-ret="defender|${df.id}">Geri Al</button>
            </div>
          </div>`;
        })
        .join("")
    : `<div class="item-desc">Bu surda henüz atanmış asker yok.</div>`;

  // 3. Garnizondan asker ata
  const assignTroopHtml = `<div class="item-desc">Asker muhafız ataması yalnızca 4 yuvarlak köşe burcunda yapılır. <button class="btn btn-sm btn-ghost" id="bJumpBastions" style="margin-left:6px">4 Köşe Burcunu Yönet</button></div>`;

  const body = $("#defBody");
  body.innerHTML = `
    <h3 style="font-size:14px">Surdaki Askerler (${defs.length}/${limits.soldiers})</h3>
    ${assignedSoldiersHtml}
    ${assignTroopHtml}
  `;

  const jb = $("#bJumpBastions");
  if (jb) jb.onclick = () => openBastionsModal();

  body.querySelectorAll("[data-assign-u]").forEach((btn) => {
    btn.onclick = () => {
      const t = btn.dataset.assignU;
      if ((city.ut[t] || 0) <= 0 || wall.defenders.length >= limits.soldiers) return;
      city.ut[t]--;
      if (S.ut) S.ut[t] = city.ut[t];
      wall.defenders.push({ id: "df_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5), unitType: t, level: getUnitLevel(t) });
      rebuildWallsOnly(city);
      spawnNpcs();
      updateArmyBox(); // Toplam asker değişmez!
      save();
      renderDefenseModal();
      renderContextBar();
    };
  });

  body.querySelectorAll("[data-def-ret]").forEach((btn) => {
    btn.onclick = () => {
      const [kind, id] = btn.dataset.defRet.split("|");
      if (kind === "defender") {
        const i = wall.defenders.findIndex((x) => x.id === id);
        if (i >= 0) {
          const [df] = wall.defenders.splice(i, 1);
          city.ut[df.unitType] = (city.ut[df.unitType] || 0) + 1;
          if (S.ut) S.ut[df.unitType] = city.ut[df.unitType];
        }
      } else return;
      rebuildWallsOnly(city);
      spawnNpcs();
      updateArmyBox();
      save();
      renderDefenseModal();
      renderContextBar();
    };
  });

  body.querySelectorAll("[data-def-up-u]").forEach((btn) => {
    btn.onclick = () => {
      const t = btn.dataset.defUpU;
      const rule = unitUpgradeStatus(t);
      if (!rule.ok) { toast(rule.reason); return; }
      const st = getUnitStats(t);
      if (!spendCityGold(st.upgradeCost)) { toast("Hazine yetersiz."); return; }
      S.unitLevels[t] = CFG.clampCombatLevel(st.lv + 1);
      syncOwnedGuardLevels(t);
      save();
      toast(`${UT[t].n} Seviye ${S.unitLevels[t]} oldu.`);
      renderDefenseModal();
    };
  });

  body.querySelectorAll("[data-def-mv]").forEach((btn) => {
    btn.onclick = () => {
      const [itemKind, itemId] = btn.dataset.defMv.split("|");
      show("#modalDefense", 0);
      startEditMode({ kind: "moveDefense", fromWallId: wall.id, itemKind, itemId });
    };
  });

}

function completeMoveDefense(targetWallId) {
  const city = cityObj();
  if (!city || !editMode || editMode.kind !== "moveDefense") return;
  const srcWall = city.walls.find((w) => w.id === editMode.fromWallId);
  const dstWall = city.walls.find((w) => w.id === targetWallId);
  if (!srcWall || !dstWall || srcWall.id === dstWall.id) {
    toast("Farklı bir sur veya kule seçin.");
    return;
  }
  const lim = wallSlotLimits(dstWall);
  if (editMode.itemKind === "defender") {
    if ((dstWall.defenders || []).length >= lim.soldiers) { toast("Hedef surun asker yuvası dolu."); return; }
    const i = srcWall.defenders.findIndex((x) => x.id === editMode.itemId);
    if (i >= 0) {
      const [item] = srcWall.defenders.splice(i, 1);
      dstWall.defenders.push(item);
    }
  } else { cancelEditMode(true); return; }
  cancelEditMode(true);
  selectedWallId = dstWall.id;
  rebuildWallsOnly(city);
  save();
  toast("Savunma öğesi taşındı.");
  renderContextBar();
}
window.completeMoveDefense = completeMoveDefense;

// ---- 8. BİRLİKLER PENCERESİ (Yiyeceksiz Eğitim Kuyruğu + Birlik Yükseltme)
function openUnitsModal(tab) {
  if (!S) return;
  if (mode === "map") returnToCastle(true);
  if (mode !== "castle") return;
  const city = cityObj();
  if (!cityHasReadyBarracks(city)) {
    showTopNotice(typeof I18N !== "undefined" ? I18N.t("need_barracks") : "Önce bir kışla inşa et!");
    return;
  }
  if (tab) activeUnitTab = tab;
  closeAllModals();
  show("#modalUnits", 1);
  renderUnitsModal();
  updateTopBar();
}

function trainUnitTime(type) {
  return typeof CFG !== "undefined" ? CFG.trainDurationForUnit(type) : ((UT[type] && UT[type].tSec) || 7);
}

function unitPortraitHtml(type, locked = false, small = false) {
  const src = typeof CFG !== "undefined" && CFG.UNIT_PORTRAITS[type];
  if (!src) return `<div class="unit-portrait ${locked ? "locked" : ""} ${small ? "portrait-sm" : ""}">${UNIT_SVG[type] || ""}</div>`;
  const alt = (UT[type] && UT[type].n) || type;
  return `<div class="unit-portrait ${locked ? "locked" : ""} ${small ? "portrait-sm" : ""}"><img src="${src}" alt="${alt}" loading="lazy" onerror="this.style.display='none'"></div>`;
}

function startTraining(type, qty) {
  const city = cityObj();
  if (!city) return false;
  const k = type === "kilic" ? "topcu" : type;
  const u = UT[k];
  if (!u) return false;
  const q = Math.max(1, Math.floor(qty || 1));
  const curKl = (city.b || []).some((b) => b.t === "kisla") ? Math.max(0, city.kl || 0) : 0;
  if (curKl < 1) {
    if (typeof showTopNotice === "function") showTopNotice("Önce bir kışla inşa et!");
    else toast("Önce bir kışla inşa et!");
    return false;
  }
  if (u.lv > curKl) {
    toast(`Kışla Seviye ${u.lv} gerekli.`);
    return false;
  }
  // Bölüm 6: Kapasite kontrolü (onay anında doğrula; kuyruğa girince alan ayır!)
  const brk = getCityArmyBreakdown(city, S.cur);
  const unitCap = CFG.UNIT_CAP[k] || 1;
  const needCap = q * unitCap;
  const availCap = brk.maxCapacity - brk.usedCapacity;
  if (needCap > availCap) {
    toast(`Ordu kapasitesi yetersiz! Kalan kapasite: ${Math.max(0, availCap)}, gereken: ${needCap}.`);
    return false;
  }
  // YİYECEK KONTROLÜ TAMAMEN KALDIRILDI!
  const miss = missingCostEntries(u.c, q);
  if (miss.length > 0) {
    toast("Kaynak yetersiz! Eksik: " + miss.map((m) => `${fmt(m.diff)} ${RN[m.k] || m.k}`).join(", "));
    return false;
  }
  spendResourceCost(u.c, q);
  const perSec = trainUnitTime(k);
  city.trainQueue = city.trainQueue || [];
  city.trainQueue.push({
    id: "tq_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
    type: k,
    count: q,
    perSec,
    remaining: perSec,
    unitCostObj: { ...u.c }
  });
  updateArmyBox();
  save();
  toast(`${q} ${u.n} eğitim kuyruğuna eklendi (${fmt(q * perSec)} sn).`);
  renderUnitsModal();
  return true;
}

function finalizeTrainedUnitsForCity(city, cityKey, animateNew) {
  const isWatched = !!(cityKey === S.cur && mode === "castle");
  const changed = reconcileBastions(city, cityKey, { instant: !isWatched, animateNew: isWatched && !!animateNew });
  if (isWatched && !changed) {
    syncPeaceCastleUnits(city, cityKey, { animateNew: !!animateNew });
  }
}

let _lastQueueDomTick = 0;
function tickTrainingQueues(dt) {
  if (!S || !S.cs) return;
  let anyCompleted = false;
  let activeCityCompleted = false;
  let activeQueueTicked = false;

  for (const k of Object.keys(S.own || {})) {
    const city = S.cs[k];
    if (!city || !city.trainQueue || !city.trainQueue.length) continue;
    const head = city.trainQueue[0];
    head.remaining -= dt;
    if (k === S.cur) activeQueueTicked = true;

    let cityCompletedCount = 0;
    while (city.trainQueue.length && city.trainQueue[0].remaining <= 0) {
      const item = city.trainQueue[0];
      const carry = -item.remaining;
      city.ut[item.type] = (city.ut[item.type] || 0) + 1;
      if (k === S.cur && S.ut) S.ut[item.type] = city.ut[item.type];
      item.count--;
      anyCompleted = true;
      cityCompletedCount++;
      if (k === S.cur) activeCityCompleted = true;

      if (item.count <= 0) {
        city.trainQueue.shift();
        if (city.trainQueue.length) city.trainQueue[0].remaining -= carry;
      } else {
        item.remaining = item.perSec - carry;
      }
    }
    if (cityCompletedCount > 0) {
      finalizeTrainedUnitsForCity(city, k, true);
    }
  }

  if (anyCompleted) {
    if (activeCityCompleted && mode === "castle") {
      updateArmyBox();
      if ($("#modalUnits").classList.contains("on")) {
        updateUnitsModalLiveCounters();
      }
    }
    save();
  } else if (activeQueueTicked && mode === "castle" && $("#modalUnits").classList.contains("on") && activeUnitTab === "train") {
    const now = performance.now();
    if (now - _lastQueueDomTick > 180) {
      _lastQueueDomTick = now;
      updateTrainQueueProgressDom();
    }
  }
}
window.tickTrainingQueues = tickTrainingQueues;

function updateUnitsModalLiveCounters() {
  const city = cityObj();
  if (!city) return;
  const brk = getCityArmyBreakdown(city, S.cur);
  const capEl = $("#unitsCapBanner");
  if (capEl) capEl.textContent = `Ordu kapasitesi ${fmt(brk.usedCapacity)} / ${fmt(brk.maxCapacity)}`;
  $("#unitsTreasury").innerHTML = `${treasuryBannerHtml()} · <b id="unitsCapBanner">Ordu kapasitesi ${fmt(brk.usedCapacity)} / ${fmt(brk.maxCapacity)}</b>`;
  updateTrainQueueProgressDom();
  for (const t of UTK) {
    const bEl = document.querySelector(`[data-owned-badge="${t}"]`);
    if (bEl) {
      const r = brk.byType[t];
      bEl.textContent = UT[t].crew > 1
        ? `Bu kale: ${fmt(r.free + r.bastion)} takım (${fmt((r.free + r.bastion) * UT[t].crew)} kişi · ${r.bastion} sur)`
        : `Bu kale: ${fmt(r.free + r.bastion)} (${r.bastion} sur, ${r.free} serbest)`;
    }
  }
}

function instantFinishQueueItem(queueId) {
  const city = cityObj();
  if (!city || !city.trainQueue || !city.trainQueue.length) return false;
  const idx = city.trainQueue.findIndex((x) => x.id === queueId);
  if (idx < 0) return false;
  const item = city.trainQueue[idx];
  const remCount = Math.max(0, Math.floor(item.count || 0));
  if (remCount <= 0) return false;
  const fee = remCount * CFG.finishFeeForUnit(item.type);
  if (!spendCityGold(fee)) {
    toast("Hemen bitirmek için yeterli altın yok.");
    return false;
  }
  city.trainQueue.splice(idx, 1);
  city.ut[item.type] = (city.ut[item.type] || 0) + remCount;
  if (S.ut) S.ut[item.type] = city.ut[item.type];
  finalizeTrainedUnitsForCity(city, S.cur, true);
  updateArmyBox();
  save();
  toast(`${remCount} ${UT[item.type].n} hemen tamamlandı (-${fmt(fee)} Altın).`);
  renderUnitsModal();
  return true;
}

function instantFinishAllQueue() {
  const city = cityObj();
  if (!city || !city.trainQueue || !city.trainQueue.length) return false;
  let totalFee = 0;
  for (const item of city.trainQueue) {
    totalFee += Math.max(0, Math.floor(item.count || 0)) * CFG.finishFeeForUnit(item.type);
  }
  if (totalFee <= 0 || !spendCityGold(totalFee)) {
    toast("Tümünü bitirmek için yeterli altın yok.");
    return false;
  }
  let finishedCount = 0;
  while (city.trainQueue.length) {
    const item = city.trainQueue.shift();
    const c = Math.max(0, Math.floor(item.count || 0));
    if (c > 0) {
      city.ut[item.type] = (city.ut[item.type] || 0) + c;
      if (S.ut) S.ut[item.type] = city.ut[item.type];
      finishedCount += c;
    }
  }
  finalizeTrainedUnitsForCity(city, S.cur, true);
  updateArmyBox();
  save();
  toast(`Tüm eğitimler (${finishedCount} birlik) hemen tamamlandı (-${fmt(totalFee)} Altın).`);
  renderUnitsModal();
  return true;
}

function updateTrainQueueProgressDom() {
  const city = cityObj();
  const box = $("#trainQueueList");
  if (!city || !box) return;
  const q = city.trainQueue || [];
  const totEl = $("#queueTotalTime");
  if (!q.length) {
    if (totEl) totEl.innerHTML = "";
    box.innerHTML = `<div class="item-desc">Aktif eğitim kuyruğu boş.</div>`;
    return;
  }
  const bal = cityGold();
  const totalRemSec = q.reduce((s, it, idx) => s + (idx === 0 ? Math.max(0, it.remaining) + Math.max(0, it.count - 1) * it.perSec : it.count * it.perSec), 0);
  const totalFinishFee = q.reduce((s, it) => s + Math.max(0, it.count) * CFG.finishFeeForUnit(it.type), 0);
  const finishAllLabel = typeof I18N !== "undefined" ? I18N.t("finish_all") : "Tümünü Bitir";
  const finishOneLabel = typeof I18N !== "undefined" ? I18N.t("finish_now") : "Hemen Bitir";
  if (totEl) {
    totEl.innerHTML = `Toplam kalan: ${Math.ceil(totalRemSec)} sn <button class="btn btn-sm btn-gold ${bal < totalFinishFee ? "off" : ""}" id="bFinishAllQ" ${bal < totalFinishFee ? "disabled" : ""}>${finishAllLabel} (${fmt(totalFinishFee)} Altın)</button>`;
    const fAll = $("#bFinishAllQ");
    if (fAll) fAll.onclick = instantFinishAllQueue;
  }
  box.innerHTML = q
    .map((item, idx) => {
      const pct = idx === 0 ? Math.max(0, Math.min(100, (1 - item.remaining / item.perSec) * 100)) : 0;
      const itemTotalRem = idx === 0 ? Math.max(0.1, item.remaining) + Math.max(0, item.count - 1) * item.perSec : item.count * item.perSec;
      const fee = Math.max(0, item.count) * CFG.finishFeeForUnit(item.type);
      const uName = typeof I18N !== "undefined" ? I18N.unitName(item.type, UT[item.type].n) : UT[item.type].n;
      return `
      <div class="queue-row">
        <span><b>${uName}</b> ×${item.count}</span>
        <div class="prog-bar"><div class="prog-fill" style="width:${pct.toFixed(1)}%"></div></div>
        <span>${idx === 0 ? Math.max(0.1, item.remaining).toFixed(1) + " sn" : "Sırada"} (${Math.ceil(itemTotalRem)} sn)</span>
        <button class="btn btn-sm btn-gold ${bal < fee ? "off" : ""}" data-qfinish="${item.id}" ${bal < fee ? "disabled" : ""}>${finishOneLabel} (${fmt(fee)})</button>
        <button class="btn btn-sm btn-ghost" data-qcancel="${item.id}">İptal</button>
      </div>`;
    })
    .join("");
  box.querySelectorAll("[data-qfinish]").forEach((btn) => {
    btn.onclick = () => instantFinishQueueItem(btn.dataset.qfinish);
  });
  box.querySelectorAll("[data-qcancel]").forEach((btn) => {
    btn.onclick = () => {
      const i = city.trainQueue.findIndex((x) => x.id === btn.dataset.qcancel);
      if (i >= 0) {
        const [rem] = city.trainQueue.splice(i, 1);
        const cObj = rem.unitCostObj || (UT[rem.type] ? UT[rem.type].c : { altin: rem.unitCost || 0 });
        refundResourceCost(cObj, rem.count);
        updateArmyBox();
        save();
        toast("Eğitim iptal edildi, ücret ve kapasite serbest bırakıldı.");
        renderUnitsModal();
      }
    };
  });
}

function renderUnitsModal() {
  const city = cityObj();
  if (!city) return;
  const brk = getCityArmyBreakdown(city, S.cur);
  const availCap = Math.max(0, brk.maxCapacity - brk.usedCapacity);
  $("#unitsTreasury").innerHTML = `${treasuryBannerHtml()} · <b id="unitsCapBanner">Ordu kapasitesi ${fmt(brk.usedCapacity)} / ${fmt(brk.maxCapacity)}</b>`;

  document.querySelectorAll("#unitTabs .tab").forEach((b) => {
    b.classList.toggle("on", b.dataset.utab === activeUnitTab);
  });

  const body = $("#unitsBody");
  const bal = cityGold();

  if (activeUnitTab === "train") {
    const kl = Math.max(0, city.kl || 0);
    const cardsHtml = UTK.map((t) => {
      const st = getUnitStats(t);
      const locked = st.unlockLv > kl;
      const qty = Math.max(1, trainQty[t] || 1);
      const unitCap = st.cap || 1;
      const batchCap = qty * unitCap;
      const batchSec = qty * st.tSec;
      const maxByCap = Math.floor(availCap / unitCap);
      let maxByRes = 999;
      for (const rk of Object.keys(st.c)) {
        if (rk === "yiyecek" || !st.c[rk]) continue;
        maxByRes = Math.min(maxByRes, Math.floor(resBalance(rk) / st.c[rk]));
      }
      const maxTrainable = Math.max(0, Math.min(99, maxByCap, maxByRes));
      const missEntries = missingCostEntries(st.c, qty);
      const capExceeded = batchCap > availCap;
      const cantAfford = missEntries.length > 0 || capExceeded;
      const missTxt = [
        ...missEntries.map((m) => `${fmt(m.diff)} ${RN[m.k] || m.k}`),
        ...(capExceeded ? [`${batchCap - availCap} kapasite`] : [])
      ].join(", ");
      const r = brk.byType[t];
      const crewNote = st.crew > 1 ? ` · 1 takım = ${st.crew} personel, ${unitCap} kapasite` : ` · ${unitCap} kapasite`;
      const ownedBadge = st.crew > 1
        ? `Bu kale: ${fmt(r.free + r.bastion)} takım (${fmt((r.free + r.bastion) * st.crew)} kişi · ${r.bastion} sur)`
        : `Bu kale: ${fmt(r.free + r.bastion)} (${r.bastion} sur, ${r.free} serbest)`;

      return `
      <div class="item-card" data-unit-card="${t}">
        ${unitPortraitHtml(t, locked, false)}
        <div class="item-info">
          <div class="item-title">${st.n} <span class="badge">Sv.${st.lv}</span> <span class="badge" data-owned-badge="${t}">${ownedBadge}</span></div>
          <div class="item-desc">Saldırı ${st.a} · Savunma ${st.d} · Can ${st.h} · Birim süresi: <b>${st.tSec} sn</b>${crewNote}</div>
          <div class="item-meta" data-meta-for="${t}">
            ${
              locked
                ? `<span class="miss-txt">Kilitli · Kışla Seviye ${st.unlockLv} gerekli</span>`
                : `Maliyet: <b>${formatCostObj(st.c, qty)}</b> · Alan: <b>${batchCap} kap.</b> · Süre: <b>${batchSec} sn</b> · En fazla: <b>${maxTrainable}</b>${
                    cantAfford ? `<span class="miss-txt">Eksik: ${missTxt}</span>` : ""
                  }`
            }
          </div>
        </div>
        <div class="item-act">
          ${
            locked
              ? `<button class="btn off" disabled>Kilitli</button>`
              : `
              <div class="qty-ctrl">
                <button data-qdec="${t}" aria-label="Azalt">−</button>
                <span id="qv_${t}">${qty}</span>
                <button data-qinc="${t}" aria-label="Artır">+</button>
              </div>
              <button class="btn btn-sm btn-ghost" data-qadd5="${t}">+5</button>
              <button class="btn btn-gold ${cantAfford ? "off" : ""}" data-train="${t}">Eğit</button>`
          }
        </div>
      </div>`;
    }).join("");

    body.innerHTML = `
      <div class="queue-box">
        <div class="queue-title">
          <span>Eğitim Kuyruğu (${cityNameOf(S.cur)})</span>
          <span id="queueTotalTime"></span>
        </div>
        <div id="trainQueueList"></div>
      </div>
      ${cardsHtml}
    `;
    updateTrainQueueProgressDom();

    // Bölüm 1: Eğitim adedi değişirken görseli yeniden üretmeden yalnızca ilgili satırın sayı/maliyet metnini güncelle!
    const refreshRowQty = (t) => {
      const qty = Math.max(1, trainQty[t] || 1);
      const qv = $("#qv_" + t);
      if (qv) qv.textContent = String(qty);
      const st = getUnitStats(t);
      const curBrk = getCityArmyBreakdown(city, S.cur);
      const curAvailCap = Math.max(0, curBrk.maxCapacity - curBrk.usedCapacity);
      const batchCap = qty * (st.cap || 1);
      const batchSec = qty * st.tSec;
      const maxByCap = Math.floor(curAvailCap / (st.cap || 1));
      let maxByRes = 999;
      for (const rk of Object.keys(st.c)) {
        if (rk === "yiyecek" || !st.c[rk]) continue;
        maxByRes = Math.min(maxByRes, Math.floor(resBalance(rk) / st.c[rk]));
      }
      const maxTrainable = Math.max(0, Math.min(99, maxByCap, maxByRes));
      const missEntries = missingCostEntries(st.c, qty);
      const capExceeded = batchCap > curAvailCap;
      const cantAfford = missEntries.length > 0 || capExceeded;
      const missTxt = [
        ...missEntries.map((m) => `${fmt(m.diff)} ${RN[m.k] || m.k}`),
        ...(capExceeded ? [`${batchCap - curAvailCap} kapasite`] : [])
      ].join(", ");
      const meta = body.querySelector(`[data-meta-for="${t}"]`);
      if (meta) {
        meta.innerHTML = `Maliyet: <b>${formatCostObj(st.c, qty)}</b> · Alan: <b>${batchCap} kap.</b> · Süre: <b>${batchSec} sn</b> · En fazla: <b>${maxTrainable}</b>${
          cantAfford ? `<span class="miss-txt">Eksik: ${missTxt}</span>` : ""
        }`;
      }
      const trainBtn = body.querySelector(`[data-train="${t}"]`);
      if (trainBtn) trainBtn.classList.toggle("off", cantAfford);
    };

    body.querySelectorAll("[data-qdec]").forEach((b) => {
      b.onclick = () => { const t = b.dataset.qdec; trainQty[t] = Math.max(1, (trainQty[t] || 1) - 1); refreshRowQty(t); };
    });
    body.querySelectorAll("[data-qinc]").forEach((b) => {
      b.onclick = () => { const t = b.dataset.qinc; trainQty[t] = Math.min(99, (trainQty[t] || 1) + 1); refreshRowQty(t); };
    });
    body.querySelectorAll("[data-qadd5]").forEach((b) => {
      b.onclick = () => { const t = b.dataset.qadd5; trainQty[t] = Math.min(99, (trainQty[t] || 1) + 5); refreshRowQty(t); };
    });
    body.querySelectorAll("[data-train]").forEach((b) => {
      b.onclick = () => startTraining(b.dataset.train, trainQty[b.dataset.train] || 1);
    });
  } else {
    // Birlik Yükselt sekmesi (Bölüm 1: AYNI statik portreler + Bölüm 27.1 gerçek can/hasar artışı!)
    body.innerHTML = UTK.map((t) => {
      const cur = getUnitStats(t);
      const rule = unitUpgradeStatus(t, city);
      if (rule.locked) return `
      <div class="item-card">
        ${unitPortraitHtml(t, true, false)}
        <div class="item-info">
          <div class="item-title">${cur.n} <span class="badge">Kilitli</span></div>
          <div class="item-meta">${rule.reason}</div>
        </div>
        <div class="item-act"><button class="btn off" disabled>Kilitli</button></div>
      </div>`;
      const isMaxUnit = cur.lv >= CFG.MAX_COMBAT_LEVEL;
      const nxt = getUnitStats(t, cur.lv + 1);
      const cost = cur.upgradeCost;
      const miss = missingGold(cost);
      return `
      <div class="item-card">
        ${unitPortraitHtml(t, false, false)}
        <div class="item-info">
          <div class="item-title">${cur.n} <span class="badge">${isMaxUnit ? "Seviye 10 / 10" : `Seviye ${cur.lv} → ${cur.lv + 1}`}</span></div>
          ${isMaxUnit ? `<div class="item-desc">Saldırı <b>${cur.a}</b> · Savunma <b>${cur.d}</b> · Can <b>${cur.h}</b></div><div class="item-meta ok-txt">En Yüksek Seviye (10/10)</div>` : `<div class="item-desc">
            Saldırı <b>${cur.a} → ${nxt.a}</b> (+${nxt.a - cur.a}) ·
            Savunma <b>${cur.d} → ${nxt.d}</b> (+${nxt.d - cur.d}) ·
            Can <b>${cur.h} → ${nxt.h}</b> (+${nxt.h - cur.h})
          </div>
          <div class="item-meta">Maliyet: <b>${fmt(cost)} Altın</b> · Bakiye: <b>${fmt(bal)} Altın</b>${
            miss > 0 ? `<span class="miss-txt">Eksik: ${fmt(miss)} Altın</span>` : ""
          }</div>`}
        </div>
        <div class="item-act">
          ${!rule.ok ? `<button class="btn off" disabled>${rule.reason}</button>` : `<button class="btn btn-gold ${miss > 0 ? "off" : ""}" data-up-unit="${t}">Seviye ${cur.lv + 1}'e Yükselt</button>`}
        </div>
      </div>`;
    }).join("");

    body.querySelectorAll("[data-up-unit]").forEach((b) => {
      b.onclick = () => {
        const t = b.dataset.upUnit;
        const rule = unitUpgradeStatus(t);
        if (!rule.ok) { toast(rule.reason); return; }
        const cur = getUnitStats(t);
        if (!spendCityGold(cur.upgradeCost)) { toast("Bu kalenin hazinesi yetersiz."); return; }
        S.unitLevels[t] = CFG.clampCombatLevel(cur.lv + 1);
        syncOwnedGuardLevels(t);
        updateArmyBox();
        save();
        toast(`${cur.n} Seviye ${S.unitLevels[t]} oldu! Tüm birlikler ve burç muhafızları güçlendi.`);
        renderUnitsModal();
      };
    });
  }
}

// ---- Bölüm 5.2.1: "Savunmayı Yönet" 4 Köşe Burcu Penceresi (Otomatik / Elle Yönet + Uygula / İptal)
function openBastionsModal() {
  if (!S || !S.own || !S.own[S.cur]) return;
  if (mode === "map") returnToCastle(true);
  if (mode !== "castle") return;
  const city = cityObj();
  if (!city) return;
  CASTLE.ensureFourBastions(city);
  closeAllModals();
  show("#modalBastions", 1);

  let draftMode = city.defenseMode === "manual" ? "manual" : "auto";
  let draftSlots = city.bastions.map((b) => b.unitType || "");
  const underSiege = hasActiveSiegeOnCity(S.cur);

  const render = () => {
    const kl = Math.max(0, city.kl || 0);
    const pool = { okcu: city.ut.okcu || 0, tufek: city.ut.tufek || 0, topcu: city.ut.topcu || 0 };
    for (const b of city.bastions) if (b.unitType && pool[b.unitType] != null) pool[b.unitType]++;
    const assignedDraft = { okcu: 0, tufek: 0, topcu: 0 };
    draftSlots.forEach((t) => { if (t && assignedDraft[t] != null) assignedDraft[t]++; });

    $("#bastionsTitle").textContent = `Savunmayı Yönet · ${cityNameOf(S.cur)} (4 Köşe Burcu)`;
    $("#bastionsSub").innerHTML = `
      Mod: <b>${draftMode === "auto" ? "Otomatik (Topçu > Tüfekçi > Okçu)" : "Elle Yönet"}</b> ·
      Okçu: <b>${pool.okcu}</b> (${assignedDraft.okcu} sur) ·
      Tüfekçi: <b>${pool.tufek}</b> (${assignedDraft.tufek} sur) ·
      Sur Topçusu: <b>${pool.topcu}</b> (${assignedDraft.topcu} sur)
    `;

    const body = $("#bastionsBody");
    body.innerHTML = `
      ${underSiege ? `<div class="item-meta miss-txt" style="margin:0 0 6px">Aktif kuşatma sırasında sur görevleri değiştirilemez.</div>` : ""}
      <div class="row-actions" style="justify-content:space-between;margin-bottom:4px">
        <div class="row-actions">
          <button class="btn btn-sm ${draftMode === "auto" ? "btn-gold" : "btn-ghost"}" id="bmAuto" ${underSiege ? "disabled" : ""}>Otomatik Mod</button>
          <button class="btn btn-sm ${draftMode === "manual" ? "btn-gold" : "btn-ghost"}" id="bmManual" ${underSiege ? "disabled" : ""}>Elle Yönet</button>
        </div>
        <span class="item-desc">Yalnızca 4 yuvarlak köşe burcuna en fazla 1'er birlik atanabilir.</span>
      </div>
      ${city.bastions.map((b, idx) => {
        const w = (city.walls || []).find((x) => x.id === b.wallId);
        const wLv = w ? (w.level || 1) : 1;
        const wHp = w ? CASTLE.wallMaxHp(w) : 310;
        const curType = draftMode === "auto" ? (b.unitType || "") : draftSlots[idx];
        const statusTxt = b.destroyed ? "Yıkılmış" : (curType ? `${UT[curType].n} (${b.state === "enroute" ? "Burca yürüyor" : "Görevde"})` : "Boş");
        const optHtml = (t, label) => {
          const locked = UT[t].lv > kl;
          const usedOther = draftSlots.filter((x, j) => j !== idx && x === t).length;
          const availForSlot = pool[t] - usedOther;
          const disabled = locked || availForSlot <= 0;
          const reason = locked ? ` (Kışla Sv.${UT[t].lv})` : availForSlot <= 0 ? " (Birlik yok)" : ` (Mevcut: ${availForSlot})`;
          return `<option value="${t}" ${curType === t ? "selected" : ""} ${disabled ? "disabled" : ""}>${label}${reason}</option>`;
        };
        return `
        <div class="item-card">
          ${curType ? unitPortraitHtml(curType, false, true) : `<div class="unit-portrait portrait-sm"><span style="color:var(--stone);font-size:11px">Boş</span></div>`}
          <div class="item-info">
            <div class="item-title">${b.label} <span class="badge">Sv.${wLv} · ${wHp} HP</span></div>
            <div class="item-desc">Durum: <b>${statusTxt}</b></div>
          </div>
          <div class="item-act">
            <select data-bsel="${idx}" style="width:210px" ${underSiege || b.destroyed ? "disabled" : ""}>
              <option value="" ${!curType ? "selected" : ""}>Boş</option>
              ${optHtml("okcu", "Okçu")}
              ${optHtml("tufek", "Tüfekçi")}
              ${optHtml("topcu", "Sur Topçusu")}
            </select>
          </div>
        </div>`;
      }).join("")}
      <div id="bastionErr" class="item-meta miss-txt"></div>
      <div class="row-actions" style="justify-content:flex-end;margin-top:6px">
        <button class="btn btn-ghost" id="bmCancel">İptal</button>
        <button class="btn btn-gold" id="bmApply" ${underSiege ? "disabled" : ""}>Uygula</button>
      </div>
    `;

    $("#bmAuto").onclick = () => { draftMode = "auto"; render(); };
    $("#bmManual").onclick = () => { draftMode = "manual"; render(); };
    body.querySelectorAll("[data-bsel]").forEach((sel) => {
      sel.onchange = () => {
        draftMode = "manual";
        draftSlots[+sel.dataset.bsel] = sel.value || "";
        render();
      };
    });
    $("#bmCancel").onclick = () => show("#modalBastions", 0);
    $("#bmApply").onclick = () => {
      const res = applyManualBastionPlan(city, S.cur, draftSlots.map((x) => x || null), draftMode);
      if (!res.ok) {
        const errEl = $("#bastionErr");
        if (errEl) errEl.textContent = res.reason;
        toast(res.reason);
        return;
      }
      updateArmyBox();
      save();
      show("#modalBastions", 0);
      toast(draftMode === "auto" ? "Burç savunması Otomatik moda alındı." : "Burç görevleri güncellendi (Elle Yönet).");
    };
  };
  render();
}
window.openBastionsModal = openBastionsModal;

// ---- Bölüm 28: 3B Yuvarlak Köşe Burcuna Doğrudan Tıklama Menüsü (Tam 3 Seçenek: 1. Okçu, 2. Tüfekçi, 3. Topçu!)
function hideBastionMenu() {
  const m = $("#bastionMenu");
  if (m) { m.hidden = true; m.innerHTML = ""; }
  if (typeof highlightBastion === "function") highlightBastion(null);
}
window.hideBastionMenu = hideBastionMenu;

function openBastionQuickMenu(bastionInfo, clientX, clientY) {
  const m = $("#bastionMenu");
  const city = cityObj();
  if (!m || !city || !bastionInfo || !bastionInfo.slot) return;
  const isOwn = !!(S && S.own && S.own[S.cur]);
  const slot = bastionInfo.slot;
  const kl = Math.max(0, city.kl || 0);
  const underSiege = hasActiveSiegeOnCity(S.cur);

  // Tam 3 seçenek sırayla: 1. Okçu, 2. Tüfekçi, 3. Topçu (dördüncü seçenek YOK!)
  const opts = [
    { type: "okcu",  label: "1. Okçu" },
    { type: "tufek", label: "2. Tüfekçi" },
    { type: "topcu", label: "3. Topçu" }
  ];

  m.innerHTML = `
    <div class="bastion-menu-head">${slot.label} · ${slot.unitType ? UT[slot.unitType].n : "Boş"}${!isOwn ? " (Salt Okunur)" : ""}</div>
    ${underSiege ? `<div class="bastion-opt-sub" style="color:var(--err);margin-bottom:6px">Kuşatma sırasında değiştirilemez.</div>` : ""}
    ${opts.map((o) => {
      const locked = UT[o.type].lv > kl;
      const freeCnt = (city.ut && city.ut[o.type]) || 0;
      const isCurrent = slot.unitType === o.type;
      const disabled = !isOwn || underSiege || (!isCurrent && (locked || freeCnt <= 0));
      const sub = isCurrent
        ? "Şu an bu burçta görevli"
        : locked
        ? `🔒 Kilitli (Kışla Sv.${UT[o.type].lv})`
        : freeCnt <= 0
        ? "Atanabilir eğitimli birlik yok"
        : `Hazır: ${freeCnt} (tıkla ata)`;
      return `
      <button type="button" class="bastion-opt ${isCurrent ? "active" : ""}" data-bq="${o.type}" ${disabled ? "disabled" : ""}>
        <img src="${CFG.UNIT_PORTRAITS[o.type]}" alt="${UT[o.type].n}" onerror="this.style.display='none'">
        <span>${o.label}<span class="bastion-opt-sub">${sub}</span></span>
      </button>`;
    }).join("")}
  `;

  const left = Math.max(12, Math.min(innerWidth - 246, (clientX || innerWidth / 2) + 12));
  const top = Math.max(58, Math.min(innerHeight - 210, (clientY || innerHeight / 2) - 20));
  m.style.left = left + "px";
  m.style.top = top + "px";
  m.hidden = false;

  m.querySelectorAll("[data-bq]").forEach((btn) => {
    btn.onclick = (ev) => {
      ev.stopPropagation();
      const t = btn.dataset.bq;
      if (slot.unitType === t) { hideBastionMenu(); return; }
      const res = assignSingleBastionQuick(city, S.cur, slot.slotId, t);
      hideBastionMenu();
      if (!res.ok) { toast(res.reason); return; }
      updateArmyBox();
      save();
      toast(`${slot.label} görevine ${UT[t].n} atandı (Elle Yönet).`);
    };
  });
}
window.openBastionQuickMenu = openBastionQuickMenu;

document.addEventListener("pointerdown", (e) => {
  const m = $("#bastionMenu");
  if (m && !m.hidden && !m.contains(e.target) && e.target !== cv) {
    hideBastionMenu();
  }
});

$("#unitTabs").onclick = (e) => {
  const t = e.target.closest(".tab");
  if (!t) return;
  activeUnitTab = t.dataset.utab;
  renderUnitsModal();
};

// ---- 9. HARİTA ŞEHİR KARTI, SEFER BAŞLATMA, CANLI KUŞATMA HUD VE SONUÇ EKRANI
function showCanakkaleNotice() {
  let ov = document.getElementById("canakkaleModal");
  if (!ov) {
    ov = document.createElement("div");
    ov.id = "canakkaleModal";
    ov.style.cssText = "position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;background:radial-gradient(circle at center, rgba(66,18,20,0.18), rgba(8,10,14,0.84) 58%), rgba(8,10,14,0.78);backdrop-filter:blur(5px);";
    ov.innerHTML = `
      <div id="canakkaleCard" style="position:relative;max-width:560px;width:min(92vw,560px);overflow:hidden;background:linear-gradient(180deg,rgba(47,18,19,0.98),rgba(22,13,12,0.985));border:1.5px solid rgba(211,169,89,0.72);border-radius:18px;box-shadow:0 26px 80px rgba(0,0,0,0.62), inset 0 1px 0 rgba(255,255,255,0.05);color:#f4ead8;">
        <div style="position:absolute;inset:0;pointer-events:none;background:linear-gradient(135deg,rgba(255,255,255,0.03),transparent 32%), radial-gradient(circle at top, rgba(212,165,83,0.12), transparent 38%), radial-gradient(circle at bottom right, rgba(140,18,22,0.18), transparent 28%);"></div>
        <button id="canakkaleCloseX" aria-label="Kapat" style="position:absolute;top:12px;right:12px;width:34px;height:34px;border-radius:999px;border:1px solid rgba(240,214,152,0.24);background:rgba(255,255,255,0.04);color:#f5e8c8;font-size:18px;cursor:pointer;">×</button>
        <div style="position:relative;padding:26px 28px 24px;text-align:center;">
          <div style="display:flex;align-items:center;justify-content:center;gap:14px;margin-bottom:16px;">
            <div style="width:52px;height:52px;border-radius:999px;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 35% 35%, rgba(255,234,185,0.16), rgba(154,24,29,0.36));border:1px solid rgba(232,196,120,0.42);box-shadow:inset 0 1px 0 rgba(255,255,255,0.08);overflow:hidden;flex-shrink:0;"><svg xmlns="http://www.w3.org/2000/svg" viewBox="150 0 600 600" role="img" aria-label="Türk bayrağı" style="display:block;width:100%;height:100%;border-radius:50%;"><rect x="0" y="0" width="900" height="600" fill="#E30A17"/><circle cx="300" cy="300" r="150" fill="#fff"/><circle cx="337.5" cy="300" r="120" fill="#E30A17"/><polygon points="400.000,300.000 451.824,283.161 451.824,228.671 483.853,272.755 535.676,255.916 503.647,300.000 535.676,344.084 483.853,327.245 451.824,371.329 451.824,316.839" fill="#fff"/></svg></div>
            <div>
              <div style="font-size:22px;font-weight:800;letter-spacing:1.4px;color:#f5e9cc;">ÇANAKKALE GEÇİLMEZ</div>
              <div style="font-size:12px;letter-spacing:2.2px;text-transform:uppercase;color:#d9b978;opacity:0.95;margin-top:3px;">Tarihe saygı uyarısı</div>
            </div>
          </div>
          <div style="height:1px;margin:0 auto 18px;max-width:84%;background:linear-gradient(90deg, transparent, rgba(224,185,104,0.78), transparent);"></div>
          <div style="font-size:19px;line-height:1.75;font-weight:700;letter-spacing:0.18px;color:#f8efdc;text-shadow:0 1px 0 rgba(0,0,0,0.24);margin-bottom:14px;">
            “Dur yolcu! Bilmeden gelip bastığın<br>
            Bu toprak, bir devrin battığı yerdir.”
          </div>
          <div style="font-size:14px;line-height:1.65;color:#dfd0b6;max-width:420px;margin:0 auto 22px;opacity:0.96;">
            Çanakkale, bu oyunda fethedilemez ve bu şehre sefer düzenlenemez.
          </div>
          <button class="btn btn-gold" id="canakkaleCloseBtn" style="min-width:150px;height:44px;padding:0 22px;border-radius:12px;font-size:15px;font-weight:700;box-shadow:0 12px 28px rgba(0,0,0,0.28);">Anladım</button>
        </div>
      </div>
    `;
    document.body.appendChild(ov);
    const close = () => { ov.style.display = "none"; };
    ov.querySelector("#canakkaleCloseBtn").onclick = close;
    ov.querySelector("#canakkaleCloseX").onclick = close;
    ov.addEventListener("pointerdown", (e) => {
      if (e.target === ov) close();
    });
    if (!window.__canakkaleEscHook) {
      window.__canakkaleEscHook = true;
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          const modal = document.getElementById("canakkaleModal");
          if (modal && modal.style.display !== "none") modal.style.display = "none";
        }
      });
    }
  }
  ov.style.display = "flex";
}

function openExpeditionModal(targetPlace) {
  if (targetPlace && typeof W !== "undefined" && W.isCanakkaleKey && W.isCanakkaleKey(targetPlace.k)) {
    showCanakkaleNotice();
    return;
  }
  const existing = SIEGE.getActiveForCity(targetPlace.k);
  if (existing) {
    SIEGE.watchExpedition(existing.id);
    return;
  }

  const ownWithTroops = Object.keys(S.own).filter((k) => garrisonAvailableCount(k) > 0);
  if (!ownWithTroops.length) {
    toast("Sefer için garnizonda hazır askerin yok (sura atanmış askerler sefere gönderilemez).");
    return;
  }

  // Hedefin gerçek kale seviyesini kullan. Uygun çıkış kalesi varsa onu öner.
  SIEGE.ensureTargetCityState(targetPlace.k);
  const eligibleOrigins = ownWithTroops.filter((k) => SIEGE.getExpeditionLevelLimit(k, targetPlace.k).allowed);
  let fromKey = eligibleOrigins.includes(S.cur) ? S.cur : (eligibleOrigins[0] || (ownWithTroops.includes(S.cur) ? S.cur : ownWithTroops[0]));
  let selCounts = {};

  const resetSelection = () => {
    const c = S.cs[fromKey];
    selCounts = {};
    UTK.forEach((t) => {
      selCounts[t] = (c && c.ut && c.ut[t]) || 0;
    });
  };
  resetSelection();

  $("#expTitle").textContent = `Sefer Başlat · ${targetPlace.n}`;
  show("#modalExp", 1);

  const renderExpBody = () => {
    const c = S.cs[fromKey];
    const fromPlace = (W.byKey && W.byKey[fromKey]) || { x: S.p.lon, y: S.p.lat, n: S.p.city };
    const dist = km(fromPlace.y, fromPlace.x, targetPlace.y, targetPlace.x);
    const totalSel = sum(selCounts);
    const levelLimit = SIEGE.getExpeditionLevelLimit(fromKey, targetPlace.k);
    const availTypes = UTK.filter((t) => ((c && c.ut && c.ut[t]) || 0) > 0);

    $("#expBody").innerHTML = `
      <label>Çıkış Kalesi</label>
      <select id="expFromSel">${ownWithTroops
        .map((k) => {
          const rule = SIEGE.getExpeditionLevelLimit(k, targetPlace.k);
          return `<option value="${k}" ${k === fromKey ? "selected" : ""}>${cityNameOf(k)} · Sv.${rule.sourceLv} (Garnizon: ${garrisonAvailableCount(k)} asker)${rule.allowed ? "" : " — Seviye yetersiz"}</option>`;
        })
        .join("")}</select>
      <div class="item-meta" style="margin-top:6px">
        Hedef: <b>${targetPlace.n}</b> · Savunmacı: <b>${fmt(garOf(targetPlace.k))}</b> asker · Mesafe: <b>${fmt(dist)} km</b>
      </div>
      <div class="item-meta" role="status" style="margin:6px 0;color:${levelLimit.allowed ? "#dfd0ac" : "#ffb3aa"}">
        Çıkış kalesi: <b>Sv.${levelLimit.sourceLv}</b> · Hedef: <b>Sv.${levelLimit.targetLv}</b> · Sefer sınırı: <b>Sv.${levelLimit.maxTargetLv}</b>
        ${levelLimit.allowed ? "" : "<br>Bu kaleden sefer başlatılamaz. Daha yüksek seviyeli bir çıkış kalesi seç veya mevcut kaleni yükselt."}
      </div>
      <label>Gönderilecek Birlikler (yalnızca garnizondaki birlikler)</label>
      ${availTypes
        .map((t) => {
          const mx = c.ut[t] || 0;
          const v = Math.min(mx, selCounts[t] || 0);
          const st = getUnitStats(t);
          const unitWord = st.crew > 1 ? `takım (${v * st.crew} personel)` : "asker";
          return `
          <div class="item-card" style="padding:8px 12px">
            <div class="item-info" style="min-width:160px">
              <div class="item-title" style="font-size:14px">${UNIT_SVG[t]} ${st.n} <span class="badge">Sv.${st.lv}</span></div>
              <div class="item-meta">Seçili: <b>${v}</b> / ${mx} ${unitWord}</div>
            </div>
            <input type="range" min="0" max="${mx}" value="${v}" data-eslider="${t}" style="width:150px">
          </div>`;
        })
        .join("")}
      <div class="row-actions" style="justify-content:space-between;margin-top:10px">
        <span>Toplam gönderilecek: <b class="gold-txt">${fmt(totalSel)} birlik</b></span>
        <button class="btn btn-gold ${totalSel > 0 && levelLimit.allowed ? "" : "off"}" id="bConfirmExp" ${totalSel > 0 && levelLimit.allowed ? "" : "disabled"}>Seferi Onayla</button>
      </div>
    `;

    $("#expFromSel").onchange = (e) => {
      fromKey = e.target.value;
      resetSelection();
      renderExpBody();
    };
    $("#expBody").querySelectorAll("[data-eslider]").forEach((sl) => {
      sl.oninput = () => {
        selCounts[sl.dataset.eslider] = +sl.value;
        renderExpBody();
      };
    });
    const go = $("#bConfirmExp");
    if (go) {
      go.onclick = () => {
        if (sum(selCounts) <= 0) return;
        if (!SIEGE.getExpeditionLevelLimit(fromKey, targetPlace.k).allowed) {
          renderExpBody();
          return;
        }
        show("#modalExp", 0);
        SIEGE.launchExpedition(fromKey, targetPlace, selCounts);
      };
    }
  };
  renderExpBody();
}

let _lastSiegeHudKey = "";
function updateSiegeHud() {
  const hud = $("#siegeHud");
  if (!hud) return;
  if (mode !== "depart" && mode !== "siege") {
    if (_lastSiegeHudKey !== "") {
      _lastSiegeHudKey = "";
      hud.classList.remove("on");
      hud.innerHTML = "";
    }
    return;
  }
  const exp = SIEGE.getWatchedExp();
  if (!exp) {
    if (_lastSiegeHudKey !== "") {
      _lastSiegeHudKey = "";
      hud.classList.remove("on");
    }
    return;
  }

  const isPlayerAttacking = (exp.attackerOwnerId || "player") === "player";
  const isPlayerDefending = !isPlayerAttacking && !!(S.own && S.own[exp.to]);
  let key = "", html = "";

  if (mode === "depart") {
    const cnt = sum(exp.liveUt);
    const ds = SIEGE.getDepartState();
    const crossed = ds ? ds.gateCrossedCount : 0;
    key = `D|${exp.id}|${cnt}|${crossed}`;
    if (key === _lastSiegeHudKey) return;
    html = `
      <b>${exp.fromName} → ${exp.toName}</b>
      <span class="siege-stat">Kapıdan çıkan: <b>${fmt(crossed)} / ${fmt(cnt)}</b> birlik</span>
      <button class="btn btn-sm btn-ghost" id="bSiegeToMap">İzlemeyi Bırak</button>
    `;
  } else {
    const sim = exp.sim;
    const pw = SIEGE.getLiveSiegePowers(exp);
    const breaches = sim ? sim.walls.filter((w) => w.breached).length : 0;
    const remTravel = exp.phase === "marching" ? Math.max(1, Math.ceil((exp.travelTotalSec || 2.5) - (exp.travelElapsed || 0))) : 0;
    const phaseLabel = exp.phase === "marching" ? `Ordu yaklaşıyor (${remTravel} sn)` : "Canlı Kuşatma";
    const keepPct = sim ? Math.max(0, Math.round((sim.keepHp / Math.max(1, sim.keepMaxHp)) * 100)) : 100;
    key = `S|${exp.id}|${exp.phase}|${remTravel}|${pw.attCount}|${pw.defCount}|${pw.attPower}|${pw.defPower}|${breaches}|${keepPct}`;
    if (key === _lastSiegeHudKey) return;
    html = `
      <b>${exp.toName} · ${phaseLabel}</b>
      <span class="siege-stat">Saldıran: <b>${fmt(pw.attCount)}</b> (Güç <b>${fmt(pw.attPower)}</b>)</span>
      <span class="siege-stat">Savunan: <b>${fmt(pw.defCount)}</b> (${pw.bastionDefCount} sur · Güç <b>${fmt(pw.defPower)}</b>)</span>
      <span class="siege-stat">Ana Bina: <b>%${keepPct}</b> · Gedik: <b>${breaches}</b></span>
      ${isPlayerDefending ? `<button class="btn btn-sm btn-gold" id="bSiegeReinf">Takviye Gönder</button>` : ""}
      ${(isPlayerAttacking || isPlayerDefending) && exp.phase === "siege" ? `<button class="btn btn-sm btn-danger" id="bSiegeSurrender">Teslim Ol</button>` : ""}
      <button class="btn btn-sm btn-ghost" id="bSiegeToMap">İzlemeyi Bırak</button>
    `;
  }
  _lastSiegeHudKey = key;
  hud.innerHTML = html;
  hud.classList.add("on");
  const back = $("#bSiegeToMap");
  if (back) {
    back.onclick = () => {
      // İzlemeyi bırakmak teslimiyet sayılmaz ve savaşı durdurmaz!
      SIEGE.leaveView();
      openMap();
    };
  }
  const reinf = $("#bSiegeReinf");
  if (reinf) reinf.onclick = () => openReinforceModal(exp);
  const surr = $("#bSiegeSurrender");
  if (surr) {
    surr.onclick = () => {
      const ownedCount = Object.keys(S.own || {}).length;
      const warn = isPlayerAttacking
        ? "Teslim olursanız bu sefer başarısız sayılır ve saldıran ordu kaybedilir. Onaylıyor musunuz?"
        : ownedCount <= 1
        ? "UYARI: Bu son kaleniz! Teslim olursanız kaleyi kaybedersiniz ve oyun sona erer. Onaylıyor musunuz?"
        : "Teslim olursanız bu kale düşmana geçer. Onaylıyor musunuz?";
      if (confirm(warn)) {
        SIEGE.surrenderExpedition(exp.id);
      }
    };
  }
}
window.updateSiegeHud = updateSiegeHud;

// Bölüm 9: Çıkış Animasyonu Alt Orta "Animasyonu Geç" Düğmesi
const skipDepartBtn = $("#btnSkipDepart");
if (skipDepartBtn) {
  skipDepartBtn.onclick = () => {
    SIEGE.finishDepartureAndWatchTarget();
  };
}

// Bölüm 14: Sol Üst Saldırı Bildirimi Kutusu + Takviye Gönder Penceresi
let _lastAlertSig = "";
function updateAttackAlert() {
  const box = $("#attackAlert");
  if (!box) return;
  if (!S || mode === "menu" || S.gameOver) {
    box.classList.remove("on");
    _lastAlertSig = "";
    return;
  }
  const incoming = (S.exp || []).find((e) => e && e.phase !== "finished" && (e.attackerOwnerId || "player") !== "player" && S.own && S.own[e.to]);
  if (!incoming) {
    if (_lastAlertSig !== "") { _lastAlertSig = ""; box.classList.remove("on"); box.innerHTML = ""; }
    return;
  }
  const rem = incoming.phase === "siege" ? 0 : Math.max(1, Math.ceil((incoming.travelTotalSec || 5) - (incoming.travelElapsed || 0)));
  const statusTxt = incoming.phase === "siege" ? "⚔ Kuşatma sürüyor" : `Ordu yolda · ${rem} sn`;
  const sig = `${incoming.id}|${incoming.phase}|${rem}`;
  if (sig === _lastAlertSig) return;
  _lastAlertSig = sig;
  box.innerHTML = `
    <div class="attack-alert-head"><span>⚠ KALE SALDIRI ALTINDA</span></div>
    <div class="attack-alert-body">
      Saldıran: <b>${incoming.attackerName || "Düşman Devleti"}</b><br>
      Hedef Kale: <b>${cityNameOf(incoming.to)}</b><br>
      Durum: <b>${statusTxt}</b>
    </div>
    <button class="btn btn-sm btn-gold" id="bAlertWatch">İzle</button>
  `;
  box.classList.add("on");
  const wBtn = $("#bAlertWatch");
  if (wBtn) wBtn.onclick = () => SIEGE.watchExpedition(incoming.id);
}
window.updateAttackAlert = updateAttackAlert;

function openReinforceModal(exp) {
  if (!exp || !S) return;
  const otherCities = Object.keys(S.own || {}).filter((k) => k !== exp.to && garrisonAvailableCount(k) > 0);
  if (!otherCities.length) {
    const ownedCount = Object.keys(S.own || {}).length;
    toast(ownedCount <= 1 ? "Tek kaleniz olduğu için başka kaleden takviye gönderilemez." : "Diğer kalelerde gönderilebilir serbest asker yok.");
    return;
  }
  let fromKey = otherCities[0];
  let sel = {};
  const reset = () => {
    const c = S.cs[fromKey];
    sel = {};
    UTK.forEach((t) => { sel[t] = (c && c.ut && c.ut[t]) || 0; });
  };
  reset();
  $("#reinfTitle").textContent = `Takviye Gönder · ${cityNameOf(exp.to)}`;
  show("#modalReinforce", 1);

  const render = () => {
    const c = S.cs[fromKey];
    const pFrom = (W.byKey && W.byKey[fromKey]) || { x: 0, y: 0 };
    const pTo = (W.byKey && W.byKey[exp.to]) || { x: 0, y: 0 };
    const eta = Math.max(4, Math.min(18, Math.round(km(pFrom.y, pFrom.x, pTo.y, pTo.x) / 250)));
    const totalSel = sum(sel);
    const totalAvail = garrisonAvailableCount(fromKey);
    const leftBehind = Math.max(0, totalAvail - totalSel);
    const availTypes = UTK.filter((t) => (c.ut[t] || 0) > 0);
    $("#reinfBody").innerHTML = `
      <label>Kaynak Kale</label>
      <select id="rfFrom">${otherCities.map((k) => `<option value="${k}" ${k === fromKey ? "selected" : ""}>${cityNameOf(k)} (Serbest: ${garrisonAvailableCount(k)})</option>`).join("")}</select>
      <div class="item-meta">Tahmini Varış: <b>~${eta} sn</b> · Geride Kalacak Serbest Garnizon: <b>${fmt(leftBehind)}</b> (4 burç muhafızı kalede kalır)</div>
      ${availTypes.map((t) => `
        <div class="item-card" style="padding:8px 10px">
          <div class="item-info"><div class="item-title">${UT[t].n}</div><div class="item-meta">Seçili: <b>${sel[t] || 0}</b> / ${c.ut[t]}</div></div>
          <input type="range" min="0" max="${c.ut[t]}" value="${sel[t] || 0}" data-rsl="${t}" style="width:140px">
        </div>`).join("")}
      <div class="row-actions" style="justify-content:flex-end;margin-top:8px">
        <button class="btn btn-gold ${totalSel > 0 ? "" : "off"}" id="bConfirmReinf">Takviyeyi Gönder (${fmt(totalSel)})</button>
      </div>`;
    $("#rfFrom").onchange = (e) => { fromKey = e.target.value; reset(); render(); };
    $("#reinfBody").querySelectorAll("[data-rsl]").forEach((sl) => {
      sl.oninput = () => { sel[sl.dataset.rsl] = +sl.value; render(); };
    });
    const go = $("#bConfirmReinf");
    if (go) {
      go.onclick = () => {
        if (sum(sel) <= 0) return;
        const rec = SIEGE.sendReinforcement(fromKey, exp.id, sel);
        show("#modalReinforce", 0);
        if (rec) toast(`${cityNameOf(fromKey)} kalesinden ${rec.n} birlik takviye yola çıktı (~${Math.round(rec.travelSec)} sn).`);
      };
    }
  };
  render();
}

// Bölüm 11.1: İstanbul Fethine Özel Tam Ekran Zafer Kartı
function showIstanbulVictoryCard(result) {
  const ov = $("#modalIstanbul");
  if (!ov) { showSiegeResultModal(result); return; }
  ov.classList.add("on");
  const btn = $("#bIstanbulCont");
  if (btn) {
    btn.onclick = () => {
      ov.classList.remove("on");
      showSiegeResultModal(result);
    };
  }
}
window.showIstanbulVictoryCard = showIstanbulVictoryCard;

// Bölüm 15: Başkent Değiştirme & Son Kale Düştü Ekranları
function showSelectCapitalModal() {
  const owned = Object.keys(S.own || {});
  if (!owned.length) { showGameOverModal("Düşman Devleti"); return; }
  closeAllModals();
  const body = $("#capitalBody");
  body.innerHTML = `
    <div class="item-desc">Başkentin düştü! Yönetime devam etmek için kalan kalelerinden yeni bir başkent seç:</div>
    ${owned.map((k) => `<button class="btn btn-gold" data-newcap="${k}">${cityNameOf(k)} (Sv.${(S.cs[k] && S.cs[k].lvl) || 1} · Hazine: ${fmt(cityGold(k))})</button>`).join("")}
  `;
  show("#modalCapital", 1);
  body.querySelectorAll("[data-newcap]").forEach((b) => {
    b.onclick = () => {
      const k = b.dataset.newcap;
      S.capitalKey = k;
      show("#modalCapital", 0);
      enterCity(k);
      save();
      toast(`Yeni başkent: ${cityNameOf(k)}`);
    };
  });
}
window.showSelectCapitalModal = showSelectCapitalModal;

function showGameOverModal(conquerorName) {
  S.gameOver = true;
  SIEGE.leaveView();
  closeAllModals();
  save();
  $("#gameOverBody").innerHTML = `
    <div class="item-desc">Son kaleni <b>${conquerorName || "rakip devlet"}</b> ele geçirdi.</div>
    <div class="loot-box">
      <div class="loot-row"><span>Hüküm Sürülen Gün</span><span>${fmt(Math.max(1, Math.floor(S.day || 0)))} gün</span></div>
      <div class="loot-row"><span>Toplam Fetih Sayısı</span><span>${fmt(S.conquestCount || 0)}</span></div>
      <div class="loot-row"><span>Son Kaleyi Alan Devlet</span><span>${conquerorName || "Rakip Devlet"}</span></div>
    </div>
    <div class="row-actions" style="justify-content:flex-end;margin-top:12px">
      <button class="btn btn-gold" id="bGameOverNew">Yeni Oyun Başlat</button>
    </div>
  `;
  show("#modalGameOver", 1);
  const nb = $("#bGameOverNew");
  if (nb) nb.onclick = () => { show("#modalGameOver", 0); toMenu(); };
}
window.showGameOverModal = showGameOverModal;

function showSiegeResultModal(result) {
  if (!result) return;
  $("#siegeHud").classList.remove("on");
  const isPlayerAtt = (result.attackerOwnerId || "player") === "player";
  $("#resTitle").textContent = isPlayerAtt
    ? (result.won ? `Zafer! ${result.cityName} Fethedildi` : `Kuşatma Başarısız · ${result.cityName}`)
    : (result.won ? `${result.cityName} Kaybedildi` : `${result.cityName} Savunması Başarılı!`);

  let lootHtml = "";
  if (isPlayerAtt && result.won && result.loot) {
    lootHtml = `
      <div class="loot-box">
        <div class="item-title" style="margin-bottom:6px">${result.cityName} Fetih ve Ekonomi Özeti</div>
        <div class="loot-row"><span>Hedefin Savaş Anı Hazinesi</span><span>${fmt(result.loot.total.altin)} Altın</span></div>
        <div class="loot-row"><span>Kaynak Kaleye Aktarılan Ganimet (%75)</span><span>+${fmt(result.loot.usable.altin)} Altın (${cityNameOf(result.lootDestCityKey)})</span></div>
        <div class="loot-row"><span>Fethedilen Kalede Kalan Yerel Hazine (%25)</span><span>${fmt(result.loot.remain.altin)} Altın</span></div>
        <div class="loot-row"><span>Devlete Katılan Sivil Nüfus</span><span>+${fmt(result.gainedPop || 0)} (Sonraki vergi: +${fmt(result.nextTaxGold || 0)} Altın)</span></div>
      </div>
    `;
  }

  $("#resBody").innerHTML = `
    <div class="item-desc">
      Gönderilen Ordu: <b>${fmt(result.sentCount)}</b> · Hayatta Kalan: <b>${fmt(result.survCount)}</b> · Kayıp: <b>${fmt(result.casualties)}</b>
    </div>
    ${lootHtml}
    <div class="row-actions" style="margin-top:12px;justify-content:flex-end">
      <button class="btn btn-ghost" id="bResMap">Haritaya Dön</button>
      ${isPlayerAtt && result.won ? `<button class="btn btn-gold" id="bResEnter">Fethedilen Kaleye Gir</button>` : ""}
    </div>
  `;
  show("#modalResult", 1);

  $("#bResMap").onclick = () => {
    show("#modalResult", 0);
    SIEGE.leaveView();
    openMap();
  };
  const enterBtn = $("#bResEnter");
  if (enterBtn) {
    enterBtn.onclick = () => {
      show("#modalResult", 0);
      SIEGE.leaveView();
      enterCity(result.cityKey);
    };
  }
}
window.showSiegeResultModal = showSiegeResultModal;

// ---- Bölüm 2, 20.1, 20.5 & 23.2: Dünya Haritası Şehir / Ülke Kartı (Coğrafi Bayrak ve Siyasi Sahip Sancağı Ayrı!)
W.onPick = (k, o) => {
  const p = $("#mp");
  p.style.display = "block";
  if (k === "country") {
    const cFlag = FL(o, o.a3);
    p.innerHTML = `
      <h2>${o.name}</h2>
      ${cFlag ? `<img src="${cFlag}" alt="${o.name}" style="width:76px;height:50px;object-fit:contain;background:#141210;margin:8px 0;border:1px solid #4a4236"><br>` : ""}
      Aktif ordu (yaklaşık): <b>${fmt(o.mil * 1000)}</b> kişi<br>
      Dünya askerî sırası: <b>${o.rank}/${W.C.length}</b><br>
      Şehir sayısı: ${o.n}<br>
      Durum: <b>${o.a3 === S.p.a3 ? "Başlangıç ülken" : S.war[o.a3] ? "Savaştasın" : "Barış"}</b>
      <div class="row-actions" style="margin-top:12px">
        ${
          o.a3 !== S.p.a3
            ? S.war[o.a3]
              ? `<button class="btn btn-sm btn-ghost" id="bP">Barış Yap</button>`
              : `<button class="btn btn-sm" id="bD">Savaş İlan Et</button>`
            : ""
        }
      </div>`;
    const w = $("#bD"), b = $("#bP");
    if (w) w.onclick = () => { S.war[o.a3] = 1; toast(o.name + " ülkesine savaş ilan edildi."); W.onPick(k, o); };
    if (b) b.onclick = () => { delete S.war[o.a3]; toast(o.name + " ile barış yapıldı."); W.onPick(k, o); };
    return;
  }

  const mine = !!S.own[o.k];
  const c = W.C.find((x) => x.a3 === o.a3);
  const cityState = SIEGE.ensureTargetCityState(o.k);
  const ownerDisp = W.getCityOwnerDisplay(o.k);
  const brk = getCityArmyBreakdown(cityState, o.k, S);
  const rawActiveExp = SIEGE.getActiveForCity(o.k);
  const activeExp = rawActiveExp && ((rawActiveExp.attackerOwnerId || "player") === "player" || !!(S.own && S.own[rawActiveExp.to])) ? rawActiveExp : null;
  const dispCityName = typeof I18N !== "undefined" ? I18N.cityName(o.n) : o.n;
  const siegeStatus = activeExp
    ? activeExp.phase === "siege"
      ? "⚔ Canlı Kuşatma Sürüyor"
      : "Ordu Yolda"
    : mine
    ? "Sizin Kontrolünüzde"
    : "Kuşatma Yok";

  const cFlag = c ? FL(c, c.a3) : "";
  const ownerFlagUrl = ownerDisp ? FX.getFlagUrlForProfile(ownerDisp.flagProfile) : "";
  const localGold = Math.floor((cityState.treasury && cityState.treasury.altin) || 0);
  const localPop = cityState.pop || CFG.keepLevelInfo(cityState.lvl || 1).pop;
  const nextTax = Math.floor(localPop * CFG.ECONOMY.taxRate);
  const remTaxSec = Math.max(0, Math.ceil(CFG.ECONOMY.taxIntervalSec - (cityState.taxElapsed || 0)));
  const estLoot = Math.floor(localGold * CFG.ECONOMY.lootRatio);

  p.innerHTML = `
    <h2>${dispCityName} <span class="badge">Sv.${cityState.lvl || 1}</span></h2>
    <div style="display:flex;align-items:center;gap:6px;margin:4px 0 6px;font-size:13px">
      ${cFlag ? `<img src="${cFlag}" alt="" style="width:26px;height:17px;object-fit:contain;border:1px solid #4a4236">` : ""}
      <span>Ülke: <b>${c ? c.name : o.a3}</b></span>
    </div>
    <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;font-size:13px">
      ${ownerFlagUrl ? `<img src="${ownerFlagUrl}" alt="" style="width:24px;height:16px;object-fit:contain;border:1px solid ${ownerDisp.color}">` : ""}
      <span>Siyasi Sahip: <b style="color:${ownerDisp ? ownerDisp.color : "#dfd4be"}">${ownerDisp ? ownerDisp.name : "Tarafsız Şehir"}</b></span>
    </div>
    Kuşatma Durumu: <b>${siegeStatus}</b><br>
    Gerçek Garnizon: <b>${fmt(brk.freeUnits + brk.bastionUnits)}</b> birlik (${brk.bastionUnits} sur · Güç: <b>${fmt(brk.estimatedPower)}</b>)<br>
    Yerel Nüfus: <b>${fmt(localPop)}</b> · Sonraki Vergi: <b>+${fmt(nextTax)}</b> (${Math.floor(remTaxSec / 60)}dk ${remTaxSec % 60}sn)<br>
    ${mine ? `Yerel Hazine: <b>${fmt(localGold)} Altın</b>` : `Tahmini %75 Ganimet: <b>${fmt(estLoot)} Altın</b> (Hazine: ${fmt(localGold)})`}<br>
    Başkente Uzaklık: ${fmt(km(S.p.lat, S.p.lon, o.y, o.x))} km
    <div class="row-actions" style="margin-top:12px">
      ${
        mine
          ? `<button class="btn btn-gold" id="bE">Kaleye Gir</button>`
          : activeExp
          ? `<button class="btn btn-gold" id="bWatch">Kuşatmayı İzle</button>`
          : `<button class="btn btn-gold" id="bA">Sefer Başlat</button>`
      }
    </div>
  `;

  const eBtn = $("#bE"), aBtn = $("#bA"), wBtn = $("#bWatch");
  if (eBtn) eBtn.onclick = () => enterCity(o.k);
  if (aBtn) aBtn.onclick = () => openExpeditionModal(o);
  if (wBtn) wBtn.onclick = () => SIEGE.watchExpedition(activeExp.id);
};

function enterCity(k) {
  if (k !== S.cur) {
    commit();
    loadCastle(k);
  } else if (loadedSceneKey !== k || loadedSceneIsTarget) {
    loadCastle(k);
  }
  openCastle(false);
}

function returnToCastle(preserveCamera) {
  const savedYaw = preserveCamera ? cs.yaw : null;
  const savedPit = preserveCamera ? cs.pit : null;
  const savedDist = preserveCamera ? cs.d : null;
  SIEGE.leaveView();
  // Aynı kalenin 3B sahnesi zaten yüklüyse (ör. Haritadan dönüşte) tüm sahneyi sıfırdan kurma!
  if (loadedSceneKey !== S.cur || loadedSceneIsTarget) {
    loadCastle(S.cur);
  }
  openCastle(preserveCamera);
  if (preserveCamera) {
    cs.yaw = savedYaw;
    cs.pit = savedPit;
    cs.d = savedDist;
  }
  if (typeof resetCameraToKeepCenter === "function") resetCameraToKeepCenter(cityObj(), !preserveCamera);
}

// Harita Arama (KKTC takma adları dahil, Kıbrıs Cumhuriyeti ile karışmaz!)
$("#qM").oninput = (e) => {
  const q = L2(e.target.value);
  if (!q || !W.C) { $("#lM").innerHTML = ""; return; }
  const matchCountry = (c) => L2(c.name).includes(q) || (c.aliases || []).some((al) => L2(al).includes(q));
  const matchCity = (p) => L2(p.n).includes(q) || (typeof I18N !== "undefined" && L2(I18N.cityName(p.n)).includes(q));
  rs = [
    ...W.C.filter(matchCountry).slice(0, 4).map((c) => ({ k: "c", n: c.name, o: c })),
    ...W.P.filter(matchCity).slice(0, 8).map((p) => ({ k: "p", n: typeof I18N !== "undefined" ? I18N.cityName(p.n) : p.n, o: p }))
  ];
  $("#lM").innerHTML = rs.map((r, i) => `<div class="it" data-i="${i}">${r.n}<small>${r.k === "c" ? "ülke" : "şehir"}</small></div>`).join("");
};
$("#lM").onclick = (e) => {
  const it = e.target.closest(".it");
  if (!it) return;
  const r = rs[+it.dataset.i];
  if (r.k === "c") W.focus(r.o.cx, r.o.cy, Math.max(4, Math.min(30, 160 / Math.sqrt(r.o.ba))));
  else W.focus(r.o.x, r.o.y, 60);
  W.sel = r.o;
  W.onPick(r.k === "c" ? "country" : "city", r.o);
  $("#lM").innerHTML = "";
};

// ---- Akış ve Menü Bağlantıları
const step = (n) => {
  curStep = n;
  [1, 2, 3].forEach((i) => ($("#st" + i).hidden = i !== n));
};
W.init($("#m"));

let _menuPreviewToken = 0;
async function demo() {
  const token = ++_menuPreviewToken;
  // GLB önbelleğini sahne kurulmadan önce hazırla; kayıt okumasıyla paralel çalışır.
  const modelsReady = (typeof MODELS !== "undefined" && typeof MODELS.preloadAll === "function")
    ? Promise.resolve().then(() => MODELS.preloadAll()).catch((err) => {
        console.warn("Menü GLB ön yükleme hatası:", err);
        return null;
      })
    : Promise.resolve(null);
  let saved = null;
  try {
    const res = await loadLocalSaveWithBackup();
    if (res && res.data && res.data.p && res.data.cs) saved = res.data;
  } catch {}
  const assets = await modelsReady;
  if (token !== _menuPreviewToken || mode !== "menu" || S) return;
  if (Array.isArray(assets) && assets.some((asset) => !asset)) {
    console.warn("Menü önizlemesi: bazı GLB dosyaları yüklenemedi.", MODELS.getStats && MODELS.getStats());
  }

  if (saved) {
    const previewKey = (saved.cur && saved.cs[saved.cur]) ? saved.cur : Object.keys(saved.cs)[0];
    const previewCity = saved.cs[previewKey];
    if (previewCity) {
      CASTLE.ensureFourBastions(previewCity);
      S = { p: saved.p, lvl: previewCity.lvl || 1, kl: previewCity.kl || 0, b: previewCity.b || [], ut: previewCity.ut || {}, cs: { [previewKey]: previewCity }, cur: previewKey, own: { [previewKey]: 1 }, exp: [] };
      rebuildCastle(previewCity, saved.p, { forceSceneSwitch: true });
      placeAll();
      spawnNpcs();
      if (typeof resetCameraToKeepCenter === "function") resetCameraToKeepCenter(previewCity, true);
      S = null;
      return;
    }
  }

  // İlk kez oynayan kullanıcı: Seviye 1 kale + özel FETİH 1453 kızıl sancak!
  const demoCity = CASTLE.createCityState("demo", { n: "Bursa", pop: 250000, cap: true }, { isPlayerStart: true });
  const initFlag = { flagId: "fetih1453", color: "#8c1d2c" };
  S = { p: initFlag, lvl: 1, kl: 0, b: demoCity.b, ut: demoCity.ut, cs: { demo: demoCity }, cur: "demo", own: { demo: 1 }, exp: [] };
  rebuildCastle(demoCity, initFlag, { forceSceneSwitch: true });
  placeAll();
  spawnNpcs();
  if (typeof resetCameraToKeepCenter === "function") resetCameraToKeepCenter(demoCity, true);
  S = null;
}

function toMenu() {
  mode = "menu";
  SIEGE.leaveView();
  if (typeof MODELS !== "undefined") MODELS.bumpSceneGen();
  cancelEditMode(true);
  closeAllModals();
  S = null;
  ["#top", "#armyBox", "#ctxBar", "#siegeHud", "#help", "#map", "#create"].forEach((i) => show(i, 0));
  show("#menu", 1);
  demo();
}

function openMap() {
  mode = "map";
  cancelEditMode(true);
  closeAllModals();
  show("#map", 1);
  show("#armyBox", 0);
  show("#ctxBar", 0);
  show("#siegeHud", 0);
  show("#help", 0);
  W.sel = null;
  $("#mp").style.display = "none";
  const p = (W.byKey && W.byKey[S.cur]) || { x: S.p.lon, y: S.p.lat };
  W.focus(p.x, p.y, 16);
  updateTopBar();
}

function openCastle(preserveCamera) {
  mode = "castle";
  if (S && S.cur && typeof activateWatchedCastle === "function") {
    activateWatchedCastle(S.cur, "castle");
  }
  if (typeof resetCameraToKeepCenter === "function") {
    resetCameraToKeepCenter(cityObj(), !preserveCamera);
  }
  show("#map", 0);
  show("#siegeHud", 0);
  show("#help", 1);
  updateTopBar();
  updateArmyBox();
  renderContextBar();
}

function startGame(st) {
  ++_menuPreviewToken;
  S = migrateSave(st);
  loadCastle(S.cur);
  ["#menu", "#create", "#info"].forEach((i) => show(i, 0));
  show("#top", 1);
  // Temel akış: oyuncu doğrudan kendi kalesini yukarıdan 3B görsün!
  openCastle(false);
  toast(`${S.p.ruler}, ${cityNameOf(S.cur)} kalesinde hüküm sürüyor.`);
}

// Bayrak Seçici (Adım 3: Ülke bayrağı veya bağımsız Beylik sancağı!)
function renderFlagPicker() {
  const grid = $("#flagPicker");
  if (!grid || !pk.c) return;
  const col = $("#fColor").value || "#8c1d2c";
  grid.innerHTML = FX.BEYLIK_FLAGS.map((fl) => {
    const prof = { flagId: fl.id, iso: pk.c.iso, a3: pk.c.a3, name: pk.c.name, color: col };
    const src = FX.getFlagUrlForProfile(prof);
    return `
      <div class="flag-opt ${pk.flagId === fl.id ? "sel" : ""}" data-fid="${fl.id}">
        <img src="${src}" alt="${fl.name}" onerror="this.src='${FX.renderFlagCanvas(prof).toDataURL()}'">
        <span>${fl.name}</span>
      </div>`;
  }).join("");
  grid.querySelectorAll(".flag-opt").forEach((el) => {
    el.onclick = () => {
      pk.flagId = el.dataset.fid;
      renderFlagPicker();
    };
  });
}

$("#fColor").oninput = () => {
  if (!$("#st3").hidden) renderFlagPicker();
};

$("#bNew").onclick = async () => {
  show("#menu", 0);
  show("#create", 1);
  step(1);
  $("#lC").textContent = "Yerel harita hazırlanıyor…";
  try {
    await W.load();
    listC("");
  } catch (e) {
    $("#lC").textContent = (e && e.message) || "Yerel harita dosyası yüklenemedi.";
  }
};

$("#bBack").onclick = () => (curStep === 1 ? (show("#create", 0), show("#menu", 1)) : step(curStep - 1));

function listC(q) {
  q = L2(q);
  const matchCountry = (c) => !q || L2(c.name).includes(q) || (c.aliases || []).some((al) => L2(al).includes(q));
  $("#lC").innerHTML = W.C.filter(matchCountry)
    .sort((a, b) => a.name.localeCompare(b.name, "tr"))
    .map((c) => {
      const flagUrl = FL(c, c.a3);
      return `<div class="it" data-a="${c.a3}">${flagUrl ? `<img src="${flagUrl}" alt="${c.name}" onerror="this.style.visibility='hidden'">` : `<span style="width:30px;height:20px;display:inline-block;background:#3a3228;border:1px solid #4a4237"></span>`}${c.name}<small>${c.n} şehir</small></div>`;
    })
    .join("");
}
$("#qC").oninput = (e) => listC(e.target.value);
$("#lC").onclick = (e) => {
  const it = e.target.closest(".it");
  if (!it) return;
  pk.c = W.C.find((c) => c.a3 === it.dataset.a);
  pk.l = W.P.filter((p) => p.a3 === pk.c.a3);
  if (!pk.l.length) { toast("Bu ülke için şehir verisi yok."); return; }
  $("#cN").textContent = pk.c.name;
  $("#qS").value = "";
  step(2);
  listS("");
};

function listS(q) {
  q = L2(q);
  $("#lS").innerHTML = pk.l
    .map((p, i) => [p, i])
    .filter(([p]) => L2(p.n).includes(q) || (typeof I18N !== "undefined" && L2(I18N.cityName(p.n)).includes(q)))
    .map(([p, i]) => {
      const disp = typeof I18N !== "undefined" ? I18N.cityName(p.n) : p.n;
      return `<div class="it" data-i="${i}">${disp}${p.cap ? " ★" : ""}<small>${p.pop ? fmt(p.pop) : ""} · ${p.g0} asker</small></div>`;
    })
    .join("");
}
$("#qS").oninput = (e) => listS(e.target.value);
$("#lS").onclick = (e) => {
  const it = e.target.closest(".it");
  if (!it) return;
  pk.s = pk.l[+it.dataset.i];
  pk.flagId = "country";
  const disp = typeof I18N !== "undefined" ? I18N.cityName(pk.s.n) : pk.s.n;
  $("#sN").textContent = disp + ", " + pk.c.name;
  step(3);
  renderFlagPicker();
};

$("#bStart").onclick = () => {
  startGame(
    newGame({
      name: $("#fName").value.trim() || "Kayı Beyliği",
      ruler: $("#fRuler").value.trim() || "Osman Bey",
      country: pk.c.name,
      a3: pk.c.a3,
      iso: pk.c.iso,
      flagId: pk.flagId || "country",
      city: pk.s.n,
      lon: pk.s.x,
      lat: pk.s.y,
      color: $("#fColor").value
    })
  );
  save();
};

$("#bCont").onclick = async () => {
  const { data, fromBackup } = await loadLocalSaveWithBackup();
  if (!data) { toast("Kayıtlı yerel oyun bulunamadı."); return; }
  try {
    await W.load();
  } catch (e) {
    toast((e && e.message) || "Yerel harita dosyası yüklenemedi.");
    return;
  }
  startGame(data);
  if (fromBackup) toast("Son geçerli yerel yedekten yüklendi.");
};

// Üst Bar Kontrolleri (Harita · Çekiç/İnşaat · Kılıç/Birlikler · Kapı · Savunmayı Yönet · Menü)
$("#bMap").onclick = () => {
  if (!S) return;
  if (mode === "map") returnToCastle(true);
  else {
    SIEGE.leaveView();
    openMap();
  }
};
$("#bBuild").onclick = () => {
  if (!S) return;
  if ($("#modalBuild").classList.contains("on")) {
    show("#modalBuild", 0);
    updateTopBar();
  } else {
    openBuildModal();
  }
};
$("#bUnits").onclick = () => {
  if (!S) return;
  if ($("#modalUnits").classList.contains("on")) {
    show("#modalUnits", 0);
    updateTopBar();
  } else {
    openUnitsModal();
  }
};
$("#bGate").onclick = () => {
  if (!S) return;
  toggleCastleGates();
};
const btnManageDef = $("#bManageDef");
if (btnManageDef) btnManageDef.onclick = () => openBastionsModal();
const btnUnitsToBastions = $("#bUnitsToBastions");
if (btnUnitsToBastions) btnUnitsToBastions.onclick = () => openBastionsModal();
// Bölüm 25: Gizli Beylik Altın Ekleme Paneli + Normal Menü Tıklaması
// Kesin dizi: (1) 2 sn basılı tut -> (2) bırak -> (3) <= 1 sn içinde tekrar bas -> (4) 2 sn basılı tut -> (5) bırakınca BEYLİK YÖNETİMİ açılır!
function openSecretGoldModal() {
  if (!S) return;
  closeAllModals();
  const el = $("#secretCurGold");
  if (el) el.textContent = fmt(cityGold());
  const inp = $("#secretGoldAmt");
  if (inp) inp.value = "";
  show("#modalSecretGold", 1);
}

(function bindMenuAndSecretGesture() {
  const menuBtn = $("#bMenu");
  if (menuBtn) {
    menuBtn.onclick = () => {
      if (!S) return;
      if ($("#modalSys").classList.contains("on")) show("#modalSys", 0);
      else {
        closeAllModals();
        const chk = $("#chkWildlife");
        if (chk && typeof WILDLIFE !== "undefined") chk.checked = WILDLIFE.isEnabled();
        const sel = $("#selLangSys");
        if (sel && typeof I18N !== "undefined") sel.value = I18N.getLang();
        show("#modalSys", 1);
      }
    };
  }

  // Gizli Beylik Yönetimi açma dizisi: Menü düğmesinin hemen solundaki ŞEHİR İSMİ düğmesinde
  // (1) >=1 sn basılı tut -> bırak -> (2) <1 sn içinde tekrar bas -> (3) >=1 sn basılı tut -> bırak!
  const cityBtn = $("#hCityChip");
  if (cityBtn) {
    let stepState = 0; // 0: idle, 1: holding1, 2: released1, 3: holding2
    let pressDownAt = 0;
    let release1At = 0;
    let activePointerId = null;
    let suppressNextClick = false;

    cityBtn.addEventListener("contextmenu", (e) => e.preventDefault());

    cityBtn.addEventListener("pointerdown", (e) => {
      if (!S || (e.pointerType === "mouse" && e.button !== 0)) return;
      activePointerId = e.pointerId;
      try { cityBtn.setPointerCapture(e.pointerId); } catch {}
      const now = performance.now();
      if (stepState === 2 && (now - release1At) < 1000) {
        stepState = 3;
      } else {
        stepState = 1;
      }
      pressDownAt = now;
    });

    const handleRelease = (e) => {
      if (!S || stepState === 0) return;
      if (activePointerId != null && e.pointerId !== activePointerId) return;
      activePointerId = null;
      const now = performance.now();
      const heldMs = now - pressDownAt;
      if (stepState === 1) {
        if (heldMs >= 1000) {
          stepState = 2;
          release1At = now;
          suppressNextClick = true;
        } else {
          stepState = 0;
          suppressNextClick = false;
        }
      } else if (stepState === 3) {
        stepState = 0;
        if (heldMs >= 1000) {
          suppressNextClick = true;
          openSecretGoldModal();
        } else {
          suppressNextClick = false;
        }
      }
    };

    cityBtn.addEventListener("pointerup", handleRelease);
    cityBtn.addEventListener("pointercancel", () => { stepState = 0; activePointerId = null; });
    cityBtn.addEventListener("click", (e) => {
      if (suppressNextClick) {
        suppressNextClick = false;
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);
  }

  const closeSecret = $("#bSecretClose");
  if (closeSecret) closeSecret.onclick = () => show("#modalSecretGold", 0);
  const addSecretBtn = $("#bSecretAddGold");
  if (addSecretBtn) {
    addSecretBtn.onclick = () => {
      if (!S || !S.cs || !S.cs[S.cur]) return;
      const inp = $("#secretGoldAmt");
      const raw = inp ? String(inp.value || "").trim() : "";
      if (!/^\d+$/.test(raw)) { toast("Yalnızca pozitif tam sayı girin."); return; }
      const amt = Number(raw);
      if (!Number.isSafeInteger(amt) || amt <= 0 || amt > 1000000000) {
        toast("Geçersiz miktar (1 – 1.000.000.000).");
        return;
      }
      refundCityGold(amt, S.cur); // YALNIZCA oyuncunun aktif hazinesine EKLER (botlara dokunmaz!)
      if (inp) inp.value = "";
      const curEl = $("#secretCurGold");
      if (curEl) curEl.textContent = fmt(cityGold());
      updateArmyBox();
      updateTopBar();
      if ($("#modalBuild").classList.contains("on")) renderBuildModal();
      if ($("#modalUnits").classList.contains("on")) renderUnitsModal();
      save();
      toast(`+${fmt(amt)} Altın beylik hazinesine eklendi.`);
    };
  }
})();

// Bölüm 20: Çevrimdışı TR / EN / RU Canlı Dil Uygulayıcısı (özel beylik/hükümdar adlarına dokunmaz!)
function applyI18nToDom() {
  if (typeof I18N === "undefined") return;
  const lang = I18N.getLang();
  document.documentElement.lang = lang;
  const bindText = (sel, key) => { const el = $(sel); if (el) el.textContent = I18N.t(key, el.textContent); };
  bindText("#bNew", "menu_new");
  bindText("#bCont", "menu_cont");
  bindText("#bHow", "menu_how");
  bindText("#bAbout", "menu_about");
  bindText("#bMap", "nav_map");
  bindText("#bManageDef", "nav_def");
  bindText("#bMenu", "nav_menu");
  bindText("#lblSumArmy", "sum_army");
  bindText("#lblSumPower", "sum_power");
  bindText("#lblSumGold", "sum_gold");
  bindText("#lblSumPop", "sum_pop");
  bindText("#btnSkipDepart", "skip_depart");
  bindText("#bSysSave", "sys_save");
  bindText("#lblSysWildlife", "sys_wildlife");
  bindText("#lblSysLang", "sys_lang");
  bindText("#bSysHow", "sys_how");
  bindText("#bSysDelSave", "sys_del");
  bindText("#bSysMenu", "sys_menu");
  bindText("#secretTitle", "secret_title");
  bindText("#lblSecretCur", "secret_cur");
  bindText("#lblSecretAmt", "secret_amt");
  bindText("#bSecretAddGold", "secret_add");

  document.querySelectorAll("#langBar .lang-pill").forEach((b) => {
    b.classList.toggle("on", b.dataset.lang === lang);
  });
  const selSys = $("#selLangSys");
  if (selSys) selSys.value = lang;

  _lastArmySig = "";
  updateArmyBox();
  if (S) updateTopBar();
  const c = cityObj();
  if (c && typeof TERRAIN !== "undefined" && TERRAIN.updateArmyYardSigns) {
    TERRAIN.updateArmyYardSigns(c);
  }
  if ($("#modalBuild").classList.contains("on")) renderBuildModal();
  if ($("#modalUnits").classList.contains("on")) renderUnitsModal();
  if ($("#modalBastions").classList.contains("on")) openBastionsModal();
  if (typeof W !== "undefined" && W.invalidateCache) W.invalidateCache();
}
window.applyI18nToDom = applyI18nToDom;

document.querySelectorAll("#langBar .lang-pill").forEach((b) => {
  b.onclick = () => { if (typeof I18N !== "undefined") I18N.setLang(b.dataset.lang); };
});
const selLangSys = $("#selLangSys");
if (selLangSys) {
  selLangSys.onchange = (e) => { if (typeof I18N !== "undefined") I18N.setLang(e.target.value); };
}
if (typeof I18N !== "undefined") {
  I18N.loadAll().then(applyI18nToDom);
}

$("#bSysSave").onclick = () => { save(true); show("#modalSys", 0); };
$("#bSysHow").onclick = () => { show("#modalSys", 0); showHow(); };
const chkWild = $("#chkWildlife");
if (chkWild) {
  chkWild.onchange = () => {
    if (typeof WILDLIFE !== "undefined") WILDLIFE.setEnabled(chkWild.checked);
    toast(chkWild.checked ? "Doğa canlıları açıldı." : "Doğa canlıları kapatıldı.");
  };
}
const btnDelSave = $("#bSysDelSave");
if (btnDelSave) {
  btnDelSave.onclick = async () => {
    if (!confirm("Yerel kayıt ve yedek kalıcı olarak silinecek. Emin misiniz?")) return;
    await idbSet("auto", null);
    await idbSet("auto_backup", null);
    toast("Yerel kayıt silindi.");
    show("#modalSys", 0);
  };
}
$("#bSysMenu").onclick = () => { save(); toMenu(); };

function showHow() {
  info(
    "Nasıl Oynanır?",
    `<p><b>1. Kaleni Yönet:</b> Üst bardaki Çekiç simgesiyle Ana Başkent Binasını (10 seviye), Kışlayı ve Kale Duvarlarını yükselt; Duvar Düzeni sekmesinden yeni sur kur (yerleştirmeden önce R ile döndürebilirsin, yerleşen duvar sabit kalır). Çevredeki ağaçlara tıklayarak kaldırıp yerlerine duvar kurabilirsin.</p>
     <p><b>2. Kapı ve Sur Savunması:</b> Üst bardaki Kapı düğmesiyle kalenin kapılarını açıp kapatabilirsin. Herhangi bir duvara veya kuleye tıklayarak yükseltebilir ve üzerine asker/savunma ekipmanı (top, kızgın yağ) yerleştirebilirsin.</p>
     <p><b>3. Birlikler ve Canlı Kuşatma:</b> Kılıç simgesiyle yiyecek şartı olmadan asker eğit ve birliklerini yükselt. Harita üzerinden hedef bir şehir seçip sefer başlat; ordunun kapıdan çıkıp kavisli taş yolda ilerlemesini ve hedef kaledeki canlı 3B kuşatmayı izle!</p>
     <p><b>4. Fetih Ganimeti:</b> Fethedilen her şehrin ganimetinin %75'i o kalenin yerel hazinesine geçer (%25 savaş kaybıdır) ve yalnızca o kalede harcanır.</p>`
  );
}
$("#bHow").onclick = showHow;
$("#bAbout").onclick = () =>
  info(
    "Hakkında",
    `<div class="about-wrap">
      <img class="about-logo" src="assets/icons/fetih1453-logo.png?v=2" alt="FETİH 1453">
      <div class="about-title">FETİH 1453</div>
      <div class="about-dev">ATA SOFTWARE tarafından geliştirilmiştir.</div>
      <p class="about-p">FETİH 1453, tamamen Türk yapımı bir strateji ve fetih oyunudur. Türk milletinin tarihinden, kültüründen ve mücadele ruhundan ilham alınarak geliştirilmiştir.</p>
      <p class="about-p">Türkiye'de, Türk yazılımcılığına ve oyun sektörüne katkı sağlamak amacıyla hazırlanmıştır.</p>
      <div class="about-tr-badge">
        <svg class="about-tr-flag" viewBox="0 0 36 24" aria-hidden="true">
          <rect width="36" height="24" rx="2" fill="#E30A17"/>
          <circle cx="13.5" cy="12" r="6" fill="#fff"/>
          <circle cx="15" cy="12" r="4.8" fill="#E30A17"/>
          <polygon fill="#fff" points="19.1,12 22.9,10.76 20.55,14 20.55,10 22.9,13.24"/>
        </svg>
        <span>TÜRKİYE'DE GELİŞTİRİLMİŞTİR</span>
      </div>
      <blockquote class="about-quote">
        <div class="about-quote-text">“Türk, öğün, çalış, güven.”</div>
        <cite class="about-quote-author">Gazi Mustafa Kemal Atatürk</cite>
      </blockquote>
      <div class="about-copy">© 2026 ATA SOFTWARE — Tüm Hakları Saklıdır.</div>
    </div>`
  );

// Başlat
toMenu();
requestAnimationFrame(loop);
