// Kesintisiz doğal kara arazisi, kavisli taş yol, arazi genişletme parselleri ve düzenleme ızgarası.
(function () {
  const PARCEL_SIZE = 10; // 5 duvar hücresi (her duvar hücresi 2x2)
  const WALL_STEP = 2;
  const MAX_PARCEL = 3; // -3..+3 -> toplam [-35, 35] düz plato

  const DEFAULT_PARCELS = [];
  for (let px = -1; px <= 2; px++) {
    for (let pz = -1; pz <= 1; pz++) DEFAULT_PARCELS.push(px + "," + pz);
  }

  // Arka plan dere merkez eğrisi (kale kuzey suru z=-14'ün gerisinde, soldan -X sağa +X doğru doğal S-kıvrımı)
  function streamZAt(x) {
    return -44.5 + Math.sin(x * 0.036 + 0.4) * 4.6 + Math.cos(x * 0.014 - 0.8) * 2.8;
  }

  // Yumuşak doğal yükseklik fonksiyonu: kale ve genişleme platosu tamamen düz (y=0), dışarıda doğal tepeler ve sığ dere yatağı.
  function heightAt(x, z) {
    const r = Math.hypot(x, z);
    const flatR = 40;
    let baseY = 0;
    if (r > flatR) {
      const blend = Math.min(1, (r - flatR) / 28);
      const s = blend * blend * (3 - 2 * blend); // smoothstep
      const n1 = Math.sin(x * 0.028 + 0.6) * Math.cos(z * 0.024 - 0.3) * 4.2;
      const n2 = Math.sin((x + z) * 0.055) * 1.45;
      const n3 = Math.cos((x - z) * 0.017) * 2.8;
      const ridge = Math.max(0, (r - 120) * 0.045);
      baseY = Math.max(0, (n1 + n2 + n3 + 3.2 + ridge) * s);
    }
    if (x >= -190 && x <= 190 && z <= -28 && z >= -64) {
      const dz = Math.abs(z - streamZAt(x));
      if (dz < 7.2) {
        const k = 1 - dz / 7.2;
        const smooth = k * k * (3 - 2 * k);
        baseY = Math.max(-0.55, baseY - smooth * 0.52);
      }
    }
    return baseY;
  }

  let terrainMesh = null;
  let skyDome = null;
  let roadGroup = null;
  let streamGroup = null;
  let streamWaterTex = null;
  let streamFoamTex = null;
  let streamBedTex = null;
  let courtyardGroup = null;
  let editGridGroup = null;
  let expandOverlayGroup = null;
  let currentRoadCurve = null;
  let currentRoadSamples = [];
  let currentGateInfo = { x: 0, z: 14, dirX: 0, dirZ: 1 };
  let armyYardLayout = null; // { bays: { piyade: { cx, cz, w, d, slots: [...] }, ... }, signMeshes: Map }
  const signLastText = new Map();

  // Bölüm 4: Sağ iç köşede 7 birlik türü için düzenli Ordu Avlusu yerleşimi (taş bordürler + ahşap tabelalar, bayrak yok!)
  function computeArmyYardLayout(city) {
    let minX = -14, maxX = 22, minZ = -14, maxZ = 14;
    const step = typeof CASTLE !== "undefined" ? CASTLE.WALL_STEP : 2;
    if (city && city.walls && city.walls.length) {
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const w of city.walls) {
        const wx = w.gx * step, wz = w.gz * step;
        if (wx < x0) x0 = wx; if (wx > x1) x1 = wx;
        if (wz < z0) z0 = wz; if (wz > z1) z1 = wz;
      }
      if (x0 < x1 && z0 < z1) { minX = x0; maxX = x1; minZ = z0; maxZ = z1; }
    }
    const expanded = (maxX - minX) >= 32;
    // Sağ iç köşede iki sütun: soldaki şerit piyade/okçu/mızraklı/tüfekçi, sağdaki şerit atlı/ağır/topçu
    const colA = expanded ? maxX - 8.4 : maxX - 5.2;
    const colB = expanded ? maxX - 3.6 : maxX - 2.6;
    const bays = {};
    const makeInfSlots = (cx, cz, dx = 1.08, dz = 0.92) => {
      // 2 sıra x 3 asker (6 bekleyen), dünya koordinatında sola (-X) kale merkezine bakar!
      const out = [];
      for (let row = 0; row < 2; row++) {
        for (let c = 0; c < 3; c++) {
          out.push({ x: cx + (row - 0.5) * dx, z: cz + (c - 1) * dz, yaw: -Math.PI / 2 });
        }
      }
      return out;
    };
    const makeWideSlots = (cx, cz, dx = 1.65, dz = 1.55) => {
      const out = [];
      for (let row = 0; row < 2; row++) {
        for (let c = 0; c < 3; c++) {
          out.push({ x: cx + (row - 0.5) * dx, z: cz + (c - 1) * dz, yaw: -Math.PI / 2 });
        }
      }
      return out;
    };

    if (expanded) {
      bays.piyade = { cx: colA, cz: -7.8, w: 3.3, d: 3.4, slots: makeInfSlots(colA, -7.8) };
      bays.okcu   = { cx: colA, cz: -2.6, w: 3.3, d: 3.4, slots: makeInfSlots(colA, -2.6) };
      bays.mizrak = { cx: colA, cz:  2.6, w: 3.3, d: 3.4, slots: makeInfSlots(colA,  2.6) };
      bays.tufek  = { cx: colA, cz:  7.8, w: 3.3, d: 3.4, slots: makeInfSlots(colA,  7.8) };
      bays.atli   = { cx: colB, cz: -7.4, w: 4.1, d: 5.4, slots: makeWideSlots(colB, -7.4, 1.55, 1.55) };
      bays.agir   = { cx: colB, cz:  0.0, w: 4.1, d: 5.4, slots: makeWideSlots(colB,  0.0, 1.55, 1.55) };
      bays.topcu  = { cx: colB, cz:  7.4, w: 4.1, d: 5.4, slots: makeWideSlots(colB,  7.4, 1.65, 1.65) };
    } else {
      // Eski dar kare kayıtlar için geriye uyumlu sıkı düzenli avlu
      const zs = [-8.4, -5.6, -2.8, 0.0, 2.8, 5.6, 8.4];
      const types = ["piyade", "okcu", "mizrak", "tufek", "atli", "agir", "topcu"];
      types.forEach((t, idx) => {
        const cx = idx < 4 ? colA : colB;
        const cz = idx < 4 ? zs[idx * 2] : zs[(idx - 4) * 2 + 1];
        bays[t] = { cx, cz, w: 2.5, d: 2.4, slots: makeInfSlots(cx, cz, 0.78, 0.72) };
      });
    }
    return { minX, maxX, minZ, maxZ, expanded, bays, signMeshes: new Map() };
  }

  function drawWoodenSignCanvas(canvas, title, subLine) {
    const g = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    g.fillStyle = "#352113";
    g.fillRect(0, 0, W, H);
    g.strokeStyle = "#b99040";
    g.lineWidth = 4;
    g.strokeRect(4, 4, W - 8, H - 8);
    g.fillStyle = "#f7ead0";
    g.font = "700 22px Inter, system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(title, W / 2, H * 0.34);
    g.fillStyle = "#ffd77a";
    g.font = "800 28px Inter, system-ui, sans-serif";
    g.fillText(subLine, W / 2, H * 0.71);
  }

  function buildArmyYardVisuals(city) {
    armyYardLayout = computeArmyYardLayout(city);
    signLastText.clear();
    const bays = armyYardLayout.bays;
    const curbMat = FX.MAT.stoneDeep;
    const floorMat = FX.MAT.courtyard;

    for (const type of Object.keys(bays)) {
      const bay = bays[type];
      const y = heightAt(bay.cx, bay.cz);
      // Taş döşeli bekleme zemini + 4 kenar taş bordür (bayrak/flama YOK!)
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(bay.w, bay.d), floorMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(bay.cx, y + 0.032, bay.cz);
      pad.receiveShadow = true;
      courtyardGroup.add(pad);

      const t = 0.14, h = 0.12;
      FX.stoneBox(bay.w + t, h, t, "stoneDeep", bay.cx, y + h / 2, bay.cz - bay.d / 2, courtyardGroup, 2);
      FX.stoneBox(bay.w + t, h, t, "stoneDeep", bay.cx, y + h / 2, bay.cz + bay.d / 2, courtyardGroup, 2);
      FX.stoneBox(t, h, bay.d, "stoneDeep", bay.cx + bay.w / 2, y + h / 2, bay.cz, courtyardGroup, 2);

      // Bölüm 6: Ahşap isim ve sayım tabelası — taşıyıcı sap KESİNLİKLE arka yüzde (-Z), yazılı ön yüz (+Z) tamamen açık ve kapıya dönük!
      const sx = bay.cx - bay.w / 2 - 0.18;
      const sz = bay.cz + bay.d / 2 - 0.25;
      const gi = (typeof CASTLE !== "undefined" && CASTLE.findMainGateInfo && city && city.walls)
        ? CASTLE.findMainGateInfo(city.walls)
        : currentGateInfo;

      const signGroup = new THREE.Group();
      signGroup.position.set(sx, y, sz);
      signGroup.rotation.y = Math.atan2(gi.x - sx, gi.z - sz);

      // Taşıyıcı ahşap direk tabelanın arka tarafında (local z = -0.09, z aralığı [-0.14, -0.04]) -> yazı yüzünün önüne ASLA geçmez!
      const postMesh = new THREE.Mesh(FX.makeWorldBoxGeo(0.11, 1.12, 0.10, 1.5), FX.MAT.darkWood);
      postMesh.position.set(0, 0.56, -0.09);
      postMesh.castShadow = true;
      postMesh.receiveShadow = true;
      signGroup.add(postMesh);

      const cv = document.createElement("canvas");
      cv.width = 256; cv.height = 96;
      const uLabel = (typeof I18N !== "undefined" ? I18N.unitName(type) : null) || (typeof UT !== "undefined" && UT[type] ? UT[type].n : type);
      drawWoodenSignCanvas(cv, `${uLabel}`, "0");
      const tex = new THREE.CanvasTexture(cv);
      if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
      const boardMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0.04 });

      // Ön yüz (+Z, local z = +0.07) tam önde ve tamamen okunaklı; arka yüz (local z = -0.01) sapa bitişik!
      const board = new THREE.Mesh(new THREE.BoxGeometry(1.60, 0.60, 0.08), [
        FX.MAT.darkWood, FX.MAT.darkWood, FX.MAT.darkWood, FX.MAT.darkWood, boardMat, FX.MAT.darkWood
      ]);
      board.position.set(0, 1.16, 0.03);
      board.castShadow = true;
      signGroup.add(board);
      courtyardGroup.add(signGroup);
      armyYardLayout.signMeshes.set(type, { canvas: cv, tex, board, signGroup, postMesh });
    }
    updateArmyYardSigns(city);
  }

  // Bölüm 9 & 10: Merkezi sayaçlar (yalnızca kendi bekleme alanına ulaşmış/gizlenmiş birlikler sayılır; dolaşan, yolda veya surda olanlar dahil edilmez!)
  function updateArmyYardSigns(city) {
    if (!armyYardLayout || !armyYardLayout.signMeshes || !city) return;
    const lang = typeof I18N !== "undefined" ? I18N.getLang() : "tr";

    // Henüz yürüyerek kendi bekleme alanına veya sur kapısından geri dönüş yoluna ulaşmamış birlikleri say
    const roamByType = {};
    const inTransitByType = {};
    if (typeof npcs !== "undefined" && npcs) {
      for (let i = 0; i < npcs.children.length; i++) {
        const u = npcs.children[i].userData;
        if (!u || u.isCivilian || u.role === "bastion") continue;
        if (u.role === "roam") roamByType[u.type] = (roamByType[u.type] || 0) + 1;
        else if ((u.role === "yard" && u.yardWalking) || u.role === "return") {
          inTransitByType[u.type] = (inTransitByType[u.type] || 0) + 1;
        }
      }
    }

    for (const [type, rec] of armyYardLayout.signMeshes.entries()) {
      const free = Math.max(0, Math.floor((city.ut && city.ut[type]) || 0));
      const roamCnt = Math.min(free, roamByType[type] != null ? roamByType[type] : Math.min(free, 2));
      const waitingPool = Math.max(0, free - roamCnt);
      const transit = Math.min(waitingPool, inTransitByType[type] || 0);
      const arrivedWaiting = Math.max(0, waitingPool - transit);

      const name = (typeof I18N !== "undefined" ? I18N.unitName(type) : null) || ((typeof UT !== "undefined" && UT[type]) ? UT[type].n : type);
      const title = `${name}`;
      const sub = `${arrivedWaiting}`;
      const sig = lang + "|" + title + "|" + sub;
      if (signLastText.get(type) === sig) continue;
      signLastText.set(type, sig);
      drawWoodenSignCanvas(rec.canvas, title, sub);
      rec.tex.needsUpdate = true;
    }
  }

  function getArmyYardSlot(type, idx) {
    if (!armyYardLayout || !armyYardLayout.bays || !armyYardLayout.bays[type]) {
      return { x: 10 + (idx % 2) * 1.1, z: -4 + (idx % 3) * 1.0, yaw: -Math.PI / 2 };
    }
    const slots = armyYardLayout.bays[type].slots;
    return slots[idx % slots.length];
  }

  function buildSkyDome(scene) {
    if (skyDome) {
      scene.remove(skyDome);
    }
    const c = document.createElement("canvas");
    c.width = 64; c.height = 256;
    const g = c.getContext("2d");
    // Ufuk çizgisi ve altı sıcak toprak-sis tonu (asla mavi su gibi görünmez), tepede yumuşak gündüz göğü
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, "#a8bfd0");
    grad.addColorStop(0.28, "#c5d2d8");
    grad.addColorStop(0.46, "#dfd6c2");
    grad.addColorStop(0.52, "#d8ceb6");
    grad.addColorStop(0.65, "#b9ae8f");
    grad.addColorStop(1.0, "#8c8266");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 256);
    const tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false, fog: false });
    skyDome = new THREE.Mesh(new THREE.SphereGeometry(560, 24, 16), mat);
    scene.add(skyDome);
  }

  function buildTerrain(scene) {
    FX.initTextures();
    buildSkyDome(scene);
    if (terrainMesh) scene.remove(terrainMesh);

    const SIZE = 960;
    const SEG = 148;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = heightAt(x, z);
      pos.setY(i, y);

      // Organik çimen / toprak / seyrek taş tonları — keskin halka veya mavi alan yok
      const nA = Math.sin(x * 0.045) * Math.cos(z * 0.041);
      const nB = Math.sin((x * 0.11 - z * 0.09) + 1.3);
      const nC = Math.cos(x * 0.019 + z * 0.023);
      const r = Math.hypot(x, z);

      // Doğal sıcak Akdeniz/Anadolu yeşili ve kuru toprak harmanı
      let hue = 0.263 + nA * 0.025 + nB * 0.015; // zeytin-çimen yeşili (asla mavi değil)
      let sat = 0.39 + nC * 0.06;
      let lit = 0.325 + nA * 0.04 + nB * 0.025;

      // Kale yakın çevresinde hafif sürülmüş toprak / sıcak çayır geçişi
      if (r < 28) {
        const t = Math.max(0, 1 - r / 28);
        hue = hue * (1 - t * 0.35) + 0.12 * (t * 0.35);
        sat = sat * (1 - t * 0.25) + 0.24 * (t * 0.25);
        lit += t * 0.04;
      }
      // Yükseltilerde daha kuru kayalık/otlak tonu
      if (y > 2.2) {
        const ht = Math.min(1, (y - 2.2) / 9);
        hue = hue * (1 - ht * 0.5) + 0.11 * (ht * 0.5);
        sat *= (1 - ht * 0.32);
        lit += ht * 0.05;
      }
      // Arka dere kıyılarında canlı yemyeşil nemli çayır geçişi
      if (x >= -190 && x <= 190 && z <= -28 && z >= -64) {
        const sd = Math.abs(z - streamZAt(x));
        if (sd < 8.5) {
          const bt = 1 - sd / 8.5;
          hue = hue * (1 - bt * 0.45) + 0.282 * (bt * 0.45);
          sat += bt * 0.08;
          lit -= bt * 0.035;
        }
      }
      col.setHSL(hue, Math.max(0.14, Math.min(0.53, sat)), Math.max(0.23, Math.min(0.47, lit)));
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: FX.TEX.terrain,
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0
    });
    terrainMesh = new THREE.Mesh(geo, mat);
    terrainMesh.receiveShadow = true;
    terrainMesh.name = "terrainGround";
    scene.add(terrainMesh);

    if (!courtyardGroup) { courtyardGroup = new THREE.Group(); scene.add(courtyardGroup); }
    if (!roadGroup) { roadGroup = new THREE.Group(); scene.add(roadGroup); }
    if (!streamGroup) { streamGroup = new THREE.Group(); scene.add(streamGroup); }
    if (!editGridGroup) { editGridGroup = new THREE.Group(); editGridGroup.visible = false; scene.add(editGridGroup); }
    if (!expandOverlayGroup) { expandOverlayGroup = new THREE.Group(); expandOverlayGroup.visible = false; scene.add(expandOverlayGroup); }

    buildBackgroundStream(scene);
    return terrainMesh;
  }

  // Avlu taş döşeme ve sıkıştırılmış toprak katmanı
  function rebuildCourtyard(city) {
    if (!courtyardGroup) return;
    FX.clearGroupDisposing(courtyardGroup);
    FX.initTextures();

    // Ana bina etrafı taş döşeme meydan
    const keepPlaza = new THREE.Mesh(new THREE.CircleGeometry(7.2, 28), FX.MAT.courtyard);
    keepPlaza.rotation.x = -Math.PI / 2;
    keepPlaza.position.y = 0.028;
    keepPlaza.receiveShadow = true;
    courtyardGroup.add(keepPlaza);

    // Kale iç avlusu sıkıştırılmış toprak (gerçek sur sınırlarına göre otomatik genişler!)
    const layout = computeArmyYardLayout(city);
    const padW = Math.max(25.2, (layout.maxX - layout.minX) - 1.2);
    const padD = Math.max(25.2, (layout.maxZ - layout.minZ) - 1.2);
    const dirtPad = new THREE.Mesh(new THREE.PlaneGeometry(padW, padD), FX.MAT.dirt);
    dirtPad.rotation.x = -Math.PI / 2;
    dirtPad.position.set((layout.minX + layout.maxX) * 0.5, 0.016, (layout.minZ + layout.maxZ) * 0.5);
    dirtPad.receiveShadow = true;
    courtyardGroup.add(dirtPad);

    // Sağ iç köşede 7 birlik türü için düzenli Ordu Avlusu (taş bordürler + ahşap tabelalar)
    buildArmyYardVisuals(city);

    // Genişletilmiş parsellere hafif doğal toprak sınır izi
    const parcels = (city && city.expandedParcels) || DEFAULT_PARCELS;
    const pSet = new Set(parcels);
    const postGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.95, 6);
    const postMat = FX.MAT.darkWood;
    const capMat = FX.MAT.brass;
    const capGeo = new THREE.SphereGeometry(0.14, 6, 5);

    // Dış sınır köşelerine zarif sınır taş/kazıkları
    const corners = new Set();
    for (const k of parcels) {
      const [px, pz] = k.split(",").map(Number);
      const nN = pSet.has(`${px},${pz - 1}`);
      const nS = pSet.has(`${px},${pz + 1}`);
      const nW = pSet.has(`${px - 1},${pz}`);
      const nE = pSet.has(`${px + 1},${pz}`);
      const x0 = px * PARCEL_SIZE - PARCEL_SIZE / 2;
      const x1 = px * PARCEL_SIZE + PARCEL_SIZE / 2;
      const z0 = pz * PARCEL_SIZE - PARCEL_SIZE / 2;
      const z1 = pz * PARCEL_SIZE + PARCEL_SIZE / 2;
      if (!nN && !nW) corners.add(`${x0},${z0}`);
      if (!nN && !nE) corners.add(`${x1},${z0}`);
      if (!nS && !nW) corners.add(`${x0},${z1}`);
      if (!nS && !nE) corners.add(`${x1},${z1}`);
    }
    corners.forEach((ck) => {
      const [cx, cz] = ck.split(",").map(Number);
      const y = heightAt(cx, cz);
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(cx, y + 0.45, cz);
      post.castShadow = true;
      courtyardGroup.add(post);
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(cx, y + 0.95, cz);
      courtyardGroup.add(cap);
    });
  }

  // Ana kapının tam eşiğinden başlayan, önce düz sonra yumuşak kavisle dış araziye uzanan taş yol
  function buildCurvedRoad(gateInfo) {
    if (!roadGroup) return;
    FX.clearGroupDisposing(roadGroup);
    FX.initTextures();

    const gx = gateInfo ? gateInfo.x : 0;
    const gz = gateInfo ? gateInfo.z : 14;
    let dx = gateInfo ? gateInfo.dirX : 0;
    let dz = gateInfo ? gateInfo.dirZ : 1;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    currentGateInfo = { x: gx, z: gz, dirX: dx, dirZ: dz };

    // Yan eksen (sağ vektör)
    const rx = -dz, rz = dx;

    // Kapı içinden eşiğe kısa bağlantı + eşikten dışarı yumuşak S-kavis
    // İç bağlantı (-5.5) -> tam eşik (0) -> kısa düz (5.5) -> yumuşak sağa kavis -> sonra nazikçe karşı kıvrım
    const ctrl = [
      [gx - dx * 5.2, gz - dz * 5.2],
      [gx - dx * 1.4, gz - dz * 1.4],
      [gx, gz],
      [gx + dx * 5.8, gz + dz * 5.8],
      [gx + dx * 14.5 + rx * 4.5, gz + dz * 14.5 + rz * 4.5],
      [gx + dx * 25.0 + rx * 12.0, gz + dz * 25.0 + rz * 12.0],
      [gx + dx * 38.0 + rx * 16.5, gz + dz * 38.0 + rz * 16.5],
      [gx + dx * 53.0 + rx * 11.5, gz + dz * 53.0 + rz * 11.5],
      [gx + dx * 70.0 + rx * 2.5, gz + dz * 70.0 + rz * 2.5],
      [gx + dx * 88.0 - rx * 7.0, gz + dz * 88.0 - rz * 7.0]
    ].map(([x, z]) => new THREE.Vector3(x, heightAt(x, z), z));

    // Dış yol eğrisi (eşikten dışarı doğru asker yürüyüşü için)
    const extCtrl = ctrl.slice(2);
    currentRoadCurve = new THREE.CatmullRomCurve3(extCtrl, false, "catmullrom", 0.5);
    const fullCurve = new THREE.CatmullRomCurve3(ctrl, false, "catmullrom", 0.5);

    const STEPS = 110;
    const HALF_W = 2.05; // Kapı açıklığı (~3.6) ve yan yana yürüyen askerlerle orantılı (~4.1 birim)
    const positions = [];
    const uvs = [];
    const indices = [];
    let cumDist = 0;
    let prevPt = fullCurve.getPoint(0);
    currentRoadSamples = [];

    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS;
      const pt = fullCurve.getPoint(t);
      const tan = fullCurve.getTangent(t).normalize();
      if (i > 0) cumDist += pt.distanceTo(prevPt);
      prevPt = pt;

      const sideX = -tan.z;
      const sideZ = tan.x;
      // Eşikte genişlik tam otursun, dışarı doğru doğal kalsın
      const w = HALF_W;
      const lx = pt.x - sideX * w, lz = pt.z - sideZ * w;
      const rxp = pt.x + sideX * w, rzp = pt.z + sideZ * w;
      // Eğimli dış tepelerde arazi üçgen enterpolasyonuyla kesişmemesi için yumuşak yükseklik payı
      const rDist = Math.hypot(pt.x, pt.z);
      const slopeLift = rDist > 36 ? Math.min(0.24, (rDist - 36) * 0.018) : 0;
      const hL = heightAt(lx, lz), hC = heightAt(pt.x, pt.z), hR = heightAt(rxp, rzp);
      const ly = Math.max(hL, hC - 0.04) + 0.075 + slopeLift;
      const cy = Math.max(hC, (hL + hR) * 0.5) + 0.105 + slopeLift;
      const ry = Math.max(hR, hC - 0.04) + 0.075 + slopeLift;

      positions.push(lx, ly, lz, pt.x, cy, pt.z, rxp, ry, rzp);
      const vCoord = cumDist / 4.2;
      uvs.push(0, vCoord, 0.5, vCoord, 1, vCoord);

      currentRoadSamples.push({ x: pt.x, z: pt.z, tx: tan.x, tz: tan.z, dist: cumDist });

      if (i < STEPS) {
        const base = i * 3;
        // Saat yönünün tersi (+Y yukarı bakan normal!)
        indices.push(base, base + 1, base + 3);
        indices.push(base + 1, base + 4, base + 3);
        indices.push(base + 1, base + 2, base + 4);
        indices.push(base + 2, base + 5, base + 4);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const roadMesh = new THREE.Mesh(geo, FX.MAT.cobble);
    roadMesh.receiveShadow = true;
    roadMesh.name = "curvedStoneRoad";
    roadGroup.add(roadMesh);

    // Kapı eşiği taş sahanlığı (kopukluk veya boşluk olmaması için gömülü eşik taşı)
    const threshGeo = FX.makeWorldBoxGeo(4.2, 0.14, 2.2, 3.0);
    const thresh = new THREE.Mesh(threshGeo, FX.MAT.stoneDeep);
    thresh.position.set(gx, heightAt(gx, gz) + 0.02, gz);
    thresh.rotation.y = Math.atan2(dx, dz);
    thresh.receiveShadow = true;
    roadGroup.add(thresh);

    // Yol kenarlarına seyrek doğal kenar taşları ve ot öbekleri
    const rand = FX.seeded(9123);
    const curbGeo = new THREE.DodecahedronGeometry(0.24, 0);
    const grassGeo = new THREE.ConeGeometry(0.18, 0.42, 5);
    const grassMat = new THREE.MeshLambertMaterial({ color: 0x325620 });
    const curbMat = FX.MAT.rubble;
    const curbMatrices = [];
    const grassMatrices = [];
    const dummy = new THREE.Object3D();

    for (let i = 10; i < STEPS - 2; i += 2) {
      const s = currentRoadSamples[i];
      const sideX = -s.tz, sideZ = s.tx;
      for (const sign of [-1, 1]) {
        if (rand() < 0.45) {
          const dist = HALF_W + 0.08 + rand() * 0.25;
          const sx = s.x + sideX * sign * dist;
          const sz = s.z + sideZ * sign * dist;
          dummy.position.set(sx, heightAt(sx, sz) + 0.04, sz);
          dummy.rotation.set(rand() * 0.4, rand() * Math.PI * 2, rand() * 0.4);
          dummy.scale.set(0.8 + rand() * 0.7, 0.35 + rand() * 0.2, 0.7 + rand() * 0.6);
          dummy.updateMatrix();
          curbMatrices.push(dummy.matrix.clone());
        }
        if (rand() < 0.55) {
          const dist = HALF_W + 0.2 + rand() * 0.75;
          const sx = s.x + sideX * sign * dist;
          const sz = s.z + sideZ * sign * dist;
          dummy.position.set(sx, heightAt(sx, sz) + 0.14, sz);
          dummy.rotation.set((rand() - 0.5) * 0.3, rand() * Math.PI * 2, (rand() - 0.5) * 0.3);
          const gs = 0.7 + rand() * 0.75;
          dummy.scale.set(gs, gs, gs);
          dummy.updateMatrix();
          grassMatrices.push(dummy.matrix.clone());
        }
      }
    }

    if (curbMatrices.length) {
      const im = new THREE.InstancedMesh(curbGeo, curbMat, curbMatrices.length);
      curbMatrices.forEach((m, idx) => im.setMatrixAt(idx, m));
      im.receiveShadow = true;
      roadGroup.add(im);
    }
    if (grassMatrices.length) {
      const im = new THREE.InstancedMesh(grassGeo, grassMat, grassMatrices.length);
      grassMatrices.forEach((m, idx) => im.setMatrixAt(idx, m));
      roadGroup.add(im);
    }

    return currentRoadCurve;
  }

  function sampleRoadAt(t) {
    if (!currentRoadCurve) return new THREE.Vector3(0, 0, 14 + t * 50);
    const clamped = Math.max(0, Math.min(1, t));
    const p = currentRoadCurve.getPoint(clamped);
    p.y = heightAt(p.x, p.z);
    return p;
  }

  function sampleRoadTangentAt(t) {
    if (!currentRoadCurve) return new THREE.Vector3(0, 0, 1);
    return currentRoadCurve.getTangent(Math.max(0, Math.min(1, t))).normalize();
  }

  // Bölüm 8: Görsel taş yolu üreten AYNI merkez eğrisi üzerinde yay-uzunluğu (dist) ve şerit ofsetiyle tam örnekleme!
  function getRoadSampleByDist(dist, lateralOffset = 0) {
    if (!currentRoadSamples || currentRoadSamples.length < 2) {
      const g = currentGateInfo;
      const rx = -g.dirZ, rz = g.dirX;
      const x = g.x + g.dirX * (dist - 5.2) + rx * lateralOffset;
      const z = g.z + g.dirZ * (dist - 5.2) + rz * lateralOffset;
      return { x, y: heightAt(x, z), z, tx: g.dirX, tz: g.dirZ, done: dist >= 96 };
    }
    const samples = currentRoadSamples;
    const totalLen = samples[samples.length - 1].dist || 1;
    const clamped = Math.max(0, Math.min(totalLen, dist));
    let lo = 0, hi = samples.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].dist <= clamped) lo = mid; else hi = mid;
    }
    const a = samples[lo], b = samples[hi];
    const span = Math.max(0.0001, b.dist - a.dist);
    const f = Math.max(0, Math.min(1, (clamped - a.dist) / span));
    const cx = a.x + (b.x - a.x) * f;
    const cz = a.z + (b.z - a.z) * f;
    let tx = a.tx + (b.tx - a.tx) * f;
    let tz = a.tz + (b.tz - a.tz) * f;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const sideX = -tz, sideZ = tx;
    // Kapı dar eşiğinde (~4.5..7.0 m) şerit genişliğini yumuşakça daralt ki kenarlara çarpmasın
    const gateTaper = (clamped > 3.2 && clamped < 7.6) ? 0.68 : 1.0;
    const wx = cx + sideX * lateralOffset * gateTaper;
    const wz = cz + sideZ * lateralOffset * gateTaper;
    return { x: wx, y: heightAt(wx, wz), z: wz, tx, tz, done: dist >= totalLen - 0.5, totalLen };
  }

  function getRoadTotalLength() {
    if (!currentRoadSamples || !currentRoadSamples.length) return 96;
    return currentRoadSamples[currentRoadSamples.length - 1].dist || 96;
  }

  // Avludan başlayıp kapıdan geçen ve taş yolun gerçek kıvrımını takip eden durak noktaları
  function getDeparturePath(lateralOffset = 0) {
    const g = currentGateInfo;
    const rx = -g.dirZ, rz = g.dirX;
    const pts = [];
    // 1. Avlu içi toplanma noktası (kapının hemen arkasında)
    pts.push(new THREE.Vector3(
      g.x - g.dirX * 5.2 + rx * lateralOffset * 0.85,
      heightAt(g.x - g.dirX * 5.2, g.z - g.dirZ * 5.2),
      g.z - g.dirZ * 5.2 + rz * lateralOffset * 0.85
    ));
    // 2. Kapı eşiği önü
    pts.push(new THREE.Vector3(
      g.x - g.dirX * 1.2 + rx * lateralOffset * 0.7,
      heightAt(g.x, g.z),
      g.z - g.dirZ * 1.2 + rz * lateralOffset * 0.7
    ));
    // 3. Eşik ve dış taş yolun gerçek kavisi (sık örnekleme — viraj kestirmesi olmaz!)
    const N = 36;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const p = sampleRoadAt(t);
      const tan = sampleRoadTangentAt(t);
      const sx = -tan.z, sz = tan.x;
      const wx = p.x + sx * lateralOffset;
      const wz = p.z + sz * lateralOffset;
      pts.push(new THREE.Vector3(wx, heightAt(wx, wz), wz));
    }
    return pts;
  }

  // Yol üzerinde veya çok yakınında mı? (ağaç/kaya yerleşimi için)
  function isNearRoad(x, z, clearance = 3.6) {
    const c2 = clearance * clearance;
    for (let i = 0; i < currentRoadSamples.length; i += 2) {
      const s = currentRoadSamples[i];
      const dx = x - s.x, dz = z - s.z;
      if (dx * dx + dz * dz < c2) return true;
    }
    return false;
  }

  // Arka plandaki akan dere yatağında veya kıyısında mı? (ağaç/canlı çakışmasını önler)
  function isNearStream(x, z, margin = 5.4) {
    if (x < -185 || x > 185 || z > -28 || z < -62) return false;
    return Math.abs(z - streamZAt(x)) < margin;
  }

  function initStreamTextures() {
    if (streamWaterTex && streamFoamTex && streamBedTex) return;

    // 1. Nehir yatağı çakıl ve kum dokusu (kenarları yumuşak saydam geçişli)
    const bedCv = document.createElement("canvas");
    bedCv.width = 128; bedCv.height = 128;
    const bg = bedCv.getContext("2d");
    const bedGrad = bg.createLinearGradient(0, 0, 128, 0);
    bedGrad.addColorStop(0.0, "rgba(116,102,78,0.0)");
    bedGrad.addColorStop(0.14, "rgba(128,112,84,0.85)");
    bedGrad.addColorStop(0.32, "rgba(92,82,64,0.96)");
    bedGrad.addColorStop(0.50, "rgba(74,69,56,0.98)");
    bedGrad.addColorStop(0.68, "rgba(92,82,64,0.96)");
    bedGrad.addColorStop(0.86, "rgba(128,112,84,0.85)");
    bedGrad.addColorStop(1.0, "rgba(116,102,78,0.0)");
    bg.fillStyle = bedGrad;
    bg.fillRect(0, 0, 128, 128);
    const rngB = FX.seeded(145391);
    for (let i = 0; i < 180; i++) {
      const px = 14 + rngB() * 100, py = rngB() * 128, r = 1.2 + rngB() * 3.0;
      const edgeFade = 1 - Math.pow(Math.abs(px - 64) / 56, 2);
      bg.fillStyle = `rgba(${70 + Math.floor(rngB() * 55)},${65 + Math.floor(rngB() * 48)},${55 + Math.floor(rngB() * 40)},${Math.max(0.08, 0.36 * edgeFade)})`;
      bg.beginPath(); bg.ellipse(px, py, r, r * 0.72, rngB() * Math.PI, 0, Math.PI * 2); bg.fill();
    }
    streamBedTex = new THREE.CanvasTexture(bedCv);
    streamBedTex.wrapS = THREE.ClampToEdgeWrapping;
    streamBedTex.wrapT = THREE.RepeatWrapping;
    if (THREE.sRGBEncoding) streamBedTex.encoding = THREE.sRGBEncoding;

    // 2. Temel akarsu gövdesi dokusu (doğal turkuaz-mavi derinlik + sağa akış bantları)
    const watCv = document.createElement("canvas");
    watCv.width = 256; watCv.height = 256;
    const wg = watCv.getContext("2d");
    const wGrad = wg.createLinearGradient(0, 0, 256, 0);
    wGrad.addColorStop(0.0, "rgba(58,136,154,0.0)");
    wGrad.addColorStop(0.14, "rgba(66,148,168,0.52)");
    wGrad.addColorStop(0.32, "rgba(42,126,152,0.82)");
    wGrad.addColorStop(0.50, "rgba(28,104,132,0.90)");
    wGrad.addColorStop(0.68, "rgba(42,126,152,0.82)");
    wGrad.addColorStop(0.86, "rgba(66,148,168,0.52)");
    wGrad.addColorStop(1.0, "rgba(58,136,154,0.0)");
    wg.fillStyle = wGrad;
    wg.fillRect(0, 0, 256, 256);
    const rngW = FX.seeded(145392);
    for (let i = 0; i < 42; i++) {
      const cx = 28 + rngW() * 200;
      const wBand = 10 + rngW() * 26;
      const bGrad = wg.createLinearGradient(cx - wBand, 0, cx + wBand, 0);
      const bright = rngW() > 0.45;
      const col = bright ? "rgba(130,206,222,0.22)" : "rgba(18,74,98,0.22)";
      bGrad.addColorStop(0, "rgba(0,0,0,0)");
      bGrad.addColorStop(0.5, col);
      bGrad.addColorStop(1, "rgba(0,0,0,0)");
      wg.fillStyle = bGrad;
      const y0 = rngW() * 256;
      const h = 42 + rngW() * 90;
      wg.fillRect(cx - wBand, y0, wBand * 2, h);
      if (y0 + h > 256) wg.fillRect(cx - wBand, y0 - 256, wBand * 2, h);
    }
    streamWaterTex = new THREE.CanvasTexture(watCv);
    streamWaterTex.wrapS = THREE.ClampToEdgeWrapping;
    streamWaterTex.wrapT = THREE.RepeatWrapping;
    if (THREE.sRGBEncoding) streamWaterTex.encoding = THREE.sRGBEncoding;

    // 3. Yüzey köpüğü & akıntı çizgileri (daha hızlı kayarak sağa akış yönünü belirginleştirir)
    const foamCv = document.createElement("canvas");
    foamCv.width = 256; foamCv.height = 256;
    const fg = foamCv.getContext("2d");
    fg.clearRect(0, 0, 256, 256);
    const rngF = FX.seeded(145393);
    fg.lineCap = "round";
    for (let i = 0; i < 64; i++) {
      const fx = 28 + rngF() * 200;
      const fy = rngF() * 256;
      const len = 18 + rngF() * 38;
      const edgeWeight = 1 - Math.abs(fx - 128) / 118;
      if (edgeWeight <= 0) continue;
      const drawStreak = (oy) => {
        const grad = fg.createLinearGradient(0, fy + oy, 0, fy + oy + len);
        grad.addColorStop(0.0, "rgba(235,250,255,0)");
        grad.addColorStop(0.45, `rgba(240,252,255,${(0.28 + rngF() * 0.28) * Math.min(1, edgeWeight + 0.25)})`);
        grad.addColorStop(1.0, "rgba(235,250,255,0)");
        fg.strokeStyle = grad;
        fg.lineWidth = 1.6 + rngF() * 2.2;
        fg.beginPath();
        fg.moveTo(fx, fy + oy);
        fg.quadraticCurveTo(fx + (rngF() - 0.5) * 8, fy + oy + len * 0.5, fx, fy + oy + len);
        fg.stroke();
      };
      drawStreak(0);
      if (fy + len > 256) drawStreak(-256);
      if (fy < 0) drawStreak(256);
    }
    // Kıyı köpük vurguları (sağ ve sol kenarda ince kesikli parıltı)
    for (const bx of [24, 232]) {
      for (let i = 0; i < 16; i++) {
        const y0 = rngF() * 256;
        const len = 12 + rngF() * 20;
        fg.strokeStyle = "rgba(232,248,255,0.22)";
        fg.lineWidth = 2.0;
        fg.beginPath();
        fg.moveTo(bx + (rngF() - 0.5) * 6, y0);
        fg.lineTo(bx + (rngF() - 0.5) * 6, y0 + len);
        fg.stroke();
      }
    }
    streamFoamTex = new THREE.CanvasTexture(foamCv);
    streamFoamTex.wrapS = THREE.ClampToEdgeWrapping;
    streamFoamTex.wrapT = THREE.RepeatWrapping;
    if (THREE.sRGBEncoding) streamFoamTex.encoding = THREE.sRGBEncoding;
  }

  function buildBackgroundStream(scene) {
    if (!streamGroup) return;
    FX.clearGroupDisposing(streamGroup);
    initStreamTextures();

    const ctrl = [];
    for (let x = -175; x <= 175; x += 25) {
      const z = streamZAt(x);
      ctrl.push(new THREE.Vector3(x, heightAt(x, z), z));
    }
    const curve = new THREE.CatmullRomCurve3(ctrl, false, "catmullrom", 0.5);
    const STEPS = 136;

    const buildRibbon = (halfW, yLift, uvScaleLen) => {
      const pos = [], uvs = [], idx = [];
      let cum = 0;
      let prev = curve.getPoint(0);
      const pts = [];
      for (let i = 0; i <= STEPS; i++) {
        const t = i / STEPS;
        const p = curve.getPoint(t);
        const tan = curve.getTangent(t).normalize();
        if (i > 0) cum += p.distanceTo(prev);
        prev = p;
        const sx = -tan.z, sz = tan.x;
        const lx = p.x - sx * halfW, lz = p.z - sz * halfW;
        const rx = p.x + sx * halfW, rz = p.z + sz * halfW;
        const hL = heightAt(lx, lz), hC = heightAt(p.x, p.z), hR = heightAt(rx, rz);
        const baseSlopeLift = Math.hypot(p.x, p.z) > 40 ? 0.14 : 0.04;
        const ly = Math.max(hL, hC - 0.06) + yLift + baseSlopeLift;
        const cy = Math.max(hC, (hL + hR) * 0.5 - 0.04) + yLift + baseSlopeLift + 0.03;
        const ry = Math.max(hR, hC - 0.06) + yLift + baseSlopeLift;
        pos.push(lx, ly, lz, p.x, cy, p.z, rx, ry, rz);
        const vCoord = cum / uvScaleLen;
        uvs.push(0, vCoord, 0.5, vCoord, 1, vCoord);
        pts.push({ x: p.x, z: p.z, sx, sz, halfW, y: cy });
        if (i < STEPS) {
          const b = i * 3;
          idx.push(b, b + 1, b + 3, b + 1, b + 4, b + 3, b + 1, b + 2, b + 4, b + 2, b + 5, b + 4);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      return { geo, pts };
    };

    const bed = buildRibbon(3.95, 0.08, 12.0);
    const bedMat = new THREE.MeshStandardMaterial({
      map: streamBedTex, transparent: true, roughness: 0.94, metalness: 0.0,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    });
    const bedMesh = new THREE.Mesh(bed.geo, bedMat);
    bedMesh.receiveShadow = true;
    bedMesh.name = "backgroundStreamBed";
    streamGroup.add(bedMesh);

    const water = buildRibbon(3.15, 0.22, 16.0);
    const waterMat = new THREE.MeshStandardMaterial({
      map: streamWaterTex, transparent: true, opacity: 0.92, roughness: 0.16, metalness: 0.10,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
    const waterMesh = new THREE.Mesh(water.geo, waterMat);
    waterMesh.name = "backgroundStreamWater";
    streamGroup.add(waterMesh);

    const foam = buildRibbon(2.55, 0.25, 13.5);
    const foamMat = new THREE.MeshBasicMaterial({
      map: streamFoamTex, transparent: true, opacity: 0.52,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
    });
    const foamMesh = new THREE.Mesh(foam.geo, foamMat);
    foamMesh.name = "backgroundStreamFoam";
    streamGroup.add(foamMesh);

    // Kıyıya doğal dere taşları (tek InstancedMesh = 1 draw call!)
    const stoneGeo = new THREE.IcosahedronGeometry(0.45, 0);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x726d63, roughness: 0.92, flatShading: true });
    const dummy = new THREE.Object3D();
    const rngS = FX.seeded(145394);
    const stoneMats = [];
    for (let i = 6; i < water.pts.length - 6; i += 4) {
      const s = water.pts[i];
      for (const sign of [-1, 1]) {
        if (rngS() > 0.62) continue;
        const d = s.halfW + 0.15 + rngS() * 1.15;
        const px = s.x + s.sx * sign * d;
        const pz = s.z + s.sz * sign * d;
        const py = heightAt(px, pz) + 0.08;
        dummy.position.set(px, py, pz);
        dummy.rotation.set(rngS() * 0.4, rngS() * Math.PI * 2, rngS() * 0.4);
        const sc = 0.65 + rngS() * 0.95;
        dummy.scale.set(sc * (0.9 + rngS() * 0.4), sc * 0.55, sc * (0.9 + rngS() * 0.4));
        dummy.updateMatrix();
        stoneMats.push(dummy.matrix.clone());
      }
    }
    if (stoneMats.length) {
      const im = new THREE.InstancedMesh(stoneGeo, stoneMat, stoneMats.length);
      stoneMats.forEach((m, idx) => im.setMatrixAt(idx, m));
      im.castShadow = true;
      im.receiveShadow = true;
      im.name = "backgroundStreamStones";
      streamGroup.add(im);
    }
  }

  function tickStream(dt, t) {
    if (!streamWaterTex || !streamFoamTex) return;
    // Soldan (-X) sağa (+X) doğru akıcı ve hafif UV kaydırma animasyonu
    streamWaterTex.offset.y = (streamWaterTex.offset.y - dt * 0.24) % 1;
    streamFoamTex.offset.y = (streamFoamTex.offset.y - dt * 0.44) % 1;
    streamFoamTex.offset.x = Math.sin(t * 0.85) * 0.012;
  }

  // ---- Parsel ve düzenleme ızgarası yardımcıları
  function parcelOf(x, z) {
    return [
      Math.floor((x + PARCEL_SIZE / 2) / PARCEL_SIZE),
      Math.floor((z + PARCEL_SIZE / 2) / PARCEL_SIZE)
    ];
  }

  function isInsideTerritory(city, x, z) {
    const parcels = (city && city.expandedParcels) || DEFAULT_PARCELS;
    const [px, pz] = parcelOf(x, z);
    return parcels.includes(px + "," + pz);
  }

  function getExpandableParcels(city) {
    const owned = new Set((city && city.expandedParcels) || DEFAULT_PARCELS);
    const out = [];
    const seen = new Set();
    owned.forEach((k) => {
      const [px, pz] = k.split(",").map(Number);
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dz]) => {
        const nx = px + dx, nz = pz + dz;
        if (Math.abs(nx) > MAX_PARCEL || Math.abs(nz) > MAX_PARCEL) return;
        const nk = nx + "," + nz;
        if (owned.has(nk) || seen.has(nk)) return;
        seen.add(nk);
        const ring = Math.max(Math.abs(nx), Math.abs(nz));
        const dirLabel =
          nz < -1 ? (nx < -1 ? "Kuzeybatı" : nx > 1 ? "Kuzeydoğu" : "Kuzey") :
          nz > 1 ? (nx < -1 ? "Güneybatı" : nx > 1 ? "Güneydoğu" : "Güney") :
          nx < -1 ? "Batı" : "Doğu";
        out.push({
          key: nk,
          px: nx,
          pz: nz,
          cx: nx * PARCEL_SIZE,
          cz: nz * PARCEL_SIZE,
          ring,
          label: `${dirLabel} Bölgesi (${nx > 0 ? "+" : ""}${nx}, ${nz > 0 ? "+" : ""}${nz})`,
          cost: ring <= 2 ? 1200 : 2200
        });
      });
    });
    return out.sort((a, b) => a.ring - b.ring || a.key.localeCompare(b.key));
  }

  // Yalnızca düzenleme sırasında görünür 2x2 ızgara
  function rebuildEditGrid(city) {
    if (!editGridGroup) return;
    FX.clearGroupDisposing(editGridGroup);
    const parcels = (city && city.expandedParcels) || DEFAULT_PARCELS;
    const verts = [];
    const y = 0.08;
    for (const k of parcels) {
      const [px, pz] = k.split(",").map(Number);
      const x0 = px * PARCEL_SIZE - PARCEL_SIZE / 2;
      const x1 = x0 + PARCEL_SIZE;
      const z0 = pz * PARCEL_SIZE - PARCEL_SIZE / 2;
      const z1 = z0 + PARCEL_SIZE;
      for (let x = x0; x <= x1 + 0.01; x += WALL_STEP) {
        verts.push(x, y, z0, x, y, z1);
      }
      for (let z = z0; z <= z1 + 0.01; z += WALL_STEP) {
        verts.push(x0, y, z, x1, y, z);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    const lines = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({ color: 0xe6c873, transparent: true, opacity: 0.34 })
    );
    editGridGroup.add(lines);
  }

  function setEditGridVisible(v, city) {
    if (!editGridGroup) return;
    if (v && city) rebuildEditGrid(city);
    editGridGroup.visible = !!v;
  }

  // Kale Sınırını Genişlet modu için seçilebilir komşu parsel vurguları
  function showExpandOverlays(city, selectedKey) {
    if (!expandOverlayGroup) return;
    FX.clearGroupDisposing(expandOverlayGroup);
    if (!city) { expandOverlayGroup.visible = false; return; }
    const candidates = getExpandableParcels(city);
    candidates.forEach((p) => {
      const isSel = p.key === selectedKey;
      const mat = new THREE.MeshBasicMaterial({
        color: isSel ? 0xf2c95d : 0x59b86c,
        transparent: true,
        opacity: isSel ? 0.45 : 0.24,
        side: THREE.DoubleSide
      });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(PARCEL_SIZE - 0.35, PARCEL_SIZE - 0.35), mat);
      plane.rotation.x = -Math.PI / 2;
      plane.position.set(p.cx, 0.12, p.cz);
      plane.userData = { expandParcel: p };
      expandOverlayGroup.add(plane);

      const borderGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(PARCEL_SIZE - 0.2, 0.2, PARCEL_SIZE - 0.2));
      const border = new THREE.LineSegments(
        borderGeo,
        new THREE.LineBasicMaterial({ color: isSel ? 0xffe28a : 0x8be09a, transparent: true, opacity: 0.85 })
      );
      border.position.set(p.cx, 0.14, p.cz);
      expandOverlayGroup.add(border);
    });
    expandOverlayGroup.visible = true;
  }

  function hideExpandOverlays() {
    if (!expandOverlayGroup) return;
    FX.clearGroupDisposing(expandOverlayGroup);
    expandOverlayGroup.visible = false;
  }

  window.TERRAIN = {
    PARCEL_SIZE,
    WALL_STEP,
    MAX_PARCEL,
    DEFAULT_PARCELS,
    heightAt,
    buildTerrain,
    rebuildCourtyard,
    buildCurvedRoad,
    sampleRoadAt,
    sampleRoadTangentAt,
    getRoadSampleByDist,
    getRoadTotalLength,
    getDeparturePath,
    getArmyYardSlot,
    updateArmyYardSigns,
    computeArmyYardLayout,
    getArmyYardLayout: () => armyYardLayout,
    isNearRoad,
    isNearStream,
    tickStream,
    getStreamInfo: () => ({
      present: !!(streamGroup && streamGroup.children.length > 0),
      centerSampleZ: streamZAt(0),
      waterOffsetY: streamWaterTex ? streamWaterTex.offset.y : 0,
      foamOffsetY: streamFoamTex ? streamFoamTex.offset.y : 0,
      childNames: streamGroup ? streamGroup.children.map((c) => c.name) : []
    }),
    parcelOf,
    isInsideTerritory,
    getExpandableParcels,
    setEditGridVisible,
    showExpandOverlays,
    hideExpandOverlays,
    getGroundMesh: () => terrainMesh,
    getExpandOverlayGroup: () => expandOverlayGroup,
    getGateInfo: () => ({ ...currentGateInfo })
  };
})();
