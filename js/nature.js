// InstancedMesh tabanlı tek tek seçilip kaldırılabilen doğal ağaçlar, kayalar, çalılar ve baca dumanı.
const SMK = [];

(function () {
  const treeGroup = new THREE.Group();
  const decorGroup = new THREE.Group();
  let treeHighlight = null;
  let selectableTrees = []; // [{ id, x, z, y, radius, scale, kind, ph, removed, instances: [...] }]
  let rockObstacles = [];   // [{ x, z, r }]
  let wildlifeRocks = [], wildlifeObstacleVersion = 0;
  let swayItems = []; // [{ im, idx, x, y, z, ox, oy, oz, sx, sy, sz, ph, tree }]
  let activeIMs = [];
  let initialized = false;

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3e23, roughness: 0.94, metalness: 0.0 });
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x2b5420, roughness: 0.92, flatShading: true });
  const icoGeo = new THREE.IcosahedronGeometry(1.0, 0);
  icoGeo.userData = { shared: true };

  const dummy = new THREE.Object3D();
  const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);

  const ENV_MODEL_DEFS = {
    agac_01: { url: "models/env/F1453_Agac_01.glb", baseScale: 1.0, isTree: true },
    agac_02: { url: "models/env/F1453_Agac_02.glb", baseScale: 1.0, isTree: true },
    kaya: { url: "models/env/F1453_Kaya_Dokulu.glb", baseScale: 1.0, isTree: false },
  };
  const envTemplates = {};
  let envLoadPromise = null;
  let lastBuildArgs = null;

  // GLB yaprak renklerini yükleme sırasında bir kez düzenle; kahverengi gövdeyi koru.
  function gradeTreeColors(geo) {
    const c = geo.attributes.color;
    if (!c || c.itemSize < 3) return;
    const arr = c.array;
    const max = c.normalized && arr instanceof Uint8Array ? 255
      : c.normalized && arr instanceof Uint16Array ? 65535 : 1;
    const out = new Float32Array(c.count * 3);
    for (let i = 0; i < c.count; i++) {
      const p = i * c.itemSize;
      const r = arr[p] / max, g = arr[p + 1] / max, b = arr[p + 2] / max;
      const leaf = g > r * 1.05 && g > b * 1.10;
      out[i * 3] = leaf ? r * 0.644 : r;
      out[i * 3 + 1] = leaf ? g * 0.7912 : g;
      out[i * 3 + 2] = leaf ? b * 0.6624 : b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(out, 3));
  }

  function ensureEnvModelsLoaded() {
    if (envLoadPromise) return envLoadPromise;
    const Loader = THREE.GLTFLoader || (window.THREE && window.THREE.GLTFLoader);
    if (!Loader) return Promise.resolve();
    const loader = new Loader();
    envLoadPromise = Promise.all(
      Object.entries(ENV_MODEL_DEFS).map(([key, def]) =>
        new Promise((resolve) => {
          loader.load(
            def.url,
            (gltf) => {
              const parts = [];
              gltf.scene.updateMatrixWorld(true);
              gltf.scene.traverse((obj) => {
                if (obj.isMesh && obj.geometry) {
                  const geo = obj.geometry.clone();
                  geo.applyMatrix4(obj.matrixWorld);
                  geo.userData = { shared: true };
                  if (def.isTree) gradeTreeColors(geo);
                  const mat = obj.material;
                  // GLB materyali şablonda bir defa ayarlanır; tüm kopyalar paylaşır.
                  if (!def.isTree && mat && mat.color) mat.color.multiplyScalar(0.85);
                  if (mat && mat.alphaMap) {
                    mat.alphaTest = 0.45;
                    mat.transparent = false;
                    mat.side = THREE.DoubleSide;
                  }
                  parts.push({ geo, mat });
                }
              });
              envTemplates[key] = parts;
              resolve();
            },
            undefined,
            () => resolve()
          );
        })
      )
    ).then(() => {
      if (lastBuildArgs) {
        const { city, sc } = lastBuildArgs;
        lastBuildArgs = null;
        rebuildNature(city, sc);
      }
    });
    return envLoadPromise;
  }

  function ensureScene(sc) {
    if (initialized) return;
    initialized = true;
    sc.add(treeGroup);
    sc.add(decorGroup);

    const ringGeo = new THREE.RingGeometry(1.5, 1.95, 24);
    ringGeo.rotateX(-Math.PI / 2);
    ringGeo.userData = { shared: true };
    treeHighlight = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0xf4c855, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    treeHighlight.visible = false;
    sc.add(treeHighlight);

    const smkGeo = new THREE.SphereGeometry(0.32, 6, 5);
    smkGeo.userData = { shared: true };
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(
        smkGeo,
        new THREE.MeshBasicMaterial({ color: 0xe4dfd4, transparent: true, opacity: 0.38, depthWrite: false })
      );
      m.userData.l = i / 24;
      m.visible = false;
      sc.add(m);
      SMK.push(m);
    }
  }

  function rebuildNature(city, sc) {
    ensureScene(sc || scene);
    FX.clearGroupDisposing(treeGroup);
    FX.clearGroupDisposing(decorGroup);
    selectableTrees = [];
    rockObstacles = [];
    wildlifeRocks = []; wildlifeObstacleVersion++;
    swayItems = [];
    activeIMs = [];
    if (treeHighlight) treeHighlight.visible = false;

    const seed = (city && city.seed) || 1453;
    const rand = FX.seeded(seed ^ 0x5a3c91);
    const removed = new Set((city && city.removedTrees) || []);
    const walls = (city && city.walls) || [];

    // Kale gerçek dış sınırını hesapla (genişletilmiş doğu ordu avlusu dahil!)
    let cMinX = -16.5, cMaxX = 24.5, cMinZ = -16.5, cMaxZ = 16.5;
    if (walls.length) {
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const w of walls) {
        const wx = w.gx * CASTLE.WALL_STEP, wz = w.gz * CASTLE.WALL_STEP;
        if (wx < x0) x0 = wx; if (wx > x1) x1 = wx;
        if (wz < z0) z0 = wz; if (wz > z1) z1 = wz;
      }
      if (x0 < x1 && z0 < z1) {
        cMinX = x0 - 2.8; cMaxX = x1 + 2.8;
        cMinZ = z0 - 2.8; cMaxZ = z1 + 2.8;
      }
    }
    const insideCastlePad = (x, z) => x > cMinX && x < cMaxX && z > cMinZ && z < cMaxZ;

    const overlapsWall = (x, z) => {
      for (const w of walls) {
        const wx = w.gx * CASTLE.WALL_STEP, wz = w.gz * CASTLE.WALL_STEP;
        const pad = w.kind === "gate" ? 4.2 : 2.6;
        if (Math.abs(x - wx) < pad && Math.abs(z - wz) < pad) return true;
      }
      return false;
    };

    const placedCoords = [];
    const tooClose = (x, z, minD) => placedCoords.some(([px, pz]) => Math.hypot(px - x, pz - z) < minD);
    const gi = TERRAIN.getGateInfo();

    // 1. Seçilebilir ağaç verilerini üret (%40 azaltılmış: 78 -> 47)
    const specs = [];
    for (let n = 0; n < 47; n++) {
      let x = 0, z = 0, ok = false;
      for (let tries = 0; tries < 28; tries++) {
        if (n < 13) {
          const ang = rand() * Math.PI * 2;
          const dist = 17.5 + rand() * 17.5;
          x = Math.cos(ang) * dist;
          z = Math.sin(ang) * dist;
        } else {
          x = (rand() - 0.5) * 145;
          z = (rand() - 0.5) * 145;
        }
        if (insideCastlePad(x, z)) continue;
        if (TERRAIN.isNearRoad(x, z, 6.2)) continue;
        if (TERRAIN.isNearStream && TERRAIN.isNearStream(x, z, 5.6)) continue;
        if (Math.hypot(x - (gi.x + gi.dirX * 5), z - (gi.z + gi.dirZ * 5)) < 8.0) continue;
        if (overlapsWall(x, z)) continue;
        if (tooClose(x, z, 5.2)) continue;
        ok = true;
        break;
      }
      if (!ok) continue;
      placedCoords.push([x, z]);

      const id = "tr_" + n;
      const kind = rand() < 0.5 ? "agac_01" : "agac_02";
      const scale = 0.85 + rand() * 0.45;
      const rotY = rand() * Math.PI * 2;

      if (removed.has(id)) continue;
      specs.push({ id, x, z, y: TERRAIN.heightAt(x, z), kind, scale, rotY });
    }

    // 2. Yeni statik ağaç modellerini InstancedMesh ile yerleştir (animasyonsuz, paylaşılan geometri/materyal)
    if (!envTemplates.agac_01 || !envTemplates.agac_02 || !envTemplates.kaya) {
      lastBuildArgs = { city, sc: sc || scene };
      ensureEnvModelsLoaded();
      return;
    }

    const addInstancedGroup = (modelKey, items, targetGroup, onPlaced) => {
      const parts = envTemplates[modelKey];
      if (!parts || !parts.length || !items.length) return [];
      const baseScale = ENV_MODEL_DEFS[modelKey].baseScale;
      const ims = parts.map(({ geo, mat }) => {
        const im = new THREE.InstancedMesh(geo, mat, items.length);
        im.castShadow = false;
        im.receiveShadow = false;
        im.frustumCulled = true;
        targetGroup.add(im);
        return im;
      });
      items.forEach((it, idx) => {
        const s = it.scale * baseScale;
        dummy.position.set(it.x, it.y + (it.yOff || 0), it.z);
        dummy.rotation.set(it.rx || 0, it.rotY || 0, it.rz || 0);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        for (const im of ims) im.setMatrixAt(idx, dummy.matrix);
        if (onPlaced) onPlaced(it, ims, idx);
      });
      for (const im of ims) im.instanceMatrix.needsUpdate = true;
      return ims;
    };

    const agac01Specs = specs.filter((s) => s.kind === "agac_01");
    const agac02Specs = specs.filter((s) => s.kind === "agac_02");
    const onTreePlaced = (sp, ims, idx) => {
      selectableTrees.push({
        id: sp.id, x: sp.x, z: sp.z, y: sp.y,
        radius: 1.55 * sp.scale, scale: sp.scale, kind: sp.kind,
        removed: false,
        instances: ims.map((im) => ({ im, idx }))
      });
    };
    addInstancedGroup("agac_01", agac01Specs, treeGroup, onTreePlaced);
    addInstancedGroup("agac_02", agac02Specs, treeGroup, onTreePlaced);

    // 3. Kayalar (tek dokulu GLB, 1.00x / 0.75x / 0.55x ölçekler), çalılar ve uzak orman
    const rockCount = 57, bushCount = 110, farTreeCount = 50;
    const rockScales = [1.0, 0.75, 0.55];
    const kayaItems = [];
    for (let i = 0; i < rockCount * 2 && kayaItems.length < rockCount; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 21 + rand() * 140;
      const x = Math.cos(ang) * dist, z = Math.sin(ang) * dist;
      if (TERRAIN.isNearStream && TERRAIN.isNearStream(x, z, 5.2)) continue;
      if (insideCastlePad(x, z) || TERRAIN.isNearRoad(x, z, 3.6)) continue;
      const y = TERRAIN.heightAt(x, z);
      const s = rockScales[kayaItems.length % rockScales.length];
      kayaItems.push({ x, z, y, scale: s, rotY: rand() * Math.PI * 2 });
      if (Math.abs(x) < 56 && Math.abs(z) < 56) wildlifeRocks.push({ x, z, r: s * 1.30 });
      if (Math.abs(x) < 56 && Math.abs(z) < 56 && s >= 0.75) {
        rockObstacles.push({ x, z, r: s * 0.95 });
      }
    }
    addInstancedGroup("kaya", kayaItems, decorGroup);

    const bushIM = new THREE.InstancedMesh(icoGeo, bushMat, bushCount);
    bushIM.receiveShadow = true;
    let bi = 0;
    for (let i = 0; i < bushCount * 2 && bi < bushCount; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 20 + rand() * 125;
      const x = Math.cos(ang) * dist, z = Math.sin(ang) * dist;
      if (TERRAIN.isNearStream && TERRAIN.isNearStream(x, z, 5.2)) continue;
      if (insideCastlePad(x, z) || TERRAIN.isNearRoad(x, z, 3.4)) continue;
      const y = TERRAIN.heightAt(x, z);
      const s = 0.5 + rand() * 0.75;
      dummy.position.set(x, y + s * 0.35, z);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.scale.set(s * 1.15, s * 0.72, s);
      dummy.updateMatrix();
      bushIM.setMatrixAt(bi++, dummy.matrix);
    }
    bushIM.count = bi;
    decorGroup.add(bushIM);

    const farAgac01 = [], farAgac02 = [];
    for (let i = 0; i < farTreeCount * 2 && (farAgac01.length + farAgac02.length) < farTreeCount; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 80 + rand() * 145;
      const x = Math.cos(ang) * dist, z = Math.sin(ang) * dist;
      if (TERRAIN.isNearStream && TERRAIN.isNearStream(x, z, 5.2)) continue;
      const y = TERRAIN.heightAt(x, z);
      const s = 1.0 + rand() * 0.7;
      const item = { x, z, y, scale: s, rotY: rand() * Math.PI * 2 };
      if (rand() < 0.5) farAgac01.push(item); else farAgac02.push(item);
    }
    addInstancedGroup("agac_01", farAgac01, decorGroup);
    addInstancedGroup("agac_02", farAgac02, decorGroup);
  }

  // Hızlı matematiksel ışın-silindir kesişimi ile tekil ağaç seçimi (sıfır ekstra collider mesh!)
  function pickTree(raycaster) {
    const o = raycaster.ray.origin;
    const d = raycaster.ray.direction;
    let best = null, bestT = 1e9;
    for (let i = 0; i < selectableTrees.length; i++) {
      const tr = selectableTrees[i];
      if (tr.removed) continue;
      const h = 4.8 * tr.scale;
      const r = 1.45 * tr.scale;
      // Işının (tr.x, tr.y+h*0.45, tr.z) merkezine en yakın noktası
      const cy = tr.y + h * 0.45;
      const vx = tr.x - o.x, vy = cy - o.y, vz = tr.z - o.z;
      const t = vx * d.x + vy * d.y + vz * d.z;
      if (t <= 0 || t >= bestT) continue;
      const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t;
      if (py < tr.y - 0.5 || py > tr.y + h + 0.8) continue;
      const horiz = Math.hypot(px - tr.x, pz - tr.z);
      if (horiz <= r) {
        bestT = t;
        best = tr;
      }
    }
    return best;
  }

  function removeTree(city, treeId) {
    const idx = selectableTrees.findIndex((t) => t.id === treeId);
    if (idx >= 0) {
      const tObj = selectableTrees[idx];
      tObj.removed = true;
      for (const inst of tObj.instances) {
        inst.im.setMatrixAt(inst.idx, zeroMat);
        inst.im.instanceMatrix.needsUpdate = true;
      }
      selectableTrees.splice(idx, 1);
      wildlifeObstacleVersion++;
    }
    if (city) {
      city.removedTrees = city.removedTrees || [];
      if (!city.removedTrees.includes(treeId)) city.removedTrees.push(treeId);
    }
    if (treeHighlight) treeHighlight.visible = false;
  }

  function highlightTree(treeId) {
    if (!treeHighlight) return;
    if (!treeId) { treeHighlight.visible = false; return; }
    const tObj = selectableTrees.find((t) => t.id === treeId);
    if (!tObj) { treeHighlight.visible = false; return; }
    treeHighlight.position.set(tObj.x, tObj.y + 0.14, tObj.z);
    treeHighlight.visible = true;
  }

  function hasTreeAt(x, z, pad = 1.75) {
    for (let i = 0; i < selectableTrees.length; i++) {
      const t = selectableTrees[i];
      if (t.removed) continue;
      if (Math.hypot(t.x - x, t.z - z) < pad + t.radius * 0.45) return t;
    }
    return null;
  }

  // Rüzgâr sallanması (~30Hz akıcı güncelleme: GPU matris yükünü yarıya indirir)
  function swayTrees() {
    // Statik dekor: rüzgâr veya her kare güncelleme yok
  }

  function getObstacles() {
    const out = [];
    for (let i = 0; i < selectableTrees.length; i++) {
      const t = selectableTrees[i];
      if (!t.removed) out.push({ x: t.x, z: t.z, r: Math.max(0.55, 0.45 * t.scale) });
    }
    for (let i = 0; i < rockObstacles.length; i++) out.push(rockObstacles[i]);
    return out;
  }

  // Kapı dışındaki ağaçlık bölgedeki aktif ağaçlar (sincap yaşam alanı!)
  function getWoodedTreesNearGate() {
    const gi = TERRAIN.getGateInfo();
    const out = [];
    for (let i = 0; i < selectableTrees.length; i++) {
      const t = selectableTrees[i];
      if (t.removed) continue;
      const d = Math.hypot(t.x - (gi.x + gi.dirX * 16), t.z - (gi.z + gi.dirZ * 16));
      if (d < 28) out.push(t);
    }
    return out.length >= 3 ? out : selectableTrees.filter((t) => !t.removed).slice(0, 12);
  }

  window.NATURE = {
    rebuild: rebuildNature,
    pickTree,
    removeTree,
    highlightTree,
    hasTreeAt,
    getObstacles,
    getWildlifeObstacleVersion: () => wildlifeObstacleVersion,
    getWildlifeObstacles: () => selectableTrees.filter(t => !t.removed).map(t => ({ x: t.x, z: t.z, r: Math.max(0.55, 0.45 * t.scale) })).concat(wildlifeRocks),
    getWoodedTreesNearGate,
    sway: swayTrees,
    getTreeGroup: () => treeGroup,
    getTrees: () => selectableTrees
  };
})();

function buildNature() {
  if (typeof NATURE !== "undefined" && typeof scene !== "undefined") {
    NATURE.rebuild(null, scene);
  }
}

function swayTrees(t) {
  if (typeof NATURE !== "undefined") NATURE.sway(t);
}

const _smokeSources = [];
let _smokeCacheLen = -1;
function smokeTick(dt) {
  if (typeof bgrp === "undefined") return;
  if (_smokeCacheLen !== bgrp.children.length) {
    _smokeSources.length = 0;
    for (let i = 0; i < bgrp.children.length; i++) {
      const ch = bgrp.children[i];
      if (ch.userData && ch.userData.smoke) _smokeSources.push(ch);
    }
    _smokeCacheLen = bgrp.children.length;
  }
  const nSrc = _smokeSources.length;
  if (!nSrc) return;
  for (let i = 0; i < SMK.length; i++) {
    const m = SMK[i];
    m.userData.l += dt * 0.3;
    if (m.userData.l >= 1 || !m.userData.g || !m.userData.g.parent) {
      m.userData.l %= 1;
      m.userData.g = _smokeSources[(i + Math.floor(Math.random() * nSrc)) % nSrc];
    }
    const g = m.userData.g;
    if (!g || g.scale.y < 1) { m.visible = false; continue; }
    const l = m.userData.l, s = g.userData.smoke;
    m.visible = true;
    m.position.set(g.position.x + s.x + l * 0.8, s.y + l * 3.5, g.position.z + s.z);
    m.scale.setScalar(0.4 + l * 1.6);
    m.material.opacity = 0.42 * (1 - l);
  }
}
