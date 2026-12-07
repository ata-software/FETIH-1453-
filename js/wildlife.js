// Bölüm 18: Kale Dışı Ambient Doğa Canlıları (2 Kurt, 4 Geyik, 4 Sincap)
// Süs katmanı: savaş, ekonomi, vergi, ganimet veya ordu hesabını ETKİLEMEZ! Paylaşımlı geometri/malzeme, düşük maliyet!
(function () {
  const ANIMAL_URLS = {
    wolf:     "models/animals/Kurt.glb",
    deer:     "models/animals/Geyik.glb",
    squirrel: "models/animals/Sincap.glb"
  };
  // Paket entegrasyon dokümanındaki önerilen oyun içi uniform ölçekler
  const ANIMAL_SCALES = {
    wolf: 0.80,
    deer: 0.80,
    squirrel: 0.50
  };

  const group = new THREE.Group();
  let attached = false;
  let enabled = true;
  let roadClearance = false;
  let frameTick = 0;

  let wolves = [];
  let deers = [];
  let squirrels = [];
  let chaseTimer = 0;
  let chaseCooldown = 14;
  // Yalnızca altı büyük hayvan: sürü hedefi seyrek, kaçınma yerel, A* bütçeli.
  const deerSlots = [[-2.1, -1.4], [1.8, -0.8], [-0.8, 2.0], [2.4, 2.5]];
  const wolfSlots = [[-1.45, 0.6], [1.45, -1.0]];
  const deerHerd = {}, wolfPack = {};
  let moveClock = 0, nextRouteAt = 0, boundsVersion = -1, exteriorBounds = null;
  const localObstacles = new Map();
  let natureVersion = -1;
  const CELL = 5;
  const cellKey = (x, z) => (x + 32) * 64 + z + 32;
  function refreshLocalObstacles() {
    if (typeof NATURE === "undefined" || !NATURE.getWildlifeObstacleVersion) return;
    const v = NATURE.getWildlifeObstacleVersion();
    if (v === natureVersion) return;
    natureVersion = v; localObstacles.clear();
    for (const o of NATURE.getWildlifeObstacles()) {
      if (Math.abs(o.x) > 56 || Math.abs(o.z) > 56) continue;
      const r = o.r + 1.1;
      for (let i = Math.floor((o.x - r) / CELL); i <= Math.floor((o.x + r) / CELL); i++) {
        for (let j = Math.floor((o.z - r) / CELL); j <= Math.floor((o.z + r) / CELL); j++) {
          const key = cellKey(i, j);
          let list = localObstacles.get(key);
          if (!list) { list = []; localObstacles.set(key, list); }
          list.push(o);
        }
      }
    }
    // GLB'ler geç yüklenirse yeni oluşan bir engelin içinde kalan hayvanı yalnızca bir defa güvenli noktaya al.
    for (const animals of [wolves, deers]) for (const a of animals) {
      const pos = a.mesh.position;
      if (!localClear(pos.x, pos.z, 0.72)) {
        const safe = nearSafe(pos.x, pos.z, Math.random, a.mesh);
        if (safe) pos.set(safe.x, TERRAIN.heightAt(safe.x, safe.z), safe.z);
        a.steerAt = 0; a.goalCheckAt = 0; a.detour = null;
      }
    }
  }
  function localClear(x, z, pad) {
    const list = localObstacles.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!list) return true;
    for (const o of list) { const dx = x - o.x, dz = z - o.z, r = o.r + pad; if (dx * dx + dz * dz < r * r) return false; }
    return true;
  }
  const STEER_OFFSETS = [0, 0.48, -0.48, 0.95, -0.95, 1.48, -1.48, 2.15, -2.15];

  function exteriorSafe(x, z, pad = 0.72) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || Math.hypot(x, z) > 53.5) return false;
    if (exteriorBounds && x > exteriorBounds.minX - 1.5 && x < exteriorBounds.maxX + 1.5 &&
        z > exteriorBounds.minZ - 1.5 && z < exteriorBounds.maxZ + 1.5) return false;
    if (TERRAIN.isNearStream && TERRAIN.isNearStream(x, z, 2.8)) return false;
    return localClear(x, z, pad) && (typeof NAV === "undefined" || NAV.isWalkable(x, z, pad));
  }

  function refreshBounds() {
    if (typeof NAV === "undefined") return;
    const v = NAV.getVersion();
    if (v !== boundsVersion) { boundsVersion = v; exteriorBounds = NAV.getInteriorBounds(); }
  }

  function nearSafe(x, z, rng = Math.random, self = null, avoidRoad = false) {
    for (let i = 0; i < 25; i++) {
      const angle = i * 2.399963 + rng() * 0.25;
      const radius = i === 0 ? 0 : 0.7 * Math.sqrt(i);
      const nx = x + Math.cos(angle) * radius, nz = z + Math.sin(angle) * radius;
      if (!exteriorSafe(nx, nz) || isBlockedByOtherAnimal(self, nx, nz, 1.55)) continue;
      if (avoidRoad && TERRAIN.isNearRoad(nx, nz, 6)) continue;
      return { x: nx, z: nz };
    }
    return null;
  }

  function spawnSafe(x, z, rng) {
    let p = nearSafe(x, z, rng, null, true);
    if (p) return p;
    if (typeof NAV !== "undefined") {
      for (let i = 0; i < 5; i++) {
        const q = NAV.pickRandomExteriorPoint(28, 48, true, rng);
        p = nearSafe(q.x, q.z, rng, null, true);
        if (p) return p;
      }
    }
    return nearSafe(x, z, rng) || { x, z };
  }

  function updateHerd(herd, animals, dt, isWolf) {
    if (!animals.length) return;
    herd.wait = (herd.wait || 0) - dt;
    if (herd.wait > 0) return;
    herd.wait = isWolf ? 1.1 : 0.85;
    let cx = 0, cz = 0;
    for (const a of animals) { cx += a.mesh.position.x; cz += a.mesh.position.z; }
    cx /= animals.length; cz /= animals.length;
    herd.cx = cx; herd.cz = cz;
    // Uyuyan kurt yakınında kal; kaçış/kovalama kendi durum makinesini kullanır.
    const resting = isWolf && animals.find(a => ["sleep", "liedown", "wakeup"].includes(a.state));
    const active = animals.some(a => ["walk", "trot", "rejoinWalk", "cooldownTrot"].includes(a.state));
    if (resting) {
      herd.x = resting.mesh.position.x; herd.z = resting.mesh.position.z;
      herd.until = 0;
      return;
    }
    if (!active && herd.x != null) return;
    if (herd.x != null && moveClock < (herd.until || 0) &&
        Math.hypot(cx - herd.x, cz - herd.z) > 2.4 && exteriorSafe(herd.x, herd.z)) return;
    // Av arama: bekleme bitince kurt sürüsü ara sıra geyiklerin bulunduğu bölgeye yönelir.
    // Sadece mevcut sürü hedefi yenilenirken; yeni kare döngüsü veya yeni A* çağrısı yok.
    if (isWolf && !roadClearance && deers.length &&
        animals.some(a => a.chaseCooldown <= 4 && ["walk", "trot", "run"].includes(a.state)) &&
        !animals.some(a => a.state === "chase" || a.state === "snap")) {
      let prey = null, gap = Infinity;
      for (const d of deers) {
        const p = d.mesh.position, dist = Math.hypot(p.x - cx, p.z - cz);
        if (dist < gap) { gap = dist; prey = p; }
      }
      if (prey && gap > 20) {
        const direct = Math.atan2(prey.x - cx, prey.z - cz);
        // Kale/nehir gibi engellerde çevreye doğru dolanılabilen kısa hedefler seç.
        const radial = Math.atan2(cx, cz);
        const offsets = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2.0, -2.0];
        let best = null, score = Infinity;
        for (const off of offsets) {
          const ang = direct + off, x = cx + Math.sin(ang) * 8, z = cz + Math.cos(ang) * 8;
          if (!exteriorSafe(x, z, 0.9) || !exteriorSafe(cx + Math.sin(ang) * 4, cz + Math.cos(ang) * 4, 0.9)) continue;
          const dist = Math.hypot(prey.x - x, prey.z - z);
          const value = dist + (Math.hypot(x, z) < Math.hypot(cx, cz) - 3 ? 3 : 0);
          if (value < score) { score = value; best = { x, z, ang }; }
        }
        // Doğrudan yaklaşım mümkün değilse, içeri girmeden yan taraftan dolaş.
        if (!best || score >= gap - 0.5) {
          const turn = Math.atan2(Math.sin(Math.atan2(prey.x, prey.z) - radial), Math.cos(Math.atan2(prey.x, prey.z) - radial));
          for (const side of [Math.sign(turn) || 1, -(Math.sign(turn) || 1)]) {
            const ang = radial + side * 1.35, x = cx + Math.sin(ang) * 8, z = cz + Math.cos(ang) * 8;
            if (!exteriorSafe(x, z, 0.9) || !exteriorSafe(cx + Math.sin(ang) * 4, cz + Math.cos(ang) * 4, 0.9)) continue;
            best = { x, z, ang }; break;
          }
        }
        if (best) {
          herd.x = best.x; herd.z = best.z; herd.yaw = best.ang; herd.until = moveClock + 5;
          return;
        }
      }
    }
    // 6–11 birimlik yerel gezinti, tüm hayvanlara ortak yön ama farklı boşluklar.
    const start = (herd.yaw || Math.random() * Math.PI * 2) + (Math.random() - 0.5) * 1.6;
    for (let i = 0; i < 10; i++) {
      const ang = start + i * 2.399963;
      const dist = 6 + Math.random() * 5;
      const x = cx + Math.sin(ang) * dist, z = cz + Math.cos(ang) * dist;
      if (!exteriorSafe(x, z, 0.9) || (roadClearance && TERRAIN.isNearRoad(x, z, 10))) continue;
      herd.x = x; herd.z = z; herd.yaw = ang; herd.until = moveClock + 7 + Math.random() * 3;
      return;
    }
    herd.x = cx; herd.z = cz; herd.until = moveClock + 1.2;
  }

  function groupGoal(ent, herd, slots, index) {
    const slot = slots[index], yaw = herd.yaw || 0;
    const far = Math.hypot(ent.mesh.position.x - (herd.cx ?? ent.mesh.position.x), ent.mesh.position.z - (herd.cz ?? ent.mesh.position.z)) > 6.5;
    const gx = ((far ? herd.cx : herd.x) ?? ent.mesh.position.x) + slot[0] * Math.cos(yaw) + slot[1] * Math.sin(yaw);
    const gz = ((far ? herd.cz : herd.z) ?? ent.mesh.position.z) - slot[0] * Math.sin(yaw) + slot[1] * Math.cos(yaw);
    if (moveClock >= (ent.goalCheckAt || 0)) {
      ent.goalCheckAt = moveClock + 0.9 + index * 0.11;
      ent.herdGoal = nearSafe(gx, gz, Math.random, ent.mesh, roadClearance) ||
        nearSafe(herd.cx ?? gx, herd.cz ?? gz, Math.random, ent.mesh, roadClearance) || null;
    }
    return ent.herdGoal;
  }

  function moveWithHerd(ent, herd, slots, index, dt, spd, clip, idle = "Idle") {
    const goal = groupGoal(ent, herd, slots, index);
    const distance = goal ? Math.hypot(goal.x - ent.mesh.position.x, goal.z - ent.mesh.position.z) : 0;
    // Geride kalanlar biraz hızlanır; diğerleri sürüden kopmaz.
    const separation = Math.hypot(ent.mesh.position.x - (herd.cx ?? ent.mesh.position.x), ent.mesh.position.z - (herd.cz ?? ent.mesh.position.z));
    const pace = spd * (separation > 6.5 ? 1.13 : 0.96 + index * 0.025);
    const moved = goal && distance > 0.75 ? stepSteeredExterior(ent, goal.x, goal.z, pace, dt) : 0;
    const actualSpeed = dt > 0 ? moved / dt : 0;
    if (typeof MODELS !== "undefined") MODELS.setClip(ent.mesh, actualSpeed > 0.25 ? clip : idle, { fade: 0.17 });
    return { done: !!goal && distance <= 0.75, actualSpeed };
  }

  function ensureAttached(sc) {
    if (attached || !sc) return;
    attached = true;
    sc.add(group);
  }

  function makeAnimalHolder(species, id, x, y, z, initialClip, extraOpts = {}) {
    if (!ANIMAL_URLS[species]) return null;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.userData = { isAnimal: true, species, animalId: id, isGlb: false };
    group.add(g);
    if (typeof MODELS !== "undefined") {
      MODELS.attachToHolder(g, ANIMAL_URLS[species], {
        scale: ANIMAL_SCALES[species],
        initialClip: initialClip || "Idle",
        ...extraOpts
      });
    }
    return g;
  }

  function clear() {
    if (typeof MODELS !== "undefined") MODELS.releaseSubtree(group);
    FX.clearGroupDisposing(group);
    wolves = [];
    deers = [];
    squirrels = [];
    for (const herd of [deerHerd, wolfPack]) for (const k of Object.keys(herd)) delete herd[k];
    roadClearance = false;
    moveClock = 0; nextRouteAt = 0; boundsVersion = -1; exteriorBounds = null;
    natureVersion = -1; localObstacles.clear();
  }

  function rebuild(city, sc) {
    ensureAttached(sc || (typeof scene !== "undefined" ? scene : null));
    clear();
    const prefs = typeof CFG !== "undefined" ? CFG.loadPrefs() : { wildlifeEnabled: true };
    enabled = prefs.wildlifeEnabled !== false;
    group.visible = enabled;
    if (!enabled) return;

    refreshBounds(); refreshLocalObstacles();
    const seed = (city && city.seed) || 1453;
    const rng = FX.seeded(seed ^ 0x77b12);

    const WOLF_VARIANTS = ["Boz", "Koyu"];
    // 1. Tam 2 Kurt (wolf_1 -> Boz, wolf_2 -> Koyu sabit kimlikler; sur dışında, aynı anda görünür)
    const wolfBase = typeof NAV !== "undefined" ? NAV.pickRandomExteriorPoint(28, 42, true, rng) : { x: -30, z: -22 };
    for (let i = 0; i < 2; i++) {
      const furVariant = WOLF_VARIANTS[i];
      const wx = wolfBase.x + i * 2.8, wz = wolfBase.z + i * 1.9;
      const wPos = spawnSafe(wx, wz, rng);
      const mesh = makeAnimalHolder("wolf", "wolf_" + (i + 1), wPos.x, TERRAIN.heightAt(wPos.x, wPos.z), wPos.z, "Walk", {
        materialVariant: furVariant,
        requireVariants: WOLF_VARIANTS,
        hideUntilReady: true,
        startTimeOffset: i * 0.45
      });
      wolves.push({
        id: "wolf_" + (i + 1),
        furVariant,
        mesh,
        isLeader: i === 0,
        state: "walk", // idle | sniff | howl | walk | trot | run | alert | chase | snap | cooldownTrot | liedown | sleep | wakeup
        timer: 3.5 + rng() * 4.5,
        sleepCooldown: 9 + i * 7 + rng() * 6,
        chaseCooldown: 5 + i * 4 + rng() * 5,
        chaseTargetId: null,
        chaseTime: 0,
        chaseStuckTime: 0,
        snapCooldown: 0,
        path: null,
        pathIdx: 0,
        speed: 2.1,
        seenSleep: false,
        seenChase: false,
        seenSnap: false
      });
    }

    // 2. Tam 4 Benekli Geyik (her bireyin fazı ve otlama süresi bağımsız!)
    let deerBase = { x: -wolfBase.x, z: -wolfBase.z };
    if (typeof NAV !== "undefined") {
      // Farklı sürüler, fakat aynı çevre bölgesinde karşılaşma olasılığı yüksek olsun.
      let bestScore = Infinity;
      for (let j = 0; j < 16; j++) {
        const q = NAV.pickRandomExteriorPoint(28, 44, true, rng);
        const gap = Math.hypot(q.x - wolfBase.x, q.z - wolfBase.z);
        if (gap < 16 || !exteriorSafe(q.x, q.z)) continue;
        const score = Math.abs(gap - 23);
        if (score < bestScore) { bestScore = score; deerBase = q; }
        if (score < 3) break;
      }
    }
    const initStates = ["graze", "walk", "idle", "graze"];
    for (let i = 0; i < 4; i++) {
      const dx = deerBase.x + deerSlots[i][0], dz = deerBase.z + deerSlots[i][1];
      const pos = spawnSafe(dx, dz, rng);
      const st0 = initStates[i % initStates.length];
      const clip0 = st0 === "graze" ? "Graze" : (st0 === "walk" ? "Walk" : "Idle");
      const mesh = makeAnimalHolder("deer", "deer_" + (i + 1), pos.x, TERRAIN.heightAt(pos.x, pos.z), pos.z, clip0, {
        startTimeOffset: i * 0.73 + rng() * 0.4
      });
      deers.push({
        id: "deer_" + (i + 1),
        mesh,
        state: st0, // idle | walk | graze | alert | run | rejoinWalk
        timer: (st0 === "graze" ? 3.5 + rng() * 5.5 : 2.5 + rng() * 4.5),
        safeTimer: 0,
        alertThreatX: 0,
        alertThreatZ: 0,
        path: null,
        pathIdx: 0,
        speed: 1.85,
        seenFlee: false,
        seenGraze: st0 === "graze",
        seenAlert: false
      });
    }

    // 3. 4 Sincap (kapı dışındaki ağaçlık bölgede; tırmanma yok, ağaç arkasında 5-15sn gizlenip zeminde çıkar!)
    const trees = (typeof NATURE !== "undefined" && NATURE.getWoodedTreesNearGate) ? NATURE.getWoodedTreesNearGate() : [];
    const gi = TERRAIN.getGateInfo();
    for (let i = 0; i < 4; i++) {
      const tr = trees[i % Math.max(1, trees.length)];
      const sx = tr ? tr.x + 1.8 : gi.x + (i - 1.5) * 4 + 10;
      const sz = tr ? tr.z + 1.4 : gi.z + 16 + i * 2;
      const mesh = makeAnimalHolder("squirrel", "squirrel_" + (i + 1), sx, TERRAIN.heightAt(sx, sz), sz, "Forage");
      squirrels.push({
        id: "squirrel_" + (i + 1),
        mesh,
        state: i % 2 === 0 ? "forage" : "run", // forage | look | run | hiding
        timer: 3 + rng() * 6,
        targetX: sx,
        targetZ: sz,
        path: null,
        pathIdx: 0,
        hideTimer: 0,
        seenHide: false,
        seenReappear: false
      });
    }
  }

  function isBlockedByOtherAnimal(selfMesh, nx, nz, minSep = 1.05, allowRetreat = false) {
    const r2 = minSep * minSep;
    for (let i = 0; i < wolves.length; i++) {
      const m = wolves[i].mesh;
      if (m === selfMesh || (selfMesh && !m.visible)) continue;
      const dx = nx - m.position.x, dz = nz - m.position.z;
      if (dx * dx + dz * dz < r2) {
        const oldX = selfMesh ? selfMesh.position.x - m.position.x : 0;
        const oldZ = selfMesh ? selfMesh.position.z - m.position.z : 0;
        if (!allowRetreat || !selfMesh || oldX * oldX + oldZ * oldZ >= r2 || dx * dx + dz * dz <= oldX * oldX + oldZ * oldZ + 1e-6) return true;
      }
    }
    for (let i = 0; i < deers.length; i++) {
      const m = deers[i].mesh;
      if (m === selfMesh || (selfMesh && !m.visible)) continue;
      const dx = nx - m.position.x, dz = nz - m.position.z;
      if (dx * dx + dz * dz < r2) {
        const oldX = selfMesh ? selfMesh.position.x - m.position.x : 0;
        const oldZ = selfMesh ? selfMesh.position.z - m.position.z : 0;
        if (!allowRetreat || !selfMesh || oldX * oldX + oldZ * oldZ >= r2 || dx * dx + dz * dz <= oldX * oldX + oldZ * oldZ + 1e-6) return true;
      }
    }
    return false;
  }

  function legacySteer(ent, goalX, goalZ, spd, dt) {
    const m = ent.mesh;
    const dx = goalX - m.position.x, dz = goalZ - m.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.05) return 0;
    const baseYaw = Math.atan2(dx, dz);
    const step = Math.min(dist, spd * dt);
    const offsets = [0, 0.55, -0.55, 1.05, -1.05, 1.55, -1.55];
    for (let oi = 0; oi < offsets.length; oi++) {
      const ang = baseYaw + offsets[oi];
      const cx = m.position.x + Math.sin(ang) * step;
      const cz = m.position.z + Math.cos(ang) * step;
      if (typeof NAV !== "undefined" && !NAV.isWalkable(cx, cz, 0.52)) continue;
      if (isBlockedByOtherAnimal(m, cx, cz, 1.0)) continue;
      const moved = Math.hypot(cx - m.position.x, cz - m.position.z);
      m.position.set(cx, TERRAIN.heightAt(cx, cz), cz);
      // Yumuşak dönüş
      let yawDiff = ang - m.rotation.y;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      m.rotation.y += yawDiff * Math.min(1, dt * 8.5);
      return moved;
    }
    return 0;
  }

  function stepSteeredExterior(ent, goalX, goalZ, spd, dt) {
    const m = ent.mesh, x = m.position.x, z = m.position.z;
    const distance = Math.hypot(goalX - x, goalZ - z);
    if (distance < 0.12 || dt <= 0) return 0;
    // Yalnızca sıkışan birey kısa A* deturu isteyebilir: bütün sürüler için 0.32 sn'de en fazla 1.
    if ((ent.stuckFor || 0) > 0.55 && moveClock >= nextRouteAt && moveClock >= (ent.nextRoute || 0) && typeof NAV !== "undefined") {
      nextRouteAt = moveClock + 0.32;
      ent.nextRoute = moveClock + 2.2;
      const target = exteriorSafe(goalX, goalZ) ? { x: goalX, z: goalZ } : nearSafe(goalX, goalZ, Math.random, m);
      ent.detour = target ? NAV.findPath(x, z, target.x, target.z, { pad: 0.72, maxNodes: 450 }) : null;
      ent.detourIdx = 0; ent.detourUntil = moveClock + 3;
      ent.detourGoalX = goalX; ent.detourGoalZ = goalZ;
      ent.steerAt = 0;
    }
    if (ent.detour && (moveClock > ent.detourUntil || Math.hypot(goalX - ent.detourGoalX, goalZ - ent.detourGoalZ) > 5)) ent.detour = null;
    if (ent.detour) {
      while (ent.detourIdx < ent.detour.length && Math.hypot(ent.detour[ent.detourIdx].x - x, ent.detour[ent.detourIdx].z - z) < 0.65) ent.detourIdx++;
      const wp = ent.detour[ent.detourIdx];
      if (wp && exteriorSafe(wp.x, wp.z)) { goalX = wp.x; goalZ = wp.z; }
      else ent.detour = null;
    }
    const dx = goalX - x, dz = goalZ - z, dist = Math.hypot(dx, dz);
    if (dist < 0.05) return 0;
    const base = Math.atan2(dx, dz), step = Math.min(dist, spd * dt);
    const minSep = 1.38;
    const clearStep = (ang, length) => {
      const nx = x + Math.sin(ang) * length, nz = z + Math.cos(ang) * length;
      return exteriorSafe(nx, nz) && !isBlockedByOtherAnimal(m, nx, nz, minSep, true);
    };
    // Önceden seçilen kaçınma yönü kısa süre saklanır, her kare yeniden tarama yapılmaz.
    if (moveClock >= (ent.steerAt || 0) || ent.steerYaw === undefined) {
      const ahead = Math.min(dist, Math.max(0.85, spd * 0.48));
      let best = null;
      for (const off of STEER_OFFSETS) {
        const ang = base + off * (ent.turnSide || 1);
        if (!clearStep(ang, step) || !clearStep(ang, ahead * 0.5) || !clearStep(ang, ahead)) continue;
        best = ang; if (off !== 0) ent.turnSide = Math.sign(off) * (ent.turnSide || 1);
        break;
      }
      ent.steerYaw = best;
      ent.steerAt = moveClock + 0.24;
    }
    let ang = ent.steerYaw;
    if (ang == null || !clearStep(ang, step)) {
      // Güvenlik kontrolü: hiçbir adım engelin veya başka hayvanın içine ilerlemez.
      // Başka yön denemesi bir sonraki seyrek algılama turuna bırakılır.
      ent.stuckFor = (ent.stuckFor || 0) + dt;
      return 0;
    }
    const nx = x + Math.sin(ang) * step, nz = z + Math.cos(ang) * step;
    m.position.set(nx, TERRAIN.heightAt(nx, nz), nz);
    let diff = ang - m.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    m.rotation.y += diff * Math.min(1, dt * 7);
    ent.stuckFor = 0;
    return step;
  }

  function moveAlongPath(ent, dt, spd, clipName, blockedClip = "Idle") {
    const m = ent.mesh;
    if (!ent.path || !ent.path.length || ent.pathIdx >= ent.path.length) return { done: true, actualSpeed: 0 };
    const wp = ent.path[ent.pathIdx];
    const dx = wp.x - m.position.x, dz = wp.z - m.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.55) {
      ent.pathIdx++;
      return { done: ent.pathIdx >= ent.path.length, actualSpeed: spd };
    }
    const step = Math.min(d, spd * dt);
    let nx = m.position.x + (dx / d) * step;
    let nz = m.position.z + (dz / d) * step;
    if (typeof NAV !== "undefined") {
      if (!NAV.isWalkable(nx, nz, 0.48)) {
        const moved = legacySteer(ent, wp.x, wp.z, spd, dt);
        const actSpd = dt > 0 ? moved / dt : 0;
        if (typeof MODELS !== "undefined") {
          MODELS.setClip(m, actSpd > 0.25 ? clipName : blockedClip);
        }
        return { done: moved < 0.005, actualSpeed: actSpd };
      }
      const safe = NAV.pushOutOfObstacles(nx, nz, 0.45);
      nx = safe.x; nz = safe.z;
    }
    const moved = Math.hypot(nx - m.position.x, nz - m.position.z);
    m.position.set(nx, TERRAIN.heightAt(nx, nz), nz);
    m.rotation.y = Math.atan2(dx, dz);
    const actSpd = dt > 0 ? moved / dt : spd;
    if (typeof MODELS !== "undefined") {
      MODELS.setClip(m, actSpd > 0.25 ? clipName : blockedClip);
    }
    return { done: false, actualSpeed: actSpd };
  }

  function tick(dt, t, camPos) {
    if (!enabled || !group.visible) return;
    frameTick++;
    moveClock += dt;
    refreshBounds(); refreshLocalObstacles();
    updateHerd(wolfPack, wolves, dt, true);
    updateHerd(deerHerd, deers, dt, false);

    const wolfBaseChaseSpeed = 3.4 * ANIMAL_SCALES.wolf; // ~2.72 m/sn -> 1x Chase hızı referansı
    const WOLF_CONTACT_MAX = 1.92; // Gerçek kurt+geyik burun temas menzili (0.70 + 0.59 + uzanma payı)
    const WOLF_BODY_SEP = 1.38;    // Atılma sırasında geyiğin içine girmez!

    // 1. İki kurt: gevşek sürü hedefi, bağımsız uyku ve takip durumları.
    for (let i = 0; i < wolves.length; i++) {
      const w = wolves[i];
      w.chaseCooldown = Math.max(0, (w.chaseCooldown || 0) - dt);
      w.sleepCooldown = Math.max(0, (w.sleepCooldown || 0) - dt);
      w.snapCooldown = Math.max(0, (w.snapCooldown || 0) - dt);

      if (roadClearance && w.state !== "sleep" && w.state !== "liedown" && w.state !== "wakeup" &&
          TERRAIN.isNearRoad(w.mesh.position.x, w.mesh.position.z, 9.5)) {
        if (!w.roadGoal || moveClock >= (w.roadGoalAt || 0)) {
          w.roadGoal = NAV.pickRandomExteriorPoint(32, 48, true);
          w.roadGoalAt = moveClock + 3.5;
        }
        w.chaseTargetId = null;
        w.state = "run";
        w.timer = 3.5;
        const moved = stepSteeredExterior(w, w.roadGoal.x, w.roadGoal.z, 3.35, dt);
        if (typeof MODELS !== "undefined") MODELS.setClip(w.mesh, moved > 0.005 ? "Run" : "Idle", { fade: 0.15 });
        continue;
      }

      // Uyku akışı: LieDown -> Sleep -> WakeUp (modeli Y aşağı taşıyan ek kod YOK; kliplerin kendi içinde var!)
      if (w.state === "liedown") {
        w.timer -= dt;
        if (w.timer <= 0 && (typeof MODELS === "undefined" || !MODELS.isOneShotActive(w.mesh))) {
          w.state = "sleep";
          w.timer = 6.0 + Math.random() * 5.0;
          w.seenSleep = true;
          if (typeof MODELS !== "undefined") MODELS.setClip(w.mesh, "Sleep", { fade: 0.22 });
        }
        continue;
      }
      if (w.state === "sleep") {
        w.timer -= dt;
        if (typeof MODELS !== "undefined") MODELS.setClip(w.mesh, "Sleep");
        // Yalnızca çok yakından tehlike/uyaran gelirse veya uyku süresi biterse uyanır
        let nearStimulus = roadClearance && TERRAIN.isNearRoad(w.mesh.position.x, w.mesh.position.z, 7.0);
        if (!nearStimulus) {
          for (let di = 0; di < deers.length; di++) {
            const dm = deers[di].mesh;
            if (Math.hypot(dm.position.x - w.mesh.position.x, dm.position.z - w.mesh.position.z) < 4.5) {
              nearStimulus = true;
              break;
            }
          }
        }
        if (w.timer <= 0 || nearStimulus) {
          w.state = "wakeup";
          const wakeDur = typeof MODELS !== "undefined" ? MODELS.getClipDuration(w.mesh, "WakeUp") : 1.0;
          w.timer = wakeDur;
          w.sleepCooldown = 16 + Math.random() * 14;
          if (typeof MODELS !== "undefined") MODELS.setClip(w.mesh, "WakeUp", { oneShot: true, fade: 0.16 });
        }
        continue;
      }
      if (w.state === "wakeup") {
        w.timer -= dt;
        if (w.timer <= 0 && (typeof MODELS === "undefined" || !MODELS.isOneShotActive(w.mesh))) {
          w.state = "alert";
          w.timer = 1.2 + Math.random() * 1.2;
          if (typeof MODELS !== "undefined") MODELS.setClip(w.mesh, "Alert", { fade: 0.18 });
        }
        continue;
      }

      // Snap animasyonu bitene kadar yerinde görsel hamle (hasar/ölüm/içine girme YOK!)
      if (w.state === "snap") {
        w.timer -= dt;
        const target = deers.find((d) => d.id === w.chaseTargetId);
        if (target) {
          w.mesh.rotation.y = Math.atan2(target.mesh.position.x - w.mesh.position.x, target.mesh.position.z - w.mesh.position.z);
        }
        if (w.timer <= 0 && (typeof MODELS === "undefined" || !MODELS.isOneShotActive(w.mesh))) {
          if (target) {
            w.state = "chase";
          } else {
            w.chaseTargetId = null;
            w.chaseCooldown = 14 + Math.random() * 10;
            w.state = "cooldownTrot";
            w.timer = 1.25;
          }
        }
        continue;
      }

      // Bağımsız av takibi başlangıcı
      if (w.state !== "chase" && w.state !== "cooldownTrot" && !roadClearance && w.chaseCooldown <= 0 && deers.length) {
        let pick = null, bestD = 26;
        for (let di = 0; di < deers.length; di++) {
          const cand = deers[di];
          const cd = Math.hypot(cand.mesh.position.x - w.mesh.position.x, cand.mesh.position.z - w.mesh.position.z);
          if (cd < bestD) { bestD = cd; pick = cand; }
        }
        if (pick && Math.hypot(pick.mesh.position.x, pick.mesh.position.z) < 54) {
          w.chaseTargetId = pick.id;
          w.chaseTime = 0;
          w.chaseStuckTime = 0;
          w.state = "chase";
          w.detour = null; w.steerAt = 0; w.stuckFor = 0;
          w.seenChase = true;
        } else {
          w.chaseCooldown = 4.0;
        }
      }

      if (w.state === "chase") {
        w.chaseTime += dt;
        const target = w.chaseTargetId ? deers.find((d) => d.id === w.chaseTargetId) : null;
        if (!target || roadClearance || w.chaseTime > 9.0 || Math.hypot(w.mesh.position.x, w.mesh.position.z) > 55) {
          w.chaseTargetId = null;
          w.chaseCooldown = 14 + Math.random() * 12;
          w.state = "cooldownTrot";
          w.timer = 1.3;
          continue;
        }
        const tx = target.mesh.position.x, tz = target.mesh.position.z;
        const dx = tx - w.mesh.position.x, dz = tz - w.mesh.position.z;
        const dist = Math.hypot(dx, dz) || 0.001;
        const dirYaw = Math.atan2(dx, dz);
        const dotForward = Math.sin(w.mesh.rotation.y) * (dx / dist) + Math.cos(w.mesh.rotation.y) * (dz / dist);

        // Yakın temas + kurt hedefe dönükse görsel Snap (en az 2 saniye bekleme!)
        if (dist <= WOLF_CONTACT_MAX && dotForward > 0.65 && w.snapCooldown <= 0) {
          w.mesh.rotation.y = dirYaw;
          w.state = "snap";
          w.snapCooldown = 2.25;
          w.seenSnap = true;
          const snapDur = typeof MODELS !== "undefined" ? MODELS.getClipDuration(w.mesh, "Snap") : 0.7;
          w.timer = snapDur * 0.9;
          if (typeof MODELS !== "undefined") MODELS.setClip(w.mesh, "Snap", { oneShot: true, fade: 0.1 });
          continue;
        }

        if (dist > WOLF_BODY_SEP) {
          const chaseSpd = 5.95;
          const desiredStep = Math.max(0, dist - (WOLF_BODY_SEP + 0.06));
          const goalX = w.mesh.position.x + (dx / dist) * desiredStep;
          const goalZ = w.mesh.position.z + (dz / dist) * desiredStep;
          const moved = stepSteeredExterior(w, goalX, goalZ, chaseSpd, dt);
          const actualSpeed = dt > 0 ? moved / dt : 0;
          // Yakındaki hedefe bakış yalnızca Snap başlangıcında zorlanır; hareket dönüşü yumuşak kalır.
          // Adım sonunda burun temas mesafesine ulaştıysa hemen görsel Snap tetikle!
          const newDist = Math.hypot(tx - w.mesh.position.x, tz - w.mesh.position.z);
          if (newDist <= WOLF_CONTACT_MAX && w.snapCooldown <= 0) {
            w.mesh.rotation.y = Math.atan2(tx - w.mesh.position.x, tz - w.mesh.position.z);
            w.state = "snap";
            w.snapCooldown = 2.25;
            w.seenSnap = true;
            const snapDur = typeof MODELS !== "undefined" ? MODELS.getClipDuration(w.mesh, "Snap") : 0.7;
            w.timer = snapDur * 0.9;
            if (typeof MODELS !== "undefined") MODELS.setClip(w.mesh, "Snap", { oneShot: true, fade: 0.1 });
            continue;
          }
          if (moved < 0.015) {
            w.chaseStuckTime += dt;
            if (typeof MODELS !== "undefined") MODELS.setClip(w.mesh, "Alert", { fade: 0.14 });
            if (w.chaseStuckTime > 1.15) {
              w.chaseTargetId = null;
              w.chaseCooldown = 14 + Math.random() * 10;
              w.state = "cooldownTrot";
              w.timer = 1.25;
            }
          } else {
            w.chaseStuckTime = 0;
            const rate = Math.max(0.65, Math.min(1.5, actualSpeed / Math.max(0.5, wolfBaseChaseSpeed)));
            if (typeof MODELS !== "undefined") MODELS.setClip(w.mesh, "Chase", { timeScale: rate, fade: 0.14 });
          }
        } else {
          w.mesh.rotation.y = dirYaw;
          if (typeof MODELS !== "undefined") MODELS.setClip(w.mesh, "Alert", { fade: 0.12 });
        }
        continue;
      }

      if (w.state === "cooldownTrot") {
        w.timer -= dt;
        const mv = moveWithHerd(w, wolfPack, wolfSlots, i, dt, 2.75, "Trot");
        if (w.timer <= 0 || mv.done) {
          w.state = "walk";
          w.timer = 4.5 + Math.random() * 4.0;
        }
        continue;
      }

      w.timer -= dt;
      if (!roadClearance && Math.hypot(w.mesh.position.x - wolfPack.cx, w.mesh.position.z - wolfPack.cz) > 5.0 &&
          ["idle", "sniff", "alert"].includes(w.state)) { w.state = "walk"; w.timer = 5.5; }
      if (w.state === "walk" || w.state === "trot" || w.state === "run") {
        const moveSpd = w.state === "run" ? 3.35 : w.state === "trot" ? 2.7 : 2.05;
        const moveClip = w.state === "run" ? "Run" : w.state === "trot" ? "Trot" : "Walk";
        const mv = moveWithHerd(w, wolfPack, wolfSlots, i, dt, moveSpd, moveClip);
        if (mv.done || w.timer <= 0) {
          w.path = null;
          if (!roadClearance && w.sleepCooldown <= 0 && (w.sleepCooldown < -8 || Math.random() < 0.65)) {
            w.state = "liedown";
            w.chaseTargetId = null;
            w.timer = typeof MODELS !== "undefined" ? MODELS.getClipDuration(w.mesh, "LieDown") : 0.9;
            if (typeof MODELS !== "undefined") MODELS.setClip(w.mesh, "LieDown", { oneShot: true, fade: 0.16 });
          } else {
            const roll = Math.random();
            if (roll < 0.28) {
              w.state = "sniff"; w.timer = 2.0 + Math.random() * 2.0;
              if (typeof MODELS !== "undefined") MODELS.setClip(w.mesh, "Sniff", { fade: 0.18 });
            } else if (roll < 0.44) {
              w.state = "howl"; w.timer = typeof MODELS !== "undefined" ? MODELS.getClipDuration(w.mesh, "Howl") : 2.1;
              if (typeof MODELS !== "undefined") MODELS.setClip(w.mesh, "Howl", { oneShot: true, fade: 0.16 });
            } else if (roll < 0.72) {
              w.state = "alert"; w.timer = 2.0 + Math.random() * 1.8;
              if (typeof MODELS !== "undefined") MODELS.setClip(w.mesh, "Alert", { fade: 0.16 });
            } else {
              w.state = "idle"; w.timer = 2.2 + Math.random() * 2.2;
              if (typeof MODELS !== "undefined") MODELS.setClip(w.mesh, "Idle", { fade: 0.18 });
            }
          }
        }
      } else if (w.timer <= 0) {
        if (!roadClearance && w.sleepCooldown <= 0 && (w.sleepCooldown < -8 || Math.random() < 0.65)) {
          w.state = "liedown";
          w.chaseTargetId = null;
          w.path = null;
          w.timer = typeof MODELS !== "undefined" ? MODELS.getClipDuration(w.mesh, "LieDown") : 0.9;
          if (typeof MODELS !== "undefined") MODELS.setClip(w.mesh, "LieDown", { oneShot: true, fade: 0.16 });
          continue;
        }
        const rollMove = Math.random();
        w.state = rollMove < 0.62 ? "walk" : (rollMove < 0.86 ? "trot" : "run");
        w.timer = 4.5 + Math.random() * 5.0;
        w.goalCheckAt = 0;
      }
    }

    // 2. Benekli Geyik Sürüsü (4 adet: Idle, Walk, Run, Graze, Alert — yerel tehdit algısı, tüm sürü sürekli kaçmaz!)
    for (let i = 0; i < deers.length; i++) {
      const d = deers[i];
      // Bu geyik için en yakın tehdit oluşturan uyanık kurdu bul
      let threatWolf = null, threatDist = 1e9, threatScore = 1e9;
      for (let wi = 0; wi < wolves.length; wi++) {
        const w = wolves[wi];
        const distW = Math.hypot(w.mesh.position.x - d.mesh.position.x, w.mesh.position.z - d.mesh.position.z);
        const wolfAsleep = w.state === "sleep" || w.state === "liedown" || w.state === "wakeup";
        if (wolfAsleep && distW > 3.5) continue; // Uyuyan/uzaktaki kurt otlayanları panikletmez!
        const activelyThreatening = w.state === "chase" && w.chaseTargetId === d.id;
        const effDist = activelyThreatening ? distW * 0.72 : distW;
        if (effDist < threatScore) {
          threatScore = effDist;
          threatDist = distW;
          threatWolf = w;
        }
      }

      const immediateDanger = threatWolf && (threatDist < 6.5 || (threatWolf.state === "chase" && threatWolf.chaseTargetId === d.id && threatDist < 9.5));
      const moderateThreat = threatWolf && !immediateDanger && (threatDist < 12.0 && (threatWolf.state === "chase" || threatWolf.state === "run" || threatDist < 9.5));

      if (immediateDanger && d.state !== "run") {
        // Çok yakın tehlike: ara animasyonu beklemeden hemen Run ile kaç!
        d.state = "run";
        d.seenFlee = true;
        d.safeTimer = 0;
        d.timer = 1.6;
        d.path = null; d.detour = null; d.steerAt = 0; d.stuckFor = 0;
      } else if (moderateThreat && (d.state === "graze" || d.state === "idle" || d.state === "walk" || d.state === "rejoinWalk")) {
        // Otlamayı kes -> Alert ile başını kaldırıp kaçışa hazırlan
        d.state = "alert";
        d.seenAlert = true;
        d.timer = 0.52;
        d.alertThreatX = threatWolf.mesh.position.x;
        d.alertThreatZ = threatWolf.mesh.position.z;
        d.path = null;
        if (typeof MODELS !== "undefined") MODELS.setClip(d.mesh, "Alert", { fade: 0.12 });
      }

      if (d.state === "alert") {
        d.timer -= dt;
        const tx = threatWolf ? threatWolf.mesh.position.x : d.alertThreatX;
        const tz = threatWolf ? threatWolf.mesh.position.z : d.alertThreatZ;
        if (tx != null && tz != null) {
          d.mesh.rotation.y = Math.atan2(tx - d.mesh.position.x, tz - d.mesh.position.z);
        }
        if (typeof MODELS !== "undefined") MODELS.setClip(d.mesh, "Alert");
        if (d.timer <= 0) {
          if (threatWolf && threatDist < 14.0) {
            d.state = "run";
            d.seenFlee = true;
            d.safeTimer = 0;
            d.timer = 1.6;
          } else {
            d.state = "idle";
            d.timer = 1.8 + Math.random() * 1.5;
            if (typeof MODELS !== "undefined") MODELS.setClip(d.mesh, "Idle", { fade: 0.18 });
          }
        }
        continue;
      }

      if (d.state === "run") {
        const threat = threatWolf || wolves[0];
        const tx = threat ? threat.mesh.position.x : 0;
        const tz = threat ? threat.mesh.position.z : 0;
        const awayX = d.mesh.position.x - tx, awayZ = d.mesh.position.z - tz;
        const len = Math.hypot(awayX, awayZ) || 1;
        let gx = Math.max(-52, Math.min(52, d.mesh.position.x + (awayX / len) * 14));
        let gz = Math.max(-52, Math.min(52, d.mesh.position.z + (awayZ / len) * 14));
        if (Math.hypot(gx, gz) > 51) {
          const s = 48 / Math.hypot(gx, gz);
          gx *= s; gz *= s;
        }
        const moved = stepSteeredExterior(d, gx, gz, 4.45, dt);
        const actSpd = dt > 0 ? moved / dt : 0;
        if (typeof MODELS !== "undefined") {
          MODELS.setClip(d.mesh, actSpd > 0.35 ? "Run" : "Alert", { fade: 0.12 });
        }
        if (!threatWolf || threatDist >= 16.5) {
          d.safeTimer = (d.safeTimer || 0) + dt;
          if (d.safeTimer >= 2.1) {
            // Tehlike geçti -> Run'dan Walk'a geçip sürüye katıl!
            d.state = "rejoinWalk";
            d.timer = 4.5 + Math.random() * 3.0;
            d.goalCheckAt = 0; d.detour = null;
          }
        } else {
          d.safeTimer = 0; // Tehlike yakındayken asla otlamaya/sakinleşmeye dönme!
        }
        continue;
      }

      d.timer -= dt;
      if ((!threatWolf || threatDist >= 13.5) && Math.hypot(d.mesh.position.x - deerHerd.cx, d.mesh.position.z - deerHerd.cz) > 6.5 &&
          (d.state === "graze" || d.state === "idle")) { d.state = "rejoinWalk"; d.timer = 6; d.goalCheckAt = 0; }
      if (d.state === "walk" || d.state === "rejoinWalk") {
        const mv = moveWithHerd(d, deerHerd, deerSlots, i, dt, 1.95, "Walk");
        if (mv.done || d.timer <= 0) {
          // Tehlike hâlâ çok yakınsa otlamaya geçme
          if (threatWolf && threatDist < 13.5) {
            d.state = "idle"; d.timer = 1.4;
            if (typeof MODELS !== "undefined") MODELS.setClip(d.mesh, "Idle", { fade: 0.18 });
          } else if (Math.random() < 0.65) {
            d.state = "graze"; d.timer = 3.5 + Math.random() * 5.5; d.seenGraze = true;
            if (typeof MODELS !== "undefined") MODELS.setClip(d.mesh, "Graze", { fade: 0.22 });
          } else {
            d.state = "idle"; d.timer = 2.0 + Math.random() * 2.5;
            if (typeof MODELS !== "undefined") MODELS.setClip(d.mesh, "Idle", { fade: 0.18 });
          }
        }
      } else if (d.state === "graze") {
        if (typeof MODELS !== "undefined") MODELS.setClip(d.mesh, "Graze");
        if (d.timer <= 0) {
          if (Math.random() < 0.45) {
            d.state = "idle"; d.timer = 2.0 + Math.random() * 2.5;
            if (typeof MODELS !== "undefined") MODELS.setClip(d.mesh, "Idle", { fade: 0.18 });
          } else {
            d.state = "walk"; d.timer = 5.0 + Math.random() * 4.5;
            d.goalCheckAt = 0;
          }
        }
      } else {
        if (typeof MODELS !== "undefined") MODELS.setClip(d.mesh, "Idle");
        if (d.timer <= 0) {
          if (!threatWolf || threatDist >= 14.0) {
            if (Math.random() < 0.48) {
              d.state = "graze"; d.timer = 3.5 + Math.random() * 5.0; d.seenGraze = true;
              if (typeof MODELS !== "undefined") MODELS.setClip(d.mesh, "Graze", { fade: 0.22 });
              continue;
            }
          }
          d.state = "walk"; d.timer = 5.5 + Math.random() * 4.5;
          d.goalCheckAt = 0;
        }
      }
    }

    // 3. Sincaplar (4 adet — YALNIZCA zeminde koşar/gezer, tırmanma yok, ağaç arkasında 5-15sn gizlenip yeniden görünür!)
    const trees = (typeof NATURE !== "undefined" && NATURE.getWoodedTreesNearGate) ? NATURE.getWoodedTreesNearGate() : [];
    for (let i = 0; i < squirrels.length; i++) {
      const sq = squirrels[i];
      if (sq.state === "hiding") {
        sq.hideTimer -= dt;
        if (sq.hideTimer <= 0 && !roadClearance) {
          // Aynı sincap kimliğiyle uygun başka ağaç dibinde zeminde yeniden çık!
          const tr = trees.length ? trees[Math.floor(Math.random() * trees.length)] : null;
          const nx = tr ? tr.x + (Math.random() > 0.5 ? 1.5 : -1.5) : sq.mesh.position.x;
          const nz = tr ? tr.z + (Math.random() > 0.5 ? 1.5 : -1.5) : sq.mesh.position.z;
          sq.mesh.position.set(nx, TERRAIN.heightAt(nx, nz), nz); // Kesinlikle zemin seviyesi (dikey tırmanma YOK!)
          sq.mesh.visible = true;
          sq.state = "look";
          sq.timer = 1.8;
          sq.seenReappear = true;
          if (typeof MODELS !== "undefined") MODELS.setClip(sq.mesh, "LookAround");
        }
        continue;
      }
      sq.timer -= dt;
      if (sq.state === "run" || sq.state === "toHide") {
        const mv = moveAlongPath(sq, dt, 3.6, "Run", "LookAround");
        if (mv.done || sq.timer <= 0) {
          if (sq.state === "toHide") {
            // Ağaç kümesinin arkasına/dibine ulaştı -> görüş dışında 5-15 sn gizlen!
            sq.mesh.visible = false;
            sq.state = "hiding";
            sq.hideTimer = 5 + Math.random() * 10;
            sq.seenHide = true;
          } else {
            sq.state = Math.random() < 0.5 ? "forage" : "look";
            sq.timer = 2.5 + Math.random() * 3;
            if (typeof MODELS !== "undefined") MODELS.setClip(sq.mesh, sq.state === "forage" ? "Forage" : "LookAround");
          }
        }
      } else if (sq.timer <= 0) {
        const tr = trees.length ? trees[Math.floor(Math.random() * trees.length)] : null;
        const gx = tr ? tr.x + (Math.random() - 0.5) * 2.2 : sq.mesh.position.x + (Math.random() - 0.5) * 6;
        const gz = tr ? tr.z + (Math.random() - 0.5) * 2.2 : sq.mesh.position.z + (Math.random() - 0.5) * 6;
        sq.path = typeof NAV !== "undefined" ? (NAV.findPath(sq.mesh.position.x, sq.mesh.position.z, gx, gz) || [{ x: gx, z: gz }]) : [{ x: gx, z: gz }];
        sq.pathIdx = 0;
        sq.state = (Math.random() < 0.28 || roadClearance) ? "toHide" : "run";
        sq.timer = 5.5;
      }
    }
  }

  function setEnabled(flag) {
    enabled = !!flag;
    if (typeof CFG !== "undefined") CFG.savePrefs({ wildlifeEnabled: enabled });
    group.visible = enabled;
    if (!enabled) clear();
    else if (typeof getActiveCity === "function") rebuild(getActiveCity(), typeof scene !== "undefined" ? scene : null);
  }

  window.WILDLIFE = {
    rebuild,
    clear,
    tick,
    setEnabled,
    isEnabled: () => enabled,
    setRoadClearanceActive: (v) => { roadClearance = !!v; },
    getCounts: () => ({
      wolves: wolves.length,
      deers: deers.length,
      squirrels: squirrels.length
    }),
    getStateSummary: () => ({
      enabled,
      wolves: wolves.map((w) => ({
        id: w.id,
        furVariant: w.furVariant,
        visible: !!w.mesh.visible,
        clip: w.mesh.userData?.glbActor?.currentClip || null,
        state: w.state,
        chaseTargetId: w.chaseTargetId || null,
        x: +w.mesh.position.x.toFixed(2),
        z: +w.mesh.position.z.toFixed(2),
        seenSleep: w.seenSleep,
        seenChase: w.seenChase,
        seenSnap: w.seenSnap
      })),
      deers: deers.map((d) => ({
        id: d.id,
        visible: !!d.mesh.visible,
        clip: d.mesh.userData?.glbActor?.currentClip || null,
        state: d.state,
        x: +d.mesh.position.x.toFixed(2),
        z: +d.mesh.position.z.toFixed(2),
        seenFlee: d.seenFlee,
        seenGraze: d.seenGraze,
        seenAlert: d.seenAlert
      })),
      squirrels: squirrels.map((s) => ({
        id: s.id,
        state: s.state,
        x: +s.mesh.position.x.toFixed(2),
        z: +s.mesh.position.z.toFixed(2),
        y: +s.mesh.position.y.toFixed(2),
        groundY: +TERRAIN.heightAt(s.mesh.position.x, s.mesh.position.z).toFixed(2),
        seenHide: s.seenHide,
        seenReappear: s.seenReappear
      }))
    })
  };
})();
