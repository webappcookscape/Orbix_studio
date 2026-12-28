/* ═══════════════════════════════════════════════════════════════════════════════
   ORBIX STUDIO — Whole-Home 3D Extrusion & Architectural Meshing Engine
   Generates 3D walls with real cutouts, door leaves, windows, floors,
   ceilings, and placed modular furniture units.
   ═══════════════════════════════════════════════════════════════════════════════ */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./orbix-core.js'));
  } else {
    root.Orbix3D = factory(root.OrbixCore);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Core) {
  'use strict';

  var Vec2 = Core.Vec2;

  // Material options sanitizer to guarantee 100% compatibility across Three.js versions (e.g. r128)
  // In Three.js r128, sheen is a THREE.Color (or null), NOT a scalar number.
  // Passing a numeric sheen (e.g. 0.12) causes gl.uniform3fv to fail with:
  // "TypeError: Failed to execute 'uniform3fv' on 'WebGL2RenderingContext': The object must have a callable @@iterator property"
  // Furthermore, sheenRoughness and thickness are not supported in r128 and log console warnings.
  function sanitizeMaterialOptions(opts) {
    if (!opts || typeof opts !== 'object') return opts;
    if ('sheen' in opts) {
      if (typeof opts.sheen === 'number') {
        if (opts.sheen > 0 && typeof THREE !== 'undefined' && THREE.Color) {
          opts.sheen = new THREE.Color().setScalar(opts.sheen);
        } else {
          delete opts.sheen;
        }
      }
    }
    if ('sheenRoughness' in opts) delete opts.sheenRoughness;
    if ('thickness' in opts) delete opts.thickness;
    return opts;
  }

  function hookPhysicalMaterialSafeguards() {
    if (typeof THREE !== 'undefined' && THREE.MeshPhysicalMaterial && THREE.MeshPhysicalMaterial.prototype && !THREE.MeshPhysicalMaterial._sanitizerHooked) {
      THREE.MeshPhysicalMaterial._sanitizerHooked = true;
      var origSetValues = THREE.MeshPhysicalMaterial.prototype.setValues;
      if (origSetValues) {
        THREE.MeshPhysicalMaterial.prototype.setValues = function (values) {
          if (values) sanitizeMaterialOptions(values);
          return origSetValues.call(this, values);
        };
      }
    }
  }
  hookPhysicalMaterialSafeguards();

  function ArchitecturalRenderer(scene, opts) {
    hookPhysicalMaterialSafeguards();
    this.scene = scene;
    this.opts = opts || {};
    this.group = null;
    this.materials = {};
    this.selectedFloorType = 'white_tile';
    this.dadoTileEnabled = (typeof window !== 'undefined' && window.dadoTileEnabled !== undefined) ? window.dadoTileEnabled : true;
    this.ceilingEnabled = (typeof window !== 'undefined' && window.ceilingEnabled !== undefined) ? !!window.ceilingEnabled : false;
    this.isolatedRoomId = null;
    this.initMaterials();
  }

  ArchitecturalRenderer.sanitizeMaterialOptions = sanitizeMaterialOptions;

  ArchitecturalRenderer._floorTextures = ArchitecturalRenderer._floorTextures || {};
  ArchitecturalRenderer._floorMaterials = ArchitecturalRenderer._floorMaterials || {};
  ArchitecturalRenderer._countertopTextures = ArchitecturalRenderer._countertopTextures || {};
  ArchitecturalRenderer._countertopMatCache = ArchitecturalRenderer._countertopMatCache || {};

  // Realistic Granite & Stone Countertop Material Generator
  ArchitecturalRenderer.getCountertopMaterial = function (counterColorName, dims) {
    dims = dims || { W: 600, D: 600 };
    counterColorName = counterColorName || 'granite_black_galaxy';
    var MatClass = (typeof THREE.MeshPhysicalMaterial === 'function') ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;

    // Check if texture exists in ORBIX_COUNTERTOP_TEXTURES
    var b64 = null;
    if (typeof window !== 'undefined' && window.ORBIX_COUNTERTOP_TEXTURES) {
      b64 = window.ORBIX_COUNTERTOP_TEXTURES[counterColorName];
      if (!b64 && (counterColorName === 'black' || counterColorName === 'galaxy' || counterColorName === 'granite_1' || counterColorName === 'granite_black_galaxy')) {
        b64 = window.ORBIX_COUNTERTOP_TEXTURES.granite_black_galaxy;
      } else if (!b64 && (counterColorName === 'white' || counterColorName === 'kashmir_white' || counterColorName === 'river_white' || counterColorName === 'granite_2' || counterColorName === 'granite_kashmir_white')) {
        b64 = window.ORBIX_COUNTERTOP_TEXTURES.granite_kashmir_white;
      } else if (!b64 && (counterColorName === 'tan_brown' || counterColorName === 'brown' || counterColorName === 'granite_3' || counterColorName === 'granite_tan_brown')) {
        b64 = window.ORBIX_COUNTERTOP_TEXTURES.granite_tan_brown;
      }
    }

    if (b64 && typeof THREE !== 'undefined' && typeof Image !== 'undefined') {
      var texKey = counterColorName + '_' + Math.round(dims.W) + '_' + Math.round(dims.D);
      var cMatKey = 'tex_' + texKey;
      if (ArchitecturalRenderer._countertopMatCache[cMatKey]) {
        return ArchitecturalRenderer._countertopMatCache[cMatKey];
      }
      var tex = ArchitecturalRenderer._countertopTextures[texKey];
      if (!tex) {
        var img = new Image();
        tex = new THREE.Texture(img);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        var repX = Math.max(1, (dims.W || 600) / 600);
        var repY = Math.max(1, (dims.D || 600) / 600);
        tex.repeat.set(repX, repY);
        if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
        if (tex.anisotropy !== undefined) tex.anisotropy = 8;
        img.onload = function () {
          tex.needsUpdate = true;
          if (typeof window !== 'undefined' && window.__cc && window.__cc.gl && typeof window.__cc.gl.render === 'function') {
            window.__cc.gl.render();
          }
        };
        img.src = b64;
        ArchitecturalRenderer._countertopTextures[texKey] = tex;
      }

      var texMat = new MatClass({
        map: tex,
        bumpMap: tex,
        bumpScale: 0.014,
        roughness: 0.88,
        metalness: 0.0,
        clearcoat: 0.0,
        clearcoatRoughness: 0.92,
        reflectivity: 0.15,
        envMapIntensity: 0.25
      });
      texMat.userData = texMat.userData || {};
      texMat.userData.isSharedCachedMaterial = true;
      ArchitecturalRenderer._countertopMatCache[cMatKey] = texMat;
      return texMat;
    }

    // Fallback procedural/color finish
    var counterHex = 0x1A1A1D;
    if (counterColorName === 'white' || counterColorName === 'marble') counterHex = 0xF5F5F7;
    else if (counterColorName === 'quartz') counterHex = 0xF5F5F7;
    else if (counterColorName === 'greyq') counterHex = 0x8E9297;
    else if (counterColorName === 'beige') counterHex = 0xE6DFD5;
    else if (counterColorName === 'green') counterHex = 0x2A3E30;
    else if (counterColorName === 'galaxy' || counterColorName === 'granite_black_galaxy') counterHex = 0x18181A;
    else if (counterColorName === 'granite_kashmir_white') counterHex = 0xEDEAE5;
    else if (counterColorName === 'granite_tan_brown') counterHex = 0x3D2B22;
    else if (counterColorName !== 'none' && counterColorName !== 'black') {
      counterHex = ArchitecturalRenderer.resolveFinishColor(counterColorName, 0x1A1A1D);
    }

    var colMatKey = 'col_' + counterHex;
    if (ArchitecturalRenderer._countertopMatCache[colMatKey]) {
      return ArchitecturalRenderer._countertopMatCache[colMatKey];
    }

    var colMat = new MatClass({
      color: counterHex,
      bumpMap: ArchitecturalRenderer.createMatteMicroTexture ? ArchitecturalRenderer.createMatteMicroTexture() : null,
      bumpScale: 0.010,
      roughness: 0.88,
      metalness: 0.0,
      clearcoat: 0.0,
      clearcoatRoughness: 0.92,
      reflectivity: 0.15,
      envMapIntensity: 0.25
    });
    colMat.userData = colMat.userData || {};
    colMat.userData.isSharedCachedMaterial = true;
    ArchitecturalRenderer._countertopMatCache[colMatKey] = colMat;
    return colMat;
  };

  // Built-in Gas HOB Cooktop Builder for Countertop Integration
  ArchitecturalRenderer.buildBuiltInHob = function (fg, W, D, counterTopY, furnId) {
    if (typeof THREE === 'undefined') return;
    var hobW = Math.min(W - 30, 580);
    var hobD = Math.min(D - 30, 480);
    var hobH = 8;

    var hobGlassMat = (typeof THREE.MeshPhysicalMaterial === 'function') ?
      new THREE.MeshPhysicalMaterial({ color: 0x111315, roughness: 0.05, metalness: 0.9, clearcoat: 1.0, reflectivity: 0.9 }) :
      new THREE.MeshStandardMaterial({ color: 0x111315, roughness: 0.08, metalness: 0.9 });
    var hobBezelMat = new THREE.MeshStandardMaterial({ color: 0x94A3B8, metalness: 0.88, roughness: 0.22 });
    var trivetMat = new THREE.MeshStandardMaterial({ color: 0x1E2024, roughness: 0.85, metalness: 0.35 });
    var brassMat = new THREE.MeshStandardMaterial({ color: 0xD4AF37, metalness: 0.85, roughness: 0.2 });
    var knobMat = new THREE.MeshStandardMaterial({ color: 0xE2E8F0, metalness: 0.92, roughness: 0.15 });

    var hobGroup = new THREE.Group();
    hobGroup.name = 'BuiltInHob';
    hobGroup.position.set(0, counterTopY, 0);

    // Bezel Frame
    var bezel = new THREE.Mesh(new THREE.BoxGeometry(hobW + 4, hobH, hobD + 4), hobBezelMat);
    bezel.position.set(0, hobH / 2, 0);
    bezel.castShadow = true; bezel.receiveShadow = true;
    hobGroup.add(bezel);

    // Toughened Glass Top
    var glass = new THREE.Mesh(new THREE.BoxGeometry(hobW, hobH + 2, hobD), hobGlassMat);
    glass.position.set(0, hobH / 2 + 1, 0);
    glass.castShadow = true; glass.receiveShadow = true;
    hobGroup.add(glass);

    // Burners (2 or 3 depending on width)
    var numBurners = (hobW >= 550) ? 3 : 2;
    var burnerOffsets = (numBurners === 3) ? [-hobW * 0.28, 0, hobW * 0.28] : [-hobW * 0.24, hobW * 0.24];

    burnerOffsets.forEach(function (bx, bIdx) {
      var bZ = (numBurners === 3 && bIdx === 1) ? -hobD * 0.12 : 0;
      var tray = new THREE.Mesh(new THREE.CylinderGeometry(55, 60, 4, 28), hobBezelMat);
      tray.position.set(bx, hobH + 3, bZ);
      hobGroup.add(tray);

      var brassRing = new THREE.Mesh(new THREE.CylinderGeometry(36, 40, 6, 24), brassMat);
      brassRing.position.set(bx, hobH + 6, bZ);
      hobGroup.add(brassRing);

      var burnerCap = new THREE.Mesh(new THREE.CylinderGeometry(30, 30, 4, 24), trivetMat);
      burnerCap.position.set(bx, hobH + 9, bZ);
      hobGroup.add(burnerCap);

      var sp1 = new THREE.Mesh(new THREE.BoxGeometry(100, 8, 8), trivetMat);
      var sp2 = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 100), trivetMat);
      sp1.position.set(bx, hobH + 8, bZ);
      sp2.position.set(bx, hobH + 8, bZ);
      hobGroup.add(sp1); hobGroup.add(sp2);
    });

    // Front Control Knobs
    var knobOffsets = [-hobW * 0.2, 0, hobW * 0.2];
    knobOffsets.forEach(function (kx) {
      var knob = new THREE.Mesh(new THREE.CylinderGeometry(9, 10, 8, 18), knobMat);
      knob.position.set(kx, hobH + 5, hobD / 2 - 22);
      knob.rotation.x = Math.PI / 12;
      hobGroup.add(knob);
    });

    fg.add(hobGroup);
  };

  // Built-in Kitchen Sink Builder for Countertop Integration
  ArchitecturalRenderer.buildBuiltInSink = function (fg, W, D, counterTopY, furnId) {
    if (typeof THREE === 'undefined') return;
    var sinkW = Math.min(W - 30, 620);
    var sinkD = Math.min(D - 30, 480);
    var rimH = 6;

    var sSteelMat = new THREE.MeshStandardMaterial({ color: 0xD8DDE2, metalness: 0.92, roughness: 0.18 });
    var darkSinkMat = new THREE.MeshStandardMaterial({ color: 0x4A525D, metalness: 0.85, roughness: 0.35 });
    var chromeFaucetMat = (typeof THREE.MeshPhysicalMaterial === 'function') ?
      new THREE.MeshPhysicalMaterial({ color: 0xF8FAFC, metalness: 0.98, roughness: 0.04, clearcoat: 1.0 }) :
      new THREE.MeshStandardMaterial({ color: 0xF0F2F5, metalness: 0.98, roughness: 0.08 });

    var sinkGroup = new THREE.Group();
    sinkGroup.name = 'BuiltInSink';
    sinkGroup.position.set(0, counterTopY, 0);

    // Rim Frame
    var rimMesh = new THREE.Mesh(new THREE.BoxGeometry(sinkW, rimH, sinkD), sSteelMat);
    rimMesh.position.set(0, rimH / 2, 0);
    rimMesh.castShadow = true; rimMesh.receiveShadow = true;
    sinkGroup.add(rimMesh);

    // Basin Cavity (Offset left)
    var basinW = sinkW * 0.54, basinD = sinkD * 0.8, basinH = 170, basinX = -sinkW * 0.18;
    var basinWallMat = new THREE.MeshStandardMaterial({ color: 0xB8C0C8, metalness: 0.88, roughness: 0.25, side: THREE.DoubleSide });

    var basinFloor = new THREE.Mesh(new THREE.BoxGeometry(basinW - 12, 6, basinD - 12), sSteelMat);
    basinFloor.position.set(basinX, -basinH + 3, 0);
    basinFloor.receiveShadow = true;
    sinkGroup.add(basinFloor);

    var bL = new THREE.Mesh(new THREE.BoxGeometry(6, basinH, basinD), basinWallMat);
    bL.position.set(basinX - basinW / 2 + 3, -basinH / 2, 0);
    var bR = new THREE.Mesh(new THREE.BoxGeometry(6, basinH, basinD), basinWallMat);
    bR.position.set(basinX + basinW / 2 - 3, -basinH / 2, 0);
    var bF = new THREE.Mesh(new THREE.BoxGeometry(basinW, basinH, 6), basinWallMat);
    bF.position.set(basinX, -basinH / 2, basinD / 2 - 3);
    var bB = new THREE.Mesh(new THREE.BoxGeometry(basinW, basinH, 6), basinWallMat);
    bB.position.set(basinX, -basinH / 2, -basinD / 2 + 3);
    sinkGroup.add(bL); sinkGroup.add(bR); sinkGroup.add(bF); sinkGroup.add(bB);

    // Waste Strainer
    var strainer = new THREE.Mesh(new THREE.CylinderGeometry(32, 28, 5, 24), darkSinkMat);
    strainer.position.set(basinX, -basinH + 5, 0);
    sinkGroup.add(strainer);

    // Drainboard Grooves (Right side)
    var dbW = sinkW * 0.34, dbD = sinkD * 0.76, dbX = sinkW * 0.26;
    for (var r = 0; r < 5; r++) {
      var ribZ = -dbD / 2 + 25 + r * ((dbD - 50) / 4);
      var rib = new THREE.Mesh(new THREE.BoxGeometry(dbW - 16, 3, 8), sSteelMat);
      rib.position.set(dbX, rimH + 1, ribZ);
      sinkGroup.add(rib);
    }

    // Chrome Arched Gooseneck Mixer Faucet
    var fZ = -basinD / 2 + 15;
    var faucetBase = new THREE.Mesh(new THREE.CylinderGeometry(16, 20, 22, 20), chromeFaucetMat);
    faucetBase.position.set(basinX, rimH + 11, fZ);
    sinkGroup.add(faucetBase);

    var stem = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 140, 16), chromeFaucetMat);
    stem.position.set(basinX, rimH + 22 + 70, fZ);
    sinkGroup.add(stem);

    var spoutArc = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 7.5, 95, 16), chromeFaucetMat);
    spoutArc.position.set(basinX, rimH + 22 + 150, fZ + 45);
    spoutArc.rotation.x = Math.PI / 2.8;
    sinkGroup.add(spoutArc);

    var nozzle = new THREE.Mesh(new THREE.CylinderGeometry(10, 8, 22, 16), chromeFaucetMat);
    nozzle.position.set(basinX, rimH + 22 + 130, fZ + 85);
    sinkGroup.add(nozzle);

    var handleLever = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 45, 12), chromeFaucetMat);
    handleLever.position.set(basinX + 22, rimH + 35, fZ);
    handleLever.rotation.z = Math.PI / 3;
    sinkGroup.add(handleLever);

    fg.add(sinkGroup);
  };

  // Canonicalize legacy 2D inspector & custom tile keys to 3D Studio floor finish IDs
  ArchitecturalRenderer.normalizeFloorFinish = function (type) {
    if (!type || type === 'vitrified_tile') return '';
    if (type === 'wood') return 'wooden';
    if (type === 'marble') return 'white_tile';
    if (type === 'tile') return 'square_tile';
    if (type === 'concrete') return 'grey_tile';
    if (type === 'tile_1' || type === 'designer_tile_1' || type === 'custom_tile_1' || type === 'floor_tile_1') return 'tile_1';
    if (type === 'tile_2' || type === 'designer_tile_2' || type === 'custom_tile_2' || type === 'floor_tile_2') return 'tile_2';
    if (type === 'tile_3' || type === 'designer_tile_3' || type === 'custom_tile_3' || type === 'floor_tile_3') return 'tile_3';
    return type;
  };

  // Floor Texture Generator: supports 'tile_1', 'tile_2', 'tile_3' (User uploads via ORBIX_FLOOR_TEXTURES), 'white_tile', 'square_tile', 'grey_tile', 'wooden'
  ArchitecturalRenderer.createFloorTexture = function (type) {
    type = ArchitecturalRenderer.normalizeFloorFinish(type) || 'white_tile';

    // Check if texture is in ORBIX_FLOOR_TEXTURES (base64 image from user uploads)
    var b64 = null;
    if (typeof window !== 'undefined' && window.ORBIX_FLOOR_TEXTURES) {
      b64 = window.ORBIX_FLOOR_TEXTURES[type];
      if (!b64 && (type === 'tile_1' || type === 'designer_tile_1' || type === 'custom_tile_1' || type === 'floor_tile_1')) {
        b64 = window.ORBIX_FLOOR_TEXTURES.tile_1;
      } else if (!b64 && (type === 'tile_2' || type === 'designer_tile_2' || type === 'custom_tile_2' || type === 'floor_tile_2')) {
        b64 = window.ORBIX_FLOOR_TEXTURES.tile_2;
      } else if (!b64 && (type === 'tile_3' || type === 'designer_tile_3' || type === 'custom_tile_3' || type === 'floor_tile_3')) {
        b64 = window.ORBIX_FLOOR_TEXTURES.tile_3;
      }
    }

    var cachedTex = ArchitecturalRenderer._floorTextures[type];
    if (cachedTex && !(b64 && cachedTex._isProceduralFallback)) {
      return cachedTex;
    }

    if (b64 && typeof THREE !== 'undefined' && typeof Image !== 'undefined') {
      var img = new Image();
      var tex = new THREE.Texture(img);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(1, 1);
      if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
      if (tex.anisotropy !== undefined) tex.anisotropy = 8;
      img.onload = function () {
        tex.needsUpdate = true;
        if (typeof window !== 'undefined' && window.__cc && window.__cc.gl && typeof window.__cc.gl.render === 'function') {
          window.__cc.gl.render();
        }
      };
      img.src = b64;
      ArchitecturalRenderer._floorTextures[type] = tex;
      return tex;
    }

    if (typeof document === 'undefined') return null;
    var canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;

    if (type === 'tile_1' || type === 'designer_tile_1' || type === 'custom_tile_1' || type === 'floor_tile_1') {
      // Warm Crema Marfil / Ivory Vitrified Tile (2x2 quad, 600x600mm individual tiles)
      ctx.fillStyle = '#C8BFA7'; // Grout line
      ctx.fillRect(0, 0, 512, 512);
      for (var i = 0; i < 2; i++) {
        for (var j = 0; j < 2; j++) {
          var tx = i * 256 + 2, ty = j * 256 + 2, tw = 252, th = 252;
          var slabGrad = ctx.createLinearGradient(tx, ty, tx + tw, ty + th);
          slabGrad.addColorStop(0, '#F5EDE2');
          slabGrad.addColorStop(0.5, '#ECE2D3');
          slabGrad.addColorStop(1, '#E4D7C5');
          ctx.fillStyle = slabGrad;
          ctx.fillRect(tx, ty, tw, th);

          // Subtle perimeter bevel highlight
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(tx + 1, ty + 1, tw - 2, th - 2);

          // Delicate warm amber / gold marble veining
          ctx.strokeStyle = 'rgba(180, 140, 95, 0.28)';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(tx + 20, ty + 30);
          ctx.bezierCurveTo(tx + 95, ty + 90, tx + 140, ty + 165, tx + 230, ty + 220);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(195, 160, 120, 0.22)';
          ctx.lineWidth = 1.0;
          ctx.beginPath();
          ctx.moveTo(tx + 110, ty + 110);
          ctx.bezierCurveTo(tx + 165, ty + 100, tx + 200, ty + 135, tx + 242, ty + 150);
          ctx.stroke();
        }
      }
    } else if (type === 'tile_2' || type === 'designer_tile_2' || type === 'custom_tile_2' || type === 'floor_tile_2') {
      // Warm Mocha Breccia / Onyx Vitrified Tile (2x2 quad, 600x600mm individual tiles)
      ctx.fillStyle = '#4B3F38'; // Dark mocha grout line
      ctx.fillRect(0, 0, 512, 512);
      for (var i = 0; i < 2; i++) {
        for (var j = 0; j < 2; j++) {
          var tx = i * 256 + 2, ty = j * 256 + 2, tw = 252, th = 252;
          var slabGrad = ctx.createLinearGradient(tx, ty, tx + tw, ty + th);
          slabGrad.addColorStop(0, '#C2AF9F');
          slabGrad.addColorStop(0.5, '#B5A08F');
          slabGrad.addColorStop(1, '#A48F7E');
          ctx.fillStyle = slabGrad;
          ctx.fillRect(tx, ty, tw, th);

          // Subtle perimeter bevel highlight
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(tx + 1, ty + 1, tw - 2, th - 2);

          // Dark slate-brown marble veining & breccia clusters
          ctx.strokeStyle = 'rgba(75, 60, 50, 0.38)';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(tx + 25, ty + 20);
          ctx.bezierCurveTo(tx + 85, ty + 100, tx + 150, ty + 150, tx + 235, ty + 230);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(165, 125, 90, 0.30)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(tx + 180, ty + 30);
          ctx.bezierCurveTo(tx + 120, ty + 90, tx + 70, ty + 180, tx + 40, ty + 240);
          ctx.stroke();
        }
      }
    } else if (type === 'white_tile') {
      // 800x800 Italian Carrara / Calacatta Polished Marble Slabs
      ctx.fillStyle = '#D6D6DE'; // Micro grout line
      ctx.fillRect(0, 0, 512, 512);
      for (var i = 0; i < 2; i++) {
        for (var j = 0; j < 2; j++) {
          var tx = i * 256 + 2, ty = j * 256 + 2, tw = 252, th = 252;
          // Soft alabaster marble base
          var slabGrad = ctx.createLinearGradient(tx, ty, tx + tw, ty + th);
          slabGrad.addColorStop(0, '#FAF9FC');
          slabGrad.addColorStop(0.5, '#F4F4F8');
          slabGrad.addColorStop(1, '#EDECEF');
          ctx.fillStyle = slabGrad;
          ctx.fillRect(tx, ty, tw, th);

          // Subtle perimeter bevel highlight
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(tx + 1, ty + 1, tw - 2, th - 2);

          // Primary soft slate-taupe marble veins
          ctx.strokeStyle = 'rgba(140, 148, 160, 0.28)';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(tx + 18, ty + 24);
          ctx.bezierCurveTo(tx + 90, ty + 85, tx + 130, ty + 160, tx + 235, ty + 225);
          ctx.stroke();

          // Vein branch
          ctx.strokeStyle = 'rgba(155, 162, 175, 0.20)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(tx + 105, ty + 105);
          ctx.bezierCurveTo(tx + 160, ty + 95, tx + 195, ty + 130, tx + 240, ty + 145);
          ctx.stroke();

          // Secondary delicate gold/amber feathering
          ctx.strokeStyle = 'rgba(185, 155, 115, 0.16)';
          ctx.lineWidth = 1.0;
          ctx.beginPath();
          ctx.moveTo(tx + 190, ty + 35);
          ctx.bezierCurveTo(tx + 125, ty + 95, tx + 75, ty + 175, tx + 45, ty + 238);
          ctx.stroke();
        }
      }
    } else if (type === 'square_tile') {
      // 600x600 Premium Vitrified Travertine / Ivory Ceramic Tile
      ctx.fillStyle = '#C8BFB2'; // Warm sandstone grout
      ctx.fillRect(0, 0, 512, 512);
      for (var i = 0; i < 2; i++) {
        for (var j = 0; j < 2; j++) {
          var tx = i * 256 + 2, ty = j * 256 + 2, tw = 252, th = 252;
          // Tile face with soft chamfered edge shading
          if (ctx.createRadialGradient) {
            var tileGrad = ctx.createRadialGradient(tx + 126, ty + 126, 40, tx + 126, ty + 126, 130);
            tileGrad.addColorStop(0, '#FAF7F2');
            tileGrad.addColorStop(0.85, '#EFEAE0');
            tileGrad.addColorStop(1, '#E4DDCF');
            ctx.fillStyle = tileGrad;
          } else {
            ctx.fillStyle = '#EFEAE0';
          }
          ctx.fillRect(tx, ty, tw, th);

          // Subtle top/left bevel highlight
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(tx + 1, ty + 1, tw - 2, th - 2);

          // Micro travertine specks
          for (var s = 0; s < 120; s++) {
            var rx = (Math.sin(s * 19.1 + i * 7) * 0.5 + 0.5) * (tw - 8);
            var ry = (Math.cos(s * 29.3 + j * 11) * 0.5 + 0.5) * (th - 8);
            ctx.fillStyle = (s % 2 === 0) ? 'rgba(0,0,0,0.025)' : 'rgba(255,255,255,0.06)';
            ctx.fillRect(tx + 4 + rx, ty + 4 + ry, 2, 2);
          }
        }
      }
    } else if (type === 'grey_tile') {
      // 600x1200 Contemporary Basalt / Charcoal Slate Slabs
      ctx.fillStyle = '#222428'; // Deep precision grout
      ctx.fillRect(0, 0, 512, 512);
      for (var i = 0; i < 2; i++) {
        for (var j = 0; j < 2; j++) {
          var tx = i * 256 + 2, ty = j * 256 + 2, tw = 252, th = 252;
          var slateGrad = ctx.createLinearGradient(tx, ty, tx + tw, ty + th);
          slateGrad.addColorStop(0, (i + j) % 2 ? '#484C55' : '#3E424B');
          slateGrad.addColorStop(1, (i + j) % 2 ? '#3A3E47' : '#343841');
          ctx.fillStyle = slateGrad;
          ctx.fillRect(tx, ty, tw, th);

          // Fine slate cleft grain
          for (var sl = 0; sl < 16; sl++) {
            var yS = ty + 12 + sl * 15;
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(tx + 4, yS);
            ctx.lineTo(tx + tw - 4, yS + (Math.sin(sl + i) * 3));
            ctx.stroke();
          }

          // Subtle edge bevel
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
          ctx.lineWidth = 1;
          ctx.strokeRect(tx + 1, ty + 1, tw - 2, th - 2);
        }
      }
    } else if (type === 'tile_3' || type === 'designer_tile_3' || type === 'custom_tile_3' || type === 'floor_tile_3') {
      // Warm Teak Wood Plank Flooring Tile (4 planks)
      ctx.fillStyle = '#3E2723';
      ctx.fillRect(0, 0, 512, 512);
      for (var i3 = 0; i3 < 4; i3++) {
        var py3 = i3 * 128 + 2, ph3 = 124;
        var pGrad3 = ctx.createLinearGradient(0, py3, 512, py3 + ph3);
        pGrad3.addColorStop(0, '#8D6E63');
        pGrad3.addColorStop(0.5, '#A1887F');
        pGrad3.addColorStop(1, '#795548');
        ctx.fillStyle = pGrad3;
        ctx.fillRect(2, py3, 508, ph3);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 1.0;
        ctx.strokeRect(3, py3 + 1, 506, ph3 - 2);
      }
    } else if (type === 'wooden') {
      // Warm Natural European Oak Parquet Planks
      ctx.fillStyle = '#442D19'; // Deep V-groove micro-bevel between planks
      ctx.fillRect(0, 0, 512, 512);
      var plankH = 64;
      var oakTones = ['#C29F74', '#B69165', '#CBAB82', '#AA855A', '#BE9B70', '#B18B5F', '#C6A57B', '#A58055'];
      for (var p = 0; p < 8; p++) {
        var py = p * plankH + 1;
        var pHeight = plankH - 2;
        var baseWood = oakTones[p % oakTones.length];
        var pGrad = ctx.createLinearGradient(0, py, 512, py + pHeight);
        pGrad.addColorStop(0, baseWood);
        pGrad.addColorStop(0.5, oakTones[(p + 2) % oakTones.length]);
        pGrad.addColorStop(1, baseWood);
        ctx.fillStyle = pGrad;
        ctx.fillRect(2, py, 508, pHeight);

        // Natural flowing wood grain & growth pores
        for (var g = 0; g < 15; g++) {
          var yG = py + 3 + g * 4;
          ctx.strokeStyle = (g % 2 === 0) ? 'rgba(65, 38, 14, 0.16)' : 'rgba(160, 115, 65, 0.18)';
          ctx.lineWidth = (g % 3 === 0) ? 1.6 : 0.9;
          ctx.beginPath();
          ctx.moveTo(2, yG);
          ctx.bezierCurveTo(140, yG + Math.sin(p * 1.5 + g) * 3.5, 340, yG - Math.cos(p + g * 1.2) * 3.5, 510, yG);
          ctx.stroke();
        }

        // Top edge bevel highlight
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(2, py + 1);
        ctx.lineTo(510, py + 1);
        ctx.stroke();
      }
    } else {
      // Default Light Vitrified Tile fallback so unknown finish IDs never render blank
      ctx.fillStyle = '#D6D6DE';
      ctx.fillRect(0, 0, 512, 512);
      for (var di = 0; di < 2; di++) {
        for (var dj = 0; dj < 2; dj++) {
          ctx.fillStyle = '#F2F0EC';
          ctx.fillRect(di * 256 + 2, dj * 256 + 2, 252, 252);
        }
      }
    }

    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 1);
    if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
    if (tex.anisotropy !== undefined) tex.anisotropy = 8;
    tex._isProceduralFallback = true;
    ArchitecturalRenderer._floorTextures[type] = tex;
    return tex;
  };

  ArchitecturalRenderer.createWallBumpTexture = function () {
    if (ArchitecturalRenderer._wallBumpTex) return ArchitecturalRenderer._wallBumpTex;
    if (typeof document === 'undefined') return null;
    var canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 256;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    // Micro stipple eggshell plaster bump
    for (var i = 0; i < 4000; i++) {
      var rx = Math.random() * 256;
      var ry = Math.random() * 256;
      var bright = Math.random() < 0.5;
      ctx.fillStyle = bright ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
      ctx.fillRect(rx, ry, 1.5, 1.5);
    }
    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(12, 12);
    if (tex.anisotropy !== undefined) tex.anisotropy = 8;
    ArchitecturalRenderer._wallBumpTex = tex;
    return tex;
  };

  ArchitecturalRenderer._wallSurfaceMaps = ArchitecturalRenderer._wallSurfaceMaps || {};
  ArchitecturalRenderer.createWallSurfaceMaps = function (finishType) {
    finishType = String(finishType || 'paint').toLowerCase();
    if (ArchitecturalRenderer._wallSurfaceMaps[finishType]) {
      return ArchitecturalRenderer._wallSurfaceMaps[finishType];
    }
    if (typeof document === 'undefined' || typeof THREE === 'undefined') return null;

    var size = 512;
    var albCanvas = document.createElement('canvas');
    var rghCanvas = document.createElement('canvas');
    var bmpCanvas = document.createElement('canvas');
    albCanvas.width = rghCanvas.width = bmpCanvas.width = size;
    albCanvas.height = rghCanvas.height = bmpCanvas.height = size;
    var aCtx = albCanvas.getContext('2d');
    var rCtx = rghCanvas.getContext('2d');
    var bCtx = bmpCanvas.getContext('2d');
    if (!aCtx || !rCtx || !bCtx) return null;

    // Neutral bright base so material.color tints cleanly without darkening
    if (finishType === 'concrete') {
      aCtx.fillStyle = '#EAE8E4';
      aCtx.fillRect(0, 0, size, size);
      rCtx.fillStyle = '#E6E6E6';
      rCtx.fillRect(0, 0, size, size);
      bCtx.fillStyle = '#808080';
      bCtx.fillRect(0, 0, size, size);
      // Board-formed architectural concrete seams & mineral mottling
      for (var c = 0; c < 4800; c++) {
        var cx = (c * 73) % size, cy = (c * 137) % size;
        var rad = 2 + (c % 5);
        aCtx.fillStyle = (c % 2 === 0) ? 'rgba(130,126,120,0.06)' : 'rgba(255,255,255,0.05)';
        aCtx.fillRect(cx, cy, rad, rad);
        bCtx.fillStyle = (c % 3 === 0) ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.08)';
        bCtx.fillRect(cx, cy, rad, rad);
        rCtx.fillStyle = (c % 2 === 0) ? 'rgba(255,255,255,0.08)' : 'rgba(180,180,180,0.08)';
        rCtx.fillRect(cx, cy, rad + 2, rad + 2);
      }
      for (var seamY = 128; seamY < size; seamY += 128) {
        aCtx.fillStyle = 'rgba(90,86,80,0.22)';
        aCtx.fillRect(0, seamY, size, 2);
        bCtx.fillStyle = '#404040';
        bCtx.fillRect(0, seamY, size, 2);
      }
    } else if (finishType === 'brick') {
      aCtx.fillStyle = '#D8D2C9'; // Mortar
      aCtx.fillRect(0, 0, size, size);
      rCtx.fillStyle = '#F2F2F2';
      rCtx.fillRect(0, 0, size, size);
      bCtx.fillStyle = '#484848'; // Recessed mortar in bump
      bCtx.fillRect(0, 0, size, size);
      var rows = 8, cols = 4;
      var bw = size / cols, bh = size / rows;
      for (var br = 0; br < rows; br++) {
        var offset = (br % 2 === 1) ? bw * 0.5 : 0;
        for (var bc = -1; bc <= cols; bc++) {
          var bx = bc * bw + offset + 4, by = br * bh + 4;
          var tone = 228 + ((br * 7 + bc * 13) % 22);
          aCtx.fillStyle = 'rgb(' + tone + ',' + (tone - 6) + ',' + (tone - 10) + ')';
          aCtx.fillRect(bx, by, bw - 8, bh - 8);
          rCtx.fillStyle = '#D8D8D8';
          rCtx.fillRect(bx, by, bw - 8, bh - 8);
          bCtx.fillStyle = '#BDBDBD';
          bCtx.fillRect(bx, by, bw - 8, bh - 8);
        }
      }
    } else if (finishType === 'marble') {
      aCtx.fillStyle = '#FAFAFA';
      aCtx.fillRect(0, 0, size, size);
      rCtx.fillStyle = '#2A2A2A'; // Polished low roughness
      rCtx.fillRect(0, 0, size, size);
      bCtx.fillStyle = '#808080';
      bCtx.fillRect(0, 0, size, size);
      for (var mv = 0; mv < 14; mv++) {
        aCtx.strokeStyle = (mv % 2 === 0) ? 'rgba(148,142,134,0.18)' : 'rgba(180,174,165,0.12)';
        aCtx.lineWidth = (mv % 3 === 0) ? 2.2 : 1.0;
        aCtx.beginPath();
        var sy = (mv * 39) % size;
        aCtx.moveTo(0, sy);
        aCtx.bezierCurveTo(170, (sy + 45) % size, 340, (sy + size - 35) % size, size, (sy + 20) % size);
        aCtx.stroke();
      }
    } else {
      // 'paint' / 'texture': Subtle architectural plaster & roller-stipple micro-variation
      aCtx.fillStyle = '#FBFBF9';
      aCtx.fillRect(0, 0, size, size);
      rCtx.fillStyle = '#DCDCDC';
      rCtx.fillRect(0, 0, size, size);
      bCtx.fillStyle = '#808080';
      bCtx.fillRect(0, 0, size, size);
      // Soft trowel clouds for natural light roll-off
      for (var cl = 0; cl < 45; cl++) {
        var gx = (cl * 113) % size, gy = (cl * 197) % size;
        var gr = 42 + (cl % 36);
        var grad = aCtx.createRadialGradient(gx, gy, 2, gx, gy, gr);
        grad.addColorStop(0, (cl % 2 === 0) ? 'rgba(230,226,220,0.16)' : 'rgba(255,255,255,0.18)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        aCtx.fillStyle = grad;
        aCtx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
      }
      // Fine eggshell plaster pores
      var dotCount = (finishType === 'texture') ? 9000 : 5200;
      for (var p = 0; p < dotCount; p++) {
        var px = (p * 97 + (p % 17) * 13) % size;
        var py = (p * 53 + (p % 19) * 29) % size;
        var sz = (finishType === 'texture') ? 2.2 : 1.4;
        bCtx.fillStyle = (p % 2 === 0) ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.14)';
        bCtx.fillRect(px, py, sz, sz);
        rCtx.fillStyle = (p % 2 === 0) ? 'rgba(255,255,255,0.10)' : 'rgba(170,170,170,0.10)';
        rCtx.fillRect(px, py, sz + 0.6, sz + 0.6);
      }
    }

    var rep = (finishType === 'brick' || finishType === 'concrete' || finishType === 'marble') ? 3 : 6;
    var makeTex = function (cvs, isSrgb) {
      var t = new THREE.CanvasTexture(cvs);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rep, rep);
      if (isSrgb && THREE.sRGBEncoding !== undefined) t.encoding = THREE.sRGBEncoding;
      if (t.anisotropy !== undefined) t.anisotropy = 8;
      return t;
    };

    var bundle = {
      map: makeTex(albCanvas, true),
      roughnessMap: makeTex(rghCanvas, false),
      bumpMap: makeTex(bmpCanvas, false)
    };
    ArchitecturalRenderer._wallSurfaceMaps[finishType] = bundle;
    return bundle;
  };

  ArchitecturalRenderer.createWoodGrainBumpTexture = function () {
    if (ArchitecturalRenderer._woodBumpTex) return ArchitecturalRenderer._woodBumpTex;
    if (typeof document === 'undefined') return null;
    var canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 256;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    // Tactile wood pore micro-relief
    for (var sl = 0; sl < 36; sl++) {
      var y = sl * 7;
      ctx.strokeStyle = (sl % 2 === 0) ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y + (Math.sin(sl * 0.45) * 4.5));
      ctx.stroke();
    }
    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    ArchitecturalRenderer._woodBumpTex = tex;
    return tex;
  };

  ArchitecturalRenderer.createMatteMicroTexture = function () {
    if (ArchitecturalRenderer._matteMicroTex) return ArchitecturalRenderer._matteMicroTex;
    if (typeof document === 'undefined' || typeof THREE === 'undefined') return null;
    var canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 256;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 3200; i++) {
      var mx = (i * 73) % 256;
      var my = (i * 137) % 256;
      ctx.fillStyle = (i % 2 === 0) ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.045)';
      ctx.fillRect(mx, my, 1, 1);
    }
    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 6);
    ArchitecturalRenderer._matteMicroTex = tex;
    return tex;
  };

  ArchitecturalRenderer.createBrushedMetalTexture = function () {
    if (ArchitecturalRenderer._brushedMetalTex) return ArchitecturalRenderer._brushedMetalTex;
    if (typeof document === 'undefined' || typeof THREE === 'undefined') return null;
    var canvas = document.createElement('canvas');
    canvas.width = 128; canvas.height = 128;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 128, 128);
    for (var y = 0; y < 128; y++) {
      var shade = ((y * 29) % 2 === 0) ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.09)';
      ctx.fillStyle = shade;
      ctx.fillRect(0, y, 128, 1);
    }
    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    ArchitecturalRenderer._brushedMetalTex = tex;
    return tex;
  };

  ArchitecturalRenderer.createTileGroutMaps = function () {
    if (ArchitecturalRenderer._tileGroutMaps) return ArchitecturalRenderer._tileGroutMaps;
    if (typeof document === 'undefined' || typeof THREE === 'undefined') return null;
    var bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = 256; bumpCanvas.height = 256;
    var bCtx = bumpCanvas.getContext('2d');
    var roughCanvas = document.createElement('canvas');
    roughCanvas.width = 256; roughCanvas.height = 256;
    var rCtx = roughCanvas.getContext('2d');
    if (!bCtx || !rCtx) return null;

    // Bump: raised satin tile faces (#A8A8A8) with recessed grout channels (#484848)
    bCtx.fillStyle = '#484848';
    bCtx.fillRect(0, 0, 256, 256);
    bCtx.fillStyle = '#A8A8A8';
    for (var gx = 0; gx < 2; gx++) {
      for (var gy = 0; gy < 2; gy++) {
        bCtx.fillRect(gx * 128 + 3, gy * 128 + 3, 122, 122);
      }
    }

    // Roughness: smooth glazed tile interior (#787878) + porous matte grout lines (#ECECEC)
    rCtx.fillStyle = '#ECECEC';
    rCtx.fillRect(0, 0, 256, 256);
    rCtx.fillStyle = '#787878';
    for (var rx = 0; rx < 2; rx++) {
      for (var ry = 0; ry < 2; ry++) {
        rCtx.fillRect(rx * 128 + 3, ry * 128 + 3, 122, 122);
      }
    }

    var bumpTex = new THREE.CanvasTexture(bumpCanvas);
    bumpTex.wrapS = bumpTex.wrapT = THREE.RepeatWrapping;
    bumpTex.repeat.set(1, 1);

    var roughTex = new THREE.CanvasTexture(roughCanvas);
    roughTex.wrapS = roughTex.wrapT = THREE.RepeatWrapping;
    roughTex.repeat.set(1, 1);

    ArchitecturalRenderer._tileGroutMaps = { bumpMap: bumpTex, roughnessMap: roughTex };
    return ArchitecturalRenderer._tileGroutMaps;
  };

  ArchitecturalRenderer._dadoTextures = {};
  ArchitecturalRenderer._dadoMaterials = {};

  // Dado Tile Backsplash Texture: supports 'rhombus_sage' (Sage Diamond Cube), 'chevron_mono' (Mono Split Chevron), and 'subway_white'
  ArchitecturalRenderer.createDadoTileTexture = function (style) {
    style = style || (typeof window !== 'undefined' && window.dadoTileStyle) || 'rhombus_sage';
    if (ArchitecturalRenderer._dadoTextures[style]) return ArchitecturalRenderer._dadoTextures[style];

    // Check if texture is in ORBIX_DADO_TEXTURES (base64 image from user uploads)
    var b64 = (typeof window !== 'undefined' && window.ORBIX_DADO_TEXTURES && window.ORBIX_DADO_TEXTURES[style]);
    if (b64 && typeof THREE !== 'undefined' && typeof Image !== 'undefined') {
      var img = new Image();
      var tex = new THREE.Texture(img);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(1, 1);
      if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
      if (tex.anisotropy !== undefined) tex.anisotropy = 8;
      img.onload = function () {
        tex.needsUpdate = true;
      };
      img.src = b64;
      ArchitecturalRenderer._dadoTextures[style] = tex;
      return tex;
    }

    if (typeof document === 'undefined') return null;
    var canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Base ceramic grout background
    ctx.fillStyle = '#D6D3D1';
    ctx.fillRect(0, 0, 512, 512);

    // Staggered subway / modular dado tiles (8 rows x 4 columns)
    var rowH = 64;
    var colW = 128;
    for (var r = 0; r < 8; r++) {
      var y = r * rowH;
      var xOffset = (r % 2 === 1) ? colW / 2 : 0;
      for (var c = -1; c < 5; c++) {
        var x = c * colW + xOffset;
        var tw = colW - 4;
        var th = rowH - 4;

        // Glazed ceramic gradient
        var grad = ctx.createLinearGradient(x, y + 2, x + tw, y + th);
        grad.addColorStop(0, '#FFFFFF');
        grad.addColorStop(0.5, '#F8F9FA');
        grad.addColorStop(1, '#E9ECEF');
        ctx.fillStyle = grad;
        ctx.fillRect(x + 2, y + 2, tw, th);

        // Top-left bevel highlight
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x + 2, y + th + 2);
        ctx.lineTo(x + 2, y + 2);
        ctx.lineTo(x + tw + 2, y + 2);
        ctx.stroke();

        // Bottom-right subtle bevel shadow
        ctx.strokeStyle = 'rgba(160, 160, 160, 0.35)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x + tw + 2, y + 2);
        ctx.lineTo(x + tw + 2, y + th + 2);
        ctx.lineTo(x + 2, y + th + 2);
        ctx.stroke();
      }
    }

    var subwayTex = new THREE.CanvasTexture(canvas);
    subwayTex.wrapS = subwayTex.wrapT = THREE.RepeatWrapping;
    subwayTex.repeat.set(1, 1);
    if (THREE.sRGBEncoding !== undefined) subwayTex.encoding = THREE.sRGBEncoding;
    if (subwayTex.anisotropy !== undefined) subwayTex.anisotropy = 8;
    ArchitecturalRenderer._dadoTextures[style] = subwayTex;
    return subwayTex;
  };

  ArchitecturalRenderer.prototype.createDadoTileMaterial = function (style) {
    if (typeof THREE === 'undefined') return null;
    style = style || (typeof window !== 'undefined' && window.dadoTileStyle) || 'rhombus_sage';
    if (ArchitecturalRenderer._dadoMaterials[style]) return ArchitecturalRenderer._dadoMaterials[style];
    var tex = ArchitecturalRenderer.createDadoTileTexture(style);
    var mat = new THREE.MeshStandardMaterial({
      color: 0xF8F9FA,
      map: tex,
      roughness: 0.24,
      metalness: 0.02,
      envMapIntensity: 0.85
    });
    ArchitecturalRenderer._dadoMaterials[style] = mat;
    return mat;
  };

  ArchitecturalRenderer.createContactShadowTexture = function () {
    if (ArchitecturalRenderer._contactShadowTex) return ArchitecturalRenderer._contactShadowTex;
    if (typeof document === 'undefined') return null;
    var canvas = document.createElement('canvas');
    canvas.width = 128; canvas.height = 128;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    // Soft rounded-rectangle ambient occlusion footprint so corners & edges ground uniformly
    ctx.clearRect(0, 0, 128, 128);
    var drawRounded = function (pad, radius, fillStyle) {
      var x = pad, y = pad, w = 128 - pad * 2, h = 128 - pad * 2;
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.lineTo(x + w - radius, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
      ctx.lineTo(x + w, y + h - radius);
      ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
      ctx.lineTo(x + radius, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.closePath();
      ctx.fillStyle = fillStyle;
      ctx.fill();
    };
    drawRounded(4, 18, 'rgba(0, 0, 0, 0.06)');
    drawRounded(9, 14, 'rgba(0, 0, 0, 0.10)');
    drawRounded(14, 10, 'rgba(0, 0, 0, 0.16)');
    drawRounded(19, 6, 'rgba(0, 0, 0, 0.24)');
    drawRounded(24, 4, 'rgba(0, 0, 0, 0.34)');
    var tex = new THREE.CanvasTexture(canvas);
    ArchitecturalRenderer._contactShadowTex = tex;
    return tex;
  };

  ArchitecturalRenderer.createContactShadowPlane = function (w, d) {
    if (typeof THREE === 'undefined' || typeof document === 'undefined') return null;
    var tex = ArchitecturalRenderer.createContactShadowTexture();
    if (!tex) return null;
    if (!ArchitecturalRenderer._contactShadowGeo) {
      var uGeo = new THREE.PlaneGeometry(1, 1);
      uGeo.userData = { isSharedCachedGeometry: true };
      ArchitecturalRenderer._contactShadowGeo = uGeo;
    }
    if (!ArchitecturalRenderer._contactShadowMat) {
      var uMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.44,
        depthWrite: false
      });
      uMat.userData = { isSharedCachedMaterial: true };
      ArchitecturalRenderer._contactShadowMat = uMat;
    }
    var m = new THREE.Mesh(ArchitecturalRenderer._contactShadowGeo, ArchitecturalRenderer._contactShadowMat);
    m.scale.set(Math.max(100, w + 48), Math.max(100, d + 48), 1);
    m.rotation.x = -Math.PI / 2;
    m.userData = { isContactShadow: true };
    return m;
  };

  ArchitecturalRenderer.createUnderCabinetLight = function (w, d) {
    if (typeof THREE === 'undefined') return null;
    var group = new THREE.Group();
    group.name = 'UnderCabinetLED';
    // Emissive slim diffuser strip (cached shared material)
    var stripW = Math.max(100, w - 40);
    var stripGeo = new THREE.BoxGeometry(stripW, 4, 12);
    if (!ArchitecturalRenderer._ledStripMat) {
      var sm = new THREE.MeshStandardMaterial({
        color: 0xFFFBEB,
        emissive: 0xFDE68A,
        emissiveIntensity: 1.35,
        roughness: 0.3
      });
      sm.userData = sm.userData || {};
      sm.userData.isSharedCachedMaterial = true;
      ArchitecturalRenderer._ledStripMat = sm;
    }
    var stripMesh = new THREE.Mesh(stripGeo, ArchitecturalRenderer._ledStripMat);
    stripMesh.position.set(0, 2, -10);
    group.add(stripMesh);

    return group;
  };

  ArchitecturalRenderer.cleanPolygon = function (pts) {
    if (!pts || !Array.isArray(pts) || pts.length < 3) return [];
    var res = [];
    for (var i = 0; i < pts.length; i++) {
      if (pts[i] && typeof pts[i].x === 'number' && typeof pts[i].y === 'number') {
        res.push({ x: Math.round(pts[i].x * 10) / 10, y: Math.round(pts[i].y * 10) / 10 });
      }
    }
    if (res.length < 3) return [];

    var globalChanged = true;
    var passes = 0;
    while (globalChanged && passes++ < 12 && res.length >= 3) {
      globalChanged = false;

      // 1. Remove consecutive duplicates (< 20mm)
      var n1 = res.length;
      var next1 = [];
      for (var i = 0; i < n1; i++) {
        var p = res[i];
        var pNext = res[(i + 1) % n1];
        if (Math.hypot(p.x - pNext.x, p.y - pNext.y) < 20) {
          globalChanged = true;
          continue;
        }
        next1.push(p);
      }
      res = next1;
      if (res.length < 3) break;

      // 2. Remove spikes (A -> B -> A or acute turnarounds where dot product < -0.998)
      // Guard: NEVER remove vertices from a 3-vertex triangle (preserves all triangular & slender rooms)
      if (res.length > 3) {
        var n2 = res.length;
        var spikeFound = false;
        for (var i = 0; i < n2; i++) {
          var prev = res[(i - 1 + n2) % n2];
          var curr = res[i];
          var next = res[(i + 1) % n2];
          var d = Math.hypot(prev.x - next.x, prev.y - next.y);
          if (d < 30) {
            res.splice(i, 1);
            globalChanged = true;
            spikeFound = true;
            break;
          }
          var v1x = curr.x - prev.x, v1y = curr.y - prev.y;
          var v2x = next.x - curr.x, v2y = next.y - curr.y;
          var l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
          if (l1 > 10 && l2 > 10) {
            var dot = (v1x * v2x + v1y * v2y) / (l1 * l2);
            if (dot < -0.998) {
              res.splice(i, 1);
              globalChanged = true;
              spikeFound = true;
              break;
            }
          }
        }
        if (spikeFound) continue;
      }

      // 3. Remove collinear points along straight lines (sin(theta) < 0.02 and dot > 0)
      // Guard: only prune collinear if remaining vertices >= 3
      var n3 = res.length;
      var next3 = [];
      for (var i = 0; i < n3; i++) {
        var prev = res[(i - 1 + n3) % n3];
        var curr = res[i];
        var nextP = res[(i + 1) % n3];
        var v1x = curr.x - prev.x, v1y = curr.y - prev.y;
        var v2x = nextP.x - curr.x, v2y = nextP.y - curr.y;
        var cross = v1x * v2y - v1y * v2x;
        var dot = v1x * v2x + v1y * v2y;
        var l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
        var sinTheta = Math.abs(cross) / (l1 * l2 + 1e-9);
        if (sinTheta < 0.02 && dot > 0 && (n3 - (n3 - next3.length)) > 3) {
          globalChanged = true;
          continue;
        }
        next3.push(curr);
      }
      if (next3.length >= 3) res = next3;
    }
    return res.length >= 3 ? res : [];
  };

  ArchitecturalRenderer._floorMatCache = ArchitecturalRenderer._floorMatCache || {};
  ArchitecturalRenderer.prototype.createFloorMaterial = function (type) {
    if (typeof THREE === 'undefined') return null;
    if (type === 'neutral_ground' || type === 'grass') {
      if (ArchitecturalRenderer._floorMatCache.grass) return ArchitecturalRenderer._floorMatCache.grass;
      var grassMat = new THREE.MeshStandardMaterial({
        color: 0x4E8A42, // Lush natural grass green (warm ecru / sage)
        roughness: 0.92,
        metalness: 0.0,
        side: THREE.DoubleSide
      });
      grassMat.userData = grassMat.userData || {};
      grassMat.userData.isSharedCachedMaterial = true;
      ArchitecturalRenderer._floorMatCache.grass = grassMat;
      return grassMat;
    }
    type = ArchitecturalRenderer.normalizeFloorFinish(type) || ArchitecturalRenderer.normalizeFloorFinish(this.selectedFloorType) || 'white_tile';
    var isDesignMode = (typeof window !== 'undefined' && window.orbixRenderMode === 'design');
    var cacheKey = type + '_' + (isDesignMode ? 'd' : 'r');
    var tex = ArchitecturalRenderer.createFloorTexture(type);
    if (ArchitecturalRenderer._floorMatCache[cacheKey]) {
      var cachedMat = ArchitecturalRenderer._floorMatCache[cacheKey];
      if (tex && cachedMat.map !== tex) {
        cachedMat.map = tex;
        cachedMat.needsUpdate = true;
      }
      return cachedMat;
    }
    var isWood = (type === 'wooden' || type === 'tile_3' || type === 'designer_tile_3' || type === 'floor_tile_3');
    var isWhite = (type === 'white_tile');
    var isCustomTile = (type === 'tile_1' || type === 'designer_tile_1' || type === 'custom_tile_1' || type === 'floor_tile_1' ||
      type === 'tile_2' || type === 'designer_tile_2' || type === 'custom_tile_2' || type === 'floor_tile_2' ||
      type === 'tile_3' || type === 'designer_tile_3' || type === 'custom_tile_3' || type === 'floor_tile_3');

    // Calibrated Architectural PBR Floor Finish (Glazed Ceramic/Marble clearcoat & Satin Wood in Realistic mode)
    var FloorMatClass = (!isDesignMode && typeof THREE.MeshPhysicalMaterial === 'function')
      ? THREE.MeshPhysicalMaterial
      : THREE.MeshStandardMaterial;
    var matOpts = {
      map: tex,
      roughness: isWood ? 0.44 : 0.28,
      metalness: 0.02,
      envMapIntensity: isWood ? 0.88 : 1.15,
      polygonOffset: true,
      polygonOffsetFactor: -1.0,
      polygonOffsetUnits: -1.0,
      side: THREE.DoubleSide
    };
    if (FloorMatClass === THREE.MeshPhysicalMaterial) {
      matOpts.clearcoat = isWood ? 0.22 : 0.58;
      matOpts.clearcoatRoughness = isWood ? 0.36 : 0.14;
      matOpts.reflectivity = isWood ? 0.45 : 0.82;
    }
    if (!isDesignMode) {
      if (isWood) {
        var floorWoodBump = ArchitecturalRenderer.createWoodGrainBumpTexture();
        if (floorWoodBump) {
          matOpts.bumpMap = floorWoodBump;
          matOpts.bumpScale = 0.038;
        }
      } else {
        var tileMaps = ArchitecturalRenderer.createTileGroutMaps ? ArchitecturalRenderer.createTileGroutMaps() : null;
        if (tileMaps) {
          matOpts.bumpMap = tileMaps.bumpMap;
          matOpts.bumpScale = 0.048;
          matOpts.roughnessMap = tileMaps.roughnessMap;
        }
      }
    }
    var fMat = new FloorMatClass(matOpts);
    fMat.userData = fMat.userData || {};
    fMat.userData.isSharedCachedMaterial = true;
    ArchitecturalRenderer._floorMatCache[cacheKey] = fMat;
    return fMat;
  };

  // Helper: Retrieve Base Hex Color for any Floor Tile Finish
  ArchitecturalRenderer.getFloorTileColor = function (type) {
    if (type === 'square_tile') return 0xDFD7CA; // Warm travertine ivory
    if (type === 'grey_tile') return 0x3E424B;   // Charcoal basalt slate
    if (type === 'wooden') return 0xB38256;      // Warm oak hardwood
    if (type === 'tile_1' || type === 'designer_tile_1' || type === 'custom_tile_1' || type === 'floor_tile_1') return 0xF1F2F1; // Statuario White Marble Tile
    if (type === 'tile_2' || type === 'designer_tile_2' || type === 'custom_tile_2' || type === 'floor_tile_2') return 0x98999B; // Charcoal Grey Basalt Tile
    if (type === 'tile_3' || type === 'designer_tile_3' || type === 'custom_tile_3' || type === 'floor_tile_3') return 0x99785C; // Warm Teak Plank Flooring Tile
    return 0xEDECEF;                             // White Calacatta marble tile (default)
  };

  ArchitecturalRenderer.prototype.setFloorMaterial = function (type, targetRoomId) {
    this.selectedFloorType = ArchitecturalRenderer.normalizeFloorFinish(type) || 'white_tile';
    this.materials.floorTile = this.createFloorMaterial(this.selectedFloorType);
    this.materials.floorWood = (this.selectedFloorType === 'wooden' ? this.materials.floorTile : this.createFloorMaterial('wooden'));

    // Dynamic Skirting: Inherits exact chosen floor tile texture, color, and PBR clearcoat
    var skirtingTileColor = ArchitecturalRenderer.getFloorTileColor(this.selectedFloorType);
    var floorMat = this.materials.floorTile;
    var MatClass = (typeof THREE.MeshPhysicalMaterial === 'function') ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
    var isWood = (this.selectedFloorType === 'wooden' || this.selectedFloorType === 'tile_3' || this.selectedFloorType === 'designer_tile_3' || this.selectedFloorType === 'floor_tile_3');

    this.materials.skirting = new THREE.MeshStandardMaterial({
      color: (floorMat && floorMat.color) ? floorMat.color : skirtingTileColor,
      map: (floorMat && floorMat.map) ? floorMat.map : null,
      roughness: isWood ? 0.78 : 0.72,
      metalness: 0.01
    });

    if (this.group) {
      var self = this;
      var tileSize = (this.selectedFloorType === 'wooden') ? 1200 : (this.selectedFloorType === 'white_tile' ? 1600 : 1200);
      this.group.traverse(function (o) {
        if (o.userData && o.userData.isSkirting) {
          o.material = self.materials.skirting;
        }
        if (o.userData && o.userData.isFloorMesh) {
          // If targetRoomId is specified, update ONLY that specific room's floor mesh within its walls!
          if (targetRoomId && o.userData.roomId !== targetRoomId) {
            return;
          }
          // Never apply interior floor tile texture outside walls (bounding_floor remains neutral)
          if (o.userData.roomId === 'bounding_floor') {
            return;
          }
          o.userData.floorFinish = self.selectedFloorType;
          o.material = self.createFloorMaterial(self.selectedFloorType);
          if (o.geometry && o.geometry.attributes && o.geometry.attributes.position && o.geometry.attributes.uv &&
            typeof o.geometry.attributes.position.getX === 'function' && typeof o.geometry.attributes.position.getZ === 'function') {
            var posAttr = o.geometry.attributes.position;
            var uvAttr = o.geometry.attributes.uv;
            var normAttr = o.geometry.attributes.normal;
            var fDepth = (o.userData && o.userData.floorDepth) || 20;
            for (var v = 0; v < posAttr.count; v++) {
              var vx = posAttr.getX(v);
              var vy = posAttr.getY(v);
              var vz = posAttr.getZ(v);
              var nz = normAttr ? Math.abs(normAttr.getZ(v)) : 1;
              if (nz > 0.5) {
                uvAttr.setXY(v, vx / tileSize, -vy / tileSize);
              } else {
                var horiz = Math.hypot(vx, vy);
                uvAttr.setXY(v, horiz / tileSize, vz / Math.max(1, fDepth));
              }
            }
            uvAttr.needsUpdate = true;
          }
        }
      });
    }
  };

  ArchitecturalRenderer.prototype.initMaterials = function () {
    if (typeof THREE === 'undefined') return;

    var MatClass = (typeof THREE.MeshPhysicalMaterial === 'function') ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
    var wallBump = ArchitecturalRenderer.createWallBumpTexture();
    var wallMaps = ArchitecturalRenderer.createWallSurfaceMaps ? ArchitecturalRenderer.createWallSurfaceMaps('paint') : null;

    // Wall Plaster: Realistic micro-troweled eggshell plaster with albedo variation, roughness map & tactile bump
    var defaultWallOpts = {
      color: 0xB89F82, // Elegant authentic Dark Beige plaster
      roughness: 0.85,
      metalness: 0.0,
      envMapIntensity: 0.65,
      bumpMap: (wallMaps && wallMaps.bumpMap) ? wallMaps.bumpMap : wallBump,
      bumpScale: 0.045
    };
    if (wallMaps) {
      defaultWallOpts.map = wallMaps.map;
      defaultWallOpts.roughnessMap = wallMaps.roughnessMap;
    }
    this.materials.wall = new THREE.MeshStandardMaterial(defaultWallOpts);

    // Wall Core (Cutaway section interior)
    this.materials.wallCore = new THREE.MeshStandardMaterial({
      color: 0x9E836A, // Dark beige plaster core
      roughness: 0.9,
      metalness: 0.0
    });

    // Floor Finishes: Architectural Procedural PBR (Default: White Tile)
    this.selectedFloorType = this.selectedFloorType || 'white_tile';
    this.materials.floorTile = this.createFloorMaterial(this.selectedFloorType);
    this.materials.floorWood = this.createFloorMaterial('wooden');

    // Skirting Board: Dynamically inherits exact chosen floor tile texture & color
    var skirtingTileColor = ArchitecturalRenderer.getFloorTileColor(this.selectedFloorType);
    var floorMat = this.materials.floorTile;
    var isWood = (this.selectedFloorType === 'wooden' || this.selectedFloorType === 'tile_3' || this.selectedFloorType === 'designer_tile_3' || this.selectedFloorType === 'floor_tile_3');
    this.materials.skirting = new THREE.MeshStandardMaterial({
      color: (floorMat && floorMat.color) ? floorMat.color : skirtingTileColor,
      map: (floorMat && floorMat.map) ? floorMat.map : null,
      roughness: isWood ? 0.78 : 0.72,
      metalness: 0.01
    });

    // Dado Tile Wall Finish (Backsplash)
    this.materials.dadoTile = this.createDadoTileMaterial();

    // Ceiling & False Ceiling (FrontSide facing downward -Y so bird's-eye camera looks inside cleanly)
    this.materials.ceiling = new THREE.MeshStandardMaterial({
      color: 0xF8FAFC,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.45,
      side: THREE.FrontSide
    });

    // Tactile Wood Grain Bump Map
    var woodBump = ArchitecturalRenderer.createWoodGrainBumpTexture();

    // Door Wood & Frame (Rich Teak / Dark Walnut with micro-pore relief)
    this.materials.doorWood = new MatClass({
      color: 0x543B2B, // Dark Walnut / Teak
      roughness: 0.42,
      metalness: 0.06,
      clearcoat: 0.15,
      clearcoatRoughness: 0.3,
      bumpMap: woodBump,
      bumpScale: 0.025
    });

    this.materials.doorFrame = new MatClass({
      color: 0x332218, // Hardwood Frame
      roughness: 0.48,
      metalness: 0.10,
      bumpMap: woodBump,
      bumpScale: 0.02
    });

    this.materials.doorHandle = new THREE.MeshPhysicalMaterial({
      color: 0xD4AF37, // Polished Architectural Brass
      roughness: 0.22,
      metalness: 0.88,
      clearcoat: 0.4
    });

    // Window Aluminum Frame & Glazing
    this.materials.windowFrame = new MatClass({
      color: 0x1E2024, // Charcoal Architectural Aluminum
      roughness: 0.28,
      metalness: 0.85
    });

    this.materials.sillStone = new MatClass({
      color: 0xF5F3EE, // Polished white marble sill ledge
      roughness: 0.25,
      metalness: 0.04,
      clearcoat: 0.6,
      clearcoatRoughness: 0.1
    });

    // Single-pass architectural glass (avoids Three.js extra full-scene transmission render pass per frame)
    this.materials.glass = new THREE.MeshPhysicalMaterial({
      color: 0xD8ECF8,
      transparent: true,
      opacity: 0.28,
      roughness: 0.05,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide
    });
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     Build Complete 3D Home Scene
     ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer.prototype.buildHome = function (project, isolatedRoomId) {
    if (!this.scene || typeof THREE === 'undefined') return null;

    if (isolatedRoomId !== undefined) {
      this.isolatedRoomId = (isolatedRoomId === 'all' || !isolatedRoomId) ? null : isolatedRoomId;
    }
    var targetIsoId = this.isolatedRoomId;

    // Remove any existing home groups to eliminate stale meshes and old memos
    var oldHomes = [];
    if (this.scene.children && this.scene.children.length) {
      for (var ci = this.scene.children.length - 1; ci >= 0; ci--) {
        var child = this.scene.children[ci];
        if (child && (child.name === 'OrbixHome3D' || child === this.group)) {
          oldHomes.push(child);
        }
      }
    }
    for (var h = 0; h < oldHomes.length; h++) {
      this.scene.remove(oldHomes[h]);
      if (typeof this.disposeGroup === 'function') {
        this.disposeGroup(oldHomes[h]);
      }
    }
    this.group = null;

    this.group = new THREE.Group();
    this.group.name = 'OrbixHome3D';

    var plan = project;
    while (plan && plan.plan && (plan.plan.walls || plan.plan.furniture || plan.plan.rooms || plan.plan.plan)) {
      plan = plan.plan;
    }
    plan = plan || {};
    this.currentProject = project;
    this.currentPlan = plan;
    var floors = (plan.floors && plan.floors.length) ? plan.floors : [
      { id: 'ground', name: 'Ground Floor', level: 0, elevation: 0, isDefault: true }
    ];
    var activeFloorId = plan.activeFloor || 'ground';
    var floorsData = plan.floorsData || {};
    var viewMode = this.viewFloorMode || (typeof window !== 'undefined' && window.studioFloorMode ? window.studioFloorMode : 'all');

    var findFloorForRoom = function (isoId) {
      if (!isoId) return null;
      for (var fi = 0; fi < floors.length; fi++) {
        var fItem = floors[fi];
        var fD = (fItem.id === activeFloorId) ? plan : (floorsData[fItem.id] || {});
        var fRooms = fD.rooms || [];
        if (fRooms.some(function (r) { return r && r.id === isoId; })) {
          return { floor: fItem, data: fD };
        }
      }
      return null;
    };

    var isoFloorMatch = targetIsoId ? findFloorForRoom(targetIsoId) : null;
    if (isoFloorMatch) {
      var isoFl = isoFloorMatch.floor;
      var isoFlElev = (viewMode === 'all' && floors.length > 1)
        ? (isoFl.elevation !== undefined ? isoFl.elevation : (isoFl.level * 2800))
        : 0;
      var floorGrp = this.buildFloorGroup(isoFloorMatch.data, isoFlElev, isoFl.id, targetIsoId);
      if (floorGrp) {
        this.group.add(floorGrp);
      }
    } else if (viewMode === 'all' && floors.length > 1) {
      // Build full stacked multi-storey building!
      for (var flIdx = 0; flIdx < floors.length; flIdx++) {
        var fl = floors[flIdx];
        var flElev = fl.elevation !== undefined ? fl.elevation : (fl.level * 2800);
        var flData = (fl.id === activeFloorId) ? plan : (floorsData[fl.id] || { walls: [], openings: [], rooms: [], furniture: [], stairs: [] });
        var floorGrp = this.buildFloorGroup(flData, flElev, fl.id, null);
        if (floorGrp) {
          this.group.add(floorGrp);
        }
      }
    } else {
      // Single floor view (active or selected floor)
      var targetFlId = (viewMode === 'all' || viewMode === 'active') ? activeFloorId : viewMode;
      var targetFl = floors.find(function (f) { return f.id === targetFlId; }) || floors[0];
      var flData = (targetFl.id === activeFloorId) ? plan : (floorsData[targetFl.id] || { walls: [], openings: [], rooms: [], furniture: [], stairs: [] });
      var floorGrp = this.buildFloorGroup(flData, 0, targetFl.id, targetIsoId);
      if (floorGrp) {
        this.group.add(floorGrp);
      }
    }

    this.scene.add(this.group);
    return this.group;
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     Fast Architectural Rebuild: Rebuilds ONLY walls, floors, ceilings, lights & stairs
     while preserving existing placed 3D furniture & loaded GLB meshes in GPU memory!
     ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer.prototype.rebuildArchitectureOnly = function (project, isolatedRoomId) {
    if (!this.scene || typeof THREE === 'undefined' || !this.group) {
      return this.buildHome(project, isolatedRoomId);
    }
    if (isolatedRoomId !== undefined) {
      this.isolatedRoomId = (isolatedRoomId === 'all' || !isolatedRoomId) ? null : isolatedRoomId;
    }
    var targetIsoId = this.isolatedRoomId;

    var plan = project;
    while (plan && plan.plan && (plan.plan.walls || plan.plan.furniture || plan.plan.rooms || plan.plan.plan)) {
      plan = plan.plan;
    }
    plan = plan || {};
    this.currentProject = project;
    this.currentPlan = plan;

    // 1. Detach & preserve all existing 3D furniture groups keyed by furnitureId
    var existingFurnById = {};
    this.group.traverse(function (obj) {
      if (obj && obj.userData && obj.userData.isFurnitureGroup && obj.userData.furnitureId) {
        existingFurnById[obj.userData.furnitureId] = obj;
      }
    });
    for (var fid in existingFurnById) {
      if (Object.prototype.hasOwnProperty.call(existingFurnById, fid) && existingFurnById[fid].parent) {
        existingFurnById[fid].parent.remove(existingFurnById[fid]);
      }
    }

    // 2. Dispose ONLY architectural groups (walls, floors, ceilings, interior lights, stairs)
    while (this.group.children.length > 0) {
      var child = this.group.children[this.group.children.length - 1];
      this.group.remove(child);
      if (typeof this.disposeGroup === 'function') {
        this.disposeGroup(child);
      }
    }

    var floors = (plan.floors && plan.floors.length) ? plan.floors : [
      { id: 'ground', name: 'Ground Floor', level: 0, elevation: 0, isDefault: true }
    ];
    var activeFloorId = plan.activeFloor || 'ground';
    var floorsData = plan.floorsData || {};
    var viewMode = this.viewFloorMode || (typeof window !== 'undefined' && window.studioFloorMode ? window.studioFloorMode : 'all');

    var self = this;
    var attachFloorFurniture = function (flData, floorGrp, isoId) {
      var walls = flData.walls || [];
      var rooms = flData.rooms || [];
      var furniture = flData.furniture || [];
      if (isoId) {
        var targetRoom = rooms.find(function (r) { return r.id === isoId; });
        if (targetRoom && targetRoom.polygon && targetRoom.polygon.length >= 3) {
          furniture = furniture.filter(function (f) {
            if (f.roomId === targetRoom.id) return true;
            if (f.pos && Core.Vec2.pointInPolygon(f.pos, targetRoom.polygon)) return true;
            return false;
          });
        }
      }
      for (var f = 0; f < furniture.length; f++) {
        var furn = furniture[f];
        if (!furn || !furn.id) continue;
        var furnMesh = existingFurnById[furn.id];
        if (furnMesh) {
          delete existingFurnById[furn.id];
          // Keep preserved transform synced with plan
          if (furn.pos) {
            var elev = (furn.elevation !== undefined && furn.elevation !== null && parseFloat(furn.elevation) >= 0) ?
              parseFloat(furn.elevation) : ((furn.pos.z !== undefined) ? furn.pos.z : (furnMesh.position ? furnMesh.position.y : 0));
            if (furnMesh.position && typeof furnMesh.position.set === 'function') {
              furnMesh.position.set(furn.pos.x || 0, elev, furn.pos.y || 0);
            }
          }
          if (furn.rotY !== undefined && furnMesh.rotation) {
            furnMesh.rotation.y = -furn.rotY;
          }
        } else {
          furnMesh = self.buildFurnitureMesh(furn);
        }
        if (furnMesh) {
          if (typeof self._associateFurnitureWall === 'function') {
            var assocWalls = (floorGrp && floorGrp.userData && floorGrp.userData.isolatedWalls) ? floorGrp.userData.isolatedWalls : walls;
            self._associateFurnitureWall(furnMesh, furn, assocWalls);
          }
          floorGrp.add(furnMesh);
        }
      }
    };

    var findFloorForRoomRebuild = function (isoId) {
      if (!isoId) return null;
      for (var fi = 0; fi < floors.length; fi++) {
        var fItem = floors[fi];
        var fD = (fItem.id === activeFloorId) ? plan : (floorsData[fItem.id] || {});
        var fRooms = fD.rooms || [];
        if (fRooms.some(function (r) { return r && r.id === isoId; })) {
          return { floor: fItem, data: fD };
        }
      }
      return null;
    };

    var isoFloorRebuild = targetIsoId ? findFloorForRoomRebuild(targetIsoId) : null;
    if (isoFloorRebuild) {
      var isoFlR = isoFloorRebuild.floor;
      var isoFlElevR = (viewMode === 'all' && floors.length > 1)
        ? (isoFlR.elevation !== undefined ? isoFlR.elevation : (isoFlR.level * 2800))
        : 0;
      var floorGrp = this.buildFloorGroup(isoFloorRebuild.data, isoFlElevR, isoFlR.id, targetIsoId, { skipFurniture: true });
      if (floorGrp) {
        attachFloorFurniture(isoFloorRebuild.data, floorGrp, targetIsoId);
        this.group.add(floorGrp);
      }
    } else if (viewMode === 'all' && floors.length > 1) {
      for (var flIdx = 0; flIdx < floors.length; flIdx++) {
        var fl = floors[flIdx];
        var flElev = fl.elevation !== undefined ? fl.elevation : (fl.level * 2800);
        var flData = (fl.id === activeFloorId) ? plan : (floorsData[fl.id] || { walls: [], openings: [], rooms: [], furniture: [], stairs: [] });
        var floorGrp = this.buildFloorGroup(flData, flElev, fl.id, null, { skipFurniture: true });
        if (floorGrp) {
          attachFloorFurniture(flData, floorGrp, null);
          this.group.add(floorGrp);
        }
      }
    } else {
      var targetFlId = (viewMode === 'all' || viewMode === 'active') ? activeFloorId : viewMode;
      var targetFl = floors.find(function (f) { return f.id === targetFlId; }) || floors[0];
      var flData = (targetFl.id === activeFloorId) ? plan : (floorsData[targetFl.id] || { walls: [], openings: [], rooms: [], furniture: [], stairs: [] });
      var floorGrp = this.buildFloorGroup(flData, 0, targetFl.id, targetIsoId, { skipFurniture: true });
      if (floorGrp) {
        attachFloorFurniture(flData, floorGrp, targetIsoId);
        this.group.add(floorGrp);
      }
    }

    // 3. Dispose any removed furniture units that were no longer in the plan
    for (var orphanId in existingFurnById) {
      if (Object.prototype.hasOwnProperty.call(existingFurnById, orphanId) && typeof this.disposeGroup === 'function') {
        this.disposeGroup(existingFurnById[orphanId]);
      }
    }

    this.group._cacheDirty = true;
    return this.group;
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     Build Individual Floor Geometry Group (Extruded Walls, Floors, Ceilings, Units)
     ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer.prototype._isolateRoomArchitecture = function (targetRoom, walls, openings, stairs) {
    var roomPoly = (targetRoom && targetRoom.polygon) ? targetRoom.polygon : [];
    var isoWalls = [];
    var isoOpenings = [];
    var isoStairs = (stairs || []).slice();
    if (roomPoly.length < 3) {
      return { walls: walls || [], openings: openings || [], stairs: isoStairs };
    }

    var opsByOrigWall = {};
    for (var oi = 0; oi < (openings || []).length; oi++) {
      var op = openings[oi];
      if (!op || !op.wallId) continue;
      if (!opsByOrigWall[op.wallId]) opsByOrigWall[op.wallId] = [];
      opsByOrigWall[op.wallId].push(op);
    }

    var clipIdx = 0;
    for (var wi = 0; wi < (walls || []).length; wi++) {
      var w = walls[wi];
      if (!w || !w.start || !w.end || w.isDivider) continue;
      var wdx = w.end.x - w.start.x;
      var wdy = w.end.y - w.start.y;
      var wLen = Math.hypot(wdx, wdy);
      if (wLen < 1) continue;
      var ux = wdx / wLen, uy = wdy / wLen;
      var nx = -uy, ny = ux;
      var perpTol = Math.max(120, (w.thickness || 150) * 0.75);

      var spans = [];
      for (var pi = 0; pi < roomPoly.length; pi++) {
        var pA = roomPoly[pi];
        var pB = roomPoly[(pi + 1) % roomPoly.length];
        var edx = pB.x - pA.x;
        var edy = pB.y - pA.y;
        var eLen = Math.hypot(edx, edy);
        if (eLen < 1) continue;
        var cross = Math.abs(ux * (edy / eLen) - uy * (edx / eLen));
        if (cross > 0.12) continue;
        var perpA = Math.abs((pA.x - w.start.x) * nx + (pA.y - w.start.y) * ny);
        var perpB = Math.abs((pB.x - w.start.x) * nx + (pB.y - w.start.y) * ny);
        if (Math.max(perpA, perpB) > perpTol) continue;

        var sA = (pA.x - w.start.x) * ux + (pA.y - w.start.y) * uy;
        var sB = (pB.x - w.start.x) * ux + (pB.y - w.start.y) * uy;
        var segLo = Math.max(0, Math.min(sA, sB));
        var segHi = Math.min(wLen, Math.max(sA, sB));
        if (segHi - segLo > 20) {
          spans.push([segLo, segHi]);
        }
      }

      if (spans.length === 0) continue;
      spans.sort(function (a, b) { return a[0] - b[0]; });
      var mergedSpans = [spans[0].slice()];
      for (var si = 1; si < spans.length; si++) {
        var last = mergedSpans[mergedSpans.length - 1];
        if (spans[si][0] <= last[1] + 20) {
          last[1] = Math.max(last[1], spans[si][1]);
        } else {
          mergedSpans.push(spans[si].slice());
        }
      }

      var origOps = opsByOrigWall[w.id] || [];
      for (var mi = 0; mi < mergedSpans.length; mi++) {
        var s0 = mergedSpans[mi][0];
        var s1 = mergedSpans[mi][1];
        if (s0 <= 5 && s1 >= wLen - 5) {
          isoWalls.push(w);
          for (var k = 0; k < origOps.length; k++) isoOpenings.push(origOps[k]);
        } else {
          var clippedId = (w.id || 'wall') + '__iso_' + (++clipIdx);
          var clippedWall = Object.assign({}, w, {
            id: clippedId,
            origWallId: w.id,
            start: { x: w.start.x + ux * s0, y: w.start.y + uy * s0 },
            end: { x: w.start.x + ux * s1, y: w.start.y + uy * s1 }
          });
          var clippedLen = s1 - s0;
          if (Array.isArray(w.dadoSegments)) {
            clippedWall.dadoSegments = w.dadoSegments.map(function (ds) {
              var ds0 = Math.max(0, (ds.startOffset || 0) - s0);
              var ds1 = Math.min(clippedLen, (ds.endOffset || 0) - s0);
              if (ds1 - ds0 <= 5) return null;
              return Object.assign({}, ds, { startOffset: ds0, endOffset: ds1 });
            }).filter(Boolean);
          }
          isoWalls.push(clippedWall);
          for (var k = 0; k < origOps.length; k++) {
            var oOp = origOps[k];
            var oHalf = (oOp.width || 900) / 2;
            if ((oOp.offset + oHalf) > s0 + 5 && (oOp.offset - oHalf) < s1 - 5) {
              isoOpenings.push(Object.assign({}, oOp, {
                wallId: clippedId,
                offset: oOp.offset - s0
              }));
            }
          }
        }
      }
    }

    isoStairs = isoStairs.filter(function (st) {
      if (!st || !st.pos) return false;
      return Core.Vec2.pointInPolygon(st.pos, roomPoly);
    });

    return { walls: isoWalls, openings: isoOpenings, stairs: isoStairs };
  };

  ArchitecturalRenderer.prototype.buildFloorGroup = function (floorData, floorElevation, floorId, targetIsoId, opts) {
    floorData = floorData || {};
    opts = opts || {};
    var floorGroup = new THREE.Group();
    floorGroup.name = 'OrbixFloor_' + (floorId || 'ground');
    floorGroup.position.y = floorElevation || 0;
    floorGroup.userData = { floorId: floorId, floorElevation: floorElevation };

    var walls = floorData.walls || [];
    var openings = floorData.openings || [];
    var rooms = floorData.rooms || [];
    var furniture = floorData.furniture || [];
    var stairs = (floorData && floorData.stairs) || [];
    var lights = (floorData && floorData.lights) || [];
    this._activeBuildRooms = rooms;

    // Room Isolation Mode: select a particular room and view strictly that room's 4 enclosing walls & contents
    var targetRoom = null;
    if (targetIsoId) {
      targetRoom = rooms.find(function (r) { return r.id === targetIsoId; });
    }

    if (targetRoom && targetRoom.polygon && targetRoom.polygon.length >= 3) {
      // 1. Isolate room floor
      rooms = [targetRoom];

      // 2. Isolate & clip strictly to the target room's enclosing perimeter walls (even when merged across rooms)
      var roomPoly = targetRoom.polygon;
      var isoArch = this._isolateRoomArchitecture(targetRoom, walls, openings, stairs);
      walls = isoArch.walls;
      openings = isoArch.openings;
      stairs = isoArch.stairs;
      lights = lights.filter(function (lt) {
        if (!lt || !lt.pos) return false;
        return Core.Vec2.pointInPolygon(lt.pos, roomPoly);
      });
      floorGroup.userData.isolatedWalls = walls;

      // 3. Isolate furniture inside target room
      furniture = furniture.filter(function (f) {
        if (f.roomId === targetRoom.id) return true;
        if (f.pos && Core.Vec2.pointInPolygon(f.pos, roomPoly)) return true;
        return false;
      });
    }

    // Map openings by wallId
    var openingsByWall = {};
    for (var o = 0; o < openings.length; o++) {
      var op = openings[o];
      if (!openingsByWall[op.wallId]) openingsByWall[op.wallId] = [];
      openingsByWall[op.wallId].push(op);
    }

    // 1. Build Extruded Walls with Real Cutouts
    for (var w = 0; w < walls.length; w++) {
      var wall = walls[w];
      var wallOps = openingsByWall[wall.id] || [];
      var wallMeshGroup = this.buildWallWithCutouts(wall, wallOps);
      if (wallMeshGroup) {
        wallMeshGroup.userData.wallIndex = w;
        wallMeshGroup.userData.wallNumber = w + 1; // 1, 2, 3, 4
        floorGroup.add(wallMeshGroup);
      }
    }

    // 2. Build Room Floors & Optional Ceilings (with inner divided room holes to prevent overlap/glitches)
    var showCeiling = (typeof window !== 'undefined' && window.ceilingEnabled !== undefined)
      ? !!window.ceilingEnabled
      : !!this.ceilingEnabled;
    var defaultCeilingH = 2800;

    if (rooms && rooms.length > 0) {
      for (var r = 0; r < rooms.length; r++) {
        var room = rooms[r];
        var floorMesh = this.buildRoomFloor(room, rooms);
        if (floorMesh) floorGroup.add(floorMesh);

        if (showCeiling) {
          var ceilingMesh = this.buildRoomCeiling(room, rooms, defaultCeilingH);
          if (ceilingMesh) floorGroup.add(ceilingMesh);
        }

        // Photorealistic Interior Architectural Room Lighting
        var roomLightGroup = this.buildRoomInteriorLighting(room, defaultCeilingH);
        if (roomLightGroup) floorGroup.add(roomLightGroup);
      }
    } else {
      var fallbackFloor = this.buildBoundingFloor(walls, furniture);
      if (fallbackFloor) floorGroup.add(fallbackFloor);
      if (showCeiling && fallbackFloor && fallbackFloor.userData && fallbackFloor.userData.boundingRoom) {
        var fallbackCeil = this.buildRoomCeiling(fallbackFloor.userData.boundingRoom, null, defaultCeilingH);
        if (fallbackCeil) floorGroup.add(fallbackCeil);
      }
    }

    // 2b. Build Architectural Staircases in 3D
    for (var sIdx = 0; sIdx < stairs.length; sIdx++) {
      var stairObj = stairs[sIdx];
      var stairMeshGroup = this.buildStaircaseMesh(stairObj);
      if (stairMeshGroup) {
        floorGroup.add(stairMeshGroup);
      }
    }

    // 2c. Build User-Placed Architectural Lighting Fixtures in 3D
    if (typeof this.buildLightFixtureMesh === 'function') {
      for (var lIdx = 0; lIdx < lights.length; lIdx++) {
        var lightObj = lights[lIdx];
        var lightMeshGroup = this.buildLightFixtureMesh(lightObj);
        if (lightMeshGroup) {
          floorGroup.add(lightMeshGroup);
        }
      }
    }

    // 3. Build Placed Furniture Units in 3D & associate with closest wall
    if (!opts.skipFurniture) {
      for (var f = 0; f < furniture.length; f++) {
        var furn = furniture[f];
        var furnMesh = this.buildFurnitureMesh(furn);
        if (furnMesh) {
          this._associateFurnitureWall(furnMesh, furn, walls);
          floorGroup.add(furnMesh);
        }
      }
    }

    return floorGroup;
  };

  ArchitecturalRenderer.prototype._associateFurnitureWall = function (furnMesh, furn, walls) {
    if (!furnMesh || !furn) return;
    walls = walls || [];
    var bestWall = null, bestScore = 999999;
    if (furn.pos && walls.length > 0) {
      var fDims = furn.dimensions || {};
      var fW = parseFloat(fDims.W) || 600;
      var fD = parseFloat(fDims.D) || 600;
      var fRy = -(furn.rotY || 0);
      var fSin = Math.sin(fRy), fCos = Math.cos(fRy);
      var fBackX = furn.pos.x - (fD * 0.5) * fSin;
      var fBackY = furn.pos.y - (fD * 0.5) * fCos;
      var fUx = fCos, fUy = -fSin;

      for (var wi = 0; wi < walls.length; wi++) {
        var wObj = walls[wi];
        if (!wObj || !wObj.start || !wObj.end) continue;
        var p1 = wObj.start, p2 = wObj.end;
        var dx = p2.x - p1.x, dy = p2.y - p1.y;
        var lenSq = dx * dx + dy * dy;
        if (lenSq < 1) continue;
        var len = Math.sqrt(lenSq);
        var wx = dx / len, wy = dy / len;
        var halfW = (parseFloat(wObj.thickness) || 150) * 0.5;

        var tBack = Math.max(0, Math.min(1, ((fBackX - p1.x) * dx + (fBackY - p1.y) * dy) / lenSq));
        var backDist = Math.hypot(fBackX - (p1.x + tBack * dx), fBackY - (p1.y + tBack * dy));
        var tCtrRaw = ((furn.pos.x - p1.x) * dx + (furn.pos.y - p1.y) * dy) / lenSq;
        var overDist = tCtrRaw < 0 ? (-tCtrRaw * len) : (tCtrRaw > 1 ? ((tCtrRaw - 1) * len) : 0);
        if (overDist > Math.max(260, fW * 0.45)) continue;

        var align = Math.abs(fUx * wx + fUy * wy);
        var backGap = Math.max(0, backDist - halfW);
        var isExp = !!(furn.wallId && furn.wallId === wObj.id);
        if ((align >= 0.65 && backGap <= 420) || (isExp && backGap <= 650)) {
          var score = backGap + (1 - align) * 450 - (isExp ? 35 : 0);
          if (score < bestScore) {
            bestScore = score;
            bestWall = { id: wObj.id, index: wi, number: wi + 1, dist: backGap };
          }
        }
      }
    }
    if (!bestWall && furn.wallId) {
      var matchedWall = walls.find(function (wItem) { return wItem.id === furn.wallId; });
      if (matchedWall) {
        var matchedIdx = walls.indexOf(matchedWall);
        bestWall = { id: matchedWall.id, index: matchedIdx, number: matchedIdx + 1 };
      }
    }
    if (bestWall) {
      furnMesh.userData.wallId = bestWall.id;
      furnMesh.userData.wallIndex = bestWall.index;
      furnMesh.userData.wallNumber = bestWall.number;
    } else {
      delete furnMesh.userData.wallId;
      delete furnMesh.userData.wallIndex;
      delete furnMesh.userData.wallNumber;
    }
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     Build Architectural Room Divider Threshold (Floor Transition Strip)
     ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer.prototype.buildDividerThreshold = function (wall) {
    if (!wall || !wall.start || !wall.end || typeof THREE === 'undefined') return null;
    var wLen = Core.wallLength(wall);
    if (!wLen || wLen < 50 || wLen > 15000) return null; // Clamped to valid architectural span
    var angle = Core.wallAngle(wall);
    var start = wall.start;

    var group = new THREE.Group();
    group.name = 'DividerThreshold_' + wall.id;

    // Brass / Architectural Champagne Metal transition strip
    var stripW = 30; // 30mm width
    var stripH = 4;  // 4mm height flush above floor
    var geo = new THREE.BoxGeometry(wLen, stripH, stripW);
    var mat = new THREE.MeshStandardMaterial({
      color: 0xD4AF37, // Polished architectural warm brass
      metalness: 0.85,
      roughness: 0.3
    });
    var stripMesh = new THREE.Mesh(geo, mat);
    stripMesh.position.set(wLen / 2, stripH / 2 + 1, 0);
    stripMesh.receiveShadow = true;
    group.add(stripMesh);

    group.position.set(start.x, 0, start.y);
    group.rotation.y = -angle;
    group.userData = {
      isDivider: true,
      wallId: wall.id
    };
    return group;
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     Build 3D Wall with Real Openings (Subdivided Blocks)
     ───────────────────────────────────────────────────────────────────────────── */


  ArchitecturalRenderer._wallMatCache = ArchitecturalRenderer._wallMatCache || {};
  ArchitecturalRenderer.prototype.createWallFinishMaterial = function (wall) {
    if (typeof THREE === 'undefined') return this.materials.wall;
    if (!wall) return this.materials.wall;
    var wallpaper = wall.wallpaper || 'none';
    var finishType = wall.wallFinishType || 'paint';
    var paintHex = wall.paintColor || '#B89F82';
    var wLen = Core.wallLength(wall) || 3000;
    var wH = wall.height || 2800;

    if (!wallpaper || wallpaper === 'none') {
      var wallKey = finishType + '|' + String(paintHex).toLowerCase();
      if (ArchitecturalRenderer._wallMatCache[wallKey]) {
        return ArchitecturalRenderer._wallMatCache[wallKey];
      }
    }

    function hexToInt(hex) {
      if (!hex) return 0xB89F82;
      var h = String(hex).replace('#', '');
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      var val = parseInt(h, 16);
      return isNaN(val) ? 0xB89F82 : val;
    }

    if (wallpaper && wallpaper !== 'none') {
      var c = document.createElement ? document.createElement('canvas') : null;
      if (c) {
        c.width = 512; c.height = 512;
        var ctx2 = c.getContext('2d');
        if (ctx2) {
          if (wallpaper === 'floral_blush') {
            ctx2.fillStyle = '#fdf2f8'; ctx2.fillRect(0, 0, 512, 512);
            for (var r = 0; r < 4; r++) {
              for (var col = 0; col < 4; col++) {
                var cx = col * 128 + 64, cy = r * 128 + 64;
                ctx2.fillStyle = '#f472b6'; ctx2.beginPath(); ctx2.arc(cx, cy, 22, 0, Math.PI * 2); ctx2.fill();
                ctx2.fillStyle = '#fb7185'; ctx2.beginPath(); ctx2.arc(cx + 26, cy - 14, 14, 0, Math.PI * 2); ctx2.fill();
                ctx2.fillStyle = '#fef08a'; ctx2.beginPath(); ctx2.arc(cx, cy, 8, 0, Math.PI * 2); ctx2.fill();
              }
            }
          } else if (wallpaper === 'geometric_teal') {
            ctx2.fillStyle = '#f0fdfa'; ctx2.fillRect(0, 0, 512, 512);
            ctx2.strokeStyle = '#0f766e'; ctx2.lineWidth = 3.5;
            for (var i2 = 0; i2 <= 4; i2++) {
              for (var j2 = 0; j2 <= 4; j2++) {
                var gx = i2 * 128, gy = j2 * 128;
                ctx2.strokeRect(gx + 16, gy + 16, 96, 96);
                ctx2.strokeRect(gx + 36, gy + 36, 56, 56);
              }
            }
          } else if (wallpaper === 'stripe_gold') {
            ctx2.fillStyle = '#fefce8'; ctx2.fillRect(0, 0, 512, 512);
            ctx2.fillStyle = '#ca8a04';
            for (var s = 0; s < 8; s++) { ctx2.fillRect(s * 64 + 18, 0, 28, 512); }
          } else if (wallpaper === 'herringbone_grey') {
            ctx2.fillStyle = '#f8fafc'; ctx2.fillRect(0, 0, 512, 512);
            ctx2.strokeStyle = '#64748b'; ctx2.lineWidth = 3;
            for (var h = 0; h < 6; h++) {
              var hx = h * 90;
              ctx2.beginPath(); ctx2.moveTo(hx, 0); ctx2.lineTo(hx + 45, 128); ctx2.lineTo(hx + 90, 0); ctx2.stroke();
              ctx2.beginPath(); ctx2.moveTo(hx, 128); ctx2.lineTo(hx + 45, 256); ctx2.lineTo(hx + 90, 128); ctx2.stroke();
              ctx2.beginPath(); ctx2.moveTo(hx, 256); ctx2.lineTo(hx + 45, 384); ctx2.lineTo(hx + 90, 256); ctx2.stroke();
              ctx2.beginPath(); ctx2.moveTo(hx, 384); ctx2.lineTo(hx + 45, 512); ctx2.lineTo(hx + 90, 384); ctx2.stroke();
            }
          } else if (wallpaper === 'damask_cream') {
            ctx2.fillStyle = '#fffbeb'; ctx2.fillRect(0, 0, 512, 512);
            ctx2.fillStyle = '#d97706'; ctx2.font = 'bold 72px serif';
            ctx2.textAlign = 'center'; ctx2.textBaseline = 'middle';
            for (var dr = 0; dr < 3; dr++) {
              for (var dc = 0; dc < 3; dc++) {
                ctx2.fillText('✦', dc * 170 + 85, dr * 170 + 85);
              }
            }
          } else if (wallpaper === 'tropical_leaf') {
            ctx2.fillStyle = '#f0fdf4'; ctx2.fillRect(0, 0, 512, 512);
            ctx2.fillStyle = '#059669'; ctx2.font = '110px serif';
            ctx2.textAlign = 'center'; ctx2.textBaseline = 'middle';
            ctx2.fillText('🌿', 128, 128); ctx2.fillText('🍃', 384, 128);
            ctx2.fillText('🍃', 128, 384); ctx2.fillText('🌿', 384, 384);
          }
          var tex = new THREE.CanvasTexture(c);
          tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
          tex.repeat.set(Math.max(1, wLen / 1000), Math.max(1, wH / 1000));
          return new THREE.MeshStandardMaterial({
            map: tex,
            roughness: 0.85,
            metalness: 0.0
          });
        }
      }
    }

    var roughness = 0.85;
    var bump = ArchitecturalRenderer.createWallBumpTexture ? ArchitecturalRenderer.createWallBumpTexture() : null;
    var wallSurf = ArchitecturalRenderer.createWallSurfaceMaps ? ArchitecturalRenderer.createWallSurfaceMaps(finishType) : null;
    if (finishType === 'concrete') roughness = 0.94;
    else if (finishType === 'brick') roughness = 0.94;
    else if (finishType === 'marble') roughness = 0.18;
    else if (finishType === 'texture') roughness = 0.90;

    var WallMatClass = (finishType === 'marble' && typeof THREE.MeshPhysicalMaterial === 'function')
      ? THREE.MeshPhysicalMaterial
      : THREE.MeshStandardMaterial;
    var matParams = {
      color: hexToInt(paintHex),
      roughness: roughness,
      metalness: finishType === 'marble' ? 0.04 : 0.0,
      envMapIntensity: finishType === 'marble' ? 1.05 : 0.65,
      side: THREE.DoubleSide
    };
    if (WallMatClass === THREE.MeshPhysicalMaterial) {
      matParams.clearcoat = 0.52;
      matParams.clearcoatRoughness = 0.14;
      matParams.reflectivity = 0.8;
    }
    if (wallSurf) {
      matParams.map = wallSurf.map;
      matParams.roughnessMap = wallSurf.roughnessMap;
      matParams.bumpMap = wallSurf.bumpMap;
      matParams.bumpScale = (finishType === 'texture' || finishType === 'brick' || finishType === 'concrete') ? 0.095 : (finishType === 'marble' ? 0.015 : 0.045);
    } else if (bump) {
      matParams.bumpMap = bump;
      matParams.bumpScale = finishType === 'texture' ? 0.09 : 0.042;
    }
    var wallMaterial = new WallMatClass(matParams);
    wallMaterial.userData = wallMaterial.userData || {};
    wallMaterial.userData.isSharedCachedMaterial = true;
    ArchitecturalRenderer._wallMatCache[finishType + '|' + String(paintHex).toLowerCase()] = wallMaterial;
    return wallMaterial;
  };

  ArchitecturalRenderer.prototype.buildWallWithCutouts = function (wall, ops) {
    if (!wall || !wall.start || !wall.end) return null;
    if (wall.isDivider) {
      // Guard: Only render 3D threshold strip if divider is a valid room boundary or connected at both ends
      var planObj = this.currentPlan || (this.currentProject && this.currentProject.plan);
      var pRooms = (planObj && planObj.rooms) || [];
      var isUsedInRoom = false;
      for (var ri = 0; ri < pRooms.length; ri++) {
        if (pRooms[ri].wallIds && pRooms[ri].wallIds.indexOf(wall.id) !== -1) {
          isUsedInRoom = true;
          break;
        }
      }
      var allW = (planObj && planObj.walls) || [];
      var startConn = false, endConn = false;
      for (var wi = 0; wi < allW.length; wi++) {
        var ow = allW[wi];
        if (!ow || !ow.start || !ow.end || ow.id === wall.id) continue;
        if (!startConn && Core.projectPointOnSegment(wall.start, ow.start, ow.end).dist <= 250) startConn = true;
        if (!endConn && Core.projectPointOnSegment(wall.end, ow.start, ow.end).dist <= 250) endConn = true;
      }
      if (!isUsedInRoom && (!startConn || !endConn)) {
        return null; // Suppress dangling / orphan divider in 3D!
      }
      return this.buildDividerThreshold(wall);
    }

    var group = new THREE.Group();
    group.name = 'Wall_' + wall.id;
    var wallMat = this.createWallFinishMaterial ? this.createWallFinishMaterial(wall) : this.materials.wall;

    var wLen = Core.wallLength(wall);
    if (!wLen || wLen < 50) return null;
    var wHeight = wall.height || 2800;
    var wThick = wall.thickness || 150;
    var angle = Core.wallAngle(wall);

    var start = wall.start;

    // Filter and sanitize valid openings
    var validOps = [];
    if (ops && ops.length > 0) {
      for (var o = 0; o < ops.length; o++) {
        var op = ops[o];
        if (!op) continue;
        var opW = op.width || (op.type === 'door' ? 900 : 1200);
        if (opW >= wLen - 20) opW = Math.max(200, wLen - 40);
        var halfW = opW / 2;
        var minOff = halfW + 10;
        var maxOff = Math.max(minOff, wLen - halfW - 10);
        var rawOff = (typeof op.offset === 'number' && !isNaN(op.offset)) ? op.offset : (wLen / 2);
        var safeOff = Math.max(minOff, Math.min(maxOff, rawOff));
        validOps.push({
          raw: op,
          width: opW,
          offset: safeOff,
          height: op.height || (op.type === 'door' ? 2100 : 1200),
          sillHeight: op.sillHeight || (op.type === 'door' ? 0 : 900),
          type: op.type || 'door',
          swing: op.swing || 'in-left'
        });
      }
    }

    var self = this;
    function addSkirting(startX, len) {
      if (!self.materials.skirting || len < 40) return;
      var skH = 75, skT = 12;
      var skGeo = new THREE.BoxGeometry(len, skH, skT);
      var skF = new THREE.Mesh(skGeo, self.materials.skirting);
      skF.position.set(startX + len / 2, skH / 2, wThick / 2 + skT / 2);
      skF.receiveShadow = true;
      skF.userData = { isSkirting: true };
      group.add(skF);
      var skB = new THREE.Mesh(skGeo, self.materials.skirting);
      skB.position.set(startX + len / 2, skH / 2, -wThick / 2 - skT / 2);
      skB.receiveShadow = true;
      skB.userData = { isSkirting: true };
      group.add(skB);
    }

    var hasWallDado = !!(wall && (wall.dadoTile || (wall.dadoSegments && wall.dadoSegments.length > 0)));

    function addDadoTile(startX, len, maxH) {
      var isEnabled = (typeof window !== 'undefined' && window.dadoTileEnabled !== undefined) ? window.dadoTileEnabled : self.dadoTileEnabled;
      var style = (wall && wall.dadoTileStyle) || (typeof window !== 'undefined' && window.dadoTileStyle) || 'rhombus_sage';
      var tileMat = self.createDadoTileMaterial(style) || self.materials.dadoTile;
      if (!isEnabled || !hasWallDado || !tileMat || len < 40) return;

      var segs = (wall && wall.dadoSegments && wall.dadoSegments.length > 0)
        ? wall.dadoSegments
        : [{ startOffset: 0, endOffset: wLen }];

      for (var si = 0; si < segs.length; si++) {
        var seg = segs[si];
        var sStart = Math.max(startX, seg.startOffset || 0);
        var sEnd = Math.min(startX + len, seg.endOffset !== undefined ? seg.endOffset : wLen);
        var subLen = sEnd - sStart;
        if (subLen < 40) continue;

        var dadoBottom = 850;
        var dadoTop = Math.min(maxH !== undefined ? maxH : 1500, wHeight - 50);
        if (dadoTop <= dadoBottom + 50) return;
        var dadoH = dadoTop - dadoBottom;
        var dadoT = 20; // Exact 20mm authentic ceramic & mortar bed tile depth (no paper-thin look)
        var DADO_TILE_MM = 609.6; // Exact 2ft x 2ft (609.6mm x 609.6mm) ceramic tile scale
        var dadoGeo = new THREE.BoxGeometry(subLen, dadoH, dadoT);
        if (dadoGeo.attributes && dadoGeo.attributes.uv && dadoGeo.attributes.position) {
          var dPos = dadoGeo.attributes.position;
          var dUv = dadoGeo.attributes.uv;
          var dNorm = dadoGeo.attributes.normal;
          for (var ui = 0; ui < dPos.count; ui++) {
            var lx = dPos.getX(ui);
            var ly = dPos.getY(ui);
            var lz = dPos.getZ(ui);
            var nx = dNorm ? Math.abs(dNorm.getX(ui)) : 0;
            var ny = dNorm ? Math.abs(dNorm.getY(ui)) : 0;
            if (nx > 0.5) {
              dUv.setXY(ui, (lz + dadoT / 2) / DADO_TILE_MM, (ly + dadoH / 2) / DADO_TILE_MM);
            } else if (ny > 0.5) {
              dUv.setXY(ui, (sStart + subLen / 2 + lx) / DADO_TILE_MM, (lz + dadoT / 2) / DADO_TILE_MM);
            } else {
              dUv.setXY(ui, (sStart + subLen / 2 + lx) / DADO_TILE_MM, (ly + dadoH / 2) / DADO_TILE_MM);
            }
          }
          dUv.needsUpdate = true;
        }
        // Determine whether dado tile should show on Front (+Z) or Back (-Z) face (strictly ONE side!)
        var dadoSide = wall.dadoSide || 'auto'; // 'front', 'back', or 'auto'
        if (dadoSide === 'auto') {
          var planObj = self.currentPlan || (self.currentProject && self.currentProject.plan);
          var furnList = (planObj && planObj.furniture) || [];
          var pRooms = (planObj && planObj.rooms) || [];
          var sideScorePlus = 0, sideScoreMinus = 0;

          var midSegX = sStart + subLen / 2;
          // In local coordinates, +Z is at +wThick/2, -Z is at -wThick/2
          // Local to global transform:
          // X_world = start.x + cos(angle) * midSegX - sin(angle) * localZ
          // Y_world = start.y + sin(angle) * midSegX + cos(angle) * localZ
          var testPtGlobalPlus = {
            x: start.x + Math.cos(angle) * midSegX - Math.sin(angle) * (wThick / 2 + 300),
            y: start.y + Math.sin(angle) * midSegX + Math.cos(angle) * (wThick / 2 + 300)
          };
          var testPtGlobalMinus = {
            x: start.x + Math.cos(angle) * midSegX + Math.sin(angle) * (wThick / 2 + 300),
            y: start.y + Math.sin(angle) * midSegX - Math.cos(angle) * (wThick / 2 + 300)
          };

          for (var fi = 0; fi < furnList.length; fi++) {
            var fn = furnList[fi];
            if (!fn || !fn.pos) continue;
            var dPlus = Math.hypot(fn.pos.x - testPtGlobalPlus.x, fn.pos.y - testPtGlobalPlus.y);
            var dMinus = Math.hypot(fn.pos.x - testPtGlobalMinus.x, fn.pos.y - testPtGlobalMinus.y);
            if (dPlus < 500) sideScorePlus += (550 - dPlus);
            if (dMinus < 500) sideScoreMinus += (550 - dMinus);
          }

          if (sideScorePlus === 0 && sideScoreMinus === 0 && pRooms.length > 0) {
            for (var rmi = 0; rmi < pRooms.length; rmi++) {
              var rPoly = pRooms[rmi].polygon;
              if (rPoly && Core.Vec2.pointInPolygon(testPtGlobalPlus, rPoly)) sideScorePlus += 100;
              if (rPoly && Core.Vec2.pointInPolygon(testPtGlobalMinus, rPoly)) sideScoreMinus += 100;
            }
          }

          dadoSide = (sideScoreMinus > sideScorePlus) ? 'back' : 'front';
        }

        if (dadoSide === 'front' || dadoSide === 'both') {
          var tileF = new THREE.Mesh(dadoGeo, tileMat);
          tileF.position.set(sStart + subLen / 2, dadoBottom + dadoH / 2, wThick / 2 + dadoT / 2);
          tileF.castShadow = true;
          tileF.receiveShadow = true;
          tileF.userData = { isDadoTile: true, thickness: dadoT, wallId: wall.id, side: 'front' };
          group.add(tileF);
        }
        if (dadoSide === 'back' || dadoSide === 'both') {
          var tileB = new THREE.Mesh(dadoGeo, tileMat);
          tileB.position.set(sStart + subLen / 2, dadoBottom + dadoH / 2, -wThick / 2 - dadoT / 2);
          tileB.castShadow = true;
          tileB.receiveShadow = true;
          tileB.userData = { isDadoTile: true, thickness: dadoT, wallId: wall.id, side: 'back' };
          group.add(tileB);
        }
      }
    }

    // Compute clean L-corner outer extensions so perpendicular/angled wall joints meet flush with zero notch
    var extStart = 0;
    var extEnd = 0;
    var planForJoints = this.currentPlan || (this.currentProject && this.currentProject.plan);
    var jointWalls = (planForJoints && Array.isArray(planForJoints.walls)) ? planForJoints.walls : [];
    var endPts = [
      { pt: wall.start, isStart: true },
      { pt: wall.end, isStart: false }
    ];
    for (var epi = 0; epi < endPts.length; epi++) {
      var ep = endPts[epi];
      for (var jwi = 0; jwi < jointWalls.length; jwi++) {
        var jw = jointWalls[jwi];
        if (!jw || jw.id === wall.id || jw.isDivider || !jw.start || !jw.end) continue;
        var dS = Math.hypot(ep.pt.x - jw.start.x, ep.pt.y - jw.start.y);
        var dE = Math.hypot(ep.pt.x - jw.end.x, ep.pt.y - jw.end.y);
        if (Math.min(dS, dE) > 60) continue;
        var jAng = Core.wallAngle(jw);
        var sinDiff = Math.abs(Math.sin(angle - jAng));
        if (sinDiff <= 0.25) continue; // Collinear continuation — no corner cap needed
        var jThick = jw.thickness || 150;
        var winsTie = (wThick > jThick) || (wThick === jThick && String(wall.id) < String(jw.id));
        if (winsTie) {
          var extVal = Math.round((jThick / 2) * 10) / 10;
          if (ep.isStart && extVal > extStart) extStart = extVal;
          if (!ep.isStart && extVal > extEnd) extEnd = extVal;
        }
      }
    }

    if (validOps.length === 0) {
      // Solid Wall: Single extruded box including flush corner extensions
      var totalLen = wLen + extStart + extEnd;
      var geo = new THREE.BoxGeometry(totalLen, wHeight, wThick);
      var mesh = new THREE.Mesh(geo, wallMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.set(wLen / 2 + (extEnd - extStart) / 2, wHeight / 2, 0);
      group.add(mesh);
      addSkirting(0, wLen);
      addDadoTile(0, wLen);
    } else {
      if (extStart > 0) {
        var capS = new THREE.Mesh(new THREE.BoxGeometry(extStart, wHeight, wThick), wallMat);
        capS.position.set(-extStart / 2, wHeight / 2, 0);
        capS.castShadow = true;
        capS.receiveShadow = true;
        group.add(capS);
      }
      if (extEnd > 0) {
        var capE = new THREE.Mesh(new THREE.BoxGeometry(extEnd, wHeight, wThick), wallMat);
        capE.position.set(wLen + extEnd / 2, wHeight / 2, 0);
        capE.castShadow = true;
        capE.receiveShadow = true;
        group.add(capE);
      }
      validOps.sort(function (a, b) { return a.offset - b.offset; });

      var currX = 0;
      for (var i = 0; i < validOps.length; i++) {
        var vOp = validOps[i];
        var halfOpW = vOp.width / 2;
        var opStart = Math.max(currX, vOp.offset - halfOpW);
        var opEnd = Math.min(wLen, opStart + vOp.width);
        var opWidth = Math.max(100, opEnd - opStart);
        var opHeight = Math.min(wHeight - 50, vOp.height);
        var sillH = Math.max(0, vOp.sillHeight);
        if (sillH + opHeight > wHeight) opHeight = wHeight - sillH - 20;

        // 1. Solid segment to the left of opening
        if (opStart > currX + 1) {
          var segW = opStart - currX;
          var segGeo = new THREE.BoxGeometry(segW, wHeight, wThick);
          var segMesh = new THREE.Mesh(segGeo, wallMat);
          segMesh.position.set(currX + segW / 2, wHeight / 2, 0);
          segMesh.castShadow = true;
          segMesh.receiveShadow = true;
          group.add(segMesh);
          addSkirting(currX, segW);
          addDadoTile(currX, segW);
        }

        // 2. Below window sill segment (if window with sillHeight > 0)
        if (sillH > 0) {
          var sillGeo = new THREE.BoxGeometry(opWidth, sillH, wThick);
          var sillMesh = new THREE.Mesh(sillGeo, wallMat);
          sillMesh.position.set(opStart + opWidth / 2, sillH / 2, 0);
          sillMesh.castShadow = true;
          sillMesh.receiveShadow = true;
          group.add(sillMesh);
          addSkirting(opStart, opWidth);
          if (sillH > 850) {
            addDadoTile(opStart, opWidth, sillH);
          }
        }

        // 3. Above opening lintel segment
        var opTop = sillH + opHeight;
        if (wHeight > opTop + 1) {
          var lintelH = wHeight - opTop;
          var lintelGeo = new THREE.BoxGeometry(opWidth, lintelH, wThick);
          var lintelMesh = new THREE.Mesh(lintelGeo, wallMat);
          lintelMesh.position.set(opStart + opWidth / 2, opTop + lintelH / 2, 0);
          lintelMesh.castShadow = true;
          lintelMesh.receiveShadow = true;
          group.add(lintelMesh);
        }

        // 4. Construct Door / Window Frame and Leaf in the cutout
        if (vOp.type === 'door') {
          var swingInfo = (Core && typeof Core.resolveDoorSwingNormalSign === 'function')
            ? Core.resolveDoorSwingNormalSign(wall, vOp.raw, this._activeBuildRooms || [])
            : { swingSign: 1, isRightHinge: (String((vOp.raw && vOp.raw.swing) || 'in-left').indexOf('right') !== -1) };
          var doorGroup = this.buildDoor3D(vOp.raw, opWidth, opHeight, wThick, swingInfo);
          doorGroup.position.set(opStart, 0, 0);
          group.add(doorGroup);
        } else {
          var winGroup = this.buildWindow3D(vOp.raw, opWidth, opHeight, sillH, wThick);
          winGroup.position.set(opStart, sillH, 0);
          group.add(winGroup);
        }

        currX = opEnd;
      }

      // Final segment to the right of last opening
      if (wLen > currX + 1) {
        var lastW = wLen - currX;
        var lastGeo = new THREE.BoxGeometry(lastW, wHeight, wThick);
        var lastMesh = new THREE.Mesh(lastGeo, wallMat);
        lastMesh.position.set(currX + lastW / 2, wHeight / 2, 0);
        lastMesh.castShadow = true;
        lastMesh.receiveShadow = true;
        group.add(lastMesh);
        addSkirting(currX, lastW);
        addDadoTile(currX, lastW);
      }
    }

    group.position.set(start.x, 0, start.y);
    group.rotation.y = -angle;
    group.userData = {
      isWall: true,
      wallId: wall.id,
      wall: wall,
      start: { x: start.x, y: start.y },
      end: { x: wall.end.x, y: wall.end.y },
      isDivider: !!wall.isDivider,
      mid: { x: (start.x + wall.end.x) / 2, y: (start.y + wall.end.y) / 2 }
    };
    var wallBorderMat = this._wallBorderMat;
    if (!wallBorderMat) {
      wallBorderMat = new THREE.LineBasicMaterial({
        color: 0x000000
      });
      wallBorderMat.userData = { isSharedCachedMaterial: true };
      this._wallBorderMat = wallBorderMat;
    }
    var wallBorderTargets = [];
    group.traverse(function (child) {
      if (child.isMesh) {
        child.userData = child.userData || {};
        child.userData.isWall = true;
        child.userData.wallId = wall.id;
        if (child.geometry && !child.userData.isSkirting && !child.userData.isDado && !child.userData.isWallBorder && !child.userData.isTopViewDoorPlan) {
          if (child.material && child.material.transparent && child.material.opacity < 0.35) return;
          wallBorderTargets.push(child);
        }
      }
    });
    for (var bi = 0; bi < wallBorderTargets.length; bi++) {
      var wTarget = wallBorderTargets[bi];
      var borderGeo = new THREE.EdgesGeometry(wTarget.geometry, 20);
      var borderLines = new THREE.LineSegments(borderGeo, wallBorderMat);
      borderLines.renderOrder = 2;
      borderLines.userData = { isWallBorder: true, wallId: wall.id };
      borderLines.raycast = function () {};
      wTarget.add(borderLines);
    }
    return group;
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     Build 3D Door (Frame, Leaves: Single Closed, Double, Sliding, Frame-Only)
     Also attaches a Top-View-only 2D-style open door leaf + 90° swing arc overlay.
     ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer.prototype.buildDoor3D = function (op, width, height, wallThick, swingInfo) {
    var dg = new THREE.Group();
    var frameT = 60, frameD = wallThick + 10;
    var dType = (op && op.doorType) || 'single_closed';
    var swing = (op && op.swing) || 'in-left';
    var isRight = swingInfo ? !!swingInfo.isRightHinge : (swing.indexOf('right') !== -1);
    var swingSign = (swingInfo && (swingInfo.swingSign === -1 || swingInfo.swingSign === 1))
      ? swingInfo.swingSign
      : (swing.indexOf('out') === 0 ? -1 : 1);

    // Left & Right Jambs
    var jambGeo = new THREE.BoxGeometry(frameT, height, frameD);
    var leftJamb = new THREE.Mesh(jambGeo, this.materials.doorFrame);
    leftJamb.position.set(frameT / 2, height / 2, 0);
    leftJamb.castShadow = true;
    leftJamb.receiveShadow = true;
    dg.add(leftJamb);

    var rightJamb = new THREE.Mesh(jambGeo, this.materials.doorFrame);
    rightJamb.position.set(width - frameT / 2, height / 2, 0);
    rightJamb.castShadow = true;
    rightJamb.receiveShadow = true;
    dg.add(rightJamb);

    // Head Frame
    var headGeo = new THREE.BoxGeometry(width, frameT, frameD);
    var head = new THREE.Mesh(headGeo, this.materials.doorFrame);
    head.position.set(width / 2, height - frameT / 2, 0);
    head.castShadow = true;
    head.receiveShadow = true;
    dg.add(head);

    var arcMat = new THREE.MeshBasicMaterial({
      color: 0x1E293B,
      side: THREE.DoubleSide
    });
    var addSwingArc = function (parentGrp, hingeX, arcRadius, zSign, hingeOnRight) {
      if (typeof THREE.RingGeometry !== 'function' || arcRadius <= 30) return;
      var startAng = 0;
      if (!hingeOnRight) {
        startAng = (zSign > 0) ? (1.5 * Math.PI) : 0;
      } else {
        startAng = (zSign > 0) ? Math.PI : (0.5 * Math.PI);
      }
      var dashCount = 7;
      var totalSweep = Math.PI * 0.5;
      var segStep = totalSweep / dashCount;
      var dashSweep = segStep * 0.62;
      var rIn = Math.max(10, arcRadius - 14);
      var rOut = arcRadius + 6;
      for (var di = 0; di < dashCount; di++) {
        var rGeo = new THREE.RingGeometry(rIn, rOut, 4, 1, startAng + di * segStep, dashSweep);
        var rMesh = new THREE.Mesh(rGeo, arcMat);
        rMesh.rotation.x = -Math.PI / 2;
        rMesh.position.set(hingeX, 8, 0);
        rMesh.userData = { isDoorTopView: true };
        parentGrp.add(rMesh);
      }
    };

    var topViewGrp = new THREE.Group();
    topViewGrp.userData = { isDoorTopView: true };
    topViewGrp.visible = false;
    dg.add(topViewGrp);

    // Subtype 1: ONLY DOOR FRAME (cased opening without door leaves)
    if (dType === 'frame_only') {
      var thrCount = 6;
      var usableW = Math.max(60, width - frameT * 2);
      var stepX = usableW / thrCount;
      for (var ti = 0; ti < thrCount; ti++) {
        var tGeo = new THREE.BoxGeometry(stepX * 0.55, 4, 16);
        var tMesh = new THREE.Mesh(tGeo, arcMat);
        tMesh.position.set(frameT + ti * stepX + stepX * 0.35, 8, 0);
        tMesh.userData = { isDoorTopView: true };
        topViewGrp.add(tMesh);
      }
      return dg;
    }

    var leafW = width - frameT * 2;
    var leafH = height - frameT;
    var leafThick = 40;
    var handleGeo = new THREE.CylinderGeometry(7, 7, 130, 12);
    var handleMat = this.materials.doorHandle || this.materials.doorWood;

    // Subtype 2: DOUBLE DOOR (two meeting leaves closed flush in 3D, open 90° + twin arcs in Top View)
    if (dType === 'double') {
      var halfW = (leafW - 4) / 2;
      var dLeafGeo = new THREE.BoxGeometry(halfW, leafH, leafThick);

      var leftLeaf = new THREE.Mesh(dLeafGeo, this.materials.doorWood);
      leftLeaf.position.set(frameT + halfW / 2, leafH / 2, 0);
      leftLeaf.castShadow = true; leftLeaf.receiveShadow = true;
      leftLeaf.userData = { isDoorClosedView: true };
      dg.add(leftLeaf);

      var rightLeaf = new THREE.Mesh(dLeafGeo, this.materials.doorWood);
      rightLeaf.position.set(width - frameT - halfW / 2, leafH / 2, 0);
      rightLeaf.castShadow = true; rightLeaf.receiveShadow = true;
      rightLeaf.userData = { isDoorClosedView: true };
      dg.add(rightLeaf);

      // Left & right meeting brass handles
      [-1, 1].forEach(function (side) {
        var hX = width / 2 + side * 35;
        var hFront = new THREE.Mesh(handleGeo, handleMat);
        hFront.position.set(hX, leafH * 0.48, leafThick / 2 + 12);
        hFront.rotation.x = Math.PI / 2;
        hFront.userData = { isDoorClosedView: true };
        dg.add(hFront);

        var hBack = new THREE.Mesh(handleGeo, handleMat);
        hBack.position.set(hX, leafH * 0.48, -leafThick / 2 - 12);
        hBack.rotation.x = Math.PI / 2;
        hBack.userData = { isDoorClosedView: true };
        dg.add(hBack);
      });

      // Top View overlay: open twin leaves + twin 90° swing arcs
      var openHalfGeo = new THREE.BoxGeometry(leafThick, leafH, halfW);
      var openLeft = new THREE.Mesh(openHalfGeo, this.materials.doorWood);
      openLeft.position.set(frameT + leafThick / 2, leafH / 2, swingSign * (halfW / 2));
      openLeft.userData = { isDoorTopView: true };
      topViewGrp.add(openLeft);

      var openRight = new THREE.Mesh(openHalfGeo, this.materials.doorWood);
      openRight.position.set(width - frameT - leafThick / 2, leafH / 2, swingSign * (halfW / 2));
      openRight.userData = { isDoorTopView: true };
      topViewGrp.add(openRight);

      addSwingArc(topViewGrp, frameT, halfW, swingSign, false);
      addSwingArc(topViewGrp, width - frameT, halfW, swingSign, true);

      return dg;
    }

    // Subtype 3: SLIDING DOOR (bypass sliding panels with top rail)
    if (dType === 'sliding') {
      var slideW = leafW * 0.55;
      var sLeafGeo = new THREE.BoxGeometry(slideW, leafH - 10, leafThick - 4);

      // Top guide track
      var railGeo = new THREE.BoxGeometry(width - frameT * 2, 22, frameD * 0.7);
      var rail = new THREE.Mesh(railGeo, this.materials.doorFrame);
      rail.position.set(width / 2, height - frameT - 11, 0);
      dg.add(rail);

      // Leaf 1 (Front track)
      var sLeaf1 = new THREE.Mesh(sLeafGeo, this.materials.doorWood);
      sLeaf1.position.set(frameT + slideW / 2, (leafH - 10) / 2, 16);
      sLeaf1.castShadow = true; sLeaf1.receiveShadow = true;
      dg.add(sLeaf1);

      // Leaf 2 (Rear track)
      var sLeaf2 = new THREE.Mesh(sLeafGeo, this.materials.doorWood);
      sLeaf2.position.set(width - frameT - slideW / 2, (leafH - 10) / 2, -16);
      sLeaf2.castShadow = true; sLeaf2.receiveShadow = true;
      dg.add(sLeaf2);

      // Recessed sliding pull hardware
      var pullGeo = new THREE.BoxGeometry(16, 120, 8);
      var pull1 = new THREE.Mesh(pullGeo, handleMat);
      pull1.position.set(frameT + slideW - 35, (leafH - 10) * 0.5, 33);
      dg.add(pull1);
      var pull2 = new THREE.Mesh(pullGeo, handleMat);
      pull2.position.set(width - frameT - slideW + 35, (leafH - 10) * 0.5, -33);
      dg.add(pull2);

      // Top View indicator track bars
      var sTrackGeo = new THREE.BoxGeometry(slideW, 4, 14);
      var sTrack1 = new THREE.Mesh(sTrackGeo, arcMat);
      sTrack1.position.set(frameT + slideW / 2, 8, 22);
      sTrack1.userData = { isDoorTopView: true };
      topViewGrp.add(sTrack1);
      var sTrack2 = new THREE.Mesh(sTrackGeo, arcMat);
      sTrack2.position.set(width - frameT - slideW / 2, 8, -22);
      sTrack2.userData = { isDoorTopView: true };
      topViewGrp.add(sTrack2);

      return dg;
    }

    // Subtype 4: SINGLE DOOR — Closed in 3D perspective, 2D open leaf + 90° swing arc in Top View
    var leafGeo = new THREE.BoxGeometry(leafW, leafH, leafThick);
    var leafMesh = new THREE.Mesh(leafGeo, this.materials.doorWood);
    leafMesh.position.set(width / 2, leafH / 2, 0);
    leafMesh.castShadow = true;
    leafMesh.receiveShadow = true;
    leafMesh.userData = { isDoorClosedView: true };
    dg.add(leafMesh);

    // Architectural Door Handle Hardware (closed state)
    var handleX = isRight ? frameT + 45 : width - frameT - 45;

    var handleMesh = new THREE.Mesh(handleGeo, handleMat);
    handleMesh.position.set(handleX, leafH * 0.48, leafThick / 2 + 12);
    handleMesh.rotation.x = Math.PI / 2;
    handleMesh.userData = { isDoorClosedView: true };
    dg.add(handleMesh);

    var backHandle = new THREE.Mesh(handleGeo, handleMat);
    backHandle.position.set(handleX, leafH * 0.48, -leafThick / 2 - 12);
    backHandle.rotation.x = Math.PI / 2;
    backHandle.userData = { isDoorClosedView: true };
    dg.add(backHandle);

    // Top View overlay: open 90° door leaf + 90° dashed swing arc
    var hingeX = isRight ? (width - frameT) : frameT;
    var openLeafX = isRight ? (hingeX - leafThick / 2) : (hingeX + leafThick / 2);
    var openLeafGeo = new THREE.BoxGeometry(leafThick, leafH, leafW);
    var openLeafMesh = new THREE.Mesh(openLeafGeo, this.materials.doorWood);
    openLeafMesh.position.set(openLeafX, leafH / 2, swingSign * (leafW / 2));
    openLeafMesh.castShadow = true;
    openLeafMesh.receiveShadow = true;
    openLeafMesh.userData = { isDoorTopView: true };
    topViewGrp.add(openLeafMesh);

    var openHandleZ = swingSign * Math.max(30, leafW - 55);
    var openH1 = new THREE.Mesh(handleGeo, handleMat);
    openH1.position.set(openLeafX + leafThick / 2 + 12, leafH * 0.48, openHandleZ);
    openH1.rotation.z = Math.PI / 2;
    openH1.userData = { isDoorTopView: true };
    topViewGrp.add(openH1);
    var openH2 = new THREE.Mesh(handleGeo, handleMat);
    openH2.position.set(openLeafX - leafThick / 2 - 12, leafH * 0.48, openHandleZ);
    openH2.rotation.z = Math.PI / 2;
    openH2.userData = { isDoorTopView: true };
    topViewGrp.add(openH2);

    addSwingArc(topViewGrp, hingeX, leafW, swingSign, isRight);

    return dg;
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     Build 3D Window (Sliding, Flap-Up Awning, or Standard Fixed)
     ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer.prototype.buildWindow3D = function (op, width, height, sillH, wallThick) {
    var wg = new THREE.Group();
    var frameT = 50, frameD = wallThick - 10;
    var wType = (op && op.windowType) || 'sliding';

    // Outer Frame Border
    var hGeo = new THREE.BoxGeometry(width, frameT, frameD);
    var topF = new THREE.Mesh(hGeo, this.materials.windowFrame);
    topF.position.set(width / 2, height - frameT / 2, 0);
    topF.castShadow = true; topF.receiveShadow = true;
    wg.add(topF);

    var botF = new THREE.Mesh(hGeo, this.materials.windowFrame);
    botF.position.set(width / 2, frameT / 2, 0);
    botF.castShadow = true; botF.receiveShadow = true;
    wg.add(botF);

    var vGeo = new THREE.BoxGeometry(frameT, height - frameT * 2, frameD);
    var leftF = new THREE.Mesh(vGeo, this.materials.windowFrame);
    leftF.position.set(frameT / 2, height / 2, 0);
    leftF.castShadow = true; leftF.receiveShadow = true;
    wg.add(leftF);

    var rightF = new THREE.Mesh(vGeo, this.materials.windowFrame);
    rightF.position.set(width - frameT / 2, height / 2, 0);
    rightF.castShadow = true; rightF.receiveShadow = true;
    wg.add(rightF);

    // Exterior Stone Sill Ledge
    var sillLedgeGeo = new THREE.BoxGeometry(width + 50, 28, wallThick + 40);
    var sillLedge = new THREE.Mesh(sillLedgeGeo, this.materials.sillStone || this.materials.wall);
    sillLedge.position.set(width / 2, 14, 0);
    sillLedge.castShadow = true; sillLedge.receiveShadow = true;
    wg.add(sillLedge);

    var innerW = width - frameT * 2;
    var innerH = height - frameT * 2;

    if (wType === 'sliding') {
      // 2-Track Bypass Sliding Window Sashes
      var sashW = innerW * 0.54;
      var sashT = 32;

      // Left sash (Front track)
      var s1Group = new THREE.Group();
      var s1Glass = new THREE.Mesh(new THREE.BoxGeometry(sashW - 36, innerH - 36, 6), this.materials.glass);
      s1Glass.position.set(0, 0, 0);
      s1Group.add(s1Glass);
      var s1Frame = new THREE.Mesh(new THREE.BoxGeometry(sashW, innerH, sashT), this.materials.windowFrame);
      s1Frame.position.set(0, 0, 0);
      // Punch hole for glass or render border
      s1Group.position.set(frameT + sashW / 2, height / 2, 14);
      wg.add(s1Group);
      wg.add(s1Glass);

      // Right sash (Rear track)
      var s2Glass = new THREE.Mesh(new THREE.BoxGeometry(sashW - 36, innerH - 36, 6), this.materials.glass);
      s2Glass.position.set(width - frameT - sashW / 2, height / 2, -14);
      wg.add(s2Glass);

      // Center interlock vertical stile
      var stileGeo = new THREE.BoxGeometry(26, innerH, frameD * 0.6);
      var stile = new THREE.Mesh(stileGeo, this.materials.windowFrame);
      stile.position.set(width / 2, height / 2, 0);
      wg.add(stile);

    } else if (wType === 'flapup') {
      // Flap-up Awning Window (top-hung awning sash tilted slightly outward)
      var awningGroup = new THREE.Group();
      awningGroup.position.set(width / 2, height - frameT, 0);
      awningGroup.rotation.x = -Math.PI / 14; // ~13° outward awning angle

      var aFrameGeo = new THREE.BoxGeometry(innerW, innerH, 30);
      var aGlassGeo = new THREE.BoxGeometry(innerW - 36, innerH - 36, 6);
      var aGlass = new THREE.Mesh(aGlassGeo, this.materials.glass);
      aGlass.position.set(0, -innerH / 2, 0);
      awningGroup.add(aGlass);

      // Top hinge hardware
      var hPin = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, innerW, 12), this.materials.doorHandle || this.materials.windowFrame);
      hPin.rotation.z = Math.PI / 2;
      hPin.position.set(0, 0, 0);
      awningGroup.add(hPin);

      wg.add(awningGroup);

    } else {
      // Standard Fixed Window with Mullion Bars
      var glassGeo = new THREE.BoxGeometry(innerW, innerH, 10);
      var glassMesh = new THREE.Mesh(glassGeo, this.materials.glass);
      glassMesh.position.set(width / 2, height / 2, 0);
      wg.add(glassMesh);

      if (width > 750) {
        var mulVGeo = new THREE.BoxGeometry(28, innerH, frameD * 0.7);
        var mulVMesh = new THREE.Mesh(mulVGeo, this.materials.windowFrame);
        mulVMesh.position.set(width / 2, height / 2, 0);
        wg.add(mulVMesh);
      }
      if (height > 1200) {
        var mulHGeo = new THREE.BoxGeometry(innerW, 24, frameD * 0.7);
        var mulHMesh = new THREE.Mesh(mulHGeo, this.materials.windowFrame);
        mulHMesh.position.set(width / 2, height * 0.65, 0);
        wg.add(mulHMesh);
      }
    }

    return wg;
  };

  ArchitecturalRenderer.prototype.buildRoomFloor = function (room, allRooms) {
    if (!room || !room.polygon || room.polygon.length < 3) return null;

    var cleaner = (typeof Core !== 'undefined' && Core.cleanPolygon) || ArchitecturalRenderer.cleanPolygon;
    var poly = cleaner ? cleaner(room.polygon) : room.polygon;
    if (!poly || poly.length < 3) {
      if (room.polygon && room.polygon.length >= 3) {
        poly = room.polygon.filter(function (pt) { return pt && isFinite(pt.x) && isFinite(pt.y); });
      }
    }
    if (!poly || poly.length < 3) return null;
    for (var p = 0; p < poly.length; p++) {
      if (!poly[p] || !isFinite(poly[p].x) || !isFinite(poly[p].y)) return null;
    }

    // Check signed area in shape coordinates (x, -y).
    // In Three.js, ShapeGeometry triangulates using Earcut.
    // Shape coordinates (x, -y) rotated by -Math.PI/2 around X
    // yield 3D (x, 0, y) with normal facing UP (+Y) when shape is CCW in shape space.
    var shapeArea = 0;
    var n = poly.length;
    for (var i = 0; i < n; i++) {
      var j = (i + 1) % n;
      shapeArea += poly[i].x * (-poly[j].y) - poly[j].x * (-poly[i].y);
    }
    shapeArea = shapeArea / 2;
    if (Math.abs(shapeArea) < 100000) return null; // Ignore degenerate/tiny loops (< 0.1 m²)

    // If clockwise in shape space, reverse points so Earcut gets standard CCW
    var orderedPts = poly.slice();
    if (shapeArea < 0) {
      orderedPts.reverse();
    }

    var shape = new THREE.Shape();
    shape.moveTo(orderedPts[0].x, -orderedPts[0].y);
    for (var i = 1; i < orderedPts.length; i++) {
      shape.lineTo(orderedPts[i].x, -orderedPts[i].y);
    }
    shape.closePath();

    // Check for interior divided rooms (e.g. Pooja room) inside this room to create clean holes and prevent floor overlap/glitch!
    var isInnerRoom = false;
    if (allRooms && allRooms.length > 1) {
      for (var ar = 0; ar < allRooms.length; ar++) {
        var otherR = allRooms[ar];
        if (!otherR || otherR.id === room.id || !otherR.polygon || otherR.polygon.length < 3) continue;

        var otherCenter = (typeof Core !== 'undefined' && Core.Vec2) ? Core.Vec2.polygonCentroid(otherR.polygon) : null;
        if (!otherCenter) continue;

        // If otherR is an inner room inside this room: cut a hole out of this floor mesh!
        if (otherR.areaSqMm < (room.areaSqMm || 999999999) && Core.Vec2.pointInPolygon(otherCenter, poly)) {
          var holePoly = cleaner ? cleaner(otherR.polygon) : otherR.polygon;
          if (holePoly && holePoly.length >= 3) {
            var hArea = 0;
            var hn = holePoly.length;
            for (var hi = 0; hi < hn; hi++) {
              var hj = (hi + 1) % hn;
              hArea += holePoly[hi].x * (-holePoly[hj].y) - holePoly[hj].x * (-holePoly[hi].y);
            }
            hArea = hArea / 2;
            var orderedHole = holePoly.slice();
            // Three.js Earcut requires holes to have CW winding in shape space
            if (hArea > 0) orderedHole.reverse();

            var holePath = new THREE.Path();
            holePath.moveTo(orderedHole[0].x, -orderedHole[0].y);
            for (var hp = 1; hp < orderedHole.length; hp++) {
              holePath.lineTo(orderedHole[hp].x, -orderedHole[hp].y);
            }
            holePath.closePath();
            shape.holes.push(holePath);
          }
        } else if (otherR.areaSqMm > (room.areaSqMm || 0) && Core.Vec2.pointInPolygon(Core.Vec2.polygonCentroid(poly), otherR.polygon)) {
          // This room itself is an inner divided room!
          isInnerRoom = true;
        }
      }
    }

    var geo = null;
    var floorDepth = 100; // 100mm physical architectural concrete slab depth
    try {
      if (typeof THREE.ExtrudeGeometry === 'function') {
        geo = new THREE.ExtrudeGeometry(shape, {
          depth: floorDepth,
          bevelEnabled: false
        });
      } else {
        geo = new THREE.ShapeGeometry(shape);
        floorDepth = 0;
      }
    } catch (e) {
      try {
        geo = new THREE.ShapeGeometry(shape);
        floorDepth = 0;
      } catch (err) {
        console.warn('[Orbix 3D] ExtrudeGeometry and ShapeGeometry failed, skipping degenerate floor:', err);
        return null;
      }
    }

    if (!geo || !geo.attributes || !geo.attributes.position || geo.attributes.position.count < 3) {
      return null;
    }

    // Validate vertex bounding box against polygon bounding box:
    // If any vertex was thrown thousands of millimeters outside the polygon due to triangulation failure, reject
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (var p = 0; p < orderedPts.length; p++) {
      var pt = orderedPts[p];
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    var posAttr = geo.attributes.position;
    var maxSpan = Math.max(maxX - minX, maxY - minY) * 2 + 1000; // mm safe envelope
    var hasWildVertex = false;
    for (var v = 0; v < posAttr.count; v++) {
      var vx = posAttr.getX(v);
      var vy = posAttr.getY(v);
      if (!isFinite(vx) || !isFinite(vy) ||
        vx < minX - maxSpan || vx > maxX + maxSpan ||
        -vy < minY - maxSpan || -vy > maxY + maxSpan) {
        hasWildVertex = true;
        break;
      }
    }
    if (hasWildVertex) {
      console.warn('[Orbix 3D] Degenerate floor triangulation detected outside room bounds; skipping floor mesh');
      return null;
    }

    var finishType = ArchitecturalRenderer.normalizeFloorFinish(room.floorFinish);
    if (!finishType) {
      finishType = ArchitecturalRenderer.normalizeFloorFinish(this.selectedFloorType) || 'white_tile';
      if (room.type === 'bedroom' && finishType === 'white_tile') {
        finishType = 'wooden';
      }
    }

    // Physical millimeter UV mapping so tile sizes are authentic and scale-consistent
    var tileSize = (finishType === 'wooden' || finishType === 'tile_3') ? 1200 : (finishType === 'white_tile' ? 1600 : 1200);
    if (typeof geo.computeVertexNormals === 'function') {
      geo.computeVertexNormals();
    }
    if (geo.attributes && geo.attributes.uv && geo.attributes.position && typeof geo.attributes.position.getX === 'function' && typeof geo.attributes.position.getZ === 'function') {
      var uvAttr = geo.attributes.uv;
      var posAttr = geo.attributes.position;
      var normAttr = geo.attributes.normal;
      for (var v = 0; v < posAttr.count; v++) {
        var vx = posAttr.getX(v);
        var vy = posAttr.getY(v);
        var vz = posAttr.getZ(v);
        var nz = normAttr ? Math.abs(normAttr.getZ(v)) : 1;
        if (nz > 0.5) {
          // Top & bottom horizontal surfaces: standard planar tile texture repeat
          uvAttr.setXY(v, vx / tileSize, -vy / tileSize);
        } else {
          // Vertical 20mm slab edge perimeter faces
          var horiz = Math.hypot(vx, vy);
          uvAttr.setXY(v, horiz / tileSize, vz / Math.max(1, floorDepth));
        }
      }
      uvAttr.needsUpdate = true;
    }

    var mat = this.createFloorMaterial(finishType);
    var mesh = new THREE.Mesh(geo, mat);

    // Rotate flat into X-Z floor plane
    mesh.rotation.x = -Math.PI / 2;
    // With 20mm depth, extruding along local +Z produces +Y in world space after Rx(-PI/2).
    // Placing top face flush at Y = 1.0 (or 1.08 for inner rooms) extends the 20mm slab downwards to Y = -19.0.
    // This gives realistic solid 20mm depth without clipping or submerging floor units/cabinets!
    mesh.position.y = isInnerRoom ? (0.3 - floorDepth) : (0.0 - floorDepth);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'Floor_' + (room.name || 'Room');
    mesh.userData = { isFloorMesh: true, floorFinish: finishType, roomId: room.id, boundingRoom: room, floorDepth: floorDepth };

    return mesh;
  };

  ArchitecturalRenderer.prototype.buildRoomCeiling = function (room, allRooms, ceilingH) {
    if (!room || !room.polygon || room.polygon.length < 3 || typeof THREE === 'undefined') return null;
    ceilingH = ceilingH || 2800;
    var cleaner = (typeof Core !== 'undefined' && Core.cleanPolygon) || ArchitecturalRenderer.cleanPolygon;
    var poly = cleaner ? cleaner(room.polygon) : room.polygon;
    if (!poly || poly.length < 3) poly = room.polygon.filter(function (pt) { return pt && isFinite(pt.x) && isFinite(pt.y); });
    if (!poly || poly.length < 3) return null;

    var area2 = 0;
    for (var i = 0; i < poly.length; i++) {
      var j = (i + 1) % poly.length;
      area2 += poly[i].x * poly[j].y - poly[j].x * poly[i].y;
    }
    if (Math.abs(area2 / 2) < 100000) return null;

    var ordered = poly.slice();
    if (area2 < 0) ordered.reverse(); // CCW in (x, y) shape space -> Rx(+PI/2) faces -Y downward

    var shape = new THREE.Shape();
    shape.moveTo(ordered[0].x, ordered[0].y);
    for (var k = 1; k < ordered.length; k++) {
      shape.lineTo(ordered[k].x, ordered[k].y);
    }
    shape.closePath();

    var isInnerRoom = false;
    if (allRooms && allRooms.length > 1) {
      for (var ar = 0; ar < allRooms.length; ar++) {
        var otherR = allRooms[ar];
        if (!otherR || otherR.id === room.id || !otherR.polygon || otherR.polygon.length < 3) continue;
        var otherCenter = (typeof Core !== 'undefined' && Core.Vec2) ? Core.Vec2.polygonCentroid(otherR.polygon) : null;
        if (!otherCenter) continue;
        if (otherR.areaSqMm < (room.areaSqMm || 999999999) && Core.Vec2.pointInPolygon(otherCenter, poly)) {
          var holePoly = cleaner ? cleaner(otherR.polygon) : otherR.polygon;
          if (holePoly && holePoly.length >= 3) {
            var hA = 0;
            for (var hi = 0; hi < holePoly.length; hi++) {
              var hj = (hi + 1) % holePoly.length;
              hA += holePoly[hi].x * holePoly[hj].y - holePoly[hj].x * holePoly[hi].y;
            }
            var oHole = holePoly.slice();
            if (hA > 0) oHole.reverse();
            var hPath = new THREE.Path();
            hPath.moveTo(oHole[0].x, oHole[0].y);
            for (var hk = 1; hk < oHole.length; hk++) hPath.lineTo(oHole[hk].x, oHole[hk].y);
            hPath.closePath();
            shape.holes.push(hPath);
          }
        } else if (otherR.areaSqMm > (room.areaSqMm || 0) && Core.Vec2.pointInPolygon(Core.Vec2.polygonCentroid(poly), otherR.polygon)) {
          isInnerRoom = true;
        }
      }
    }

    // Extrude ceiling slab with strictly 100mm architectural thickness
    var ceilingThick = 100;
    var geo = (typeof THREE.ExtrudeGeometry === 'function') ?
      new THREE.ExtrudeGeometry(shape, { depth: ceilingThick, bevelEnabled: false }) :
      new THREE.ShapeGeometry(shape);
    if (typeof geo.computeVertexNormals === 'function') geo.computeVertexNormals();
    var cMesh = new THREE.Mesh(geo, this.materials.ceiling);
    cMesh.rotation.x = Math.PI / 2;
    cMesh.position.y = isInnerRoom ? (ceilingH - 2) : ceilingH;
    cMesh.receiveShadow = true;
    cMesh.castShadow = false;
    cMesh.name = 'Ceiling_' + (room.name || 'Room');
    cMesh.userData = { isCeilingMesh: true, roomId: room.id, thickness: ceilingThick };
    return cMesh;
  };

  ArchitecturalRenderer.prototype.buildBoundingFloor = function (walls, furniture) {
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    if (walls && walls.length > 0) {
      for (var w = 0; w < walls.length; w++) {
        var wl = walls[w];
        if (wl.start) { minX = Math.min(minX, wl.start.x); maxX = Math.max(maxX, wl.start.x); minY = Math.min(minY, wl.start.y); maxY = Math.max(maxY, wl.start.y); }
        if (wl.end) { minX = Math.min(minX, wl.end.x); maxX = Math.max(maxX, wl.end.x); minY = Math.min(minY, wl.end.y); maxY = Math.max(maxY, wl.end.y); }
      }
    }
    if (furniture && furniture.length > 0) {
      for (var f = 0; f < furniture.length; f++) {
        var fn = furniture[f];
        if (fn.pos) { minX = Math.min(minX, fn.pos.x - 600); maxX = Math.max(maxX, fn.pos.x + 600); minY = Math.min(minY, fn.pos.y - 600); maxY = Math.max(maxY, fn.pos.y + 600); }
      }
    }
    if (!isFinite(minX) || !isFinite(maxX)) return null;
    // Bounded strictly to walls (no padding outside walls) with neutral ground finish
    var dummyRoom = {
      id: 'bounding_floor',
      name: 'General Floor',
      floorFinish: 'grass',
      polygon: [
        { x: minX, y: minY },
        { x: maxX, y: minY },
        { x: maxX, y: maxY },
        { x: minX, y: maxY }
      ]
    };
    return this.buildRoomFloor(dummyRoom);
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     Build Photorealistic Interior Architectural Room Lighting
     (Warm 3000K Spotlights & Ceiling Recessed Downlight Fixtures)
     ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer.prototype.buildRoomInteriorLighting = function (room, ceilingH) {
    if (!room || !room.polygon || room.polygon.length < 3 || typeof THREE === 'undefined') return null;
    ceilingH = ceilingH || 2800;
    var pts = room.polygon;
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    var cx = (minX + maxX) / 2;
    var cz = (minY + maxY) / 2;
    var rWidth = maxX - minX;
    var rDepth = maxY - minY;
    if (rWidth < 400 || rDepth < 400) return null;

    var group = new THREE.Group();
    group.name = 'RoomLighting_' + room.id;
    group.userData = { isRoomLighting: true, roomId: room.id };

    // Calculate spotlight layout based on room size:
    var spotPositions = [];
    if (rWidth > 3600 && rDepth > 3600) {
      var dx = rWidth * 0.22, dz = rDepth * 0.22;
      spotPositions.push({ x: cx - dx, z: cz - dz });
      spotPositions.push({ x: cx + dx, z: cz - dz });
      spotPositions.push({ x: cx - dx, z: cz + dz });
      spotPositions.push({ x: cx + dx, z: cz + dz });
    } else if (rWidth > 3600) {
      var dx = rWidth * 0.22;
      spotPositions.push({ x: cx - dx, z: cz });
      spotPositions.push({ x: cx + dx, z: cz });
    } else if (rDepth > 3600) {
      var dz = rDepth * 0.22;
      spotPositions.push({ x: cx, z: cz - dz });
      spotPositions.push({ x: cx, z: cz + dz });
    } else {
      spotPositions.push({ x: cx, z: cz });
    }

    var rawSpotVal = (typeof window !== 'undefined' && window.spotlightIntensity !== undefined) ? parseFloat(window.spotlightIntensity) : -1.5;
    var currentSpotMultiplier = isFinite(rawSpotVal) ? Math.max(0, rawSpotVal) : 0;
    var spotsVisible = (currentSpotMultiplier > 0);
    var downlightIntensity = (spotPositions.length > 1 ? Math.max(0.38, 1.15 / spotPositions.length) : 0.72) * currentSpotMultiplier;

    if (typeof THREE.CylinderGeometry !== 'undefined') {
      if (!ArchitecturalRenderer._spotTrimGeo) {
        ArchitecturalRenderer._spotTrimGeo = new THREE.CylinderGeometry(45, 45, 10, 16);
        ArchitecturalRenderer._spotTrimGeo.userData = { isSharedCachedGeometry: true };
      }
      if (!ArchitecturalRenderer._spotLensGeo) {
        ArchitecturalRenderer._spotLensGeo = new THREE.CylinderGeometry(35, 35, 4, 16);
        ArchitecturalRenderer._spotLensGeo.userData = { isSharedCachedGeometry: true };
      }
      if (!ArchitecturalRenderer._spotTrimMat) {
        ArchitecturalRenderer._spotTrimMat = new THREE.MeshStandardMaterial({ color: 0xF1F5F9, roughness: 0.4 });
        ArchitecturalRenderer._spotTrimMat.userData = { isSharedCachedMaterial: true };
      }
      if (!ArchitecturalRenderer._spotLensMat) {
        ArchitecturalRenderer._spotLensMat = new THREE.MeshStandardMaterial({
          color: 0xFFE3B3,
          emissive: 0xFFAE42,
          emissiveIntensity: 1.15,
          roughness: 0.2
        });
        ArchitecturalRenderer._spotLensMat.userData = { isSharedCachedMaterial: true };
      }
    }

    for (var s = 0; s < spotPositions.length; s++) {
      var sp = spotPositions[s];
      // 3D Ceiling Spot Trim & Emissive Lens (shared cached geometries/materials)
      if (ArchitecturalRenderer._spotTrimGeo && ArchitecturalRenderer._spotTrimMat) {
        var trim = new THREE.Mesh(ArchitecturalRenderer._spotTrimGeo, ArchitecturalRenderer._spotTrimMat);
        trim.position.set(sp.x, ceilingH - 5, sp.z);
        group.add(trim);

        var lens = new THREE.Mesh(ArchitecturalRenderer._spotLensGeo, ArchitecturalRenderer._spotLensMat);
        lens.position.set(sp.x, ceilingH - 8, sp.z);
        group.add(lens);
      }

      // Warm 2700K Architectural Downlight (visible only when spotlightIntensity > 0 so idle shader count stays minimal)
      if (typeof THREE.SpotLight !== 'undefined') {
        var spot = new THREE.SpotLight(0xFFC474, downlightIntensity);
        spot.name = 'roomSpotlight';
        spot.visible = spotsVisible;
        spot.position.set(sp.x, ceilingH - 25, sp.z);
        spot.target.position.set(sp.x, 0, sp.z);
        spot.angle = Math.PI / 2.8;
        spot.penumbra = 0.88;
        spot.decay = 1.0;
        spot.distance = Math.max(6000, ceilingH * 2.4);
        group.add(spot);
        group.add(spot.target);
      }
    }

    // Soft Warm Interior Radiosity / Bounce Fill so vertical cabinets & corners have rich architectural depth
    if (typeof THREE.PointLight !== 'undefined') {
      var fillLight = new THREE.PointLight(0xFFD79A, 0.36 * currentSpotMultiplier, Math.max(5200, Math.max(rWidth, rDepth) * 1.45), 1.0);
      fillLight.name = 'roomFillLight';
      fillLight.visible = spotsVisible;
      fillLight.position.set(cx, Math.max(1500, ceilingH * 0.72), cz);
      group.add(fillLight);
    }

    return group;
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     Color & Finish Resolvers & Handle Generators
     ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer.resolveFinishColor = function (codeOrName, defaultColor) {
    if (codeOrName === undefined || codeOrName === null || codeOrName === '') return defaultColor || 0xEDEBE4;
    if (typeof codeOrName === 'number') return codeOrName;

    var str = String(codeOrName).trim();
    if (str.startsWith('#')) {
      return parseInt(str.slice(1), 16) || defaultColor || 0xEDEBE4;
    }
    if (str.startsWith('0x')) {
      return parseInt(str.slice(2), 16) || defaultColor || 0xEDEBE4;
    }

    if (typeof window !== 'undefined' && Array.isArray(window.LAMINATES)) {
      var l = window.LAMINATES.find(function (item) {
        return item.code === str || (item.name && item.name.toLowerCase() === str.toLowerCase());
      });
      if (l && l.hex) {
        return parseInt(l.hex.replace('#', ''), 16);
      }
    }

    var lower = str.toLowerCase();
    if (lower.indexOf('1135') !== -1 || lower.indexOf('white') !== -1 || lower.indexOf('bwp') !== -1 || lower.indexOf('frost') !== -1) return 0xEDEBE4;
    if (lower.indexOf('3410') !== -1 || lower.indexOf('walnut') !== -1) return 0x6E4E35;
    if (lower.indexOf('3411') !== -1 || lower.indexOf('wenge') !== -1) return 0x4A3A2E;
    if (lower.indexOf('1101') !== -1 || lower.indexOf('ivory') !== -1 || lower.indexOf('cream') !== -1) return 0xE4DCC8;
    if (lower.indexOf('2204') !== -1 || lower.indexOf('oak') !== -1) return 0xC4A173;
    if (lower.indexOf('2210') !== -1 || lower.indexOf('teak') !== -1) return 0xA9743F;
    if (lower.indexOf('4402') !== -1 || lower.indexOf('grey oak') !== -1) return 0x9C9891;
    if (lower.indexOf('5501') !== -1 || lower.indexOf('graphite') !== -1) return 0x585B5E;
    if (lower.indexOf('6601') !== -1 || lower.indexOf('gloss white') !== -1) return 0xF4F3EF;
    if (lower.indexOf('6620') !== -1 || lower.indexOf('gloss grey') !== -1) return 0x8D9296;
    if (lower.indexOf('6630') !== -1 || lower.indexOf('gloss red') !== -1) return 0xB2231F;
    if (lower.indexOf('6640') !== -1 || lower.indexOf('gloss black') !== -1) return 0x1C1C1E;
    if (lower.indexOf('7701') !== -1 || lower.indexOf('sage') !== -1) return 0x8E9C86;
    if (lower.indexOf('7702') !== -1 || lower.indexOf('charcoal') !== -1) return 0x3B3D40;
    if (lower.indexOf('7703') !== -1 || lower.indexOf('sand') !== -1 || lower.indexOf('beige') !== -1) return 0xD3C4A9;
    if (lower.indexOf('7704') !== -1 || lower.indexOf('taupe') !== -1) return 0x9A9188;
    if (lower.indexOf('7706') !== -1 || lower.indexOf('coffee') !== -1 || lower.indexOf('brown') !== -1) return 0x5A4232;
    if (lower.indexOf('7707') !== -1 || lower.indexOf('navy') !== -1 || lower.indexOf('blue') !== -1) return 0x2E3F5C;
    if (lower.indexOf('7708') !== -1 || lower.indexOf('terracotta') !== -1) return 0xB5654A;
    if (lower.indexOf('7709') !== -1 || lower.indexOf('olive') !== -1) return 0x6B6E45;
    if (lower.indexOf('8801') !== -1 || lower.indexOf('concrete') !== -1) return 0xA8A5A0;
    if (lower.indexOf('7710') !== -1 || lower.indexOf('powder blue') !== -1) return 0xA9BED2;
    if (lower.indexOf('7711') !== -1 || lower.indexOf('blush') !== -1) return 0xD9B4A6;
    if (lower.indexOf('grey') !== -1 || lower.indexOf('gray') !== -1) return 0x8D9296;
    if (lower.indexOf('black') !== -1) return 0x1A1A1A;

    return defaultColor || 0xEDEBE4;
  };

  ArchitecturalRenderer._woodTexCache = {};
  ArchitecturalRenderer.createWoodLaminateTexture = function (hexColor, key) {
    if (typeof document === 'undefined' || typeof THREE === 'undefined') return null;
    key = (key || '') + '_' + hexColor;
    if (ArchitecturalRenderer._woodTexCache[key]) return ArchitecturalRenderer._woodTexCache[key];

    var canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 512;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;

    var rgbHex = (typeof hexColor === 'number') ? hexColor : (parseInt(String(hexColor).replace('#', ''), 16) || 0x6E4E35);
    var r = (rgbHex >> 16) & 255, g = (rgbHex >> 8) & 255, b = rgbHex & 255;

    ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
    ctx.fillRect(0, 0, 512, 512);

    // 1. Broad tonal drift
    for (var d = 0; d < 4; d++) {
      var dx = (d * 128 + 30) % 512;
      var grad = ctx.createLinearGradient(dx, 0, dx + 160, 0);
      var darkFactor = 0.85 + (d % 2) * 0.1;
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.5, 'rgba(' + Math.round(r * darkFactor) + ',' + Math.round(g * darkFactor) + ',' + Math.round(b * darkFactor) + ',0.45)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(dx, 0, 160, 512);
    }

    // 2. Grain flow lines
    for (var l = 0; l < 48; l++) {
      var lx = (l * 11) % 512;
      ctx.strokeStyle = (l % 2 === 0) ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1.0 + (l % 3) * 0.5;
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      for (var y = 0; y <= 512; y += 16) {
        var wave = Math.sin((y / 512) * Math.PI * 4 + l) * 6;
        ctx.lineTo(lx + wave, y);
      }
      ctx.stroke();
    }

    // 3. Tactile wood pores
    for (var p = 0; p < 800; p++) {
      var px = (p * 37) % 512;
      var py = (p * 59) % 512;
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(px, py, 1, 3 + (p % 4));
    }

    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.encoding = (typeof THREE !== 'undefined' && THREE.sRGBEncoding) ? THREE.sRGBEncoding : 3001;
    ArchitecturalRenderer._woodTexCache[key] = tex;
    return tex;
  };

  ArchitecturalRenderer._laminateMatCache = ArchitecturalRenderer._laminateMatCache || {};
  ArchitecturalRenderer.resolveLaminateMaterial = function (matFin, defaultColor, isGlossOverride) {
    if (typeof THREE === 'undefined') return null;
    var pbrCfg = (matFin && typeof matFin === 'object') ? matFin : {};
    var str = (matFin && typeof matFin === 'object') ? String(matFin.finish || matFin.name || matFin.code || matFin.woodType || '') : String(matFin || '');
    str = str.toLowerCase();
    var colSource = pbrCfg.color ? pbrCfg.color : (typeof matFin === 'string' ? matFin : (pbrCfg.finish));
    var threeCol = ArchitecturalRenderer.resolveFinishColor(colSource, defaultColor || 0xEDEBE4);
    var pbrPreset = String(pbrCfg.pbrFinish || pbrCfg.finishType || 'auto').toLowerCase();
    var isMetallic = (pbrPreset === 'metallic' || str.indexOf('metal') !== -1 || str.indexOf('brass') !== -1 || str.indexOf('champagne') !== -1 || str.indexOf('steel') !== -1 || str.indexOf('copper') !== -1);
    var isGloss = (pbrPreset === 'gloss') || (pbrPreset === 'auto' && (!!isGlossOverride || str.indexOf('gloss') !== -1 || str.indexOf('acrylic') !== -1));
    var isSatin = (pbrPreset === 'satin');
    var isWood = (pbrPreset === 'wood') || (pbrPreset === 'auto' && (
      str.indexOf('wood') !== -1 ||
      str.indexOf('walnut') !== -1 ||
      str.indexOf('teak') !== -1 ||
      str.indexOf('oak') !== -1 ||
      str.indexOf('wenge') !== -1 ||
      str.indexOf('3410') !== -1 ||
      str.indexOf('3411') !== -1 ||
      str.indexOf('2204') !== -1 ||
      str.indexOf('2210') !== -1 ||
      str.indexOf('4402') !== -1));

    var lamFinishLookup = pbrCfg.finish || matFin;
    var lamItem = null;
    if (typeof window !== 'undefined' && Array.isArray(window.LAMINATES)) {
      var lookupL = String(lamFinishLookup || '').toLowerCase();
      lamItem = window.LAMINATES.find(function (it) {
        if (!it) return false;
        if (it.code === lamFinishLookup || it.name === lamFinishLookup || (it.rawCode && it.rawCode === lamFinishLookup)) return true;
        if (lookupL && ((it.code && it.code.toLowerCase() === lookupL) || (it.name && it.name.toLowerCase() === lookupL) || (it.title && it.title.toLowerCase() === lookupL))) return true;
        return false;
      }) || window.LAMINATES.find(function (it) {
        return it && it.code && String(lamFinishLookup).indexOf(it.code) !== -1;
      }) || null;
      if (pbrPreset === 'auto' && lamItem) {
        if (lamItem.kind === 'wood') isWood = true;
        if (lamItem.kind === 'gloss') isGloss = true;
        if (lamItem.kind === 'satin') isSatin = true;
        if (lamItem.kind === 'metallic') isMetallic = true;
      }
    }
    if (pbrPreset === 'matte') {
      isGloss = false; isSatin = false; isMetallic = false; isWood = false;
    }

    var texMapStore = (typeof window !== 'undefined' && window.ORBIX_LAMINATE_TEXTURES) ? window.ORBIX_LAMINATE_TEXTURES : null;
    var texKey = (lamItem && lamItem.code && texMapStore && texMapStore[lamItem.code])
      ? lamItem.code
      : ((texMapStore && texMapStore[lamFinishLookup]) ? String(lamFinishLookup) : null);
    var swatchB64 = texKey ? texMapStore[texKey] : null;

    var ovRough = (pbrCfg.roughness !== undefined && pbrCfg.roughness !== null && isFinite(parseFloat(pbrCfg.roughness)))
      ? Math.max(0.02, Math.min(1.0, parseFloat(pbrCfg.roughness))) : null;
    var ovMetal = (pbrCfg.metalness !== undefined && pbrCfg.metalness !== null && isFinite(parseFloat(pbrCfg.metalness)))
      ? Math.max(0.0, Math.min(1.0, parseFloat(pbrCfg.metalness))) : null;
    var ovClearcoat = (pbrCfg.clearcoat !== undefined && pbrCfg.clearcoat !== null && isFinite(parseFloat(pbrCfg.clearcoat)))
      ? Math.max(0.0, Math.min(1.0, parseFloat(pbrCfg.clearcoat))) : null;

    var isDesignMode = (typeof window !== 'undefined' && window.orbixRenderMode === 'design');
    var colorHex = (threeCol && typeof threeCol.getHex === 'function') ? threeCol.getHex() : (threeCol || 0);
    var cacheKey = str + '_' + colorHex + '_' + pbrPreset + '_' +
      (ovRough !== null ? ovRough.toFixed(2) : 'x') + '_' +
      (ovMetal !== null ? ovMetal.toFixed(2) : 'x') + '_' +
      (ovClearcoat !== null ? ovClearcoat.toFixed(2) : 'x') + '_' +
      (isGloss ? '1' : '0') + '_' + (isWood ? '1' : '0') + '_' + (isMetallic ? '1' : '0') + '_' +
      (swatchB64 ? 't1' : 't0') + '_' + (isDesignMode ? 'd' : 'r');

    if (ArchitecturalRenderer._laminateMatCache[cacheKey]) {
      return ArchitecturalRenderer._laminateMatCache[cacheKey];
    }

    var swatchTex = null;
    if (swatchB64 && typeof Image !== 'undefined' && THREE.Texture) {
      ArchitecturalRenderer._laminateSwatchTexCache = ArchitecturalRenderer._laminateSwatchTexCache || {};
      swatchTex = ArchitecturalRenderer._laminateSwatchTexCache[texKey];
      if (!swatchTex) {
        var sImg = new Image();
        swatchTex = new THREE.Texture(sImg);
        swatchTex.wrapS = swatchTex.wrapT = THREE.RepeatWrapping;
        swatchTex.repeat.set(1.5, 1.5);
        if (THREE.sRGBEncoding !== undefined) swatchTex.encoding = THREE.sRGBEncoding;
        if (swatchTex.anisotropy !== undefined) swatchTex.anisotropy = 8;
        sImg.onload = function () {
          swatchTex.needsUpdate = true;
          if (typeof window !== 'undefined' && window.__cc && window.__cc.gl && typeof window.__cc.gl.render === 'function') {
            window.__cc.gl.render();
          }
        };
        sImg.src = swatchB64;
        ArchitecturalRenderer._laminateSwatchTexCache[texKey] = swatchTex;
      }
    }

    // Fast Drafting Mode (Mode 1: Design Mode)
    if (isDesignMode) {
      var dMat = new THREE.MeshStandardMaterial({
        color: swatchTex ? 0xFFFFFF : threeCol,
        map: swatchTex || null,
        roughness: ovRough !== null ? ovRough : (isGloss ? 0.25 : (isMetallic ? 0.30 : 0.70)),
        metalness: ovMetal !== null ? ovMetal : (isMetallic ? 0.85 : 0.0)
      });
      dMat.userData = dMat.userData || {};
      dMat.userData.isSharedCachedMaterial = true;
      ArchitecturalRenderer._laminateMatCache[cacheKey] = dMat;
      return dMat;
    }

    var matOpts = {
      color: swatchTex ? 0xFFFFFF : threeCol
    };
    if (swatchTex) matOpts.map = swatchTex;
    var usePhysicalMat = false;

    if (isMetallic || (ovMetal !== null && ovMetal >= 0.45)) {
      // Brushed Architectural Metal / Brass / Champagne / Anodized Laminate
      usePhysicalMat = (typeof THREE.MeshPhysicalMaterial === 'function');
      var mRough = ovRough !== null ? ovRough : 0.24;
      matOpts.roughness = mRough;
      matOpts.metalness = ovMetal !== null ? ovMetal : 0.88;
      matOpts.clearcoat = ovClearcoat !== null ? ovClearcoat : 0.18;
      matOpts.clearcoatRoughness = Math.min(0.4, mRough * 0.8);
      matOpts.envMapIntensity = 1.35;
      var metalBump = ArchitecturalRenderer.createWoodGrainBumpTexture ? ArchitecturalRenderer.createWoodGrainBumpTexture() : null;
      if (metalBump) {
        matOpts.bumpMap = metalBump;
        matOpts.bumpScale = 0.012;
      }
    } else if (isGloss) {
      // Luxury High Gloss Acrylic / PU Finish (needs MeshPhysicalMaterial for real clearcoat highlight)
      usePhysicalMat = (typeof THREE.MeshPhysicalMaterial === 'function');
      matOpts.roughness = ovRough !== null ? ovRough : 0.05;
      matOpts.metalness = ovMetal !== null ? ovMetal : 0.04;
      matOpts.clearcoat = ovClearcoat !== null ? ovClearcoat : 1.0;
      matOpts.clearcoatRoughness = Math.max(0.02, matOpts.roughness * 0.6);
      matOpts.reflectivity = 0.92;
      matOpts.envMapIntensity = 1.40;
    } else if (isSatin) {
      // Silk / Satin Soft-Sheen Architectural Finish
      usePhysicalMat = (typeof THREE.MeshPhysicalMaterial === 'function');
      matOpts.roughness = ovRough !== null ? ovRough : 0.34;
      matOpts.metalness = ovMetal !== null ? ovMetal : 0.03;
      matOpts.clearcoat = ovClearcoat !== null ? ovClearcoat : 0.28;
      matOpts.clearcoatRoughness = 0.24;
      matOpts.envMapIntensity = 1.05;
    } else if (isWood) {
      // Natural Timber Grain with Micro Bump & Roughness Variation
      matOpts.roughness = ovRough !== null ? ovRough : 0.50;
      matOpts.metalness = ovMetal !== null ? ovMetal : 0.02;
      if (ovClearcoat !== null && ovClearcoat > 0.05 && typeof THREE.MeshPhysicalMaterial === 'function') {
        usePhysicalMat = true;
        matOpts.clearcoat = ovClearcoat;
      }
      matOpts.envMapIntensity = 0.92;

      var woodTex = swatchTex ? null : ArchitecturalRenderer.createWoodLaminateTexture(threeCol, str);
      var woodBump = ArchitecturalRenderer.createWoodGrainBumpTexture();
      if (woodTex && !matOpts.map) matOpts.map = woodTex;
      if (woodBump) {
        matOpts.bumpMap = woodBump;
        matOpts.bumpScale = 0.045;
        matOpts.roughnessMap = woodBump;
      }
    } else {
      // Velvety Architectural Matte Laminate (or user-tuned PBR matte/semi-gloss)
      var matteBump = ArchitecturalRenderer.createMatteMicroTexture ? ArchitecturalRenderer.createMatteMicroTexture() : null;
      matOpts.roughness = ovRough !== null ? ovRough : 0.62;
      matOpts.metalness = ovMetal !== null ? ovMetal : 0.02;
      if (ovClearcoat !== null && ovClearcoat > 0.05 && typeof THREE.MeshPhysicalMaterial === 'function') {
        usePhysicalMat = true;
        matOpts.clearcoat = ovClearcoat;
      } else if (ovRough !== null && ovRough < 0.22 && typeof THREE.MeshPhysicalMaterial === 'function') {
        usePhysicalMat = true;
        matOpts.clearcoat = 0.75;
        matOpts.clearcoatRoughness = Math.max(0.03, ovRough * 0.7);
      }
      matOpts.envMapIntensity = 0.90;
      if (matteBump) {
        matOpts.bumpMap = matteBump;
        matOpts.bumpScale = 0.008;
      }
    }

    var pbrMat = usePhysicalMat ? new THREE.MeshPhysicalMaterial(matOpts) : new THREE.MeshStandardMaterial(matOpts);
    pbrMat.userData = pbrMat.userData || {};
    pbrMat.userData.isSharedCachedMaterial = true;
    ArchitecturalRenderer._laminateMatCache[cacheKey] = pbrMat;
    return pbrMat;
  };

  ArchitecturalRenderer._handleMatCache = ArchitecturalRenderer._handleMatCache || {};
  ArchitecturalRenderer.getHandleMaterial = function (hFinish) {
    var fin = String(hFinish || 'black').toLowerCase();
    if (ArchitecturalRenderer._handleMatCache[fin]) {
      return ArchitecturalRenderer._handleMatCache[fin];
    }
    var MatClass = (typeof THREE !== 'undefined' && typeof THREE.MeshPhysicalMaterial === 'function') ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;

    var hMat;
    if (fin.indexOf('chrome') !== -1) {
      hMat = new MatClass({
        color: 0xE2E8F0,
        roughness: 0.08,
        metalness: 0.96,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        reflectivity: 0.95,
        envMapIntensity: 1.5
      });
    } else if (fin.indexOf('nickel') !== -1 || fin.indexOf('silver') !== -1 || fin.indexOf('steel') !== -1 || fin.indexOf('stainless') !== -1 || fin === 'ss') {
      var brushedTex = ArchitecturalRenderer.createBrushedMetalTexture ? ArchitecturalRenderer.createBrushedMetalTexture() : null;
      hMat = new MatClass({
        color: 0xCBD5E1,
        roughness: 0.30,
        metalness: 0.90,
        bumpMap: brushedTex,
        bumpScale: 0.015,
        clearcoat: 0.38,
        clearcoatRoughness: 0.20,
        reflectivity: 0.84,
        envMapIntensity: 1.25
      });
    } else if (fin.indexOf('brass') !== -1 || fin.indexOf('gold') !== -1 || fin.indexOf('champagne') !== -1) {
      hMat = new MatClass({
        color: 0xD4AF37,
        roughness: 0.22,
        metalness: 0.92,
        clearcoat: 0.65,
        clearcoatRoughness: 0.15,
        reflectivity: 0.90,
        envMapIntensity: 1.3
      });
    } else if (fin.indexOf('rose') !== -1 || fin.indexOf('copper') !== -1) {
      hMat = new MatClass({
        color: 0xB76E79,
        roughness: 0.22,
        metalness: 0.92,
        clearcoat: 0.65,
        clearcoatRoughness: 0.15,
        reflectivity: 0.90,
        envMapIntensity: 1.3
      });
    } else {
      // Default: Architectural Matte Black Powder Coat
      hMat = new MatClass({
        color: 0x1A1A1A,
        roughness: 0.65,
        metalness: 0.35,
        clearcoat: 0.05,
        reflectivity: 0.30,
        envMapIntensity: 0.45
      });
    }
    hMat.userData = hMat.userData || {};
    hMat.userData.isSharedCachedMaterial = true;
    ArchitecturalRenderer._handleMatCache[fin] = hMat;
    return hMat;
  };

  ArchitecturalRenderer.applyMaterialComparison = function (targetGroup, option, comparisonPreset) {
    if (!targetGroup) return;
    option = (option || 'A').toUpperCase();

    if (option === 'A') {
      // Revert to original designer-assigned materials
      targetGroup.traverse(function (mesh) {
        if (mesh.isMesh && mesh.userData && mesh.userData._origMaterial) {
          mesh.material = mesh.userData._origMaterial;
          if (mesh.material && mesh.material.needsUpdate !== undefined) mesh.material.needsUpdate = true;
        }
      });
      return;
    }

    // Option B: Luxury Contrast Presentation Scheme
    var optBShutter = ArchitecturalRenderer.resolveLaminateMaterial(
      (comparisonPreset && comparisonPreset.shutter) || 'High Gloss Ivory',
      0xF6F2E9,
      true
    );
    var optBCarcass = ArchitecturalRenderer.resolveLaminateMaterial(
      (comparisonPreset && comparisonPreset.carcass) || 'American Walnut',
      0x463325,
      false
    );
    var MatClass = (typeof THREE.MeshPhysicalMaterial === 'function') ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
    var optBCounter = new MatClass({
      color: 0xFAFAF7, // Calacatta Honed Matte Quartz
      roughness: 0.88,
      metalness: 0.0,
      clearcoat: 0.0,
      clearcoatRoughness: 0.92,
      reflectivity: 0.15,
      envMapIntensity: 0.25
    });

    targetGroup.traverse(function (mesh) {
      if (!mesh.isMesh) return;
      if (!mesh.userData) mesh.userData = {};
      if (!mesh.userData._origMaterial) {
        mesh.userData._origMaterial = mesh.material;
      }

      var name = (mesh.name || '').toLowerCase();
      var isCounter = name.indexOf('counter') !== -1 || (mesh.parent && mesh.parent.name && mesh.parent.name.toLowerCase().indexOf('counter') !== -1);
      var isShutter = mesh.userData.isShutter || name.indexOf('shutter') !== -1 || name.indexOf('door') !== -1 || name.indexOf('drawer') !== -1;
      var isGlassOrMirror = mesh.material && (mesh.material.transparent || mesh.material.opacity < 0.9 || mesh.material.transmission > 0.5 || name.indexOf('glass') !== -1 || name.indexOf('mirror') !== -1);

      if (isGlassOrMirror) return; // preserve transparent glass & mirror

      if (isCounter) {
        mesh.material = optBCounter;
      } else if (isShutter) {
        mesh.material = optBShutter;
      } else if (mesh.userData.isFurniturePart || name.indexOf('carcass') !== -1 || name.indexOf('panel') !== -1 || name.indexOf('shelf') !== -1) {
        mesh.material = optBCarcass;
      }
      if (mesh.material && mesh.material.needsUpdate !== undefined) mesh.material.needsUpdate = true;
    });
  };

  ArchitecturalRenderer.createHandleMesh = function (handleType, handleMat, isVertical, maxLen) {
    var ht = String(handleType || 'bar').toLowerCase();
    if (ht === 'none' || ht === 'handleless' || ht === 'push' || ht === 'touch') {
      return null;
    }

    var hGroup = new THREE.Group();
    var nominalLenMap = {
      bar96: 96,
      bar128: 128,
      bar224: 224,
      bar320: 320,
      pull: 200,
      ibh8: 203,
      ibh10: 254,
      edge: 160,
      recess: 120,
      cup: 96,
      tbar: 50,
      ring: 40,
      knob: 32
    };
    var baseLen = nominalLenMap[ht] || 160;
    var len = maxLen ? Math.min(baseLen, maxLen) : Math.min(baseLen, 320);
    if (!ArchitecturalRenderer._handleGeoCache) ArchitecturalRenderer._handleGeoCache = {};
    var gCache = ArchitecturalRenderer._handleGeoCache;
    var cachedGeo = function (key, makeFn) {
      if (!gCache[key]) {
        var g = makeFn();
        if (g) {
          g.userData = g.userData || {};
          g.userData.isSharedCachedGeometry = true;
        }
        gCache[key] = g;
      }
      return gCache[key];
    };

    if (ht === 'knob') {
      var knobGeo = cachedGeo('knob', function () { return new THREE.CylinderGeometry(12, 10, 16, 16); });
      var knobMesh = new THREE.Mesh(knobGeo, handleMat);
      knobMesh.rotation.x = Math.PI / 2;
      knobMesh.position.z = 8;
      hGroup.add(knobMesh);

      var stemGeo = cachedGeo('knob_stem', function () { return new THREE.CylinderGeometry(4.5, 4.5, 8, 12); });
      var stemMesh = new THREE.Mesh(stemGeo, handleMat);
      stemMesh.rotation.x = Math.PI / 2;
      stemMesh.position.z = 2;
      hGroup.add(stemMesh);
    } else if (ht === 'tbar') {
      var barGeo = cachedGeo('tbar', function () { return new THREE.CylinderGeometry(5.5, 5.5, 50, 12); });
      var barMesh = new THREE.Mesh(barGeo, handleMat);
      if (!isVertical) barMesh.rotation.z = Math.PI / 2;
      barMesh.position.z = 15;
      hGroup.add(barMesh);

      var stemGeo2 = cachedGeo('tbar_stem', function () { return new THREE.CylinderGeometry(4.5, 4.5, 14, 12); });
      var stemMesh2 = new THREE.Mesh(stemGeo2, handleMat);
      stemMesh2.rotation.x = Math.PI / 2;
      stemMesh2.position.z = 7;
      hGroup.add(stemMesh2);
    } else if (ht === 'ring') {
      var rBaseGeo = cachedGeo('ring_base', function () { return new THREE.CylinderGeometry(9, 9, 6, 16); });
      var rBase = new THREE.Mesh(rBaseGeo, handleMat);
      rBase.rotation.x = Math.PI / 2;
      rBase.position.set(0, 12, 3);
      hGroup.add(rBase);

      var rTorusGeo = cachedGeo('ring_torus', function () { return new THREE.TorusGeometry(16, 3.5, 12, 28); });
      var rTorus = new THREE.Mesh(rTorusGeo, handleMat);
      rTorus.position.set(0, -4, 9);
      hGroup.add(rTorus);
    } else if (ht === 'recess') {
      var recW = isVertical ? 26 : Math.round(len);
      var recH = isVertical ? Math.round(len) : 26;
      var recGeo = cachedGeo('recess|' + recW + '|' + recH, function () { return new THREE.BoxGeometry(recW, recH, 6); });
      var recMesh = new THREE.Mesh(recGeo, handleMat);
      recMesh.position.z = 2;
      hGroup.add(recMesh);
    } else if (ht === 'edge') {
      var ew = isVertical ? 10 : Math.round(len);
      var eh = isVertical ? Math.round(len) : 8;
      var edgeGeo = cachedGeo('edge|' + ew + '|' + eh, function () { return new THREE.BoxGeometry(ew, eh, 22); });
      var edgeMesh = new THREE.Mesh(edgeGeo, handleMat);
      edgeMesh.position.z = 4;
      hGroup.add(edgeMesh);
    } else if (ht === 'gprof' || ht === 'gola' || ht === 'profile') {
      // G-Profile / Gola: recessed shadow channel + prominent front G-lip
      var gSpan = Math.round(maxLen ? Math.max(len, maxLen) : len * 1.5);
      var gw = isVertical ? 10 : gSpan;
      var gh = isVertical ? gSpan : 14;
      var gBackGeo = cachedGeo('gprof_back|' + gw + '|' + gh, function () { return new THREE.BoxGeometry(gw, gh, 16); });
      var gBackMesh = new THREE.Mesh(gBackGeo, handleMat);
      gBackMesh.position.z = 3;
      hGroup.add(gBackMesh);

      var gLipW = isVertical ? 16 : gSpan;
      var gLipH = isVertical ? gSpan : 8;
      var gLipGeo = cachedGeo('gprof_lip|' + gLipW + '|' + gLipH, function () { return new THREE.BoxGeometry(gLipW, gLipH, 6); });
      var gLipMesh = new THREE.Mesh(gLipGeo, handleMat);
      gLipMesh.position.set(isVertical ? 2 : 0, isVertical ? 0 : 3, 12);
      hGroup.add(gLipMesh);
    } else if (ht === 'jprof') {
      // J-Profile: sleek flush J-groove with thin recessed lip
      var jSpan = Math.round(maxLen ? Math.max(len, maxLen) : len * 1.5);
      var jw = isVertical ? 6 : jSpan;
      var jh = isVertical ? jSpan : 9;
      var jGeo = cachedGeo('jprof|' + jw + '|' + jh, function () { return new THREE.BoxGeometry(jw, jh, 12); });
      var jMesh = new THREE.Mesh(jGeo, handleMat);
      jMesh.position.z = 2;
      hGroup.add(jMesh);

      var jLipW = isVertical ? 9 : jSpan;
      var jLipH = isVertical ? jSpan : 4;
      var jLipGeo = cachedGeo('jprof_lip|' + jLipW + '|' + jLipH, function () { return new THREE.BoxGeometry(jLipW, jLipH, 4); });
      var jLipMesh = new THREE.Mesh(jLipGeo, handleMat);
      jLipMesh.position.set(isVertical ? 1 : 0, isVertical ? 0 : -2, 8);
      hGroup.add(jLipMesh);
    } else if (ht === 'cup') {
      var cupGeo = cachedGeo('cup', function () { return new THREE.CylinderGeometry(18, 18, 12, 16, 1, false, 0, Math.PI); });
      var cupMesh = new THREE.Mesh(cupGeo, handleMat);
      cupMesh.rotation.x = Math.PI / 2;
      cupMesh.rotation.z = Math.PI / 2;
      cupMesh.position.z = 6;
      hGroup.add(cupMesh);
    } else {
      // Standard Bar Pull / IBH
      var bw = isVertical ? 12 : Math.round(len);
      var bh = isVertical ? Math.round(len) : 12;
      var mainBarGeo = cachedGeo('bar|' + bw + '|' + bh, function () { return new THREE.BoxGeometry(bw, bh, 12); });
      var mainBarMesh = new THREE.Mesh(mainBarGeo, handleMat);
      mainBarMesh.position.z = 14;
      hGroup.add(mainBarMesh);

      var footGeo = cachedGeo('bar_foot', function () { return new THREE.CylinderGeometry(4, 4, 12, 10); });
      var foot1 = new THREE.Mesh(footGeo, handleMat);
      foot1.rotation.x = Math.PI / 2;
      var foot2 = new THREE.Mesh(footGeo, handleMat);
      foot2.rotation.x = Math.PI / 2;

      if (isVertical) {
        foot1.position.set(0, len * 0.38, 6);
        foot2.position.set(0, -len * 0.38, 6);
      } else {
        foot1.position.set(len * 0.38, 0, 6);
        foot2.position.set(-len * 0.38, 0, 6);
      }
      hGroup.add(foot1);
      hGroup.add(foot2);
    }

    return hGroup;
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     Build Shutter Door Front (Slab, Shaker, Aluminium Profile Glass, Fluted, Louvered, Mirror, Cane)
     ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer.createShutterDoorGroup = function (dstyle, shW, shH, shutterMat, carcassMat, opts) {
    opts = opts || {};
    var group = new THREE.Group();
    group.name = "DoorGroup";

    var ds = String(dstyle || 'slab').toLowerCase().replace(/[-_ ]/g, '');
    var isAlu = ds.indexOf('alu') !== -1 || ds.indexOf('profile') !== -1;
    var isGlass = isAlu || ds.indexOf('glass') !== -1;
    var isMirror = ds.indexOf('mirror') !== -1;
    var isShaker = ds.indexOf('shaker') !== -1 || ds.indexOf('frame') !== -1;
    var isFluted = ds.indexOf('fluted') !== -1 || ds.indexOf('reed') !== -1;
    var isLouvered = ds.indexOf('louver') !== -1;
    var isCane = ds.indexOf('cane') !== -1 || ds.indexOf('rattan') !== -1;

    if (isAlu || isGlass) {
      // 4-Piece Architectural Profile Frame with Genuine Hollow Center
      var frameW = isAlu ? 32 : 55; // 32mm sleek aluminium profile or 55mm wood frame
      var frameT = 18;
      var frameMat;
      if (isAlu) {
        var aluHex = 0x1E2024;
        var pCol = String(opts.profileColor || opts.frameFin || 'black').toLowerCase();
        if (pCol.indexOf('champagne') !== -1 || pCol.indexOf('brass') !== -1 || pCol.indexOf('gold') !== -1) aluHex = 0xC5A059;
        else if (pCol.indexOf('nickel') !== -1 || pCol.indexOf('silver') !== -1 || pCol.indexOf('grey') !== -1) aluHex = 0x94A3B8;
        else if (pCol.indexOf('white') !== -1) aluHex = 0xF1F5F9;
        frameMat = new THREE.MeshStandardMaterial({ color: aluHex, metalness: 0.85, roughness: 0.22 });
      } else {
        frameMat = shutterMat || carcassMat;
      }

      // Left Stile
      var leftStile = new THREE.Mesh(new THREE.BoxGeometry(frameW, shH, frameT), frameMat);
      leftStile.position.set(-shW / 2 + frameW / 2, 0, 0);
      leftStile.castShadow = true; leftStile.receiveShadow = true;
      group.add(leftStile);

      // Right Stile
      var rightStile = new THREE.Mesh(new THREE.BoxGeometry(frameW, shH, frameT), frameMat);
      rightStile.position.set(shW / 2 - frameW / 2, 0, 0);
      rightStile.castShadow = true; rightStile.receiveShadow = true;
      group.add(rightStile);

      // Top Rail
      var innerW = Math.max(10, shW - 2 * frameW);
      var topRail = new THREE.Mesh(new THREE.BoxGeometry(innerW, frameW, frameT), frameMat);
      topRail.position.set(0, shH / 2 - frameW / 2, 0);
      topRail.castShadow = true; topRail.receiveShadow = true;
      group.add(topRail);

      // Bottom Rail
      var botRail = new THREE.Mesh(new THREE.BoxGeometry(innerW, frameW, frameT), frameMat);
      botRail.position.set(0, -shH / 2 + frameW / 2, 0);
      botRail.castShadow = true; botRail.receiveShadow = true;
      group.add(botRail);

      // Center Glass Pane: Genuine transparent architectural glass!
      var glassTintHex = 0xCCE7F8;
      var gTint = String(opts.glassTint || 'clear').toLowerCase();
      if (gTint.indexOf('bronze') !== -1) glassTintHex = 0xC79D6B;
      else if (gTint.indexOf('grey') !== -1 || gTint.indexOf('smoke') !== -1) glassTintHex = 0x64748B;
      else if (gTint.indexOf('frost') !== -1) glassTintHex = 0xE2E8F0;

      // Single-pass transparent glass avoids Three.js multi-pass transmission overhead during live 2D<->3D & orbiting
      var glassMat = (typeof THREE.MeshPhysicalMaterial === 'function') ?
        new THREE.MeshPhysicalMaterial({
          color: glassTintHex,
          transparent: true,
          opacity: (gTint.indexOf('frost') !== -1) ? 0.65 : 0.26,
          roughness: (gTint.indexOf('frost') !== -1) ? 0.35 : 0.05,
          metalness: 0.08,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          reflectivity: 0.85,
          envMapIntensity: 1.35,
          depthWrite: false
        }) :
        new THREE.MeshStandardMaterial({
          color: glassTintHex,
          transparent: true,
          opacity: 0.36,
          roughness: 0.08,
          metalness: 0.1,
          depthWrite: false
        });

      var glassPane = new THREE.Mesh(new THREE.BoxGeometry(shW - 2 * frameW + 12, shH - 2 * frameW + 12, 4), glassMat);
      glassPane.position.set(0, 0, 0);
      glassPane.castShadow = false; glassPane.receiveShadow = true;
      group.add(glassPane);
    } else if (isMirror) {
      // Mirror Front: Ultra-high reflectivity mirror with thin border
      var mirrorMat = (typeof THREE.MeshPhysicalMaterial === 'function') ?
        new THREE.MeshPhysicalMaterial({
          color: 0xF8FAFC,
          metalness: 0.98,
          roughness: 0.02,
          clearcoat: 1.0,
          clearcoatRoughness: 0.02,
          reflectivity: 0.98,
          envMapIntensity: 1.6
        }) :
        new THREE.MeshStandardMaterial({
          color: 0xF1F5F9,
          metalness: 0.98,
          roughness: 0.02
        });
      var mMesh = new THREE.Mesh(new THREE.BoxGeometry(shW, shH, 18), mirrorMat);
      mMesh.castShadow = true; mMesh.receiveShadow = true;
      group.add(mMesh);
    } else if (isShaker) {
      // Shaker 5-Piece Construction with recessed panel
      var sStileW = 65;
      var sFrameT = 18;
      var slStile = new THREE.Mesh(new THREE.BoxGeometry(sStileW, shH, sFrameT), shutterMat);
      slStile.position.set(-shW / 2 + sStileW / 2, 0, 0);
      slStile.castShadow = true; group.add(slStile);

      var srStile = new THREE.Mesh(new THREE.BoxGeometry(sStileW, shH, sFrameT), shutterMat);
      srStile.position.set(shW / 2 - sStileW / 2, 0, 0);
      srStile.castShadow = true; group.add(srStile);

      var sInnerW = Math.max(10, shW - 2 * sStileW);
      var sTopRail = new THREE.Mesh(new THREE.BoxGeometry(sInnerW, sStileW, sFrameT), shutterMat);
      sTopRail.position.set(0, shH / 2 - sStileW / 2, 0);
      sTopRail.castShadow = true; group.add(sTopRail);

      var sBotRail = new THREE.Mesh(new THREE.BoxGeometry(sInnerW, sStileW, sFrameT), shutterMat);
      sBotRail.position.set(0, -shH / 2 + sStileW / 2, 0);
      sBotRail.castShadow = true; group.add(sBotRail);

      var sCenter = new THREE.Mesh(new THREE.BoxGeometry(sInnerW, Math.max(10, shH - 2 * sStileW), 8), shutterMat);
      sCenter.position.set(0, 0, -4);
      sCenter.castShadow = true; sCenter.receiveShadow = true;
      group.add(sCenter);
    } else if (isFluted) {
      // Fluted / Reeded Front: Base panel with vertical 3D reeds
      var flBase = new THREE.Mesh(new THREE.BoxGeometry(shW, shH, 14), shutterMat);
      flBase.position.set(0, 0, -2);
      flBase.castShadow = true; flBase.receiveShadow = true;
      group.add(flBase);

      var reedStep = 22;
      var numReeds = Math.max(2, Math.floor((shW - 12) / reedStep));
      var reedStartX = -((numReeds - 1) * reedStep) / 2;
      var reedGeo = new THREE.CylinderGeometry(7, 7, Math.max(10, shH - 8), 12);
      for (var rf = 0; rf < numReeds; rf++) {
        var reedMesh = new THREE.Mesh(reedGeo, shutterMat);
        reedMesh.position.set(reedStartX + rf * reedStep, 0, 7);
        reedMesh.castShadow = true;
        group.add(reedMesh);
      }
    } else if (isLouvered) {
      // Louvered Slats
      var lStileW = 55;
      var lLeft = new THREE.Mesh(new THREE.BoxGeometry(lStileW, shH, 18), shutterMat);
      lLeft.position.set(-shW / 2 + lStileW / 2, 0, 0);
      group.add(lLeft);
      var lRight = new THREE.Mesh(new THREE.BoxGeometry(lStileW, shH, 18), shutterMat);
      lRight.position.set(shW / 2 - lStileW / 2, 0, 0);
      group.add(lRight);
      var lInnerW = Math.max(10, shW - 2 * lStileW);
      var lTop = new THREE.Mesh(new THREE.BoxGeometry(lInnerW, lStileW, 18), shutterMat);
      lTop.position.set(0, shH / 2 - lStileW / 2, 0);
      group.add(lTop);
      var lBot = new THREE.Mesh(new THREE.BoxGeometry(lInnerW, lStileW, 18), shutterMat);
      lBot.position.set(0, -shH / 2 + lStileW / 2, 0);
      group.add(lBot);

      var lH = Math.max(10, shH - 2 * lStileW);
      var slatPitch = 38;
      var numSlats = Math.max(1, Math.floor(lH / slatPitch));
      var slatStartY = -((numSlats - 1) * slatPitch) / 2;
      var slatGeo = new THREE.BoxGeometry(lInnerW - 2, 28, 6);
      for (var ls = 0; ls < numSlats; ls++) {
        var slatMesh = new THREE.Mesh(slatGeo, shutterMat);
        slatMesh.position.set(0, slatStartY + ls * slatPitch, 0);
        slatMesh.rotation.x = -Math.PI / 6;
        group.add(slatMesh);
      }
    } else {
      // Slab / Flat Monolithic Door
      var slbMesh = new THREE.Mesh(new THREE.BoxGeometry(shW, shH, 18), shutterMat);
      slbMesh.castShadow = true; slbMesh.receiveShadow = true;
      group.add(slbMesh);
    }

    return group;
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     Photorealistic 3D SketchUp GLTF Decor Loader & Asset Cache
     Loads textured .glb models converted from native Trimble SketchUp (.skp)
     ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer._gltfCache = ArchitecturalRenderer._gltfCache || {};
  ArchitecturalRenderer._gltfPending = ArchitecturalRenderer._gltfPending || {};

  // Strip stray SketchUp scale-figure people (even when named on parent Group nodes!), floating Image# billboards, cameras, and distant outlier components
  ArchitecturalRenderer.cleanGLBScene = function (rootObj) {
    if (!rootObj || typeof THREE === 'undefined') return rootObj;
    var strayRegex = /(__|^)(derrick|steve|chris|sophie|sang|lisanne|stacy|helen|marc|laura|heather|ty|nirvana|josh|susan|bryce|marcus|lauren|niraj|tiffany|skp_camera|camera|image#\d+)(__|_|\b)/i;
    var strayNodes = [];
    var meshInfos = [];
    rootObj.updateMatrixWorld(true);

    function hasStrayAncestorName(node) {
      var cur = node;
      while (cur && cur !== rootObj) {
        if (cur.name && strayRegex.test(cur.name)) return true;
        cur = cur.parent;
      }
      return false;
    }

    rootObj.traverse(function (child) {
      if (child.isMesh && child.geometry && child.visible !== false) {
        if (hasStrayAncestorName(child)) {
          strayNodes.push(child);
        } else {
          var mb = new THREE.Box3().setFromObject(child);
          if (!mb.isEmpty()) {
            var ms = new THREE.Vector3();
            var mc = new THREE.Vector3();
            mb.getSize(ms);
            mb.getCenter(mc);
            var diag = ms.length();
            if (isFinite(diag) && diag > 1e-6) {
              var vol = Math.max(1e-9, ms.x * ms.y * ms.z);
              meshInfos.push({ mesh: child, box: mb, size: ms, center: mc, diag: diag, vol: vol });
            }
          }
        }
      }
    });
    if (meshInfos.length > 0 && strayNodes.length > 0) {
      strayNodes.forEach(function (n) {
        if (n.parent) n.parent.remove(n);
      });
    }
    // Remove distant outlier components (e.g. stray swatch / origin marker / wall piece meters away from main furniture cluster)
    if (meshInfos.length >= 2) {
      var sortedByDiag = meshInfos.slice().sort(function (a, b) { return b.diag - a.diag; });
      var primary = sortedByDiag[0];
      var coreBox = primary.box.clone();
      for (var pass = 0; pass < 2; pass++) {
        var coreCenter = new THREE.Vector3();
        var coreSize = new THREE.Vector3();
        coreBox.getCenter(coreCenter);
        coreBox.getSize(coreSize);
        var coreSpan = Math.max(coreSize.x, coreSize.y, coreSize.z, primary.diag, 1e-4);
        for (var mi = 0; mi < meshInfos.length; mi++) {
          var inf = meshInfos[mi];
          if (inf.center.distanceTo(coreCenter) <= coreSpan * 1.85 || inf.diag >= primary.diag * 0.35) {
            coreBox.union(inf.box);
          }
        }
      }
      var finalCenter = new THREE.Vector3();
      var finalSize = new THREE.Vector3();
      coreBox.getCenter(finalCenter);
      coreBox.getSize(finalSize);
      var finalSpan = Math.max(finalSize.x, finalSize.y, finalSize.z, 1e-4);
      var keptCount = 0;
      var outliers = [];
      meshInfos.forEach(function (info) {
        if (info.center.distanceTo(finalCenter) > finalSpan * 1.75 && info.diag < primary.diag * 0.35) {
          outliers.push(info.mesh);
        } else {
          keptCount++;
        }
      });
      if (keptCount > 0 && outliers.length > 0) {
        outliers.forEach(function (m) {
          if (m.parent) m.parent.remove(m);
        });
      }
    }
    rootObj.updateMatrixWorld(true);
    return rootObj;
  };

  // Measure real-world W x H x D (in mm) from a cleaned GLB scene with accurate unit detection
  ArchitecturalRenderer.measureCleanGLB = function (sourceScene, unitOverride, gltfJson) {
    if (!sourceScene || typeof THREE === 'undefined') return null;
    var clone = sourceScene.clone(true);
    ArchitecturalRenderer.cleanGLBScene(clone);
    clone.updateMatrixWorld(true);
    var bbox = new THREE.Box3().setFromObject(clone);
    var size = new THREE.Vector3();
    bbox.getSize(size);
    var maxDim = Math.max(size.x, size.y, size.z);
    if (!isFinite(maxDim) || maxDim <= 1e-6) return null;

    var scale = 1;
    var unitLabel = 'mm';
    var u = String(unitOverride || 'auto').toLowerCase();
    if (u === 'm' || u === 'meters') {
      scale = 1000; unitLabel = 'meters';
    } else if (u === 'cm' || u === 'centimeters') {
      scale = 10; unitLabel = 'cm';
    } else if (u === 'in' || u === 'inches') {
      scale = 25.4; unitLabel = 'inches';
    } else if (u === 'mm' || u === 'millimeters') {
      scale = 1; unitLabel = 'mm';
    } else {
      var gen = (gltfJson && gltfJson.asset && String(gltfJson.asset.generator || '').toLowerCase()) || '';
      var extrasUnit = (gltfJson && gltfJson.asset && gltfJson.asset.extras && String(gltfJson.asset.extras.units || '').toLowerCase()) || '';
      if (extrasUnit === 'mm' || gen.indexOf('openskp') !== -1) {
        scale = 1; unitLabel = 'mm (SketchUp)';
      } else if (extrasUnit === 'cm') {
        scale = 10; unitLabel = 'cm';
      } else if (extrasUnit === 'in' || extrasUnit === 'inches') {
        scale = 25.4; unitLabel = 'inches';
      } else if (extrasUnit === 'm' || extrasUnit === 'meters') {
        scale = 1000; unitLabel = 'meters';
      } else if (maxDim > 0.005 && maxDim <= 12) {
        // glTF 2.0 standard: 1 unit = 1 meter
        scale = 1000; unitLabel = 'meters (glTF standard)';
      } else if (maxDim > 12 && maxDim <= 96 && gen.indexOf('sketchup') !== -1) {
        scale = 25.4; unitLabel = 'inches (SketchUp auto)';
      } else if (maxDim > 12 && maxDim < 260) {
        scale = 10; unitLabel = 'cm (auto)';
      } else if (maxDim > 150000) {
        scale = 0.001; unitLabel = 'scaled (µm auto)';
      } else if (maxDim > 18000) {
        scale = 0.1; unitLabel = 'scaled (0.1mm auto)';
      } else {
        scale = 1; unitLabel = 'mm (auto)';
      }
    }

    var clampMm = function (v) { return Math.max(10, Math.min(15000, Math.round(v))); };
    return {
      wMm: clampMm(size.x * scale),
      hMm: clampMm(size.y * scale),
      dMm: clampMm(size.z * scale),
      rawSize: { x: size.x, y: size.y, z: size.z },
      scaleUsed: scale,
      unitLabel: unitLabel
    };
  };

  ArchitecturalRenderer.prototype.loadAndAttachGLB = function (url, parentGroup, dims, onLoaded, furn) {
    var self = this;
    if (!url || typeof THREE === 'undefined') return;

    function applyModel(sourceScene) {
      if (!parentGroup) return;
      var ph = parentGroup.getObjectByName('__decor_placeholder__');
      if (ph) parentGroup.remove(ph);

      // Deep clone the cached scene & strip stray SketchUp figures / distant specks
      var model = sourceScene.clone(true);
      model.name = '__decor_model__';
      ArchitecturalRenderer.cleanGLBScene(model);

      // Compute clean bounding box
      var bbox = new THREE.Box3().setFromObject(model);
      var size = new THREE.Vector3();
      bbox.getSize(size);

      // Auto-align 90deg Y-rotation if elongated GLB footprint is swapped relative to target dims (W vs D)
      if (dims && dims.W > 10 && dims.D > 10 && size.x > 0.001 && size.z > 0.001) {
        var rawAspect = Math.max(size.x, size.z) / Math.min(size.x, size.z);
        var tgtAspect = Math.max(dims.W, dims.D) / Math.min(dims.W, dims.D);
        if (rawAspect > 1.25 && tgtAspect > 1.25) {
          var err0 = Math.max((dims.W / size.x) / (dims.D / size.z), (dims.D / size.z) / (dims.W / size.x));
          var err90 = Math.max((dims.W / size.z) / (dims.D / size.x), (dims.D / size.x) / (dims.W / size.z));
          if (err90 * 1.45 < err0) {
            model.rotation.y = Math.PI / 2;
            model.updateMatrixWorld(true);
            bbox = new THREE.Box3().setFromObject(model);
            bbox.getSize(size);
          }
        }
      }

      var center = new THREE.Vector3();
      bbox.getCenter(center);

      var wrapper = new THREE.Group();
      wrapper.name = '__decor_wrapper__';

      // Center horizontally, ground bottom cleanly to 0
      model.position.set(-center.x, -bbox.min.y, -center.z);

      // Enable realistic PBR shadows, sRGB texture sharpness, and surface-aware shading
      model.traverse(function (child) {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          child.userData = child.userData || {};
          child.userData.isGltfMesh = true;
          if (child.geometry && child.geometry.attributes && !child.geometry.attributes.normal && typeof child.geometry.computeVertexNormals === 'function') {
            child.geometry.computeVertexNormals();
          }
          if (child.material) {
            var mats = Array.isArray(child.material) ? child.material : [child.material];
            for (var mi = 0; mi < mats.length; mi++) {
              var m = mats[mi];
              if (!m) continue;
              // Upgrade legacy SketchUp Phong/Lambert/non-emissive Basic materials to PBR MeshStandardMaterial
              if (!m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial && (m.isMeshPhongMaterial || m.isMeshLambertMaterial || m.isMeshBasicMaterial)) {
                var std = new THREE.MeshStandardMaterial({
                  color: m.color ? m.color.clone() : 0xffffff,
                  map: m.map || null,
                  bumpMap: m.bumpMap || null,
                  normalMap: m.normalMap || null,
                  roughnessMap: m.roughnessMap || null,
                  transparent: !!m.transparent,
                  opacity: (m.opacity !== undefined ? m.opacity : 1),
                  alphaTest: m.alphaTest || 0,
                  roughness: (m.shininess !== undefined) ? Math.max(0.15, Math.min(0.88, 1 - m.shininess / 120)) : 0.58,
                  metalness: 0.05
                });
                std.name = m.name || '';
                m = std;
                if (Array.isArray(child.material)) child.material[mi] = m;
                else child.material = m;
              }
              if (m.map) {
                if (typeof THREE.sRGBEncoding !== 'undefined' && m.map.encoding !== THREE.sRGBEncoding) {
                  m.map.encoding = THREE.sRGBEncoding;
                }
                m.map.anisotropy = Math.max(m.map.anisotropy || 1, 4);
                m.map.needsUpdate = true;
              }
              if (m.emissiveMap && typeof THREE.sRGBEncoding !== 'undefined') {
                m.emissiveMap.encoding = THREE.sRGBEncoding;
              }
              if (!m.transparent && m.opacity >= 0.99) {
                m.side = THREE.FrontSide;
              } else {
                m.side = THREE.DoubleSide;
              }
              if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) {
                var matName = String(m.name || child.name || '').toLowerCase();
                var isMetal = (m.metalness > 0.45) || /chrome|steel|brass|gold|iron|alum|metal|silver|copper|nickel/.test(matName);
                var isGlass = ((m.transparent && m.opacity < 0.92) || /glass|mirror|screen|crystal|lens|water/.test(matName));
                var isSoftFabric = /fabric|cloth|velvet|linen|boucle|cushion|pillow|rug|carpet|sofa|mattress|curtain|leaf|leaves|foliage/.test(matName);
                if (isGlass) {
                  m.roughness = Math.min(Math.max(m.roughness || 0.06, 0.03), 0.18);
                  m.envMapIntensity = 1.45;
                } else if (isMetal) {
                  m.roughness = Math.min(Math.max(m.roughness || 0.22, 0.08), 0.45);
                  m.metalness = Math.min(Math.max(m.metalness || 0.85, 0.72), 0.98);
                  m.envMapIntensity = 1.35;
                } else if (isSoftFabric) {
                  m.roughness = Math.min(Math.max(m.roughness || 0.84, 0.68), 0.94);
                  m.metalness = Math.min(m.metalness || 0, 0.08);
                  m.envMapIntensity = 0.62;
                } else {
                  m.roughness = Math.min(Math.max(m.roughness !== undefined ? m.roughness : 0.55, 0.16), 0.86);
                  m.metalness = Math.min(Math.max(m.metalness || 0.0, 0.0), 0.92);
                  m.envMapIntensity = 0.95;
                }
                m.needsUpdate = true;
              }
            }
          }
        }
      });

      // Exact W x H x D scaling: since outliers & scale-figures are stripped, fit directly to W x H x D so nothing shrinks inside its box
      if (dims && dims.W > 0 && dims.H > 0 && dims.D > 0 && size.x > 0.0001 && size.y > 0.0001 && size.z > 0.0001) {
        var sx = dims.W / size.x;
        var sy = dims.H / size.y;
        var sz = dims.D / size.z;
        wrapper.scale.set(sx, sy, sz);
      }

      wrapper.add(model);
      parentGroup.add(wrapper);

      // Ground contact shadow under floor decors
      if (typeof ArchitecturalRenderer.createContactShadowPlane === 'function') {
        var shadowW = (dims && dims.W) || size.x;
        var shadowD = (dims && dims.D) || size.z;
        var shadowPlane = ArchitecturalRenderer.createContactShadowPlane(shadowW, shadowD);
        if (shadowPlane) {
          shadowPlane.position.set(0, 1.2, 0);
          parentGroup.add(shadowPlane);
        }
      }

      if (window.__cc && window.__cc.gl) {
        if (window.__cc.gl.apply) window.__cc.gl.apply(true);
        if (window.__cc.gl.settle) window.__cc.gl.settle();
      }
      if (typeof onLoaded === 'function') onLoaded(wrapper);
    }

    var cached = ArchitecturalRenderer._gltfCache[url] || (furn && furn.id && ArchitecturalRenderer._gltfCache[furn.id]) || (furn && furn.blobUrl && ArchitecturalRenderer._gltfCache[furn.blobUrl]) || (furn && furn.modelUrl && ArchitecturalRenderer._gltfCache[furn.modelUrl]);
    if (cached) {
      applyModel(cached);
      return;
    }

    // Check IndexedDB OrbixModelDB for offline/custom uploaded model buffers
    if (window.OrbixModelDB && typeof window.OrbixModelDB.get === 'function') {
      var keysToCheck = [];
      if (furn && furn.id) keysToCheck.push(furn.id);
      if (furn && furn.modelUrl) keysToCheck.push(furn.modelUrl);
      if (url && keysToCheck.indexOf(url) === -1) keysToCheck.push(url);

      var checkIdx = 0;
      function tryNextDbKey() {
        if (checkIdx >= keysToCheck.length) return;
        var k = keysToCheck[checkIdx++];
        window.OrbixModelDB.get(k, function (buf) {
          if (buf && window.THREE && window.THREE.GLTFLoader) {
            try {
              var dbLoader = new THREE.GLTFLoader();
              dbLoader.parse(buf, '', function (gltf) {
                ArchitecturalRenderer._gltfCache[k] = gltf.scene;
                if (furn && furn.id) ArchitecturalRenderer._gltfCache[furn.id] = gltf.scene;
                if (url) ArchitecturalRenderer._gltfCache[url] = gltf.scene;
                applyModel(gltf.scene);
              });
              return;
            } catch (_) { }
          }
          tryNextDbKey();
        });
      }
      tryNextDbKey();
    }

    // Add lightweight wireframe outline placeholder instead of solid/translucent block
    var placeW = (dims && dims.W) || 600;
    var placeH = (dims && dims.H) || 800;
    var placeD = (dims && dims.D) || 600;
    var ph = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(placeW, placeH, placeD)),
      new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.35 })
    );
    ph.name = '__decor_placeholder__';
    ph.position.set(0, placeH / 2, 0);
    parentGroup.add(ph);

    if (ArchitecturalRenderer._gltfPending[url]) {
      ArchitecturalRenderer._gltfPending[url].push(applyModel);
      return;
    }
    ArchitecturalRenderer._gltfPending[url] = [applyModel];

    function doLoad() {
      if (!window.THREE || !window.THREE.GLTFLoader) {
        if (typeof window.ensureGLTFLoader === 'function') {
          window.ensureGLTFLoader(doLoad);
        } else {
          setTimeout(doLoad, 80);
        }
        return;
      }

      function recoverFailedModel() {
        var ph = parentGroup ? parentGroup.getObjectByName('__decor_placeholder__') : null;
        if (ph && parentGroup) parentGroup.remove(ph);
        delete ArchitecturalRenderer._gltfPending[url];
        // Smart recovery: If the item was a chair or has chair in name, load chair_1.glb fallback!
        var furnName = (furn && furn.name ? furn.name : '').toLowerCase();
        var isChair = (furn && furn.decorType === 'chair') || furnName.indexOf('chair') !== -1 || furnName.indexOf('seat') !== -1 || furnName.indexOf('office') !== -1;
        if (isChair && url !== 'assets/decors/chair_1.glb') {
          self.loadAndAttachGLB('assets/decors/chair_1.glb', parentGroup, dims, onLoaded, furn);
          return;
        }
        if (furnName.indexOf('table') !== -1 || furnName.indexOf('desk') !== -1 || furnName.indexOf('dining') !== -1) {
          self.loadAndAttachGLB('assets/decors/dining_table2.glb', parentGroup, dims, onLoaded, furn);
          return;
        }
        if (furnName.indexOf('sofa') !== -1 || furnName.indexOf('couch') !== -1) {
          self.loadAndAttachGLB('assets/decors/ashley_padova_3_seater_sofa.glb', parentGroup, dims, onLoaded, furn);
          return;
        }
        if (furnName.indexOf('bed') !== -1) {
          self.loadAndAttachGLB('assets/decors/cama_3.glb', parentGroup, dims, onLoaded, furn);
          return;
        }
        // Universal Smart Fallback: default to photorealistic office chair model
        self.loadAndAttachGLB('assets/decors/chair_1.glb', parentGroup, dims, onLoaded, furn);
        if (window.__cc && window.__cc.gl) {
          if (window.__cc.gl.apply) window.__cc.gl.apply(true);
          if (window.__cc.gl.settle) window.__cc.gl.settle();
        }
      }

      // Fast-path: Decode Base64 Data URL directly via fetch -> ArrayBuffer for 100% reliable local/offline parsing without atob stack limits
      if (typeof url === 'string' && url.indexOf('data:') === 0) {
        if (typeof fetch === 'function') {
          fetch(url).then(function (res) { return res.arrayBuffer(); }).then(function (buf) {
            var b64Loader = new THREE.GLTFLoader();
            b64Loader.parse(buf, '', function (gltf) {
              ArchitecturalRenderer._gltfCache[url] = gltf.scene;
              if (furn && furn.id) ArchitecturalRenderer._gltfCache[furn.id] = gltf.scene;
              var cbs = ArchitecturalRenderer._gltfPending[url] || [];
              delete ArchitecturalRenderer._gltfPending[url];
              cbs.forEach(function (cb) {
                try { cb(gltf.scene); } catch (e) { console.error(e); }
              });
              if (window.__cc && window.__cc.gl) {
                if (window.__cc.gl.apply) window.__cc.gl.apply(true);
                if (window.__cc.gl.settle) window.__cc.gl.settle();
              }
            }, function (parseErr) {
              console.warn('[Orbix 3D] Base64 GLTF parse error:', parseErr);
              recoverFailedModel();
            });
          }).catch(function (fetchErr) {
            console.warn('[Orbix 3D] Failed fetch of data URL:', fetchErr);
            recoverFailedModel();
          });
          return;
        }
      }

      // If url is a custom model ID rather than an HTTP URL, do not fire a 404 network request
      var isHttpUrl = typeof url === 'string' && (url.indexOf('http://') === 0 || url.indexOf('https://') === 0 || url.indexOf('/') === 0 || url.indexOf('assets/') === 0 || url.indexOf('blob:') === 0);
      if (!isHttpUrl) {
        recoverFailedModel();
        return;
      }

      var loader = new THREE.GLTFLoader();
      loader.load(url, function (gltf) {
        ArchitecturalRenderer._gltfCache[url] = gltf.scene;
        if (furn && furn.id) ArchitecturalRenderer._gltfCache[furn.id] = gltf.scene;
        var cbs = ArchitecturalRenderer._gltfPending[url] || [];
        delete ArchitecturalRenderer._gltfPending[url];
        cbs.forEach(function (cb) {
          try { cb(gltf.scene); } catch (e) { console.error(e); }
        });
        if (window.__cc && window.__cc.gl) {
          if (window.__cc.gl.apply) window.__cc.gl.apply(true);
          if (window.__cc.gl.settle) window.__cc.gl.settle();
        }
      }, undefined, function (err) {
        console.warn('[Orbix 3D] Failed to load decor model:', url, err);
        recoverFailedModel();
      });
    }

    doLoad();
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     Build Decor & Appliance Mesh (Excluded from Pricing)
     Renders Photorealistic Textured 3D SketchUp GLTF Models or Procedural Fallback
     ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer.prototype.buildDecorMesh = function (furn, fg, dims) {
    var cat = (furn.category || 'decor').toLowerCase();
    var name = (furn.name || '').toLowerCase();
    var id = (furn.id || '').toLowerCase();
    var code = (furn.code || furn.catalogItemId || '').toLowerCase();

    // 1. Resolve exact .glb model URL
    var glbUrl = furn.blobUrl || furn.modelUrl || furn.glbPath || null;
    if (glbUrl && typeof glbUrl === 'string' && /\.skp$/i.test(glbUrl)) {
      // Map old .skp path to new .glb model
      var base = glbUrl.replace(/^.*[\\\/]/, '').replace(/\.skp$/i, '');
      var slug = base.replace(/[\+\s\-]+/g, '_').replace(/[^\w\.]/g, '').replace(/_+/g, '_').replace(/^_|_$/g, '').toLowerCase();
      if (slug === 'chair_1' || slug === 'chair' || slug.indexOf('chair') !== -1) {
        glbUrl = 'assets/decors/chair_1.glb';
      } else {
        glbUrl = 'assets/decors/' + slug + '.glb';
      }
    }

    // 2. Lookup in window.ORBIX_DECORS_CATALOG (134 GLB + Parametric models)
    var isParametric = !!(furn.isParametric || furn.parametricType ||
      (furn.catalogItemId && /^para_/i.test(furn.catalogItemId)) ||
      (furn.id && /^para_/i.test(furn.id)));
    if (!glbUrl && typeof window !== 'undefined' && window.ORBIX_DECORS_CATALOG && Array.isArray(window.ORBIX_DECORS_CATALOG)) {
      var match = window.ORBIX_DECORS_CATALOG.find(function (d) {
        if (furn.slug && d.slug === furn.slug) return true;
        if (d.id === furn.id || d.id === furn.catalogItemId || d.id === furn.code) return true;
        if (d.name && d.name.toLowerCase() === name) return true;
        return false;
      });
      if (match) {
        if (match.isParametric) {
          isParametric = true;
        } else if (match.modelUrl) {
          glbUrl = match.modelUrl;
        }
      }
    }

    // 3. Fallback smart mapping from keywords to GLB models (ONLY for non-parametric legacy items without explicit modelUrl)
    if (!glbUrl && !isParametric) {
      if (name.indexOf('windsor') !== -1) glbUrl = 'assets/decors/bed_windsor_1.glb';
      else if (name.indexOf('cama') !== -1) glbUrl = 'assets/decors/cama_3.glb';
      else if (name.indexOf('girls') !== -1 && name.indexOf('bed') !== -1) glbUrl = 'assets/decors/girls_bed.glb';
      else if (name.indexOf('ashley') !== -1) glbUrl = 'assets/decors/ashley_padova_3_seater_sofa.glb';
      else if (name.indexOf('boucle') !== -1 || name.indexOf('ovo') !== -1) glbUrl = 'assets/decors/sofa_ovo_z_pojemnikiem_beżowa_boucle.glb';
      else if (name.indexOf('hob') !== -1 && name.indexOf('3') !== -1) glbUrl = 'assets/decors/hob_1.glb';
      else if (name.indexOf('hob') !== -1) glbUrl = 'assets/decors/hob.glb';
      else if (name.indexOf('dishwasher') !== -1) glbUrl = 'assets/decors/kitchenaid_dishwasher.glb';
      else if (name.indexOf('lamp') !== -1) glbUrl = 'assets/decors/floor_lamp.glb';
      else if (name.indexOf('jaali') !== -1) glbUrl = 'assets/decors/jaali_partition.glb';
      else if (name.indexOf('partition') !== -1) glbUrl = 'assets/decors/partition_wall.glb';
      else if (name.indexOf('vegetables') !== -1) glbUrl = 'assets/decors/vegetables.glb';
      else if (name.indexOf('teapot') !== -1) glbUrl = 'assets/decors/teapot.glb';
      else if (name.indexOf('fig') !== -1 || (name.indexOf('plant') !== -1 && name.indexOf('tall') !== -1)) glbUrl = 'assets/decors/flower_pot_12.glb';
      else if (name.indexOf('succulent') !== -1) glbUrl = 'assets/decors/succulent_decoration.glb';
      else if (name.indexOf('cutlery') !== -1) glbUrl = 'assets/decors/cutlery.glb';
      else if (name.indexOf('dining') !== -1 && name.indexOf('4') !== -1) glbUrl = 'assets/decors/dining_table_4.glb';
      else if (name.indexOf('dining') !== -1) glbUrl = 'assets/decors/dining_table2.glb';
      else if (name.indexOf('tv') !== -1 || name.indexOf('television') !== -1) glbUrl = 'assets/decors/7_mi_tv.glb';
      else if (name.indexOf('refrigerator') !== -1 || name.indexOf('fridge') !== -1) glbUrl = 'assets/decors/r7250_refrigerator_freezer_20_cubic_feet.glb';
      else if (name.indexOf('washing') !== -1 || name.indexOf('sansung') !== -1) glbUrl = 'assets/decors/maquina_de_lavar_roupas_sansung.glb';
      else if (name.indexOf('chimney') !== -1 || name.indexOf('hood') !== -1) glbUrl = 'assets/decors/chimney.glb';
      else if (name.indexOf('chair') !== -1 || furn.decorType === 'chair' || name.indexOf('seat') !== -1 || name.indexOf('office') !== -1 || name.indexOf('armchair') !== -1 || (furn.id && String(furn.id).indexOf('chair') !== -1) || (furn.original_filename && furn.original_filename.toLowerCase().indexOf('chair') !== -1)) glbUrl = 'assets/decors/chair_1.glb';
    }

    var decorType = furn.decorType || (
      (name.indexOf('sink') !== -1) ? 'sink' :
        (name.indexOf('hob') !== -1 || name.indexOf('stove') !== -1 || name.indexOf('burner') !== -1 || name.indexOf('cooktop') !== -1 || name.indexOf('component_2') !== -1) ? 'gas_hob' :
          (name.indexOf('dish') !== -1) ? 'dishwasher' :
            (name.indexOf('washing') !== -1 || name.indexOf('aeg') !== -1 || name.indexOf('laundry') !== -1) ? 'washing_machine' :
              (name.indexOf('kent') !== -1 || name.indexOf('ro') !== -1 || name.indexOf('purifier') !== -1 || name.indexOf('water') !== -1) ? 'ro_purifier' :
                (name.indexOf('dining') !== -1 || name.indexOf('1ewt') !== -1 || (name.indexOf('table') !== -1 && name.indexOf('top') === -1)) ? 'dining_table' :
                  (name.indexOf('fridge') !== -1 || name.indexOf('refrigerator') !== -1) ? 'fridge' :
                    (name.indexOf('ice') !== -1 || name.indexOf('chiller') !== -1 || name.indexOf('side box') !== -1 || name.indexOf('wine') !== -1) ? 'ice_box' :
                      (name.indexOf('plant') !== -1 || name.indexOf('pot') !== -1 || name.indexOf('tree') !== -1) ? 'plant' :
                        (name.indexOf('microwave') !== -1 || name.indexOf('oven') !== -1) ? 'microwave' :
                          (name.indexOf('chimney') !== -1 || name.indexOf('hood') !== -1) ? 'chimney' :
                            (name.indexOf('mariam') !== -1) ? 'mariam_bed' :
                              (name.indexOf('kid') !== -1 && name.indexOf('bed') !== -1) ? 'kid_bed' :
                                (name.indexOf('bed') !== -1) ? 'bed' :
                                  (name.indexOf('collection') !== -1 || name.indexOf('sectional') !== -1) ? 'sofa_collection' :
                                    (name.indexOf('sofa') !== -1 || name.indexOf('couch') !== -1) ? 'sofa' :
                                      (name.indexOf('chair') !== -1 || name.indexOf('armchair') !== -1) ? 'chair' :
                                        (name.indexOf('stool') !== -1) ? 'stool' :
                                          (name.indexOf('mirror') !== -1) ? 'mirror' :
                                            (name.indexOf('tv') !== -1) ? 'tv' : 'general'
    );

    var isWallMountedDecor = (decorType === 'chimney' || decorType === 'hood' || decorType === 'tv' ||
      decorType === 'mirror' || decorType === 'mirror_round' || decorType === 'wall_art' ||
      decorType === 'frame' || decorType === 'ro_purifier' || decorType === 'ceiling_fan' ||
      decorType === 'chandelier' || decorType === 'pendant_light' || decorType === 'wall_sconce' ||
      decorType === 'wall_clock' || decorType === 'wallpaper' || decorType === 'curtain' ||
      decorType === 'shower_glass' ||
      name.indexOf('wall art') !== -1 || name.indexOf('wall feature') !== -1 || name.indexOf('wall relief') !== -1);

    var isFloorStandingDecor = !isWallMountedDecor && (
      decorType === 'bed' || decorType === 'mariam_bed' || decorType === 'kid_bed' ||
      decorType === 'sofa' || decorType === 'sofa_collection' || decorType === 'dining_table' ||
      decorType === 'fridge' || decorType === 'washing_machine' || decorType === 'dishwasher' ||
      decorType === 'chair' || decorType === 'stool' || decorType === 'floor_lamp' ||
      decorType === 'tea_table' || decorType === 'carpet' || decorType === 'toilet' ||
      decorType === 'partition' || decorType === 'ice_box' || decorType === 'bathtub' ||
      decorType === 'tall_planter' || decorType === 'bookshelf' || decorType === 'pooja' ||
      decorType === 'shoe_rack' || decorType === 'sideboard' || decorType === 'study_table' ||
      decorType === 'dressing_table' || decorType === 'nightstand' || decorType === 'ottoman' ||
      decorType === 'laundry_basket' || decorType === 'bench' ||
      /(shoe|ottoman|pouf|bench|coffee|tea[_ ]*table|carpet|rug|toilet|wc|side[_ ]*table|nightstand|bedside|tv[_ ]*stand|pooja|mandir|planter|console|stand|rack)/i.test(name + ' ' + decorType) ||
      (dims && (parseFloat(dims.H) >= 650 || parseFloat(dims.W) >= 950 || parseFloat(dims.D) >= 700))
    );

    var isFloorOven = (name.indexOf('floor') !== -1 || furn.slug === 'oven_floor' || furn.id === 'para_oven_floor');
    var defDecorElev = (decorType === 'chimney' || decorType === 'hood') ? 1500 :
      (decorType === 'ro_purifier') ? 1200 :
        (decorType === 'microwave' && !isFloorOven) ? 1200 :
          (decorType === 'mirror') ? 800 :
            (decorType === 'sink' || decorType === 'gas_hob') ? 820 : 0;

    var hasExplicitElev = (furn.elevation !== undefined && furn.elevation !== null && furn.elevation !== '');
    var rawElev = hasExplicitElev ? parseFloat(furn.elevation) :
      ((furn.pos && furn.pos.z !== undefined && furn.pos.z !== null && furn.pos.z !== '') ? parseFloat(furn.pos.z) : defDecorElev);
    if (isNaN(rawElev)) rawElev = defDecorElev;

    // Ground floor-standing decors that were accidentally elevated by older catalog defaults or auto-snap bugs
    var elev = rawElev;
    if (isFloorStandingDecor && !furn._userElevated && (elev === 850 || elev === 820 || elev === 720 || elev >= 700)) {
      var slugL = String(furn.slug || '').toLowerCase();
      var isLegacyBadElev = (slugL === 'decor_2' || slugL === 'x1' || slugL === 'x1_1' || slugL === 'group_338' ||
        decorType === 'bed' || decorType === 'sofa' || decorType === 'chair' || decorType === 'stool' ||
        decorType === 'dining_table' || decorType === 'fridge' || decorType === 'washing_machine' ||
        decorType === 'dishwasher' || decorType === 'floor_lamp' || decorType === 'partition' ||
        decorType === 'tea_table' || decorType === 'carpet' || decorType === 'toilet' ||
        (decorType === 'plant' && dims && parseFloat(dims.H) >= 650));
      if (isLegacyBadElev) elev = 0;
    }

    // Countertop snap: ONLY small tabletop/kitchen items snap to underlying FLOOR-LEVEL base/counter units (never wall/tall units!)
    var canSnapCountertop = !isFloorStandingDecor && !isWallMountedDecor &&
      (elev === 0 || decorType === 'sink' || decorType === 'gas_hob' || decorType === 'kitchen_decor' ||
        decorType === 'coffee_maker' || decorType === 'toaster' || decorType === 'kettle' ||
        decorType === 'air_fryer' || decorType === 'wine_rack' || (decorType === 'microwave' && !isFloorOven));
    if (canSnapCountertop && this.currentPlan && Array.isArray(this.currentPlan.furniture)) {
      var Core = (typeof window !== 'undefined' && window.OrbixCore) ? window.OrbixCore : null;
      var fX = (furn.pos && furn.pos.x) || 0;
      var fY = (furn.pos && furn.pos.y) || 0;
      var matchedCounterTop = 0;
      for (var fIdx = 0; fIdx < this.currentPlan.furniture.length; fIdx++) {
        var oUnit = this.currentPlan.furniture[fIdx];
        if (!oUnit || oUnit.id === furn.id || oUnit.isDecor || oUnit.category === 'decor' || oUnit.category === 'appliance_decor') continue;
        var oElev = (oUnit.elevation !== undefined && oUnit.elevation !== null && oUnit.elevation !== '') ? parseFloat(oUnit.elevation) : 0;
        var oH = (oUnit.dimensions && oUnit.dimensions.H) ? parseFloat(oUnit.dimensions.H) : 720;
        // Strictly ignore overhead wall/loft cabinets (oElev >= 300) and tall wardrobes/units (oH > 1150)
        if (oElev >= 300 || oH < 300 || oH > 1150) continue;
        if (Core && Core.Vec2 && Core.getFurniturePolygon) {
          if (Core.Vec2.pointInPolygon({ x: fX, y: fY }, Core.getFurniturePolygon(oUnit))) {
            // Standard FM kitchen base carcass (700-740mm) has 100mm plinth + 20mm granite counter = 820mm finished top
            var oCat = String(oUnit.category || '').toLowerCase();
            var oName = String(oUnit.name || '').toLowerCase();
            var isKitchenFmBase = (oCat.indexOf('kitchen') !== -1 || /(^|\b|_|-)(fm|fcm|fbcm)($|\b|_|-|\d+)/i.test(oName));
            var unitTop = (isKitchenFmBase && oElev === 0 && oH >= 680 && oH <= 760) ? 820 : (oElev + oH);
            if (unitTop > matchedCounterTop) matchedCounterTop = unitTop;
          }
        }
      }
      if (matchedCounterTop > 0) {
        elev = matchedCounterTop;
      }
    }

    // Parametric 2D/3D Editable Decor Builder (instant 0ms, zero .skp/.glb needed)
    if ((!glbUrl || isParametric) && typeof window !== 'undefined' && window.OrbixParametricDecors && typeof window.OrbixParametricDecors.build === 'function') {
      var pPosX = (furn.pos && furn.pos.x) || 0;
      var pPosY = (furn.pos && furn.pos.y) || 0;
      fg.position.set(pPosX, elev, pPosY);
      fg.rotation.y = -(furn.rotY || 0);
      fg.visible = true;
      if (window.OrbixParametricDecors.build(furn, fg, dims)) {
        var skipContact = /(carpet|rug|curtain|wallpaper|frame|fan|sconce|pendant|chandelier|mirror|tv|clock)/i.test(name + ' ' + decorType);
        if (elev <= 50 && !skipContact && dims && dims.W > 50 && dims.D > 50 && typeof ArchitecturalRenderer.createContactShadowPlane === 'function') {
          var pShadow = ArchitecturalRenderer.createContactShadowPlane(dims.W, dims.D);
          if (pShadow) {
            pShadow.position.set(0, 1.2, 0);
            fg.add(pShadow);
          }
        }
        return fg;
      }
    }

    // If photorealistic SketchUp GLB model is available, attach it directly!
    if (glbUrl) {
      this.loadAndAttachGLB(glbUrl, fg, dims, undefined, furn);
      var posX = (furn.pos && furn.pos.x) || 0;
      var posY = (furn.pos && furn.pos.y) || 0;
      fg.position.set(posX, elev, posY);
      fg.rotation.y = -(furn.rotY || 0);
      fg.visible = true;
      return fg;
    }

    var W = dims.W, H = dims.H, D = dims.D;

    if (decorType === 'fridge') {
      var steelMat = new THREE.MeshStandardMaterial({ color: 0xD4D8DD, metalness: 0.85, roughness: 0.25 });
      var darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x24272C, metalness: 0.8, roughness: 0.35 });
      var ledMat = new THREE.MeshStandardMaterial({ color: 0x00E5FF, emissive: 0x00B0FF, emissiveIntensity: 0.8 });

      var bodyGeo = new THREE.BoxGeometry(W, H - 40, D - 30);
      var bodyMesh = new THREE.Mesh(bodyGeo, steelMat);
      bodyMesh.position.set(0, (H - 40) / 2 + 30, -15);
      bodyMesh.castShadow = true; bodyMesh.receiveShadow = true;
      fg.add(bodyMesh);

      var plinthGeo = new THREE.BoxGeometry(W - 20, 30, D - 40);
      var plinthMesh = new THREE.Mesh(plinthGeo, darkSteelMat);
      plinthMesh.position.set(0, 15, -15);
      fg.add(plinthMesh);

      if (W >= 750) {
        var doorW = (W - 6) / 2;
        var doorH = H - 50;
        var lDoorGeo = new THREE.BoxGeometry(doorW, doorH, 28);
        var rDoorGeo = new THREE.BoxGeometry(doorW, doorH, 28);
        var lDoorMesh = new THREE.Mesh(lDoorGeo, steelMat);
        var rDoorMesh = new THREE.Mesh(rDoorGeo, steelMat);
        lDoorMesh.position.set(-doorW / 2 - 1.5, doorH / 2 + 35, D / 2 - 14);
        rDoorMesh.position.set(doorW / 2 + 1.5, doorH / 2 + 35, D / 2 - 14);
        lDoorMesh.castShadow = true; rDoorMesh.castShadow = true;
        fg.add(lDoorMesh); fg.add(rDoorMesh);

        var hStripGeo = new THREE.BoxGeometry(8, doorH * 0.45, 12);
        var hStripL = new THREE.Mesh(hStripGeo, darkSteelMat);
        var hStripR = new THREE.Mesh(hStripGeo, darkSteelMat);
        hStripL.position.set(-8, doorH * 0.55 + 35, D / 2 + 2);
        hStripR.position.set(8, doorH * 0.55 + 35, D / 2 + 2);
        fg.add(hStripL); fg.add(hStripR);

        var scrGeo = new THREE.BoxGeometry(45, 75, 4);
        var scrMesh = new THREE.Mesh(scrGeo, ledMat);
        scrMesh.position.set(doorW * 0.5, doorH * 0.7 + 35, D / 2 + 1);
        fg.add(scrMesh);
      } else {
        var singleDoorGeo = new THREE.BoxGeometry(W - 4, H - 50, 28);
        var singleDoorMesh = new THREE.Mesh(singleDoorGeo, steelMat);
        singleDoorMesh.position.set(0, (H - 50) / 2 + 35, D / 2 - 14);
        singleDoorMesh.castShadow = true;
        fg.add(singleDoorMesh);

        var sHGeo = new THREE.BoxGeometry(10, (H - 50) * 0.4, 14);
        var sHMesh = new THREE.Mesh(sHGeo, darkSteelMat);
        sHMesh.position.set(W / 2 - 40, (H - 50) * 0.55 + 35, D / 2 + 2);
        fg.add(sHMesh);
      }
    } else if (decorType === 'ice_box') {
      var caseMat = new THREE.MeshStandardMaterial({ color: 0x1E2024, metalness: 0.7, roughness: 0.3 });
      var chromeMat = new THREE.MeshStandardMaterial({ color: 0xE0E0E0, metalness: 0.95, roughness: 0.1 });
      var glassMat = new THREE.MeshStandardMaterial({ color: 0x88CCEE, transparent: true, opacity: 0.38, roughness: 0.1, metalness: 0.1 });
      var blueGlowMat = new THREE.MeshStandardMaterial({ color: 0x00E5FF, emissive: 0x0077B6, emissiveIntensity: 0.6 });

      var caseGeo = new THREE.BoxGeometry(W, H, D - 15);
      var caseMesh = new THREE.Mesh(caseGeo, caseMat);
      caseMesh.position.set(0, H / 2, -7.5);
      caseMesh.castShadow = true; caseMesh.receiveShadow = true;
      fg.add(caseMesh);

      var glassGeo = new THREE.BoxGeometry(W - 40, H - 40, 10);
      var glassMesh = new THREE.Mesh(glassGeo, glassMat);
      glassMesh.position.set(0, H / 2, D / 2 - 5);
      fg.add(glassMesh);

      var frameBorderGeo = new THREE.BoxGeometry(W, H, 14);
      var frameBorderMesh = new THREE.Mesh(frameBorderGeo, caseMat);
      frameBorderMesh.position.set(0, H / 2, D / 2 - 7);
      fg.add(frameBorderMesh);

      var numShelves = Math.max(2, Math.floor(H / 220));
      for (var sh = 1; sh < numShelves; sh++) {
        var shY = (H / numShelves) * sh;
        var rackGeo = new THREE.BoxGeometry(W - 60, 6, D - 60);
        var rackMesh = new THREE.Mesh(rackGeo, chromeMat);
        rackMesh.position.set(0, shY, 0);
        fg.add(rackMesh);
      }

      var ledStripGeo = new THREE.BoxGeometry(W - 80, 8, 8);
      var ledStripMesh = new THREE.Mesh(ledStripGeo, blueGlowMat);
      ledStripMesh.position.set(0, H - 25, 0);
      fg.add(ledStripMesh);

      var hCyl = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, Math.min(260, H * 0.5), 16), chromeMat);
      hCyl.position.set(W / 2 - 25, H / 2, D / 2 + 12);
      fg.add(hCyl);
    } else if (decorType === 'plant') {
      var potR = Math.min(W, D) * 0.38;
      var potH = Math.min(H * 0.45, 450);
      var potMat = new THREE.MeshStandardMaterial({ color: 0xF3EFEA, roughness: 0.4 });
      var soilMat = new THREE.MeshStandardMaterial({ color: 0x3D2817, roughness: 0.9 });
      var leafMat1 = new THREE.MeshStandardMaterial({ color: 0x2D6A28, roughness: 0.5, side: THREE.DoubleSide });
      var leafMat2 = new THREE.MeshStandardMaterial({ color: 0x3F8A38, roughness: 0.45, side: THREE.DoubleSide });

      var potGeo = new THREE.CylinderGeometry(potR, potR * 0.78, potH, 24);
      var potMesh = new THREE.Mesh(potGeo, potMat);
      potMesh.position.set(0, potH / 2, 0);
      potMesh.castShadow = true; potMesh.receiveShadow = true;
      fg.add(potMesh);

      var soilGeo = new THREE.CylinderGeometry(potR * 0.94, potR * 0.94, 15, 24);
      var soilMesh = new THREE.Mesh(soilGeo, soilMat);
      soilMesh.position.set(0, potH - 5, 0);
      fg.add(soilMesh);

      var stemMat = new THREE.MeshStandardMaterial({ color: 0x255220, roughness: 0.7 });
      var plantH = H - potH;
      var numLeaves = 10;
      for (var lf = 0; lf < numLeaves; lf++) {
        var angle = (lf / numLeaves) * Math.PI * 2 + (lf % 2 * 0.3);
        var distFromCenter = potR * (0.35 + (lf % 3) * 0.2);
        var leafH = potH + (plantH * 0.4) + (lf / numLeaves) * (plantH * 0.55);

        var stemGeo = new THREE.CylinderGeometry(3, 4, leafH - potH, 8);
        var stemMesh = new THREE.Mesh(stemGeo, stemMat);
        stemMesh.position.set(Math.cos(angle) * distFromCenter * 0.5, potH + (leafH - potH) / 2, Math.sin(angle) * distFromCenter * 0.5);
        stemMesh.rotation.z = Math.cos(angle) * 0.15;
        stemMesh.rotation.x = Math.sin(angle) * 0.15;
        fg.add(stemMesh);

        var leafSize = Math.min(W * 0.38, 260);
        var leafGeo = new THREE.BoxGeometry(leafSize, 4, leafSize * 0.65);
        var leafMesh = new THREE.Mesh(leafGeo, (lf % 2 === 0 ? leafMat1 : leafMat2));
        leafMesh.position.set(Math.cos(angle) * (distFromCenter + leafSize * 0.4), leafH, Math.sin(angle) * (distFromCenter + leafSize * 0.4));
        leafMesh.rotation.y = angle + Math.PI / 2;
        leafMesh.rotation.x = 0.3 + (lf % 3) * 0.15;
        leafMesh.castShadow = true;
        fg.add(leafMesh);
      }
    } else if (decorType === 'microwave') {
      var ovBodyMat = new THREE.MeshStandardMaterial({ color: 0x22252A, metalness: 0.7, roughness: 0.3 });
      var ovGlassMat = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.1, metalness: 0.4 });
      var ovHandleMat = new THREE.MeshStandardMaterial({ color: 0xD0D4D9, metalness: 0.9, roughness: 0.15 });

      var ovBody = new THREE.Mesh(new THREE.BoxGeometry(W, H, D - 15), ovBodyMat);
      ovBody.position.set(0, H / 2, -7.5);
      ovBody.castShadow = true;
      fg.add(ovBody);

      var ovGlass = new THREE.Mesh(new THREE.BoxGeometry(W * 0.7, H * 0.75, 8), ovGlassMat);
      ovGlass.position.set(-W * 0.1, H / 2, D / 2 - 4);
      fg.add(ovGlass);

      var ovBar = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, W * 0.6, 16), ovHandleMat);
      ovBar.rotation.z = Math.PI / 2;
      ovBar.position.set(-W * 0.1, H * 0.82, D / 2 + 10);
      fg.add(ovBar);
    } else if (decorType === 'chimney') {
      var chSteelMat = new THREE.MeshStandardMaterial({ color: 0xD4D8DD, metalness: 0.85, roughness: 0.25 });
      var filterMat = new THREE.MeshStandardMaterial({ color: 0x60656E, metalness: 0.7, roughness: 0.5 });
      var warmLedMat = new THREE.MeshStandardMaterial({ color: 0xFFE082, emissive: 0xFFD54F, emissiveIntensity: 0.8 });

      var canopyH = Math.min(180, H * 0.3);
      var canopyGeo = new THREE.CylinderGeometry(W * 0.35, W * 0.5, canopyH, 4);
      var canopyMesh = new THREE.Mesh(canopyGeo, chSteelMat);
      canopyMesh.position.set(0, canopyH / 2, 0);
      canopyMesh.rotation.y = Math.PI / 4;
      canopyMesh.castShadow = true;
      fg.add(canopyMesh);

      var ductH = H - canopyH;
      var ductGeo = new THREE.BoxGeometry(W * 0.35, ductH, D * 0.5);
      var ductMesh = new THREE.Mesh(ductGeo, chSteelMat);
      ductMesh.position.set(0, canopyH + ductH / 2, 0);
      ductMesh.castShadow = true;
      fg.add(ductMesh);

      var filMesh = new THREE.Mesh(new THREE.BoxGeometry(W * 0.75, 4, D * 0.7), filterMat);
      filMesh.position.set(0, 2, 0);
      fg.add(filMesh);

      var spot1 = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 4, 16), warmLedMat);
      var spot2 = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 4, 16), warmLedMat);
      spot1.position.set(-W * 0.25, 1, 0);
      spot2.position.set(W * 0.25, 1, 0);
      fg.add(spot1); fg.add(spot2);
    } else if (decorType === 'tv') {
      var tvBezelMat = new THREE.MeshStandardMaterial({ color: 0x1A1C20, metalness: 0.8, roughness: 0.2 });
      var tvScreenMat = new THREE.MeshStandardMaterial({ color: 0x08090B, roughness: 0.1, metalness: 0.7 });

      var tvBezel = new THREE.Mesh(new THREE.BoxGeometry(W, H, 20), tvBezelMat);
      tvBezel.position.set(0, H / 2, 0);
      tvBezel.castShadow = true;
      fg.add(tvBezel);

      var tvScreen = new THREE.Mesh(new THREE.BoxGeometry(W - 16, H - 16, 4), tvScreenMat);
      tvScreen.position.set(0, H / 2, 10);
      fg.add(tvScreen);
    } else if (decorType === 'sofa') {
      var fabricMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
      var woodMat = new THREE.MeshStandardMaterial({ color: 0x6E4E35, roughness: 0.5 });

      var seatH = Math.min(420, H * 0.5);
      var seatGeo = new THREE.BoxGeometry(W - 80, seatH * 0.65, D - 60);
      var seatMesh = new THREE.Mesh(seatGeo, fabricMat);
      seatMesh.position.set(0, seatH * 0.65 / 2 + 100, 10);
      seatMesh.castShadow = true;
      fg.add(seatMesh);

      var backH = H - seatH;
      var backGeo = new THREE.BoxGeometry(W - 80, backH, 120);
      var backMesh = new THREE.Mesh(backGeo, fabricMat);
      backMesh.position.set(0, seatH + backH / 2, -D / 2 + 80);
      backMesh.castShadow = true;
      fg.add(backMesh);

      var armW = 40, armH = seatH + 120;
      var armL = new THREE.Mesh(new THREE.BoxGeometry(armW, armH, D), fabricMat);
      var armR = new THREE.Mesh(new THREE.BoxGeometry(armW, armH, D), fabricMat);
      armL.position.set(-W / 2 + armW / 2, armH / 2, 0);
      armR.position.set(W / 2 - armW / 2, armH / 2, 0);
      armL.castShadow = true; armR.castShadow = true;
      fg.add(armL); fg.add(armR);

      var legGeo = new THREE.CylinderGeometry(18, 12, 100, 12);
      var legOffsets = [[-W / 2 + 60, -D / 2 + 60], [W / 2 - 60, -D / 2 + 60], [-W / 2 + 60, D / 2 - 60], [W / 2 - 60, D / 2 - 60]];
      legOffsets.forEach(function (off) {
        var leg = new THREE.Mesh(legGeo, woodMat);
        leg.position.set(off[0], 50, off[1]);
        fg.add(leg);
      });
    } else if (decorType === 'sink') {
      // Kitchen Sink with Faucet & Drainboard
      var sSteelMat = new THREE.MeshStandardMaterial({ color: 0xD8DDE2, metalness: 0.9, roughness: 0.2 });
      var darkSinkMat = new THREE.MeshStandardMaterial({ color: 0x4A525D, metalness: 0.85, roughness: 0.35 });
      var chromeFaucetMat = new THREE.MeshStandardMaterial({ color: 0xF0F2F5, metalness: 0.98, roughness: 0.08 });

      var rimH = 8;
      var rimMesh = new THREE.Mesh(new THREE.BoxGeometry(W, rimH, D), sSteelMat);
      rimMesh.position.set(0, rimH / 2, 0);
      rimMesh.castShadow = true; rimMesh.receiveShadow = true;
      fg.add(rimMesh);

      var basinW = W * 0.52, basinD = D * 0.78, basinH = 190, basinX = -W * 0.2;
      var basinWallMat = new THREE.MeshStandardMaterial({ color: 0xB8C0C8, metalness: 0.88, roughness: 0.25, side: THREE.DoubleSide });

      var basinFloor = new THREE.Mesh(new THREE.BoxGeometry(basinW - 16, 6, basinD - 16), sSteelMat);
      basinFloor.position.set(basinX, -basinH + 3, 0);
      basinFloor.receiveShadow = true;
      fg.add(basinFloor);

      var bL = new THREE.Mesh(new THREE.BoxGeometry(8, basinH, basinD), basinWallMat);
      bL.position.set(basinX - basinW / 2 + 4, -basinH / 2, 0);
      var bR = new THREE.Mesh(new THREE.BoxGeometry(8, basinH, basinD), basinWallMat);
      bR.position.set(basinX + basinW / 2 - 4, -basinH / 2, 0);
      var bF = new THREE.Mesh(new THREE.BoxGeometry(basinW, basinH, 8), basinWallMat);
      bF.position.set(basinX, -basinH / 2, basinD / 2 - 4);
      var bB = new THREE.Mesh(new THREE.BoxGeometry(basinW, basinH, 8), basinWallMat);
      bB.position.set(basinX, -basinH / 2, -basinD / 2 + 4);
      fg.add(bL); fg.add(bR); fg.add(bF); fg.add(bB);

      var strainer = new THREE.Mesh(new THREE.CylinderGeometry(38, 34, 6, 24), darkSinkMat);
      strainer.position.set(basinX, -basinH + 5, 0);
      fg.add(strainer);

      var dbW = W * 0.38, dbD = D * 0.74, dbX = W * 0.26;
      for (var r = 0; r < 5; r++) {
        var ribZ = -dbD / 2 + 30 + r * ((dbD - 60) / 4);
        var rib = new THREE.Mesh(new THREE.BoxGeometry(dbW - 20, 4, 10), sSteelMat);
        rib.position.set(dbX, rimH + 1, ribZ);
        fg.add(rib);
      }

      var faucetBase = new THREE.Mesh(new THREE.CylinderGeometry(18, 22, 28, 20), chromeFaucetMat);
      faucetBase.position.set(basinX, rimH + 14, -basinD / 2 + 20);
      fg.add(faucetBase);

      var stem = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 160, 16), chromeFaucetMat);
      stem.position.set(basinX, rimH + 28 + 80, -basinD / 2 + 20);
      fg.add(stem);

      var spoutArc = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 110, 16), chromeFaucetMat);
      spoutArc.position.set(basinX, rimH + 28 + 175, -basinD / 2 + 70);
      spoutArc.rotation.x = Math.PI / 2.8;
      fg.add(spoutArc);

      var nozzle = new THREE.Mesh(new THREE.CylinderGeometry(12, 10, 26, 16), chromeFaucetMat);
      nozzle.position.set(basinX, rimH + 28 + 150, -basinD / 2 + 120);
      fg.add(nozzle);

      var handleLever = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 55, 12), chromeFaucetMat);
      handleLever.position.set(basinX + 26, rimH + 45, -basinD / 2 + 20);
      handleLever.rotation.z = Math.PI / 3;
      fg.add(handleLever);

    } else if (decorType === 'gas_hob') {
      // 2-Burner Toughened Glass Gas Hob / Stove
      var hobGlassMat = new THREE.MeshStandardMaterial({ color: 0x121417, metalness: 0.9, roughness: 0.08 });
      var hobBezelMat = new THREE.MeshStandardMaterial({ color: 0x94A3B8, metalness: 0.85, roughness: 0.25 });
      var trivetMat = new THREE.MeshStandardMaterial({ color: 0x1E2024, roughness: 0.85, metalness: 0.3 });
      var brassMat = new THREE.MeshStandardMaterial({ color: 0xD4AF37, metalness: 0.85, roughness: 0.2 });
      var knobMat = new THREE.MeshStandardMaterial({ color: 0xE2E8F0, metalness: 0.92, roughness: 0.15 });

      var chassis = new THREE.Mesh(new THREE.BoxGeometry(W - 20, 35, D - 20), hobBezelMat);
      chassis.position.set(0, -15, 0);
      fg.add(chassis);

      var glassTop = new THREE.Mesh(new THREE.BoxGeometry(W, 10, D), hobGlassMat);
      glassTop.position.set(0, 5, 0);
      glassTop.castShadow = true; glassTop.receiveShadow = true;
      fg.add(glassTop);

      [-W * 0.24, W * 0.24].forEach(function (bx) {
        var tray = new THREE.Mesh(new THREE.CylinderGeometry(72, 76, 5, 28), hobBezelMat);
        tray.position.set(bx, 11, -D * 0.04);
        fg.add(tray);

        var brassRing = new THREE.Mesh(new THREE.CylinderGeometry(46, 50, 8, 24), brassMat);
        brassRing.position.set(bx, 15, -D * 0.04);
        fg.add(brassRing);

        var burnerCap = new THREE.Mesh(new THREE.CylinderGeometry(38, 38, 6, 24), trivetMat);
        burnerCap.position.set(bx, 19, -D * 0.04);
        fg.add(burnerCap);

        var sp1 = new THREE.Mesh(new THREE.BoxGeometry(130, 12, 12), trivetMat);
        var sp2 = new THREE.Mesh(new THREE.BoxGeometry(12, 12, 130), trivetMat);
        sp1.position.set(bx, 17, -D * 0.04);
        sp2.position.set(bx, 17, -D * 0.04);
        sp1.castShadow = true; sp2.castShadow = true;
        fg.add(sp1); fg.add(sp2);
      });

      [-W * 0.14, W * 0.14].forEach(function (kx) {
        var baseRing = new THREE.Mesh(new THREE.CylinderGeometry(18, 20, 4, 20), trivetMat);
        baseRing.position.set(kx, 11, D * 0.36);
        fg.add(baseRing);

        var knob = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 14, 20), knobMat);
        knob.position.set(kx, 17, D * 0.36);
        knob.castShadow = true;
        fg.add(knob);
      });

    } else if (decorType === 'dishwasher') {
      // Under-counter Siemens Built-in Dishwasher
      var dwSteelMat = new THREE.MeshStandardMaterial({ color: 0xD0D5DB, metalness: 0.85, roughness: 0.25 });
      var dwDarkMat = new THREE.MeshStandardMaterial({ color: 0x1E2228, metalness: 0.75, roughness: 0.35 });
      var dwLedMat = new THREE.MeshStandardMaterial({ color: 0x00E5FF, emissive: 0x00B0FF, emissiveIntensity: 0.85 });

      var dwBody = new THREE.Mesh(new THREE.BoxGeometry(W, H - 90, D - 30), dwSteelMat);
      dwBody.position.set(0, (H - 90) / 2 + 90, -15);
      dwBody.castShadow = true; dwBody.receiveShadow = true;
      fg.add(dwBody);

      var dwPlinth = new THREE.Mesh(new THREE.BoxGeometry(W - 10, 90, D - 40), dwDarkMat);
      dwPlinth.position.set(0, 45, -20);
      fg.add(dwPlinth);

      var doorH = H - 190;
      var dwDoor = new THREE.Mesh(new THREE.BoxGeometry(W - 4, doorH, 24), dwSteelMat);
      dwDoor.position.set(0, 90 + doorH / 2, D / 2 - 12);
      dwDoor.castShadow = true;
      fg.add(dwDoor);

      var fasciaH = 95;
      var dwFascia = new THREE.Mesh(new THREE.BoxGeometry(W - 4, fasciaH, 26), dwDarkMat);
      dwFascia.position.set(0, H - fasciaH / 2, D / 2 - 13);
      fg.add(dwFascia);

      var dwHandle = new THREE.Mesh(new THREE.BoxGeometry(W * 0.55, 18, 14), dwSteelMat);
      dwHandle.position.set(0, H - fasciaH - 12, D / 2 - 1);
      fg.add(dwHandle);

      var dwScreen = new THREE.Mesh(new THREE.BoxGeometry(60, 24, 3), dwLedMat);
      dwScreen.position.set(0, H - fasciaH / 2, D / 2 + 1);
      fg.add(dwScreen);

    } else if (decorType === 'washing_machine') {
      // AEG Front-Loading Washing Machine
      var wmBodyMat = new THREE.MeshStandardMaterial({ color: 0xF8FAFC, metalness: 0.3, roughness: 0.2 });
      var wmSteelMat = new THREE.MeshStandardMaterial({ color: 0xC4CAD2, metalness: 0.92, roughness: 0.15 });
      var wmGlassMat = new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.1, metalness: 0.5, transparent: true, opacity: 0.75 });
      var wmLedMat = new THREE.MeshStandardMaterial({ color: 0x38BDF8, emissive: 0x0284C7, emissiveIntensity: 0.7 });

      var wmBody = new THREE.Mesh(new THREE.BoxGeometry(W, H - 40, D - 20), wmBodyMat);
      wmBody.position.set(0, (H - 40) / 2 + 40, -10);
      wmBody.castShadow = true; wmBody.receiveShadow = true;
      fg.add(wmBody);

      var wmPlinth = new THREE.Mesh(new THREE.BoxGeometry(W - 4, 40, D - 15), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 }));
      wmPlinth.position.set(0, 20, -5);
      fg.add(wmPlinth);

      var wmFascia = new THREE.Mesh(new THREE.BoxGeometry(W - 4, 110, 24), wmBodyMat);
      wmFascia.position.set(0, H - 55, D / 2 - 12);
      fg.add(wmFascia);

      var drawer = new THREE.Mesh(new THREE.BoxGeometry(W * 0.28, 70, 8), wmSteelMat);
      drawer.position.set(-W * 0.3, H - 55, D / 2 + 1);
      fg.add(drawer);

      var progKnob = new THREE.Mesh(new THREE.CylinderGeometry(26, 26, 16, 28), wmSteelMat);
      progKnob.rotation.x = Math.PI / 2;
      progKnob.position.set(0, H - 55, D / 2 + 5);
      progKnob.castShadow = true;
      fg.add(progKnob);

      var wmDisplay = new THREE.Mesh(new THREE.BoxGeometry(W * 0.28, 55, 4), wmLedMat);
      wmDisplay.position.set(W * 0.3, H - 55, D / 2 + 1);
      fg.add(wmDisplay);

      var doorCenterY = (H - 120) * 0.52 + 20;
      var doorRadius = Math.min(W * 0.34, (H - 120) * 0.44);

      var doorBezel = new THREE.Mesh(new THREE.TorusGeometry(doorRadius, 20, 16, 36), wmSteelMat);
      doorBezel.position.set(0, doorCenterY, D / 2 - 2);
      doorBezel.castShadow = true;
      fg.add(doorBezel);

      var doorGlass = new THREE.Mesh(new THREE.CylinderGeometry(doorRadius - 10, doorRadius - 10, 10, 32), wmGlassMat);
      doorGlass.rotation.x = Math.PI / 2;
      doorGlass.position.set(0, doorCenterY, D / 2 - 2);
      fg.add(doorGlass);

      var drumInterior = new THREE.Mesh(new THREE.CylinderGeometry(doorRadius * 0.72, doorRadius * 0.65, 50, 24), wmSteelMat);
      drumInterior.rotation.x = Math.PI / 2;
      drumInterior.position.set(0, doorCenterY, D / 2 - 35);
      fg.add(drumInterior);

      var latch = new THREE.Mesh(new THREE.BoxGeometry(14, 45, 12), wmSteelMat);
      latch.position.set(doorRadius - 6, doorCenterY, D / 2 + 6);
      fg.add(latch);

    } else if (decorType === 'ro_purifier') {
      // Kent Mineral RO Wall-Mounted Water Purifier
      var roWhiteMat = new THREE.MeshStandardMaterial({ color: 0xFDFDFD, roughness: 0.25, metalness: 0.1 });
      var roTankMat = new THREE.MeshStandardMaterial({ color: 0x60A5FA, transparent: true, opacity: 0.48, roughness: 0.15, metalness: 0.2 });
      var roChromeMat = new THREE.MeshStandardMaterial({ color: 0xE2E8F0, metalness: 0.95, roughness: 0.1 });
      var roFilterMat = new THREE.MeshStandardMaterial({ color: 0x3B82F6, roughness: 0.4 });

      var baseH = H * 0.42;
      var roBase = new THREE.Mesh(new THREE.BoxGeometry(W, baseH, D), roWhiteMat);
      roBase.position.set(0, baseH / 2, 0);
      roBase.castShadow = true; roBase.receiveShadow = true;
      fg.add(roBase);

      var tankH = H - baseH;
      var roTank = new THREE.Mesh(new THREE.BoxGeometry(W - 8, tankH, D - 8), roTankMat);
      roTank.position.set(0, baseH + tankH / 2, 0);
      roTank.castShadow = true;
      fg.add(roTank);

      [-W * 0.22, W * 0.22].forEach(function (fx) {
        var cyl = new THREE.Mesh(new THREE.CylinderGeometry(28, 28, tankH * 0.7, 20), roFilterMat);
        cyl.position.set(fx, baseH + tankH * 0.45, -10);
        fg.add(cyl);
      });

      var roBadge = new THREE.Mesh(new THREE.BoxGeometry(W * 0.45, 26, 4), new THREE.MeshStandardMaterial({ color: 0x1D4ED8 }));
      roBadge.position.set(0, baseH + 18, D / 2 + 1);
      fg.add(roBadge);

      var tapStem = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 30, 16), roChromeMat);
      tapStem.position.set(0, 35, D / 2 + 12);
      tapStem.rotation.x = Math.PI / 2.5;
      fg.add(tapStem);

      var tapLever = new THREE.Mesh(new THREE.BoxGeometry(10, 36, 6), roChromeMat);
      tapLever.position.set(0, 52, D / 2 + 8);
      fg.add(tapLever);

    } else if (decorType === 'dining_table') {
      // 4-Seater Dining Table Set with Chairs
      var marbleTopMat = new THREE.MeshStandardMaterial({ color: 0xF5F6F8, roughness: 0.18, metalness: 0.15 });
      var chairWoodMat = new THREE.MeshStandardMaterial({ color: 0x1E2228, roughness: 0.65, metalness: 0.2 });
      var cushionMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.88 });
      var steelLegMat = new THREE.MeshStandardMaterial({ color: 0x2D3748, metalness: 0.85, roughness: 0.3 });

      var tableTopH = 35;
      var tableH = Math.min(H, 760);
      var tableW = W * 0.82;
      var tableD = D * 0.68;

      var slab = new THREE.Mesh(new THREE.BoxGeometry(tableW, tableTopH, tableD), marbleTopMat);
      slab.position.set(0, tableH - tableTopH / 2, 0);
      slab.castShadow = true; slab.receiveShadow = true;
      fg.add(slab);

      var tLegGeo = new THREE.CylinderGeometry(20, 16, tableH - tableTopH, 16);
      [
        [-tableW / 2 + 50, -tableD / 2 + 50],
        [tableW / 2 - 50, -tableD / 2 + 50],
        [-tableW / 2 + 50, tableD / 2 - 50],
        [tableW / 2 - 50, tableD / 2 - 50]
      ].forEach(function (pos) {
        var tl = new THREE.Mesh(tLegGeo, steelLegMat);
        tl.position.set(pos[0], (tableH - tableTopH) / 2, pos[1]);
        tl.castShadow = true;
        fg.add(tl);
      });

      var vase = new THREE.Mesh(new THREE.CylinderGeometry(20, 14, 65, 18), new THREE.MeshStandardMaterial({ color: 0xE2E8F0, roughness: 0.3 }));
      vase.position.set(0, tableH + 32, 0);
      fg.add(vase);

      function addChair(cx, cz, rotY) {
        var chGroup = new THREE.Group();
        var chSeatH = 440;
        var chW = 420;
        var chD = 400;

        var seat = new THREE.Mesh(new THREE.BoxGeometry(chW, 45, chD), cushionMat);
        seat.position.set(0, chSeatH, 0);
        seat.castShadow = true;
        chGroup.add(seat);

        var backrestH = 380;
        var backrest = new THREE.Mesh(new THREE.BoxGeometry(chW - 20, backrestH, 30), cushionMat);
        backrest.position.set(0, chSeatH + backrestH / 2, -chD / 2 + 15);
        backrest.castShadow = true;
        chGroup.add(backrest);

        var legGeo = new THREE.CylinderGeometry(12, 9, chSeatH, 12);
        [[-chW / 2 + 30, -chD / 2 + 30], [chW / 2 - 30, -chD / 2 + 30], [-chW / 2 + 30, chD / 2 - 30], [chW / 2 - 30, chD / 2 - 30]].forEach(function (lp) {
          var leg = new THREE.Mesh(legGeo, chairWoodMat);
          leg.position.set(lp[0], chSeatH / 2, lp[1]);
          leg.castShadow = true;
          chGroup.add(leg);
        });

        chGroup.position.set(cx, 0, cz);
        chGroup.rotation.y = rotY;
        fg.add(chGroup);
      }

      var chairXSpacing = tableW * 0.28;
      addChair(-chairXSpacing, tableD / 2 + 190, Math.PI);
      addChair(chairXSpacing, tableD / 2 + 190, Math.PI);
      addChair(-chairXSpacing, -tableD / 2 - 190, 0);
      addChair(chairXSpacing, -tableD / 2 - 190, 0);

    } else if (decorType === 'bed' || decorType === 'master_bed' || decorType === 'mariam_bed' || decorType === 'kid_bed') {
      var isKid = (decorType === 'kid_bed');
      var isMariam = (decorType === 'mariam_bed');
      // Premium photorealistic materials
      var woodBedMat = new THREE.MeshStandardMaterial({ color: 0x3D2C20, roughness: 0.45, metalness: 0.05 });
      var upholsteredHeadboardMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.88, metalness: 0.02 });
      var tuftLineMat = new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.95 });
      var mattressMat = new THREE.MeshStandardMaterial({ color: 0xF8FAFC, roughness: 0.7 });
      var mattressPipingMat = new THREE.MeshStandardMaterial({ color: 0xE2E8F0, roughness: 0.6 });
      var duvetMat = new THREE.MeshStandardMaterial({ color: isKid ? 0x0284C7 : 0x475569, roughness: 0.82 });
      var sheetFoldMat = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: 0.65 });
      var pillowBackMat = new THREE.MeshStandardMaterial({ color: 0x64748B, roughness: 0.85 });
      var pillowMat = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: 0.75 });
      var accentPillowMat = new THREE.MeshStandardMaterial({ color: 0xD97706, roughness: 0.8 });
      var brassMat = new THREE.MeshStandardMaterial({ color: 0xD4AF37, metalness: 0.88, roughness: 0.22 });
      var lampShadeMat = new THREE.MeshStandardMaterial({ color: 0xFEF3C7, emissive: 0xFDE68A, emissiveIntensity: 0.7, roughness: 0.9 });

      // 1. Bed Platform Frame with Leg Support
      var frameH = 260;
      var frameMesh = new THREE.Mesh(new THREE.BoxGeometry(W, frameH, D), woodBedMat);
      frameMesh.position.set(0, frameH / 2, 0);
      frameMesh.castShadow = true; frameMesh.receiveShadow = true;
      frameMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
      fg.add(frameMesh);

      // Angled Tapered Legs (4 corners)
      var legGeo = new THREE.CylinderGeometry(20, 14, 120, 16);
      [
        [-W / 2 + 60, -D / 2 + 80],
        [W / 2 - 60, -D / 2 + 80],
        [-W / 2 + 60, D / 2 - 80],
        [W / 2 - 60, D / 2 - 80]
      ].forEach(function (lp) {
        var leg = new THREE.Mesh(legGeo, brassMat);
        leg.position.set(lp[0], 60, lp[1]);
        leg.castShadow = true;
        fg.add(leg);
      });

      // 2. Photorealistic Channel-Tufted Upholstered Headboard
      var headboardH = Math.max(H, 1100);
      var headboardW = W + (isMariam ? 80 : 40);
      var headboardD = 90;
      var hbBase = new THREE.Mesh(new THREE.BoxGeometry(headboardW, headboardH, headboardD), upholsteredHeadboardMat);
      hbBase.position.set(0, headboardH / 2, -D / 2 + headboardD / 2);
      hbBase.castShadow = true;
      fg.add(hbBase);

      // Vertical fluted channel tufting panels along the headboard
      var numPanels = 8;
      var pWidth = (headboardW - 20) / numPanels;
      for (var pi = 0; pi < numPanels; pi++) {
        var px = -headboardW / 2 + 10 + pWidth * pi + pWidth / 2;
        var panelGeo = new THREE.BoxGeometry(pWidth - 6, headboardH - 30, 22);
        var panelMesh = new THREE.Mesh(panelGeo, upholsteredHeadboardMat);
        panelMesh.position.set(px, headboardH / 2, -D / 2 + headboardD + 6);
        panelMesh.castShadow = true;
        fg.add(panelMesh);

        var groove = new THREE.Mesh(new THREE.BoxGeometry(4, headboardH - 20, 26), tuftLineMat);
        groove.position.set(-headboardW / 2 + 10 + pWidth * (pi + 1), headboardH / 2, -D / 2 + headboardD + 4);
        fg.add(groove);
      }

      var hbTrimTop = new THREE.Mesh(new THREE.BoxGeometry(headboardW + 8, 20, headboardD + 18), brassMat);
      hbTrimTop.position.set(0, headboardH - 10, -D / 2 + headboardD / 2 + 6);
      fg.add(hbTrimTop);

      // 3. Realistic Multi-Layer Comfort Mattress with Edge Piping
      var matH = 260;
      var matW = W - 30;
      var matD = D - 90;
      var matMesh = new THREE.Mesh(new THREE.BoxGeometry(matW, matH, matD), mattressMat);
      matMesh.position.set(0, frameH + matH / 2, 25);
      matMesh.castShadow = true; matMesh.receiveShadow = true;
      fg.add(matMesh);

      var pipeTop = new THREE.Mesh(new THREE.BoxGeometry(matW + 6, 12, matD + 6), mattressPipingMat);
      pipeTop.position.set(0, frameH + matH - 6, 25);
      fg.add(pipeTop);

      // 4. Luxury Draped Duvet / Comforter
      var duvetD = matD * 0.65;
      var duvetH = 45;
      var duvetMesh = new THREE.Mesh(new THREE.BoxGeometry(matW + 24, duvetH, duvetD), duvetMat);
      duvetMesh.position.set(0, frameH + matH + duvetH / 2, 25 + matD / 2 - duvetD / 2);
      duvetMesh.castShadow = true; duvetMesh.receiveShadow = true;
      fg.add(duvetMesh);

      // Side Drapes falling over the bed edges
      var sideDrapeGeo = new THREE.BoxGeometry(14, matH * 0.75, duvetD);
      var leftDrape = new THREE.Mesh(sideDrapeGeo, duvetMat);
      leftDrape.position.set(-matW / 2 - 10, frameH + matH - matH * 0.35, 25 + matD / 2 - duvetD / 2);
      fg.add(leftDrape);
      var rightDrape = new THREE.Mesh(sideDrapeGeo, duvetMat);
      rightDrape.position.set(matW / 2 + 10, frameH + matH - matH * 0.35, 25 + matD / 2 - duvetD / 2);
      fg.add(rightDrape);

      // Turn-down fold showing contrast white inner sheet
      var foldGeo = new THREE.BoxGeometry(matW + 18, 30, 180);
      var foldMesh = new THREE.Mesh(foldGeo, sheetFoldMat);
      foldMesh.position.set(0, frameH + matH + 15, 25 + matD / 2 - duvetD - 60);
      foldMesh.castShadow = true;
      fg.add(foldMesh);

      // 5. Layered Pillows
      if (isKid) {
        var kPillow = new THREE.Mesh(new THREE.BoxGeometry(matW * 0.72, 85, 360), pillowMat);
        kPillow.position.set(0, frameH + matH + 42, -D / 2 + 250);
        kPillow.rotation.x = 0.22;
        kPillow.castShadow = true;
        fg.add(kPillow);
      } else {
        var pW = matW * 0.42;
        [-matW * 0.23, matW * 0.23].forEach(function (px) {
          var euroPil = new THREE.Mesh(new THREE.BoxGeometry(pW, 110, 320), pillowBackMat);
          euroPil.position.set(px, frameH + matH + 65, -D / 2 + 190);
          euroPil.rotation.x = 0.35;
          euroPil.castShadow = true;
          fg.add(euroPil);
        });

        [-matW * 0.23, matW * 0.23].forEach(function (px) {
          var pil = new THREE.Mesh(new THREE.BoxGeometry(pW * 0.95, 80, 360), pillowMat);
          pil.position.set(px, frameH + matH + 40, -D / 2 + 320);
          pil.rotation.x = 0.12;
          pil.castShadow = true;
          fg.add(pil);
        });

        var accentCushion = new THREE.Mesh(new THREE.BoxGeometry(340, 180, 90), accentPillowMat);
        accentCushion.position.set(0, frameH + matH + 65, -D / 2 + 370);
        accentCushion.rotation.x = 0.25;
        accentCushion.castShadow = true;
        fg.add(accentCushion);
      }

      // 6. Nightstands & Designer Ambient Lamps for Master Bed Set
      if (isMariam || decorType === 'master_bed') {
        var nsW = 480, nsH = 460, nsD = 440;
        [-W / 2 - nsW / 2 - 15, W / 2 + nsW / 2 + 15].forEach(function (nsX) {
          var nsMesh = new THREE.Mesh(new THREE.BoxGeometry(nsW, nsH - 120, nsD), woodBedMat);
          nsMesh.position.set(nsX, (nsH - 120) / 2 + 120, -D / 2 + nsD / 2 + 40);
          nsMesh.castShadow = true; nsMesh.receiveShadow = true;
          fg.add(nsMesh);

          [
            [nsX - nsW / 2 + 40, -D / 2 + 70],
            [nsX + nsW / 2 - 40, -D / 2 + 70],
            [nsX - nsW / 2 + 40, -D / 2 + nsD],
            [nsX + nsW / 2 - 40, -D / 2 + nsD]
          ].forEach(function (nsp) {
            var nsLeg = new THREE.Mesh(new THREE.CylinderGeometry(14, 9, 120, 16), brassMat);
            nsLeg.position.set(nsp[0], 60, nsp[1]);
            nsLeg.castShadow = true;
            fg.add(nsLeg);
          });

          var drawerFace = new THREE.Mesh(new THREE.BoxGeometry(nsW - 16, (nsH - 140) / 2, 8), upholsteredHeadboardMat);
          drawerFace.position.set(nsX, 120 + (nsH - 120) * 0.72, -D / 2 + nsD + 40 + 4);
          fg.add(drawerFace);

          var pullHandle = new THREE.Mesh(new THREE.BoxGeometry(100, 12, 14), brassMat);
          pullHandle.position.set(nsX, 120 + (nsH - 120) * 0.72, -D / 2 + nsD + 40 + 12);
          fg.add(pullHandle);

          var lampZ = -D / 2 + nsD / 2 + 40;
          var lampBase = new THREE.Mesh(new THREE.CylinderGeometry(55, 65, 30, 24), brassMat);
          lampBase.position.set(nsX, nsH + 15, lampZ);
          lampBase.castShadow = true;
          fg.add(lampBase);

          var lampStem = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 140, 16), brassMat);
          lampStem.position.set(nsX, nsH + 95, lampZ);
          fg.add(lampStem);

          var shade = new THREE.Mesh(new THREE.CylinderGeometry(75, 115, 150, 24), lampShadeMat);
          shade.position.set(nsX, nsH + 175, lampZ);
          shade.castShadow = true;
          fg.add(shade);
        });
      }

    } else if (decorType === 'sofa_collection') {
      var colFabMat = new THREE.MeshStandardMaterial({ color: 0x1E3A8A, roughness: 0.85 });
      var sH = Math.min(420, H * 0.5);

      var mainW = W - 100;
      var mainSeat = new THREE.Mesh(new THREE.BoxGeometry(mainW, sH * 0.65, D * 0.6), colFabMat);
      mainSeat.position.set(0, sH * 0.65 / 2 + 80, 0);
      mainSeat.castShadow = true;
      fg.add(mainSeat);

      var backH = H - sH;
      var backM = new THREE.Mesh(new THREE.BoxGeometry(mainW, backH, 120), colFabMat);
      backM.position.set(0, sH + backH / 2, -D * 0.3 + 60);
      backM.castShadow = true;
      fg.add(backM);

      var chaiseL = new THREE.Mesh(new THREE.BoxGeometry(W * 0.35, sH * 0.65, D * 0.4), colFabMat);
      chaiseL.position.set(-mainW / 2 + W * 0.175, sH * 0.65 / 2 + 80, D * 0.3);
      chaiseL.castShadow = true;
      fg.add(chaiseL);

      var pilMat = new THREE.MeshStandardMaterial({ color: 0xF59E0B, roughness: 0.9 });
      var pil1 = new THREE.Mesh(new THREE.BoxGeometry(160, 160, 60), pilMat);
      pil1.position.set(-mainW / 2 + 120, sH + 100, -D * 0.3 + 120);
      pil1.rotation.y = 0.35;
      fg.add(pil1);

      var pil2 = new THREE.Mesh(new THREE.BoxGeometry(160, 160, 60), pilMat);
      pil2.position.set(mainW / 2 - 120, sH + 100, -D * 0.3 + 120);
      pil2.rotation.y = -0.35;
      fg.add(pil2);

    } else if (decorType === 'chair') {
      var chairFab = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 });
      var chairLegMat = new THREE.MeshStandardMaterial({ color: 0x1E293B, metalness: 0.8, roughness: 0.3 });
      var cSeatH = 420;
      var cSeatGeo = new THREE.CylinderGeometry(Math.min(W, D) * 0.44, Math.min(W, D) * 0.42, 100, 24);
      var cSeat = new THREE.Mesh(cSeatGeo, chairFab);
      cSeat.position.set(0, cSeatH, 0);
      cSeat.castShadow = true;
      fg.add(cSeat);

      var backGeo = new THREE.CylinderGeometry(Math.min(W, D) * 0.46, Math.min(W, D) * 0.46, H - cSeatH, 24, 1, true, -Math.PI * 0.75, Math.PI * 1.5);
      var backMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85, side: THREE.DoubleSide });
      var cBack = new THREE.Mesh(backGeo, backMat);
      cBack.position.set(0, cSeatH + (H - cSeatH) / 2, 0);
      cBack.castShadow = true;
      fg.add(cBack);

      var legGeo = new THREE.CylinderGeometry(14, 9, cSeatH - 50, 12);
      [[-W * 0.28, -D * 0.28], [W * 0.28, -D * 0.28], [-W * 0.28, D * 0.28], [W * 0.28, D * 0.28]].forEach(function (lPos) {
        var leg = new THREE.Mesh(legGeo, chairLegMat);
        leg.position.set(lPos[0], (cSeatH - 50) / 2, lPos[1]);
        leg.rotation.z = lPos[0] > 0 ? -0.12 : 0.12;
        leg.rotation.x = lPos[1] > 0 ? 0.12 : -0.12;
        leg.castShadow = true;
        fg.add(leg);
      });

    } else if (decorType === 'stool') {
      var stoolTopMat = new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.8 });
      var stoolLegMat = new THREE.MeshStandardMaterial({ color: 0xD4AF37, metalness: 0.85, roughness: 0.25 });
      var sR = Math.min(W, D) * 0.44;
      var sTop = new THREE.Mesh(new THREE.CylinderGeometry(sR, sR * 0.95, 60, 24), stoolTopMat);
      sTop.position.set(0, H - 30, 0);
      sTop.castShadow = true;
      fg.add(sTop);

      var legR = 10;
      var sLegGeo = new THREE.CylinderGeometry(legR, legR * 0.75, H - 60, 12);
      for (var sl = 0; sl < 4; sl++) {
        var sAng = (sl / 4) * Math.PI * 2 + Math.PI / 4;
        var sLeg = new THREE.Mesh(sLegGeo, stoolLegMat);
        sLeg.position.set(Math.cos(sAng) * sR * 0.72, (H - 60) / 2, Math.sin(sAng) * sR * 0.72);
        sLeg.castShadow = true;
        fg.add(sLeg);
      }
      var ring = new THREE.Mesh(new THREE.TorusGeometry(sR * 0.68, 6, 8, 24), stoolLegMat);
      ring.position.set(0, H * 0.35, 0);
      ring.rotation.x = Math.PI / 2;
      fg.add(ring);

    } else if (decorType === 'mirror') {
      var mirrorFrameMat = new THREE.MeshStandardMaterial({ color: 0x1E293B, metalness: 0.8, roughness: 0.3 });
      var glassReflectMat = new THREE.MeshStandardMaterial({ color: 0xF8FAFC, metalness: 0.98, roughness: 0.04 });
      var mFrame = new THREE.Mesh(new THREE.BoxGeometry(W, H, 24), mirrorFrameMat);
      mFrame.position.set(0, H / 2, 0);
      mFrame.castShadow = true;
      fg.add(mFrame);

      var mGlass = new THREE.Mesh(new THREE.BoxGeometry(W - 24, H - 24, 6), glassReflectMat);
      mGlass.position.set(0, H / 2, 10);
      fg.add(mGlass);

    } else {
      // Smart Recovery: Never leave a generic monolith rectangle box if hints exist
      if (name.indexOf('chair') !== -1 || furn.decorType === 'chair' || name.indexOf('seat') !== -1 || name.indexOf('office') !== -1 || name.indexOf('armchair') !== -1 || (furn.id && String(furn.id).indexOf('chair') !== -1)) {
        this.loadAndAttachGLB('assets/decors/chair_1.glb', fg, dims, undefined, furn);
      } else if (name.indexOf('table') !== -1 || name.indexOf('desk') !== -1 || name.indexOf('dining') !== -1) {
        this.loadAndAttachGLB('assets/decors/dining_table2.glb', fg, dims, undefined, furn);
      } else if (name.indexOf('sofa') !== -1 || name.indexOf('couch') !== -1) {
        this.loadAndAttachGLB('assets/decors/ashley_padova_3_seater_sofa.glb', fg, dims, undefined, furn);
      } else if (name.indexOf('bed') !== -1) {
        this.loadAndAttachGLB('assets/decors/cama_3.glb', fg, dims, undefined, furn);
      } else {
        // Modern styled architectural showcase stand with chamfered top instead of massive solid box
        var standH = Math.min(H, 800);
        var genMat = new THREE.MeshStandardMaterial({ color: 0x94A3B8, roughness: 0.35, metalness: 0.2 });
        var box = new THREE.Mesh(new THREE.BoxGeometry(W, standH, D), genMat);
        box.position.set(0, standH / 2, 0);
        box.castShadow = true;
        fg.add(box);

        var topBevel = new THREE.Mesh(new THREE.BoxGeometry(W + 8, 12, D + 8), new THREE.MeshStandardMaterial({ color: 0xCBD5E1, roughness: 0.25, metalness: 0.4 }));
        topBevel.position.set(0, standH + 6, 0);
        topBevel.castShadow = true;
        fg.add(topBevel);
      }
    }

    var posX = (furn.pos && furn.pos.x) || 0;
    var posY = (furn.pos && furn.pos.y) || 0;
    fg.position.set(posX, elev, posY);
    fg.rotation.y = -(furn.rotY || 0);
    fg.visible = true;

    // Add crisp solid black architectural outlines for Only Shutter units
    if (!this._furnBorderMat) {
      this._furnBorderMat = new THREE.LineBasicMaterial({ color: 0x000000 });
      this._furnBorderMat.userData = { isSharedCachedMaterial: true };
    }
    var osBorderTargets = [];
    fg.traverse(function (child) {
      if (child.isMesh && child.geometry && !child.userData.isGltfMesh && !child.userData.isFurnitureBorder) {
        if (child.material && child.material.transparent && child.material.opacity < 0.35) return;
        osBorderTargets.push(child);
      }
    });
    for (var osbi = 0; osbi < osBorderTargets.length; osbi++) {
      var osTarget = osBorderTargets[osbi];
      var osBorderGeo = new THREE.EdgesGeometry(osTarget.geometry, 25);
      var osBorderLines = new THREE.LineSegments(osBorderGeo, this._furnBorderMat);
      osBorderLines.renderOrder = 2;
      osBorderLines.userData = { isFurnitureBorder: true, furnitureId: furn && furn.id };
      osBorderLines.raycast = function () {};
      osTarget.add(osBorderLines);
    }

    return fg;
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     Build L-Shaped Corner Base Unit (Cookscape) - 900x900 Corner Module
     ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer.prototype.buildLCornerCabinetMesh = function (furn, fg, dims, carcassMat, counterMat, plinthH, bodyH, counterH, getShutterMaterial, handleType, handleMat, isBase, isKitchen) {
    var catL = (furn.category || '').toLowerCase();
    var nameL = (furn.name || '').toLowerCase();
    var isWallCorner = (catL.indexOf('loft') !== -1 || nameL.indexOf('loft') !== -1) || (!isBase && (catL.indexOf('wall') !== -1 || nameL.indexOf('wall') !== -1 || /(^|\b|_|-)(wcm|wbcm)($|\b|_|-|\d+)/i.test(nameL) || /(^|\b|_|-)(wcm|wbcm)($|\b|_|-|\d+)/i.test(furn.code || '') || /(^|\b|_|-)(wcm|wbcm)($|\b|_|-|\d+)/i.test(furn.id || ''))) || (furn.elevation >= 1000) || (furn.unitConfig && furn.unitConfig.ctype === 'kwall');
    if (isWallCorner) {
      plinthH = 0;
      counterH = 0;
      bodyH = (dims && dims.H) ? dims.H : 600;
    }
    var defLeg = isWallCorner ? 600 : 900;
    var defDepth = isWallCorner ? 300 : 550;
    var legW = (furn.unitConfig && furn.unitConfig.corner && furn.unitConfig.corner.legW) || (dims && dims.W) || defLeg;
    var legD = (furn.unitConfig && furn.unitConfig.corner && furn.unitConfig.corner.legD) || (dims && dims.D && dims.D >= 500 ? dims.D : (dims && dims.W ? dims.W : defLeg));
    var depth = (furn.unitConfig && furn.unitConfig.corner && furn.unitConfig.corner.depth) || (dims && dims.D && dims.D < legW ? dims.D : defDepth);
    var W = legW;
    var D = legD;
    var openW = W - depth;
    var openD = D - depth;

    var plinthMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.85, metalness: 0.1 });

    // 1. Plinth Base (100mm high, set back by 40mm from front faces)
    if (plinthH > 0) {
      var p1W = W - 20;
      var p1D = depth - 40;
      var p1Mesh = new THREE.Mesh(new THREE.BoxGeometry(p1W, plinthH, p1D), plinthMat);
      p1Mesh.position.set(0, plinthH / 2, -D / 2 + p1D / 2 + 10);
      p1Mesh.castShadow = true; p1Mesh.receiveShadow = true;
      p1Mesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
      fg.add(p1Mesh);

      var p2W = depth - 40;
      var p2D = openD - 10;
      var p2Mesh = new THREE.Mesh(new THREE.BoxGeometry(p2W, plinthH, p2D), plinthMat);
      p2Mesh.position.set(W / 2 - p2W / 2 - 10, plinthH / 2, -D / 2 + depth + p2D / 2);
      p2Mesh.castShadow = true; p2Mesh.receiveShadow = true;
      p2Mesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
      fg.add(p2Mesh);
    }

    // 2. Bottom Floors (18mm Carcass)
    var botY = plinthH + 9;
    var b1Mesh = new THREE.Mesh(new THREE.BoxGeometry(W, 18, depth), carcassMat);
    b1Mesh.position.set(0, botY, -D / 2 + depth / 2);
    b1Mesh.castShadow = true; b1Mesh.receiveShadow = true;
    b1Mesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(b1Mesh);

    var b2Mesh = new THREE.Mesh(new THREE.BoxGeometry(depth, 18, openD), carcassMat);
    b2Mesh.position.set(W / 2 - depth / 2, botY, -D / 2 + depth + openD / 2);
    b2Mesh.castShadow = true; b2Mesh.receiveShadow = true;
    b2Mesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(b2Mesh);

    // 3. Back Panels (18mm Carcass)
    var bk1Mesh = new THREE.Mesh(new THREE.BoxGeometry(W - 18, bodyH, 18), carcassMat);
    bk1Mesh.position.set(-9, plinthH + bodyH / 2, -D / 2 + 9);
    bk1Mesh.castShadow = true; bk1Mesh.receiveShadow = true;
    bk1Mesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(bk1Mesh);

    var bk2Mesh = new THREE.Mesh(new THREE.BoxGeometry(18, bodyH, D), carcassMat);
    bk2Mesh.position.set(W / 2 - 9, plinthH + bodyH / 2, 0);
    bk2Mesh.castShadow = true; bk2Mesh.receiveShadow = true;
    bk2Mesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(bk2Mesh);

    // 4. Outer End Panels (18mm Carcass)
    var end1Mesh = new THREE.Mesh(new THREE.BoxGeometry(18, bodyH, depth - 18), carcassMat);
    end1Mesh.position.set(-W / 2 + 9, plinthH + bodyH / 2, -D / 2 + 18 + (depth - 18) / 2);
    end1Mesh.castShadow = true; end1Mesh.receiveShadow = true;
    end1Mesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(end1Mesh);

    var end2Mesh = new THREE.Mesh(new THREE.BoxGeometry(depth - 18, bodyH, 18), carcassMat);
    end2Mesh.position.set(W / 2 - 18 - (depth - 18) / 2, plinthH + bodyH / 2, D / 2 - 9);
    end2Mesh.castShadow = true; end2Mesh.receiveShadow = true;
    end2Mesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(end2Mesh);

    // 5. Top Support Rails (18mm Carcass)
    var topY = plinthH + bodyH - 9;
    var t1Mesh = new THREE.Mesh(new THREE.BoxGeometry(W, 18, depth), carcassMat);
    t1Mesh.position.set(0, topY, -D / 2 + depth / 2);
    t1Mesh.castShadow = true; t1Mesh.receiveShadow = true;
    t1Mesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(t1Mesh);

    var t2Mesh = new THREE.Mesh(new THREE.BoxGeometry(depth, 18, openD), carcassMat);
    t2Mesh.position.set(W / 2 - depth / 2, topY, -D / 2 + depth + openD / 2);
    t2Mesh.castShadow = true; t2Mesh.receiveShadow = true;
    t2Mesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(t2Mesh);

    // 6. Shelves (1 Shelf default, shelves: 1)
    var numShelves = (furn.unitConfig && furn.unitConfig.shelves !== undefined) ? parseInt(furn.unitConfig.shelves) : 1;
    for (var sh = 1; sh <= numShelves; sh++) {
      var shY = plinthH + (sh * bodyH) / (numShelves + 1);
      var s1Mesh = new THREE.Mesh(new THREE.BoxGeometry(W - 36, 18, depth - 40), carcassMat);
      s1Mesh.position.set(0, shY, -D / 2 + (depth - 40) / 2 + 18);
      s1Mesh.castShadow = true; s1Mesh.receiveShadow = true;
      s1Mesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
      fg.add(s1Mesh);

      var s2Mesh = new THREE.Mesh(new THREE.BoxGeometry(depth - 40, 18, openD - 15), carcassMat);
      s2Mesh.position.set(W / 2 - (depth - 40) / 2 - 18, shY, -D / 2 + depth + (openD - 15) / 2);
      s2Mesh.castShadow = true; s2Mesh.receiveShadow = true;
      s2Mesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
      fg.add(s2Mesh);
    }

    // 7. Countertop Stone (20mm Stone, counterH = 20)
    if (counterH > 0) {
      var cY = plinthH + bodyH + counterH / 2;
      var c1Mesh = new THREE.Mesh(new THREE.BoxGeometry(W + 20, counterH, depth + 20), counterMat);
      c1Mesh.position.set(-10, cY, -D / 2 + (depth + 20) / 2);
      c1Mesh.castShadow = true; c1Mesh.receiveShadow = true;
      c1Mesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
      fg.add(c1Mesh);

      var c2Mesh = new THREE.Mesh(new THREE.BoxGeometry(depth + 20, counterH, openD + 20), counterMat);
      c2Mesh.position.set(W / 2 - (depth + 20) / 2, cY, -D / 2 + depth + (openD + 20) / 2);
      c2Mesh.castShadow = true; c2Mesh.receiveShadow = true;
      c2Mesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
      fg.add(c2Mesh);
    }

    // 8. Doors (Two Hinged Doors meeting cleanly at Inside 90° Corner, both openable)
    var shH = bodyH - 6;
    var shutterCenterY = plinthH + 3 + shH / 2;
    var door1W = Math.max(80, openW - 22);
    var door2W = Math.max(80, openD - 22);
    var shutterMat0 = getShutterMaterial(0);
    var shutterMat1 = getShutterMaterial(1);
    var lHandleY = isWallCorner ? -shH * 0.25 : ((isBase || plinthH > 0) ? shH * 0.25 : 0);

    // Door 1 (Front Door on Left Wing Face)
    var d1LeftX = -W / 2 + 4;
    var hinge1Group = new THREE.Group();
    hinge1Group.name = "ShutterHinge_0";
    hinge1Group.position.set(d1LeftX, shutterCenterY, -D / 2 + depth + 9);
    hinge1Group.userData = { isShutterHinge: true, shutterIdx: 0, furnitureId: furn.id };

    var d1Mesh = new THREE.Mesh(new THREE.BoxGeometry(door1W, shH, 18), shutterMat0);
    d1Mesh.position.set(door1W / 2, 0, 0);
    d1Mesh.castShadow = true; d1Mesh.receiveShadow = true;
    d1Mesh.userData = { isFurniturePart: true, isShutter: true, isSliding: false, shutterIdx: 0, hingeGroup: hinge1Group, parentGroup: fg, furnitureId: furn.id };
    hinge1Group.add(d1Mesh);

    var h1Group = ArchitecturalRenderer.createHandleMesh("pull", handleMat, true, Math.min(180, shH * 0.35));
    if (h1Group) {
      h1Group.position.set(door1W - 28, lHandleY, 14);
      h1Group.userData = { isFurniturePart: true, isShutter: true, isSliding: false, shutterIdx: 0, hingeGroup: hinge1Group, parentGroup: fg, furnitureId: furn.id };
      h1Group.traverse(function (c) {
        if (c.isMesh) c.userData = { isFurniturePart: true, isShutter: true, isSliding: false, shutterIdx: 0, hingeGroup: hinge1Group, parentGroup: fg, furnitureId: furn.id };
      });
      hinge1Group.add(h1Group);
    }

    var isD1Open = !!(furn.shutterStates && furn.shutterStates[0]);
    hinge1Group.rotation.y = isD1Open ? -Math.PI * 0.55 : 0;
    fg.add(hinge1Group);

    // Door 2 (Side Door on Right Wing Face)
    var d2RightZ = D / 2 - 18;
    var hinge2Group = new THREE.Group();
    hinge2Group.name = "ShutterHinge_1";
    hinge2Group.position.set(W / 2 - depth - 9, shutterCenterY, d2RightZ);
    hinge2Group.userData = { isShutterHinge: true, shutterIdx: 1, furnitureId: furn.id };

    var d2Mesh = new THREE.Mesh(new THREE.BoxGeometry(18, shH, door2W), shutterMat1);
    d2Mesh.position.set(0, 0, -door2W / 2);
    d2Mesh.castShadow = true; d2Mesh.receiveShadow = true;
    d2Mesh.userData = { isFurniturePart: true, isShutter: true, isSliding: false, shutterIdx: 1, hingeGroup: hinge2Group, parentGroup: fg, furnitureId: furn.id };
    hinge2Group.add(d2Mesh);

    var hGroup = ArchitecturalRenderer.createHandleMesh("pull", handleMat, true, Math.min(180, shH * 0.35));
    if (hGroup) {
      hGroup.position.set(-14, lHandleY, -door2W + 28);
      hGroup.userData = { isFurniturePart: true, isShutter: true, isSliding: false, shutterIdx: 1, hingeGroup: hinge2Group, parentGroup: fg, furnitureId: furn.id };
      hGroup.traverse(function (c) {
        if (c.isMesh) c.userData = { isFurniturePart: true, isShutter: true, isSliding: false, shutterIdx: 1, hingeGroup: hinge2Group, parentGroup: fg, furnitureId: furn.id };
      });
      hinge2Group.add(hGroup);
    }

    var isD2Open = !!(furn.shutterStates && furn.shutterStates[1]);
    hinge2Group.rotation.y = isD2Open ? Math.PI * 0.55 : 0;
    fg.add(hinge2Group);

    // Position and rotate unit
    var catL = (furn.category || '').toLowerCase();
    var nameL = (furn.name || '').toLowerCase();
    var isWallCorner = (!isBase && (catL.indexOf('wall') !== -1 || nameL.indexOf('wall') !== -1 || /(^|\b|_|-)(wcm|wbcm)($|\b|_|-|\d+)/i.test(nameL))) || (furn.elevation >= 1000) || (furn.unitConfig && furn.unitConfig.ctype === 'kwall');
    var defElevCorner = isWallCorner ? 1500 : 0;
    var elev = (furn.elevation !== undefined && furn.elevation !== null && furn.elevation !== '') ?
      parseFloat(furn.elevation) :
      ((furn.pos && furn.pos.z !== undefined && furn.pos.z !== null && furn.pos.z !== 0) ?
        parseFloat(furn.pos.z) : defElevCorner);
    var posX = (furn.pos && furn.pos.x) || 0;
    var posY = (furn.pos && furn.pos.y) || 0;
    fg.position.set(posX, elev, posY);
    fg.rotation.y = -(furn.rotY || 0);
    fg.visible = true;

    return fg;
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     Build Architectural Wall Panel / Back Panel (pnl-back / wall_paneling)
     Mounts flush against the wall with exact beveling, NO internal carcass box
     ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer.prototype.buildWallPanelMesh = function (furn, fg, dims, carcassMat) {
    var W = dims.W;
    var H = dims.H;
    var D = Math.max(12, dims.D || 18);

    // Use configured laminate finish for decorative wall panels & ledges
    var panelMat = carcassMat;
    var fin = (furn.materials && furn.materials.carcass && furn.materials.carcass.finish) ||
      (furn.materials && furn.materials.shutter && furn.materials.shutter.finish) ||
      (furn.unitConfig && (furn.unitConfig.shutterCol || furn.unitConfig.carcass));
    if (fin && fin !== 'none' && fin !== 'Absolute White') {
      panelMat = ArchitecturalRenderer.resolveLaminateMaterial(fin, 0x6E4E35);
    }

    var panelGeo = new THREE.BoxGeometry(W, H, D);
    var panelMesh = new THREE.Mesh(panelGeo, panelMat);
    // Center at z = 0 to match 2D plan center! In 2D, unit rectangle is centered at furn.pos.
    panelMesh.position.set(0, H / 2, 0);
    panelMesh.castShadow = true; panelMesh.receiveShadow = true;
    panelMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(panelMesh);

    var elev = (furn.elevation !== undefined && furn.elevation !== null && furn.elevation !== '') ?
      parseFloat(furn.elevation) :
      ((furn.pos && furn.pos.z !== undefined && furn.pos.z !== null && furn.pos.z !== 0) ?
        parseFloat(furn.pos.z) : 0);
    var posX = (furn.pos && furn.pos.x) || 0;
    var posY = (furn.pos && furn.pos.y) || 0;
    fg.position.set(posX, elev, posY);
    fg.rotation.y = -(furn.rotY || 0);
    fg.visible = true;

    // Add crisp solid black architectural outlines for Only Shutter units
    if (!this._furnBorderMat) {
      this._furnBorderMat = new THREE.LineBasicMaterial({ color: 0x000000 });
      this._furnBorderMat.userData = { isSharedCachedMaterial: true };
    }
    var osBorderTargets = [];
    fg.traverse(function (child) {
      if (child.isMesh && child.geometry && !child.userData.isGltfMesh && !child.userData.isFurnitureBorder) {
        if (child.material && child.material.transparent && child.material.opacity < 0.35) return;
        osBorderTargets.push(child);
      }
    });
    for (var osbi = 0; osbi < osBorderTargets.length; osbi++) {
      var osTarget = osBorderTargets[osbi];
      var osBorderGeo = new THREE.EdgesGeometry(osTarget.geometry, 25);
      var osBorderLines = new THREE.LineSegments(osBorderGeo, this._furnBorderMat);
      osBorderLines.renderOrder = 2;
      osBorderLines.userData = { isFurnitureBorder: true, furnitureId: furn && furn.id };
      osBorderLines.raycast = function () {};
      osTarget.add(osBorderLines);
    }

    return fg;
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     Build O/S (Only Shutter) Unit (e.g. LOFT 2 DOOR O/S, FM 120 O/S, WM 60 O/S)
     Mounts flush against existing masonry opening / niche frame. Zero carcass panels.
     ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer.prototype.buildOnlyShutterMesh = function (furn, fg, dims, carcassMat, getShutterMaterial, handleType, handleMat, counterMat, plinthH, counterH, isBase) {
    var W = dims.W;
    var H = dims.H;

    var catOS = (furn.category || '').toLowerCase();
    var nameOS = (furn.name || '').toLowerCase();
    var isLoftOS = (catOS.indexOf('loft') !== -1 || nameOS.indexOf('loft') !== -1 || (furn.id && String(furn.id).toLowerCase().indexOf('loft') !== -1) || (furn.catalogItemId && String(furn.catalogItemId).toLowerCase().indexOf('loft') !== -1) || (furn.code && String(furn.code).toLowerCase().indexOf('loft') !== -1));
    var isWallOS = !isLoftOS && (
      catOS.indexOf('wall') !== -1 || nameOS.indexOf('wall') !== -1 ||
      /(^|\b|_|-)(wm|wcm)($|\b|_|-|\d+)/i.test(nameOS) ||
      (furn.id && /(wm|wcm)/i.test(furn.id)) ||
      (furn.code && /(wm|wcm)/i.test(furn.code)) ||
      (furn.unitConfig && (furn.unitConfig.mountType === 'wall' || furn.unitConfig.ctype === 'kwall')) ||
      (furn.elevation !== undefined && furn.elevation !== '' && parseFloat(furn.elevation) >= 1000)
    );
    var isWrbOS = (catOS === 'wardrobe' || nameOS.indexOf('wrb') !== -1 || (furn.id && /wrb/i.test(furn.id)));
    var isTrueOnlyShutter = !!(furn.unitConfig && furn.unitConfig.isOnlyShutter) || (furn.name && /\bo\/?s\b/i.test(furn.name)) || (furn.costCategory && furn.costCategory.indexOf('O/S') !== -1);
    var isBaseOS = !isWrbOS && !isWallOS && !isLoftOS && !(furn.unitConfig && (furn.unitConfig.hasLegs === false || furn.unitConfig.mountType === 'wall' || furn.unitConfig.mountType === 'floating')) && (isBase || catOS === 'kitchen_base' || catOS === 'kitchen_fm' || catOS === 'kitchen_os' || catOS.indexOf('base') !== -1 || nameOS.indexOf('fm') !== -1 || (furn.id && /fm/i.test(furn.id)) || catOS === 'crockery' || (furn.costCategory && furn.costCategory.indexOf('Base') !== -1) || true);

    var isFcmCornerOS = /fcm[-_ ]*(rt|lt)/i.test(furn.id || furn.catalogItemId || furn.code || furn.name || '') || (furn.unitConfig && /fcm[-_ ]*(rt|lt)/i.test(furn.unitConfig.unitType || ''));
    var baseD = (dims.D && dims.D >= 18) ? dims.D : (isWrbOS ? 18 : (isWallOS ? 350 : (isBaseOS || isLoftOS ? 550 : 350)));
    var actualPlinthH = (isBaseOS && !isLoftOS && !isWallOS) ? ((furn.unitConfig && furn.unitConfig.hasLegs === false && !isFcmCornerOS) ? 0 : ((plinthH !== undefined && plinthH > 0) ? plinthH : 100)) : 0;
    var actualCounterH = (isBaseOS && !isLoftOS && !isWallOS) ? ((furn.unitConfig && furn.unitConfig.counter === 'none' && !isFcmCornerOS) ? 0 : ((counterH !== undefined && counterH > 0) ? counterH : 20)) : 0;
    var bodyH;
    if (isBaseOS) {
      // Floor unit: Carcass height is 700mm. Total finished height = 100mm leg + 700mm carcass + 20mm countertop = 820mm
      bodyH = (H >= 800) ? Math.max(100, H - actualPlinthH - actualCounterH) : (H || 700);
      if (bodyH < 100) bodyH = 700;
    } else {
      bodyH = (H <= 350) ? H : Math.max(100, H - actualPlinthH - actualCounterH);
    }

    if (isBaseOS && baseD > 50) {
      // 1. Plinth Kickboard & Adjustable Cabinet Legs
      if (actualPlinthH > 0) {
        var pGeo = new THREE.BoxGeometry(W - 30, actualPlinthH, baseD - 50);
        var pMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8 });
        var pMesh = new THREE.Mesh(pGeo, pMat);
        pMesh.position.set(0, actualPlinthH / 2, -15);
        pMesh.castShadow = true; pMesh.receiveShadow = true;
        pMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
        fg.add(pMesh);

        // Cylindrical Legs with chrome/black feet at 4 corners
        var legMat = new THREE.MeshStandardMaterial({ color: 0x1E293B, metalness: 0.85, roughness: 0.25 });
        var legGeo = new THREE.CylinderGeometry(18, 16, actualPlinthH, 16);
        [
          [-W / 2 + 50, -baseD / 2 + 50],
          [W / 2 - 50, -baseD / 2 + 50],
          [-W / 2 + 50, baseD / 2 - 50],
          [W / 2 - 50, baseD / 2 - 50]
        ].forEach(function (lp) {
          var lm = new THREE.Mesh(legGeo, legMat);
          lm.position.set(lp[0], actualPlinthH / 2, lp[1]);
          lm.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
          fg.add(lm);
        });
      }

      // 2. Countertop Stone Slab
      if (actualCounterH > 0) {
        var slabW = W + 20;
        var slabD = baseD + 25;
        var slabGeo = new THREE.BoxGeometry(slabW, actualCounterH, slabD);
        var MatClass = (typeof THREE.MeshPhysicalMaterial === 'function') ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
        var sMat = counterMat || new MatClass({
          color: 0x1A1A1D,
          roughness: 0.14,
          metalness: 0.06,
          clearcoat: 0.85,
          clearcoatRoughness: 0.08,
          reflectivity: 0.75,
          envMapIntensity: 1.15
        });
        var slabMesh = new THREE.Mesh(slabGeo, sMat);
        slabMesh.position.set(0, actualPlinthH + bodyH + actualCounterH / 2, 2.5);
        slabMesh.castShadow = true; slabMesh.receiveShadow = true;
        slabMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
        fg.add(slabMesh);

        var hasHobOS = !!(furn.unitConfig && (furn.unitConfig.appliance === 'hob' || furn.unitConfig.hasHob));
        var hasSinkOS = !!(furn.unitConfig && (furn.unitConfig.appliance === 'sink' || furn.unitConfig.hasSink));
        if (hasHobOS) {
          ArchitecturalRenderer.buildBuiltInHob(fg, slabW, slabD, actualPlinthH + bodyH + actualCounterH, furn.id);
        } else if (hasSinkOS) {
          ArchitecturalRenderer.buildBuiltInSink(fg, slabW, slabD, actualPlinthH + bodyH + actualCounterH, furn.id);
        }
      }
    }

    var numShutters = (furn.unitConfig && furn.unitConfig.shutters !== undefined) ?
      parseInt(furn.unitConfig.shutters) : (W > 1200 ? 3 : W > 600 ? 2 : 1);
    numShutters = Math.max(1, numShutters);

    // Shutter vertical span between plinth and countertop (flush with standard 700mm carcass)
    var shH = Math.max(100, bodyH - 6);
    var hingeY = actualPlinthH + 3 + shH / 2;
    var frontZ = baseD / 2 - 9;
    var frameZ = frontZ - 12.5;

    // Visual-only default backing box for Only Shutter units (fixed neutral color, never affects pricing/BOQ)
    if (baseD > 50) {
      var osBoxD = Math.max(40, baseD - 18);
      if (!this._osDefaultBoxMat) {
        this._osDefaultBoxMat = new THREE.MeshStandardMaterial({
          color: 0xCBD5E1,
          roughness: 0.78,
          metalness: 0.04
        });
        this._osDefaultBoxMat.userData = { isSharedCachedMaterial: true, isFixedOSBoxMat: true };
      }
      var osBoxMesh = new THREE.Mesh(new THREE.BoxGeometry(W, bodyH, osBoxD), this._osDefaultBoxMat);
      osBoxMesh.position.set(0, actualPlinthH + bodyH / 2, -baseD / 2 + osBoxD / 2);
      osBoxMesh.castShadow = true;
      osBoxMesh.receiveShadow = true;
      osBoxMesh.userData = { isFurniturePart: true, isVisualOnlyOSBox: true, parentGroup: fg, furnitureId: furn.id };
      fg.add(osBoxMesh);
    }

    // Slim perimeter mounting frame (25mm reveal)
    var frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7, metalness: 0.1 });
    var topFrame = new THREE.Mesh(new THREE.BoxGeometry(W, 25, 25), frameMat);
    topFrame.position.set(0, actualPlinthH + bodyH - 12.5, frameZ);
    fg.add(topFrame);
    var botFrame = new THREE.Mesh(new THREE.BoxGeometry(W, 25, 25), frameMat);
    botFrame.position.set(0, actualPlinthH + 12.5, frameZ);
    fg.add(botFrame);
    var frameH = Math.max(10, bodyH - 50);
    var leftFrame = new THREE.Mesh(new THREE.BoxGeometry(25, frameH, 25), frameMat);
    leftFrame.position.set(-W / 2 + 12.5, hingeY, frameZ);
    fg.add(leftFrame);
    var rightFrame = new THREE.Mesh(new THREE.BoxGeometry(25, frameH, 25), frameMat);
    rightFrame.position.set(W / 2 - 12.5, hingeY, frameZ);
    fg.add(rightFrame);

    var hasFixedPanel = !!(furn.unitConfig && furn.unitConfig.fixedPanel && furn.unitConfig.fixedPanel.enabled);
    if (hasFixedPanel) {
      // Corner Only-Shutter (FCM-RT OS or FCM-LT OS): 1 Fixed Blanker Panel & 1 Movable Shutter (Zero Carcass)
      var isLeftOpen = !!(
        (furn.unitConfig.openShutter && furn.unitConfig.openShutter.opening === 'left') ||
        (furn.unitConfig.unitType === 'fcm-lt') ||
        /fcm[-_ ]*lt/i.test(furn.id || furn.name || '')
      );
      var fixW = (furn.unitConfig.fixedPanel && furn.unitConfig.fixedPanel.width) || 600;
      var movW = Math.max(100, W - fixW - 6);

      if (isLeftOpen) {
        // FCM-LT OS: Right 600mm panel is FIXED, Left 450mm panel is movable shutter opening LEFT
        var fixCx = W / 2 - 3 - (fixW - 3) / 2;
        var fixMesh = new THREE.Mesh(new THREE.BoxGeometry(fixW - 3, shH, 18), getShutterMaterial(1));
        fixMesh.position.set(fixCx, hingeY, frontZ);
        fixMesh.castShadow = true; fixMesh.receiveShadow = true;
        fixMesh.userData = { isFurniturePart: true, isFixedPanel: true, parentGroup: fg, furnitureId: furn.id };
        fg.add(fixMesh);

        var hingeX = -W / 2 + 3;
        var hingeGroup = new THREE.Group();
        hingeGroup.name = "ShutterHinge_Left";
        hingeGroup.position.set(hingeX, hingeY, frontZ);
        hingeGroup.userData = { isShutterHinge: true, shutterIdx: 0, furnitureId: furn.id };

        var sGeo = new THREE.BoxGeometry(movW, shH, 18);
        var sMesh = new THREE.Mesh(sGeo, getShutterMaterial(0));
        sMesh.position.set(movW / 2, 0, 0);
        sMesh.castShadow = true; sMesh.receiveShadow = true;
        sMesh.userData = { isFurniturePart: true, isShutter: true, shutterIdx: 0, hingeGroup: hingeGroup, parentGroup: fg, furnitureId: furn.id };
        hingeGroup.add(sMesh);

        var hGroup = ArchitecturalRenderer.createHandleMesh(handleType, handleMat, true, Math.min(180, shH * 0.35));
        if (hGroup) {
          hGroup.position.set(movW - 25, 0, 9);
          hGroup.userData = { isFurniturePart: true, isShutter: true, shutterIdx: 0, hingeGroup: hingeGroup, parentGroup: fg, furnitureId: furn.id };
          hGroup.traverse(function (c) { if (c.isMesh) c.userData = { isFurniturePart: true, isShutter: true, shutterIdx: 0, hingeGroup: hingeGroup, parentGroup: fg, furnitureId: furn.id }; });
          hingeGroup.add(hGroup);
        }
        var isOpen = !!(furn.shutterStates && furn.shutterStates[0]);
        hingeGroup.rotation.y = isOpen ? -Math.PI * 0.6 : 0;
        fg.add(hingeGroup);
      } else {
        // FCM-RT OS: Left 600mm panel is FIXED, Right 450mm panel is movable shutter opening RIGHT
        var fixCx = -W / 2 + 3 + (fixW - 3) / 2;
        var fixMesh = new THREE.Mesh(new THREE.BoxGeometry(fixW - 3, shH, 18), getShutterMaterial(0));
        fixMesh.position.set(fixCx, hingeY, frontZ);
        fixMesh.castShadow = true; fixMesh.receiveShadow = true;
        fixMesh.userData = { isFurniturePart: true, isFixedPanel: true, parentGroup: fg, furnitureId: furn.id };
        fg.add(fixMesh);

        var hingeX = W / 2 - 3;
        var hingeGroup = new THREE.Group();
        hingeGroup.name = "ShutterHinge_Right";
        hingeGroup.position.set(hingeX, hingeY, frontZ);
        hingeGroup.userData = { isShutterHinge: true, shutterIdx: 1, furnitureId: furn.id };

        var sGeo = new THREE.BoxGeometry(movW, shH, 18);
        var sMesh = new THREE.Mesh(sGeo, getShutterMaterial(1));
        sMesh.position.set(-movW / 2, 0, 0);
        sMesh.castShadow = true; sMesh.receiveShadow = true;
        sMesh.userData = { isFurniturePart: true, isShutter: true, shutterIdx: 1, hingeGroup: hingeGroup, parentGroup: fg, furnitureId: furn.id };
        hingeGroup.add(sMesh);

        var hGroup = ArchitecturalRenderer.createHandleMesh(handleType, handleMat, true, Math.min(180, shH * 0.35));
        if (hGroup) {
          hGroup.position.set(-movW + 25, 0, 9);
          hGroup.userData = { isFurniturePart: true, isShutter: true, shutterIdx: 1, hingeGroup: hingeGroup, parentGroup: fg, furnitureId: furn.id };
          hGroup.traverse(function (c) { if (c.isMesh) c.userData = { isFurniturePart: true, isShutter: true, shutterIdx: 1, hingeGroup: hingeGroup, parentGroup: fg, furnitureId: furn.id }; });
          hingeGroup.add(hGroup);
        }
        var isOpen = !!(furn.shutterStates && furn.shutterStates[1]);
        hingeGroup.rotation.y = isOpen ? Math.PI * 0.6 : 0;
        fg.add(hingeGroup);
      }
    } else {
      var shW = (W - (numShutters + 1) * 3) / numShutters;

      for (var s = 0; s < numShutters; s++) {
        var hingeLeft = (s % 2 === 0);
        var sLeftX = -W / 2 + 3 + s * (shW + 3);
        var hingeX = hingeLeft ? sLeftX : (sLeftX + shW);
        var hingeZ = frontZ;

        var hingeGroup = new THREE.Group();
        hingeGroup.name = "ShutterHinge_" + s;
        hingeGroup.position.set(hingeX, hingeY, hingeZ);
        hingeGroup.userData = { isShutterHinge: true, shutterIdx: s, furnitureId: furn.id };

        var localX = hingeLeft ? (shW / 2) : (-shW / 2);
        var sGeo = new THREE.BoxGeometry(shW, shH, 18);
        var sMesh = new THREE.Mesh(sGeo, getShutterMaterial(s));
        sMesh.position.set(localX, 0, 0);
        sMesh.castShadow = true; sMesh.receiveShadow = true;
        sMesh.userData = { isFurniturePart: true, isShutter: true, shutterIdx: s, hingeGroup: hingeGroup, parentGroup: fg, furnitureId: furn.id };
        hingeGroup.add(sMesh);

        var hGroup = ArchitecturalRenderer.createHandleMesh(handleType, handleMat, true, Math.min(180, shH * 0.35));
        if (hGroup) {
          var handleX = hingeLeft ? (shW - 25) : (-shW + 25);
          hGroup.position.set(handleX, 0, 9);
          hGroup.userData = { isFurniturePart: true, isShutter: true, shutterIdx: s, hingeGroup: hingeGroup, parentGroup: fg, furnitureId: furn.id };
          hGroup.traverse(function (c) {
            if (c.isMesh) c.userData = { isFurniturePart: true, isShutter: true, shutterIdx: s, hingeGroup: hingeGroup, parentGroup: fg, furnitureId: furn.id };
          });
          hingeGroup.add(hGroup);
        }

        var isOpen = !!(furn.shutterStates && furn.shutterStates[s]);
        hingeGroup.rotation.y = isOpen ? (hingeLeft ? -Math.PI * 0.6 : Math.PI * 0.6) : 0;
        fg.add(hingeGroup);
      }
    }

    var catOS = (furn.category || '').toLowerCase();
    var nameOS = (furn.name || '').toLowerCase();
    var isLoftOS = (catOS.indexOf('loft') !== -1 || nameOS.indexOf('loft') !== -1 || (furn.id && furn.id.indexOf('loft') !== -1));
    var isWallOS = (catOS.indexOf('wall') !== -1 || nameOS.indexOf('wall') !== -1 || /(^|\b|_|-)(wm|wcm)($|\b|_|-|\d+)/i.test(nameOS) || (furn.id && /(wm|wcm)/i.test(furn.id)));
    var defElevOS = isLoftOS ? 2100 : (isWallOS ? 1500 : 0);
    var elev = (furn.elevation !== undefined && furn.elevation !== null && furn.elevation !== '') ?
      parseFloat(furn.elevation) :
      ((furn.pos && furn.pos.z !== undefined && furn.pos.z !== null && furn.pos.z !== 0) ?
        parseFloat(furn.pos.z) : defElevOS);
    var posX = (furn.pos && furn.pos.x) || 0;
    var posY = (furn.pos && furn.pos.y) || 0;
    fg.position.set(posX, elev, posY);
    fg.rotation.y = -(furn.rotY || 0);
    fg.visible = true;

    // Add crisp solid black architectural outlines for Only Shutter units
    if (!this._furnBorderMat) {
      this._furnBorderMat = new THREE.LineBasicMaterial({ color: 0x000000 });
      this._furnBorderMat.userData = { isSharedCachedMaterial: true };
    }
    var osBorderTargets = [];
    fg.traverse(function (child) {
      if (child.isMesh && child.geometry && !child.userData.isGltfMesh && !child.userData.isFurnitureBorder) {
        if (child.material && child.material.transparent && child.material.opacity < 0.35) return;
        osBorderTargets.push(child);
      }
    });
    for (var osbi = 0; osbi < osBorderTargets.length; osbi++) {
      var osTarget = osBorderTargets[osbi];
      var osBorderGeo = new THREE.EdgesGeometry(osTarget.geometry, 25);
      var osBorderLines = new THREE.LineSegments(osBorderGeo, this._furnBorderMat);
      osBorderLines.renderOrder = 2;
      osBorderLines.userData = { isFurnitureBorder: true, furnitureId: furn && furn.id };
      osBorderLines.raycast = function () {};
      osTarget.add(osBorderLines);
    }

    return fg;
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     Build Kitchen Built-in Oven Tall Cabinet (TBM 60 OVEN / oven_tall)
     3-zone structure: Bottom Storage (700mm), Oven Niche (600mm), Top Storage (800mm)
     ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer.prototype.buildOvenTallCabinetMesh = function (furn, fg, dims, carcassMat, getShutterMaterial, handleType, handleMat) {
    var cat = (furn.category || 'kitchen_tall').toLowerCase();
    var name = (furn.name || '').toLowerCase();
    var isWall = false;
    var W = dims.W;
    var H = dims.H;
    var D = dims.D;

    var uCfg = furn.unitConfig || {};
    var ovenCfg = uCfg.oven || {};
    var shCfg = uCfg.shutterConfig || {};

    var hasLegs = (uCfg.hasLegs !== undefined) ? !!uCfg.hasLegs : (uCfg.mountType === 'floating' ? false : true);
    var plinthH = hasLegs ? 100 : 0;
    var bodyH = Math.max(100, H - plinthH);

    var bottomH = (shCfg.bottom && shCfg.bottom.height) || (ovenCfg.bottomElevation) || 700;
    var ovenH = (ovenCfg.openingH) || 600;
    var topH = (shCfg.top && shCfg.top.height) || Math.max(100, bodyH - bottomH - ovenH);

    var innerW = W - 36;
    var innerD = D - 20;

    // Plinth Base (if legs enabled)
    if (plinthH > 0) {
      var pGeo = new THREE.BoxGeometry(W - 30, plinthH, D - 50);
      var pMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.8 });
      var pMesh = new THREE.Mesh(pGeo, pMat);
      pMesh.position.set(0, plinthH / 2, -15);
      pMesh.castShadow = true; pMesh.receiveShadow = true;
      pMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
      fg.add(pMesh);
    }

    // 1. Left side carcass panel
    var leftMesh = new THREE.Mesh(new THREE.BoxGeometry(18, bodyH, D), carcassMat);
    leftMesh.position.set(-W / 2 + 9, plinthH + bodyH / 2, 0);
    leftMesh.castShadow = true; leftMesh.receiveShadow = true;
    leftMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(leftMesh);

    // 2. Right side carcass panel
    var rightMesh = new THREE.Mesh(new THREE.BoxGeometry(18, bodyH, D), carcassMat);
    rightMesh.position.set(W / 2 - 9, plinthH + bodyH / 2, 0);
    rightMesh.castShadow = true; rightMesh.receiveShadow = true;
    rightMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(rightMesh);

    // 3. Bottom floor panel
    var botMesh = new THREE.Mesh(new THREE.BoxGeometry(innerW, 18, innerD), carcassMat);
    botMesh.position.set(0, plinthH + 9, -10);
    botMesh.castShadow = true; botMesh.receiveShadow = true;
    botMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(botMesh);

    // 4. Top ceiling panel
    var topMesh = new THREE.Mesh(new THREE.BoxGeometry(innerW, 18, innerD), carcassMat);
    topMesh.position.set(0, plinthH + bodyH - 9, -10);
    topMesh.castShadow = true; topMesh.receiveShadow = true;
    topMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(topMesh);

    // 5. Oven Support Shelf (Bottom support at Y = plinthH + bottomH)
    var ovenBotShelf = new THREE.Mesh(new THREE.BoxGeometry(innerW, 18, innerD), carcassMat);
    ovenBotShelf.position.set(0, plinthH + bottomH - 9, -10);
    ovenBotShelf.receiveShadow = true;
    ovenBotShelf.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(ovenBotShelf);

    // 6. Oven Top Shelf (Top divider at Y = plinthH + bottomH + ovenH)
    var ovenTopShelf = new THREE.Mesh(new THREE.BoxGeometry(innerW, 18, innerD), carcassMat);
    ovenTopShelf.position.set(0, plinthH + bottomH + ovenH - 9, -10);
    ovenTopShelf.receiveShadow = true;
    ovenTopShelf.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(ovenTopShelf);

    // 7. Back panels:
    // a) Bottom back panel (behind bottom storage, 0 to bottomH)
    var bkBotGeo = new THREE.BoxGeometry(innerW, Math.max(10, bottomH - 36), 12);
    var bkBotMesh = new THREE.Mesh(bkBotGeo, carcassMat);
    bkBotMesh.position.set(0, plinthH + bottomH / 2, -D / 2 + 6);
    bkBotMesh.castShadow = true; bkBotMesh.receiveShadow = true;
    bkBotMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(bkBotMesh);

    // b) Middle oven niche: NO back panel (heat ventilation as specified in oven.backPanel: false)!

    // c) Top back panel (behind top storage, bottomH + ovenH to bodyH)
    var bkTopH = Math.max(10, bodyH - (bottomH + ovenH) - 18);
    var bkTopGeo = new THREE.BoxGeometry(innerW, bkTopH, 12);
    var bkTopMesh = new THREE.Mesh(bkTopGeo, carcassMat);
    bkTopMesh.position.set(0, plinthH + bottomH + ovenH + bkTopH / 2, -D / 2 + 6);
    bkTopMesh.castShadow = true; bkTopMesh.receiveShadow = true;
    bkTopMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(bkTopMesh);

    // 8. Built-in Oven Model in the Cavity (Y = plinthH + bottomH to plinthH + bottomH + ovenH)
    var ovenMeshGroup = new THREE.Group();
    ovenMeshGroup.name = "BuiltInOvenAppliance";

    var ovenBodyMat = new THREE.MeshStandardMaterial({ color: 0x1A1C20, metalness: 0.8, roughness: 0.3 });
    var ovenSteelMat = new THREE.MeshStandardMaterial({ color: 0xD8DCE2, metalness: 0.9, roughness: 0.2 });
    var ovenGlassMat = new THREE.MeshStandardMaterial({ color: 0x050709, roughness: 0.08, metalness: 0.9 });
    var ovenDisplayMat = new THREE.MeshStandardMaterial({ color: 0x00E5FF, emissive: 0x00B0FF, emissiveIntensity: 0.9 });

    var oW = innerW - 4;
    var oH = ovenH - 12;
    var oD = D - 40;

    var oBody = new THREE.Mesh(new THREE.BoxGeometry(oW, oH, oD), ovenBodyMat);
    oBody.position.set(0, plinthH + bottomH + ovenH / 2, -15);
    oBody.castShadow = true;
    ovenMeshGroup.add(oBody);

    var oGlass = new THREE.Mesh(new THREE.BoxGeometry(W - 8, oH * 0.72, 14), ovenGlassMat);
    oGlass.position.set(0, plinthH + bottomH + (oH * 0.72) / 2 + 6, D / 2 - 7);
    ovenMeshGroup.add(oGlass);

    var fasciaH = oH * 0.24;
    var oFascia = new THREE.Mesh(new THREE.BoxGeometry(W - 8, fasciaH, 16), ovenSteelMat);
    oFascia.position.set(0, plinthH + bottomH + ovenH - fasciaH / 2 - 8, D / 2 - 8);
    ovenMeshGroup.add(oFascia);

    var oDisp = new THREE.Mesh(new THREE.BoxGeometry(100, 24, 2), ovenDisplayMat);
    oDisp.position.set(0, plinthH + bottomH + ovenH - fasciaH / 2 - 8, D / 2);
    ovenMeshGroup.add(oDisp);

    var oHandle = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, W * 0.7, 16), ovenSteelMat);
    oHandle.rotation.z = Math.PI / 2;
    oHandle.position.set(0, plinthH + bottomH + oH * 0.7 - 12, D / 2 + 14);
    ovenMeshGroup.add(oHandle);

    ovenMeshGroup.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    ovenMeshGroup.traverse(function (c) {
      if (c.isMesh) c.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    });
    fg.add(ovenMeshGroup);

    // 9. Bottom Shutter (Height: bottomH - 4)
    var bShW = W - 6;
    var bShH = Math.max(100, bottomH - 4);
    var bHingeX = -W / 2 + 3;
    var bHingeY = plinthH + bShH / 2 + 2;
    var bHingeZ = D / 2 - 9;

    var bHingeGroup = new THREE.Group();
    bHingeGroup.name = "ShutterHinge_Bottom";
    bHingeGroup.position.set(bHingeX, bHingeY, bHingeZ);
    bHingeGroup.userData = { isShutterHinge: true, shutterIdx: 0, furnitureId: furn.id };

    var bShMat = getShutterMaterial(0);
    var bShMesh = new THREE.Mesh(new THREE.BoxGeometry(bShW, bShH, 18), bShMat);
    bShMesh.position.set(bShW / 2, 0, 0);
    bShMesh.castShadow = true; bShMesh.receiveShadow = true;
    bShMesh.userData = { isFurniturePart: true, isShutter: true, shutterIdx: 0, hingeGroup: bHingeGroup, parentGroup: fg, furnitureId: furn.id };
    bHingeGroup.add(bShMesh);

    var bHandle = ArchitecturalRenderer.createHandleMesh(handleType, handleMat, true, Math.min(180, bShH * 0.35));
    if (bHandle) {
      bHandle.position.set(bShW - 25, bShH * 0.3, 9);
      bHandle.userData = { isFurniturePart: true, isShutter: true, shutterIdx: 0, hingeGroup: bHingeGroup, parentGroup: fg, furnitureId: furn.id };
      bHandle.traverse(function (c) {
        if (c.isMesh) c.userData = { isFurniturePart: true, isShutter: true, shutterIdx: 0, hingeGroup: bHingeGroup, parentGroup: fg, furnitureId: furn.id };
      });
      bHingeGroup.add(bHandle);
    }

    var isBOpen = !!(furn.shutterStates && furn.shutterStates[0]);
    bHingeGroup.rotation.y = isBOpen ? -Math.PI * 0.6 : 0;
    fg.add(bHingeGroup);

    // 10. Top Shutter (Height: topH - 4, flush within unit carcass, never above roof)
    var tShW = W - 6;
    var tShH = Math.max(100, topH - 4);
    var tHingeX = -W / 2 + 3;
    var tHingeY = plinthH + bottomH + ovenH + tShH / 2 + 2;
    var tHingeZ = D / 2 - 9;

    var tHingeGroup = new THREE.Group();
    tHingeGroup.name = "ShutterHinge_Top";
    tHingeGroup.position.set(tHingeX, tHingeY, tHingeZ);
    tHingeGroup.userData = { isShutterHinge: true, shutterIdx: 1, furnitureId: furn.id };

    var tShMat = getShutterMaterial(1);
    var tShMesh = new THREE.Mesh(new THREE.BoxGeometry(tShW, tShH, 18), tShMat);
    tShMesh.position.set(tShW / 2, 0, 0);
    tShMesh.castShadow = true; tShMesh.receiveShadow = true;
    tShMesh.userData = { isFurniturePart: true, isShutter: true, shutterIdx: 1, hingeGroup: tHingeGroup, parentGroup: fg, furnitureId: furn.id };
    tHingeGroup.add(tShMesh);

    var tHandle = ArchitecturalRenderer.createHandleMesh(handleType, handleMat, true, Math.min(180, tShH * 0.35));
    if (tHandle) {
      tHandle.position.set(tShW - 25, -tShH * 0.3, 9);
      tHandle.userData = { isFurniturePart: true, isShutter: true, shutterIdx: 1, hingeGroup: tHingeGroup, parentGroup: fg, furnitureId: furn.id };
      tHandle.traverse(function (c) {
        if (c.isMesh) c.userData = { isFurniturePart: true, isShutter: true, shutterIdx: 1, hingeGroup: tHingeGroup, parentGroup: fg, furnitureId: furn.id };
      });
      tHingeGroup.add(tHandle);
    }

    var isTOpen = !!(furn.shutterStates && furn.shutterStates[1]);
    tHingeGroup.rotation.y = isTOpen ? -Math.PI * 0.6 : 0;
    fg.add(tHingeGroup);

    // Position and rotate unit
    var isLoftCab = (cat.indexOf('loft') !== -1 || name.indexOf('loft') !== -1 || (furn.id && String(furn.id).indexOf('loft') !== -1));
    var isSpiceCab = (cat.indexOf('spice') !== -1 || name.indexOf('spice') !== -1 || (furn.id && String(furn.id).indexOf('spice') !== -1));
    var isWallCab = !isLoftCab && (isWall || cat.indexOf('wall') !== -1 || name.indexOf('wall') !== -1 || /(^|\b|_|-)(wm|wcm)($|\b|_|-|\d+)/i.test(name));
    var defElevCab = isLoftCab ? 2100 : (isSpiceCab ? 1350 : (isWallCab ? 1500 : 0));
    var elev = (furn.elevation !== undefined && furn.elevation !== null && furn.elevation !== '' && (!isWallCab && !isLoftCab && !isSpiceCab || parseFloat(furn.elevation) > 0)) ?
      parseFloat(furn.elevation) :
      ((furn.pos && furn.pos.z !== undefined && furn.pos.z !== null && (!isWallCab && !isLoftCab && !isSpiceCab || parseFloat(furn.pos.z) > 0)) ?
        parseFloat(furn.pos.z) : defElevCab);
    var posX = (furn.pos && furn.pos.x) || 0;
    var posY = (furn.pos && furn.pos.y) || 0;
    fg.position.set(posX, elev, posY);
    fg.rotation.y = -(furn.rotY || 0);
    fg.visible = true;

    return fg;
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     Build Placed 3D Furniture Unit
     ───────────────────────────────────────────────────────────────────────────── */
  /* ─────────────────────────────────────────────────────────────────────────────
   Build Photorealistic 3D Staircase (Treads, Riser Steps, Landing Slab & Railing)
   Ascends seamlessly from floor Y=0 to ceiling level Y=2800
   ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer.prototype.buildStaircaseMesh = function (stair) {
    if (!stair) return null;
    var sg = new THREE.Group();
    sg.name = 'Staircase_' + stair.id;

    var type = stair.type || 'l_shape';
    var turnDir = stair.turnDirection || 'right';
    var sign = turnDir === 'left' ? -1 : 1;
    var W = stair.width || 900;
    var D = stair.treadDepth || 250;
    var totalH = stair.totalHeight || 2800;
    var riserCount = stair.riserCount || 16;
    var riserH = totalH / riserCount; // 175mm
    var f1 = stair.flight1Steps || 8;
    var f2 = stair.flight2Steps || 8;
    var lW = stair.landingWidth || W;
    var lD = stair.landingDepth || W;

    // Materials based on stair.finish
    var finish = stair.finish || 'marble';
    var treadColor = 0xF5F3EE; // Statuario white marble
    var treadRoughness = 0.25;
    if (finish === 'wood') {
      treadColor = 0x8C5E3B; // Warm Teak Wood
      treadRoughness = 0.55;
    } else if (finish === 'concrete') {
      treadColor = 0x94A3B8; // Architectural Grey Basalt Stone
      treadRoughness = 0.8;
    }
    var treadMat = new THREE.MeshStandardMaterial({
      color: treadColor,
      roughness: treadRoughness,
      metalness: 0.05
    });

    // Riser / underbody material
    var riserMat = new THREE.MeshStandardMaterial({
      color: 0xE2E8F0,
      roughness: 0.6,
      metalness: 0.02
    });

    // Stainless steel handrail material
    var railMat = new THREE.MeshStandardMaterial({
      color: 0xCBD5E1,
      metalness: 0.85,
      roughness: 0.2
    });

    // Balustrade tempered glass material (single-pass transparent glass for smooth live WebGL FPS)
    var glassMat = (typeof THREE.MeshPhysicalMaterial === 'function') ?
      new THREE.MeshPhysicalMaterial({
        color: 0xE0F2FE,
        transparent: true,
        opacity: 0.36,
        roughness: 0.05,
        metalness: 0.08,
        clearcoat: 1.0,
        depthWrite: false
      }) :
      new THREE.MeshStandardMaterial({
        color: 0xBAE6FD,
        transparent: true,
        opacity: 0.4,
        depthWrite: false
      });

    // Flight 1 Steps (Ascending from Y=0 to landing at Y=f1*riserH)
    var f1L = f1 * D;
    var f2L = f2 * D;
    var bL = (type === 'straight') ? (f1L + (f2 > 0 ? f2L + lD : 0)) : (f1L + lD);
    var startZ = -bL / 2;

    for (var i = 0; i < f1; i++) {
      var curY = i * riserH;
      var curZ = startZ + i * D;

      // Solid step box
      var stepGeo = new THREE.BoxGeometry(W, riserH, D + 20); // 20mm bullnose overhang
      var stepMesh = new THREE.Mesh(stepGeo, treadMat);
      stepMesh.position.set(0, curY + riserH / 2, curZ + D / 2);
      stepMesh.castShadow = true;
      stepMesh.receiveShadow = true;
      sg.add(stepMesh);

      // Solid riser under step
      if (curY > 0) {
        var baseGeo = new THREE.BoxGeometry(W - 10, curY, D);
        var baseMesh = new THREE.Mesh(baseGeo, riserMat);
        baseMesh.position.set(0, curY / 2, curZ + D / 2);
        baseMesh.castShadow = true;
        baseMesh.receiveShadow = true;
        sg.add(baseMesh);
      }
    }

    // Mid Landing Platform (The Turn) at Y = f1 * riserH (1400mm)
    var landY = f1 * riserH;
    var landZ = startZ + f1L;
    var landWidth = (type === 'u_shape' ? (W * 2 + 100) : lW);
    var landX = (type === 'u_shape' ? 50 : 0);

    var landingGeo = new THREE.BoxGeometry(landWidth, riserH, lD);
    var landingMesh = new THREE.Mesh(landingGeo, treadMat);
    landingMesh.position.set(landX, landY - riserH / 2, landZ + lD / 2);
    landingMesh.castShadow = true;
    landingMesh.receiveShadow = true;
    sg.add(landingMesh);

    // Landing solid support base
    var landBaseGeo = new THREE.BoxGeometry(landWidth - 10, landY - riserH, lD - 10);
    var landBaseMesh = new THREE.Mesh(landBaseGeo, riserMat);
    landBaseMesh.position.set(landX, (landY - riserH) / 2, landZ + lD / 2);
    landBaseMesh.castShadow = true;
    landBaseMesh.receiveShadow = true;
    sg.add(landBaseMesh);

    // Flight 2 Steps (Ascending from landing Y=1400 to ceiling Y=2800)
    if (f2 > 0) {
      if (type === 'l_shape') {
        for (var j = 0; j < f2; j++) {
          var step2Y = landY + j * riserH;
          var step2X = (sign === 1) ? (W / 2 + j * D) : (-W / 2 - j * D);
          var step2Z = landZ + lD / 2;

          var f2Geo = new THREE.BoxGeometry(D + 20, riserH, W);
          var f2Mesh = new THREE.Mesh(f2Geo, treadMat);
          f2Mesh.position.set(step2X + (sign === 1 ? D / 2 : -D / 2), step2Y + riserH / 2, step2Z);
          f2Mesh.castShadow = true;
          f2Mesh.receiveShadow = true;
          sg.add(f2Mesh);

          // Support riser under flight 2
          var f2BaseGeo = new THREE.BoxGeometry(D, step2Y, W - 10);
          var f2BaseMesh = new THREE.Mesh(f2BaseGeo, riserMat);
          f2BaseMesh.position.set(step2X + (sign === 1 ? D / 2 : -D / 2), step2Y / 2, step2Z);
          f2BaseMesh.castShadow = true;
          f2BaseMesh.receiveShadow = true;
          sg.add(f2BaseMesh);
        }
      } else if (type === 'u_shape') {
        for (var k = 0; k < f2; k++) {
          var uStepY = landY + k * riserH;
          var uStepZ = landZ - k * D;
          var uStepX = W + 100 / 2;

          var uGeo = new THREE.BoxGeometry(W, riserH, D + 20);
          var uMesh = new THREE.Mesh(uGeo, treadMat);
          uMesh.position.set(uStepX, uStepY + riserH / 2, uStepZ - D / 2);
          uMesh.castShadow = true;
          uMesh.receiveShadow = true;
          sg.add(uMesh);
        }
      } else if (type === 'straight') {
        for (var s = 0; s < f2; s++) {
          var strY = landY + s * riserH;
          var strZ = landZ + lD + s * D;

          var strGeo = new THREE.BoxGeometry(W, riserH, D + 20);
          var strMesh = new THREE.Mesh(strGeo, treadMat);
          strMesh.position.set(0, strY + riserH / 2, strZ + D / 2);
          strMesh.castShadow = true;
          strMesh.receiveShadow = true;
          sg.add(strMesh);
        }
      }
    }

    // Modern Balustrades & Stainless Steel Handrails
    var railH = 900; // mm handrail height above treads
    var railT = 40; // mm handrail diameter / width

    // Flight 1 Handrail (Angled sloping rail)
    var f1Angle = Math.atan2(landY, f1L);
    var f1SlopeLen = Math.hypot(landY, f1L);
    var rail1Geo = new THREE.BoxGeometry(railT, railT, f1SlopeLen);
    var rail1Mesh = new THREE.Mesh(rail1Geo, railMat);
    rail1Mesh.position.set(-W / 2 + railT / 2, landY / 2 + railH, startZ + f1L / 2);
    rail1Mesh.rotation.x = f1Angle;
    rail1Mesh.castShadow = true;
    sg.add(rail1Mesh);

    // Flight 1 Glass Balustrade Panel
    var glass1Geo = new THREE.BoxGeometry(12, railH - 100, f1SlopeLen - 60);
    var glass1Mesh = new THREE.Mesh(glass1Geo, glassMat);
    glass1Mesh.position.set(-W / 2 + railT / 2, landY / 2 + railH / 2, startZ + f1L / 2);
    glass1Mesh.rotation.x = f1Angle;
    sg.add(glass1Mesh);

    // Newel Posts at bottom and landing
    var postGeo = new THREE.CylinderGeometry(20, 20, railH, 16);
    var post1 = new THREE.Mesh(postGeo, railMat);
    post1.position.set(-W / 2 + railT / 2, railH / 2, startZ + D / 2);
    sg.add(post1);

    var post2 = new THREE.Mesh(postGeo, railMat);
    post2.position.set(-W / 2 + railT / 2, landY + railH / 2, landZ);
    sg.add(post2);

    // Set position and rotation in Three.js world
    sg.position.set(stair.pos.x, stair.elevation || 0, stair.pos.y);
    sg.rotation.y = -(stair.rotY || 0);

    sg.userData = {
      isStaircase: true,
      isFurniture: true,
      isFurnitureGroup: true,
      furnitureId: stair.id,
      stairId: stair.id,
      stair: stair
    };

    return sg;
  };

  ArchitecturalRenderer.prototype.buildLightFixtureMesh = function (lightObj) {
    if (!lightObj || !lightObj.pos || typeof THREE === 'undefined') return null;
    var lg = new THREE.Group();
    lg.name = 'LightFixture_' + lightObj.id;
    var lType = lightObj.type || 'spot';
    var elev = (lightObj.elevation !== undefined && isFinite(parseFloat(lightObj.elevation))) ? parseFloat(lightObj.elevation) : 2760;
    var enabled = lightObj.enabled !== false;
    var rawInten = (lightObj.intensity !== undefined && isFinite(parseFloat(lightObj.intensity))) ? parseFloat(lightObj.intensity) : 1.6;
    var inten = enabled ? Math.max(0, rawInten) : 0;
    var dist = Math.max(500, parseFloat(lightObj.distance) || 6500);
    var angleRad = Math.max(10, Math.min(120, parseFloat(lightObj.angleDeg) || 60)) * Math.PI / 180;
    var tiltDeg = (lightObj.tiltDeg !== undefined && isFinite(parseFloat(lightObj.tiltDeg)))
      ? parseFloat(lightObj.tiltDeg)
      : (lType === 'wall_sconce' ? 15 : 0);
    var tiltRad = Math.max(-85, Math.min(85, tiltDeg)) * Math.PI / 180;
    var colHexStr = lightObj.color || (Core.kelvinToHex ? Core.kelvinToHex(lightObj.kelvin || 2700) : '#FFBA63');
    var lightColor = new THREE.Color(colHexStr);

    var housingMat = new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.35, metalness: 0.75 });
    var lensMat = new THREE.MeshStandardMaterial({
      color: lightColor,
      emissive: enabled ? lightColor : new THREE.Color(0x000000),
      emissiveIntensity: enabled ? Math.max(1.2, Math.min(3.5, 1.3 + inten * 0.45)) : 0.0,
      roughness: 0.25
    });

    if (lType === 'area_fill') {
      var panelW = Math.max(400, parseFloat(lightObj.width) || 1400);
      var panelFrame = new THREE.Mesh(new THREE.BoxGeometry(panelW, 14, 320), housingMat);
      panelFrame.userData = { isFurniturePart: true, parentGroup: lg, furnitureId: lightObj.id, isPlacedLight: true, lightId: lightObj.id };
      lg.add(panelFrame);
      var panelLens = new THREE.Mesh(new THREE.BoxGeometry(panelW - 24, 6, 290), lensMat);
      panelLens.position.y = -6;
      panelLens.userData = { isFurniturePart: true, parentGroup: lg, furnitureId: lightObj.id, isPlacedLight: true, lightId: lightObj.id };
      lg.add(panelLens);

      if (typeof THREE.PointLight !== 'undefined') {
        var areaPt = new THREE.PointLight(lightColor, inten * 1.75, Math.max(8500, dist), 1.0);
        areaPt.visible = enabled && inten > 0;
        areaPt.position.set(0, -120, 0);
        areaPt.userData = { isPlacedCustomLight: true, lightId: lightObj.id };
        lg.add(areaPt);
      }
    } else if (lType === 'linear_led') {
      var barW = Math.max(200, parseFloat(lightObj.width) || 1200);
      var channel = new THREE.Mesh(new THREE.BoxGeometry(barW, 18, 28), housingMat);
      channel.userData = { isFurniturePart: true, parentGroup: lg, furnitureId: lightObj.id, isPlacedLight: true, lightId: lightObj.id };
      lg.add(channel);
      var diffuser = new THREE.Mesh(new THREE.BoxGeometry(barW - 12, 6, 20), lensMat);
      diffuser.position.y = -8;
      diffuser.userData = { isFurniturePart: true, parentGroup: lg, furnitureId: lightObj.id, isPlacedLight: true, lightId: lightObj.id };
      lg.add(diffuser);

      if (typeof THREE.PointLight !== 'undefined') {
        var pt = new THREE.PointLight(lightColor, inten * 1.55, Math.max(6000, dist), 1.0);
        pt.visible = enabled && inten > 0;
        pt.position.set(0, -60, 0);
        pt.userData = { isPlacedCustomLight: true, lightId: lightObj.id };
        lg.add(pt);
      }
    } else if (lType === 'pendant') {
      var cordH = Math.max(50, 2800 - elev);
      var canopy = new THREE.Mesh(new THREE.CylinderGeometry(45, 45, 16, 16), housingMat);
      canopy.position.y = cordH;
      lg.add(canopy);
      var cord = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, cordH, 8), housingMat);
      cord.position.y = cordH / 2;
      lg.add(cord);
      var shade = new THREE.Mesh(new THREE.CylinderGeometry(75, 135, 150, 24, 1, false), housingMat);
      shade.position.y = 40;
      lg.add(shade);
      var bulb = new THREE.Mesh(new THREE.CylinderGeometry(42, 42, 32, 16), lensMat);
      bulb.position.y = -20;
      lg.add(bulb);

      lg.traverse(function (c) {
        if (c.isMesh) c.userData = { isFurniturePart: true, parentGroup: lg, furnitureId: lightObj.id, isPlacedLight: true, lightId: lightObj.id };
      });
      if (typeof THREE.PointLight !== 'undefined') {
        var pLight = new THREE.PointLight(lightColor, inten * 1.65, Math.max(6500, dist), 1.0);
        pLight.visible = enabled && inten > 0;
        pLight.position.set(0, -65, 0);
        pLight.userData = { isPlacedCustomLight: true, lightId: lightObj.id };
        lg.add(pLight);
      }
    } else if (lType === 'point') {
      var bulbSphere = new THREE.Mesh(new THREE.SphereGeometry(46, 18, 18), lensMat);
      bulbSphere.userData = { isFurniturePart: true, parentGroup: lg, furnitureId: lightObj.id, isPlacedLight: true, lightId: lightObj.id };
      lg.add(bulbSphere);
      var capRing = new THREE.Mesh(new THREE.CylinderGeometry(24, 28, 18, 14), housingMat);
      capRing.position.y = 44;
      capRing.userData = { isFurniturePart: true, parentGroup: lg, furnitureId: lightObj.id, isPlacedLight: true, lightId: lightObj.id };
      lg.add(capRing);

      if (typeof THREE.PointLight !== 'undefined') {
        var omniPt = new THREE.PointLight(lightColor, inten * 2.0, dist, 1.0);
        omniPt.visible = enabled && inten > 0;
        omniPt.position.set(0, 0, 0);
        omniPt.userData = { isPlacedCustomLight: true, lightId: lightObj.id };
        lg.add(omniPt);
      }
    } else if (lType === 'wall_sconce') {
      var backplate = new THREE.Mesh(new THREE.BoxGeometry(90, 180, 20), housingMat);
      backplate.userData = { isFurniturePart: true, parentGroup: lg, furnitureId: lightObj.id, isPlacedLight: true, lightId: lightObj.id };
      lg.add(backplate);
      var shadeBox = new THREE.Mesh(new THREE.CylinderGeometry(45, 65, 120, 18), lensMat);
      shadeBox.position.set(0, 10, 48);
      shadeBox.userData = { isFurniturePart: true, parentGroup: lg, furnitureId: lightObj.id, isPlacedLight: true, lightId: lightObj.id };
      lg.add(shadeBox);

      if (typeof THREE.SpotLight !== 'undefined') {
        var sconceSpot = new THREE.SpotLight(lightColor, inten * 2.1, dist, angleRad, 0.85, 1.0);
        sconceSpot.visible = enabled && inten > 0;
        sconceSpot.position.set(0, -45, 55);
        sconceSpot.target.position.set(0, -2400 * Math.cos(tiltRad), 2400 * Math.sin(tiltRad));
        sconceSpot.userData = { isPlacedCustomLight: true, lightId: lightObj.id };
        lg.add(sconceSpot);
        lg.add(sconceSpot.target);
      }
    } else {
      // 'spot'
      var trim = new THREE.Mesh(new THREE.CylinderGeometry(58, 58, 16, 20), housingMat);
      var lens = new THREE.Mesh(new THREE.CylinderGeometry(42, 42, 8, 20), lensMat);
      lens.position.y = -6;
      trim.userData = { isFurniturePart: true, parentGroup: lg, furnitureId: lightObj.id, isPlacedLight: true, lightId: lightObj.id };
      lens.userData = { isFurniturePart: true, parentGroup: lg, furnitureId: lightObj.id, isPlacedLight: true, lightId: lightObj.id };
      lg.add(trim);
      lg.add(lens);

      if (typeof THREE.SpotLight !== 'undefined') {
        var spot = new THREE.SpotLight(lightColor, inten * 2.2, dist, angleRad, 0.78, 1.0);
        spot.visible = enabled && inten > 0;
        spot.position.set(0, -35, 0);
        spot.target.position.set(0, -2600 * Math.cos(tiltRad), 2600 * Math.sin(tiltRad));
        spot.userData = { isPlacedCustomLight: true, lightId: lightObj.id };
        lg.add(spot);
        lg.add(spot.target);
      }
    }

    lg.position.set(lightObj.pos.x, elev, lightObj.pos.y);
    lg.rotation.y = -(lightObj.rotY || 0);
    lg.userData = {
      isPlacedLight: true,
      isFurniture: true,
      isFurnitureGroup: true,
      furnitureId: lightObj.id,
      lightId: lightObj.id,
      light: lightObj
    };
    if (typeof lg.updateMatrix === 'function') lg.updateMatrix();
    if (typeof lg.updateMatrixWorld === 'function') lg.updateMatrixWorld(true);
    return lg;
  };

  ArchitecturalRenderer.prototype.addOrUpdateLightMesh = function (lightObj) {
    if (!this.scene || typeof THREE === 'undefined' || !lightObj || !lightObj.id) return null;
    if (!this.group || (typeof this.scene.getObjectByName === 'function' && !this.scene.getObjectByName('OrbixHome3D'))) {
      this.buildHome(this.currentProject || (typeof window !== 'undefined' && window.OrbixUI && window.OrbixUI.project));
    }
    if (!this.group) return null;
    var targetParent = null;
    var existing = [];
    this.group.traverse(function (c) {
      if (c && c.userData && c.userData.isPlacedLight && (c.userData.lightId === lightObj.id || c.userData.furnitureId === lightObj.id)) {
        existing.push(c);
      }
    });
    for (var i = 0; i < existing.length; i++) {
      var em = existing[i];
      if (!targetParent && em.parent) targetParent = em.parent;
      if (em.parent) em.parent.remove(em);
      if (typeof this.disposeGroup === 'function') this.disposeGroup(em);
    }
    if (!targetParent) {
      var actFlId = (this.currentPlan && this.currentPlan.activeFloor) || 'ground';
      targetParent = (typeof this.group.getObjectByName === 'function' ? this.group.getObjectByName('OrbixFloor_' + actFlId) : null) || this.group;
    }
    var newMesh = this.buildLightFixtureMesh(lightObj);
    if (!newMesh) return null;
    targetParent.add(newMesh);
    this.group._cacheDirty = true;
    return newMesh;
  };

  ArchitecturalRenderer.prototype.removeLightMesh = function (lightId) {
    if (!this.group || !lightId) return false;
    var existing = [];
    this.group.traverse(function (c) {
      if (c && c.userData && c.userData.isPlacedLight && (c.userData.lightId === lightId || c.userData.furnitureId === lightId)) {
        existing.push(c);
      }
    });
    for (var i = 0; i < existing.length; i++) {
      var em = existing[i];
      if (em.parent) em.parent.remove(em);
      if (typeof this.disposeGroup === 'function') this.disposeGroup(em);
    }
    this.group._cacheDirty = true;
    return existing.length > 0;
  };

  ArchitecturalRenderer.prototype.buildRollingShutterCabinetMesh = function (furn, fg, dims, carcassMat, counterMat) {
    var W = dims.W || 600;
    var H = dims.H || 1200;
    var D = dims.D || 350;

    // 1. Carcass Housing Box (18mm panels: left, right, top, bottom, back)
    var boxMat = carcassMat || ArchitecturalRenderer.resolveLaminateMaterial('MDF 6601', 0xE2DCD5);

    // Left and right gable sides
    var sideGeo = new THREE.BoxGeometry(18, H, D);
    var leftMesh = new THREE.Mesh(sideGeo, boxMat);
    leftMesh.position.set(-W / 2 + 9, H / 2, 0);
    leftMesh.castShadow = true; leftMesh.receiveShadow = true;
    leftMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(leftMesh);

    var rightMesh = new THREE.Mesh(sideGeo, boxMat);
    rightMesh.position.set(W / 2 - 9, H / 2, 0);
    rightMesh.castShadow = true; rightMesh.receiveShadow = true;
    rightMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(rightMesh);

    // Top and bottom panels
    var topBotGeo = new THREE.BoxGeometry(W - 36, 18, D);
    var topMesh = new THREE.Mesh(topBotGeo, boxMat);
    topMesh.position.set(0, H - 9, 0);
    topMesh.castShadow = true; topMesh.receiveShadow = true;
    topMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(topMesh);

    var botMesh = new THREE.Mesh(topBotGeo, boxMat);
    botMesh.position.set(0, 9, 0);
    botMesh.castShadow = true; botMesh.receiveShadow = true;
    botMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(botMesh);

    // Back panel (8mm)
    var backGeo = new THREE.BoxGeometry(W - 36, H - 36, 8);
    var backMesh = new THREE.Mesh(backGeo, boxMat);
    backMesh.position.set(0, H / 2, -D / 2 + 4);
    backMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(backMesh);

    // 2 Internal Shelves
    var numShelves = 2;
    var shelfGeo = new THREE.BoxGeometry(W - 36, 18, D - 40);
    for (var shi = 1; shi <= numShelves; shi++) {
      var shelfY = shi * (H / (numShelves + 1));
      var sMesh = new THREE.Mesh(shelfGeo, boxMat);
      sMesh.position.set(0, shelfY, -10);
      sMesh.receiveShadow = true;
      sMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
      fg.add(sMesh);
    }

    // 2. Rolling Shutter Mechanism
    // Top roll canister / header fascia (100mm height)
    var fasciaMat = new THREE.MeshStandardMaterial({
      color: 0x94A3B8,
      metalness: 0.65,
      roughness: 0.35
    });
    var fasciaGeo = new THREE.BoxGeometry(W - 36, 100, 22);
    var fasciaMesh = new THREE.Mesh(fasciaGeo, fasciaMat);
    fasciaMesh.position.set(0, H - 18 - 50, D / 2 - 11);
    fasciaMesh.castShadow = true;
    fasciaMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
    fg.add(fasciaMesh);

    // Top internal tambour roll drum mechanism inside canister
    var drumMat = new THREE.MeshStandardMaterial({ color: 0x64748B, metalness: 0.8, roughness: 0.3 });
    var drumGeo = new THREE.CylinderGeometry(35, 35, W - 44, 24);
    var drumMesh = new THREE.Mesh(drumGeo, drumMat);
    drumMesh.rotation.z = Math.PI / 2;
    drumMesh.position.set(0, H - 68, D / 2 - 45);
    fg.add(drumMesh);

    // Vertical guide channels (side tracks)
    var trackMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.3 });
    var trackGeo = new THREE.BoxGeometry(16, H - 136, 20);
    var leftTrack = new THREE.Mesh(trackGeo, trackMat);
    leftTrack.position.set(-W / 2 + 26, (H - 136) / 2 + 18, D / 2 - 10);
    fg.add(leftTrack);

    var rightTrack = new THREE.Mesh(trackGeo, trackMat);
    rightTrack.position.set(W / 2 - 26, (H - 136) / 2 + 18, D / 2 - 10);
    fg.add(rightTrack);

    // Horizontal Tambour Slats (Satin silver / anthracite anodized aluminum)
    var slatMat = new THREE.MeshStandardMaterial({
      color: 0xCBD5E1,
      metalness: 0.75,
      roughness: 0.28
    });
    var slatH = 28;
    var slatGap = 2;
    var slatSpanH = H - 136;
    var numSlats = Math.floor(slatSpanH / (slatH + slatGap));
    var slatW = W - 52;
    var slatGeo = new THREE.BoxGeometry(slatW, slatH, 12);

    // Roll group wrapping slats and grip bar for interactive open/close slide animation
    var rollGroup = new THREE.Group();
    rollGroup.name = 'RollingShutterSlats_' + furn.id;
    var isOpen = !!(furn.shutterStates && furn.shutterStates[0]);
    var rollTravelY = slatSpanH - 60;
    var slatMeshes = [];

    for (var k = 0; k < numSlats; k++) {
      var slatY = 18 + k * (slatH + slatGap) + slatH / 2;
      var slatMesh = new THREE.Mesh(slatGeo, slatMat);
      slatMesh.position.set(0, slatY, D / 2 - 7);
      slatMesh.receiveShadow = true;
      slatMesh.userData = {
        isFurniturePart: true,
        isShutter: true,
        isRolling: true,
        baseY: slatY,
        shutterIdx: 0,
        rollGroup: rollGroup,
        parentGroup: fg,
        furnitureId: furn.id
      };
      rollGroup.add(slatMesh);
      slatMeshes.push(slatMesh);
    }

    // Bottom Handle Profile Grip Bar
    var gripMat = new THREE.MeshStandardMaterial({
      color: 0x1E293B,
      metalness: 0.85,
      roughness: 0.22
    });
    var gripGeo = new THREE.BoxGeometry(slatW + 6, 36, 18);
    var gripMesh = new THREE.Mesh(gripGeo, gripMat);
    gripMesh.position.set(0, 36, D / 2 - 6);
    gripMesh.userData = {
      isFurniturePart: true,
      isShutter: true,
      isRolling: true,
      shutterIdx: 0,
      rollGroup: rollGroup,
      parentGroup: fg,
      furnitureId: furn.id
    };
    rollGroup.add(gripMesh);

    // Realistic roll mechanism: slats retract into top canister drum without protruding into the ceiling
    var setRollOpen = function (open) {
      gripMesh.position.y = open ? (H - 145) : 36;
      for (var si = 0; si < slatMeshes.length; si++) {
        var sm = slatMeshes[si];
        var effY = sm.userData.baseY + (open ? rollTravelY : 0);
        if (effY > H - 120) {
          sm.visible = false;
        } else {
          sm.position.y = effY;
          sm.visible = true;
        }
      }
    };
    setRollOpen(isOpen);

    rollGroup.userData = {
      isRollingShutter: true,
      shutterIdx: 0,
      furnitureId: furn.id,
      openY: 0,
      closedY: 0,
      setOpen: setRollOpen
    };
    fg.add(rollGroup);

    // Elevation positioning (mount at 750mm floor elevation default)
    var elev = (furn.elevation !== undefined && furn.elevation !== null && furn.elevation !== '' && parseFloat(furn.elevation) >= 0) ?
      parseFloat(furn.elevation) : 750;
    var posX = (furn.pos && furn.pos.x) || 0;
    var posY = (furn.pos && furn.pos.y) || 0;
    fg.position.set(posX, elev, posY);
    fg.rotation.y = -(furn.rotY || 0);
    fg.visible = true;

    // Add crisp solid black architectural outlines for Only Shutter units
    if (!this._furnBorderMat) {
      this._furnBorderMat = new THREE.LineBasicMaterial({ color: 0x000000 });
      this._furnBorderMat.userData = { isSharedCachedMaterial: true };
    }
    var osBorderTargets = [];
    fg.traverse(function (child) {
      if (child.isMesh && child.geometry && !child.userData.isGltfMesh && !child.userData.isFurnitureBorder) {
        if (child.material && child.material.transparent && child.material.opacity < 0.35) return;
        osBorderTargets.push(child);
      }
    });
    for (var osbi = 0; osbi < osBorderTargets.length; osbi++) {
      var osTarget = osBorderTargets[osbi];
      var osBorderGeo = new THREE.EdgesGeometry(osTarget.geometry, 25);
      var osBorderLines = new THREE.LineSegments(osBorderGeo, this._furnBorderMat);
      osBorderLines.renderOrder = 2;
      osBorderLines.userData = { isFurnitureBorder: true, furnitureId: furn && furn.id };
      osBorderLines.raycast = function () {};
      osTarget.add(osBorderLines);
    }

    return fg;
  };

  ArchitecturalRenderer.prototype.buildFurnitureMesh = function (furn) {
    if (!furn) return new THREE.Group();
    try {
      var fg = new THREE.Group();
      fg.name = 'Furniture_' + furn.id;
      fg.userData = { isFurniture: true, isFurnitureGroup: true, furnitureId: furn.id, furniture: furn };

      var dims = furn.dimensions || { W: 1200, H: 2100, D: 600 };
      dims = {
        W: parseFloat(dims.W) || 1200,
        H: parseFloat(dims.H) || 2100,
        D: parseFloat(dims.D) || 600
      };
      var cat = (furn.category || 'wardrobe').toLowerCase();
      var name = (furn.name || '').toLowerCase();
      var hasCustomModel = !!(furn.modelUrl || furn.blobUrl || furn.glbPath);
      var isDecor = !!(furn.isDecor || furn.excludeFromPricing || cat === 'decor' || cat === 'appliance_decor' || furn.decorType || hasCustomModel);
      if (isDecor) {
        return this.buildDecorMesh(furn, fg, dims);
      }
      var isBed = (cat === 'bed' || name.indexOf('bed') !== -1);
      var isOpenBox = !isDecor && (
        name.indexOf('open box') !== -1 || name.indexOf('open storage') !== -1 ||
        (furn.id && /^(ob-|open-box|ctvw-open|ctvw-obs)/i.test(furn.id)) ||
        (furn.code && /^(ob-|open-box)/i.test(furn.code)) ||
        (cat.indexOf('open') !== -1 && cat.indexOf('shutter') === -1) ||
        (furn.unitConfig && (furn.unitConfig.doorType === 'open' || furn.unitConfig.type === 'open'))
      );
      var isLoftUnitMesh = (cat.indexOf('loft') !== -1 || name.indexOf('loft') !== -1 || (furn.id && String(furn.id).toLowerCase().indexOf('loft') !== -1) || (furn.catalogItemId && String(furn.catalogItemId).toLowerCase().indexOf('loft') !== -1) || (furn.code && String(furn.code).toLowerCase().indexOf('loft') !== -1));
      var isElevatedUnit = isLoftUnitMesh || (furn.elevation !== undefined && parseFloat(furn.elevation) >= 1000) ||
        (furn.pos && parseFloat(furn.pos.z) >= 1000) ||
        (furn.unitConfig && (furn.unitConfig.ctype === 'kwall' || furn.unitConfig.ctype === 'wall' || furn.unitConfig.mountType === 'wall')) ||
        (furn.catalogItemId && furn.catalogItemId.indexOf('-1500') !== -1) ||
        (furn.id && String(furn.id).indexOf('-1500') !== -1);
      var isWall = isElevatedUnit || ((typeof window !== 'undefined' && window.OrbixCore && window.OrbixCore.isWallUnit) ?
        window.OrbixCore.isWallUnit(cat, name, furn.code || furn.catalogItemId, furn.costCategory) :
        (cat.indexOf('wall') !== -1 || cat === 'wm-01' || cat === 'k_wall' || cat === 'kitchen_wall' ||
          cat === 'crockery_wall' || cat === 'spice_rack' || cat.indexOf('overhead') !== -1 ||
          cat.indexOf('loft') !== -1 || name.indexOf('wall') !== -1 || name.indexOf('overhead') !== -1 ||
          name.indexOf('spice rack') !== -1 || name.indexOf('loft') !== -1 ||
          /(^|\b|_|-)(wm|wcm)($|\b|_|-|\d+)/i.test(name)));
      var isExplicitFloorBase = !isWall && (
        cat === 'kitchen_base' || cat === 'kitchen_fm' || cat === 'kitchen_corner' || cat === 'kitchen_drawers' ||
        cat === 'kitchen_os' || cat === 'wardrobe' || cat === 'kitchen_tall' || cat === 'vanity' || cat === 'tv_unit' ||
        name.indexOf('base') !== -1 ||
        (furn.unitConfig && furn.unitConfig.mountType === 'floor') ||
        /(^|\b|_|-)(fm|fcm|fbcm|ctvb|tbm)($|\b|_|-|\d+)/i.test(name + ' ' + (furn.id || '') + ' ' + (furn.catalogItemId || '') + ' ' + (furn.code || ''))
      ) && !/(wall|overhead|loft|ctvw|wcm|wbcm)/i.test(cat + ' ' + name + ' ' + (furn.id || ''));
      var isKitchenBase = !isWall && (
        cat === 'kitchen_base' || cat === 'kitchen_fm' || cat === 'kitchen_corner' || cat === 'kitchen_drawers' ||
        cat === 'kitchen_os' ||
        /(^|\b|_|-)(fm|fcm|fbcm)($|\b|_|-|\d+)/i.test(name) ||
        (furn.id && /(^|\b|_|-)(fm|fcm|fbcm)($|\b|_|-|\d+)/i.test(furn.id)) ||
        (furn.catalogItemId && /(^|\b|_|-)(fm|fcm|fbcm)($|\b|_|-|\d+)/i.test(furn.catalogItemId)) ||
        (furn.costCategory && (furn.costCategory.indexOf('FM') !== -1 || furn.costCategory.indexOf('Base') !== -1 || furn.costCategory.indexOf('D2/D3') !== -1 || furn.costCategory.indexOf('Kitchen O/S') !== -1))
      );
      var isKitchen = isKitchenBase || (cat.indexOf('kitchen') !== -1 || cat === 'kitchen_base' || cat === 'kitchen_wall' || cat === 'kitchen_fm' || cat === 'kitchen_corner' || cat === 'kitchen_drawers' || cat === 'kitchen_tall');
      var isBase = !isWall && (
        isKitchenBase ||
        cat === 'kitchen_base' || cat === 'kitchen_fm' || cat === 'kitchen_corner' || cat === 'kitchen_drawers' ||
        cat === 'crockery' || cat === 'vanity' || cat.indexOf('base') !== -1 || cat === 'tv_unit' ||
        (name && name.toLowerCase().indexOf('base') !== -1)
      );

      // Carcass Materials (Resolves finish name, laminate code, hex + custom PBR finish/roughness/metalness)
      var carcassRaw = (furn.unitConfig && furn.unitConfig.carcass) ||
        (furn.materials && furn.materials.carcass && furn.materials.carcass.finish) ||
        furn.carcassColor ||
        'MDF 6601';
      var carcassPbr = (furn.unitConfig && furn.unitConfig.carcassPbr) || (furn.materials && furn.materials.carcass) || null;
      var carcassArg = (carcassPbr && (carcassPbr.pbrFinish || carcassPbr.roughness !== undefined || carcassPbr.metalness !== undefined))
        ? {
          finish: carcassRaw,
          pbrFinish: carcassPbr.pbrFinish || 'auto',
          roughness: carcassPbr.roughness,
          metalness: carcassPbr.metalness,
          clearcoat: carcassPbr.clearcoat
        }
        : carcassRaw;
      var carcassIsGloss = String(carcassRaw).toLowerCase().indexOf('gloss') !== -1;
      var carcassMat = ArchitecturalRenderer.resolveLaminateMaterial(carcassArg, 0xEDEBE4, carcassIsGloss);

      // Door style & type
      var isGLUnit = /(^|\b|_|-|\s)gl(\b|_|-|\s|\d+|$)/i.test(String(name || '') + ' ' + String(furn.code || '') + ' ' + String(furn.id || ''));
      var dstyle = (furn.unitConfig && furn.unitConfig.dstyle) || (isGLUnit ? 'glass' : 'slab');
      if (isGLUnit && (!dstyle || dstyle === 'slab')) dstyle = 'glass';
      var doorType = (furn.unitConfig && (furn.unitConfig.doorType || furn.unitConfig.type)) || 'hinged';

      // Handle Configuration & Material
      var handleType = (furn.unitConfig && furn.unitConfig.handle) || furn.handleType || 'bar';
      var handleFinish = (furn.unitConfig && (furn.unitConfig.hfinish || furn.unitConfig.handleFinish)) || furn.handleFinish || 'black';
      var handleMat = ArchitecturalRenderer.getHandleMaterial(handleFinish);

      // Countertop
      var counterColorName = (furn.unitConfig && furn.unitConfig.counter) || (isKitchen ? 'granite_black_galaxy' : (isBase ? 'granite_black_galaxy' : 'none'));
      var counterMat = ArchitecturalRenderer.getCountertopMaterial(counterColorName, dims);

      var isTvOrVanity = (cat === 'tv_unit' || cat === 'vanity' || (name && (name.indexOf('tv') !== -1 || name.indexOf('vanity') !== -1)));
      var isWardrobeOrTall = (cat === 'wardrobe' || cat === 'kitchen_tall' || (name && (name.indexOf('wardrobe') !== -1 || name.indexOf('tall') !== -1 || name.indexOf('tbm') !== -1)));

      // Legs / Plinth determination (Loft & wall units NEVER get 100mm legs/plinth)
      var hasLegs = false;
      if (!isWall && !isLoftUnitMesh) {
        if (furn.unitConfig && furn.unitConfig.hasLegs !== undefined) {
          hasLegs = !!furn.unitConfig.hasLegs;
        } else if (furn.unitConfig && furn.unitConfig.mountType !== undefined) {
          hasLegs = (furn.unitConfig.mountType !== 'floating' && furn.unitConfig.mountType !== 'wall');
        } else if (isTvOrVanity) {
          var elevVal = parseFloat(furn.elevation || (furn.pos && furn.pos.z) || 0);
          hasLegs = (elevVal <= 50);
        } else if (isWardrobeOrTall || isBase) {
          hasLegs = true;
        }
      }
      var plinthH = (hasLegs && !isLoftUnitMesh && !isWall) ? 100 : 0;
      var counterH = (isBase && !isLoftUnitMesh && !isWall && counterColorName !== 'none') ? 20 : 0;
      var bodyH;
      if (isBase) {
        // Floor unit: Carcass height is 700mm. Total finished height = 100mm leg + 700mm carcass + 20mm countertop = 820mm
        bodyH = (dims.H >= 800) ? Math.max(100, dims.H - plinthH - counterH) : (dims.H || 700);
        if (bodyH < 100) bodyH = 700;
      } else {
        bodyH = (dims.H <= 350) ? dims.H : Math.max(100, dims.H - plinthH - counterH);
      }
      var topOfCarcass = plinthH + bodyH;
      var innerW = dims.W - 36;
      var innerD = dims.D - 20;

      // Helper: Material for individual shutter s (Prioritizes user's edited finish + per-unit PBR finish/roughness/metalness)
      function getShutterMaterial(sIdx) {
        var matFin = (furn.unitConfig && furn.unitConfig.shutterCol) ||
          (furn.materials && furn.materials.shutter && furn.materials.shutter.finish) ||
          (furn.shutterMaterials && furn.shutterMaterials[sIdx]) ||
          (furn.shutterColors && furn.shutterColors[sIdx]) ||
          'MDF 7707';
        var shPbr = (furn.unitConfig && furn.unitConfig.shutterPbr) || (furn.materials && furn.materials.shutter) || null;
        if (shPbr && (shPbr.pbrFinish || shPbr.roughness !== undefined || shPbr.metalness !== undefined)) {
          return ArchitecturalRenderer.resolveLaminateMaterial({
            finish: matFin,
            pbrFinish: shPbr.pbrFinish || 'auto',
            roughness: shPbr.roughness,
            metalness: shPbr.metalness,
            clearcoat: shPbr.clearcoat
          }, 0x2E3F5C);
        }
        return ArchitecturalRenderer.resolveLaminateMaterial(matFin, 0x2E3F5C);
      }

      // 1. Architectural Wall Paneling / Back Panel / Ledges / Blank Shutters (zero carcass box)
      var isWallPanel = (cat === 'wall_paneling' || /pnl[-_]?back|ledge|bs-60/i.test(furn.id || '') || /pnl[-_]?back|ledge|bs-60/i.test(furn.catalogItemId || '') || (name && (name.indexOf('back panel') !== -1 || name.indexOf('wall panel') !== -1 || name.indexOf('vertical ledge') !== -1 || name.indexOf('ledge') !== -1 || name.indexOf('blank shutter') !== -1 || /\bbs\b/i.test(name))));
      if (isWallPanel) {
        return this.buildWallPanelMesh(furn, fg, dims, carcassMat);
      }

      // 2. O/S (Only Shutter) Unit (zero carcass box)
      var isOnlyShutter = !!(
        (cat && (cat === 'loft_os' || cat === 'kitchen_o_s' || cat.indexOf('o/s') !== -1 || cat.indexOf('os') !== -1)) ||
        (furn.costCategory && furn.costCategory.indexOf('O/S') !== -1) ||
        (furn.modelType && /o_s|os/i.test(furn.modelType)) ||
        (name && /\bo\/?s\b/i.test(name)) ||
        (furn.id && /\bo_?s\b/i.test(furn.id)) ||
        (furn.code && /\bo_?s\b/i.test(furn.code))
      );
      if (isOnlyShutter) {
        return this.buildOnlyShutterMesh(furn, fg, dims, carcassMat, getShutterMaterial, handleType, handleMat, counterMat, plinthH, counterH, isBase);
      }

      var isLCorner = !!(
        (furn.unitConfig && (furn.unitConfig.geometryType === 'l_shaped_corner' || furn.unitConfig.unitType === 'fbcm' || furn.unitConfig.unitType === 'wbcm' || (furn.unitConfig.corner && furn.unitConfig.corner.enabled))) ||
        furn.catalogItemId === 'fbcm' || furn.id === 'fbcm' || furn.id === 'f_fbcm_1' || furn.catalogItemId === 'fbcm-1500' ||
        (furn.id && /fbcm|wbcm/i.test(furn.id)) ||
        (furn.catalogItemId && /fbcm|wbcm/i.test(furn.catalogItemId)) ||
        (furn.code && /fbcm|wbcm/i.test(furn.code)) ||
        (furn.name && /l[-_ ]*shaped.*corner|\bwbcm\b/i.test(furn.name))
      );
      if (isLCorner) {
        return this.buildLCornerCabinetMesh(furn, fg, dims, carcassMat, counterMat, plinthH, bodyH, counterH, getShutterMaterial, handleType, handleMat, isBase, isKitchen);
      }

      var isOvenTall = !!(
        (furn.unitConfig && (furn.unitConfig.geometryType === 'oven_tall' || furn.unitConfig.unitType === 'oven_tall_unit' || furn.unitConfig.unitType === 'tbm-60-oven' || (furn.unitConfig.oven && furn.unitConfig.oven.enabled))) ||
        furn.catalogItemId === 'tbm-60-oven' || furn.id === 'tbm-60-oven' ||
        (furn.id && /tbm[-_ ]*60[-_ ]*oven/i.test(furn.id)) ||
        (furn.catalogItemId && /tbm[-_ ]*60[-_ ]*oven/i.test(furn.catalogItemId)) ||
        (furn.name && /tbm[-_ ]*60[-_ ]*oven/i.test(furn.name)) ||
        (furn.name && /oven.*tall/i.test(furn.name))
      );
      if (isOvenTall) {
        return this.buildOvenTallCabinetMesh(furn, fg, dims, carcassMat, getShutterMaterial, handleType, handleMat);
      }

      var isRollingShutter = !!(
        (furn.unitConfig && (furn.unitConfig.isRollingShutter || furn.unitConfig.shutterType === 'rolling_shutter' || furn.unitConfig.unitType === 'wfm60-roll')) ||
        (furn.id && /wfm60[-_ ]*roll/i.test(furn.id)) ||
        (furn.catalogItemId && /wfm60[-_ ]*roll/i.test(furn.catalogItemId)) ||
        (furn.code && /wfm60[-_ ]*roll/i.test(furn.code)) ||
        (furn.name && /rolling\s*shutter/i.test(furn.name))
      );
      if (isRollingShutter) {
        return this.buildRollingShutterCabinetMesh(furn, fg, dims, carcassMat, counterMat);
      }

      if (isBed) {

        // High-Fidelity 3D Bed with Headboard, Frame, and Mattress

        var headboardH = Math.min(1100, Math.max(850, dims.H));

        var headboardT = 70;

        var bedFrameH = 360;

        var mattressH = 200;

        var mattressInset = 30;



        // 1. Headboard (against back wall)
        var hbGeo = new THREE.BoxGeometry(dims.W, headboardH, headboardT);
        var hbMesh = new THREE.Mesh(hbGeo, carcassMat);
        hbMesh.position.set(0, headboardH / 2, -dims.D / 2 + headboardT / 2);
        hbMesh.castShadow = true; hbMesh.receiveShadow = true;
        hbMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
        fg.add(hbMesh);

        // 2. Bed Base Frame
        var frameD = dims.D - headboardT;
        var frameGeo = new THREE.BoxGeometry(dims.W - 10, bedFrameH, frameD);
        var frameMesh = new THREE.Mesh(frameGeo, carcassMat);

        var frameMesh = new THREE.Mesh(frameGeo, frameMat);

        frameMesh.position.set(0, bedFrameH / 2, -dims.D / 2 + headboardT + frameD / 2);

        frameMesh.castShadow = true; frameMesh.receiveShadow = true;

        frameMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };

        fg.add(frameMesh);



        // 3. Mattress (Soft fabric finish)

        var matW = dims.W - 2 * mattressInset;

        var matD = frameD - mattressInset;

        var matGeo = new THREE.BoxGeometry(matW, mattressH, matD);

        var matMat = new THREE.MeshStandardMaterial({ color: 0xF5F5F7, roughness: 0.9, metalness: 0 });

        var matMesh = new THREE.Mesh(matGeo, matMat);

        matMesh.position.set(0, bedFrameH + mattressH / 2, -dims.D / 2 + headboardT + matD / 2 + 10);

        matMesh.castShadow = true; matMesh.receiveShadow = true;

        matMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };

        fg.add(matMesh);



        // 4. Pillows (Two plush pillows at headboard)

        var pW = Math.min(550, (matW - 40) / 2);

        var pD = 380;

        var pH = 110;

        var pGeo = new THREE.BoxGeometry(pW, pH, pD);

        var pMat = new THREE.MeshStandardMaterial({ color: 0xEDEBE4, roughness: 0.95 });

        var p1 = new THREE.Mesh(pGeo, pMat);

        p1.position.set(-matW / 4, bedFrameH + mattressH + pH / 2, -dims.D / 2 + headboardT + pD / 2 + 25);

        p1.rotation.x = 0.15;

        p1.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };

        fg.add(p1);



        var p2 = new THREE.Mesh(pGeo, pMat);

        p2.position.set(matW / 4, bedFrameH + mattressH + pH / 2, -dims.D / 2 + headboardT + pD / 2 + 25);

        p2.rotation.x = 0.15;

        p2.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };

        fg.add(p2);



        // Position bed group

        var bElev = (furn.elevation !== undefined && furn.elevation !== null && furn.elevation !== "") ? parseFloat(furn.elevation) : 0;

        fg.position.set(furn.pos.x, bElev, furn.pos.y);

        fg.rotation.y = -(furn.rotY || 0);

        fg.visible = true;

        return fg;

      }

      // Realistic Open Carcass with Interior Panels
      // 1. Left side panel
      var leftGeo = new THREE.BoxGeometry(18, bodyH, innerD);
      var leftMesh = new THREE.Mesh(leftGeo, carcassMat);
      leftMesh.position.set(-dims.W / 2 + 9, plinthH + bodyH / 2, -10);
      leftMesh.castShadow = true; leftMesh.receiveShadow = true;
      leftMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
      fg.add(leftMesh);

      // 2. Right side panel
      var rightGeo = new THREE.BoxGeometry(18, bodyH, innerD);
      var rightMesh = new THREE.Mesh(rightGeo, carcassMat);
      rightMesh.position.set(dims.W / 2 - 9, plinthH + bodyH / 2, -10);
      rightMesh.castShadow = true; rightMesh.receiveShadow = true;
      rightMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
      fg.add(rightMesh);

      // 3. Bottom panel
      var botGeo = new THREE.BoxGeometry(innerW, 18, innerD);
      var botMesh = new THREE.Mesh(botGeo, carcassMat);
      botMesh.position.set(0, plinthH + 9, -10);
      botMesh.castShadow = true; botMesh.receiveShadow = true;
      botMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
      fg.add(botMesh);

      // 4. Top panel
      var topGeo = new THREE.BoxGeometry(innerW, 18, innerD);
      var topMesh = new THREE.Mesh(topGeo, carcassMat);
      topMesh.position.set(0, plinthH + bodyH - 9, -10);
      topMesh.castShadow = true; topMesh.receiveShadow = true;
      topMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
      fg.add(topMesh);

      // 5. Back panel
      var backGeo = new THREE.BoxGeometry(innerW, bodyH - 36, 12);
      var backMesh = new THREE.Mesh(backGeo, carcassMat);
      backMesh.position.set(0, plinthH + bodyH / 2, -dims.D / 2 + 6);
      backMesh.castShadow = true; backMesh.receiveShadow = true;
      backMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
      fg.add(backMesh);

      // 5b. Vertical Partition (for units with multiple sections or FCM-RT/FCM-LT)
      var isFcmUnit = !!(
        (furn.unitConfig && furn.unitConfig.fixedPanel && furn.unitConfig.fixedPanel.enabled) ||
        (furn.unitConfig && (furn.unitConfig.unitType === 'fcm-rt' || furn.unitConfig.unitType === 'fcm-lt' || furn.unitConfig.unitType === 'wcm-rt' || furn.unitConfig.unitType === 'wcm-lt')) ||
        (furn.id && /fcm[-_ ]*(rt|lt)/i.test(furn.id)) ||
        (furn.catalogItemId && /fcm[-_ ]*(rt|lt)/i.test(furn.catalogItemId)) ||
        (furn.name && /(fcm[-_ ]*(rt|lt)|wcm[-_ ]*(rt|lt)\s*\(cookscape\))/i.test(furn.name)) ||
        furn.id === 'fcm-rt' || furn.catalogItemId === 'fcm-rt' ||
        furn.id === 'fm-rt-01' || furn.catalogItemId === 'fm-rt-01' ||
        furn.id === 'fcm-lt' || furn.catalogItemId === 'fcm-lt' ||
        furn.id === 'fm-lt-01' || furn.catalogItemId === 'fm-lt-01'
      );
      var numSections = (furn.unitConfig && furn.unitConfig.sections) ? parseInt(furn.unitConfig.sections) : (isFcmUnit ? 2 : (dims.W > 1200 ? 2 : 1));
      if (numSections > 1 || isFcmUnit) {
        var dividerX = isFcmUnit ? (-dims.W / 2 + 18 + (dims.W - 36) / 2) : 0;
        var divGeo = new THREE.BoxGeometry(18, bodyH - 36, innerD - 10);
        var divMesh = new THREE.Mesh(divGeo, carcassMat);
        divMesh.position.set(dividerX, plinthH + bodyH / 2, -10);
        divMesh.receiveShadow = true;
        divMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
        fg.add(divMesh);
      }

      // 6. Internal Shelves
      var catFM = (furn.category || '').toLowerCase();
      var nameFM = (furn.name || '').toLowerCase();
      var isCrockeryOnlyDoors = (catFM.indexOf('crockery') !== -1 || nameFM.indexOf('crockery') !== -1) &&
        (nameFM.indexOf('only door') !== -1 || (furn.id && furn.id.indexOf('doors-only') !== -1) || (furn.unitConfig && furn.unitConfig.isOnlyShutter));
      var isSpiceRackCabinet = (catFM.indexOf('spice') !== -1 || nameFM.indexOf('spice') !== -1 || (furn.id && /^(sr-|spice)/i.test(furn.id)));
      var isCrockeryOpenBox = (furn.id === 'ctvw-open-box') || (/crockery.*open.*box.*storage(?!\s*2)/i.test(nameFM));
      var explicitlyNoShelves = (furn.unitConfig && furn.unitConfig.shelves === 0) || isCrockeryOnlyDoors || isSpiceRackCabinet;
      if (isCrockeryOpenBox) explicitlyNoShelves = true;
      var isKitchenFMorWM = (catFM.indexOf('kitchen') !== -1 || catFM.indexOf('fm') !== -1 || catFM.indexOf('wall') !== -1 || /(^|\b|_|-)(fm|fcm|fbcm|wm|wcm|wbcm)($|\b|_|-|\d+)/i.test(nameFM) || /(^|\b|_|-)(fm|fcm|fbcm|wm|wcm|wbcm)($|\b|_|-|\d+)/i.test(furn.id || ''));
      var isInternalDrawers = (furn.unitConfig && (furn.unitConfig.internalDrawers || furn.unitConfig.drawersInCenter)) ||
        furn.id === 'wr-drawers' || furn.id === 'wr-1-drawers' ||
        (furn.modelType && furn.modelType.indexOf('wardrobe_modular_drawers') !== -1) ||
        (furn.name && furn.name.toLowerCase().indexOf('wardrobe') !== -1 && furn.name.toLowerCase().indexOf('drawer') !== -1);

      if (!explicitlyNoShelves && (bodyH > 650 || (furn.unitConfig && furn.unitConfig.shelves > 0) || isFcmUnit)) {
        var numShelves = (furn.unitConfig && furn.unitConfig.shelves !== undefined) ?
          parseInt(furn.unitConfig.shelves) :
          (isKitchenFMorWM ? 1 : (bodyH > 1400 ? 3 : 1));
        if (isInternalDrawers) {
          // Wardrobe with internal drawers: place top shelf above hanging rod
          numShelves = 1;
          var topShelfY = plinthH + bodyH - 280;
          var topShelfGeo = new THREE.BoxGeometry(innerW, 18, innerD - 20);
          var topShelfMesh = new THREE.Mesh(topShelfGeo, carcassMat);
          topShelfMesh.position.set(0, topShelfY, -10);
          topShelfMesh.receiveShadow = true;
          topShelfMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
          fg.add(topShelfMesh);
        } else {
          for (var sh = 1; sh <= numShelves; sh++) {
            var shelfY = plinthH + (sh * bodyH) / (numShelves + 1);
            var shelfGeo = new THREE.BoxGeometry(innerW, 18, innerD - 20);
            var shelfMesh = new THREE.Mesh(shelfGeo, carcassMat);
            shelfMesh.position.set(0, shelfY, -10);
            shelfMesh.receiveShadow = true;
            shelfMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
            fg.add(shelfMesh);
          }
        }
      }

      // Top Metal Hanging Rod for Wardrobe units
      var hasHangingRod = (furn.unitConfig && furn.unitConfig.hasHangingRod) || isInternalDrawers;
      if (hasHangingRod && bodyH >= 1500) {
        var rodGeo = new THREE.CylinderGeometry(12, 12, innerW - 6, 24);
        var rodMat = new THREE.MeshStandardMaterial({ color: 0xE2E8F0, metalness: 0.95, roughness: 0.18 });
        var rodMesh = new THREE.Mesh(rodGeo, rodMat);
        rodMesh.rotation.z = Math.PI / 2;
        rodMesh.position.set(0, plinthH + bodyH - 140, 0);
        rodMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
        fg.add(rodMesh);

        var flangeMat = new THREE.MeshStandardMaterial({ color: 0x94A3B8, metalness: 0.9, roughness: 0.2 });
        [-1, 1].forEach(function (side) {
          var flGeo = new THREE.CylinderGeometry(20, 20, 8, 24);
          var flMesh = new THREE.Mesh(flGeo, flangeMat);
          flMesh.rotation.z = Math.PI / 2;
          flMesh.position.set(side * (innerW / 2 - 4), plinthH + bodyH - 140, 0);
          flMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
          fg.add(flMesh);
        });
      }

      // Plinth Base (for base units — recessed dark shadow toe-kick)
      if (plinthH > 0) {
        if (!ArchitecturalRenderer._plinthShadowMat) {
          var pMatShared = new THREE.MeshStandardMaterial({ color: 0x1D2126, roughness: 0.88, metalness: 0.04 });
          pMatShared.userData = { isSharedCachedMaterial: true };
          ArchitecturalRenderer._plinthShadowMat = pMatShared;
        }
        var pGeo = new THREE.BoxGeometry(Math.max(60, dims.W - 24), plinthH, Math.max(60, dims.D - 65));
        var pMesh = new THREE.Mesh(pGeo, ArchitecturalRenderer._plinthShadowMat);
        pMesh.position.set(0, plinthH / 2, -27.5);
        pMesh.castShadow = true; pMesh.receiveShadow = true;
        pMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
        fg.add(pMesh);
      }

      // Countertop Stone (if kitchen base / vanity / crockery)
      if (counterH > 0) {
        var cGeo = new THREE.BoxGeometry(dims.W + 20, counterH, dims.D + 25);
        var cMesh = new THREE.Mesh(cGeo, counterMat);
        cMesh.name = 'Countertop';
        var topOfCarcass = plinthH + bodyH;
        cMesh.position.set(0, topOfCarcass + counterH / 2, 2.5);
        cMesh.castShadow = true;
        cMesh.receiveShadow = true;
        cMesh.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
        fg.add(cMesh);
      }

      // Built-in Appliances mounted onto Countertop (HOB or Sink)
      var hasHob = !!(furn.unitConfig && (furn.unitConfig.appliance === 'hob' || furn.unitConfig.hasHob));
      var hasSink = !!(furn.unitConfig && (furn.unitConfig.appliance === 'sink' || furn.unitConfig.hasSink));
      var applianceMountY = plinthH + bodyH + (counterH > 0 ? counterH : 0);
      if (hasHob) {
        ArchitecturalRenderer.buildBuiltInHob(fg, dims.W, dims.D, applianceMountY, furn.id);
      } else if (hasSink) {
        ArchitecturalRenderer.buildBuiltInSink(fg, dims.W, dims.D, applianceMountY, furn.id);
      }

      // Realistic Drawers & Hinged Shutters with Interactive Open/Close & Individual Finishes
      var drawersCount = (furn.unitConfig && furn.unitConfig.drawers !== undefined) ? parseInt(furn.unitConfig.drawers) : 0;
      var isFmD2 = /(^|\b|_|-)(fm[-_ ]*d2)($|\b|_|-|\d+)/i.test(String(name || '') + ' ' + String(furn.id || '') + ' ' + String(furn.code || ''));
      var isFmD3 = /(^|\b|_|-)(fm[-_ ]*d3)($|\b|_|-|\d+)/i.test(String(name || '') + ' ' + String(furn.id || '') + ' ' + String(furn.code || ''));
      var isD2orD3 = isFmD2 || isFmD3;
      var numShutters = (furn.unitConfig && furn.unitConfig.shutters !== undefined) ?
        parseInt(furn.unitConfig.shutters) :
        (isOpenBox ? 0 : ((drawersCount > 0 && dims.H < 1000 && !isInternalDrawers) ? 0 : (dims.W > 1200 ? 3 : dims.W > 600 ? 2 : 1)));
      if (isD2orD3) {
        numShutters = 0;
        if (isFmD2 && drawersCount === 0) drawersCount = 2;
        if (isFmD3 && drawersCount === 0) drawersCount = 3;
      }

      var totalDrawersH = 0;
      var drawerH = 0;

      // 7. Drawers Geometry & Sliding Groups
      var drawersOnTop = (furn.unitConfig && furn.unitConfig.drawersOnTop !== undefined) ? !!furn.unitConfig.drawersOnTop : (numShutters > 0);
      var isSideBySide = !isFmD2 && (drawersCount === 2 && (furn.unitConfig && furn.unitConfig.drawersSideBySide === true) && !isInternalDrawers);

      var isInternalSideBySide = isInternalDrawers && (drawersCount >= 2);

      if (drawersCount > 0) {
        if (isInternalDrawers) {
          // Internal drawers placed inside wardrobe in vertical center:
          drawerH = 180;
          totalDrawersH = isInternalSideBySide ? (drawerH + 6) : (drawersCount * (drawerH + 6));
          var drawerCenterY = plinthH + bodyH / 2;
          var drawerBaseY = drawerCenterY - (totalDrawersH / 2);

          // Divider shelves above and below internal drawers
          var dShelfTop = new THREE.Mesh(new THREE.BoxGeometry(innerW, 18, innerD - 15), carcassMat);
          dShelfTop.position.set(0, drawerBaseY + totalDrawersH + 9, -10);
          dShelfTop.receiveShadow = true;
          dShelfTop.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
          fg.add(dShelfTop);

          var dShelfBot = new THREE.Mesh(new THREE.BoxGeometry(innerW, 18, innerD - 15), carcassMat);
          dShelfBot.position.set(0, drawerBaseY - 9, -10);
          dShelfBot.receiveShadow = true;
          dShelfBot.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
          fg.add(dShelfBot);

          // Center vertical partition panel between side-by-side internal drawers
          if (isInternalSideBySide) {
            var dPart = new THREE.Mesh(new THREE.BoxGeometry(18, drawerH + 6, innerD - 15), carcassMat);
            dPart.position.set(0, drawerCenterY, -10);
            dPart.receiveShadow = true;
            dPart.userData = { isFurniturePart: true, parentGroup: fg, furnitureId: furn.id };
            fg.add(dPart);
          }
        } else if (numShutters === 0) {
          // Pure drawers unit (e.g. bedside unit, 3-pot drawer kitchen base)
          drawerH = Math.max(120, Math.floor((bodyH - (drawersCount + 1) * 3) / drawersCount));
          totalDrawersH = bodyH;
          var drawerBaseY = plinthH + 3;
        } else if (isSideBySide) {
          // 2 side-by-side drawers on top!
          drawerH = Math.min(220, Math.max(140, Math.floor(bodyH * 0.35)));
          totalDrawersH = drawerH;
          var drawerBaseY = drawersOnTop ? (plinthH + Math.max(150, bodyH - totalDrawersH - 6) + 6) : (plinthH + 3);
        } else {
          // Stacked drawers
          drawerH = Math.min(220, Math.max(140, Math.floor((bodyH * 0.38) / drawersCount)));
          totalDrawersH = drawersCount * (drawerH + 3);
          var shutterH = Math.max(150, bodyH - totalDrawersH - 6);
          var drawerBaseY = drawersOnTop ? (plinthH + (numShutters > 0 ? (shutterH + 6) : 3)) : (plinthH + 3);
        }

        for (var d = 0; d < drawersCount; d++) {
          var isSBS = isSideBySide || isInternalSideBySide;
          var dY = isSBS ? (drawerBaseY + drawerH / 2) : (drawerBaseY + d * (drawerH + 3) + drawerH / 2);
          var drawerW = isInternalSideBySide ? Math.floor((innerW - 36) / 2) : (isSideBySide ? Math.floor((dims.W - 9) / 2) : (dims.W - 6));
          var drawerBoxW = isInternalSideBySide ? (drawerW - 16) : (isSideBySide ? (drawerW - 16) : (innerW - 20));
          var drawerCenterX = isInternalSideBySide ? (d === 0 ? (-innerW / 4 - 3) : (innerW / 4 + 3)) : (isSideBySide ? (d === 0 ? (-dims.W / 4) : (dims.W / 4)) : 0);
          var faciaZ = isInternalDrawers ? (dims.D / 2 - 28) : (dims.D / 2 - 9);
          var handleZ = isInternalDrawers ? (dims.D / 2 - 18) : (dims.D / 2);

          var isDOpen = !!(furn.drawerStates && furn.drawerStates[d]);
          var drawerGroup = new THREE.Group();
          drawerGroup.name = 'DrawerSlide_' + d;
          drawerGroup.position.set(drawerCenterX, dY, isDOpen ? 350 : 0);
          drawerGroup.userData = { isDrawerGroup: true, drawerIdx: d, furnitureId: furn.id, isOpen: isDOpen };

          // Drawer Front Facia
          var faciaGeo = new THREE.BoxGeometry(drawerW, drawerH, 18);
          var faciaMat = getShutterMaterial(d % Math.max(1, numShutters));
          var faciaMesh = new THREE.Mesh(faciaGeo, faciaMat);
          faciaMesh.position.set(0, 0, faciaZ);
          faciaMesh.castShadow = true; faciaMesh.receiveShadow = true;
          faciaMesh.userData = { isFurniturePart: true, isDrawer: true, drawerIdx: d, drawerGroup: drawerGroup, parentGroup: fg, furnitureId: furn.id };
          drawerGroup.add(faciaMesh);

          // Drawer Pull Handle (Horizontal)
          var isProfDrawer = /^(gprof|jprof|gola|profile|edge)$/i.test(String(handleType || ''));
          var dhLen = isProfDrawer ? Math.max(60, drawerW - 6) : Math.min(220, (drawerW - 30) * 0.65);
          var dhGroup = ArchitecturalRenderer.createHandleMesh(handleType, handleMat, false, dhLen);
          if (dhGroup) {
            dhGroup.position.set(0, isProfDrawer ? (drawerH / 2 - 6) : 0, handleZ);
            dhGroup.userData = { isFurniturePart: true, isDrawer: true, drawerIdx: d, drawerGroup: drawerGroup, parentGroup: fg, furnitureId: furn.id };
            dhGroup.traverse(function (c) {
              if (c.isMesh) {
                c.userData = { isFurniturePart: true, isDrawer: true, drawerIdx: d, drawerGroup: drawerGroup, parentGroup: fg, furnitureId: furn.id };
              }
            });
            drawerGroup.add(dhGroup);
          }

          // Drawer Interior Box
          var dbGeo = new THREE.BoxGeometry(drawerBoxW, 12, innerD - 30);
          var dbMesh = new THREE.Mesh(dbGeo, carcassMat);
          dbMesh.position.set(0, -drawerH / 2 + 6, -15);
          dbMesh.userData = { isFurniturePart: true, isDrawer: true, drawerIdx: d, drawerGroup: drawerGroup, parentGroup: fg, furnitureId: furn.id };
          drawerGroup.add(dbMesh);

          var dlGeo = new THREE.BoxGeometry(12, drawerH - 24, innerD - 30);
          var dlMesh = new THREE.Mesh(dlGeo, carcassMat);
          dlMesh.position.set(-drawerBoxW / 2 + 6, 0, -15);
          dlMesh.userData = { isFurniturePart: true, isDrawer: true, drawerIdx: d, drawerGroup: drawerGroup, parentGroup: fg, furnitureId: furn.id };
          drawerGroup.add(dlMesh);

          var drGeo = new THREE.BoxGeometry(12, drawerH - 24, innerD - 30);
          var drMesh = new THREE.Mesh(drGeo, carcassMat);
          drMesh.position.set(drawerBoxW / 2 - 6, 0, -15);
          drMesh.userData = { isFurniturePart: true, isDrawer: true, drawerIdx: d, drawerGroup: drawerGroup, parentGroup: fg, furnitureId: furn.id };
          drawerGroup.add(drMesh);

          var dbkGeo = new THREE.BoxGeometry(drawerBoxW - 24, drawerH - 24, 12);
          var dbkMesh = new THREE.Mesh(dbkGeo, carcassMat);
          dbkMesh.position.set(0, 0, -(innerD - 30) / 2 - 15 + 6);
          dbkMesh.userData = { isFurniturePart: true, isDrawer: true, drawerIdx: d, drawerGroup: drawerGroup, parentGroup: fg, furnitureId: furn.id };
          drawerGroup.add(dbkMesh);

          fg.add(drawerGroup);
        }
      }

      // 8. Front Shutters (Hinged or Sliding Mechanisms)
      var hasFixedPanel = isFcmUnit || !!(
        (furn.unitConfig && furn.unitConfig.fixedPanel && furn.unitConfig.fixedPanel.enabled) ||
        (furn.unitConfig && (furn.unitConfig.unitType === 'fcm-rt' || furn.unitConfig.unitType === 'wcm-rt')) ||
        (furn.id && /fcm[-_ ]*rt/i.test(furn.id)) ||
        (furn.catalogItemId && /fcm[-_ ]*rt/i.test(furn.catalogItemId)) ||
        (furn.name && /(fcm[-_ ]*rt|wcm[-_ ]*rt\s*\(cookscape\))/i.test(furn.name)) ||
        furn.id === 'fcm-rt' || furn.catalogItemId === 'fcm-rt' ||
        furn.id === 'fm-rt-01' || furn.catalogItemId === 'fm-rt-01'
      );
      if (numShutters > 0 || hasFixedPanel) {
        var isSliding = (furn.unitConfig && (furn.unitConfig.doorType === "sliding" || furn.unitConfig.type === "sliding")) ||
          furn.doorType === "sliding" ||
          furn.type === "sliding" ||
          (furn.modelType && /sliding/i.test(furn.modelType)) ||
          (furn.id && /sliding/i.test(furn.id)) ||
          (furn.name && /sliding/i.test(furn.name));

        var shutterBaseY = isInternalDrawers ? (plinthH + 3) : ((drawersOnTop && numShutters > 0) ? (plinthH + 3) : (plinthH + totalDrawersH + 3));

        if (isSliding) {
          // Sliding Doors on Dual Tracks
          var slideCount = Math.max(2, numShutters);
          var slideW = (dims.W / slideCount) + 30; // Overlapping center margin
          var slideH = Math.max(150, bodyH - totalDrawersH - 8);
          var slideCenterY = shutterBaseY + slideH / 2;

          for (var sl = 0; sl < slideCount; sl++) {
            var isFrontTrack = (sl % 2 === 0);
            var trackZ = dims.D / 2 - (isFrontTrack ? 4 : 22);
            var closedX = -dims.W / 2 + slideW / 2 + sl * ((dims.W - slideW) / Math.max(1, slideCount - 1));
            var slideDir = isFrontTrack ? 1 : -1;
            var openOffset = slideDir * (slideW * 0.85);
            var openX = closedX + openOffset;

            var slideGroup = new THREE.Group();
            slideGroup.name = "ShutterSlide_" + sl;
            slideGroup.userData = {
              isShutterGroup: true,
              isSliding: true,
              shutterIdx: sl,
              furnitureId: furn.id,
              closedX: closedX,
              openX: openX,
              slideDir: slideDir
            };

            var isOpenSlide = !!(furn.shutterStates && furn.shutterStates[sl]);
            slideGroup.position.set(isOpenSlide ? openX : closedX, slideCenterY, trackZ);

            var slideDoor = ArchitecturalRenderer.createShutterDoorGroup(dstyle, slideW, slideH, getShutterMaterial(sl), carcassMat, furn.unitConfig);
            slideDoor.traverse(function (c) {
              c.userData = { isFurniturePart: true, isShutter: true, isSliding: true, shutterIdx: sl, shutterGroup: slideGroup, parentGroup: fg, furnitureId: furn.id };
            });
            slideGroup.add(slideDoor);

            // Handle for sliding door (placed near outer edge)
            var slHGroup = ArchitecturalRenderer.createHandleMesh(handleType, handleMat, true, Math.min(180, slideH * 0.35));
            if (slHGroup) {
              var handleOffset = isFrontTrack ? (-slideW / 2 + 25) : (slideW / 2 - 25);
              slHGroup.position.set(handleOffset, (isBase || drawersCount > 0) ? slideH * 0.25 : 0, 9);
              slHGroup.userData = { isFurniturePart: true, isShutter: true, isSliding: true, shutterIdx: sl, shutterGroup: slideGroup, parentGroup: fg, furnitureId: furn.id };
              slHGroup.traverse(function (c) {
                if (c.isMesh) {
                  c.userData = { isFurniturePart: true, isShutter: true, isSliding: true, shutterIdx: sl, shutterGroup: slideGroup, parentGroup: fg, furnitureId: furn.id };
                }
              });
              slideGroup.add(slHGroup);
            }

            fg.add(slideGroup);
          }
        } else if (hasFixedPanel) {
          // FCM Modular Unit with 1 Fixed Panel & 1 Movable Shutter (FCM-RT or FCM-LT)
          var isLeftOpen = !!(
            (furn.unitConfig && furn.unitConfig.openShutter && furn.unitConfig.openShutter.opening === 'left') ||
            (furn.unitConfig && (furn.unitConfig.unitType === 'fcm-lt' || furn.unitConfig.unitType === 'wcm-lt')) ||
            (furn.id && /fcm[-_ ]*lt/i.test(furn.id)) ||
            (furn.catalogItemId && /fcm[-_ ]*lt/i.test(furn.catalogItemId)) ||
            (furn.name && /(fcm[-_ ]*lt|wcm[-_ ]*lt\s*\(cookscape\))/i.test(furn.name)) ||
            furn.id === 'fcm-lt' || furn.catalogItemId === 'fcm-lt' ||
            furn.id === 'fm-lt-01' || furn.catalogItemId === 'fm-lt-01'
          );
          var fixW = (furn.unitConfig && furn.unitConfig.fixedPanel && furn.unitConfig.fixedPanel.width) || (dims.W / 2);
          var movW = dims.W - fixW - 6;
          var shH = Math.max(150, bodyH - (isInternalDrawers ? 0 : totalDrawersH) - 6);
          var shutterCenterY = shutterBaseY + shH / 2;

          if (isLeftOpen) {
            // ── FCM-LT (Cookscape): Left 600mm OPENS TO LEFT, Right 600mm is 100% FIXED ──
            // 1. Right Fixed Panel (Static, NEVER opens, flush, NO handle)
            var fixCx = dims.W / 2 - 3 - (fixW - 3) / 2;
            var fixMesh = new THREE.Mesh(new THREE.BoxGeometry(fixW - 3, shH, 18), getShutterMaterial(1));
            fixMesh.position.set(fixCx, shutterCenterY, dims.D / 2 - 9);
            fixMesh.castShadow = true;
            fixMesh.receiveShadow = true;
            fixMesh.userData = { isFurniturePart: true, isFixedPanel: true, parentGroup: fg, furnitureId: furn.id };
            fg.add(fixMesh);

            // 2. Left Movable Shutter (Hinged on the LEFT outer edge, opens outwards to the left)
            var hingeX = -dims.W / 2 + 3;
            var hingeZ = dims.D / 2 - 9;

            var hingeGroup = new THREE.Group();
            hingeGroup.name = "ShutterHinge_Left";
            hingeGroup.position.set(hingeX, shutterCenterY, hingeZ);
            hingeGroup.userData = { isShutterHinge: true, shutterIdx: 0, furnitureId: furn.id };

            var localX = movW / 2;
            var movDoor = ArchitecturalRenderer.createShutterDoorGroup(dstyle, movW, shH, getShutterMaterial(0), carcassMat, furn.unitConfig);
            movDoor.position.set(localX, 0, 0);
            movDoor.traverse(function (c) {
              c.userData = { isFurniturePart: true, isShutter: true, isSliding: false, shutterIdx: 0, hingeGroup: hingeGroup, parentGroup: fg, furnitureId: furn.id };
            });
            hingeGroup.add(movDoor);

            // Shutter Pull Handle (Vertical, placed near the inner right opening edge of left door)
            var isProfL = /^(gprof|jprof|gola|profile|edge)$/i.test(String(handleType || ''));
            var hGroup = ArchitecturalRenderer.createHandleMesh(handleType, handleMat, true, isProfL ? Math.max(120, shH - 12) : Math.max(40, shH - 40));
            if (hGroup) {
              var handleX = isProfL ? (movW - 4) : (movW - 35); // Flush on edge for profiles, 35mm inset for pulls
              var handleY = isProfL ? 0 : ((isBase || drawersCount > 0) ? shH * 0.25 : 0);
              hGroup.position.set(handleX, handleY, 9);
              hGroup.userData = { isFurniturePart: true, isShutter: true, isSliding: false, shutterIdx: 0, hingeGroup: hingeGroup, parentGroup: fg, furnitureId: furn.id };
              hGroup.traverse(function (c) {
                if (c.isMesh) {
                  c.userData = { isFurniturePart: true, isShutter: true, isSliding: false, shutterIdx: 0, hingeGroup: hingeGroup, parentGroup: fg, furnitureId: furn.id };
                }
              });
              hingeGroup.add(hGroup);
            }

            // Shutter Open / Close rotation: swings outwards to the left
            var isOpen = !!(furn.shutterStates && furn.shutterStates[0]);
            hingeGroup.rotation.y = isOpen ? -Math.PI * 0.55 : 0;
            fg.add(hingeGroup);
          } else {
            // ── FCM-RT (Cookscape): Left 600mm is 100% FIXED, Right 600mm OPENS TO RIGHT ──
            // 1. Left Fixed Panel (Static, NEVER opens, flush, NO handle)
            var fixCx = -dims.W / 2 + 3 + (fixW - 3) / 2;
            var fixMesh = new THREE.Mesh(new THREE.BoxGeometry(fixW - 3, shH, 18), getShutterMaterial(0));
            fixMesh.position.set(fixCx, shutterCenterY, dims.D / 2 - 9);
            fixMesh.castShadow = true;
            fixMesh.receiveShadow = true;
            fixMesh.userData = { isFurniturePart: true, isFixedPanel: true, parentGroup: fg, furnitureId: furn.id };
            fg.add(fixMesh);

            // 2. Right Movable Shutter (Hinged on the RIGHT edge, opens outwards to the right)
            var movLeftX = -dims.W / 2 + 3 + fixW + 3;
            var hingeX = movLeftX + movW; // Hinge is at the far right edge!
            var hingeZ = dims.D / 2 - 9;

            var hingeGroup = new THREE.Group();
            hingeGroup.name = "ShutterHinge_Right";
            hingeGroup.position.set(hingeX, shutterCenterY, hingeZ);
            hingeGroup.userData = { isShutterHinge: true, shutterIdx: 0, furnitureId: furn.id };

            var localX = -movW / 2;
            var movDoor = ArchitecturalRenderer.createShutterDoorGroup(dstyle, movW, shH, getShutterMaterial(1), carcassMat, furn.unitConfig);
            movDoor.position.set(localX, 0, 0);
            movDoor.traverse(function (c) {
              c.userData = { isFurniturePart: true, isShutter: true, isSliding: false, shutterIdx: 0, hingeGroup: hingeGroup, parentGroup: fg, furnitureId: furn.id };
            });
            hingeGroup.add(movDoor);

            // Shutter Pull Handle (Vertical, placed near the left/opening edge of the right door)
            var isProfR = /^(gprof|jprof|gola|profile|edge)$/i.test(String(handleType || ''));
            var hGroup = ArchitecturalRenderer.createHandleMesh(handleType, handleMat, true, isProfR ? Math.max(120, shH - 12) : Math.max(40, shH - 40));
            if (hGroup) {
              var handleX = isProfR ? (-movW + 4) : (-movW + 35); // Flush on edge for profiles, 35mm inset for pulls
              var handleY = isProfR ? 0 : ((isBase || drawersCount > 0) ? shH * 0.25 : 0);
              hGroup.position.set(handleX, handleY, 9);
              hGroup.userData = { isFurniturePart: true, isShutter: true, isSliding: false, shutterIdx: 0, hingeGroup: hingeGroup, parentGroup: fg, furnitureId: furn.id };
              hGroup.traverse(function (c) {
                if (c.isMesh) {
                  c.userData = { isFurniturePart: true, isShutter: true, isSliding: false, shutterIdx: 0, hingeGroup: hingeGroup, parentGroup: fg, furnitureId: furn.id };
                }
              });
              hingeGroup.add(hGroup);
            }

            // Shutter Open / Close rotation: swings outwards to the right
            var isOpen = !!(furn.shutterStates && furn.shutterStates[0]);
            hingeGroup.rotation.y = isOpen ? Math.PI * 0.55 : 0;
            fg.add(hingeGroup);
          }
        } else {
          // Standard Hinged Shutters (Full-height outer doors when drawers are internal!)
          var shW = (dims.W - (numShutters + 1) * 3) / numShutters;
          var shH = Math.max(150, bodyH - (isInternalDrawers ? 0 : totalDrawersH) - 6);
          var hingeY = shutterBaseY + shH / 2;

          // Hairline architectural shadow-reveal backing strip behind vertical shutter seams
          if (dstyle !== 'glass' && numShutters > 1) {
            if (!ArchitecturalRenderer._shutterRevealGeo) {
              var rvGeo = new THREE.BoxGeometry(1, 1, 1);
              rvGeo.userData = { isSharedCachedGeometry: true };
              ArchitecturalRenderer._shutterRevealGeo = rvGeo;
            }
            if (!ArchitecturalRenderer._shutterRevealMat) {
              var rvMat = new THREE.MeshStandardMaterial({ color: 0x161412, roughness: 0.94, metalness: 0.0 });
              rvMat.userData = { isSharedCachedMaterial: true };
              ArchitecturalRenderer._shutterRevealMat = rvMat;
            }
            for (var sv = 1; sv < numShutters; sv++) {
              var seamX = -dims.W / 2 + 1.5 + sv * (shW + 3);
              var revealStrip = new THREE.Mesh(ArchitecturalRenderer._shutterRevealGeo, ArchitecturalRenderer._shutterRevealMat);
              revealStrip.scale.set(3.2, Math.max(40, shH - 4), 10);
              revealStrip.position.set(seamX, hingeY, dims.D / 2 - 19);
              revealStrip.userData = { isFurniturePart: true, isRevealSeam: true, parentGroup: fg, furnitureId: furn.id };
              fg.add(revealStrip);
            }
          }

          for (var s = 0; s < numShutters; s++) {
            var hingeLeft = (s % 2 === 0);
            var sLeftX = -dims.W / 2 + 3 + s * (shW + 3);
            var hingeX = hingeLeft ? sLeftX : (sLeftX + shW);
            var hingeZ = dims.D / 2 - 9;

            var hingeGroup = new THREE.Group();
            hingeGroup.name = "ShutterHinge_" + s;
            hingeGroup.position.set(hingeX, hingeY, hingeZ);
            hingeGroup.userData = { isShutterHinge: true, shutterIdx: s, furnitureId: furn.id };

            var localX = hingeLeft ? (shW / 2) : (-shW / 2);
            var hingedDoor = ArchitecturalRenderer.createShutterDoorGroup(dstyle, shW, shH, getShutterMaterial(s), carcassMat, furn.unitConfig);
            hingedDoor.position.set(localX, 0, 0);
            hingedDoor.traverse(function (c) {
              c.userData = { isFurniturePart: true, isShutter: true, isSliding: false, shutterIdx: s, hingeGroup: hingeGroup, parentGroup: fg, furnitureId: furn.id };
            });
            hingeGroup.add(hingedDoor);

            // Shutter Pull Handle (Horizontal top-edge for base profiles, Vertical for pulls/tall)
            var isProfS = /^(gprof|jprof|gola|profile|edge)$/i.test(String(handleType || ''));
            var isHorizProfS = isProfS && isBase;
            var hGroup = ArchitecturalRenderer.createHandleMesh(handleType, handleMat, !isHorizProfS, isHorizProfS ? Math.max(60, shW - 4) : (isProfS ? Math.max(120, shH - 12) : Math.max(40, shH - 40)));
            if (hGroup) {
              var handleX = isHorizProfS ? (hingeLeft ? (shW / 2) : (-shW / 2)) : (isProfS ? (hingeLeft ? (shW - 4) : (-shW + 4)) : (hingeLeft ? (shW - 25) : (-shW + 25)));
              var handleY = isHorizProfS ? (shH / 2 - 5) : (isProfS ? 0 : ((isBase || drawersCount > 0) ? shH * 0.25 : 0));
              hGroup.position.set(handleX, handleY, 9);
              hGroup.userData = { isFurniturePart: true, isShutter: true, isSliding: false, shutterIdx: s, hingeGroup: hingeGroup, parentGroup: fg, furnitureId: furn.id };
              hGroup.traverse(function (c) {
                if (c.isMesh) {
                  c.userData = { isFurniturePart: true, isShutter: true, isSliding: false, shutterIdx: s, hingeGroup: hingeGroup, parentGroup: fg, furnitureId: furn.id };
                }
              });
              hingeGroup.add(hGroup);
            }

            // Shutter Open / Close rotation (~108 degrees)
            var isOpen = !!(furn.shutterStates && furn.shutterStates[s]);
            if (isOpen) {
              hingeGroup.rotation.y = hingeLeft ? -Math.PI * 0.6 : Math.PI * 0.6;
            } else {
              hingeGroup.rotation.y = 0;
            }

            fg.add(hingeGroup);
          }
        }
      }

      // Position and rotate unit (with elevation from finished floor level!)
      var isLoftUnit = (cat.indexOf('loft') !== -1 || name.indexOf('loft') !== -1 || (furn.id && String(furn.id).indexOf('loft') !== -1) || (furn.code && String(furn.code).indexOf('loft') !== -1));
      var isOpenBoxUnit = !isExplicitFloorBase && (isOpenBox || (name.indexOf('open box') !== -1 || (furn.id && /^(ob-|open-box|ctvw-open|ctvw-obs)/i.test(furn.id))));
      var isSpiceUnit = !isExplicitFloorBase && !isOpenBoxUnit && (cat.indexOf('spice') !== -1 || name.indexOf('spice') !== -1 || (furn.id && String(furn.id).indexOf('spice') !== -1) || (furn.id && String(furn.id).indexOf('sr-') === 0));
      var defElevUnit = isLoftUnit ? 2100 : (isOpenBoxUnit ? 1500 : (isSpiceUnit ? 1350 : (isWall ? 1500 : 0)));
      var isElevatedTypeUnit = !isExplicitFloorBase && (isWall || isLoftUnit || isSpiceUnit || isOpenBoxUnit);
      var hasExplicitFurnElev = (furn.elevation !== undefined && furn.elevation !== null && furn.elevation !== '' && isFinite(parseFloat(furn.elevation)));
      var hasExplicitPosZ = (furn.pos && furn.pos.z !== undefined && furn.pos.z !== null && furn.pos.z !== '' && isFinite(parseFloat(furn.pos.z)));
      var elev = (hasExplicitFurnElev && (!isElevatedTypeUnit || parseFloat(furn.elevation) > 0)) ?
        parseFloat(furn.elevation) :
        ((hasExplicitPosZ && (!isElevatedTypeUnit || parseFloat(furn.pos.z) > 0)) ?
          parseFloat(furn.pos.z) :
          defElevUnit);

      // Photorealistic Contact Shadow Grounding (ambient occlusion under floor units)
      if (elev <= 50) {
        var shadowPlane = ArchitecturalRenderer.createContactShadowPlane(dims.W, dims.D);
        if (shadowPlane) {
          shadowPlane.position.set(0, 1.15 - elev, 0);
          fg.add(shadowPlane);
        }
      }

      // Photorealistic Under-Cabinet LED Task Lighting (strictly for overhead / wall / spice / loft units)
      if (isWall || isLoftUnit || isSpiceUnit || isOpenBoxUnit || elev >= 900) {
        var ledStrip = ArchitecturalRenderer.createUnderCabinetLight(dims.W, dims.D);
        if (ledStrip) {
          ledStrip.position.set(0, 2, 0);
          fg.add(ledStrip);
        }
      }

      var posX = (furn.pos && furn.pos.x) || 0;
      var posY = (furn.pos && furn.pos.y) || 0;
      fg.position.set(posX, elev, posY);
      fg.rotation.y = -(furn.rotY || 0);

      // Placed modular unit is always visible inside 3D architectural room
      fg.visible = true;

      // Add crisp solid black architectural outlines matching walls
      if (!this._furnBorderMat) {
        this._furnBorderMat = new THREE.LineBasicMaterial({ color: 0x000000 });
        this._furnBorderMat.userData = { isSharedCachedMaterial: true };
      }
      var furnBorderTargets = [];
      fg.traverse(function (child) {
        if (child.isMesh && child.geometry && !child.userData.isGltfMesh && !child.userData.isFurnitureBorder) {
          if (child.material && child.material.transparent && child.material.opacity < 0.35) return;
          furnBorderTargets.push(child);
        }
      });
      for (var fbi = 0; fbi < furnBorderTargets.length; fbi++) {
        var fTarget = furnBorderTargets[fbi];
        var fBorderGeo = new THREE.EdgesGeometry(fTarget.geometry, 25);
        var fBorderLines = new THREE.LineSegments(fBorderGeo, this._furnBorderMat);
        fBorderLines.renderOrder = 2;
        fBorderLines.userData = { isFurnitureBorder: true, furnitureId: furn && furn.id };
        fBorderLines.raycast = function () {};
        fTarget.add(fBorderLines);
      }

      return fg;
    } catch (err) {
      console.error('[Orbix 3D] Error building furniture mesh for', (furn && (furn.name || furn.id)), err);
      var fallback = new THREE.Group();
      fallback.name = 'Furniture_' + ((furn && furn.id) || 'fallback');
      fallback.userData = { isFurniture: true, isFurnitureGroup: true, furnitureId: furn && furn.id, furniture: furn };
      var dims = (furn && furn.dimensions) || { W: 600, H: 800, D: 600 };
      var fW = parseFloat(dims.W) || 600, fH = parseFloat(dims.H) || 800, fD = parseFloat(dims.D) || 600;
      var boxMesh = new THREE.Mesh(
        new THREE.BoxGeometry(fW, fH, fD),
        new THREE.MeshStandardMaterial({ color: 0x94A3B8, roughness: 0.5 })
      );
      boxMesh.position.set(0, fH / 2, 0);
      boxMesh.castShadow = true;
      boxMesh.receiveShadow = true;
      fallback.add(boxMesh);
      var posX = (furn && furn.pos && furn.pos.x) || 0;
      var posY = (furn && furn.pos && furn.pos.y) || 0;
      var elev = (furn && furn.elevation !== undefined) ? parseFloat(furn.elevation) : 0;
      fallback.position.set(posX, elev, posY);
      fallback.rotation.y = -(furn && furn.rotY || 0);
      fallback.visible = true;
      return fallback;
    }
  };

  ArchitecturalRenderer.prototype.disposeGroup = function (group) {
    if (!group) return;
    group.traverse(function (obj) {
      if (obj.userData && obj.userData.isGltfMesh) return;
      if (obj.geometry && (!obj.geometry.userData || !obj.geometry.userData.isSharedCachedGeometry)) {
        obj.geometry.dispose();
      }
      if (obj.material) {
        var mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (var i = 0; i < mats.length; i++) {
          var m = mats[i];
          if (m && (!m.userData || !m.userData.isSharedCachedMaterial)) {
            m.dispose();
          }
        }
      }
    });
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     Fast Incremental 3D Unit & Decor Placement / Update / Removal
     Eliminates full scene teardowns and rebuilds (< 1ms instant single-frame execution)
     ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer.prototype.addOrUpdateFurnitureMesh = function (furn, opts) {
    if (!this.scene || typeof THREE === 'undefined') return null;
    if (!this.group || (typeof this.scene.getObjectByName === 'function' && !this.scene.getObjectByName('OrbixHome3D'))) {
      return this.buildHome(this.currentProject || (window.OrbixUI && window.OrbixUI.project));
    }
    if (!furn || !furn.id) return null;
    opts = opts || {};
    var deferRender = !!(opts.deferRender || (typeof window !== 'undefined' && (window._inSetViewDesign || window._batchUpdating3DFurniture)));

    // 1. Find & remove existing mesh for this furniture unit anywhere inside this.group (including OrbixFloor_*)
    var targetParent = null;
    var existingMeshes = [];
    this.group.traverse(function (c) {
      if (c && c.userData && c.userData.isFurnitureGroup && c.userData.furnitureId === furn.id) {
        existingMeshes.push(c);
      }
    });
    for (var i = 0; i < existingMeshes.length; i++) {
      var em = existingMeshes[i];
      if (!targetParent && em.parent) targetParent = em.parent;
      if (em.parent) em.parent.remove(em);
      if (typeof this.disposeGroup === 'function') {
        this.disposeGroup(em);
      }
    }
    if (!targetParent) {
      var actFlId = (this.currentPlan && this.currentPlan.activeFloor) || 'ground';
      if (typeof this.group.getObjectByName === 'function') {
        targetParent = this.group.getObjectByName('OrbixFloor_' + actFlId) || this.group;
      } else {
        targetParent = this.group;
      }
    }

    // 2. Build only this single unit mesh
    var newMesh = this.buildFurnitureMesh(furn);
    if (!newMesh) return null;

    // 3. Fast back-face & alignment wall association
    var walls = (this.currentPlan && this.currentPlan.walls) || [];
    if (typeof this._associateFurnitureWall === 'function') {
      this._associateFurnitureWall(newMesh, furn, walls);
    }

    targetParent.add(newMesh);
    this.group._cacheDirty = true;

    // 4. Keep gizmo attached & trigger render/cutaway only when not inside a batch flush
    if (window.__cc && window.__cc.gl) {
      var gl = window.__cc.gl;
      if (gl.getGizmoFurnId && gl.getGizmoFurnId() === furn.id && gl.gizmoSet) {
        gl.gizmoSet(newMesh, furn.id);
      }
      if (!deferRender) {
        if (gl.updateWallCutaway) gl.updateWallCutaway(true);
        if (gl.apply) gl.apply();
        if (gl.settle) gl.settle();
      }
    }
    return newMesh;
  };

  ArchitecturalRenderer.prototype.removeFurnitureMesh = function (furnId, opts) {
    if (!this.group || !furnId) return;
    opts = opts || {};
    var deferRender = !!(opts.deferRender || (typeof window !== 'undefined' && (window._inSetViewDesign || window._batchUpdating3DFurniture)));
    var toRemove = [];
    this.group.traverse(function (c) {
      if (c && c.userData && c.userData.isFurnitureGroup && c.userData.furnitureId === furnId) {
        toRemove.push(c);
      }
    });
    for (var i = 0; i < toRemove.length; i++) {
      var rm = toRemove[i];
      if (rm.parent) rm.parent.remove(rm);
      if (typeof this.disposeGroup === 'function') {
        this.disposeGroup(rm);
      }
    }
    this.group._cacheDirty = true;
    if (window.__cc && window.__cc.gl) {
      var gl = window.__cc.gl;
      if (gl.getGizmoFurnId && gl.getGizmoFurnId() === furnId && gl.gizmoSet) {
        gl.gizmoSet(null);
      }
      if (!deferRender) {
        if (gl.apply) gl.apply();
        if (gl.settle) gl.settle();
      }
    }
  };

  /* Incremental GPU delta transform update: zero allocation, direct 4x4 matrix update */
  ArchitecturalRenderer.prototype.updateFurnitureTransform = function (furnId, pos, rotY, elevation, opts) {
    if (!this.group || !furnId) return null;
    opts = opts || {};
    var deferRender = !!(opts.deferRender || (typeof window !== 'undefined' && (window._inSetViewDesign || window._batchUpdating3DFurniture)));
    var mesh = null;
    if (typeof this.group.getObjectByName === 'function') {
      mesh = this.group.getObjectByName('Furniture_' + furnId);
    }
    if (!mesh && this.group.children) {
      for (var i = 0; i < this.group.children.length; i++) {
        var c = this.group.children[i];
        if (c && c.userData && c.userData.furnitureId === furnId) {
          mesh = c;
          break;
        }
      }
    }
    if (!mesh) {
      var proj = this.currentProject || (window.OrbixUI && window.OrbixUI.project);
      var plan = proj && proj.plan;
      var furn = plan && plan.furniture && plan.furniture.find(function (f) { return f.id === furnId; });
      if (furn) return this.addOrUpdateFurnitureMesh(furn, opts);
      return null;
    }

    if (pos) {
      var posX = (pos.x !== undefined) ? pos.x : mesh.position.x;
      var posZ = (pos.y !== undefined) ? pos.y : mesh.position.z;
      var elev = (elevation !== undefined && elevation !== null && parseFloat(elevation) >= 0) ?
        parseFloat(elevation) : ((pos.z !== undefined) ? pos.z : mesh.position.y);
      mesh.position.set(posX, elev, posZ);
    }
    if (rotY !== undefined) {
      mesh.rotation.y = -rotY;
    }
    if (typeof mesh.updateMatrix === 'function') mesh.updateMatrix();
    if (typeof mesh.updateMatrixWorld === 'function') mesh.updateMatrixWorld(true);

    if (window.__cc && window.__cc.gl) {
      var gl = window.__cc.gl;
      if (gl.getGizmoFurnId && gl.getGizmoFurnId() === furnId && gl.gizmoSet) {
        gl.gizmoSet(mesh, furnId);
      }
      if (!deferRender && gl.apply) gl.apply(true);
    }
    return mesh;
  };

  ArchitecturalRenderer.prototype.updateSingleFurnitureMesh = function (furn) {
    return this.addOrUpdateFurnitureMesh(furn);
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     TRIMBLE SKETCHUP (.SKP / COLLADA .DAE) EXPORT ENGINE
     Serializes entire 3D project geometry (walls, cutouts, doors, windows,
     room floors, and placed modular cabinetry units) into native SketchUp
     compatible COLLADA XML schema with real-world millimeter scale.
     ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer.prototype.exportToSketchUpCollada = function (project, scene, opts) {
    opts = opts || {};
    var title = (project && project.meta && project.meta.title) || 'Orbix-Project';
    var safeTitle = title.replace(/[^a-zA-Z0-9_\-]/g, '_');

    var homeObj = null;
    var tempHomeBuilt = false;

    if (scene && typeof scene.getObjectByName === 'function') {
      homeObj = scene.getObjectByName('OrbixHome3D');
    }

    // If 3D home is not in the scene, build it now
    if (!homeObj && project && typeof THREE !== 'undefined') {
      homeObj = this.buildHome(project);
      tempHomeBuilt = true;
    }

    var meshes = [];
    function harvestMeshes(node) {
      if (!node) return;
      if (typeof node.updateMatrixWorld === 'function') node.updateMatrixWorld(true);
      node.traverse(function (obj) {
        if (obj.isMesh && obj.visible !== false && obj.geometry) {
          // Skip infinite ground background planes
          var geoParams = obj.geometry.parameters;
          if (geoParams && (geoParams.width > 50000 || geoParams.height > 50000)) return;
          if (obj.name === 'infinite_floor' || obj.name === 'floor_grass') return;
          meshes.push(obj);
        }
      });
    }

    if (homeObj) harvestMeshes(homeObj);

    // Also include customizer units in 3D studio root if present
    if (scene && scene.children) {
      for (var c = 0; c < scene.children.length; c++) {
        var child = scene.children[c];
        if (child !== homeObj && child.type === 'Group') {
          var hasCabinetParts = false;
          child.traverse(function (o) {
            if (o.isMesh && o.userData && (o.userData.role || o.userData.isFurniturePart || o.userData.role === 'box')) {
              hasCabinetParts = true;
            }
          });
          if (hasCabinetParts) harvestMeshes(child);
        }
      }
    }

    // Process Materials
    var materials = {};
    var matCounter = 1;

    meshes.forEach(function (mesh) {
      var mat = mesh.material;
      if (Array.isArray(mat)) mat = mat[0];
      var colorHex = 'CCCCCC';
      var opacity = 1.0;
      var isGlass = false;

      if (mat && mat.color && typeof mat.color.getHexString === 'function') {
        colorHex = mat.color.getHexString().toUpperCase();
      }
      if (mat && typeof mat.opacity === 'number') {
        opacity = mat.opacity;
      }
      if (mat && (mat.transparent || opacity < 0.9 || (mesh.name && mesh.name.toLowerCase().indexOf('glass') !== -1))) {
        isGlass = true;
      }

      var key = colorHex + '_' + (isGlass ? 'glass' : 'solid');
      if (!materials[key]) {
        var r = mat && mat.color ? (mat.color.r !== undefined ? mat.color.r : 0.8) : 0.8;
        var g = mat && mat.color ? (mat.color.g !== undefined ? mat.color.g : 0.8) : 0.8;
        var b = mat && mat.color ? (mat.color.b !== undefined ? mat.color.b : 0.8) : 0.8;
        materials[key] = {
          id: 'mat_' + matCounter++,
          name: (mat && mat.name ? mat.name : 'Mat') + '_' + colorHex,
          hex: colorHex,
          r: Number(r).toFixed(4),
          g: Number(g).toFixed(4),
          b: Number(b).toFixed(4),
          opacity: Number(opacity).toFixed(2),
          isGlass: isGlass
        };
      }
      mesh.userData._skpMat = materials[key];
    });

    // Build Effects and Materials XML
    var effectsXml = [];
    var matsXml = [];
    Object.keys(materials).forEach(function (k) {
      var m = materials[k];
      effectsXml.push([
        '    <effect id="' + m.id + '-effect">',
        '      <profile_COMMON>',
        '        <technique sid="common">',
        '          <phong>',
        '            <emission><color>0 0 0 1</color></emission>',
        '            <ambient><color>0.08 0.08 0.08 1</color></ambient>',
        '            <diffuse><color>' + m.r + ' ' + m.g + ' ' + m.b + ' 1</color></diffuse>',
        '            <specular><color>0.25 0.25 0.25 1</color></specular>',
        '            <shininess><float>20</float></shininess>',
        '            <transparent opaque="A_ONE"><color>1 1 1 ' + m.opacity + '</color></transparent>',
        '            <transparency><float>' + m.opacity + '</float></transparency>',
        '          </phong>',
        '        </technique>',
        '      </profile_COMMON>',
        '    </effect>'
      ].join('\n'));

      matsXml.push([
        '    <material id="' + m.id + '" name="' + m.name + '">',
        '      <instance_effect url="#' + m.id + '-effect"/>',
        '    </material>'
      ].join('\n'));
    });

    // Build Geometries & Nodes XML
    var geomsXml = [];
    var nodesXml = [];
    var geomCounter = 1;
    var totalTriangles = 0;

    var Vec3 = (typeof THREE !== 'undefined' && THREE.Vector3) ? THREE.Vector3 : null;

    meshes.forEach(function (mesh) {
      var geom = mesh.geometry;
      if (!geom || !geom.attributes || !geom.attributes.position) return;
      var posAttr = geom.attributes.position;
      if (posAttr.count < 3) return;

      var geomId = 'geom_' + geomCounter++;
      var meshName = mesh.name || (mesh.parent && mesh.parent.name) || ('Mesh_' + geomCounter);
      meshName = meshName.replace(/[^a-zA-Z0-9_\-]/g, '_');

      var mWorld = mesh.matrixWorld;
      var coords = [];
      var v = Vec3 ? new Vec3() : { x: 0, y: 0, z: 0 };

      for (var i = 0; i < posAttr.count; i++) {
        if (Vec3) {
          v.fromBufferAttribute(posAttr, i);
          if (mWorld) v.applyMatrix4(mWorld);
        } else {
          v.x = posAttr.getX ? posAttr.getX(i) : posAttr.array[i * 3];
          v.y = posAttr.getY ? posAttr.getY(i) : posAttr.array[i * 3 + 1];
          v.z = posAttr.getZ ? posAttr.getZ(i) : posAttr.array[i * 3 + 2];
        }
        coords.push(v.x.toFixed(2) + ' ' + v.y.toFixed(2) + ' ' + v.z.toFixed(2));
      }

      var indexAttr = geom.index;
      var indexList = [];
      var triCount = 0;

      if (indexAttr) {
        triCount = Math.floor(indexAttr.count / 3);
        for (var j = 0; j < indexAttr.count; j++) {
          indexList.push(indexAttr.getX ? indexAttr.getX(j) : indexAttr.array[j]);
        }
      } else {
        triCount = Math.floor(posAttr.count / 3);
        for (var k = 0; k < posAttr.count; k++) {
          indexList.push(k);
        }
      }
      totalTriangles += triCount;

      var matObj = mesh.userData._skpMat || { id: 'mat_default' };

      geomsXml.push([
        '    <geometry id="' + geomId + '" name="' + meshName + '">',
        '      <mesh>',
        '        <source id="' + geomId + '-positions">',
        '          <float_array id="' + geomId + '-positions-array" count="' + (posAttr.count * 3) + '">' + coords.join(' ') + '</float_array>',
        '          <technique_common>',
        '            <accessor source="#' + geomId + '-positions-array" count="' + posAttr.count + '" stride="3">',
        '              <param name="X" type="float"/>',
        '              <param name="Y" type="float"/>',
        '              <param name="Z" type="float"/>',
        '            </accessor>',
        '          </technique_common>',
        '        </source>',
        '        <vertices id="' + geomId + '-vertices">',
        '          <input semantic="POSITION" source="#' + geomId + '-positions"/>',
        '        </vertices>',
        '        <triangles count="' + triCount + '" material="' + matObj.id + '">',
        '          <input semantic="VERTEX" source="#' + geomId + '-vertices" offset="0"/>',
        '          <p>' + indexList.join(' ') + '</p>',
        '        </triangles>',
        '      </mesh>',
        '    </geometry>'
      ].join('\n'));

      nodesXml.push([
        '      <node id="node_' + geomId + '" name="' + meshName + '">',
        '        <instance_geometry url="#' + geomId + '">',
        '          <bind_material>',
        '            <technique_common>',
        '              <instance_material symbol="' + matObj.id + '" target="#' + matObj.id + '"/>',
        '            </technique_common>',
        '          </bind_material>',
        '        </instance_geometry>',
        '      </node>'
      ].join('\n'));
    });

    var now = new Date().toISOString();
    var xml = [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">',
      '  <asset>',
      '    <contributor>',
      '      <author>Studio@IB</author>',
      '      <authoring_tool>Studio@IB 3D CAD to Trimble SketchUp Exporter</authoring_tool>',
      '    </contributor>',
      '    <created>' + now + '</created>',
      '    <modified>' + now + '</modified>',
      '    <unit name="millimeter" meter="0.001"/>',
      '    <up_axis>Y_UP</up_axis>',
      '  </asset>',
      '  <library_effects>',
      effectsXml.join('\n'),
      '  </library_effects>',
      '  <library_materials>',
      matsXml.join('\n'),
      '  </library_materials>',
      '  <library_geometries>',
      geomsXml.join('\n'),
      '  </library_geometries>',
      '  <library_visual_scenes>',
      '    <visual_scene id="Scene" name="' + safeTitle + '">',
      nodesXml.join('\n'),
      '    </visual_scene>',
      '  </library_visual_scenes>',
      '  <scene>',
      '    <instance_visual_scene url="#Scene"/>',
      '  </scene>',
      '</COLLADA>'
    ].join('\n');

    return {
      colladaXml: xml,
      filename: safeTitle + '-sketchup.dae',
      skpFilename: safeTitle + '.skp',
      stats: {
        title: title,
        walls: (project && project.plan && project.plan.walls ? project.plan.walls.length : 0),
        openings: (project && project.plan && project.plan.openings ? project.plan.openings.length : 0),
        furniture: (project && project.plan && project.plan.furniture ? project.plan.furniture.length : 0),
        rooms: (project && project.plan && project.plan.rooms ? project.plan.rooms.length : 0),
        meshCount: meshes.length,
        triangleCount: totalTriangles
      }
    };
  };

  // Static helper method
  ArchitecturalRenderer.exportSketchUp = function (project, scene, opts) {
    var renderer = new ArchitecturalRenderer(scene);
    return renderer.exportToSketchUpCollada(project, scene, opts);
  };

  /* ─────────────────────────────────────────────────────────────────────────────
     BLENDER CYCLES PHOTOREALISTIC RAYTRACING SCENE EXPORTER (.CYCLES.JSON)
     Serializes complete room architecture, modular cabinetry, PBR materials,
     window locations, camera, and lighting parameters (Daylight %, Interior Fill W,
     Exposure EV) for raytracing in Blender Cycles.
     ───────────────────────────────────────────────────────────────────────────── */
  ArchitecturalRenderer.prototype.exportToCyclesJson = function (project, scene, opts) {
    opts = opts || {};
    var title = (project && project.meta && project.meta.title) || 'Orbix-Kitchen';
    var safeTitle = title.replace(/[^a-zA-Z0-9_\-]/g, '_');

    var homeObj = null;
    if (scene && typeof scene.getObjectByName === 'function') {
      homeObj = scene.getObjectByName('OrbixHome3D');
    }
    if (!homeObj && project && typeof THREE !== 'undefined') {
      homeObj = this.buildHome(project);
    }

    var meshes = [];
    function isNodeVisible(obj) {
      var cur = obj;
      while (cur) {
        if (cur.visible === false) return false;
        cur = cur.parent;
      }
      return true;
    }

    function harvestMeshes(node) {
      if (!node) return;
      if (typeof node.updateMatrixWorld === 'function') node.updateMatrixWorld(true);
      node.traverse(function (obj) {
        if (obj.isMesh && isNodeVisible(obj) && obj.geometry) {
          var geoParams = obj.geometry.parameters;
          if (geoParams && (geoParams.width > 50000 || geoParams.height > 50000)) return;
          if (obj.name === 'infinite_floor' || obj.name === 'floor_grass') return;

          // Propagate role from ancestors if not directly defined on mesh
          if (!obj.userData.role) {
            var cur = obj;
            while (cur) {
              if (cur.name && (cur.name.indexOf('Wall_') === 0 || cur.name.indexOf('Floor_') === 0)) {
                obj.userData.role = (cur.name.indexOf('Floor_') === 0) ? 'floor' : 'wall';
                break;
              }
              if (cur.userData && (cur.userData.isWall || cur.userData.isSkirting || cur.userData.isDadoTile)) {
                obj.userData.role = 'wall';
                break;
              }
              cur = cur.parent;
            }
          }
          meshes.push(obj);
        }
      });
    }

    if (homeObj) harvestMeshes(homeObj);

    if (scene && scene.children) {
      for (var c = 0; c < scene.children.length; c++) {
        var child = scene.children[c];
        if (child !== homeObj && child.type === 'Group') {
          var hasCabinetParts = false;
          child.traverse(function (o) {
            if (o.isMesh && o.userData && (o.userData.role || o.userData.isFurniturePart || o.userData.role === 'box')) {
              hasCabinetParts = true;
            }
          });
          if (hasCabinetParts) harvestMeshes(child);
        }
      }
    }

    // Process Materials
    var materials = {};
    var matCounter = 1;

    meshes.forEach(function (mesh) {
      var mat = mesh.material;
      if (Array.isArray(mat)) mat = mat[0];
      if (!mat) return;

      var matKey = mat.uuid || ('mat_' + matCounter++);
      if (!materials[matKey]) {
        var baseColor = [0.8, 0.8, 0.8];
        if (mat.color && typeof mat.color.r === 'number') {
          baseColor = [
            parseFloat(mat.color.r.toFixed(3)),
            parseFloat(mat.color.g.toFixed(3)),
            parseFloat(mat.color.b.toFixed(3))
          ];
        }

        var roughness = (typeof mat.roughness === 'number') ? parseFloat(mat.roughness.toFixed(3)) : 0.45;
        var metallic = (typeof mat.metalness === 'number') ? parseFloat(mat.metalness.toFixed(3)) : 0.0;
        var transmission = (typeof mat.transmission === 'number') ? parseFloat(mat.transmission.toFixed(3)) : 0.0;
        var ior = (typeof mat.ior === 'number') ? parseFloat(mat.ior.toFixed(3)) : 1.45;
        var clearcoat = (typeof mat.clearcoat === 'number') ? parseFloat(mat.clearcoat.toFixed(3)) : 0.0;
        var clearcoatRoughness = (typeof mat.clearcoatRoughness === 'number') ? parseFloat(mat.clearcoatRoughness.toFixed(3)) : 0.08;
        var emissiveCol = [0, 0, 0];
        if (mat.emissive && typeof mat.emissive.r === 'number') {
          emissiveCol = [
            parseFloat(mat.emissive.r.toFixed(3)),
            parseFloat(mat.emissive.g.toFixed(3)),
            parseFloat(mat.emissive.b.toFixed(3))
          ];
        }
        var emissiveIntensity = (typeof mat.emissiveIntensity === 'number') ? parseFloat(mat.emissiveIntensity.toFixed(3)) : 0.0;

        materials[matKey] = {
          name: mat.name || ('Material_' + Object.keys(materials).length),
          baseColor: baseColor,
          roughness: roughness,
          metallic: metallic,
          transmission: transmission,
          ior: ior,
          clearcoat: clearcoat,
          clearcoatRoughness: clearcoatRoughness,
          emissive: emissiveCol,
          emissiveIntensity: emissiveIntensity,
          opacity: (typeof mat.opacity === 'number') ? mat.opacity : 1.0
        };
      }
      mesh.userData.cyclesMatId = matKey;
    });

    // Process Objects & Geometry
    var objects = [];
    var totalTriangles = 0;

    meshes.forEach(function (mesh, mIdx) {
      var geo = mesh.geometry;
      var posAttr = geo.getAttribute ? geo.getAttribute('position') : null;
      if (!posAttr) return;

      var indexAttr = geo.getIndex ? geo.getIndex() : null;
      var vertices = [];
      var faces = [];

      var v = new THREE.Vector3();
      for (var vi = 0; vi < posAttr.count; vi++) {
        v.fromBufferAttribute(posAttr, vi);
        v.applyMatrix4(mesh.matrixWorld);
        vertices.push([
          parseFloat((v.x / 1000).toFixed(4)),
          parseFloat((-v.z / 1000).toFixed(4)),
          parseFloat((v.y / 1000).toFixed(4))
        ]);
      }

      if (indexAttr) {
        for (var fi = 0; fi < indexAttr.count; fi += 3) {
          faces.push([indexAttr.getX(fi), indexAttr.getX(fi + 1), indexAttr.getX(fi + 2)]);
          totalTriangles++;
        }
      } else {
        for (var vi2 = 0; vi2 < posAttr.count; vi2 += 3) {
          faces.push([vi2, vi2 + 1, vi2 + 2]);
          totalTriangles++;
        }
      }

      objects.push({
        name: (mesh.name || ('Object_' + (mIdx + 1))),
        role: mesh.userData.role || '',
        material: mesh.userData.cyclesMatId,
        vertices: vertices,
        faces: faces
      });
    });

    // Calculate scene bounding box across harvested geometry
    var bboxMin = { x: Infinity, y: Infinity, z: Infinity };
    var bboxMax = { x: -Infinity, y: -Infinity, z: -Infinity };
    var hasValidGeo = false;

    meshes.forEach(function (mesh) {
      if (!mesh.geometry) return;
      if (!mesh.geometry.boundingBox) {
        try { mesh.geometry.computeBoundingBox(); } catch (_) { }
      }
      var b = mesh.geometry.boundingBox;
      if (!b) return;
      var vMin = b.min.clone().applyMatrix4(mesh.matrixWorld);
      var vMax = b.max.clone().applyMatrix4(mesh.matrixWorld);
      bboxMin.x = Math.min(bboxMin.x, vMin.x, vMax.x);
      bboxMin.y = Math.min(bboxMin.y, vMin.y, vMax.y);
      bboxMin.z = Math.min(bboxMin.z, vMin.z, vMax.z);
      bboxMax.x = Math.max(bboxMax.x, vMin.x, vMax.x);
      bboxMax.y = Math.max(bboxMax.y, vMin.y, vMax.y);
      bboxMax.z = Math.max(bboxMax.z, vMin.z, vMax.z);
      hasValidGeo = true;
    });

    var geoCenter = hasValidGeo
      ? { x: (bboxMin.x + bboxMax.x) / 2, y: (bboxMin.y + bboxMax.y) / 2, z: (bboxMin.z + bboxMax.z) / 2 }
      : { x: 0, y: 1200, z: 0 };
    var geoSize = hasValidGeo
      ? { x: bboxMax.x - bboxMin.x, y: bboxMax.y - bboxMin.y, z: bboxMax.z - bboxMin.z }
      : { x: 4000, y: 2400, z: 4000 };
    var maxDim = Math.max(geoSize.x, geoSize.y, geoSize.z, 2200);

    // Camera parameters auto-centered on project geometry
    var camData = {
      position: [
        parseFloat(((geoCenter.x + Math.sin(0.6) * maxDim * 1.4) / 1000).toFixed(4)),
        parseFloat(((-geoCenter.z - Math.cos(0.6) * maxDim * 1.4) / 1000).toFixed(4)),
        parseFloat(((geoCenter.y + maxDim * 0.5) / 1000).toFixed(4))
      ],
      target: [
        parseFloat((geoCenter.x / 1000).toFixed(4)),
        parseFloat((-geoCenter.z / 1000).toFixed(4)),
        parseFloat((geoCenter.y / 1000).toFixed(4))
      ],
      fov: 50
    };
    var actualCam = (window.GL && typeof window.GL.getCamera === 'function') ? window.GL.getCamera() : ((window.__cc && window.__cc.gl && typeof window.__cc.gl.getCamera === 'function') ? window.__cc.gl.getCamera() : null);
    var tgt = (window.GL && window.GL.getTarget && window.GL.getTarget()) ? window.GL.getTarget() : geoCenter;

    if (actualCam && actualCam.position) {
      // If user camera target is reasonably near the geometry, use actual user vantage
      var distToCenter = Math.hypot(tgt.x - geoCenter.x, tgt.z - geoCenter.z);
      var effectiveTgt = (distToCenter < maxDim * 1.5) ? tgt : geoCenter;

      camData.position = [
        parseFloat((actualCam.position.x / 1000).toFixed(4)),
        parseFloat((-actualCam.position.z / 1000).toFixed(4)),
        parseFloat((actualCam.position.y / 1000).toFixed(4))
      ];
      camData.target = [
        parseFloat((effectiveTgt.x / 1000).toFixed(4)),
        parseFloat((-effectiveTgt.z / 1000).toFixed(4)),
        parseFloat((effectiveTgt.y / 1000).toFixed(4))
      ];
      camData.fov = actualCam.fov || 50;
    } else if (window.GL && typeof window.GL.getCam === 'function') {
      var gc = window.GL.getCam();
      var dist = (window.GL.getDist ? window.GL.getDist() : 3500) / Math.max(0.18, 1 + (gc.zoom || 0));
      var yawRad = (gc.yaw || 0) * Math.PI / 180;
      var pitchRad = -(gc.pitch || 0) * Math.PI / 180;

      var cx = geoCenter.x + Math.sin(yawRad) * Math.cos(pitchRad) * dist;
      var cy = geoCenter.y + Math.sin(pitchRad) * dist;
      var cz = geoCenter.z + Math.cos(yawRad) * Math.cos(pitchRad) * dist;

      camData.position = [
        parseFloat((cx / 1000).toFixed(4)),
        parseFloat((-cz / 1000).toFixed(4)),
        parseFloat((cy / 1000).toFixed(4))
      ];
      camData.target = [
        parseFloat((geoCenter.x / 1000).toFixed(4)),
        parseFloat((-geoCenter.z / 1000).toFixed(4)),
        parseFloat((geoCenter.y / 1000).toFixed(4))
      ];
      if (opts.camera && opts.camera.fov) camData.fov = opts.camera.fov;
    }

    // Windows
    var windows = [];
    var pOpenings = (project && project.plan && project.plan.openings) || [];
    var pWalls = (project && project.plan && project.plan.walls) || [];

    pOpenings.forEach(function (op) {
      if (op.type === 'window') {
        var w = pWalls.find(function (wObj) { return wObj.id === op.wallId; });
        if (w) {
          var dx = w.end.x - w.start.x, dy = w.end.y - w.start.y;
          var wLen = Math.hypot(dx, dy) || 1;
          var ux = dx / wLen, uy = dy / wLen;
          var nx = -uy, ny = ux;
          var off = (typeof op.offset === 'number') ? op.offset : (wLen / 2);
          var wx = w.start.x + ux * off;
          var wy = w.start.y + uy * off;
          var sillH = (typeof op.sillHeight === 'number') ? op.sillHeight : 900;
          var winH = op.height || 1200;
          var wz = sillH + winH / 2;

          windows.push({
            pos: [
              parseFloat((wx / 1000).toFixed(4)),
              parseFloat((-wy / 1000).toFixed(4)),
              parseFloat((wz / 1000).toFixed(4))
            ],
            width: parseFloat(((op.width || 1200) / 1000).toFixed(3)),
            height: parseFloat((winH / 1000).toFixed(3)),
            normal: [parseFloat(nx.toFixed(3)), parseFloat((-ny).toFixed(3)), 0]
          });
        }
      }
    });

    var pLights = (project && project.plan && project.plan.lights) || [];
    var customLights = pLights.filter(function (lt) { return lt && lt.pos && lt.enabled !== false; }).map(function (lt) {
      var elevM = ((lt.elevation !== undefined && isFinite(parseFloat(lt.elevation))) ? parseFloat(lt.elevation) : 2760) / 1000;
      return {
        id: lt.id,
        type: lt.type || 'spot',
        name: lt.name || 'Light',
        pos: [
          parseFloat((lt.pos.x / 1000).toFixed(4)),
          parseFloat((-lt.pos.y / 1000).toFixed(4)),
          parseFloat(elevM.toFixed(4))
        ],
        kelvin: lt.kelvin || 2700,
        color: lt.color || (Core.kelvinToHex ? Core.kelvinToHex(lt.kelvin || 2700) : '#FFBA63'),
        intensity: (lt.intensity !== undefined ? parseFloat(lt.intensity) : 1.6),
        distance: parseFloat((((lt.distance || 4500)) / 1000).toFixed(3)),
        angleDeg: lt.angleDeg || 60,
        width: parseFloat((((lt.width || 1200)) / 1000).toFixed(3)),
        rotY: lt.rotY || 0
      };
    });

    var curTod = (typeof window !== 'undefined' && window.current3DTimeOfDay) ? window.current3DTimeOfDay : 'day';
    var cyclesExportData = {
      version: '1.1',
      generator: 'Studio@IB Blender Cycles Exporter',
      timestamp: new Date().toISOString(),
      project: {
        title: title
      },
      renderSettings: {
        resolution: opts.resolution || [3840, 2160],
        samples: opts.samples || 128,
        denoiser: 'OPENIMAGEDENOISE',
        engine: 'CYCLES'
      },
      lighting: {
        timeOfDay: curTod,
        daylightPercent: (opts.daylightPercent !== undefined ? opts.daylightPercent : 20),
        interiorFillWatts: (opts.interiorFillWatts !== undefined ? opts.interiorFillWatts : 10),
        exposureEV: (opts.exposureEV !== undefined ? opts.exposureEV : 0.0),
        customLights: customLights
      },
      camera: camData,
      windows: windows,
      lights: customLights,
      materials: materials,
      objects: objects
    };

    var jsonStr = JSON.stringify(cyclesExportData, null, 2);

    return {
      cyclesJson: jsonStr,
      filename: safeTitle + '.cycles.json',
      stats: {
        title: title,
        walls: pWalls.length,
        openings: pOpenings.length,
        furniture: (project && project.plan && project.plan.furniture ? project.plan.furniture.length : 0),
        meshCount: objects.length,
        triangleCount: totalTriangles,
        daylightPercent: cyclesExportData.lighting.daylightPercent,
        interiorFillWatts: cyclesExportData.lighting.interiorFillWatts,
        exposureEV: cyclesExportData.lighting.exposureEV
      }
    };
  };

  ArchitecturalRenderer.exportCycles = function (project, scene, opts) {
    var renderer = new ArchitecturalRenderer(scene);
    return renderer.exportToCyclesJson(project, scene, opts);
  };

  return ArchitecturalRenderer;
});
