// Birleşik Çarpışmasız Dolaşım ve Engel A* Yol Bulma Sistemi (Bölüm 5.3, 18.6)
// Kale içi, avlu, kışla koridoru, kapı geçidi, burç merdiveni, taş yol ve kale dışı arazi için tek engel haritası!
(function () {
  const HALF = 58; // [-58, +58] -> 116x116 ızgara (1 birim çözünürlük)
  const SIZE = HALF * 2;
  const grid = new Uint8Array(SIZE * SIZE); // 0=açık, 1=engel, 2=kapı-geçidi
  let version = 1;
  let solidRects = [];   // { x0, z0, x1, z1, kind }
  let solidCircles = []; // { x, z, r, kind }
  const gatePassages = new Map(); // wallId -> { rectIdx, gx0, gz0, gx1, gz1 }
  let yardBayRects = [];
  const bayMask = new Uint8Array(SIZE * SIZE);
  let interiorBounds = { minX: -12.2, maxX: 20.2, minZ: -12.2, maxZ: 12.2 };

  const toIdx = (gx, gz) => gz * SIZE + gx;
  const worldToGrid = (x, z) => [
    Math.max(0, Math.min(SIZE - 1, Math.floor(x + HALF))),
    Math.max(0, Math.min(SIZE - 1, Math.floor(z + HALF)))
  ];
  const gridToWorld = (gx, gz) => [gx - HALF + 0.5, gz - HALF + 0.5];

  function markRect(x0, z0, x1, z1, pad = 0.45, val = 1, paintGrid = true) {
    const idx = solidRects.length;
    solidRects.push({ x0, z0, x1, z1, val, open: !paintGrid });
    const gx0 = Math.max(0, Math.floor(x0 - pad + HALF));
    const gz0 = Math.max(0, Math.floor(z0 - pad + HALF));
    const gx1 = Math.min(SIZE - 1, Math.floor(x1 + pad + HALF));
    const gz1 = Math.min(SIZE - 1, Math.floor(z1 + pad + HALF));
    if (paintGrid) {
      for (let gz = gz0; gz <= gz1; gz++) {
        for (let gx = gx0; gx <= gx1; gx++) {
          grid[toIdx(gx, gz)] = val;
        }
      }
    }
    return { rectIdx: idx, gx0, gz0, gx1, gz1 };
  }

  function markCircle(cx, cz, r, pad = 0.35, val = 1) {
    solidCircles.push({ x: cx, z: cz, r, val });
    const R = r + pad;
    const gx0 = Math.max(0, Math.floor(cx - R + HALF));
    const gz0 = Math.max(0, Math.floor(cz - R + HALF));
    const gx1 = Math.min(SIZE - 1, Math.floor(cx + R + HALF));
    const gz1 = Math.min(SIZE - 1, Math.floor(cz + R + HALF));
    for (let gz = gz0; gz <= gz1; gz++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const wx = gx - HALF + 0.5, wz = gz - HALF + 0.5;
        if ((wx - cx) * (wx - cx) + (wz - cz) * (wz - cz) <= R * R) {
          grid[toIdx(gx, gz)] = val;
        }
      }
    }
  }

  function rebuild(city, isGateOpenFn) {
    grid.fill(0);
    bayMask.fill(0);
    solidRects = [];
    solidCircles = [];
    gatePassages.clear();
    yardBayRects = [];

    // 1. Ana Başkent Binası gövdesi (seviyeye göre gerçek taban izi)
    const lv = (city && city.lvl) || 1;
    const keepHalf = lv >= 6 ? 4.8 : lv >= 4 ? 3.8 : 2.9;
    markRect(-keepHalf, -keepHalf, keepHalf, keepHalf, 0.55, 1);

    // 2. Kale içi tüm binalar (Kışla, ev, demirci vb.)
    for (const b of (city && city.b) || []) {
      const hw = b.t === "kisla" ? 2.55 : b.t === "ciftlik" ? 2.3 : 1.55;
      const hd = b.t === "kisla" ? 2.0 : b.t === "ciftlik" ? 2.3 : 1.45;
      markRect(b.x - hw, b.z - hd, b.x + hw, b.z + hd, 0.5, 1);
    }

    // 3. Surlar, 4 köşe burcu ve kapalı kapılar (açık kapı geçidi serbest!)
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    const step = typeof CASTLE !== "undefined" ? CASTLE.WALL_STEP : 2;
    for (const w of (city && city.walls) || []) {
      if (w._breached || w.breached) continue;
      const wx = w.gx * step, wz = w.gz * step;
      if (wx < minX) minX = wx;
      if (wx > maxX) maxX = wx;
      if (wz < minZ) minZ = wz;
      if (wz > maxZ) maxZ = wz;

      if (w.kind === "tower") {
        markCircle(wx, wz, 1.95, 0.45, 1);
      } else if (w.kind === "gate") {
        const horiz = ((w.rot || 0) % 2 === 0);
        // Kapının yan kule ayakları daima katı engeldir
        if (horiz) {
          markRect(wx - 3.1, wz - 1.15, wx - 1.75, wz + 1.15, 0.25, 1);
          markRect(wx + 1.75, wz - 1.15, wx + 3.1, wz + 1.15, 0.25, 1);
        } else {
          markRect(wx - 1.15, wz - 3.1, wx + 1.15, wz - 1.75, 0.25, 1);
          markRect(wx - 1.15, wz + 1.75, wx + 1.15, wz + 3.1, 0.25, 1);
        }
        // Kapı kanatları kapalıysa ortası da katı engeldir (açık/kapalı tek adımda güncellenir!)
        const open = typeof isGateOpenFn === "function" ? !!isGateOpenFn(w) : false;
        const gateMeta = horiz
          ? markRect(wx - 1.75, wz - 0.85, wx + 1.75, wz + 0.85, 0.2, 2, !open)
          : markRect(wx - 0.85, wz - 1.75, wx + 0.85, wz + 1.75, 0.2, 2, !open);
        if (w.id) gatePassages.set(w.id, gateMeta);
      } else {
        markRect(wx - 1.05, wz - 1.05, wx + 1.05, wz + 1.05, 0.35, 1);
      }
    }

    if (minX < maxX && minZ < maxZ) {
      interiorBounds = {
        minX: minX + 2.2,
        maxX: maxX - 2.2,
        minZ: minZ + 2.2,
        maxZ: maxZ - 2.2
      };
    } else {
      interiorBounds = { minX: -12, maxX: 12, minZ: -12, maxZ: 12 };
    }

    // 4. Dış ağaç gövdeleri ve büyük kayalar
    if (typeof NATURE !== "undefined" && typeof NATURE.getObstacles === "function") {
      const obs = NATURE.getObstacles();
      for (let i = 0; i < obs.length; i++) {
        const o = obs[i];
        if (Math.abs(o.x) < HALF - 1 && Math.abs(o.z) < HALF - 1) {
          markCircle(o.x, o.z, o.r, 0.25, 1);
        }
      }
    }

    // 4.5 Yalnızca serbest dolaşan askerler için Ordu Avlusu bekleme alanları yasak bölge olarak kaydedilir
    // (siviller, beklemeye yürüyen askerler ve sefer dönüşü birlikler için fiziksel/görünmez duvar OLUŞTURMAZ!)
    if (typeof TERRAIN !== "undefined" && TERRAIN.computeArmyYardLayout && city) {
      const yl = TERRAIN.computeArmyYardLayout(city);
      if (yl && yl.bays) {
        const bayPad = 0.42;
        for (const t of Object.keys(yl.bays)) {
          const bay = yl.bays[t];
          if (!bay) continue;
          const x0 = bay.cx - (bay.w || 3.2) * 0.5 - 0.52;
          const x1 = bay.cx + (bay.w || 3.2) * 0.5 + 0.36;
          const z0 = bay.cz - (bay.d || 3.2) * 0.5 - 0.36;
          const z1 = bay.cz + (bay.d || 3.2) * 0.5 + 0.36;
          yardBayRects.push({ x0, z0, x1, z1 });
          const [gx0, gz0] = worldToGrid(x0 - bayPad, z0 - bayPad);
          const [gx1, gz1] = worldToGrid(x1 + bayPad, z1 + bayPad);
          for (let gz = Math.max(0, gz0); gz <= Math.min(SIZE - 1, gz1); gz++) {
            for (let gx = Math.max(0, gx0); gx <= Math.min(SIZE - 1, gx1); gx++) {
              bayMask[toIdx(gx, gz)] = 1;
            }
          }
        }
      }
    }

    version++;
    return version;
  }

  function setGateOpen(wallId, open) {
    const rec = gatePassages.get(wallId);
    if (!rec) return false;
    const r = solidRects[rec.rectIdx];
    if (!r) return false;
    const nextOpen = !!open;
    if (r.open === nextOpen) return true;
    r.open = nextOpen;
    const val = nextOpen ? 0 : 2;
    for (let gz = rec.gz0; gz <= rec.gz1; gz++) {
      for (let gx = rec.gx0; gx <= rec.gx1; gx++) {
        grid[toIdx(gx, gz)] = val;
      }
    }
    return true;
  }

  function isCellWalkable(gx, gz, avoidWaitingBays = false) {
    if (gx < 0 || gz < 0 || gx >= SIZE || gz >= SIZE) return false;
    if (grid[toIdx(gx, gz)] !== 0) return false;
    if (avoidWaitingBays && bayMask[toIdx(gx, gz)] !== 0) return false;
    return true;
  }

  function isPointInWaitingBay(x, z, pad = 0.28) {
    for (let i = 0; i < yardBayRects.length; i++) {
      const r = yardBayRects[i];
      if (x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad) return true;
    }
    return false;
  }

  function pushOutOfWaitingBays(x, z, pad = 0.35) {
    let rx = x, rz = z;
    for (let i = 0; i < yardBayRects.length; i++) {
      const r = yardBayRects[i];
      if (rx > r.x0 - pad && rx < r.x1 + pad && rz > r.z0 - pad && rz < r.z1 + pad) {
        const dL = Math.abs(rx - (r.x0 - pad));
        const dR = Math.abs((r.x1 + pad) - rx);
        const dT = Math.abs(rz - (r.z0 - pad));
        const dB = Math.abs((r.z1 + pad) - rz);
        const m = Math.min(dL, dR, dT, dB);
        if (m === dL) rx = r.x0 - pad - 0.06;
        else if (m === dR) rx = r.x1 + pad + 0.06;
        else if (m === dT) rz = r.z0 - pad - 0.06;
        else rz = r.z1 + pad + 0.06;
      }
    }
    return { x: rx, z: rz };
  }

  function isWalkable(x, z, pad = 0.28, opts = null) {
    if (Math.abs(x) >= HALF - 1 || Math.abs(z) >= HALF - 1) return false;
    const [gx, gz] = worldToGrid(x, z);
    if (grid[toIdx(gx, gz)] !== 0) return false;
    if (opts && opts.avoidWaitingBays && isPointInWaitingBay(x, z, pad)) return false;
    for (let i = 0; i < solidRects.length; i++) {
      const r = solidRects[i];
      if (r.open) continue;
      if (x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad) return false;
    }
    for (let i = 0; i < solidCircles.length; i++) {
      const c = solidCircles[i];
      const rr = c.r + pad;
      const dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz < rr * rr) return false;
    }
    return true;
  }

  // En yakın yürünebilir hücreyi bul (başlangıç/hedef hafif engel kenarındaysa)
  function nearestWalkableCell(gx0, gz0, maxRad = 5, avoidWaitingBays = false) {
    if (isCellWalkable(gx0, gz0, avoidWaitingBays)) return [gx0, gz0];
    for (let r = 1; r <= maxRad; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const nx = gx0 + dx, nz = gz0 + dz;
          if (isCellWalkable(nx, nz, avoidWaitingBays)) return [nx, nz];
        }
      }
    }
    return null;
  }

  // İki nokta arasında düz çizgi engelsiz mi? (String-pulling yumuşatma için!)
  function hasLineOfSight(x0, z0, x1, z1, pad = 0.25, opts = null) {
    const dist = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(2, Math.ceil(dist * 2.2));
    for (let i = 1; i < steps; i++) {
      const f = i / steps;
      if (!isWalkable(x0 + (x1 - x0) * f, z0 + (z1 - z0) * f, pad, opts)) return false;
    }
    return true;
  }

  // Hızlı A* yol bulucu (düşük GC, maksimum 1800 düğüm, kale içi/dışı tüm varlıklar için ortak!)
  const DIRS = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]
  ];
  const gScore = new Float32Array(SIZE * SIZE);
  const cameFrom = new Int32Array(SIZE * SIZE);
  const closed = new Uint32Array(SIZE * SIZE);
  let searchStamp = 1;

  function findPath(x0, z0, x1, z1, opts = {}) {
    // Hızlı yol: düz çizgi tamamen açıksa A* gerekmez!
    const pad = opts.pad != null ? opts.pad : 0.3;
    const avoidBays = !!opts.avoidWaitingBays;
    if (hasLineOfSight(x0, z0, x1, z1, pad, opts) && isWalkable(x1, z1, pad, opts)) {
      return [{ x: x1, z: z1 }];
    }

    const sCell = nearestWalkableCell(...worldToGrid(x0, z0), 4, avoidBays);
    const eCell = nearestWalkableCell(...worldToGrid(x1, z1), 5, avoidBays);
    if (!sCell || !eCell) return null;

    const sx = sCell[0], sz = sCell[1], ex = eCell[0], ez = eCell[1];
    const startIdx = toIdx(sx, sz), endIdx = toIdx(ex, ez);
    if (startIdx === endIdx) return [{ x: x1, z: z1 }];

    // Kale içi sınır kısıtı (barış devriyesi kale dışına çıkmasın!)
    const stayInside = !!opts.stayInside;
    const minGX = stayInside ? Math.floor(interiorBounds.minX + HALF) : 1;
    const maxGX = stayInside ? Math.ceil(interiorBounds.maxX + HALF) : SIZE - 2;
    const minGZ = stayInside ? Math.floor(interiorBounds.minZ + HALF) : 1;
    const maxGZ = stayInside ? Math.ceil(interiorBounds.maxZ + HALF) : SIZE - 2;

    searchStamp++;
    if (searchStamp > 0x7ffffff0) { closed.fill(0); searchStamp = 1; }
    const stamp = searchStamp;

    // Min-heap [idx, fScore]
    const heapIdx = [startIdx];
    const heapF = [Math.hypot(ex - sx, ez - sz)];
    gScore[startIdx] = 0;
    cameFrom[startIdx] = -1;
    closed[startIdx] = stamp; // visited marker (open)

    const push = (idx, f) => {
      heapIdx.push(idx);
      heapF.push(f);
      let i = heapIdx.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapF[p] <= heapF[i]) break;
        const ti = heapIdx[p]; heapIdx[p] = heapIdx[i]; heapIdx[i] = ti;
        const tf = heapF[p]; heapF[p] = heapF[i]; heapF[i] = tf;
        i = p;
      }
    };
    const pop = () => {
      const top = heapIdx[0];
      const lastI = heapIdx.pop();
      const lastF = heapF.pop();
      if (heapIdx.length) {
        heapIdx[0] = lastI;
        heapF[0] = lastF;
        let i = 0, n = heapIdx.length;
        while (true) {
          let l = i * 2 + 1, r = l + 1, sm = i;
          if (l < n && heapF[l] < heapF[sm]) sm = l;
          if (r < n && heapF[r] < heapF[sm]) sm = r;
          if (sm === i) break;
          const ti = heapIdx[i]; heapIdx[i] = heapIdx[sm]; heapIdx[sm] = ti;
          const tf = heapF[i]; heapF[i] = heapF[sm]; heapF[sm] = tf;
          i = sm;
        }
      }
      return top;
    };

    const maxNodes = opts.maxNodes || 2400;
    let expanded = 0;
    let found = false;

    while (heapIdx.length && expanded < maxNodes) {
      const cur = pop();
      if (cur === endIdx) { found = true; break; }
      expanded++;
      const cx = cur % SIZE, cz = (cur - cx) / SIZE;
      const cg = gScore[cur];

      for (let d = 0; d < 8; d++) {
        const nx = cx + DIRS[d][0], nz = cz + DIRS[d][1];
        if (nx < minGX || nx > maxGX || nz < minGZ || nz > maxGZ) continue;
        const nIdx = toIdx(nx, nz);
        if (grid[nIdx] !== 0) continue;
        if (avoidBays && bayMask[nIdx] !== 0) continue;
        // Çapraz geçişte köşeden duvar veya bekleme alanı kesmeyi engelle!
        if (d >= 4) {
          const iA = toIdx(cx + DIRS[d][0], cz);
          const iB = toIdx(cx, cz + DIRS[d][1]);
          if (grid[iA] !== 0 || grid[iB] !== 0) continue;
          if (avoidBays && (bayMask[iA] !== 0 || bayMask[iB] !== 0)) continue;
        }
        const ng = cg + DIRS[d][2];
        if (closed[nIdx] !== stamp || ng < gScore[nIdx]) {
          closed[nIdx] = stamp;
          gScore[nIdx] = ng;
          cameFrom[nIdx] = cur;
          push(nIdx, ng + Math.hypot(ex - nx, ez - nz));
        }
      }
    }

    if (!found) return null;

    // Yolu geri sar ve string-pulling ile yumuşat
    const raw = [];
    let cur = endIdx;
    while (cur !== -1 && cur !== startIdx) {
      const gx = cur % SIZE, gz = (cur - gx) / SIZE;
      const [wx, wz] = gridToWorld(gx, gz);
      raw.push({ x: wx, z: wz });
      cur = cameFrom[cur];
    }
    raw.reverse();
    if (!raw.length) return null;
    if (isWalkable(x1, z1, pad, opts)) raw[raw.length - 1] = { x: x1, z: z1 };

    // Köşe sadeleştirme (doğal yürüyüş, zig-zag yok!)
    const smooth = [];
    let anchorX = x0, anchorZ = z0;
    let i = 0;
    while (i < raw.length) {
      let far = i;
      for (let j = Math.min(raw.length - 1, i + 12); j > i; j--) {
        if (hasLineOfSight(anchorX, anchorZ, raw[j].x, raw[j].z, pad, opts)) {
          far = j;
          break;
        }
      }
      smooth.push(raw[far]);
      anchorX = raw[far].x;
      anchorZ = raw[far].z;
      i = far + 1;
    }
    // İlk hücreye geçişte engel kenarını kesmemesi için güvenli giriş noktası ekle
    if (smooth.length && !hasLineOfSight(x0, z0, smooth[0].x, smooth[0].z, pad, opts)) {
      const [swx, swz] = gridToWorld(sx, sz);
      if (Math.hypot(swx - x0, swz - z0) > 0.25 && isWalkable(swx, swz, pad, opts)) {
        smooth.unshift({ x: swx, z: swz });
      }
    }
    return smooth;
  }

  // Birimi katı engel içine kaydıysa nazikçe dışarı it
  function pushOutOfObstacles(x, z, pad = 0.35) {
    let rx = x, rz = z;
    for (let i = 0; i < solidRects.length; i++) {
      const r = solidRects[i];
      if (rx > r.x0 - pad && rx < r.x1 + pad && rz > r.z0 - pad && rz < r.z1 + pad) {
        const dL = Math.abs(rx - (r.x0 - pad));
        const dR = Math.abs((r.x1 + pad) - rx);
        const dT = Math.abs(rz - (r.z0 - pad));
        const dB = Math.abs((r.z1 + pad) - rz);
        const m = Math.min(dL, dR, dT, dB);
        if (m === dL) rx = r.x0 - pad - 0.05;
        else if (m === dR) rx = r.x1 + pad + 0.05;
        else if (m === dT) rz = r.z0 - pad - 0.05;
        else rz = r.z1 + pad + 0.05;
      }
    }
    for (let i = 0; i < solidCircles.length; i++) {
      const c = solidCircles[i];
      const rr = c.r + pad;
      const dx = rx - c.x, dz = rz - c.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < rr * rr) {
        const d = Math.sqrt(d2) || 0.001;
        rx = c.x + (dx / d) * (rr + 0.05);
        rz = c.z + (dz / d) * (rr + 0.05);
      }
    }
    return { x: rx, z: rz };
  }

  // Kale içi serbest dolaşım için bağımsız rastgele yürünebilir nokta (Bölüm 5.3)
  function pickRandomInteriorPoint(avoidX, avoidZ, minDist = 4.5, rng = Math.random, opts = null) {
    const b = interiorBounds;
    for (let tries = 0; tries < 36; tries++) {
      const x = b.minX + rng() * Math.max(2, b.maxX - b.minX);
      const z = b.minZ + rng() * Math.max(2, b.maxZ - b.minZ);
      if (!isWalkable(x, z, 0.55, opts)) continue;
      if (avoidX != null && Math.hypot(x - avoidX, z - avoidZ) < minDist) continue;
      return { x, z };
    }
    return { x: 0, z: 9.2 };
  }

  // Kale dışı rastgele güvenli alan noktası (doğa canlıları: kurt, geyik, sincap)
  function pickRandomExteriorPoint(minR = 26, maxR = 52, avoidRoad = true, rng = Math.random) {
    const b = interiorBounds;
    for (let tries = 0; tries < 36; tries++) {
      const ang = rng() * Math.PI * 2;
      const rad = minR + rng() * (maxR - minR);
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      if (x > b.minX - 5 && x < b.maxX + 5 && z > b.minZ - 5 && z < b.maxZ + 5) continue;
      if (!isWalkable(x, z, 0.6)) continue;
      if (avoidRoad && typeof TERRAIN !== "undefined" && TERRAIN.isNearRoad && TERRAIN.isNearRoad(x, z, 5.2)) continue;
      if (typeof TERRAIN !== "undefined" && TERRAIN.isNearStream && TERRAIN.isNearStream(x, z, 5.8)) continue;
      return { x, z };
    }
    return { x: -32, z: -26 };
  }

  window.NAV = {
    rebuild,
    setGateOpen,
    isWalkable,
    hasLineOfSight,
    findPath,
    pushOutOfObstacles,
    isPointInWaitingBay,
    pushOutOfWaitingBays,
    pickRandomInteriorPoint,
    pickRandomExteriorPoint,
    getInteriorBounds: () => ({ ...interiorBounds }),
    getVersion: () => version
  };
})();
