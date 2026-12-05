/* ═══════════════════════════════════════════════════════════════════════════════
   ORBIX STUDIO — Parametric Editable 2D/3D Decor & Appliance Builders
   100% dimensionally-editable Three.js r128 models (W × H × D) with zero external
   .skp / .glb dependencies.
   ═══════════════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  function mat(opts) {
    return new THREE.MeshStandardMaterial(opts);
  }

  function addBox(parent, w, h, d, material, x, y, z, rx, ry, rz) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(1, w), Math.max(1, h), Math.max(1, d)), material);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx) m.rotation.x = rx;
    if (ry) m.rotation.y = ry;
    if (rz) m.rotation.z = rz;
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  function addCyl(parent, rt, rb, h, segs, material, x, y, z, rx, ry, rz) {
    var m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, Math.max(1, h), segs || 20), material);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx) m.rotation.x = rx;
    if (ry) m.rotation.y = ry;
    if (rz) m.rotation.z = rz;
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  function buildHobOrStove(fg, dims, burners, isFreestandingStove) {
    var W = dims.W || 750, H = dims.H || 90, D = dims.D || 520;
    var glassMat = mat({ color: 0x111317, roughness: 0.08, metalness: 0.85 });
    var steelMat = mat({ color: 0xCBD5E1, roughness: 0.28, metalness: 0.88 });
    var brassMat = mat({ color: 0xD4AF37, roughness: 0.25, metalness: 0.85 });
    var trivetMat = mat({ color: 0x1E2024, roughness: 0.85, metalness: 0.35 });

    var baseH = isFreestandingStove ? Math.max(30, H * 0.55) : Math.max(12, H * 0.35);
    addBox(fg, W, baseH, D, isFreestandingStove ? steelMat : glassMat, 0, baseH / 2, 0);
    if (isFreestandingStove) {
      addBox(fg, W - 12, 6, D - 12, glassMat, 0, baseH + 3, 0);
    }

    var n = Math.max(1, Math.min(4, burners || 3));
    var positions = [];
    if (n === 1) positions.push([0, 0]);
    else if (n === 2) positions.push([-W * 0.24, 0], [W * 0.24, 0]);
    else if (n === 3) positions.push([-W * 0.28, D * 0.1], [0, -D * 0.14], [W * 0.28, D * 0.1]);
    else positions.push([-W * 0.24, -D * 0.18], [W * 0.24, -D * 0.18], [-W * 0.24, D * 0.18], [W * 0.24, D * 0.18]);

    var topY = baseH + (isFreestandingStove ? 6 : 0);
    positions.forEach(function (p) {
      addCyl(fg, 44, 48, 5, 24, steelMat, p[0], topY + 2.5, p[1]);
      addCyl(fg, 28, 30, 8, 20, brassMat, p[0], topY + 8, p[1]);
      addBox(fg, 96, 8, 8, trivetMat, p[0], topY + 12, p[1]);
      addBox(fg, 8, 8, 96, trivetMat, p[0], topY + 12, p[1]);
    });

    for (var k = 0; k < n; k++) {
      var kx = (n === 1) ? 0 : (-W * 0.28 + k * ((W * 0.56) / (n - 1)));
      addCyl(fg, 10, 11, 10, 16, steelMat, kx, topY + 4, D / 2 - 22, Math.PI / 10);
    }
  }

  function buildChimney(fg, dims, variant) {
    var W = dims.W || 600, H = dims.H || 750, D = dims.D || 480;
    var bodyMat = mat({ color: 0x26292E, roughness: 0.35, metalness: 0.72 });
    var glassMat = mat({ color: 0x0F172A, roughness: 0.08, metalness: 0.90 });
    var steelMat = mat({ color: 0xCBD5E1, roughness: 0.25, metalness: 0.90 });
    var ductW = Math.min(260, W * 0.42), ductD = Math.min(240, D * 0.5);

    if (variant === 'slant') {
      addBox(fg, ductW, H * 0.55, ductD, bodyMat, 0, H * 0.72, -D / 2 + ductD / 2);
      addBox(fg, W, H * 0.48, 36, glassMat, 0, H * 0.28, -D * 0.05, -0.45, 0, 0);
      addBox(fg, W - 20, 14, 18, steelMat, 0, H * 0.08, D * 0.14);
    } else if (variant === 'curved') {
      addBox(fg, ductW, H * 0.72, ductD, steelMat, 0, H * 0.64, -D / 2 + ductD / 2);
      addBox(fg, W * 0.72, 70, D * 0.75, bodyMat, 0, 45, 0);
      addBox(fg, W, 14, D, glassMat, 0, 72, 0);
    } else {
      // T-shape
      addBox(fg, ductW, H * 0.82, ductD, bodyMat, 0, H * 0.59, -D / 2 + ductD / 2);
      addBox(fg, W, Math.max(60, H * 0.16), D, bodyMat, 0, Math.max(30, H * 0.08), 0);
      addBox(fg, W - 30, 6, D - 30, steelMat, 0, 4, 0);
    }
  }

  function buildFridge(fg, dims, isDouble) {
    var W = dims.W || 850, H = dims.H || 1800, D = dims.D || 700;
    var bodyMat = mat({ color: 0xCBD5E1, roughness: 0.28, metalness: 0.72 });
    var doorMat = mat({ color: 0x94A3B8, roughness: 0.22, metalness: 0.80 });
    var handleMat = mat({ color: 0x1E293B, roughness: 0.35, metalness: 0.85 });

    addBox(fg, W, H, D - 24, bodyMat, 0, H / 2, -12);
    if (isDouble) {
      var dw = W / 2 - 3;
      addBox(fg, dw, H - 10, 24, doorMat, -W / 4 - 1, H / 2, D / 2 - 12);
      addBox(fg, dw, H - 10, 24, doorMat, W / 4 + 1, H / 2, D / 2 - 12);
      addBox(fg, 12, H * 0.45, 16, handleMat, -18, H * 0.52, D / 2 + 8);
      addBox(fg, 12, H * 0.45, 16, handleMat, 18, H * 0.52, D / 2 + 8);
    } else {
      addBox(fg, W - 6, H * 0.68, 24, doorMat, 0, H * 0.34 + 3, D / 2 - 12);
      addBox(fg, W - 6, H * 0.30, 24, doorMat, 0, H * 0.84, D / 2 - 12);
      addBox(fg, 12, H * 0.35, 16, handleMat, W / 2 - 32, H * 0.42, D / 2 + 8);
      addBox(fg, 12, H * 0.18, 16, handleMat, W / 2 - 32, H * 0.84, D / 2 + 8);
    }
  }

  function buildDishwasherOrWasher(fg, dims, kind) {
    var W = dims.W || 600, H = dims.H || 850, D = dims.D || 600;
    var bodyMat = mat({ color: kind === 'dishwasher_builtin' ? 0x334155 : 0xF1F5F9, roughness: 0.30, metalness: 0.35 });
    var darkMat = mat({ color: 0x0F172A, roughness: 0.15, metalness: 0.70 });
    var chromeMat = mat({ color: 0xE2E8F0, roughness: 0.15, metalness: 0.92 });

    addBox(fg, W, H, D, bodyMat, 0, H / 2, 0);
    if (kind === 'wm_front') {
      addBox(fg, W - 16, 110, 12, darkMat, 0, H - 60, D / 2 + 2);
      addCyl(fg, Math.min(W, H) * 0.28, Math.min(W, H) * 0.28, 24, 28, chromeMat, 0, H * 0.45, D / 2 + 2, Math.PI / 2);
      addCyl(fg, Math.min(W, H) * 0.22, Math.min(W, H) * 0.22, 28, 28, darkMat, 0, H * 0.45, D / 2 + 4, Math.PI / 2);
    } else if (kind === 'wm_top') {
      addBox(fg, W - 30, 14, D - 90, darkMat, 0, H + 4, 20);
      addBox(fg, W - 20, 40, 70, chromeMat, 0, H + 20, -D / 2 + 40);
    } else {
      // Dishwasher (built-in or freestanding)
      addBox(fg, W - 12, 90, 12, darkMat, 0, H - 55, D / 2 + 2);
      addBox(fg, W * 0.65, 12, 18, chromeMat, 0, H - 125, D / 2 + 9);
    }
  }

  function buildSink(fg, dims, variant) {
    var W = dims.W || 750, H = dims.H || 220, D = dims.D || 500;
    var steelMat = mat({ color: 0xCBD5E1, roughness: 0.20, metalness: 0.90 });
    var darkMat = mat({ color: 0x334155, roughness: 0.55, metalness: 0.75 });
    var chromeMat = mat({ color: 0xF8FAFC, roughness: 0.08, metalness: 0.96 });

    addBox(fg, W, 12, D, steelMat, 0, 6, 0);
    if (variant === 'double') {
      addBox(fg, W * 0.42, 8, D * 0.78, darkMat, -W * 0.23, 10, 10);
      addBox(fg, W * 0.42, 8, D * 0.78, darkMat, W * 0.23, 10, 10);
    } else if (variant === 'railing') {
      addBox(fg, W * 0.50, 8, D * 0.78, darkMat, -W * 0.20, 10, 10);
      for (var r = 0; r < 5; r++) {
        addBox(fg, W * 0.34, 4, 8, chromeMat, W * 0.25, 14, -D * 0.30 + r * (D * 0.15));
      }
      addBox(fg, W * 0.92, 8, 8, chromeMat, 0, 26, -D / 2 + 16);
    } else {
      addBox(fg, W * 0.84, 8, D * 0.76, darkMat, 0, 10, 10);
    }
    // Gooseneck faucet
    addCyl(fg, 14, 18, 22, 16, chromeMat, 0, 20, -D / 2 + 35);
    addCyl(fg, 8, 8, Math.max(120, H * 0.75), 14, chromeMat, 0, 100, -D / 2 + 35);
    addCyl(fg, 7, 7, 90, 14, chromeMat, 0, 175, -D / 2 + 75, Math.PI / 2.6);
  }

  function buildOvenOrOTG(fg, dims, isFloor) {
    var W = dims.W || 600, H = dims.H || (isFloor ? 850 : 380), D = dims.D || 500;
    var bodyMat = mat({ color: 0x1E2024, roughness: 0.35, metalness: 0.75 });
    var glassMat = mat({ color: 0x090D16, roughness: 0.06, metalness: 0.90 });
    var steelMat = mat({ color: 0xCBD5E1, roughness: 0.22, metalness: 0.90 });

    addBox(fg, W, H, D, bodyMat, 0, H / 2, 0);
    addBox(fg, W - 60, H * 0.62, 12, glassMat, 0, H * 0.48, D / 2 + 3);
    addBox(fg, W - 80, 10, 18, steelMat, 0, H * 0.76, D / 2 + 10);
    for (var k = 0; k < 3; k++) {
      addCyl(fg, 11, 11, 12, 16, steelMat, -W * 0.25 + k * (W * 0.25), H * 0.88, D / 2 + 6, Math.PI / 2);
    }
  }

  function buildSofa(fg, dims, variant) {
    var W = dims.W || 2100, H = dims.H || 850, D = dims.D || 900;
    var fabricMat = mat({ color: 0x948979, roughness: 0.88, metalness: 0.02 });
    var cushionMat = mat({ color: 0xADA395, roughness: 0.92, metalness: 0.0 });
    var legMat = mat({ color: 0x292524, roughness: 0.45, metalness: 0.6 });

    var legH = 110;
    var seatH = 310;
    var armW = 140;

    if (variant === 'l_shaped') {
      var mainD = Math.min(D * 0.52, 920);
      var chaiseW = Math.min(W * 0.38, 950);
      addBox(fg, W, seatH, mainD, fabricMat, 0, legH + seatH / 2, -D / 2 + mainD / 2);
      addBox(fg, W, H - legH, 160, fabricMat, 0, legH + (H - legH) / 2, -D / 2 + 80);
      addBox(fg, chaiseW, seatH, D - mainD, cushionMat, W / 2 - chaiseW / 2, legH + seatH / 2, mainD / 2);
      addBox(fg, armW, seatH + 210, mainD, fabricMat, -W / 2 + armW / 2, legH + (seatH + 210) / 2, -D / 2 + mainD / 2);
      addBox(fg, armW, seatH + 210, D, fabricMat, W / 2 - armW / 2, legH + (seatH + 210) / 2, 0);
    } else {
      addBox(fg, W - armW * 2, seatH, D, fabricMat, 0, legH + seatH / 2, 0);
      addBox(fg, W, H - legH, 170, fabricMat, 0, legH + (H - legH) / 2, -D / 2 + 85);
      addBox(fg, armW, seatH + 210, D, fabricMat, -W / 2 + armW / 2, legH + (seatH + 210) / 2, 0);
      addBox(fg, armW, seatH + 210, D, fabricMat, W / 2 - armW / 2, legH + (seatH + 210) / 2, 0);
      var seats = variant === '1' ? 1 : (variant === '2' ? 2 : (variant === '4' ? 4 : 3));
      var cw = (W - armW * 2 - (seats + 1) * 8) / seats;
      for (var s = 0; s < seats; s++) {
        var cx = -(W - armW * 2) / 2 + 8 + cw / 2 + s * (cw + 8);
        addBox(fg, cw, 120, D - 190, cushionMat, cx, legH + seatH + 55, 65);
        addBox(fg, cw, H * 0.42, 120, cushionMat, cx, legH + seatH + H * 0.22, -D / 2 + 210, -0.14);
      }
    }
    [[-W / 2 + 60, -D / 2 + 60], [W / 2 - 60, -D / 2 + 60], [-W / 2 + 60, D / 2 - 60], [W / 2 - 60, D / 2 - 60]].forEach(function (lp) {
      addCyl(fg, 18, 12, legH, 12, legMat, lp[0], legH / 2, lp[1]);
    });
  }

  function buildDiningTable(fg, dims, seats) {
    var W = dims.W || 1500, H = dims.H || 760, D = dims.D || 900;
    var woodMat = mat({ color: 0x8B5A2B, roughness: 0.42, metalness: 0.05 });
    var seatMat = mat({ color: 0xD6CFC4, roughness: 0.85, metalness: 0.02 });
    var legMat = mat({ color: 0x292524, roughness: 0.45, metalness: 0.55 });

    addBox(fg, W, 38, D, woodMat, 0, H - 19, 0);
    [[-W / 2 + 70, -D / 2 + 70], [W / 2 - 70, -D / 2 + 70], [-W / 2 + 70, D / 2 - 70], [W / 2 - 70, D / 2 - 70]].forEach(function (p) {
      addBox(fg, 55, H - 38, 55, legMat, p[0], (H - 38) / 2, p[1]);
    });

    function addChair(cx, cz, ry) {
      var cg = new THREE.Group();
      cg.position.set(cx, 0, cz);
      cg.rotation.y = ry;
      addBox(cg, 420, 45, 420, seatMat, 0, 450, 0);
      addBox(cg, 420, 420, 35, woodMat, 0, 680, -190);
      [[-185, -185], [185, -185], [-185, 185], [185, 185]].forEach(function (lp) {
        addBox(cg, 28, 440, 28, legMat, lp[0], 220, lp[1]);
      });
      fg.add(cg);
    }

    var n = seats || 4;
    if (n === 2) {
      addChair(-W * 0.25, -D / 2 - 220, 0);
      addChair(W * 0.25, D / 2 + 220, Math.PI);
    } else if (n === 3) {
      addChair(-W * 0.25, -D / 2 - 220, 0);
      addChair(W * 0.25, -D / 2 - 220, 0);
      addChair(0, D / 2 + 220, Math.PI);
    } else if (n === 6) {
      addChair(-W * 0.28, -D / 2 - 220, 0);
      addChair(0, -D / 2 - 220, 0);
      addChair(W * 0.28, -D / 2 - 220, 0);
      addChair(-W * 0.28, D / 2 + 220, Math.PI);
      addChair(0, D / 2 + 220, Math.PI);
      addChair(W * 0.28, D / 2 + 220, Math.PI);
    } else {
      addChair(-W * 0.24, -D / 2 - 220, 0);
      addChair(W * 0.24, -D / 2 - 220, 0);
      addChair(-W * 0.24, D / 2 + 220, Math.PI);
      addChair(W * 0.24, D / 2 + 220, Math.PI);
    }
  }

  function buildTeaTableOrCarpetOrLamp(fg, dims, kind) {
    var W = dims.W || 1000, H = dims.H || 420, D = dims.D || 600;
    if (kind === 'carpet') {
      var rugMat = mat({ color: 0xC8BEB0, roughness: 0.96, metalness: 0.0 });
      var borderMat = mat({ color: 0x8E8070, roughness: 0.95, metalness: 0.0 });
      addBox(fg, W, Math.max(8, H), D, borderMat, 0, Math.max(4, H / 2), 0);
      addBox(fg, W * 0.88, Math.max(10, H + 2), D * 0.84, rugMat, 0, Math.max(5, H / 2 + 1), 0);
    } else if (kind === 'lamp') {
      var brassMat = mat({ color: 0xD4AF37, roughness: 0.28, metalness: 0.88 });
      var shadeMat = mat({ color: 0xFFFBEB, emissive: 0xFEF08A, emissiveIntensity: 0.35, roughness: 0.65 });
      addCyl(fg, W * 0.38, W * 0.42, 24, 24, brassMat, 0, 12, 0);
      addCyl(fg, 14, 16, H * 0.76, 16, brassMat, 0, H * 0.38, 0);
      addCyl(fg, W * 0.32, W * 0.48, H * 0.24, 24, shadeMat, 0, H * 0.86, 0);
    } else {
      // Tea table
      var topMat = mat({ color: 0xEDEAE4, roughness: 0.16, metalness: 0.04 });
      var frameMat = mat({ color: 0x1E2024, roughness: 0.40, metalness: 0.80 });
      addBox(fg, W, 24, D, topMat, 0, H - 12, 0);
      [[-W / 2 + 30, -D / 2 + 30], [W / 2 - 30, -D / 2 + 30], [-W / 2 + 30, D / 2 - 30], [W / 2 - 30, D / 2 - 30]].forEach(function (p) {
        addBox(fg, 22, H - 24, 22, frameMat, p[0], (H - 24) / 2, p[1]);
      });
    }
  }

  function buildMirrorOrFrameOrWallpaper(fg, dims, kind) {
    var W = dims.W || 800, H = dims.H || 1000, D = dims.D || 30;
    var frameMat = mat({ color: 0x292524, roughness: 0.35, metalness: 0.65 });
    if (kind === 'mirror_round') {
      var mirMat = mat({ color: 0xE2E8F0, roughness: 0.04, metalness: 0.96 });
      var rad = Math.min(W, H) / 2;
      addCyl(fg, rad, rad, D, 32, frameMat, 0, H / 2, 0, Math.PI / 2);
      addCyl(fg, rad - 16, rad - 16, D + 4, 32, mirMat, 0, H / 2, 2, Math.PI / 2);
    } else if (kind === 'mirror_rect' || kind === 'mirror_arch') {
      var mMat = mat({ color: 0xE2E8F0, roughness: 0.04, metalness: 0.96 });
      addBox(fg, W, H, D, frameMat, 0, H / 2, 0);
      addBox(fg, W - 28, H - 28, D + 4, mMat, 0, H / 2, 2);
    } else if (kind === 'wallpaper') {
      var wpMat = mat({ color: 0xCBD5E1, roughness: 0.85, metalness: 0.02 });
      addBox(fg, W, H, Math.max(8, D), wpMat, 0, H / 2, 0);
    } else {
      // Picture frames
      var artMat = mat({ color: 0xD6CFC4, roughness: 0.70, metalness: 0.02 });
      addBox(fg, W, H, D, frameMat, 0, H / 2, 0);
      addBox(fg, W - 40, H - 40, D + 4, artMat, 0, H / 2, 2);
    }
  }

  function buildToiletOrSpiceJars(fg, dims, kind) {
    var W = dims.W || 400, H = dims.H || 780, D = dims.D || 650;
    if (kind === 'spice_jars') {
      var jarMat = mat({ color: 0xD8ECF8, roughness: 0.12, metalness: 0.08, transparent: true, opacity: 0.72 });
      var lidMat = mat({ color: 0x8B5A2B, roughness: 0.45, metalness: 0.1 });
      var count = 4;
      var step = W / count;
      for (var i = 0; i < count; i++) {
        var jx = -W / 2 + step / 2 + i * step;
        addCyl(fg, 32, 32, H * 0.80, 18, jarMat, jx, H * 0.40, 0);
        addCyl(fg, 34, 34, H * 0.18, 18, lidMat, jx, H * 0.89, 0);
      }
    } else {
      // Toilet WC
      var cerMat = mat({ color: 0xF8FAFC, roughness: 0.12, metalness: 0.04 });
      addBox(fg, W * 0.9, H * 0.52, D * 0.30, cerMat, 0, H * 0.72, -D / 2 + D * 0.15);
      addCyl(fg, W * 0.42, W * 0.30, H * 0.50, 24, cerMat, 0, H * 0.25, D * 0.12);
    }
  }

  function buildExtraDecors(fg, dims, kind) {
    var W = dims.W || 800, H = dims.H || 800, D = dims.D || 450;
    var woodMat = mat({ color: 0x8B5A2B, roughness: 0.45, metalness: 0.05 });
    var darkMat = mat({ color: 0x1E293B, roughness: 0.40, metalness: 0.55 });
    var fabricMat = mat({ color: 0xCBD5E1, roughness: 0.88, metalness: 0.02 });
    var brassMat = mat({ color: 0xD4AF37, roughness: 0.25, metalness: 0.88 });
    var lightMat = mat({ color: 0xFFFBEB, emissive: 0xFEF08A, emissiveIntensity: 0.45, roughness: 0.35 });

    if (kind === 'bar_stool') {
      addCyl(fg, W * 0.42, W * 0.42, 45, 24, fabricMat, 0, H - 22, 0);
      addCyl(fg, 22, 22, H - 45, 16, darkMat, 0, (H - 45) / 2, 0);
      addCyl(fg, W * 0.38, W * 0.42, 16, 24, darkMat, 0, 8, 0);
    } else if (kind === 'ceiling_fan') {
      addCyl(fg, 60, 60, 140, 20, darkMat, 0, H - 70, 0);
      addCyl(fg, 95, 95, 55, 24, brassMat, 0, H - 155, 0);
      for (var b = 0; b < 3; b++) {
        var ang = (b * Math.PI * 2) / 3;
        var blade = new THREE.Mesh(new THREE.BoxGeometry(W * 0.44, 10, 110), woodMat);
        blade.position.set(Math.cos(ang) * (W * 0.25), H - 155, Math.sin(ang) * (W * 0.25));
        blade.rotation.y = -ang;
        blade.castShadow = true;
        fg.add(blade);
      }
    } else if (kind === 'pendant_light') {
      addCyl(fg, 45, 45, 20, 16, darkMat, 0, H - 10, 0);
      addCyl(fg, 5, 5, H * 0.65, 10, darkMat, 0, H * 0.67, 0);
      addCyl(fg, W * 0.22, W * 0.48, H * 0.32, 24, lightMat, 0, H * 0.18, 0);
    } else if (kind === 'curtain') {
      addCyl(fg, 14, 14, W, 16, darkMat, 0, H - 20, 0, 0, 0, Math.PI / 2);
      var pleats = Math.max(6, Math.floor(W / 140));
      var pw = W / pleats;
      for (var p = 0; p < pleats; p++) {
        addBox(fg, pw * 0.82, H - 30, D * 0.7, fabricMat, -W / 2 + pw / 2 + p * pw, (H - 30) / 2, 0);
      }
    } else if (kind === 'ottoman') {
      addCyl(fg, W / 2, W / 2, H - 60, 24, fabricMat, 0, (H - 60) / 2 + 60, 0);
      addCyl(fg, W * 0.42, W * 0.45, 60, 24, darkMat, 0, 30, 0);
    } else if (kind === 'ro_purifier') {
      var whiteMat = mat({ color: 0xF8FAFC, roughness: 0.22, metalness: 0.08 });
      addBox(fg, W, H, D, whiteMat, 0, H / 2, 0);
      addBox(fg, W * 0.78, H * 0.45, 10, darkMat, 0, H * 0.62, D / 2 + 4);
    } else if (kind === 'bookshelf' || kind === 'pooja' || kind === 'shoe_rack' || kind === 'sideboard') {
      addBox(fg, 20, H, D, woodMat, -W / 2 + 10, H / 2, 0);
      addBox(fg, 20, H, D, woodMat, W / 2 - 10, H / 2, 0);
      addBox(fg, W, 20, D, woodMat, 0, H - 10, 0);
      addBox(fg, W, 20, D, woodMat, 0, 10, 0);
      var shelves = kind === 'bookshelf' ? 4 : 2;
      for (var s = 1; s <= shelves; s++) {
        addBox(fg, W - 40, 18, D - 10, woodMat, 0, (s * H) / (shelves + 1), 0);
      }
    } else {
      // Study table / Dressing table / Nightstand
      addBox(fg, W, 28, D, woodMat, 0, H - 14, 0);
      addBox(fg, W * 0.35, H * 0.32, D - 20, darkMat, W * 0.30, H - 14 - H * 0.16, 0);
      [[-W / 2 + 25, -D / 2 + 25], [W / 2 - 25, -D / 2 + 25], [-W / 2 + 25, D / 2 - 25], [W / 2 - 25, D / 2 - 25]].forEach(function (lp) {
        addBox(fg, 32, H - 28, 32, darkMat, lp[0], (H - 28) / 2, lp[1]);
      });
    }
  }

  function buildBatch3Decors(fg, dims, kind) {
    var W = dims.W || 600, H = dims.H || 600, D = dims.D || 450;
    var cerMat = mat({ color: 0xF8FAFC, roughness: 0.14, metalness: 0.05 });
    var woodMat = mat({ color: 0x8B5A2B, roughness: 0.45, metalness: 0.05 });
    var darkMat = mat({ color: 0x1E293B, roughness: 0.35, metalness: 0.65 });
    var brassMat = mat({ color: 0xD4AF37, roughness: 0.24, metalness: 0.88 });
    var glassMat = mat({ color: 0xCCE7F8, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.42 });
    var lightMat = mat({ color: 0xFFFBEB, emissive: 0xFEF08A, emissiveIntensity: 0.55, roughness: 0.3 });

    if (kind === 'bathtub') {
      addBox(fg, W, H * 0.85, D, cerMat, 0, H * 0.425, 0);
      addBox(fg, W - 110, 12, D - 110, glassMat, 0, H * 0.86, 0);
      addCyl(fg, 16, 16, 120, 16, brassMat, -W / 2 + 80, H * 0.92, 0);
    } else if (kind === 'shower_glass') {
      addBox(fg, 24, H, 24, darkMat, -W / 2 + 12, H / 2, 0);
      addBox(fg, W - 24, H, 12, glassMat, 12, H / 2, 0);
    } else if (kind === 'chandelier') {
      addCyl(fg, 50, 50, 20, 18, brassMat, 0, H - 10, 0);
      addCyl(fg, 6, 6, H * 0.55, 10, brassMat, 0, H * 0.72, 0);
      addCyl(fg, W * 0.48, W * 0.48, 22, 28, brassMat, 0, H * 0.42, 0);
      for (var i = 0; i < 6; i++) {
        var a = (i * Math.PI * 2) / 6;
        addCyl(fg, 32, 32, 70, 14, lightMat, Math.cos(a) * W * 0.44, H * 0.46, Math.sin(a) * W * 0.44);
      }
    } else if (kind === 'wall_sconce') {
      addBox(fg, W * 0.45, H * 0.35, 18, brassMat, 0, H * 0.5, -D / 2 + 9);
      addCyl(fg, W * 0.35, W * 0.45, H * 0.55, 20, lightMat, 0, H * 0.58, 0);
    } else if (kind === 'wall_clock') {
      addCyl(fg, Math.min(W, H) / 2, Math.min(W, H) / 2, D, 32, darkMat, 0, H / 2, 0, Math.PI / 2);
      addCyl(fg, Math.min(W, H) / 2 - 18, Math.min(W, H) / 2 - 18, D + 4, 32, cerMat, 0, H / 2, 2, Math.PI / 2);
    } else if (kind === 'small_appliance') {
      addBox(fg, W, H * 0.88, D, darkMat, 0, H * 0.44, 0);
      addBox(fg, W * 0.7, H * 0.14, 14, brassMat, 0, H * 0.72, D / 2 + 4);
    } else if (kind === 'tall_planter') {
      var leafMat = mat({ color: 0x3F7634, roughness: 0.80, metalness: 0.02 });
      addCyl(fg, W * 0.36, W * 0.26, H * 0.42, 20, cerMat, 0, H * 0.21, 0);
      addCyl(fg, W * 0.48, W * 0.14, H * 0.58, 18, leafMat, 0, H * 0.71, 0);
    } else if (kind === 'laundry_basket') {
      addCyl(fg, W * 0.48, W * 0.40, H, 20, woodMat, 0, H / 2, 0);
    } else {
      // Bench / Accent Chair / Wine Rack
      addBox(fg, W, 55, D, woodMat, 0, H - 28, 0);
      [[-W / 2 + 30, -D / 2 + 30], [W / 2 - 30, -D / 2 + 30], [-W / 2 + 30, D / 2 - 30], [W / 2 - 30, D / 2 - 30]].forEach(function (lp) {
        addBox(fg, 36, H - 55, 36, darkMat, lp[0], (H - 55) / 2, lp[1]);
      });
    }
  }

  function buildParametricDecor(furn, fg, dims) {
    var key = String((furn && (furn.parametricType || furn.decorType || furn.slug || furn.id)) || '').toLowerCase();
    var name = String((furn && furn.name) || '').toLowerCase();
    var combined = key + ' ' + name;

    if (/hob.*4|4.*burner.*hob/.test(combined)) { buildHobOrStove(fg, dims, 4, false); return true; }
    if (/hob.*3|3.*burner.*hob/.test(combined)) { buildHobOrStove(fg, dims, 3, false); return true; }
    if (/hob.*2|2.*burner.*hob/.test(combined)) { buildHobOrStove(fg, dims, 2, false); return true; }
    if (/stove.*4|4.*burner/.test(combined)) { buildHobOrStove(fg, dims, 4, true); return true; }
    if (/stove.*3|3.*burner/.test(combined)) { buildHobOrStove(fg, dims, 3, true); return true; }
    if (/stove.*2|2.*burner/.test(combined)) { buildHobOrStove(fg, dims, 2, true); return true; }
    if (/stove.*1|single.*burner/.test(combined)) { buildHobOrStove(fg, dims, 1, true); return true; }
    if (/chimney.*slant|slant.*chimney/.test(combined)) { buildChimney(fg, dims, 'slant'); return true; }
    if (/chimney.*curved|curved.*chimney/.test(combined)) { buildChimney(fg, dims, 'curved'); return true; }
    if (/chimney/.test(combined)) { buildChimney(fg, dims, 't'); return true; }
    if (/fridge.*double|double.*door.*fridge/.test(combined)) { buildFridge(fg, dims, true); return true; }
    if (/fridge|refrigerator/.test(combined)) { buildFridge(fg, dims, false); return true; }
    if (/wm_top|top.*load|top.*door.*wash/.test(combined)) { buildDishwasherOrWasher(fg, dims, 'wm_top'); return true; }
    if (/wm_front|front.*load|front.*door.*wash|washing/.test(combined)) { buildDishwasherOrWasher(fg, dims, 'wm_front'); return true; }
    if (/dishwasher/.test(combined)) { buildDishwasherOrWasher(fg, dims, 'dishwasher_builtin'); return true; }
    if (/sink.*railing|railing.*sink|drainboard/.test(combined)) { buildSink(fg, dims, 'railing'); return true; }
    if (/sink.*double|double.*bowl/.test(combined)) { buildSink(fg, dims, 'double'); return true; }
    if (/sink/.test(combined)) { buildSink(fg, dims, 'single'); return true; }
    if (/otg/.test(combined)) { buildOvenOrOTG(fg, dims, false); return true; }
    if (/oven/.test(combined)) { buildOvenOrOTG(fg, dims, true); return true; }
    if (/sofa.*l|l.*shaped/.test(combined)) { buildSofa(fg, dims, 'l_shaped'); return true; }
    if (/sofa.*4|4.*seater.*sofa/.test(combined)) { buildSofa(fg, dims, '4'); return true; }
    if (/sofa.*3|3.*seater.*sofa/.test(combined)) { buildSofa(fg, dims, '3'); return true; }
    if (/sofa.*2|2.*seater.*sofa/.test(combined)) { buildSofa(fg, dims, '2'); return true; }
    if (/sofa.*1|single.*seater.*sofa/.test(combined)) { buildSofa(fg, dims, '1'); return true; }
    if (/dining.*6|6.*seater/.test(combined)) { buildDiningTable(fg, dims, 6); return true; }
    if (/dining.*3|3.*seater.*dining/.test(combined)) { buildDiningTable(fg, dims, 3); return true; }
    if (/dining.*2|2.*seater.*dining/.test(combined)) { buildDiningTable(fg, dims, 2); return true; }
    if (/dining/.test(combined)) { buildDiningTable(fg, dims, 4); return true; }
    if (/carpet|rug/.test(combined)) { buildTeaTableOrCarpetOrLamp(fg, dims, 'carpet'); return true; }
    if (/lamp/.test(combined)) { buildTeaTableOrCarpetOrLamp(fg, dims, 'lamp'); return true; }
    if (/tea.*table|coffee.*table/.test(combined)) { buildTeaTableOrCarpetOrLamp(fg, dims, 'tea_table'); return true; }
    if (/mirror.*round|round.*mirror/.test(combined)) { buildMirrorOrFrameOrWallpaper(fg, dims, 'mirror_round'); return true; }
    if (/mirror/.test(combined)) { buildMirrorOrFrameOrWallpaper(fg, dims, 'mirror_rect'); return true; }
    if (/wallpaper/.test(combined)) { buildMirrorOrFrameOrWallpaper(fg, dims, 'wallpaper'); return true; }
    if (/frame/.test(combined)) { buildMirrorOrFrameOrWallpaper(fg, dims, 'frame'); return true; }
    if (/spice.*jar/.test(combined)) { buildToiletOrSpiceJars(fg, dims, 'spice_jars'); return true; }
    if (/toilet|wc/.test(combined)) { buildToiletOrSpiceJars(fg, dims, 'toilet'); return true; }
    if (/bar.*stool/.test(combined)) { buildExtraDecors(fg, dims, 'bar_stool'); return true; }
    if (/ceiling.*fan/.test(combined)) { buildExtraDecors(fg, dims, 'ceiling_fan'); return true; }
    if (/pendant|chandelier/.test(combined)) { buildExtraDecors(fg, dims, 'pendant_light'); return true; }
    if (/curtain/.test(combined)) { buildExtraDecors(fg, dims, 'curtain'); return true; }
    if (/ottoman|pouf/.test(combined)) { buildExtraDecors(fg, dims, 'ottoman'); return true; }
    if (/ro.*purifier|water.*purifier/.test(combined)) { buildExtraDecors(fg, dims, 'ro_purifier'); return true; }
    if (/bookshelf|bookcase/.test(combined)) { buildExtraDecors(fg, dims, 'bookshelf'); return true; }
    if (/pooja|mandir/.test(combined)) { buildExtraDecors(fg, dims, 'pooja'); return true; }
    if (/shoe.*rack/.test(combined)) { buildExtraDecors(fg, dims, 'shoe_rack'); return true; }
    if (/sideboard|console/.test(combined)) { buildExtraDecors(fg, dims, 'sideboard'); return true; }
    if (/study.*table|dressing.*table|nightstand/.test(combined)) { buildExtraDecors(fg, dims, 'table'); return true; }
    if (/bathtub|bath.*tub/.test(combined)) { buildBatch3Decors(fg, dims, 'bathtub'); return true; }
    if (/shower.*partition|shower.*glass/.test(combined)) { buildBatch3Decors(fg, dims, 'shower_glass'); return true; }
    if (/chandelier/.test(combined)) { buildBatch3Decors(fg, dims, 'chandelier'); return true; }
    if (/wall.*sconce|sconce/.test(combined)) { buildBatch3Decors(fg, dims, 'wall_sconce'); return true; }
    if (/wall.*clock|clock/.test(combined)) { buildBatch3Decors(fg, dims, 'wall_clock'); return true; }
    if (/coffee.*maker|toaster|kettle|air.*fryer/.test(combined)) { buildBatch3Decors(fg, dims, 'small_appliance'); return true; }
    if (/tall.*planter|planter/.test(combined)) { buildBatch3Decors(fg, dims, 'tall_planter'); return true; }
    if (/laundry.*basket/.test(combined)) { buildBatch3Decors(fg, dims, 'laundry_basket'); return true; }
    if (/lounge.*bench|bench|wine.*rack/.test(combined)) { buildBatch3Decors(fg, dims, 'bench'); return true; }
    return false;
  }

  root.OrbixParametricDecors = {
    build: buildParametricDecor
  };
})(typeof window !== 'undefined' ? window : this);
