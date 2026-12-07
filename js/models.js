// GLB 3B karakter ve birlik yükleyicisi: tekil yükleme, paylaşılan istek, sahne sürüm koruması,
// paylaşımlı geometri/malzeme + bağımsız iskelet/AnimationMixer ve durum-tabanlı klip yöneticisi.
(function () {
  const UNIT_GLB = {
    piyade: "models/units/Hisar.glb",
    okcu:   "models/units/Yel.glb",
    mizrak: "models/units/Doruk.glb",
    topcu:  "models/units/Sur.glb",
    atli:   "models/units/Bora.glb",
    tufek:  "models/units/Sarp.glb",
    agir:   "models/units/Zirh.glb"
  };

  const CIVILIAN_GLB = [
    { id: "deniz_cirak",   person: "Deniz", url: "models/civilians/Deniz-Cirak.glb" },
    { id: "deniz_ulak",    person: "Deniz", url: "models/civilians/Deniz-Ulak.glb" },
    { id: "yusuf_usta",    person: "Yusuf", url: "models/civilians/Yusuf-Usta.glb" },
    { id: "yusuf_tuccar",  person: "Yusuf", url: "models/civilians/Yusuf-Tuccar.glb" },
    { id: "elif_dokumaci", person: "Elif",  url: "models/civilians/Elif-Dokumaci.glb" },
    { id: "elif_gezinti",  person: "Elif",  url: "models/civilians/Elif-Gezinti.glb" }
  ];

  // Şehir ve kişi kimliğiyle sabit, 6 kıyafeti dengeli dağıtan seçim!
  function pickCivilianVariant(cityKey, residentIdx) {
    const h = typeof CASTLE !== "undefined" && CASTLE.hashKey ? CASTLE.hashKey(String(cityKey || "default")) : 1453;
    const rand = FX.seeded(h ^ 0x9e3779b9);
    const perm = [0, 1, 2, 3, 4, 5];
    for (let i = perm.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = perm[i]; perm[i] = perm[j]; perm[j] = tmp;
    }
    const idx = perm[((residentIdx % 6) + 6) % 6];
    return CIVILIAN_GLB[idx];
  }

  let loader = null;
  function getLoader() {
    if (!loader && typeof THREE !== "undefined" && THREE.GLTFLoader) {
      loader = new THREE.GLTFLoader();
    }
    return loader;
  }

  const loadedCache = new Map(); // url -> { scene, animations, clipMap }
  const inflight = new Map();    // url -> Promise
  const failedUrls = new Set();
  const loadCounts = new Map();  // Teşhis: her dosyanın yalnızca 1 kez istendiğini doğrular

  let sceneGen = 1;
  const activeActors = new Set(); // { holder, root, mixer, clipMap, actions, currentClip, currentAction, oneShotRem, gen, url }
  const staggeredQueue = []; // Kalabalık avlu yüklemelerinde kare başına dengeli GLB ekleme kuyruğu!

  function normalizeSharedMaterial(m, hasVertCol, isSkinned) {
    if (!m) return m;
    m.userData = m.userData || {};
    m.userData.shared = true;
    if (hasVertCol) m.vertexColors = true;
    if (isSkinned) m.skinning = true;
    // Orijinal kıyafet/renkleri koru; yüksek metalness veya eksik renk yüzünden siyaha düşmeyi engelle
    if (m.color && hasVertCol) {
      const lum = m.color.r + m.color.g + m.color.b;
      if (lum < 0.05) m.color.setHex(0xffffff);
    }
    if (typeof m.metalness === "number") m.metalness = Math.min(m.metalness, 0.28);
    if (typeof m.roughness === "number") m.roughness = Math.max(m.roughness, 0.45);
    ["map", "emissiveMap"].forEach((tk) => {
      if (m[tk]) {
        m[tk].userData = m[tk].userData || {};
        m[tk].userData.shared = true;
        if (THREE.sRGBEncoding) m[tk].encoding = THREE.sRGBEncoding;
        m[tk].needsUpdate = true;
      }
    });
    ["normalMap", "roughnessMap", "metalnessMap", "aoMap"].forEach((tk) => {
      if (m[tk]) {
        m[tk].userData = m[tk].userData || {};
        m[tk].userData.shared = true;
      }
    });
    m.needsUpdate = true;
    return m;
  }

  function loadGLB(url) {
    if (!url) return Promise.resolve(null);
    if (loadedCache.has(url)) return Promise.resolve(loadedCache.get(url));
    if (failedUrls.has(url)) return Promise.resolve(null);
    if (inflight.has(url)) return inflight.get(url);

    const ldr = getLoader();
    if (!ldr) return Promise.resolve(null);

    loadCounts.set(url, (loadCounts.get(url) || 0) + 1);
    const p = new Promise((resolve) => {
      ldr.load(
        url,
        async (gltf) => {
          const root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
          if (!root) {
            inflight.delete(url);
            failedUrls.add(url);
            resolve(null);
            return;
          }
          // Paylaşılan geometri, dokular ve malzemeleri doğrula/normalleştir — siyah model ve yanlış disposal sorunlarını kökten engelle!
          let anySkinned = false;
          const vertColMatNames = new Set();
          root.traverse((o) => {
            if (o.isMesh) {
              o.castShadow = true;
              o.receiveShadow = true;
              if (o.isSkinnedMesh) {
                o.frustumCulled = false;
                anySkinned = true;
              }
              const geo = o.geometry;
              if (geo) {
                geo.userData = geo.userData || {};
                geo.userData.shared = true;
                // Bölüm 1 ACİL DÜZELTME: Uint16/Uint8 normalized VEC4 COLOR_0 -> evrensel Float32 VEC3!
                const colAttr = geo.attributes && geo.attributes.color;
                if (colAttr && (colAttr.normalized || colAttr.itemSize !== 3 || !(colAttr.array instanceof Float32Array))) {
                  const cnt = colAttr.count;
                  const out = new Float32Array(cnt * 3);
                  const arr = colAttr.array;
                  const stride = colAttr.itemSize || 3;
                  const inv = colAttr.normalized
                    ? (arr instanceof Uint16Array ? 1 / 65535 : arr instanceof Uint8Array ? 1 / 255 : 1)
                    : 1;
                  for (let i = 0; i < cnt; i++) {
                    out[i * 3]     = Math.max(0, Math.min(1, arr[i * stride] * inv));
                    out[i * 3 + 1] = Math.max(0, Math.min(1, arr[i * stride + 1] * inv));
                    out[i * 3 + 2] = Math.max(0, Math.min(1, arr[i * stride + 2] * inv));
                  }
                  geo.setAttribute("color", new THREE.BufferAttribute(out, 3, false));
                }
                if (!geo.attributes.normal) {
                  geo.computeVertexNormals();
                }
              }
              const hasVertCol = !!(geo && geo.attributes && geo.attributes.color);
              const mats = Array.isArray(o.material) ? o.material : [o.material];
              mats.forEach((m) => {
                if (hasVertCol && m && m.name) vertColMatNames.add(m.name);
                normalizeSharedMaterial(m, hasVertCol, o.isSkinnedMesh);
              });
            }
          });

          // KHR_materials_variants önbelleği (yalnızca varyant tanımlı GLB'ler için, ör. Kurt.glb -> "Boz" ve "Koyu")
          const variantMaterials = new Map();
          const parser = gltf.parser;
          const jsonMats = parser && parser.json && Array.isArray(parser.json.materials) ? parser.json.materials : null;
          const varExt = parser && parser.json && parser.json.extensions && parser.json.extensions.KHR_materials_variants;
          const variantNames = new Set((varExt && Array.isArray(varExt.variants) ? varExt.variants : []).map((v) => v && v.name).filter(Boolean));
          if (variantNames.size && jsonMats && typeof parser.getDependency === "function") {
            const tasks = [];
            for (let mi = 0; mi < jsonMats.length; mi++) {
              const jm = jsonMats[mi];
              if (!jm || !jm.name || !variantNames.has(jm.name)) continue;
              tasks.push(
                parser.getDependency("material", mi).then((mat) => {
                  if (mat) {
                    normalizeSharedMaterial(mat, vertColMatNames.has(jm.name), anySkinned);
                    variantMaterials.set(jm.name, mat);
                  }
                }).catch(() => {})
              );
            }
            if (tasks.length) await Promise.all(tasks);
          }

          inflight.delete(url);
          const clipMap = new Map();
          for (const clip of gltf.animations || []) {
            if (clip && clip.name) clipMap.set(clip.name, clip);
          }
          const asset = { scene: root, animations: gltf.animations || [], clipMap, variantMaterials, url };
          loadedCache.set(url, asset);
          resolve(asset);
        },
        undefined,
        () => {
          inflight.delete(url);
          failedUrls.add(url);
          resolve(null);
        }
      );
    });
    inflight.set(url, p);
    return p;
  }

  function cloneAssetScene(asset, liteShadow = false) {
    let clone;
    if (THREE.SkeletonUtils && typeof THREE.SkeletonUtils.clone === "function") {
      clone = THREE.SkeletonUtils.clone(asset.scene);
    } else {
      clone = asset.scene.clone(true);
    }
    // Geometri ve malzeme paylaşımını garantile, animasyonlu SkinnedMesh kırpılmasını ve materyal kaybını önle
    let meshIdx = 0;
    clone.traverse((o) => {
      if (o.isMesh) {
        const keepShadow = !liteShadow || meshIdx === 0;
        o.castShadow = keepShadow;
        o.receiveShadow = !liteShadow;
        meshIdx++;
        if (o.isSkinnedMesh) o.frustumCulled = false;
        const hasVertCol = !!(o.geometry && o.geometry.attributes && o.geometry.attributes.color);
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => {
          if (!m) return;
          if (hasVertCol && !m.vertexColors) { m.vertexColors = true; m.needsUpdate = true; }
          if (o.isSkinnedMesh && !m.skinning) { m.skinning = true; m.needsUpdate = true; }
        });
      }
    });
    return clone;
  }

  // Büyük savaşlar için (150+ / 680v680) gerçek GLB model geometrisi ve orijinal vertex renkleriyle statik LOD paketi (asla siyah veya silindir değil!)
  const staticLodCache = new Map();
  function getStaticLodPrototype(unitType) {
    const url = UNIT_GLB[unitType];
    if (!url) return null;
    if (staticLodCache.has(unitType)) return staticLodCache.get(unitType);
    const asset = loadedCache.get(url);
    if (!asset || !asset.scene) return null;
    let srcMesh = null;
    asset.scene.updateMatrixWorld(true);
    asset.scene.traverse((o) => { if (!srcMesh && o.isMesh && o.geometry) srcMesh = o; });
    if (!srcMesh) return null;

    const geo = srcMesh.geometry.clone();
    // Skinning özniteliklerini kaldırıp statik pozda InstancedMesh'e uygun hale getir (orijinal renk/normal/geometri korunur!)
    geo.deleteAttribute("skinIndex");
    geo.deleteAttribute("skinWeight");
    if (srcMesh.matrixWorld && !srcMesh.matrixWorld.equals(new THREE.Matrix4())) {
      geo.applyMatrix4(srcMesh.matrixWorld);
    }
    geo.userData = { shared: true };

    const srcMat = Array.isArray(srcMesh.material) ? srcMesh.material[0] : srcMesh.material;
    const mat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      vertexColors: !!(geo.attributes && geo.attributes.color),
      map: srcMat && srcMat.map ? srcMat.map : null
    });
    mat.userData = { shared: true };
    const proto = { geometry: geo, material: mat };
    staticLodCache.set(unitType, proto);
    return proto;
  }

  function resolveClipName(clipMap, desired) {
    if (!clipMap || !clipMap.size) return null;
    if (clipMap.has(desired)) return desired;
    // Güvenli yedek zinciri
    const fallbacks = {
      Run: ["Gallop", "March", "Walk", "Idle"],
      Walk: ["March", "Trot", "Idle"],
      March: ["Walk", "Run", "Idle"],
      Gallop: ["Charge", "Trot", "Run", "Walk", "Idle"],
      Charge: ["Gallop", "Run", "Trot", "Walk", "Idle"],
      Trot: ["Walk", "Gallop", "Idle"],
      Slash: ["Thrust", "Fire", "Shoot", "Idle"],
      Thrust: ["Slash", "Fire", "Idle"],
      Shoot: ["Fire", "Aim", "Idle"],
      Fire: ["Shoot", "Prepare", "Aim", "Idle"],
      Aim: ["Prepare", "Idle"],
      Prepare: ["Aim", "Idle"],
      Greet: ["Talk", "Idle"],
      Talk: ["Greet", "Idle"],
      Block: ["Guard", "Brace", "Idle"],
      Guard: ["Block", "Brace", "Idle"],
      Brace: ["Block", "Guard", "Idle"],
      Hit: ["Idle"]
    };
    const list = fallbacks[desired] || ["Idle"];
    for (const c of list) if (clipMap.has(c)) return c;
    return clipMap.keys().next().value || null;
  }

  function setClip(holder, desiredName, opts = {}) {
    if (!holder || !holder.userData) return false;
    holder.userData.desiredClip = desiredName;
    const actor = holder.userData.glbActor;
    if (!actor) return false;

    const isOneShot = !!opts.oneShot;
    const force = !!opts.force;

    // Tek seferlik saldırı/selam/uyku geçiş klibi oynarken normal yürüyüş/bekleme klibiyle hemen ezme
    if (!isOneShot && !force && (actor.oneShotRem || 0) > 0) {
      return false;
    }

    const actual = resolveClipName(actor.clipMap, desiredName);
    if (!actual) return false;

    // Aynı klip zaten oynuyorsa baştan oynatma! (Etkin one-shot klip devam ederken de sıfırlanmaz)
    if (!force && actor.currentClip === actual) {
      if (!isOneShot) {
        if (opts.timeScale != null && actor.currentAction) actor.currentAction.timeScale = opts.timeScale;
        return true;
      }
      if ((actor.oneShotRem || 0) > 0) return true;
    }

    let action = actor.actions.get(actual);
    if (!action) {
      const clip = actor.clipMap.get(actual);
      action = actor.mixer.clipAction(clip);
      actor.actions.set(actual, action);
    }

    const fadeSec = opts.fade != null ? opts.fade : 0.14;
    if (isOneShot) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      const dur = (action.getClip().duration || 0.7) / (opts.timeScale || 1);
      actor.oneShotRem = Math.min(2.8, dur * 0.94);
    } else {
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.clampWhenFinished = false;
      actor.oneShotRem = 0;
    }
    action.timeScale = opts.timeScale || 1;
    if (opts.startTimeOffset != null && !actor.actionsInitialized) {
      action.time = opts.startTimeOffset % Math.max(0.1, action.getClip().duration || 1);
    }
    actor.actionsInitialized = true;

    if (actor.currentAction && actor.currentAction !== action) {
      action.reset().play();
      actor.currentAction.crossFadeTo(action, fadeSec, false);
    } else {
      action.reset().play();
    }
    actor.currentClip = actual;
    actor.currentAction = action;
    return true;
  }

  function attachAsset(holder, asset, opts = {}) {
    if (!holder || !asset) return null;

    // İstenen varyant materyali (ve varsa gerekli tüm varyantlar) hazır olmadan görünür yapma; eksik materyali asla varsayılanla geçiştirme!
    let variantMat = null;
    if (opts.materialVariant) {
      const vm = asset.variantMaterials;
      if (Array.isArray(opts.requireVariants)) {
        for (const reqName of opts.requireVariants) {
          if (!vm || !vm.has(reqName)) return null;
        }
      }
      variantMat = vm && vm.get(opts.materialVariant);
      if (!variantMat) return null;
    }

    const useLiteShadow = !!opts.liteShadow || activeActors.size >= 16;
    const clone = cloneAssetScene(asset, useLiteShadow);
    const scale = opts.scale != null ? opts.scale : 1.0;
    clone.scale.setScalar(scale);

    if (variantMat) {
      clone.traverse((o) => {
        if (o.isMesh) {
          if (o.isSkinnedMesh) variantMat.skinning = true;
          o.material = variantMat;
        }
      });
    }

    // Varsa yedek prosedürel görünümü gizle ve kaldır (yalnızca tek görünüm!)
    if (holder.userData.fallback) {
      holder.remove(holder.userData.fallback);
      holder.userData.fallback = null;
    }

    holder.add(clone);
    const mixer = new THREE.AnimationMixer(clone);
    const actor = {
      holder,
      root: clone,
      mixer,
      clipMap: asset.clipMap,
      actions: new Map(),
      currentClip: null,
      currentAction: null,
      oneShotRem: 0,
      gen: opts.gen != null ? opts.gen : sceneGen,
      url: asset.url,
      materialVariant: opts.materialVariant || null
    };
    holder.userData.glbActor = actor;
    holder.userData.isGlb = true;
    holder.userData.glbUrl = asset.url;
    holder.userData.materialVariant = opts.materialVariant || null;
    if (opts.hideUntilReady) holder.visible = true;
    activeActors.add(actor);

    const initClip = holder.userData.desiredClip || opts.initialClip || "Idle";
    setClip(holder, initClip, { force: true, fade: 0.01, startTimeOffset: opts.startTimeOffset, timeScale: opts.timeScale });
    return actor;
  }

  function attachToHolder(holder, url, opts = {}) {
    if (!holder || !url) return;
    const myGen = sceneGen;
    holder.userData.desiredClip = opts.initialClip || "Idle";
    holder.userData.glbTargetUrl = url;
    if (opts.hideUntilReady) holder.visible = false;

    if (loadedCache.has(url)) {
      if (opts.staggered) {
        staggeredQueue.push({ holder, asset: loadedCache.get(url), opts: { ...opts, gen: myGen }, gen: myGen });
        return;
      }
      attachAsset(holder, loadedCache.get(url), { ...opts, gen: myGen });
      return;
    }

    loadGLB(url).then((asset) => {
      // Sahne kapandıysa veya değiştirildiyse eski sahneye EKLEME!
      if (!asset || myGen !== sceneGen || !holder.parent) return;
      if (holder.userData.isGlb) return;
      attachAsset(holder, asset, { ...opts, gen: myGen });
    });
  }

  function disposeActor(actor) {
    if (!actor) return;
    actor.mixer.stopAllAction();
    actor.mixer.uncacheRoot(actor.root);
    // Three.js SkinnedMesh.skeleton.boneTexture her iskelet kopyasında GPU DataTexture üretir; sızmasını önle!
    if (actor.root) {
      actor.root.traverse((o) => {
        if (o.isSkinnedMesh && o.skeleton && o.skeleton.boneTexture) {
          o.skeleton.boneTexture.dispose();
          o.skeleton.boneTexture = null;
        }
      });
    }
    activeActors.delete(actor);
  }

  function releaseHolder(holder) {
    if (!holder || !holder.userData || !holder.userData.glbActor) return;
    const actor = holder.userData.glbActor;
    disposeActor(actor);
    holder.userData.glbActor = null;
    holder.userData.isGlb = false;
  }

  function releaseSubtree(group) {
    if (!group) return;
    group.traverse((o) => {
      if (o.userData && o.userData.glbActor) releaseHolder(o);
    });
  }

  function bumpSceneGen() {
    sceneGen++;
    staggeredQueue.length = 0;
    for (const actor of [...activeActors]) {
      disposeActor(actor);
      if (actor.holder && actor.holder.userData) {
        actor.holder.userData.glbActor = null;
        actor.holder.userData.isGlb = false;
      }
    }
    return sceneGen;
  }

  function tick(dt) {
    if (staggeredQueue.length) {
      let attached = 0;
      while (staggeredQueue.length && attached < 2) {
        const job = staggeredQueue.shift();
        if (job.gen !== sceneGen || !job.holder || !job.holder.parent || job.holder.userData.isGlb) continue;
        attachAsset(job.holder, job.asset, job.opts);
        attached++;
      }
    }
    if (!activeActors.size) return;
    for (const actor of activeActors) {
      if (!actor.holder || !actor.holder.parent) {
        disposeActor(actor);
        continue;
      }
      if (actor.oneShotRem > 0) actor.oneShotRem = Math.max(0, actor.oneShotRem - dt);
      actor.mixer.update(dt);
    }
  }

  function preloadAll() {
    const urls = [
      ...Object.values(UNIT_GLB),
      ...CIVILIAN_GLB.map((c) => c.url),
      "models/animals/Kurt.glb",
      "models/animals/Geyik.glb",
      "models/animals/Sincap.glb"
    ];
    return Promise.all(urls.map((u) => loadGLB(u)));
  }

  function getStats() {
    return {
      sceneGen,
      cachedCount: loadedCache.size,
      failedCount: failedUrls.size,
      activeMixers: activeActors.size,
      loadCounts: Object.fromEntries(loadCounts.entries())
    };
  }

  window.MODELS = {
    UNIT_GLB,
    CIVILIAN_GLB,
    pickCivilianVariant,
    loadGLB,
    attachToHolder,
    setClip,
    releaseHolder,
    releaseSubtree,
    bumpSceneGen,
    tick,
    preloadAll,
    getStats,
    isLoaded: (url) => loadedCache.has(url),
    isOneShotActive: (holder) => {
      const a = holder && holder.userData && holder.userData.glbActor;
      return !!(a && a.oneShotRem > 0);
    },
    getClipDuration: (holder, name) => {
      const a = holder && holder.userData && holder.userData.glbActor;
      const c = a && a.clipMap && a.clipMap.get(name);
      return c ? (c.duration || 0.7) : 0.7;
    }
  };
})();
