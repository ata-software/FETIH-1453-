// 10 seviyeli Ana Başkent Binası, modüler ızgara sur/kule/kapı sistemi, savunma ekipmanları ve hedef kale üreticisi.
(function () {
  const WALL_STEP = 2;

  const KEEP_INFO = [
    { lv: 1, name: "Beylik Konağı", desc: "Taş temelli, ahşap üst katlı küçük bir beylik konağı.", cost: 0 },
    { lv: 2, name: "Tahkimli Konak", desc: "Güçlendirilmiş taş giriş ve ahşap sundurma.", cost: 600 },
    { lv: 3, name: "İki Katlı Bey Sarayı", desc: "İkinci kat ve belirgin kiremit çatı.", cost: 1100 },
    { lv: 4, name: "Kuleli Hisar Konağı", desc: "Kemerli giriş ve iki küçük köşe kulesi.", cost: 1800 },
    { lv: 5, name: "Merkez Kuleli Kale", desc: "Merkez kulesi ve geniş taş merdivenler.", cost: 2600 },
    { lv: 6, name: "Galerili Beylik Sarayı", desc: "Yan kanatlar ve avluya açılan kemerli galeriler.", cost: 3600 },
    { lv: 7, name: "Yüksek Kuleli Hisar", desc: "Yüksek köşe kuleleri ve işlemeli ana kapı.", cost: 4800 },
    { lv: 8, name: "Katmanlı Taş Saray", desc: "Katmanlı çatılar, balkonlar ve ayrıntılı taş cephe.", cost: 6400 },
    { lv: 9, name: "Anıtsal Başkent Kalesi", desc: "Anıtsal giriş ve yükseltilmiş merkez kulesi.", cost: 8500 },
    { lv: 10, name: "İmparatorluk Başkent Sarayı", desc: "Görkemli merkez yapısı, dengeli kuleleri ve tamamlanmış başkent sarayı.", cost: 11500 }
  ];

  // Yardımcı 3B yapı bileşenleri
  function hipRoof(w, d, h, matKey, x, y, z, parent) {
    FX.initTextures();
    const mat = typeof matKey === "string" ? FX.MAT[matKey] : matKey;
    const rad = Math.max(w, d) * 0.72;
    const geo = new THREE.ConeGeometry(rad, h, 4);
    geo.rotateY(Math.PI / 4);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function coneRoof(r, h, matKey, x, y, z, parent, seg = 12) {
    FX.initTextures();
    const mat = typeof matKey === "string" ? FX.MAT[matKey] : matKey;
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function addArchedPortal(parent, x, y, z, w, h, d, ornate) {
    // Yan taş söveler
    const pw = w * 0.24;
    FX.stoneBox(pw, h, d, "stoneDeep", x - w / 2 + pw / 2, y + h / 2, z, parent, 2.8);
    FX.stoneBox(pw, h, d, "stoneDeep", x + w / 2 - pw / 2, y + h / 2, z, parent, 2.8);
    // Üst kemer taşları (kademeli kemer silueti)
    FX.stoneBox(w + 0.2, 0.36, d + 0.14, "stoneDeep", x, y + h + 0.16, z, parent, 2.8);
    FX.stoneBox(w * 0.78, 0.32, d + 0.2, ornate ? "stonePalace" : "stone", x, y + h + 0.44, z, parent, 2.8);
    // Kilit taşı
    FX.stoneBox(0.36, 0.48, d + 0.28, ornate ? "brass" : "stonePalace", x, y + h + 0.36, z + 0.04, parent, 2.2);
    // Ahşap kapı kanadı
    FX.stoneBox(w - pw * 2 + 0.06, h - 0.06, 0.22, "gateWood", x, y + (h - 0.06) / 2, z - d * 0.12, parent, 2.2);
    if (ornate) {
      // İşlemeli pirinç çerçeve ve kabartma
      FX.stoneBox(w + 0.36, 0.14, d + 0.32, "brass", x, y + h + 0.62, z, parent, 2);
      FX.stoneBox(0.22, h + 0.2, 0.22, "brass", x - w / 2 - 0.06, y + h / 2, z + d / 2, parent, 2);
      FX.stoneBox(0.22, h + 0.2, 0.22, "brass", x + w / 2 + 0.06, y + h / 2, z + d / 2, parent, 2);
    }
  }

  function addWindow(parent, x, y, z, rotY = 0, tall = false) {
    const g = new THREE.Group();
    const h = tall ? 0.95 : 0.56, w = tall ? 0.44 : 0.46;
    FX.stoneBox(w + 0.16, h + 0.14, 0.12, "stoneDeep", 0, 0, 0, g, 2.2);
    FX.stoneBox(w, h, 0.15, "windowGlow", 0, 0, 0.02, g, 2);
    FX.stoneBox(w + 0.22, 0.1, 0.22, "stonePalace", 0, -h / 2 - 0.08, 0.05, g, 2);
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    parent.add(g);
  }

  function addCrenellations(parent, w, d, y, matKey = "stone") {
    const step = 1.05;
    for (let x = -w / 2 + 0.25; x <= w / 2 - 0.2; x += step) {
      FX.stoneBox(0.55, 0.46, 0.34, matKey, x, y + 0.23, d / 2 - 0.17, parent, 2.6);
      FX.stoneBox(0.55, 0.46, 0.34, matKey, x, y + 0.23, -d / 2 + 0.17, parent, 2.6);
    }
    for (let z = -d / 2 + 1.0; z <= d / 2 - 0.9; z += step) {
      FX.stoneBox(0.34, 0.46, 0.55, matKey, -w / 2 + 0.17, y + 0.23, z, parent, 2.6);
      FX.stoneBox(0.34, 0.46, 0.55, matKey, w / 2 - 0.17, y + 0.23, z, parent, 2.6);
    }
  }

  function addStairs(parent, w, h, d, x, y, z) {
    const steps = 5;
    for (let i = 0; i < steps; i++) {
      const f = (i + 1) / steps;
      const sh = h * (1 - i / steps);
      const sd = d / steps;
      FX.stoneBox(w, sh, sd + 0.05, "stoneDeep", x, y + sh / 2, z + i * sd, parent, 3.0);
    }
    // Yan taş korkuluklar
    FX.stoneBox(0.36, h * 0.65, d + 0.2, "stonePalace", x - w / 2 - 0.16, y + h * 0.32, z + d / 2 - 0.15, parent, 2.8);
    FX.stoneBox(0.36, h * 0.65, d + 0.2, "stonePalace", x + w / 2 + 0.16, y + h * 0.32, z + d / 2 - 0.15, parent, 2.8);
  }

  function addCornerTower(parent, x, z, r, h, roofH, matKey = "stone", roofKey = "roof", hasBrass = false) {
    FX.texturedCyl(r * 0.96, r * 1.05, h, matKey, x, h / 2, z, parent, 12);
    // Üst korniş / mazgal halkası
    FX.texturedCyl(r * 1.14, r * 1.04, 0.42, "stoneDeep", x, h + 0.12, z, parent, 12);
    coneRoof(r * 1.24, roofH, roofKey, x, h + 0.3, z, parent, 12);
    if (hasBrass) {
      FX.texturedCyl(0.06, 0.12, 0.65, "brass", x, h + 0.3 + roofH + 0.25, z, parent, 6);
    }
  }

  // ---- 10 seviyeli Ana Başkent Binası oluşturucu (bayrak her seviyede en yüksek noktada!)
  function buildMainKeep(level, flagProfile) {
    FX.initTextures();
    const lv = Math.max(1, Math.min(10, Math.floor(level || 1)));
    const g = new THREE.Group();
    g.name = "mainKeep_lv" + lv;
    let topY = 4.2;

    if (lv === 1) {
      // 1. Taş temelli, ahşap üst katlı küçük bir beylik konağı.
      FX.stoneBox(5.0, 1.15, 4.4, "stone", 0, 0.575, 0, g, 3.2);
      FX.stoneBox(4.5, 1.75, 3.9, "plaster", 0, 1.15 + 0.875, 0, g, 3.0);
      // Ahşap karkas kirişler
      [[-2.22, -1.92], [2.22, -1.92], [-2.22, 1.92], [2.22, 1.92], [0, 1.92]].forEach(([bx, bz]) => {
        FX.stoneBox(0.22, 1.82, 0.22, "darkWood", bx, 2.02, bz, g, 2.4);
      });
      FX.stoneBox(4.72, 0.18, 4.12, "darkWood", 0, 1.18, 0, g, 2.6);
      FX.stoneBox(4.76, 0.22, 4.16, "darkWood", 0, 2.86, 0, g, 2.6);
      // Giriş kapısı ve pencereler
      FX.stoneBox(1.15, 1.55, 0.24, "gateWood", 0, 0.85, 2.18, g, 2.2);
      FX.stoneBox(1.6, 0.22, 0.7, "stoneDeep", 0, 0.11, 2.45, g, 2.4);
      addWindow(g, -1.25, 2.05, 1.98);
      addWindow(g, 1.25, 2.05, 1.98);
      // Kiremit çatı + mahya
      hipRoof(5.4, 4.8, 1.75, "roof", 0, 2.92, 0, g);
      topY = 2.92 + 1.75;
    } else if (lv === 2) {
      // 2. Güçlendirilmiş taş giriş ve ahşap sundurma.
      FX.stoneBox(5.6, 1.6, 4.8, "stone", 0, 0.8, 0, g, 3.4);
      FX.stoneBox(5.1, 1.8, 4.3, "plaster", 0, 2.5, 0, g, 3.0);
      [[-2.5, -2.1], [2.5, -2.1], [-2.5, 2.1], [2.5, 2.1]].forEach(([bx, bz]) => {
        FX.stoneBox(0.24, 1.9, 0.24, "darkWood", bx, 2.5, bz, g, 2.4);
      });
      // Güçlendirilmiş taş giriş çıkması
      FX.stoneBox(2.5, 2.35, 1.55, "stoneDeep", 0, 1.175, 2.65, g, 3.0);
      FX.stoneBox(1.3, 1.65, 0.24, "gateWood", 0, 0.88, 3.4, g, 2.2);
      // Ahşap sundurma (sağ-sol direkler ve eğimli çatı)
      FX.stoneBox(5.4, 0.18, 1.5, "timber", 0, 2.05, 2.95, g, 2.4);
      [-2.35, -1.3, 1.3, 2.35].forEach((px) => {
        FX.stoneBox(0.2, 2.05, 0.2, "darkWood", px, 1.02, 3.55, g, 2.2);
      });
      const porchRoof = FX.stoneBox(5.7, 0.2, 1.85, "roof", 0, 2.32, 3.05, g, 2.6);
      porchRoof.rotation.x = 0.24;
      addWindow(g, -1.5, 2.75, 2.18);
      addWindow(g, 1.5, 2.75, 2.18);
      hipRoof(6.0, 5.2, 2.05, "roof", 0, 3.4, 0, g);
      topY = 3.4 + 2.05;
    } else if (lv === 3) {
      // 3. İkinci kat ve belirgin kiremit çatı.
      FX.stoneBox(6.0, 2.35, 5.2, "stone", 0, 1.175, 0, g, 3.4);
      // İkinci kat (hafif çıkmalı cumbalı üst kat)
      FX.stoneBox(6.5, 2.25, 5.7, "stonePalace", 0, 2.35 + 1.125, 0, g, 3.4);
      FX.stoneBox(6.75, 0.24, 5.95, "darkWood", 0, 2.35, 0, g, 2.8);
      FX.stoneBox(6.85, 0.28, 6.05, "darkWood", 0, 4.62, 0, g, 2.8);
      // Giriş ve pencereler
      addArchedPortal(g, 0, 0, 2.65, 2.1, 1.95, 0.85, false);
      [-2.1, 0, 2.1].forEach((wx) => addWindow(g, wx, 3.5, 2.88, 0, true));
      [-1.5, 1.5].forEach((wz) => {
        addWindow(g, 3.28, 3.5, wz, Math.PI / 2, true);
        addWindow(g, -3.28, 3.5, wz, -Math.PI / 2, true);
      });
      // Belirgin yüksek kiremit çatı + baca
      hipRoof(7.5, 6.7, 2.75, "roof", 0, 4.72, 0, g);
      FX.stoneBox(0.65, 2.1, 0.65, "stoneDeep", 2.1, 6.1, -1.1, g, 2.4);
      topY = 4.72 + 2.75;
    } else if (lv === 4) {
      // 4. Kemerli giriş ve iki küçük köşe kulesi.
      FX.stoneBox(6.4, 4.7, 5.4, "stone", 0, 2.35, 0, g, 3.6);
      FX.stoneBox(6.75, 0.32, 5.75, "stoneDeep", 0, 4.7, 0, g, 3.4);
      addCrenellations(g, 6.75, 5.75, 4.85);
      // Kemerli taş giriş
      addArchedPortal(g, 0, 0, 2.88, 2.5, 2.4, 1.1, false);
      // İki küçük ön köşe kulesi
      addCornerTower(g, -3.35, 2.75, 1.05, 5.6, 1.85, "stoneDeep", "roof", false);
      addCornerTower(g, 3.35, 2.75, 1.05, 5.6, 1.85, "stoneDeep", "roof", false);
      [-1.4, 1.4].forEach((wx) => addWindow(g, wx, 3.4, 2.74, 0, true));
      // Merkez kiremit çatı (köşe kulelerinden yüksek, bayrağın en üst noktası)
      hipRoof(5.8, 5.0, 3.15, "roof", 0, 5.0, 0, g);
      topY = 5.0 + 3.15;
    } else if (lv === 5) {
      // 5. Merkez kulesi ve geniş taş merdivenler.
      // Geniş taş podyum + geniş merdivenler
      FX.stoneBox(7.2, 1.35, 6.0, "stoneDeep", 0, 0.675, -0.2, g, 3.6);
      addStairs(g, 4.4, 1.35, 2.4, 0, 0, 2.85);
      // Ana salon
      FX.stoneBox(6.6, 3.6, 5.4, "stone", 0, 1.35 + 1.8, -0.2, g, 3.6);
      addArchedPortal(g, 0, 1.35, 2.65, 2.4, 2.35, 0.95, false);
      addCrenellations(g, 6.7, 5.5, 4.95);
      addCornerTower(g, -3.3, 2.55, 0.95, 5.9, 1.7, "stone", "roof", false);
      addCornerTower(g, 3.3, 2.55, 0.95, 5.9, 1.7, "stone", "roof", false);
      // Yükselen Merkez Kulesi
      FX.stoneBox(3.7, 4.2, 3.7, "stonePalace", 0, 4.95 + 2.1, -0.2, g, 3.4);
      FX.stoneBox(4.05, 0.34, 4.05, "stoneDeep", 0, 9.15, -0.2, g, 3.2);
      addCrenellations(g, 4.05, 4.05, 9.3, "stonePalace");
      addWindow(g, 0, 7.3, 1.68, 0, true);
      hipRoof(3.9, 3.9, 2.0, "roof", 0, 9.45, -0.2, g);
      topY = 9.45 + 2.0;
    } else if (lv === 6) {
      // 6. Yan kanatlar ve avluya açılan kemerli galeriler.
      FX.stoneBox(6.6, 1.3, 5.6, "stoneDeep", 0, 0.65, -0.4, g, 3.6);
      addStairs(g, 4.0, 1.3, 2.2, 0, 0, 2.5);
      FX.stoneBox(6.0, 3.9, 5.0, "stone", 0, 3.25, -0.4, g, 3.6);
      addArchedPortal(g, 0, 1.3, 2.25, 2.5, 2.45, 0.95, false);
      // Sol ve sağ yan kanatlar + avluya açılan kemerli galeriler
      [-4.6, 4.6].forEach((wx) => {
        // Üst kat kütlesi
        FX.stoneBox(3.2, 2.25, 4.4, "stone", wx, 3.15, 0.1, g, 3.4);
        // Arka dolu duvar
        FX.stoneBox(3.2, 2.1, 1.2, "stoneDeep", wx, 1.05, -1.5, g, 3.2);
        // Ön kemerli galeri sütunları
        [-1.2, 0, 1.2].forEach((cx) => {
          FX.texturedCyl(0.22, 0.26, 2.05, "stonePalace", wx + cx, 1.02, 2.05, g, 8);
        });
        FX.stoneBox(3.3, 0.36, 0.45, "stoneDeep", wx, 2.05, 2.05, g, 2.8);
        hipRoof(3.7, 4.9, 1.55, "roof", wx, 4.3, 0.1, g);
        addWindow(g, wx - 0.65, 3.3, 2.34);
        addWindow(g, wx + 0.65, 3.3, 2.34);
      });
      // Merkez kule
      FX.stoneBox(4.0, 4.8, 4.0, "stonePalace", 0, 5.2 + 2.4, -0.4, g, 3.4);
      addCrenellations(g, 4.2, 4.2, 10.0, "stonePalace");
      addWindow(g, 0, 7.8, 1.64, 0, true);
      hipRoof(4.2, 4.2, 2.15, "roof", 0, 10.1, -0.4, g);
      topY = 10.1 + 2.15;
    } else if (lv === 7) {
      // 7. Yüksek köşe kuleleri ve işlemeli ana kapı.
      FX.stoneBox(7.2, 1.4, 5.8, "stoneDeep", 0, 0.7, -0.3, g, 3.6);
      addStairs(g, 4.4, 1.4, 2.2, 0, 0, 2.7);
      FX.stoneBox(6.8, 4.4, 5.4, "stone", 0, 3.6, -0.3, g, 3.6);
      // Yan kanatlar
      [-4.6, 4.6].forEach((wx) => {
        FX.stoneBox(2.8, 3.9, 4.4, "stone", wx, 1.95, 0, g, 3.4);
        hipRoof(3.3, 4.8, 1.5, "roofDark", wx, 3.9, 0, g);
      });
      // İşlemeli ana kapı
      addArchedPortal(g, 0, 1.4, 2.65, 2.8, 2.85, 1.15, true);
      // 4 Yüksek köşe kulesi
      [[-4.8, 2.4], [4.8, 2.4], [-4.8, -2.5], [4.8, -2.5]].forEach(([tx, tz]) => {
        addCornerTower(g, tx, tz, 1.05, 8.2, 2.5, "stonePalace", "roofDark", true);
      });
      // Merkez kule
      FX.stoneBox(4.2, 5.2, 4.2, "stonePalace", 0, 5.8 + 2.6, -0.3, g, 3.4);
      addCrenellations(g, 4.4, 4.4, 11.0, "stonePalace");
      [-1.0, 1.0].forEach((wx) => addWindow(g, wx, 8.6, 1.84, 0, true));
      hipRoof(4.4, 4.4, 2.35, "roofDark", 0, 11.1, -0.3, g);
      topY = 11.1 + 2.35;
    } else if (lv === 8) {
      // 8. Katmanlı çatılar, balkonlar ve ayrıntılı taş cephe.
      FX.stoneBox(7.8, 1.4, 6.2, "stoneDeep", 0, 0.7, -0.3, g, 3.6);
      addStairs(g, 4.6, 1.4, 2.3, 0, 0, 2.9);
      FX.stoneBox(7.4, 4.6, 5.8, "stonePalace", 0, 3.7, -0.3, g, 3.5);
      // Ayrıntılı taş cephe pilasterleri
      [-3.4, -1.8, 1.8, 3.4].forEach((px) => {
        FX.stoneBox(0.36, 4.7, 0.34, "stoneDeep", px, 3.7, 2.65, g, 2.6);
      });
      addArchedPortal(g, 0, 1.4, 2.75, 2.8, 2.9, 1.2, true);
      // Balkon (üst cephede taş korkuluklu balkon)
      FX.stoneBox(3.6, 0.24, 1.15, "stoneDeep", 0, 4.65, 3.05, g, 2.6);
      FX.stoneBox(3.6, 0.52, 0.14, "stonePalace", 0, 5.02, 3.58, g, 2.4);
      [-1.72, 1.72].forEach((bx) => FX.stoneBox(0.16, 0.52, 1.1, "stonePalace", bx, 5.02, 3.05, g, 2.4));
      // Yan kanatlar + katmanlı çatılar + yan balkonlar
      [-5.1, 5.1].forEach((wx) => {
        FX.stoneBox(3.1, 4.2, 4.8, "stone", wx, 2.1, -0.1, g, 3.4);
        hipRoof(3.8, 5.5, 1.25, "roof", wx, 4.2, -0.1, g);
        FX.stoneBox(2.2, 1.8, 3.2, "stonePalace", wx, 5.3, -0.1, g, 3.2);
        hipRoof(2.8, 3.8, 1.45, "roofDark", wx, 6.2, -0.1, g);
        addWindow(g, wx, 5.3, 1.54, 0, true);
      });
      [[-5.5, 2.4], [5.5, 2.4], [-5.5, -2.6], [5.5, -2.6]].forEach(([tx, tz]) => {
        addCornerTower(g, tx, tz, 1.0, 8.6, 2.4, "stonePalace", "roofDark", true);
      });
      // Katmanlı merkez kulesi
      hipRoof(8.0, 6.4, 1.6, "roof", 0, 6.0, -0.3, g);
      FX.stoneBox(4.5, 4.8, 4.5, "stonePalace", 0, 9.4, -0.3, g, 3.4);
      [-1.2, 0, 1.2].forEach((wx) => addWindow(g, wx, 9.5, 1.98, 0, true));
      hipRoof(5.0, 5.0, 2.55, "roofDark", 0, 11.8, -0.3, g);
      topY = 11.8 + 2.55;
    } else if (lv === 9) {
      // 9. Anıtsal giriş ve yükseltilmiş merkez kulesi.
      FX.stoneBox(8.4, 1.5, 6.4, "stoneDeep", 0, 0.75, -0.4, g, 3.6);
      addStairs(g, 5.0, 1.5, 2.5, 0, 0, 3.0);
      FX.stoneBox(7.8, 5.0, 5.8, "stonePalace", 0, 4.0, -0.4, g, 3.5);
      // Anıtsal giriş (çift sütunlu tak + üçgen alınlık)
      FX.stoneBox(4.4, 5.2, 2.1, "stonePalace", 0, 4.0, 2.65, g, 3.4);
      [-1.75, 1.75].forEach((cx) => {
        FX.texturedCyl(0.32, 0.36, 4.4, "stoneDeep", cx, 3.6, 3.72, g, 10);
      });
      addArchedPortal(g, 0, 1.5, 3.45, 2.9, 3.2, 1.1, true);
      hipRoof(4.9, 2.6, 1.4, "roofDark", 0, 6.6, 2.65, g);
      // Yan saray kanatları
      [-5.5, 5.5].forEach((wx) => {
        FX.stoneBox(3.4, 4.6, 5.0, "stonePalace", wx, 2.3, -0.2, g, 3.4);
        [-1.0, 0, 1.0].forEach((cx) => FX.texturedCyl(0.2, 0.24, 2.2, "stoneDeep", wx + cx, 1.1, 2.25, g, 8));
        hipRoof(4.0, 5.6, 1.7, "roofDark", wx, 4.6, -0.2, g);
      });
      // 4 Köşe kulesi
      [[-5.8, 2.5], [5.8, 2.5], [-5.8, -2.9], [5.8, -2.9]].forEach(([tx, tz]) => {
        addCornerTower(g, tx, tz, 1.08, 9.4, 2.7, "stonePalace", "roofDark", true);
      });
      // Yükseltilmiş görkemli merkez kulesi
      FX.stoneBox(4.6, 6.2, 4.6, "stonePalace", 0, 6.5 + 3.1, -0.4, g, 3.4);
      FX.stoneBox(5.1, 0.4, 5.1, "brass", 0, 12.6, -0.4, g, 3.0);
      addCrenellations(g, 5.0, 5.0, 12.8, "stonePalace");
      [-1.2, 0, 1.2].forEach((wx) => addWindow(g, wx, 10.0, 1.94, 0, true));
      FX.stoneBox(3.2, 2.0, 3.2, "stonePalace", 0, 13.8, -0.4, g, 3.0);
      hipRoof(3.8, 3.8, 2.3, "roofDark", 0, 14.8, -0.4, g);
      topY = 14.8 + 2.3;
    } else {
      // 10. Görkemli merkez yapısı, dengeli kuleleri ve uzaktan tanınan siluetiyle tamamlanmış başkent sarayı.
      // Teraslı kaide ve görkemli merdiven
      FX.stoneBox(10.8, 1.5, 7.2, "stoneDeep", 0, 0.75, -0.4, g, 3.6);
      FX.stoneBox(11.1, 0.22, 7.5, "brass", 0, 1.52, -0.4, g, 3.6);
      addStairs(g, 5.4, 1.5, 2.6, 0, 0, 3.3);
      // Ana saray gövdesi
      FX.stoneBox(8.6, 5.2, 6.2, "stonePalace", 0, 4.1, -0.4, g, 3.4);
      FX.stoneBox(8.9, 0.25, 6.5, "brass", 0, 6.72, -0.4, g, 3.4);
      // Anıtsal başkent taç kapısı
      FX.stoneBox(4.6, 5.5, 2.2, "stonePalace", 0, 4.25, 2.85, g, 3.2);
      [-1.85, 1.85].forEach((cx) => {
        FX.texturedCyl(0.32, 0.36, 4.6, "stonePalace", cx, 3.8, 3.95, g, 10);
        FX.texturedCyl(0.42, 0.36, 0.35, "brass", cx, 6.15, 3.95, g, 10);
      });
      addArchedPortal(g, 0, 1.5, 3.7, 3.0, 3.3, 1.15, true);
      // Taç kapı kubbesi
      const gateDome = new THREE.Mesh(new THREE.SphereGeometry(1.45, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), FX.MAT.roofDark);
      gateDome.position.set(0, 7.0, 2.85); gateDome.castShadow = true; g.add(gateDome);
      // Simetrik kolonadlı saray kanatları + kubbeli köşkler
      [-5.9, 5.9].forEach((wx) => {
        FX.stoneBox(3.6, 4.8, 5.4, "stonePalace", wx, 2.4, -0.3, g, 3.4);
        [-1.2, 0, 1.2].forEach((cx) => FX.texturedCyl(0.22, 0.26, 2.4, "stoneDeep", wx + cx, 1.2, 2.38, g, 8));
        hipRoof(4.1, 5.9, 1.55, "roofDark", wx, 4.8, -0.3, g);
        const wd = new THREE.Mesh(new THREE.SphereGeometry(1.15, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), FX.MAT.brass);
        wd.position.set(wx, 6.2, -0.3); wd.castShadow = true; g.add(wd);
      });
      // 4 Dengeli görkemli başkent kulesi (pirinç alemli)
      [[-6.3, 2.7], [6.3, 2.7], [-6.3, -3.2], [6.3, -3.2]].forEach(([tx, tz]) => {
        addCornerTower(g, tx, tz, 1.15, 10.6, 3.1, "stonePalace", "roofDark", true);
      });
      // İki iç yardımcı kule (siluet dengesi)
      [-3.5, 3.5].forEach((tx) => {
        addCornerTower(g, tx, -3.0, 0.95, 12.2, 2.6, "stonePalace", "roof", true);
      });
      // Merkez İmparatorluk Köşkü + Sekizgen Kasnak + Ana Kubbe + Zirve Feneri
      FX.stoneBox(5.2, 5.4, 5.2, "stonePalace", 0, 6.8 + 2.7, -0.4, g, 3.4);
      [-1.5, 0, 1.5].forEach((wx) => addWindow(g, wx, 9.5, 2.24, 0, true));
      FX.texturedCyl(2.55, 2.75, 2.2, "stonePalace", 0, 13.3, -0.4, g, 8);
      FX.texturedCyl(2.75, 2.75, 0.28, "brass", 0, 14.42, -0.4, g, 8);
      const mainDome = new THREE.Mesh(new THREE.SphereGeometry(2.55, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), FX.MAT.roofDark);
      mainDome.position.set(0, 14.5, -0.4); mainDome.castShadow = true; g.add(mainDome);
      // Zirve feneri ve altın alem kaidesi
      FX.texturedCyl(0.62, 0.78, 1.35, "stonePalace", 0, 17.45, -0.4, g, 8);
      coneRoof(0.86, 1.15, "brass", 0, 18.1, -0.4, g, 8);
      topY = 19.25;
    }

    // ---- Bayrak Direği: Her seviyede yapının EN YÜKSEK noktasına tam oturur!
    const anchorZ = lv >= 5 ? (lv === 5 ? -0.2 : lv === 6 || lv >= 9 ? -0.4 : -0.3) : 0;
    const poleH = 3.8;
    // Zirve soketi (çatıya gömülmez ve havada kalmaz)
    FX.texturedCyl(0.18, 0.24, 0.34, "brass", 0, topY - 0.04, anchorZ, g, 8);
    // Direk gövdesi
    FX.texturedCyl(0.065, 0.085, poleH, "brass", 0, topY + poleH / 2, anchorZ, g, 8);
    // Direk tepesi alemi
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), FX.MAT.brass);
    orb.position.set(0, topY + poleH + 0.1, anchorZ);
    g.add(orb);

    // Dalgalanan bayrak kumaşı (birleştirme dışı — her kare rüzgârla dalgalanır)
    const flagGeo = new THREE.PlaneGeometry(2.7, 1.7, 20, 8);
    if (THREE.DynamicDrawUsage !== undefined) {
      flagGeo.attributes.position.setUsage(THREE.DynamicDrawUsage);
      flagGeo.attributes.normal.setUsage(THREE.DynamicDrawUsage);
    }
    // Bir defa genişlet: dalgalanan uç kamera kenarında erken kırpılmasın.
    flagGeo.computeBoundingSphere();
    flagGeo.boundingSphere.radius += 0.5;
    const flagMat = new THREE.MeshStandardMaterial({
      map: null,
      side: THREE.DoubleSide,
      roughness: 0.9,
      metalness: 0.0
    });
    flagMat.userData = { disposable: true };
    const flagMesh = new THREE.Mesh(flagGeo, flagMat);
    flagMesh.position.set(1.38, topY + poleH - 0.9, anchorZ);
    flagMesh.castShadow = true;
    flagMesh.userData.noMerge = true;
    flagMesh.userData.basePos = new Float32Array(flagGeo.attributes.position.array);
    g.add(flagMesh);

    const setFlag = (prof) => {
      const tex = FX.createFlagTexture(prof, (loaded) => {
        if (flagMat.map && flagMat.map !== loaded && flagMat.map.userData && flagMat.map.userData.disposable) {
          flagMat.map.dispose();
        }
        loaded.userData = { disposable: true };
        flagMat.map = loaded;
        flagMat.needsUpdate = true;
      });
      tex.userData = { disposable: true };
      if (flagMat.map && flagMat.map.userData && flagMat.map.userData.disposable) flagMat.map.dispose();
      flagMat.map = tex;
      flagMat.needsUpdate = true;
    };
    setFlag(flagProfile);

    // Tüm statik taş/kiremit/pirinç parçalarını malzemeye göre birleştir (~5 draw call!)
    FX.mergeStaticChildren(g);

    g.userData = {
      level: lv,
      topY,
      flagAnchor: { x: 0, y: topY, z: anchorZ },
      flagMesh,
      setFlag
    };
    return g;
  }

  // ---- Modüler Sur / Kule / Ana Kapı Sistemi (Bölüm 27.1: seviye başına +%20 doğrusal can artışı!)
  function wallMaxHp(piece) {
    const lv = CFG.clampCombatLevel(piece.level);
    if (typeof CFG !== "undefined" && CFG.wallMaxHpByKind) {
      return CFG.wallMaxHpByKind(piece.kind, lv);
    }
    const base = piece.kind === "gate" ? 360 : piece.kind === "tower" ? 310 : 220;
    return Math.round(base * (1 + 0.2 * (lv - 1)));
  }

  function keepMaxHp(lv) {
    if (typeof CFG !== "undefined" && CFG.keepMaxHp) return CFG.keepMaxHp(lv);
    return Math.round(300 * (1 + 0.2 * (Math.max(1, lv || 1) - 1)));
  }

  function gateOccupiedCells(piece) {
    const gx = piece.gx, gz = piece.gz, rot = ((piece.rot || 0) % 4 + 4) % 4;
    if (rot % 2 === 0) return [[gx - 1, gz], [gx, gz], [gx + 1, gz]];
    return [[gx, gz - 1], [gx, gz], [gx, gz + 1]];
  }

  function pieceOccupiedCells(piece) {
    if (piece.kind === "gate") return gateOccupiedCells(piece);
    return [[piece.gx, piece.gz]];
  }

  function gateDirection(rot) {
    const r = ((rot || 0) % 4 + 4) % 4;
    if (r === 0) return { dirX: 0, dirZ: 1 };  // Güney (+Z)
    if (r === 1) return { dirX: 1, dirZ: 0 };  // Doğu (+X)
    if (r === 2) return { dirX: 0, dirZ: -1 }; // Kuzey (-Z)
    return { dirX: -1, dirZ: 0 };              // Batı (-X)
  }

  function wallHeightForLevel(lv) {
    return 2.8 + Math.min(2.6, (CFG.clampCombatLevel(lv) - 1) * 0.34);
  }

  function buildWallSegmentMesh(piece, occMap, isSelected) {
    FX.initTextures();
    const g = new THREE.Group();
    const lv = CFG.clampCombatLevel(piece.level);
    const H = wallHeightForLevel(lv);
    const wx = piece.gx * WALL_STEP;
    const wz = piece.gz * WALL_STEP;
    const rot = ((piece.rot || 0) % 4 + 4) % 4;
    const breached = !!piece._breached;

    g.position.set(wx, TERRAIN.heightAt(wx, wz), wz);
    g.userData = { wallId: piece.id, wallPiece: piece, parapetY: H };

    const matMain = lv >= 4 ? "stonePalace" : "stone";
    const matTrim = lv >= 3 ? "stoneDeep" : "stoneDeep";

    if (breached) {
      // Yıkılmış sur gediği: askerlerin geçebileceği moloz yığını
      const rand = FX.seeded((piece.gx * 73 + piece.gz * 131 + 17) | 0);
      for (let i = 0; i < 9; i++) {
        const rx = (rand() - 0.5) * 1.6;
        const rz = (rand() - 0.5) * 1.4;
        const s = 0.25 + rand() * 0.36;
        const m = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), FX.MAT.rubble);
        m.position.set(rx, s * 0.45, rz);
        m.rotation.set(rand() * 3, rand() * 3, rand() * 3);
        m.castShadow = true; m.receiveShadow = true;
        g.add(m);
      }
      if (piece.kind === "gate") {
        // Kapı yan ayaklarının kalıntıları
        const pOff = rot % 2 === 0 ? [[-2.4, 0], [2.4, 0]] : [[0, -2.4], [0, 2.4]];
        pOff.forEach(([ox, oz]) => FX.stoneBox(1.3, H * 0.55, 1.3, matTrim, ox, H * 0.275, oz, g, 3.2));
      }
      return g;
    }

    if (piece.kind === "gate") {
      // Ana Kapı: 6 birim genişliğinde kemerli taş kapı kulesi + açılıp kapanan koyu ahşap & dövme demir çift kanat kapı
      const inner = new THREE.Group();
      inner.rotation.y = rot * (Math.PI / 2);
      g.add(inner);

      const GH = H + 1.35;
      // Sol ve sağ kapı kulesi ayakları
      [-2.35, 2.35].forEach((px) => {
        FX.stoneBox(1.45, GH, 1.85, matMain, px, GH / 2, 0, inner, 3.6);
        FX.stoneBox(1.62, 0.34, 2.02, matTrim, px, GH + 0.12, 0, inner, 3.2);
        // Mazgallar
        [-0.45, 0.45].forEach((mx) => {
          FX.stoneBox(0.48, 0.52, 0.36, matMain, px + mx, GH + 0.54, 0.82, inner, 2.6);
          FX.stoneBox(0.48, 0.52, 0.36, matMain, px + mx, GH + 0.54, -0.82, inner, 2.6);
        });
        // Meşale / pirinç başlık
        if (lv >= 2) {
          FX.texturedCyl(0.14, 0.18, 0.42, "brass", px, GH + 0.55, 0, inner, 8);
        }
      });

      // Kemer üst köprüsü + kilit taşı
      const archY = Math.max(2.6, H - 0.15);
      FX.stoneBox(3.5, GH - archY + 0.2, 1.7, matMain, 0, archY + (GH - archY) / 2, 0, inner, 3.6);
      // Kemer omuzları
      FX.stoneBox(0.75, 0.55, 1.82, matTrim, -1.35, archY - 0.18, 0, inner, 2.8);
      FX.stoneBox(0.75, 0.55, 1.82, matTrim, 1.35, archY - 0.18, 0, inner, 2.8);
      FX.stoneBox(0.55, 0.72, 1.94, lv >= 3 ? "brass" : "stonePalace", 0, archY + 0.25, 0.05, inner, 2.4);
      // Üst köprü mazgalları
      [-1.0, 0, 1.0].forEach((mx) => {
        FX.stoneBox(0.52, 0.48, 0.34, matMain, mx, GH + 0.36, 0.72, inner, 2.6);
      });

      // İki kanatlı koyu ahşap + dövme demir kapı (menteşeli, açılabilir — birleştirme dışı!)
      const doorH = archY - 0.12;
      const leafW = 1.62;
      const leftPivot = new THREE.Group();
      leftPivot.userData.noMerge = true;
      leftPivot.position.set(-leafW, 0, 0.12);
      FX.stoneBox(leafW - 0.03, doorH, 0.3, "gateWood", leafW / 2, doorH / 2, 0, leftPivot, 1.8);
      // Dövme demir kapı halkası
      FX.texturedCyl(0.14, 0.14, 0.08, "iron", leafW - 0.32, doorH * 0.45, 0.18, leftPivot, 10).rotation.x = Math.PI / 2;
      inner.add(leftPivot);

      const rightPivot = new THREE.Group();
      rightPivot.userData.noMerge = true;
      rightPivot.position.set(leafW, 0, 0.12);
      FX.stoneBox(leafW - 0.03, doorH, 0.3, "gateWood", -leafW / 2, doorH / 2, 0, rightPivot, 1.8);
      FX.texturedCyl(0.14, 0.14, 0.08, "iron", -leafW + 0.32, doorH * 0.45, 0.18, rightPivot, 10).rotation.x = Math.PI / 2;
      inner.add(rightPivot);

      g.userData.doorLeft = leftPivot;
      g.userData.doorRight = rightPivot;
      g.userData.parapetY = GH + 0.12;
    } else if (piece.kind === "tower") {
      // 4 Yuvarlak Köşe Burcu (Bölüm 5.1, 5.2, 27.3, 28):
      // Topçu (Sur.glb: top + 2 mürettebat) için geniş, güvenli taş sahanlık + avluya inen erişim merdiveni!
      const TH = H + 1.45;
      const rad = 1.92 + Math.min(0.24, (lv - 1) * 0.04);
      FX.texturedCyl(rad * 0.96, rad * 1.06, TH, matMain, 0, TH / 2, 0, g, 14);
      FX.texturedCyl(rad * 1.12, rad * 1.02, 0.36, matTrim, 0, TH + 0.14, 0, g, 14);
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI * 2) / 10;
        const m = FX.stoneBox(0.46, 0.50, 0.32, matMain, Math.cos(a) * (rad * 0.98), TH + 0.55, Math.sin(a) * (rad * 0.98), g, 2.4);
        m.rotation.y = -a + Math.PI / 2;
      }
      FX.texturedCyl(rad * 0.96, rad * 0.96, 0.14, "courtyard", 0, TH + 0.3, 0, g, 14);
      if (lv >= 3) {
        FX.texturedCyl(rad * 1.14, rad * 1.10, 0.16, "brass", 0, TH - 0.08, 0, g, 14);
      }
      // İç avluya bakan taş erişim merdiveni (muhafızlar burca ışınlanmadan buradan yürüyerek çıkar!)
      const inX = wx > 0 ? -1 : 1;
      const inZ = wz > 0 ? -1 : 1;
      const inLen = Math.hypot(inX, inZ) || 1;
      const ux = inX / inLen, uz = inZ / inLen;
      const stairAngle = Math.atan2(ux, uz);
      const steps = 6;
      for (let st = 0; st < steps; st++) {
        const frac = (st + 1) / steps;
        const dist = rad + 0.25 + (steps - st) * 0.42;
        const sh = TH * frac;
        const stepMesh = FX.stoneBox(0.95, sh, 0.48, "stoneDeep", ux * dist, sh / 2, uz * dist, g, 2.4);
        stepMesh.rotation.y = stairAngle;
      }
      g.userData.parapetY = TH + 0.38;
      g.userData.bastionId = piece.bastionId || null;
      g.userData.stairBase = {
        x: wx + ux * (rad + 0.25 + (steps + 1.2) * 0.42),
        z: wz + uz * (rad + 0.25 + (steps + 1.2) * 0.42)
      };
      g.userData.topPos = { x: wx, y: TERRAIN.heightAt(wx, wz) + TH + 0.38, z: wz };
    } else {
      // Modüler Sur Parçası: komşu sur/kule/kapılarla otomatik köşe birleştirme!
      const hasN = occMap.has(`${piece.gx},${piece.gz - 1}`);
      const hasS = occMap.has(`${piece.gx},${piece.gz + 1}`);
      const hasE = occMap.has(`${piece.gx + 1},${piece.gz}`);
      const hasW = occMap.has(`${piece.gx - 1},${piece.gz}`);
      const thick = 1.16 + Math.min(0.28, (lv - 1) * 0.05);
      const isNS = (rot % 2 === 1);
      const isCorner = (hasN || hasS) && (hasE || hasW);

      // Merkez taş gövde + taban subasman
      if (isCorner) {
        // Köşe birleşim burcu — kesintisiz 90° bağlantı
        FX.stoneBox(thick + 0.24, H + 0.18, thick + 0.24, matMain, 0, (H + 0.18) / 2, 0, g, 3.6);
        FX.stoneBox(thick + 0.38, 0.38, thick + 0.38, matTrim, 0, 0.19, 0, g, 3.4);
      } else if (isNS) {
        FX.stoneBox(thick, H, WALL_STEP + 0.04, matMain, 0, H / 2, 0, g, 3.6);
        FX.stoneBox(thick + 0.16, 0.34, WALL_STEP + 0.04, matTrim, 0, 0.17, 0, g, 3.4);
      } else {
        FX.stoneBox(WALL_STEP + 0.04, H, thick, matMain, 0, H / 2, 0, g, 3.6);
        FX.stoneBox(WALL_STEP + 0.04, 0.34, thick + 0.16, matTrim, 0, 0.17, 0, g, 3.4);
      }

      // Komşu kolları tamamla (köşe veya T birleşimlerde boşluk kalmaz!)
      if (isCorner) {
        if (hasN) FX.stoneBox(thick, H, WALL_STEP / 2, matMain, 0, H / 2, -WALL_STEP / 4, g, 3.6);
        if (hasS) FX.stoneBox(thick, H, WALL_STEP / 2, matMain, 0, H / 2, WALL_STEP / 4, g, 3.6);
        if (hasW) FX.stoneBox(WALL_STEP / 2, H, thick, matMain, -WALL_STEP / 4, H / 2, 0, g, 3.6);
        if (hasE) FX.stoneBox(WALL_STEP / 2, H, thick, matMain, WALL_STEP / 4, H / 2, 0, g, 3.6);
      } else {
        // Yön değişmiş tekil parça yanında dikey komşu varsa temiz bağla
        if (!isNS && hasN) FX.stoneBox(thick, H, WALL_STEP / 2, matMain, 0, H / 2, -WALL_STEP / 4, g, 3.6);
        if (!isNS && hasS) FX.stoneBox(thick, H, WALL_STEP / 2, matMain, 0, H / 2, WALL_STEP / 4, g, 3.6);
        if (isNS && hasW) FX.stoneBox(WALL_STEP / 2, H, thick, matMain, -WALL_STEP / 4, H / 2, 0, g, 3.6);
        if (isNS && hasE) FX.stoneBox(WALL_STEP / 2, H, thick, matMain, WALL_STEP / 4, H / 2, 0, g, 3.6);
      }

      // Üst korniş ve dış tarafa bakan mazgallar (yön ayarı görsel olarak net belli olur!)
      const dir = gateDirection(rot);
      const outOff = thick / 2 - 0.14;
      if (isNS) {
        FX.stoneBox(thick + 0.18, 0.22, WALL_STEP + 0.04, matTrim, 0, H + 0.04, 0, g, 3.2);
        [-0.5, 0.5].forEach((mz) => {
          FX.stoneBox(0.32, 0.48, 0.58, matMain, dir.dirX * outOff, H + 0.36, mz, g, 2.6);
        });
      } else {
        FX.stoneBox(WALL_STEP + 0.04, 0.22, thick + 0.18, matTrim, 0, H + 0.04, 0, g, 3.2);
        [-0.5, 0.5].forEach((mx) => {
          FX.stoneBox(0.58, 0.48, 0.32, matMain, mx, H + 0.36, dir.dirZ * outOff, g, 2.6);
        });
      }

      // Seviye 3+ destek payandaları ve pirinç şerit
      if (lv >= 3) {
        if (isNS) FX.stoneBox(0.24, H * 0.65, 0.36, matTrim, dir.dirX * (thick / 2 + 0.08), H * 0.32, 0, g, 2.6);
        else FX.stoneBox(0.36, H * 0.65, 0.24, matTrim, 0, H * 0.32, dir.dirZ * (thick / 2 + 0.08), g, 2.6);
      }
      if (lv >= 5) {
        if (isNS) FX.stoneBox(thick + 0.22, 0.12, WALL_STEP, "brass", 0, H - 0.12, 0, g, 2.8);
        else FX.stoneBox(WALL_STEP, 0.12, thick + 0.22, "brass", 0, H - 0.12, 0, g, 2.8);
      }
      g.userData.parapetY = H + 0.16;
    }

    // Not: Kalıcı 4 köşe burcu muhafızları canlı yürüyen aktörler olarak units.js tarafından çizilir;
    // böylece kışladan merdivenle yürüyüp görev devri yaparlar ve çift kopya oluşmaz!
    return g;
  }

  // Başlangıç kalesi için doğu ordu avlusuna genişletilmiş sur + 4 sabit yuvarlak köşe burcu (Burç 1..4) + ana kapı!
  function createDefaultWalls(wallLevel = 1, gateSide = 0, seedVal = 1) {
    const walls = [];
    let wid = 1;
    const mk = (kind, gx, gz, rot, lv = wallLevel, bastionId = null) => ({
      id: "w_" + (wid++),
      kind,
      gx,
      gz,
      rot,
      level: CFG.clampCombatLevel(lv),
      bastionId,
      defenders: [],
      equip: []
    });
    const RW = -7, RE = 11, RN = -7, RS = 7; // Doğu (+X) sağ iç köşe Ordu Avlusu için genişletildi!
    walls.push(mk("tower", RW, RN, 2, wallLevel, "bastion_1")); // Burç 1 (KB)
    walls.push(mk("tower", RE, RN, 2, wallLevel, "bastion_2")); // Burç 2 (KD)
    walls.push(mk("tower", RW, RS, 0, wallLevel, "bastion_3")); // Burç 3 (GB)
    walls.push(mk("tower", RE, RS, 0, wallLevel, "bastion_4")); // Burç 4 (GD)

    const side = ((gateSide % 4) + 4) % 4;
    if (side === 0) walls.push(mk("gate", 0, RS, 0, wallLevel));
    else if (side === 1) walls.push(mk("gate", RE, 0, 1, wallLevel));
    else if (side === 2) walls.push(mk("gate", 0, RN, 2, wallLevel));
    else walls.push(mk("gate", RW, 0, 3, wallLevel));

    for (let i = RW + 1; i <= RE - 1; i++) {
      if (!(side === 0 && Math.abs(i) <= 1)) walls.push(mk("wall", i, RS, 0, wallLevel));
      if (!(side === 2 && Math.abs(i) <= 1)) walls.push(mk("wall", i, RN, 2, wallLevel));
    }
    for (let j = RN + 1; j <= RS - 1; j++) {
      if (!(side === 1 && Math.abs(j) <= 1)) walls.push(mk("wall", RE, j, 1, wallLevel));
      if (!(side === 3 && Math.abs(j) <= 1)) walls.push(mk("wall", RW, j, 3, wallLevel));
    }
    return walls;
  }

  // Her şehirde tam 4 sabit yuvarlak köşe burcu yuvası (Burç 1..4) garanti et (eski kayıtlar dahil!)
  function ensureFourBastions(city) {
    if (!city) return [];
    const walls = city.walls || [];
    const towers = walls.filter((w) => w.kind === "tower");

    let cornerTowers = [];
    const byBid = new Map();
    for (const tw of towers) {
      if (tw.bastionId && CFG.BASTION_SLOT_IDS.includes(tw.bastionId)) byBid.set(tw.bastionId, tw);
    }
    if (byBid.size === 4) {
      cornerTowers = CFG.BASTION_SLOT_IDS.map((id) => byBid.get(id));
    } else if (towers.length >= 4) {
      const pick = (scoreFn, used) => {
        let best = null, bs = -1e9;
        for (const tw of towers) {
          if (used.has(tw.id)) continue;
          const s = scoreFn(tw);
          if (s > bs) { bs = s; best = tw; }
        }
        if (best) used.add(best.id);
        return best;
      };
      const used = new Set();
      cornerTowers = [
        pick((w) => -w.gx - w.gz, used),
        pick((w) =>  w.gx - w.gz, used),
        pick((w) => -w.gx + w.gz, used),
        pick((w) =>  w.gx + w.gz, used)
      ].filter(Boolean);
      cornerTowers.forEach((tw, i) => { tw.bastionId = CFG.BASTION_SLOT_IDS[i]; });
    } else {
      cornerTowers = towers.slice(0, 4);
      cornerTowers.forEach((tw, i) => { tw.bastionId = CFG.BASTION_SLOT_IDS[i]; });
    }

    if (city.defenseMode !== "manual") city.defenseMode = "auto";
    if (!Array.isArray(city.bastions) || city.bastions.length !== 4) {
      const existing = Array.isArray(city.bastions) ? city.bastions : [];
      city.bastions = CFG.BASTION_SLOT_IDS.map((slotId, idx) => {
        const prev = existing.find((x) => x && x.slotId === slotId) || existing[idx] || null;
        const tw = cornerTowers[idx] || null;
        let initType = prev ? prev.unitType : null;
        let initLv = prev ? prev.level : 1;
        let initUid = prev ? prev.unitId : null;
        if (!initType && tw && Array.isArray(tw.defenders) && tw.defenders.length) {
          const df = tw.defenders.shift();
          const t = df.unitType === "kilic" ? "topcu" : df.unitType;
          if (CFG.BASTION_ALLOWED_TYPES.includes(t)) {
            initType = t;
            initLv = df.level || 1;
            initUid = df.id || ("bg_" + slotId + "_" + idx);
          } else {
            city.ut = city.ut || {};
            city.ut[t] = (city.ut[t] || 0) + 1;
          }
          while (tw.defenders.length) {
            const extra = tw.defenders.shift();
            const et = extra.unitType === "kilic" ? "topcu" : extra.unitType;
            city.ut = city.ut || {};
            city.ut[et] = (city.ut[et] || 0) + 1;
          }
        }
        return {
          slotId,
          label: `Burç ${idx + 1}`,
          wallId: tw ? tw.id : null,
          preferredType: prev && prev.preferredType != null ? prev.preferredType : (city.defenseMode === "manual" ? initType : null),
          unitId: initUid,
          unitType: initType,
          level: CFG.clampCombatLevel(initLv),
          state: initType ? "stationed" : "empty",
          destroyed: false
        };
      });
      for (const w of walls) {
        if (w.kind !== "tower" && Array.isArray(w.defenders) && w.defenders.length) {
          city.ut = city.ut || {};
          while (w.defenders.length) {
            const extra = w.defenders.shift();
            const et = extra.unitType === "kilic" ? "topcu" : extra.unitType;
            city.ut[et] = (city.ut[et] || 0) + 1;
          }
        }
      }
    } else {
      city.bastions.forEach((b, idx) => {
        b.slotId = CFG.BASTION_SLOT_IDS[idx];
        b.label = `Burç ${idx + 1}`;
        if (cornerTowers[idx]) b.wallId = cornerTowers[idx].id;
      });
    }
    return city.bastions;
  }

  function getBastionGeometryInfo(city, slotOrId) {
    const slotId = typeof slotOrId === "string" ? slotOrId : (slotOrId && slotOrId.slotId);
    const slot = (city && city.bastions || []).find((b) => b.slotId === slotId);
    const w = slot && (city.walls || []).find((x) => x.id === slot.wallId || x.bastionId === slotId);
    if (!w) return null;
    const wx = w.gx * WALL_STEP, wz = w.gz * WALL_STEP;
    const H = wallHeightForLevel(w.level || 1);
    const TH = H + 1.45;
    const rad = 1.92 + Math.min(0.24, (CFG.clampCombatLevel(w.level) - 1) * 0.04);
    const inX = wx > 0 ? -1 : 1, inZ = wz > 0 ? -1 : 1;
    const inLen = Math.hypot(inX, inZ) || 1;
    const ux = inX / inLen, uz = inZ / inLen;
    const groundY = TERRAIN.heightAt(wx, wz);
    return {
      slot,
      wall: w,
      x: wx,
      z: wz,
      rad,
      topY: groundY + TH + 0.38,
      outYaw: Math.atan2(-ux, -uz),
      stairFoot: { x: wx + ux * (rad + 3.4), z: wz + uz * (rad + 3.4), y: groundY },
      stairTop: { x: wx + ux * (rad * 0.45), z: wz + uz * (rad * 0.45), y: groundY + TH + 0.38 }
    };
  }

  const _bBox = new THREE.Box3();
  const _bHit = new THREE.Vector3();
  function pickBastionByRay(raycaster, city) {
    if (!city) return null;
    ensureFourBastions(city);
    let best = null, bestDist = 1e9;
    for (const slot of city.bastions) {
      const info = getBastionGeometryInfo(city, slot.slotId);
      if (!info || info.wall._breached || info.wall.breached) continue;
      const r = info.rad + 0.45;
      _bBox.min.set(info.x - r, TERRAIN.heightAt(info.x, info.z), info.z - r);
      _bBox.max.set(info.x + r, info.topY + 1.2, info.z + r);
      const pt = raycaster.ray.intersectBox(_bBox, _bHit);
      if (pt) {
        const d = raycaster.ray.origin.distanceTo(pt);
        if (d < bestDist) { bestDist = d; best = info; }
      }
    }
    return best;
  }

  function findMainGateInfo(walls) {
    const gate = (walls || []).find((w) => w.kind === "gate");
    if (!gate) return { x: 0, z: 14, dirX: 0, dirZ: 1, rot: 0, piece: null };
    const d = gateDirection(gate.rot);
    return {
      x: gate.gx * WALL_STEP,
      z: gate.gz * WALL_STEP,
      dirX: d.dirX,
      dirZ: d.dirZ,
      rot: gate.rot,
      piece: gate
    };
  }

  function buildOccupancyMap(walls, excludeId = null) {
    const m = new Map();
    for (const w of walls || []) {
      if (excludeId && w.id === excludeId) continue;
      for (const [cx, cz] of pieceOccupiedCells(w)) {
        m.set(`${cx},${cz}`, w);
      }
    }
    return m;
  }

  // Şehir kimliğine göre deterministik hedef kale veya oyuncu kalesi oluşturma
  function hashKey(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h || 1337;
  }

  function computeInitialCityGold(place) {
    if (!place) return 6000;
    const pop = place.pop || 50000;
    const base = 3000 + Math.round(Math.pow(pop, 0.54) * 9.5);
    const capBonus = place.cap ? 5000 : 0;
    return Math.round((base + capBonus) / 100) * 100;
  }

  // Bölüm 6.1 & 27.2: Rakip kalenin ana kale seviyesine göre C-30..C arası gerçek başlangıç garnizonu (kapasite <= C, 4 burç muhafızı dahil!)
  function generateRivalStartingArmy(keepLv, kl, rand) {
    const C = CFG.keepLevelInfo(keepLv).cap;
    // Bölüm 8 & 16: Rakip başlangıç garnizonu %95–100 kapasite doluluğunda ve yalnızca kilidi açılmış birliklerden!
    const targetMin = Math.max(10, Math.floor(C * 0.95));
    const targetN = targetMin + Math.floor(rand() * Math.max(1, C - targetMin + 1)); // [0.95C, C]
    const ut = { piyade: 0, okcu: 0, mizrak: 0, topcu: 0, atli: 0, tufek: 0, agir: 0 };

    let extraCapBudget = Math.max(0, C - targetN);
    const tryAdd = (type, maxWant) => {
      const cap = CFG.UNIT_CAP[type] || 1;
      const unlockLv = (typeof UT !== "undefined" && UT[type]) ? UT[type].lv : 1;
      if (unlockLv > kl || maxWant <= 0) return;
      const extraPerUnit = Math.max(0, cap - 1);
      const afford = extraPerUnit > 0 ? Math.floor(extraCapBudget / extraPerUnit) : maxWant;
      const add = Math.min(maxWant, afford);
      if (add > 0) {
        ut[type] += add;
        extraCapBudget -= add * extraPerUnit;
      }
    };

    const compRoll = rand();
    if (kl >= 7 && compRoll > 0.35) tryAdd("topcu", Math.min(5, Math.floor(2 + rand() * 3)));
    if (kl >= 6) tryAdd("agir", Math.floor(2 + rand() * 6));
    if (kl >= 5) tryAdd("tufek", Math.floor(3 + rand() * 8));
    if (kl >= 4) tryAdd("atli", Math.floor(2 + rand() * 8));
    if (kl >= 3) tryAdd("mizrak", Math.floor(4 + rand() * 14));

    const usedUnits = Object.values(ut).reduce((a, b) => a + b, 0);
    const usedCap = Object.entries(ut).reduce((s, [k, v]) => s + v * (CFG.UNIT_CAP[k] || 1), 0);
    const remCap = Math.max(0, C - usedCap);
    const remUnits = Math.min(remCap, Math.max(0, targetN - usedUnits));
    const hasOkcu = kl >= 2;
    const archShare = hasOkcu ? Math.min(remUnits, Math.max(4, Math.round(remUnits * (0.30 + rand() * 0.18)))) : 0;
    const footShare = Math.max(0, remUnits - archShare);
    if (hasOkcu) ut.okcu += archShare;
    ut.piyade += footShare;
    return ut;
  }

  function pickRivalStartLevel(rand, forcedBucket) {
    const r = forcedBucket != null ? forcedBucket : rand();
    if (r < 0.40) return 1 + Math.floor(rand() * 3); // 1..3
    if (r < 0.80) return 4 + Math.floor(rand() * 4); // 4..7
    return 8 + Math.floor(rand() * 3);               // 8..10
  }

  function createCityState(cityKey, place, opts = {}) {
    const worldSeed = opts.worldSeed || (typeof S !== "undefined" && S && S.worldSeed) || 1453;
    const h = hashKey(String(cityKey || "default") + "|" + worldSeed);
    const rand = FX.seeded(h);
    const isPlayerStart = !!opts.isPlayerStart;
    const lvl = isPlayerStart
      ? 1
      : (opts.forcedLevel != null ? CFG.clampCombatLevel(opts.forcedLevel) : pickRivalStartLevel(rand, opts.levelBucket));
    const wallLvl = isPlayerStart ? 1 : Math.max(1, lvl - (rand() > 0.72 ? 1 : 0));
    const maxKlByKeep = typeof CFG !== "undefined"
      ? (CFG.BARRACKS_UNLOCKS.filter((x) => x.reqKeep <= lvl).pop()?.kl || 1)
      : Math.min(7, lvl);
    // Bölüm 7 & 8: Oyuncu başlangıcında kışla ve yardımcı binalar YOK (kl=0, b=[]); rakipler kendi kalelerinin üst sınırına yakın güçte başlar!
    const kl = isPlayerStart ? 0 : (opts.previewMode ? Math.max(0, opts.kl || 0) : maxKlByKeep);
    const gateSide = 0;
    const walls = createDefaultWalls(wallLvl, gateSide, isPlayerStart ? 1 : h);
    const buildings = isPlayerStart ? [] : [{ t: "kisla", x: 5.8, z: -8.6, left: 0 }];

    const unitLevels = {};
    const allTypes = ["piyade", "okcu", "mizrak", "atli", "tufek", "agir", "topcu"];
    for (const t of allTypes) {
      unitLevels[t] = isPlayerStart ? 1 : Math.max(1, lvl - (rand() > 0.68 ? 1 : 0));
    }

    const pop = CFG.keepLevelInfo(lvl).pop;
    const city = {
      lvl,
      kl,
      wallTier: wallLvl,
      keepHp: keepMaxHp(lvl),
      pop,
      taxElapsed: 0,
      ownerId: isPlayerStart ? "player" : (opts.ownerId || "neutral"),
      defenseMode: "auto",
      bastions: null,
      walls,
      wallInventory: [],
      equipInventory: [],
      expandedParcels: [...TERRAIN.DEFAULT_PARCELS],
      removedTrees: [],
      b: buildings,
      ut: isPlayerStart ? (opts.initialUt || { piyade: 0, okcu: 0 }) : generateRivalStartingArmy(lvl, kl, rand),
      unitLevels,
      trainQueue: [],
      treasury: { altin: 0 },
      gatePrefOpen: false,
      seed: h
    };

    ensureFourBastions(city);
    if (!isPlayerStart) {
      let bUid = 1;
      for (const slot of city.bastions) {
        for (const t of CFG.BASTION_AUTO_PRIORITY) {
          if ((city.ut[t] || 0) > 0) {
            city.ut[t]--;
            slot.unitType = t;
            slot.level = unitLevels[t] || 1;
            slot.unitId = "bg_" + (h % 9999) + "_" + (bUid++);
            slot.state = "stationed";
            break;
          }
        }
      }
    } else {
      let bUid = 1;
      for (const slot of city.bastions) {
        if ((city.ut.okcu || 0) > 0) {
          city.ut.okcu--;
          slot.unitType = "okcu";
          slot.level = 1;
          slot.unitId = "bg_p_" + (bUid++);
          slot.state = "stationed";
        }
      }
    }

    if (isPlayerStart) {
      city.treasury = { altin: CFG.ECONOMY.playerStartGold };
    } else {
      const gPower = CFG.computeArmyPower(city.ut, unitLevels, city.bastions);
      city.treasury = { altin: CFG.computeRivalStartTreasury(lvl, pop, gPower) };
    }
    return city;
  }

  // Bölüm 27: Ana kale binasının gerçek merkez ve odak yüksekliği (kamera odak/dönüş/yakınlaştırma merkezi)
  function getKeepCenter(cityOrLv) {
    const lv = typeof cityOrLv === "number" ? cityOrLv : ((cityOrLv && cityOrLv.lvl) || 1);
    return {
      x: 0,
      z: -0.35,
      y: 1.55 + Math.min(2.6, Math.max(0, lv - 1) * 0.24)
    };
  }

  window.CASTLE = {
    WALL_STEP,
    KEEP_INFO,
    getKeepCenter,
    buildMainKeep,
    buildWallSegmentMesh,
    createDefaultWalls,
    ensureFourBastions,
    getBastionGeometryInfo,
    pickBastionByRay,
    createCityState,
    generateRivalStartingArmy,
    pickRivalStartLevel,
    findMainGateInfo,
    buildOccupancyMap,
    pieceOccupiedCells,
    gateDirection,
    wallMaxHp,
    keepMaxHp,
    wallHeightForLevel,
    hashKey,
    computeInitialCityGold
  };
})();
