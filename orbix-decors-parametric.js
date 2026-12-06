/* ═══════════════════════════════════════════════════════════════════════════════
   ORBIX STUDIO — High-Realism Parametric 2D/3D Decor & Appliance Builders
   PBR procedural textures (woodgrain, boucle/linen fabric, veined marble, brushed
   stainless steel, woven Berber rug, fluted plaster & art), soft beveled geometry,
   tactile micro-details, and 100% W × H × D dimensional scaling (Three.js r128).
   ═══════════════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  var _texCache = {};
  var _matCache = {};

  function getPhysClass() {
    return (typeof THREE !== 'undefined' && typeof THREE.MeshPhysicalMaterial === 'function')
      ? THREE.MeshPhysicalMaterial
      : THREE.MeshStandardMaterial;
  }

  function makeCanvasTex(cacheKey, size, drawFn, repX, repY, isColor) {
    if (_texCache[cacheKey]) return _texCache[cacheKey];
    if (typeof document === 'undefined' || typeof THREE === 'undefined' || typeof THREE.CanvasTexture !== 'function') {
      return null;
    }
    try {
      var cv = document.createElement('canvas');
      cv.width = size;
      cv.height = size;
      var ctx = cv.getContext('2d');
      if (!ctx) return null;
      drawFn(ctx, size);
      var tex = new THREE.CanvasTexture(cv);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repX || 1, repY || 1);
      tex.anisotropy = 4;
      if (isColor && THREE.sRGBEncoding !== undefined) {
        tex.encoding = THREE.sRGBEncoding;
      }
      tex.needsUpdate = true;
      _texCache[cacheKey] = tex;
      return tex;
    } catch (_) {
      return null;
    }
  }

  function hashSeed(str) {
    var h = 2166136261;
    var s = String(str || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0);
  }

  function hexToRgb(hex) {
    var n = typeof hex === 'number' ? hex : parseInt(String(hex || '888888').replace('#', ''), 16);
    if (isNaN(n)) n = 0x888888;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function clamp255(v) { return Math.max(0, Math.min(255, Math.round(v))); }

  function getFabricMaps(hexColor, rep) {
    var key = 'fab_' + hexColor + '_' + (rep || 3);
    var rgb = hexToRgb(hexColor);
    var colorTex = makeCanvasTex(key + '_c', 128, function (ctx, s) {
      ctx.fillStyle = 'rgb(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ')';
      ctx.fillRect(0, 0, s, s);
      // Warm boucle / linen crosshatch slubs
      for (var y = 0; y < s; y += 4) {
        var tone = ((y / 4) % 2 === 0) ? 10 : -10;
        ctx.fillStyle = 'rgba(' + clamp255(rgb.r + tone) + ',' + clamp255(rgb.g + tone) + ',' + clamp255(rgb.b + tone) + ',0.35)';
        ctx.fillRect(0, y, s, 2);
      }
      for (var x = 0; x < s; x += 4) {
        var tone2 = ((x / 4) % 2 === 0) ? 8 : -9;
        ctx.fillStyle = 'rgba(' + clamp255(rgb.r + tone2) + ',' + clamp255(rgb.g + tone2) + ',' + clamp255(rgb.b + tone2) + ',0.28)';
        ctx.fillRect(x, 0, 2, s);
      }
      var seed = hashSeed(key);
      for (var i = 0; i < 420; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        var px = seed % s;
        var py = (seed >>> 8) % s;
        var d = ((seed >>> 16) % 24) - 12;
        ctx.fillStyle = 'rgba(' + clamp255(rgb.r + d) + ',' + clamp255(rgb.g + d) + ',' + clamp255(rgb.b + d) + ',0.28)';
        ctx.fillRect(px, py, 2, 2);
      }
    }, rep || 3, rep || 3, true);

    var bumpTex = makeCanvasTex('fab_bump_' + (rep || 3), 128, function (ctx, s) {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      for (var y = 0; y < s; y += 4) {
        ctx.fillStyle = ((y / 4) % 2 === 0) ? '#9a9a9a' : '#686868';
        ctx.fillRect(0, y, s, 2);
      }
      for (var x = 0; x < s; x += 4) {
        ctx.fillStyle = ((x / 4) % 2 === 0) ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.22)';
        ctx.fillRect(x, 0, 2, s);
      }
    }, rep || 3, rep || 3, false);

    return { map: colorTex, bumpMap: bumpTex };
  }

  function getWoodMaps(hexColor, repX, repY) {
    var key = 'wood_' + hexColor + '_' + (repX || 1) + 'x' + (repY || 1);
    var rgb = hexToRgb(hexColor);
    var map = makeCanvasTex(key + '_c', 256, function (ctx, s) {
      ctx.fillStyle = 'rgb(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ')';
      ctx.fillRect(0, 0, s, s);
      var seed = hashSeed(key);
      for (var y = 0; y < s; y++) {
        var wave = Math.sin(y * 0.14) * 10 + Math.sin(y * 0.43) * 5;
        seed = (seed * 1664525 + 1013904223) >>> 0;
        var jit = ((seed % 14) - 7);
        var d = wave + jit;
        ctx.fillStyle = 'rgba(' + clamp255(rgb.r + d) + ',' + clamp255(rgb.g + d * 0.85) + ',' + clamp255(rgb.b + d * 0.7) + ',0.38)';
        ctx.fillRect(0, y, s, 1);
      }
      // Natural wood cathedral rings
      for (var c = 0; c < 6; c++) {
        ctx.strokeStyle = 'rgba(' + clamp255(rgb.r - 28) + ',' + clamp255(rgb.g - 22) + ',' + clamp255(rgb.b - 18) + ',0.18)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        var cy = (c + 0.5) * (s / 6);
        for (var x = 0; x <= s; x += 8) {
          var yy = cy + Math.sin(x * 0.03 + c) * 10;
          if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
    }, repX || 1, repY || 1, true);

    var bump = makeCanvasTex('wood_bump_' + (repX || 1) + 'x' + (repY || 1), 256, function (ctx, s) {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      for (var y = 0; y < s; y += 2) {
        var v = clamp255(128 + Math.sin(y * 0.25) * 26);
        ctx.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
        ctx.fillRect(0, y, s, 2);
      }
    }, repX || 1, repY || 1, false);

    return { map: map, bumpMap: bump };
  }

  function getMarbleTex(hexBase) {
    var key = 'marble_' + (hexBase || 0xF2EFE9);
    var rgb = hexToRgb(hexBase || 0xF2EFE9);
    return makeCanvasTex(key, 256, function (ctx, s) {
      ctx.fillStyle = 'rgb(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ')';
      ctx.fillRect(0, 0, s, s);
      // Soft mineral clouds
      var seed = hashSeed(key);
      for (var i = 0; i < 18; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        var cx = seed % s, cy = (seed >>> 8) % s, rad = 35 + ((seed >>> 16) % 55);
        var grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
        grad.addColorStop(0, 'rgba(180,175,168,0.16)');
        grad.addColorStop(1, 'rgba(180,175,168,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, s, s);
      }
      // Fine Calacatta grey-gold veins
      for (var v = 0; v < 7; v++) {
        ctx.strokeStyle = (v % 3 === 0) ? 'rgba(168,140,96,0.22)' : 'rgba(120,126,136,0.28)';
        ctx.lineWidth = (v % 2 === 0) ? 1.6 : 0.9;
        ctx.beginPath();
        var x = 0, y = (v * 38) % s;
        ctx.moveTo(x, y);
        for (var st = 1; st <= 16; st++) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          x = (st / 16) * s;
          y += ((seed % 28) - 13);
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }, 1, 1, true);
  }

  function getSteelBump() {
    return makeCanvasTex('steel_brushed_bump', 128, function (ctx, s) {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      var seed = 424242;
      for (var y = 0; y < s; y++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        var g = clamp255(116 + (seed % 28));
        ctx.fillStyle = 'rgb(' + g + ',' + g + ',' + g + ')';
        ctx.fillRect(0, y, s, 1);
      }
    }, 2, 2, false);
  }

  function getRugTex() {
    return makeCanvasTex('rug_berber_tex', 256, function (ctx, s) {
      ctx.fillStyle = '#DBD2C4';
      ctx.fillRect(0, 0, s, s);
      // Tufted fiber texture
      var seed = 918273;
      for (var i = 0; i < 1400; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        var px = seed % s, py = (seed >>> 8) % s;
        ctx.fillStyle = (i % 2 === 0) ? 'rgba(255,252,246,0.28)' : 'rgba(130,118,104,0.18)';
        ctx.fillRect(px, py, 2, 2);
      }
      // Subtle geometric Berber diamond trellis
      ctx.strokeStyle = 'rgba(72, 62, 54, 0.34)';
      ctx.lineWidth = 3;
      var step = 64;
      for (var gy = 0; gy < s; gy += step) {
        for (var gx = 0; gx < s; gx += step) {
          ctx.beginPath();
          ctx.moveTo(gx + step / 2, gy + 4);
          ctx.lineTo(gx + step - 4, gy + step / 2);
          ctx.lineTo(gx + step / 2, gy + step - 4);
          ctx.lineTo(gx + 4, gy + step / 2);
          ctx.closePath();
          ctx.stroke();
        }
      }
    }, 3, 2, true);
  }

  function getTvScreenTex() {
    return makeCanvasTex('oled_tv_screen', 256, function (ctx, s) {
      var g = ctx.createLinearGradient(0, 0, s, s);
      g.addColorStop(0, '#0b1426');
      g.addColorStop(0.45, '#193550');
      g.addColorStop(0.75, '#4c382c');
      g.addColorStop(1, '#090e18');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      // Subtle warm gallery glow highlight
      var rg = ctx.createRadialGradient(s * 0.52, s * 0.44, 6, s * 0.52, s * 0.44, s * 0.48);
      rg.addColorStop(0, 'rgba(255, 224, 178, 0.42)');
      rg.addColorStop(0.55, 'rgba(99, 179, 237, 0.16)');
      rg.addColorStop(1, 'rgba(10, 15, 25, 0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, s, s);
    }, 1, 1, true);
  }

  function getArtTex() {
    return makeCanvasTex('framed_art_tex', 256, function (ctx, s) {
      ctx.fillStyle = '#F3ECE1';
      ctx.fillRect(0, 0, s, s);
      // Minimalist warm arch + organic botanical composition
      ctx.fillStyle = '#C97B53';
      ctx.beginPath();
      ctx.arc(s * 0.48, s * 0.55, s * 0.28, Math.PI, 0);
      ctx.lineTo(s * 0.76, s * 0.86);
      ctx.lineTo(s * 0.20, s * 0.86);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#1D352B';
      ctx.beginPath();
      ctx.arc(s * 0.62, s * 0.34, s * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(s * 0.30, s * 0.84);
      ctx.quadraticCurveTo(s * 0.46, s * 0.42, s * 0.64, s * 0.22);
      ctx.stroke();
    }, 1, 1, true);
  }

  function getWallpaperTex() {
    return makeCanvasTex('fluted_wallpaper', 256, function (ctx, s) {
      ctx.fillStyle = '#E6DED1';
      ctx.fillRect(0, 0, s, s);
      for (var x = 0; x < s; x += 16) {
        var grad = ctx.createLinearGradient(x, 0, x + 16, 0);
        grad.addColorStop(0, 'rgba(130,118,104,0.26)');
        grad.addColorStop(0.35, 'rgba(255,252,247,0.30)');
        grad.addColorStop(1, 'rgba(155,142,126,0.18)');
        ctx.fillStyle = grad;
        ctx.fillRect(x, 0, 16, s);
      }
    }, 4, 1, true);
  }

  function mat(opts, cacheKey) {
    if (cacheKey && _matCache[cacheKey]) return _matCache[cacheKey];
    var m = new THREE.MeshStandardMaterial(opts);
    if (cacheKey) {
      m.userData = { isSharedCachedMaterial: true };
      _matCache[cacheKey] = m;
    }
    return m;
  }

  function physMat(opts, cacheKey) {
    if (cacheKey && _matCache[cacheKey]) return _matCache[cacheKey];
    var MatCls = getPhysClass();
    var m = new MatCls(opts);
    if (cacheKey) {
      m.userData = { isSharedCachedMaterial: true };
      _matCache[cacheKey] = m;
    }
    return m;
  }

  function fabricMat(hex, rep, cacheKey) {
    var k = cacheKey || ('fab_' + hex + '_' + (rep || 3));
    if (_matCache[k]) return _matCache[k];
    var fm = getFabricMaps(hex, rep || 3);
    return mat({
      color: fm.map ? 0xFFFFFF : hex,
      map: fm.map || null,
      bumpMap: fm.bumpMap || null,
      bumpScale: 2.2,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.55
    }, k);
  }

  function woodMat(hex, repX, repY, cacheKey) {
    var k = cacheKey || ('wood_' + hex + '_' + (repX || 1) + 'x' + (repY || 1));
    if (_matCache[k]) return _matCache[k];
    var wm = getWoodMaps(hex, repX || 1, repY || 1);
    return physMat({
      color: wm.map ? 0xFFFFFF : hex,
      map: wm.map || null,
      bumpMap: wm.bumpMap || null,
      bumpScale: 1.6,
      roughness: 0.36,
      metalness: 0.02,
      clearcoat: 0.35,
      clearcoatRoughness: 0.32,
      envMapIntensity: 0.92
    }, k);
  }

  function steelMat(tint, rough) {
    var k = 'steel_' + (tint || 0xD4D9DF) + '_' + (rough || 0.22);
    if (_matCache[k]) return _matCache[k];
    return mat({
      color: tint || 0xD4D9DF,
      roughness: rough || 0.22,
      metalness: 0.9,
      bumpMap: getSteelBump(),
      bumpScale: 0.7,
      envMapIntensity: 1.35
    }, k);
  }

  function brassMat() {
    return mat({ color: 0xD4AF37, roughness: 0.22, metalness: 0.88, envMapIntensity: 1.35 }, 'shared_brass');
  }

  function ceramicMat(tint) {
    var k = 'cer_' + (tint || 0xF8FAFC);
    return physMat({
      color: tint || 0xF8FAFC,
      roughness: 0.08,
      metalness: 0.04,
      clearcoat: 0.95,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.25
    }, k);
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

  function addRoundBox(parent, w, h, d, r, material, x, y, z, rx, ry, rz, bevel) {
    var W = Math.max(2, w), H = Math.max(2, h), D = Math.max(2, d);
    var geo = null;
    if (typeof THREE.Shape === 'function' && typeof THREE.ExtrudeGeometry === 'function') {
      var bev = Math.max(1, Math.min(bevel || 6, W * 0.14, H * 0.18, D * 0.18));
      var coreW = Math.max(1, W - bev * 2);
      var coreH = Math.max(1, H - bev * 2);
      var coreD = Math.max(1, D - bev * 2);
      var rad = Math.max(1, Math.min(r || 10, coreW * 0.45, coreH * 0.45));
      var hw = coreW / 2, hh = coreH / 2;
      var sh = new THREE.Shape();
      sh.moveTo(-hw + rad, -hh);
      sh.lineTo(hw - rad, -hh);
      sh.quadraticCurveTo(hw, -hh, hw, -hh + rad);
      sh.lineTo(hw, hh - rad);
      sh.quadraticCurveTo(hw, hh, hw - rad, hh);
      sh.lineTo(-hw + rad, hh);
      sh.quadraticCurveTo(-hw, hh, -hw, hh - rad);
      sh.lineTo(-hw, -hh + rad);
      sh.quadraticCurveTo(-hw, -hh, -hw + rad, -hh);
      geo = new THREE.ExtrudeGeometry(sh, {
        steps: 1,
        depth: coreD,
        bevelEnabled: true,
        bevelThickness: bev,
        bevelSize: bev,
        bevelSegments: 2,
        curveSegments: 6
      });
      if (typeof geo.center === 'function') geo.center();
    } else {
      geo = new THREE.BoxGeometry(W, H, D);
    }
    var m = new THREE.Mesh(geo, material);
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
    var glassMat = physMat({ color: 0x0B0D11, roughness: 0.05, metalness: 0.15, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.4 }, 'hob_crystal_glass');
    var sSteel = steelMat(0xCFD6DF, 0.20);
    var brass = brassMat();
    var trivetMat = mat({ color: 0x1A1D22, roughness: 0.78, metalness: 0.45 }, 'cast_iron_trivet');
    var ignGlow = mat({ color: 0x38BDF8, emissive: 0x0EA5E9, emissiveIntensity: 0.85, roughness: 0.2 }, 'hob_ign_led');

    var baseH = isFreestandingStove ? Math.max(32, H * 0.56) : Math.max(12, H * 0.36);
    addRoundBox(fg, W - 4, baseH, D - 4, 14, isFreestandingStove ? sSteel : sSteel, 0, baseH / 2, 0, 0, 0, 0, 3);
    addRoundBox(fg, W - (isFreestandingStove ? 16 : 6), 8, D - (isFreestandingStove ? 16 : 6), 12, glassMat, 0, baseH + 3, 0, 0, 0, 0, 2);

    var n = Math.max(1, Math.min(4, burners || 3));
    var positions = [];
    if (n === 1) positions.push([0, -D * 0.04]);
    else if (n === 2) positions.push([-W * 0.24, -D * 0.04], [W * 0.24, -D * 0.04]);
    else if (n === 3) positions.push([-W * 0.28, D * 0.08], [0, -D * 0.15], [W * 0.28, D * 0.08]);
    else positions.push([-W * 0.23, -D * 0.17], [W * 0.23, -D * 0.17], [-W * 0.23, D * 0.12], [W * 0.23, D * 0.12]);

    var topY = baseH + 7;
    positions.forEach(function (p, idx) {
      var rScale = (n >= 3 && idx === 1) ? 0.82 : 1.0;
      addCyl(fg, 58 * rScale, 62 * rScale, 5, 28, sSteel, p[0], topY + 2.5, p[1]);
      addCyl(fg, 34 * rScale, 36 * rScale, 9, 24, brass, p[0], topY + 8, p[1]);
      addCyl(fg, 24 * rScale, 28 * rScale, 4, 24, trivetMat, p[0], topY + 13, p[1]);
      // Cast-iron pan support crossbars + diagonal spider legs
      addBox(fg, 128 * rScale, 9, 8, trivetMat, p[0], topY + 14, p[1]);
      addBox(fg, 8, 9, 128 * rScale, trivetMat, p[0], topY + 14, p[1]);
      addBox(fg, 108 * rScale, 7, 7, trivetMat, p[0], topY + 14, p[1], 0, Math.PI / 4, 0);
      addBox(fg, 108 * rScale, 7, 7, trivetMat, p[0], topY + 14, p[1], 0, -Math.PI / 4, 0);
    });

    for (var k = 0; k < n; k++) {
      var kx = (n === 1) ? 0 : (-W * 0.28 + k * ((W * 0.56) / (n - 1)));
      addCyl(fg, 16, 17, 4, 20, trivetMat, kx, topY + 2, D / 2 - 30);
      addCyl(fg, 12, 13, 12, 20, sSteel, kx, topY + 9, D / 2 - 30);
      addBox(fg, 3, 4, 10, brass, kx, topY + 15, D / 2 - 35);
    }
    addBox(fg, 18, 3, 4, ignGlow, W * 0.38, topY + 2, D / 2 - 30);
  }

  function buildChimney(fg, dims, variant) {
    var W = dims.W || 600, H = dims.H || 750, D = dims.D || 480;
    var bodyMat = mat({ color: 0x22262C, roughness: 0.34, metalness: 0.72, bumpMap: getSteelBump(), bumpScale: 0.5 }, 'chimney_dark');
    var glassMat = physMat({ color: 0x0B1019, roughness: 0.05, metalness: 0.2, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.45 }, 'chimney_glass');
    var sSteel = steelMat(0xCFD6DF, 0.20);
    var ledMat = mat({ color: 0xFFE8B0, emissive: 0xFCD34D, emissiveIntensity: 0.9, roughness: 0.25 }, 'chimney_task_led');
    var ctrlLed = mat({ color: 0x38BDF8, emissive: 0x0284C7, emissiveIntensity: 0.85 }, 'chimney_ctrl_led');
    var baffleMat = mat({ color: 0x475569, roughness: 0.45, metalness: 0.8 }, 'chimney_baffle');
    var ductW = Math.min(270, W * 0.44), ductD = Math.min(250, D * 0.52);

    if (variant === 'slant') {
      addRoundBox(fg, ductW, H * 0.56, ductD, 8, bodyMat, 0, H * 0.72, -D / 2 + ductD / 2, 0, 0, 0, 3);
      addRoundBox(fg, W, H * 0.48, 38, 12, glassMat, 0, H * 0.30, -D * 0.04, -0.45, 0, 0, 4);
      addRoundBox(fg, W - 26, 16, 22, 6, sSteel, 0, H * 0.09, D * 0.14, 0, 0, 0, 2);
      addBox(fg, 90, 14, 4, ctrlLed, 0, H * 0.30, D * 0.01, -0.45, 0, 0);
    } else if (variant === 'curved') {
      addRoundBox(fg, ductW, H * 0.72, ductD, 8, sSteel, 0, H * 0.64, -D / 2 + ductD / 2, 0, 0, 0, 3);
      addRoundBox(fg, W * 0.70, 72, D * 0.72, 10, bodyMat, 0, 46, -D * 0.04, 0, 0, 0, 3);
      // Curved tempered glass canopy hood
      var archSegs = 7;
      for (var i = 0; i < archSegs; i++) {
        var frac = (i / (archSegs - 1)) - 0.5;
        var segX = frac * (W * 0.86);
        var segY = 76 - Math.pow(frac * 2, 2) * 28;
        var tilt = -frac * 0.52;
        addRoundBox(fg, (W / archSegs) * 1.18, 10, D - 10, 4, glassMat, segX, segY, 0, 0, 0, tilt, 2);
      }
      addBox(fg, 100, 14, 4, ctrlLed, 0, 46, D * 0.32 + 2);
    } else {
      addRoundBox(fg, ductW, H * 0.82, ductD, 8, bodyMat, 0, H * 0.59, -D / 2 + ductD / 2, 0, 0, 0, 3);
      addRoundBox(fg, W, Math.max(60, H * 0.15), D, 8, bodyMat, 0, Math.max(30, H * 0.08), 0, 0, 0, 0, 3);
      addBox(fg, W - 8, 22, 8, glassMat, 0, Math.max(24, H * 0.07), D / 2 - 2);
      addBox(fg, 90, 10, 4, ctrlLed, 0, Math.max(24, H * 0.07), D / 2 + 2);
    }
    // Underside baffle grille & warm LED spots
    addBox(fg, W * 0.66, 6, D * 0.62, baffleMat, 0, 4, -D * 0.04);
    addCyl(fg, 16, 16, 4, 16, ledMat, -W * 0.24, 2, -D * 0.16);
    addCyl(fg, 16, 16, 4, 16, ledMat, W * 0.24, 2, -D * 0.16);
  }

  function buildFridge(fg, dims, isDouble) {
    var W = dims.W || 850, H = dims.H || 1800, D = dims.D || 700;
    var bodyMat = steelMat(0xB8C2CE, 0.30);
    var doorMat = steelMat(0xCBD4DF, 0.20);
    var recessMat = mat({ color: 0x0F172A, roughness: 0.22, metalness: 0.75 }, 'fridge_recess');
    var handleMat = steelMat(0xE2E8F0, 0.14);
    var ledMat = mat({ color: 0x38BDF8, emissive: 0x0284C7, emissiveIntensity: 0.9 }, 'fridge_led');

    // Plinth + leveling feet
    addBox(fg, W - 20, 28, D - 40, recessMat, 0, 14, -10);
    addRoundBox(fg, W, H - 28, D - 28, 12, bodyMat, 0, (H + 28) / 2, -14, 0, 0, 0, 4);

    if (isDouble) {
      var dw = W / 2 - 4;
      addRoundBox(fg, dw, H - 38, 28, 10, doorMat, -W / 4 - 2, (H + 28) / 2, D / 2 - 14, 0, 0, 0, 4);
      addRoundBox(fg, dw, H - 38, 28, 10, doorMat, W / 4 + 2, (H + 28) / 2, D / 2 - 14, 0, 0, 0, 4);
      // Slim external ice/water dispenser alcove on left door
      addRoundBox(fg, Math.min(180, dw * 0.45), 260, 10, 8, recessMat, -W / 4 - 2, H * 0.58, D / 2 - 2, 0, 0, 0, 2);
      addBox(fg, Math.min(120, dw * 0.32), 28, 4, ledMat, -W / 4 - 2, H * 0.64, D / 2 + 4);
      // Tubular handles with standoffs
      [-26, 26].forEach(function (hx) {
        addCyl(fg, 9, 9, H * 0.46, 16, handleMat, hx, H * 0.52, D / 2 + 22);
        addCyl(fg, 6, 6, 22, 12, recessMat, hx, H * 0.70, D / 2 + 11, Math.PI / 2);
        addCyl(fg, 6, 6, 22, 12, recessMat, hx, H * 0.34, D / 2 + 11, Math.PI / 2);
      });
    } else {
      addRoundBox(fg, W - 8, H * 0.65, 28, 10, doorMat, 0, H * 0.34 + 14, D / 2 - 14, 0, 0, 0, 4);
      addRoundBox(fg, W - 8, H * 0.30, 28, 10, doorMat, 0, H * 0.84, D / 2 - 14, 0, 0, 0, 4);
      addBox(fg, 90, 22, 4, ledMat, 0, H * 0.88, D / 2 + 1);
      addCyl(fg, 8, 8, H * 0.36, 16, handleMat, W / 2 - 34, H * 0.42, D / 2 + 20);
      addCyl(fg, 8, 8, H * 0.16, 16, handleMat, W / 2 - 34, H * 0.84, D / 2 + 20);
    }
  }

  function buildDishwasherOrWasher(fg, dims, kind) {
    var W = dims.W || 600, H = dims.H || 850, D = dims.D || 600;
    var bodyMat = kind === 'dishwasher_builtin'
      ? steelMat(0x475569, 0.28)
      : physMat({ color: 0xF8FAFC, roughness: 0.18, metalness: 0.12, clearcoat: 0.65, envMapIntensity: 1.0 }, 'wm_white');
    var darkMat = mat({ color: 0x0F172A, roughness: 0.16, metalness: 0.65 }, 'wm_dark');
    var chromeMat = steelMat(0xE2E8F0, 0.10);
    var glassMat = physMat({ color: 0x1E293B, roughness: 0.05, metalness: 0.2, clearcoat: 1.0, transparent: true, opacity: 0.78 }, 'wm_glass');
    var ledMat = mat({ color: 0x38BDF8, emissive: 0x0284C7, emissiveIntensity: 0.85 }, 'wm_led');

    addRoundBox(fg, W, H, D, 12, bodyMat, 0, H / 2, 0, 0, 0, 0, 4);
    if (kind === 'wm_front') {
      addRoundBox(fg, W - 18, 105, 14, 8, darkMat, 0, H - 60, D / 2 + 1, 0, 0, 0, 3);
      addBox(fg, W * 0.26, 48, 4, ledMat, W * 0.28, H - 60, D / 2 + 9);
      addCyl(fg, 24, 24, 18, 24, chromeMat, 0, H - 60, D / 2 + 10, Math.PI / 2);
      var r = Math.min(W, H) * 0.28;
      if (typeof THREE.TorusGeometry === 'function') {
        var bez = new THREE.Mesh(new THREE.TorusGeometry(r, 18, 16, 36), chromeMat);
        bez.position.set(0, H * 0.43, D / 2 + 4);
        bez.castShadow = true;
        fg.add(bez);
      } else {
        addCyl(fg, r, r, 24, 28, chromeMat, 0, H * 0.43, D / 2 + 2, Math.PI / 2);
      }
      addCyl(fg, r * 0.82, r * 0.82, 16, 28, glassMat, 0, H * 0.43, D / 2 + 4, Math.PI / 2);
      addCyl(fg, r * 0.68, r * 0.60, 40, 24, chromeMat, 0, H * 0.43, D / 2 - 22, Math.PI / 2);
    } else if (kind === 'wm_top') {
      addRoundBox(fg, W - 36, 14, D - 100, 10, glassMat, 0, H + 4, 20, 0, 0, 0, 3);
      addRoundBox(fg, W - 24, 42, 74, 8, darkMat, 0, H + 18, -D / 2 + 40, 0, 0, 0, 3);
      addBox(fg, 90, 20, 4, ledMat, 0, H + 24, -D / 2 + 78);
    } else {
      addRoundBox(fg, W - 12, 90, 14, 6, darkMat, 0, H - 55, D / 2 + 2, 0, 0, 0, 3);
      addBox(fg, 70, 22, 4, ledMat, 0, H - 55, D / 2 + 10);
      addCyl(fg, 8, 8, W * 0.66, 16, chromeMat, 0, H - 125, D / 2 + 16, 0, 0, Math.PI / 2);
    }
  }

  function buildSink(fg, dims, variant) {
    var W = dims.W || 750, H = dims.H || 220, D = dims.D || 500;
    var sSteel = steelMat(0xCFD6DF, 0.18);
    var bowlFloorMat = steelMat(0x94A3B8, 0.28);
    var darkMat = mat({ color: 0x334155, roughness: 0.45, metalness: 0.8 }, 'sink_strainer');
    var chrome = physMat({ color: 0xF8FAFC, roughness: 0.04, metalness: 0.98, clearcoat: 1.0, envMapIntensity: 1.5 }, 'sink_chrome');

    addRoundBox(fg, W, 12, D, 12, sSteel, 0, 6, 0, 0, 0, 0, 3);
    function addBowl(cx, bw, bd) {
      var bh = Math.max(150, H * 0.78);
      addBox(fg, bw, 6, bd, bowlFloorMat, cx, -bh + 3, 8);
      addBox(fg, 8, bh, bd, sSteel, cx - bw / 2 + 4, -bh / 2, 8);
      addBox(fg, 8, bh, bd, sSteel, cx + bw / 2 - 4, -bh / 2, 8);
      addBox(fg, bw, bh, 8, sSteel, cx, -bh / 2, 8 + bd / 2 - 4);
      addBox(fg, bw, bh, 8, sSteel, cx, -bh / 2, 8 - bd / 2 + 4);
      addCyl(fg, 36, 32, 6, 24, chrome, cx, -bh + 6, 8);
      addCyl(fg, 22, 22, 7, 20, darkMat, cx, -bh + 7, 8);
    }

    if (variant === 'double') {
      addBowl(-W * 0.23, W * 0.41, D * 0.74);
      addBowl(W * 0.23, W * 0.41, D * 0.74);
    } else if (variant === 'railing') {
      addBowl(-W * 0.20, W * 0.48, D * 0.74);
      for (var r = 0; r < 6; r++) {
        addCyl(fg, 4, 4, D * 0.72, 10, chrome, W * 0.14 + r * ((W * 0.28) / 5), 14, 8, Math.PI / 2);
      }
    } else {
      addBowl(0, W * 0.84, D * 0.74);
    }
    // Sculpted arched gooseneck mixer faucet
    var fx = (variant === 'double') ? 0 : (variant === 'railing' ? -W * 0.20 : 0);
    var fz = -D / 2 + 34;
    addCyl(fg, 18, 22, 20, 20, chrome, fx, 20, fz);
    addCyl(fg, 10, 11, 120, 16, chrome, fx, 85, fz);
    if (typeof THREE.TorusGeometry === 'function') {
      var arcR = 52;
      var neck = new THREE.Mesh(new THREE.TorusGeometry(arcR, 9, 12, 24, Math.PI), chrome);
      neck.rotation.y = Math.PI / 2;
      neck.position.set(fx, 145, fz + arcR);
      neck.castShadow = true;
      fg.add(neck);
      addCyl(fg, 12, 14, 28, 16, chrome, fx, 134, fz + arcR * 2);
    } else {
      addCyl(fg, 8, 8, 95, 14, chrome, fx, 165, fz + 45, Math.PI / 2.6);
    }
    addCyl(fg, 5, 5, 52, 12, chrome, fx + 24, 52, fz, 0, 0, -Math.PI / 4);
  }

  function buildOvenOrOTG(fg, dims, isFloor) {
    var W = dims.W || 600, H = dims.H || (isFloor ? 850 : 380), D = dims.D || 500;
    var bodyMat = steelMat(0x1E2228, 0.30);
    var glassMat = physMat({ color: 0x090D16, roughness: 0.05, metalness: 0.18, clearcoat: 1.0, envMapIntensity: 1.4 }, 'oven_glass');
    var sSteel = steelMat(0xCBD5E1, 0.20);
    var ledMat = mat({ color: 0xFBBF24, emissive: 0xF59E0B, emissiveIntensity: 0.65 }, 'oven_glow');

    addRoundBox(fg, W, H, D, 10, bodyMat, 0, H / 2, 0, 0, 0, 0, 4);
    addRoundBox(fg, W - 44, H * 0.62, 14, 8, glassMat, 0, H * 0.45, D / 2 + 2, 0, 0, 0, 2);
    addBox(fg, W - 120, 14, 4, ledMat, 0, H * 0.45, D / 2 - 4);
    addCyl(fg, 8, 8, W - 70, 16, sSteel, 0, H * 0.72, D / 2 + 16, 0, 0, Math.PI / 2);
    for (var k = 0; k < 3; k++) {
      addCyl(fg, 13, 13, 14, 18, sSteel, -W * 0.25 + k * (W * 0.25), H * 0.88, D / 2 + 6, Math.PI / 2);
    }
  }

  function buildSofa(fg, dims, variant) {
    var W = dims.W || 2100, H = dims.H || 850, D = dims.D || 900;
    var legH = 115;
    var seatBaseH = 260;
    var armW = Math.min(145, W * 0.14);

    var fabMain = fabricMat(0x8E8579, 4, 'sofa_main_fab');
    var fabCush = fabricMat(0xABA296, 4, 'sofa_cush_fab');
    var fabAccent1 = fabricMat(0xC27849, 3, 'sofa_throw_terracotta');
    var fabAccent2 = fabricMat(0x5E7466, 3, 'sofa_throw_sage');
    var plinthWood = woodMat(0x5A3D28, 2, 1, 'sofa_walnut_rail');
    var brass = brassMat();

    // Solid walnut base apron rail + tapered legs with brass tips
    var railH = 38;
    addRoundBox(fg, W - 40, railH, D - 40, 10, plinthWood, 0, legH + railH / 2, 0, 0, 0, 0, 3);
    [[-W / 2 + 70, -D / 2 + 70], [W / 2 - 70, -D / 2 + 70], [-W / 2 + 70, D / 2 - 70], [W / 2 - 70, D / 2 - 70]].forEach(function (lp) {
      addCyl(fg, 20, 13, legH * 0.7, 16, plinthWood, lp[0], legH * 0.65, lp[1]);
      addCyl(fg, 13, 10, legH * 0.3, 16, brass, lp[0], legH * 0.15, lp[1]);
    });

    var deckY = legH + railH;
    if (variant === 'l_shaped') {
      var mainD = Math.min(D * 0.54, 920);
      var chaiseW = Math.min(W * 0.38, 950);
      addRoundBox(fg, W, seatBaseH, mainD, 16, fabMain, 0, deckY + seatBaseH / 2, -D / 2 + mainD / 2, 0, 0, 0, 6);
      addRoundBox(fg, W, H - deckY, 170, 18, fabMain, 0, deckY + (H - deckY) / 2, -D / 2 + 85, 0, 0, 0, 8);
      addRoundBox(fg, chaiseW - 12, seatBaseH + 115, D - 40, 18, fabCush, W / 2 - chaiseW / 2, deckY + (seatBaseH + 115) / 2, 10, 0, 0, 0, 8);
      addRoundBox(fg, W - chaiseW - armW, 125, mainD - 180, 18, fabCush, -armW / 2 + (W - chaiseW - armW) / 2 - (W / 2 - armW), deckY + seatBaseH + 56, -D / 2 + mainD / 2 + 75, 0, 0, 0, 8);
      addRoundBox(fg, armW, seatBaseH + 210, mainD, 22, fabMain, -W / 2 + armW / 2, deckY + (seatBaseH + 210) / 2, -D / 2 + mainD / 2, 0, 0, 0, 10);
      addRoundBox(fg, armW, seatBaseH + 210, D, 22, fabMain, W / 2 - armW / 2, deckY + (seatBaseH + 210) / 2, 0, 0, 0, 0, 10);
      // Throw pillows
      addRoundBox(fg, 220, 220, 75, 20, fabAccent1, -W / 2 + armW + 120, deckY + seatBaseH + 185, -D / 2 + 210, -0.18, 0.32, 0, 8);
      addRoundBox(fg, 210, 210, 75, 20, fabAccent2, W / 2 - armW - 120, deckY + seatBaseH + 185, -D / 2 + 210, -0.18, -0.35, 0, 8);
    } else {
      addRoundBox(fg, W - armW * 2, seatBaseH, D - 20, 14, fabMain, 0, deckY + seatBaseH / 2, 0, 0, 0, 0, 6);
      addRoundBox(fg, W, H - deckY, 170, 20, fabMain, 0, deckY + (H - deckY) / 2, -D / 2 + 85, 0, 0, 0, 8);
      addRoundBox(fg, armW, seatBaseH + 215, D, 24, fabMain, -W / 2 + armW / 2, deckY + (seatBaseH + 215) / 2, 0, 0, 0, 0, 10);
      addRoundBox(fg, armW, seatBaseH + 215, D, 24, fabMain, W / 2 - armW / 2, deckY + (seatBaseH + 215) / 2, 0, 0, 0, 0, 10);
      var seats = variant === '1' ? 1 : (variant === '2' ? 2 : (variant === '4' ? 4 : 3));
      var cw = (W - armW * 2 - (seats + 1) * 10) / seats;
      for (var s = 0; s < seats; s++) {
        var cx = -(W - armW * 2) / 2 + 10 + cw / 2 + s * (cw + 10);
        addRoundBox(fg, cw, 130, D - 185, 22, fabCush, cx, deckY + seatBaseH + 58, 70, 0, 0, 0, 10);
        addRoundBox(fg, cw - 6, H * 0.42, 130, 24, fabCush, cx, deckY + seatBaseH + H * 0.22, -D / 2 + 205, -0.16, 0, 0, 10);
      }
      if (seats >= 2) {
        addRoundBox(fg, 200, 200, 70, 18, fabAccent1, -W / 2 + armW + 110, deckY + seatBaseH + 190, -D / 2 + 245, -0.22, 0.38, 0, 8);
        addRoundBox(fg, 195, 195, 70, 18, fabAccent2, W / 2 - armW - 110, deckY + seatBaseH + 190, -D / 2 + 245, -0.22, -0.38, 0, 8);
      }
    }
  }

  function buildBed(fg, dims) {
    var W = dims.W || 1830, H = dims.H || 1050, D = dims.D || 2030;
    var wood = woodMat(0x4C3322, 2, 2, 'bed_walnut');
    var hbFab = fabricMat(0x525B66, 4, 'bed_hb_fab');
    var pipMat = mat({ color: 0x334155, roughness: 0.9 }, 'bed_seam');
    var brass = brassMat();
    var matFab = fabricMat(0xF8FAFC, 5, 'bed_mattress_fab');
    var duvetFab = fabricMat(0x64748B, 5, 'bed_duvet_fab');
    var sheetFab = fabricMat(0xFFFFFF, 4, 'bed_sheet_fab');
    var accentFab = fabricMat(0xC27849, 3, 'bed_accent_fab');

    var legH = 110, frameH = 175, deckY = legH + frameH;
    [[-W / 2 + 65, -D / 2 + 75], [W / 2 - 65, -D / 2 + 75], [-W / 2 + 65, D / 2 - 75], [W / 2 - 65, D / 2 - 75]].forEach(function (lp) {
      addCyl(fg, 20, 12, legH, 16, brass, lp[0], legH / 2, lp[1]);
    });
    addRoundBox(fg, W, frameH, D, 12, wood, 0, legH + frameH / 2, 0, 0, 0, 0, 4);

    // Vertical channel-tufted upholstered headboard within W x H
    var hbH = Math.max(920, H);
    var hbD = 95;
    addRoundBox(fg, W, hbH, hbD, 16, hbFab, 0, hbH / 2, -D / 2 + hbD / 2, 0, 0, 0, 6);
    var channels = Math.max(4, Math.min(8, Math.round(W / 240)));
    var chW = (W - 24) / channels;
    for (var i = 0; i < channels; i++) {
      var px = -W / 2 + 12 + chW / 2 + i * chW;
      addRoundBox(fg, chW - 6, hbH - 40, 26, 12, hbFab, px, hbH / 2, -D / 2 + hbD + 6, 0, 0, 0, 5);
      if (i > 0) addBox(fg, 4, hbH - 50, 24, pipMat, px - chW / 2, hbH / 2, -D / 2 + hbD + 6);
    }
    addBox(fg, W - 8, 12, hbD + 16, brass, 0, hbH - 6, -D / 2 + hbD / 2 + 4);

    // Comfort Mattress
    var matH = 240, matW = W - 24, matD = D - hbD - 20;
    addRoundBox(fg, matW, matH, matD, 24, matFab, 0, deckY + matH / 2, hbD / 2 + 5, 0, 0, 0, 10);

    // Draped Duvet + Turn-down fold
    var duvD = matD * 0.64;
    addRoundBox(fg, matW + 18, 42, duvD, 18, duvetFab, 0, deckY + matH + 14, D / 2 - duvD / 2 - 12, 0, 0, 0, 8);
    addRoundBox(fg, 14, matH * 0.68, duvD - 10, 8, duvetFab, -matW / 2 - 8, deckY + matH * 0.68, D / 2 - duvD / 2 - 12, 0, 0, 0, 4);
    addRoundBox(fg, 14, matH * 0.68, duvD - 10, 8, duvetFab, matW / 2 + 8, deckY + matH * 0.68, D / 2 - duvD / 2 - 12, 0, 0, 0, 4);
    addRoundBox(fg, matW + 14, 28, 160, 14, sheetFab, 0, deckY + matH + 10, D / 2 - duvD - 70, 0, 0, 0, 6);

    // Soft Plump Pillows
    if (W <= 1100) {
      addRoundBox(fg, matW * 0.72, 95, 340, 28, sheetFab, 0, deckY + matH + 45, -D / 2 + hbD + 190, 0.24, 0, 0, 12);
    } else {
      [-matW * 0.23, matW * 0.23].forEach(function (px) {
        addRoundBox(fg, matW * 0.42, 110, 320, 28, duvetFab, px, deckY + matH + 62, -D / 2 + hbD + 135, 0.38, 0, 0, 12);
        addRoundBox(fg, matW * 0.40, 88, 340, 28, sheetFab, px, deckY + matH + 44, -D / 2 + hbD + 255, 0.14, 0, 0, 12);
      });
      addRoundBox(fg, 320, 165, 95, 24, accentFab, 0, deckY + matH + 72, -D / 2 + hbD + 315, 0.28, 0, 0, 10);
    }
  }

  function buildDiningTable(fg, dims, seats) {
    var W = dims.W || 1500, H = dims.H || 760, D = dims.D || 900;
    var marbleMap = getMarbleTex(0xF2EFE9);
    var topMat = physMat({
      color: 0xFFFFFF,
      map: marbleMap,
      roughness: 0.14,
      metalness: 0.04,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.25
    }, 'dining_marble_top');
    var walnut = woodMat(0x6D452B, 2, 1, 'dining_walnut');
    var seatFab = fabricMat(0xCFC7BA, 3, 'dining_chair_fab');
    var brass = brassMat();

    // Soft beveled marble slab + recessed walnut under-apron
    addRoundBox(fg, W, 32, D, 24, topMat, 0, H - 16, 0, 0, 0, 0, 5);
    addRoundBox(fg, W - 80, 26, D - 80, 18, walnut, 0, H - 44, 0, 0, 0, 0, 3);
    [[-W / 2 + 95, -D / 2 + 85], [W / 2 - 95, -D / 2 + 85], [-W / 2 + 95, D / 2 - 85], [W / 2 - 95, D / 2 - 85]].forEach(function (p) {
      addCyl(fg, 24, 15, H - 70, 18, walnut, p[0], (H - 70) / 2 + 30, p[1]);
      addCyl(fg, 15, 13, 30, 16, brass, p[0], 15, p[1]);
    });

    // Centerpiece ceramic vase
    addCyl(fg, 36, 48, 95, 20, ceramicMat(0xEDEAE4), 0, H + 47, 0);

    function addChair(cx, cz, ry) {
      var cg = new THREE.Group();
      cg.position.set(cx, 0, cz);
      cg.rotation.y = ry;
      addRoundBox(cg, 430, 52, 420, 22, seatFab, 0, 455, 0, 0, 0, 0, 8);
      addRoundBox(cg, 410, 320, 44, 24, walnut, 0, 680, -185, -0.10, 0, 0, 7);
      [[-180, -175], [180, -175], [-180, 175], [180, 175]].forEach(function (lp) {
        addCyl(cg, 14, 9, 435, 12, walnut, lp[0], 217, lp[1]);
      });
      fg.add(cg);
    }

    var n = seats || 4;
    if (n === 2) {
      addChair(-W * 0.24, -D / 2 - 220, 0);
      addChair(W * 0.24, D / 2 + 220, Math.PI);
    } else if (n === 3) {
      addChair(-W * 0.24, -D / 2 - 220, 0);
      addChair(W * 0.24, -D / 2 - 220, 0);
      addChair(0, D / 2 + 220, Math.PI);
    } else if (n === 6) {
      addChair(-W * 0.29, -D / 2 - 220, 0);
      addChair(0, -D / 2 - 220, 0);
      addChair(W * 0.29, -D / 2 - 220, 0);
      addChair(-W * 0.29, D / 2 + 220, Math.PI);
      addChair(0, D / 2 + 220, Math.PI);
      addChair(W * 0.29, D / 2 + 220, Math.PI);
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
      var rTex = getRugTex();
      var rugMat = mat({
        color: 0xFFFFFF,
        map: rTex,
        bumpMap: getFabricMaps(0xDDD6C9, 6).bumpMap,
        bumpScale: 2.4,
        roughness: 0.94,
        metalness: 0.0,
        envMapIntensity: 0.35
      }, 'berber_rug_mat');
      var fringeMat = fabricMat(0xE8E1D5, 4, 'rug_fringe');
      var thick = Math.max(10, H);
      addRoundBox(fg, W - 36, thick, D, 8, rugMat, 0, thick / 2, 0, 0, 0, 0, 2);
      addBox(fg, 18, thick * 0.5, D - 10, fringeMat, -W / 2 + 9, thick * 0.25, 0);
      addBox(fg, 18, thick * 0.5, D - 10, fringeMat, W / 2 - 9, thick * 0.25, 0);
    } else if (kind === 'lamp') {
      var brass = brassMat();
      var marbleBase = physMat({ color: 0xFFFFFF, map: getMarbleTex(0xEFECE6), roughness: 0.14, clearcoat: 0.85 }, 'lamp_marble');
      var shadeMat = physMat({
        color: 0xFFFDF5,
        map: getFabricMaps(0xFBF7EE, 3).map,
        emissive: 0xFDE68A,
        emissiveIntensity: 0.42,
        roughness: 0.72,
        transmission: 0.15
      }, 'lamp_linen_shade');
      addCyl(fg, W * 0.36, W * 0.38, 28, 28, marbleBase, 0, 14, 0);
      addCyl(fg, 13, 15, H * 0.76, 16, brass, 0, H * 0.38, 0);
      addCyl(fg, W * 0.34, W * 0.46, H * 0.24, 28, shadeMat, 0, H * 0.86, 0);
    } else {
      var topMat = physMat({
        color: 0xFFFFFF,
        map: getMarbleTex(0xF5F2EC),
        roughness: 0.12,
        clearcoat: 0.92,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.3
      }, 'tea_table_marble');
      var frameMat = mat({ color: 0x1E2228, roughness: 0.34, metalness: 0.82, envMapIntensity: 1.2 }, 'tea_table_frame');
      var shelfWood = woodMat(0x6D452B, 2, 1, 'tea_table_shelf');
      addRoundBox(fg, W, 24, D, 24, topMat, 0, H - 12, 0, 0, 0, 0, 5);
      addRoundBox(fg, W - 70, 16, D - 70, 16, shelfWood, 0, 95, 0, 0, 0, 0, 3);
      addRoundBox(fg, 220, 22, 160, 4, fabricMat(0x334155, 2, 'coffee_book'), -W * 0.18, H + 11, 0, 0, 0.14, 0, 2);
      addCyl(fg, 32, 24, 60, 18, ceramicMat(0xC27849), W * 0.20, H + 30, 15);
      [[-W / 2 + 36, -D / 2 + 36], [W / 2 - 36, -D / 2 + 36], [-W / 2 + 36, D / 2 - 36], [W / 2 - 36, D / 2 - 36]].forEach(function (p) {
        addCyl(fg, 12, 10, H - 24, 14, frameMat, p[0], (H - 24) / 2, p[1]);
      });
    }
  }

  function buildMirrorOrFrameOrWallpaper(fg, dims, kind, furn) {
    var W = dims.W || 800, H = dims.H || 1000, D = dims.D || 30;
    var nameL = String((furn && furn.name) || '').toLowerCase();
    var isTV = (kind === 'tv' || /tv|television|oled|qled/.test(nameL));
    var frameMat = mat({ color: 0x20242A, roughness: 0.28, metalness: 0.78, envMapIntensity: 1.25 }, 'wall_dark_frame');
    var brass = brassMat();

    if (isTV) {
      var screenMat = physMat({
        color: 0xFFFFFF,
        map: getTvScreenTex(),
        emissive: 0x1E293B,
        emissiveMap: getTvScreenTex(),
        emissiveIntensity: 0.35,
        roughness: 0.06,
        metalness: 0.2,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.4
      }, 'oled_screen_mat');
      addBox(fg, W * 0.45, H * 0.35, Math.max(18, D * 0.45), frameMat, 0, H / 2, -D * 0.22);
      addRoundBox(fg, W, H, Math.max(14, D * 0.36), 8, frameMat, 0, H / 2, 0, 0, 0, 0, 2);
      addBox(fg, W - 18, H - 24, 4, screenMat, 0, H / 2 + 3, Math.max(8, D * 0.19));
      addBox(fg, 16, 4, 4, mat({ color: 0x38BDF8, emissive: 0x0EA5E9, emissiveIntensity: 0.9 }, 'tv_led_dot'), 0, 12, Math.max(9, D * 0.20));
    } else if (kind === 'mirror_round') {
      var mirMat = physMat({ color: 0xF8FAFC, roughness: 0.02, metalness: 0.98, clearcoat: 1.0, envMapIntensity: 1.6 }, 'silver_mirror');
      var rad = Math.min(W, H) / 2;
      addCyl(fg, rad, rad, D, 36, brass, 0, H / 2, 0, Math.PI / 2);
      addCyl(fg, rad - 14, rad - 14, D + 4, 36, mirMat, 0, H / 2, 2, Math.PI / 2);
    } else if (kind === 'mirror_rect' || kind === 'mirror_arch') {
      var mMat = physMat({ color: 0xF8FAFC, roughness: 0.02, metalness: 0.98, clearcoat: 1.0, envMapIntensity: 1.6 }, 'silver_mirror');
      addRoundBox(fg, W, H, D, 16, brass, 0, H / 2, 0, 0, 0, 0, 3);
      addRoundBox(fg, W - 26, H - 26, D + 3, 10, mMat, 0, H / 2, 2, 0, 0, 0, 1);
    } else if (kind === 'wallpaper') {
      var wpMat = mat({ color: 0xFFFFFF, map: getWallpaperTex(), roughness: 0.80, bumpMap: getWallpaperTex(), bumpScale: 2.0 }, 'fluted_wallpaper_mat');
      addBox(fg, W, H, Math.max(8, D), wpMat, 0, H / 2, 0);
    } else {
      var matBoard = mat({ color: 0xFAF7F2, roughness: 0.88 }, 'art_mat_board');
      var artMat = mat({ color: 0xFFFFFF, map: getArtTex(), roughness: 0.55 }, 'art_canvas_mat');
      addRoundBox(fg, W, H, D, 6, frameMat, 0, H / 2, 0, 0, 0, 0, 3);
      addBox(fg, W - 36, H - 36, D + 2, matBoard, 0, H / 2, 1);
      addBox(fg, W - 110, H - 110, D + 4, artMat, 0, H / 2, 2);
    }
  }

  function buildToiletOrSpiceJars(fg, dims, kind) {
    var W = dims.W || 400, H = dims.H || 780, D = dims.D || 650;
    if (kind === 'spice_jars') {
      var jarMat = physMat({ color: 0xE6F4FD, roughness: 0.08, metalness: 0.05, clearcoat: 1.0, transparent: true, opacity: 0.62 }, 'spice_glass');
      var spiceColors = [0xB91C1C, 0xD97706, 0x65A30D, 0x78350F];
      var lidMat = woodMat(0x9C6B3B, 1, 1, 'bamboo_lid');
      var count = 4;
      var step = W / count;
      for (var i = 0; i < count; i++) {
        var jx = -W / 2 + step / 2 + i * step;
        addCyl(fg, 28, 28, H * 0.55, 18, mat({ color: spiceColors[i % 4], roughness: 0.9 }), jx, H * 0.30, 0);
        addCyl(fg, 32, 32, H * 0.80, 20, jarMat, jx, H * 0.40, 0);
        addCyl(fg, 34, 34, H * 0.16, 20, lidMat, jx, H * 0.88, 0);
      }
    } else {
      var cer = ceramicMat(0xFFFFFF);
      var chrome = steelMat(0xF1F5F9, 0.08);
      addRoundBox(fg, W * 0.88, H * 0.48, D * 0.28, 18, cer, 0, H * 0.72, -D / 2 + D * 0.16, 0, 0, 0, 5);
      addCyl(fg, 20, 20, 6, 18, chrome, 0, H * 0.97, -D / 2 + D * 0.16);
      addCyl(fg, W * 0.44, W * 0.32, H * 0.50, 28, cer, 0, H * 0.25, D * 0.12);
      addCyl(fg, W * 0.46, W * 0.46, 16, 28, ceramicMat(0xF8FAFC), 0, H * 0.51, D * 0.12);
    }
  }

  function buildExtraDecors(fg, dims, kind) {
    var W = dims.W || 800, H = dims.H || 800, D = dims.D || 450;
    var wood = woodMat(0x7A4F2E, 2, 1, 'extra_oak');
    var darkMat = mat({ color: 0x1E293B, roughness: 0.36, metalness: 0.65 }, 'extra_dark_metal');
    var fabMat = fabricMat(0xB8C0CC, 3, 'extra_fabric');
    var brass = brassMat();
    var lightMat = physMat({ color: 0xFFFDF0, emissive: 0xFDE68A, emissiveIntensity: 0.62, roughness: 0.35, clearcoat: 0.3 }, 'extra_light_globe');

    if (kind === 'bar_stool') {
      addCyl(fg, W * 0.42, W * 0.40, 56, 28, fabricMat(0x6D5A4B, 3, 'stool_leather'), 0, H - 28, 0);
      addCyl(fg, 18, 22, H - 56, 18, brass, 0, (H - 56) / 2, 0);
      addCyl(fg, W * 0.38, W * 0.42, 16, 24, darkMat, 0, 8, 0);
      if (typeof THREE.TorusGeometry === 'function') {
        var footRing = new THREE.Mesh(new THREE.TorusGeometry(W * 0.28, 7, 10, 24), brass);
        footRing.rotation.x = Math.PI / 2;
        footRing.position.set(0, H * 0.32, 0);
        fg.add(footRing);
      }
    } else if (kind === 'ceiling_fan') {
      addCyl(fg, 58, 64, 24, 20, darkMat, 0, H - 12, 0);
      addCyl(fg, 16, 16, 140, 16, brass, 0, H - 80, 0);
      addCyl(fg, 96, 84, 58, 28, brass, 0, H - 165, 0);
      addCyl(fg, 54, 48, 22, 24, lightMat, 0, H - 200, 0);
      for (var b = 0; b < 3; b++) {
        var ang = (b * Math.PI * 2) / 3;
        var blade = new THREE.Mesh(new THREE.BoxGeometry(W * 0.44, 10, 115), wood);
        blade.position.set(Math.cos(ang) * (W * 0.26), H - 165, Math.sin(ang) * (W * 0.26));
        blade.rotation.y = -ang;
        blade.rotation.x = 0.14;
        blade.castShadow = true;
        fg.add(blade);
      }
    } else if (kind === 'pendant_light') {
      addCyl(fg, 44, 44, 18, 20, brass, 0, H - 9, 0);
      addCyl(fg, 4, 4, H * 0.65, 10, darkMat, 0, H * 0.67, 0);
      addCyl(fg, W * 0.22, W * 0.48, H * 0.30, 28, lightMat, 0, H * 0.18, 0);
      addCyl(fg, W * 0.23, W * 0.23, 18, 24, brass, 0, H * 0.33, 0);
    } else if (kind === 'curtain') {
      var rodMat = brass;
      addCyl(fg, 12, 12, W, 16, rodMat, 0, H - 22, 0, 0, 0, Math.PI / 2);
      addCyl(fg, 20, 20, 24, 16, rodMat, -W / 2 + 12, H - 22, 0, 0, 0, Math.PI / 2);
      addCyl(fg, 20, 20, 24, 16, rodMat, W / 2 - 12, H - 22, 0, 0, 0, Math.PI / 2);
      var drapeFab = fabricMat(0xDDD6CC, 4, 'curtain_linen');
      var pleats = Math.max(8, Math.floor(W / 100));
      var pw = (W - 40) / pleats;
      for (var p = 0; p < pleats; p++) {
        var pz = (p % 2 === 0 ? 18 : -18);
        addRoundBox(fg, pw * 0.88, H - 34, D * 0.48, 12, drapeFab, -(W - 40) / 2 + pw / 2 + p * pw, (H - 34) / 2, pz, 0, 0, 0, 5);
      }
    } else if (kind === 'ottoman') {
      addCyl(fg, W / 2, W / 2 - 6, H - 55, 32, fabricMat(0x8D7B68, 3, 'ottoman_boucle'), 0, (H - 55) / 2 + 55, 0);
      addCyl(fg, W * 0.44, W * 0.46, 55, 28, brass, 0, 27.5, 0);
    } else if (kind === 'ro_purifier') {
      var whiteMat = ceramicMat(0xFFFFFF);
      var aquaTank = physMat({ color: 0x60A5FA, transparent: true, opacity: 0.46, roughness: 0.08, clearcoat: 1.0 }, 'ro_aqua_tank');
      addRoundBox(fg, W, H * 0.44, D, 12, whiteMat, 0, H * 0.22, 0, 0, 0, 0, 4);
      addRoundBox(fg, W - 8, H * 0.56, D - 8, 12, aquaTank, 0, H * 0.72, 0, 0, 0, 0, 4);
      addCyl(fg, 24, 24, H * 0.42, 18, ceramicMat(0x2563EB), -W * 0.20, H * 0.70, -8);
      addCyl(fg, 24, 24, H * 0.42, 18, ceramicMat(0x2563EB), W * 0.20, H * 0.70, -8);
      addCyl(fg, 7, 7, 26, 12, steelMat(0xE2E8F0, 0.1), 0, H * 0.16, D / 2 + 12, Math.PI / 2.6);
    } else if (kind === 'bookshelf' || kind === 'pooja' || kind === 'shoe_rack' || kind === 'sideboard') {
      addRoundBox(fg, 20, H, D, 4, wood, -W / 2 + 10, H / 2, 0, 0, 0, 0, 2);
      addRoundBox(fg, 20, H, D, 4, wood, W / 2 - 10, H / 2, 0, 0, 0, 0, 2);
      addRoundBox(fg, W, 20, D, 4, wood, 0, H - 10, 0, 0, 0, 0, 2);
      addRoundBox(fg, W, 20, D, 4, wood, 0, 14, 0, 0, 0, 0, 2);
      addBox(fg, W - 36, H - 36, 10, woodMat(0x523522, 2, 2, 'shelf_back'), 0, H / 2, -D / 2 + 5);
      var shelves = kind === 'bookshelf' ? 4 : 2;
      for (var s = 1; s <= shelves; s++) {
        var sy = (s * H) / (shelves + 1);
        addBox(fg, W - 40, 18, D - 14, wood, 0, sy, 4);
        if (kind === 'bookshelf') {
          var bookPalette = [0x1E3A5F, 0x8B2635, 0x2D5A47, 0xC28B4E];
          for (var bk = 0; bk < 4; bk++) {
            addRoundBox(fg, 26, 155 + (bk % 2) * 28, D * 0.52, 2, mat({ color: bookPalette[(bk + s) % 4], roughness: 0.75 }), -W * 0.28 + bk * 28, sy + 88, 12, 0, 0, 0, 1);
          }
          addCyl(fg, 28, 34, 90, 16, ceramicMat(0xECE6DC), W * 0.22, sy + 54, 15);
        }
      }
      if (kind === 'pooja') {
        addBox(fg, W - 50, 12, 16, mat({ color: 0xFEF08A, emissive: 0xFBBF24, emissiveIntensity: 0.9 }), 0, H - 28, -D / 2 + 24);
        addCyl(fg, 28, 14, 48, 18, brass, 0, H - 120, 0);
      }
    } else {
      // Study / Dressing table / Nightstand
      addRoundBox(fg, W, 28, D, 12, wood, 0, H - 14, 0, 0, 0, 0, 3);
      addRoundBox(fg, W * 0.36, H * 0.30, D - 24, 6, fabricMat(0x475569, 2, 'desk_drawer'), W * 0.28, H - 28 - H * 0.15, 0, 0, 0, 0, 2);
      addBox(fg, 60, 8, 12, brass, W * 0.28, H - 28 - H * 0.15, (D - 24) / 2 + 6);
      [[-W / 2 + 30, -D / 2 + 30], [W / 2 - 30, -D / 2 + 30], [-W / 2 + 30, D / 2 - 30], [W / 2 - 30, D / 2 - 30]].forEach(function (lp) {
        addCyl(fg, 16, 11, H - 28, 14, darkMat, lp[0], (H - 28) / 2, lp[1]);
      });
    }
  }

  function buildBatch3Decors(fg, dims, kind) {
    var W = dims.W || 600, H = dims.H || 600, D = dims.D || 450;
    var cer = ceramicMat(0xFFFFFF);
    var wood = woodMat(0x7A4F2E, 2, 1, 'b3_oak');
    var darkMat = mat({ color: 0x1E293B, roughness: 0.32, metalness: 0.68 }, 'b3_dark');
    var brass = brassMat();
    var glassMat = physMat({ color: 0xCCE7F8, roughness: 0.05, metalness: 0.08, clearcoat: 1.0, transparent: true, opacity: 0.38, envMapIntensity: 1.45 }, 'b3_glass');
    var lightMat = physMat({ color: 0xFFFBEB, emissive: 0xFDE68A, emissiveIntensity: 0.65, roughness: 0.3, clearcoat: 0.35 }, 'b3_light');

    if (kind === 'bathtub') {
      addRoundBox(fg, W, H * 0.86, D, 120, cer, 0, H * 0.43, 0, 0, 0, 0, 14);
      addRoundBox(fg, W - 120, 14, D - 120, 90, glassMat, 0, H * 0.87, 0, 0, 0, 0, 4);
      addCyl(fg, 16, 18, H + 120, 16, brass, -W / 2 + 60, (H + 120) / 2, -D * 0.12);
      addCyl(fg, 10, 10, 90, 14, brass, -W / 2 + 100, H + 115, -D * 0.12, 0, 0, Math.PI / 2);
    } else if (kind === 'shower_glass') {
      addBox(fg, 22, H, 22, darkMat, -W / 2 + 11, H / 2, 0);
      addBox(fg, W - 22, 22, 22, darkMat, 11, H - 11, 0);
      addBox(fg, W - 24, H - 22, 12, glassMat, 11, H / 2 - 11, 0);
    } else if (kind === 'chandelier') {
      addCyl(fg, 52, 52, 18, 20, brass, 0, H - 9, 0);
      addCyl(fg, 6, 6, H * 0.55, 10, brass, 0, H * 0.72, 0);
      addCyl(fg, W * 0.48, W * 0.48, 22, 32, brass, 0, H * 0.42, 0);
      for (var i = 0; i < 6; i++) {
        var a = (i * Math.PI * 2) / 6;
        addCyl(fg, 34, 34, 72, 18, lightMat, Math.cos(a) * W * 0.44, H * 0.47, Math.sin(a) * W * 0.44);
      }
    } else if (kind === 'wall_sconce') {
      addRoundBox(fg, W * 0.45, H * 0.35, 18, 10, brass, 0, H * 0.5, -D / 2 + 9, 0, 0, 0, 3);
      addCyl(fg, W * 0.32, W * 0.44, H * 0.55, 24, lightMat, 0, H * 0.58, 0);
    } else if (kind === 'wall_clock') {
      var rad = Math.min(W, H) / 2;
      addCyl(fg, rad, rad, D, 36, brass, 0, H / 2, 0, Math.PI / 2);
      addCyl(fg, rad - 18, rad - 18, D + 3, 36, cer, 0, H / 2, 2, Math.PI / 2);
      addBox(fg, 6, rad * 0.52, 4, darkMat, 0, H / 2 + rad * 0.22, D / 2 + 4);
      addBox(fg, rad * 0.38, 6, 4, darkMat, rad * 0.16, H / 2, D / 2 + 4);
    } else if (kind === 'small_appliance') {
      var sSteel = steelMat(0x272B33, 0.26);
      addRoundBox(fg, W, H * 0.90, D, 18, sSteel, 0, H * 0.45, 0, 0, 0, 0, 5);
      addBox(fg, W * 0.68, H * 0.14, 12, brass, 0, H * 0.72, D / 2 + 3);
    } else if (kind === 'tall_planter') {
      var potR = Math.min(W, D) * 0.34;
      var potH = H * 0.38;
      var potMat = ceramicMat(0xEDE6DC);
      var soilMat = mat({ color: 0x3D2817, roughness: 0.95 }, 'plant_soil');
      var leafMat1 = mat({ color: 0x2D6A2E, roughness: 0.46, metalness: 0.02, side: THREE.DoubleSide }, 'leaf_emerald');
      var leafMat2 = mat({ color: 0x45893D, roughness: 0.42, metalness: 0.02, side: THREE.DoubleSide }, 'leaf_olive');
      var stemMat = mat({ color: 0x264D21, roughness: 0.7 }, 'plant_stem');

      addCyl(fg, potR, potR * 0.76, potH, 24, potMat, 0, potH / 2 + 24, 0);
      addCyl(fg, potR * 0.92, potR * 0.92, 12, 24, soilMat, 0, potH + 18, 0);
      addCyl(fg, potR * 0.80, potR * 0.80, 14, 24, brass, 0, 32, 0);
      // Natural branching foliage stems + wide curved leaf blades
      var plantH = H - potH - 24;
      var blades = 12;
      for (var lf = 0; lf < blades; lf++) {
        var ang = (lf / blades) * Math.PI * 2 + (lf % 2) * 0.25;
        var reach = potR * (0.45 + (lf % 3) * 0.32);
        var lh = potH + 24 + plantH * (0.28 + (lf / blades) * 0.65);
        addCyl(fg, 3, 5, lh - potH, 8, stemMat, Math.cos(ang) * reach * 0.35, potH + (lh - potH) / 2, Math.sin(ang) * reach * 0.35, Math.sin(ang) * 0.18, 0, -Math.cos(ang) * 0.18);
        var lw = Math.min(W * 0.34, 160);
        var leaf = new THREE.Mesh(new THREE.BoxGeometry(lw, 3, lw * 0.62), (lf % 2 === 0 ? leafMat1 : leafMat2));
        leaf.position.set(Math.cos(ang) * (reach + lw * 0.26), lh, Math.sin(ang) * (reach + lw * 0.26));
        leaf.rotation.y = ang + Math.PI / 2;
        leaf.rotation.x = 0.28 + (lf % 3) * 0.16;
        leaf.castShadow = true;
        fg.add(leaf);
      }
    } else if (kind === 'laundry_basket') {
      addCyl(fg, W * 0.46, W * 0.38, H, 24, fabricMat(0xB8A68E, 4, 'wicker_weave'), 0, H / 2, 0);
      addCyl(fg, W * 0.47, W * 0.47, 22, 24, wood, 0, H - 11, 0);
    } else {
      addRoundBox(fg, W, 62, D, 20, fabricMat(0x9C8F7E, 3, 'bench_fab'), 0, H - 31, 0, 0, 0, 0, 8);
      [[-W / 2 + 36, -D / 2 + 36], [W / 2 - 36, -D / 2 + 36], [-W / 2 + 36, D / 2 - 36], [W / 2 - 36, D / 2 - 36]].forEach(function (lp) {
        addCyl(fg, 16, 12, H - 62, 14, wood, lp[0], (H - 62) / 2, lp[1]);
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
    if (/cot_|cot\b|\bbed\b/.test(combined)) { buildBed(fg, dims); return true; }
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
    if (/smart.*tv|para_tv|television/.test(combined)) { buildMirrorOrFrameOrWallpaper(fg, dims, 'tv', furn); return true; }
    if (/mirror.*round|round.*mirror/.test(combined)) { buildMirrorOrFrameOrWallpaper(fg, dims, 'mirror_round', furn); return true; }
    if (/mirror/.test(combined)) { buildMirrorOrFrameOrWallpaper(fg, dims, 'mirror_rect', furn); return true; }
    if (/wallpaper/.test(combined)) { buildMirrorOrFrameOrWallpaper(fg, dims, 'wallpaper', furn); return true; }
    if (/frame/.test(combined)) { buildMirrorOrFrameOrWallpaper(fg, dims, 'frame', furn); return true; }
    if (/spice.*jar/.test(combined)) { buildToiletOrSpiceJars(fg, dims, 'spice_jars'); return true; }
    if (/toilet|wc/.test(combined)) { buildToiletOrSpiceJars(fg, dims, 'toilet'); return true; }
    if (/bar.*stool/.test(combined)) { buildExtraDecors(fg, dims, 'bar_stool'); return true; }
    if (/ceiling.*fan/.test(combined)) { buildExtraDecors(fg, dims, 'ceiling_fan'); return true; }
    if (/chandelier/.test(combined)) { buildBatch3Decors(fg, dims, 'chandelier'); return true; }
    if (/pendant/.test(combined)) { buildExtraDecors(fg, dims, 'pendant_light'); return true; }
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
    if (/wall.*sconce|sconce/.test(combined)) { buildBatch3Decors(fg, dims, 'wall_sconce'); return true; }
    if (/wall.*clock|clock/.test(combined)) { buildBatch3Decors(fg, dims, 'wall_clock'); return true; }
    if (/coffee.*maker|toaster|kettle|air.*fryer/.test(combined)) { buildBatch3Decors(fg, dims, 'small_appliance'); return true; }
    if (/tall.*planter|planter/.test(combined)) { buildBatch3Decors(fg, dims, 'tall_planter'); return true; }
    if (/laundry.*basket/.test(combined)) { buildBatch3Decors(fg, dims, 'laundry_basket'); return true; }
    if (/lounge.*bench|bench|wine.*rack/.test(combined)) { buildBatch3Decors(fg, dims, 'bench'); return true; }
    return false;
  }

  root.OrbixParametricDecors = {
    build: buildParametricDecor,
    getFabricMaps: getFabricMaps,
    getWoodMaps: getWoodMaps,
    getMarbleTex: getMarbleTex
  };
})(typeof window !== 'undefined' ? window : this);
