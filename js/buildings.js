// Dokulu, mimari derinlikli kale içi binalar (Kışla + eski kayıtlardaki yardımcı binalar).
function mk(t, lvl = 1) {
  FX.initTextures();
  const g = new THREE.Group();
  const X = (w, h, d, c, x, y, z) => box(w, h, d, c, x, y, z, g);
  const Y = (r1, r2, h, c, x, y, z, sg = 10) => cyl(r1, r2, h, c, x, y, z, g, sg);
  const roof = (w, d, h, matKey, y, ox = 0, oz = 0) => {
    const rad = 0.74 * Math.max(w, d);
    const geo = new THREE.ConeGeometry(rad, h, 4);
    geo.rotateY(Math.PI / 4);
    const m = new THREE.Mesh(geo, FX.MAT[matKey] || FX.MAT.roof);
    m.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
    m.position.set(ox, y + h / 2, oz);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const fence = (w, d) => {
    for (let i = -w / 2; i <= w / 2 + 0.1; i += 1.1) {
      FX.stoneBox(0.12, 0.72, 0.12, "darkWood", i, 0.36, -d / 2, g, 2);
      FX.stoneBox(0.12, 0.72, 0.12, "darkWood", i, 0.36, d / 2, g, 2);
    }
    FX.stoneBox(w, 0.09, 0.08, "timber", 0, 0.56, -d / 2, g, 2);
    FX.stoneBox(w, 0.09, 0.08, "timber", 0, 0.56, d / 2, g, 2);
  };
  const pc = (typeof S !== "undefined" && S && S.p && S.p.color) ? S.p.color : "#8c1d2c";

  if (t === "kisla") {
    const lv = Math.max(1, lvl || 1);
    const hBonus = Math.min(1.2, (lv - 1) * 0.24);
    // Taş kaide ve ana kışla gövdesi (sıcak kum beji kesme taş)
    FX.stoneBox(4.8, 0.45, 3.6, "stoneDeep", 0, 0.225, 0, g, 3.4);
    FX.stoneBox(4.4, 2.25 + hBonus, 3.2, lv >= 4 ? "stonePalace" : "stone", 0, 0.45 + (2.25 + hBonus) / 2, 0, g, 3.4);
    // Saçak ve mat kiremit çatı
    const topY = 0.45 + 2.25 + hBonus;
    FX.stoneBox(4.85, 0.22, 3.65, "darkWood", 0, topY + 0.08, 0, g, 2.6);
    roof(5.1, 3.9, 1.55, lv >= 3 ? "roofDark" : "roof", topY + 0.18);
    // Kemerli kışla kapısı (koyu ahşap + dövme demir)
    FX.stoneBox(1.55, 1.72, 0.38, "stoneDeep", 0, 1.28, 1.62, g, 2.6);
    FX.stoneBox(1.12, 1.48, 0.22, "gateWood", 0, 1.16, 1.78, g, 2.0);
    // Pencereler
    [-1.45, 1.45].forEach((wx) => {
      FX.stoneBox(0.56, 0.52, 0.14, "stoneDeep", wx, 1.85, 1.62, g, 2);
      FX.stoneBox(0.42, 0.38, 0.16, "windowGlow", wx, 1.85, 1.64, g, 2);
    });
    // Seviye 2+ gözetleme küçük kulesi / sancak direği
    if (lv >= 2) {
      FX.stoneBox(1.4, topY + 1.1, 1.4, "stoneDeep", -1.9, (topY + 1.1) / 2, -1.2, g, 3.0);
      roof(1.75, 1.75, 1.0, "roofDark", topY + 1.1, -1.9, -1.2);
    }
    // Kural 2.1: Kale sahnesinde bayrak YALNIZCA ana kale binasında bulunur; kışlada sancak/flama eklenmez.
    // Talim alanı (korkuluk, talim kuklası ve mızraklık)
    FX.stoneBox(0.09, 1.35, 0.09, "darkWood", -2.35, 0.675, 2.5, g, 2);
    FX.stoneBox(0.85, 0.11, 0.11, "darkWood", -2.35, 1.08, 2.5, g, 2);
    FX.texturedCyl(0.2, 0.22, 0.34, "timber", -2.35, 1.38, 2.5, g, 6);
    FX.stoneBox(1.3, 0.82, 0.22, "darkWood", 2.2, 0.45, 2.45, g, 2);
    for (let i = 0; i < 4; i++) {
      FX.texturedCyl(0.025, 0.025, 1.45, "iron", 1.75 + i * 0.28, 1.1, 2.45, g, 5);
    }
    g.userData.smoke = null;
    FX.mergeStaticChildren(g);
    return g;
  }

  if (t === "ev") {
    FX.stoneBox(2.4, 0.4, 2.4, "stoneDeep", 0, 0.2, 0, g, 2.6);
    FX.stoneBox(2.05, 1.35, 2.05, "plaster", 0, 1.08, 0, g, 2.6);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, z]) => FX.stoneBox(0.14, 1.38, 0.14, "darkWood", x, 1.08, z, g, 2));
    FX.stoneBox(2.15, 0.14, 2.15, "darkWood", 0, 1.76, 0, g, 2);
    FX.stoneBox(0.54, 0.92, 0.08, "gateWood", 0, 0.85, 1.04, g, 1.8);
    roof(2.75, 2.75, 1.25, "roof", 1.8);
    FX.stoneBox(0.36, 1.0, 0.36, "stoneDeep", 0.6, 2.6, 0.4, g, 2);
    g.userData.smoke = { x: 0.6, y: 3.1, z: 0.4 };
  } else if (t === "ciftlik") {
    FX.stoneBox(4.4, 0.1, 4.4, "dirt", 0, 0.05, 0, g, 3);
    for (let r = -1; r <= 1; r++) for (let i = -3; i <= 3; i++) X(0.24, 0.58 + (Math.abs(i + r) % 3) * 0.1, 0.24, 0xcfae4b, i * 0.5, 0.38, r * 1.15);
    fence(4.5, 4.5);
  } else if (t === "oduncu") {
    FX.stoneBox(2.5, 1.35, 2.1, "timber", 0, 0.68, 0, g, 2.4);
    roof(2.9, 2.5, 1.0, "roofDark", 1.36);
    FX.stoneBox(0.55, 0.95, 0.08, "gateWood", 0, 0.5, 1.06, g, 2);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 3 - r; i++) Y(0.24, 0.24, 1.4, 0x8a6436, -1.9 + r * 0.2 + i * 0.5, 0.28 + r * 0.44, -0.6, 7).rotation.z = Math.PI / 2;
  } else if (t === "tasocagi") {
    FX.stoneBox(2.8, 0.45, 2.8, "stoneDeep", 0, 0.22, 0, g, 2.8);
    FX.stoneBox(1.8, 1.5, 1.4, "stone", 0.5, 1.05, 0.4, g, 2.6);
    FX.stoneBox(1.2, 1.05, 1.2, "stoneDeep", -0.85, 0.78, -0.55, g, 2.6);
  } else if (t === "pazar") {
    [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]].forEach(([x, z]) => FX.stoneBox(0.16, 2.0, 0.16, "darkWood", x, 1, z, g, 2));
    for (let i = 0; i < 8; i++) X(0.5, 0.08, 3.8, i % 2 ? 0xe8dcc2 : 0x99342c, -1.75 + i * 0.5, 2.08 - Math.abs(3.5 - i) * 0.02, 0);
    FX.stoneBox(3, 0.62, 1, "timber", 0, 0.31, -1.1, g, 2);
  } else if (t === "demirci") {
    FX.stoneBox(2.9, 1.45, 2.3, "stoneDeep", 0, 0.72, 0, g, 2.6);
    roof(3.2, 2.6, 0.95, "roofDark", 1.48);
    FX.texturedCyl(0.32, 0.38, 1.8, "stoneDeep", 0.9, 2.3, -0.6, g, 6);
    FX.stoneBox(0.55, 0.55, 0.55, "iron", -0.6, 0.55, 1.35, g, 2);
    g.userData.smoke = { x: 0.9, y: 3.2, z: -0.6 };
  } else if (t === "ahir") {
    FX.stoneBox(3.9, 1.4, 2.5, "timber", 0, 0.7, 0, g, 2.6);
    roof(4.3, 2.9, 1.3, "roof", 1.42);
    FX.stoneBox(1.05, 1.1, 0.08, "gateWood", -0.9, 0.6, 1.26, g, 2);
    FX.stoneBox(1.05, 1.1, 0.08, "gateWood", 0.9, 0.6, 1.26, g, 2);
  }
  FX.mergeStaticChildren(g);
  return g;
}
