/* ═══════════════════════════════════════════════════════════════════════════════
   ORBIX CUTTING OPTIMIZER — Multi-Pass 2D Guillotine Nesting, Offcut-First Reuse,
   Numbered Panel-Saw Cut Sequence, Sheet Costing, DXF & CNC G-Code
   UMD module: runs identically in Node.js (server/services) and Browser (build.py)
   ═══════════════════════════════════════════════════════════════════════════════ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.OrbixCuttingOptimizer = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DEFAULT_SHEET_W = 2440;
  var DEFAULT_SHEET_H = 1220;
  var DEFAULT_KERF = 4;
  var DEFAULT_TRIM = 4;
  var MIN_OFFCUT_MM = 300;

  var STRATEGIES = [
    { name: 'area_shorter', sort: 'area', split: 'shorter', globalBest: false },
    { name: 'area_longer', sort: 'area', split: 'longer', globalBest: false },
    { name: 'maxside_shorter', sort: 'maxside', split: 'shorter', globalBest: false },
    { name: 'maxside_longer', sort: 'maxside', split: 'longer', globalBest: false },
    { name: 'length_rip', sort: 'length', split: 'horizontal', globalBest: false },
    { name: 'width_crosscut', sort: 'width', split: 'vertical', globalBest: false },
    { name: 'global_best_short', sort: 'area', split: 'shorter', globalBest: true },
    { name: 'global_best_long', sort: 'area', split: 'longer', globalBest: true },
    { name: 'global_maxside_best', sort: 'maxside', split: 'shorter', globalBest: true },
    { name: 'global_width_strip', sort: 'width', split: 'vertical', globalBest: true }
  ];

  function coalesceFreeRects(rects) {
    var changed = true;
    while (changed) {
      changed = false;
      for (var i = 0; i < rects.length && !changed; i++) {
        for (var j = i + 1; j < rects.length && !changed; j++) {
          var a = rects[i], b = rects[j];
          if (Math.abs(a.y - b.y) < 1 && Math.abs(a.h - b.h) < 1) {
            if (Math.abs((a.x + a.w) - b.x) < 1) {
              rects[i] = { x: a.x, y: a.y, w: a.w + b.w, h: a.h };
              rects.splice(j, 1); changed = true;
            } else if (Math.abs((b.x + b.w) - a.x) < 1) {
              rects[i] = { x: b.x, y: a.y, w: a.w + b.w, h: a.h };
              rects.splice(j, 1); changed = true;
            }
          } else if (Math.abs(a.x - b.x) < 1 && Math.abs(a.w - b.w) < 1) {
            if (Math.abs((a.y + a.h) - b.y) < 1) {
              rects[i] = { x: a.x, y: a.y, w: a.w, h: a.h + b.h };
              rects.splice(j, 1); changed = true;
            } else if (Math.abs((b.y + b.h) - a.y) < 1) {
              rects[i] = { x: a.x, y: b.y, w: a.w, h: a.h + b.h };
              rects.splice(j, 1); changed = true;
            }
          }
        }
      }
    }
  }

  function expandPieces(parts) {
    var list = [];
    (parts || []).forEach(function (p) {
      if (!p) return;
      var qty = Math.max(1, Math.round(p.qty || 1));
      for (var q = 0; q < qty; q++) {
        list.push({
          partCode: p.partCode || 'PART',
          partName: p.partName || 'Panel',
          unitId: p.unitId || '',
          unitName: p.unitName || '',
          roomName: p.roomName || '',
          labelCode: (p.labelCode || p.partCode || 'P') + (qty > 1 ? ('-' + (q + 1)) : ''),
          material: p.material || 'Standard 18mm',
          thickness: Number(p.thickness) || 18,
          finishedLengthMm: Math.round(p.finishedLengthMm || p.lengthMm || 100),
          finishedWidthMm: Math.round(p.finishedWidthMm || p.widthMm || 100),
          lengthMm: Math.round(p.lengthMm || 100),
          widthMm: Math.round(p.widthMm || 100),
          grain: p.grain || 'vertical',
          edgeTop: p.edgeTop || '',
          edgeBottom: p.edgeBottom || '',
          edgeLeft: p.edgeLeft || '',
          edgeRight: p.edgeRight || '',
          drillingOps: Array.isArray(p.drillingOps) ? p.drillingOps : []
        });
      }
    });
    return list;
  }

  function sortPiecesForStrategy(pieces, sortMode) {
    var arr = pieces.slice();
    arr.sort(function (a, b) {
      if (sortMode === 'maxside') {
        var md = Math.max(b.lengthMm, b.widthMm) - Math.max(a.lengthMm, a.widthMm);
        return md !== 0 ? md : (b.lengthMm * b.widthMm) - (a.lengthMm * a.widthMm);
      }
      if (sortMode === 'length') {
        var ld = b.lengthMm - a.lengthMm;
        return ld !== 0 ? ld : b.widthMm - a.widthMm;
      }
      if (sortMode === 'width') {
        var wd = b.widthMm - a.widthMm;
        return wd !== 0 ? wd : b.lengthMm - a.lengthMm;
      }
      var areaDiff = (b.lengthMm * b.widthMm) - (a.lengthMm * a.widthMm);
      return areaDiff !== 0 ? areaDiff : (Math.max(b.lengthMm, b.widthMm) - Math.max(a.lengthMm, a.widthMm));
    });
    return arr;
  }

  function findBestPlacementOnSheet(sheet, piece, canRotate) {
    var bestIdx = -1;
    var bestScore = Infinity;
    var bestW = piece.lengthMm;
    var bestH = piece.widthMm;
    var bestRot = false;

    for (var i = 0; i < sheet.freeRects.length; i++) {
      var r = sheet.freeRects[i];
      if (piece.lengthMm <= r.w + 0.01 && piece.widthMm <= r.h + 0.01) {
        var short1 = Math.min(r.w - piece.lengthMm, r.h - piece.widthMm);
        var area1 = (r.w * r.h) - (piece.lengthMm * piece.widthMm);
        var score1 = short1 * 100000 + area1 * 0.001;
        if (score1 < bestScore) {
          bestScore = score1; bestIdx = i; bestW = piece.lengthMm; bestH = piece.widthMm; bestRot = false;
        }
      }
      if (canRotate && piece.widthMm <= r.w + 0.01 && piece.lengthMm <= r.h + 0.01) {
        var short2 = Math.min(r.w - piece.widthMm, r.h - piece.lengthMm);
        var area2 = (r.w * r.h) - (piece.widthMm * piece.lengthMm);
        var score2 = short2 * 100000 + area2 * 0.001;
        if (score2 < bestScore) {
          bestScore = score2; bestIdx = i; bestW = piece.widthMm; bestH = piece.lengthMm; bestRot = true;
        }
      }
    }
    return bestIdx === -1 ? null : { idx: bestIdx, score: bestScore, w: bestW, h: bestH, rot: bestRot };
  }

  function commitPlacementOnSheet(sheet, piece, match, kerf, splitRule) {
    var bestIdx = match.idx;
    var bestW = match.w;
    var bestH = match.h;
    var bestRot = match.rot;
    var target = sheet.freeRects.splice(bestIdx, 1)[0];

    sheet.placements.push({
      x: target.x,
      y: target.y,
      w: bestW,
      h: bestH,
      rotated: bestRot,
      labelCode: piece.labelCode,
      partName: piece.partName,
      unitName: piece.unitName,
      roomName: piece.roomName,
      finishedLengthMm: piece.finishedLengthMm,
      finishedWidthMm: piece.finishedWidthMm,
      grain: piece.grain,
      edgeTop: piece.edgeTop,
      edgeBottom: piece.edgeBottom,
      edgeLeft: piece.edgeLeft,
      edgeRight: piece.edgeRight,
      drillingOps: piece.drillingOps
    });
    sheet.usedAreaMm2 += (bestW * bestH);

    var remW = target.w - bestW - kerf;
    var remH = target.h - bestH - kerf;
    if (remW > 10 || remH > 10) {
      var doVertical = splitRule === 'vertical'
        ? true
        : (splitRule === 'horizontal'
          ? false
          : (splitRule === 'longer' ? (target.w - bestW < target.h - bestH) : (target.w - bestW >= target.h - bestH)));
      if (doVertical) {
        if (remH > 10) sheet.freeRects.push({ x: target.x, y: target.y + bestH + kerf, w: bestW, h: remH });
        if (remW > 10) sheet.freeRects.push({ x: target.x + bestW + kerf, y: target.y, w: remW, h: target.h });
        if (remW > 0) {
          sheet.cutLines.push({ axis: 'V', x1: target.x + bestW, y1: target.y, x2: target.x + bestW, y2: target.y + target.h });
        }
        if (remH > 0) {
          sheet.cutLines.push({ axis: 'H', x1: target.x, y1: target.y + bestH, x2: target.x + bestW, y2: target.y + bestH });
        }
      } else {
        if (remW > 10) sheet.freeRects.push({ x: target.x + bestW + kerf, y: target.y, w: remW, h: bestH });
        if (remH > 10) sheet.freeRects.push({ x: target.x, y: target.y + bestH + kerf, w: target.w, h: remH });
        if (remH > 0) {
          sheet.cutLines.push({ axis: 'H', x1: target.x, y1: target.y + bestH, x2: target.x + target.w, y2: target.y + bestH });
        }
        if (remW > 0) {
          sheet.cutLines.push({ axis: 'V', x1: target.x + bestW, y1: target.y, x2: target.x + bestW, y2: target.y + bestH });
        }
      }
      coalesceFreeRects(sheet.freeRects);
    }
    return true;
  }

  function tryPlaceOnSheet(sheet, piece, canRotate, kerf, splitRule) {
    var m = findBestPlacementOnSheet(sheet, piece, canRotate);
    if (!m) return false;
    return commitPlacementOnSheet(sheet, piece, m, kerf, splitRule);
  }

  function guillotinePackGroup(pieces, opts, strategy) {
    opts = opts || {};
    strategy = strategy || STRATEGIES[0];
    var sheetW = Number(opts.sheetWidth) || DEFAULT_SHEET_W;
    var sheetH = Number(opts.sheetHeight) || DEFAULT_SHEET_H;
    var kerf = (opts.kerfMm !== undefined) ? Number(opts.kerfMm) : DEFAULT_KERF;
    var trim = (opts.trimMm !== undefined) ? Number(opts.trimMm) : DEFAULT_TRIM;
    var usableW = sheetW - 2 * trim;
    var usableH = sheetH - 2 * trim;

    var sheets = [];
    // Offcut-first pre-seeding
    var preOffcuts = Array.isArray(opts.matchingOffcuts) ? opts.matchingOffcuts : [];
    preOffcuts.forEach(function (oc) {
      var ow = Math.round(Number(oc.lengthMm) || 0);
      var oh = Math.round(Number(oc.widthMm) || 0);
      if (ow >= MIN_OFFCUT_MM && oh >= MIN_OFFCUT_MM) {
        sheets.push({
          sheetIndex: sheets.length + 1,
          sheetWidth: ow,
          sheetHeight: oh,
          isOffcutSheet: true,
          sourceOffcutId: oc.id || null,
          freeRects: [{ x: 0, y: 0, w: ow, h: oh }],
          placements: [],
          cutLines: [],
          usedAreaMm2: 0
        });
      }
    });

    function newSheet() {
      var s = {
        sheetIndex: sheets.length + 1,
        sheetWidth: sheetW,
        sheetHeight: sheetH,
        isOffcutSheet: false,
        freeRects: [{ x: trim, y: trim, w: usableW, h: usableH }],
        placements: [],
        cutLines: [],
        usedAreaMm2: 0
      };
      sheets.push(s);
      return s;
    }

    var ordered = sortPiecesForStrategy(pieces, strategy.sort);
    ordered.forEach(function (piece) {
      var canRotate = (piece.grain === 'none');
      var placed = false;
      if (strategy.globalBest) {
        var bestSheetIdx = -1;
        var bestMatch = null;
        for (var si = 0; si < sheets.length; si++) {
          var m = findBestPlacementOnSheet(sheets[si], piece, canRotate);
          if (m && (!bestMatch || m.score < bestMatch.score)) {
            bestMatch = m;
            bestSheetIdx = si;
          }
        }
        if (bestSheetIdx !== -1 && bestMatch) {
          placed = commitPlacementOnSheet(sheets[bestSheetIdx], piece, bestMatch, kerf, strategy.split);
        }
      } else {
        for (var si2 = 0; si2 < sheets.length && !placed; si2++) {
          placed = tryPlaceOnSheet(sheets[si2], piece, canRotate, kerf, strategy.split);
        }
      }
      if (!placed) {
        var ns = newSheet();
        placed = tryPlaceOnSheet(ns, piece, canRotate, kerf, strategy.split);
        if (!placed) {
          ns.placements.push({
            x: trim, y: trim, w: Math.min(usableW, piece.lengthMm), h: Math.min(usableH, piece.widthMm),
            rotated: false, oversized: true,
            labelCode: piece.labelCode, partName: piece.partName, unitName: piece.unitName,
            roomName: piece.roomName, finishedLengthMm: piece.finishedLengthMm, finishedWidthMm: piece.finishedWidthMm,
            grain: piece.grain, edgeTop: piece.edgeTop, edgeBottom: piece.edgeBottom,
            edgeLeft: piece.edgeLeft, edgeRight: piece.edgeRight, drillingOps: piece.drillingOps
          });
        }
      }
    });

    // Drop unused pre-seeded offcuts and renumber sheets cleanly
    sheets = sheets.filter(function (s) { return s.placements.length > 0; });
    var totalSheetArea = 0;
    var totalUsedArea = 0;
    var fullSheetsCount = 0;
    var offcutsReusedCount = 0;
    var offcuts = [];

    sheets.forEach(function (s, idx) {
      s.sheetIndex = idx + 1;
      if (s.isOffcutSheet) offcutsReusedCount++;
      else fullSheetsCount++;
      totalSheetArea += (s.sheetWidth * s.sheetHeight);
      totalUsedArea += s.usedAreaMm2;
      s.utilizationPct = Math.round((s.usedAreaMm2 / (s.sheetWidth * s.sheetHeight)) * 1000) / 10;
      s.cutSequence = s.cutLines.map(function (cl, ci) {
        var axisLabel = cl.axis === 'V' ? ('CROSSCUT @ X=' + Math.round(cl.x1) + ' mm') : ('RIP @ Y=' + Math.round(cl.y1) + ' mm');
        return { step: ci + 1, axis: cl.axis, x1: cl.x1, y1: cl.y1, x2: cl.x2, y2: cl.y2, label: 'Cut ' + (ci + 1) + ': ' + axisLabel };
      });
      s.offcuts = s.freeRects.filter(function (r) {
        return r.w >= MIN_OFFCUT_MM && r.h >= MIN_OFFCUT_MM;
      }).map(function (r) {
        return {
          sheetIndex: s.sheetIndex,
          x: Math.round(r.x), y: Math.round(r.y),
          lengthMm: Math.round(r.w), widthMm: Math.round(r.h),
          areaSft: Math.round(((r.w * r.h) / 92903.04) * 100) / 100
        };
      });
      offcuts = offcuts.concat(s.offcuts);
    });

    var utilPct = totalSheetArea > 0 ? Math.round((totalUsedArea / totalSheetArea) * 1000) / 10 : 0;
    var offcutsAreaMm2 = offcuts.reduce(function (acc, o) { return acc + (o.lengthMm * o.widthMm); }, 0);
    return {
      strategy: strategy.name,
      sheetWidth: sheetW,
      sheetHeight: sheetH,
      kerfMm: kerf,
      sheetsCount: sheets.length,
      fullSheetsCount: fullSheetsCount,
      offcutsReusedCount: offcutsReusedCount,
      utilizationPct: utilPct,
      wastePct: Math.round((100 - utilPct) * 10) / 10,
      offcutsAreaMm2: offcutsAreaMm2,
      sheets: sheets,
      offcuts: offcuts
    };
  }

  function optimizeGroupBestYield(pieces, opts) {
    if (opts && opts.strategyName) {
      var fixed = STRATEGIES.find(function (s) { return s.name === opts.strategyName; });
      if (fixed) return guillotinePackGroup(pieces, opts, fixed);
    }
    var best = null;
    for (var i = 0; i < STRATEGIES.length; i++) {
      var cand = guillotinePackGroup(pieces, opts, STRATEGIES[i]);
      if (!best) { best = cand; continue; }
      if (cand.fullSheetsCount < best.fullSheetsCount) { best = cand; continue; }
      if (cand.fullSheetsCount === best.fullSheetsCount) {
        if (cand.utilizationPct > best.utilizationPct) { best = cand; continue; }
        if (cand.utilizationPct === best.utilizationPct && cand.offcutsAreaMm2 > best.offcutsAreaMm2) {
          best = cand;
        }
      }
    }
    return best;
  }

  function optimizeParts(parts, opts) {
    opts = opts || {};
    var pieces = expandPieces(parts);
    var groups = {};
    pieces.forEach(function (pc) {
      var key = pc.material + ' (' + pc.thickness + 'mm)';
      if (!groups[key]) groups[key] = { material: pc.material, thickness: pc.thickness, pieces: [] };
      groups[key].pieces.push(pc);
    });

    var availOffcuts = Array.isArray(opts.availableOffcuts) ? opts.availableOffcuts : [];
    var plans = [];
    var totalSheets = 0;
    var totalFullSheets = 0;
    var totalOffcutsReused = 0;
    var allOffcuts = [];
    var totalEstimatedCost = 0;

    Object.keys(groups).forEach(function (key) {
      var grp = groups[key];
      var matchingOffcuts = availOffcuts.filter(function (oc) {
        return oc && oc.status !== 'used' &&
          Number(oc.thickness) === Number(grp.thickness) &&
          (!oc.material || String(oc.material).toLowerCase() === String(grp.material).toLowerCase());
      });
      var packed = optimizeGroupBestYield(grp.pieces, Object.assign({}, opts, { matchingOffcuts: matchingOffcuts }));
      var sheetRate = (Number(grp.thickness) <= 10) ? 950 : 2200;
      var estCost = packed.fullSheetsCount * sheetRate;
      totalEstimatedCost += estCost;
      totalSheets += packed.sheetsCount;
      totalFullSheets += packed.fullSheetsCount;
      totalOffcutsReused += packed.offcutsReusedCount;
      packed.offcuts.forEach(function (oc) {
        allOffcuts.push(Object.assign({ material: grp.material, thickness: grp.thickness }, oc));
      });
      plans.push(Object.assign({
        materialGroup: key,
        material: grp.material,
        thickness: grp.thickness,
        estimatedCost: estCost
      }, packed));
    });

    var totalSheetAreaAll = 0;
    var totalUsedAreaAll = 0;
    plans.forEach(function (pl) {
      (pl.sheets || []).forEach(function (s) {
        totalSheetAreaAll += (s.sheetWidth * s.sheetHeight);
        totalUsedAreaAll += (s.usedAreaMm2 || 0);
      });
    });
    var overallYieldPct = totalSheetAreaAll > 0 ? Math.round((totalUsedAreaAll / totalSheetAreaAll) * 1000) / 10 : 0;
    var totalOffcutAreaAll = allOffcuts.reduce(function (acc, o) { return acc + ((o.lengthMm || 0) * (o.widthMm || 0)); }, 0);
    var reusableOffcutPct = totalSheetAreaAll > 0 ? Math.round((totalOffcutAreaAll / totalSheetAreaAll) * 1000) / 10 : 0;
    var netScrapPct = Math.max(0, Math.round((100 - overallYieldPct - reusableOffcutPct) * 10) / 10);

    return {
      totalSheets: totalSheets,
      totalFullSheets: totalFullSheets,
      totalOffcutsReused: totalOffcutsReused,
      overallYieldPct: overallYieldPct,
      reusableOffcutPct: reusableOffcutPct,
      netScrapPct: netScrapPct,
      overallWastePct: Math.round((100 - overallYieldPct) * 10) / 10,
      estimatedSheetCost: totalEstimatedCost,
      plans: plans,
      offcuts: allOffcuts
    };
  }

  var POST_PROCESSORS = [
    { id: 'syntec',   label: 'Syntec CNC (.nc)',            ext: 'nc',  kind: 'gcode' },
    { id: 'ncstudio', label: 'NCStudio (.nc)',              ext: 'nc',  kind: 'gcode' },
    { id: 'richauto', label: 'RichAuto DSP (.nc)',          ext: 'nc',  kind: 'gcode' },
    { id: 'mach3',    label: 'Mach3 / Mach4 (.tap)',        ext: 'tap', kind: 'gcode' },
    { id: 'fanuc',    label: 'Fanuc ISO (.nc)',             ext: 'nc',  kind: 'gcode' },
    { id: 'homag',    label: 'Homag / Weeke WoodWOP (.mpr)',ext: 'mpr', kind: 'mpr' },
    { id: 'biesse',   label: 'Biesse BiesseWorks (.cix)',   ext: 'cix', kind: 'cix' },
    { id: 'scm',      label: 'SCM Xilog Plus (.xxl)',       ext: 'xxl', kind: 'xxl' },
    { id: 'dxf',      label: 'Universal Layered DXF (.dxf)',ext: 'dxf', kind: 'dxf' }
  ];

  function getPostProcessor(postId) {
    var key = String(postId || 'syntec').toLowerCase();
    for (var i = 0; i < POST_PROCESSORS.length; i++) {
      if (POST_PROCESSORS[i].id === key) return POST_PROCESSORS[i];
    }
    return POST_PROCESSORS[0];
  }

  function toDXF(sheetLayout) {
    var lines = ['0', 'SECTION', '2', 'ENTITIES'];
    function addRect(x, y, w, h, layer) {
      var pts = [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
      for (var i = 0; i < 4; i++) {
        lines.push('0', 'LINE', '8', layer,
          '10', String(pts[i][0]), '20', String(pts[i][1]), '30', '0',
          '11', String(pts[i + 1][0]), '21', String(pts[i + 1][1]), '31', '0');
      }
    }
    addRect(0, 0, sheetLayout.sheetWidth || DEFAULT_SHEET_W, sheetLayout.sheetHeight || DEFAULT_SHEET_H, 'SHEET');
    (sheetLayout.placements || []).forEach(function (p) {
      addRect(p.x || 0, p.y || 0, p.w || 100, p.h || 100, 'PARTS');
      lines.push('0', 'TEXT', '8', 'LABELS',
        '10', String(Math.round((p.x || 0) + 15)), '20', String(Math.round((p.y || 0) + 15)), '30', '0',
        '40', '18', '1', String(p.labelCode || p.partName || 'PART'));
      (p.drillingOps || []).forEach(function (d) {
        var dia = Number(d.diaMm) || 5;
        lines.push('0', 'CIRCLE', '8', 'DRILLING',
          '10', String((p.x || 0) + (d.xMm || 0)), '20', String((p.y || 0) + (d.yMm || 0)), '30', '0',
          '40', String(dia / 2));
      });
    });
    lines.push('0', 'ENDSEC', '0', 'EOF');
    return lines.join('\n');
  }

  function _emitGCodeHeader(postId, title, zSafe, rpm) {
    var lines = [];
    if (postId === 'fanuc') {
      lines.push('%', 'O0001 (' + title + ')', 'G90 G54 G17 G21 G40 G49 G80', 'T1 M6', 'G43 H1 Z' + zSafe.toFixed(1), 'M3 S' + rpm);
    } else if (postId === 'mach3') {
      lines.push('(ORBIX MACH3 - ' + title + ')', 'G21 G90 G40 G49 G80', 'T1 M6', 'G0 Z' + zSafe.toFixed(1), 'M3 S' + rpm);
    } else if (postId === 'richauto') {
      lines.push('(ORBIX RICHAUTO DSP - ' + title + ')', 'G90 G21', 'M3', 'G4 P1', 'G0 Z' + zSafe.toFixed(1));
    } else if (postId === 'ncstudio') {
      lines.push('(ORBIX NCSTUDIO - ' + title + ')', 'G90 G17 G21', 'M03 S' + rpm, 'G0 Z' + zSafe.toFixed(1));
    } else {
      lines.push('(ORBIX SYNTEC - ' + title + ')', 'G90 G21 G17 G54', 'T1 M6', 'M3 S' + rpm, 'G0 Z' + zSafe.toFixed(1));
    }
    return lines;
  }

  function _emitGCodeFooter(postId, zSafe) {
    var lines = ['G0 Z' + zSafe.toFixed(1), 'M5', 'G0 X0.00 Y0.00', 'M30'];
    if (postId === 'fanuc') lines.push('%');
    return lines;
  }

  function _emitGCodePlacement(g, placement, thickness, zSafe, cutFeed, plungeFeed) {
    var label = placement.labelCode || placement.partName || 'PART';
    (placement.drillingOps || []).forEach(function (d) {
      var px = (placement.x || 0) + (d.xMm || 0);
      var py = (placement.y || 0) + (d.yMm || 0);
      var depth = -(Number(d.depthMm) || 12);
      g.push('G0 X' + px.toFixed(2) + ' Y' + py.toFixed(2) + ' (' + label + ' ' + (d.op || 'DRILL') + ')');
      g.push('G1 Z' + depth.toFixed(2) + ' F' + plungeFeed);
      g.push('G0 Z' + zSafe.toFixed(1));
    });
    var x0 = placement.x || 0, y0 = placement.y || 0;
    var x1 = x0 + (placement.w || 100), y1 = y0 + (placement.h || 100);
    g.push('G0 X' + x0.toFixed(2) + ' Y' + y0.toFixed(2) + ' (' + label + ' PERIMETER)');
    g.push('G1 Z-' + ((Number(thickness) || 18) + 0.5).toFixed(2) + ' F' + plungeFeed);
    g.push('G1 X' + x1.toFixed(2) + ' Y' + y0.toFixed(2) + ' F' + cutFeed);
    g.push('G1 X' + x1.toFixed(2) + ' Y' + y1.toFixed(2));
    g.push('G1 X' + x0.toFixed(2) + ' Y' + y1.toFixed(2));
    g.push('G1 X' + x0.toFixed(2) + ' Y' + y0.toFixed(2));
    g.push('G0 Z' + zSafe.toFixed(1));
  }

  function _toHomagMPR(sheetW, sheetH, thickness, placements, title) {
    var out = [
      '[H',
      'VERSION="4.0"',
      'OP="1"',
      '_BSX=' + sheetW.toFixed(2),
      '_BSY=' + sheetH.toFixed(2),
      '_BSZ=' + thickness.toFixed(2),
      'COMMENT="' + title + '"',
      ''
    ];
    placements.forEach(function (p) {
      var x0 = p.x || 0, y0 = p.y || 0, w = p.w || 100, h = p.h || 100;
      (p.drillingOps || []).forEach(function (d) {
        out.push('<102 \\BohrVert\\', 'XA="' + (x0 + (d.xMm || 0)).toFixed(2) + '"', 'YA="' + (y0 + (d.yMm || 0)).toFixed(2) + '"',
          'BM="LS"', 'TI="' + (Number(d.depthMm) || 12).toFixed(2) + '"', 'DU="' + (Number(d.diaMm) || 5).toFixed(2) + '"', '');
      });
      out.push('<105 \\Kontur\\', 'XA="' + x0.toFixed(2) + '"', 'YA="' + y0.toFixed(2) + '"',
        'LA="' + w.toFixed(2) + '"', 'BR="' + h.toFixed(2) + '"', 'TI="' + (thickness + 0.5).toFixed(2) + '"', '');
    });
    out.push('!');
    return out.join('\n');
  }

  function _toBiesseCIX(sheetW, sheetH, thickness, placements, title) {
    var out = [
      'BEGIN ID CID3',
      '  REL= 5.0',
      'END ID',
      'BEGIN MAINDATA',
      '  LPX=' + sheetW.toFixed(2),
      '  LPY=' + sheetH.toFixed(2),
      '  LPZ=' + thickness.toFixed(2),
      '  COMMENT="' + title + '"',
      'END MAINDATA'
    ];
    var id = 1001;
    placements.forEach(function (p) {
      var x0 = p.x || 0, y0 = p.y || 0, x1 = x0 + (p.w || 100), y1 = y0 + (p.h || 100);
      (p.drillingOps || []).forEach(function (d) {
        out.push('BEGIN MACRO', '  NAME=BG', '  PARAM,NAME=ID,VALUE="B' + (id++) + '"',
          '  PARAM,NAME=X,VALUE=' + (x0 + (d.xMm || 0)).toFixed(2),
          '  PARAM,NAME=Y,VALUE=' + (y0 + (d.yMm || 0)).toFixed(2),
          '  PARAM,NAME=DP,VALUE=' + (Number(d.depthMm) || 12).toFixed(2),
          '  PARAM,NAME=DIA,VALUE=' + (Number(d.diaMm) || 5).toFixed(2),
          'END MACRO');
      });
      out.push('BEGIN MACRO', '  NAME=ROUT', '  PARAM,NAME=ID,VALUE="R' + (id++) + '"',
        '  PARAM,NAME=X,VALUE=' + x0.toFixed(2), '  PARAM,NAME=Y,VALUE=' + y0.toFixed(2),
        '  PARAM,NAME=X2,VALUE=' + x1.toFixed(2), '  PARAM,NAME=Y2,VALUE=' + y1.toFixed(2),
        '  PARAM,NAME=DP,VALUE=' + (thickness + 0.5).toFixed(2), 'END MACRO');
    });
    return out.join('\n');
  }

  function _toScmXXL(sheetW, sheetH, thickness, placements, title) {
    var out = [
      'H DX=' + sheetW.toFixed(2) + ' DY=' + sheetH.toFixed(2) + ' DZ=' + thickness.toFixed(2) + ' -AD C=0 T=0 *MM ; ' + title
    ];
    placements.forEach(function (p) {
      var x0 = p.x || 0, y0 = p.y || 0, x1 = x0 + (p.w || 100), y1 = y0 + (p.h || 100);
      (p.drillingOps || []).forEach(function (d) {
        out.push('XB X=' + (x0 + (d.xMm || 0)).toFixed(2) + ' Y=' + (y0 + (d.yMm || 0)).toFixed(2) +
          ' Z=' + (Number(d.depthMm) || 12).toFixed(2) + ' D=' + (Number(d.diaMm) || 5).toFixed(2) + ' F=1');
      });
      out.push('XG0 X=' + x0.toFixed(2) + ' Y=' + y0.toFixed(2) + ' Z=' + (thickness + 0.5).toFixed(2) + ' E=1 T=101');
      out.push('XL2P X=' + x1.toFixed(2) + ' Y=' + y0.toFixed(2));
      out.push('XL2P X=' + x1.toFixed(2) + ' Y=' + y1.toFixed(2));
      out.push('XL2P X=' + x0.toFixed(2) + ' Y=' + y1.toFixed(2));
      out.push('XL2P X=' + x0.toFixed(2) + ' Y=' + y0.toFixed(2));
    });
    return out.join('\n');
  }

  function exportSheetProgram(sheetLayout, postId, opts) {
    var o = opts || {};
    var post = getPostProcessor(postId);
    var thick = Number(o.thickness) || Number(sheetLayout.thickness) || 18;
    var sheetW = Number(sheetLayout.sheetWidth) || DEFAULT_SHEET_W;
    var sheetH = Number(sheetLayout.sheetHeight) || DEFAULT_SHEET_H;
    var placements = sheetLayout.placements || [];
    var title = o.title || ('SHEET-' + (sheetLayout.sheetIndex || 1));

    if (post.kind === 'dxf') return { content: toDXF(sheetLayout), ext: post.ext, post: post };
    if (post.kind === 'mpr') return { content: _toHomagMPR(sheetW, sheetH, thick, placements, title), ext: post.ext, post: post };
    if (post.kind === 'cix') return { content: _toBiesseCIX(sheetW, sheetH, thick, placements, title), ext: post.ext, post: post };
    if (post.kind === 'xxl') return { content: _toScmXXL(sheetW, sheetH, thick, placements, title), ext: post.ext, post: post };

    var zSafe = thick + 12;
    var g = _emitGCodeHeader(post.id, title, zSafe, Number(o.rpm) || 18000);
    placements.forEach(function (p) {
      _emitGCodePlacement(g, p, thick, zSafe, Number(o.cutFeed) || 1800, Number(o.plungeFeed) || 350);
    });
    return { content: g.concat(_emitGCodeFooter(post.id, zSafe)).join('\n'), ext: post.ext, post: post };
  }

  function exportPartProgram(placement, postId, opts) {
    var thick = Number((opts && opts.thickness) || placement.thickness) || 18;
    var sheetLike = {
      sheetWidth: (placement.x || 0) + (placement.w || 100) + 20,
      sheetHeight: (placement.y || 0) + (placement.h || 100) + 20,
      thickness: thick,
      placements: [placement]
    };
    return exportSheetProgram(sheetLike, postId, Object.assign({}, opts, {
      thickness: thick,
      title: placement.labelCode || placement.partName || 'PART'
    }));
  }

  function toGCode(placement, thickness) {
    return exportPartProgram(placement, 'syntec', { thickness: thickness }).content;
  }

  return {
    DEFAULT_SHEET_W: DEFAULT_SHEET_W,
    DEFAULT_SHEET_H: DEFAULT_SHEET_H,
    DEFAULT_KERF: DEFAULT_KERF,
    STRATEGIES: STRATEGIES,
    POST_PROCESSORS: POST_PROCESSORS,
    getPostProcessor: getPostProcessor,
    optimizeParts: optimizeParts,
    toDXF: toDXF,
    toGCode: toGCode,
    exportSheetProgram: exportSheetProgram,
    exportPartProgram: exportPartProgram
  };
}));
