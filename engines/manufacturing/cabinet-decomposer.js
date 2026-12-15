/* ═══════════════════════════════════════════════════════════════════════════════
   ORBIX MANUFACTURING ENGINE — Cabinet Decomposer, Edge Banding & 32mm CNC Drilling
   UMD module: runs identically in Node.js (server/services) and Browser (build.py)
   Standard factory defaults: 18 mm Core (Carcass/Shutter/Shelves), 8 mm Back Panel
   ═══════════════════════════════════════════════════════════════════════════════ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.OrbixCabinetDecomposer = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DEFAULTS = {
    coreThickness: 18,
    backThickness: 8,
    shutterGapMm: 3,
    backRecessMm: 10,
    shelfSetbackMm: 25,
    systemPitchMm: 32,
    hingeCupDiaMm: 35,
    hingeCupOffsetMm: 22.5,
    shelfPinDiaMm: 5,
    shelfPinSetbackMm: 37
  };

  function isExcludedDecor(f) {
    if (!f) return true;
    var cat = String(f.category || '').toLowerCase();
    return !!(
      f.isDecor ||
      f.excludeFromPricing ||
      cat === 'decor' ||
      cat === 'appliance_decor' ||
      cat === 'wall_paneling' ||
      cat === 'structural' ||
      cat === 'civil'
    );
  }

  function hingeCountForHeight(hMm) {
    if (hMm <= 900) return 2;
    if (hMm <= 1500) return 3;
    if (hMm <= 2000) return 4;
    return 5;
  }

  function buildHingeDrillingOps(shutterW, shutterH, side) {
    var count = hingeCountForHeight(shutterH);
    var ops = [];
    var edgeX = side === 'right' ? (shutterW - DEFAULTS.hingeCupOffsetMm) : DEFAULTS.hingeCupOffsetMm;
    var topY = 100;
    var botY = Math.max(topY + 100, shutterH - 100);
    for (var i = 0; i < count; i++) {
      var t = count === 1 ? 0.5 : i / (count - 1);
      var y = Math.round(topY + t * (botY - topY));
      ops.push({
        op: 'hinge_cup',
        xMm: edgeX,
        yMm: y,
        diaMm: DEFAULTS.hingeCupDiaMm,
        depthMm: 12.5
      });
    }
    return ops;
  }

  function buildSideLineBoringOps(panelW, panelH, isLeft) {
    var ops = [];
    var frontX = isLeft ? (panelW - DEFAULTS.shelfPinSetbackMm) : DEFAULTS.shelfPinSetbackMm;
    var backX = isLeft ? DEFAULTS.shelfPinSetbackMm : (panelW - DEFAULTS.shelfPinSetbackMm);
    var startY = 160;
    var endY = Math.max(startY, panelH - 160);
    for (var y = startY; y <= endY; y += DEFAULTS.systemPitchMm * 2) {
      ops.push({ op: 'shelf_pin', xMm: frontX, yMm: Math.round(y), diaMm: DEFAULTS.shelfPinDiaMm, depthMm: 12 });
      ops.push({ op: 'shelf_pin', xMm: backX, yMm: Math.round(y), diaMm: DEFAULTS.shelfPinDiaMm, depthMm: 12 });
    }
    // Confirmat / dowel end-joints top & bottom
    [9, Math.max(9, panelH - 9)].forEach(function (jy) {
      ops.push({ op: 'dowel_joint', xMm: 50, yMm: jy, diaMm: 8, depthMm: 14 });
      ops.push({ op: 'dowel_joint', xMm: Math.max(60, panelW - 50), yMm: jy, diaMm: 8, depthMm: 14 });
    });
    return ops;
  }

  function parseEdgeThicknessMm(edgeVal) {
    if (!edgeVal) return 0;
    var m = String(edgeVal).match(/(\d+(?:\.\d+)?)/);
    return m ? parseFloat(m[1]) : 0.8;
  }

  function calcEdgeBandMm(L, W, eTop, eBot, eLeft, eRight) {
    return (eTop ? L : 0) + (eBot ? L : 0) + (eLeft ? W : 0) + (eRight ? W : 0);
  }

  function makePart(opts) {
    var finL = Math.max(40, Math.round(opts.lengthMm));
    var finW = Math.max(40, Math.round(opts.widthMm));
    var deductEdge = opts.deductEdgeBand !== false;
    var overhang = Math.max(0, Number(opts.overhangMm) || 0);
    var tTop = parseEdgeThicknessMm(opts.edgeTop);
    var tBot = parseEdgeThicknessMm(opts.edgeBottom);
    var tLeft = parseEdgeThicknessMm(opts.edgeLeft);
    var tRight = parseEdgeThicknessMm(opts.edgeRight);

    // Top/Bottom edge bands sit along Length, so they add to Width; Left/Right add to Length
    var cutL = Math.max(40, Math.round((finL - (deductEdge ? (tLeft + tRight) : 0) + overhang) * 10) / 10);
    var cutW = Math.max(40, Math.round((finW - (deductEdge ? (tTop + tBot) : 0) + overhang) * 10) / 10);
    var qty = Math.max(1, Math.round(opts.qty || 1));
    var ebPerPiece = calcEdgeBandMm(finL, finW, opts.edgeTop, opts.edgeBottom, opts.edgeLeft, opts.edgeRight);
    return {
      unitId: opts.unitId,
      unitName: opts.unitName,
      roomName: opts.roomName || 'Unassigned',
      partName: opts.partName,
      partCode: opts.partCode,
      material: opts.material,
      thickness: opts.thickness,
      finishedLengthMm: finL,
      finishedWidthMm: finW,
      lengthMm: cutL,
      widthMm: cutW,
      qty: qty,
      grain: opts.grain || 'vertical',
      edgeTop: opts.edgeTop || '',
      edgeBottom: opts.edgeBottom || '',
      edgeLeft: opts.edgeLeft || '',
      edgeRight: opts.edgeRight || '',
      edgeBandMm: ebPerPiece * qty,
      drillingOps: opts.drillingOps || [],
      labelCode: opts.unitCode + '-' + opts.partCode
    };
  }

  function decomposeUnit(furn, idx, roomMap, opts) {
    opts = opts || {};
    var coreT = Number(opts.coreThickness) || DEFAULTS.coreThickness;
    var backT = Number(opts.backThickness) || DEFAULTS.backThickness;
    var dims = furn.dimensions || { W: 600, H: 750, D: 560 };
    var W = Math.max(150, Number(dims.W) || 600);
    var H = Math.max(150, Number(dims.H) || 750);
    var D = Math.max(18, Number(dims.D) || 560);

    var cfg = furn.unitConfig || {};
    var mats = furn.materials || {};
    var shutterMat = cfg.shutterCol || (mats.shutter && mats.shutter.finish) || 'Standard Shutter 18mm';
    var rawCarcassMat = cfg.carcassCol || (mats.carcass && mats.carcass.finish) || 'BWR Plywood 18mm';
    var carcassMat = opts.commonCarcass ? ('BWR Plywood (' + coreT + 'mm Common)') : rawCarcassMat;
    var backMat = cfg.backCol || 'Plywood 8mm';

    // Solid/matte finishes have no directional wood grain and can rotate 90 deg for higher sheet yield
    var isWoodGrainMat = /wood|walnut|teak|oak|ash|pine|maple|mahogany|grain|veneer|timber/i.test(shutterMat);
    var shutterGrain = (opts.rotateSolids && !isWoodGrainMat) ? 'none' : 'vertical';

    var unitCode = 'U' + String(idx + 1).padStart(2, '0');
    var unitName = furn.name || furn.code || unitCode;
    var roomName = (furn.roomId && roomMap[furn.roomId]) ? roomMap[furn.roomId] : (furn.roomName || 'Main Room');
    var isOnlyShutter = !!(cfg.isOnlyShutter || (furn.name && /\bo\/?s\b/i.test(furn.name)) || D <= 30);

    var parts = [];
    var addPart = function (pOpts) {
      parts.push(makePart(Object.assign({
        deductEdgeBand: opts.deductEdgeBand !== false,
        overhangMm: opts.overhangMm || 0
      }, pOpts)));
    };
    var hw = { hinges: 0, drawerRunners: 0, shelfPins: 0, hangRods: 0, handles: 0, minifix: 0 };

    var shutters = Math.max(0, Number(cfg.shutters !== undefined ? cfg.shutters : (W >= 700 ? 2 : 1)));
    var shelves = Math.max(0, Number(cfg.shelves !== undefined ? cfg.shelves : (H >= 1500 ? 3 : 1)));
    var drawers = Math.max(0, Number(cfg.drawers || 0));
    var sections = Math.max(1, Number(cfg.sections || (W >= 1200 ? 2 : 1)));
    var isSliding = !!(cfg.type === 'sliding' || (furn.name && /sliding/i.test(furn.name)));

    if (!isOnlyShutter) {
      // 1. Left & Right Gables (18mm)
      addPart({
        unitId: furn.id, unitName: unitName, unitCode: unitCode, roomName: roomName,
        partName: 'Left Side Panel', partCode: 'SIDE-L', material: carcassMat, thickness: coreT,
        lengthMm: H, widthMm: D, qty: 1, grain: opts.lockCarcassGrain ? 'vertical' : 'none', isCarcass: true,
        edgeTop: '0.8mm', edgeBottom: '0.8mm', edgeLeft: '0.8mm', edgeRight: '',
        drillingOps: buildSideLineBoringOps(D, H, true)
      });
      addPart({
        unitId: furn.id, unitName: unitName, unitCode: unitCode, roomName: roomName,
        partName: 'Right Side Panel', partCode: 'SIDE-R', material: carcassMat, thickness: coreT,
        lengthMm: H, widthMm: D, qty: 1, grain: opts.lockCarcassGrain ? 'vertical' : 'none', isCarcass: true,
        edgeTop: '0.8mm', edgeBottom: '0.8mm', edgeLeft: '', edgeRight: '0.8mm',
        drillingOps: buildSideLineBoringOps(D, H, false)
      });

      // 2. Top & Bottom Panels (18mm)
      var innerW = Math.max(100, W - 2 * coreT);
      addPart({
        unitId: furn.id, unitName: unitName, unitCode: unitCode, roomName: roomName,
        partName: 'Top Panel', partCode: 'TOP', material: carcassMat, thickness: coreT,
        lengthMm: innerW, widthMm: D, qty: 1, grain: opts.lockCarcassGrain ? 'horizontal' : 'none', isCarcass: true,
        edgeTop: '0.8mm', edgeBottom: '', edgeLeft: '', edgeRight: ''
      });
      addPart({
        unitId: furn.id, unitName: unitName, unitCode: unitCode, roomName: roomName,
        partName: 'Bottom Panel', partCode: 'BOT', material: carcassMat, thickness: coreT,
        lengthMm: innerW, widthMm: D, qty: 1, grain: opts.lockCarcassGrain ? 'horizontal' : 'none', isCarcass: true,
        edgeTop: '0.8mm', edgeBottom: '', edgeLeft: '', edgeRight: ''
      });
      hw.minifix += 8;

      // 3. Internal Vertical Partitions if multi-section
      if (sections > 1) {
        addPart({
          unitId: furn.id, unitName: unitName, unitCode: unitCode, roomName: roomName,
          partName: 'Vertical Partition', partCode: 'PART-V', material: carcassMat, thickness: coreT,
          lengthMm: Math.max(100, H - 2 * coreT), widthMm: Math.max(100, D - DEFAULTS.shelfSetbackMm),
          qty: sections - 1, grain: opts.lockCarcassGrain ? 'vertical' : 'none', isCarcass: true,
          edgeTop: '0.8mm', edgeBottom: '', edgeLeft: '', edgeRight: ''
        });
        hw.minifix += (sections - 1) * 4;
      }

      // 4. Adjustable Shelves (18mm)
      if (shelves > 0) {
        var shelfLen = Math.max(100, Math.round((innerW - (sections - 1) * coreT) / sections));
        var shelfWid = Math.max(100, D - DEFAULTS.shelfSetbackMm);
        addPart({
          unitId: furn.id, unitName: unitName, unitCode: unitCode, roomName: roomName,
          partName: 'Internal Shelf', partCode: 'SHELF', material: carcassMat, thickness: coreT,
          lengthMm: shelfLen, widthMm: shelfWid, qty: shelves * sections, grain: opts.lockCarcassGrain ? 'horizontal' : 'none', isCarcass: true,
          edgeTop: '0.8mm', edgeBottom: '', edgeLeft: '', edgeRight: ''
        });
        hw.shelfPins += shelves * sections * 4;
      }

      // 5. Back Panel (8mm)
      addPart({
        unitId: furn.id, unitName: unitName, unitCode: unitCode, roomName: roomName,
        partName: 'Back Panel (8mm)', partCode: 'BACK-8', material: backMat, thickness: backT,
        lengthMm: Math.max(100, H - DEFAULTS.backRecessMm),
        widthMm: Math.max(100, W - DEFAULTS.backRecessMm),
        qty: 1, grain: 'none'
      });

      // 6. Drawer Boxes (18mm sides/front/back) if drawers > 0
      if (drawers > 0) {
        var drwDepth = Math.max(250, Math.min(500, D - 60));
        var drwH = 150;
        var drwW = Math.max(150, innerW - 26);
        addPart({
          unitId: furn.id, unitName: unitName, unitCode: unitCode, roomName: roomName,
          partName: 'Drawer Side', partCode: 'DRW-S', material: carcassMat, thickness: coreT,
          lengthMm: drwDepth, widthMm: drwH, qty: drawers * 2, grain: opts.lockCarcassGrain ? 'horizontal' : 'none',
          edgeTop: '0.8mm', edgeBottom: '', edgeLeft: '', edgeRight: ''
        });
        addPart({
          unitId: furn.id, unitName: unitName, unitCode: unitCode, roomName: roomName,
          partName: 'Drawer Facia', partCode: 'DRW-F', material: shutterMat, thickness: coreT,
          lengthMm: Math.max(150, W - DEFAULTS.shutterGapMm), widthMm: 180, qty: drawers, grain: shutterGrain,
          edgeTop: '2.0mm', edgeBottom: '2.0mm', edgeLeft: '2.0mm', edgeRight: '2.0mm'
        });
        hw.drawerRunners += drawers;
        hw.handles += drawers;
      }
    }

    // 7. Shutters (18mm, 2.0mm PVC edge banding all 4 sides, 35mm hinge cup drilling)
    if (shutters > 0) {
      var shW = isSliding
        ? Math.round(W / shutters + 25)
        : Math.max(120, Math.round((W - (shutters * DEFAULTS.shutterGapMm)) / shutters));
      var shH = Math.max(150, H - DEFAULTS.shutterGapMm);
      var shDrilling = isSliding ? [] : buildHingeDrillingOps(shW, shH, 'left');
      addPart({
        unitId: furn.id, unitName: unitName, unitCode: unitCode, roomName: roomName,
        partName: isSliding ? 'Sliding Shutter' : 'Hinged Shutter', partCode: 'SHUT',
        material: shutterMat, thickness: coreT,
        lengthMm: shH, widthMm: shW, qty: shutters, grain: shutterGrain,
        edgeTop: '2.0mm', edgeBottom: '2.0mm', edgeLeft: '2.0mm', edgeRight: '2.0mm',
        drillingOps: shDrilling
      });
      if (!isSliding) hw.hinges += shutters * hingeCountForHeight(shH);
      hw.handles += shutters;
    }

    if (String(furn.category || '').indexOf('wardrobe') !== -1) {
      hw.hangRods += sections;
    }

    return { parts: parts, hardware: hw };
  }

  function decomposeProject(project, opts) {
    opts = opts || {};
    var plan = (project && project.plan) ? project.plan : (project || {});
    var furniture = Array.isArray(plan.furniture) ? plan.furniture : [];
    var rooms = Array.isArray(plan.rooms) ? plan.rooms : [];
    var roomMap = {};
    rooms.forEach(function (r) {
      if (r && r.id) roomMap[r.id] = r.name || r.id;
    });

    var allParts = [];
    var hwTotal = { hinges: 0, drawerRunners: 0, shelfPins: 0, hangRods: 0, handles: 0, minifix: 0 };
    var unitIdx = 0;

    furniture.forEach(function (f) {
      if (isExcludedDecor(f)) return;
      var dec = decomposeUnit(f, unitIdx++, roomMap, opts);
      allParts = allParts.concat(dec.parts);
      Object.keys(hwTotal).forEach(function (k) {
        hwTotal[k] += (dec.hardware[k] || 0);
      });
    });

    var totalPartsCount = 0;
    var totalAreaMm2 = 0;
    var totalEdgeBandMm = 0;
    allParts.forEach(function (p) {
      totalPartsCount += p.qty;
      totalAreaMm2 += (p.lengthMm * p.widthMm * p.qty);
      totalEdgeBandMm += (p.edgeBandMm || 0);
    });

    return {
      coreThickness: Number(opts.coreThickness) || DEFAULTS.coreThickness,
      backThickness: Number(opts.backThickness) || DEFAULTS.backThickness,
      sheetWidth: Number(opts.sheetWidth) || 2440,
      sheetHeight: Number(opts.sheetHeight) || 1220,
      unitsProcessed: unitIdx,
      totalParts: totalPartsCount,
      totalAreaSft: Math.round((totalAreaMm2 / 92903.04) * 100) / 100,
      edgeBandRft: Math.round((totalEdgeBandMm / 304.8) * 100) / 100,
      hardwareSummary: hwTotal,
      parts: allParts
    };
  }

  function buildProcurementBOM(decom, cuttingResult, opts) {
    opts = opts || {};
    var customRates = opts.rates || {};
    var items = [];
    var parts = (decom && decom.parts) || [];
    var plans = (cuttingResult && cuttingResult.plans) || [];
    var hw = (decom && decom.hardwareSummary) || {};

    // 1. Optimized Core & Back Sheet Boards
    plans.forEach(function (pl) {
      var isBack = Number(pl.thickness) <= 10;
      var rate = Number(customRates[pl.materialGroup]) || (isBack ? 950 : 2200);
      var qty = pl.fullSheetsCount !== undefined ? pl.fullSheetsCount : (pl.sheetsCount || 0);
      items.push({
        key: 'board_' + pl.materialGroup,
        category: 'Boards & Plywood',
        material: pl.material,
        spec: pl.thickness + ' mm (' + pl.sheetWidth + '×' + pl.sheetHeight + ' mm)',
        qty: qty,
        unit: 'Sheets',
        wastagePct: pl.wastePct || 0,
        rate: rate,
        amount: Math.round(qty * rate)
      });
    });

    // 2. 1.0mm Decorative Laminate & 0.8mm Inner Liner Sheets (32 Sq.ft per 8x4 sheet)
    var lamAreaByMat = {};
    var edge08Mm = 0, edge20Mm = 0;
    parts.forEach(function (p) {
      var areaSft = ((p.finishedLengthMm || p.lengthMm) * (p.finishedWidthMm || p.widthMm) * (p.qty || 1)) / 92903.04;
      if (Number(p.thickness) > 10) {
        var matKey = p.partCode === 'SHUT' || p.partCode === 'DRW-F' ? (p.material + ' (1.0mm Ext)') : 'Inner Liner White (0.8mm)';
        lamAreaByMat[matKey] = (lamAreaByMat[matKey] || 0) + areaSft;
      }
      var L = p.finishedLengthMm || p.lengthMm;
      var W = p.finishedWidthMm || p.widthMm;
      var q = p.qty || 1;
      [
        { e: p.edgeTop, len: L },
        { e: p.edgeBottom, len: L },
        { e: p.edgeLeft, len: W },
        { e: p.edgeRight, len: W }
      ].forEach(function (side) {
        if (!side.e) return;
        if (String(side.e).indexOf('2.0') !== -1) edge20Mm += side.len * q;
        else edge08Mm += side.len * q;
      });
    });

    var totalLamSheets = 0;
    Object.keys(lamAreaByMat).forEach(function (mKey) {
      var rawSft = lamAreaByMat[mKey];
      var sheets = Math.max(1, Math.ceil((rawSft * 1.08) / 32));
      totalLamSheets += sheets;
      var isInner = mKey.indexOf('Inner Liner') !== -1;
      var rate = Number(customRates[mKey]) || (isInner ? 650 : 1250);
      items.push({
        key: 'lam_' + mKey,
        category: 'Laminates',
        material: mKey,
        spec: '2440×1220 mm (' + (Math.round(rawSft * 10) / 10) + ' Sq.ft)',
        qty: sheets,
        unit: 'Sheets',
        wastagePct: 8,
        rate: rate,
        amount: Math.round(sheets * rate)
      });
    });

    // 3. Edge Banding (R.ft)
    if (edge08Mm > 0) {
      var rft08 = Math.ceil(edge08Mm / 304.8);
      var rate08 = Number(customRates.edge08) || 12;
      items.push({
        key: 'eb_08', category: 'Edge Banding', material: 'REHAU Edge Band 0.8mm',
        spec: 'Carcass Edges (' + Math.ceil(edge08Mm / 50000) + ' roll/50m)',
        qty: rft08, unit: 'R.ft', wastagePct: 5, rate: rate08, amount: Math.round(rft08 * rate08)
      });
    }
    if (edge20Mm > 0) {
      var rft20 = Math.ceil(edge20Mm / 304.8);
      var rate20 = Number(customRates.edge20) || 22;
      items.push({
        key: 'eb_20', category: 'Edge Banding', material: 'REHAU Edge Band 2.0mm',
        spec: 'Shutter Edges (' + Math.ceil(edge20Mm / 50000) + ' roll/50m)',
        qty: rft20, unit: 'R.ft', wastagePct: 5, rate: rate20, amount: Math.round(rft20 * rate20)
      });
    }

    // 4. Hardware & Adhesives
    var screwsCount = ((decom && decom.unitsProcessed) || 0) * 18 + (hw.shelfPins || 0) + (hw.drawerRunners || 0) * 6;
    var adhesiveKg = Math.max(1, Math.ceil(totalLamSheets * 0.45));
    [
      { key: 'hw_hinges', cat: 'Hardware', mat: 'Soft-Close Hinges', spec: 'Hydraulic 110° (35mm cup)', qty: hw.hinges || 0, unit: 'Nos', rate: 165 },
      { key: 'hw_runners', cat: 'Hardware', mat: 'Drawer Channels', spec: 'Telescopic Soft-Close', qty: hw.drawerRunners || 0, unit: 'Pairs', rate: 680 },
      { key: 'hw_handles', cat: 'Hardware', mat: 'Cabinet Handles / Profile', spec: 'Standard Aluminium', qty: hw.handles || 0, unit: 'Nos', rate: 190 },
      { key: 'hw_pins', cat: 'Hardware', mat: 'Shelf Support Pins', spec: '5mm Steel Pin', qty: hw.shelfPins || 0, unit: 'Nos', rate: 8 },
      { key: 'hw_minifix', cat: 'Hardware', mat: 'Minifix Cam Locks & Dowels', spec: '15mm System', qty: hw.minifix || 0, unit: 'Sets', rate: 22 },
      { key: 'hw_rods', cat: 'Hardware', mat: 'Wardrobe Hanging Rods', spec: 'Oval Chrome Tube', qty: hw.hangRods || 0, unit: 'Nos', rate: 450 },
      { key: 'hw_screws', cat: 'Consumables', mat: 'Cabinet & Hinge Screws', spec: 'Assorted SS Screws', qty: screwsCount, unit: 'Nos', rate: 2 },
      { key: 'hw_glue', cat: 'Consumables', mat: 'Fevicol / PVA Adhesive', spec: 'Laminate & Edge Press', qty: adhesiveKg, unit: 'Kg', rate: 260 }
    ].forEach(function (h) {
      if (!h.qty) return;
      var rate = Number(customRates[h.key]) || h.rate;
      items.push({
        key: h.key, category: h.cat, material: h.mat, spec: h.spec,
        qty: h.qty, unit: h.unit, wastagePct: 0, rate: rate, amount: Math.round(h.qty * rate)
      });
    });

    var totalMaterialCost = items.reduce(function (s, it) { return s + (it.amount || 0); }, 0);
    return {
      items: items,
      totalMaterialCost: totalMaterialCost
    };
  }

  return {
    DEFAULTS: DEFAULTS,
    decomposeUnit: decomposeUnit,
    decomposeProject: decomposeProject,
    buildProcurementBOM: buildProcurementBOM
  };
}));
