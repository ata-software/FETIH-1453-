// Bölüm 12, 13, 20.3 & 27.2: Her diğer ülkede 3 bağımsız bot devleti, merkezi 5 dk toplu vergi zamanlayıcısı,
// kademeli yerel yapay zekâ karar döngüsü ve oyuncuya yönelik küresel tek saldırı koruması.
(function () {
  const BOT_PREFIXES = [
    "Ak", "Kara", "Kızıl", "Altın", "Demir", "Boz", "Gök", "Tuğ", "Sancak", "Yıldırım",
    "Hilal", "Doğan", "Kartal", "Aslan", "Kurt", "Şahin", "Tuna", "Meriç", "Hazar", "Turan"
  ];
  const BOT_SUFFIXES = ["Beyliği", "Hanlığı", "Atabeyliği", "Emirliği", "Sancağı", "Ocağı"];
  const BOT_FLAGS = ["osmanli", "kayi", "uchilal", "selcuk", "altin"];
  const TURKIC_A3 = new Set(["TUR", "AZE", "KAZ", "UZB", "KGZ", "TKM", "CYN"]);
  const WORLD_REGION_ISOS = {
    east_europe: ["ru", "ua", "by", "pl", "ro", "bg", "rs", "hu", "cz", "sk"],
    west_europe: ["gb", "de", "fr", "it", "es", "pt", "nl", "be", "se", "no", "ch", "at", "gr", "ie"],
    middle_east: ["iq", "sa", "ir", "sy", "jo", "ae", "om", "ye", "qa", "kw", "bh", "eg", "lb"],
    asia: ["cn", "jp", "kr", "in", "pk", "id", "th", "vn", "my", "ph", "bd", "mn"],
    americas: ["us", "ca", "mx", "br", "ar", "cl", "co", "pe", "ve"],
    africa: ["eg", "ma", "dz", "tn", "ly", "et", "ng", "za", "ke", "sd", "cd"]
  };
  const DIVERSE_POOL_ALL = [
    "ru", "gb", "us", "iq", "sa", "ir", "de", "fr", "cn", "jp", "it", "es",
    "tr", "az", "kz", "uz", "pl", "ua", "ro", "gr", "eg", "ma", "br", "in", "kr", "se", "nl", "pt"
  ];

  function pickRegionForCoords(lon, lat) {
    if (lon < -30) return WORLD_REGION_ISOS.americas;
    if (lat < 33 && lon >= -20 && lon <= 52) return lat < 15 || lon < 34 ? WORLD_REGION_ISOS.africa : WORLD_REGION_ISOS.middle_east;
    if (lon >= 34 && lon <= 64 && lat >= 12 && lat <= 41) return WORLD_REGION_ISOS.middle_east;
    if (lon >= 60) return WORLD_REGION_ISOS.asia;
    if (lon >= 16) return WORLD_REGION_ISOS.east_europe;
    return WORLD_REGION_ISOS.west_europe;
  }

  function assignBotFlagIdentity(country, slot, hash) {
    const a3 = country && country.a3;
    const baseIso = country && country.iso ? String(country.iso).toLowerCase() : "";
    if (TURKIC_A3.has(a3)) {
      if (slot === 0 && baseIso) return { flagId: "country", iso: baseIso, a3 };
      const fId = BOT_FLAGS[(slot + (hash % BOT_FLAGS.length)) % BOT_FLAGS.length];
      return { flagId: fId, iso: baseIso, a3 };
    }
    if (slot === 0 && baseIso) {
      return { flagId: "country", iso: baseIso, a3 };
    }
    const cx = country && typeof country.cx === "number" ? country.cx : 20;
    const cy = country && typeof country.cy === "number" ? country.cy : 35;
    const pool = pickRegionForCoords(cx, cy);
    const useGlobal = ((hash >> 3) % 3) === 0;
    const list = useGlobal ? DIVERSE_POOL_ALL : pool;
    let pickIso = list[(slot + (hash >> 2)) % list.length] || baseIso;
    if (pickIso === baseIso && list.length > 1) {
      pickIso = list[(slot + 1 + (hash >> 2)) % list.length];
    }
    if (!pickIso) return { flagId: "country", iso: baseIso, a3 };
    return { flagId: "iso:" + pickIso, iso: pickIso, a3 };
  }

  function normalizeBotFlags(state) {
    if (!state || !state.bots || typeof W === "undefined" || !W.C) return;
    if (state.botFlagsNormalized) return;
    const byA3 = new Map(W.C.map((c) => [c.a3, c]));
    let slotFallback = 0;
    for (const botId of Object.keys(state.bots)) {
      const bot = state.bots[botId];
      if (!bot) continue;
      if (bot.flagId === "country" && bot.iso) continue;
      if (bot.flagId && String(bot.flagId).startsWith("iso:")) continue;
      const country = byA3.get(bot.homeA3);
      if (!country || TURKIC_A3.has(bot.homeA3)) {
        if (country && country.iso && !bot.iso) bot.iso = country.iso;
        continue;
      }
      const m = /_(\d+)$/.exec(botId);
      const slot = m ? Math.max(0, parseInt(m[1], 10) - 1) : (slotFallback++ % 3);
      const h = CASTLE.hashKey(botId + "|" + (state.worldSeed || 1453));
      const f = assignBotFlagIdentity(country, slot, h);
      bot.flagId = f.flagId;
      bot.iso = f.iso;
      bot.homeA3 = country.a3;
    }
    state.botFlagsNormalized = 1;
  }
  const BOT_PALETTE = [
    "#2f6fa3", "#3a8f5c", "#a8562b", "#78469a", "#b0842c", "#2d8a8a",
    "#9c3a5c", "#5e7f2f", "#4558a8", "#b34d3a", "#3d7a72", "#8e5830"
  ];

  const devLog = [];
  function logDecision(entry) {
    devLog.push(entry);
    if (devLog.length > 200) devLog.shift();
  }

  // Bölüm 12: Oyuncunun ülkesi dışındaki HER ülkede 3 ayrı bağımsız bot devleti ve başlangıç kalesi kur!
  function initWorldBots(state) {
    if (!state || typeof W === "undefined" || !W.C || !W.P) return;
    if (state.botsInitialized && state.bots && Object.keys(state.bots).length > 0) return;

    state.bots = state.bots || {};
    state.worldSeed = state.worldSeed || 1453;
    state.simSec = state.simSec || 0;
    state.territoryShiftCount = state.territoryShiftCount || 0;
    state.territoryRngState = state.territoryRngState || ((state.worldSeed ^ 0x9e3779b9) >>> 0);
    state.nextTerritoryShiftAt = state.nextTerritoryShiftAt || (22 + ((state.worldSeed % 17) + 1));
    state.playerAttackLock = state.playerAttackLock || {
      expId: null,
      cooldownUntil: CFG.BOT.playerGraceSec // Yeni oyunda 30 dk aktif oyun süresi koruması!
    };

    const byCountry = {};
    for (const p of W.P) {
      (byCountry[p.a3] = byCountry[p.a3] || []).push(p);
    }

    const playerA3 = state.p && state.p.a3;
    const exceptions = [];
    let botSeq = 1;
    let colorCursor = 0;

    for (const country of W.C) {
      if (!country || country.a3 === playerA3) continue;
      const cities = (byCountry[country.a3] || []).filter((p) => !state.own[p.k]);
      const count = Math.min(3, cities.length);
      if (cities.length < 3) {
        exceptions.push({ a3: country.a3, name: country.name, availableCities: cities.length, botsCreated: count });
      }
      // 3 bağımsız botun seviyelerini çeşitlendir (düşük 1-3, orta 4-7, yüksek 8-10 — Bölüm 27.2!)
      const levelBuckets = [0.20, 0.60, 0.90];
      for (let slot = 0; slot < count; slot++) {
        const startPlace = cities[slot];
        if (!startPlace) continue;
        // Bir şehre aynı anda yalnızca tek sahip!
        if (state.cs[startPlace.k] && state.cs[startPlace.k].ownerId && state.cs[startPlace.k].ownerId !== "neutral") continue;

        const botId = `bot_${country.a3}_${slot + 1}`;
        const h = CASTLE.hashKey(botId + "|" + state.worldSeed);
        const rng = FX.seeded(h);
        const pfx = BOT_PREFIXES[h % BOT_PREFIXES.length];
        const sfx = BOT_SUFFIXES[(h >> 5) % BOT_SUFFIXES.length];
        const botName = `${startPlace.n} ${pfx} ${sfx}`;
        const personality = CFG.BOT.personalities[(slot + (h % 3)) % CFG.BOT.personalities.length];
        // Aynı ülkedeki botlara bölgeye/ülkeye uygun ve çeşitli yerel bayraklar ver!
        const color = BOT_PALETTE[(colorCursor * 3 + slot * 4 + (h % 3)) % BOT_PALETTE.length];
        const flagInfo = assignBotFlagIdentity(country, slot, h);
        colorCursor++;

        const cityState = CASTLE.createCityState(startPlace.k, startPlace, {
          isPlayerStart: false,
          ownerId: botId,
          levelBucket: levelBuckets[(slot + (h % 3)) % 3],
          worldSeed: state.worldSeed
        });
        state.cs[startPlace.k] = cityState;

        state.bots[botId] = {
          id: botId,
          ownerId: botId,
          homeA3: country.a3,
          name: botName,
          personality,
          color,
          flagId: flagInfo.flagId,
          iso: flagInfo.iso,
          capitalKey: startPlace.k,
          cities: [startPlace.k],
          unitLevels: { ...cityState.unitLevels },
          rngState: (h ^ 0x51a7b3) >>> 0,
          nextDecisionAt: CFG.BOT.decisionMinSec + rng() * (CFG.BOT.decisionMaxSec - CFG.BOT.decisionMinSec) + (botSeq % 25) * 1.2,
          activeCampaignId: null,
          eliminated: false,
          lastAction: null
        };
        botSeq++;
      }
    }

    state.botsInitialized = true;
    state.botFlagsNormalized = 1;
    state.botInitReport = {
      totalBots: Object.keys(state.bots).length,
      underThreeCityCountries: exceptions.length,
      exceptions: exceptions.slice(0, 40)
    };
    if (typeof W !== "undefined" && W.invalidateCache) W.invalidateCache();
  }

  // ---- Bölüm 20.3: Merkezi 5 Dakikalık Toplu Vergi ve Bot Eğitim Kuyruğu Zamanlayıcısı
  function tickTaxesAndBotQueues(dt) {
    if (!S || !S.cs) return;
    let playerTaxCollected = 0;
    let playerTaxCities = 0;
    const interval = CFG.ECONOMY.taxIntervalSec;

    for (const k of Object.keys(S.cs)) {
      const c = S.cs[k];
      if (!c) continue;
      if (typeof c.pop !== "number" || c.pop <= 0) c.pop = CFG.keepLevelInfo(c.lvl || 1).pop;
      if (typeof c.taxElapsed !== "number") c.taxElapsed = 0;

      // 1. 5 dakikalık toplu vergi tahsilatı (arada pasif artış YOK!)
      c.taxElapsed += dt;
      while (c.taxElapsed >= interval) {
        c.taxElapsed -= interval;
        const tax = Math.floor((c.pop || 0) * CFG.ECONOMY.taxRate);
        if (tax > 0) {
          c.treasury = c.treasury || { altin: 0 };
          c.treasury.altin = Math.floor((c.treasury.altin || 0) + tax);
          if (c.ownerId === "player" || (S.own && S.own[k])) {
            playerTaxCollected += tax;
            playerTaxCities++;
          }
        }
      }

      // 2. Bot şehirlerinin gerçek eğitim kuyruğu (oyuncuyla AYNI süre ve kapasite kuralları!)
      if (c.ownerId && c.ownerId !== "player" && c.trainQueue && c.trainQueue.length) {
        const head = c.trainQueue[0];
        head.remaining -= dt;
        while (c.trainQueue.length && c.trainQueue[0].remaining <= 0) {
          const item = c.trainQueue[0];
          const carry = -item.remaining;
          c.ut[item.type] = (c.ut[item.type] || 0) + 1;
          item.count--;
          if (item.count <= 0) {
            c.trainQueue.shift();
            if (c.trainQueue.length) c.trainQueue[0].remaining -= carry;
          } else {
            item.remaining = item.perSec - carry;
          }
        }
        reconcileBastions(c, k, { instant: true });
      }
    }

    if (playerTaxCollected > 0) {
      const msg = playerTaxCities > 1
        ? `Vergi geliri +${fmt(playerTaxCollected)} altın (${playerTaxCities} kale)`
        : `Vergi geliri +${fmt(playerTaxCollected)} altın`;
      S.log.unshift(msg);
      if (typeof updateArmyBox === "function") updateArmyBox();
      if (typeof save === "function") save();
    }
  }

  // ---- Bot Eylem Adayları ve Karar Motoru (Yalnızca oyuncuya yönelik saldırılar; botlar arası savaş yok!)
  function chooseTargetForBot(bot, srcKey) {
    if (typeof W === "undefined" || !W.byKey || !S || !S.own) return null;
    const canTargetPlayer = !(S.playerAttackLock && S.playerAttackLock.expId) &&
      (S.simSec || 0) >= ((S.playerAttackLock && S.playerAttackLock.cooldownUntil) || 0);
    if (!canTargetPlayer) return null;

    const srcPlace = W.byKey[srcKey];
    if (!srcPlace) return null;
    const srcCity = S.cs[srcKey];
    if (!srcCity) return null;
    const brk = getCityArmyBreakdown(srcCity, srcKey);
    const myPower = CFG.computeArmyPower(srcCity.ut, bot.unitLevels, null);
    if (brk.freeUnits < 18 || myPower < 140) return null;

    // Yalnızca oyuncunun menzil içindeki şehirlerini kontrol et (diğer botlar/tarafsızlar hedeflenmez!)
    const candidates = [];
    for (const pk of Object.keys(S.own)) {
      if (!S.own[pk] || pk === srcKey) continue;
      const p = W.byKey[pk];
      if (!p) continue;
      const dx = p.x - srcPlace.x, dy = p.y - srcPlace.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 144) continue;
      if ((S.exp || []).some((e) => e.to === p.k && e.phase !== "finished")) continue;
      candidates.push({ place: p, d2 });
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => a.d2 - b.d2);
    // Oyuncuya saldırıyı önceki seyrek oranla (%18 şans) koru
    if (CFG.nextRng(bot) > 0.18) return null;
    return candidates[0].place;
  }

  // ---- Hafif Komşu Botlar Arası Sessiz Toprak Sahipliği Değişimi (Savaş/Asker/Animasyon/Bildirim YOK!)
  function nextWorldRng() {
    let x = (S.territoryRngState || (S.worldSeed || 1453) || 1) >>> 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    S.territoryRngState = x >>> 0;
    return S.territoryRngState / 4294967296;
  }

  function shiftBotTerritories() {
    if (!S || !S.bots || !S.cs || typeof W === "undefined" || !W.P || !W.byKey) return false;
    const botKeys = Object.keys(S.bots);
    if (!botKeys.length) return false;

    // Oyuncunun taraf olduğu aktif sefer/kuşatma ve takviye şehirlerini koru
    const protectedKeys = new Set(Object.keys(S.own || {}));
    if (S.cur) protectedKeys.add(S.cur);
    for (const e of (S.exp || [])) {
      if (e && e.phase !== "finished") {
        if (e.from) protectedKeys.add(e.from);
        if (e.to) protectedKeys.add(e.to);
      }
    }
    for (const r of (S.reinforcements || [])) {
      if (r) {
        if (r.from) protectedKeys.add(r.from);
        if (r.to) protectedKeys.add(r.to);
      }
    }

    // Yaşayan botlardan rastgele birkaç aday dene, komşu bot/tarafsız şehrin sahipliğini sessizce değiştir
    for (let attempt = 0; attempt < 24; attempt++) {
      const bKey = botKeys[Math.floor(nextWorldRng() * botKeys.length)];
      const attackerBot = S.bots[bKey];
      if (!attackerBot || attackerBot.eliminated) continue;
      attackerBot.cities = (attackerBot.cities || []).filter((ck) => S.cs[ck] && S.cs[ck].ownerId === attackerBot.id);
      if (!attackerBot.cities.length) {
        attackerBot.eliminated = true;
        continue;
      }

      const srcKey = attackerBot.cities[Math.floor(nextWorldRng() * attackerBot.cities.length)];
      const srcPlace = W.byKey[srcKey];
      if (!srcPlace) continue;

      const neighbors = [];
      for (let i = 0; i < W.P.length; i++) {
        const p = W.P[i];
        if (p.k === srcKey || protectedKeys.has(p.k)) continue;
        const dx = p.x - srcPlace.x, dy = p.y - srcPlace.y;
        if (Math.abs(dx) > 10 || Math.abs(dy) > 10) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 > 100) continue;
        const tc = S.cs[p.k];
        if (tc && (tc.ownerId === "player" || tc.ownerId === attackerBot.id)) continue;
        const prevBot = tc && tc.ownerId && tc.ownerId !== "neutral" ? S.bots[tc.ownerId] : null;
        const isMultiBot = prevBot && (prevBot.cities || []).length >= 2;
        neighbors.push({ place: p, d2, weight: isMultiBot ? 2 : 1 });
      }
      if (!neighbors.length) continue;

      neighbors.sort((a, b) => a.d2 - b.d2);
      const top = neighbors.slice(0, 6);
      const targetPlace = top[Math.floor(nextWorldRng() * top.length)].place;
      const targetCity = typeof SIEGE !== "undefined" && SIEGE.ensureTargetCityState
        ? SIEGE.ensureTargetCityState(targetPlace.k)
        : S.cs[targetPlace.k];
      if (typeof W !== "undefined" && W.isCanakkaleKey && W.isCanakkaleKey(targetPlace.k)) continue;
      if (!targetCity || targetCity.ownerId === "player" || targetCity.ownerId === attackerBot.id) continue;

      const prevOwnerId = targetCity.ownerId;
      if (prevOwnerId && prevOwnerId !== "neutral" && S.bots[prevOwnerId]) {
        const prevBot = S.bots[prevOwnerId];
        prevBot.cities = (prevBot.cities || []).filter((ck) => ck !== targetPlace.k);
        if (!prevBot.cities.length) prevBot.eliminated = true;
        else if (prevBot.capitalKey === targetPlace.k) prevBot.capitalKey = prevBot.cities[0];
      }

      targetCity.ownerId = attackerBot.id;
      if (!attackerBot.cities.includes(targetPlace.k)) attackerBot.cities.push(targetPlace.k);
      S.territoryShiftCount = (S.territoryShiftCount || 0) + 1;
      if (typeof W !== "undefined" && W.invalidateCache) W.invalidateCache();
      return true;
    }
    return false;
  }

  function runSingleBotDecision(bot) {
    if (!bot || bot.eliminated) return;
    // Hayatta olan kalelerini doğrula
    bot.cities = (bot.cities || []).filter((ck) => S.cs[ck] && S.cs[ck].ownerId === bot.id);
    if (!bot.cities.length) {
      bot.eliminated = true;
      return;
    }
    if (!bot.cities.includes(bot.capitalKey)) bot.capitalKey = bot.cities[0];

    // Aktif seferi bitmişse temizle
    if (bot.activeCampaignId && !(S.exp || []).some((e) => e.id === bot.activeCampaignId && e.phase !== "finished")) {
      bot.activeCampaignId = null;
    }

    const ck = bot.cities[Math.floor(CFG.nextRng(bot) * bot.cities.length)];
    const city = S.cs[ck];
    const gold = Math.floor((city.treasury && city.treasury.altin) || 0);
    const brk = getCityArmyBreakdown(city, ck);
    const weights = CFG.BOT.personalityWeights[bot.personality] || CFG.BOT.personalityWeights.dengeli;

    const actions = [{ kind: "wait", w: weights.wait }];

    // 1. Eğitim adayı (gerçek altın + gerçek kapasite + kışla kilidi + birliğin kendi seviye fiyatı!)
    const availCap = brk.maxCapacity - brk.usedCapacity;
    const lvMap = city.unitLevels || {};
    const trainable = UTK.filter((t) => {
      const st = getUnitStats(t, lvMap[t] || 1);
      return st.unlockLv <= (city.kl || 0) && st.cap <= availCap && st.c.altin <= gold;
    });
    if (trainable.length && (city.trainQueue || []).length < 3 && availCap >= 1) {
      actions.push({ kind: "train", w: weights.train * (availCap > 30 ? 1.4 : 0.8) });
    }

    // 2. Ana kale / kışla yükseltme adayı (Kışla maks 7 ve gerekli ana kale seviyesi şartlı!)
    const nextKeep = city.lvl < 10 ? CASTLE.KEEP_INFO[city.lvl] : null;
    const nextKl = (city.kl || 0) + 1;
    const canUpgradeBarracks = nextKl <= CFG.MAX_BARRACKS_LV && city.lvl >= CFG.requiredKeepForBarracks(nextKl);
    const kCost = 350 * Math.max(1, city.kl || 1) + ((city.kl || 0) >= 5 ? ((city.kl || 0) - 4) * 350 : 0);
    if ((nextKeep && gold >= nextKeep.cost) || (canUpgradeBarracks && gold >= kCost)) {
      actions.push({ kind: "upgrade", w: weights.upgrade });
    }

    // 3. Savunma düzenleme adayı
    const emptyBastion = (city.bastions || []).some((b) => !b.unitType);
    if (emptyBastion && ((city.ut.okcu || 0) > 0 || (city.ut.tufek || 0) > 0 || (city.ut.topcu || 0) > 0)) {
      actions.push({ kind: "defense", w: weights.defense });
    }

    // 4. Oyuncuya yönelik sefer başlatma adayı (botlar arası savaş YOK; yalnızca oyuncuya yönelik tek aktif saldırı!)
    let targetPlace = null;
    const activePlayerTargeted = (S.exp || []).some((e) => e.attackerOwnerId !== "player" && S.own && S.own[e.to] && e.phase !== "finished");
    if (!bot.activeCampaignId && !activePlayerTargeted) {
      targetPlace = chooseTargetForBot(bot, ck);
      if (targetPlace) actions.push({ kind: "campaign", w: weights.campaign });
    }

    const totalW = actions.reduce((s, a) => s + a.w, 0);
    let roll = CFG.nextRng(bot) * totalW;
    let chosen = actions[0];
    for (const a of actions) {
      roll -= a.w;
      if (roll <= 0) { chosen = a; break; }
    }

    let resultStatus = "accepted";
    let eventId = null;

    if (chosen.kind === "train") {
      const t = trainable[Math.floor(CFG.nextRng(bot) * trainable.length)];
      const st = getUnitStats(t, lvMap[t] || 1);
      const maxByGold = Math.floor(gold / Math.max(1, st.c.altin));
      const maxByCap = Math.floor(availCap / Math.max(1, st.cap));
      const qty = Math.max(1, Math.min(8, maxByGold, maxByCap));
      const cost = qty * st.c.altin;
      if (qty > 0 && city.treasury.altin >= cost) {
        city.treasury.altin -= cost;
        city.trainQueue = city.trainQueue || [];
        city.trainQueue.push({
          id: "btq_" + Math.round(S.simSec) + "_" + Math.floor(CFG.nextRng(bot) * 9999),
          type: t,
          count: qty,
          perSec: st.tSec,
          remaining: st.tSec
        });
        bot.lastAction = `train:${t}x${qty}`;
      } else {
        resultStatus = "rejected_budget";
      }
    } else if (chosen.kind === "upgrade") {
      if (nextKeep && city.treasury.altin >= nextKeep.cost) {
        city.treasury.altin -= nextKeep.cost;
        city.lvl = Math.min(10, (city.lvl || 1) + 1);
        city.pop = CFG.keepLevelInfo(city.lvl).pop;
        const oldMax = CASTLE.keepMaxHp(city.lvl - 1);
        const ratio = city.keepHp != null ? Math.max(0.1, city.keepHp / Math.max(1, oldMax)) : 1;
        city.keepHp = Math.round(CASTLE.keepMaxHp(city.lvl) * ratio);
        bot.lastAction = `upgrade_keep:lv${city.lvl}`;
      } else if (canUpgradeBarracks && city.treasury.altin >= kCost) {
        city.treasury.altin -= kCost;
        city.kl = nextKl;
        bot.lastAction = `upgrade_kisla:lv${city.kl}`;
      } else {
        resultStatus = "rejected_budget";
      }
    } else if (chosen.kind === "defense") {
      reconcileBastions(city, ck, { instant: true });
      bot.lastAction = "reconcile_defense";
    } else if (chosen.kind === "campaign" && targetPlace) {
      // Serbest garnizonun %60-%75'ini gönder (4 burç muhafızı kalede kalır!)
      const sendUt = {};
      const share = bot.personality === "yayilmaci" ? 0.72 : 0.60;
      for (const t of UTK) {
        const cnt = Math.floor((city.ut[t] || 0) * share);
        if (cnt > 0) sendUt[t] = cnt;
      }
      const exp = SIEGE.launchExpedition(ck, targetPlace, sendUt, { attackerOwnerId: bot.id, headless: true });
      if (exp) {
        bot.activeCampaignId = exp.id;
        eventId = exp.id;
        bot.lastAction = `campaign:${targetPlace.n}`;
      } else {
        resultStatus = "rejected_launch";
      }
    } else {
      bot.lastAction = "wait";
    }

    bot.nextDecisionAt = (S.simSec || 0) + CFG.BOT.decisionMinSec + CFG.nextRng(bot) * (CFG.BOT.decisionMaxSec - CFG.BOT.decisionMinSec);
    logDecision({ botId: bot.id, simSec: +(S.simSec || 0).toFixed(1), action: chosen.kind, detail: bot.lastAction, status: resultStatus, eventId });
  }

  let botCursor = 0;
  let botDecisionAcc = 0;
  let taxBotAcc = 0;
  function tick(dt) {
    if (!S || S.gameOver) return;
    S.simSec = (S.simSec || 0) + dt;
    // Vergi ve bot eğitim kuyruklarını her kare 556 şehirde taramak yerine 0.5 sn aralıkla toplu güncelle
    taxBotAcc += dt;
    if (taxBotAcc >= 0.5) {
      tickTaxesAndBotQueues(taxBotAcc);
      taxBotAcc = 0;
    }

    // Bot kararları gereksiz yere her karede taranmaz (0.25 sn aralıklarla hafif dilimler!)
    botDecisionAcc += dt;
    if (botDecisionAcc < 0.25) return;
    botDecisionAcc = 0;

    // Botlar arası savaş/kuşatma olmadan belirli aralıklarla yalnızca hafif toprak sahipliği değişimi uygula
    if (typeof S.nextTerritoryShiftAt !== "number") {
      S.nextTerritoryShiftAt = (S.simSec || 0) + 22 + nextWorldRng() * 18;
    }
    if ((S.simSec || 0) >= S.nextTerritoryShiftAt) {
      shiftBotTerritories();
      S.nextTerritoryShiftAt = (S.simSec || 0) + 24 + nextWorldRng() * 20;
    }

    if (!S.bots) return;
    const keys = Object.keys(S.bots);
    if (!keys.length) return;
    let checked = 0, acted = 0;
    while (checked < Math.min(keys.length, 16) && acted < 4) {
      const k = keys[botCursor % keys.length];
      botCursor = (botCursor + 1) % keys.length;
      checked++;
      const bot = S.bots[k];
      if (!bot || bot.eliminated) continue;
      if ((S.simSec || 0) >= (bot.nextDecisionAt || 0)) {
        runSingleBotDecision(bot);
        acted++;
      }
    }
  }

  window.BOTS = {
    initWorldBots,
    normalizeBotFlags,
    tick,
    runSingleBotDecision,
    shiftBotTerritories,
    getDecisionLog: () => devLog.slice(),
    getBotCount: () => (S && S.bots ? Object.keys(S.bots).length : 0)
  };
})();
