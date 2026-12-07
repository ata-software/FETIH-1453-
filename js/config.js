// Fetih 1453 — Merkezi Denge, Ekonomi, Kapasite, Güç, Yerel Bayrak ve Portre Yapılandırması (Tek Kaynak)
(function () {
  // 1. Birlik başına sabit kapasite bedelleri (Bölüm 6 & 8)
  const UNIT_CAP = {
    piyade: 1,
    okcu: 1,
    mizrak: 2,
    atli: 3,
    tufek: 4,
    agir: 5,
    topcu: 8
  };

  // Bölüm 4: Kesin 10 Seviyeli Altın Eğitim Fiyatı Tablosu (odun/taş/yiyecek YOK!)
  const UNIT_TRAIN_GOLD_BY_LV = {
    piyade: [30, 60, 90, 120, 150, 300, 500, 550, 600, 650],
    okcu:   [45, 90, 135, 180, 225, 450, 750, 825, 900, 975],
    mizrak: [55, 110, 165, 220, 275, 550, 917, 1008, 1100, 1192],
    atli:   [65, 130, 195, 260, 325, 650, 1083, 1192, 1300, 1408],
    tufek:  [100, 180, 260, 340, 420, 780, 1257, 1383, 1510, 1637],
    agir:   [110, 200, 290, 380, 470, 880, 1423, 1567, 1710, 1853],
    topcu:  [120, 220, 320, 420, 520, 980, 1590, 1750, 1910, 2070]
  };

  function trainCostForUnit(type, level = 1) {
    const k = type === "kilic" ? "topcu" : type;
    const row = UNIT_TRAIN_GOLD_BY_LV[k] || UNIT_TRAIN_GOLD_BY_LV.piyade;
    const idx = Math.max(0, Math.min(row.length - 1, Math.round(level || 1) - 1));
    return row[idx];
  }

  // Bölüm 6: Adet başına sabit Hemen Bitir ücreti
  const FINISH_FEE_PER_UNIT = {
    piyade: 3,
    okcu: 3,
    mizrak: 7,
    atli: 11,
    tufek: 15,
    agir: 19,
    topcu: 23
  };

  function finishFeeForUnit(type) {
    const k = type === "kilic" ? "topcu" : type;
    return FINISH_FEE_PER_UNIT[k] || 3;
  }

  // Bölüm 8: Kışla seviyeleri (maks 7) ve kesin birlik açılma sırası
  const MAX_BARRACKS_LV = 7;
  const BARRACKS_UNLOCKS = [
    { kl: 1, reqKeep: 1, unit: "piyade" },
    { kl: 2, reqKeep: 3, unit: "okcu" },
    { kl: 3, reqKeep: 4, unit: "mizrak" },
    { kl: 4, reqKeep: 5, unit: "atli" },
    { kl: 5, reqKeep: 6, unit: "tufek" },
    { kl: 6, reqKeep: 7, unit: "agir" },
    { kl: 7, reqKeep: 8, unit: "topcu" }
  ];

  function requiredKeepForBarracks(nextKl) {
    const row = BARRACKS_UNLOCKS.find((x) => x.kl === nextKl);
    return row ? row.reqKeep : 10;
  }

  // Bölüm 18: Oyuncuya özel Ana Kale yükseltme şartları (döngüsüz, doğrulanabilir!)
  const PLAYER_KEEP_UPGRADE_REQ = {
    2:  { conquests: 1,  units: { piyade: 2 }, keep: 1, barracks: 0, wall: 1 },
    3:  { conquests: 3,  units: { piyade: 2 }, keep: 2, barracks: 0, wall: 2 },
    4:  { conquests: 5,  units: { piyade: 3, okcu: 3 }, keep: 3, barracks: 2, wall: 3 },
    5:  { conquests: 8,  units: { mizrak: 3 }, keep: 4, barracks: 3, wall: 4 },
    6:  { conquests: 12, units: { atli: 4 }, keep: 5, barracks: 4, wall: 5 },
    7:  { conquests: 18, units: { tufek: 5 }, keep: 6, barracks: 5, wall: 6 },
    8:  { conquests: 25, units: { agir: 6 }, keep: 7, barracks: 6, wall: 7 },
    9:  { conquests: 35, units: { topcu: 7 }, keep: 8, barracks: 7, wall: 8 },
    10: { conquests: 50, units: { topcu: 8, agir: 8 }, keep: 9, barracks: 7, wall: 9 }
  };

  // 2. Kapasite bedeline göre eğitim süreleri (Bölüm 6.2):
  // 1 cap -> 7 sn; 2+ cap -> 12 + 4 * (cap - 2) sn (2->12, 3->16, 4->20, 5->24, 6->28, 7->32, 8->36)
  function trainDurationForCap(cap) {
    const c = Math.max(1, Math.round(cap || 1));
    return c <= 1 ? 7 : 12 + 4 * (c - 2);
  }

  function trainDurationForUnit(type) {
    const k = type === "kilic" ? "topcu" : type;
    return trainDurationForCap(UNIT_CAP[k] || 1);
  }

  // 3. Ana Kale Seviyesi (1..10): Kapasite, Sivil Nüfus, 5 dk Vergi ve Rakip Temel Başlangıç Hazinesi (Bölüm 6 & 20.3)
  const KEEP_LEVELS = {
    1:  { cap: 250, pop: 300,  baseTreasury: 11000, keepBaseHp: 300 },
    2:  { cap: 320, pop: 450,  baseTreasury: 15000, keepBaseHp: 360 },
    3:  { cap: 410, pop: 650,  baseTreasury: 20000, keepBaseHp: 420 },
    4:  { cap: 470, pop: 900,  baseTreasury: 27000, keepBaseHp: 480 },
    5:  { cap: 530, pop: 1200, baseTreasury: 36000, keepBaseHp: 540 },
    6:  { cap: 560, pop: 1550, baseTreasury: 47000, keepBaseHp: 600 },
    7:  { cap: 590, pop: 1950, baseTreasury: 60000, keepBaseHp: 660 },
    8:  { cap: 620, pop: 2400, baseTreasury: 76000, keepBaseHp: 720 },
    9:  { cap: 650, pop: 2900, baseTreasury: 95000, keepBaseHp: 780 },
    10: { cap: 680, pop: 3500, baseTreasury: 120000, keepBaseHp: 840 }
  };

  function keepLevelInfo(lv) {
    const clamped = Math.max(1, Math.min(10, Math.round(lv || 1)));
    return KEEP_LEVELS[clamped];
  }

  // 4. Ekonomi & Yükseltme Denge Sabitleri (Bölüm 20 & 27.1)
  const ECONOMY = {
    playerStartGold: 15000,
    rivalMinStartGold: 8000,
    taxIntervalSec: 300, // 5 dakika aktif oyun süresi
    taxRate: 1.0,        // floor(nüfus * taxRate)
    lootRatio: 0.75      // %75 fetih ganimeti -> kaynak kaleye, %25 hedef kalede kalır
  };

  const SCALING = {
    keepHpPerLv: 0.20, // Seviye L çarpanı: 1 + 0.20 * (L - 1)
    wallHpPerLv: 0.20, // Seviye L çarpanı: 1 + 0.20 * (L - 1)
    unitHpPerLv: 0.15, // Seviye L çarpanı: 1 + 0.15 * (L - 1)
    unitAtkPerLv: 0.10, // Seviye L çarpanı: 1 + 0.10 * (L - 1)
    unitDefPerLv: 0.12
  };

  function keepMaxHp(lv) {
    const l = Math.max(1, Math.min(10, Math.round(lv || 1)));
    const base = 300;
    const legacyMax = Math.max(base + (l - 1) * 60, Math.round(base * (1 + SCALING.keepHpPerLv * (l - 1))));
    return legacyMax + l * 300 + l * 400; // Önceki bonus korunur; ek 400 HP/seviye.
  }

  const MAX_COMBAT_LEVEL = 10;
  function clampCombatLevel(value) {
    const n = Number(value);
    return Number.isNaN(n) ? 1 : Math.max(1, Math.min(MAX_COMBAT_LEVEL, Math.round(n)));
  }

  function wallMaxHpByKind(kind, lv) {
    const l = clampCombatLevel(lv);
    const base = kind === "gate" ? 360 : kind === "tower" ? 310 : 220;
    const val = Math.round(base * (1 + SCALING.wallHpPerLv * (l - 1)));
    return Math.max(base + (l - 1) * 20, val);
  }

  // 5. Ortak Birlik Gücü Hesabı (Bölüm 10.2 & 20.4 — arayüz, canlı savaş, arka plan simülasyonu ve hazine aynı formülü kullanır!)
  function computeUnitPower(type, level = 1, hpRatio = 1) {
    const k = type === "kilic" ? "topcu" : type;
    if (typeof getUnitStats !== "function") return 10;
    const st = getUnitStats(k, level);
    const r = Math.max(0, Math.min(1, hpRatio));
    const offense = st.a * (st.artillery ? 1.55 : st.firearm ? 1.25 : st.ranged ? 1.15 : st.mounted ? 1.12 : 1.0);
    const durability = st.h * 0.24 + st.d * 2.1;
    const mobility = st.spd * 1.4 + (st.range > 4 ? Math.min(10, st.range * 0.35) : 0);
    return Math.max(1, (offense * 1.9 + durability + mobility) * (0.25 + 0.75 * r));
  }

  function computeArmyPower(utMap, unitLevels, bastionGuards) {
    let total = 0;
    const lvOf = (t) => clampCombatLevel(unitLevels && unitLevels[t]);
    if (utMap) {
      for (const k of Object.keys(utMap)) {
        const cnt = Math.max(0, utMap[k] || 0);
        if (cnt > 0) total += cnt * computeUnitPower(k, lvOf(k), 1);
      }
    }
    if (Array.isArray(bastionGuards)) {
      for (const g of bastionGuards) {
        if (g && g.unitType && g.alive !== false) {
          total += computeUnitPower(g.unitType, g.level || lvOf(g.unitType), 1);
        }
      }
    }
    return Math.round(total);
  }

  function computeGref(keepLv) {
    const cap = keepLevelInfo(keepLv).cap;
    return cap * computeUnitPower("piyade", 1, 1);
  }

  // Bölüm 20.4: Rakip başlangıç hazinesi formülü (yalnızca dünya kuruluşunda 1 kez hesaplanır!)
  function computeRivalStartTreasury(keepLv, pop, garrisonPower) {
    const info = keepLevelInfo(keepLv);
    const B = info.baseTreasury;
    const P0 = info.pop;
    const P = Math.max(0, pop != null ? pop : P0);
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const popFactor = 0.75 + 0.25 * clamp(P0 > 0 ? P / P0 : 1, 0, 2);
    const Gref = computeGref(keepLv);
    const gRatio = Gref > 0 ? Math.max(0, garrisonPower || 0) / Gref : 0;
    const powerFactor = 1 + 0.50 * clamp(gRatio, 0, 2);
    return Math.max(ECONOMY.rivalMinStartGold, B, Math.floor(B * popFactor * powerFactor));
  }

  // 6. Bot Yapılandırma Tablosu (Bölüm 12 & 13)
  const BOT = {
    decisionMinSec: 30,
    decisionMaxSec: 60,
    playerGraceSec: 1800,         // Yeni oyunda 30 dk aktif oyun süresi koruması
    playerCooldownSec: 1500,      // Oyuncuya saldırı sonrası en az 25 dk toparlanma
    singleCastleExtraSec: 900,    // Tek kalesi kalana ek +15 dk toparlanma
    personalities: ["savunmaci", "dengeli", "yayilmaci"],
    personalityWeights: {
      savunmaci: { wait: 18, train: 36, upgrade: 30, defense: 22, campaign: 12 },
      dengeli:   { wait: 12, train: 30, upgrade: 24, defense: 14, campaign: 28 },
      yayilmaci: { wait: 8,  train: 28, upgrade: 16, defense: 10, campaign: 44 }
    },
    levelDist: [
      { min: 1, max: 3, weight: 0.40 },
      { min: 4, max: 7, weight: 0.40 },
      { min: 8, max: 10, weight: 0.20 }
    ]
  };

  // 7. Kalıcı 4 Burç Muhafızı Kuralları (Bölüm 5, 5.1, 5.2, 27.3, 28)
  const BASTION_ALLOWED_TYPES = ["okcu", "tufek", "topcu"];
  // Otomatik mod önceliği: Sur Topçusu > Tüfekçi > Okçu
  const BASTION_AUTO_PRIORITY = ["topcu", "tufek", "okcu"];
  const BASTION_SLOT_IDS = ["bastion_1", "bastion_2", "bastion_3", "bastion_4"];

  // 8. Statik 1. Seviye Bina Önizlemeleri ve 7 Birlik Portresi (100% Yerel PNG!)
  const UNIT_PORTRAITS = {
    piyade: "assets/portraits/piyade.png",
    okcu:   "assets/portraits/okcu.png",
    mizrak: "assets/portraits/mizrak.png",
    topcu:  "assets/portraits/topcu.png",
    atli:   "assets/portraits/atli.png",
    tufek:  "assets/portraits/tufek.png",
    agir:   "assets/portraits/agir.png"
  };

  const BUILD_PREVIEWS = {
    keep:  "assets/previews/keep_lv1.png",
    kisla: "assets/previews/kisla_lv1.png",
    wall:  "assets/previews/wall_lv1.png",
    tower: "assets/previews/tower_lv1.png",
    gate:  "assets/previews/gate_lv1.png"
  };

  // 9. KKTC Kalıcı Kimlik Eşleştirici ve 100% Çevrimdışı Yerel Bayrak Çözümleyici (Bölüm 2 & 24)
  // Kesinlikle yalnızca "Kıbrıs" kelimesine göre eşleştirme YAPMAZ! Kıbrıs Cumhuriyeti (CYP) korunur!
  const KKTC_EXACT_NAMES = new Set([
    "kktc",
    "kuzey kıbrıs türk cumhuriyeti",
    "kuzey kibris turk cumhuriyeti",
    "kuzey kıbrıs",
    "kuzey kibris",
    "northern cyprus",
    "n. cyprus",
    "turkish republic of northern cyprus",
    "trnc"
  ]);

  function isKktcCountry(objOrStr) {
    if (!objOrStr) return false;
    if (typeof objOrStr === "string") {
      const s = objOrStr.trim().toLowerCase();
      if (s === "cyn" || s === "kktc") return true;
      return KKTC_EXACT_NAMES.has(s);
    }
    if (objOrStr.a3 && String(objOrStr.a3).toUpperCase() === "CYN") return true;
    if (objOrStr.ADM0_A3 && String(objOrStr.ADM0_A3).toUpperCase() === "CYN") return true;
    if (objOrStr.iso && String(objOrStr.iso).toLowerCase() === "kktc") return true;
    for (const f of [objOrStr.name, objOrStr.NAME_TR, objOrStr.NAME, objOrStr.ADMIN, objOrStr.country]) {
      if (f && KKTC_EXACT_NAMES.has(String(f).trim().toLowerCase())) return true;
    }
    return false;
  }

  function resolveCountryFlagPath(countryOrIso, a3Hint) {
    if (a3Hint && String(a3Hint).toUpperCase() === "CYN") return "assets/flags/kktc.png";
    if (isKktcCountry(countryOrIso)) return "assets/flags/kktc.png";
    const iso = typeof countryOrIso === "string"
      ? countryOrIso
      : (countryOrIso && (countryOrIso.iso || countryOrIso.ISO_A2_EH || countryOrIso.ISO_A2)) || "";
    const clean = String(iso).trim().toLowerCase();
    if (clean === "kktc") return "assets/flags/kktc.png";
    if (/^[a-z]{2}$/.test(clean)) return `assets/flags/${clean}.png`;
    return "";
  }

  // 10. Yerel Depolama & Ayar Tercihleri (Bölüm 29)
  const PREFS_KEY = "fetih1453_prefs_v1";
  function loadPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return { wildlifeEnabled: parsed.wildlifeEnabled !== false };
    } catch {
      return { wildlifeEnabled: true };
    }
  }
  function savePrefs(prefs) {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ wildlifeEnabled: prefs.wildlifeEnabled !== false }));
    } catch {}
  }

  // 11. Deterministik PRNG (Kayıtlı tohum / bot RNG / savaş simülasyonu için)
  function nextRng(stateObj) {
    let x = (stateObj.rngState >>> 0) || 14531453;
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    stateObj.rngState = x;
    return x / 4294967296;
  }

  window.CFG = {
    UNIT_CAP,
    UNIT_TRAIN_GOLD_BY_LV,
    trainCostForUnit,
    FINISH_FEE_PER_UNIT,
    finishFeeForUnit,
    MAX_BARRACKS_LV,
    BARRACKS_UNLOCKS,
    requiredKeepForBarracks,
    PLAYER_KEEP_UPGRADE_REQ,
    trainDurationForCap,
    trainDurationForUnit,
    KEEP_LEVELS,
    keepLevelInfo,
    ECONOMY,
    SCALING,
    keepMaxHp,
    MAX_COMBAT_LEVEL,
    clampCombatLevel,
    wallMaxHpByKind,
    computeUnitPower,
    computeArmyPower,
    computeGref,
    computeRivalStartTreasury,
    BOT,
    BASTION_ALLOWED_TYPES,
    BASTION_AUTO_PRIORITY,
    BASTION_SLOT_IDS,
    UNIT_PORTRAITS,
    BUILD_PREVIEWS,
    isKktcCountry,
    resolveCountryFlagPath,
    loadPrefs,
    savePrefs,
    nextRng
  };
})();
