// Prosedürel PBR-benzeri dokular, dünya-ölçekli UV yardımcıları ve bayrak üreteci.
(function () {
  function seeded(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return [c, c.getContext("2d")];
  }

  function toTex(canvas, repeatX = 1, repeatY = 1, srgb = true) {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.anisotropy = 4;
    if (srgb && THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
    t.needsUpdate = true;
    return t;
  }

  // 1. Sıcak kum beji ve açık bal tonlarında kesme taş (color + bump)
  function genStonePair(palette, mortar, seedVal) {
    const W = 512, H = 512, r = seeded(seedVal);
    const [cc, cg] = makeCanvas(W, H);
    const [bc, bg] = makeCanvas(W, H);
    cg.fillStyle = mortar;
    cg.fillRect(0, 0, W, H);
    bg.fillStyle = "#262626";
    bg.fillRect(0, 0, W, H);

    const rows = 10;
    const rowH = H / rows;
    for (let row = 0; row < rows; row++) {
      const y = row * rowH;
      const offset = (row % 2) * 44 + Math.floor((r() - 0.5) * 14);
      let x = -offset;
      const cols = [];
      while (x < W + 100) {
        const bw = 64 + Math.floor(r() * 48);
        cols.push([x, bw]);
        x += bw;
      }
      for (const [bx, bw] of cols) {
        const col = palette[Math.floor(r() * palette.length)];
        const m = 3;
        const rx = bx + m, ry = y + m, rw = bw - m * 2, rh = rowH - m * 2;
        const drawBlock = (dx) => {
          const px = rx + dx;
          if (px + rw < 0 || px > W) return;
          // Ana taş gövdesi
          cg.fillStyle = col;
          cg.fillRect(px, ry, rw, rh);
          // Hafif üst aydınlanma + alt gölge (aşınmış kenar derinliği)
          const gr = cg.createLinearGradient(0, ry, 0, ry + rh);
          gr.addColorStop(0, "rgba(255,248,230,0.22)");
          gr.addColorStop(0.16, "rgba(255,248,230,0.03)");
          gr.addColorStop(0.84, "rgba(60,44,24,0.05)");
          gr.addColorStop(1, "rgba(45,32,18,0.24)");
          cg.fillStyle = gr;
          cg.fillRect(px, ry, rw, rh);
          // Mineral benekler ve aşınma
          const specks = 18;
          for (let s = 0; s < specks; s++) {
            const sx = px + r() * rw;
            const sy = ry + r() * rh;
            const sr = 1 + r() * 3.2;
            cg.fillStyle = r() > 0.5 ? "rgba(255,246,225,0.12)" : "rgba(84,65,42,0.14)";
            cg.fillRect(sx, sy, sr, sr * 0.8);
          }
          // Kenar kırma çizgisi
          cg.strokeStyle = "rgba(92,74,50,0.28)";
          cg.lineWidth = 1.2;
          cg.strokeRect(px + 0.5, ry + 0.5, rw - 1, rh - 1);

          // Bump
          const bVal = 175 + Math.floor(r() * 55);
          bg.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
          bg.fillRect(px + 1, ry + 1, rw - 2, rh - 2);
          bg.strokeStyle = "rgb(115,115,115)";
          bg.lineWidth = 2;
          bg.strokeRect(px + 1, ry + 1, rw - 2, rh - 2);
        };
        drawBlock(0);
        if (rx < 0) drawBlock(W);
        if (rx + rw > W) drawBlock(-W);
      }
    }
    // İnce yatay weathering şeridi (tekrarlamayı kıran hafif ton geçişi)
    for (let i = 0; i < 60; i++) {
      const gx = r() * W, gy = r() * H, gr = 16 + r() * 34;
      const g = cg.createRadialGradient(gx, gy, 2, gx, gy, gr);
      g.addColorStop(0, r() > 0.5 ? "rgba(110,88,58,0.08)" : "rgba(248,236,208,0.08)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      cg.fillStyle = g;
      cg.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
    }
    return { map: toTex(cc, 1, 1, true), bump: toTex(bc, 1, 1, false) };
  }

  // 2. Koyu ahşap kapı + belirgin ahşap damarları + dövme demir bant ve perçinler
  function genGateWoodPair() {
    const W = 512, H = 512, r = seeded(2026);
    const [cc, cg] = makeCanvas(W, H);
    const [bc, bg] = makeCanvas(W, H);
    const planks = 6;
    const pw = W / planks;
    for (let i = 0; i < planks; i++) {
      const x = i * pw;
      const base = ["#452a17", "#3d2413", "#4e301b", "#392111"][i % 4];
      cg.fillStyle = base;
      cg.fillRect(x, 0, pw, H);
      bg.fillStyle = "#b8b8b8";
      bg.fillRect(x, 0, pw, H);
      // Ahşap damarları
      for (let g = 0; g < 34; g++) {
        const gx = x + 3 + r() * (pw - 6);
        cg.strokeStyle = r() > 0.45 ? "rgba(22,12,5,0.45)" : "rgba(118,76,42,0.22)";
        cg.lineWidth = 1 + r() * 1.8;
        cg.beginPath();
        cg.moveTo(gx, 0);
        for (let y = 0; y <= H; y += 32) {
          cg.lineTo(gx + Math.sin(y * 0.025 + g) * 2.5, y);
        }
        cg.stroke();
        bg.strokeStyle = "rgba(140,140,140,0.45)";
        bg.lineWidth = 1;
        bg.stroke();
      }
      // Tahta arası derin yarık
      cg.fillStyle = "#180d06";
      cg.fillRect(x, 0, 3, H);
      bg.fillStyle = "#222";
      bg.fillRect(x, 0, 3, H);
    }
    // Dövme demir yatay kuşaklar + perçin başları
    [72, 238, 412].forEach((by) => {
      cg.fillStyle = "#24262b";
      cg.fillRect(0, by, W, 34);
      cg.fillStyle = "rgba(130,138,150,0.25)";
      cg.fillRect(0, by + 2, W, 4);
      cg.fillStyle = "rgba(8,9,11,0.5)";
      cg.fillRect(0, by + 30, W, 4);
      bg.fillStyle = "#e6e6e6";
      bg.fillRect(0, by, W, 34);
      for (let rx = 24; rx < W; rx += 54) {
        cg.fillStyle = "#17181c";
        cg.beginPath(); cg.arc(rx, by + 17, 7, 0, Math.PI * 2); cg.fill();
        cg.fillStyle = "#626873";
        cg.beginPath(); cg.arc(rx - 2, by + 15, 3, 0, Math.PI * 2); cg.fill();
        bg.fillStyle = "#ffffff";
        bg.beginPath(); bg.arc(rx, by + 17, 6, 0, Math.PI * 2); bg.fill();
      }
    });
    return { map: toTex(cc, 1, 1, true), bump: toTex(bc, 1, 1, false) };
  }

  // 3. Sıcak ahşap karkas / kalas
  function genTimberPair() {
    const W = 256, H = 256, r = seeded(3031);
    const [cc, cg] = makeCanvas(W, H);
    const [bc, bg] = makeCanvas(W, H);
    const rows = 5, rh = H / rows;
    for (let i = 0; i < rows; i++) {
      const y = i * rh;
      cg.fillStyle = ["#6a472b", "#5c3d24", "#754f30", "#634228"][i % 4];
      cg.fillRect(0, y, W, rh);
      bg.fillStyle = "#b5b5b5";
      bg.fillRect(0, y, W, rh);
      for (let g = 0; g < 18; g++) {
        const gy = y + 3 + r() * (rh - 6);
        cg.strokeStyle = r() > 0.4 ? "rgba(38,22,10,0.34)" : "rgba(155,112,68,0.22)";
        cg.lineWidth = 1.2;
        cg.beginPath();
        cg.moveTo(0, gy);
        cg.bezierCurveTo(W * 0.33, gy + (r() - 0.5) * 4, W * 0.66, gy + (r() - 0.5) * 4, W, gy);
        cg.stroke();
      }
      cg.fillStyle = "#2b190c";
      cg.fillRect(0, y, W, 2);
      bg.fillStyle = "#353535";
      bg.fillRect(0, y, W, 2);
    }
    return { map: toTex(cc, 1, 1, true), bump: toTex(bc, 1, 1, false) };
  }

  // 4. Mat kiremit çatı dokusu
  function genRoofPair(tones, seedVal) {
    const W = 512, H = 512, r = seeded(seedVal);
    const [cc, cg] = makeCanvas(W, H);
    const [bc, bg] = makeCanvas(W, H);
    cg.fillStyle = "#532519";
    cg.fillRect(0, 0, W, H);
    bg.fillStyle = "#383838";
    bg.fillRect(0, 0, W, H);
    const rows = 14, cols = 16;
    const rh = H / rows, cw = W / cols;
    for (let row = 0; row < rows; row++) {
      const y = row * rh;
      const off = (row % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const x = col * cw + off;
        const c = tones[Math.floor(r() * tones.length)];
        cg.fillStyle = c;
        cg.beginPath();
        cg.rect(x + 1.5, y + 1, cw - 3, rh - 1.5);
        cg.fill();
        const gr = cg.createLinearGradient(x, y, x + cw, y + rh);
        gr.addColorStop(0, "rgba(255,222,196,0.16)");
        gr.addColorStop(0.55, "rgba(0,0,0,0)");
        gr.addColorStop(1, "rgba(35,14,8,0.3)");
        cg.fillStyle = gr;
        cg.fillRect(x + 1.5, y + 1, cw - 3, rh - 1.5);
        // Kiremit alt gölge
        cg.fillStyle = "rgba(30,12,8,0.34)";
        cg.fillRect(x + 1, y + rh - 3.5, cw - 2, 3.5);
        // Bump
        bg.fillStyle = "#d0d0d0";
        bg.fillRect(x + 2, y + 2, cw - 4, rh - 4);
        bg.fillStyle = "#505050";
        bg.fillRect(x + 1, y + rh - 3, cw - 2, 3);
      }
    }
    return { map: toTex(cc, 2, 2, true), bump: toTex(bc, 2, 2, false) };
  }

  // 5. Avlu taş döşeme + sıkıştırılmış toprak
  function genCourtyardPair() {
    const W = 512, H = 512, r = seeded(5051);
    const [cc, cg] = makeCanvas(W, H);
    const [bc, bg] = makeCanvas(W, H);
    cg.fillStyle = "#8a7759";
    cg.fillRect(0, 0, W, H);
    bg.fillStyle = "#555555";
    bg.fillRect(0, 0, W, H);
    const tones = ["#b8a586", "#ad9979", "#c4b292", "#9e8b6d", "#b29f81"];
    const step = 42;
    for (let gy = 0; gy < H; gy += step) {
      const off = ((gy / step) % 2) * 20;
      for (let gx = -step; gx < W + step; gx += step) {
        const jx = (r() - 0.5) * 5;
        const jy = (r() - 0.5) * 4;
        const w = step - 6 + (r() - 0.5) * 5;
        const h = step - 6 + (r() - 0.5) * 5;
        const px = gx + off + jx;
        const py = gy + jy;
        const draw = (dx) => {
          const qx = px + dx;
          if (qx + w < 0 || qx > W) return;
          cg.fillStyle = tones[Math.floor(r() * tones.length)];
          cg.beginPath();
          cg.roundRect ? cg.roundRect(qx, py, w, h, 5) : cg.rect(qx, py, w, h);
          cg.fill();
          cg.strokeStyle = "rgba(82,66,46,0.32)";
          cg.lineWidth = 1.5;
          cg.stroke();
          bg.fillStyle = "#c8c8c8";
          bg.fillRect(qx + 1, py + 1, w - 2, h - 2);
        };
        draw(0);
        if (px < 0) draw(W);
        if (px + w > W) draw(-W);
      }
    }
    for (let i = 0; i < 450; i++) {
      cg.fillStyle = r() > 0.5 ? "rgba(116,96,68,0.22)" : "rgba(235,222,196,0.14)";
      cg.fillRect(r() * W, r() * H, 2 + r() * 3, 2 + r() * 3);
    }
    return { map: toTex(cc, 5, 5, true), bump: toTex(bc, 5, 5, false) };
  }

  // 6. Kavisli taş yol dokusu (farklı boyutlu doğal taşlar, ince toprak derzleri, kenarlarda seyrek otlar)
  function genCobbleRoadPair() {
    const W = 512, H = 512, r = seeded(6061);
    const [cc, cg] = makeCanvas(W, H);
    const [bc, bg] = makeCanvas(W, H);
    // Zemin toprak derz rengi
    cg.fillStyle = "#7a684d";
    cg.fillRect(0, 0, W, H);
    bg.fillStyle = "#3f3f3f";
    bg.fillRect(0, 0, W, H);

    // Yol kenarı çim / toprak yumuşak geçişi (u=0 ve u=W kenarları)
    const edgeL = cg.createLinearGradient(0, 0, 56, 0);
    edgeL.addColorStop(0, "#5c6f3c");
    edgeL.addColorStop(0.55, "#746949");
    edgeL.addColorStop(1, "rgba(122,104,77,0)");
    cg.fillStyle = edgeL;
    cg.fillRect(0, 0, 56, H);
    const edgeR = cg.createLinearGradient(W, 0, W - 56, 0);
    edgeR.addColorStop(0, "#5c6f3c");
    edgeR.addColorStop(0.55, "#746949");
    edgeR.addColorStop(1, "rgba(122,104,77,0)");
    cg.fillStyle = edgeR;
    cg.fillRect(W - 56, 0, 56, H);

    // Kenar bordür taşları (sağ ve sol)
    const tones = ["#c5b79c", "#b7a789", "#a6967a", "#cfc2a8", "#998a6f", "#bfb093"];
    for (let y = 0; y < H; y += 34) {
      [26, W - 54].forEach((bx) => {
        const bh = 28 + (r() - 0.5) * 4;
        const bw = 26 + (r() - 0.5) * 4;
        cg.fillStyle = tones[Math.floor(r() * tones.length)];
        cg.fillRect(bx, y + 2, bw, bh);
        cg.strokeStyle = "rgba(62,50,34,0.45)";
        cg.lineWidth = 1.5;
        cg.strokeRect(bx, y + 2, bw, bh);
        bg.fillStyle = "#d8d8d8";
        bg.fillRect(bx + 1, y + 3, bw - 2, bh - 2);
      });
    }

    // İç kısımda farklı boyutlarda doğal parke taşları
    let y = 0;
    while (y < H) {
      const rh = 24 + Math.floor(r() * 14);
      let x = 58;
      while (x < W - 62) {
        const sw = Math.min(W - 60 - x, 24 + Math.floor(r() * 34));
        if (sw < 14) break;
        const pad = 2.5;
        const drawStone = (dy) => {
          const py = y + pad + dy;
          if (py + rh < 0 || py > H) return;
          cg.fillStyle = tones[Math.floor(r() * tones.length)];
          cg.beginPath();
          const rad = 4 + r() * 3;
          if (cg.roundRect) cg.roundRect(x + pad, py, sw - pad * 2, rh - pad * 2, rad);
          else cg.rect(x + pad, py, sw - pad * 2, rh - pad * 2);
          cg.fill();
          cg.fillStyle = "rgba(255,248,232,0.14)";
          cg.fillRect(x + pad + 2, py + 1, sw - pad * 2 - 4, 3);
          cg.strokeStyle = "rgba(58,46,32,0.42)";
          cg.lineWidth = 1.3;
          cg.stroke();
          bg.fillStyle = "#cfcfcf";
          bg.fillRect(x + pad + 1, py + 1, sw - pad * 2 - 2, rh - pad * 2 - 2);
        };
        drawStone(0);
        if (y + rh > H) drawStone(-H);
        x += sw;
      }
      y += rh;
    }

    // Kenarlara seyrek ot tutamları
    for (let i = 0; i < 160; i++) {
      const side = r() > 0.5 ? (r() * 44) : (W - 44 + r() * 44);
      const gy = r() * H;
      cg.fillStyle = r() > 0.4 ? "rgba(74,98,44,0.65)" : "rgba(96,118,52,0.55)";
      cg.beginPath();
      cg.ellipse(side, gy, 4 + r() * 6, 2 + r() * 4, r() * Math.PI, 0, Math.PI * 2);
      cg.fill();
    }
    return { map: toTex(cc, 1, 1, true), bump: toTex(bc, 1, 1, false) };
  }

  // 7. Doğal kara arazisi mikro dokusu (tekrar göze çarpmayan organik çim-toprak karışımı)
  function genTerrainTex() {
    const W = 512, H = 512, r = seeded(7071);
    const [cc, cg] = makeCanvas(W, H);
    cg.fillStyle = "#b8b8ae"; // Vertex color ile çarpılacağı için nötr parlak zemin
    cg.fillRect(0, 0, W, H);
    for (let i = 0; i < 140; i++) {
      const x = r() * W, y = r() * H, rad = 18 + r() * 52;
      const g = cg.createRadialGradient(x, y, 2, x, y, rad);
      const warm = r() > 0.5;
      g.addColorStop(0, warm ? "rgba(196,184,154,0.22)" : "rgba(130,148,112,0.20)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      cg.fillStyle = g;
      for (const ox of [-W, 0, W]) for (const oy of [-H, 0, H]) {
        if (x + ox + rad < 0 || x + ox - rad > W || y + oy + rad < 0 || y + oy - rad > H) continue;
        cg.beginPath(); cg.arc(x + ox, y + oy, rad, 0, Math.PI * 2); cg.fill();
      }
    }
    for (let i = 0; i < 3200; i++) {
      const x = r() * W, y = r() * H;
      cg.fillStyle = r() > 0.5 ? "rgba(240,234,214,0.16)" : "rgba(76,72,56,0.18)";
      cg.fillRect(x, y, 2 + r() * 2.5, 2 + r() * 2.5);
    }
    return toTex(cc, 26, 26, true);
  }

  // 8. Sıkıştırılmış toprak dokusu
  function genDirtTex() {
    const W = 256, H = 256, r = seeded(8081);
    const [cc, cg] = makeCanvas(W, H);
    cg.fillStyle = "#9d8764";
    cg.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i++) {
      cg.fillStyle = r() > 0.5 ? "rgba(130,108,74,0.3)" : "rgba(205,186,148,0.22)";
      cg.fillRect(r() * W, r() * H, 2 + r() * 4, 2 + r() * 4);
    }
    return toTex(cc, 6, 6, true);
  }

  // ---- Bayrak seçenekleri (Ülke bayrağı + Beylik sancakları)
  const BEYLIK_FLAGS = [
    { id: "country", name: "Ülke Bayrağı (Varsayılan)" },
    { id: "kayi", name: "Kayı Boyu Sancağı", bg: "#1d5b7a", fg: "#e7c976" },
    { id: "osmanli", name: "Kızıl Hilal Sancağı", bg: "#8c1d2c", fg: "#e7c56b" },
    { id: "uchilal", name: "Üç Hilal Sancağı", bg: "#1b593a", fg: "#e9ca6e" },
    { id: "selcuk", name: "Selçuklu Çift Başlı Kartal", bg: "#203b66", fg: "#e5c15f" },
    { id: "altin", name: "Altın Güneş Sancağı", bg: "#4a1c28", fg: "#f0cc69" }
  ];

  function drawCrescent(g, cx, cy, rOut, rIn, offset, col) {
    g.save();
    g.fillStyle = col;
    g.beginPath(); g.arc(cx, cy, rOut, 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = "destination-out";
    g.restore();
    // Safe non-dest-out crescent using clip/path or bg overdraw
    g.fillStyle = col;
    g.beginPath(); g.arc(cx, cy, rOut, 0, Math.PI * 2); g.fill();
  }

  function renderFlagCanvas(opts) {
    const c = document.createElement("canvas");
    c.width = 160; c.height = 100;
    const g = c.getContext("2d");
    const id = (opts && opts.flagId) || "country";
    const col = (opts && opts.color) || "#8c1d2c";
    const bg = (BEYLIK_FLAGS.find(f => f.id === id) || {}).bg || col;
    const fg = (BEYLIK_FLAGS.find(f => f.id === id) || {}).fg || "#e7c56b";

    g.fillStyle = id === "country" ? col : bg;
    g.fillRect(0, 0, 160, 100);
    // İnce altın kenar çerçevesi
    g.strokeStyle = "rgba(235,204,116,0.45)";
    g.lineWidth = 3;
    g.strokeRect(4, 4, 152, 92);

    if (id === "kayi") {
      // IYI tamgası
      g.strokeStyle = fg;
      g.lineWidth = 7;
      g.lineCap = "round";
      g.lineJoin = "round";
      // Sol I
      g.beginPath(); g.moveTo(42, 24); g.lineTo(42, 76); g.stroke();
      // Orta Y
      g.beginPath(); g.moveTo(64, 24); g.lineTo(80, 50); g.lineTo(96, 24); g.moveTo(80, 50); g.lineTo(80, 76); g.stroke();
      // Sağ I
      g.beginPath(); g.moveTo(118, 24); g.lineTo(118, 76); g.stroke();
    } else if (id === "uchilal") {
      [[54, 34, 15], [54, 66, 15], [102, 50, 18]].forEach(([x, y, rad]) => {
        g.fillStyle = fg;
        g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
        g.fillStyle = bg;
        g.beginPath(); g.arc(x + rad * 0.34, y, rad * 0.8, 0, Math.PI * 2); g.fill();
      });
    } else if (id === "selcuk") {
      g.fillStyle = fg;
      // Stilize çift başlı kartal gövdesi ve kanatları
      g.beginPath();
      g.moveTo(80, 22); g.lineTo(94, 44); g.lineTo(126, 32); g.lineTo(114, 58);
      g.lineTo(92, 62); g.lineTo(98, 80); g.lineTo(80, 72); g.lineTo(62, 80);
      g.lineTo(68, 62); g.lineTo(46, 58); g.lineTo(34, 32); g.lineTo(66, 44);
      g.closePath(); g.fill();
      g.beginPath(); g.arc(68, 26, 7, 0, Math.PI * 2); g.arc(92, 26, 7, 0, Math.PI * 2); g.fill();
    } else if (id === "altin") {
      g.fillStyle = fg;
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        g.beginPath();
        g.moveTo(80 + Math.cos(a) * 34, 50 + Math.sin(a) * 34);
        g.lineTo(80 + Math.cos(a + 0.28) * 16, 50 + Math.sin(a + 0.28) * 16);
        g.lineTo(80 + Math.cos(a - 0.28) * 16, 50 + Math.sin(a - 0.28) * 16);
        g.closePath(); g.fill();
      }
      g.beginPath(); g.arc(80, 50, 17, 0, Math.PI * 2); g.fill();
    } else if (id === "kktc") {
      // Resmi KKTC bayrağı (beyaz zemin, iki kırmızı yatay şerit, kırmızı ay yıldız)
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, 160, 100);
      g.fillStyle = "#e30a17";
      g.fillRect(0, 10, 160, 10);
      g.fillRect(0, 80, 160, 10);
      g.beginPath(); g.arc(70, 50, 24, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#ffffff";
      g.beginPath(); g.arc(76, 50, 19, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#e30a17";
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = Math.PI + (i * Math.PI) / 5;
        const rad = i % 2 === 0 ? 11 : 4.2;
        const px = 96 + Math.cos(a) * rad, py = 50 + Math.sin(a) * rad;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath(); g.fill();
      return c;
    } else {
      // Hilal + 8 köşeli yıldız (osmanli veya country fallback)
      const baseBg = id === "country" ? col : bg;
      g.fillStyle = fg;
      g.beginPath(); g.arc(66, 50, 26, 0, Math.PI * 2); g.fill();
      g.fillStyle = baseBg;
      g.beginPath(); g.arc(74, 50, 21, 0, Math.PI * 2); g.fill();
      g.fillStyle = fg;
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        const rad = i % 2 === 0 ? 12 : 5;
        const px = 108 + Math.cos(a) * rad, py = 50 + Math.sin(a) * rad;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath(); g.fill();
    }
    return c;
  }

  // %100 Çevrimdışı Yerel Bayrak Çözümleyici (flagcdn.com tamamen kaldırıldı; KKTC -> assets/flags/kktc.png!)
  function resolveLocalFlagSrc(profile) {
    if (!profile) return "";
    const fid = profile.flagId || "country";
    if (fid === "kktc" || fid === "iso:kktc") return "assets/flags/kktc.png";
    if (fid === "fetih1453") return "assets/flags/fetih1453.png";
    if (fid === "country") {
      if (typeof CFG !== "undefined") {
        const p = CFG.resolveCountryFlagPath(profile.flagIso || profile, profile.a3);
        if (p) return p;
      }
      const iso = profile.flagIso || profile.iso;
      if (iso && /^[a-z]{2}$/i.test(iso)) return "assets/flags/" + iso.toLowerCase() + ".png";
    }
    if (fid.startsWith("iso:")) {
      const code = fid.slice(4).toLowerCase();
      if (code === "kktc") return "assets/flags/kktc.png";
      if (/^[a-z]{2}$/.test(code)) return "assets/flags/" + code + ".png";
    }
    return "";
  }

  function getFlagUrlForProfile(profile) {
    if (!profile) return renderFlagCanvas({ flagId: "osmanli" }).toDataURL();
    const localSrc = resolveLocalFlagSrc(profile);
    if (localSrc) return localSrc;
    return renderFlagCanvas(profile).toDataURL();
  }

  // Harita kanvası için yerel bayrak görseli önbelleği (sahipli şehir sancakları için)
  const _flagImgCache = new Map();
  function getFlagImageForCanvas(profile, onReady) {
    const key = profile ? `${profile.flagId || "country"}|${profile.flagIso || profile.iso || ""}|${profile.a3 || ""}|${profile.color || ""}` : "default";
    if (_flagImgCache.has(key)) return _flagImgCache.get(key);
    const src = getFlagUrlForProfile(profile);
    const img = new Image();
    img.onload = () => {
      if (onReady) onReady(img);
      if (typeof W !== "undefined" && W.invalidateCache) W.invalidateCache();
    };
    img.src = src;
    _flagImgCache.set(key, img);
    return img;
  }

  function createFlagTexture(profile, onUpdated) {
    const isFetih = profile && profile.flagId === "fetih1453";
    const isKktc = !isFetih && typeof CFG !== "undefined" && profile && (profile.flagId === "kktc" || (profile.flagId === "country" && CFG.isKktcCountry(profile)));
    const canvas = renderFlagCanvas(isKktc ? { ...profile, flagId: "kktc" } : profile);
    const tex = new THREE.CanvasTexture(canvas);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    const localSrc = resolveLocalFlagSrc(profile);
    if (localSrc) {
      new THREE.TextureLoader().load(
        localSrc,
        (loaded) => {
          if (THREE.sRGBEncoding) loaded.encoding = THREE.sRGBEncoding;
          if (onUpdated) onUpdated(loaded);
        },
        undefined,
        () => {}
      );
    }
    return tex;
  }

  // ---- Malzeme önbelleği ve dünya-ölçekli kutu yardımcısı
  let initialized = false;
  const TEX = {};
  const MAT = {};

  // Yalnızca oluşturma sırasında renk haritasına uygulanır; bump haritası ve UV'ler değişmez.
  function darkenColorMap(tex, amount) {
    const canvas = tex && tex.image;
    if (!canvas || !canvas.getContext) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = `rgba(0,0,0,${amount})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    tex.needsUpdate = true;
  }

  function initTextures() {
    if (initialized) return;
    initialized = true;

    const stoneWarm = genStonePair(["#d9c49d", "#ceb78d", "#e0ceaa", "#c5ac80", "#d4bf96"], "#7e6b50", 101);
    const stoneDeep = genStonePair(["#c5af88", "#b9a178", "#ceb992", "#ad966e"], "#6b5941", 102);
    const stonePalace = genStonePair(["#e4d4b4", "#dac7a2", "#ebdec2", "#cfb992"], "#8a785c", 103);
    const gateWood = genGateWoodPair();
    const timber = genTimberPair();
    const roofTile = genRoofPair(["#9d4833", "#8e3e2a", "#ad563d", "#843927", "#a54f37"], 401);
    const roofDark = genRoofPair(["#7a3126", "#6c281e", "#883a2d", "#63241b"], 402);
    const courtyard = genCourtyardPair();
    const cobble = genCobbleRoadPair();
    const terrain = genTerrainTex();
    const dirt = genDirtTex();

    // Mat, koyu taş ve ahşap paleti: tek seferlik doku işlemi, render döngüsünden bağımsız.
    for (const pair of [stoneWarm, stoneDeep, stonePalace]) darkenColorMap(pair.map, 0.22);
    for (const pair of [gateWood, timber, roofTile, roofDark]) darkenColorMap(pair.map, 0.13);
    for (const pair of [courtyard, cobble]) darkenColorMap(pair.map, 0.16);
    darkenColorMap(dirt, 0.12);

    Object.assign(TEX, { stoneWarm, stoneDeep, stonePalace, gateWood, timber, roofTile, roofDark, courtyard, cobble, terrain, dirt });

    MAT.stone = new THREE.MeshStandardMaterial({ map: stoneWarm.map, bumpMap: stoneWarm.bump, bumpScale: 0.08, roughness: 0.96, metalness: 0.0 });
    MAT.stoneDeep = new THREE.MeshStandardMaterial({ map: stoneDeep.map, bumpMap: stoneDeep.bump, bumpScale: 0.09, roughness: 0.96, metalness: 0.0 });
    MAT.stonePalace = new THREE.MeshStandardMaterial({ map: stonePalace.map, bumpMap: stonePalace.bump, bumpScale: 0.06, roughness: 0.94, metalness: 0.0 });
    MAT.gateWood = new THREE.MeshStandardMaterial({ map: gateWood.map, bumpMap: gateWood.bump, bumpScale: 0.07, roughness: 0.82, metalness: 0.14 });
    MAT.timber = new THREE.MeshStandardMaterial({ map: timber.map, bumpMap: timber.bump, bumpScale: 0.06, roughness: 0.86, metalness: 0.04 });
    MAT.darkWood = new THREE.MeshStandardMaterial({ color: 0x3f2715, map: timber.map, roughness: 0.88, metalness: 0.04 });
    MAT.iron = new THREE.MeshStandardMaterial({ color: 0x2c2f34, roughness: 0.48, metalness: 0.72 });
    MAT.brass = new THREE.MeshStandardMaterial({ color: 0xc8a048, roughness: 0.36, metalness: 0.74 });
    MAT.roof = new THREE.MeshStandardMaterial({ map: roofTile.map, bumpMap: roofTile.bump, bumpScale: 0.07, roughness: 0.9, metalness: 0.02 });
    MAT.roofDark = new THREE.MeshStandardMaterial({ map: roofDark.map, bumpMap: roofDark.bump, bumpScale: 0.07, roughness: 0.9, metalness: 0.02 });
    MAT.plaster = new THREE.MeshStandardMaterial({ color: 0xb8ab92, roughness: 0.96, metalness: 0.01 });
    MAT.windowGlass = new THREE.MeshStandardMaterial({ color: 0x2b3642, roughness: 0.35, metalness: 0.25 });
    MAT.windowGlow = new THREE.MeshStandardMaterial({ color: 0xc99c58, emissive: 0x5c3a12, emissiveIntensity: 0.35, roughness: 0.5 });
    MAT.courtyard = new THREE.MeshStandardMaterial({ map: courtyard.map, bumpMap: courtyard.bump, bumpScale: 0.05, roughness: 0.94, metalness: 0.01 });
    MAT.dirt = new THREE.MeshStandardMaterial({ map: dirt, roughness: 0.96, metalness: 0.0 });
    MAT.cobble = new THREE.MeshStandardMaterial({
      map: cobble.map,
      bumpMap: cobble.bump,
      bumpScale: 0.08,
      roughness: 0.9,
      metalness: 0.02,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });
    MAT.rubble = new THREE.MeshStandardMaterial({ map: stoneDeep.map, color: 0x9b896d, roughness: 0.96, metalness: 0.02 });
  }

  // Paylaşılan geometri önbelleği (GPU bellek sızıntısını ve tekrarlı VBO yüklemesini önler)
  const GEO_CACHE = new Map();
  function cachedGeo(key, factory) {
    let g = GEO_CACHE.get(key);
    if (!g) {
      g = factory();
      g.userData = g.userData || {};
      g.userData.shared = true;
      GEO_CACHE.set(key, g);
    }
    return g;
  }

  function getBoxGeo(w, h, d) {
    const k = `B:${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)}`;
    return cachedGeo(k, () => new THREE.BoxGeometry(w, h, d));
  }
  function getCylGeo(rTop, rBot, h, seg = 10) {
    const k = `C:${rTop.toFixed(3)},${rBot.toFixed(3)},${h.toFixed(3)},${seg}`;
    return cachedGeo(k, () => new THREE.CylinderGeometry(rTop, rBot, h, seg));
  }
  function getSphereGeo(r, ws = 8, hs = 6, phiS = 0, phiL = 6.2832, thS = 0, thL = 3.1416) {
    const k = `S:${r.toFixed(3)},${ws},${hs},${phiS.toFixed(2)},${phiL.toFixed(2)},${thS.toFixed(2)},${thL.toFixed(2)}`;
    return cachedGeo(k, () => new THREE.SphereGeometry(r, ws, hs, phiS, phiL, thS, thL));
  }
  function getConeGeo(r, h, seg = 8) {
    const k = `N:${r.toFixed(3)},${h.toFixed(3)},${seg}`;
    return cachedGeo(k, () => new THREE.ConeGeometry(r, h, seg));
  }
  function getTorusGeo(r, tube, rs = 5, ts = 10, arc = 6.2832) {
    const k = `T:${r.toFixed(3)},${tube.toFixed(3)},${rs},${ts},${arc.toFixed(2)}`;
    return cachedGeo(k, () => new THREE.TorusGeometry(r, tube, rs, ts, arc));
  }
  function getRingGeo(rIn, rOut, seg = 14) {
    const k = `R:${rIn.toFixed(3)},${rOut.toFixed(3)},${seg}`;
    return cachedGeo(k, () => new THREE.RingGeometry(rIn, rOut, seg));
  }

  // Paylaşılmayan dinamik GPU geometrilerini ve (isteğe bağlı) tekil dokuları temizle
  function disposeObject(root) {
    if (!root) return;
    root.traverse((o) => {
      if (o.geometry && !(o.geometry.userData && o.geometry.userData.shared)) {
        o.geometry.dispose();
      }
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (m && m.userData && m.userData.disposable) {
            if (m.map && m.map.userData && m.map.userData.disposable) m.map.dispose();
            m.dispose();
          }
        }
      }
    });
  }

  function clearGroupDisposing(group) {
    if (!group) return;
    while (group.children.length) {
      const ch = group.children[group.children.length - 1];
      group.remove(ch);
      disposeObject(ch);
    }
  }

  // Statik alt mesh'leri malzemeye göre tek BufferGeometry'de birleştir (çizim çağrısını %90+ düşürür!)
  function mergeStaticChildren(root) {
    if (!root) return root;
    root.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const buckets = new Map(); // mat -> [{ pos, norm, uv, cast, recv }]
    const toRemove = [];

    function hasNoMerge(obj) {
      let cur = obj;
      while (cur && cur !== root) {
        if (cur.userData && cur.userData.noMerge) return true;
        cur = cur.parent;
      }
      return false;
    }

    root.traverse((o) => {
      if (!o.isMesh || o === root || o.isSkinnedMesh || o.isInstancedMesh) return;
      if (hasNoMerge(o)) return;
      if (!o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;

      const relMat = new THREE.Matrix4().multiplyMatrices(invRoot, o.matrixWorld);
      const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      src.applyMatrix4(relMat);
      if (!src.attributes.normal) src.computeVertexNormals();
      const posArr = src.attributes.position.array;
      const normArr = src.attributes.normal.array;
      const vCount = posArr.length / 3;
      let uvArr;
      if (src.attributes.uv) {
        uvArr = src.attributes.uv.array;
      } else {
        uvArr = new Float32Array(vCount * 2);
      }
      const mat = o.material;
      let list = buckets.get(mat);
      if (!list) { list = []; buckets.set(mat, list); }
      list.push({
        pos: new Float32Array(posArr),
        norm: new Float32Array(normArr),
        uv: new Float32Array(uvArr),
        cast: o.castShadow,
        recv: o.receiveShadow
      });
      src.dispose();
      toRemove.push(o);
    });

    if (!toRemove.length) return root;

    // Eski tekil statik mesh'leri kaldır (paylaşılmayan geometrileri serbest bırak)
    for (const m of toRemove) {
      if (m.parent) m.parent.remove(m);
      if (m.geometry && !(m.geometry.userData && m.geometry.userData.shared)) {
        m.geometry.dispose();
      }
    }
    // Boşalan ara grupları temizle (noMerge dışındakiler)
    for (let i = root.children.length - 1; i >= 0; i--) {
      const ch = root.children[i];
      if (!ch.isMesh && !(ch.userData && ch.userData.noMerge) && ch.children.length === 0) {
        root.remove(ch);
      }
    }

    // Her malzeme için tek birleşik Mesh oluştur
    buckets.forEach((items, mat) => {
      let totalVerts = 0;
      let cast = false, recv = false;
      for (const it of items) {
        totalVerts += it.pos.length / 3;
        if (it.cast) cast = true;
        if (it.recv) recv = true;
      }
      const pos = new Float32Array(totalVerts * 3);
      const norm = new Float32Array(totalVerts * 3);
      const uv = new Float32Array(totalVerts * 2);
      let pOff = 0, uOff = 0;
      for (const it of items) {
        pos.set(it.pos, pOff);
        norm.set(it.norm, pOff);
        uv.set(it.uv, uOff);
        pOff += it.pos.length;
        uOff += it.uv.length;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(norm, 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      const merged = new THREE.Mesh(geo, mat);
      merged.castShadow = cast;
      merged.receiveShadow = recv;
      root.add(merged);
    });

    return root;
  }

  // Dünya ölçülerine göre taş sıralarını hizalayan BoxGeometry oluşturucu (önbellekli!)
  function makeWorldBoxGeo(w, h, d, tileScale = 3.8, uOff = 0, vOff = 0) {
    const k = `WB:${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)},${tileScale.toFixed(2)},${uOff.toFixed(2)},${vOff.toFixed(2)}`;
    return cachedGeo(k, () => {
      const geo = new THREE.BoxGeometry(w, h, d);
      const uv = geo.attributes.uv;
      const dims = [
        [d, h], [d, h],
        [w, d], [w, d],
        [w, h], [w, h]
      ];
      for (let f = 0; f < 6; f++) {
        const [fw, fh] = dims[f];
        const sx = fw / tileScale;
        const sy = fh / tileScale;
        for (let i = 0; i < 4; i++) {
          const idx = f * 4 + i;
          uv.setXY(idx, uv.getX(idx) * sx + uOff, uv.getY(idx) * sy + vOff);
        }
      }
      uv.needsUpdate = true;
      return geo;
    });
  }

  function stoneBox(w, h, d, matKey, x, y, z, parent, tileScale = 3.8) {
    initTextures();
    const mat = typeof matKey === "string" ? (MAT[matKey] || MAT.stone) : matKey;
    const mesh = new THREE.Mesh(makeWorldBoxGeo(w, h, d, tileScale), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (parent) parent.add(mesh);
    return mesh;
  }

  function texturedCyl(rTop, rBot, h, matKey, x, y, z, parent, seg = 12) {
    initTextures();
    const mat = typeof matKey === "string" ? (MAT[matKey] || MAT.stone) : matKey;
    const k = `TC:${rTop.toFixed(3)},${rBot.toFixed(3)},${h.toFixed(3)},${seg}`;
    const geo = cachedGeo(k, () => {
      const g = new THREE.CylinderGeometry(rTop, rBot, h, seg);
      const uv = g.attributes.uv;
      const circ = Math.max(1.5, Math.PI * (rTop + rBot));
      const sx = circ / 3.8;
      const sy = h / 3.8;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy);
      }
      uv.needsUpdate = true;
      return g;
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (parent) parent.add(mesh);
    return mesh;
  }

  window.FX = {
    initTextures,
    TEX,
    MAT,
    BEYLIK_FLAGS,
    renderFlagCanvas,
    getFlagUrlForProfile,
    getFlagImageForCanvas,
    createFlagTexture,
    getBoxGeo,
    getCylGeo,
    getSphereGeo,
    getConeGeo,
    getTorusGeo,
    getRingGeo,
    disposeObject,
    clearGroupDisposing,
    mergeStaticChildren,
    makeWorldBoxGeo,
    stoneBox,
    texturedCyl,
    seeded
  };
})();
