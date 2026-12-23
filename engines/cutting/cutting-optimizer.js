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
  var DEFAULT_TRIM = 10;
  var MIN_OFFCUT_MM = 300;

  var STRATEGIES = [
    { name: 'area_shorter', sort: 'area', split: 'shorter' },
    { name: 'area_longer', sort: 'area', split: 'longer' },
    { name: 'maxside_shorter', sort: 'maxside', split: 'shorter' },
    { name: 'maxside_longer', sort: 'maxside', split: 'longer' },
    { name: 'length_rip', sort: 'length', split: 'horizontal' },
    { name: 'width_crosscut', sort: 'width', split: 'vertical' }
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

  function tryPlaceOnSheet(sheet, piece, canRotate, kerf, splitRule) {
    var bestIdx = -1;
    var bestScore = Infinity;
    var bestW = piece.lengthMm;
    var bestH = piece.widthMm;
    var bestRot = false;

    for (var i = 0; i < sheet.freeRects.length; i++) {
      var r = sheet.freeRects[i];
      if (piece.lengthMm <= r.w && piece.widthMm <= r.h) {
        var score1 = Math.min(r.w - piece.lengthMm, r.h - piece.widthMm);
        if (score1 < bestScore) {
          bestScore = score1; bestIdx = i; bestW = piece.lengthMm; bestH = piece.widthMm; bestRot = false;
        }
      }
      if (canRotate && piece.widthMm <= r.w && piece.lengthMm <= r.h) {
        var score2 = Math.min(r.w - piece.widthMm, r.h - piece.lengthMm);
        if (score2 < bestScore) {
          bestScore = score2; bestIdx = i; bestW = piece.widthMm; bestH = piece.lengthMm; bestRot = true;
        }
      }
    }

    if (bestIdx === -1) return false;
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
    if (remW > 20 || remH > 20) {
      var doVertical = splitRule === 'vertical'
        ? true
        : (splitRule === 'horizontal'
          ? false
          : (splitRule === 'longer' ? (target.w - bestW < target.h - bestH) : (target.w - bestW >= target.h - bestH)));
      if (doVertical) {
        if (remH > 20) sheet.freeRects.push({ x: target.x, y: target.y + bestH + kerf, w: bestW, h: remH });
        if (remW > 20) sheet.freeRects.push({ x: target.x + bestW + kerf, y: target.y, w: remW, h: target.h });
        if (remW > 0) {
          sheet.cutLines.push({ axis: 'V', x1: target.x + bestW, y1: target.y, x2: target.x + bestW, y2: target.y + target.h });
        }
        if (remH > 0) {
          sheet.cutLines.push({ axis: 'H', x1: target.x, y1: target.y + bestH, x2: target.x + bestW, y2: target.y + bestH });
        }
      } else {
        if (remW > 20) sheet.freeRects.push({ x: target.x + bestW + kerf, y: target.y, w: remW, h: bestH });
        if (remH > 20) sheet.freeRects.push({ x: target.x, y: target.y + bestH + kerf, w: target.w, h: remH });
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
      for (var si = 0; si < sheets.length && !placed; si++) {
        placed = tryPlaceOnSheet(sheets[si], piece, canRotate, kerf, strategy.split);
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

    return {
      totalSheets: totalSheets,
      totalFullSheets: totalFullSheets,
      totalOffcutsReused: totalOffcutsReused,
      overallYieldPct: overallYieldPct,
      overallWastePct: Math.round((100 - overallYieldPct) * 10) / 10,
      estimatedSheetCost: totalEstimatedCost,
      plans: plans,
      offcuts: allOffcuts
    };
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
      addRect(p.x, p.y, p.w, p.h, 'PARTS');
      lines.push('0', 'TEXT', '8', 'LABELS',
        '10', String(Math.round(p.x + 15)), '20', String(Math.round(p.y + 15)), '30', '0',
        '40', '18', '1', String(p.labelCode || p.partName));
      (p.drillingOps || []).forEach(function (d) {
        lines.push('0', 'CIRCLE', '8', 'DRILLING',
          '10', String(p.x + d.xMm), '20', String(p.y + d.yMm), '30', '0',
          '40', String((d.diaMm || 5) / 2));
      });
    });
    lines.push('0', 'ENDSEC', '0', 'EOF');
    return lines.join('\n');
  }

  function toGCode(placement, thickness) {
    var zSafe = (Number(thickness) || 18) + 12;
    var g = [
      '(ORBIX CNC PROGRAM - ' + (placement.labelCode || placement.partName || 'PART') + ')',
      'G21 (METRIC MM)',
      'G90 (ABSOLUTE)',
      'G0 Z' + zSafe.toFixed(1)
    ];
    (placement.drillingOps || []).forEach(function (d) {
      var px = (placement.x || 0) + (d.xMm || 0);
      var py = (placement.y || 0) + (d.yMm || 0);
      var depth = -(Number(d.depthMm) || 12);
      g.push('G0 X' + px.toFixed(2) + ' Y' + py.toFixed(2) + ' (' + (d.op || 'DRILL') + ')');
      g.push('G1 Z' + depth.toFixed(2) + ' F350');
      g.push('G0 Z' + zSafe.toFixed(1));
    });
    var x0 = placement.x || 0, y0 = placement.y || 0;
    var x1 = x0 + (placement.w || 100), y1 = y0 + (placement.h || 100);
    g.push('G0 X' + x0.toFixed(2) + ' Y' + y0.toFixed(2) + ' (PERIMETER)');
    g.push('G1 Z-' + ((Number(thickness) || 18) + 0.5).toFixed(2) + ' F600');
    g.push('G1 X' + x1.toFixed(2) + ' Y' + y0.toFixed(2) + ' F1800');
    g.push('G1 X' + x1.toFixed(2) + ' Y' + y1.toFixed(2));
    g.push('G1 X' + x0.toFixed(2) + ' Y' + y1.toFixed(2));
    g.push('G1 X' + x0.toFixed(2) + ' Y' + y0.toFixed(2));
    g.push('G0 Z' + zSafe.toFixed(1));
    g.push('M30');
    return g.join('\n');
  }

  return {
    DEFAULT_SHEET_W: DEFAULT_SHEET_W,
    DEFAULT_SHEET_H: DEFAULT_SHEET_H,
    DEFAULT_KERF: DEFAULT_KERF,
    STRATEGIES: STRATEGIES,
    optimizeParts: optimizeParts,
    toDXF: toDXF,
    toGCode: toGCode
  };
}));
