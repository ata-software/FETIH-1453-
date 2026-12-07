// Sefer çıkışı (tam ordu, kavisli taş yol eğrisi, Animasyonu Geç), ortak güç-tabanlı canlı & arka plan kuşatma simülasyonu,
// doğru yönlü ok modeli (Bölüm 26), takviye, teslimiyet, %75/%25 gerçek hazine transferi ve İstanbul zafer kartı.
(function () {
  const siegeGroup = new THREE.Group();
  const instGroup = new THREE.Group();
  const departGroup = new THREE.Group();
  const fxGroup = new THREE.Group();

  // Gerçek GLB geometrisi + orijinal vertex renkleriyle birim türü başına tek InstancedMesh LOD (Bölüm 1 & 11: asla siyah veya silindir değil!)
  const MAX_INST_PER_TYPE = 900;
  const instByType = new Map(); // unitType -> InstancedMesh
  let instRing = null;
  const explosions = [];
  const _iMat = new THREE.Matrix4();
  const _iPos = new THREE.Vector3();
  const _iQuat = new THREE.Quaternion();
  const _iScale = new THREE.Vector3();
  const _iColor = new THREE.Color();
  const _upAxis = new THREE.Vector3(0, 1, 0);

  function ensureInstancedBatch() {
    if (!instRing) {
      const rGeo = new THREE.RingGeometry(0.32, 0.44, 8);
      rGeo.rotateX(-Math.PI / 2);
      const rMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
      instRing = new THREE.InstancedMesh(rGeo, rMat, 1800);
      instRing.frustumCulled = false;
      instRing.castShadow = false;
      instRing.receiveShadow = false;
      instRing.count = 0;
      instRing.setColorAt(0, new THREE.Color(0xffffff));
      instGroup.add(instRing);
    }
    if (typeof MODELS !== "undefined" && MODELS.getStaticLodPrototype) {
      for (const t of UTK) {
        if (instByType.has(t)) continue;
        const proto = MODELS.getStaticLodPrototype(t);
        if (proto && proto.geometry && proto.material) {
          const im = new THREE.InstancedMesh(proto.geometry, proto.material, MAX_INST_PER_TYPE);
          im.frustumCulled = false;
          im.castShadow = false;
          im.receiveShadow = false;
          im.count = 0;
          instGroup.add(im);
          instByType.set(t, im);
        }
      }
    }
  }

  function spawnExplosion(x, y, z) {
    if (!activeWatchId || explosions.length > 18) return;
    const mat = new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: 0.9 });
    mat.userData = { disposable: true };
    const m = new THREE.Mesh(FX.getSphereGeo(0.55, 8, 6), mat);
    m.position.set(x, y + 0.4, z);
    fxGroup.add(m);
    explosions.push({ mesh: m, mat, t: 0, dur: 0.42 });
  }

  let activeWatchId = null;
  let sceneAttached = false;
  let renderedSimId = null;
  let transitioningExpId = null;
  const attackerMeshes = new Map();
  const defenderMeshes = new Map();
  const projectiles = [];
  let departState = null; // { expId, fullQueue, spawnedCount, actors: [], totalDist, camUserControl }

  // Bölüm 26: Doğru eksenli ok varlığı (sivri uç +Z önde, ahşap gövde ortada, tüy -Z arkada; paylaşımlı geometri/malzeme!)
  let arrowTemplate = null;
  function buildArrowTemplate() {
    if (arrowTemplate) return arrowTemplate;
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(FX.getCylGeo(0.024, 0.024, 0.88, 5), FX.MAT.darkWood);
    shaft.rotation.x = Math.PI / 2; // Eksen Z boyunca!
    g.add(shaft);
    const tip = new THREE.Mesh(FX.getConeGeo(0.062, 0.24, 5), FX.MAT.iron);
    tip.rotation.x = Math.PI / 2; // Sivri uç +Z yönünde!
    tip.position.z = 0.50;
    g.add(tip);
    const fletchMat = new THREE.MeshBasicMaterial({ color: 0xf4ece0, side: THREE.DoubleSide });
    const fGeo = FX.getBoxGeo(0.14, 0.014, 0.20);
    const f1 = new THREE.Mesh(fGeo, fletchMat);
    f1.position.z = -0.36;
    const f2 = new THREE.Mesh(fGeo, fletchMat);
    f2.position.z = -0.36;
    f2.rotation.z = Math.PI / 2;
    g.add(f1, f2);
    arrowTemplate = g;
    return arrowTemplate;
  }

  // Uzak/kalabalık savaş LOD hafif temsilci (150+ birlikte 680v680 stresinde bile akıcı kare hızı!)
  const lodMats = {};
  function buildLightSoldierProxy(type, ringColor) {
    const g = new THREE.Group();
    const colMap = { piyade: 0x8e3a32, okcu: 0x3b7a44, mizrak: 0xc26e2d, topcu: 0x9b2d24, atli: 0x2e5b92, tufek: 0x284b96, agir: 0xadb4be };
    const key = type + "|" + (ringColor || 0);
    if (!lodMats[key]) lodMats[key] = new THREE.MeshLambertMaterial({ color: colMap[type] || 0x886644 });
    const isCav = type === "atli" || type === "agir";
    const isArt = type === "topcu";
    const body = new THREE.Mesh(
      isArt ? FX.getBoxGeo(1.1, 0.85, 1.5) : isCav ? FX.getBoxGeo(0.75, 1.65, 1.55) : FX.getCylGeo(0.28, 0.34, 1.45, 6),
      lodMats[key]
    );
    body.position.y = isArt ? 0.45 : isCav ? 0.9 : 0.75;
    g.add(body);
    if (ringColor != null) {
      const r = isArt ? 0.9 : isCav ? 0.68 : 0.44;
      const ring = new THREE.Mesh(FX.getRingGeo(r, r + 0.14, 10), getRingMat(ringColor));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.06;
      g.add(ring);
    }
    g.userData = { isLod: true, isGlb: false, type };
    return g;
  }

  function ensureGroups(sc) {
    if (sceneAttached) return;
    sceneAttached = true;
    sc.add(siegeGroup);
    sc.add(instGroup);
    sc.add(departGroup);
    sc.add(fxGroup);
    ensureInstancedBatch();
  }

  // ---- Bölüm 20.5: Gerçek hazineden %75 ganimet + %25 yerel hazine (yoktan para üretmez!)
  function computeConquestLoot(sourceTreasury) {
    const H = Math.max(0, Math.floor((sourceTreasury && sourceTreasury.altin) || 0));
    const lootGold = Math.floor(H * CFG.ECONOMY.lootRatio);
    const remainGold = H - lootGold;
    return {
      total: { altin: H },
      usable: { altin: lootGold },   // Kaynak kaleye aktarılacak %75 ganimet
      remain: { altin: remainGold }, // Fethedilen kalede kalacak %25 yerel hazine
      loss: { altin: 0 }             // Yok olan para yok — toplam devlet altını tutarlı!
    };
  }

  function ensureTargetCityState(cityKey) {
    if (!S.cs[cityKey]) {
      const place = (typeof W !== "undefined" && W.byKey && W.byKey[cityKey]) || null;
      S.cs[cityKey] = CASTLE.createCityState(cityKey, place, { isPlayerStart: false, worldSeed: S.worldSeed });
    }
    CASTLE.ensureFourBastions(S.cs[cityKey]);
    return S.cs[cityKey];
  }

  function ownerLabelOf(ownerId) {
    if (ownerId === "player") return (S && S.p && S.p.name) || "Oyuncu";
    if (ownerId && S && S.bots && S.bots[ownerId]) return S.bots[ownerId].name;
    return "Bağımsız Garnizon";
  }

  function ownerUnitLevels(ownerId, city) {
    if (ownerId === "player") return (S && S.unitLevels) || {};
    if (ownerId && S && S.bots && S.bots[ownerId] && S.bots[ownerId].unitLevels) return S.bots[ownerId].unitLevels;
    return (city && city.unitLevels) || {};
  }

  // ---- İki tarafın GERÇEK ordusuyla deterministik tohumlu kuşatma simülasyonu (Bölüm 10, 10.1, 10.2, 27.1)
  function initSiegeSimulation(exp) {
    if (exp.sim) return exp.sim;
    const targetCity = ensureTargetCityState(exp.to);
    const gateInfo = CASTLE.findMainGateInfo(targetCity.walls);

    const simWalls = targetCity.walls.map((w) => {
      const mhp = CASTLE.wallMaxHp(w);
      return {
        id: w.id,
        kind: w.kind,
        bastionId: w.bastionId || null,
        gx: w.gx,
        gz: w.gz,
        rot: w.rot,
        level: CFG.clampCombatLevel(w.level),
        hp: mhp,
        maxHp: mhp,
        breached: false,
        x: w.gx * CASTLE.WALL_STEP,
        z: w.gz * CASTLE.WALL_STEP,
        equip: []
      };
    });

    const rngBox = { rngState: (exp.rngSeed >>> 0) || CASTLE.hashKey(exp.id + "|" + (S.worldSeed || 1453)) };
    const rnd = () => CFG.nextRng(rngBox);

    const gx = gateInfo.x, gz = gateInfo.z;
    const dx = gateInfo.dirX, dz = gateInfo.dirZ;
    const rx = -dz, rz = dx;

    // 1. Saldırganlar (ön hat: piyade/mızrak -> orta: atlı/ağır -> arka: okçu/tüfek -> en arka: topçu!)
    const attackers = [];
    const attOrder = ["piyade", "mizrak", "atli", "agir", "okcu", "tufek", "topcu"];
    const attLevels = ownerUnitLevels(exp.attackerOwnerId || "player", S.cs[exp.from]);
    let aid = 1;
    let rankMelee = 0, rankRanged = 0, rankArt = 0;

    for (const type of attOrder) {
      const count = Math.max(0, Math.floor((exp.liveUt && exp.liveUt[type]) || 0));
      const lv = CFG.clampCombatLevel(attLevels[type]);
      const st = getUnitStats(type, lv);
      for (let i = 0; i < count; i++) {
        let distOut, lat;
        if (st.artillery) {
          const col = (rankArt % 6) - 2.5, row = Math.floor(rankArt / 6);
          distOut = 27 + row * 2.4; lat = col * 2.3; rankArt++;
        } else if (st.ranged) {
          const col = (rankRanged % 10) - 4.5, row = Math.floor(rankRanged / 10);
          distOut = 21 + row * 1.45; lat = col * 1.35; rankRanged++;
        } else {
          const col = (rankMelee % 12) - 5.5, row = Math.floor(rankMelee / 12);
          distOut = 14 + row * 1.35; lat = col * 1.25; rankMelee++;
        }
        const sx = gx + dx * distOut + rx * (lat + (rnd() - 0.5) * 0.25);
        const sz = gz + dz * distOut + rz * (lat + (rnd() - 0.5) * 0.25);
        attackers.push({
          id: "att_" + (aid++),
          type, lv,
          x: sx, z: sz,
          hp: st.h, maxHp: st.h,
          a: st.a, d: st.d, range: st.range, spd: st.spd,
          ranged: st.ranged, firearm: st.firearm, artillery: st.artillery, mounted: st.mounted,
          cd: rnd() * 0.45,
          alive: true,
          angle: Math.atan2(-dx, -dz),
          swing: 0,
          animState: "Idle",
          attackSeq: 0,
          attackClip: st.artillery || st.firearm ? "Fire" : st.ranged ? "Shoot" : (type === "mizrak" || st.mounted ? "Thrust" : "Slash"),
          hitSeq: 0
        });
      }
    }

    // 2. Savunmacılar: Kalıcı 4 Köşe Burcu + Kale İçindeki Kendi Bekleme Alanlarından Kapıya Çıkan Bütün Garnizon!
    const defenders = [];
    const defLevels = ownerUnitLevels(targetCity.ownerId || "neutral", targetCity);
    const yardLayout = (typeof TERRAIN !== "undefined" && TERRAIN.computeArmyYardLayout)
      ? TERRAIN.computeArmyYardLayout(targetCity)
      : null;
    const savedAliveBastions = Array.isArray(exp.liveDefBastions) ? new Set(exp.liveDefBastions) : null;
    const sourceGroundUt = (exp.liveDefUt && typeof exp.liveDefUt === "object") ? exp.liveDefUt : (targetCity.ut || {});
    let did = 1;

    // Kale içi güvenli avlu sınırları ve Ana Bina / Kışla çarpışma kutuları (hiçbir birlik sur dışına veya bina içine konmaz!)
    const wallPad = 1.65;
    const inMinX = (yardLayout ? yardLayout.minX : -14) + wallPad;
    const inMaxX = (yardLayout ? yardLayout.maxX : 22) - wallPad;
    const inMinZ = (yardLayout ? yardLayout.minZ : -14) + wallPad;
    const inMaxZ = (yardLayout ? yardLayout.maxZ : 14) - wallPad;
    const keepLv = Math.max(1, targetCity.lvl || 1);
    const interiorObstacles = [
      { x: 0, z: -0.35, hx: 3.35 + keepLv * 0.16, hz: 2.85 + keepLv * 0.14 }
    ];
    for (const b of targetCity.b || []) {
      if (!b || b.x == null || b.z == null) continue;
      interiorObstacles.push({ x: b.x, z: b.z, hx: 2.35, hz: 1.95 });
    }
    const pushClearInterior = (px, pz) => {
      let x = Math.max(inMinX, Math.min(inMaxX, px));
      let z = Math.max(inMinZ, Math.min(inMaxZ, pz));
      for (let oi = 0; oi < interiorObstacles.length; oi++) {
        const ob = interiorObstacles[oi];
        const ox = x - ob.x, oz = z - ob.z;
        const padX = ob.hx + 0.55, padZ = ob.hz + 0.55;
        if (Math.abs(ox) < padX && Math.abs(oz) < padZ) {
          if (padX - Math.abs(ox) < padZ - Math.abs(oz)) {
            x = ob.x + (ox >= 0 ? padX : -padX);
          } else {
            z = ob.z + (oz >= 0 ? padZ : -padZ);
          }
          x = Math.max(inMinX, Math.min(inMaxX, x));
          z = Math.max(inMinZ, Math.min(inMaxZ, z));
        }
      }
      return { x, z };
    };

    // 2a. 4 köşe burcundaki kalıcı muhafızlar
    for (const slot of targetCity.bastions || []) {
      if (!slot || !slot.unitType || slot.destroyed) continue;
      if (savedAliveBastions && !savedAliveBastions.has(slot.slotId)) continue;
      const bw = simWalls.find((w) => w.id === slot.wallId || w.bastionId === slot.slotId);
      const lv = CFG.clampCombatLevel(slot.level || defLevels[slot.unitType]);
      const st = getUnitStats(slot.unitType, lv);
      defenders.push({
        id: "def_" + (did++),
        type: slot.unitType, lv,
        x: bw ? bw.x : 0,
        z: bw ? bw.z : 0,
        wallId: bw ? bw.id : null,
        bastionSlotId: slot.slotId,
        onWall: !!bw,
        hp: st.h, maxHp: st.h,
        a: st.a, d: st.d,
        range: Math.max(st.range, 14.5),
        spd: st.spd,
        ranged: true, firearm: st.firearm, artillery: st.artillery, mounted: false,
        cd: 0.35 + rnd() * 0.65,
        alive: true,
        angle: Math.atan2(dx, dz),
        swing: 0,
        animState: st.artillery ? "Prepare" : "Aim",
        attackSeq: 0,
        attackClip: st.artillery || st.firearm ? "Fire" : "Shoot",
        hitSeq: 0
      });
    }

    // 2b. Serbest garnizon: düşman kalesindeki TÜM mevcut birlikler aynı anda kendi bekleme alanından kale kapısına yürür!
    const EXIT_LANES = [-1.05, -0.35, 0.35, 1.05];
    const liveDefSnapshot = {};
    let dr = 0;
    const defOrder = ["piyade", "mizrak", "atli", "agir", "okcu", "tufek", "topcu"];
    for (const type of defOrder) {
      const cnt = Math.max(0, Math.floor((sourceGroundUt && sourceGroundUt[type]) || 0));
      liveDefSnapshot[type] = cnt;
      if (cnt <= 0) continue;
      const lv = CFG.clampCombatLevel(defLevels[type]);
      const st = getUnitStats(type, lv);
      const bay = yardLayout && yardLayout.bays && yardLayout.bays[type];
      const bayHalfW = bay ? Math.max(1.15, (bay.w || 3.2) * 0.45) : 1.4;
      const bayHalfD = bay ? Math.max(1.15, (bay.d || 3.4) * 0.45) : 1.4;
      const cols = Math.max(3, Math.ceil(Math.sqrt(cnt * 1.15)));
      const rows = Math.max(1, Math.ceil(cnt / cols));

      for (let i = 0; i < cnt; i++) {
        let rawX, rawZ;
        if (bay && bay.slots && i < bay.slots.length) {
          rawX = bay.slots[i].x;
          rawZ = bay.slots[i].z;
        } else if (bay) {
          const col = i % cols;
          const row = Math.floor(i / cols);
          const uCol = cols > 1 ? (col / (cols - 1)) * 2 - 1 : 0;
          const uRow = rows > 1 ? (row / (rows - 1)) * 2 - 1 : 0;
          rawX = bay.cx + uCol * bayHalfW + (rnd() - 0.5) * 0.18;
          rawZ = bay.cz + uRow * bayHalfD + (rnd() - 0.5) * 0.18;
        } else {
          rawX = gx - dx * (5.2 + (i % 4) * 0.9) + rx * (((i % 3) - 1) * 1.2);
          rawZ = gz - dz * (5.2 + (i % 4) * 0.9) + rz * (((i % 3) - 1) * 1.2);
        }
        const safePos = pushClearInterior(rawX, rawZ);
        const lane = EXIT_LANES[dr % EXIT_LANES.length];
        const gatePreX = gx - dx * 5.0 + rx * (lane * 1.8);
        const gatePreZ = gz - dz * 5.0 + rz * (lane * 1.8);
        const gateInX = gx - dx * 1.8 + rx * lane;
        const gateInZ = gz - dz * 1.8 + rz * lane;
        const moveAimX = gatePreX - safePos.x, moveAimZ = gatePreZ - safePos.z;
        defenders.push({
          id: "def_" + (did++),
          type, lv,
          x: safePos.x, z: safePos.z,
          wallId: null, bastionSlotId: null, onWall: false,
          sallyOut: true,
          exitPhase: "toGatePre",
          exitDelay: Math.min(1.35, Math.floor(i / cols) * 0.09),
          exitLane: lane,
          gatePreX, gatePreZ,
          gateInX, gateInZ,
          hp: st.h, maxHp: st.h,
          a: st.a, d: st.d, range: st.range, spd: st.spd,
          ranged: st.ranged, firearm: st.firearm, artillery: st.artillery, mounted: st.mounted,
          cd: rnd() * 0.5,
          alive: true,
          angle: Math.atan2(moveAimX, moveAimZ),
          swing: 0,
          animState: st.artillery ? "March" : (st.mounted ? "Gallop" : "Run"),
          attackSeq: 0,
          attackClip: st.artillery || st.firearm ? "Fire" : st.ranged ? "Shoot" : (type === "mizrak" || st.mounted ? "Thrust" : "Slash"),
          hitSeq: 0
        });
        dr++;
      }
    }

    // Bölüm 27.1: Ana Kale dayanıklılığı seviyeye bağlı gerçek azami can!
    const keepMaxHp = CASTLE.keepMaxHp(targetCity.lvl || 1);
    let keepCurHp = targetCity.keepHp != null && targetCity.keepHp > 0 ? Math.min(keepMaxHp, targetCity.keepHp) : keepMaxHp;
    if (typeof exp.liveKeepHp === "number" && exp.liveKeepHp > 0) {
      keepCurHp = Math.min(keepMaxHp, Math.max(1, exp.liveKeepHp));
    }

    exp.liveDefUt = liveDefSnapshot;
    exp.liveKeepHp = keepCurHp;
    exp.liveDefBastions = defenders.filter((d) => d.alive && d.bastionSlotId).map((d) => d.bastionSlotId);

    exp.sim = {
      gateInfo,
      walls: simWalls,
      attackers,
      defenders,
      defLevels,
      yardLayout,
      interiorBounds: { minX: inMinX, maxX: inMaxX, minZ: inMinZ, maxZ: inMaxZ },
      interiorObstacles,
      nextDid: did,
      gateExitSeq: dr,
      keepHp: keepCurHp,
      keepMaxHp,
      elapsed: 0,
      rngState: rngBox.rngState,
      defenderGateOpen: defenders.some((d) => !d.onWall)
    };
    return exp.sim;
  }

  // ---- Havuzlu Tamsayı Uzamsal Izgara (0 GC string/dizi ayırma!)
  const _attGrid = new Map();
  const _defGrid = new Map();
  const _claimCounts = new Map();
  const _gridBucketPool = [];
  const _packGridKey = (cx, cz) => ((cx + 512) << 12) | ((cz + 512) & 0xfff);

  function fillSpatialGrid(units, cellSize, targetMap) {
    targetMap.forEach((arr) => { arr.length = 0; _gridBucketPool.push(arr); });
    targetMap.clear();
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive) continue;
      const key = _packGridKey(Math.floor(u.x / cellSize), Math.floor(u.z / cellSize));
      let arr = targetMap.get(key);
      if (!arr) {
        arr = _gridBucketPool.length ? _gridBucketPool.pop() : [];
        targetMap.set(key, arr);
      }
      arr.push(u);
    }
    return targetMap;
  }

  function findNearestFromGrid(x, z, gridMap, fallbackList, maxRadius = 24, cellSize = 6, skipFn = null) {
    const cx = Math.floor(x / cellSize), cz = Math.floor(z / cellSize);
    const rCells = Math.ceil(maxRadius / cellSize);
    let best = null, bestD2 = maxRadius * maxRadius;
    for (let ring = 0; ring <= rCells; ring++) {
      for (let ox = -ring; ox <= ring; ox++) {
        for (let oz = -ring; oz <= ring; oz++) {
          if (ring > 0 && Math.abs(ox) !== ring && Math.abs(oz) !== ring) continue;
          const bucket = gridMap.get(_packGridKey(cx + ox, cz + oz));
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const u = bucket[i];
            if (!u.alive || (skipFn && skipFn(u))) continue;
            const d2 = (u.x - x) * (u.x - x) + (u.z - z) * (u.z - z);
            if (d2 < bestD2) { bestD2 = d2; best = u; }
          }
        }
      }
      if (best && bestD2 < (ring * cellSize) * (ring * cellSize)) break;
    }
    if (best) return { target: best, dist: Math.sqrt(bestD2) };
    let fb = null, fbD2 = 1e12;
    for (let i = 0; i < fallbackList.length; i++) {
      const u = fallbackList[i];
      if (!u.alive || (skipFn && skipFn(u))) continue;
      const d2 = (u.x - x) * (u.x - x) + (u.z - z) * (u.z - z);
      if (d2 < fbD2) { fbD2 = d2; fb = u; }
    }
    return fb ? { target: fb, dist: Math.sqrt(fbD2) } : { target: null, dist: 1e9 };
  }

  function findBlockingWall(sim, x, z, allowGatePass = false) {
    const ib = sim.interiorBounds;
    const maxR = ib ? Math.max(Math.abs(ib.minX), Math.abs(ib.maxX), Math.abs(ib.minZ), Math.abs(ib.maxZ)) + 4.5 : 26;
    if (x < -maxR || x > maxR || z < -maxR || z > maxR) return null;
    for (let i = 0; i < sim.walls.length; i++) {
      const w = sim.walls[i];
      if (w.breached) continue;
      if (w.kind === "gate") {
        const horiz = (w.rot % 2 === 0);
        const hx = horiz ? 3.1 : 1.2;
        const hz = horiz ? 1.2 : 3.1;
        if (Math.abs(x - w.x) < hx && Math.abs(z - w.z) < hz) {
          // Kapı açıkken yalnızca yan taş söveler (±1.55m dışı) katıdır; orta geçit koridoru serbesttir!
          if (allowGatePass && sim.defenderGateOpen) {
            const across = horiz ? Math.abs(x - w.x) : Math.abs(z - w.z);
            if (across < 1.52) continue;
          }
          return w;
        }
      } else if (w.kind === "bastion") {
        if (Math.abs(x - w.x) < 1.85 && Math.abs(z - w.z) < 1.85) return w;
      } else {
        if (Math.abs(x - w.x) < 1.38 && Math.abs(z - w.z) < 1.38) return w;
      }
    }
    return null;
  }

  function hitsInteriorObstacle(sim, x, z, radius = 0.45) {
    const obs = sim.interiorObstacles;
    if (!obs) return false;
    for (let i = 0; i < obs.length; i++) {
      const o = obs[i];
      if (Math.abs(x - o.x) < o.hx + radius && Math.abs(z - o.z) < o.hz + radius) return o;
    }
    return false;
  }

  function isInsideCastlePerimeter(sim, x, z) {
    const ib = sim.interiorBounds;
    if (ib) return x >= ib.minX - 0.6 && x <= ib.maxX + 0.6 && z >= ib.minZ - 0.6 && z <= ib.maxZ + 0.6;
    return x > -14.5 && x < 22.5 && z > -14.5 && z < 14.5;
  }

  // ---- Bölüm 26: Doğru Yönlü Ok + Top + Tüfek Mermisi
  function spawnProjectile(sx, sy, sz, tx, ty, tz, kind) {
    if (!activeWatchId || projectiles.length > 75) return;
    let mesh;
    if (kind === "cannon") {
      mesh = new THREE.Mesh(FX.getSphereGeo(0.24, 7, 6), FX.MAT.iron);
    } else if (kind === "musket") {
      mesh = new THREE.Mesh(FX.getSphereGeo(0.08, 5, 5), FX.MAT.brass);
    } else {
      // Ok: uç (+Z) önde, gövde hareket yönünde, tüy (-Z) arkada!
      mesh = buildArrowTemplate().clone();
    }
    mesh.position.set(sx, sy, sz);
    const dist = Math.hypot(tx - sx, tz - sz);
    const dur = Math.max(0.22, dist / (kind === "musket" ? 36 : kind === "cannon" ? 21 : 25));
    const arc = kind === "musket" ? 0.15 : kind === "cannon" ? 2.8 : 2.1;
    // İlk kare yönünü de hemen hizala!
    const vx0 = (tx - sx) / dur, vz0 = (tz - sz) / dur, vy0 = (ty - sy) / dur + (Math.PI * arc) / dur;
    mesh.lookAt(sx + vx0, sy + vy0, sz + vz0);
    fxGroup.add(mesh);
    projectiles.push({ mesh, sx, sy, sz, tx, ty, tz, t: 0, dur, arc, kind });
  }

  function moveClipFor(u, distToTarget) {
    if (u.artillery) return "March";
    if (u.mounted) return distToTarget < 11 ? "Charge" : "Gallop";
    return distToTarget < 13 ? "Run" : "Walk";
  }

  function readyClipFor(u) {
    if (u.artillery) return "Prepare";
    if (u.ranged) return "Aim";
    if (u.type === "mizrak") return "Brace";
    if (u.type === "agir") return "Guard";
    if (u.type === "piyade") return "Block";
    return "Idle";
  }

  function projKindFor(u) {
    return u.artillery ? "cannon" : u.firearm ? "musket" : "arrow";
  }

  // ---- Ortak Canlı + Arka Plan Kuşatma Adımı (Bölüm 10.1, 10.2, 11)
  function stepSiegeSim(exp, dt) {
    if (!exp || exp.phase === "finished") return;

    if (exp.phase === "marching") {
      exp.travelElapsed = (exp.travelElapsed || 0) + dt;
      if (exp.travelElapsed >= (exp.travelTotalSec || 2.5)) {
        exp.phase = "siege";
        initSiegeSimulation(exp);
      }
      return;
    }

    const sim = initSiegeSimulation(exp);
    sim.elapsed += dt;
    const isWatched = (activeWatchId === exp.id && mode === "siege");
    const rnd = () => CFG.nextRng(sim);

    const attGrid = fillSpatialGrid(sim.attackers, 6, _attGrid);
    const defGrid = fillSpatialGrid(sim.defenders, 6, _defGrid);
    const gateWall = sim.walls.find((w) => w.kind === "gate") || sim.walls[0];
    const breachedWalls = sim.walls.filter((w) => w.breached);
    const hasBreach = breachedWalls.length > 0;
    const targetWall = gateWall && !gateWall.breached ? gateWall : sim.walls.find((w) => !w.breached) || null;
    let wallBreachedNow = false;

    const damageDefender = (d, rawDmg) => {
      if (!d.alive) return;
      const dmg = Math.max(3, rawDmg - d.d * 0.42);
      d.hp -= dmg;
      d.hitSeq = (d.hitSeq || 0) + 1;
      if (d.hp <= 0) {
        d.alive = false;
        d.hp = 0;
        if (d.bastionSlotId && exp.liveDefBastions) {
          exp.liveDefBastions = exp.liveDefBastions.filter((sid) => sid !== d.bastionSlotId);
        } else if (!d.onWall && exp.liveDefUt && exp.liveDefUt[d.type] > 0) {
          exp.liveDefUt[d.type]--;
        }
      }
    };

    const damageAttacker = (a, rawDmg) => {
      if (!a.alive) return;
      const dmg = Math.max(3, rawDmg - a.d * 0.42);
      a.hp -= dmg;
      a.hitSeq = (a.hitSeq || 0) + 1;
      if (a.hp <= 0) {
        a.alive = false;
        a.hp = 0;
        if (exp.liveUt && exp.liveUt[a.type] > 0) exp.liveUt[a.type]--;
      }
    };

    const damageWall = (w, rawDmg, attacker) => {
      if (!w || w.breached) return;
      const siegeMul = attacker && attacker.artillery ? 3.2 : (attacker && attacker.ranged ? 0.5 : 1.0);
      w.hp -= Math.max(4, rawDmg * siegeMul);
      if (w.hp <= 0) {
        w.hp = 0;
        w.breached = true;
        wallBreachedNow = true;
        // Yıkılan burçtaki hayatta kalan muhafız erişilebilir zemin savunmasına iner (Bölüm 5.1 & 27.3 — kopya yok!)
        for (const d of sim.defenders) {
          if (d.alive && d.onWall && d.wallId === w.id) {
            d.onWall = false;
            d.wallId = null;
            d.x = w.x * 0.72;
            d.z = w.z * 0.72;
          }
        }
      }
    };

    // Bölüm 12: Topçu alan hasarı (izgara içi O(1) arama, maks 4 farklı düşman, aynı düşmana 2 kez vurmaz!)
    const applyCannonSplash = (cx, cz, primaryTarget, rawDmg, enemiesList, enemyGrid, dmgFn) => {
      const hitSet = new Set();
      if (primaryTarget && primaryTarget.alive) {
        hitSet.add(primaryTarget.id);
        dmgFn(primaryTarget, rawDmg);
      }
      const splashDmg = rawDmg * 0.56;
      const r2 = 3.4 * 3.4;
      const gcx = Math.floor(cx / 6), gcz = Math.floor(cz / 6);
      for (let ox = -1; ox <= 1 && hitSet.size < 4; ox++) {
        for (let oz = -1; oz <= 1 && hitSet.size < 4; oz++) {
          const bucket = enemyGrid.get(_packGridKey(gcx + ox, gcz + oz));
          if (!bucket) continue;
          for (let ei = 0; ei < bucket.length && hitSet.size < 4; ei++) {
            const e = bucket[ei];
            if (!e.alive || hitSet.has(e.id)) continue;
            const d2 = (e.x - cx) * (e.x - cx) + (e.z - cz) * (e.z - cz);
            if (d2 <= r2) {
              hitSet.add(e.id);
              dmgFn(e, splashDmg);
            }
          }
        }
      }
      if (isWatched) spawnExplosion(cx, TERRAIN.heightAt(cx, cz), cz);
    };

    // Bölüm 13: Yakın dövüşçü hedef dağılımı (havuzlu claimCounts + integer key, 0 GC!)
    _claimCounts.clear();
    const claimCounts = _claimCounts;
    const pickSpreadTarget = (u, gridMap, fallbackList, radius, skipFn) => {
      const cx = Math.floor(u.x / 6), cz = Math.floor(u.z / 6);
      const rC = Math.ceil(radius / 6);
      let best = null, bestScore = 1e9, bestDist = 1e9;
      for (let ox = -rC; ox <= rC; ox++) {
        for (let oz = -rC; oz <= rC; oz++) {
          const bucket = gridMap.get(_packGridKey(cx + ox, cz + oz));
          if (!bucket) continue;
          for (let bi = 0; bi < bucket.length; bi++) {
            const cand = bucket[bi];
            if (!cand.alive || (skipFn && skipFn(cand))) continue;
            const d = Math.hypot(cand.x - u.x, cand.z - u.z);
            if (d > radius) continue;
            const claims = claimCounts.get(cand.id) || 0;
            const score = d + (u.ranged ? 0 : claims * 1.45);
            if (score < bestScore) { bestScore = score; best = cand; bestDist = d; }
          }
        }
      }
      if (best) {
        claimCounts.set(best.id, (claimCounts.get(best.id) || 0) + 1);
        return { target: best, dist: bestDist };
      }
      return findNearestFromGrid(u.x, u.z, gridMap, fallbackList, radius, 6, skipFn);
    };

    const gi = sim.gateInfo;
    const grx = -gi.dirZ, grz = gi.dirX;
    const ib = sim.interiorBounds;
    const stepClearUnit = (u, gxGoal, gzGoal, speedDt, allowGatePass, keepInsideWalls) => {
      const sdx = gxGoal - u.x, sdz = gzGoal - u.z;
      const dist = Math.hypot(sdx, sdz);
      if (dist < 0.04) return false;
      const vx = sdx / dist, vz = sdz / dist;
      const tryCandidate = (cx, cz) => {
        if (keepInsideWalls && ib) {
          cx = Math.max(ib.minX, Math.min(ib.maxX, cx));
          cz = Math.max(ib.minZ, Math.min(ib.maxZ, cz));
        }
        if (findBlockingWall(sim, cx, cz, allowGatePass)) return false;
        if (hitsInteriorObstacle(sim, cx, cz, 0.42)) return false;
        u.x = cx; u.z = cz;
        return true;
      };
      if (tryCandidate(u.x + vx * speedDt, u.z + vz * speedDt)) return true;
      const cands = [
        [vx * 0.7 - vz * 0.7, vz * 0.7 + vx * 0.7],
        [vx * 0.7 + vz * 0.7, vz * 0.7 - vx * 0.7],
        [-vz, vx],
        [vz, -vx],
        [Math.sign(vx) || 1, 0],
        [0, Math.sign(vz) || 1]
      ];
      let bestX = u.x, bestZ = u.z, bestD = 1e9, moved = false;
      for (let ci = 0; ci < cands.length; ci++) {
        const tx = u.x + cands[ci][0] * speedDt;
        const tz = u.z + cands[ci][1] * speedDt;
        const clampedX = (keepInsideWalls && ib) ? Math.max(ib.minX, Math.min(ib.maxX, tx)) : tx;
        const clampedZ = (keepInsideWalls && ib) ? Math.max(ib.minZ, Math.min(ib.maxZ, tz)) : tz;
        if (findBlockingWall(sim, clampedX, clampedZ, allowGatePass)) continue;
        if (hitsInteriorObstacle(sim, clampedX, clampedZ, 0.42)) continue;
        const dGoal = Math.hypot(gxGoal - clampedX, gzGoal - clampedZ);
        if (dGoal < bestD) { bestD = dGoal; bestX = clampedX; bestZ = clampedZ; moved = true; }
      }
      if (moved) { u.x = bestX; u.z = bestZ; return true; }
      return false;
    };

    // 1. Saldırganlar (sınıfına uygun hedef kilidi, duvar arkası geçersiz hedef engeli, gedikten/kapıdan engelleri dolanarak geçiş!)
    const remDefGroundNow = sim.defenders.some((u) => u.alive && !u.onWall);
    const remDefBastion = sim.defenders.find((u) => u.alive && u.onWall && u.wallId);
    const targetCityRef = S.cs[exp.to];
    const openGateEntry = (hasBreach && breachedWalls[0]) ? breachedWalls[0] : (sim.defenderGateOpen && gateWall ? gateWall : null);

    for (let i = 0; i < sim.attackers.length; i++) {
      const a = sim.attackers[i];
      if (!a.alive) continue;
      a.cd = Math.max(0, a.cd - dt);
      a.swing = Math.max(0, a.swing - dt * 3);
      a._tCd = (a._tCd || 0) - dt;

      // Bölüm 14: Köşe burcu merdiveni tırmanma/inme (yalnızca piyade ve mızraklı; atlı ve topçu kullanmaz!)
      const isStairInfantry = !a.mounted && !a.artillery && !a.ranged;
      if (a.stairState) {
        const bInfo = a.stairInfo;
        const bDef = a.stairTarget;
        if (a.stairState === "walkFoot") {
          const dFoot = Math.hypot(bInfo.stairFoot.x - a.x, bInfo.stairFoot.z - a.z);
          a.angle = Math.atan2(bInfo.stairFoot.x - a.x, bInfo.stairFoot.z - a.z);
          if (dFoot > 0.55) {
            if (!stepClearUnit(a, bInfo.stairFoot.x, bInfo.stairFoot.z, a.spd * dt, hasBreach || sim.defenderGateOpen, false)) {
              a.x += ((bInfo.stairFoot.x - a.x) / dFoot) * a.spd * dt;
              a.z += ((bInfo.stairFoot.z - a.z) / dFoot) * a.spd * dt;
            }
            a.animState = moveClipFor(a, dFoot);
          } else {
            a.stairState = "climbUp";
            a.climbT = 0;
          }
          continue;
        } else if (a.stairState === "climbUp") {
          a.climbT = Math.min(1, (a.climbT || 0) + dt * 0.72);
          a.x = bInfo.stairFoot.x + (bInfo.stairTop.x - bInfo.stairFoot.x) * a.climbT;
          a.z = bInfo.stairFoot.z + (bInfo.stairTop.z - bInfo.stairFoot.z) * a.climbT;
          a.onStairY = bInfo.stairFoot.y + (bInfo.topY - bInfo.stairFoot.y) * a.climbT;
          a.angle = Math.atan2(bInfo.stairTop.x - bInfo.stairFoot.x, bInfo.stairTop.z - bInfo.stairFoot.z);
          a.animState = "Walk";
          if (a.climbT >= 1) a.stairState = "fightTop";
          continue;
        } else if (a.stairState === "fightTop") {
          a.onStairY = bInfo.topY;
          if (!bDef || !bDef.alive || !bDef.onWall) {
            a.stairState = "climbDown";
            a.climbT = 1;
            continue;
          }
          a.angle = Math.atan2(bDef.x - a.x, bDef.z - a.z);
          a.animState = readyClipFor(a);
          if (a.cd <= 0) {
            a.cd = 1.0;
            a.swing = 1;
            a.attackSeq = (a.attackSeq || 0) + 1;
            damageDefender(bDef, a.a * (0.9 + rnd() * 0.2));
          }
          continue;
        } else if (a.stairState === "climbDown") {
          a.climbT = Math.max(0, (a.climbT || 0) - dt * 0.78);
          a.x = bInfo.stairFoot.x + (bInfo.stairTop.x - bInfo.stairFoot.x) * a.climbT;
          a.z = bInfo.stairFoot.z + (bInfo.stairTop.z - bInfo.stairFoot.z) * a.climbT;
          a.onStairY = bInfo.stairFoot.y + (bInfo.topY - bInfo.stairFoot.y) * a.climbT;
          a.angle = Math.atan2(bInfo.stairFoot.x - bInfo.stairTop.x, bInfo.stairFoot.z - bInfo.stairTop.z);
          a.animState = "Walk";
          if (a.climbT <= 0) {
            a.onStairY = null;
            a.stairState = null;
            a.stairInfo = null;
            a.stairTarget = null;
          }
          continue;
        }
      }

      if (isStairInfantry && !remDefGroundNow && remDefBastion && hasBreach && i % 4 === 0 && targetCityRef) {
        const bInfo = CASTLE.getBastionGeometryInfo(targetCityRef, remDefBastion.bastionSlotId);
        if (bInfo && bInfo.stairFoot) {
          a.stairState = "walkFoot";
          a.stairInfo = bInfo;
          a.stairTarget = remDefBastion;
          continue;
        }
      }

      // Hedef kilidi: yakın dövüşçüler yalnızca erişilebilir (dışarı çıkmış veya gedik/açık kapı varsa içteki) hedefleri seçer; menzilli birimler kararsız biçimde sürekli hedef değiştirmez!
      const canReachInside = hasBreach || sim.defenderGateOpen;
      const skipDefForAttacker = (d) => {
        if (!a.ranged) {
          if (d.onWall) return true;
          if (!canReachInside && isInsideCastlePerimeter(sim, d.x, d.z)) return true;
        } else if (a.artillery && !hasBreach) {
          // Topçu kapı açılmadan uzak köşe burcu yerine ön cephe zemin birliklerini veya kapıyı hedefler
          if (d.onWall && Math.hypot(d.x - a.x, d.z - a.z) > a.range * 0.85) return true;
        }
        return false;
      };

      let nearestDef = a._tObj;
      let nearestDefDist = 1e9;
      const curTargetInvalid = !nearestDef || !nearestDef.alive || skipDefForAttacker(nearestDef);
      const curOutOfRange = !curTargetInvalid && a.ranged && Math.hypot(nearestDef.x - a.x, nearestDef.z - a.z) > a.range;
      if (curTargetInvalid || (curOutOfRange && a._tCd <= 0) || a._tCd <= 0) {
        const prevDist = curTargetInvalid ? 1e9 : Math.hypot(nearestDef.x - a.x, nearestDef.z - a.z);
        const found = pickSpreadTarget(a, defGrid, sim.defenders, 36, skipDefForAttacker);
        if (curTargetInvalid || curOutOfRange || (found.target && found.dist < prevDist * 0.65)) {
          nearestDef = found.target;
          nearestDefDist = found.dist;
          a._tObj = nearestDef;
        } else {
          nearestDefDist = prevDist;
          claimCounts.set(nearestDef.id, (claimCounts.get(nearestDef.id) || 0) + 1);
        }
        a._tCd = a.ranged ? 1.45 : 1.25;
      } else {
        nearestDefDist = Math.hypot(nearestDef.x - a.x, nearestDef.z - a.z);
        claimCounts.set(nearestDef.id, (claimCounts.get(nearestDef.id) || 0) + 1);
      }

      // Topçu: kapı/sur henüz yıkılmadıysa ve önümüzde yakın tehdit yoksa doğrudan kapı/suru döver!
      if (a.artillery && targetWall && !hasBreach) {
        const wd = Math.hypot(targetWall.x - a.x, targetWall.z - a.z);
        const enemyClose = nearestDef && nearestDefDist <= Math.min(a.range, 16) && !nearestDef.onWall;
        if (!enemyClose && wd <= a.range) {
          a.angle = Math.atan2(targetWall.x - a.x, targetWall.z - a.z);
          a.animState = "Prepare";
          if (a.cd <= 0) {
            a.cd = 2.1;
            a.swing = 1;
            a.attackSeq = (a.attackSeq || 0) + 1;
            damageWall(targetWall, a.a, a);
            if (isWatched) {
              spawnProjectile(a.x, TERRAIN.heightAt(a.x, a.z) + 0.95, a.z, targetWall.x, 2.2, targetWall.z, "cannon");
            }
          }
          continue;
        }
      }

      // Menzilli / topçu saldırı (sınıfa uygun menzilde temiz atış!)
      if (a.ranged && nearestDef && nearestDefDist <= a.range) {
        a.angle = Math.atan2(nearestDef.x - a.x, nearestDef.z - a.z);
        a.animState = readyClipFor(a);
        if (a.cd <= 0) {
          a.cd = a.artillery ? 2.15 : a.firearm ? 1.55 : 1.25;
          a.swing = 1;
          a.attackSeq = (a.attackSeq || 0) + 1;
          const hitDmg = a.a * (0.9 + rnd() * 0.2);
          if (a.artillery) {
            applyCannonSplash(nearestDef.x, nearestDef.z, nearestDef, hitDmg, sim.defenders, defGrid, damageDefender);
          } else {
            damageDefender(nearestDef, hitDmg);
          }
          if (isWatched) {
            const sy = TERRAIN.heightAt(a.x, a.z) + (a.artillery ? 0.95 : 1.45);
            const ty = nearestDef.onWall ? 4.3 : TERRAIN.heightAt(nearestDef.x, nearestDef.z) + 1.1;
            spawnProjectile(a.x, sy, a.z, nearestDef.x, ty, nearestDef.z, projKindFor(a));
          }
        }
        continue;
      }

      // Yakın dövüşçü erişilebilir savunmacıya saldırır veya geçit üzerinden duvar/bina çarpmasız ilerler
      const defOutside = nearestDef && !nearestDef.onWall && !isInsideCastlePerimeter(sim, nearestDef.x, nearestDef.z);
      if (nearestDef && (canReachInside || defOutside)) {
        const hitReach = Math.max(1.45, a.range + 0.35);
        if (nearestDefDist <= hitReach) {
          a.angle = Math.atan2(nearestDef.x - a.x, nearestDef.z - a.z);
          a.animState = readyClipFor(a);
          if (a.cd <= 0) {
            a.cd = a.mounted ? 0.92 : 1.02;
            a.swing = 1;
            a.attackSeq = (a.attackSeq || 0) + 1;
            damageDefender(nearestDef, a.a * (0.9 + rnd() * 0.2));
          }
          continue;
        }
        // Dışarıdaysak ve hedef içerideyse önce açık kapı/gedik eşiğine yönel (duvarlara kafa atmayı önler!)
        const attInside = isInsideCastlePerimeter(sim, a.x, a.z);
        const defInside = isInsideCastlePerimeter(sim, nearestDef.x, nearestDef.z);
        let navGoalX = nearestDef.x, navGoalZ = nearestDef.z;
        if (!attInside && defInside && openGateEntry) {
          const entryX = openGateEntry.x * 0.85, entryZ = openGateEntry.z * 0.85;
          if (Math.hypot(entryX - a.x, entryZ - a.z) > 2.2) {
            navGoalX = entryX; navGoalZ = entryZ;
          }
        }
        const ox = a.x, oz = a.z;
        if (stepClearUnit(a, navGoalX, navGoalZ, a.spd * dt, canReachInside, false)) {
          a.angle = Math.atan2(a.x - ox || (navGoalX - ox), a.z - oz || (navGoalZ - oz));
          a.animState = moveClipFor(a, nearestDefDist);
          continue;
        }
        if (!hasBreach && targetWall) {
          const blk = findBlockingWall(sim, a.x + ((navGoalX - a.x) / Math.max(0.1, nearestDefDist)) * 0.6, a.z + ((navGoalZ - a.z) / Math.max(0.1, nearestDefDist)) * 0.6, false) || targetWall;
          if (blk && a.cd <= 0) {
            a.angle = Math.atan2(blk.x - a.x, blk.z - a.z);
            a.cd = 1.05;
            a.swing = 1;
            a.attackSeq = (a.attackSeq || 0) + 1;
            damageWall(blk, a.a, a);
          }
        }
        continue;
      }

      // Dış sur yıkılmadıysa kapıya/sura saldır; yıkıldıysa gediğe ve Ana Başkent Binasına ilerle!
      if (!hasBreach && targetWall) {
        const wd = Math.hypot(targetWall.x - a.x, targetWall.z - a.z);
        const stopDist = targetWall.kind === "gate" ? 2.75 : 2.15;
        a.angle = Math.atan2(targetWall.x - a.x, targetWall.z - a.z);
        if (wd > Math.max(stopDist, a.ranged ? a.range * 0.85 : stopDist)) {
          const ox = a.x, oz = a.z;
          if (stepClearUnit(a, targetWall.x, targetWall.z, a.spd * dt, false, false)) {
            a.angle = Math.atan2(a.x - ox || (targetWall.x - ox), a.z - oz || (targetWall.z - oz));
            a.animState = moveClipFor(a, wd);
          } else {
            a.animState = readyClipFor(a);
          }
        } else {
          a.animState = readyClipFor(a);
          if (a.cd <= 0) {
            a.cd = a.artillery ? 2.1 : 1.05;
            a.swing = 1;
            a.attackSeq = (a.attackSeq || 0) + 1;
            damageWall(targetWall, a.a, a);
            if (isWatched && a.ranged) {
              spawnProjectile(a.x, TERRAIN.heightAt(a.x, a.z) + 1.3, a.z, targetWall.x, 2.2, targetWall.z, projKindFor(a));
            }
          }
        }
      } else {
        // Ana Başkent Binası (0, 0) saldırısı -> sıfırlanınca fetih zaferi!
        const kd = Math.hypot(a.x, a.z);
        const br = breachedWalls.length ? breachedWalls[0] : openGateEntry;
        const outsideWalls = !isInsideCastlePerimeter(sim, a.x, a.z);
        const distToBr = br ? Math.hypot(br.x * 0.8 - a.x, br.z * 0.8 - a.z) : 99;
        const goal = (outsideWalls && br && distToBr > 1.8)
          ? { x: br.x * 0.72, z: br.z * 0.72 }
          : { x: 0, z: 0 };
        const gd = Math.hypot(goal.x - a.x, goal.z - a.z);
        const reachKeep = kd <= Math.max(4.6, a.ranged ? a.range : 4.6);
        if (reachKeep && (!outsideWalls || a.ranged)) {
          a.angle = Math.atan2(-a.x, -a.z);
          a.animState = readyClipFor(a);
          if (a.cd <= 0) {
            a.cd = a.artillery ? 2.0 : 1.0;
            a.swing = 1;
            a.attackSeq = (a.attackSeq || 0) + 1;
            sim.keepHp = Math.max(0, sim.keepHp - a.a * (a.artillery ? 2.2 : 1.0));
            if (isWatched && a.ranged) {
              spawnProjectile(a.x, TERRAIN.heightAt(a.x, a.z) + 1.3, a.z, 0, 3.2, 0, projKindFor(a));
            }
          }
        } else if (gd > 0.2) {
          const ox = a.x, oz = a.z;
          if (stepClearUnit(a, goal.x, goal.z, a.spd * dt, true, false)) {
            a.angle = Math.atan2(a.x - ox || (goal.x - ox), a.z - oz || (goal.z - oz));
            a.animState = moveClipFor(a, gd);
          } else {
            const blk = findBlockingWall(sim, a.x + ((goal.x - a.x) / gd) * 0.7, a.z + ((goal.z - a.z) / gd) * 0.7, true);
            if (blk && a.cd <= 0) {
              a.angle = Math.atan2(blk.x - a.x, blk.z - a.z);
              a.cd = 1.05;
              a.swing = 1;
              a.attackSeq = (a.attackSeq || 0) + 1;
              damageWall(blk, a.a, a);
            }
          }
        }
      }
    }

    // 2. Savunmacılar (4 köşe burcu muhafızı + kale içindeki kendi bekleme alanından kapıya yürüyen TÜM garnizon!)
    let anyDefenderExiting = false;
    const tryStepClear = stepClearUnit;

    for (let i = 0; i < sim.defenders.length; i++) {
      const d = sim.defenders[i];
      if (!d.alive) continue;
      d.cd = Math.max(0, d.cd - dt);
      d.swing = Math.max(0, d.swing - dt * 3);
      d._tCd = (d._tCd || 0) - dt;

      if (!d.onWall && d.exitPhase) {
        anyDefenderExiting = true;
        if (d.exitDelay && d.exitDelay > 0) {
          d.exitDelay = Math.max(0, d.exitDelay - dt);
          d.animState = readyClipFor(d);
          continue;
        }
        const lane = d.exitLane || 0;
        const gPreX = d.gatePreX != null ? d.gatePreX : (gi.x - gi.dirX * 5.0 + grx * (lane * 1.8));
        const gPreZ = d.gatePreZ != null ? d.gatePreZ : (gi.z - gi.dirZ * 5.0 + grz * (lane * 1.8));
        const gInX = d.gateInX != null ? d.gateInX : (gi.x - gi.dirX * 1.8 + grx * lane);
        const gInZ = d.gateInZ != null ? d.gateInZ : (gi.z - gi.dirZ * 1.8 + grz * lane);
        const alongNow = (d.x - gi.x) * gi.dirX + (d.z - gi.z) * gi.dirZ;
        const acrossNow = (d.x - gi.x) * grx + (d.z - gi.z) * grz;

        if (d.exitPhase === "toGatePre") {
          // Zaten kapı hizasına yaklaşmışsa doğrudan iç eşiğe geç
          if (Math.hypot(gPreX - d.x, gPreZ - d.z) < 1.35 || (alongNow > -5.5 && Math.abs(acrossNow) < 3.2)) {
            d.exitPhase = "toGateInner";
          } else {
            const ox = d.x, oz = d.z;
            tryStepClear(d, gPreX, gPreZ, d.spd * dt, false, true);
            d.angle = Math.atan2(gPreX - ox, gPreZ - oz);
            d.animState = moveClipFor(d, Math.hypot(gPreX - d.x, gPreZ - d.z));
            continue;
          }
        }
        if (d.exitPhase === "toGateInner") {
          const nearThreshold = Math.hypot(gInX - d.x, gInZ - d.z) < 0.9 || (alongNow >= -2.1 && Math.abs(acrossNow) < 1.48);
          if (nearThreshold) {
            d.exitPhase = "throughGate";
          } else {
            const ox = d.x, oz = d.z;
            tryStepClear(d, gInX, gInZ, d.spd * dt, false, true);
            d.angle = Math.atan2(gInX - ox, gInZ - oz);
            d.animState = moveClipFor(d, Math.hypot(gInX - d.x, gInZ - d.z));
            continue;
          }
        }
        if (d.exitPhase === "throughGate") {
          sim.defenderGateOpen = true;
          const outFlare = alongNow >= 1.25 ? lane * 2.1 : lane;
          const gOutX = gi.x + gi.dirX * 3.8 + grx * outFlare;
          const gOutZ = gi.z + gi.dirZ * 3.8 + grz * outFlare;
          if (alongNow >= 2.8) {
            d.exitPhase = null;
          } else {
            const odx = gOutX - d.x, odz = gOutZ - d.z;
            const od = Math.hypot(odx, odz) || 1;
            const stepM = d.spd * dt;
            let nx = d.x + (odx / od) * stepM;
            let nz = d.z + (odz / od) * stepM;
            // Kapı geçidinin iki yan sövesine (±1.45m) asla sürtmeden/takılmadan merkez açıklıktan çıkar!
            const nAlong = (nx - gi.x) * gi.dirX + (nz - gi.z) * gi.dirZ;
            const nAcross = (nx - gi.x) * grx + (nz - gi.z) * grz;
            if (nAlong > -1.35 && nAlong < 1.35 && Math.abs(nAcross) > 1.28) {
              const clampedAc = Math.sign(nAcross) * 1.25;
              nx = gi.x + gi.dirX * nAlong + grx * clampedAc;
              nz = gi.z + gi.dirZ * nAlong + grz * clampedAc;
            }
            d.x = nx; d.z = nz;
            d.angle = Math.atan2(odx, odz);
            d.animState = moveClipFor(d, od);
            continue;
          }
        }
      }

      let targetAtt = d._tObj;
      let bestD = 1e9;
      if (!targetAtt || !targetAtt.alive || d._tCd <= 0) {
        const prevD = (targetAtt && targetAtt.alive) ? Math.hypot(targetAtt.x - d.x, targetAtt.z - d.z) : 1e9;
        const found = findNearestFromGrid(d.x, d.z, attGrid, sim.attackers, 36, 6);
        if (!targetAtt || !targetAtt.alive || (found.target && found.dist < prevD * 0.65)) {
          targetAtt = found.target;
          bestD = found.dist;
          d._tObj = targetAtt;
        } else {
          bestD = prevD;
        }
        d._tCd = 1.15;
      } else {
        bestD = Math.hypot(targetAtt.x - d.x, targetAtt.z - d.z);
      }
      if (!targetAtt) continue;

      d.angle = Math.atan2(targetAtt.x - d.x, targetAtt.z - d.z);
      if (d.onWall) {
        d.animState = readyClipFor(d);
        if (bestD <= d.range && d.cd <= 0) {
          d.cd = d.artillery ? 2.1 : 1.3;
          d.swing = 1;
          d.attackSeq = (d.attackSeq || 0) + 1;
          const hitDmg = d.a * (0.9 + rnd() * 0.2);
          if (d.artillery) {
            applyCannonSplash(targetAtt.x, targetAtt.z, targetAtt, hitDmg, sim.attackers, attGrid, damageAttacker);
          } else {
            damageAttacker(targetAtt, hitDmg);
          }
          if (isWatched) {
            spawnProjectile(d.x, 4.4, d.z, targetAtt.x, TERRAIN.heightAt(targetAtt.x, targetAtt.z) + 1.1, targetAtt.z, projKindFor(d));
          }
        }
      } else if (d.ranged && bestD <= d.range) {
        d.animState = readyClipFor(d);
        if (d.cd <= 0) {
          d.cd = d.artillery ? 2.1 : 1.28;
          d.swing = 1;
          d.attackSeq = (d.attackSeq || 0) + 1;
          const hitDmg = d.a * (0.9 + rnd() * 0.2);
          if (d.artillery) {
            applyCannonSplash(targetAtt.x, targetAtt.z, targetAtt, hitDmg, sim.attackers, attGrid, damageAttacker);
          } else {
            damageAttacker(targetAtt, hitDmg);
          }
          if (isWatched) {
            spawnProjectile(d.x, TERRAIN.heightAt(d.x, d.z) + 1.4, d.z, targetAtt.x, TERRAIN.heightAt(targetAtt.x, targetAtt.z) + 1.1, targetAtt.z, projKindFor(d));
          }
        }
      } else if (bestD <= d.range + 0.35) {
        d.animState = readyClipFor(d);
        if (d.cd <= 0) {
          d.cd = d.mounted ? 0.94 : 1.04;
          d.swing = 1;
          d.attackSeq = (d.attackSeq || 0) + 1;
          damageAttacker(targetAtt, d.a * (0.9 + rnd() * 0.2));
        }
      } else {
        // Savaşta duvar, bina veya sur içinden ASLA geçmez! Dışarıdaki birlikler kale arkasına/içine geri sokulmaz, dışarıdan dolaşır!
        const nx = d.x + ((targetAtt.x - d.x) / bestD) * d.spd * dt;
        const nz = d.z + ((targetAtt.z - d.z) / bestD) * d.spd * dt;
        const blockedWall = findBlockingWall(sim, nx, nz, false);
        const blockedObs = hitsInteriorObstacle(sim, nx, nz, 0.42);
        if (!blockedWall && !blockedObs) {
          d.x = nx; d.z = nz;
          d.animState = moveClipFor(d, bestD);
        } else if (isInsideCastlePerimeter(sim, d.x, d.z)) {
          // Hâlâ içerideyse (ve hedef dışarıdaysa) ön kapı koridorundan çıkar; kapı zaten arkasıysa teğet kayar
          d.exitPhase = "toGateInner";
          const lane = d.exitLane || 0;
          d.gateInX = gi.x - gi.dirX * 1.8 + grx * lane;
          d.gateInZ = gi.z - gi.dirZ * 1.8 + grz * lane;
        } else {
          // Dışarıdaki birlik duvar dışında teğetsel kayarak hedefe ilerler (kapıdan tekrar içeri girmez!)
          if (tryStepClear(d, targetAtt.x, targetAtt.z, d.spd * dt, false, false)) {
            d.animState = moveClipFor(d, bestD);
          } else {
            d.animState = readyClipFor(d);
          }
        }
      }
    }

    // Kapı koridoru & çıkıştaki birliklerin üst üste yığılmasını önleyen O(N) hafif yatay ayrıştırma
    if (anyDefenderExiting) {
      for (let i = 0; i < sim.defenders.length; i++) {
        const d = sim.defenders[i];
        if (!d.alive || d.onWall || !d.exitPhase || d.exitDelay > 0) continue;
        const minSep = (d.mounted || d.artillery) ? 1.0 : 0.68;
        const cx = Math.floor(d.x / 6), cz = Math.floor(d.z / 6);
        const bucket = defGrid.get(_packGridKey(cx, cz));
        if (!bucket) continue;
        let pushX = 0, pushZ = 0, checks = 0;
        for (let bi = 0; bi < bucket.length && checks < 14; bi++) {
          const o = bucket[bi];
          if (o === d || !o.alive || o.onWall) continue;
          checks++;
          const dxo = d.x - o.x, dzo = d.z - o.z;
          const dist2 = dxo * dxo + dzo * dzo;
          if (dist2 < minSep * minSep) {
            if (dist2 > 0.0004) {
              const dist = Math.sqrt(dist2);
              const f = (minSep - dist) * 0.45;
              pushX += (dxo / dist) * f;
              pushZ += (dzo / dist) * f;
            } else {
              pushX += (((i % 3) - 1) * 0.25);
              pushZ += 0.18;
            }
          }
        }
        if (pushX !== 0 || pushZ !== 0) {
          const candX = d.x + pushX, candZ = d.z + pushZ;
          const allowPass = d.exitPhase === "throughGate";
          const safeX = (!allowPass && ib) ? Math.max(ib.minX, Math.min(ib.maxX, candX)) : candX;
          const safeZ = (!allowPass && ib) ? Math.max(ib.minZ, Math.min(ib.maxZ, candZ)) : candZ;
          const cAcross = (safeX - gi.x) * grx + (safeZ - gi.z) * grz;
          const cAlong = (safeX - gi.x) * gi.dirX + (safeZ - gi.z) * gi.dirZ;
          if (!(allowPass && cAlong > -1.35 && cAlong < 1.35 && Math.abs(cAcross) > 1.28) &&
              !findBlockingWall(sim, safeX, safeZ, allowPass) &&
              !hitsInteriorObstacle(sim, safeX, safeZ, 0.42)) {
            d.x = safeX; d.z = safeZ;
          }
        }
      }
    }
    sim.defenderGateOpen = anyDefenderExiting || sim.defenders.some((u) => u.alive && !u.onWall && isInsideCastlePerimeter(sim, u.x, u.z));

    if (wallBreachedNow && isWatched && typeof rebuildSiegeCastleWalls === "function") {
      rebuildSiegeCastleWalls(exp);
    }

    // 4. Bitiş koşulları: yerdeki veya surdaki düşman birlikleri bitmeden zafer sayılmaz (önce bütün savunmacılar elenir)
    const remAtt = sim.attackers.some((u) => u.alive);
    const remDefGround = sim.defenders.some((u) => u.alive && !u.onWall);
    exp.liveKeepHp = sim.keepHp;
    if (!remAtt) {
      resolveExpeditionOnce(exp, false);
    } else if (sim.keepHp <= 0 && !remDefGround) {
      resolveExpeditionOnce(exp, true);
    } else {
      if (remDefGround && sim.keepHp < 1) sim.keepHp = 1;
      if (!remDefGround && sim.elapsed > 140) {
        // Kilitlenme önlemi: tüm savunmacılar elendikten sonra kalan saldırganlar ana binayı tamamlar
        sim.keepHp = Math.max(0, sim.keepHp - 35 * dt);
        if (sim.keepHp <= 0) resolveExpeditionOnce(exp, true);
      }
    }
  }

  // ---- Bölüm 11, 11.1, 15, 20.5: Tek Seferlik Atomik Savaş Sonucu + %75/%25 Hazine Transferi + İstanbul Kartı
  function resolveExpeditionOnce(exp, won, opts = {}) {
    if (!exp || exp.lootProcessed) return null;
    S.processedConquests = S.processedConquests || {};
    if (S.processedConquests[exp.id]) {
      exp.lootProcessed = true;
      exp.phase = "finished";
      exp.result = S.processedConquests[exp.id];
      return exp.result;
    }

    exp.lootProcessed = true;
    exp.phase = "finished";
    const attackerOwnerId = exp.attackerOwnerId || "player";
    const place = (typeof W !== "undefined" && W.byKey && W.byKey[exp.to]) || { n: exp.toName || "Şehir" };
    const targetCity = ensureTargetCityState(exp.to);
    const prevOwnerId = targetCity.ownerId || (S.own && S.own[exp.to] ? "player" : "neutral");

    // Oyuncuya yönelik global saldırı kilidini serbest bırak (Bölüm 13.3!)
    if (S.playerAttackLock && S.playerAttackLock.expId === exp.id) {
      S.playerAttackLock.expId = null;
      const ownedCount = Object.keys(S.own || {}).length;
      const extra = ownedCount <= 1 ? CFG.BOT.singleCastleExtraSec : 0;
      S.playerAttackLock.cooldownUntil = (S.simSec || 0) + CFG.BOT.playerCooldownSec + extra;
    }

    // Hayatta kalan saldırganlar
    const survivors = {};
    let survCount = 0, sentCount = 0;
    UTK.forEach((t) => {
      const s = (exp.sentUt && exp.sentUt[t]) || 0;
      const alive = Math.max(0, (exp.liveUt && exp.liveUt[t]) || 0);
      sentCount += s;
      if (alive > 0) { survivors[t] = alive; survCount += alive; }
    });
    const casualties = Math.max(0, sentCount - survCount);

    let loot = null;
    let lootDestCityKey = null;
    const isSameOwner = prevOwnerId === attackerOwnerId;
    const gainedPop = won && !isSameOwner ? (targetCity.pop || CFG.keepLevelInfo(targetCity.lvl || 1).pop) : 0;

    if (won && !isSameOwner) {
      // Bölüm 20.5: Hedef kalenin gerçek hazinesi H'den floor(H*0.75) kaynak kaleye aktarılır, H-ganimet hedef kalede kalır!
      loot = computeConquestLoot(targetCity.treasury);
      targetCity.treasury = { altin: loot.remain.altin };

      // Ganimetin aktarılacağı kaynak kale (hâlâ saldırana aitse kaynak kale, değilse başkent/uygun kale!)
      const findOwnerCity = () => {
        if (exp.from && S.cs[exp.from] && S.cs[exp.from].ownerId === attackerOwnerId) return exp.from;
        if (attackerOwnerId === "player") {
          if (S.capitalKey && S.cs[S.capitalKey] && S.own[S.capitalKey]) return S.capitalKey;
          return Object.keys(S.own || {})[0] || exp.to;
        }
        const bot = S.bots && S.bots[attackerOwnerId];
        if (bot) {
          if (bot.capitalKey && S.cs[bot.capitalKey] && S.cs[bot.capitalKey].ownerId === attackerOwnerId) return bot.capitalKey;
          const any = (bot.cities || []).find((ck) => S.cs[ck] && S.cs[ck].ownerId === attackerOwnerId);
          if (any) return any;
        }
        return exp.to;
      };
      lootDestCityKey = findOwnerCity();
      if (lootDestCityKey && S.cs[lootDestCityKey]) {
        S.cs[lootDestCityKey].treasury = S.cs[lootDestCityKey].treasury || { altin: 0 };
        S.cs[lootDestCityKey].treasury.altin = Math.floor((S.cs[lootDestCityKey].treasury.altin || 0) + loot.usable.altin);
      }

      // Sahiplik güncelle (eski sahibinden çıkar, yeni sahibe ekle)
      if (prevOwnerId === "player") delete S.own[exp.to];
      else if (S.bots && S.bots[prevOwnerId]) {
        S.bots[prevOwnerId].cities = (S.bots[prevOwnerId].cities || []).filter((ck) => ck !== exp.to);
        if (!S.bots[prevOwnerId].cities.length) S.bots[prevOwnerId].eliminated = true;
      }

      targetCity.ownerId = attackerOwnerId;
      targetCity.keepHp = CASTLE.keepMaxHp(targetCity.lvl || 1); // Yönetilebilir ve onarılabilir açılır
      if (attackerOwnerId === "player") {
        S.own[exp.to] = 1;
        S.conquestCount = (S.conquestCount || 0) + 1;
      } else if (S.bots && S.bots[attackerOwnerId]) {
        if (!S.bots[attackerOwnerId].cities.includes(exp.to)) S.bots[attackerOwnerId].cities.push(exp.to);
        S.bots[attackerOwnerId].activeCampaignId = null;
      }
      delete S.gar[exp.to];

      // Fethedilen kalede eski muhafızları temizle, hayatta kalan saldırganları yerleştir ve otomatik 4 burcu ata
      CASTLE.ensureFourBastions(targetCity);
      targetCity.defenseMode = "auto";
      targetCity.bastions.forEach((b) => {
        b.unitType = null; b.unitId = null; b.preferredType = null; b.state = "empty"; b.destroyed = false;
      });
      targetCity.ut = { ...survivors };
      reconcileBastions(targetCity, exp.to, { instant: true });
      if (!targetCity.b.some((b) => b.t === "kisla")) {
        targetCity.b.push({ t: "kisla", x: 5.8, z: -8.6, left: 0 });
      }
      if (activeWatchId === exp.id && attackerOwnerId === "player" && typeof window.updateCurrentKeepFlag === "function") {
        window.updateCurrentKeepFlag(S.p);
      }
      if (typeof W !== "undefined" && W.invalidateCache) W.invalidateCache();
    } else if (!won) {
      // Yenilgi: sahiplik değişmez, ganimet üretilmez, hayatta kalan savunmacılar ve burç muhafızları gerçek kayıpla güncellenir!
      if (attackerOwnerId !== "player" && S.bots && S.bots[attackerOwnerId]) {
        S.bots[attackerOwnerId].activeCampaignId = null;
      }
      if (exp.sim) {
        const remFree = {};
        const aliveBastionIds = new Set();
        exp.sim.defenders.forEach((d) => {
          if (!d.alive) return;
          if (d.bastionSlotId && d.onWall) aliveBastionIds.add(d.bastionSlotId);
          else remFree[d.type] = (remFree[d.type] || 0) + 1;
        });
        CASTLE.ensureFourBastions(targetCity);
        targetCity.bastions.forEach((b) => {
          if (b.unitType && !aliveBastionIds.has(b.slotId)) {
            b.unitType = null; b.unitId = null; b.state = "empty";
          }
        });
        targetCity.ut = remFree;
        if (exp.to === S.cur && S.ut) S.ut = targetCity.ut;
        reconcileBastions(targetCity, exp.to, { instant: true });
      }
      if (exp.liveDefUt) delete exp.liveDefUt;
      if (exp.liveDefBastions) delete exp.liveDefBastions;
      if (typeof exp.liveKeepHp === "number") delete exp.liveKeepHp;
    }

    // Erken biten savaşa yolda olan takviyeleri güvenli yönlendir (Bölüm 14 — asla kaybetme!)
    if (S.reinforcements && S.reinforcements.length) {
      for (const r of S.reinforcements) {
        if (!r || r.done || r.expId !== exp.id) continue;
        r.done = true;
        const destKey = (S.own && S.own[r.to]) ? r.to : (S.own && S.own[r.from]) ? r.from : Object.keys(S.own || {})[0];
        if (destKey && S.cs[destKey]) {
          for (const t of UTK) {
            S.cs[destKey].ut[t] = (S.cs[destKey].ut[t] || 0) + (r.ut[t] || 0);
          }
          if (destKey === S.cur && S.ut) {
            UTK.forEach((t) => { S.ut[t] = S.cs[destKey].ut[t] || 0; });
            syncPeaceCastleUnits(S.cs[destKey], destKey, { animateNew: false });
          }
        }
      }
    }

    const result = {
      expId: exp.id,
      attackerOwnerId,
      attackerName: ownerLabelOf(attackerOwnerId),
      prevOwnerId,
      cityKey: exp.to,
      cityName: place.n,
      won: !!won,
      surrendered: !!opts.surrendered,
      sentCount,
      survCount,
      casualties,
      survivors,
      loot,
      lootDestCityKey,
      gainedPop,
      nextTaxGold: Math.floor((targetCity.pop || CFG.keepLevelInfo(targetCity.lvl || 1).pop) * CFG.ECONOMY.taxRate)
    };
    exp.result = result;
    S.processedConquests[exp.id] = result;

    const idx = S.exp.indexOf(exp);
    if (idx >= 0) S.exp.splice(idx, 1);

    // Oyuncuyu ilgilendiren bildirim ve son kale / başkent kontrolü (Bölüm 15!)
    const involvesPlayer = attackerOwnerId === "player" || prevOwnerId === "player";
    if (involvesPlayer) {
      const msg = attackerOwnerId === "player"
        ? (won
            ? `${place.n} fethedildi! ${fmt(loot ? loot.usable.altin : 0)} Altın ganimet aktarıldı, ${fmt(loot ? loot.remain.altin : 0)} Altın yerel hazinede.`
            : `${place.n} kuşatması başarısız oldu (${casualties} kayıp).`)
        : (won
            ? `${place.n} kalesi ${result.attackerName} tarafından ele geçirildi!`
            : `${place.n} savunması başarılı! ${result.attackerName} püskürtüldü.`);
      S.log.unshift(msg);
      toast(msg);
      if (typeof updateArmyBox === "function") updateArmyBox();
      if (typeof updateAttackAlert === "function") updateAttackAlert();
      if (typeof save === "function") save();

      // Bölüm 15: Oyuncunun son kalesi veya başkenti düştü mü?
      if (prevOwnerId === "player" && won) {
        const remOwned = Object.keys(S.own || {});
        if (remOwned.length === 0) {
          if (typeof showGameOverModal === "function") showGameOverModal(result.attackerName);
          return result;
        } else if (S.capitalKey === exp.to || S.cur === exp.to) {
          if (typeof showSelectCapitalModal === "function") showSelectCapitalModal();
        }
      }

      // Bölüm 11.1: İstanbul fethine özel zafer kartı (İstanbul'da başlamadıysa ve ilk kez kendi fethettiyse!)
      const isIstanbulFirstConquest =
        attackerOwnerId === "player" &&
        won &&
        !isSameOwner &&
        S.istanbulKey &&
        exp.to === S.istanbulKey &&
        S.startCityKey !== S.istanbulKey &&
        !S.istanbulCardShown;

      if (isIstanbulFirstConquest) {
        S.istanbulCardShown = true;
        if (typeof save === "function") save();
        if (typeof showIstanbulVictoryCard === "function") {
          showIstanbulVictoryCard(result);
          return result;
        }
      }

      if (activeWatchId === exp.id && (mode === "siege" || mode === "depart")) {
        if (typeof showSiegeResultModal === "function") showSiegeResultModal(result);
      } else if (mode === "map" && typeof W !== "undefined" && W.sel && W.sel.k === exp.to) {
        W.onPick("city", place);
      }
    }
    // Bütün savaş sonuçları ve kalıcı kayıplar yerel IndexedDB kaydına hemen işlenir
    if (typeof save === "function") save();
    return result;
  }

  // ---- Bölüm 11: Teslim Ol (İzlemeyi Bırak'tan tamamen ayrı!)
  function surrenderExpedition(expId) {
    const exp = (S && S.exp || []).find((e) => e.id === expId);
    if (!exp || exp.phase === "finished") return null;
    const isPlayerAttacker = (exp.attackerOwnerId || "player") === "player";
    if (isPlayerAttacker) {
      // Saldırırken teslimiyet seferi kaybettirir
      return resolveExpeditionOnce(exp, false, { surrendered: true });
    } else {
      // Savunurken teslimiyet kaleyi kaybettirir
      return resolveExpeditionOnce(exp, true, { surrendered: true });
    }
  }

  // ---- Bölüm 7, 8 & 9: Tam Ordu Kavisli Taş Yol Çıkışı + "Animasyonu Geç"
  function setSkipButtonVisible(vis) {
    const btn = document.querySelector("#btnSkipDepart");
    if (btn) btn.hidden = !vis;
  }

  function startDepartureView(exp) {
    ensureGroups(scene);
    activeWatchId = exp.id;
    transitioningExpId = null;
    clearVisuals();

    // Hedef sahneyi sefer onayında önceden hazırla (Bölüm 9!)
    ensureTargetCityState(exp.to);

    if (S.cur !== exp.from || loadedSceneIsTarget || loadedSceneKey !== exp.from) {
      commit();
      loadCastle(exp.from);
    } else if (S.cs[exp.from]) {
      TERRAIN.buildCurvedRoad(CASTLE.findMainGateInfo(S.cs[exp.from].walls));
    }
    mode = "depart";
    if (typeof window.activateWatchedCastle === "function") window.activateWatchedCastle(exp.from, "depart");
    selectedWallId = null;
    selectedTreeId = null;
    show("#map", 0);
    if (typeof closeAllModals === "function") closeAllModals();
    if (typeof renderContextBar === "function") renderContextBar();
    if (typeof hideBastionMenu === "function") hideBastionMenu();

    // Sefer çıkışı için kapıyı otomatik aç (ilk sıra kapı açılmadan eşiği geçmez!)
    if (typeof setExpeditionGateOverride === "function") setExpeditionGateOverride(true);
    if (typeof syncGateButtonUi === "function") syncGateButtonUi();
    // Hayvanları kapı/yol çevresinden nazikçe uzaklaştır (Bölüm 18.7)
    if (typeof WILDLIFE !== "undefined" && WILDLIFE.setRoadClearanceActive) WILDLIFE.setRoadClearanceActive(true);

    // Başlangıç kamera açısı: kapı ve taş yol virajı AYNI KAREDE! (Bölüm 8)
    const g = TERRAIN.getGateInfo();
    cs.x = g.x + g.dirX * 13 + (-g.dirZ) * 4;
    cs.z = g.z + g.dirZ * 13 + g.dirX * 4;
    cs.d = 46;
    cs.pit = 0.72;
    cs.yaw = Math.atan2(g.dirX, g.dirZ) + 0.48;
    window.__departCamUserDragged = false;

    // Bölüm 7: Seçilen gönderilebilir ordunun TAM LİSTESİ (tek model eksik yok!)
    const fullQueue = [];
    const order = ["piyade", "mizrak", "okcu", "tufek", "atli", "agir", "topcu"];
    for (const t of order) {
      const cnt = Math.max(0, Math.floor((exp.sentUt && exp.sentUt[t]) || 0));
      for (let i = 0; i < cnt; i++) fullQueue.push(t);
    }

    // Her sıranın yay-uzunluğu kuyruğunda kademeli başlangıç aralığı (atlı ve topçu daha geniş!)
    const entries = [];
    let cursorDist = 0;
    let laneToggle = 0;
    for (let i = 0; i < fullQueue.length; i++) {
      const t = fullQueue[i];
      const isWide = (t === "topcu" || t === "atli" || t === "agir");
      let laneOffset = 0;
      let stepBack = 1.65;
      if (isWide) {
        laneOffset = 0; // Topçu ve süvari yol ortasında geniş aralıkla
        stepBack = t === "topcu" ? 3.8 : 2.8;
        if (laneToggle === 1) { cursorDist += 1.4; laneToggle = 0; }
      } else {
        laneOffset = laneToggle === 0 ? -0.78 : 0.78; // İkili kol!
        if (laneToggle === 1) stepBack = 1.55; else stepBack = 0;
        laneToggle = 1 - laneToggle;
      }
      entries.push({
        idx: i,
        type: t,
        startOffsetDist: cursorDist,
        laneOffset,
        dist: -cursorDist, // dist = 0 avlu içi toplanma; dist = 5.2 kapı eşiği; dist = totalLen yol sonu!
        mesh: null,
        passedGate: false,
        finished: false
      });
      cursorDist += stepBack;
    }

    departState = {
      expId: exp.id,
      entries,
      totalRoadLen: TERRAIN.getRoadTotalLength(),
      speed: 7.4,
      gateCrossedCount: 0,
      allFinished: false
    };
    setSkipButtonVisible(true);
    if (typeof updateSiegeHud === "function") updateSiegeHud();
  }

  // Bölüm 9: "Animasyonu Geç" ve otomatik bitiş AYNI idempotent geçiş işlemini kullanır!
  function finishDepartureAndWatchTarget(expId) {
    if (mode !== "depart" || !departState) {
      setSkipButtonVisible(false);
      return false;
    }
    const id = expId || departState.expId || activeWatchId;
    if (!id || transitioningExpId === id) return false;
    const exp = (S && S.exp || []).find((e) => e.id === id);
    if (!exp) {
      setSkipButtonVisible(false);
      return false;
    }
    transitioningExpId = id;
    setSkipButtonVisible(false);
    if (typeof setExpeditionGateOverride === "function") setExpeditionGateOverride(false);
    if (typeof WILDLIFE !== "undefined" && WILDLIFE.setRoadClearanceActive) WILDLIFE.setRoadClearanceActive(false);

    // YALNIZCA kaynak kaledeki gösterimi atlar; yolculuk süresini veya oyun saatini İLERİ SARMAZ!
    if (exp.phase === "departing") {
      exp.phase = (exp.travelElapsed || 0) >= (exp.travelTotalSec || 2.5) ? "siege" : "marching";
    }
    watchExpedition(exp.id);
    transitioningExpId = null;
    return true;
  }

  function stepDepartureVisuals(exp, dt, t) {
    if (!departState || departState.expId !== exp.id) return;
    const gInfo = (typeof TERRAIN !== "undefined" && TERRAIN.getGateInfo) ? TERRAIN.getGateInfo() : { x: 0, z: 14 };
    let departGate = null;
    if (typeof gateDoorList !== "undefined" && gateDoorList.length) {
      let bestGd = 1e9;
      for (let giIdx = 0; giIdx < gateDoorList.length; giIdx++) {
        const gg = gateDoorList[giIdx];
        if (gg.destroyed) continue;
        const dGd = Math.hypot(gg.x - gInfo.x, gg.z - gInfo.z);
        if (dGd < bestGd) { bestGd = dGd; departGate = gg; }
      }
      if (departGate) {
        departGate.closePending = false;
        departGate.targetOpen = 1;
      }
    }
    const gateOpenAmt = departGate ? departGate.openAmt : 1;
    const gateReady = gateOpenAmt >= 0.86;
    const roadLen = departState.totalRoadLen;
    const useLight = departState.entries.length > 130;

    let spawnedThisFrame = 0;
    let activeCount = 0;
    let leadDist = -999;
    let anyBeforeOrInGate = false;

    for (let i = 0; i < departState.entries.length; i++) {
      const e = departState.entries[i];
      if (e.finished) continue;

      // Kapı tam açılmadan ilk sıra eşiği (dist ~3.8) geçmesin!
      if (!gateReady && e.dist >= 3.2 && e.dist < 6.0) {
        // Bekle (tekerlekler/yürüyüş dursun)
        if (e.mesh && typeof MODELS !== "undefined") MODELS.setClip(e.mesh, "Idle");
        anyBeforeOrInGate = true;
        activeCount++;
        continue;
      }

      e.dist += departState.speed * dt;
      if (e.dist < 10.5) anyBeforeOrInGate = true;
      if (e.dist >= 5.5 && !e.passedGate) {
        e.passedGate = true;
        departState.gateCrossedCount++;
      }

      // Görünür koridora yaklaşan birliği kare başına dengeli sayıda GLB ile oluştur (kapıda ani kare düşüşü olmaz)
      if (!e.mesh && e.dist >= -4.5 && spawnedThisFrame < 5) {
        const initClip = e.type === "topcu" ? "March" : (e.type === "atli" || e.type === "agir" ? "Gallop" : "Walk");
        e.mesh = buildSoldierMesh(e.type, { ringColor: 0xe6c36a, initialClip: initClip });
        e.mesh.userData._curDepartClip = initClip;
        departGroup.add(e.mesh);
        spawnedThisFrame++;
      }

      if (e.dist >= roadLen - 0.8) {
        e.finished = true;
        if (e.mesh) {
          if (typeof MODELS !== "undefined") MODELS.releaseHolder(e.mesh);
          departGroup.remove(e.mesh);
          e.mesh = null;
        }
        continue;
      }

      activeCount++;
      if (e.dist > leadDist) leadDist = e.dist;

      if (e.mesh && e.dist >= 0) {
        // Bölüm 8: Görsel taş yolun BİREBİR aynı merkez eğrisinden yay-uzunluğu ve şerit ofsetiyle konum & yön!
        const samp = TERRAIN.getRoadSampleByDist(e.dist, e.laneOffset);
        e.mesh.position.set(samp.x, samp.y, samp.z);
        const targetYaw = Math.atan2(samp.tx, samp.tz);
        if (e.mesh.userData._yawInit) {
          let diff = targetYaw - e.mesh.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          e.mesh.rotation.y += diff * Math.min(1, dt * 8.5);
        } else {
          e.mesh.rotation.y = targetYaw;
          e.mesh.userData._yawInit = true;
        }
        if (typeof MODELS !== "undefined") {
          const dClip = e.type === "topcu" ? "March" : (e.type === "atli" || e.type === "agir" ? "Gallop" : "Walk");
          if (e.mesh.userData._curDepartClip !== dClip) {
            e.mesh.userData._curDepartClip = dClip;
            MODELS.setClip(e.mesh, dClip);
          }
        }
        animUnit(e.mesh.userData, Math.sin(t * 9 + i) * 0.72, e.mesh, samp.y);
      }
    }

    // Son birlik BÜYÜK SUR KAPISINDAN tamamen çıktığı anda çıkış animasyonu biter ve hedef kale sahnesine geçilir (Bölüm 3)!
    const gateClearDist = 7.4;
    if (!anyBeforeOrInGate && typeof setExpeditionGateOverride === "function") {
      setExpeditionGateOverride(false);
    }
    const allExitedGate = departState.entries.every((e) => e.finished || e.dist >= gateClearDist);

    // Oyuncu kamerayı elle sürüklemediyse yürüyüş kolunu yumuşakça takip et (Bölüm 8!)
    if (!window.__departCamUserDragged && leadDist > 4) {
      const focusDist = Math.min(24, Math.max(6, leadDist * 0.6));
      const fSamp = TERRAIN.getRoadSampleByDist(focusDist, 0);
      cs.x += (fSamp.x - cs.x) * Math.min(1, dt * 1.8);
      cs.z += (fSamp.z - cs.z) * Math.min(1, dt * 1.8);
    }

    if (activeCount === 0 || allExitedGate) {
      finishDepartureAndWatchTarget(exp.id);
    }
  }

  // Bölüm 2 & 17: Oyuncusuz saf bot-vs-bot savaşlar için %100 sayısal sonuç simülasyonu (3B sahne/model/mermi/patlama OLUŞTURULMAZ!)
  function isBotVsBotExp(exp) {
    if (!exp) return false;
    const isPlayerAtt = (exp.attackerOwnerId || "player") === "player";
    const isPlayerDef = !!(S && S.own && S.own[exp.to]);
    return !isPlayerAtt && !isPlayerDef;
  }

  function resolveBotNumericBattle(exp) {
    const targetCity = ensureTargetCityState(exp.to);
    const attLv = ownerUnitLevels(exp.attackerOwnerId, S.cs[exp.from]);
    const defLv = ownerUnitLevels(targetCity.ownerId || "neutral", targetCity);
    const rngBox = { rngState: exp.rngSeed || 1453 };
    const attPower = Math.max(1, CFG.computeArmyPower(exp.sentUt, attLv, null));
    const defArmyPower = Math.max(0, CFG.computeArmyPower(targetCity.ut, defLv, targetCity.bastions));
    const defWallBonus = CFG.clampCombatLevel(targetCity.wallTier) * 28 + (targetCity.lvl || 1) * 42;
    const defPower = Math.max(1, defArmyPower + defWallBonus);
    const roll = 0.94 + CFG.nextRng(rngBox) * 0.12;
    const won = (attPower * roll) >= defPower;

    const ratio = won ? (defPower / Math.max(1, attPower)) : (attPower / Math.max(1, defPower));
    const lossFrac = Math.max(0.10, Math.min(0.72, ratio * 0.55));
    exp.liveUt = {};
    for (const t of UTK) {
      const s = (exp.sentUt && exp.sentUt[t]) || 0;
      if (s > 0) exp.liveUt[t] = won ? Math.max(0, Math.round(s * (1 - lossFrac))) : 0;
    }
    if (!won) {
      // Savunan bot da orantılı kayıp verir (ücretsiz asker/kayıpsız savunma yok)
      for (const t of UTK) {
        const dc = (targetCity.ut && targetCity.ut[t]) || 0;
        if (dc > 0) targetCity.ut[t] = Math.max(0, Math.round(dc * (1 - lossFrac * 0.65)));
      }
    }
    return resolveExpeditionOnce(exp, won);
  }

  // ---- Hedef Şehir Kalesine Geçiş ve Canlı Kuşatma İzleme
  function watchExpedition(expId) {
    const exp = (S && S.exp || []).find((e) => e.id === expId);
    if (!exp || isBotVsBotExp(exp)) return false; // Bölüm 2: Bot-vs-bot kuşatmalar kesinlikle izlenemez!
    ensureGroups(scene);
    activeWatchId = exp.id;

    if (exp.phase === "departing" && (exp.attackerOwnerId || "player") === "player") {
      startDepartureView(exp);
      return true;
    }

    clearVisuals();
    setSkipButtonVisible(false);
    if (typeof setExpeditionGateOverride === "function") setExpeditionGateOverride(false);
    if (exp.phase === "siege") initSiegeSimulation(exp);
    renderedSimId = exp.id;
    mode = "siege";
    selectedWallId = null;
    selectedTreeId = null;
    show("#map", 0);
    if (typeof closeAllModals === "function") closeAllModals();
    if (typeof renderContextBar === "function") renderContextBar();
    if (typeof hideBastionMenu === "function") hideBastionMenu();

    const targetCity = ensureTargetCityState(exp.to);
    const place = (typeof W !== "undefined" && W.byKey && W.byKey[exp.to]) || null;
    const country = place && W.C ? W.C.find((c) => c.a3 === place.a3) : null;
    let defFlagProfile;
    if (targetCity.ownerId === "player") {
      defFlagProfile = S.p;
    } else if (targetCity.ownerId && S.bots && S.bots[targetCity.ownerId]) {
      const bot = S.bots[targetCity.ownerId];
      defFlagProfile = { flagId: bot.flagId, iso: bot.iso, flagIso: bot.iso, a3: bot.homeA3, color: bot.color };
    } else {
      defFlagProfile = {
        flagId: country && CFG.isKktcCountry(country) ? "kktc" : "country",
        iso: country ? country.iso : "",
        a3: country ? country.a3 : "",
        color: "#5e2525"
      };
    }

    const simWalls = exp.sim ? exp.sim.walls : targetCity.walls.map((w) => ({ ...w, breached: false }));
    window.renderTargetCastleScene(targetCity, simWalls, defFlagProfile);
    if (exp.sim) syncSiegeMeshes(exp);

    // Bölüm 9: İlk kadrajda düşman kapısı, surlar ve yaklaşma yönü net görünür (duvar içi/arkası değil!)
    const g = CASTLE.findMainGateInfo(targetCity.walls);
    cs.x = g.x + g.dirX * 8;
    cs.z = g.z + g.dirZ * 8;
    cs.d = 50;
    cs.pit = 0.64;
    cs.yaw = Math.atan2(g.dirX, g.dirZ) + 0.42;

    if (typeof syncGateButtonUi === "function") syncGateButtonUi();
    if (typeof updateSiegeHud === "function") updateSiegeHud();
    return true;
  }

  function syncSiegeMeshes(exp) {
    const sim = exp.sim;
    if (!sim) return;
    ensureInstancedBatch();
    const defColor = 0xd9534f;
    const attColor = 0x5bc878;
    const totalLiving = sim.attackers.length + sim.defenders.length;
    // Ön saf burçlar + canlı aktörler tam animasyonlu GLB; kalabalık savaşta arka saflar aynı GLB geometrili InstancedMesh LOD (bütün birlikler %100 görünür!)
    const glbBudgetPerSide = totalLiving > 320 ? 14 : totalLiving > 200 ? 20 : totalLiving > 120 ? 32 : 80;
    let createdThisFrame = 0;
    let ringIdx = 0;
    const countByType = {};
    UTK.forEach((t) => { countByType[t] = 0; });
    const tNow = sim.elapsed || 0;

    const pushInstancedSoldier = (u, y, teamHex, idxSeed) => {
      const im = instByType.get(u.type);
      const tIdx = countByType[u.type] || 0;
      if (!im || tIdx >= MAX_INST_PER_TYPE) return false;
      const isCav = u.mounted;
      const isArt = u.artillery;
      const bob = (u.animState === "Run" || u.animState === "Walk" || u.animState === "Gallop" || u.animState === "Charge")
        ? Math.abs(Math.sin(tNow * 8 + idxSeed)) * 0.08 : 0;
      _iQuat.setFromAxisAngle(_upAxis, u.angle || 0);
      const scVal = isArt ? 0.92 : (isCav ? 0.88 : 0.96);
      _iPos.set(u.x, y + bob, u.z);
      _iScale.set(scVal, scVal, scVal);
      _iMat.compose(_iPos, _iQuat, _iScale);
      im.setMatrixAt(tIdx, _iMat);
      countByType[u.type] = tIdx + 1;

      if (instRing && ringIdx < 1800) {
        _iPos.set(u.x, y + 0.06, u.z);
        _iScale.set(isArt ? 1.65 : isCav ? 1.35 : 1.0, 1, isArt ? 1.65 : isCav ? 1.35 : 1.0);
        _iMat.compose(_iPos, _iQuat, _iScale);
        instRing.setMatrixAt(ringIdx, _iMat);
        _iColor.setHex(teamHex);
        instRing.setColorAt(ringIdx, _iColor);
        ringIdx++;
      }
      return true;
    };

    const syncActorClips = (m, u) => {
      if (typeof MODELS === "undefined" || !m.userData.isGlb) return;
      if (u.attackSeq && m.userData.lastAttackSeq !== u.attackSeq) {
        m.userData.lastAttackSeq = u.attackSeq;
        MODELS.setClip(m, u.attackClip || "Slash", { oneShot: true });
      } else if (u.hitSeq && m.userData.lastHitSeq !== u.hitSeq && u.type !== "topcu") {
        m.userData.lastHitSeq = u.hitSeq;
        MODELS.setClip(m, "Hit", { oneShot: true });
      } else if (u.animState) {
        MODELS.setClip(m, u.animState);
      }
    };

    // 1. Saldırganlar (gerçek adetlerin tamamı!)
    for (let i = 0; i < sim.attackers.length; i++) {
      const u = sim.attackers[i];
      let m = attackerMeshes.get(u.id);
      if (!u.alive) {
        if (m) {
          if (typeof MODELS !== "undefined") MODELS.releaseHolder(m);
          siegeGroup.remove(m);
          attackerMeshes.delete(u.id);
        }
        continue;
      }
      const y = u.onStairY != null ? u.onStairY : TERRAIN.heightAt(u.x, u.z);
      const canInst = instByType.has(u.type);
      if (!m && (!canInst || attackerMeshes.size < glbBudgetPerSide) && createdThisFrame < 4) {
        m = buildSoldierMesh(u.type, { ringColor: attColor, bannerColor: S.p.color, initialClip: u.animState || "Idle", liteShadow: true });
        siegeGroup.add(m);
        attackerMeshes.set(u.id, m);
        createdThisFrame++;
      }
      if (m) {
        m.position.set(u.x, y, u.z);
        m.rotation.y = u.angle;
        syncActorClips(m, u);
      } else {
        pushInstancedSoldier(u, y, attColor, i);
      }
    }

    // 2. Savunmacılar (gerçek adetlerin tamamı: 4 köşe burcu + sahaya çıkan tam serbest garnizon!)
    for (let i = 0; i < sim.defenders.length; i++) {
      const u = sim.defenders[i];
      let m = defenderMeshes.get(u.id);
      if (!u.alive) {
        if (m) {
          if (typeof MODELS !== "undefined") MODELS.releaseHolder(m);
          siegeGroup.remove(m);
          defenderMeshes.delete(u.id);
        }
        continue;
      }
      let baseY;
      if (u.onWall) {
        if (u._wallBaseY == null) {
          const pw = sim.walls.find((w) => w.id === u.wallId);
          u._wallBaseY = CASTLE.wallHeightForLevel((pw && pw.level) || 1) + 1.83;
        }
        baseY = u._wallBaseY;
      } else {
        baseY = TERRAIN.heightAt(u.x, u.z);
      }
      const canInst = instByType.has(u.type);
      if (!m && (!canInst || u.onWall || defenderMeshes.size < glbBudgetPerSide) && createdThisFrame < 4) {
        m = buildSoldierMesh(u.type, { ringColor: defColor, mountedAllowed: !u.onWall, scale: u.onWall ? 0.88 : 1.0, bannerColor: "#8f2d2d", initialClip: u.animState || "Idle", liteShadow: true });
        siegeGroup.add(m);
        defenderMeshes.set(u.id, m);
        createdThisFrame++;
      }
      if (m) {
        m.position.set(u.x, baseY, u.z);
        m.rotation.y = u.angle;
        syncActorClips(m, u);
      } else {
        pushInstancedSoldier(u, baseY, defColor, i + 700);
      }
    }

    instByType.forEach((im, t) => {
      const c = countByType[t] || 0;
      im.count = c;
      if (c > 0) im.instanceMatrix.needsUpdate = true;
    });
    if (instRing) {
      instRing.count = ringIdx;
      if (ringIdx > 0) {
        instRing.instanceMatrix.needsUpdate = true;
        if (instRing.instanceColor) instRing.instanceColor.needsUpdate = true;
      }
    }
  }

  function clearVisuals() {
    if (typeof MODELS !== "undefined") {
      MODELS.releaseSubtree(siegeGroup);
      MODELS.releaseSubtree(departGroup);
    }
    FX.clearGroupDisposing(siegeGroup);
    FX.clearGroupDisposing(departGroup);
    FX.clearGroupDisposing(fxGroup);
    instByType.forEach((im) => { im.count = 0; });
    if (instRing) instRing.count = 0;
    explosions.length = 0;
    attackerMeshes.clear();
    defenderMeshes.clear();
    projectiles.length = 0;
    departState = null;
    renderedSimId = null;
  }

  function leaveView() {
    activeWatchId = null;
    setSkipButtonVisible(false);
    if (typeof setExpeditionGateOverride === "function") setExpeditionGateOverride(false);
    if (typeof WILDLIFE !== "undefined" && WILDLIFE.setRoadClearanceActive) WILDLIFE.setRoadClearanceActive(false);
    clearVisuals();
  }

  // ---- Takviye Gönderme (Bölüm 14)
  function sendReinforcement(fromKey, expId, selectedUt) {
    const exp = (S && S.exp || []).find((e) => e.id === expId && e.phase !== "finished");
    const srcCity = S && S.cs && S.cs[fromKey];
    if (!exp || !srcCity || !S.own[fromKey]) return null;
    const sent = {};
    let total = 0;
    UTK.forEach((t) => {
      const take = Math.min(Math.max(0, Math.floor(selectedUt[t] || 0)), Math.max(0, srcCity.ut[t] || 0));
      if (take > 0) {
        srcCity.ut[t] -= take;
        if (fromKey === S.cur && S.ut) S.ut[t] = srcCity.ut[t];
        sent[t] = take;
        total += take;
      }
    });
    if (total <= 0) return null;

    const pFrom = (W.byKey && W.byKey[fromKey]) || { x: 0, y: 0 };
    const pTo = (W.byKey && W.byKey[exp.to]) || { x: 0, y: 0 };
    const dist = km(pFrom.y, pFrom.x, pTo.y, pTo.x);
    const travelSec = Math.max(4, Math.min(18, dist / 250));
    S.reinforcements = S.reinforcements || [];
    const rec = {
      id: "reinf_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
      expId: exp.id,
      from: fromKey,
      to: exp.to,
      ut: sent,
      n: total,
      travelSec,
      elapsed: 0,
      done: false
    };
    S.reinforcements.push(rec);
    if (fromKey === S.cur) syncPeaceCastleUnits(srcCity, fromKey, { animateNew: false });
    if (typeof updateArmyBox === "function") updateArmyBox();
    if (typeof save === "function") save();
    return rec;
  }

  function tickReinforcements(dt) {
    if (!S || !S.reinforcements || !S.reinforcements.length) return;
    for (let i = S.reinforcements.length - 1; i >= 0; i--) {
      const r = S.reinforcements[i];
      if (r.done) { S.reinforcements.splice(i, 1); continue; }
      r.elapsed += dt;
      if (r.elapsed < r.travelSec) continue;
      r.done = true;
      const exp = (S.exp || []).find((e) => e.id === r.expId && e.phase !== "finished");
      if (exp) {
        const sim = initSiegeSimulation(exp);
        const lvMap = S.unitLevels || {};
        const g = sim.gateInfo;
        const grx = -g.dirZ, grz = g.dirX;
        const LANES = [-1.05, -0.35, 0.35, 1.05];
        let idx = 0;
        for (const t of UTK) {
          const cnt = r.ut[t] || 0;
          if (!cnt) continue;
          const st = getUnitStats(t, lvMap[t] || 1);
          if (exp.liveDefUt) exp.liveDefUt[t] = (exp.liveDefUt[t] || 0) + cnt;
          const bay = sim.yardLayout && sim.yardLayout.bays && sim.yardLayout.bays[t];
          for (let j = 0; j < cnt; j++) {
            const lane = LANES[(idx) % LANES.length];
            const sx = bay ? bay.cx : (g.x - g.dirX * 5.0 + grx * lane);
            const sz = bay ? bay.cz : (g.z - g.dirZ * 5.0 + grz * lane);
            sim.defenders.push({
              id: "reinf_d_" + r.id + "_" + (idx++),
              type: t, lv: st.lv,
              x: sx, z: sz,
              wallId: null, bastionSlotId: null, onWall: false,
              sallyOut: true,
              exitPhase: bay ? "toGatePre" : "toGateInner",
              exitDelay: Math.min(0.8, j * 0.06),
              exitLane: lane,
              gatePreX: g.x - g.dirX * 5.0 + grx * (lane * 1.8),
              gatePreZ: g.z - g.dirZ * 5.0 + grz * (lane * 1.8),
              gateInX: g.x - g.dirX * 1.8 + grx * lane,
              gateInZ: g.z - g.dirZ * 1.8 + grz * lane,
              hp: st.h, maxHp: st.h, a: st.a, d: st.d, range: st.range, spd: st.spd,
              ranged: st.ranged, firearm: st.firearm, artillery: st.artillery, mounted: st.mounted,
              cd: 0.3, alive: true, angle: Math.atan2(g.dirX, g.dirZ), swing: 0,
              animState: st.artillery ? "March" : (st.mounted ? "Gallop" : "Run"), attackSeq: 0,
              attackClip: st.artillery || st.firearm ? "Fire" : st.ranged ? "Shoot" : "Slash", hitSeq: 0
            });
          }
        }
        toast(`Takviye kuvvet (${r.n} birlik) savunmaya katıldı!`);
      } else {
        // Savaş erken bittiyse kaynak kaleye veya kalan dost kaleye iade!
        const dest = (S.own && S.own[r.to]) ? r.to : (S.own && S.own[r.from]) ? r.from : Object.keys(S.own || {})[0];
        if (dest && S.cs[dest]) {
          for (const t of UTK) S.cs[dest].ut[t] = (S.cs[dest].ut[t] || 0) + (r.ut[t] || 0);
        }
      }
      S.reinforcements.splice(i, 1);
      if (typeof updateArmyBox === "function") updateArmyBox();
    }
  }

  // ---- Ana Simülasyon Adımı
  function tick(dt, t) {
    if (!S || !S.exp) return;
    tickReinforcements(dt);

    for (const exp of [...S.exp]) {
      if (isBotVsBotExp(exp)) {
        const rmIdx = S.exp.indexOf(exp);
        if (rmIdx >= 0) S.exp.splice(rmIdx, 1);
        continue;
      }
      if (exp.phase === "departing") {
        exp.departElapsed = (exp.departElapsed || 0) + dt;
        // Bölüm 9: Yolculuk zamanı çıkış animasyonuyla aynı aktif saatte ilerler -> izle vs atla aynı varış zamanı!
        exp.travelElapsed = (exp.travelElapsed || 0) + dt;
        const isWatchingDepart = (activeWatchId === exp.id && mode === "depart");
        if (isWatchingDepart && departState) {
          stepDepartureVisuals(exp, dt, t);
          if (typeof updateSiegeHud === "function") updateSiegeHud();
        } else if (exp.departElapsed >= 1.0) {
          // Arka planda/bot seferinde direkt yolculuğa geç
          exp.phase = (exp.travelElapsed >= (exp.travelTotalSec || 2.5)) ? "siege" : "marching";
          if (exp.phase === "siege") initSiegeSimulation(exp);
        }
      } else if (exp.phase === "marching" || exp.phase === "siege") {
        stepSiegeSim(exp, dt);
        if (activeWatchId === exp.id && mode === "siege" && exp.phase !== "finished") {
          if (exp.sim) syncSiegeMeshes(exp);
          if (typeof updateSiegeHud === "function") updateSiegeHud();
        }
      }
    }

    // Patlama VFX güncellemesi (Bölüm 12)
    for (let i = explosions.length - 1; i >= 0; i--) {
      const ex = explosions[i];
      ex.t += dt;
      const f = Math.min(1, ex.t / ex.dur);
      ex.mesh.scale.setScalar(1 + f * 3.8);
      ex.mat.opacity = 0.9 * (1 - f);
      if (f >= 1) {
        fxGroup.remove(ex.mesh);
        ex.mat.dispose();
        explosions.splice(i, 1);
      }
    }

    // Mermi / Doğru Yönlü Ok / Top Güllesi güncellemesi (Bölüm 26!)
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.t += dt;
      const f = Math.min(1, p.t / p.dur);
      const x = p.sx + (p.tx - p.sx) * f;
      const z = p.sz + (p.tz - p.sz) * f;
      const y = p.sy + (p.ty - p.sy) * f + Math.sin(f * Math.PI) * p.arc;
      p.mesh.position.set(x, y, z);

      // Anlık 3B hız vektörü (dx/dt, dy/dt, dz/dt) boyunca tam hizalanma -> sivri uç daima hareket doğrultusunda!
      const vx = (p.tx - p.sx) / p.dur;
      const vz = (p.tz - p.sz) / p.dur;
      const vy = (p.ty - p.sy) / p.dur + (Math.cos(f * Math.PI) * Math.PI * p.arc) / p.dur;
      p.mesh.lookAt(x + vx, y + vy, z + vz);

      if (f >= 1) {
        fxGroup.remove(p.mesh);
        projectiles.splice(i, 1);
      }
    }
  }

  // Oyuncunun sefer limiti, birliğin gerçekten çıktığı kalenin seviyesine bağlıdır.
  function getExpeditionLevelLimit(fromKey, targetKey) {
    const source = S.cs[fromKey];
    const target = S.cs[targetKey];
    const sourceLv = CFG.clampCombatLevel(source && source.lvl || 1);
    const targetLv = CFG.clampCombatLevel(target && target.lvl || 1);
    const maxTargetLv = Math.min(10, sourceLv + 3);
    return { sourceLv, targetLv, maxTargetLv, allowed: !!source && !!target && targetLv <= maxTargetLv };
  }

  // ---- Ortak Sefer Başlatma (Hem oyuncu hem bağımsız bot devletleri aynı işlemi kullanır!)
  function launchExpedition(fromKey, targetPlace, selectedUt, opts = {}) {
    const attackerOwnerId = opts.attackerOwnerId || "player";
    const fromPlace = (typeof W !== "undefined" && W.byKey && W.byKey[fromKey]) || { x: S.p.lon, y: S.p.lat, n: S.p.city };
    const sourceCity = S.cs[fromKey];
    if (!sourceCity || !targetPlace) return null;
    if (sourceCity.ownerId !== attackerOwnerId && !(attackerOwnerId === "player" && S.own[fromKey])) return null;

    // Aynı devlet kendi şehrine saldıramaz!
    const tgtCity = ensureTargetCityState(targetPlace.k);
    if (tgtCity.ownerId === attackerOwnerId) return null;

    // Botlar arası savaş/sefer tamamen kapalıdır; yalnızca oyuncu saldırıları ve oyuncuya yapılan saldırılar başlatılır
    const targetsPlayer = tgtCity.ownerId === "player" || (S.own && S.own[targetPlace.k]);
    if (attackerOwnerId !== "player" && !targetsPlayer) return null;
    if (attackerOwnerId !== "player" && targetsPlayer) {
      S.playerAttackLock = S.playerAttackLock || { expId: null, cooldownUntil: CFG.BOT.playerGraceSec };
      if (S.playerAttackLock.expId) return null;
      if ((S.simSec || 0) < (S.playerAttackLock.cooldownUntil || 0)) return null;
    }

    // Zaten bu şehre aynı saldırandan aktif sefer varsa yenisini açma
    const existing = S.exp.find((e) => e.to === targetPlace.k && e.attackerOwnerId === attackerOwnerId && e.phase !== "finished");
    if (existing) {
      if (attackerOwnerId === "player" && !opts.silent) watchExpedition(existing.id);
      return existing;
    }

    // Asker düşmeden, savaş ilanından ve kayıt değişikliğinden önce son kontrol.
    if (attackerOwnerId === "player") {
      const limit = getExpeditionLevelLimit(fromKey, targetPlace.k);
      if (!limit.allowed) {
        if (!opts.silent) toast(`Sv.${limit.sourceLv} kaleden en fazla Sv.${limit.maxTargetLv} kaleye sefer düzenlenebilir. Hedef: Sv.${limit.targetLv}.`);
        return null;
      }
    }

    // YALNIZCA serbest garnizondan düş (4 kalıcı burç muhafızına KESİNLİKLE dokunulmaz!)
    const sent = {};
    let totalSent = 0;
    UTK.forEach((t) => {
      const want = Math.max(0, Math.floor(selectedUt[t] || 0));
      const avail = Math.max(0, sourceCity.ut[t] || 0);
      const take = Math.min(want, avail);
      if (take > 0) {
        sourceCity.ut[t] -= take;
        if (fromKey === S.cur && S.ut) S.ut[t] = sourceCity.ut[t];
        sent[t] = take;
        totalSent += take;
      }
    });
    if (totalSent <= 0) return null;

    if (attackerOwnerId === "player") S.war[targetPlace.a3] = 1;
    const dist = km(fromPlace.y, fromPlace.x, targetPlace.y, targetPlace.x);
    const travelSec = opts.travelSec != null ? opts.travelSec : Math.max(5.5, Math.min(26, dist / 280));
    const days = Math.max(1, Math.ceil(dist / 60));

    const expId = "exp_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
    const exp = {
      id: expId,
      attackerOwnerId,
      attackerName: ownerLabelOf(attackerOwnerId),
      from: fromKey,
      to: targetPlace.k,
      fromName: fromPlace.n,
      toName: targetPlace.n,
      fx: fromPlace.x,
      fy: fromPlace.y,
      tx: targetPlace.x,
      ty: targetPlace.y,
      sentUt: { ...sent },
      liveUt: { ...sent },
      n: totalSent,
      t0: S.day,
      dur: days,
      phase: attackerOwnerId === "player" && !opts.headless ? "departing" : "marching",
      departElapsed: 0,
      travelTotalSec: travelSec,
      travelElapsed: 0,
      rngSeed: CASTLE.hashKey(expId + "|" + (S.worldSeed || 1453)),
      lootProcessed: false,
      sim: null,
      result: null
    };
    S.exp.push(exp);

    if (attackerOwnerId !== "player" && targetsPlayer) {
      S.playerAttackLock.expId = exp.id;
      toast(`DİKKAT: ${exp.attackerName}, ${placeNameOf(targetPlace.k)} kalene sefer başlattı!`);
      if (typeof updateAttackAlert === "function") updateAttackAlert();
    }

    if (fromKey === S.cur) syncPeaceCastleUnits(sourceCity, fromKey, { animateNew: false });
    if (attackerOwnerId === "player") {
      if (typeof updateArmyBox === "function") updateArmyBox();
      if (typeof save === "function") save();
      if (!opts.headless) startDepartureView(exp);
    }
    return exp;
  }

  function placeNameOf(k) {
    return (typeof W !== "undefined" && W.byKey && W.byKey[k] && W.byKey[k].n) || k;
  }

  // Kuşatma canlı tahmini güç hesabı (Bölüm 10.2: her iki taraf için gerçek can + istatistik üzerinden!)
  function getLiveSiegePowers(exp) {
    if (!exp) return { attCount: 0, defCount: 0, attPower: 0, defPower: 0, bastionDefCount: 0 };
    if (exp.sim) {
      let attCount = 0, defCount = 0, bastionDefCount = 0, attPower = 0, defPower = 0;
      for (const a of exp.sim.attackers) {
        if (!a.alive) continue;
        attCount++;
        attPower += CFG.computeUnitPower(a.type, a.lv, a.hp / Math.max(1, a.maxHp));
      }
      for (const d of exp.sim.defenders) {
        if (!d.alive) continue;
        defCount++;
        if (d.onWall) bastionDefCount++;
        defPower += CFG.computeUnitPower(d.type, d.lv, d.hp / Math.max(1, d.maxHp));
      }
      return { attCount, defCount, bastionDefCount, attPower: Math.round(attPower), defPower: Math.round(defPower) };
    }
    const targetCity = ensureTargetCityState(exp.to);
    const attLv = ownerUnitLevels(exp.attackerOwnerId || "player", S.cs[exp.from]);
    const defLv = ownerUnitLevels(targetCity.ownerId || "neutral", targetCity);
    const attCount = Object.values(exp.liveUt || exp.sentUt || {}).reduce((a, b) => a + b, 0);
    const defBrk = getCityArmyBreakdown(targetCity, exp.to);
    return {
      attCount,
      defCount: defBrk.freeUnits + defBrk.bastionUnits,
      bastionDefCount: defBrk.bastionUnits,
      attPower: CFG.computeArmyPower(exp.liveUt || exp.sentUt, attLv, null),
      defPower: CFG.computeArmyPower(targetCity.ut, defLv, targetCity.bastions)
    };
  }

  window.SIEGE = {
    computeConquestLoot,
    ensureTargetCityState,
    launchExpedition,
    getExpeditionLevelLimit,
    watchExpedition,
    finishDepartureAndWatchTarget,
    surrenderExpedition,
    sendReinforcement,
    leaveView,
    tick,
    initSiegeSimulation,
    isBotVsBotExp,
    resolveBotNumericBattle,
    getLiveSiegePowers,
    getActiveWatchId: () => activeWatchId,
    getWatchedExp: () => (S && S.exp ? S.exp.find((e) => e.id === activeWatchId) : null),
    getActiveForCity: (cityKey) => (S && S.exp ? S.exp.find((e) => e.to === cityKey && e.phase !== "finished") : null),
    resolveExpeditionOnce,
    getDepartState: () => departState,
    getDepartActorPositions: () => {
      if (!departState) return [];
      const out = [];
      for (const e of departState.entries) {
        if (e.mesh && !e.finished) out.push({ x: e.mesh.position.x, z: e.mesh.position.z, type: e.type });
      }
      return out;
    },
    isAnyDepartActorInGate: (g) => {
      if (!departState || !g) return false;
      for (let i = 0; i < departState.entries.length; i++) {
        const e = departState.entries[i];
        if (!e.mesh || e.finished) continue;
        const dx = e.mesh.position.x - g.x, dz = e.mesh.position.z - g.z;
        const pad = e.type === "topcu" ? 1.5 : (e.type === "atli" || e.type === "agir" ? 1.0 : 0.6);
        const along = Math.abs(dx * g.dirX + dz * g.dirZ);
        const across = Math.abs(-dx * g.dirZ + dz * g.dirX);
        if (along < 2.5 + pad && across < 2.2 + pad) return true;
      }
      return false;
    },
    getWatchedSimGateOpen: () => {
      if (!activeWatchId || !S || !S.exp) return false;
      const e = S.exp.find((x) => x.id === activeWatchId);
      return !!(e && e.sim && e.sim.defenderGateOpen);
    },
    hasDepartUnitsInOrBeforeGate: () => {
      if (!departState) return false;
      return departState.entries.some((e) => !e.finished && e.dist < 10.5);
    },
    getProjectiles: () => projectiles
  };
})();
