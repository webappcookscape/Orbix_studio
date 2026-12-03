// ═══════════════════════════════════════════════════════════════════════════════
// ORBIX STUDIO — BOQ & 2D SHEET CUTLIST OPTIMIZATION ENGINE
// Consumes OrbixA4Drawings.ModelDataEngine -> Runs 2440x1220mm Guillotine Nesting
// -> Outputs Optimized Sheet Layouts (SVG) + Full Commercial & Factory BOQ
// ═══════════════════════════════════════════════════════════════════════════════

(function (root) {
  'use strict';

  function escapeXML(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  var OrbixBOQEngine = {
    // Standard Indian Factory Sheet & Rate Card (INR)
    config: {
      sheetW: 2440,        // 8 ft in mm
      sheetH: 1220,        // 4 ft in mm
      trimMargin: 10,      // 10mm clean edge trim on all sides
      sawKerf: 4,          // 4mm beam-saw / CNC router bit kerf
      laminateWastage: 1.10,
      edgeBandWastage: 1.12,
      gstPercent: 18,
      rates: {
        board_18mm_bwp: 3450,       // per 8x4 sheet
        board_18mm_hdhmr: 2850,     // per 8x4 sheet
        board_8mm_bwp: 1750,        // per 8x4 sheet (back panel)
        lam_outer_1mm: 1650,        // per 8x4 sheet (Surabhi / Suede / Gloss)
        lam_inner_08mm: 780,        // per 8x4 sheet (Half White / Frosty White)
        edgeband_2mm: 28,           // per running meter
        edgeband_08mm: 14,          // per running meter
        hinge_softclose: 165,       // per piece (Ebco 110 deg)
        tandem_runner: 1450,        // per drawer set (Ebco)
        g_profile_meter: 320,       // per running meter
        plinth_leg: 45,             // per leg
        cnc_cutting_per_sheet: 450, // factory machining + edgebanding labor
        installation_percent: 12    // % of material cost
      }
    },

    // ── 1. Explode All Units into Net Cut Panels (Deducting Edge-Banding) ──
    extractAllPanels: function (projectData) {
      var A4 = root.OrbixA4Drawings;
      var techUnits = (A4 && A4.ModelDataEngine)
        ? A4.ModelDataEngine.readProjectUnits(projectData)
        : [];

      var allPanels = [];
      var totalEdge2mmMm = 0;
      var totalEdge08mmMm = 0;

      techUnits.forEach(function (unit) {
        var shutterFinish = (unit.shutter && unit.shutter.finish) || '';
        var isGrainLocked = /teak|walnut|oak|wood|surabhi|veneer/i.test(shutterFinish);

        (unit.panels || []).forEach(function (p) {
          var qty = parseInt(p.quantity, 10) || 1;
          var eb = p.edgeBanding || 'None';
          var is2mm = eb.indexOf('2mm') !== -1;
          var is08mm = eb.indexOf('0.8mm') !== -1;

          // Deduct edge-banding thickness from finished size to get exact saw cut size
          var deduct = is2mm ? 4 : (is08mm ? 1.6 : 0);
          var cutL = Math.max(50, Math.round((p.height || 100) - deduct));
          var cutW = Math.max(50, Math.round((p.width || 100) - deduct));

          // Perimeter edge-banding calculation (in mm)
          var perim = 2 * ((p.height || 0) + (p.width || 0)) * qty;
          if (is2mm) totalEdge2mmMm += perim;
          else if (is08mm) totalEdge08mmMm += perim;

          // Group key by board thickness & core type
          var boardKey = (p.thickness === 8)
            ? '8mm_BWP_BACKER'
            : (is2mm ? '18mm_SHUTTER_CORE' : '18mm_BWP_CARCASS');

          for (var q = 0; q < qty; q++) {
            allPanels.push({
              unitCode: unit.unitCode,
              unitName: unit.name,
              partName: p.panelName,
              boardKey: boardKey,
              thickness: p.thickness,
              cutL: cutL, // Longest dimension (along 2440mm grain by default)
              cutW: cutW,
              grainLocked: is2mm ? isGrainLocked : false,
              material: p.material,
              edgeBanding: eb
            });
          }
        });
      });

      return {
        units: techUnits,
        panels: allPanels,
        edgeBand2mmMeters: Math.ceil((totalEdge2mmMm / 1000) * this.config.edgeBandWastage),
        edgeBand08mmMeters: Math.ceil((totalEdge08mmMm / 1000) * this.config.edgeBandWastage)
      };
    },

    // ── 2. 2D Shelf / Guillotine Bin-Packing Optimizer (2440 x 1220 mm) ──
    optimizeCutlist: function (panels) {
      var cfg = this.config;
      var usableW = cfg.sheetW - (cfg.trimMargin * 2); // 2420 mm
      var usableH = cfg.sheetH - (cfg.trimMargin * 2); // 1200 mm
      var kerf = cfg.sawKerf;

      // Group panels by board type
      var groups = {};
      (panels || []).forEach(function (p) {
        if (!groups[p.boardKey]) groups[p.boardKey] = [];
        groups[p.boardKey].push(Object.assign({}, p));
      });

      var optimizationResults = {};

      Object.keys(groups).forEach(function (boardKey) {
        // Sort panels descending by Area (First-Fit Decreasing heuristic)
        var list = groups[boardKey].sort(function (a, b) {
          return (b.cutL * b.cutW) - (a.cutL * a.cutW);
        });

        var sheets = [];
        var warnings = [];

        function createSheet(index) {
          return {
            sheetNo: index + 1,
            boardKey: boardKey,
            width: cfg.sheetW,
            height: cfg.sheetH,
            shelves: [], // Horizontal guillotine strips
            placements: [],
            usedArea: 0,
            totalArea: usableW * usableH
          };
        }

        list.forEach(function (panel) {
          var fitsNormal = (panel.cutL <= usableW && panel.cutW <= usableH);
          var fitsRotated = (!panel.grainLocked && panel.cutW <= usableW && panel.cutL <= usableH);
          if (!fitsNormal && !fitsRotated) {
            warnings.push(panel.unitCode + ' ' + panel.partName + ' (' + panel.cutL + 'x' + panel.cutW + 'mm) exceeds 2420x1200mm usable board');
          }

          var placed = false;

          // Try fitting into existing sheets
          for (var s = 0; s < sheets.length && !placed; s++) {
            var sheet = sheets[s];

            // Try existing horizontal shelves in this sheet
            for (var sh = 0; sh < sheet.shelves.length && !placed; sh++) {
              var shelf = sheet.shelves[sh];
              var orientations = [{ w: panel.cutL, h: panel.cutW, rot: false }];
              if (!panel.grainLocked && panel.cutL !== panel.cutW) {
                orientations.push({ w: panel.cutW, h: panel.cutL, rot: true });
              }

              for (var o = 0; o < orientations.length; o++) {
                var dim = orientations[o];
                if (dim.h <= shelf.height && (shelf.curX + dim.w <= usableW)) {
                  sheet.placements.push({
                    unitCode: panel.unitCode,
                    partName: panel.partName,
                    x: cfg.trimMargin + shelf.curX,
                    y: cfg.trimMargin + shelf.y,
                    w: dim.w,
                    h: dim.h,
                    rotated: dim.rot
                  });
                  shelf.curX += dim.w + kerf;
                  sheet.usedArea += (dim.w * dim.h);
                  placed = true;
                  break;
                }
              }
            }

            // Open a new horizontal guillotine shelf in the current sheet
            if (!placed) {
              var usedY = sheet.shelves.reduce(function (acc, item) {
                return acc + item.height + kerf;
              }, 0);

              var candidates = [{ w: panel.cutL, h: panel.cutW, rot: false }];
              if (!panel.grainLocked && panel.cutL !== panel.cutW) {
                candidates.push({ w: panel.cutW, h: panel.cutL, rot: true });
              }

              for (var c = 0; c < candidates.length; c++) {
                var cand = candidates[c];
                if (cand.w <= usableW && (usedY + cand.h <= usableH)) {
                  var newShelf = { y: usedY, height: cand.h, curX: cand.w + kerf };
                  sheet.shelves.push(newShelf);
                  sheet.placements.push({
                    unitCode: panel.unitCode,
                    partName: panel.partName,
                    x: cfg.trimMargin,
                    y: cfg.trimMargin + usedY,
                    w: cand.w,
                    h: cand.h,
                    rotated: cand.rot
                  });
                  sheet.usedArea += (cand.w * cand.h);
                  placed = true;
                  break;
                }
              }
            }
          }

          // Allocate a brand new 8x4 ft sheet if it didn't fit anywhere
          if (!placed) {
            var newSheet = createSheet(sheets.length);
            var w = (panel.cutL <= usableW && panel.cutW <= usableH) ? panel.cutL : ((!panel.grainLocked && panel.cutW <= usableW) ? panel.cutW : Math.min(panel.cutL, usableW));
            var h = (w === panel.cutL) ? Math.min(panel.cutW, usableH) : Math.min(panel.cutL, usableH);
            var rot = (w !== panel.cutL);
            newSheet.shelves.push({ y: 0, height: h, curX: w + kerf });
            newSheet.placements.push({
              unitCode: panel.unitCode,
              partName: panel.partName,
              x: cfg.trimMargin,
              y: cfg.trimMargin,
              w: w,
              h: h,
              rotated: rot
            });
            newSheet.usedArea += (w * h);
            sheets.push(newSheet);
          }
        });

        var totalUsed = sheets.reduce(function (sum, sh) { return sum + sh.usedArea; }, 0);
        var totalCap = sheets.length * (usableW * usableH);
        var yieldPct = totalCap > 0 ? ((totalUsed / totalCap) * 100).toFixed(1) : '0.0';

        optimizationResults[boardKey] = {
          boardKey: boardKey,
          sheetCount: sheets.length,
          panelCount: list.length,
          yieldPercent: parseFloat(yieldPct),
          wastagePercent: parseFloat((100 - parseFloat(yieldPct)).toFixed(1)),
          warnings: warnings,
          sheets: sheets
        };
      });

      return optimizationResults;
    },

    // ── 3. Render Visual 2D Cutting Layout Diagram (SVG) per 8x4 Sheet ──
    renderSheetSVG: function (sheet) {
      var scale = 0.35; // Fits 2440x1220 cleanly into ~854x427 px
      var svgW = Math.round(sheet.width * scale);
      var svgH = Math.round(sheet.height * scale);
      var out = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + svgW + ' ' + svgH + '" style="width:100%;max-width:860px;border:2px solid #0f172a;background:#f8fafc;">',
        '<rect x="0" y="0" width="' + svgW + '" height="' + svgH + '" fill="#e2e8f0" stroke="#0f172a" stroke-width="2"/>',
        '<rect x="' + (10 * scale) + '" y="' + (10 * scale) + '" width="' + ((sheet.width - 20) * scale) + '" height="' + ((sheet.height - 20) * scale) + '" fill="#ffffff" stroke="#94a3b8" stroke-dasharray="4,4"/>'
      ];

      sheet.placements.forEach(function (pl) {
        var rx = (pl.x * scale).toFixed(1);
        var ry = (pl.y * scale).toFixed(1);
        var rw = (pl.w * scale).toFixed(1);
        var rh = (pl.h * scale).toFixed(1);
        var cx = ((pl.x + pl.w / 2) * scale).toFixed(1);
        var cy = ((pl.y + pl.h / 2) * scale).toFixed(1);

        out.push('<rect x="' + rx + '" y="' + ry + '" width="' + rw + '" height="' + rh + '" fill="#dbeafe" stroke="#1e3a8a" stroke-width="1.2"/>');
        if (pl.w * scale > 48 && pl.h * scale > 22) {
          out.push('<text x="' + cx + '" y="' + (parseFloat(cy) - 2) + '" font-size="9" font-weight="bold" text-anchor="middle" fill="#0f172a" font-family="Arial">' + escapeXML(pl.unitCode) + '</text>');
          out.push('<text x="' + cx + '" y="' + (parseFloat(cy) + 9) + '" font-size="8" text-anchor="middle" fill="#334155" font-family="Arial">' + pl.w + 'x' + pl.h + (pl.rotated ? ' (R)' : '') + '</text>');
        }
      });

      out.push('</svg>');
      return out.join('\n');
    },

    // ── 4. Generate Full Commercial & Factory BOQ ──
    generateBOQ: function (projectData) {
      var A4 = root.OrbixA4Drawings;
      var extracted = this.extractAllPanels(projectData);
      var nesting = this.optimizeCutlist(extracted.panels);
      var hw = (A4 && A4.MaterialEngine)
        ? A4.MaterialEngine.generateHardwareSchedule(extracted.units)
        : { hinges: { count: 0 }, runners: { count: 0 }, handles: { count: 0 }, legs: { count: 0 } };

      var r = this.config.rates;
      var carcassSheets = (nesting['18mm_BWP_CARCASS'] && nesting['18mm_BWP_CARCASS'].sheetCount) || 0;
      var shutterSheets = (nesting['18mm_SHUTTER_CORE'] && nesting['18mm_SHUTTER_CORE'].sheetCount) || 0;
      var backerSheets = (nesting['8mm_BWP_BACKER'] && nesting['8mm_BWP_BACKER'].sheetCount) || 0;
      var total18mmSheets = carcassSheets + shutterSheets;

      // Laminate sheets: 2 faces per 18mm sheet + 1 face per 8mm backer, with 10% wastage
      var outerLamSheets = Math.ceil(shutterSheets * this.config.laminateWastage);
      var innerLamSheets = Math.ceil(((carcassSheets * 2) + shutterSheets + backerSheets) * this.config.laminateWastage);
      var gProfileMeters = Math.ceil(extracted.units.reduce(function (sum, u) {
        return sum + ((u.dimensions && u.dimensions.W) ? u.dimensions.W / 1000 : 0.6);
      }, 0));

      var lineItems = [
        { code: 'MAT-01', category: 'Boards', desc: '18mm BWP Marine Plywood (Carcass Core - 2440x1220mm)', unit: 'Sheets', qty: carcassSheets, rate: r.board_18mm_bwp },
        { code: 'MAT-02', category: 'Boards', desc: '18mm BWP / HDHMR Shutter Core (2440x1220mm)', unit: 'Sheets', qty: shutterSheets, rate: r.board_18mm_hdhmr },
        { code: 'MAT-03', category: 'Boards', desc: '8mm BWP Marine Plywood (Back Panels - 2440x1220mm)', unit: 'Sheets', qty: backerSheets, rate: r.board_8mm_bwp },
        { code: 'LAM-01', category: 'Laminates', desc: '1.0mm Decorative Outer Laminate (Surabhi / Suede)', unit: 'Sheets', qty: outerLamSheets, rate: r.lam_outer_1mm },
        { code: 'LAM-02', category: 'Laminates', desc: '0.8mm Inner Balancing Laminate (Half White)', unit: 'Sheets', qty: innerLamSheets, rate: r.lam_inner_08mm },
        { code: 'EDG-01', category: 'Edge Banding', desc: '2.0mm Matching PVC Edge Banding (Shutters)', unit: 'Meters', qty: extracted.edgeBand2mmMeters, rate: r.edgeband_2mm },
        { code: 'EDG-02', category: 'Edge Banding', desc: '0.8mm PVC Edge Banding (Internal Carcass)', unit: 'Meters', qty: extracted.edgeBand08mmMeters, rate: r.edgeband_08mm },
        { code: 'HRD-01', category: 'Hardware', desc: 'Ebco 110 deg Soft-Close Concealed Hinges', unit: 'Nos', qty: hw.hinges.count, rate: r.hinge_softclose },
        { code: 'HRD-02', category: 'Hardware', desc: 'Ebco Soft-Close Tandem Drawer Systems (450mm)', unit: 'Sets', qty: hw.runners.count, rate: r.tandem_runner },
        { code: 'HRD-03', category: 'Hardware', desc: 'Anodized Aluminum G-Profile / Edge Handles', unit: 'Meters', qty: gProfileMeters, rate: r.g_profile_meter },
        { code: 'HRD-04', category: 'Hardware', desc: '100mm Heavy-Duty PVC Plinth Leveling Legs', unit: 'Nos', qty: hw.legs.count, rate: r.plinth_leg },
        { code: 'LAB-01', category: 'Factory CNC', desc: 'CNC Panel Cutting, Pressing & Thru-Feed Edge Banding', unit: 'Sheets', qty: total18mmSheets + backerSheets, rate: r.cnc_cutting_per_sheet }
      ];

      var materialSubtotal = 0;
      lineItems.forEach(function (item) {
        item.amount = Math.round(item.qty * item.rate);
        materialSubtotal += item.amount;
      });

      var installAmount = Math.round(materialSubtotal * (r.installation_percent / 100));
      lineItems.push({
        code: 'INS-01',
        category: 'Site Work',
        desc: 'On-Site Modular Assembly, Alignment & Hardware Fitting (' + r.installation_percent + '%)',
        unit: 'LS',
        qty: 1,
        rate: installAmount,
        amount: installAmount
      });

      var subTotal = materialSubtotal + installAmount;
      var gstAmount = Math.round(subTotal * (this.config.gstPercent / 100));
      var grandTotal = subTotal + gstAmount;

      return {
        summary: {
          totalUnits: extracted.units.length,
          totalPanels: extracted.panels.length,
          totalBoardsUsed: total18mmSheets + backerSheets,
          subTotal: subTotal,
          gstPercent: this.config.gstPercent,
          gstAmount: gstAmount,
          grandTotal: grandTotal
        },
        nesting: nesting,
        lineItems: lineItems
      };
    },

    // ── 5. Export Factory BOQ as CSV (for ERPNext / Procurement) ──
    exportCSV: function (projectData) {
      var boq = this.generateBOQ(projectData);
      var rows = [['Code', 'Category', 'Description', 'Unit', 'Qty', 'Rate (INR)', 'Amount (INR)']];
      boq.lineItems.forEach(function (it) {
        rows.push([
          it.code,
          it.category,
          '"' + String(it.desc).replace(/"/g, '""') + '"',
          it.unit,
          it.qty,
          it.rate,
          it.amount
        ]);
      });
      rows.push(['', '', 'Sub-Total', '', '', '', boq.summary.subTotal]);
      rows.push(['', '', 'GST (' + boq.summary.gstPercent + '%)', '', '', '', boq.summary.gstAmount]);
      rows.push(['', '', 'Grand Total', '', '', '', boq.summary.grandTotal]);
      var csv = rows.map(function (r) { return r.join(','); }).join('\r\n');
      if (typeof document !== 'undefined' && typeof Blob !== 'undefined') {
        var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'orbix-factory-boq.csv';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      }
      return csv;
    },

    // ── 6. Export Optimized 2440x1220mm Nested CNC DXF (SHEET / PANEL / DIM layers) ──
    exportNestedDXF: function (projectData) {
      var extracted = this.extractAllPanels(projectData);
      var nesting = this.optimizeCutlist(extracted.panels);
      var SW = this.config.sheetW;
      var SH = this.config.sheetH;
      var gap = 260;
      var oy = 0;

      var lines = [];
      function add(c, v) { lines.push(String(c)); lines.push(String(v)); }
      function dxfRect(x, y, w, h, layer) {
        var pts = [[x, y, x + w, y], [x + w, y, x + w, y + h], [x + w, y + h, x, y + h], [x, y + h, x, y]];
        pts.forEach(function (p) {
          add(0, 'LINE'); add(8, layer);
          add(10, p[0].toFixed(1)); add(20, p[1].toFixed(1)); add(30, '0.0');
          add(11, p[2].toFixed(1)); add(21, p[3].toFixed(1)); add(31, '0.0');
        });
      }
      function dxfText(x, y, txt, h, layer) {
        add(0, 'TEXT'); add(8, layer);
        add(10, x.toFixed(1)); add(20, y.toFixed(1)); add(30, '0.0');
        add(40, h); add(1, String(txt || '').replace(/[^\x20-\x7E]/g, ' '));
      }

      add(0, 'SECTION'); add(2, 'HEADER');
      add(9, '$ACADVER'); add(1, 'AC1009');
      add(9, '$INSUNITS'); add(70, 4);
      add(0, 'ENDSEC');
      add(0, 'SECTION'); add(2, 'ENTITIES');

      Object.keys(nesting).forEach(function (bk) {
        var grp = nesting[bk];
        (grp.sheets || []).forEach(function (sh) {
          dxfRect(0, oy, SW, SH, 'SHEET');
          dxfText(0, oy + SH + 70, bk + ' - SHEET #' + sh.sheetNo + ' (Yield ' + grp.yieldPercent + '%)', 48, 'DIM');
          (sh.placements || []).forEach(function (pl) {
            dxfRect(pl.x, oy + pl.y, pl.w, pl.h, 'PANEL');
            dxfText(pl.x + 16, oy + pl.y + pl.h / 2, pl.unitCode + ' ' + pl.w + 'x' + pl.h + (pl.rotated ? ' (R)' : ''), 26, 'DIM');
          });
          oy -= (SH + gap);
        });
      });

      add(0, 'ENDSEC'); add(0, 'EOF');
      var dxfStr = lines.join('\r\n');
      if (typeof document !== 'undefined' && typeof Blob !== 'undefined') {
        var blob = new Blob([dxfStr], { type: 'application/dxf;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'orbix-nested-cnc.dxf';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      }
      return dxfStr;
    }
  };

  root.OrbixBOQEngine = OrbixBOQEngine;
  if (root.OrbixA4Drawings) {
    root.OrbixA4Drawings.BOQEngine = OrbixBOQEngine;
  }

})(typeof window !== 'undefined' ? window : this);
