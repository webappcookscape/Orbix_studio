/* ═══════════════════════════════════════════════════════════════════════════════
   ORBIX STUDIO — 2D Architectural Plan Editor Component
   Interactive Canvas Editor for Drawing Residential Floor Plans
   ═══════════════════════════════════════════════════════════════════════════════ */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    var coreLib;
    try { coreLib = require('./orbix-core.js'); } catch (_) { coreLib = require('../orbix-core.js'); }
    module.exports = factory(coreLib);
  } else {
    root.OrbixPlan = factory(root.OrbixCore);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Core) {
  'use strict';

  var Vec2 = Core.Vec2;

  function PlanEditor(container, opts) {
    opts = opts || {};
    this.container = typeof container === 'string' ? document.querySelector(container) : container;
    this.project = opts.project || Core.createProject();
    this.onProjectChange = opts.onProjectChange || function () { };
    this.onSelectionChange = opts.onSelectionChange || function () { };

    // Tool state: 'select' | 'wall' | 'door' | 'window' | 'room' | 'split' | 'measure' | 'dimension' | 'dado'
    this.activeTool = 'select';
    this.dadoDrawStart = null;
    this.doorPreset = { width: 900, height: 2100, swing: 'in-left' };
    this.windowPreset = { width: 1200, height: 1200, sillHeight: 900 };
    this.wallPreset = { thickness: 150, height: 2800 };
    this.wallAlignMode = 'center'; // 'center' (middle) | 'upper' | 'lower' — cycled via Spacebar during wall creation
    this.furniturePreset = null;
    this.furnitureRotY = 0;

    // Viewport transform (world mm to canvas px)
    this.pan = { x: 400, y: 350 };
    this.zoom = 0.12; // 120 px per 1000 mm (1m)

    // Selection & interaction
    this.selected = []; // array of { type: 'wall'|'opening'|'room', id: string }
    this.hovered = null; // { type, id, part }
    this.dragState = null;
    this.pendingMarquee = null;
    this.wallChainStart = null;
    this.wallChainFirstPoint = null;
    this.isShiftDown = false;
    this.isAltDown = false;
    this.forceFreePlacement = false;
    this.furnitureSnapMode = 'auto'; // 'auto' | 'wall' | 'adjacent' | 'free'
    this.wallOffsetMm = null; // Exact millimeter offset from wall edge in 'wall' snap mode
    this.placeNextMode = false; // Continuous rapid unit placement
    this.cursorWorld = { x: 0, y: 0 };
    this.numericInputBuffer = '';
    this.wallNumericEditMode = 'length'; // 'length' | 'inner_offset'
    this.innerWallRefSide = 0; // 0 = auto/nearest, -1 = upper/left wall, 1 = lower/right wall
    this.clipboard = [];
    this.pasteCount = 0;

    // 2D Measurement Unit System: 'mm' | 'imperial' (feet & inches)
    this.unitSystem = 'mm';

    // Underlay Floor Plan Image (Blueprint tracing)
    this.underlay = {
      img: null,
      x: 0,
      y: 0,
      scale: 10, // mm per image pixel (e.g. 1000px image = 10,000mm home)
      opacity: 0.45,
      visible: true,
      width: 0,
      height: 0,
      calibPoints: []
    };
    this.onCalibrateRequest = opts.onCalibrateRequest || null;

    // History for Undo/Redo
    this.history = [];
    this.historyIndex = -1;

    // Active Elevation Tier Filter: 'all' | 'floor' | 'wall' | 'loft'
    this.unitTierFilter = 'all';

    this.initDOM();
    this.bindEvents();
    this.pushHistory('Init');
    this.resize();
    this.render();
  }

  PlanEditor.prototype.setFurnitureSnapMode = function (mode) {
    var valid = ['auto', 'wall', 'adjacent', 'free'];
    this.furnitureSnapMode = valid.indexOf(mode) !== -1 ? mode : 'auto';
    this.forceFreePlacement = (this.furnitureSnapMode === 'free');
    this.requestRender();
    if (typeof window !== 'undefined' && typeof window.toast === 'function') {
      var labels = { auto: 'Auto Snap', wall: 'Wall Only Snap', adjacent: 'Adjacent Unit Snap', free: 'Free Placement' };
      window.toast('Snap Mode: ' + (labels[this.furnitureSnapMode] || this.furnitureSnapMode));
    }
  };

  PlanEditor.prototype.cycleWallAlignMode = function () {
    var order = ['center', 'upper', 'lower'];
    var cur = this.wallAlignMode || 'center';
    var next = order[(order.indexOf(cur) + 1) % order.length];
    this.wallAlignMode = next;
    if (typeof this.requestRender === 'function') this.requestRender();
    else if (typeof this.render === 'function') this.render();
    if (typeof window !== 'undefined' && typeof window.toast === 'function') {
      var labels = { center: 'Middle (Center)', upper: 'Upper Edge', lower: 'Lower Edge' };
      window.toast('🧱 Wall Align: ' + (labels[next] || next) + ' [Space]');
    }
    return next;
  };

  PlanEditor.prototype.getWallAlignedSegment = function (rawStart, rawEnd, thickness, alignMode) {
    var mode = alignMode || this.wallAlignMode || 'center';
    var start = { x: Math.round(rawStart.x), y: Math.round(rawStart.y) };
    var end = { x: Math.round(rawEnd.x), y: Math.round(rawEnd.y) };
    var dx = rawEnd.x - rawStart.x;
    var dy = rawEnd.y - rawStart.y;
    var len = Math.hypot(dx, dy);
    if (mode === 'center' || len < 1e-3) {
      return { start: start, end: end, offset: { x: 0, y: 0 }, upperNorm: { x: 0, y: -1 }, mode: mode };
    }
    // Canonical "upper" normal: points up (-Y) for horizontal/angled walls, or left (-X) for pure vertical walls
    var nx = -dy / len;
    var ny = dx / len;
    if (ny > 0.001 || (Math.abs(ny) <= 0.001 && nx > 0)) {
      nx = -nx;
      ny = -ny;
    }
    var halfT = (thickness || (this.wallPreset && this.wallPreset.thickness) || 150) / 2;
    var sign = (mode === 'upper') ? 1 : -1;
    var shiftX = Math.round(nx * halfT * sign);
    var shiftY = Math.round(ny * halfT * sign);
    return {
      start: { x: Math.round(rawStart.x + shiftX), y: Math.round(rawStart.y + shiftY) },
      end: { x: Math.round(rawEnd.x + shiftX), y: Math.round(rawEnd.y + shiftY) },
      offset: { x: shiftX, y: shiftY },
      upperNorm: { x: nx, y: ny },
      mode: mode
    };
  };

  PlanEditor.prototype.collectConnectedWallEndpoints = function (w) {
    var allWalls = (this.project && this.project.plan && this.project.plan.walls) || [];
    var connectedStart = [];
    var connectedEnd = [];
    var connectedTee = [];
    for (var cw = 0; cw < allWalls.length; cw++) {
      var other = allWalls[cw];
      if (!other || other.id === w.id || !other.start || !other.end) continue;
      if (Vec2.dist(w.start, other.start) < 60) {
        connectedStart.push({ wall: other, endpoint: 'start', orig: Vec2.clone(other.start) });
      } else if (Vec2.dist(w.start, other.end) < 60) {
        connectedStart.push({ wall: other, endpoint: 'end', orig: Vec2.clone(other.end) });
      }
      if (Vec2.dist(w.end, other.start) < 60) {
        connectedEnd.push({ wall: other, endpoint: 'start', orig: Vec2.clone(other.start) });
      } else if (Vec2.dist(w.end, other.end) < 60) {
        connectedEnd.push({ wall: other, endpoint: 'end', orig: Vec2.clone(other.end) });
      }
      if (Vec2.dist(w.start, other.start) >= 60 && Vec2.dist(w.end, other.start) >= 60) {
        var prS = Vec2.projectOnSegment(other.start, w.start, w.end);
        if (prS && prS.dist < 60 && prS.t > 0.02 && prS.t < 0.98) {
          connectedTee.push({ wall: other, endpoint: 'start', orig: Vec2.clone(other.start), t: prS.t });
        }
      }
      if (Vec2.dist(w.start, other.end) >= 60 && Vec2.dist(w.end, other.end) >= 60) {
        var prE = Vec2.projectOnSegment(other.end, w.start, w.end);
        if (prE && prE.dist < 60 && prE.t > 0.02 && prE.t < 0.98) {
          connectedTee.push({ wall: other, endpoint: 'end', orig: Vec2.clone(other.end), t: prE.t });
        }
      }
    }
    return { connectedStart: connectedStart, connectedEnd: connectedEnd, connectedTee: connectedTee };
  };

  PlanEditor.prototype.findParallelInnerWallContext = function (w, preferSideSign) {
    if (!w || !w.start || !w.end || !this.project || !this.project.plan) return null;
    var walls = this.project.plan.walls || [];
    var dx = w.end.x - w.start.x;
    var dy = w.end.y - w.start.y;
    var isHoriz = Math.abs(dy) <= Math.abs(dx);
    if (isHoriz && Math.abs(dy) > Math.max(40, Math.abs(dx) * 0.15)) return null;
    if (!isHoriz && Math.abs(dx) > Math.max(40, Math.abs(dy) * 0.15)) return null;

    var wThick = w.thickness || 150;
    var coord = isHoriz ? (w.start.y + w.end.y) / 2 : (w.start.x + w.end.x) / 2;
    var spanMin = isHoriz ? Math.min(w.start.x, w.end.x) : Math.min(w.start.y, w.end.y);
    var spanMax = isHoriz ? Math.max(w.start.x, w.end.x) : Math.max(w.start.y, w.end.y);

    var nearestNeg = null, nearestPos = null;
    for (var i = 0; i < walls.length; i++) {
      var ow = walls[i];
      if (!ow || ow.id === w.id || !ow.start || !ow.end) continue;
      var odx = ow.end.x - ow.start.x;
      var ody = ow.end.y - ow.start.y;
      var oHoriz = Math.abs(ody) <= Math.abs(odx);
      if (oHoriz !== isHoriz) continue;
      if (isHoriz && Math.abs(ody) > Math.max(40, Math.abs(odx) * 0.15)) continue;
      if (!isHoriz && Math.abs(odx) > Math.max(40, Math.abs(odx) ? Math.abs(odx) * 999 : 0) && false) continue;
      if (!isHoriz && Math.abs(odx) > Math.max(40, Math.abs(ody) * 0.15)) continue;

      var oCoord = isHoriz ? (ow.start.y + ow.end.y) / 2 : (ow.start.x + ow.end.x) / 2;
      var oMin = isHoriz ? Math.min(ow.start.x, ow.end.x) : Math.min(ow.start.y, ow.end.y);
      var oMax = isHoriz ? Math.max(ow.start.x, ow.end.x) : Math.max(ow.start.y, ow.end.y);
      var overlapMin = Math.max(spanMin, oMin);
      var overlapMax = Math.min(spanMax, oMax);
      if (overlapMax < overlapMin - 80) continue;

      var oThick = ow.thickness || 150;
      var centerDist = Math.abs(oCoord - coord);
      if (centerDist < (wThick + oThick) / 2 + 10) continue;
      var clearInner = Math.max(0, Math.round(centerDist - (wThick + oThick) / 2));
      var cand = {
        refWall: ow,
        refCoord: oCoord,
        clearInner: clearInner,
        overlapMid: Math.round((overlapMin + overlapMax) / 2),
        sideSign: (oCoord < coord) ? -1 : 1
      };
      if (cand.sideSign < 0) {
        if (!nearestNeg || cand.clearInner < nearestNeg.clearInner) nearestNeg = cand;
      } else {
        if (!nearestPos || cand.clearInner < nearestPos.clearInner) nearestPos = cand;
      }
    }

    var chosen = null;
    if (preferSideSign < 0 && nearestNeg) chosen = nearestNeg;
    else if (preferSideSign > 0 && nearestPos) chosen = nearestPos;
    else if (nearestNeg && nearestPos) chosen = (nearestNeg.clearInner <= nearestPos.clearInner) ? nearestNeg : nearestPos;
    else chosen = nearestNeg || nearestPos;

    if (!chosen) return null;
    return {
      wall: w,
      isHoriz: isHoriz,
      coord: coord,
      refWall: chosen.refWall,
      refCoord: chosen.refCoord,
      clearInner: chosen.clearInner,
      overlapMid: chosen.overlapMid,
      sideSign: chosen.sideSign,
      hasNeg: !!nearestNeg,
      hasPos: !!nearestPos,
      nearestNeg: nearestNeg,
      nearestPos: nearestPos
    };
  };

  PlanEditor.prototype.setWallDistanceFromInner = function (w, targetInnerDist, preferSideSign) {
    if (!w || !isFinite(targetInnerDist) || targetInnerDist < 0) return false;
    var sideHint = preferSideSign || this.innerWallRefSide || 0;
    var ctxInfo = this.findParallelInnerWallContext(w, sideHint);
    if (!ctxInfo || !ctxInfo.refWall) return false;

    var tSum = ((w.thickness || 150) + (ctxInfo.refWall.thickness || 150)) / 2;
    var targetCoord = (ctxInfo.sideSign < 0)
      ? Math.round(ctxInfo.refCoord + tSum + targetInnerDist)
      : Math.round(ctxInfo.refCoord - (tSum + targetInnerDist));

    var conn = (this.dragState && this.dragState.type === 'move_wall' && this.dragState.wall === w)
      ? this.dragState
      : this.collectConnectedWallEndpoints(w);

    var applyGroup = function (list, isHoriz) {
      if (!list) return;
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (!c || !c.wall || !c.wall[c.endpoint]) continue;
        if (isHoriz) {
          c.wall[c.endpoint].y = targetCoord;
        } else {
          c.wall[c.endpoint].x = targetCoord;
        }
      }
    };

    if (ctxInfo.isHoriz) {
      w.start.y = targetCoord;
      w.end.y = targetCoord;
      applyGroup(conn.connectedStart, true);
      applyGroup(conn.connectedEnd, true);
      applyGroup(conn.connectedTee, true);
    } else {
      w.start.x = targetCoord;
      w.end.x = targetCoord;
      applyGroup(conn.connectedStart, false);
      applyGroup(conn.connectedEnd, false);
      applyGroup(conn.connectedTee, false);
    }
    return true;
  };

  PlanEditor.prototype.selectItemsInBox = function (p1, p2, isShift) {
    if (!p1 || !p2 || !this.project || !this.project.plan) return [];
    var minX = Math.min(p1.x, p2.x);
    var maxX = Math.max(p1.x, p2.x);
    var minY = Math.min(p1.y, p2.y);
    var maxY = Math.max(p1.y, p2.y);

    var boxHits = function (aMinX, aMaxX, aMinY, aMaxY, bMinX, bMaxX, bMinY, bMaxY) {
      return aMaxX >= bMinX && aMinX <= bMaxX && aMaxY >= bMinY && aMinY <= bMaxY;
    };
    // Liang-Barsky parametric segment-vs-AABB intersection check
    var segHitsBox = function (x1, y1, x2, y2, bMinX, bMaxX, bMinY, bMaxY) {
      var dx = x2 - x1, dy = y2 - y1;
      var t0 = 0, t1 = 1;
      var p = [-dx, dx, -dy, dy];
      var q = [x1 - bMinX, bMaxX - x1, y1 - bMinY, bMaxY - y1];
      for (var i = 0; i < 4; i++) {
        if (Math.abs(p[i]) < 1e-8) {
          if (q[i] < 0) return false;
        } else {
          var t = q[i] / p[i];
          if (p[i] < 0) {
            if (t > t1) return false;
            if (t > t0) t0 = t;
          } else {
            if (t < t0) return false;
            if (t < t1) t1 = t;
          }
        }
      }
      return t0 <= t1;
    };

    var hits = [];
    var addHit = function (type, id) {
      for (var h = 0; h < hits.length; h++) {
        if (hits[h].type === type && hits[h].id === id) return;
      }
      hits.push({ type: type, id: id });
    };

    var plan = this.project.plan;
    var walls = plan.walls || [];
    var wallMap = {};
    for (var wi = 0; wi < walls.length; wi++) {
      var w = walls[wi];
      if (!w || !w.start || !w.end) continue;
      wallMap[w.id] = w;
      var halfT = (w.thickness || 150) / 2;
      if (segHitsBox(w.start.x, w.start.y, w.end.x, w.end.y, minX - halfT, maxX + halfT, minY - halfT, maxY + halfT)) {
        addHit('wall', w.id);
      }
    }

    var openings = plan.openings || [];
    for (var oi = 0; oi < openings.length; oi++) {
      var op = openings[oi];
      var pw = op && wallMap[op.wallId];
      if (!pw || !pw.start || !pw.end) continue;
      var oLen = Vec2.dist(pw.start, pw.end) || 1;
      var ux = (pw.end.x - pw.start.x) / oLen;
      var uy = (pw.end.y - pw.start.y) / oLen;
      var halfOp = (op.width || 900) / 2;
      var c0 = Math.max(0, (op.offset || 0) - halfOp);
      var c1 = Math.min(oLen, (op.offset || 0) + halfOp);
      if (segHitsBox(pw.start.x + ux * c0, pw.start.y + uy * c0, pw.start.x + ux * c1, pw.start.y + uy * c1, minX - 60, maxX + 60, minY - 60, maxY + 60)) {
        addHit('opening', op.id);
      }
    }

    var furnList = plan.furniture || [];
    for (var fi = 0; fi < furnList.length; fi++) {
      var fn = furnList[fi];
      if (!fn || !fn.pos) continue;
      if (this.unitTierFilter && this.unitTierFilter !== 'all' && typeof this.getUnitTier === 'function') {
        if (this.getUnitTier(fn) !== this.unitTierFilter) continue;
      }
      var fMinX = fn.pos.x, fMaxX = fn.pos.x, fMinY = fn.pos.y, fMaxY = fn.pos.y;
      if (Core && typeof Core.getFurniturePolygon === 'function') {
        var poly = Core.getFurniturePolygon(fn);
        if (poly && poly.length) {
          fMinX = Infinity; fMaxX = -Infinity; fMinY = Infinity; fMaxY = -Infinity;
          for (var pi = 0; pi < poly.length; pi++) {
            if (poly[pi].x < fMinX) fMinX = poly[pi].x;
            if (poly[pi].x > fMaxX) fMaxX = poly[pi].x;
            if (poly[pi].y < fMinY) fMinY = poly[pi].y;
            if (poly[pi].y > fMaxY) fMaxY = poly[pi].y;
          }
        }
      } else {
        var fw = ((fn.dimensions && fn.dimensions.W) || 600) / 2;
        var fd = ((fn.dimensions && fn.dimensions.D) || 600) / 2;
        fMinX -= fw; fMaxX += fw; fMinY -= fd; fMaxY += fd;
      }
      if (boxHits(fMinX, fMaxX, fMinY, fMaxY, minX, maxX, minY, maxY)) {
        addHit('furniture', fn.id);
      }
    }

    var stairs = plan.stairs || [];
    for (var si = 0; si < stairs.length; si++) {
      var st = stairs[si];
      if (!st || !st.pos) continue;
      var sw = (st.width || 900) / 2;
      if (boxHits(st.pos.x - sw, st.pos.x + sw, st.pos.y - sw, st.pos.y + sw, minX, maxX, minY, maxY)) {
        addHit('stair', st.id);
      }
    }

    var dims = plan.dimensions || [];
    for (var di = 0; di < dims.length; di++) {
      var dm = dims[di];
      if (!dm) continue;
      var dP1 = dm.p1 || dm.start || dm.pos;
      var dP2 = dm.p2 || dm.end || dP1;
      if (dP1 && dP2 && segHitsBox(dP1.x, dP1.y, dP2.x, dP2.y, minX, maxX, minY, maxY)) {
        addHit('dimension', dm.id);
      }
    }

    if (isShift && Array.isArray(this.selected) && this.selected.length > 0) {
      var merged = this.selected.slice();
      for (var mi = 0; mi < hits.length; mi++) {
        var exists = merged.some(function (m) { return m.type === hits[mi].type && m.id === hits[mi].id; });
        if (!exists) merged.push(hits[mi]);
      }
      this.selected = merged;
    } else {
      this.selected = hits;
    }
    this.onSelectionChange(this.selected);
    return hits;
  };

  PlanEditor.prototype.setWallOffsetMm = function (offset) {
    var val = parseFloat(offset);
    this.wallOffsetMm = isFinite(val) ? val : null;
    this.requestRender();
  };

  PlanEditor.prototype.togglePlaceNextMode = function (val) {
    if (val !== undefined) this.placeNextMode = !!val;
    else this.placeNextMode = !this.placeNextMode;
    if (typeof window !== 'undefined' && typeof window.toast === 'function') {
      window.toast(this.placeNextMode ? 'Place Next: ON (Continuous)' : 'Place Next: OFF');
    }
    return this.placeNextMode;
  };

  // 2D Unit Formatting: mm or ft & in
  PlanEditor.prototype.formatDim = function (mm) {
    if (this.unitSystem === 'imperial') {
      var totalInches = mm / 25.4;
      var feet = Math.floor(totalInches / 12);
      var remInches = Math.round(totalInches % 12);
      if (remInches === 12) {
        feet += 1;
        remInches = 0;
      }
      if (feet === 0) return remInches + '"';
      if (remInches === 0) return feet + '\'';
      return feet + '\' ' + remInches + '"';
    }
    return Math.round(mm).toLocaleString() + ' mm';
  };

  // Comprehensive dimension formatter: millimeters (mm), centimeters (cm), and feet & inches (ft-in)
  PlanEditor.prototype.formatAllDims = function (mm) {
    var mmVal = Math.round(mm);
    var cmVal = (mm / 10).toFixed(1).replace(/\.0$/, '');
    var totalInches = mm / 25.4;
    var feet = Math.floor(totalInches / 12);
    var remInches = Math.round(totalInches % 12);
    if (remInches === 12) { feet += 1; remInches = 0; }
    var ftInVal = (feet === 0) ? (remInches + '"') : (remInches === 0 ? (feet + "'") : (feet + "' " + remInches + '"'));

    return {
      mm: mmVal + ' mm',
      cm: cmVal + ' cm',
      ftIn: ftInVal,
      combined: mmVal + ' mm · ' + cmVal + ' cm · ' + ftInVal
    };
  };

  // Converts target clear inner room dimension (mm) to wall centerline distance (mm) based on adjoining corner wall thicknesses
  PlanEditor.prototype.getInnerLengthToCenterline = function (targetInner, startPt, dirAngle, wallThickness) {
    wallThickness = wallThickness || (this.wallPreset && this.wallPreset.thickness) || 150;
    if (!targetInner || targetInner <= 0) return 0;

    var dedStart = 0;
    var dedEnd = 0;
    var walls = (this.project && this.project.plan && this.project.plan.walls) || [];

    if (startPt && walls.length > 0) {
      for (var wi = 0; wi < walls.length; wi++) {
        var ew = walls[wi];
        var oThick = ew.thickness || 150;
        if (Vec2.dist(startPt, ew.start) < 60 || Vec2.dist(startPt, ew.end) < 60) {
          var ewDir = Core.wallDirection(ew);
          var dotS = Math.abs(Math.cos(dirAngle) * ewDir.x + Math.sin(dirAngle) * ewDir.y);
          var sinS = Math.sqrt(Math.max(0.1, 1 - dotS * dotS));
          var dS = (oThick / 2.0) / sinS;
          if (dS > dedStart) dedStart = dS;
        }
      }
    }

    // If startPt has no connected wall yet (first wall of new room or chain):
    // Since a room/chain turns at corners meeting closing walls, assume standard corner deduction:
    if (dedStart === 0) {
      dedStart = wallThickness / 2.0;
    }

    // At end: in wall chain drawing, the next wall turns at a corner of wallThickness
    dedEnd = wallThickness / 2.0;

    return Math.round(targetInner + dedStart + dedEnd);
  };

  // Parse user length input in either mm or imperial notation (e.g. 3000, 10', 10' 6", 120", 10ft)
  PlanEditor.prototype.parseDimInput = function (str) {
    if (!str) return 0;
    str = String(str).trim();
    // Feet & Inches e.g. 10' 6", 10ft 6in, 10'6", 10'
    var ftInRegex = /^(\d+(?:\.\d+)?)\s*(?:'|ft)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|in)?)?$/i;
    var match = str.match(ftInRegex);
    if (match) {
      var feet = parseFloat(match[1]) || 0;
      var inches = parseFloat(match[2]) || 0;
      return Math.round((feet * 12 + inches) * 25.4);
    }
    // Pure inches e.g. 120", 120in
    var inRegex = /^(\d+(?:\.\d+)?)\s*(?:"|in)$/i;
    var inMatch = str.match(inRegex);
    if (inMatch) {
      return Math.round(parseFloat(inMatch[1]) * 25.4);
    }
    // Clean numeric or with mm
    var clean = str.replace(/mm/i, '').trim();
    var val = parseFloat(clean);
    if (isNaN(val) || val <= 0) return 0;
    // If in imperial mode and entered a small number without units (< 50), interpret as feet
    if (this.unitSystem === 'imperial' && !str.toLowerCase().includes('mm') && val < 50) {
      return Math.round(val * 304.8);
    }
    return Math.round(val);
  };

  PlanEditor.prototype.initDOM = function () {
    var existingTray = (this.container && typeof this.container.querySelector === 'function') ? this.container.querySelector('#furnishBottomTray') : null;
    if (existingTray && this.container.parentElement) {
      this.container.parentElement.appendChild(existingTray);
    }
    this.container.innerHTML = '';
    this.container.style.position = 'relative';
    this.container.style.overflow = 'hidden';
    this.container.style.userSelect = 'none';

    // Canvas
    this.canvas = document.createElement('canvas');
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.cursor = 'crosshair';
    this.container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    // On-screen Length Input Overlay (for typing exact mm)
    this.numInputEl = document.createElement('div');
    this.numInputEl.className = 'orbix-num-input';
    this.numInputEl.style.position = 'absolute';
    this.numInputEl.style.display = 'none';
    this.numInputEl.style.padding = '4px 8px';
    this.numInputEl.style.background = '#1B4F72';
    this.numInputEl.style.color = '#FFFFFF';
    this.numInputEl.style.borderRadius = '4px';
    this.numInputEl.style.fontFamily = 'monospace';
    this.numInputEl.style.fontSize = '12px';
    this.numInputEl.style.pointerEvents = 'none';
    this.numInputEl.style.boxShadow = '0 2px 6px rgba(0,0,0,0.2)';
    this.container.appendChild(this.numInputEl);

    // Visual Elevation Tier Filter Buttons (All / Floor / Wall / Loft)
    this.createTierFilterBar();
  };

  // Classify a modular furniture unit into its Elevation Tier: 'floor' | 'wall' | 'loft'
  PlanEditor.prototype.getUnitTier = function (furn) {
    if (!furn) return 'floor';
    var cat = (furn.category || '').toLowerCase();
    var nm = (furn.name || '').toLowerCase();
    var id = (furn.id || '').toLowerCase();
    var cd = (furn.code || furn.catalogItemId || '').toLowerCase();
    var elev = (furn.elevation !== undefined && furn.elevation !== null && furn.elevation !== '') ?
      parseFloat(furn.elevation) :
      ((furn.pos && furn.pos.z !== undefined && furn.pos.z !== null && furn.pos.z !== 0) ? parseFloat(furn.pos.z) : 0);

    // 1. Loft Tier (Elev >= 2000mm or loft in name/category)
    if (cat.indexOf('loft') !== -1 || nm.indexOf('loft') !== -1 || id.indexOf('loft') !== -1 || cd.indexOf('loft') !== -1 || elev >= 2000) {
      return 'loft';
    }

    // 2. Wall Unit Tier (Upper cabinets, wall open box at 1500, spice rack at 1350, or Core.isWallUnit)
    var isWall = (Core && Core.isWallUnit) ? Core.isWallUnit(furn.category, furn.name, furn.code || furn.catalogItemId, furn.costCategory) : false;
    if (isWall || cat.indexOf('wall') !== -1 || cat === 'kitchen_wm' || /(^|\b|_|-)(wm|wbcm)($|\b|_|-|\d+)/i.test(nm) || (elev >= 1000 && elev < 2000)) {
      return 'wall';
    }

    // 3. Floor Unit Tier (Base cabinets, FM, Tall units, Floor open box, Wardrobes)
    return 'floor';
  };

  // Switch Active Elevation Tier: 'all' | 'floor' | 'wall' | 'loft'
  PlanEditor.prototype.setUnitTierFilter = function (tier) {
    var validTiers = ['all', 'floor', 'wall', 'loft'];
    if (validTiers.indexOf(tier) === -1) tier = 'all';
    this.unitTierFilter = tier;

    // Update buttons in UI pill bar
    if (this.tierFilterBar && typeof this.tierFilterBar.querySelectorAll === 'function') {
      var btns = this.tierFilterBar.querySelectorAll('.orbix-tier-btn');
      for (var b = 0; b < btns.length; b++) {
        var btn = btns[b];
        var bTier = (typeof btn.getAttribute === 'function') ? btn.getAttribute('data-tier') : (btn['data-tier'] || '');
        if (bTier === tier) {
          btn.style.background = '#2563eb';
          btn.style.color = '#ffffff';
          btn.style.fontWeight = '600';
          btn.style.boxShadow = '0 1px 4px rgba(37,99,235,0.45)';
        } else {
          btn.style.background = 'transparent';
          btn.style.color = '#94a3b8';
          btn.style.fontWeight = '500';
          btn.style.boxShadow = 'none';
        }
      }
    }

    // If currently selected unit does not match new tier, unselect it
    if (this.selected && this.selected.length > 0 && tier !== 'all') {
      var furnList = (this.project && this.project.plan && this.project.plan.furniture) || [];
      var filteredSel = [];
      for (var s = 0; s < this.selected.length; s++) {
        var sel = this.selected[s];
        if (sel.type === 'furniture') {
          var fObj = furnList.find(function (f) { return f.id === sel.id; });
          if (fObj && this.getUnitTier(fObj) === tier) {
            filteredSel.push(sel);
          }
        } else {
          filteredSel.push(sel);
        }
      }
      if (filteredSel.length !== this.selected.length) {
        this.selected = filteredSel;
        this.onSelectionChange(this.selected);
      }
    }

    this.render();
  };

  // Rotate currently selected unit or placement preview 90 degrees clockwise
  PlanEditor.prototype.rotateSelectedElement = function () {
    var self = this;
    var rotated = false;
    var planFurnList = (self.project && self.project.plan && Array.isArray(self.project.plan.furniture))
      ? self.project.plan.furniture
      : ((self.project && Array.isArray(self.project.furniture)) ? self.project.furniture : []);

    // Also check window.OrbixUI project plan if available
    var uiPlanFurn = (typeof window !== 'undefined' && window.OrbixUI && window.OrbixUI.project && window.OrbixUI.project.plan && Array.isArray(window.OrbixUI.project.plan.furniture))
      ? window.OrbixUI.project.plan.furniture
      : null;

    var rotatedFurn = null;
    var rotatedStair = false;
    // 1. If furniture or stair units are explicitly selected in 2D, rotate ONLY those selected units!
    for (var s = 0; s < (self.selected || []).length; s++) {
      if (self.selected[s].type === 'furniture') {
        var selId = self.selected[s].id;
        var fn = planFurnList.find(function (f) { return f.id === selId; });
        if (!fn && uiPlanFurn) {
          fn = uiPlanFurn.find(function (f) { return f.id === selId; });
        }
        if (fn) {
          fn.rotY = ((fn.rotY || 0) + Math.PI / 2) % (Math.PI * 2);
          if (uiPlanFurn && uiPlanFurn !== planFurnList) {
            var uiFn = uiPlanFurn.find(function (f) { return f.id === selId; });
            if (uiFn && uiFn !== fn) uiFn.rotY = fn.rotY;
          }
          rotated = true;
          rotatedFurn = fn;
        }
      } else if (self.selected[s].type === 'stair') {
        var stObj = ((self.project && self.project.plan && self.project.plan.stairs) || []).find(function (st) { return st.id === self.selected[s].id; });
        if (stObj) {
          stObj.rotY = ((stObj.rotY || 0) + Math.PI / 2) % (Math.PI * 2);
          rotated = true;
          rotatedStair = true;
        }
      }
    }

    // 2. If no 2D unit is selected via canvas, check if active unit in 3D Studio or bottom rail is selected:
    if (!rotated && typeof window !== 'undefined' && window.S && window.S.units && window.S.active >= 0 && window.S.units[window.S.active]) {
      var activeU = window.S.units[window.S.active];
      var matchFn = planFurnList.find(function (f) {
        return (activeU._furnId && f.id === activeU._furnId) || (activeU.label && f.name === activeU.label);
      });
      if (!matchFn && uiPlanFurn) {
        matchFn = uiPlanFurn.find(function (f) {
          return (activeU._furnId && f.id === activeU._furnId) || (activeU.label && f.name === activeU.label);
        });
      }
      if (matchFn) {
        matchFn.rotY = ((matchFn.rotY || 0) + Math.PI / 2) % (Math.PI * 2);
        self.selected = [{ type: 'furniture', id: matchFn.id }];
        rotated = true;
        rotatedFurn = matchFn;
      }
    }

    if (rotated) {
      self.pushHistory(rotatedStair ? 'Rotate Staircase' : 'Rotate Element', rotatedFurn);
      self.render();
      if (typeof window !== 'undefined' && window.OrbixUI) {
        if (rotatedFurn && typeof window.OrbixUI.syncFurnitureTransform === 'function') {
          window.OrbixUI.syncFurnitureTransform(rotatedFurn.id, rotatedFurn.pos, rotatedFurn.rotY, rotatedFurn.elevation);
        } else if (window.OrbixUI.render3DHome) {
          window.OrbixUI.render3DHome(true);
        }
        if (window.OrbixUI.renderInspector) window.OrbixUI.renderInspector(self.selected);
        if (window.OrbixUI.saveToLocalStorage) window.OrbixUI.saveToLocalStorage();
      }
      if (typeof window !== 'undefined' && typeof window.toast === 'function') {
        window.toast('↻ Unit rotated 90° (Spacebar)');
      }
      return true;
    }

    // 3. If currently placing a new unit from the catalog, rotate the placement ghost preview!
    if (self.furniturePreset && self.activeTool === 'furniture') {
      self.furnitureRotY = ((self.furnitureRotY || 0) + Math.PI / 2) % (Math.PI * 2);
      self.render();
      if (typeof window !== 'undefined' && typeof window.toast === 'function') {
        window.toast('↻ Preview rotated 90° (Spacebar)');
      }
      return true;
    }

    // 3b. If currently placing a staircase, rotate the stair ghost preview!
    if (self.activeTool === 'stair') {
      self.stairRotY = ((self.stairRotY || 0) + Math.PI / 2) % (Math.PI * 2);
      self.render();
      if (typeof window !== 'undefined' && typeof window.toast === 'function') {
        window.toast('↻ Stair preview rotated 90° (Spacebar)');
      }
      return true;
    }

    // 3c. If currently placing a light, rotate linear/sconce light preview!
    if (self.activeTool === 'light') {
      self.lightRotY = ((self.lightRotY || 0) + Math.PI / 4) % (Math.PI * 2);
      self.render();
      return true;
    }

    return false;
  };

  // Creates the floating segmented elevation filter pill bar above 2D plan canvas
  PlanEditor.prototype.createTierFilterBar = function () {
    if (!this.container || typeof document === 'undefined') return;
    var existing = (this.container && typeof this.container.querySelector === 'function') ? this.container.querySelector('.orbix-tier-filter-bar') : null;
    if (existing) existing.remove();

    var bar = document.createElement('div');
    bar.className = 'orbix-tier-filter-bar';
    bar.style.position = 'absolute';
    bar.style.top = '12px';
    bar.style.left = '50%';
    bar.style.transform = 'translateX(-50%)';
    bar.style.display = 'flex';
    bar.style.alignItems = 'center';
    bar.style.gap = '3px';
    bar.style.background = 'rgba(15, 23, 42, 0.92)';
    bar.style.backdropFilter = 'blur(8px)';
    bar.style.padding = '3px 5px';
    bar.style.borderRadius = '24px';
    bar.style.border = '1px solid rgba(255, 255, 255, 0.14)';
    bar.style.boxShadow = '0 4px 16px rgba(0, 0, 0, 0.35)';
    bar.style.zIndex = '25';
    bar.style.userSelect = 'none';

    var tiers = [
      { id: 'all', label: 'All (Alt+A)', title: 'Select & move all units (Alt+A)' },
      { id: 'floor', label: 'Floor (Alt+F)', title: 'Select & move floor/base units only (Alt+F)' },
      { id: 'wall', label: 'Wall (Alt+W)', title: 'Select & move wall/upper units only (Alt+W)' },
      { id: 'loft', label: 'Loft (Alt+L)', title: 'Select & move loft units only (Alt+L)' }
    ];

    var self = this;
    tiers.forEach(function (t) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'orbix-tier-btn';
      btn['data-tier'] = t.id;
      if (typeof btn.setAttribute === 'function') btn.setAttribute('data-tier', t.id);
      btn.title = t.title;
      btn.textContent = t.label;
      btn.style.border = 'none';
      btn.style.outline = 'none';
      btn.style.cursor = 'pointer';
      btn.style.padding = '5px 11px';
      btn.style.borderRadius = '18px';
      btn.style.fontSize = '11px';
      btn.style.fontFamily = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      btn.style.transition = 'all 0.15s ease';

      if (t.id === self.unitTierFilter) {
        btn.style.background = '#2563eb';
        btn.style.color = '#ffffff';
        btn.style.fontWeight = '600';
        btn.style.boxShadow = '0 1px 4px rgba(37,99,235,0.45)';
      } else {
        btn.style.background = 'transparent';
        btn.style.color = '#94a3b8';
        btn.style.fontWeight = '500';
      }

      if (typeof btn.addEventListener === 'function') {
        btn.addEventListener('mouseenter', function () {
          if (self.unitTierFilter !== t.id) {
            btn.style.color = '#f8fafc';
            btn.style.background = 'rgba(255, 255, 255, 0.08)';
          }
        });
        btn.addEventListener('mouseleave', function () {
          if (self.unitTierFilter !== t.id) {
            btn.style.color = '#94a3b8';
            btn.style.background = 'transparent';
          }
        });
        btn.addEventListener('click', function (e) {
          if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
          self.setUnitTierFilter(t.id);
        });
      }

      if (typeof bar.appendChild === 'function') bar.appendChild(btn);
    });

    if (typeof this.container.appendChild === 'function') {
      this.container.appendChild(bar);
    }
    this.tierFilterBar = bar;
  };

  // Render On-Screen Banner when Elevation Tier is Filtered
  PlanEditor.prototype.renderTierFilterBanner = function (ctx) {
    if (!this.unitTierFilter || this.unitTierFilter === 'all') return;
    var tierInfo = {
      floor: { title: 'FLOOR UNITS ACTIVE', sub: 'Wall & Loft units locked • Press Alt+A to unlock all' },
      wall: { title: 'WALL UNITS ACTIVE', sub: 'Floor & Loft units locked • Press Alt+A to unlock all' },
      loft: { title: 'LOFT UNITS ACTIVE', sub: 'Floor & Wall units locked • Press Alt+A to unlock all' }
    }[this.unitTierFilter] || { title: 'TIER FILTER ACTIVE', sub: 'Press Alt+A to reset' };

    ctx.save();
    var bannerW = 410;
    var bannerH = 26;
    var bx = (this.width - bannerW) / 2;
    var by = 48;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, bannerW, bannerH, 13);
    else ctx.rect(bx, by, bannerW, bannerH);
    ctx.fill();
    ctx.stroke();

    ctx.font = '600 11px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#60a5fa';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚡ ' + tierInfo.title + ' — ' + tierInfo.sub, this.width / 2, by + bannerH / 2);
    ctx.restore();
  };

  // World to Screen and Screen to World
  PlanEditor.prototype.worldToScreen = function (pt) {
    return {
      x: pt.x * this.zoom + this.pan.x,
      y: pt.y * this.zoom + this.pan.y
    };
  };

  PlanEditor.prototype.screenToWorld = function (pt) {
    return {
      x: (pt.x - this.pan.x) / this.zoom,
      y: (pt.y - this.pan.y) / this.zoom
    };
  };

  // Helper: Cast ray from origin along dir vector to find first intersecting opposite wall
  PlanEditor.prototype.findOppositeWallIntersection = function (origin, dir, ignoreWallId) {
    var walls = (this.project && this.project.plan && this.project.plan.walls) || [];
    var best = null;
    for (var i = 0; i < walls.length; i++) {
      var w = walls[i];
      if (w.id === ignoreWallId) continue;
      var p1 = w.start, p2 = w.end;
      // Skip walls touching origin
      if (Vec2.dist(origin, p1) < 50 || Vec2.dist(origin, p2) < 50) continue;
      var pr0 = Vec2.projectOnSegment(origin, p1, p2);
      if (pr0.dist < 40 && pr0.t >= 0 && pr0.t <= 1) continue;

      var dxw = p2.x - p1.x, dyw = p2.y - p1.y;
      var denom = dir.x * dyw - dir.y * dxw;
      if (Math.abs(denom) < 1e-6) continue;
      var t = ((p1.x - origin.x) * dyw - (p1.y - origin.y) * dxw) / denom;
      var u = ((p1.x - origin.x) * dir.y - (p1.y - origin.y) * dir.x) / denom;
      if (t > 80 && u >= -0.01 && u <= 1.01) {
        var clampedU = Math.max(0, Math.min(1, u));
        var hitPt = { x: p1.x + clampedU * dxw, y: p1.y + clampedU * dyw };
        if (!best || t < best.t) {
          best = { t: t, u: clampedU, pt: hitPt, wall: w };
        }
      }
    }
    return best;
  };

  // Compute visible 2D black border edges and corners for solid walls (excluding wall centerlines)
  PlanEditor.prototype.getWallBorderPrimitives = function (walls) {
    var edges = [];
    var corners = [];
    if (!walls || !walls.length) return { edges: edges, corners: corners };

    var connTol = 60;
    var intersectFaceRay = function (p1, d1, p2, d2) {
      var denom = d1.x * d2.y - d1.y * d2.x;
      if (Math.abs(denom) < 0.08) return null;
      return ((p2.x - p1.x) * d2.y - (p2.y - p1.y) * d2.x) / denom;
    };

    var collectBranchesAt = function (w, endPt) {
      var branches = [];
      for (var k = 0; k < walls.length; k++) {
        var o = walls[k];
        if (!o || o.id === w.id || o.isDivider || o.thickness === 0) continue;
        if (Core.wallLength(o) < 1) continue;
        var oDir = Core.wallDirection(o);
        var oHalfT = (o.thickness || 150) / 2.0;
        var dStart = Vec2.dist(endPt, o.start);
        var dEnd = Vec2.dist(endPt, o.end);
        if (dStart < connTol && dStart <= dEnd) {
          branches.push({ dir: oDir, halfT: oHalfT, pt: o.start });
        } else if (dEnd < connTol) {
          branches.push({ dir: { x: -oDir.x, y: -oDir.y }, halfT: oHalfT, pt: o.end });
        } else {
          var pr = Core.projectPointToSegment(endPt, o.start, o.end);
          if (pr && pr.dist < connTol && pr.t > 0.02 && pr.t < 0.98) {
            branches.push({ dir: oDir, halfT: oHalfT, pt: pr.pt });
            branches.push({ dir: { x: -oDir.x, y: -oDir.y }, halfT: oHalfT, pt: pr.pt });
          }
        }
      }
      return branches;
    };

    var computeEndTrim = function (branches, faceOrigin, uIn, sNorm, halfT, maxInward) {
      if (!branches.length) return 0;
      var hasInner = false;
      var hasOuter = false;
      var innerMax = -Infinity;
      var outerBest = Infinity;
      for (var bi = 0; bi < branches.length; bi++) {
        var b = branches[bi];
        var dot = sNorm.x * b.dir.x + sNorm.y * b.dir.y;
        if (Math.abs(dot) <= 0.05) continue;
        var nCandX = -b.dir.y;
        var nCandY = b.dir.x;
        var sign = (nCandX * uIn.x + nCandY * uIn.y >= 0) ? 1 : -1;
        var refX = (dot > 0.05 ? 1 : -1) * nCandX * sign;
        var refY = (dot > 0.05 ? 1 : -1) * nCandY * sign;
        var p2 = { x: b.pt.x + b.halfT * refX, y: b.pt.y + b.halfT * refY };
        var tHit = intersectFaceRay(faceOrigin, uIn, p2, b.dir);
        if (tHit === null) continue;
        if (dot > 0.05) {
          hasInner = true;
          if (tHit > innerMax) innerMax = tHit;
        } else {
          hasOuter = true;
          if (tHit < outerBest) outerBest = tHit;
        }
      }
      var maxExtend = Math.max(halfT * 3, 250);
      if (hasInner) return Math.max(0, Math.min(maxInward, innerMax));
      if (hasOuter) return Math.max(-maxExtend, Math.min(maxInward, outerBest));
      return 0;
    };

    var subtractCut = function (spans, cutA, cutB) {
      var next = [];
      for (var si = 0; si < spans.length; si++) {
        var s0 = spans[si][0], s1 = spans[si][1];
        if (cutB <= s0 + 1 || cutA >= s1 - 1) {
          next.push([s0, s1]);
        } else {
          if (cutA > s0 + 1) next.push([s0, cutA]);
          if (cutB < s1 - 1) next.push([cutB, s1]);
        }
      }
      return next;
    };

    for (var i = 0; i < walls.length; i++) {
      var w = walls[i];
      if (!w || w.isDivider || w.thickness === 0) continue;
      var wLen = Core.wallLength(w);
      if (wLen < 1) continue;

      var u = Core.wallDirection(w);
      var n = Core.wallNormal(w);
      var h = (w.thickness || 150) / 2.0;
      var maxIn = wLen * 0.49;
      var startBranches = collectBranchesAt(w, w.start);
      var endBranches = collectBranchesAt(w, w.end);

      // Free (unconnected) wall end caps are visible black border lines
      if (!startBranches.length) {
        edges.push({
          a: { x: w.start.x - n.x * h, y: w.start.y - n.y * h },
          b: { x: w.start.x + n.x * h, y: w.start.y + n.y * h }
        });
      }
      if (!endBranches.length) {
        edges.push({
          a: { x: w.end.x + n.x * h, y: w.end.y + n.y * h },
          b: { x: w.end.x - n.x * h, y: w.end.y - n.y * h }
        });
      }

      var sides = [1, -1];
      for (var sd = 0; sd < sides.length; sd++) {
        var s = sides[sd];
        var sNorm = { x: n.x * s, y: n.y * s };
        var faceStartBase = { x: w.start.x + sNorm.x * h, y: w.start.y + sNorm.y * h };
        var faceEndBase = { x: w.end.x + sNorm.x * h, y: w.end.y + sNorm.y * h };

        var tStart = computeEndTrim(startBranches, faceStartBase, u, sNorm, h, maxIn);
        var uBack = { x: -u.x, y: -u.y };
        var tEnd = wLen - computeEndTrim(endBranches, faceEndBase, uBack, sNorm, h, maxIn);
        if (tEnd <= tStart + 1) continue;

        var spans = [[tStart, tEnd]];
        // Split face around T-junction stems entering this wall side
        for (var k = 0; k < walls.length; k++) {
          var o = walls[k];
          if (!o || o.id === w.id || o.isDivider || o.thickness === 0) continue;
          if (Core.wallLength(o) < 1) continue;
          var oDir = Core.wallDirection(o);
          var oHalfT = (o.thickness || 150) / 2.0;
          var oNorm = { x: -oDir.y, y: oDir.x };
          var eps = [
            { pt: o.start, dOut: oDir },
            { pt: o.end, dOut: { x: -oDir.x, y: -oDir.y } }
          ];
          for (var ei = 0; ei < 2; ei++) {
            var ep = eps[ei];
            if (Vec2.dist(ep.pt, w.start) < connTol || Vec2.dist(ep.pt, w.end) < connTol) continue;
            var prMid = Core.projectPointToSegment(ep.pt, w.start, w.end);
            if (!prMid || prMid.dist >= connTol || prMid.t <= 0.01 || prMid.t >= 0.99) continue;
            if (sNorm.x * ep.dOut.x + sNorm.y * ep.dOut.y <= 0.05) continue;
            var pL = { x: ep.pt.x + oNorm.x * oHalfT, y: ep.pt.y + oNorm.y * oHalfT };
            var pR = { x: ep.pt.x - oNorm.x * oHalfT, y: ep.pt.y - oNorm.y * oHalfT };
            var tL = intersectFaceRay(faceStartBase, u, pL, ep.dOut);
            var tR = intersectFaceRay(faceStartBase, u, pR, ep.dOut);
            if (tL !== null && tR !== null) {
              spans = subtractCut(spans, Math.min(tL, tR), Math.max(tL, tR));
            }
          }
        }

        for (var spi = 0; spi < spans.length; spi++) {
          var aPt = { x: faceStartBase.x + u.x * spans[spi][0], y: faceStartBase.y + u.y * spans[spi][0] };
          var bPt = { x: faceStartBase.x + u.x * spans[spi][1], y: faceStartBase.y + u.y * spans[spi][1] };
          edges.push({ a: aPt, b: bPt });
          corners.push(aPt, bPt);
        }
      }
    }

    return { edges: edges, corners: corners };
  };

  // Snapping logic: Room Close Loop -> Joint Snap -> On-Wall Snap -> Ortho/Angle Guides -> Grid Snap
  PlanEditor.prototype.snapPoint = function (worldPt, ignoreWallId) {
    var snapDistMm = 200; // snapping radius in mm
    var snapped = Vec2.clone(worldPt);
    var walls = (this.project && this.project.plan && this.project.plan.walls) || [];

    // 00. Tape Measure Special Auto-Snapping: Snap strictly to Wall Black Border Lines/Corners & Unit Edges/Corners
    if (this.activeTool === 'dimension') {
      var minTapeDist = 260; // mm magnetic snap threshold for tape tool
      var bestCornerSnap = null;
      var bestEdgeSnap = null;
      var minCornerDist = minTapeDist;
      var minEdgeDist = minTapeDist;

      // 1. Snap to Furniture Outer Edges & Corners
      var furnList = (this.project && this.project.plan && this.project.plan.furniture) || [];
      for (var fti = 0; fti < furnList.length; fti++) {
        var fObj = furnList[fti];
        var fPoly = Core.getFurniturePolygon(fObj);
        if (fPoly && fPoly.length >= 3) {
          for (var fvi = 0; fvi < fPoly.length; fvi++) {
            var cDist = Vec2.dist(worldPt, fPoly[fvi]);
            if (cDist < minCornerDist) {
              minCornerDist = cDist;
              bestCornerSnap = { pt: Vec2.clone(fPoly[fvi]), dist: cDist, type: 'tape_unit_corner', label: 'Unit Corner' };
            }
          }
          for (var fei = 0; fei < fPoly.length; fei++) {
            var p1 = fPoly[fei], p2 = fPoly[(fei + 1) % fPoly.length];
            var prEdge = Core.projectPointToSegment(worldPt, p1, p2);
            if (prEdge && prEdge.dist < minEdgeDist && prEdge.t >= 0 && prEdge.t <= 1) {
              minEdgeDist = prEdge.dist;
              bestEdgeSnap = { pt: Vec2.clone(prEdge.pt), dist: prEdge.dist, type: 'tape_unit_edge', label: 'Unit Edge' };
            }
          }
        }
      }

      // 2. Snap to Solid Wall Black Border Lines & Corners (Never Wall Centerlines)
      var wallBorders = this.getWallBorderPrimitives(walls);
      for (var wci = 0; wci < wallBorders.corners.length; wci++) {
        var wCorner = wallBorders.corners[wci];
        var wcDist = Vec2.dist(worldPt, wCorner);
        if (wcDist < minCornerDist) {
          minCornerDist = wcDist;
          bestCornerSnap = { pt: Vec2.clone(wCorner), dist: wcDist, type: 'tape_wall_corner', label: 'Wall Corner' };
        }
      }
      for (var wei = 0; wei < wallBorders.edges.length; wei++) {
        var wEdge = wallBorders.edges[wei];
        var prWEdge = Core.projectPointToSegment(worldPt, wEdge.a, wEdge.b);
        if (prWEdge && prWEdge.dist < minEdgeDist && prWEdge.t >= 0 && prWEdge.t <= 1) {
          minEdgeDist = prWEdge.dist;
          bestEdgeSnap = { pt: Vec2.clone(prWEdge.pt), dist: prWEdge.dist, type: 'tape_wall_face', label: 'Wall Border' };
        }
      }

      if (bestCornerSnap && (!bestEdgeSnap || bestCornerSnap.dist <= bestEdgeSnap.dist || (bestCornerSnap.dist < 60 && bestCornerSnap.dist <= bestEdgeSnap.dist + 22))) {
        return { pt: bestCornerSnap.pt, type: bestCornerSnap.type, label: bestCornerSnap.label };
      }
      if (bestEdgeSnap) {
        return { pt: bestEdgeSnap.pt, type: bestEdgeSnap.type, label: bestEdgeSnap.label };
      }

      // Free-space grid/raw snap without falling through to centerline wall joint/segment snaps
      if (this.project && this.project.plan && this.project.plan.snapToGrid) {
        var dimGrid = this.project.plan.gridSize || 100;
        snapped.x = Math.round(snapped.x / dimGrid) * dimGrid;
        snapped.y = Math.round(snapped.y / dimGrid) * dimGrid;
        return { pt: snapped, type: 'grid', label: 'Grid' };
      }
      return { pt: snapped, type: 'none', label: '' };
    }

    // 0a. Room Divider Special Auto-Snapping & Wall-to-Wall Locking
    if (this.activeTool === 'divider') {
      if (this.wallChainStart) {
        var S = this.wallChainStart;
        var cdx = worldPt.x - S.x, cdy = worldPt.y - S.y;
        var curDist = Math.hypot(cdx, cdy);
        var curAngle = Math.atan2(cdy, cdx);

        // Check nearest orthogonal direction (0, 90, 180, 270)
        var orthoStep = Math.PI / 2;
        var nearestOrthoAng = Math.round(curAngle / orthoStep) * orthoStep;
        var diffOrtho = Math.abs(Math.atan2(Math.sin(curAngle - nearestOrthoAng), Math.cos(curAngle - nearestOrthoAng)));

        // Find starting wall if S is on one
        var startWall = null;
        for (var swi = 0; swi < walls.length; swi++) {
          var prSw = Vec2.projectOnSegment(S, walls[swi].start, walls[swi].end);
          if (prSw.dist < 60 && prSw.t >= -0.05 && prSw.t <= 1.05) {
            startWall = walls[swi];
            break;
          }
        }

        var candidateAngles = [nearestOrthoAng];
        if (startWall) {
          var wNorm = Core.wallNormal(startWall);
          var perpAng1 = Math.atan2(wNorm.y, wNorm.x);
          var perpAng2 = Math.atan2(-wNorm.y, -wNorm.x);
          candidateAngles.push(perpAng1, perpAng2);
        }
        if (diffOrtho > 0.18) {
          candidateAngles.push(curAngle);
        }

        var bestHit = null;
        var minAngDiff = Infinity;
        for (var ca = 0; ca < candidateAngles.length; ca++) {
          var a = candidateAngles[ca];
          var dirV = { x: Math.cos(a), y: Math.sin(a) };
          var hit = this.findOppositeWallIntersection(S, dirV, startWall ? startWall.id : null);
          if (hit) {
            var aDiff = Math.abs(Math.atan2(Math.sin(curAngle - a), Math.cos(curAngle - a)));
            var distToHit = Math.hypot(worldPt.x - hit.pt.x, worldPt.y - hit.pt.y);
            if (distToHit < 480 || (aDiff < 0.38 && curDist > 120)) {
              if (aDiff < minAngDiff) {
                minAngDiff = aDiff;
                bestHit = { hit: hit, angle: a };
              }
            }
          }
        }

        if (bestHit) {
          var h = bestHit.hit;
          var degSnap = Math.round(((bestHit.angle * 180 / Math.PI) % 360 + 360) % 360);
          return {
            pt: Vec2.clone(h.pt),
            type: 'divider_wall_snap',
            target: h.wall,
            label: '✂ Snap Wall to Wall (' + Math.round(h.t) + ' mm)',
            angleDeg: degSnap,
            distMm: Math.round(h.t),
            isOppositeWall: true
          };
        }

        // Direct magnetic snap onto any boundary wall within 280mm
        var nearestW = null;
        var nearestWDist = Infinity;
        for (var wi = 0; wi < walls.length; wi++) {
          if (startWall && walls[wi].id === startWall.id) continue;
          var prW = Vec2.projectOnSegment(worldPt, walls[wi].start, walls[wi].end);
          if (prW && prW.dist < 280 && prW.t >= -0.05 && prW.t <= 1.05) {
            if (prW.dist < nearestWDist) {
              nearestWDist = prW.dist;
              nearestW = { pt: Vec2.clone(prW.pt), wall: walls[wi] };
            }
          }
        }
        if (nearestW) {
          return {
            pt: nearestW.pt,
            type: 'divider_wall_snap',
            target: nearestW.wall,
            label: '✂ Snap to Wall',
            isOppositeWall: true
          };
        }
      } else {
        // Step 1: Picking start point of divider -> snap onto nearest wall face within 280mm
        for (var w0 = 0; w0 < walls.length; w0++) {
          var wCandidate = walls[w0];
          var pr0 = Vec2.projectOnSegment(worldPt, wCandidate.start, wCandidate.end);
          if (pr0 && pr0.dist < 280 && pr0.t >= 0 && pr0.t <= 1) {
            return {
              pt: Vec2.clone(pr0.pt),
              type: 'divider_start_snap',
              target: wCandidate,
              label: '✂ Start on Wall'
            };
          }
        }
      }
    }

    // 0. Close room loop priority: snapping back to the starting point of the current wall chain
    if (this.wallChainStart && this.wallChainFirstPoint) {
      if (Vec2.dist(worldPt, this.wallChainFirstPoint) < snapDistMm && Vec2.dist(this.wallChainStart, this.wallChainFirstPoint) > 120) {
        // Enforce exact orthogonal closure to prevent angle shifting
        var closePt = Vec2.clone(this.wallChainFirstPoint);
        var cdx = Math.abs(this.wallChainStart.x - closePt.x);
        var cdy = Math.abs(this.wallChainStart.y - closePt.y);
        if (cdx < 80) this.wallChainStart.x = closePt.x; // Lock vertical 90°
        else if (cdy < 80) this.wallChainStart.y = closePt.y; // Lock horizontal 0°/180°
        return {
          pt: closePt,
          type: 'joint',
          isChainClose: true,
          target: this.wallChainFirstPoint,
          label: 'Close Room Loop (90° Square)'
        };
      }
    }

    // 1. Vertex magnetic snap to existing wall endpoints / joints
    for (var i = 0; i < walls.length; i++) {
      var w = walls[i];
      if (w.id === ignoreWallId) continue;
      if (Vec2.dist(worldPt, w.start) < snapDistMm) {
        var ptS = Vec2.clone(w.start);
        if (this.wallChainStart) {
          // If drawing near orthogonal, square to exact 90°
          var adxS = Math.abs(this.wallChainStart.x - ptS.x);
          var adyS = Math.abs(this.wallChainStart.y - ptS.y);
          if (adxS < 75 && adyS > 100) ptS.x = this.wallChainStart.x;
          else if (adyS < 75 && adxS > 100) ptS.y = this.wallChainStart.y;
        }
        return { pt: ptS, type: 'joint', target: w.start, label: 'Wall Corner' };
      }
      if (Vec2.dist(worldPt, w.end) < snapDistMm) {
        var ptE = Vec2.clone(w.end);
        if (this.wallChainStart) {
          // If drawing near orthogonal, square to exact 90°
          var adxE = Math.abs(this.wallChainStart.x - ptE.x);
          var adyE = Math.abs(this.wallChainStart.y - ptE.y);
          if (adxE < 75 && adyE > 100) ptE.x = this.wallChainStart.x;
          else if (adyE < 75 && adxE > 100) ptE.y = this.wallChainStart.y;
        }
        return { pt: ptE, type: 'joint', target: w.end, label: 'Wall Corner' };
      }
    }

    // 1b. Magnetic snap to points along existing wall faces (T-Junctions / On-Wall Snap)
    for (var wi = 0; wi < walls.length; wi++) {
      var wObj = walls[wi];
      if (wObj.id === ignoreWallId) continue;
      var projW = Core.projectPointToSegment ? Core.projectPointToSegment(worldPt, wObj.start, wObj.end) :
        (Core.Vec2 && Core.Vec2.projectOnSegment ? Core.Vec2.projectOnSegment(worldPt, wObj.start, wObj.end) :
          (Vec2 && Vec2.projectOnSegment ? Vec2.projectOnSegment(worldPt, wObj.start, wObj.end) : null));
      if (projW && projW.t > 0.04 && projW.t < 0.96) {
        var pDist = Math.hypot(worldPt.x - projW.pt.x, worldPt.y - projW.pt.y);
        if (pDist < snapDistMm * 0.75) {
          var tPt = Vec2.clone(projW.pt);
          if (this.wallChainStart) {
            // When connecting to an existing wall, snap to perpendicular 90° T-junction
            var perpProj = Core.projectPointToSegment ? Core.projectPointToSegment(this.wallChainStart, wObj.start, wObj.end) : null;
            if (perpProj && perpProj.t > 0.02 && perpProj.t < 0.98 && Math.hypot(tPt.x - perpProj.pt.x, tPt.y - perpProj.pt.y) < 140) {
              tPt = Vec2.clone(perpProj.pt);
            }
          }
          return { pt: tPt, type: 'wall_segment', target: wObj, label: 'On Wall (90° T-Junction)' };
        }
      }
    }

    // 1c. Magnetic snap to furniture corner joint points (disabled: joint snaps not required)
    // Removed per user request: "i dont need joint snaps"

    // 2. When drawing a wall (wallChainStart active), check angle guides:
    if (this.wallChainStart) {
      var dx = worldPt.x - this.wallChainStart.x;
      var dy = worldPt.y - this.wallChainStart.y;
      var rawDist = Math.sqrt(dx * dx + dy * dy);
      var currentAngle = Math.atan2(dy, dx);
      var parsedTypedDist = this.parseDimInput(this.numericInputBuffer);
      var targetCenterlineDist = (this.numericInputBuffer && parsedTypedDist > 0)
        ? this.getInnerLengthToCenterline(parsedTypedDist, this.wallChainStart, currentAngle, (this.wallPreset && this.wallPreset.thickness) || 150)
        : rawDist;
      var targetDist = targetCenterlineDist;

      // Collect all candidate reference vertices for dual-axis tracking (Object Snap Tracking)
      var refVertices = [];
      if (this.wallChainFirstPoint && Vec2.dist(this.wallChainFirstPoint, this.wallChainStart) > 60) {
        refVertices.push(this.wallChainFirstPoint);
      }
      for (var vi = 0; vi < walls.length; vi++) {
        var vw = walls[vi];
        if (vw.id === ignoreWallId) continue;
        if (Vec2.dist(vw.start, this.wallChainStart) > 60) refVertices.push(vw.start);
        if (Vec2.dist(vw.end, this.wallChainStart) > 60) refVertices.push(vw.end);
      }

      // 2a. Perpendicular & Parallel guides relative to existing walls
      for (var j = 0; j < walls.length; j++) {
        var ew = walls[j];
        if (ew.id === ignoreWallId) continue;
        var ewAngle = Math.atan2(ew.end.y - ew.start.y, ew.end.x - ew.start.x);

        // Parallel angles: ewAngle, ewAngle + PI, ewAngle - PI
        var parAngles = [ewAngle, ewAngle + Math.PI, ewAngle - Math.PI];
        for (var p = 0; p < parAngles.length; p++) {
          var diffP = Math.atan2(Math.sin(currentAngle - parAngles[p]), Math.cos(currentAngle - parAngles[p]));
          if (Math.abs(diffP) < 0.14) { // within ~8 degrees
            var snapAngle = parAngles[p];
            var dirU = { x: Math.cos(snapAngle), y: Math.sin(snapAngle) };

            // Check if projecting along dirU aligns with any reference vertex (Dual-Axis Alignment)
            var bestAlignV = null;
            var bestAlignDist = Infinity;
            var snapTol = snapDistMm || 200;

            for (var rvi = 0; rvi < refVertices.length; rvi++) {
              var rv = refVertices[rvi];
              var projLen = (rv.x - this.wallChainStart.x) * dirU.x + (rv.y - this.wallChainStart.y) * dirU.y;
              if (projLen > 60) {
                var dLen = Math.abs(targetDist - projLen);
                if (dLen < snapTol && dLen < bestAlignDist) {
                  bestAlignDist = dLen;
                  bestAlignV = { pt: rv, len: Math.round(projLen) };
                }
              }
            }

            // Also check matching the length of ew itself
            var ewLen = Core.wallLength(ew);
            if (ewLen > 60 && Math.abs(targetDist - ewLen) < snapTol && Math.abs(targetDist - ewLen) < bestAlignDist) {
              var oppPt = (Vec2.dist(ew.start, this.wallChainStart) < Vec2.dist(ew.end, this.wallChainStart)) ? ew.end : ew.start;
              bestAlignV = { pt: oppPt, len: Math.round(ewLen) };
            }

            var distCleanP = (this.numericInputBuffer && parsedTypedDist > 0) ? parsedTypedDist :
              (bestAlignV ? bestAlignV.len : (this.project.plan.snapToGrid ? Math.round(targetDist / 50) * 50 : targetDist));

            snapped.x = Math.round(this.wallChainStart.x + dirU.x * distCleanP);
            snapped.y = Math.round(this.wallChainStart.y + dirU.y * distCleanP);

            var retParallel = {
              pt: snapped,
              type: 'parallel',
              target: ew,
              label: bestAlignV ? '✛ Dual-Axis Aligned (X & Y)' : '∥ Parallel',
              angleDeg: Math.round(((snapAngle * 180 / Math.PI) % 360 + 360) % 360),
              distMm: distCleanP
            };
            if (bestAlignV) {
              retParallel.alignedVertex = bestAlignV.pt;
              retParallel.isDualAxis = true;
            }
            return retParallel;
          }
        }

        // Perpendicular angles: ewAngle + PI/2, ewAngle - PI/2
        var perpAngles = [ewAngle + Math.PI / 2, ewAngle - Math.PI / 2];
        for (var q = 0; q < perpAngles.length; q++) {
          var diffQ = Math.atan2(Math.sin(currentAngle - perpAngles[q]), Math.cos(currentAngle - perpAngles[q]));
          if (Math.abs(diffQ) < 0.14) {
            var snapAnglePerp = perpAngles[q];
            var dirUPerp = { x: Math.cos(snapAnglePerp), y: Math.sin(snapAnglePerp) };

            var bestAlignVPerp = null;
            var bestAlignDistPerp = Infinity;
            var snapTolP = snapDistMm || 200;

            for (var rvp = 0; rvp < refVertices.length; rvp++) {
              var rvpPt = refVertices[rvp];
              var projLenP = (rvpPt.x - this.wallChainStart.x) * dirUPerp.x + (rvpPt.y - this.wallChainStart.y) * dirUPerp.y;
              if (projLenP > 60) {
                var dLenP = Math.abs(targetDist - projLenP);
                if (dLenP < snapTolP && dLenP < bestAlignDistPerp) {
                  bestAlignDistPerp = dLenP;
                  bestAlignVPerp = { pt: rvpPt, len: Math.round(projLenP) };
                }
              }
            }

            var distCleanPerp = (this.numericInputBuffer && parsedTypedDist > 0) ? parsedTypedDist :
              (bestAlignVPerp ? bestAlignVPerp.len : (this.project.plan.snapToGrid ? Math.round(targetDist / 50) * 50 : targetDist));

            snapped.x = Math.round(this.wallChainStart.x + dirUPerp.x * distCleanPerp);
            snapped.y = Math.round(this.wallChainStart.y + dirUPerp.y * distCleanPerp);

            var retPerp = {
              pt: snapped,
              type: 'perpendicular',
              target: ew,
              label: bestAlignVPerp ? '✛ Dual-Axis Aligned (X & Y)' : '⊥ 90° Perpendicular',
              angleDeg: Math.round(((snapAnglePerp * 180 / Math.PI) % 360 + 360) % 360),
              distMm: distCleanPerp
            };
            if (bestAlignVPerp) {
              retPerp.alignedVertex = bestAlignVPerp.pt;
              retPerp.isDualAxis = true;
            }
            return retPerp;
          }
        }
      }

      // 2b. Strong Orthogonal Snapping (0°, 90°, 180°, 270°) with 16° magnetic pull or Shift-lock
      var isShift = !!this.isShiftDown;
      var orthoStep = Math.PI / 2; // Strict 90 degree increments
      var nearestOrtho = Math.round(currentAngle / orthoStep) * orthoStep;
      var diffOrtho = Math.abs(currentAngle - nearestOrtho);
      if (isShift || diffOrtho < 0.28) { // within ~16 degrees or shift held
        var deg = Math.round(((nearestOrtho * 180 / Math.PI) % 360 + 360) % 360);
        var isHoriz = (deg === 0 || deg === 180 || deg === 360);
        var isVert = (deg === 90 || deg === 270);
        var snapTolOrtho = snapDistMm || 220;

        var orthoAlignV = null;
        var minDiffCoord = Infinity;

        if (isHoriz) {
          // Drawing horizontally: Y locked to wallChainStart.y. Magnetically snap X to aligned vertex!
          for (var rvh = 0; rvh < refVertices.length; rvh++) {
            var vh = refVertices[rvh];
            var diffX = Math.abs(worldPt.x - vh.x);
            var isCorrectDir = (deg === 0 && vh.x > this.wallChainStart.x) || (deg === 180 && vh.x < this.wallChainStart.x);
            if (isCorrectDir && diffX < snapTolOrtho && diffX < minDiffCoord) {
              minDiffCoord = diffX;
              orthoAlignV = vh;
            }
          }
        } else if (isVert) {
          // Drawing vertically: X locked to wallChainStart.x. Magnetically snap Y to aligned vertex!
          for (var rvv = 0; rvv < refVertices.length; rvv++) {
            var vv = refVertices[rvv];
            var diffY = Math.abs(worldPt.y - vv.y);
            var isCorrectDirV = (deg === 90 && vv.y > this.wallChainStart.y) || (deg === 270 && vv.y < this.wallChainStart.y);
            if (isCorrectDirV && diffY < snapTolOrtho && diffY < minDiffCoord) {
              minDiffCoord = diffY;
              orthoAlignV = vv;
            }
          }
        }

        var distClean;
        if (this.numericInputBuffer && parsedTypedDist > 0) {
          distClean = targetCenterlineDist;
          snapped.x = Math.round(this.wallChainStart.x + Math.cos(nearestOrtho) * distClean);
          snapped.y = Math.round(this.wallChainStart.y + Math.sin(nearestOrtho) * distClean);
        } else if (orthoAlignV) {
          if (isHoriz) {
            snapped.x = orthoAlignV.x;
            snapped.y = this.wallChainStart.y;
            distClean = Math.round(Math.abs(orthoAlignV.x - this.wallChainStart.x));
          } else {
            snapped.x = this.wallChainStart.x;
            snapped.y = orthoAlignV.y;
            distClean = Math.round(Math.abs(orthoAlignV.y - this.wallChainStart.y));
          }
        } else {
          distClean = (this.project.plan.snapToGrid ? Math.round(targetDist / 50) * 50 : targetDist);
          snapped.x = Math.round(this.wallChainStart.x + Math.cos(nearestOrtho) * distClean);
          snapped.y = Math.round(this.wallChainStart.y + Math.sin(nearestOrtho) * distClean);
        }

        var orthoLabel = isHoriz ? '↔ Horizontal' : '↕ Vertical';
        var retOrtho = {
          pt: snapped,
          type: 'ortho',
          label: orthoAlignV ? '✛ Dual-Axis Aligned (X & Y)' : orthoLabel,
          angleDeg: deg,
          distMm: distClean
        };
        if (orthoAlignV) {
          retOrtho.alignedVertex = orthoAlignV;
          retOrtho.isDualAxis = true;
          retOrtho.alignedAxis = isHoriz ? 'x' : 'y';
        }
        return retOrtho;
      }

      // 2c. 45° Diagonal increments
      var snapStep = Math.PI / 4; // 45 degrees
      var nearestAngle = Math.round(currentAngle / snapStep) * snapStep;
      if (Math.abs(currentAngle - nearestAngle) < 0.14) { // within ~8 degrees
        var degD = Math.round(((nearestAngle * 180 / Math.PI) % 360 + 360) % 360);
        var distCleanD = (this.numericInputBuffer && parsedTypedDist > 0) ? parsedTypedDist :
          (this.project.plan.snapToGrid ? Math.round(targetDist / 50) * 50 : targetDist);
        snapped.x = Math.round(this.wallChainStart.x + Math.cos(nearestAngle) * distCleanD);
        snapped.y = Math.round(this.wallChainStart.y + Math.sin(nearestAngle) * distCleanD);
        return {
          pt: snapped,
          type: 'angle',
          label: '∡ ' + degD + '° Angle',
          angleDeg: degD,
          distMm: distCleanD
        };
      }

      // If numericInputBuffer is active on free angle:
      if (this.numericInputBuffer && parsedTypedDist > 0) {
        snapped.x = this.wallChainStart.x + Math.cos(currentAngle) * targetCenterlineDist;
        snapped.y = this.wallChainStart.y + Math.sin(currentAngle) * targetCenterlineDist;
        return { pt: snapped, type: 'typed', label: this.formatDim(parsedTypedDist) + ' [Inner]' };
      }
    }

    // 3. Grid snap (100 mm grid)
    if (this.project.plan.snapToGrid) {
      var grid = this.project.plan.gridSize || 100;
      snapped.x = Math.round(snapped.x / grid) * grid;
      snapped.y = Math.round(snapped.y / grid) * grid;
    }

    return { pt: snapped, type: 'grid', label: 'Grid' };
  };

  // Find wall and projection nearest to world point
  PlanEditor.prototype.findNearestWall = function (worldPt, maxDistMm) {
    maxDistMm = maxDistMm || 300;
    var walls = this.project.plan.walls;
    var best = null;
    for (var i = 0; i < walls.length; i++) {
      var w = walls[i];
      var proj = Vec2.projectOnSegment(worldPt, w.start, w.end);
      if (proj.dist < maxDistMm) {
        if (!best || proj.dist < best.dist) {
          best = { wall: w, proj: proj, dist: proj.dist };
        }
      }
    }
    return best;
  };

  PlanEditor.prototype.pushHistory = function (actionName, targetItem, historyOpts) {
    if (this.historyIndex < this.history.length - 1) {
      this.history = this.history.slice(0, this.historyIndex + 1);
    }
    this.history.push({
      action: actionName || 'Edit',
      data: Core.serializeProject(this.project)
    });
    this.historyIndex++;
    if (this.history.length > 30) {
      this.history.shift();
      this.historyIndex--;
    }
    // Room cycle detection is ONLY needed when wall/divider topology changes!
    // Placing/moving furniture, decor, or dimensions never changes wall polygonal boundaries.
    var wallActionRegex = /wall|divider|chain|split|room|vertex|opening/i;
    var isWallTopologyAction = !actionName || wallActionRegex.test(actionName);
    if (isWallTopologyAction && typeof Core.detectRooms === 'function') {
      try { Core.detectRooms(this.project); } catch (e) { console.warn('[Orbix Plan] detectRooms error:', e); }
    }
    var changeContext = null;
    var isTransformOnly = !!(historyOpts && historyOpts.transformOnly);
    if (targetItem && targetItem.id) {
      changeContext = { targetFurn: targetItem, actionName: actionName, transformOnly: isTransformOnly };
    } else if (targetItem && Array.isArray(targetItem.removedFurnIds)) {
      changeContext = { removedFurnIds: targetItem.removedFurnIds, actionName: actionName };
    } else if (targetItem && Array.isArray(targetItem.pastedFurn)) {
      changeContext = { pastedFurn: targetItem.pastedFurn, actionName: actionName };
    } else if (actionName) {
      changeContext = { actionName: actionName, transformOnly: isTransformOnly };
    }
    this.onProjectChange(this.project, changeContext);
  };

  PlanEditor.prototype.undo = function () {
    if (this.historyIndex > 0) {
      this.historyIndex--;
      this.project = Core.deserializeProject(this.history[this.historyIndex].data);
      Core.detectRooms(this.project);
      this.selected = [];
      this.onProjectChange(this.project, { actionName: 'Undo' });
      this.render();
    }
  };

  PlanEditor.prototype.redo = function () {
    if (this.historyIndex < this.history.length - 1) {
      this.historyIndex++;
      this.project = Core.deserializeProject(this.history[this.historyIndex].data);
      Core.detectRooms(this.project);
      this.selected = [];
      this.onProjectChange(this.project, { actionName: 'Redo' });
      this.render();
    }
  };

  PlanEditor.prototype.deleteSelected = function () {
    if (!this.selected.length) return;
    var walls = this.project.plan.walls;
    var openings = this.project.plan.openings;
    var furniture = this.project.plan.furniture;

    var deletedSomething = false;
    for (var s = 0; s < this.selected.length; s++) {
      var item = this.selected[s];
      if (item.type === 'wall') {
        this.project.plan.walls = this.project.plan.walls.filter(function (w) { return w.id !== item.id; });
        // Also remove openings on this wall
        this.project.plan.openings = this.project.plan.openings.filter(function (op) { return op.wallId !== item.id; });
        deletedSomething = true;
      } else if (item.type === 'opening') {
        this.project.plan.openings = this.project.plan.openings.filter(function (op) { return op.id !== item.id; });
        deletedSomething = true;
      } else if (item.type === 'furniture') {
        this.project.plan.furniture = this.project.plan.furniture.filter(function (f) { return f.id !== item.id; });
        deletedSomething = true;
      } else if (item.type === 'stair') {
        this.project.plan.stairs = (this.project.plan.stairs || []).filter(function (st) { return st.id !== item.id; });
        deletedSomething = true;
      } else if (item.type === 'light') {
        this.project.plan.lights = (this.project.plan.lights || []).filter(function (lt) { return lt.id !== item.id; });
        deletedSomething = true;
      } else if (item.type === 'dimension') {
        this.project.plan.dimensions = (this.project.plan.dimensions || []).filter(function (d) { return d.id !== item.id; });
        deletedSomething = true;
      } else if (item.type === 'room') {
        var targetRoomId = item.id;
        var rObj = null;
        var curRooms = this.project.plan.rooms || [];
        for (var cr = 0; cr < curRooms.length; cr++) {
          if (curRooms[cr].id === targetRoomId) { rObj = curRooms[cr]; break; }
        }
        if (rObj) {
          // Identify and delete associated divider walls (e.g. Pooja room boundaries or room split divider)
          var delDividerIds = [];
          var pWalls = this.project.plan.walls || [];
          for (var pwi = 0; pwi < pWalls.length; pwi++) {
            var pwItem = pWalls[pwi];
            if (!pwItem || !pwItem.isDivider) continue;
            var isRoomWall = (rObj.wallIds && rObj.wallIds.indexOf(pwItem.id) !== -1);
            if (isRoomWall) {
              delDividerIds.push(pwItem.id);
            } else if (rObj.polygon) {
              var isNear = Core.Vec2.pointInPolygon(pwItem.start, rObj.polygon) && Core.Vec2.pointInPolygon(pwItem.end, rObj.polygon);
              if (isNear) delDividerIds.push(pwItem.id);
            }
          }
          if (delDividerIds.length > 0) {
            this.project.plan.walls = this.project.plan.walls.filter(function (w) {
              return delDividerIds.indexOf(w.id) === -1;
            });
            this.project.plan.openings = (this.project.plan.openings || []).filter(function (op) {
              return delDividerIds.indexOf(op.wallId) === -1;
            });
          }
          this.project.plan.rooms = this.project.plan.rooms.filter(function (r) { return r.id !== targetRoomId; });
          deletedSomething = true;
          if (typeof window !== 'undefined' && window.OrbixUI && window.OrbixUI.showToast) {
            window.OrbixUI.showToast((rObj.name || 'Room') + ' and divider walls deleted', 'info');
          }
        }
      }
    }

    if (deletedSomething) {
      var hasWallOrRoomOrOpening = false;
      for (var s2 = 0; s2 < this.selected.length; s2++) {
        var t2 = this.selected[s2].type;
        if (t2 === 'wall' || t2 === 'room' || t2 === 'opening') {
          hasWallOrRoomOrOpening = true;
          break;
        }
      }
      if (hasWallOrRoomOrOpening && typeof Core !== 'undefined' && typeof Core.detectRooms === 'function') {
        Core.detectRooms(this.project);
      }
      var deletedFurnIds = this.selected.filter(function (it) { return it.type === 'furniture'; }).map(function (it) { return it.id; });
      if (deletedFurnIds.length > 0) {
        if (typeof window !== 'undefined' && window.S && Array.isArray(window.S.units)) {
          window.S.units = window.S.units.filter(function (u) {
            return !u._furnId || deletedFurnIds.indexOf(u._furnId) === -1;
          });
          if (window.S.active >= window.S.units.length) {
            window.S.active = Math.max(0, window.S.units.length - 1);
          }
          if (typeof window.renderRail === 'function') window.renderRail();
          if (typeof window.renderLegend === 'function') window.renderLegend();
          if (typeof window.renderFoot === 'function') window.renderFoot();
          if (typeof window.renderAll === 'function') window.renderAll();
        }
        if (this.project && this.project.data && Array.isArray(this.project.data.units)) {
          this.project.data.units = this.project.data.units.filter(function (u) {
            return !u._furnId || deletedFurnIds.indexOf(u._furnId) === -1;
          });
        }
        if (typeof window !== 'undefined' && window.OrbixUI && typeof window.OrbixUI.saveToLocalStorage === 'function') {
          window.OrbixUI.saveToLocalStorage({ preserveTimestamp: true });
        }
      }
      this.selected = [];
      this.onSelectionChange(this.selected);
      this.pushHistory(hasWallOrRoomOrOpening ? 'Delete' : 'Delete Furniture', hasWallOrRoomOrOpening ? null : { removedFurnIds: deletedFurnIds });
      this.render();

      var isDesignActive = (typeof document !== 'undefined') && document.getElementById('view-design') && document.getElementById('view-design').classList.contains('is-on');
      if (isDesignActive && typeof window !== 'undefined' && window.OrbixUI) {
        if (deletedFurnIds.length > 0 && !hasWallOrRoomOrOpening && window.OrbixUI.archRenderer && typeof window.OrbixUI.archRenderer.removeFurnitureMesh === 'function') {
          deletedFurnIds.forEach(function (fId) {
            window.OrbixUI.archRenderer.removeFurnitureMesh(fId);
          });
        } else if (window.OrbixUI.render3DHome) {
          window.OrbixUI.render3DHome();
        }
      } else if (typeof window !== 'undefined' && window.OrbixUI) {
        if (deletedFurnIds.length > 0 && !hasWallOrRoomOrOpening) {
          deletedFurnIds.forEach(function (fId) {
            if (typeof window.OrbixUI.syncFurnitureDelta === 'function') {
              window.OrbixUI.syncFurnitureDelta(fId, true);
            }
          });
        } else {
          window.OrbixUI._structureDirty = true;
          window.OrbixUI._3dDirty = true;
        }
      }
    }
  };

  // Event bindings
  PlanEditor.prototype.bindEvents = function () {
    var self = this;

    window.addEventListener('resize', function () {
      self.resize();
      self.render();
    });

    this.canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      var rect = self.canvas.getBoundingClientRect();
      var mouseScreen = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      var mouseWorldBefore = self.screenToWorld(mouseScreen);

      var zoomFactor = e.deltaY < 0 ? 1.15 : 0.85;
      self.zoom = Math.max(0.01, Math.min(10.0, self.zoom * zoomFactor));

      var mouseScreenAfter = self.worldToScreen(mouseWorldBefore);
      self.pan.x += (mouseScreen.x - mouseScreenAfter.x);
      self.pan.y += (mouseScreen.y - mouseScreenAfter.y);
      self.requestRender();
    }, { passive: false });

    this.canvas.addEventListener('dblclick', function (e) {
      if (self.wallChainStart) {
        self.wallChainStart = null;
        self.wallChainFirstPoint = null;
        self.numericInputBuffer = '';
        if (Core.detectRooms) Core.detectRooms(self.project);
        self.pushHistory('Finish Wall Chain');
        self.render();
        return;
      }
      var rect = self.canvas.getBoundingClientRect();
      var mouseScreen = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      var worldPt = self.screenToWorld(mouseScreen);

      // Check if double-clicked a wall to split into separate walls at joint!
      var nearWall = self.findNearestWall(worldPt, 220);
      if (nearWall && nearWall.dist <= Math.max(120, (nearWall.wall.thickness || 150) / 2 + 50)) {
        var w = nearWall.wall;
        var splitPt = nearWall.proj.pt;
        var distS = Vec2.dist(w.start, splitPt);
        var distE = Vec2.dist(w.end, splitPt);
        if (distS > 100 && distE > 100) {
          if (Core.splitWall) {
            var res = Core.splitWall(self.project, w.id, splitPt);
            if (res && res.wall1 && res.wall2) {
              if (Core.detectRooms) Core.detectRooms(self.project);
              self.selected = [{ type: 'wall', id: res.wall2.id }];
              self.onSelectionChange(self.selected);
              self.pushHistory('Split Wall at Joint');
              self.render();
              if (typeof window !== 'undefined' && typeof window.toast === 'function') {
                window.toast('🧱 Wall split into separate walls at joint (' + Math.round(distS) + 'mm)');
              }
              return;
            }
          }
        }
      }

      var rooms = (self.project && self.project.plan && self.project.plan.rooms) || [];
      var hitRooms = [];
      for (var r = 0; r < rooms.length; r++) {
        if (rooms[r].polygon && rooms[r].polygon.length >= 3 && Core.Vec2.pointInPolygon(worldPt, rooms[r].polygon)) {
          hitRooms.push(rooms[r]);
        }
      }
      if (hitRooms.length > 0) {
        hitRooms.sort(function (a, b) { return (a.areaSqM || 0) - (b.areaSqM || 0); });
        var targetRoom = hitRooms[0];
        self.selected = [{ type: 'room', id: targetRoom.id }];
        self.onSelectionChange(self.selected);
        self.render();
      }
    });

    this.canvas.addEventListener('contextmenu', function (e) {
      if (self.dadoDrawStart) {
        e.preventDefault();
        self.dadoDrawStart = null;
        self.render();
        return;
      }
      if (self.wallChainStart || self.activeTool === 'divider') {
        e.preventDefault();
        var wasDiv = (self.activeTool === 'divider');
        self.wallChainStart = null;
        self.wallChainFirstPoint = null;
        self.numericInputBuffer = '';
        if (wasDiv) self.setTool('select');
        if (Core.detectRooms) Core.detectRooms(self.project);
        self.render();
      }
    });

    this.canvas.addEventListener('mousedown', function (e) {
      self.pendingMarquee = null;
      var rect = self.canvas.getBoundingClientRect();
      var mouseScreen = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      self.lastMouseScreen = mouseScreen;
      var worldPt = self.screenToWorld(mouseScreen);

      // Middle mouse button, Spacebar held, or Pan View tool -> Pan
      if (e.button === 1 || self.isSpaceDown || self.activeTool === 'pan') {
        if (self.canvas) self.canvas.style.cursor = 'grabbing';
        self.dragState = { type: 'pan', startScreen: mouseScreen, startPan: { x: self.pan.x, y: self.pan.y } };
        return;
      }

      if (e.button === 2) { // Right click cancels / finishes wall chain or divider, or drag pans!
        if (self.dadoDrawStart) {
          self.dadoDrawStart = null;
          self.render();
          return;
        }
        if (self.wallChainStart || self.activeTool === 'divider') {
          var wasDiv2 = (self.activeTool === 'divider');
          self.wallChainStart = null;
          self.wallChainFirstPoint = null;
          self.numericInputBuffer = '';
          if (wasDiv2) self.setTool('select');
          if (Core.detectRooms) Core.detectRooms(self.project);
          self.pushHistory(wasDiv2 ? 'Cancel Room Divider' : 'Finish Wall Chain');
          self.render();
          return;
        }
        self.rightDownScreen = mouseScreen;
        self.rightDownPan = { x: self.pan.x, y: self.pan.y };
        self.rightDownTime = Date.now();
        return;
      }

      if (e.button !== 0) return; // Only left-click from here

      // Move Blueprint tool or Alt-drag -> Move Floor Plan Blueprint Image
      if ((self.activeTool === 'move_underlay' || e.altKey) && self.underlay && self.underlay.img) {
        if (self.canvas) self.canvas.style.cursor = 'grabbing';
        self.dragState = {
          type: 'move_underlay',
          startScreen: mouseScreen,
          origUnderlayPos: { x: self.underlay.x || 0, y: self.underlay.y || 0 }
        };
        return;
      }

      // Check if clicked a Dado Tile segment start/end resize grip handle (valid in select or dado tool)
      if ((self.activeTool === 'select' || self.activeTool === 'dado') && typeof self.findDadoHandleAt === 'function') {
        var dadoHit = self.findDadoHandleAt(mouseScreen);
        if (dadoHit) {
          var dw = dadoHit.wall;
          if (!dw.dadoSegments || !dw.dadoSegments.length) {
            dw.dadoTile = true;
            dw.dadoSegments = [{ startOffset: 0, endOffset: Math.round(dadoHit.wLen) }];
          }
          self.selected = [{ type: 'wall', id: dw.id }];
          self.dragState = {
            type: 'drag_dado_handle',
            wall: dw,
            segIndex: dadoHit.segIndex,
            end: dadoHit.end,
            wLen: dadoHit.wLen,
            hasMoved: false
          };
          self.onSelectionChange(self.selected);
          self.render();
          return;
        }
      }

      // Check if clicked on a custom placed architectural light
      var lightsList = (self.project && self.project.plan && self.project.plan.lights) || [];
      for (var li = lightsList.length - 1; li >= 0; li--) {
        var ltObj = lightsList[li];
        if (!ltObj || !ltObj.pos) continue;
        var hitRadius = (ltObj.type === 'linear_led') ? Math.max(260, (ltObj.width || 1200) * 0.55) : 260;
        var ltHit = Vec2.dist(worldPt, ltObj.pos) < hitRadius;
        if (ltHit) {
          self.selected = [{ type: 'light', id: ltObj.id }];
          self.dragState = {
            type: 'move_light',
            light: ltObj,
            startWorld: Vec2.clone(worldPt),
            origPos: Vec2.clone(ltObj.pos),
            hasMoved: false
          };
          self.onSelectionChange(self.selected);
          self.render();
          return;
        }
      }

      // Check if clicked directly on a staircase
      var stairsList = (self.project && self.project.plan && self.project.plan.stairs) || [];
      for (var si = stairsList.length - 1; si >= 0; si--) {
        var stObj = stairsList[si];
        var stPoly = (Core.getStaircasePolygon ? Core.getStaircasePolygon(stObj) : []);
        var stWidth = stObj.width || 900;
        var stHit = (stPoly && stPoly.length >= 3 && Core.Vec2.pointInPolygon(worldPt, stPoly)) ||
          Vec2.dist(worldPt, stObj.pos) < stWidth * 0.65;
        if (stHit) {
          self.selected = [{ type: 'stair', id: stObj.id }];
          self.dragState = {
            type: 'move_stair',
            stair: stObj,
            startWorld: Vec2.clone(worldPt),
            origPos: Vec2.clone(stObj.pos),
            hasMoved: false
          };
          self.onSelectionChange(self.selected);
          self.render();
          return;
        }
      }

      var furnList = (self.project && self.project.plan && self.project.plan.furniture) || [];
      self.isShiftDown = !!e.shiftKey;

      // Hit-test placed furniture units FIRST so Shift+drag works even on units sitting flush against a wall
      var matchingHits = [];
      for (var fi = furnList.length - 1; fi >= 0; fi--) {
        var fn = furnList[fi];
        if (self.hitTestFurniture(worldPt, fn)) {
          matchingHits.push(fn);
        }
      }
      // If an elevation tier filter is active (floor/wall/loft), prioritize units in that tier
      if (matchingHits.length > 0 && self.unitTierFilter && self.unitTierFilter !== 'all') {
        var tierHits = matchingHits.filter(function (fn) { return self.getUnitTier(fn) === self.unitTierFilter; });
        if (tierHits.length > 0) matchingHits = tierHits;
      }
      var clickedWallCore = (matchingHits.length === 0 && e.shiftKey && self.activeTool === 'select' && typeof self.isPointOnWallBand === 'function') ? self.isPointOnWallBand(worldPt) : false;

      // Allow selecting placed furniture units when in select, pan, or idle furniture tool
      var isToolAllowed = (self.activeTool === 'select' || (self.activeTool === 'furniture' && !self.furniturePreset) || self.activeTool === 'pan');
      if (matchingHits.length > 0 && isToolAllowed) {
        // Priority to higher elevation units (wall units AFFL 1500/2100 over base units AFFL 0), tie-break by center proximity
        var getUnitElevation = function (f) {
          if (f.elevation !== undefined && f.elevation !== null) return parseFloat(f.elevation) || 0;
          if (f.pos && f.pos.z !== undefined && f.pos.z !== null) return parseFloat(f.pos.z) || 0;
          var cat = (f.category || '').toLowerCase();
          var name = (f.name || '').toLowerCase();
          if (cat.indexOf('loft') !== -1 || name.indexOf('loft') !== -1) return 2100;
          if (cat.indexOf('wall') !== -1 || name.indexOf('wall') !== -1 || /(^|\b|_|-)(wm|wcm)($|\b|_|-|\d+)/i.test(name)) return 1500;
          return 0;
        };
        matchingHits.sort(function (a, b) {
          var elevDiff = getUnitElevation(b) - getUnitElevation(a);
          if (Math.abs(elevDiff) > 5) return elevDiff;
          return Vec2.dist(worldPt, a.pos) - Vec2.dist(worldPt, b.pos);
        });

        var curSelId = (self.selected && self.selected.length === 1 && self.selected[0].type === 'furniture') ? self.selected[0].id : null;
        var hitFurn = matchingHits[0];

        // If multiple overlapping/stacked units are under cursor (e.g. FM60 base unit & WM30 wall unit),
        // repeated clicks at the same location seamlessly cycle through them instead of permanently locking!
        if (curSelId && matchingHits.length > 1) {
          var curIdx = matchingHits.findIndex(function (h) { return h.id === curSelId; });
          if (curIdx !== -1) {
            hitFurn = matchingHits[(curIdx + 1) % matchingHits.length];
          }
        }

        if (typeof self.setTool === 'function') self.setTool('select');
        else self.activeTool = 'select';
        self.selected = [{ type: 'furniture', id: hitFurn.id }];

        // Immediate responsive drag: always initialize dragState so click-and-drag moves smoothly!
        // We set hasMoved: false; in mousemove it only updates position when moved past 8mm threshold,
        // so a stationary click selects without displacing the unit.
        self.dragState = {
          type: 'move_furniture',
          furniture: hitFurn,
          startWorld: Vec2.clone(worldPt),
          origPos: Vec2.clone(hitFurn.pos),
          origRotY: hitFurn.rotY || 0,
          hasMoved: false,
          matchingHits: matchingHits
        };

        self.onSelectionChange(self.selected);
        self.render();
        return;
      }

      if (self.activeTool === 'select') {
        self.handleSelectMouseDown(worldPt, e.shiftKey);
      } else if (self.activeTool === 'divider') {
        if (self.wallChainStart) {
          self.handleWallMouseDown(worldPt);
        } else {
          self.dragState = {
            type: 'draw_divider_box',
            startWorld: Vec2.clone(worldPt),
            currentWorld: Vec2.clone(worldPt),
            hasMoved: false
          };
          self.render();
        }
      } else if (self.activeTool === 'wall') {
        self.handleWallMouseDown(worldPt);
      } else if (self.activeTool === 'door' || self.activeTool === 'window') {
        self.handleOpeningMouseDown(worldPt, self.activeTool);
      } else if (self.activeTool === 'stair') {
        var snapped = self.snapPoint(worldPt);
        var preset = self.stairPreset || { type: 'l_shape', turnDirection: 'right', width: 900, finish: 'marble', railing: 'glass_steel' };
        var newStair = Core.createStaircasePlacement({
          type: preset.type || 'l_shape',
          turnDirection: preset.turnDirection || 'right',
          width: preset.width || 900,
          finish: preset.finish || 'marble',
          railing: preset.railing || 'glass_steel',
          pos: { x: Math.round(snapped.pt.x / 25) * 25, y: Math.round(snapped.pt.y / 25) * 25 },
          rotY: self.stairRotY || 0
        });
        self.project.plan.stairs = self.project.plan.stairs || [];
        self.project.plan.stairs.push(newStair);
        self.pushHistory('Place Staircase', newStair);
        if (typeof self.setTool === 'function') self.setTool('select');
        else self.activeTool = 'select';
        self.selected = [{ type: 'stair', id: newStair.id }];
        self.onSelectionChange(self.selected);
        self.render();
        if (typeof window !== 'undefined' && window.OrbixUI && window.OrbixUI.render3DHome) {
          window.OrbixUI.render3DHome(true);
        }
        return;
      } else if (self.activeTool === 'light') {
        var lPreset = self.lightPreset || { type: 'spot', kelvin: 2700, intensity: 1.8 };
        var newLight = Core.createLightPlacement({
          type: lPreset.type || 'spot',
          kelvin: lPreset.kelvin || 2700,
          intensity: lPreset.intensity || 1.8,
          elevation: lPreset.elevation,
          width: lPreset.width || 1200,
          pos: { x: Math.round(worldPt.x), y: Math.round(worldPt.y) },
          rotY: self.lightRotY || 0
        });
        self.project.plan.lights = self.project.plan.lights || [];
        self.project.plan.lights.push(newLight);
        self.pushHistory('Place Architectural Light', newLight);
        if (typeof self.setTool === 'function') self.setTool('select');
        else self.activeTool = 'select';
        self.selected = [{ type: 'light', id: newLight.id }];
        self.onSelectionChange(self.selected);
        self.render();
        if (typeof window !== 'undefined' && window.OrbixUI) {
          window.OrbixUI._structureDirty = true;
          if (window.OrbixUI.render3DHome) window.OrbixUI.render3DHome(true);
        }
        return;
      }

      if (self.activeTool === 'furniture') {
        self.handleFurnitureMouseDown(worldPt);
      } else if (self.activeTool === 'split') {
        self.handleSplitMouseDown(worldPt);
      } else if (self.activeTool === 'calibrate') {
        self.handleCalibrateMouseDown(worldPt);
      } else if (self.activeTool === 'dimension') {
        self.handleDimensionMouseDown(worldPt);
      } else if (self.activeTool === 'dado') {
        var dNear = self.findNearestWall(worldPt, 400);
        if (!self.dadoDrawStart && dNear && !dNear.wall.isDivider) {
          var dwLen = Core.wallLength(dNear.wall);
          var dOff = Math.round((Math.max(0, Math.min(1, dNear.proj.t)) * dwLen) / 50) * 50;
          self.dragState = {
            type: 'draw_dado_swipe',
            wall: dNear.wall,
            wLen: dwLen,
            anchorOffset: dOff,
            startOffset: dOff,
            endOffset: dOff,
            startWorld: Vec2.clone(worldPt),
            hasMoved: false
          };
          self.render();
        } else {
          self.handleDadoMouseDown(worldPt);
        }
      }
    });

    window.addEventListener('mousemove', function (e) {
      if (!self.canvas || self.canvas.offsetParent === null) return;
      var rect = self.canvas.getBoundingClientRect();
      var mouseScreen = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      self.lastMouseScreen = mouseScreen;
      self.cursorWorld = self.screenToWorld(mouseScreen);
      self.mouseWorld = self.cursorWorld; // track for ghost previews (stair, etc.)
      self.isShiftDown = !!e.shiftKey;
      // Re-render ghost preview for placement tools
      if (self.activeTool === 'stair' || self.activeTool === 'light') { self.requestRender && self.requestRender() || self.render(); }

      if (self.dragState && self.dragState.type === 'move_underlay') {
        var dxS = mouseScreen.x - self.dragState.startScreen.x;
        var dyS = mouseScreen.y - self.dragState.startScreen.y;
        var isFree = !!(e.shiftKey || e.ctrlKey);
        var axis = 'FREE';
        if (!isFree) {
          // Strictly lock to straight horizontal (X) or vertical (Y) axis
          if (Math.abs(dxS) >= Math.abs(dyS)) {
            dyS = 0;
            axis = 'X';
          } else {
            dxS = 0;
            axis = 'Y';
          }
        }
        self.dragState.axis = axis;
        self.underlay.x = self.dragState.origUnderlayPos.x + dxS / self.zoom;
        self.underlay.y = self.dragState.origUnderlayPos.y + dyS / self.zoom;
        self.requestRender();
        return;
      }

      if (self.rightDownScreen && (e.buttons & 2)) {
        var rDx = mouseScreen.x - self.rightDownScreen.x;
        var rDy = mouseScreen.y - self.rightDownScreen.y;
        if (Math.hypot(rDx, rDy) > 4) {
          if (!self.dragState || self.dragState.type !== 'pan') {
            self.dragState = { type: 'pan', startScreen: self.rightDownScreen, startPan: self.rightDownPan };
            if (self.canvas) self.canvas.style.cursor = 'grabbing';
          }
        }
      }

      if (self.dragState && self.dragState.type === 'pan') {
        self.pan.x = self.dragState.startPan.x + (mouseScreen.x - self.dragState.startScreen.x);
        self.pan.y = self.dragState.startPan.y + (mouseScreen.y - self.dragState.startScreen.y);
        self.requestRender();
        return;
      }

      if (!self.dragState && self.pendingMarquee && (e.buttons & 1) && self.activeTool === 'select') {
        var mDx = (self.cursorWorld.x - self.pendingMarquee.startWorld.x) * (self.zoom || 0.12);
        var mDy = (self.cursorWorld.y - self.pendingMarquee.startWorld.y) * (self.zoom || 0.12);
        if (Math.hypot(mDx, mDy) > 5) {
          self.dragState = {
            type: 'marquee_select',
            startWorld: self.pendingMarquee.startWorld,
            currentWorld: Vec2.clone(self.cursorWorld),
            isShift: self.pendingMarquee.isShift,
            hasMoved: true
          };
          self.pendingMarquee = null;
        }
      }

      if (self.dragState && self.dragState.type === 'marquee_select') {
        self.dragState.currentWorld = Vec2.clone(self.cursorWorld);
        self.dragState.hasMoved = true;
        self.requestRender();
        return;
      }

      if (self.dragState && (self.dragState.type === 'draw_divider_line' || self.dragState.type === 'draw_divider_box')) {
        self.dragState.currentWorld = Vec2.clone(self.cursorWorld);
        if (!self.dragState.hasMoved && Vec2.dist(self.cursorWorld, self.dragState.startWorld) > 10) {
          self.dragState.hasMoved = true;
        }
        self.requestRender();
        return;
      }

      if (self.dragState && self.dragState.type === 'move_wall') {
        var ds = self.dragState;
        var rawDx = self.cursorWorld.x - ds.startWorld.x;
        var rawDy = self.cursorWorld.y - ds.startWorld.y;

        if (!ds.hasMoved && Math.hypot(rawDx, rawDy) > 6) {
          ds.hasMoved = true;
        }

        // Strict straight parallel & perpendicular movement — ZERO angle shift!
        // A horizontal wall stays 100% horizontal (start.y === end.y) and translates laterally in Y (dispX = 0).
        // Connected vertical walls stretch along Y keeping their X strictly fixed.
        // A vertical wall stays 100% vertical (start.x === end.x) and translates laterally in X (dispY = 0).
        // Connected horizontal walls stretch along X keeping their Y strictly fixed.
        var isHoriz = Math.abs(ds.origEnd.y - ds.origStart.y) <= Math.abs(ds.origEnd.x - ds.origStart.x);
        var hasConnected = (ds.connectedStart.length > 0 || ds.connectedEnd.length > 0);
        if (isHoriz && Math.abs(rawDy) > 10) ds.dragSideSign = (rawDy > 0) ? 1 : -1;
        else if (!isHoriz && Math.abs(rawDx) > 10) ds.dragSideSign = (rawDx > 0) ? 1 : -1;

        var dispX = 0, dispY = 0;
        if (isHoriz) {
          // Horizontal wall: lateral displacement along Y (room resize)
          if (!hasConnected && Math.abs(rawDx) > Math.abs(rawDy)) {
            // Free-standing wall sliding along X
            dispX = Math.round(rawDx / 25) * 25;
            dispY = 0;
          } else {
            dispX = 0;
            dispY = Math.round(rawDy / 25) * 25;
          }

          var targetY = Math.round(ds.origStart.y + dispY);
          ds.wall.start.x = Math.round(ds.origStart.x + dispX);
          ds.wall.start.y = targetY;
          ds.wall.end.x = Math.round(ds.origEnd.x + dispX);
          ds.wall.end.y = targetY; // Enforce identical Y to guarantee ZERO angle shift!

          // Connected walls at start:
          for (var cs = 0; cs < ds.connectedStart.length; cs++) {
            var connS = ds.connectedStart[cs];
            var isConnVert = Math.abs(connS.wall.end.x - connS.wall.start.x) <= Math.abs(connS.wall.end.y - connS.wall.start.y);
            if (isConnVert) {
              connS.wall[connS.endpoint].x = connS.orig.x; // Keep X constant so wall stays vertical!
              connS.wall[connS.endpoint].y = targetY;
            } else {
              connS.wall[connS.endpoint].x = Math.round(connS.orig.x + dispX);
              connS.wall[connS.endpoint].y = targetY;
            }
          }
          // Connected walls at end:
          for (var ce = 0; ce < ds.connectedEnd.length; ce++) {
            var connE = ds.connectedEnd[ce];
            var isConnVertE = Math.abs(connE.wall.end.x - connE.wall.start.x) <= Math.abs(connE.wall.end.y - connE.wall.start.y);
            if (isConnVertE) {
              connE.wall[connE.endpoint].x = connE.orig.x; // Keep X constant so wall stays vertical!
              connE.wall[connE.endpoint].y = targetY;
            } else {
              connE.wall[connE.endpoint].x = Math.round(connE.orig.x + dispX);
              connE.wall[connE.endpoint].y = targetY;
            }
          }

          // All intermediate T-junction walls connected along wall body
          if (ds.connectedTee) {
            for (var ct = 0; ct < ds.connectedTee.length; ct++) {
              var connT = ds.connectedTee[ct];
              var isConnVertT = Math.abs(connT.wall.end.x - connT.wall.start.x) <= Math.abs(connT.wall.end.y - connT.wall.start.y);
              if (isConnVertT) {
                connT.wall[connT.endpoint].x = connT.orig.x;
                connT.wall[connT.endpoint].y = targetY;
              } else {
                connT.wall[connT.endpoint].x = Math.round(connT.orig.x + dispX);
                connT.wall[connT.endpoint].y = targetY;
              }
            }
          }
        } else {
          // Vertical wall: lateral displacement along X (room resize)
          if (!hasConnected && Math.abs(rawDy) > Math.abs(rawDx)) {
            // Free-standing wall sliding along Y
            dispX = 0;
            dispY = Math.round(rawDy / 25) * 25;
          } else {
            dispX = Math.round(rawDx / 25) * 25;
            dispY = 0;
          }

          var targetX = Math.round(ds.origStart.x + dispX);
          ds.wall.start.x = targetX;
          ds.wall.start.y = Math.round(ds.origStart.y + dispY);
          ds.wall.end.x = targetX; // Enforce identical X to guarantee ZERO angle shift!
          ds.wall.end.y = Math.round(ds.origEnd.y + dispY);

          // Connected walls at start:
          for (var cs2 = 0; cs2 < ds.connectedStart.length; cs2++) {
            var connS2 = ds.connectedStart[cs2];
            var isConnHoriz = Math.abs(connS2.wall.end.y - connS2.wall.start.y) <= Math.abs(connS2.wall.end.x - connS2.wall.start.x);
            if (isConnHoriz) {
              connS2.wall[connS2.endpoint].x = targetX;
              connS2.wall[connS2.endpoint].y = connS2.orig.y; // Keep Y constant so wall stays horizontal!
            } else {
              connS2.wall[connS2.endpoint].x = targetX;
              connS2.wall[connS2.endpoint].y = Math.round(connS2.orig.y + dispY);
            }
          }
          // Connected walls at end:
          for (var ce2 = 0; ce2 < ds.connectedEnd.length; ce2++) {
            var connE2 = ds.connectedEnd[ce2];
            var isConnHorizE = Math.abs(connE2.wall.end.y - connE2.wall.start.y) <= Math.abs(connE2.wall.end.x - connE2.wall.start.x);
            if (isConnHorizE) {
              connE2.wall[connE2.endpoint].x = targetX;
              connE2.wall[connE2.endpoint].y = connE2.orig.y; // Keep Y constant so wall stays horizontal!
            } else {
              connE2.wall[connE2.endpoint].x = targetX;
              connE2.wall[connE2.endpoint].y = Math.round(connE2.orig.y + dispY);
            }
          }

          // All intermediate T-junction walls connected along wall body
          if (ds.connectedTee) {
            for (var ct2 = 0; ct2 < ds.connectedTee.length; ct2++) {
              var connT2 = ds.connectedTee[ct2];
              var isConnHorizT = Math.abs(connT2.wall.end.y - connT2.wall.start.y) <= Math.abs(connT2.wall.end.x - connT2.wall.start.x);
              if (isConnHorizT) {
                connT2.wall[connT2.endpoint].x = targetX;
                connT2.wall[connT2.endpoint].y = connT2.orig.y; // Keep Y constant so wall stays horizontal!
              } else {
                connT2.wall[connT2.endpoint].x = targetX;
                connT2.wall[connT2.endpoint].y = Math.round(connT2.orig.y + dispY);
              }
            }
          }
        }

        self.requestRender();
        return;
      }

      if (self.dragState && self.dragState.type === 'move_room') {
        var rds = self.dragState;
        var rRawDx = self.cursorWorld.x - rds.startWorld.x;
        var rRawDy = self.cursorWorld.y - rds.startWorld.y;

        if (!rds.hasMoved && Math.hypot(rRawDx, rRawDy) > 6) {
          rds.hasMoved = true;
        }

        // Strictly parallel & perpendicular straight movement (lock to dominant axis snapped to 25mm)
        var rDispX = 0, rDispY = 0;
        if (Math.abs(rRawDx) >= Math.abs(rRawDy)) {
          rDispX = Math.round(rRawDx / 25) * 25;
          rDispY = 0;
        } else {
          rDispX = 0;
          rDispY = Math.round(rRawDy / 25) * 25;
        }

        // 1. Move room polygon
        if (rds.room && rds.room.polygon && rds.origPolygon) {
          for (var rpi = 0; rpi < rds.origPolygon.length; rpi++) {
            rds.room.polygon[rpi].x = Math.round(rds.origPolygon[rpi].x + rDispX);
            rds.room.polygon[rpi].y = Math.round(rds.origPolygon[rpi].y + rDispY);
          }
        }

        // 2. Move all associated boundary divider walls
        if (rds.dividerWalls) {
          for (var dwi = 0; dwi < rds.dividerWalls.length; dwi++) {
            var dwItem = rds.dividerWalls[dwi];
            dwItem.wall.start.x = Math.round(dwItem.origStart.x + rDispX);
            dwItem.wall.start.y = Math.round(dwItem.origStart.y + rDispY);
            dwItem.wall.end.x = Math.round(dwItem.origEnd.x + rDispX);
            dwItem.wall.end.y = Math.round(dwItem.origEnd.y + rDispY);
          }
        }

        // 3. Move all enclosed furniture inside the room
        if (rds.enclosedFurniture) {
          for (var efi = 0; efi < rds.enclosedFurniture.length; efi++) {
            var efItem = rds.enclosedFurniture[efi];
            efItem.furn.pos.x = Math.round(efItem.origPos.x + rDispX);
            efItem.furn.pos.y = Math.round(efItem.origPos.y + rDispY);
          }
        }

        self.requestRender();
        return;
      }

      if (self.dragState && self.dragState.type === 'move_vertex') {
        var vds = self.dragState;
        var vRawDx = self.cursorWorld.x - vds.startWorld.x;
        var vRawDy = self.cursorWorld.y - vds.startWorld.y;

        if (!vds.hasMoved && Math.hypot(vRawDx, vRawDy) > 6) {
          vds.hasMoved = true;
        }

        var vSnap = self.snapPoint(self.cursorWorld);
        var vNewPt = vSnap.pt || self.cursorWorld;

        for (var vr = 0; vr < vds.connectedRefs.length; vr++) {
          var vRef = vds.connectedRefs[vr];
          vRef.wall[vRef.endpoint].x = Math.round(vNewPt.x / 25) * 25;
          vRef.wall[vRef.endpoint].y = Math.round(vNewPt.y / 25) * 25;
        }

        self.requestRender();
        return;
      }

      if (self.dragState && self.dragState.type === 'rotate_furniture') {
        var fn = self.dragState.furniture;
        var fCenter = fn.pos;
        var angle = Math.atan2(self.cursorWorld.y - fCenter.y, self.cursorWorld.x - fCenter.x) - Math.PI / 2;
        if (!self.isShiftDown) {
          var step = Math.PI / 12; // 15° snap
          angle = Math.round(angle / step) * step;
        }
        fn.rotY = angle;
        if (typeof window !== 'undefined' && window.OrbixUI && typeof window.OrbixUI.syncFurnitureTransform === 'function') {
          window.OrbixUI.syncFurnitureTransform(fn.id, fn.pos, fn.rotY, fn.elevation);
        }
        self.requestRender();
        return;
      }

      if (self.dragState && self.dragState.type === 'move_light') {
        if (!self.dragState.hasMoved) {
          if (Vec2.dist(self.cursorWorld, self.dragState.startWorld) > 6) {
            self.dragState.hasMoved = true;
          } else {
            return;
          }
        }
        var ldx = self.cursorWorld.x - self.dragState.startWorld.x;
        var ldy = self.cursorWorld.y - self.dragState.startWorld.y;
        self.dragState.light.pos.x = Math.round(self.dragState.origPos.x + ldx);
        self.dragState.light.pos.y = Math.round(self.dragState.origPos.y + ldy);
        self.requestRender();
        return;
      }

      if (self.dragState && self.dragState.type === 'move_stair') {
        if (!self.dragState.hasMoved) {
          if (Vec2.dist(self.cursorWorld, self.dragState.startWorld) > 8) {
            self.dragState.hasMoved = true;
          } else {
            return;
          }
        }
        var dx = self.cursorWorld.x - self.dragState.startWorld.x;
        var dy = self.cursorWorld.y - self.dragState.startWorld.y;
        self.dragState.stair.pos.x = Math.round((self.dragState.origPos.x + dx) / 25) * 25;
        self.dragState.stair.pos.y = Math.round((self.dragState.origPos.y + dy) / 25) * 25;
        self.requestRender();
        return;
      }

      if (self.dragState && self.dragState.type === 'move_furniture') {
        if (!self.dragState.hasMoved) {
          if (Vec2.dist(self.cursorWorld, self.dragState.startWorld) > 8) {
            self.dragState.hasMoved = true;
          } else {
            return;
          }
        }
        var dx = self.cursorWorld.x - self.dragState.startWorld.x;
        var dy = self.cursorWorld.y - self.dragState.startWorld.y;
        var isFreeMove2D = !!(e.shiftKey || e.altKey || self.forceFreePlacement || self.furnitureSnapMode === 'free');
        var newX = isFreeMove2D ? Math.round(self.dragState.origPos.x + dx) : (Math.round((self.dragState.origPos.x + dx) / 25) * 25);
        var newY = isFreeMove2D ? Math.round(self.dragState.origPos.y + dy) : (Math.round((self.dragState.origPos.y + dy) / 25) * 25);
        var currentRot = self.dragState.origRotY !== undefined ? self.dragState.origRotY : (self.dragState.furniture.rotY || 0);

        // Smart snap to adjacent units (jointing) & walls (snatching + overlap prevention)
        var snapRes = self.snapFurniture(self.dragState.furniture, { x: newX, y: newY }, currentRot);
        self.dragState.furniture.pos.x = snapRes.pos.x;
        self.dragState.furniture.pos.y = snapRes.pos.y;
        if (snapRes.rotY !== undefined) {
          self.dragState.furniture.rotY = snapRes.rotY;
        }
        self.dragState.snapInfo = snapRes;
        if (typeof window !== 'undefined' && window.OrbixUI && typeof window.OrbixUI.syncFurnitureTransform === 'function') {
          window.OrbixUI.syncFurnitureTransform(self.dragState.furniture.id, self.dragState.furniture.pos, self.dragState.furniture.rotY, self.dragState.furniture.elevation);
        }

        var rooms = self.project.plan.rooms || [];
        for (var rm = 0; rm < rooms.length; rm++) {
          if (Core.Vec2.pointInPolygon(self.dragState.furniture.pos, rooms[rm].polygon)) {
            self.dragState.furniture.roomId = rooms[rm].id;
            break;
          }
        }
        // Comprehensive overlap check against adjacent furniture, wall cores, and openings
        var isDecorDrag = !!(
          self.dragState.furniture.isDecor ||
          self.dragState.furniture.excludeFromPricing ||
          self.dragState.furniture.category === 'decor' ||
          self.dragState.furniture.category === 'appliance_decor' ||
          self.dragState.furniture.decorType
        );

        if (isDecorDrag) {
          // Detect if placed or moved over another modular unit (countertop, table, shelf, ledge)
          var underUnit = null;
          var maxTopZ = 0;
          var furnList = (self.project && self.project.plan && self.project.plan.furniture) || [];
          for (var fu = 0; fu < furnList.length; fu++) {
            var oU = furnList[fu];
            if (oU.id === self.dragState.furniture.id || oU.isDecor || oU.category === 'decor' || oU.category === 'appliance_decor') continue;
            var polyU = Core.getFurniturePolygon(oU);
            if (Core.Vec2.pointInPolygon(self.dragState.furniture.pos, polyU)) {
              var topZ = (oU.elevation !== undefined && oU.elevation !== null ? parseFloat(oU.elevation) : 0) +
                (oU.dimensions && oU.dimensions.H ? parseFloat(oU.dimensions.H) : 850);
              if (topZ >= maxTopZ) {
                maxTopZ = topZ;
                underUnit = oU;
              }
            }
          }
          if (underUnit && maxTopZ > 0) {
            self.dragState.furniture.elevation = maxTopZ;
            self.dragState.furniture.pos.z = maxTopZ;
            self.dragState.snapInfo = {
              type: 'decor_on_unit',
              badgeLabel: '✓ Placed on ' + (underUnit.name || 'Unit') + ' (▲ ' + Math.round(maxTopZ) + ' mm)'
            };
          }
          self.dragState.hasCollision = false;
          self.dragState.collidedWith = null;
        } else {
          var colCheck = Core.checkPlacementOverlap ?
            Core.checkPlacementOverlap(self.dragState.furniture, self.project.plan, self.dragState.furniture.id) :
            Core.checkFurnitureCollision(self.dragState.furniture, self.project.plan.furniture, self.dragState.furniture.id);

          if (snapRes.type === 'unit_joint' || (snapRes.type === 'wall_snap' && colCheck.type === 'wall')) {
            self.dragState.hasCollision = false;
            self.dragState.collidedWith = null;
          } else {
            var isCollidedRcc = colCheck.other && (
              colCheck.other.category === 'structural' || colCheck.other.category === 'civil' ||
              colCheck.other.category === 'wall_paneling' ||
              /rcc|column|pillar|post|structural/i.test(colCheck.other.name || '') ||
              /rcc|column|pillar|post|structural/i.test(colCheck.other.id || '')
            );
            if (isCollidedRcc) {
              self.dragState.hasCollision = false;
              self.dragState.collidedWith = null;
            } else {
              self.dragState.hasCollision = colCheck.hasOverlap !== undefined ? colCheck.hasOverlap : colCheck.collided;
              self.dragState.collidedWith = colCheck.target || colCheck.other;
            }
          }
        }
        self.requestRender();
        return;
      }

      if (self.dragState && self.dragState.type === 'drag_dado_handle') {
        var dds = self.dragState;
        var dw = dds.wall;
        var dwLen = dds.wLen || Core.wallLength(dw);
        var dProj = Core.projectPointToSegment(self.cursorWorld, dw.start, dw.end);
        var clampedT = Math.max(0, Math.min(1, dProj.t));
        var rawOff = clampedT * dwLen;
        var snapOff = self.isShiftDown ? Math.round(rawOff) : Math.round(rawOff / 50) * 50;
        snapOff = Math.max(0, Math.min(Math.round(dwLen), snapOff));
        if (!dw.dadoSegments || !dw.dadoSegments.length) {
          dw.dadoSegments = [{ startOffset: 0, endOffset: Math.round(dwLen) }];
        }
        var dSeg = dw.dadoSegments[dds.segIndex || 0] || dw.dadoSegments[0];
        if (dds.end === 'start') {
          dSeg.startOffset = Math.max(0, Math.min(dSeg.endOffset - 100, snapOff));
        } else {
          dSeg.endOffset = Math.min(Math.round(dwLen), Math.max(dSeg.startOffset + 100, snapOff));
        }
        dw.dadoTile = true;
        dds.hasMoved = true;
        self.requestRender();
        self.onSelectionChange(self.selected);
        return;
      }

      if (self.dragState && self.dragState.type === 'draw_dado_swipe') {
        var dsw = self.dragState;
        if (!dsw.hasMoved && Vec2.dist(self.cursorWorld, dsw.startWorld) > 12) {
          dsw.hasMoved = true;
          self.dadoDrawStart = null;
        }
        if (dsw.hasMoved) {
          var swProj = Core.projectPointToSegment(self.cursorWorld, dsw.wall.start, dsw.wall.end);
          var swT = Math.max(0, Math.min(1, swProj.t));
          var swCur = Math.round((swT * dsw.wLen) / 50) * 50;
          dsw.startOffset = Math.max(0, Math.min(dsw.anchorOffset, swCur));
          dsw.endOffset = Math.min(Math.round(dsw.wLen), Math.max(dsw.anchorOffset, swCur));
          self.requestRender();
        }
        return;
      }

      if (self.dragState && self.dragState.type === 'move_opening') {
        var w = self.dragState.wall;
        var op = self.dragState.opening;
        var wLen = Core.wallLength(w);
        var proj = Core.projectPointToSegment(self.cursorWorld, w.start, w.end);
        var minO = Math.round(op.width / 2);
        var maxO = Math.max(minO, Math.round(wLen - op.width / 2));
        op.offset = Math.max(minO, Math.min(maxO, Math.round(proj.t * wLen)));
        self.requestRender();
        self.onSelectionChange(self.selected);
        return;
      }

      // Check hover over corner lock badges of selected walls
      var overLockBadge = false;
      if (!self.dragState && self.selected && self.selected.length > 0) {
        for (var sIdx = 0; sIdx < self.selected.length; sIdx++) {
          if (self.selected[sIdx].type === 'wall') {
            var sw = self.getWall(self.selected[sIdx].id);
            if (sw && sw._badgeBounds) {
              if (sw._badgeBounds['A'] && Math.hypot(mouseScreen.x - sw._badgeBounds['A'].x, mouseScreen.y - sw._badgeBounds['A'].y) < 24) {
                overLockBadge = true; break;
              }
              if (sw._badgeBounds['B'] && Math.hypot(mouseScreen.x - sw._badgeBounds['B'].x, mouseScreen.y - sw._badgeBounds['B'].y) < 24) {
                overLockBadge = true; break;
              }
            }
          }
        }
      }
      var overDadoHandle = (!self.dragState && typeof self.findDadoHandleAt === 'function') ? self.findDadoHandleAt(mouseScreen) : null;
      if (overDadoHandle) {
        self.canvas.style.cursor = 'ew-resize';
      } else if (overLockBadge) {
        self.canvas.style.cursor = 'pointer';
      } else if (self.activeTool === 'wall' || self.activeTool === 'divider' || self.wallChainStart || self.activeTool === 'dimension' || self.activeTool === 'dado') {
        self.canvas.style.cursor = 'crosshair';
      } else if (self.dragState) {
        self.canvas.style.cursor = 'grabbing';
      } else if (!self.dragState && self.activeTool === 'select') {
        self.canvas.style.cursor = 'default';
      }

      // Live drawing render
      if (self.activeTool === 'wall' || self.activeTool === 'divider' || self.activeTool === 'door' || self.activeTool === 'window' || self.activeTool === 'furniture' || self.activeTool === 'calibrate' || self.activeTool === 'dado' || self.wallChainStart) {
        self.requestRender();
      }
    });

    window.addEventListener('mouseup', function (e) {
      e = e || window.event || {};
      var hadPendingOverEmpty = !!(self.pendingMarquee && !self.pendingMarquee.overRoom && !self.pendingMarquee.isShift);
      self.pendingMarquee = null;
      if (self.dragState) {
        if (self.dragState.type === 'marquee_select') {
          var dsM = self.dragState;
          self.dragState = null;
          var endM = dsM.currentWorld || self.cursorWorld;
          if (dsM.hasMoved && Vec2.dist(dsM.startWorld, endM) > 15) {
            self.selectItemsInBox(dsM.startWorld, endM, dsM.isShift);
          } else if (!dsM.isShift) {
            self.selected = [];
            self.onSelectionChange(self.selected);
          }
          self.render();
          return;
        }
        if (self.dragState.type === 'draw_divider_line' || self.dragState.type === 'draw_divider_box') {
          var dsBox = self.dragState;
          self.dragState = null;
          var p1 = dsBox.startWorld;
          var p2 = self.cursorWorld;
          var dragDist = Vec2.dist(p1, p2);

          if (dsBox.hasMoved && dragDist > 30) {
            var minX = Math.min(p1.x, p2.x);
            var maxX = Math.max(p1.x, p2.x);
            var minY = Math.min(p1.y, p2.y);
            var maxY = Math.max(p1.y, p2.y);

            var allWalls = (self.project && self.project.plan && self.project.plan.walls) || [];

            // Magnetic snap box boundaries to nearby walls within 250mm
            var wallTol = 250;
            for (var wi = 0; wi < allWalls.length; wi++) {
              var wCandidate = allWalls[wi];
              if (!wCandidate || !wCandidate.start || !wCandidate.end || wCandidate.isDivider) continue;
              var isVert = Math.abs(wCandidate.end.x - wCandidate.start.x) < 35;
              var isHoriz = Math.abs(wCandidate.end.y - wCandidate.start.y) < 35;
              if (isVert) {
                var wx = (wCandidate.start.x + wCandidate.end.x) / 2;
                var wMinY = Math.min(wCandidate.start.y, wCandidate.end.y) - 60;
                var wMaxY = Math.max(wCandidate.start.y, wCandidate.end.y) + 60;
                if (Math.abs(minX - wx) <= wallTol && minY >= wMinY && minY <= wMaxY) minX = Math.round(wx);
                if (Math.abs(maxX - wx) <= wallTol && maxY >= wMinY && maxY <= wMaxY) maxX = Math.round(wx);
              } else if (isHoriz) {
                var wy = (wCandidate.start.y + wCandidate.end.y) / 2;
                var wMinX = Math.min(wCandidate.start.x, wCandidate.end.x) - 60;
                var wMaxX = Math.max(wCandidate.start.x, wCandidate.end.x) + 60;
                if (Math.abs(minY - wy) <= wallTol && minX >= wMinX && minX <= wMaxX) minY = Math.round(wy);
                if (Math.abs(maxY - wy) <= wallTol && maxX >= wMinX && maxX <= wMaxX) maxY = Math.round(wy);
              }
            }

            minX = Math.round(minX / 25) * 25;
            maxX = Math.round(maxX / 25) * 25;
            minY = Math.round(minY / 25) * 25;
            maxY = Math.round(maxY / 25) * 25;

            var wMm = maxX - minX;
            var hMm = maxY - minY;

            if (wMm >= 200 && hMm >= 200) {
              // Helper to check if a candidate box side is along an existing non-divider wall
              var isSideAlongWall = function (ptA, ptB) {
                var segMid = { x: (ptA.x + ptB.x) / 2, y: (ptA.y + ptB.y) / 2 };
                var segLen = Math.hypot(ptB.x - ptA.x, ptB.y - ptA.y);
                if (segLen < 15) return true;
                for (var j = 0; j < allWalls.length; j++) {
                  var ow = allWalls[j];
                  if (!ow || !ow.start || !ow.end || ow.isDivider) continue;
                  var pr = Vec2.projectOnSegment(segMid, ow.start, ow.end);
                  if (pr && pr.dist <= 120 && pr.t >= -0.05 && pr.t <= 1.05) {
                    var dx1 = ptB.x - ptA.x, dy1 = ptB.y - ptA.y;
                    var dx2 = ow.end.x - ow.start.x, dy2 = ow.end.y - ow.start.y;
                    var dot = (dx1 * dx2 + dy1 * dy2) / (segLen * Math.hypot(dx2, dy2));
                    if (Math.abs(dot) > 0.85) return true;
                  }
                }
                return false;
              };

              var sides = [
                { start: { x: minX, y: minY }, end: { x: maxX, y: minY } }, // Top
                { start: { x: maxX, y: minY }, end: { x: maxX, y: maxY } }, // Right
                { start: { x: maxX, y: maxY }, end: { x: minX, y: maxY } }, // Bottom
                { start: { x: minX, y: maxY }, end: { x: minX, y: minY } }  // Left
              ];

              var newDividers = [];
              for (var si = 0; si < sides.length; si++) {
                var sCandidate = sides[si];
                if (!isSideAlongWall(sCandidate.start, sCandidate.end)) {
                  var divObj = Core.createRoomDivider({ start: sCandidate.start, end: sCandidate.end });
                  newDividers.push(divObj);
                  self.project.plan.walls.push(divObj);
                }
              }

              if (newDividers.length > 0) {
                if (Core.detectRooms) Core.detectRooms(self.project);

                // Find the newly enclosed room
                var centerPt = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
                var foundRoom = null;
                var rooms = self.project.plan.rooms || [];
                for (var ri = 0; ri < rooms.length; ri++) {
                  if (rooms[ri].polygon && Core.Vec2.pointInPolygon(centerPt, rooms[ri].polygon)) {
                    if (!foundRoom || (rooms[ri].areaSqM && foundRoom.areaSqM && rooms[ri].areaSqM < foundRoom.areaSqM)) {
                      foundRoom = rooms[ri];
                    }
                  }
                }

                if (foundRoom) {
                  foundRoom.name = 'Pooja Room';
                  self.selected = [{ type: 'room', id: foundRoom.id }];
                } else {
                  self.selected = [{ type: 'wall', id: newDividers[0].id }];
                }

                self.pushHistory('Create Pooja Room Area');
                if (typeof self.setTool === 'function') self.setTool('select');
                else self.activeTool = 'select';

                self.onSelectionChange(self.selected);
                self.render();
                if (typeof window !== 'undefined' && window.OrbixUI && window.OrbixUI.showToast) {
                  window.OrbixUI.showToast('Pooja Room area created successfully!', 'success');
                }
                if (typeof window !== 'undefined' && window.OrbixUI) {
                  if (window.OrbixUI.render3DHome) window.OrbixUI.render3DHome(true);
                  if (window.OrbixUI.syncProjectUnitsTo3DStudio) window.OrbixUI.syncProjectUnitsTo3DStudio();
                }
                return;
              }
            } else if (dragDist >= 80) {
              // Narrow drag / single line divider
              var lineDiv = Core.createRoomDivider({ start: p1, end: p2 });
              self.project.plan.walls.push(lineDiv);
              if (Core.detectRooms) Core.detectRooms(self.project);
              self.pushHistory('Draw Room Divider');
              if (typeof self.setTool === 'function') self.setTool('select');
              else self.activeTool = 'select';
              self.render();
              if (typeof window !== 'undefined' && window.OrbixUI) {
                if (window.OrbixUI.render3DHome) window.OrbixUI.render3DHome(true);
                if (window.OrbixUI.syncProjectUnitsTo3DStudio) window.OrbixUI.syncProjectUnitsTo3DStudio();
              }
              return;
            }
          }

          // Simple click without dragging: initiate point-to-point drawing!
          self.handleWallMouseDown(dsBox.startWorld);
          self.render();
          return;
        }

        if (self.dragState.type === 'drag_dado_handle') {
          if (self.dragState.hasMoved) {
            self.pushHistory('Resize Dado Tile');
            self.onSelectionChange(self.selected);
          }
          self.dragState = null;
          self.render();
          if (typeof window !== 'undefined' && window.OrbixUI && window.OrbixUI.render3DHome) {
            window.OrbixUI.render3DHome(true);
          }
          return;
        }

        if (self.dragState.type === 'draw_dado_swipe') {
          var swDs = self.dragState;
          self.dragState = null;
          if (swDs.hasMoved && (swDs.endOffset - swDs.startOffset) >= 100) {
            swDs.wall.dadoTile = true;
            swDs.wall.dadoSegments = [{
              startOffset: Math.round(swDs.startOffset),
              endOffset: Math.round(swDs.endOffset)
            }];
            self.selected = [{ type: 'wall', id: swDs.wall.id }];
            self.onSelectionChange(self.selected);
            self.pushHistory('Draw Dado Tile (' + Math.round(swDs.endOffset - swDs.startOffset) + ' mm)');
            self.render();
            if (typeof window.toast === 'function') {
              window.toast('🧱 Dado Tile drawn: ' + Math.round(swDs.endOffset - swDs.startOffset) + ' mm on wall');
            }
            if (typeof window !== 'undefined' && window.OrbixUI && window.OrbixUI.render3DHome) {
              window.OrbixUI.render3DHome(true);
            }
          } else {
            self.handleDadoMouseDown(swDs.startWorld);
          }
          return;
        }

        if (self.dragState.type === 'rotate_furniture') {
          self.pushHistory('Rotate Furniture', self.dragState.furniture);
          if (typeof self.onPlanChange === 'function') self.onPlanChange({ targetFurn: self.dragState.furniture, transformOnly: true });
        } else if (self.dragState.type === 'move_furniture') {
          if (!self.dragState.hasMoved && self.dragState.matchingHits && self.dragState.matchingHits.length > 1) {
            // User performed a stationary click on stacked units (e.g. wall unit above floor unit):
            // cycle to the next unit underneath!
            var hits = self.dragState.matchingHits;
            var curId = self.dragState.furniture.id;
            var curIdx = hits.findIndex(function (h) { return h.id === curId; });
            if (curIdx !== -1) {
              var nextUnit = hits[(curIdx + 1) % hits.length];
              self.selected = [{ type: 'furniture', id: nextUnit.id }];
              self.onSelectionChange(self.selected);
            }
          }
          if (self.dragState.hasCollision) {
            // Keep user placement stable without abrupt reverts
            self.dragState.hasCollision = false;
            if (typeof window !== 'undefined' && window.OrbixUI && window.OrbixUI.showToast) {
              window.OrbixUI.showToast('Note: Unit placed near adjacent element', 'info');
            }
          }
          if (self.dragState.furniture && self.dragState.hasMoved) {
            var isRcc = self.dragState.furniture.category === 'structural' ||
              self.dragState.furniture.category === 'civil' ||
              /rcc|column|pillar|post/i.test(self.dragState.furniture.name || '') ||
              /rcc|column|pillar|post/i.test(self.dragState.furniture.id || '');
            if (isRcc && Core.detectRooms) {
              Core.detectRooms(self.project);
            }
          }
          if (self.dragState.hasMoved) {
            self.pushHistory('Move Furniture', self.dragState.furniture);
            if (typeof self.onPlanChange === 'function') self.onPlanChange({ targetFurn: self.dragState.furniture, transformOnly: true });
          }
        } else if (self.dragState.type === 'move_opening') {
          Core.detectRooms(self.project);
          self.pushHistory('Move Opening');
        } else if (self.dragState.type === 'move_wall' || self.dragState.type === 'move_vertex') {
          if (self.dragState.hasMoved) {
            if (Core.detectRooms) Core.detectRooms(self.project);
            self.pushHistory(self.dragState.type === 'move_wall' ? 'Move Wall' : 'Move Vertex');
          }
        } else if (self.dragState.type === 'move_room') {
          if (self.dragState.hasMoved) {
            if (Core.detectRooms) Core.detectRooms(self.project);
            self.pushHistory('Move Room');
          }
        } else if (self.dragState.type === 'move_stair') {
          self.pushHistory('Move Staircase');
          if (typeof self.onPlanChange === 'function') self.onPlanChange();
        } else if (self.dragState.type === 'move_light') {
          self.pushHistory('Move Architectural Light');
          if (typeof window !== 'undefined' && window.OrbixUI) window.OrbixUI._structureDirty = true;
          if (typeof self.onPlanChange === 'function') self.onPlanChange();
        }
        var wasMovingUnderlay = (self.dragState && self.dragState.type === 'move_underlay');
        self.dragState = null;
        if (self.canvas) {
          if (self.activeTool === 'pan' || self.activeTool === 'move_underlay') {
            self.canvas.style.cursor = 'grab';
          }
        }
        self.render();
        if (typeof window !== 'undefined' && window.OrbixUI) {
          if (wasMovingUnderlay && typeof window.OrbixUI.persistUnderlay === 'function') {
            window.OrbixUI.persistUnderlay();
          }
          if (window.OrbixUI.syncProjectUnitsTo3DStudio) window.OrbixUI.syncProjectUnitsTo3DStudio();
          var isDesignActive = (typeof document !== 'undefined') && document.getElementById('view-design') && document.getElementById('view-design').classList.contains('is-on');
          if (isDesignActive && window.OrbixUI.render3DHome) {
            window.OrbixUI.render3DHome(true);
          }
        }
      }
      if (e && e.button === 2 && self.rightDownScreen) {
        var rDist = Math.hypot(e.clientX - (self.rightDownScreen.x + self.canvas.getBoundingClientRect().left), e.clientY - (self.rightDownScreen.y + self.canvas.getBoundingClientRect().top));
        var rElapsed = Date.now() - (self.rightDownTime || 0);
        self.rightDownScreen = null;
        if (rDist < 6 && rElapsed < 350) {
          if (self.furniturePreset) self.furniturePreset = null;
          self.selected = [];
          self.onSelectionChange([]);
          self.render();
        }
      }
    });

    window.addEventListener('keyup', function (e) {
      if (e.key === 'Shift') {
        self.isShiftDown = false;
        if (self.wallChainStart) self.render();
      }
      if (e.code === 'Space') {
        if (self.isSpaceDown) {
          self.isSpaceDown = false;
          if (!self.dragState && self.canvas) {
            self.canvas.style.cursor = (self.activeTool === 'pan') ? 'grab' : '';
          }
        }
      }
    });

    // Keyboard shortcuts (Undo, Redo, Delete, Escape, Number Input)
    window.addEventListener('keydown', function (e) {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

      // Spacebar during 2D wall creation shifts alignment: Middle -> Upper -> Lower
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.code === 'Space' || e.key === ' ') &&
        (self.activeTool === 'wall' || (self.wallChainStart && self.activeTool !== 'divider'))) {
        if (e.repeat || e._orbixWallAligned) {
          e.preventDefault();
          return;
        }
        e._orbixWallAligned = true;
        e.preventDefault();
        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
        self.cycleWallAlignMode();
        return;
      }

      // Spacebar or R / r: Rotate selected unit if any unit is selected or being placed!
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.code === 'Space' || e.key === ' ' || e.key === 'r' || e.key === 'R')) {
        if (e.repeat || e._orbixRotated) {
          e.preventDefault();
          return;
        }
        var didRotate = (typeof self.rotateSelectedElement === 'function') ? self.rotateSelectedElement() : false;
        if (didRotate) {
          e._orbixRotated = true;
          e.preventDefault();
          if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
          return;
        }
        // ONLY if no unit is selected/rotated does Spacebar act as Pan tool (hand icon)
        if (e.code === 'Space' && !e.repeat) {
          self.isSpaceDown = true;
          if (!self.dragState && self.canvas) {
            self.canvas.style.cursor = 'grab';
          }
        } else if ((e.key === 'r' || e.key === 'R') && !e.repeat) {
          // Hotkey R: Switch to Room Divider tool when no unit is selected
          self.setTool('divider');
          if (typeof window !== 'undefined' && typeof window.toast === 'function') {
            window.toast('✂ Room Divider (Hotkey R)');
          }
        }
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'h' || e.key === 'H')) {
        self.setTool('pan');
        return;
      }

      // Elevation Tier Shortcuts: Alt + F (Floor), Alt + W (Wall), Alt + L (Loft), Alt + A (All)
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        var k = e.key.toLowerCase();
        if (k === 'f') {
          e.preventDefault();
          self.setUnitTierFilter('floor');
          if (typeof window !== 'undefined' && typeof window.toast === 'function') {
            window.toast('Tier Filter: Floor Units (Alt+F)');
          }
          return;
        }
        if (k === 'w') {
          e.preventDefault();
          self.setUnitTierFilter('wall');
          if (typeof window !== 'undefined' && typeof window.toast === 'function') {
            window.toast('Tier Filter: Wall Units (Alt+W)');
          }
          return;
        }
        if (k === 'l') {
          e.preventDefault();
          self.setUnitTierFilter('loft');
          if (typeof window !== 'undefined' && typeof window.toast === 'function') {
            window.toast('Tier Filter: Loft Units (Alt+L)');
          }
          return;
        }
        if (k === 'a') {
          e.preventDefault();
          self.setUnitTierFilter('all');
          if (typeof window !== 'undefined' && typeof window.toast === 'function') {
            window.toast('Tier Filter: All Units (Alt+A)');
          }
          return;
        }
      }

      // Shortcut: Ctrl + F (or Cmd + F) opens / toggles Furnish Toolbar
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'f' || e.key === 'F' || e.code === 'KeyF')) {
        e.preventDefault();
        if (typeof window !== 'undefined' && typeof window.toggleFurnishMenu === 'function') {
          var viewPlan = document.getElementById('view-plan');
          if (viewPlan && !viewPlan.classList.contains('is-on')) {
            if (window.OrbixRouter && typeof window.OrbixRouter.navigateTo === 'function') {
              window.OrbixRouter.navigateTo('plan', false);
            } else if (typeof window.setView === 'function') {
              window.setView('plan');
            }
          }
          window.toggleFurnishMenu();
          if (typeof window.toast === 'function') {
            window.toast('🪑 Furnish Toolbar (Ctrl+F)');
          }
        }
        return;
      }

      if (e.key === 'Shift') {
        self.isShiftDown = true;
        if (self.wallChainStart) self.render();
      }

      if (e.key === 'Escape' || e.key === 'Esc' || e.code === 'Escape') {
        if (self.dadoDrawStart) {
          self.dadoDrawStart = null;
          self.render();
          return;
        }
        if (self.activeTool === 'dimension' || self.activeTool === 'measure') {
          e.preventDefault();
          self.dimensionStart = null;
          self.lastTapeMeasure = null;
          self.setTool('select');
          self.render();
          return;
        }
        if (self.activeTool === 'calibrate') {
          if (self.underlay) self.underlay.calibPoints = [];
          self.setTool('select');
          self.render();
          return;
        }
        if (self.wallChainStart) {
          self.wallChainStart = null;
          self.wallChainFirstPoint = null;
          self.numericInputBuffer = '';
          if (Core.detectRooms) Core.detectRooms(self.project);
          self.pushHistory('Finish Wall Chain');
          self.render();
          return;
        }
      }

      var viewDesignEl = (typeof document !== 'undefined') ? document.getElementById('view-design') : null;
      var isDesignViewOn = !!(viewDesignEl && viewDesignEl.classList && viewDesignEl.classList.contains('is-on'));
      if (!isDesignViewOn && !self.numericInputBuffer && (e.key.toLowerCase() === 't' || e.key.toLowerCase() === 'm') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        var dimBtn = document.getElementById('planDimensionBtn');
        if (dimBtn) dimBtn.click();
        else self.setTool('dimension');
        return;
      }

      if (!isDesignViewOn && e.key.toLowerCase() === 'k' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        var stBtn = document.getElementById('planStairBtn');
        if (stBtn) stBtn.click();
        return;
      }
      if (!isDesignViewOn && !self.numericInputBuffer && e.key.toLowerCase() === 'b' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        var dadoBtn = document.getElementById('planDadoBtn');
        if (dadoBtn) dadoBtn.click();
        else self.setTool('dado');
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) self.redo(); else self.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        self.redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        self.copySelected();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        self.pasteClipboard();
        return;
      }
      // 1. Numeric and Imperial typing for exact wall length (when drawing wall)
      if (self.wallChainStart) {
        var validKey = (e.key >= '0' && e.key <= '9') || e.key === '.' || e.key === '\'' || e.key === '"' || e.key === ' ' ||
          e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 't' || e.key.toLowerCase() === 'i' || e.key.toLowerCase() === 'n' || e.key.toLowerCase() === 'm';
        if (validKey) {
          e.preventDefault();
          self.numericInputBuffer = (self.numericInputBuffer || '') + e.key;
          self.render();
          return;
        }
        if (e.key === 'Backspace' && self.numericInputBuffer && self.numericInputBuffer.length > 0) {
          e.preventDefault();
          self.numericInputBuffer = self.numericInputBuffer.slice(0, -1);
          self.render();
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          if (!self.numericInputBuffer || self.numericInputBuffer.trim().length === 0) {
            // Enter finishes wall drawing cleanly!
            self.wallChainStart = null;
            self.wallChainFirstPoint = null;
            self.numericInputBuffer = '';
            if (Core.detectRooms) Core.detectRooms(self.project);
            self.pushHistory('Finish Wall Chain');
            self.render();
            return;
          }
          var targetInner = self.parseDimInput(self.numericInputBuffer);
          if (targetInner > 50) {
            var snappedEnd = self.snapPoint(self.cursorWorld);
            var dx = snappedEnd.pt.x - self.wallChainStart.x;
            var dy = snappedEnd.pt.y - self.wallChainStart.y;
            var ang = Math.atan2(dy, dx);
            var targetCenterline = self.getInnerLengthToCenterline(targetInner, self.wallChainStart, ang, self.wallPreset.thickness);
            var exactEndPt = {
              x: Math.round(self.wallChainStart.x + Math.cos(ang) * targetCenterline),
              y: Math.round(self.wallChainStart.y + Math.sin(ang) * targetCenterline)
            };
            if (Vec2.dist(self.wallChainStart, exactEndPt) > 50) {
              var alignedTyped = (self.activeTool !== 'divider' && self.getWallAlignedSegment)
                ? self.getWallAlignedSegment(self.wallChainStart, exactEndPt, self.wallPreset.thickness, self.wallAlignMode)
                : { start: self.wallChainStart, end: exactEndPt };
              var newW = Core.createWall({
                start: alignedTyped.start,
                end: alignedTyped.end,
                thickness: self.wallPreset.thickness,
                height: self.wallPreset.height
              });
              self.project.plan.walls.push(newW);
              self.pushHistory('Draw Wall (' + self.formatDim(targetInner) + ' Inner)');
              self.wallChainStart = Vec2.clone(exactEndPt);
              self.numericInputBuffer = '';
              if (Core.detectRooms) Core.detectRooms(self.project);
              self.render();
              return;
            }
          }
        }
      }

      // 1b. Numeric and Imperial typing for existing selected wall (or dragging wall)
      var activeDragWall = (self.dragState && self.dragState.type === 'move_wall' && self.dragState.wall) ? self.dragState.wall : null;
      var isSingleWallSelected = !!(activeDragWall || (self.selected && self.selected.length === 1 && self.selected[0].type === 'wall'));
      if (isSingleWallSelected && !self.wallChainStart) {
        if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          self.wallNumericEditMode = (self.wallNumericEditMode === 'inner_offset') ? 'length' : 'inner_offset';
          self.render();
          if (typeof window !== 'undefined' && typeof window.toast === 'function') {
            window.toast(self.wallNumericEditMode === 'inner_offset'
              ? '⌨ Wall Input: Distance from Inner Wall [Tab]'
              : '⌨ Wall Input: Wall Length [Tab]');
          }
          return;
        }
        var validKeyWall = (e.key >= '0' && e.key <= '9') || e.key === '.' || e.key === '\'' || e.key === '"' || e.key === ' ' ||
          e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 't' || e.key.toLowerCase() === 'i' || e.key.toLowerCase() === 'n' || e.key.toLowerCase() === 'm';
        if (validKeyWall) {
          e.preventDefault();
          self.numericInputBuffer = (self.numericInputBuffer || '') + e.key;
          self.render();
          return;
        }
        if (e.key === 'Backspace' && self.numericInputBuffer && self.numericInputBuffer.length > 0) {
          e.preventDefault();
          self.numericInputBuffer = self.numericInputBuffer.slice(0, -1);
          self.render();
          return;
        }
        if (e.key === 'Enter' && self.numericInputBuffer && self.numericInputBuffer.trim().length > 0) {
          e.preventDefault();
          var w = activeDragWall || (self.project && self.project.plan && self.project.plan.walls || []).find(function (item) { return item.id === self.selected[0].id; });
          if (w) {
            var targetVal = self.parseDimInput(self.numericInputBuffer);
            var useInnerOffset = !!(activeDragWall || self.wallNumericEditMode === 'inner_offset');
            if (useInnerOffset && isFinite(targetVal) && targetVal >= 0) {
              var sideHint = activeDragWall ? (self.dragState.dragSideSign || self.innerWallRefSide || 0) : (self.innerWallRefSide || 0);
              if (self.setWallDistanceFromInner && self.setWallDistanceFromInner(w, targetVal, sideHint)) {
                self.dragState = null;
                if (Core.detectRooms) Core.detectRooms(self.project);
                self.pushHistory('Move Wall (Inner Dist ' + self.formatDim(targetVal) + ')');
                self.numericInputBuffer = '';
                self.render();
                if (typeof window !== 'undefined' && window.OrbixUI) {
                  if (window.OrbixUI.render3DHome) window.OrbixUI.render3DHome(true);
                  if (window.OrbixUI.updateInspector) window.OrbixUI.updateInspector();
                }
                return;
              }
            }
            if (targetVal > 50) {
              var anchor = (w.startLocked === false && w.endLocked !== false) ? 'end' : 'start';
              if (Core.setWallInnerLength) {
                Core.setWallInnerLength(w, targetVal, self.project.plan, anchor);
              }
              if (Core.detectRooms) Core.detectRooms(self.project);
              self.pushHistory('Stretch Wall (' + self.formatDim(targetVal) + ')');
              self.numericInputBuffer = '';
              self.render();
              if (typeof window !== 'undefined' && window.OrbixUI) {
                if (window.OrbixUI.render3DHome) window.OrbixUI.render3DHome(true);
                if (window.OrbixUI.updateInspector) window.OrbixUI.updateInspector();
              }
              return;
            }
          }
          self.numericInputBuffer = '';
          self.render();
          return;
        }
      }

      // Keyboard Arrow Keys: Nudge selected cabinet by 1 mm (or 10 mm with Shift)
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        var selFurn = self.selected && self.selected.find(function (it) { return it.type === 'furniture'; });
        if (selFurn && self.project && self.project.plan && self.project.plan.furniture) {
          var fObj = self.project.plan.furniture.find(function (f) { return f.id === selFurn.id; });
          if (fObj) {
            e.preventDefault();
            var step = e.shiftKey ? 10 : 1;
            var dx = 0, dy = 0;
            if (e.key === 'ArrowLeft') dx = -step;
            else if (e.key === 'ArrowRight') dx = step;
            else if (e.key === 'ArrowUp') dy = -step;
            else if (e.key === 'ArrowDown') dy = step;

            fObj.pos.x = Math.round((fObj.pos.x || 0) + dx);
            fObj.pos.y = Math.round((fObj.pos.y || 0) + dy);
            self.pushHistory('Nudge ' + (fObj.name || 'Cabinet'), fObj);
            self.render();
            if (typeof window !== 'undefined' && window.OrbixUI) {
              if (typeof window.OrbixUI.syncFurnitureTransform === 'function') {
                window.OrbixUI.syncFurnitureTransform(fObj.id, fObj.pos, fObj.rotY, fObj.elevation);
              }
              if (window.OrbixUI.saveToLocalStorage) window.OrbixUI.saveToLocalStorage();
            }
            return;
          }
        }
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        self.deleteSelected();
        return;
      }
      if (e.key === 'Escape' || e.key === 'Esc' || e.code === 'Escape') {
        if (self.numericInputBuffer) {
          self.numericInputBuffer = '';
          self.render();
          return;
        }
        self.wallChainStart = null;
        self.dimensionStart = null;
        self.lastTapeMeasure = null;
        self.selected = [];
        self.setTool('select');
        self.render();
        return;
      }
    });
  };

  PlanEditor.prototype.setTool = function (tool) {
    this.activeTool = tool;
    if (tool !== 'wall' && tool !== 'divider') {
      this.wallChainStart = null;
      this.wallChainFirstPoint = null;
      this.numericInputBuffer = '';
    }
    if (tool !== 'dado') {
      this.dadoDrawStart = null;
    }
    if (tool !== 'dimension' && tool !== 'measure') {
      this.dimensionStart = null;
      this.lastTapeMeasure = null;
    }
    if (this.canvas) {
      if (tool === 'wall' || tool === 'divider' || tool === 'dimension' || tool === 'dado') {
        this.canvas.style.cursor = 'crosshair';
      } else if (tool === 'pan' || tool === 'move_underlay') {
        this.canvas.style.cursor = 'grab';
      } else {
        this.canvas.style.cursor = 'default';
      }
    }
    if (typeof document !== 'undefined') {
      var toolBtns = document.querySelectorAll('.plan-tool-btn');
      if (toolBtns && toolBtns.length) {
        toolBtns.forEach(function (b) {
          if (b.dataset.tool === tool) b.classList.add('is-active');
          else b.classList.remove('is-active');
        });
      }
    }
  };

  PlanEditor.prototype.handleSelectMouseDown = function (worldPt, isShift) {
    // 1. Check if clicked an opening
    var openings = this.project.plan.openings || [];
    for (var o = 0; o < openings.length; o++) {
      var op = openings[o];
      var ow = this.getWall(op.wallId);
      if (ow) {
        var wDir = Core.wallDirection(ow);
        var opCenter = {
          x: ow.start.x + wDir.x * op.offset,
          y: ow.start.y + wDir.y * op.offset
        };
        if (Vec2.dist(worldPt, opCenter) < op.width / 2 + 100) {
          this.selected = [{ type: 'opening', id: op.id }];
          this.dragState = {
            type: 'move_opening',
            opening: op,
            wall: ow
          };
          this.onSelectionChange(this.selected);
          this.render();
          return;
        }
      }
    }

    // 2. Check if clicked a furniture unit (only when cursor is not inside a solid wall stripe being Shift-selected)
    var onWallBand = (isShift && typeof this.isPointOnWallBand === 'function') ? this.isPointOnWallBand(worldPt) : false;
    var furnList = this.project.plan.furniture || [];
    var matchingHits = [];
    if (!onWallBand) {
      for (var f = furnList.length - 1; f >= 0; f--) {
        var fn = furnList[f];
        if (this.unitTierFilter && this.unitTierFilter !== 'all') {
          if (this.getUnitTier(fn) !== this.unitTierFilter) continue;
        }
        if (this.hitTestFurniture(worldPt, fn)) {
          matchingHits.push(fn);
        }
      }
    }
    if (matchingHits.length > 0) {
      var curSelId = (this.selected && this.selected.length === 1 && this.selected[0].type === 'furniture') ? this.selected[0].id : null;
      var hitFurn = matchingHits[0];
      if (curSelId && matchingHits.length > 1) {
        var curIdx = matchingHits.findIndex(function (h) { return h.id === curSelId; });
        if (curIdx !== -1) {
          hitFurn = matchingHits[(curIdx + 1) % matchingHits.length];
        }
      }
      this.selected = [{ type: 'furniture', id: hitFurn.id }];
      this.dragState = {
        type: 'move_furniture',
        furniture: hitFurn,
        startWorld: Vec2.clone(worldPt),
        origPos: Vec2.clone(hitFurn.pos),
        origRotY: hitFurn.rotY || 0
      };
      this.onSelectionChange(this.selected);
      this.render();
      return;
    }

    // 3. Check if clicked a dimension line
    var dims = (this.project && this.project.plan && this.project.plan.dimensions) || [];
    for (var di = dims.length - 1; di >= 0; di--) {
      var dm = dims[di];
      var dProj = Core.projectPointToSegment(worldPt, dm.p1, dm.p2);
      if (dProj && dProj.t >= 0 && dProj.t <= 1) {
        var dDist = Math.hypot(worldPt.x - dProj.pt.x, worldPt.y - dProj.pt.y);
        if (dDist < 150) {
          this.selected = [{ type: 'dimension', id: dm.id }];
          this.onSelectionChange(this.selected);
          this.render();
          return;
        }
      }
    }

    // 4. Check if clicked a wall -> ONLY when Shift key is held (Shift + Click)!
    if (isShift) {
      var near = this.findNearestWall(worldPt, 250);
      if (near) {
        var w = near.wall;
        this.selected = [{ type: 'wall', id: w.id }];
        this.onSelectionChange(this.selected);

        // Check if clicking near start or end vertex to extend wall
        var distStart = Vec2.dist(worldPt, w.start);
        var distEnd = Vec2.dist(worldPt, w.end);
        var isNearVertex = (distStart < 180 || distEnd < 180);

        var allWalls = this.project.plan.walls || [];

        if (isNearVertex) {
          var vTarget = (distStart <= distEnd) ? w.start : w.end;
          var connectedRefs = [];
          for (var cvi = 0; cvi < allWalls.length; cvi++) {
            var cwWall = allWalls[cvi];
            if (!cwWall) continue;
            if (cwWall.start && Vec2.dist(cwWall.start, vTarget) < 60) {
              connectedRefs.push({ wall: cwWall, endpoint: 'start', orig: Vec2.clone(cwWall.start) });
            }
            if (cwWall.end && Vec2.dist(cwWall.end, vTarget) < 60) {
              connectedRefs.push({ wall: cwWall, endpoint: 'end', orig: Vec2.clone(cwWall.end) });
            }
          }
          this.dragState = {
            type: 'move_vertex',
            point: vTarget,
            connectedRefs: connectedRefs,
            startWorld: Vec2.clone(worldPt),
            hasMoved: false
          };
          this.render();
          return;
        }

        if (true) {
          this.innerWallRefSide = 0;
          var connW = this.collectConnectedWallEndpoints(w);

          this.dragState = {
            type: 'move_wall',
            wall: w,
            startWorld: Vec2.clone(worldPt),
            origStart: Vec2.clone(w.start),
            origEnd: Vec2.clone(w.end),
            origDir: Core.wallDirection(w),
            origNorm: Core.wallNormal(w),
            connectedStart: connW.connectedStart,
            connectedEnd: connW.connectedEnd,
            connectedTee: connW.connectedTee,
            hasMoved: false
          };
        }

        this.render();
        return;
      }
    }

    // Single-click inside a room polygon does NOT select room or open room edit tool (requires double-click)
    var rooms = (this.project && this.project.plan && this.project.plan.rooms) || [];
    var hitRooms = [];
    for (var r = 0; r < rooms.length; r++) {
      if (rooms[r].polygon && rooms[r].polygon.length >= 3 && Core.Vec2.pointInPolygon(worldPt, rooms[r].polygon)) {
        hitRooms.push(rooms[r]);
      }
    }
    if (hitRooms.length > 0) {
      hitRooms.sort(function (a, b) { return (a.areaSqM || 0) - (b.areaSqM || 0); });
      var targetRoom = hitRooms[0];
      var curSelRoomId = (this.selected && this.selected.length === 1 && this.selected[0].type === 'room') ? this.selected[0].id : null;
      var isAlreadySelected = (curSelRoomId === targetRoom.id);

      // Room selection via double-click opens inspector, but rooms stay locked from dragging;
      // Allow drag-marquee selection inside room area to bulk-select items
      this.dragState = null;
      this.pendingMarquee = { startWorld: Vec2.clone(worldPt), isShift: !!isShift, overRoom: true };

      this.render();
      return;
    }

    // Clicked empty space -> clear selection and prepare drag-select marquee
    this.pendingMarquee = { startWorld: Vec2.clone(worldPt), isShift: !!isShift, overRoom: false };
    if (!isShift) {
      this.selected = [];
      this.onSelectionChange(this.selected);
      this.render();
    }
  };

  PlanEditor.prototype.handleWallMouseDown = function (worldPt) {
    var isDivider = (this.activeTool === 'divider');
    var snapped = this.snapPoint(worldPt);
    if (!this.wallChainStart) {
      this.wallChainStart = Vec2.clone(snapped.pt);
      this.wallChainFirstPoint = Vec2.clone(snapped.pt);
      this.numericInputBuffer = '';
    } else {
      var endPt = Vec2.clone(snapped.pt);
      var segDist = Vec2.dist(this.wallChainStart, endPt);
      if (segDist < 40) {
        // Clicking same point finishes the chain!
        this.wallChainStart = null;
        this.wallChainFirstPoint = null;
        this.numericInputBuffer = '';
        if (Core.detectRooms) Core.detectRooms(this.project);
        this.pushHistory(isDivider ? 'Finish Room Divider' : 'Finish Wall Chain');
        this.render();
        return;
      }
      if (segDist > 60) {
        var finalEndPt = endPt;
        var isEndOnWall = false;
        if (isDivider) {
          var allWalls = (this.project && this.project.plan && this.project.plan.walls) || [];
          for (var wi = 0; wi < allWalls.length; wi++) {
            var pr = Vec2.projectOnSegment(endPt, allWalls[wi].start, allWalls[wi].end);
            if (pr && pr.dist <= 280 && pr.t >= -0.05 && pr.t <= 1.05) {
              finalEndPt = Vec2.clone(pr.pt);
              isEndOnWall = true;
              break;
            }
          }
        }

        var wallSegPos = (!isDivider && this.getWallAlignedSegment)
          ? this.getWallAlignedSegment(this.wallChainStart, endPt, this.wallPreset.thickness, this.wallAlignMode)
          : { start: this.wallChainStart, end: endPt };

        var newW = isDivider
          ? Core.createRoomDivider({
            start: this.wallChainStart,
            end: finalEndPt
          })
          : Core.createWall({
            start: wallSegPos.start,
            end: wallSegPos.end,
            thickness: this.wallPreset.thickness,
            height: this.wallPreset.height
          });
        this.project.plan.walls.push(newW);
        this.pushHistory(isDivider ? 'Draw Room Divider' : 'Draw Wall');

        // Check if loop closed (connected back to start of chain)
        var isLoopClosed = (this.wallChainFirstPoint && Vec2.dist(endPt, this.wallChainFirstPoint) < 60) ||
          (snapped && snapped.isChainClose);

        if (isLoopClosed) {
          // Loop closed! Terminate chain and run room detection
          this.wallChainStart = null;
          this.wallChainFirstPoint = null;
          this.numericInputBuffer = '';
          if (Core.detectRooms) Core.detectRooms(this.project);
          if (isDivider) {
            this.setTool('select');
            if (typeof window !== 'undefined' && window.OrbixUI) {
              if (window.OrbixUI.render3DHome) window.OrbixUI.render3DHome(true);
              if (window.OrbixUI.syncProjectUnitsTo3DStudio) window.OrbixUI.syncProjectUnitsTo3DStudio();
              if (window.OrbixUI.showToast) window.OrbixUI.showToast('Room divided successfully!', 'success');
            }
          }
        } else if (isDivider && isEndOnWall) {
          // Divider connected to an existing wall: finish divider and detect rooms
          this.wallChainStart = null;
          this.wallChainFirstPoint = null;
          this.numericInputBuffer = '';
          if (Core.detectRooms) Core.detectRooms(this.project);
          this.setTool('select');
          if (typeof window !== 'undefined' && window.OrbixUI) {
            if (window.OrbixUI.render3DHome) window.OrbixUI.render3DHome(true);
            if (window.OrbixUI.syncProjectUnitsTo3DStudio) window.OrbixUI.syncProjectUnitsTo3DStudio();
            if (window.OrbixUI.showToast) window.OrbixUI.showToast('Room divided successfully!', 'success');
          }
        } else {
          // Continue chain to next point (enables free multi-segment divider enclosures & boxes without joining walls!)
          this.wallChainStart = Vec2.clone(endPt);
          this.numericInputBuffer = '';
        }
      }
    }
    this.render();
  };

  PlanEditor.prototype.handleOpeningMouseDown = function (worldPt, type) {
    var near = this.findNearestWall(worldPt, 400);
    if (near) {
      var w = near.wall;
      var wLen = Core.wallLength(w);
      var opWidth = type === 'door' ? this.doorPreset.width : this.windowPreset.width;
      var offset = Math.max(opWidth / 2 + 50, Math.min(wLen - opWidth / 2 - 50, near.proj.t * wLen));

      var op = Core.createOpening({
        type: type,
        wallId: w.id,
        offset: offset,
        width: opWidth,
        height: type === 'door' ? this.doorPreset.height : this.windowPreset.height,
        sillHeight: type === 'door' ? 0 : this.windowPreset.sillHeight,
        swing: this.doorPreset.swing
      });
      this.project.plan.openings.push(op);
      this.pushHistory('Place ' + type);
      this.selected = [{ type: 'opening', id: op.id }];
      this.onSelectionChange(this.selected);
      this.render();
    }
  };

  // Computes the 8 connection points (4 corners + 4 edge midpoints) of a modular furniture unit
  // Hit-testing for modular furniture with expanded tolerance for thin/narrow units (blank shutters, only shutters, ledges)
  PlanEditor.prototype.hitTestFurniture = function (worldPt, fn) {
    if (!fn) return false;
    var fPoly = Core.getFurniturePolygon(fn);
    if (Core.Vec2 && Core.Vec2.pointInPolygon && Core.Vec2.pointInPolygon(worldPt, fPoly)) {
      return true;
    }

    var dims = fn.dimensions || {};
    var wMm = dims.W || 600;
    var dMm = dims.D || 550;
    var isThinOrNarrow = (wMm <= 120 || dMm <= 80 || fn.id === 'bs-60' || (fn.name && /blank shutter/i.test(fn.name)) || (fn.catalogItemId && /bs-60/i.test(fn.catalogItemId)));
    var zoomFactor = (this && this.zoom) ? this.zoom : 0.15;
    var hitPadMm = isThinOrNarrow ? Math.max(90, 22 / zoomFactor) : Math.max(25, 6 / zoomFactor);

    var cDist = Vec2.dist(worldPt, fn.pos || { x: 0, y: 0 });
    if (isThinOrNarrow && cDist <= Math.max(hitPadMm, wMm / 2 + hitPadMm)) {
      var ang = fn.rotY || 0;
      var cosA = Math.cos(ang), sinA = Math.sin(ang);
      var dx = worldPt.x - fn.pos.x, dy = worldPt.y - fn.pos.y;
      var localX = Math.abs(dx * cosA + dy * sinA);
      var localY = Math.abs(-dx * sinA + dy * cosA);
      if (localX <= (wMm / 2 + hitPadMm) && localY <= (dMm / 2 + hitPadMm)) {
        return true;
      }
    }

    if (fPoly && fPoly.length >= 3) {
      for (var i = 0; i < fPoly.length; i++) {
        var pA = fPoly[i];
        var pB = fPoly[(i + 1) % fPoly.length];
        var prEdge = Core.projectPointToSegment ? Core.projectPointToSegment(worldPt, pA, pB) : null;
        if (prEdge && prEdge.dist <= hitPadMm && prEdge.t >= -0.05 && prEdge.t <= 1.05) {
          return true;
        }
      }
    }
    return false;
  };

  PlanEditor.prototype.getFurnitureJointPoints = function (furn) {
    if (!furn) return [];
    var pos = furn.pos || { x: 0, y: 0 };
    var theta = furn.rotY || 0;
    var u = { x: Math.cos(theta), y: Math.sin(theta) };
    var v = { x: -Math.sin(theta), y: Math.cos(theta) };
    var dims = furn.dimensions || { W: 1200, D: 600 };

    var isLCorner = !!(
      (furn.unitConfig && (furn.unitConfig.geometryType === 'l_shaped_corner' || furn.unitConfig.unitType === 'fbcm' || furn.unitConfig.unitType === 'wbcm' || (furn.unitConfig.corner && furn.unitConfig.corner.enabled))) ||
      furn.catalogItemId === 'fbcm' || furn.id === 'fbcm' || furn.id === 'f_fbcm_1' || furn.catalogItemId === 'fbcm-1500' ||
      (furn.id && /fbcm|wbcm/i.test(furn.id)) ||
      (furn.catalogItemId && /fbcm|wbcm/i.test(furn.catalogItemId)) ||
      (furn.code && /fbcm|wbcm/i.test(furn.code)) ||
      (furn.name && /l[-_ ]*shaped.*corner|\bwbcm\b/i.test(furn.name))
    );

    if (isLCorner) {
      var isWallL = Core.isWallUnit ? Core.isWallUnit(furn.category, furn.name, furn.code || furn.catalogItemId, furn.costCategory) : (furn.elevation >= 1000 || (furn.unitConfig && furn.unitConfig.ctype === 'kwall'));
      var defLeg = isWallL ? 600 : 900;
      var defDepth = isWallL ? 300 : 550;
      var cW = (furn.unitConfig && furn.unitConfig.corner && furn.unitConfig.corner.legW) || dims.W || defLeg;
      var cD = (furn.unitConfig && furn.unitConfig.corner && furn.unitConfig.corner.legD) || (dims.D && dims.D >= 500 ? dims.D : (dims.W || defLeg));
      var cDepth = (furn.unitConfig && furn.unitConfig.corner && furn.unitConfig.corner.depth) || (dims.D && dims.D < cW ? dims.D : defDepth);

      function toWorld(lx, ly, name, isMid) {
        return {
          name: name,
          x: pos.x + lx * u.x + ly * v.x,
          y: pos.y + lx * u.y + ly * v.y,
          isCorner: !isMid,
          isMid: !!isMid
        };
      }

      return [
        toWorld(-cW / 2, -cD / 2, 'Back-Left Corner'),
        toWorld(cW / 2, -cD / 2, 'Outer Corner'),
        toWorld(cW / 2, cD / 2, 'Arm 2 End-Right'),
        toWorld(cW / 2 - cDepth, cD / 2, 'Arm 2 End-Left'),
        toWorld(cW / 2 - cDepth, -cD / 2 + cDepth, 'Inside Corner'),
        toWorld(-cW / 2, -cD / 2 + cDepth, 'Arm 1 End-Bottom'),
        toWorld(-cW / 2, -cD / 2 + cDepth / 2, 'Arm 1 Joint', true),
        toWorld(cW / 2 - cDepth / 2, cD / 2, 'Arm 2 Joint', true),
        toWorld(0, -cD / 2, 'Arm 1 Wall Mid', true),
        toWorld(cW / 2, 0, 'Arm 2 Wall Mid', true)
      ];
    }

    var halfW = (dims.W || 1200) / 2;
    var halfD = (dims.D || 600) / 2;

    return [
      // 4 Corners:
      { name: 'BL', x: pos.x - halfW * u.x - halfD * v.x, y: pos.y - halfW * u.y - halfD * v.y, isCorner: true },
      { name: 'BR', x: pos.x + halfW * u.x - halfD * v.x, y: pos.y + halfW * u.y - halfD * v.y, isCorner: true },
      { name: 'FR', x: pos.x + halfW * u.x + halfD * v.x, y: pos.y + halfW * u.y + halfD * v.y, isCorner: true },
      { name: 'FL', x: pos.x - halfW * u.x + halfD * v.x, y: pos.y - halfW * u.y + halfD * v.y, isCorner: true },
      // 4 Midpoints:
      { name: 'BM', x: pos.x - halfD * v.x, y: pos.y - halfD * v.y, isMid: true },
      { name: 'FM', x: pos.x + halfD * v.x, y: pos.y + halfD * v.y, isMid: true },
      { name: 'LM', x: pos.x - halfW * u.x, y: pos.y - halfW * u.y, isMid: true },
      { name: 'RM', x: pos.x + halfW * u.x, y: pos.y + halfW * u.y, isMid: true }
    ];
  };

  PlanEditor.prototype.getFurnitureRotationHandleWorld = function (f) {
    var ang = f.rotY || 0;
    var d = (f.dimensions && f.dimensions.D) || 600;
    var stemDist = (d / 2) + (24 / Math.max(0.01, this.zoom));
    var vx = -Math.sin(ang), vy = Math.cos(ang);
    return {
      x: f.pos.x + vx * stemDist,
      y: f.pos.y + vy * stemDist
    };
  };

  // Smart Modular Snapping: 1) Adjacent Unit Jointing, 2) Plumb Stacking, 3) Wall Snatching & Overlap Prevention
  PlanEditor.prototype.snapFurniture = function (furn, candidatePos, candidateRotY) {
    var pos = { x: candidatePos.x, y: candidatePos.y };
    var rotY = candidateRotY !== undefined ? candidateRotY : (furn.rotY || 0);
    var fDims = furn.dimensions || { W: 1200, D: 600, H: 2100 };
    var fW = fDims.W || 1200;
    var fD = fDims.D || 600;
    var isWallU = Core.isWallUnit ? Core.isWallUnit(furn.category, furn.name, furn.code || furn.catalogItemId, furn.costCategory) : false;
    var isOS_F = !!((furn.unitConfig && furn.unitConfig.isOnlyShutter) || (furn.name && /\bo\/?s\b/i.test(furn.name)) || (furn.costCategory && furn.costCategory.indexOf('O/S') !== -1));
    var isWrbOS_F = isOS_F && (furn.category === 'wardrobe' || /(^|\b|_|-)(wrb|wr)[-_ ]*(o\/?s|only[-_ ]*shutter)/i.test(furn.name || furn.id || ''));
    if (isOS_F && (!fD || (fD < 18 && !isWrbOS_F))) {
      fD = isWallU ? 350 : 550;
    }
    var plan = this.project && this.project.plan;
    if (!plan) return { pos: pos, rotY: rotY };

    var furnList = plan.furniture || [];
    var activeId = furn.id;
    var isDraggingExisting = !!(activeId && furnList.some(function (item) { return item && item.id === activeId; }));
    var isCivilOrPanel = furn.category === 'wall_paneling' ||
      (furn.name && /ledge|rcc|civil|panel|column|pillar|post|structural/i.test(furn.name)) ||
      (furn.id && /ledge|rcc|civil|column|pillar|post|structural/i.test(furn.id)) ||
      (furn.catalogItemId && /ledge|rcc|civil|panel/i.test(furn.catalogItemId));

    // 4 Snap modes: 'auto' | 'wall' | 'adjacent' | 'free'
    // Holding Shift or Alt forces raw un-snapped placement; Snap: Free places freely at 1mm anywhere
    // while still gently snapping when placed directly on walls or right next to existing units.
    var snapMode = this.furnitureSnapMode || 'auto';
    var isRawFreeOverride = !!(this.isShiftDown || this.isAltDown);
    var isFreeSnapMode = !isRawFreeOverride && (snapMode === 'free' || this.forceFreePlacement);
    if (isRawFreeOverride) {
      return { pos: pos, rotY: rotY, type: 'free_placement', badgeLabel: '🔓 Free Placement' };
    }

    // ─── RCC COLUMN / STRUCTURAL PILLAR DETECTION ───
    // Disabled to prevent unwanted hijacking of units near corners and columns.
    // Retains passive structure for rcc_placement and rcc_snap if explicitly requested.
    var rccCol = null;
    if (this.forceRccSnapping) {
      for (var rci = 0; rci < furnList.length; rci++) {
        var rItem = furnList[rci];
        if (activeId && rItem.id === activeId) continue;
        var isRcc = (rItem.category === 'structural' || rItem.category === 'civil');
        if (!isRcc) continue;
        var rw = (rItem.dimensions && rItem.dimensions.W) || 300;
        var rd = (rItem.dimensions && rItem.dimensions.D) || 300;
        var rx = rItem.pos ? rItem.pos.x : 0;
        var ry = rItem.pos ? rItem.pos.y : 0;
        var insideRcc = Math.abs(pos.x - rx) <= rw / 2 && Math.abs(pos.y - ry) <= rd / 2;
        if (insideRcc) {
          return { pos: { x: pos.x, y: pos.y }, rotY: rotY, type: 'rcc_placement', target: rItem, badgeLabel: '✓ Placed on RCC Column' };
        }
        return { pos: { x: pos.x, y: pos.y }, rotY: rotY, type: 'rcc_snap', target: rItem, badgeLabel: '✓ Snapped Flush to RCC Column' };
      }
    }

    // Decor & appliance items (sinks, gas hobs, dishwashers, dining tables, plants, etc.)
    // must NOT snap/snatch to adjacent unit points or edges, allowing free centering between units
    var isDecorF = !!(
      furn.isDecor ||
      furn.excludeFromPricing ||
      furn.category === 'decor' ||
      (furn.decorType && furn.decorType !== 'general') ||
      (furn.catalogItemId && /decor/i.test(furn.catalogItemId)) ||
      (furn.id && /decor/i.test(furn.id)) ||
      (furn.name && /decor/i.test(furn.name))
    );

    var isWallU = Core.isWallUnit ? Core.isWallUnit(furn.category, furn.name, furn.code || furn.catalogItemId, furn.costCategory) : false;
    var isOpenBoxF = !isDecorF && (
      (furn.name && /open[-_ ]*box/i.test(furn.name)) ||
      (furn.id && /^(ob-|open-box|ctvw-open|ctvw-obs)/i.test(furn.id)) ||
      (furn.code && /^(ob-|open-box)/i.test(furn.code))
    );
    var isSpiceRackF = !isDecorF && !isOpenBoxF && (
      (furn.name && /spice/i.test(furn.name)) ||
      (furn.id && /^sr-/i.test(furn.id)) ||
      (furn.category === 'spice_rack' && !isOpenBoxF)
    );
    var isRollingF = !isDecorF && !!(
      (furn.id && /wfm60[-_ ]*roll/i.test(furn.id)) ||
      (furn.catalogItemId && /wfm60[-_ ]*roll/i.test(furn.catalogItemId)) ||
      (furn.name && /rolling\s*shutter/i.test(furn.name)) ||
      (furn.unitConfig && (furn.unitConfig.isRollingShutter || furn.unitConfig.shutterType === 'rolling_shutter'))
    );
    var defElevF = isRollingF ? 820 : (isOpenBoxF ? 1500 : (isSpiceRackF ? 1350 : (isWallU ? 1500 : 0)));
    var fElev = (furn.elevation !== undefined && furn.elevation !== null && furn.elevation !== '') ?
      parseFloat(furn.elevation) :
      ((furn.pos && furn.pos.z !== undefined && furn.pos.z !== null && furn.pos.z !== 0) ?
        parseFloat(furn.pos.z) : defElevF);
    var fH = (furn.dimensions && furn.dimensions.H) ? parseFloat(furn.dimensions.H) : (isRollingF ? 1200 : (isWallU ? 600 : 850));
    var fTop = fElev + fH;

    var bestJoint = null;
    var minJointDist = isFreeSnapMode ? 22 : 75; // In Snap: Free kiss within 22mm when next to a unit edge; zero long-range pull
    var plumbDistLimit = isFreeSnapMode ? 0 : 160;

    // Unit-to-unit jointing & multi-point magnetic snapping is only evaluated for regular woodwork cabinets
    // In 'wall' snap mode, adjacent unit jointing is bypassed to lock strictly to wall face
    if (!isDecorF && !isCivilOrPanel && snapMode !== 'wall') {
      for (var i = 0; i < furnList.length; i++) {
        var other = furnList[i];
        if (activeId && other.id === activeId) continue;
        var otherIsCivil = other.category === 'wall_paneling' ||
          (other.name && /ledge|rcc|civil|panel|column|pillar|post|structural/i.test(other.name)) ||
          (other.id && /ledge|rcc|civil|column|pillar|post|structural/i.test(other.id));
        if (otherIsCivil) continue;
        var oDims = other.dimensions || { W: 1200, D: 600, H: 2100 };
        var oW = oDims.W || 1200;
        var oD = oDims.D || 600;
        var isWallO = Core.isWallUnit ? Core.isWallUnit(other.category, other.name, other.code || other.catalogItemId, other.costCategory) : false;
        var isOS_O = !!((other.unitConfig && other.unitConfig.isOnlyShutter) || (other.name && /\bo\/?s\b/i.test(other.name)) || (other.costCategory && other.costCategory.indexOf('O/S') !== -1));
        var isWrbOS_O = isOS_O && (other.category === 'wardrobe' || /(^|\b|_|-)(wrb|wr)[-_ ]*(o\/?s|only[-_ ]*shutter)/i.test(other.name || other.id || ''));
        if (isOS_O && (!oD || (oD < 18 && !isWrbOS_O))) {
          oD = isWallO ? 350 : 550;
        }
        var oRot = other.rotY || 0;
        var oPos = other.pos || { x: 0, y: 0 };
        var isOpenBoxO = (
          (other.name && /open[-_ ]*box/i.test(other.name)) ||
          (other.id && /^(ob-|open-box|ctvw-open|ctvw-obs)/i.test(other.id)) ||
          (other.code && /^(ob-|open-box)/i.test(other.code))
        );
        var isSpiceRackO = !isOpenBoxO && (
          (other.name && /spice/i.test(other.name)) ||
          (other.id && /^sr-/i.test(other.id)) ||
          (other.category === 'spice_rack' && !isOpenBoxO)
        );
        var defElevO = isOpenBoxO ? 1500 : (isSpiceRackO ? 1350 : (isWallO ? 1500 : 0));
        var oElev = (other.elevation !== undefined && other.elevation !== null && other.elevation !== '') ?
          parseFloat(other.elevation) :
          ((other.pos && other.pos.z !== undefined && other.pos.z !== null && other.pos.z !== 0) ?
            parseFloat(other.pos.z) : defElevO);
        var oH = (other.dimensions && other.dimensions.H) ? parseFloat(other.dimensions.H) : (isWallO ? 600 : 850);
        var oTop = oElev + oH;

        var isDifferentBand = (fTop <= oElev + 5 || oTop <= fElev + 5);

        var uO = { x: Math.cos(oRot), y: Math.sin(oRot) };
        var vO = { x: -Math.sin(oRot), y: Math.cos(oRot) };

        if (isDifferentBand) {
          if (isFreeSnapMode) continue;
          // ─── PLUMB STACKING (Wall unit above base unit, or base unit below wall unit) ───
          // In 2D, back face should be flush with other's back face against the wall:
          var backFlushPos = {
            x: oPos.x - ((oD - fD) / 2) * vO.x,
            y: oPos.y - ((oD - fD) / 2) * vO.y
          };

          // 1. Center aligned plumb
          var plumbCenterPos = backFlushPos;
          var dPlumbCenter = Math.hypot(pos.x - plumbCenterPos.x, pos.y - plumbCenterPos.y);
          if (dPlumbCenter < plumbDistLimit && dPlumbCenter < (bestJoint ? bestJoint.dist : 9999)) {
            bestJoint = {
              pos: plumbCenterPos,
              rotY: oRot,
              type: 'unit_joint',
              snapMode: 'plumb',
              align: 'center',
              target: other,
              dist: dPlumbCenter,
              badgeLabel: isWallU ? '✓ Plumb Aligned above Base Unit (Center)' : '✓ Plumb Aligned below Wall Unit (Center)',
              snapPoint: plumbCenterPos
            };
          }

          // 2. Left-flush plumb
          var plumbLeftPos = {
            x: backFlushPos.x - ((oW - fW) / 2) * uO.x,
            y: backFlushPos.y - ((oW - fW) / 2) * uO.y
          };
          var dPlumbLeft = Math.hypot(pos.x - plumbLeftPos.x, pos.y - plumbLeftPos.y);
          if (dPlumbLeft < plumbDistLimit && dPlumbLeft < (bestJoint ? bestJoint.dist : 9999)) {
            bestJoint = {
              pos: plumbLeftPos,
              rotY: oRot,
              type: 'unit_joint',
              snapMode: 'plumb',
              align: 'left',
              target: other,
              dist: dPlumbLeft,
              badgeLabel: isWallU ? '✓ Plumb Aligned above Base Unit (Left)' : '✓ Plumb Aligned below Wall Unit (Left)',
              snapPoint: plumbLeftPos
            };
          }

          // 3. Right-flush plumb
          var plumbRightPos = {
            x: backFlushPos.x + ((oW - fW) / 2) * uO.x,
            y: backFlushPos.y + ((oW - fW) / 2) * uO.y
          };
          var dPlumbRight = Math.hypot(pos.x - plumbRightPos.x, pos.y - plumbRightPos.y);
          if (dPlumbRight < plumbDistLimit && dPlumbRight < (bestJoint ? bestJoint.dist : 9999)) {
            bestJoint = {
              pos: plumbRightPos,
              rotY: oRot,
              type: 'unit_joint',
              snapMode: 'plumb',
              align: 'right',
              target: other,
              dist: dPlumbRight,
              badgeLabel: isWallU ? '✓ Plumb Aligned above Base Unit (Right)' : '✓ Plumb Aligned below Wall Unit (Right)',
              snapPoint: plumbRightPos
            };
          }
        } else {
          // ─── SAME ELEVATION BAND JOINTING ───

          // Check angle orientation: parallel vs perpendicular
          var angleDiff = Math.abs((rotY - oRot + Math.PI * 4) % (Math.PI * 2));
          var isPerp = (Math.abs(angleDiff - Math.PI / 2) < 0.45 || Math.abs(angleDiff - 3 * Math.PI / 2) < 0.45);

          var otherIsLCorner = !!(
            (other.unitConfig && (other.unitConfig.geometryType === 'l_shaped_corner' || other.unitConfig.unitType === 'fbcm' || other.unitConfig.unitType === 'wbcm' || (other.unitConfig.corner && other.unitConfig.corner.enabled))) ||
            other.catalogItemId === 'fbcm' || other.id === 'fbcm' || other.id === 'f_fbcm_1' || other.catalogItemId === 'fbcm-1500' ||
            (other.id && /fbcm|wbcm/i.test(other.id)) ||
            (other.catalogItemId && /fbcm|wbcm/i.test(other.catalogItemId)) ||
            (other.code && /fbcm|wbcm/i.test(other.code)) ||
            (other.name && /l[-_ ]*shaped.*corner|\bwbcm\b/i.test(other.name))
          );

          if (!isFreeSnapMode && otherIsLCorner) {
            var oDims = other.dimensions || {};
            var cW = (other.unitConfig && other.unitConfig.corner && other.unitConfig.corner.legW) || oDims.W || 900;
            var cD = (other.unitConfig && other.unitConfig.corner && other.unitConfig.corner.legD) || oDims.W || 900;
            var cDepth = (other.unitConfig && other.unitConfig.corner && other.unitConfig.corner.depth) || oDims.D || 560;

            // 1. Arm 1 face (left edge of Arm 1, local X = -cW/2, back flush with wall at local Y = -cD/2)
            var targetPosArm1 = {
              x: oPos.x + (-cW / 2 - fW / 2) * uO.x + (-cD / 2 + fD / 2) * vO.x,
              y: oPos.y + (-cW / 2 - fW / 2) * uO.y + (-cD / 2 + fD / 2) * vO.y
            };
            var dArm1 = Math.hypot(pos.x - targetPosArm1.x, pos.y - targetPosArm1.y);
            if (dArm1 < 90 && dArm1 < (bestJoint ? bestJoint.dist : 9999)) {
              bestJoint = {
                pos: targetPosArm1,
                rotY: oRot,
                type: 'unit_joint',
                side: 'arm1',
                target: other,
                dist: dArm1,
                badgeLabel: '✓ Jointed Flush to Corner Arm 1',
                snapPoint: targetPosArm1
              };
            }

            // 2. Arm 2 face (top edge of Arm 2, local Y = +cD/2, back flush with wall at local X = +cW/2)
            var rotArm2 = (oRot + Math.PI / 2) % (Math.PI * 2);
            var targetPosArm2 = {
              x: oPos.x + (cW / 2 - fD / 2) * uO.x + (cD / 2 + fW / 2) * vO.x,
              y: oPos.y + (cW / 2 - fD / 2) * uO.y + (cD / 2 + fW / 2) * vO.y
            };
            var dArm2 = Math.hypot(pos.x - targetPosArm2.x, pos.y - targetPosArm2.y);
            if (dArm2 < 90 && dArm2 < (bestJoint ? bestJoint.dist : 9999)) {
              bestJoint = {
                pos: targetPosArm2,
                rotY: rotArm2,
                type: 'unit_joint',
                side: 'arm2',
                target: other,
                dist: dArm2,
                badgeLabel: '✓ Jointed Flush to Corner Arm 2',
                snapPoint: targetPosArm2
              };
            }
            // L-Corner units ONLY provide Arm 1 and Arm 2 joints; NEVER fall through to rectangular side/point snapping!
            continue;
          }

          if (furnIsLCorner && !isFreeSnapMode) {
            // An active L-corner being placed is handled by 90° corner detection & flush wall mounting
            continue;
          }

          if ((!isDraggingExisting && !furnIsLCorner) || (!isPerp && (!isFreeSnapMode || angleDiff < 0.25 || angleDiff > Math.PI * 2 - 0.25))) {
            // A. Parallel Side-by-Side: Active unit Left joints to Other unit Right (Front shutter and back flush)
            var dOffset = (fD === oD) ? 0 : ((fD - oD) / 2);
            var rightJointPos = {
              x: oPos.x + ((oW + fW) / 2) * uO.x + dOffset * vO.x,
              y: oPos.y + ((oW + fW) / 2) * uO.y + dOffset * vO.y
            };
            var dRight = Math.hypot(pos.x - rightJointPos.x, pos.y - rightJointPos.y);
            if (dRight < minJointDist && dRight < (bestJoint ? bestJoint.dist : 9999)) {
              bestJoint = {
                pos: rightJointPos,
                rotY: oRot,
                type: 'unit_joint',
                side: 'right',
                target: other,
                dist: dRight,
                badgeLabel: '✓ Jointed Side-by-Side',
                snapPoint: { x: oPos.x + (oW / 2) * uO.x, y: oPos.y + (oW / 2) * uO.y }
              };
            }

            // B. Parallel Side-by-Side: Active unit Right joints to Other unit Left (Front shutter and back flush)
            var leftJointPos = {
              x: oPos.x - ((oW + fW) / 2) * uO.x + dOffset * vO.x,
              y: oPos.y - ((oW + fW) / 2) * uO.y + dOffset * vO.y
            };
            var dLeft = Math.hypot(pos.x - leftJointPos.x, pos.y - leftJointPos.y);
            if (dLeft < minJointDist && dLeft < (bestJoint ? bestJoint.dist : 9999)) {
              bestJoint = {
                pos: leftJointPos,
                rotY: oRot,
                type: 'unit_joint',
                side: 'left',
                target: other,
                dist: dLeft,
                badgeLabel: '✓ Jointed Side-by-Side',
                snapPoint: { x: oPos.x - (oW / 2) * uO.x, y: oPos.y - (oW / 2) * uO.y }
              };
            }

            // C. Back-to-Back Island Joint
            if (!isFreeSnapMode) {
              var backJointPos = {
                x: oPos.x - ((oD + fD) / 2) * vO.x,
                y: oPos.y - ((oD + fD) / 2) * vO.y
              };
              var dBack = Math.hypot(pos.x - backJointPos.x, pos.y - backJointPos.y);
              if (dBack < minJointDist && dBack < (bestJoint ? bestJoint.dist : 9999)) {
                bestJoint = {
                  pos: backJointPos,
                  rotY: (oRot + Math.PI) % (Math.PI * 2),
                  type: 'unit_joint',
                  side: 'back',
                  target: other,
                  dist: dBack,
                  badgeLabel: '✓ Back-to-Back Island Joint',
                  snapPoint: backJointPos
                };
              }
            }
          } else if (!isFreeSnapMode) {
            // Perpendicular L-Corner Jointing
            var perpRot = Math.abs(angleDiff - Math.PI / 2) < 0.45 ? (oRot + Math.PI / 2) : (oRot - Math.PI / 2);

            // Right L-corner (Right side of other unit)
            var lCornerRight = {
              x: oPos.x + (oW / 2 - fD / 2) * uO.x + (oD / 2 + fW / 2) * vO.x,
              y: oPos.y + (oW / 2 - fD / 2) * uO.y + (oD / 2 + fW / 2) * vO.y
            };
            var dLRight = Math.hypot(pos.x - lCornerRight.x, pos.y - lCornerRight.y);
            if (dLRight < minJointDist && dLRight < (bestJoint ? bestJoint.dist : 9999)) {
              bestJoint = {
                pos: lCornerRight,
                rotY: perpRot,
                type: 'unit_joint',
                side: 'l_corner_right',
                target: other,
                dist: dLRight,
                badgeLabel: '✓ L-Corner Jointed',
                snapPoint: lCornerRight
              };
            }

            // Left L-corner (Left side of other unit)
            var lCornerLeft = {
              x: oPos.x - (oW / 2 - fD / 2) * uO.x + (oD / 2 + fW / 2) * vO.x,
              y: oPos.y - (oW / 2 - fD / 2) * uO.y + (oD / 2 + fW / 2) * vO.y
            };
            var dLLeft = Math.hypot(pos.x - lCornerLeft.x, pos.y - lCornerLeft.y);
            if (dLLeft < minJointDist && dLLeft < (bestJoint ? bestJoint.dist : 9999)) {
              bestJoint = {
                pos: lCornerLeft,
                rotY: perpRot,
                type: 'unit_joint',
                side: 'l_corner_left',
                target: other,
                dist: dLLeft,
                badgeLabel: '✓ L-Corner Jointed',
                snapPoint: lCornerLeft
              };
            }
          }

          // Multi-point corner-to-corner & midpoint magnetic snapping (disabled in Free mode so units stay where placed)
          if (!isFreeSnapMode) {
            var otherPts = this.getFurnitureJointPoints(other);
            var actTest = { pos: pos, rotY: rotY, dimensions: fDims };
            var actPts = this.getFurnitureJointPoints(actTest);

            for (var ap = 0; ap < actPts.length; ap++) {
              for (var op = 0; op < otherPts.length; op++) {
                var pDist = Math.hypot(actPts[ap].x - otherPts[op].x, actPts[ap].y - otherPts[op].y);
                if (pDist < minJointDist && pDist < (bestJoint ? bestJoint.dist : 9999)) {
                  var shiftX = otherPts[op].x - actPts[ap].x;
                  var shiftY = otherPts[op].y - actPts[ap].y;
                  var testSnappedPos = { x: pos.x + shiftX, y: pos.y + shiftY };

                  // Verify non-penetration
                  var dummyF = { pos: testSnappedPos, rotY: rotY, dimensions: fDims };
                  var polyF = Core.getFurniturePolygon(dummyF);
                  var polyO = Core.getFurniturePolygon(other);
                  var isCivilF = furn.category === 'wall_paneling' || (furn.name && /ledge|rcc|civil/i.test(furn.name)) || (furn.id && /ledge|rcc|civil/i.test(furn.id));
                  var isCivilO = other.category === 'wall_paneling' || (other.name && /ledge|rcc|civil/i.test(other.name)) || (other.id && /ledge|rcc|civil/i.test(other.id));
                  if (isCivilF || isCivilO || !Core.polygonsIntersect(polyF, polyO, 5)) {
                    bestJoint = {
                      pos: testSnappedPos,
                      rotY: rotY,
                      type: 'unit_joint',
                      side: 'point_snap',
                      target: other,
                      dist: pDist,
                      badgeLabel: '✓ Point Snapped (' + actPts[ap].name + ' to ' + otherPts[op].name + ')',
                      snapPoint: { x: otherPts[op].x, y: otherPts[op].y }
                    };
                  }
                }
              }
            }
          }
        }
      }
    }

    // Plumb vertical stacking above/below an existing unit takes priority
    if (bestJoint && bestJoint.snapMode === 'plumb') {
      return bestJoint;
    }

    // In 'adjacent' snap mode, only jointing to other units is permitted
    if (snapMode === 'adjacent') {
      if (bestJoint) return bestJoint;
      return { pos: pos, rotY: rotY, type: 'adjacent_searching', badgeLabel: '📍 Adjacent Snap (Bring near unit)' };
    }

    // 2. WALL SNATCHING (FLUSH SNAP TO WALL FACE) & WALL OVERLAP PREVENTION
    // Wall snapping takes full precedence so units slide smoothly on walls without unwanted joint snapping
    var walls = plan.walls || [];
    var rooms = plan.rooms || [];
    var bestWallSnap = null;
    var isFreeMode = isRawFreeOverride;
    var wallSnapLimit = isRawFreeOverride ? 0 : (isFreeSnapMode ? 12 : (isDecorF ? 80 : 250));
    var bestWallScore = wallSnapLimit;
    var halfD = fD / 2;
    var halfW = fW / 2;

    // Detect which room the cursor/drag position is currently inside to lock partition wall face
    var cursorRoom = null;
    if (rooms && rooms.length > 0) {
      for (var rk = 0; rk < rooms.length; rk++) {
        if (rooms[rk].polygon && Core.Vec2.pointInPolygon(candidatePos, rooms[rk].polygon)) {
          cursorRoom = rooms[rk];
          break;
        }
      }
    }

    var furnIsLCorner = !!(
      (furn.unitConfig && (furn.unitConfig.geometryType === 'l_shaped_corner' || furn.unitConfig.unitType === 'fbcm' || furn.unitConfig.unitType === 'wbcm' || (furn.unitConfig.corner && furn.unitConfig.corner.enabled))) ||
      furn.catalogItemId === 'fbcm' || furn.id === 'fbcm' || furn.id === 'f_fbcm_1' || furn.catalogItemId === 'fbcm-1500' ||
      (furn.id && /fbcm|wbcm/i.test(furn.id)) ||
      (furn.catalogItemId && /fbcm|wbcm/i.test(furn.catalogItemId)) ||
      (furn.code && /fbcm|wbcm/i.test(furn.code)) ||
      (furn.name && /l[-_ ]*shaped.*corner|\bwbcm\b/i.test(furn.name))
    );

    // ── ROBUST 90° CORNER DETECTION & MAGNETIC SNAPPING ──
    var cornerCandidates = [];
    var seenCorners = [];

    function addCornerCandidate(cPt, dirA, dirB, source) {
      if (!cPt || !isFinite(cPt.x) || !isFinite(cPt.y)) return;
      if (!dirA || !dirB) return;
      // Deduplicate corner points within 40mm having similar directions
      for (var s = 0; s < seenCorners.length; s++) {
        var sc = seenCorners[s];
        if (Math.hypot(sc.x - cPt.x, sc.y - cPt.y) < 40 &&
          Math.abs(sc.dirA.x * dirA.x + sc.dirA.y * dirA.y - 1) < 0.08 &&
          Math.abs(sc.dirB.x * dirB.x + sc.dirB.y * dirB.y - 1) < 0.08) {
          return;
        }
      }
      seenCorners.push({ x: cPt.x, y: cPt.y, dirA: dirA, dirB: dirB });
      cornerCandidates.push({
        cornerPt: cPt,
        dir1: dirA,
        dir2: dirB,
        source: source
      });
    }

    // A. Inner room corners from room polygons (with exact wall thickness offsets)
    if (rooms && rooms.length > 0) {
      for (var ri = 0; ri < rooms.length; ri++) {
        var poly = rooms[ri].polygon;
        if (!poly || poly.length < 3) continue;
        var nPts = poly.length;
        for (var pi = 0; pi < nPts; pi++) {
          var currPt = poly[pi];
          var prevPt = poly[(pi - 1 + nPts) % nPts];
          var nextPt = poly[(pi + 1) % nPts];

          var v1 = { x: nextPt.x - currPt.x, y: nextPt.y - currPt.y };
          var v2 = { x: prevPt.x - currPt.x, y: prevPt.y - currPt.y };
          var l1 = Math.hypot(v1.x, v1.y);
          var l2 = Math.hypot(v2.x, v2.y);
          if (l1 < 100 || l2 < 100) continue;
          var u1 = { x: v1.x / l1, y: v1.y / l1 };
          var u2 = { x: v2.x / l2, y: v2.y / l2 };
          var dot = u1.x * u2.x + u1.y * u2.y;
          // Near 90° interior corner (dot product between -0.38 and 0.38)
          if (Math.abs(dot) < 0.38) {
            // Find wall thicknesses for the two meeting wall segments
            var tA = 150, tB = 150;
            for (var wki = 0; wki < walls.length; wki++) {
              var wObj = walls[wki];
              var dC = Math.min(Math.hypot(wObj.start.x - currPt.x, wObj.start.y - currPt.y), Math.hypot(wObj.end.x - currPt.x, wObj.end.y - currPt.y));
              if (dC < 120) {
                var dNext = Math.min(Math.hypot(wObj.start.x - nextPt.x, wObj.start.y - nextPt.y), Math.hypot(wObj.end.x - nextPt.x, wObj.end.y - nextPt.y));
                if (dNext < 120) tA = wObj.thickness || 150;
                var dPrev = Math.min(Math.hypot(wObj.start.x - prevPt.x, wObj.start.y - prevPt.y), Math.hypot(wObj.end.x - prevPt.x, wObj.end.y - prevPt.y));
                if (dPrev < 120) tB = wObj.thickness || 150;
              }
            }
            var halfTA = tA / 2;
            var halfTB = tB / 2;
            var innerCornerPt = {
              x: currPt.x + halfTB * u1.x + halfTA * u2.x,
              y: currPt.y + halfTB * u1.y + halfTA * u2.y
            };
            addCornerCandidate(innerCornerPt, u1, u2, 'room_poly');
          }
        }
      }
    }

    // B. Candidate corners from intersecting / meeting walls (L-corners & T-junctions)
    for (var wa = 0; wa < walls.length; wa++) {
      var wA = walls[wa];
      if (wA.isDivider) continue;
      var halfTA = (wA.thickness || 150) / 2;

      for (var wb = wa + 1; wb < walls.length; wb++) {
        var wB = walls[wb];
        if (wB.isDivider) continue;
        var halfTB = (wB.thickness || 150) / 2;

        var ptsA = [wA.start, wA.end];
        var ptsB = [wB.start, wB.end];

        // 1. Direct meeting of endpoints (L-junctions)
        for (var pa = 0; pa < 2; pa++) {
          var ptA = ptsA[pa];
          var otherA = ptsA[1 - pa];
          for (var pb = 0; pb < 2; pb++) {
            var ptB = ptsB[pb];
            var otherB = ptsB[1 - pb];

            var dEnd = Math.hypot(ptA.x - ptB.x, ptA.y - ptB.y);
            if (dEnd < 180) {
              var jPt = { x: (ptA.x + ptB.x) / 2, y: (ptA.y + ptB.y) / 2 };
              var vA = { x: otherA.x - jPt.x, y: otherA.y - jPt.y };
              var vB = { x: otherB.x - jPt.x, y: otherB.y - jPt.y };
              var lenA = Math.hypot(vA.x, vA.y);
              var lenB = Math.hypot(vB.x, vB.y);
              if (lenA > 100 && lenB > 100) {
                var uA = { x: vA.x / lenA, y: vA.y / lenA };
                var uB = { x: vB.x / lenB, y: vB.y / lenB };
                var dotAB = uA.x * uB.x + uA.y * uB.y;
                if (Math.abs(dotAB) < 0.38) {
                  var innerPt = {
                    x: jPt.x + halfTB * uA.x + halfTA * uB.x,
                    y: jPt.y + halfTB * uA.y + halfTA * uB.y
                  };
                  addCornerCandidate(innerPt, uA, uB, 'wall_meeting');
                }
              }
            }
          }
        }

        // 2. T-junctions: endpoint of Wall A landing on segment of Wall B
        for (var paT = 0; paT < 2; paT++) {
          var ptAT = ptsA[paT];
          var otherAT = ptsA[1 - paT];
          var prB = Core.projectPointOnSegment(ptAT, wB.start, wB.end);
          if (prB.dist < 180 && prB.t >= 0.05 && prB.t <= 0.95) {
            var jPtB = prB.pt;
            var vAT = { x: otherAT.x - jPtB.x, y: otherAT.y - jPtB.y };
            var lenAT = Math.hypot(vAT.x, vAT.y);
            if (lenAT > 100) {
              var uAT = { x: vAT.x / lenAT, y: vAT.y / lenAT };
              // Two directions along Wall B: towards start and towards end
              var vBStart = { x: wB.start.x - jPtB.x, y: wB.start.y - jPtB.y };
              var lenBStart = Math.hypot(vBStart.x, vBStart.y);
              if (lenBStart > 100) {
                var uBStart = { x: vBStart.x / lenBStart, y: vBStart.y / lenBStart };
                if (Math.abs(uAT.x * uBStart.x + uAT.y * uBStart.y) < 0.38) {
                  var innerPtT1 = {
                    x: jPtB.x + halfTB * uAT.x + halfTA * uBStart.x,
                    y: jPtB.y + halfTB * uAT.y + halfTA * uBStart.y
                  };
                  addCornerCandidate(innerPtT1, uAT, uBStart, 't_junction');
                }
              }
              var vBEnd = { x: wB.end.x - jPtB.x, y: wB.end.y - jPtB.y };
              var lenBEnd = Math.hypot(vBEnd.x, vBEnd.y);
              if (lenBEnd > 100) {
                var uBEnd = { x: vBEnd.x / lenBEnd, y: vBEnd.y / lenBEnd };
                if (Math.abs(uAT.x * uBEnd.x + uAT.y * uBEnd.y) < 0.38) {
                  var innerPtT2 = {
                    x: jPtB.x + halfTB * uAT.x + halfTA * uBEnd.x,
                    y: jPtB.y + halfTB * uAT.y + halfTA * uBEnd.y
                  };
                  addCornerCandidate(innerPtT2, uAT, uBEnd, 't_junction');
                }
              }
            }
          }
        }

        // 3. T-junctions: endpoint of Wall B landing on segment of Wall A
        for (var pbT = 0; pbT < 2; pbT++) {
          var ptBT = ptsB[pbT];
          var otherBT = ptsB[1 - pbT];
          var prA = Core.projectPointOnSegment(ptBT, wA.start, wA.end);
          if (prA.dist < 180 && prA.t >= 0.05 && prA.t <= 0.95) {
            var jPtA = prA.pt;
            var vBT = { x: otherBT.x - jPtA.x, y: otherBT.y - jPtA.y };
            var lenBT = Math.hypot(vBT.x, vBT.y);
            if (lenBT > 100) {
              var uBT = { x: vBT.x / lenBT, y: vBT.y / lenBT };
              var vAStart = { x: wA.start.x - jPtA.x, y: wA.start.y - jPtA.y };
              var lenAStart = Math.hypot(vAStart.x, vAStart.y);
              if (lenAStart > 100) {
                var uAStart = { x: vAStart.x / lenAStart, y: vAStart.y / lenAStart };
                if (Math.abs(uBT.x * uAStart.x + uBT.y * uAStart.y) < 0.38) {
                  var innerPtTA1 = {
                    x: jPtA.x + halfTA * uBT.x + halfTB * uAStart.x,
                    y: jPtA.y + halfTA * uBT.y + halfTB * uAStart.y
                  };
                  addCornerCandidate(innerPtTA1, uBT, uAStart, 't_junction');
                }
              }
              var vAEnd = { x: wA.end.x - jPtA.x, y: wA.end.y - jPtA.y };
              var lenAEnd = Math.hypot(vAEnd.x, vAEnd.y);
              if (lenAEnd > 100) {
                var uAEnd = { x: vAEnd.x / lenAEnd, y: vAEnd.y / lenAEnd };
                if (Math.abs(uBT.x * uAEnd.x + uBT.y * uAEnd.y) < 0.38) {
                  var innerPtTA2 = {
                    x: jPtA.x + halfTA * uBT.x + halfTB * uAEnd.x,
                    y: jPtA.y + halfTA * uBT.y + halfTB * uAEnd.y
                  };
                  addCornerCandidate(innerPtTA2, uBT, uAEnd, 't_junction');
                }
              }
            }
          }
        }
      }
    }

    if (furnIsLCorner && !isFreeSnapMode) {
      // Corner unit footprint dimensions are legW x legD
      var fDims = furn.dimensions || {};
      var isWallCornerU = Core.isWallUnit ? Core.isWallUnit(furn.category, furn.name, furn.code || furn.catalogItemId, furn.costCategory) : (furn.elevation >= 1000 || (furn.unitConfig && furn.unitConfig.ctype === 'kwall'));
      var defLeg = isWallCornerU ? 600 : 900;
      var defCornerDepth = isWallCornerU ? 300 : 550;
      var cW = (furn.unitConfig && furn.unitConfig.corner && furn.unitConfig.corner.legW) || fDims.W || defLeg;
      var cD = (furn.unitConfig && furn.unitConfig.corner && furn.unitConfig.corner.legD) || (fDims.D && fDims.D >= 500 ? fDims.D : (fDims.W || defLeg));
      var cDepth = (furn.unitConfig && furn.unitConfig.corner && furn.unitConfig.corner.depth) || (fDims.D && fDims.D < cW ? fDims.D : defCornerDepth);
      fW = cW;
      fD = cD;
      halfW = cW / 2;
      halfD = cD / 2;

      // Generous magnetic snap radius for room corners (locks solidly into 90° corners without snatching)
      var bestCornerSnap = null;
      var minCornerDist = isFreeSnapMode ? 140 : Math.max(950, Math.max(cW, cD) * 1.35);

      for (var ci = 0; ci < cornerCandidates.length; ci++) {
        var cc = cornerCandidates[ci];
        var cPt = cc.cornerPt;
        var dirA = cc.dir1;
        var dirB = cc.dir2;

        // In Cookscape L-corner coordinate system:
        // Arm 1 (width cW) extends from outer corner along local -u
        // Arm 2 (depth cD) extends from outer corner along local +v
        // Outer corner is at (+cW/2, -cD/2)
        // Center = C_outer - (cW/2) * u + (cD/2) * v
        // Test all orthogonal orientations aligned to dirA and dirB
        var testAngles = [
          Math.atan2(-dirA.y, -dirA.x),
          Math.atan2(-dirB.y, -dirB.x),
          Math.atan2(dirA.y, dirA.x),
          Math.atan2(dirB.y, dirB.x),
          Math.atan2(dirA.x, -dirA.y),
          Math.atan2(-dirA.x, dirA.y),
          Math.atan2(dirB.x, -dirB.y),
          Math.atan2(-dirB.x, dirB.y),
          0, Math.PI / 2, Math.PI, 3 * Math.PI / 2
        ];

        for (var ai = 0; ai < testAngles.length; ai++) {
          var aTest = testAngles[ai];
          var u = { x: Math.cos(aTest), y: Math.sin(aTest) };
          var v = { x: -Math.sin(aTest), y: Math.cos(aTest) };
          var arm1Dir = { x: -u.x, y: -u.y };
          var arm2Dir = { x: v.x, y: v.y };

          // Verify if Arm 1 aligns with dirA and Arm 2 aligns with dirB, OR vice versa
          var dot1A = arm1Dir.x * dirA.x + arm1Dir.y * dirA.y;
          var dot2B = arm2Dir.x * dirB.x + arm2Dir.y * dirB.y;
          var dot1B = arm1Dir.x * dirB.x + arm1Dir.y * dirB.y;
          var dot2A = arm2Dir.x * dirA.x + arm2Dir.y * dirA.y;

          var matchesConfigA = (dot1A > 0.82 && dot2B > 0.82);
          var matchesConfigB = (dot1B > 0.82 && dot2A > 0.82);

          if (matchesConfigA || matchesConfigB) {
            var candidateCenter = {
              x: cPt.x - (cW / 2) * u.x + (cD / 2) * v.x,
              y: cPt.y - (cW / 2) * u.y + (cD / 2) * v.y
            };
            var dToCorner = Math.hypot(pos.x - cPt.x, pos.y - cPt.y);
            var dToCenter = Math.hypot(pos.x - candidateCenter.x, pos.y - candidateCenter.y);
            var dDist = Math.min(dToCorner, dToCenter);
            if (dDist < minCornerDist) {
              minCornerDist = dDist;
              bestCornerSnap = {
                pos: candidateCenter,
                rotY: aTest,
                type: 'wall_snap',
                badgeLabel: '✓ Snapped Flush into Room Corner (90°)',
                cornerPt: cPt
              };
            }
          }
        }
      }

      // STRICT PRECEDENCE LOCK: When hovering near a 90° corner, lock firmly into the corner
      // and completely bypass the single-wall snatch loop to eliminate snatching/jitter!
      if (bestCornerSnap) {
        return bestCornerSnap;
      }
    }

    for (var wIdx = 0; wIdx < walls.length; wIdx++) {
      var w = walls[wIdx];
      if (w.isDivider) continue; // Room dividers must NEVER attract or snap furniture!
      var dx = w.end.x - w.start.x;
      var dy = w.end.y - w.start.y;
      var wLen = Math.hypot(dx, dy);
      if (wLen < 1) continue;
      var wDir = { x: dx / wLen, y: dy / wLen };
      var wNorm = { x: -wDir.y, y: wDir.x };
      var halfT = (w.thickness || 150) / 2;
      var flushDist = halfT + halfD;

      // Project unit position onto wall segment (freely allows placing right up to corner and RCC points!)
      var toCur = { x: pos.x - w.start.x, y: pos.y - w.start.y };
      var t = (toCur.x * wDir.x + toCur.y * wDir.y) / wLen;
      var tClamped = Math.max(0, Math.min(1, t));
      var proj = { x: w.start.x + tClamped * dx, y: w.start.y + tClamped * dy };

      var toCurProj = { x: pos.x - proj.x, y: pos.y - proj.y };
      var sDist = toCurProj.x * wNorm.x + toCurProj.y * wNorm.y;
      var sign = sDist >= 0 ? 1 : -1;
      var normOut = { x: sign * wNorm.x, y: sign * wNorm.y };

      // Room Interior Awareness: Lock orientation strictly to cursor's room on partition walls.
      // Probe slightly inward along the wall span (away from endpoints) and past the wall face
      // so corner joints never land right on top of a perpendicular polygon boundary edge.
      var tProbe = (wLen > 200) ? Math.max(0.15, Math.min(0.85, tClamped)) : 0.5;
      var probeBase = { x: w.start.x + tProbe * dx, y: w.start.y + tProbe * dy };
      var probeDist = halfT + Math.min(180, Math.max(40, halfD));
      if (cursorRoom && cursorRoom.polygon) {
        var testPos = { x: probeBase.x + wNorm.x * probeDist, y: probeBase.y + wNorm.y * probeDist };
        var testNeg = { x: probeBase.x - wNorm.x * probeDist, y: probeBase.y - wNorm.y * probeDist };
        var posInCur = Core.Vec2.pointInPolygon(testPos, cursorRoom.polygon);
        var negInCur = Core.Vec2.pointInPolygon(testNeg, cursorRoom.polygon);
        if (posInCur && !negInCur) normOut = { x: wNorm.x, y: wNorm.y };
        else if (negInCur && !posInCur) normOut = { x: -wNorm.x, y: -wNorm.y };
      } else if (rooms.length > 0) {
        var testPos = { x: probeBase.x + wNorm.x * probeDist, y: probeBase.y + wNorm.y * probeDist };
        var testNeg = { x: probeBase.x - wNorm.x * probeDist, y: probeBase.y - wNorm.y * probeDist };
        var posInRoom = rooms.some(function (r) { return r.polygon && Core.Vec2.pointInPolygon(testPos, r.polygon); });
        var negInRoom = rooms.some(function (r) { return r.polygon && Core.Vec2.pointInPolygon(testNeg, r.polygon); });
        if (posInRoom && !negInRoom) normOut = { x: wNorm.x, y: wNorm.y };
        else if (negInRoom && !posInRoom) normOut = { x: -wNorm.x, y: -wNorm.y };
      }

      var perpDist = Math.abs(sDist);

      // Distance beyond endpoints along the wall line (0 when cursor is within the wall span)
      var longDist = 0;
      if (t < 0) longDist = -t * wLen;
      else if (t > 1) longDist = (t - 1) * wLen;

      // In Snap: Free, only snap to a wall when clicking directly inside the wall core during new placement,
      // or when unit back edge kisses within 12mm of flush contact; never jump units inside open space.
      var distToWallBody = Math.max(0, perpDist - halfT);
      var onWallBand = (!isFreeSnapMode && distToWallBody <= 110 && longDist <= 50) ||
        (isFreeSnapMode && !isDraggingExisting && perpDist <= halfT && t >= 0 && t <= 1);
      var snapDist = Math.hypot(Math.abs(perpDist - flushDist), longDist);
      var wallPickScore = onWallBand ? (Math.min(snapDist, Math.hypot(distToWallBody, longDist)) + perpDist * 0.001) : snapDist;
      var inWallZone = onWallBand || (perpDist < flushDist + wallSnapLimit && t >= -0.15 && t <= 1.15 && snapDist < wallSnapLimit);

      // Wall Snatching: only when cursor is on wall or unit is within magnetic snap distance opposite the wall span
      if (inWallZone && wallPickScore < bestWallScore) {
        bestWallScore = wallPickScore;
        var normAngle = Math.atan2(normOut.y, normOut.x);
        var cabinetRotY = normAngle - Math.PI / 2;

        var isLedgeItem = (furn.id && /ledge/i.test(furn.id)) || (furn.name && /ledge/i.test(furn.name));
        var unitRotY = cabinetRotY;
        var curFlush = flushDist;

        if (isDecorF) {
          unitRotY = rotY;
        } else if (isCivilOrPanel || isLedgeItem) {
          // For vertical ledges and wall paneling, allow rotating 90° with Spacebar so user can place it
          // either flat on the wall (parallel) or perpendicular to the wall (divider)!
          var rotDiff = Math.abs(((rotY - cabinetRotY) % Math.PI + Math.PI) % Math.PI);
          var isPerp = (rotDiff > 0.35 && rotDiff < 2.8);
          if (isPerp) {
            unitRotY = cabinetRotY + Math.PI / 2;
            curFlush = halfT + (fW / 2);
          }
        }

        var wallSnapPos = {
          x: proj.x + normOut.x * curFlush,
          y: proj.y + normOut.y * curFlush
        };

        bestWallSnap = {
          pos: wallSnapPos,
          rotY: unitRotY,
          type: 'wall_snap',
          wall: w,
          proj: proj,
          norm: normOut,
          wDir: wDir,
          flushDist: curFlush,
          badgeLabel: '✓ Snapped Flush to Wall'
        };
      }
    }

    if (bestWallSnap) {
      // ─── ANTI-OVERLAP RESOLVER ALONG WALL FACE ───
      // Automatically prevent units from overlapping/penetrating adjacent units on the same wall!
      var bwWall = bestWallSnap.wall;
      var bwDir = bestWallSnap.wDir;
      var bwNorm = bestWallSnap.norm;
      var bwFlush = bestWallSnap.flushDist;

      // Current projected offset of the candidate along the wall axis
      var candT = (bestWallSnap.proj.x - bwWall.start.x) * bwDir.x + (bestWallSnap.proj.y - bwWall.start.y) * bwDir.y;
      var halfActiveW = fW / 2;

      // A. Clear wall bounds [tMin, tMax] accounting for wall joints (corner / T-junction / collinear splits)
      var bwLen = Core.wallLength(bwWall);
      var bwHalfT = (bwWall.thickness || 150) / 2;
      var wallSpanStart = 0;
      var wallSpanEnd = bwLen;
      var hasCollinearStart = false;
      var hasCollinearEnd = false;
      var hasPerpStart = false;
      var hasPerpEnd = false;

      for (var jwi = 0; jwi < walls.length; jwi++) {
        var ow = walls[jwi];
        if (!ow || !ow.start || !ow.end || ow === bwWall || ow.isDivider) continue;
        var owDx = ow.end.x - ow.start.x;
        var owDy = ow.end.y - ow.start.y;
        var owLen = Math.hypot(owDx, owDy);
        if (owLen < 1) continue;
        var s0 = (ow.start.x - bwWall.start.x) * bwDir.x + (ow.start.y - bwWall.start.y) * bwDir.y;
        var n0 = (ow.start.x - bwWall.start.x) * bwNorm.x + (ow.start.y - bwWall.start.y) * bwNorm.y;
        var s1 = (ow.end.x - bwWall.start.x) * bwDir.x + (ow.end.y - bwWall.start.y) * bwDir.y;
        var n1 = (ow.end.x - bwWall.start.x) * bwNorm.x + (ow.end.y - bwWall.start.y) * bwNorm.y;
        var cross = Math.abs(bwDir.x * (owDy / owLen) - bwDir.y * (owDx / owLen));

        if (cross < 0.18 && Math.abs(n0) < 40 && Math.abs(n1) < 40) {
          if ((s0 < -40 && Math.abs(s1) < 40) || (s1 < -40 && Math.abs(s0) < 40)) hasCollinearStart = true;
          if ((s0 > bwLen + 40 && Math.abs(s1 - bwLen) < 40) || (s1 > bwLen + 40 && Math.abs(s0 - bwLen) < 40)) hasCollinearEnd = true;
        } else if (cross >= 0.25) {
          var owHalfT = (ow.thickness || 150) / 2;
          var minN = Math.min(n0, n1);
          var maxN = Math.max(n0, n1);
          // Only walls that physically meet/cross bwWall and extend into the unit's room side block along this face
          if (maxN > bwHalfT + 40 && minN <= bwHalfT + 60) {
            var nTarget = Math.max(minN, Math.min(maxN, bwHalfT));
            var frac = (Math.abs(n1 - n0) > 1) ? Math.max(0, Math.min(1, (nTarget - n0) / (n1 - n0))) : 0.5;
            var sJoin = s0 + frac * (s1 - s0);
            if (sJoin >= -60 && sJoin <= bwLen + 60) {
              var projHalfT = owHalfT / Math.max(0.5, cross);
              if (sJoin <= 80) {
                wallSpanStart = Math.max(wallSpanStart, sJoin + projHalfT);
                hasPerpStart = true;
              } else if (sJoin >= bwLen - 80) {
                wallSpanEnd = Math.min(wallSpanEnd, sJoin - projHalfT);
                hasPerpEnd = true;
              } else if (!isDecorF) {
                if (candT <= sJoin) {
                  wallSpanEnd = Math.min(wallSpanEnd, sJoin - projHalfT);
                  hasPerpEnd = true;
                } else {
                  wallSpanStart = Math.max(wallSpanStart, sJoin + projHalfT);
                  hasPerpStart = true;
                }
              }
            }
          }
        }
      }

      var effSpanStart = (hasCollinearStart && !hasPerpStart) ? -1e6 : wallSpanStart;
      var effSpanEnd = (hasCollinearEnd && !hasPerpEnd) ? 1e6 : wallSpanEnd;
      var effSpanLen = effSpanEnd - effSpanStart;
      var tMin = effSpanStart + halfActiveW;
      var tMax = (effSpanLen >= fW) ? (effSpanEnd - halfActiveW) : ((effSpanStart + effSpanEnd) / 2);

      // Exact millimeter edge offset in 'wall' snap mode
      if (this.furnitureSnapMode === 'wall' && this.wallOffsetMm !== null && isFinite(this.wallOffsetMm)) {
        var reqOffset = parseFloat(this.wallOffsetMm);
        if (reqOffset >= 0) {
          candT = reqOffset + halfActiveW;
        } else {
          candT = bwLen + reqOffset - halfActiveW;
        }
        bestWallSnap.badgeLabel = '✓ Wall Edge Offset: ' + Math.abs(reqOffset) + ' mm';
        bestWallSnap.isExactOffset = true;
        if (candT - halfActiveW < -1 || candT + halfActiveW > bwLen + 1) {
          bestWallSnap.warning = 'Offset extends past wall bounds (' + Math.round(bwLen) + ' mm)';
        }
      }

      // Corner guide right at the inner corner / T-junction wall joint (within 25mm) — disabled in Free mode
      var snapCornerStartT = tMin;
      var snapCornerEndT = tMax;
      var isCornerSnap = false;
      if (!isFreeSnapMode && effSpanLen >= fW && (!hasCollinearStart || hasPerpStart) && Math.abs(candT - snapCornerStartT) < 25) {
        candT = snapCornerStartT;
        bestWallSnap.badgeLabel = '✓ Snapped Flush to Corner Edge';
        isCornerSnap = true;
      } else if (!isFreeSnapMode && effSpanLen >= fW && (!hasCollinearEnd || hasPerpEnd) && Math.abs(candT - snapCornerEndT) < 25) {
        candT = snapCornerEndT;
        bestWallSnap.badgeLabel = '✓ Snapped Flush to Corner Edge';
        isCornerSnap = true;
      }

      // Find all existing units and openings on this same wall
      var occupiedIntervals = [];

      // Openings on this wall (Windows & Doors) (Item 2)
      var isSinkOrCounterFixture = !!(furn.isDecor || furn.decorType === 'sink' || (furn.name && /sink|basin|hob|cooktop/i.test(furn.name)));
      var isBaseUnit = !isWallU && (
        furn.category === 'kitchen_base' || furn.category === 'kitchen_fm' || furn.category === 'kitchen_corner' ||
        furn.category === 'kitchen_drawers' || furn.category === 'vanity' ||
        /(^|\b|_|-)(fm|fcm|fbcm)($|\b|_|-|\d+)/i.test(furn.code || '') ||
        /(^|\b|_|-)(fm|fcm|fbcm)($|\b|_|-|\d+)/i.test(furn.id || '') ||
        (furn.name && /base|drawer|sink/i.test(furn.name)) ||
        (fTop <= 1050 && fElev < 300)
      );

      var wallOpenings = (plan.openings || []).filter(function (op) { return op.wallId === bwWall.id; });
      for (var woi = 0; woi < wallOpenings.length; woi++) {
        var wOp = wallOpenings[woi];
        var opW = wOp.width || (wOp.type === 'window' ? 1200 : 900);
        var halfOpW = opW / 2;
        var opCenter = wOp.offset;
        var rawSill = (wOp.sillHeight !== undefined && wOp.sillHeight !== null && wOp.sillHeight !== '')
          ? wOp.sillHeight
          : ((wOp.elevation !== undefined && wOp.elevation !== null && wOp.elevation !== '') ? wOp.elevation : (wOp.type === 'window' ? 900 : 0));
        var opSill = isFinite(parseFloat(rawSill)) ? parseFloat(rawSill) : (wOp.type === 'window' ? 900 : 0);
        var opH = parseFloat(wOp.height) || (wOp.type === 'window' ? 1200 : 2100);
        var opTop = opSill + opH;

        if (wOp.type === 'window') {
          var fitsUnderWindow = ((isSinkOrCounterFixture || isBaseUnit) && opSill >= 700) || (fTop <= opSill + 20 && fElev < opSill);
          var fitsAboveWindow = (fElev >= opTop - 20);
          if (fitsUnderWindow) {
            // Base unit / sink fits cleanly under window!
            // Provide gentle magnetic snap centered directly under the window:
            if (!isFreeSnapMode && !isCornerSnap && Math.abs(candT - opCenter) < 45) {
              candT = opCenter;
              bestWallSnap.badgeLabel = '✓ Centered Under Window';
            }
          } else if (!fitsAboveWindow) {
            // Wall unit, tall cabinet, or low-sill window: cannot overlap window!
            occupiedIntervals.push({
              start: opCenter - halfOpW,
              end: opCenter + halfOpW,
              center: opCenter,
              halfW: halfOpW,
              isWindow: true
            });
            // Magnetic snap to left or right casing of window frame (disabled in Free mode):
            if (!isFreeSnapMode && !isCornerSnap) {
              var flushLeft = opCenter - halfOpW - halfActiveW;
              var flushRight = opCenter + halfOpW + halfActiveW;
              if (Math.abs(candT - flushLeft) < 120) {
                candT = flushLeft;
                bestWallSnap.badgeLabel = '✓ Snapped Flush to Window Frame';
              } else if (Math.abs(candT - flushRight) < 120) {
                candT = flushRight;
                bestWallSnap.badgeLabel = '✓ Snapped Flush to Window Frame';
              }
            }
          }
        } else if (wOp.type === 'door') {
          // Door openings cannot have units inside unless loft/cabinet sits completely above door head
          if (fElev < opTop - 20) {
            occupiedIntervals.push({
              start: opCenter - halfOpW,
              end: opCenter + halfOpW,
              center: opCenter,
              halfW: halfOpW,
              isDoor: true
            });
            if (!isFreeSnapMode && !isCornerSnap) {
              var dFlushLeft = opCenter - halfOpW - halfActiveW;
              var dFlushRight = opCenter + halfOpW + halfActiveW;
              if (Math.abs(candT - dFlushLeft) < 120) {
                candT = dFlushLeft;
                bestWallSnap.badgeLabel = '✓ Snapped Flush to Door Frame';
              } else if (Math.abs(candT - dFlushRight) < 120) {
                candT = dFlushRight;
                bestWallSnap.badgeLabel = '✓ Snapped Flush to Door Frame';
              }
            }
          }
        }
      }

      // B. Units on this same wall
      for (var fni = 0; fni < furnList.length; fni++) {
        var oFn = furnList[fni];
        if (activeId && oFn.id === activeId) continue;
        if (!oFn.pos) continue;

        // Check if oFn is on this wall (distance to wall line within flush distance + tolerance)
        var toO = { x: oFn.pos.x - bwWall.start.x, y: oFn.pos.y - bwWall.start.y };
        var oT = toO.x * bwDir.x + toO.y * bwDir.y;
        var oPerp = Math.abs(toO.x * bwNorm.x + toO.y * bwNorm.y);

        var oDims = oFn.dimensions || { W: 600, D: 600, H: 850 };
        var oW = oDims.W || 600;
        var oD = oDims.D || 600;
        var oFlushDist = (bwWall.thickness || 150) / 2 + oD / 2;

        if (Math.abs(oPerp - oFlushDist) > Math.max(fD, oD, 300)) continue;

        var oIsCivilOrPanel = oFn.category === 'wall_paneling' ||
          (oFn.name && /ledge|rcc|civil|panel|column|pillar|post|structural/i.test(oFn.name)) ||
          (oFn.id && /ledge|rcc|civil|column|pillar|post|structural/i.test(oFn.id)) ||
          (oFn.catalogItemId && /ledge|rcc|civil|panel/i.test(oFn.catalogItemId));
        if (oIsCivilOrPanel) continue; // Existing ledges and wall paneling do not push regular cabinets away!

        // Check elevation band collision:
        var isWallO = Core.isWallUnit ? Core.isWallUnit(oFn.category, oFn.name, oFn.code || oFn.catalogItemId, oFn.costCategory) : false;
        var isOpenBoxO = (oFn.name && /open[-_ ]*box/i.test(oFn.name)) || (oFn.id && /^ob-/i.test(oFn.id));
        var isSpiceRackO = !isOpenBoxO && ((oFn.name && /spice/i.test(oFn.name)) || (oFn.id && /^sr-/i.test(oFn.id)));
        var defElevO = isOpenBoxO ? 1500 : (isSpiceRackO ? 1350 : (isWallO ? 1500 : 0));
        var oElev = (oFn.elevation !== undefined && oFn.elevation !== null && oFn.elevation !== '') ?
          parseFloat(oFn.elevation) :
          ((oFn.pos && oFn.pos.z !== undefined && oFn.pos.z !== null && oFn.pos.z !== 0) ?
            parseFloat(oFn.pos.z) : defElevO);
        var oH = (oDims.H) ? parseFloat(oDims.H) : (isWallO ? 600 : 850);
        var oTop = oElev + oH;

        var differentBand = (fTop <= oElev + 5 || oTop <= fElev + 5);
        if (differentBand) continue; // Plumb stackable (e.g. wall cabinet above floor base cabinet), can share same wall T

        var oIsLCorner = !!(
          (oFn.unitConfig && (oFn.unitConfig.geometryType === 'l_shaped_corner' || oFn.unitConfig.unitType === 'fbcm' || oFn.unitConfig.unitType === 'wbcm' || (oFn.unitConfig.corner && oFn.unitConfig.corner.enabled))) ||
          oFn.catalogItemId === 'fbcm' || oFn.id === 'fbcm' || oFn.id === 'f_fbcm_1' || oFn.catalogItemId === 'fbcm-1500' ||
          (oFn.id && /fbcm|wbcm/i.test(oFn.id)) ||
          (oFn.catalogItemId && /fbcm|wbcm/i.test(oFn.catalogItemId)) ||
          (oFn.code && /fbcm|wbcm/i.test(oFn.code)) ||
          (oFn.name && /l[-_ ]*shaped.*corner|\bwbcm\b/i.test(oFn.name))
        );

        if (oIsLCorner) {
          var ocW = (oFn.unitConfig && oFn.unitConfig.corner && oFn.unitConfig.corner.legW) || oDims.W || 900;
          var ocD = (oFn.unitConfig && oFn.unitConfig.corner && oFn.unitConfig.corner.legD) || oDims.W || 900;
          var ocDepth = (oFn.unitConfig && oFn.unitConfig.corner && oFn.unitConfig.corner.depth) || oDims.D || 560;
          var oRotL = oFn.rotY || 0;
          var ou = { x: Math.cos(oRotL), y: Math.sin(oRotL) };
          var ov = { x: -Math.sin(oRotL), y: Math.cos(oRotL) };
          var cCornerPt = {
            x: oFn.pos.x + (ocW / 2) * ou.x - (ocD / 2) * ov.x,
            y: oFn.pos.y + (ocW / 2) * ou.y - (ocD / 2) * ov.y
          };
          var tCorner = (cCornerPt.x - bwWall.start.x) * bwDir.x + (cCornerPt.y - bwWall.start.y) * bwDir.y;

          var arm1Dir = { x: -ou.x, y: -ou.y };
          var dotArm1 = arm1Dir.x * bwDir.x + arm1Dir.y * bwDir.y;
          if (Math.abs(dotArm1) > 0.7) {
            var tArm1End = tCorner + dotArm1 * ocW;
            occupiedIntervals.push({
              start: Math.min(tCorner, tArm1End),
              end: Math.max(tCorner, tArm1End),
              center: (tCorner + tArm1End) / 2,
              unit: oFn
            });
            continue;
          }

          var arm2Dir = { x: ov.x, y: ov.y };
          var dotArm2 = arm2Dir.x * bwDir.x + arm2Dir.y * bwDir.y;
          if (Math.abs(dotArm2) > 0.7) {
            var tArm2End = tCorner + dotArm2 * ocD;
            occupiedIntervals.push({
              start: Math.min(tCorner, tArm2End),
              end: Math.max(tCorner, tArm2End),
              center: (tCorner + tArm2End) / 2,
              unit: oFn
            });
            continue;
          }
        }

        occupiedIntervals.push({
          start: oT - oW / 2,
          end: oT + oW / 2,
          center: oT,
          halfW: oW / 2,
          unit: oFn
        });
      }

      // If candidate overlaps any occupied interval, push it flush to the nearest edge
      // Disabled in Free placement / Free snap modes so units stay strictly where the user puts them
      if (!isCivilOrPanel && !isFreeMode && !isFreeSnapMode) {
        var origCandT = candT;
        var didShift = false;
        var shiftedAgainst = null;
        for (var iter = 0; iter < 4; iter++) {
          var collided = false;
          for (var oii = 0; oii < occupiedIntervals.length; oii++) {
            var occ = occupiedIntervals[oii];
            var myStart = candT - halfActiveW;
            var myEnd = candT + halfActiveW;
            // Check direct physical overlap with 1mm tolerance
            if (myStart < occ.end - 1 && myEnd > occ.start + 1) {
              collided = true;
              didShift = true;
              shiftedAgainst = occ;
              var pushPosT = occ.end + halfActiveW;
              var pushNegT = occ.start - halfActiveW;
              var posFits = (effSpanLen < fW) || (pushPosT >= tMin - 1 && pushPosT <= tMax + 1);
              var negFits = (effSpanLen < fW) || (pushNegT >= tMin - 1 && pushNegT <= tMax + 1);
              if (candT >= occ.center) {
                candT = (posFits || !negFits) ? pushPosT : pushNegT;
              } else {
                candT = (negFits || !posFits) ? pushNegT : pushPosT;
              }
            } else {
              // Gentle magnetic side-by-side snap when within 35mm contact zone
              var dFlushRight = Math.abs(candT - (occ.end + halfActiveW));
              var dFlushLeft = Math.abs(candT - (occ.start - halfActiveW));
              if (dFlushRight < 35 && dFlushRight < dFlushLeft) {
                candT = occ.end + halfActiveW;
                didShift = true;
                shiftedAgainst = occ;
              } else if (dFlushLeft < 35) {
                candT = occ.start - halfActiveW;
                didShift = true;
                shiftedAgainst = occ;
              }
            }
          }
          // Clamp within clear physical wall / joint inner corner bounds
          if (effSpanLen >= fW && !bestWallSnap.isExactOffset) {
            candT = Math.max(tMin, Math.min(tMax, candT));
          }
          if (!collided) break;
        }
      } else if (!isCivilOrPanel && !isFreeMode && isFreeSnapMode && !bestWallSnap.isExactOffset && !isDecorF) {
        // In Snap: Free on a wall: prevent sticking through perpendicular walls at wall joints/corners,
        // AND allow placing/kissing cleanly right next to adjacent units on that same wall without overlap or tiny gaps
        var freeOrigT = candT;
        for (var fIter = 0; fIter < 3; fIter++) {
          var freeCollided = false;
          for (var foii = 0; foii < occupiedIntervals.length; foii++) {
            var fOcc = occupiedIntervals[foii];
            if (!fOcc || !fOcc.unit) continue; // Free mode keeps free placement around openings unless Auto/Wall is active
            var fMyStart = candT - halfActiveW;
            var fMyEnd = candT + halfActiveW;
            if (!isDraggingExisting && fMyStart < fOcc.end - 1 && fMyEnd > fOcc.start + 1) {
              freeCollided = true;
              didShift = true;
              shiftedAgainst = fOcc;
              var fPushPos = fOcc.end + halfActiveW;
              var fPushNeg = fOcc.start - halfActiveW;
              var fPosFits = (effSpanLen < fW) || (fPushPos >= tMin - 1 && fPushPos <= tMax + 1);
              var fNegFits = (effSpanLen < fW) || (fPushNeg >= tMin - 1 && fPushNeg <= tMax + 1);
              if (freeOrigT >= fOcc.center) {
                candT = (fPosFits || !fNegFits) ? fPushPos : fPushNeg;
              } else {
                candT = (fNegFits || !fPosFits) ? fPushNeg : fPushPos;
              }
            } else {
              var dFreeRight = Math.abs(candT - (fOcc.end + halfActiveW));
              var dFreeLeft = Math.abs(candT - (fOcc.start - halfActiveW));
              if (dFreeRight < 22 && dFreeRight <= dFreeLeft) {
                candT = fOcc.end + halfActiveW;
                didShift = true;
                shiftedAgainst = fOcc;
              } else if (dFreeLeft < 22) {
                candT = fOcc.start - halfActiveW;
                didShift = true;
                shiftedAgainst = fOcc;
              }
            }
          }
          if (effSpanLen >= fW && (hasPerpStart || hasPerpEnd || didShift)) {
            candT = Math.max(tMin, Math.min(tMax, candT));
          }
          if (!freeCollided) break;
        }
      }

      var finalProj = {
        x: bwWall.start.x + candT * bwDir.x,
        y: bwWall.start.y + candT * bwDir.y
      };
      bestWallSnap.pos = {
        x: finalProj.x + bwNorm.x * bwFlush,
        y: finalProj.y + bwNorm.y * bwFlush
      };
      bestWallSnap.proj = finalProj;
      if (didShift) {
        if (shiftedAgainst && shiftedAgainst.isWindow) {
          bestWallSnap.badgeLabel = '✓ Snapped Flush to Window Frame';
        } else if (shiftedAgainst && shiftedAgainst.isDoor) {
          bestWallSnap.badgeLabel = '✓ Snapped Flush to Door Frame';
        } else {
          bestWallSnap.badgeLabel = '✓ Snapped Flush to Adjacent Unit';
        }
      }

      return bestWallSnap;
    }

    if (bestJoint) {
      return bestJoint;
    }

    if (isFreeSnapMode) {
      return { pos: pos, rotY: rotY, type: 'free_placement', badgeLabel: '🔓 Free Placement' };
    }

    // Units can be placed inside wall recesses, alcoves, and near RCC points without unwanted forced ejection
    return { pos: pos, rotY: rotY };
  };

  PlanEditor.prototype.handleFurnitureMouseDown = function (worldPt) {
    if (!this.furniturePreset) return;
    var clickPt = (this.furnitureSnapMode === 'free') ? worldPt : { x: Math.round(worldPt.x / 10) * 10, y: Math.round(worldPt.y / 10) * 10 };

    // Apply smart snapping (jointing to adjacent units or snatching to wall face)
    var snapRes = this.snapFurniture(this.furniturePreset, clickPt, this.furnitureRotY || 0);
    var finalPos = snapRes.pos;
    var finalRotY = snapRes.rotY !== undefined ? snapRes.rotY : (this.furnitureRotY || 0);

    var matchedRoomId = null;
    var rooms = this.project.plan.rooms || [];
    for (var r = 0; r < rooms.length; r++) {
      if (Core.Vec2.pointInPolygon(finalPos, rooms[r].polygon)) {
        matchedRoomId = rooms[r].id;
        break;
      }
    }

    var isDecorPreset = !!(
      this.furniturePreset.isDecor ||
      this.furniturePreset.excludeFromPricing ||
      this.furniturePreset.category === 'decor' ||
      this.furniturePreset.category === 'appliance_decor' ||
      this.furniturePreset.decorType
    );

    var isWall = (Core.isWallUnit) ?
      Core.isWallUnit(this.furniturePreset.category, this.furniturePreset.name, this.furniturePreset.code || this.furniturePreset.catalogItemId, this.furniturePreset.costCategory) :
      false;
    var catPlan = (this.furniturePreset.category || '').toLowerCase();
    var nmPlan = (this.furniturePreset.name || '').toLowerCase();
    var idPlan = (this.furniturePreset.id || '').toLowerCase();
    var cdPlan = (this.furniturePreset.code || '').toLowerCase();
    var isLoftPlan = (catPlan.indexOf('loft') !== -1 || nmPlan.indexOf('loft') !== -1 || idPlan.indexOf('loft') !== -1 || cdPlan.indexOf('loft') !== -1);
    var isSpicePlan = (catPlan.indexOf('spice') !== -1 || nmPlan.indexOf('spice') !== -1 || idPlan.indexOf('spice') !== -1 || idPlan.indexOf('sr-') === 0);
    var defPlanElev = isLoftPlan ? 2100 : (isSpicePlan ? 1350 : (isWall ? 1500 : 0));
    if (idPlan === 'wfm60-roll' || cdPlan === 'wfm60-roll' || /rolling\s*shutter/i.test(nmPlan) || (this.furniturePreset.unitConfig && (this.furniturePreset.unitConfig.isRollingShutter || this.furniturePreset.unitConfig.shutterType === 'rolling_shutter'))) defPlanElev = 820;
    else if (idPlan === 'ledge-std' || nmPlan === 'ledge' || idPlan.indexOf('ledge-std') !== -1) defPlanElev = 1200;
    else if (idPlan === 'ledge-ctop' || nmPlan.indexOf('ledge countertop') !== -1) defPlanElev = 820;
    else if (idPlan === 'ledge-vert' || nmPlan.indexOf('vertical ledge') !== -1) defPlanElev = 0;
    else if (idPlan === 'pnl-back' || nmPlan.indexOf('back panel') !== -1) defPlanElev = 300;
    else if (idPlan === 'pnl-wall' || nmPlan.indexOf('wall panel') !== -1 || catPlan === 'wall_paneling') defPlanElev = 0;
    else if (idPlan === 'bs-60' || nmPlan.indexOf('blank shutter') !== -1) defPlanElev = 0;

    var presetElev = (this.furniturePreset.elevation !== undefined && this.furniturePreset.elevation !== null && this.furniturePreset.elevation !== '') ?
      parseFloat(this.furniturePreset.elevation) : defPlanElev;

    // If placing decor or shelf/countertop ledge, auto-detect if cursor is over an underlying modular unit (countertop, table, shelf, ledge)
    var isLedgePreset = (idPlan === 'ledge-std' || idPlan === 'ledge-ctop' || nmPlan === 'ledge' || nmPlan.indexOf('ledge') !== -1);
    if (isDecorPreset || isLedgePreset) {
      var underUnit = null;
      var maxTopZ = 0;
      var allFurn = (this.project && this.project.plan && this.project.plan.furniture) || [];
      for (var fu = 0; fu < allFurn.length; fu++) {
        var oU = allFurn[fu];
        if (oU.isDecor || oU.category === 'decor' || oU.category === 'appliance_decor' || (oU.id && /ledge/i.test(oU.id))) continue;
        var polyU = Core.getFurniturePolygon(oU);
        if (Core.Vec2.pointInPolygon(finalPos, polyU)) {
          var topZ = (oU.elevation !== undefined && oU.elevation !== null ? parseFloat(oU.elevation) : 0) +
            (oU.dimensions && oU.dimensions.H ? parseFloat(oU.dimensions.H) : 850);
          if (topZ >= maxTopZ) {
            maxTopZ = topZ;
            underUnit = oU;
          }
        }
      }
      if (underUnit && maxTopZ > 0) {
        if (idPlan === 'ledge-std' || nmPlan === 'ledge') {
          presetElev = maxTopZ + 350;
        } else if (idPlan === 'ledge-ctop') {
          presetElev = maxTopZ;
        } else {
          presetElev = maxTopZ;
        }
      }
    }

    var furnId = (Core.uid ? Core.uid('furn') : ('furn_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 5)));
    var furn = Core.createFurniturePlacement({
      id: furnId,
      catalogItemId: this.furniturePreset.catalogItemId || this.furniturePreset.id || this.furniturePreset.code,
      modelType: this.furniturePreset.modelType,
      name: this.furniturePreset.name,
      category: this.furniturePreset.category || (isDecorPreset ? 'decor' : 'wardrobe'),
      code: this.furniturePreset.code,
      costCategory: this.furniturePreset.costCategory,
      roomId: matchedRoomId,
      elevation: presetElev,
      pos: { x: finalPos.x, y: finalPos.y, z: presetElev },
      rotY: finalRotY,
      dimensions: Object.assign({}, this.furniturePreset.dimensions),
      unitConfig: Object.assign({}, this.furniturePreset.unitConfig || {}),
      isDecor: isDecorPreset,
      isParametric: !!this.furniturePreset.isParametric,
      parametricType: this.furniturePreset.parametricType || (this.furniturePreset.isParametric ? (this.furniturePreset.slug || this.furniturePreset.id) : null),
      excludeFromPricing: isDecorPreset,
      decorType: this.furniturePreset.decorType || null,
      modelUrl: this.furniturePreset.modelUrl || null,
      thumbnailUrl: this.furniturePreset.thumbnailUrl || null,
      modelFormat: this.furniturePreset.modelFormat || null,
      slug: this.furniturePreset.slug || null
    });

    this.project.plan.furniture.push(furn);
    this.pushHistory('Place ' + furn.name, furn);
    if (this.placeNextMode) {
      // Place next keeps the same cabinet ready after each placement for rapid continuous runs
      this.selected = [{ type: 'furniture', id: furn.id }];
      this.onSelectionChange(this.selected);
      if (typeof window !== 'undefined' && typeof window.toast === 'function') {
        window.toast('✓ Placed ' + furn.name + ' (Place Next ready)');
      }
    } else {
      if (typeof this.setTool === 'function') this.setTool('select');
      else this.activeTool = 'select';
      this.selected = [{ type: 'furniture', id: furn.id }];
      this.onSelectionChange(this.selected);
    }
    this.render();
  };

  PlanEditor.prototype.handleSplitMouseDown = function (worldPt) {
    var near = this.findNearestWall(worldPt, 250);
    if (near) {
      var res = Core.splitWall(this.project, near.wall.id, near.proj.pt);
      if (res) {
        this.pushHistory('Split Wall');
        this.render();
      }
    }
  };

  PlanEditor.prototype.handleCalibrateMouseDown = function (worldPt) {
    if (!this.underlay || !this.underlay.img) {
      this.activeTool = 'select';
      this.render();
      return;
    }
    this.underlay.calibPoints = this.underlay.calibPoints || [];

    // Strict orthogonal constraint: straight only, no angle tilt!
    if (this.underlay.calibPoints.length === 1) {
      var p1 = this.underlay.calibPoints[0];
      if (Math.abs(worldPt.x - p1.x) >= Math.abs(worldPt.y - p1.y)) {
        worldPt = { x: worldPt.x, y: p1.y };
      } else {
        worldPt = { x: p1.x, y: worldPt.y };
      }
    }

    this.underlay.calibPoints.push(Vec2.clone(worldPt));

    if (this.underlay.calibPoints.length === 2) {
      var p1 = this.underlay.calibPoints[0];
      var p2 = this.underlay.calibPoints[1];
      var worldDist = Vec2.dist(p1, p2);
      var pixelDist = Math.max(1, Math.round(worldDist / this.underlay.scale));
      if (typeof this.onCalibrateRequest === 'function') {
        this.onCalibrateRequest(pixelDist, worldDist);
      }
    }
    this.render();
  };

  PlanEditor.prototype.handleDimensionMouseDown = function (worldPt) {
    var snapped = this.snapPoint(worldPt);
    var pt = snapped.pt;

    if (!this.dimensionStart) {
      this.dimensionStart = { x: pt.x, y: pt.y };
      this.lastTapeMeasure = null;
      this.render();
      return;
    }

    var p1 = this.dimensionStart;
    var dx = pt.x - p1.x;
    var dy = pt.y - p1.y;
    // Strictly straight tape: locks to horizontal or vertical dominant axis
    var isHoriz = Math.abs(dx) >= Math.abs(dy);
    var p2 = {
      x: isHoriz ? pt.x : p1.x,
      y: isHoriz ? p1.y : pt.y
    };
    var dist = Math.round(isHoriz ? Math.abs(pt.x - p1.x) : Math.abs(pt.y - p1.y));

    if (dist >= 10) {
      var dimsFmt = this.formatAllDims(dist);
      var msg = '📏 Tape: ' + dimsFmt.combined;
      if (typeof window !== 'undefined' && typeof window.toast === 'function') {
        window.toast(msg);
      } else if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
        window.showToast(msg);
      }
      this.lastTapeMeasure = {
        p1: p1,
        p2: p2,
        distMm: dist,
        dimsFmt: dimsFmt,
        timestamp: Date.now()
      };
    }

    // Ephemeral tape measure: does NOT mark persistent dimension lines on 2D floor plan!
    this.dimensionStart = null;
    this.render();
  };

  PlanEditor.prototype.isPointOnWallBand = function (worldPt) {
    var walls = (this.project && this.project.plan && this.project.plan.walls) || [];
    for (var wi = 0; wi < walls.length; wi++) {
      var w = walls[wi];
      if (!w || !w.start || !w.end || w.isDivider || w.thickness === 0) continue;
      var proj = Vec2.projectOnSegment(worldPt, w.start, w.end);
      if (proj.t >= -0.01 && proj.t <= 1.01) {
        var halfT = (w.thickness || 150) * 0.5 + 6;
        if (proj.dist <= halfT) return true;
      }
    }
    return false;
  };

  PlanEditor.prototype.findDadoHandleAt = function (mouseScreen) {
    var walls = (this.project && this.project.plan && this.project.plan.walls) || [];
    var best = null;
    var bestDist = 14;
    for (var wi = 0; wi < walls.length; wi++) {
      var wItem = walls[wi];
      if (!wItem || wItem.isDivider || wItem.thickness === 0) continue;
      if (!wItem.dadoTile && (!wItem.dadoSegments || wItem.dadoSegments.length === 0)) continue;
      var wLen = Core.wallLength(wItem);
      if (wLen < 50) continue;
      var wDir = Core.wallDirection(wItem);
      var segs = (wItem.dadoSegments && wItem.dadoSegments.length > 0)
        ? wItem.dadoSegments
        : [{ startOffset: 0, endOffset: wLen }];
      for (var si = 0; si < segs.length; si++) {
        var seg = segs[si];
        var sOff = Math.max(0, seg.startOffset || 0);
        var eOff = Math.min(wLen, seg.endOffset !== undefined ? seg.endOffset : wLen);
        var pS = this.worldToScreen({ x: wItem.start.x + wDir.x * sOff, y: wItem.start.y + wDir.y * sOff });
        var pE = this.worldToScreen({ x: wItem.start.x + wDir.x * eOff, y: wItem.start.y + wDir.y * eOff });
        var dS = Math.hypot(mouseScreen.x - pS.x, mouseScreen.y - pS.y);
        if (dS <= bestDist) {
          bestDist = dS;
          best = { wall: wItem, segIndex: si, end: 'start', wLen: wLen };
        }
        var dE = Math.hypot(mouseScreen.x - pE.x, mouseScreen.y - pE.y);
        if (dE <= bestDist) {
          bestDist = dE;
          best = { wall: wItem, segIndex: si, end: 'end', wLen: wLen };
        }
      }
    }
    return best;
  };

  PlanEditor.prototype.handleDadoMouseDown = function (worldPt) {
    var near = this.findNearestWall(worldPt, 400);
    if (!near) {
      if (typeof window.toast === 'function') {
        window.toast('ℹ Click or drag along a wall to draw Dado Tile (Backsplash)');
      }
      return;
    }
    var w = near.wall;
    if (w.isDivider) {
      if (typeof window.toast === 'function') {
        window.toast('⚠ Dado Tiles cannot be placed on room dividers');
      }
      return;
    }

    if (!this.dadoDrawStart) {
      // First click: record start point on this wall
      this.dadoDrawStart = {
        wallId: w.id,
        pt: Vec2.clone(near.proj.pt),
        t: near.proj.t
      };
      this.render();
      if (typeof window.toast === 'function') {
        window.toast('🧱 Dado Tile start set. Click another point on this wall to draw segment, or click same spot for full wall (drag green dots anytime to resize).');
      }
      return;
    }

    // Second click
    var startInfo = this.dadoDrawStart;
    this.dadoDrawStart = null;
    var wLen = Core.wallLength(w);

    if (startInfo.wallId === w.id) {
      var t1 = Math.min(startInfo.t, near.proj.t);
      var t2 = Math.max(startInfo.t, near.proj.t);
      var spanMm = (t2 - t1) * wLen;

      if (spanMm < 150) {
        // Clicked nearly same point: toggle whole wall with explicit segment so handles appear!
        w.dadoTile = !w.dadoTile;
        if (w.dadoTile) {
          w.dadoSegments = [{ startOffset: 0, endOffset: Math.round(wLen) }];
        } else {
          delete w.dadoSegments;
        }
        var msg = w.dadoTile ? '🧱 Dado Tile added (drag green handles or use Inspector to adjust length)' : '🧱 Dado Tile removed from wall';
        if (typeof window.toast === 'function') window.toast(msg);
      } else {
        // Applied custom length segment
        w.dadoTile = true;
        var sOffset = Math.round((t1 * wLen) / 50) * 50;
        var eOffset = Math.min(Math.round(wLen), Math.max(sOffset + 100, Math.round((t2 * wLen) / 50) * 50));
        w.dadoSegments = [{ startOffset: sOffset, endOffset: eOffset }];
        if (typeof window.toast === 'function') {
          window.toast('🧱 Dado Tile drawn: ' + Math.round(eOffset - sOffset) + ' mm on wall');
        }
      }
    } else {
      // Clicked a different wall: toggle that different wall with explicit full segment
      w.dadoTile = !w.dadoTile;
      if (w.dadoTile) {
        w.dadoSegments = [{ startOffset: 0, endOffset: Math.round(wLen) }];
      } else {
        delete w.dadoSegments;
      }
      if (typeof window.toast === 'function') {
        window.toast(w.dadoTile ? '🧱 Dado Tile added (drag green handles to resize)' : '🧱 Dado Tile removed from wall');
      }
    }

    this.selected = [{ type: 'wall', id: w.id }];
    this.onSelectionChange(this.selected);
    this.pushHistory('Draw Dado Tile');
    this.render();
    if (window.OrbixUI && window.OrbixUI.render3DHome) {
      window.OrbixUI.render3DHome(true);
    }
  };

  PlanEditor.prototype.getWall = function (id) {
    var walls = this.project.plan.walls;
    for (var i = 0; i < walls.length; i++) {
      if (walls[i].id === id) return walls[i];
    }
    return null;
  };

  PlanEditor.prototype.getFurniture = function (id) {
    var list = (this.project && this.project.plan && this.project.plan.furniture) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  };

  PlanEditor.prototype.copySelected = function () {
    if (!this.selected || this.selected.length === 0) return;
    this.clipboard = [];
    this.pasteCount = 0;
    for (var s = 0; s < this.selected.length; s++) {
      var item = this.selected[s];
      if (item.type === 'furniture') {
        var fn = this.getFurniture(item.id);
        if (fn) {
          this.clipboard.push({ type: 'furniture', data: JSON.parse(JSON.stringify(fn)) });
        }
      }
    }
  };

  PlanEditor.prototype.pasteClipboard = function () {
    if (!this.clipboard || this.clipboard.length === 0) return;
    this.pasteCount = (this.pasteCount || 0) + 1;
    var offsetDist = 120 * this.pasteCount;
    var newSelected = [];

    for (var i = 0; i < this.clipboard.length; i++) {
      var entry = this.clipboard[i];
      if (entry.type === 'furniture') {
        var orig = entry.data;
        var newId = 'furn_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 5);
        var newFurn = JSON.parse(JSON.stringify(orig));
        newFurn.id = newId;
        newFurn.name = (orig.name || 'Unit') + ' (Copy)';
        var isWall = (Core.isWallUnit) ?
          Core.isWallUnit(orig.category, orig.name, orig.code || orig.catalogItemId, orig.costCategory) :
          ((orig.category && orig.category.toLowerCase().indexOf('wall') !== -1) ||
            (orig.name && orig.name.toLowerCase().indexOf('wall') !== -1) ||
            /(^|\b|_|-)(wm|wcm)($|\b|_|-|\d+)/i.test(orig.name));
        var origElev = (orig.elevation !== undefined && orig.elevation !== null) ?
          orig.elevation : ((orig.pos && orig.pos.z !== 0) ? orig.pos.z : (isWall ? 1500 : 0));
        newFurn.elevation = origElev;
        newFurn.pos = {
          x: Math.round((orig.pos.x + offsetDist) / 50) * 50,
          y: Math.round((orig.pos.y + offsetDist) / 50) * 50,
          z: origElev
        };
        newFurn.shutterStates = orig.shutterStates ? orig.shutterStates.slice() : [];
        newFurn.drawerStates = orig.drawerStates ? orig.drawerStates.slice() : [];
        var rooms = (this.project && this.project.plan && this.project.plan.rooms) || [];
        for (var rm = 0; rm < rooms.length; rm++) {
          if (rooms[rm].polygon && Core.Vec2.pointInPolygon(newFurn.pos, rooms[rm].polygon)) {
            newFurn.roomId = rooms[rm].id;
            break;
          }
        }
        if (!this.project.plan.furniture) this.project.plan.furniture = [];
        this.project.plan.furniture.push(newFurn);
        newSelected.push({ type: 'furniture', id: newId });
      }
    }

    if (newSelected.length > 0) {
      var pastedItems = [];
      if (this.project && this.project.plan && this.project.plan.furniture) {
        newSelected.forEach(function (sIt) {
          var foundP = this.project.plan.furniture.find(function (pf) { return pf.id === sIt.id; });
          if (foundP) pastedItems.push(foundP);
        }, this);
      }
      this.selected = newSelected;
      this.pushHistory('Paste Object(s)', pastedItems.length ? { pastedFurn: pastedItems } : null);
      this.onSelectionChange(this.selected);
      this.render();
      if (typeof window !== 'undefined' && window.OrbixUI) {
        window.OrbixUI._studioUnitsDirty = true;
        if (pastedItems.length === 1 && pastedItems[0].id && typeof window.OrbixUI.render3DHome === 'function') {
          window.OrbixUI.render3DHome(true, undefined, pastedItems[0].id);
        }
      }
    }
  };

  PlanEditor.prototype.resize = function () {
    var dpr = Math.min(1.5, window.devicePixelRatio || 1);
    var cw = this.container ? this.container.clientWidth : 0;
    var ch = this.container ? this.container.clientHeight : 0;
    var isVisible = cw > 0 && ch > 0;
    var w = cw || 800;
    var h = ch || 600;
    var targetW = Math.round(w * dpr);
    var targetH = Math.round(h * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    if (this.ctx.setTransform) {
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    } else {
      this.ctx.scale(dpr, dpr);
    }
    this.width = w;
    this.height = h;
    if (isVisible && this._needsZoomFitOnShow) {
      this._needsZoomFitOnShow = false;
      this.zoomFit();
      return;
    }
    this.render();
  };

  PlanEditor.prototype.zoomIn = function () {
    var centerScreen = { x: this.width / 2, y: this.height / 2 };
    var worldBefore = this.screenToWorld(centerScreen);
    this.zoom = Math.min(10.0, this.zoom * 1.25);
    var screenAfter = this.worldToScreen(worldBefore);
    this.pan.x += (centerScreen.x - screenAfter.x);
    this.pan.y += (centerScreen.y - screenAfter.y);
    this.render();
  };

  PlanEditor.prototype.zoomOut = function () {
    var centerScreen = { x: this.width / 2, y: this.height / 2 };
    var worldBefore = this.screenToWorld(centerScreen);
    this.zoom = Math.max(0.01, this.zoom / 1.25);
    var screenAfter = this.worldToScreen(worldBefore);
    this.pan.x += (centerScreen.x - screenAfter.x);
    this.pan.y += (centerScreen.y - screenAfter.y);
    this.render();
  };

  // Center & fit entire plan in view
  PlanEditor.prototype.zoomFit = function () {
    if (!this.container || this.container.clientWidth === 0 || this.container.clientHeight === 0) {
      this._needsZoomFitOnShow = true;
    } else {
      this._needsZoomFitOnShow = false;
    }
    if (!this.width || !Number.isFinite(this.width)) this.width = (this.container && this.container.clientWidth) || 800;
    if (!this.height || !Number.isFinite(this.height)) this.height = (this.container && this.container.clientHeight) || 600;
    var walls = (this.project && this.project.plan && Array.isArray(this.project.plan.walls)) ? this.project.plan.walls : [];
    var boundsWalls = walls;
    if (!boundsWalls.length && this.project && this.project.plan && Array.isArray(this.project.plan.floors) && this.project.plan.floors.length > 1) {
      var baseFlId = (this.project.plan.floors[0] && this.project.plan.floors[0].id) || 'ground';
      if (this.project.plan.activeFloor !== baseFlId && this.project.plan.floorsData && this.project.plan.floorsData[baseFlId] && Array.isArray(this.project.plan.floorsData[baseFlId].walls)) {
        boundsWalls = this.project.plan.floorsData[baseFlId].walls;
      }
    }
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (var i = 0; i < boundsWalls.length; i++) {
      var w = boundsWalls[i];
      if (!w || !w.start || !w.end) continue;
        if (Number.isFinite(w.start.x) && Number.isFinite(w.start.y)) {
          minX = Math.min(minX, w.start.x);
          minY = Math.min(minY, w.start.y);
          maxX = Math.max(maxX, w.start.x);
          maxY = Math.max(maxY, w.start.y);
        }
        if (Number.isFinite(w.end.x) && Number.isFinite(w.end.y)) {
          minX = Math.min(minX, w.end.x);
          minY = Math.min(minY, w.end.y);
          maxX = Math.max(maxX, w.end.x);
          maxY = Math.max(maxY, w.end.y);
        }
      }
      if (!Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(minY) || !Number.isFinite(maxY)) {
        if (this.underlay && this.underlay.img) {
          var uW = (this.underlay.width || this.underlay.img.naturalWidth || 1000) * (this.underlay.scale || 10);
          var uH = (this.underlay.height || this.underlay.img.naturalHeight || 1000) * (this.underlay.scale || 10);
          var sX = (this.width - 120) / Math.max(100, uW);
          var sY = (this.height - 120) / Math.max(100, uH);
          this.zoom = Math.max(0.02, Math.min(0.8, Math.min(sX, sY)));
          this.pan.x = this.width / 2 - (this.underlay.x || 0) * this.zoom;
          this.pan.y = this.height / 2 - (this.underlay.y || 0) * this.zoom;
          this.render();
          return;
        }
        this.pan = { x: this.width / 2, y: this.height / 2 };
        this.zoom = 0.12;
        this.render();
        return;
      }
      var planW = Math.max(1000, maxX - minX + 1500);
      var planH = Math.max(1000, maxY - minY + 1500);
      var scaleX = this.width / planW;
      var scaleY = this.height / planH;
      var nextZoom = Math.max(0.04, Math.min(0.6, Math.min(scaleX, scaleY)));
      var nextPanX = this.width / 2 - ((minX + maxX) / 2) * nextZoom;
      var nextPanY = this.height / 2 - ((minY + maxY) / 2) * nextZoom;
      this.zoom = Number.isFinite(nextZoom) ? nextZoom : 0.12;
      this.pan.x = Number.isFinite(nextPanX) ? nextPanX : this.width / 2;
      this.pan.y = Number.isFinite(nextPanY) ? nextPanY : this.height / 2;
      this.render();
    };

    PlanEditor.prototype.requestRender = function () {
      var self = this;
      if (self._renderRafPending) return;
      self._renderRafPending = true;
      if (typeof requestAnimationFrame !== 'undefined') {
        requestAnimationFrame(function () {
          self._renderRafPending = false;
          self.render();
        });
      } else {
        self._renderRafPending = false;
        self.render();
      }
    };

    /* ─────────────────────────────────────────────────────────────────────────────
       2D Rendering Loop
       ───────────────────────────────────────────────────────────────────────────── */
    PlanEditor.prototype.render = function () {
      var ctx = this.ctx;
      var w = this.width || 800, h = this.height || 600;
      if (!Number.isFinite(this.zoom) || this.zoom <= 0 || !this.pan || !Number.isFinite(this.pan.x) || !Number.isFinite(this.pan.y)) {
        this.zoom = 0.12;
        this.pan = { x: w / 2, y: h / 2 };
      }
      if (this.project && !this.project.plan) {
        this.project.plan = { walls: [], openings: [], rooms: [], furniture: [] };
      }
      ctx.clearRect(0, 0, w, h);

      // Background paper
      ctx.fillStyle = '#FBFAF8';
      ctx.fillRect(0, 0, w, h);

      var safeDraw = function (editorCtx, fn) {
        if (typeof fn !== 'function') return;
        ctx.save();
        try {
          fn.call(editorCtx, ctx);
        } catch (drawErr) {
          if (typeof console !== 'undefined' && console.warn) {
            console.warn('[PlanEditor] Render pass error:', drawErr);
          }
        } finally {
          ctx.restore();
        }
      };

      // 0. Floor Plan Underlay Image (tracing overlay)
      safeDraw(this, this.renderUnderlay);

      // 1. Grid Lines
      safeDraw(this, this.renderGrid);

      // 2. Room floor fills & area tags
      safeDraw(this, this.renderRooms);

      // 3. Walls
      safeDraw(this, this.renderWalls);

      // 4. Openings (Doors & Windows)
      safeDraw(this, this.renderOpenings);

      // 4b. Architectural Segmented Dimensions & Witness Lines (A, B, 1, 2)
      safeDraw(this, this.renderAllWallDimensions);

      // 4c. Wall Corner Angles (90°, 45°, 135°, arbitrary)
      safeDraw(this, this.renderCornerAngles);

      // 5. Furniture Units (2D footprints)
      safeDraw(this, this.renderFurniture);

      // 5a. Staircases (Treads, Intermediate Landing, UP Arrow)
      safeDraw(this, this.renderStairs);

      // 5a-2. Architectural Placed Lights (Spot, Pendant, Linear LED, Wall Sconce)
      safeDraw(this, this.renderLights);

      // 5b. Placed CAD Dimension Lines (mm / cm / ft & in)
      safeDraw(this, this.renderDimensions);

      // 6. Active Tool / Drawing Preview
      safeDraw(this, this.renderPreview);

      // 7. Architectural North Arrow & Title Block (as in reference plan)
      safeDraw(this, this.renderTitleAndNorthArrow);

      // 8. Elevation Tier Filter Banner (when filtered to Floor, Wall, or Loft)
      safeDraw(this, this.renderTierFilterBanner);
    };

    PlanEditor.prototype.renderTitleAndNorthArrow = function (ctx) {
      var margin = 40;
      var x = this.width - margin - 45;
      var y = this.height - margin - 35;

      ctx.save();
      // 1. Authentic Architectural North Arrow Symbol (Circle + Directional Needle)
      var r = 16;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();

      // Crosshairs
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x - r - 4, y); ctx.lineTo(x + r + 4, y);
      ctx.moveTo(x, y - r - 4); ctx.lineTo(x, y + r + 4);
      ctx.stroke();

      // Half-filled Compass Needle
      ctx.beginPath();
      ctx.moveTo(x, y - r + 3);
      ctx.lineTo(x - 5, y + 3);
      ctx.lineTo(x, y - 2);
      ctx.closePath();
      ctx.fillStyle = '#0f172a';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(x, y - r + 3);
      ctx.lineTo(x + 5, y + 3);
      ctx.lineTo(x, y - 2);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.stroke();

      // Letter 'N'
      ctx.font = '700 12px "IBM Plex Sans", -apple-system, sans-serif';
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('N', x, y - r - 3);

      // 2. Title Block: GROUND FLOOR PLAN
      var titleText = 'GROUND FLOOR PLAN';
      ctx.font = '700 12px "IBM Plex Sans", -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(titleText, x, y + r + 6);

      ctx.restore();
    };

    PlanEditor.prototype.renderUnderlay = function (ctx) {
      if (!this.underlay || !this.underlay.img || !this.underlay.visible) return;
      var u = this.underlay;
      var wMm = (u.width || u.img.naturalWidth || 1000) * (u.scale || 10);
      var hMm = (u.height || u.img.naturalHeight || 1000) * (u.scale || 10);
      var halfWMm = wMm / 2;
      var halfHMm = hMm / 2;

      var topLeft = this.worldToScreen({ x: (u.x || 0) - halfWMm, y: (u.y || 0) - halfHMm });
      var wPx = wMm * this.zoom;
      var hPx = hMm * this.zoom;

      ctx.save();
      ctx.globalAlpha = (u.opacity !== undefined) ? u.opacity : 0.45;
      try {
        ctx.drawImage(u.img, topLeft.x, topLeft.y, wPx, hPx);
      } catch (e) { }

      var isMoving = (this.activeTool === 'move_underlay');
      if (isMoving) {
        // Prominent green/cyan dashed border and corner handles when moving blueprint
        ctx.strokeStyle = '#059669';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([8, 5]);
        ctx.strokeRect(topLeft.x, topLeft.y, wPx, hPx);
        ctx.setLineDash([]);

        // Corner handles
        var corners = [
          { x: topLeft.x, y: topLeft.y },
          { x: topLeft.x + wPx, y: topLeft.y },
          { x: topLeft.x + wPx, y: topLeft.y + hPx },
          { x: topLeft.x, y: topLeft.y + hPx }
        ];
        ctx.fillStyle = '#059669';
        corners.forEach(function (c) {
          ctx.fillRect(c.x - 5, c.y - 5, 10, 10);
        });

        // Top notification badge with live Straight Axis HUD indicator
        var badgeText = '✋ Straight Move Active: Dragging blueprint straight horizontal / vertical (Esc to finish)';
        if (this.dragState && this.dragState.type === 'move_underlay' && this.dragState.axis) {
          if (this.dragState.axis === 'X') {
            badgeText = '✋ Straight Horizontal ⟷ (Holding X axis · Shift for Free · Esc to finish)';
            // Draw subtle straight horizontal guideline
            ctx.save();
            ctx.strokeStyle = 'rgba(5, 150, 105, 0.6)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([6, 6]);
            var cyMid = topLeft.y + hPx / 2;
            ctx.beginPath();
            ctx.moveTo(-10000, cyMid);
            ctx.lineTo(10000, cyMid);
            ctx.stroke();
            ctx.restore();
          } else if (this.dragState.axis === 'Y') {
            badgeText = '✋ Straight Vertical ↕ (Holding Y axis · Shift for Free · Esc to finish)';
            // Draw subtle straight vertical guideline
            ctx.save();
            ctx.strokeStyle = 'rgba(5, 150, 105, 0.6)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([6, 6]);
            var cxMid = topLeft.x + wPx / 2;
            ctx.beginPath();
            ctx.moveTo(cxMid, -10000);
            ctx.lineTo(cxMid, 10000);
            ctx.stroke();
            ctx.restore();
          } else if (this.dragState.axis === 'FREE') {
            badgeText = '✋ Free Move (Shift/Ctrl held · Esc to finish)';
          }
        }
        ctx.font = '700 12px "IBM Plex Sans", sans-serif';
        var tw = ctx.measureText(badgeText).width;
        var bx = topLeft.x + wPx / 2;
        var by = Math.max(25, topLeft.y - 15);
        ctx.fillStyle = 'rgba(5, 150, 105, 0.95)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bx - tw / 2 - 12, by - 12, tw + 24, 24, 6);
        else ctx.rect(bx - tw / 2 - 12, by - 12, tw + 24, 24);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, bx, by);
      } else {
        // Subtle dashed blueprint boundary
        ctx.strokeStyle = 'rgba(27, 79, 114, 0.45)';
        ctx.lineWidth = 1;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(topLeft.x, topLeft.y, wPx, hPx);
      }
      ctx.restore();
    };

    PlanEditor.prototype.renderGrid = function (ctx) {
      var minorGridMm = 100;
      var majorGridMm = 1000;
      var minorPx = minorGridMm * this.zoom;
      var majorPx = majorGridMm * this.zoom;

      if (majorPx < 20) return; // grid too dense, skip minor

      var startWorld = this.screenToWorld({ x: 0, y: 0 });
      var endWorld = this.screenToWorld({ x: this.width, y: this.height });

      var xStart = Math.floor(startWorld.x / majorGridMm) * majorGridMm;
      var yStart = Math.floor(startWorld.y / majorGridMm) * majorGridMm;

      // Draw Major Grid Lines
      ctx.strokeStyle = '#EAE7E1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (var x = xStart; x <= endWorld.x; x += majorGridMm) {
        var sX = this.worldToScreen({ x: x, y: 0 }).x;
        ctx.moveTo(sX, 0);
        ctx.lineTo(sX, this.height);
      }
      for (var y = yStart; y <= endWorld.y; y += majorGridMm) {
        var sY = this.worldToScreen({ x: 0, y: y }).y;
        ctx.moveTo(0, sY);
        ctx.lineTo(this.width, sY);
      }
      ctx.stroke();

      // Coordinate origin crosshair
      var origin = this.worldToScreen({ x: 0, y: 0 });
      ctx.strokeStyle = '#D6D2CB';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(origin.x - 15, origin.y); ctx.lineTo(origin.x + 15, origin.y);
      ctx.moveTo(origin.x, origin.y - 15); ctx.lineTo(origin.x, origin.y + 15);
      ctx.stroke();
    };

    PlanEditor.prototype.renderRooms = function (ctx) {
      var rooms = this.project.plan.rooms || [];
      for (var i = 0; i < rooms.length; i++) {
        var r = rooms[i];
        if (!r.polygon || r.polygon.length < 3) continue;

        var isSelected = this.isSelected('room', r.id);
        var rLower = (r.name || '').toLowerCase();
        var isBath = rLower.indexOf('toilet') !== -1 || rLower.indexOf('bath') !== -1 || rLower.indexOf('wc') !== -1;
        var isSitout = rLower.indexOf('sitout') !== -1 || rLower.indexOf('balcony') !== -1 || rLower.indexOf('deck') !== -1 || rLower.indexOf('foyer') !== -1;
        var isPooja = rLower.indexOf('pooja') !== -1 || rLower.indexOf('prayer') !== -1 || rLower.indexOf('mandir') !== -1;
        var isKitchen = rLower.indexOf('kitchen') !== -1 || rLower.indexOf('pantry') !== -1;

        // Authentic Architectural Floor Fills (matching reference CAD floor plan)
        var floorFill = isSelected ? 'rgba(37, 99, 235, 0.18)' :
          isBath ? 'rgba(224, 242, 254, 0.75)' :       // Sky cyan for toilets/baths
            isSitout ? 'rgba(241, 245, 249, 0.85)' :     // Slate stone for sitouts
              isPooja ? 'rgba(254, 243, 199, 0.75)' :      // Sacred amber cream for pooja
                isKitchen ? 'rgba(255, 251, 235, 0.75)' :    // Warm ivory for kitchens
                  'rgba(248, 250, 252, 0.75)';                // Crisp off-white for bedrooms/living

        var strokeBorder = isSelected ? '#2563eb' :
          isBath ? 'rgba(56, 189, 248, 0.4)' :
            isPooja ? 'rgba(245, 158, 11, 0.4)' :
              'rgba(203, 213, 225, 0.45)';

        ctx.fillStyle = floorFill;
        ctx.beginPath();
        var p0 = this.worldToScreen(r.polygon[0]);
        ctx.moveTo(p0.x, p0.y);
        for (var j = 1; j < r.polygon.length; j++) {
          var pj = this.worldToScreen(r.polygon[j]);
          ctx.lineTo(pj.x, pj.y);
        }
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = strokeBorder;
        ctx.lineWidth = isSelected ? 2 : 1;
        if (isSelected) ctx.setLineDash([6, 4]);
        ctx.stroke();
        if (isSelected) ctx.setLineDash([]);

        // Compute bounding box dimensions (W x H)
        var rMinX = Infinity, rMaxX = -Infinity, rMinY = Infinity, rMaxY = -Infinity;
        for (var pi = 0; pi < r.polygon.length; pi++) {
          var ptV = r.polygon[pi];
          if (ptV.x < rMinX) rMinX = ptV.x;
          if (ptV.x > rMaxX) rMaxX = ptV.x;
          if (ptV.y < rMinY) rMinY = ptV.y;
          if (ptV.y > rMaxY) rMaxY = ptV.y;
        }
        var rwMm = Math.max(100, Math.round(rMaxX - rMinX));
        var rhMm = Math.max(100, Math.round(rMaxY - rMinY));

        // Room Center Label (guaranteed strictly within inner walls)
        var interiorPt = (Core.Vec2 && typeof Core.Vec2.interiorVisualCenter === 'function')
          ? Core.Vec2.interiorVisualCenter(r.polygon)
          : Core.Vec2.polygonCentroid(r.polygon);
        var cScreen = this.worldToScreen(interiorPt);

        var nameTxt = (r.name || ('Room ' + (i + 1))).toUpperCase();
        var dimTxt = (this.unitSystem === 'imperial')
          ? (this.formatDim(rwMm) + ' × ' + this.formatDim(rhMm))
          : ((rwMm / 1000).toFixed(1) + 'm × ' + (rhMm / 1000).toFixed(1) + 'm  ·  ' + (r.areaSqM || 0).toFixed(1) + ' m²');

        // Sleek architectural typography directly on floor with soft translucent halo pill
        ctx.font = '700 12.5px "IBM Plex Sans", -apple-system, sans-serif';
        var nw = ctx.measureText(nameTxt).width;
        ctx.font = '600 10.5px "IBM Plex Sans", monospace';
        var dw = ctx.measureText(dimTxt).width;
        var bw = Math.max(nw, dw) + 20;
        var bh = 36;

        ctx.fillStyle = isSelected ? '#1e3a8a' : 'rgba(255, 255, 255, 0.88)';
        ctx.strokeStyle = isSelected ? '#3b82f6' : 'rgba(203, 213, 225, 0.7)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(cScreen.x - bw / 2, cScreen.y - bh / 2, bw, bh, 4);
        else ctx.rect(cScreen.x - bw / 2, cScreen.y - bh / 2, bw, bh);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isSelected ? '#ffffff' : '#0f172a';
        ctx.font = '700 12px "IBM Plex Sans", -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(nameTxt, cScreen.x, cScreen.y - 7);

        ctx.fillStyle = isSelected ? '#93c5fd' : '#475569';
        ctx.font = '600 10px "IBM Plex Sans", monospace';
        ctx.fillText(dimTxt, cScreen.x, cScreen.y + 8);
      }
    };

    PlanEditor.prototype.renderWalls = function (ctx) {
      var walls = this.project.plan.walls || [];
      var self = this;

      // On upper floors, render Ground Floor walls faintly as a dashed architectural reference outline
      if (this.project && this.project.plan && Array.isArray(this.project.plan.floors) && this.project.plan.floors.length > 1) {
        var baseFlId = (this.project.plan.floors[0] && this.project.plan.floors[0].id) || 'ground';
        var curFlId = this.project.plan.activeFloor || baseFlId;
        var fdMap = this.project.plan.floorsData || {};
        if (curFlId !== baseFlId && fdMap[baseFlId] && Array.isArray(fdMap[baseFlId].walls) && fdMap[baseFlId].walls.length) {
          var baseWalls = fdMap[baseFlId].walls;
          ctx.save();
          ctx.strokeStyle = 'rgba(100, 116, 139, 0.36)';
          ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
          ctx.lineWidth = 1.25;
          ctx.setLineDash([7, 5]);
          for (var bi = 0; bi < baseWalls.length; bi++) {
            var bw = baseWalls[bi];
            if (!bw || bw.isDivider || bw.thickness === 0) continue;
            var bPoly = Core.wallPolygon(bw);
            if (!bPoly || bPoly.length < 4) continue;
            ctx.beginPath();
            var bp0 = this.worldToScreen(bPoly[0]);
            ctx.moveTo(bp0.x, bp0.y);
            for (var bp = 1; bp < bPoly.length; bp++) {
              var bpi = this.worldToScreen(bPoly[bp]);
              ctx.lineTo(bpi.x, bpi.y);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
          ctx.setLineDash([]);
          ctx.restore();
        }
      }

      // Helper: find connected walls at a point (ignores virtual room dividers)
      var getConnected = function (pt, excludeId) {
        var res = [];
        if (!pt) return res;
        for (var j = 0; j < walls.length; j++) {
          var ow = walls[j];
          if (!ow || ow.id === excludeId) continue;
          if (ow.isDivider || ow.thickness === 0) continue;
          if (ow.start && Vec2.dist(pt, ow.start) < 60) res.push({ wall: ow, endpoint: 'start', pt: ow.start });
          else if (ow.end && Vec2.dist(pt, ow.end) < 60) res.push({ wall: ow, endpoint: 'end', pt: ow.end });
        }
        return res;
      };

      // ── PASS 1: Fill all wall polygons and corner junction quads (Architectural Slate Poche) ──
      for (var i = 0; i < walls.length; i++) {
        var w = walls[i];
        if (w.isDivider || w.thickness === 0) continue;
        var isSelected = this.isSelected('wall', w.id);
        var poly = Core.wallPolygon(w);
        if (!poly || poly.length < 4) continue;

        // Wall Color / Wallpaper Fill in 2D Blueprint
        var wallFillColor = isSelected ? '#2563eb' : (w.paintColor || '#8A735C');
        if (!isSelected && w.wallpaper && w.wallpaper !== 'none') {
          if (w.wallpaper === 'floral_blush') wallFillColor = '#f472b6';
          else if (w.wallpaper === 'geometric_teal') wallFillColor = '#0d9488';
          else if (w.wallpaper === 'stripe_gold') wallFillColor = '#d97706';
          else if (w.wallpaper === 'herringbone_grey') wallFillColor = '#64748b';
          else if (w.wallpaper === 'damask_cream') wallFillColor = '#b45309';
          else if (w.wallpaper === 'tropical_leaf') wallFillColor = '#059669';
        }
        ctx.fillStyle = wallFillColor;
        ctx.beginPath();
        var sp0 = this.worldToScreen(poly[0]);
        ctx.moveTo(sp0.x, sp0.y);
        for (var p = 1; p < poly.length; p++) {
          var sp = this.worldToScreen(poly[p]);
          ctx.lineTo(sp.x, sp.y);
        }
        ctx.closePath();
        ctx.fill();

        // If wallpaper pattern is active, render a decorative center dashed line
        if (!isSelected && w.wallpaper && w.wallpaper !== 'none') {
          var spStart = this.worldToScreen(w.start);
          var spEnd = this.worldToScreen(w.end);
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
          ctx.lineWidth = Math.max(1, 2 * this.zoom);
          ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(spStart.x, spStart.y); ctx.lineTo(spEnd.x, spEnd.y); ctx.stroke();
          ctx.restore();
        }

        // Fill L-corner junction miter quads where two walls meet
        var startConns = getConnected(w.start, w.id);
        for (var sc = 0; sc < startConns.length; sc++) {
          var otherW = startConns[sc].wall;
          if (otherW.isDivider || otherW.thickness === 0) continue;
          var oPoly = Core.wallPolygon(otherW);
          if (!oPoly || oPoly.length < 4) continue;
          var halfTW = (w.thickness || 150) / 2;
          var halfTO = (otherW.thickness || 150) / 2;
          var junctionPoly = [
            poly[0], poly[3],
            startConns[sc].endpoint === 'start' ? oPoly[3] : oPoly[2],
            startConns[sc].endpoint === 'start' ? oPoly[0] : oPoly[1]
          ];
          ctx.beginPath();
          var j0 = this.worldToScreen(junctionPoly[0]);
          ctx.moveTo(j0.x, j0.y);
          for (var jp = 1; jp < junctionPoly.length; jp++) {
            var jPt = this.worldToScreen(junctionPoly[jp]);
            ctx.lineTo(jPt.x, jPt.y);
          }
          ctx.closePath();
          ctx.fill();
        }
      }

      // ── PASS 2: Stroke Wall Outlines (Crisp Architectural Contours) ──
      for (var k = 0; k < walls.length; k++) {
        var wk = walls[k];
        if (wk.isDivider || wk.thickness === 0) continue;
        var isSelK = this.isSelected('wall', wk.id);
        var polyK = Core.wallPolygon(wk);
        if (!polyK || polyK.length < 4) continue;
        var startConnsK = getConnected(wk.start, wk.id);
        var endConnsK = getConnected(wk.end, wk.id);

        ctx.strokeStyle = isSelK ? '#3b82f6' : '#5C4A38'; // Dark Beige Wall Outline
        ctx.lineWidth = isSelK ? 2.5 : 1.5;

        // Stroke Longitudinal Side 1 (p0 to p1)
        ctx.beginPath();
        var spK0 = this.worldToScreen(polyK[0]);
        var spK1 = this.worldToScreen(polyK[1]);
        ctx.moveTo(spK0.x, spK0.y);
        ctx.lineTo(spK1.x, spK1.y);
        ctx.stroke();

        // Stroke Longitudinal Side 2 (p2 to p3)
        ctx.beginPath();
        var spK2 = this.worldToScreen(polyK[2]);
        var spK3 = this.worldToScreen(polyK[3]);
        ctx.moveTo(spK2.x, spK2.y);
        ctx.lineTo(spK3.x, spK3.y);
        ctx.stroke();

        // End-Cap B (p1 to p2): ONLY stroke if this end is free/unconnected
        // If connected to another wall, suppressing the stroke links corners into a seamless L-joint!
        if (endConnsK.length === 0) {
          ctx.beginPath();
          ctx.moveTo(spK1.x, spK1.y);
          ctx.lineTo(spK2.x, spK2.y);
          ctx.stroke();
        } else {
          // Connect outer and inner corner lines across junction
          for (var ec = 0; ec < endConnsK.length; ec++) {
            var eW = endConnsK[ec].wall;
            if (!eW || eW.isDivider || eW.thickness === 0) continue;
            var ePoly = Core.wallPolygon(eW);
            if (!ePoly || ePoly.length < 4) continue;
            var eCornerA = (endConnsK[ec].endpoint === 'start') ? ePoly[0] : ePoly[1];
            var eCornerB = (endConnsK[ec].endpoint === 'start') ? ePoly[3] : ePoly[2];
            if (!eCornerA || !eCornerB) continue;

            // Connect closest outer pair and inner pair
            var d1 = Vec2.dist(polyK[1], eCornerA);
            var d2 = Vec2.dist(polyK[1], eCornerB);
            var pOuter = d1 < d2 ? eCornerA : eCornerB;
            var pInner = d1 < d2 ? eCornerB : eCornerA;

            ctx.beginPath();
            var spOuter = this.worldToScreen(pOuter);
            ctx.moveTo(spK1.x, spK1.y);
            ctx.lineTo(spOuter.x, spOuter.y);
            ctx.stroke();

            ctx.beginPath();
            var spInner = this.worldToScreen(pInner);
            ctx.moveTo(spK2.x, spK2.y);
            ctx.lineTo(spInner.x, spInner.y);
            ctx.stroke();
          }
        }

        // End-Cap A (p3 to p0): ONLY stroke if this start is free/unconnected
        if (startConnsK.length === 0) {
          ctx.beginPath();
          ctx.moveTo(spK3.x, spK3.y);
          ctx.lineTo(spK0.x, spK0.y);
          ctx.stroke();
        }

        // If selected or hovered, draw distance to parallel walls
        if (isSelK || (this.hoveredWallId === wk.id && (!this.selected || !this.selected.some(function (s) { return s.type === 'wall'; })))) {
          this.renderParallelWallDimensions(ctx, wk);
        }

        // If selected, draw handles at endpoints
        if (isSelK) {
          this.renderHandle(ctx, wk.start);
          this.renderHandle(ctx, wk.end);
        }
      }

      // ── PASS 3: Render Room Dividers (Architectural Dash-Dot Line with Purple Badges) ──
      for (var d = 0; d < walls.length; d++) {
        var div = walls[d];
        if (!div.isDivider) continue;
        var isDivSel = this.isSelected('wall', div.id);
        var pStart = this.worldToScreen(div.start);
        var pEnd = this.worldToScreen(div.end);

        ctx.save();
        if (isDivSel) {
          // Fast translucent halo stroke instead of slow software ctx.shadowBlur
          ctx.beginPath();
          ctx.strokeStyle = 'rgba(124, 58, 237, 0.25)';
          ctx.lineWidth = 8;
          ctx.moveTo(pStart.x, pStart.y);
          ctx.lineTo(pEnd.x, pEnd.y);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.setLineDash([8, 5, 2, 5]); // Architectural dash-dot standard
        ctx.strokeStyle = isDivSel ? '#6D28D9' : '#8B5CF6';
        ctx.lineWidth = isDivSel ? 3.5 : 2;
        ctx.moveTo(pStart.x, pStart.y);
        ctx.lineTo(pEnd.x, pEnd.y);
        ctx.stroke();

        // End-point circle nodes
        ctx.setLineDash([]);
        ctx.fillStyle = isDivSel ? '#6D28D9' : '#8B5CF6';
        ctx.beginPath();
        ctx.arc(pStart.x, pStart.y, isDivSel ? 4.5 : 3.5, 0, Math.PI * 2);
        ctx.arc(pEnd.x, pEnd.y, isDivSel ? 4.5 : 3.5, 0, Math.PI * 2);
        ctx.fill();

        // Midpoint badge "✂ ROOM DIVIDER" (rendered when selected or zoomed in)
        if (isDivSel || self.zoom >= 0.055) {
          var midX = (pStart.x + pEnd.x) / 2;
          var midY = (pStart.y + pEnd.y) / 2;
          var angle = Math.atan2(pEnd.y - pStart.y, pEnd.x - pStart.x);
          if (angle > Math.PI / 2 || angle < -Math.PI / 2) angle += Math.PI;

          ctx.translate(midX, midY);
          ctx.rotate(angle);
          var badgeText = '✂ ROOM DIVIDER';
          ctx.font = '700 9.5px "IBM Plex Sans", -apple-system, sans-serif';
          var tw = ctx.measureText(badgeText).width;
          ctx.fillStyle = isDivSel ? '#6D28D9' : 'rgba(109, 40, 217, 0.85)';
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(-tw / 2 - 7, -9, tw + 14, 18, 4);
          else ctx.rect(-tw / 2 - 7, -9, tw + 14, 18);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badgeText, 0, 0);
        }

        ctx.restore();

        // If selected, draw handles at endpoints
        if (isDivSel) {
          this.renderHandle(ctx, div.start);
          this.renderHandle(ctx, div.end);
        }
      }

      this.renderDadoTiles(ctx);
    };

    PlanEditor.prototype.renderDadoTiles = function (ctx) {
      var walls = (this.project && this.project.plan && this.project.plan.walls) || [];
      for (var wi = 0; wi < walls.length; wi++) {
        var wItem = walls[wi];
        if (!wItem || wItem.isDivider || wItem.thickness === 0) continue;
        if (!wItem.dadoTile && (!wItem.dadoSegments || wItem.dadoSegments.length === 0)) continue;

        var wLen = Core.wallLength(wItem);
        if (wLen < 50) continue;
        var wDir = Core.wallDirection(wItem);
        var wNorm = Core.wallNormal(wItem);
        var halfT = (wItem.thickness || 150) / 2.0;

        var segs = (wItem.dadoSegments && wItem.dadoSegments.length > 0)
          ? wItem.dadoSegments
          : [{ startOffset: 0, endOffset: wLen }];

        for (var si = 0; si < segs.length; si++) {
          var seg = segs[si];
          var sOff = Math.max(0, seg.startOffset || 0);
          var eOff = Math.min(wLen, seg.endOffset !== undefined ? seg.endOffset : wLen);
          if (eOff <= sOff + 30) continue;

          var segLen = eOff - sOff;
          var pStart = { x: wItem.start.x + wDir.x * sOff, y: wItem.start.y + wDir.y * sOff };
          var pEnd = { x: wItem.start.x + wDir.x * eOff, y: wItem.start.y + wDir.y * eOff };

          ctx.save();
          var sp1 = this.worldToScreen(pStart);
          var sp2 = this.worldToScreen(pEnd);

          ctx.strokeStyle = '#059669';
          ctx.lineWidth = Math.max(3, (wItem.thickness || 150) * this.zoom * 0.45);
          ctx.lineCap = 'square';
          ctx.beginPath();
          ctx.moveTo(sp1.x, sp1.y);
          ctx.lineTo(sp2.x, sp2.y);
          ctx.stroke();

          var tickStepMm = 250;
          var numTicks = Math.floor(segLen / tickStepMm);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
          ctx.lineWidth = 1.5;
          var tickArm = (halfT + 12) * this.zoom;
          for (var tk = 0; tk <= numTicks; tk++) {
            var curDist = sOff + tk * tickStepMm;
            var curPt = { x: wItem.start.x + wDir.x * curDist, y: wItem.start.y + wDir.y * curDist };
            var sCurPt = this.worldToScreen(curPt);
            ctx.beginPath();
            ctx.moveTo(sCurPt.x - wNorm.x * tickArm, sCurPt.y - wNorm.y * tickArm);
            ctx.lineTo(sCurPt.x + wNorm.x * tickArm, sCurPt.y + wNorm.y * tickArm);
            ctx.stroke();
          }

          var sMid = this.worldToScreen({ x: (pStart.x + pEnd.x) / 2, y: (pStart.y + pEnd.y) / 2 });
          var badgeText = '🧱 DADO TILE (' + Math.round(segLen) + ' mm)';
          ctx.font = '700 10px "IBM Plex Sans", -apple-system, sans-serif';
          var tw = ctx.measureText(badgeText).width;
          ctx.fillStyle = '#065F46';
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(sMid.x - tw / 2 - 6, sMid.y - 9, tw + 12, 18, 4);
          else ctx.rect(sMid.x - tw / 2 - 6, sMid.y - 9, tw + 12, 18);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badgeText, sMid.x, sMid.y);

          // Draw interactive Start / End resize grip handles along wall
          var isWallSelected = this.selected && this.selected.some(function (it) { return it.type === 'wall' && it.id === wItem.id; });
          var gripR = (isWallSelected || this.activeTool === 'dado') ? 7 : 5.5;
          var grips = [sp1, sp2];
          for (var gi = 0; gi < grips.length; gi++) {
            ctx.beginPath();
            ctx.arc(grips[gi].x, grips[gi].y, gripR, 0, Math.PI * 2);
            ctx.fillStyle = '#FFFFFF';
            ctx.fill();
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = '#059669';
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(grips[gi].x, grips[gi].y, 2.2, 0, Math.PI * 2);
            ctx.fillStyle = '#059669';
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // Live swipe preview while dragging dado tile along wall
      if (this.dragState && this.dragState.type === 'draw_dado_swipe' && this.dragState.hasMoved) {
        var swWall = this.dragState.wall;
        var swDir = Core.wallDirection(swWall);
        var pA = { x: swWall.start.x + swDir.x * this.dragState.startOffset, y: swWall.start.y + swDir.y * this.dragState.startOffset };
        var pB = { x: swWall.start.x + swDir.x * this.dragState.endOffset, y: swWall.start.y + swDir.y * this.dragState.endOffset };
        var sA = this.worldToScreen(pA);
        var sB = this.worldToScreen(pB);
        ctx.save();
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.75)';
        ctx.lineWidth = Math.max(4, (swWall.thickness || 150) * this.zoom * 0.5);
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(sA.x, sA.y);
        ctx.lineTo(sB.x, sB.y);
        ctx.stroke();
        ctx.setLineDash([]);
        var sMidP = { x: (sA.x + sB.x) / 2, y: (sA.y + sB.y) / 2 };
        var pvText = '🧱 ' + Math.round(this.dragState.endOffset - this.dragState.startOffset) + ' mm';
        ctx.font = '700 10px "IBM Plex Sans", -apple-system, sans-serif';
        var pw = ctx.measureText(pvText).width;
        ctx.fillStyle = '#047857';
        ctx.fillRect(sMidP.x - pw / 2 - 5, sMidP.y - 8, pw + 10, 16);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pvText, sMidP.x, sMidP.y);
        ctx.restore();
      }

      // First-click anchor marker in Dado tool
      if (this.dadoDrawStart && this.dadoDrawStart.pt) {
        var dsPt = this.worldToScreen(this.dadoDrawStart.pt);
        ctx.save();
        ctx.beginPath();
        ctx.arc(dsPt.x, dsPt.y, 7, 0, Math.PI * 2);
        ctx.fillStyle = '#10B981';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();
        ctx.restore();
      }
    };

    PlanEditor.prototype.renderLockBadge = function (ctx, w, cornerLabel) {
      var dir = Core.wallDirection(w);
      var baseNorm = Core.wallNormal(w);
      var halfT = (w.thickness || 150) / 2;

      // Detect exterior normal away from room interior so badge sits outside
      var extNorm = baseNorm;
      var rooms = (this.project && this.project.plan && this.project.plan.rooms) || [];
      if (rooms.length > 0) {
        var midW = { x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 };
        var testPos = { x: midW.x + baseNorm.x * 120, y: midW.y + baseNorm.y * 120 };
        var inside = false;
        for (var r = 0; r < rooms.length; r++) {
          if (rooms[r].polygon && Core.Vec2.pointInPolygon(testPos, rooms[r].polygon)) {
            inside = true;
            break;
          }
        }
        if (inside) extNorm = { x: -baseNorm.x, y: -baseNorm.y };
      }

      var isCornerA = (cornerLabel === 'A');
      var isLocked = isCornerA ? (w.startLocked !== false) : (w.endLocked !== false);
      var pt = isCornerA ? w.start : w.end;
      var alongSign = isCornerA ? -1 : 1;

      // Screen-space placement offset so badge stays readable and clear of vertex handle at any zoom
      var sPt = this.worldToScreen(pt);
      var badgeScreenX = sPt.x + extNorm.x * 32 + alongSign * dir.x * 12;
      var badgeScreenY = sPt.y + extNorm.y * 32 + alongSign * dir.y * 12;
      var badgeWorld = this.screenToWorld({ x: badgeScreenX, y: badgeScreenY });

      w._badgeBounds = w._badgeBounds || {};
      var isHovered = false;
      if (this.lastMouseScreen) {
        isHovered = (Math.hypot(this.lastMouseScreen.x - badgeScreenX, this.lastMouseScreen.y - badgeScreenY) < 24);
      }
      w._badgeBounds[cornerLabel] = {
        x: badgeScreenX,
        y: badgeScreenY,
        world: badgeWorld,
        r: 22,
        isLocked: isLocked,
        isHovered: isHovered
      };

      ctx.save();
      var bw = 46, bh = 24;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(badgeScreenX - bw / 2, badgeScreenY - bh / 2, bw, bh, 12);
      else ctx.rect(badgeScreenX - bw / 2, badgeScreenY - bh / 2, bw, bh);

      if (isHovered) {
        ctx.fillStyle = isLocked ? '#dbeafe' : '#ffe4e6';
        ctx.strokeStyle = isLocked ? '#1d4ed8' : '#be123c';
        ctx.lineWidth = 2;
      } else {
        ctx.fillStyle = isLocked ? '#ffffff' : '#fff1f2';
        ctx.strokeStyle = isLocked ? '#64748b' : '#f43f5e';
        ctx.lineWidth = 1.5;
      }
      ctx.fill();
      ctx.stroke();

      // Vector CAD Padlock at (badgeScreenX - 9, badgeScreenY)
      var lcx = badgeScreenX - 9;
      var lcy = badgeScreenY + 1;
      var bodyW = 11, bodyH = 8;
      var shackleW = 7, shackleH = 6;
      var lockStroke = isLocked ? (isHovered ? '#1d4ed8' : '#334155') : (isHovered ? '#be123c' : '#e11d48');
      var lockFill = isLocked ? (isHovered ? '#2563eb' : '#475569') : (isHovered ? '#dc2626' : '#ef4444');

      // Draw Shackle
      ctx.strokeStyle = lockStroke;
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (isLocked) {
        // Closed arched shackle
        var lx = lcx - shackleW / 2;
        var rx = lcx + shackleW / 2;
        var by = lcy - bodyH / 2;
        var ty = by - shackleH;
        ctx.moveTo(lx, by);
        ctx.lineTo(lx, ty + 3);
        ctx.arc(lcx, ty + 3, shackleW / 2, Math.PI, 0, false);
        ctx.lineTo(rx, by);
      } else {
        // Open shackle swinging open to the left (matching CAD reference)
        var rx2 = lcx + shackleW / 2;
        var by2 = lcy - bodyH / 2;
        var ty2 = by2 - shackleH - 1;
        ctx.moveTo(rx2, by2);
        ctx.lineTo(rx2, ty2 + 3);
        ctx.arc(lcx + 1.5, ty2 + 3, shackleW / 2, 0, Math.PI, true);
        ctx.lineTo(lcx - shackleW / 2 - 3, ty2);
      }
      ctx.stroke();

      // Draw Lock Body
      ctx.fillStyle = lockFill;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(lcx - bodyW / 2, lcy - bodyH / 2, bodyW, bodyH, 2);
      else ctx.rect(lcx - bodyW / 2, lcy - bodyH / 2, bodyW, bodyH);
      ctx.fill();

      // Keyhole
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(lcx, lcy - 1, 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(lcx - 0.5, lcy - 1, 1, 2.5);

      // Letter A or B
      ctx.font = '700 13px "IBM Plex Sans", -apple-system, sans-serif';
      ctx.fillStyle = isLocked ? (isHovered ? '#1d4ed8' : '#0f172a') : (isHovered ? '#be123c' : '#9f1239');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cornerLabel, badgeScreenX + 11, badgeScreenY);
      ctx.restore();
    };

    PlanEditor.prototype.renderParallelWallDimensions = function (ctx, w) {
      var allWalls = (this.project && this.project.plan && this.project.plan.walls) || [];
      if (allWalls.length < 2 || this.zoom < 0.03) return;

      var wDir = Core.wallDirection(w);
      var wNorm = Core.wallNormal(w);
      var wLen = Core.wallLength(w);
      var halfT = (w.thickness || 150) / 2;

      var candidatesPos = [];
      var candidatesNeg = [];

      for (var i = 0; i < allWalls.length; i++) {
        var ow = allWalls[i];
        if (ow.id === w.id) continue;

        var owDir = Core.wallDirection(ow);
        // Parallel cross product check
        var cross = Math.abs(wDir.x * owDir.y - wDir.y * owDir.x);
        if (cross > 0.08) continue;

        // Project ow onto wDir
        var tStart = (ow.start.x - w.start.x) * wDir.x + (ow.start.y - w.start.y) * wDir.y;
        var tEnd = (ow.end.x - w.start.x) * wDir.x + (ow.end.y - w.start.y) * wDir.y;
        var tMin = Math.min(tStart, tEnd);
        var tMax = Math.max(tStart, tEnd);

        var overlapStart = Math.max(0, tMin);
        var overlapEnd = Math.min(wLen, tMax);
        if (overlapEnd - overlapStart < 80) continue;

        // Perpendicular signed distance
        var perp = (ow.start.x - w.start.x) * wNorm.x + (ow.start.y - w.start.y) * wNorm.y;
        if (Math.abs(perp) < 25) continue;

        var owHalfT = (ow.thickness || 150) / 2;
        var clearDist = Math.abs(perp) - halfT - owHalfT;
        if (clearDist < 10) continue;

        var item = {
          wall: ow,
          perp: perp,
          clearDist: clearDist,
          overlapStart: overlapStart,
          overlapEnd: overlapEnd
        };

        if (perp > 0) candidatesPos.push(item);
        else candidatesNeg.push(item);
      }

      var targets = [];
      if (candidatesPos.length > 0) {
        candidatesPos.sort(function (a, b) { return a.clearDist - b.clearDist; });
        targets.push(candidatesPos[0]);
      }
      if (candidatesNeg.length > 0) {
        candidatesNeg.sort(function (a, b) { return a.clearDist - b.clearDist; });
        targets.push(candidatesNeg[0]);
      }

      for (var t = 0; t < targets.length; t++) {
        var cand = targets[t];
        var sideSign = cand.perp > 0 ? 1 : -1;
        var midT = (cand.overlapStart + cand.overlapEnd) / 2;

        var pStartWorld = {
          x: w.start.x + wDir.x * midT + wNorm.x * (sideSign * halfT),
          y: w.start.y + wDir.y * midT + wNorm.y * (sideSign * halfT)
        };
        var pEndWorld = {
          x: pStartWorld.x + wNorm.x * (sideSign * cand.clearDist),
          y: pStartWorld.y + wNorm.y * (sideSign * cand.clearDist)
        };

        var sStart = this.worldToScreen(pStartWorld);
        var sEnd = this.worldToScreen(pEndWorld);

        ctx.save();
        // Perpendicular dimension line
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sStart.x, sStart.y);
        ctx.lineTo(sEnd.x, sEnd.y);
        ctx.stroke();

        // Circular terminal dots on wall faces
        ctx.fillStyle = '#1d4ed8';
        ctx.beginPath();
        ctx.arc(sStart.x, sStart.y, 4, 0, Math.PI * 2);
        ctx.arc(sEnd.x, sEnd.y, 4, 0, Math.PI * 2);
        ctx.fill();

        // Dimension text pill
        var midScreen = { x: (sStart.x + sEnd.x) / 2, y: (sStart.y + sEnd.y) / 2 };
        var distText = Math.round(cand.clearDist).toString();
        var angle = Math.atan2(sEnd.y - sStart.y, sEnd.x - sStart.x);
        if (angle > Math.PI / 2) angle -= Math.PI;
        else if (angle < -Math.PI / 2) angle += Math.PI;

        ctx.translate(midScreen.x, midScreen.y);
        ctx.rotate(angle);
        ctx.font = '700 12px "IBM Plex Mono", monospace';
        var tw = ctx.measureText(distText).width;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(-tw / 2 - 5, -9, tw + 10, 18);
        ctx.fillStyle = '#1d4ed8';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(distText, 0, 0);
        ctx.restore();
      }
    };

    PlanEditor.prototype.renderCornerAngles = function (ctx) {
      var walls = (this.project && this.project.plan && this.project.plan.walls) || [];
      if (walls.length < 2 || this.zoom < 0.03) return;

      // Only render corner angle arcs when actively drawing walls or when a wall is selected or hovered
      var isDrawingWall = (this.activeTool === 'wall' || this.isDrawing || !!this.wallChainStart);
      var isAnyWallSelected = (this.selected && this.selected.some(function (s) { return s.type === 'wall'; }));
      var isWallHovered = !!this.hoveredWallId;
      if (!isDrawingWall && !isAnyWallSelected && !isWallHovered) return;

      var joints = [];
      for (var i = 0; i < walls.length; i++) {
        var w = walls[i];
        var ends = [w.start, w.end];
        for (var e = 0; e < 2; e++) {
          var pt = ends[e];
          var found = null;
          for (var j = 0; j < joints.length; j++) {
            if (Vec2.dist(pt, joints[j].pt) < 30) {
              found = joints[j];
              break;
            }
          }
          if (!found) {
            found = { pt: pt, walls: [] };
            joints.push(found);
          }
          if (found.walls.indexOf(w) === -1) {
            found.walls.push(w);
          }
        }
      }

      for (var k = 0; k < joints.length; k++) {
        var jnt = joints[k];
        if (jnt.walls.length >= 2) {
          for (var a = 0; a < jnt.walls.length; a++) {
            for (var b = a + 1; b < jnt.walls.length; b++) {
              var w1 = jnt.walls[a];
              var w2 = jnt.walls[b];
              var deg = Core.calculateCornerAngle(w1, w2, jnt.pt);
              if (deg >= 20 && deg <= 165) {
                this.renderCornerAngleBadge(ctx, w1, w2, jnt.pt, deg);
              }
            }
          }
        }
      }
    };

    PlanEditor.prototype.renderCornerAngleBadge = function (ctx, w1, w2, jointPt, deg) {
      var sJnt = this.worldToScreen(jointPt);

      var d1s = Vec2.dist(w1.start, jointPt);
      var p1 = d1s < 25 ? w1.end : w1.start;
      var v1 = { x: p1.x - jointPt.x, y: p1.y - jointPt.y };
      var l1 = Math.hypot(v1.x, v1.y) || 1;
      v1.x /= l1; v1.y /= l1;

      var d2s = Vec2.dist(w2.start, jointPt);
      var p2 = d2s < 25 ? w2.end : w2.start;
      var v2 = { x: p2.x - jointPt.x, y: p2.y - jointPt.y };
      var l2 = Math.hypot(v2.x, v2.y) || 1;
      v2.x /= l2; v2.y /= l2;

      var a1 = Math.atan2(v1.y, v1.x);
      var a2 = Math.atan2(v2.y, v2.x);

      var midV = { x: v1.x + v2.x, y: v1.y + v2.y };
      var midL = Math.hypot(midV.x, midV.y);
      if (midL > 1e-4) {
        midV.x /= midL; midV.y /= midL;
      } else {
        midV = { x: -v1.y, y: v1.x };
      }

      ctx.save();
      var arcR = Math.max(16, 260 * this.zoom);

      // Terminal dots on the wall inner faces
      var pDot1 = { x: sJnt.x + v1.x * arcR, y: sJnt.y + v1.y * arcR };
      var pDot2 = { x: sJnt.x + v2.x * arcR, y: sJnt.y + v2.y * arcR };

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(pDot1.x, pDot1.y, 2.5, 0, Math.PI * 2);
      ctx.arc(pDot2.x, pDot2.y, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Arc connecting the dots
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      var diff = a2 - a1;
      while (diff < -Math.PI) diff += Math.PI * 2;
      while (diff > Math.PI) diff -= Math.PI * 2;
      ctx.arc(sJnt.x, sJnt.y, arcR, a1, a2, diff < 0);
      ctx.stroke();

      var badgeDist = arcR * 0.72 + 8;
      var sBadge = { x: sJnt.x + midV.x * badgeDist, y: sJnt.y + midV.y * badgeDist };
      var degTxt = deg + '°';
      ctx.font = '700 11px "IBM Plex Sans", monospace';
      ctx.fillStyle = '#1e3a8a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(degTxt, sBadge.x, sBadge.y);
      ctx.restore();
    };

    PlanEditor.prototype.renderSingleOpening = function (ctx, op, w, isGhost) {
      var isSelected = !isGhost && this.isSelected('opening', op.id);
      var wDir = Core.wallDirection(w);
      var wNorm = Core.wallNormal(w);
      var halfW = op.width / 2;

      var wLen = Core.wallLength(w);
      var safeOffset = Math.max(halfW, Math.min(wLen - halfW, op.offset));
      var centerPt = { x: w.start.x + wDir.x * safeOffset, y: w.start.y + wDir.y * safeOffset };
      var opStart = { x: centerPt.x - wDir.x * halfW, y: centerPt.y - wDir.y * halfW };
      var opEnd = { x: centerPt.x + wDir.x * halfW, y: centerPt.y + wDir.y * halfW };

      var sStart = this.worldToScreen(opStart);
      var sEnd = this.worldToScreen(opEnd);
      var sCenter = this.worldToScreen(centerPt);

      // Clear the wall thickness cutout for opening
      ctx.fillStyle = '#FBFAF8';
      var halfT = (w.thickness || 150) / 2;
      var c1 = this.worldToScreen({ x: opStart.x + wNorm.x * halfT, y: opStart.y + wNorm.y * halfT });
      var c2 = this.worldToScreen({ x: opEnd.x + wNorm.x * halfT, y: opEnd.y + wNorm.y * halfT });
      var c3 = this.worldToScreen({ x: opEnd.x - wNorm.x * halfT, y: opEnd.y - wNorm.y * halfT });
      var c4 = this.worldToScreen({ x: opStart.x - wNorm.x * halfT, y: opStart.y - wNorm.y * halfT });

      ctx.beginPath();
      ctx.moveTo(c1.x, c1.y); ctx.lineTo(c2.x, c2.y); ctx.lineTo(c3.x, c3.y); ctx.lineTo(c4.x, c4.y);
      ctx.closePath();
      ctx.fill();

      if (isGhost) {
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      if (op.type === 'door') {
        var dType = op.doorType || 'single_closed';
        var jambW = 45;
        var pStartJamb = this.worldToScreen({ x: opStart.x + wDir.x * jambW, y: opStart.y + wDir.y * jambW });
        var pEndJamb = this.worldToScreen({ x: opEnd.x - wDir.x * jambW, y: opEnd.y - wDir.y * jambW });

        // Frame Jamb Blocks on both sides
        ctx.fillStyle = isSelected ? '#1d4ed8' : '#334155';
        ctx.strokeStyle = isSelected ? '#2563eb' : '#0f172a';
        ctx.lineWidth = 1.2;

        // Jamb 1 at opStart
        var j1_1 = this.worldToScreen({ x: opStart.x + wNorm.x * halfT, y: opStart.y + wNorm.y * halfT });
        var j1_2 = this.worldToScreen({ x: opStart.x + wDir.x * jambW + wNorm.x * halfT, y: opStart.y + wDir.y * jambW + wNorm.y * halfT });
        var j1_3 = this.worldToScreen({ x: opStart.x + wDir.x * jambW - wNorm.x * halfT, y: opStart.y + wDir.y * jambW - wNorm.y * halfT });
        var j1_4 = this.worldToScreen({ x: opStart.x - wNorm.x * halfT, y: opStart.y - wNorm.y * halfT });
        ctx.beginPath();
        ctx.moveTo(j1_1.x, j1_1.y); ctx.lineTo(j1_2.x, j1_2.y); ctx.lineTo(j1_3.x, j1_3.y); ctx.lineTo(j1_4.x, j1_4.y);
        ctx.closePath(); ctx.fill(); ctx.stroke();

        // Jamb 2 at opEnd
        var j2_1 = this.worldToScreen({ x: opEnd.x - wDir.x * jambW + wNorm.x * halfT, y: opEnd.y - wDir.y * jambW + wNorm.y * halfT });
        var j2_2 = this.worldToScreen({ x: opEnd.x + wNorm.x * halfT, y: opEnd.y + wNorm.y * halfT });
        var j2_3 = this.worldToScreen({ x: opEnd.x - wNorm.x * halfT, y: opEnd.y - wNorm.y * halfT });
        var j2_4 = this.worldToScreen({ x: opEnd.x - wDir.x * jambW - wNorm.x * halfT, y: opEnd.y - wDir.y * jambW - wNorm.y * halfT });
        ctx.beginPath();
        ctx.moveTo(j2_1.x, j2_1.y); ctx.lineTo(j2_2.x, j2_2.y); ctx.lineTo(j2_3.x, j2_3.y); ctx.lineTo(j2_4.x, j2_4.y);
        ctx.closePath(); ctx.fill(); ctx.stroke();

        var roomsList = (this.project && this.project.plan && this.project.plan.rooms) || [];
        var swingMeta = (Core && typeof Core.resolveDoorSwingNormalSign === 'function')
          ? Core.resolveDoorSwingNormalSign(w, op, roomsList)
          : { swingSign: (String(op.swing || 'in-left').indexOf('out') === 0 ? -1 : 1), isRightHinge: (String(op.swing || 'in-left').indexOf('right') !== -1) };
        var swingSign = swingMeta.swingSign;
        var isRightHinge = swingMeta.isRightHinge;

        var draw2DDoorLeafAndArc = function (hingeWorld, closedDir, leafLenMm) {
          var openDir = { x: wNorm.x * swingSign, y: wNorm.y * swingSign };
          var leafThickMm = 34;
          var o1 = selfEditor.worldToScreen(hingeWorld);
          var o2 = selfEditor.worldToScreen({ x: hingeWorld.x + openDir.x * leafLenMm, y: hingeWorld.y + openDir.y * leafLenMm });
          var o3 = selfEditor.worldToScreen({
            x: hingeWorld.x + openDir.x * leafLenMm + closedDir.x * leafThickMm,
            y: hingeWorld.y + openDir.y * leafLenMm + closedDir.y * leafThickMm
          });
          var o4 = selfEditor.worldToScreen({ x: hingeWorld.x + closedDir.x * leafThickMm, y: hingeWorld.y + closedDir.y * leafThickMm });

          // Open architectural door leaf
          ctx.fillStyle = isSelected ? 'rgba(37, 99, 235, 0.28)' : '#78350f';
          ctx.strokeStyle = isSelected ? '#2563eb' : '#291102';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(o1.x, o1.y); ctx.lineTo(o2.x, o2.y); ctx.lineTo(o3.x, o3.y); ctx.lineTo(o4.x, o4.y);
          ctx.closePath(); ctx.fill(); ctx.stroke();

          // Quarter-circle 90° swing arc
          ctx.save();
          ctx.strokeStyle = isSelected ? '#2563eb' : '#475569';
          ctx.lineWidth = 1.25;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          var steps = 16;
          for (var ai = 0; ai <= steps; ai++) {
            var ang = (ai / steps) * (Math.PI / 2);
            var ax = hingeWorld.x + (closedDir.x * Math.cos(ang) + openDir.x * Math.sin(ang)) * leafLenMm;
            var ay = hingeWorld.y + (closedDir.y * Math.cos(ang) + openDir.y * Math.sin(ang)) * leafLenMm;
            var sp = selfEditor.worldToScreen({ x: ax, y: ay });
            if (ai === 0) ctx.moveTo(sp.x, sp.y);
            else ctx.lineTo(sp.x, sp.y);
          }
          ctx.stroke();
          ctx.restore();

          // Handle dot near open tip
          var hWorld = {
            x: hingeWorld.x + openDir.x * Math.max(40, leafLenMm - 55) + closedDir.x * (leafThickMm * 0.5),
            y: hingeWorld.y + openDir.y * Math.max(40, leafLenMm - 55) + closedDir.y * (leafThickMm * 0.5)
          };
          var sH = selfEditor.worldToScreen(hWorld);
          ctx.fillStyle = '#d97706';
          ctx.beginPath(); ctx.arc(sH.x, sH.y, 3, 0, Math.PI * 2); ctx.fill();
        };
        var selfEditor = this;

        if (dType === 'frame_only') {
          // Cased Opening (Only Frame): no door leaf, clear open passage with dashed threshold
          ctx.strokeStyle = isSelected ? '#2563eb' : '#94a3b8';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(pStartJamb.x, pStartJamb.y); ctx.lineTo(pEndJamb.x, pEndJamb.y);
          ctx.stroke();
          ctx.setLineDash([]);
        } else if (dType === 'double') {
          // Double Door: twin architectural open leaves + twin 90° swing arcs
          var doubleLeafLen = Math.max(150, (op.width - jambW * 2 - 4) / 2);
          var leftHingeW = { x: opStart.x + wDir.x * jambW, y: opStart.y + wDir.y * jambW };
          var rightHingeW = { x: opEnd.x - wDir.x * jambW, y: opEnd.y - wDir.y * jambW };
          draw2DDoorLeafAndArc(leftHingeW, wDir, doubleLeafLen);
          draw2DDoorLeafAndArc(rightHingeW, { x: -wDir.x, y: -wDir.y }, doubleLeafLen);

        } else if (dType === 'sliding') {
          // Sliding Door: two overlapping bypass leaves with direction arrows
          var slideLeafW = op.width * 0.54;
          var sLeaf1Start = this.worldToScreen({ x: opStart.x + wDir.x * 25 + wNorm.x * 16, y: opStart.y + wDir.y * 25 + wNorm.y * 16 });
          var sLeaf1End = this.worldToScreen({ x: opStart.x + wDir.x * (25 + slideLeafW) + wNorm.x * 16, y: opStart.y + wDir.y * (25 + slideLeafW) + wNorm.y * 16 });
          var sLeaf2Start = this.worldToScreen({ x: opEnd.x - wDir.x * (25 + slideLeafW) - wNorm.x * 16, y: opEnd.y - wDir.y * (25 + slideLeafW) - wNorm.y * 16 });
          var sLeaf2End = this.worldToScreen({ x: opEnd.x - wDir.x * 25 - wNorm.x * 16, y: opEnd.y - wDir.y * 25 - wNorm.y * 16 });

          ctx.strokeStyle = isSelected ? '#2563eb' : '#451a03';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.moveTo(sLeaf1Start.x, sLeaf1Start.y); ctx.lineTo(sLeaf1End.x, sLeaf1End.y);
          ctx.moveTo(sLeaf2Start.x, sLeaf2Start.y); ctx.lineTo(sLeaf2End.x, sLeaf2End.y);
          ctx.stroke();

          var midS1 = { x: (sLeaf1Start.x + sLeaf1End.x) / 2, y: (sLeaf1Start.y + sLeaf1End.y) / 2 };
          var midS2 = { x: (sLeaf2Start.x + sLeaf2End.x) / 2, y: (sLeaf2Start.y + sLeaf2End.y) / 2 };
          ctx.fillStyle = isSelected ? '#2563eb' : '#78350f';
          ctx.font = '600 9px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('◄►', midS1.x, midS1.y - 7);
          ctx.fillText('◄►', midS2.x, midS2.y + 7);

        } else {
          // Single Door: architectural open leaf + 90° quarter-circle swing arc
          var singleLeafLen = Math.max(200, op.width - jambW * 2);
          var singleHingeW = isRightHinge
            ? { x: opEnd.x - wDir.x * jambW, y: opEnd.y - wDir.y * jambW }
            : { x: opStart.x + wDir.x * jambW, y: opStart.y + wDir.y * jambW };
          var singleClosedDir = isRightHinge ? { x: -wDir.x, y: -wDir.y } : wDir;
          draw2DDoorLeafAndArc(singleHingeW, singleClosedDir, singleLeafLen);
        }
      } else {
        // Windows: Sliding, Flap-Up, or Standard Fixed
        var wType = op.windowType || 'sliding';
        var sillT = halfT + 30;
        var sSill1 = this.worldToScreen({ x: opStart.x - wDir.x * 20 - wNorm.x * sillT, y: opStart.y - wDir.y * 20 - wNorm.y * sillT });
        var sSill2 = this.worldToScreen({ x: opEnd.x + wDir.x * 20 - wNorm.x * sillT, y: opEnd.y + wDir.y * 20 - wNorm.y * sillT });

        // Outer stone sill line
        ctx.strokeStyle = isSelected ? '#1d4ed8' : '#334155';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(sSill1.x, sSill1.y); ctx.lineTo(sSill2.x, sSill2.y); ctx.stroke();

        if (wType === 'sliding') {
          // Sliding window: dual bypass sash tracks
          var sashW = op.width * 0.54;
          var sw1A = this.worldToScreen({ x: opStart.x + wDir.x * 20 + wNorm.x * 12, y: opStart.y + wDir.y * 20 + wNorm.y * 12 });
          var sw1B = this.worldToScreen({ x: opStart.x + wDir.x * (20 + sashW) + wNorm.x * 12, y: opStart.y + wDir.y * (20 + sashW) + wNorm.y * 12 });
          var sw2A = this.worldToScreen({ x: opEnd.x - wDir.x * (20 + sashW) - wNorm.x * 12, y: opEnd.y - wDir.y * (20 + sashW) - wNorm.y * 12 });
          var sw2B = this.worldToScreen({ x: opEnd.x - wDir.x * 20 - wNorm.x * 12, y: opEnd.y - wDir.y * 20 - wNorm.y * 12 });

          ctx.strokeStyle = isSelected ? '#0284c7' : '#0ea5e9';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(sw1A.x, sw1A.y); ctx.lineTo(sw1B.x, sw1B.y);
          ctx.moveTo(sw2A.x, sw2A.y); ctx.lineTo(sw2B.x, sw2B.y);
          ctx.stroke();

          // Center meeting sash overlap indicator
          var sMid = this.worldToScreen(centerPt);
          ctx.fillStyle = isSelected ? '#0284c7' : '#0369a1';
          ctx.font = '600 8.5px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('◄►', sMid.x, sMid.y);

        } else if (wType === 'flapup') {
          // Flap-up awning window: center glass pane with exterior awning projection lines
          var g1 = this.worldToScreen(opStart);
          var g2 = this.worldToScreen(opEnd);
          ctx.strokeStyle = isSelected ? '#0284c7' : '#0ea5e9';
          ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.moveTo(g1.x, g1.y); ctx.lineTo(g2.x, g2.y); ctx.stroke();

          // Dashed awning projection lines
          var proj1 = this.worldToScreen({ x: opStart.x + wNorm.x * (halfT + 40), y: opStart.y + wNorm.y * (halfT + 40) });
          var proj2 = this.worldToScreen({ x: opEnd.x + wNorm.x * (halfT + 40), y: opEnd.y + wNorm.y * (halfT + 40) });
          ctx.strokeStyle = isSelected ? '#2563eb' : '#64748b';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(g1.x, g1.y); ctx.lineTo(proj1.x, proj1.y);
          ctx.lineTo(proj2.x, proj2.y); ctx.lineTo(g2.x, g2.y);
          ctx.stroke();
          ctx.setLineDash([]);

        } else {
          // Standard double-glazed fixed window
          var g1 = this.worldToScreen({ x: opStart.x + wNorm.x * (halfT / 3), y: opStart.y + wNorm.y * (halfT / 3) });
          var g2 = this.worldToScreen({ x: opEnd.x + wNorm.x * (halfT / 3), y: opEnd.y + wNorm.y * (halfT / 3) });
          var g3 = this.worldToScreen({ x: opStart.x - wNorm.x * (halfT / 3), y: opStart.y - wNorm.y * (halfT / 3) });
          var g4 = this.worldToScreen({ x: opEnd.x - wNorm.x * (halfT / 3), y: opEnd.y - wNorm.y * (halfT / 3) });

          ctx.strokeStyle = isSelected ? '#0284c7' : '#0ea5e9';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(g1.x, g1.y); ctx.lineTo(g2.x, g2.y);
          ctx.moveTo(g3.x, g3.y); ctx.lineTo(g4.x, g4.y);
          ctx.stroke();
        }
      }

      // Clean compact architectural label (D or W with subtype)
      if (this.zoom >= 0.055 || isSelected) {
        var dType = op.doorType || 'single_closed';
        var wType = op.windowType || 'sliding';
        var tagPrefix = op.type === 'door' ?
          (dType === 'double' ? 'D (Double)' : (dType === 'sliding' ? 'D (Sliding)' : (dType === 'frame_only' ? 'Open Frame' : 'D (Closed)'))) :
          (wType === 'sliding' ? 'W (Sliding)' : (wType === 'flapup' ? 'W (Flap-Up)' : 'W (Fixed)'));
        ctx.fillStyle = isSelected ? '#1d4ed8' : '#0f172a';
        ctx.font = '700 9.5px "IBM Plex Sans", -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(tagPrefix, sCenter.x, sCenter.y - 12);
      }
    };

    /* ─────────────────────────────────────────────────────────────────────────────
     Architectural 2D Staircase Rendering (Treads, Intermediate Landing, UP Arrow)
     ───────────────────────────────────────────────────────────────────────────── */
    PlanEditor.prototype.renderStaircase = function (ctx, stair, isSelected) {
      if (!stair) return;
      var pos = stair.pos || { x: 0, y: 0 };
      var rot = stair.rotY || 0;
      var W = stair.width || 900;
      var D = stair.treadDepth || 250;
      var f1 = stair.flight1Steps || 8;
      var f2 = stair.flight2Steps || 8;
      var type = stair.type || 'l_shape';
      var turnDir = stair.turnDirection || 'right';
      var sign = turnDir === 'left' ? -1 : 1;
      var lW = stair.landingWidth || W;
      var lD = stair.landingDepth || W;

      var sCenter = this.worldToScreen(pos);

      ctx.save();
      ctx.translate(sCenter.x, sCenter.y);
      ctx.rotate(rot);
      var scale = this.zoom;

      // Outer boundary fill & styling
      ctx.fillStyle = isSelected ? 'rgba(2, 132, 199, 0.08)' : 'rgba(248, 250, 252, 0.95)';
      ctx.strokeStyle = isSelected ? '#0284c7' : '#1e293b';
      ctx.lineWidth = isSelected ? 2.5 : 1.8;

      // Draw Flight 1 (Start to Landing)
      var f1L = f1 * D;
      var f2L = f2 * D;
      var bL = (type === 'straight') ? (f1L + (f2 > 0 ? f2L + lD : 0)) : (f1L + lD);
      var startY = -bL / 2;

      // Flight 1 Treads
      for (var i = 0; i < f1; i++) {
        var stepY = (startY + i * D) * scale;
        var stepH = D * scale;
        var stepW = W * scale;
        var stepX = (-W / 2) * scale;

        // Tread fill
        ctx.fillStyle = (i % 2 === 0) ? '#ffffff' : '#f8fafc';
        ctx.fillRect(stepX, stepY, stepW, stepH);
        ctx.strokeRect(stepX, stepY, stepW, stepH);

        // Step number
        if (this.zoom >= 0.06) {
          ctx.fillStyle = '#64748b';
          ctx.font = '600 ' + Math.max(8, Math.round(9 * scale * 10)) + 'px sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(i + 1), stepX + 6 * scale, stepY + stepH / 2);
        }
      }

      // Landing Platform (The Turn)
      var landY = (startY + f1L) * scale;
      var landH = lD * scale;
      var landW = (type === 'u_shape' ? (W * 2 + 100) : lW) * scale;
      var landX = (-W / 2) * scale;

      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(landX, landY, landW, landH);
      ctx.strokeRect(landX, landY, landW, landH);

      // Landing Label
      if (this.zoom >= 0.05) {
        ctx.fillStyle = '#334155';
        ctx.font = '700 ' + Math.max(9, Math.round(11 * scale * 10)) + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('LANDING', landX + landW / 2, landY + landH / 2);
      }

      // Flight 2 Treads (Landing to End)
      if (f2 > 0) {
        if (type === 'l_shape') {
          for (var j = 0; j < f2; j++) {
            var sX = (sign === 1) ? (landX + W * scale + j * D * scale) : (landX - (j + 1) * D * scale);
            var sY = landY;
            var sWidth = D * scale;
            var sHeight = W * scale;

            // Above eye-level cut plane (dashed)
            ctx.setLineDash(j >= 3 ? [4, 4] : []);
            ctx.fillStyle = (j % 2 === 0) ? '#ffffff' : '#f8fafc';
            ctx.fillRect(sX, sY, sWidth, sHeight);
            ctx.strokeRect(sX, sY, sWidth, sHeight);
            ctx.setLineDash([]);

            if (this.zoom >= 0.06) {
              ctx.fillStyle = '#64748b';
              ctx.font = '600 ' + Math.max(8, Math.round(9 * scale * 10)) + 'px sans-serif';
              ctx.textAlign = 'center';
              ctx.fillText(String(f1 + j + 1), sX + sWidth / 2, sY + sHeight / 2);
            }
          }
        } else if (type === 'u_shape') {
          // Return flight parallel in reverse
          for (var k = 0; k < f2; k++) {
            var uStepY = (startY + (f1 - 1 - k) * D) * scale;
            var uStepH = D * scale;
            var uStepW = W * scale;
            var uStepX = (W / 2 + 100 - W) * scale;

            ctx.setLineDash(k >= 3 ? [4, 4] : []);
            ctx.fillStyle = (k % 2 === 0) ? '#ffffff' : '#f8fafc';
            ctx.fillRect(uStepX, uStepY, uStepW, uStepH);
            ctx.strokeRect(uStepX, uStepY, uStepW, uStepH);
            ctx.setLineDash([]);

            if (this.zoom >= 0.06) {
              ctx.fillStyle = '#64748b';
              ctx.font = '600 ' + Math.max(8, Math.round(9 * scale * 10)) + 'px sans-serif';
              ctx.textAlign = 'left';
              ctx.fillText(String(f1 + k + 1), uStepX + 6 * scale, uStepY + uStepH / 2);
            }
          }
        } else if (type === 'straight') {
          for (var s = 0; s < f2; s++) {
            var strStepY = (landY + landH + s * D * scale);
            var strStepH = D * scale;
            var strStepW = W * scale;
            var strStepX = (-W / 2) * scale;

            ctx.setLineDash(s >= 2 ? [4, 4] : []);
            ctx.fillStyle = (s % 2 === 0) ? '#ffffff' : '#f8fafc';
            ctx.fillRect(strStepX, strStepY, strStepW, strStepH);
            ctx.strokeRect(strStepX, strStepY, strStepW, strStepH);
            ctx.setLineDash([]);
          }
        }
      }

      // Architectural Break / Cut Line at mid Flight 1
      if (this.zoom >= 0.04) {
        var cutY = (startY + Math.min(f1 - 1, 5) * D + D / 2) * scale;
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo((-W / 2 - 15) * scale, cutY - 12 * scale);
        ctx.lineTo((-W / 2 + W / 3) * scale, cutY - 12 * scale);
        ctx.lineTo((-W / 2 + W / 2) * scale, cutY + 12 * scale);
        ctx.lineTo((W / 2 + 15) * scale, cutY + 12 * scale);
        ctx.stroke();
      }

      // Directional UP Walking Line & Arrow (Start ➔ Turn ➔ End)
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2.2;
      ctx.fillStyle = '#0284c7';

      // Start point circle at step 1
      var arrowStartX = 0;
      var arrowStartY = (startY + D / 2) * scale;
      ctx.beginPath();
      ctx.arc(arrowStartX, arrowStartY, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(arrowStartX, arrowStartY);
      // Line up Flight 1 into Landing (Turn)
      var arrowTurnY = (startY + f1L + lD / 2) * scale;
      ctx.lineTo(arrowStartX, arrowTurnY);

      if (f2 > 0 && type === 'l_shape') {
        var arrowEndX = (sign === 1) ? (arrowStartX + W * scale + f2L * scale) : (arrowStartX - W * scale - f2L * scale);
        ctx.lineTo(arrowEndX, arrowTurnY);
        ctx.stroke();

        // Arrowhead at End
        var arrowHeadSign = sign === 1 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(arrowEndX, arrowTurnY);
        ctx.lineTo(arrowEndX - 10 * arrowHeadSign, arrowTurnY - 6);
        ctx.lineTo(arrowEndX - 10 * arrowHeadSign, arrowTurnY + 6);
        ctx.closePath();
        ctx.fill();
      } else if (f2 > 0 && type === 'u_shape') {
        var uTurnX = (W / 2 + 50) * scale;
        ctx.lineTo(uTurnX, arrowTurnY);
        var arrowTopY = (startY + D / 2) * scale;
        ctx.lineTo(uTurnX, arrowTopY);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(uTurnX, arrowTopY);
        ctx.lineTo(uTurnX - 6, arrowTopY + 10);
        ctx.lineTo(uTurnX + 6, arrowTopY + 10);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.stroke();
        // Arrowhead straight
        ctx.beginPath();
        ctx.moveTo(arrowStartX, arrowTurnY);
        ctx.lineTo(arrowStartX - 6, arrowTurnY - 10);
        ctx.lineTo(arrowStartX + 6, arrowTurnY - 10);
        ctx.closePath();
        ctx.fill();
      }

      // "UP ➔" Tag & Riser Schedule Label
      if (this.zoom >= 0.05) {
        ctx.fillStyle = '#0369a1';
        ctx.font = '700 ' + Math.max(10, Math.round(12 * scale * 10)) + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('UP ➔', arrowStartX + 28 * scale, arrowStartY + 45 * scale);

        ctx.fillStyle = isSelected ? '#0284c7' : '#475569';
        ctx.font = '600 ' + Math.max(9, Math.round(10 * scale * 10)) + 'px sans-serif';
        var stairTag = (stair.riserCount || 16) + ' Risers @ ' + (stair.riserHeight || 175) + 'mm';
        ctx.fillText(stairTag, arrowStartX, (startY - 14) * scale);
      }

      ctx.restore();
    };

    PlanEditor.prototype.renderLights = function (ctx) {
      var lights = (this.project && this.project.plan && this.project.plan.lights) || [];
      for (var i = 0; i < lights.length; i++) {
        var lt = lights[i];
        if (!lt || !lt.pos) continue;
        var isSel = this.selected && this.selected.some(function (s) { return s.type === 'light' && s.id === lt.id; });
        this.renderSingleLight2D(ctx, lt, isSel);
      }
    };

    PlanEditor.prototype.renderSingleLight2D = function (ctx, lt, isSel, isGhost) {
      if (!lt || !lt.pos) return;
      var sp = this.worldToScreen(lt.pos);
      var pxScale = Math.max(0.15, this.zoom || 0.15);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(-(lt.rotY || 0));
      if (isGhost) ctx.globalAlpha = 0.7;

      var col = lt.color || (Core.kelvinToHex ? Core.kelvinToHex(lt.kelvin || 2700) : '#FFBA63');
      var enabled = lt.enabled !== false;

      if (lt.type === 'linear_led' || lt.type === 'area_fill') {
        var halfW = Math.max(16, ((lt.width || 1200) * pxScale) / 2);
        var barHalfH = (lt.type === 'area_fill') ? 7 : 3;
        // Warm glow halo
        ctx.fillStyle = enabled ? 'rgba(251, 191, 36, 0.20)' : 'rgba(148, 163, 184, 0.15)';
        ctx.fillRect(-halfW - 4, -barHalfH - 5, (halfW + 4) * 2, (barHalfH + 5) * 2);
        // Aluminum bar/panel + glowing core
        ctx.fillStyle = isSel ? '#0284c7' : '#334155';
        ctx.fillRect(-halfW, -barHalfH, halfW * 2, barHalfH * 2);
        ctx.fillStyle = enabled ? col : '#94a3b8';
        ctx.fillRect(-halfW + 2, -barHalfH + 1.5, Math.max(4, halfW * 2 - 4), Math.max(2, barHalfH * 2 - 3));
        if (isSel) {
          ctx.strokeStyle = '#0284c7';
          ctx.lineWidth = 2;
          ctx.strokeRect(-halfW - 4, -barHalfH - 5, (halfW + 4) * 2, (barHalfH + 5) * 2);
        }
      } else {
        var rPx = Math.max(8, Math.min(18, 120 * pxScale));
        // Soft halo ring
        ctx.beginPath();
        ctx.arc(0, 0, rPx + 6, 0, Math.PI * 2);
        ctx.fillStyle = enabled ? 'rgba(251, 191, 36, 0.22)' : 'rgba(148, 163, 184, 0.14)';
        ctx.fill();

        // Core symbol
        ctx.beginPath();
        ctx.arc(0, 0, rPx, 0, Math.PI * 2);
        ctx.fillStyle = enabled ? col : '#cbd5e1';
        ctx.fill();
        ctx.lineWidth = isSel ? 2.5 : 1.5;
        ctx.strokeStyle = isSel ? '#0284c7' : '#b45309';
        ctx.stroke();

        // Crosshairs / rays for spot vs sconce
        ctx.beginPath();
        ctx.moveTo(-rPx * 0.65, 0); ctx.lineTo(rPx * 0.65, 0);
        ctx.moveTo(0, -rPx * 0.65); ctx.lineTo(0, rPx * 0.65);
        ctx.strokeStyle = isSel ? '#0369a1' : '#78350f';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      ctx.rotate(lt.rotY || 0);
      ctx.fillStyle = isSel ? '#0369a1' : '#475569';
      ctx.font = '600 10px sans-serif';
      ctx.textAlign = 'center';
      var lbl = (isGhost ? '💡 Click to Place Light' : ((lt.kelvin || 2700) + 'K'));
      ctx.fillText(lbl, 0, 22);
      ctx.restore();
    };

    PlanEditor.prototype.renderStairs = function (ctx) {
      var stairs = (this.project && this.project.plan && this.project.plan.stairs) || [];
      for (var i = 0; i < stairs.length; i++) {
        var st = stairs[i];
        var isSel = this.selected && this.selected.some(function (s) { return s.type === 'stair' && s.id === st.id; });
        this.renderStaircase(ctx, st, isSel);
      }
    };

    PlanEditor.prototype.renderOpenings = function (ctx) {
      var openings = this.project.plan.openings || [];
      for (var i = 0; i < openings.length; i++) {
        var op = openings[i];
        var w = this.getWall(op.wallId);
        if (!w) continue;
        this.renderSingleOpening(ctx, op, w, false);
      }
    };

    // Architectural Segmented Dimensions & Extension Witness Lines (Corners A & B, Direction Arrows 1 & 2)
    PlanEditor.prototype.renderWallDimensions = function (ctx, w, isSelected, options) {
      options = options || {};
      var lMm = Core.wallLength(w);
      if (lMm < 150) return;

      var wallOpenings = [];
      var allOpenings = (this.project && this.project.plan && this.project.plan.openings) || [];
      for (var oi = 0; oi < allOpenings.length; oi++) {
        if (allOpenings[oi].wallId === w.id) {
          if (options.previewOpening && options.previewOpening.id === allOpenings[oi].id) {
            wallOpenings.push(options.previewOpening);
          } else {
            wallOpenings.push(allOpenings[oi]);
          }
        }
      }
      if (options.previewOpening && (!options.previewOpening.id || !wallOpenings.some(function (o) { return o.id === options.previewOpening.id; }))) {
        wallOpenings.push(options.previewOpening);
      }

      var hasSelectedOpening = false;
      for (var so = 0; so < wallOpenings.length; so++) {
        if (this.isSelected('opening', wallOpenings[so].id) || (options.activeOpeningId === wallOpenings[so].id)) {
          hasSelectedOpening = true;
          break;
        }
      }
      var isActive = isSelected || hasSelectedOpening || !!options.previewOpening;

      // Zoom LOD (Level of Detail):
      // When zoomed out (< 0.055), hide dimension pills, lines and witness lines for unselected walls to keep plan clean & uncluttered!
      if (this.zoom < 0.055 && !isActive) return;

      var wDir = Core.wallDirection(w);
      var baseNorm = Core.wallNormal(w);
      var norm = baseNorm;

      // Detect exterior normal side away from room interior so dimensions sit outside
      var rooms = (this.project && this.project.plan && this.project.plan.rooms) || [];
      if (rooms.length > 0) {
        var midW = { x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 };
        var testPos = { x: midW.x + baseNorm.x * 120, y: midW.y + baseNorm.y * 120 };
        var testNeg = { x: midW.x - baseNorm.x * 120, y: midW.y - baseNorm.y * 120 };
        var posInside = false, negInside = false;
        for (var r = 0; r < rooms.length; r++) {
          if (rooms[r].polygon && Core.Vec2.pointInPolygon(testPos, rooms[r].polygon)) posInside = true;
          if (rooms[r].polygon && Core.Vec2.pointInPolygon(testNeg, rooms[r].polygon)) negInside = true;
        }
        if (posInside && !negInside) {
          norm = { x: -baseNorm.x, y: -baseNorm.y };
        }
      }

      var halfT = (w.thickness || 150) / 2;
      var dimOffset = halfT + 220; // offset in world mm from wall center

      var wallAngle = Math.atan2(w.end.y - w.start.y, w.end.x - w.start.x);
      var textAngle = wallAngle;
      if (textAngle > Math.PI / 2) textAngle -= Math.PI;
      else if (textAngle < -Math.PI / 2) textAngle += Math.PI;

      var strokeColor = isActive ? '#2563eb' : '#64748b';
      var textColor = isActive ? '#1d4ed8' : '#0f172a';
      var dotColor = isActive ? '#1d4ed8' : '#64748b';

      var self = this;

      // Helper: Draw bold endpoint letter A or B near corners
      var drawCornerLabel = function (worldPt, label, alongSign) {
        var sPos = self.worldToScreen({
          x: worldPt.x + alongSign * wDir.x * 60 + norm.x * (halfT + 40),
          y: worldPt.y + alongSign * wDir.y * 60 + norm.y * (halfT + 40)
        });
        ctx.save();
        ctx.font = '700 15px "IBM Plex Sans", -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#ffffff';
        ctx.strokeText(label, sPos.x, sPos.y);
        ctx.fillStyle = '#1e3a8a';
        ctx.fillText(label, sPos.x, sPos.y);
        ctx.restore();
      };

      // Helper: Draw directional arrow inside wall core with segment digit 1 or 2
      var drawCoreArrow = function (startT, endT, dirToward, digitLabel) {
        var segLen = Math.abs(endT - startT);
        if (segLen < 160) return;
        var midT = (startT + endT) / 2;
        var midW = { x: w.start.x + wDir.x * midT, y: w.start.y + wDir.y * midT };

        var ax = dirToward === 'A' ? -wDir.x : wDir.x;
        var ay = dirToward === 'A' ? -wDir.y : wDir.y;
        var anX = -ay, anY = ax;

        ctx.save();
        var pStart = self.worldToScreen({ x: midW.x - ax * 60, y: midW.y - ay * 60 });
        var pTip = self.worldToScreen({ x: midW.x + ax * 60, y: midW.y + ay * 60 });
        ctx.strokeStyle = isActive ? '#2563eb' : 'rgba(100, 116, 139, 0.7)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pStart.x, pStart.y);
        ctx.lineTo(pTip.x, pTip.y);
        ctx.stroke();

        var arrowHeadSize = 8;
        ctx.fillStyle = isActive ? '#2563eb' : '#64748b';
        ctx.beginPath();
        ctx.moveTo(pTip.x, pTip.y);
        ctx.lineTo(pTip.x - ax * arrowHeadSize + anX * (arrowHeadSize * 0.6), pTip.y - ay * arrowHeadSize + anY * (arrowHeadSize * 0.6));
        ctx.lineTo(pTip.x - ax * (arrowHeadSize * 0.6), pTip.y - ay * (arrowHeadSize * 0.6));
        ctx.lineTo(pTip.x - ax * arrowHeadSize - anX * (arrowHeadSize * 0.6), pTip.y - ay * arrowHeadSize - anY * (arrowHeadSize * 0.6));
        ctx.closePath();
        ctx.fill();

        var digitScreen = self.worldToScreen({ x: midW.x - ax * 20, y: midW.y - ay * 20 });
        ctx.font = '700 13px "IBM Plex Sans", -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#ffffff';
        ctx.strokeText(digitLabel, digitScreen.x, digitScreen.y);
        ctx.fillStyle = '#1e3a8a';
        ctx.fillText(digitLabel, digitScreen.x, digitScreen.y);
        ctx.restore();
      };

      // Helper: Draw dimension text pill on screen with crisp, high-contrast typography
      var drawDimPill = function (midX, midY, text) {
        ctx.save();
        ctx.translate(midX, midY);
        ctx.rotate(textAngle);
        ctx.font = isActive ? '700 12.5px "IBM Plex Sans", -apple-system, sans-serif' : '700 11.5px "IBM Plex Sans", -apple-system, sans-serif';
        var tw = ctx.measureText(text).width;
        var th = 20;
        var pw = tw + 16;
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = isActive ? '#2563eb' : '#64748b';
        ctx.lineWidth = isActive ? 1.5 : 1.2;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(-pw / 2, -th / 2, pw, th, 4);
        else ctx.rect(-pw / 2, -th / 2, pw, th);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = textColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, 0, 0);
        ctx.restore();
      };

      // Case 1: Wall with NO openings
      if (wallOpenings.length === 0) {
        // Calculate clear inner dimension between adjoining plaster faces
        var planObj = this.project && this.project.plan;
        var innerMm = (Core.getWallInnerLength ? Core.getWallInnerLength(w, planObj) : lMm);
        var innerSeg = (Core.getWallInnerSegment ? Core.getWallInnerSegment(w, planObj) : null);
        var isChainActive = (this.wallChainStart && (Vec2.dist(w.end, this.wallChainStart) < 10 || Vec2.dist(w.start, this.wallChainStart) < 10));
        var hasAdjoining = (innerSeg && (innerSeg.startDeduction > 10 || innerSeg.endDeduction > 10)) || isChainActive;
        if (isChainActive && (!innerSeg || (innerSeg.startDeduction <= 10 && innerSeg.endDeduction <= 10))) {
          innerMm = Math.max(0, lMm - (w.thickness || 150));
        }
        var ptStart = (innerSeg && innerSeg.startDeduction > 10) ? innerSeg.start : w.start;
        var ptEnd = (innerSeg && innerSeg.endDeduction > 10) ? innerSeg.end : w.end;

        var dsWorld = { x: ptStart.x + norm.x * dimOffset, y: ptStart.y + norm.y * dimOffset };
        var deWorld = { x: ptEnd.x + norm.x * dimOffset, y: ptEnd.y + norm.y * dimOffset };
        var sDs = this.worldToScreen(dsWorld);
        var sDe = this.worldToScreen(deWorld);

        // Extension witness lines originating directly from inner plaster corner faces
        var wsOff = this.worldToScreen({ x: ptStart.x + norm.x * (halfT + 15), y: ptStart.y + norm.y * (halfT + 15) });
        var weOff = this.worldToScreen({ x: ptEnd.x + norm.x * (halfT + 15), y: ptEnd.y + norm.y * (halfT + 15) });
        var dsExt = this.worldToScreen({ x: dsWorld.x + norm.x * 45, y: dsWorld.y + norm.y * 45 });
        var deExt = this.worldToScreen({ x: deWorld.x + norm.x * 45, y: deWorld.y + norm.y * 45 });

        ctx.save();
        ctx.strokeStyle = isActive ? '#2563eb' : 'rgba(100, 116, 139, 0.6)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(wsOff.x, wsOff.y); ctx.lineTo(dsExt.x, dsExt.y);
        ctx.moveTo(weOff.x, weOff.y); ctx.lineTo(deExt.x, deExt.y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Main dimension line
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = isActive ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(sDs.x, sDs.y);
        ctx.lineTo(sDe.x, sDe.y);
        ctx.stroke();

        // Circular dots at endpoints
        ctx.fillStyle = dotColor;
        ctx.beginPath();
        ctx.arc(sDs.x, sDs.y, 3.5, 0, Math.PI * 2);
        ctx.arc(sDe.x, sDe.y, 3.5, 0, Math.PI * 2);
        ctx.fill();

        // Dimension text pill - Displays Clear Inner Span (e.g. 5'-0" [Inner])
        var midX = (sDs.x + sDe.x) / 2;
        var midY = (sDs.y + sDe.y) / 2;
        var dimText = hasAdjoining ?
          (this.formatDim(innerMm) + ' [Inner]') :
          this.formatDim(lMm);
        drawDimPill(midX, midY, dimText);

        // If opening is actively placed or selected on this wall, show Corner A, Corner B, and Arrow 1
        if (hasSelectedOpening || !!options.previewOpening) {
          drawCornerLabel(w.start, 'A', -1);
          drawCornerLabel(w.end, 'B', 1);
          drawCoreArrow(0, lMm, 'A', '1');
        }
        ctx.restore();
        return;
      }

      // Case 2: Wall WITH openings — Segmented architectural dimension chain
      wallOpenings.sort(function (a, b) { return a.offset - b.offset; });

      // Build ordered list of division offsets: 0 (Corner A), [start, end for each opening], lMm (Corner B)
      var divs = [0];
      for (var o = 0; o < wallOpenings.length; o++) {
        var op = wallOpenings[o];
        var halfW = op.width / 2;
        var safeOff = Math.max(halfW, Math.min(lMm - halfW, op.offset));
        var tStart = Math.max(0, safeOff - halfW);
        var tEnd = Math.min(lMm, safeOff + halfW);
        divs.push(tStart);
        divs.push(tEnd);
      }
      divs.push(lMm);

      // Sort and remove duplicates / near duplicates
      divs.sort(function (a, b) { return a - b; });
      var cleanDivs = [divs[0]];
      for (var d = 1; d < divs.length; d++) {
        if (divs[d] - cleanDivs[cleanDivs.length - 1] > 1) {
          cleanDivs.push(divs[d]);
        }
      }

      ctx.save();

      // 1. Extension lines and dimension points
      var sDimPts = [];
      ctx.strokeStyle = isActive ? '#2563eb' : 'rgba(100, 116, 139, 0.6)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();

      for (var i = 0; i < cleanDivs.length; i++) {
        var t = cleanDivs[i];
        var ptWall = { x: w.start.x + wDir.x * t, y: w.start.y + wDir.y * t };
        var ptDim = { x: ptWall.x + norm.x * dimOffset, y: ptWall.y + norm.y * dimOffset };
        var ptExtStart = { x: ptWall.x + norm.x * (halfT + 15), y: ptWall.y + norm.y * (halfT + 15) };
        var ptExtEnd = { x: ptDim.x + norm.x * 45, y: ptDim.y + norm.y * 45 };

        var sStart = this.worldToScreen(ptExtStart);
        var sEnd = this.worldToScreen(ptExtEnd);
        var sDim = this.worldToScreen(ptDim);
        sDimPts.push(sDim);

        ctx.moveTo(sStart.x, sStart.y);
        ctx.lineTo(sEnd.x, sEnd.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // 2. Continuous dimension line connecting all points
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = isActive ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(sDimPts[0].x, sDimPts[0].y);
      for (var j = 1; j < sDimPts.length; j++) {
        ctx.lineTo(sDimPts[j].x, sDimPts[j].y);
      }
      ctx.stroke();

      // 3. Circular dots at all witness intersections
      ctx.fillStyle = dotColor;
      ctx.beginPath();
      for (var k = 0; k < sDimPts.length; k++) {
        ctx.moveTo(sDimPts[k].x + 3.5, sDimPts[k].y);
        ctx.arc(sDimPts[k].x, sDimPts[k].y, 3.5, 0, Math.PI * 2);
      }
      ctx.fill();

      // 4. Segment dimension numbers
      for (var s = 0; s < cleanDivs.length - 1; s++) {
        var segLen = cleanDivs[s + 1] - cleanDivs[s];
        if (segLen > 40) {
          var p1 = sDimPts[s];
          var p2 = sDimPts[s + 1];
          var segMidX = (p1.x + p2.x) / 2;
          var segMidY = (p1.y + p2.y) / 2;
          var segText = (this.unitSystem === 'imperial') ? this.formatDim(segLen) : String(Math.round(segLen));
          drawDimPill(segMidX, segMidY, segText);
        }
      }

      // 5. Corner Labels A and B, plus Direction Arrows 1 and 2 ONLY when editing openings
      if (hasSelectedOpening || !!options.previewOpening) {
        drawCornerLabel(w.start, 'A', -1);
        drawCornerLabel(w.end, 'B', 1);
        // Direction arrow 1 in Segment 1 (start to first opening start)
        var firstOpStartT = cleanDivs.length > 2 ? cleanDivs[1] : 0;
        drawCoreArrow(0, firstOpStartT, 'A', '1');

        // Direction arrow 2 in Segment 2 (last opening end to end B)
        var lastOpEndT = cleanDivs.length > 2 ? cleanDivs[cleanDivs.length - 2] : lMm;
        drawCoreArrow(lastOpEndT, lMm, 'B', '2');
      }

      // Parallel Clear Inner Distance indicator between selected/dragged wall and nearest facing parallel wall
      var isSingleSelWall = (isSelected && !this.wallChainStart && this.selected && this.selected.length === 1 && this.selected[0].type === 'wall' && this.selected[0].id === w.id);
      var activeDragSide = (this.dragState && this.dragState.type === 'move_wall' && this.dragState.wall === w) ? (this.dragState.dragSideSign || 0) : (this.innerWallRefSide || 0);
      var pInnerCtx = isSingleSelWall ? this.findParallelInnerWallContext(w, activeDragSide) : null;
      if (pInnerCtx && pInnerCtx.refWall) {
        var wHalf = (w.thickness || 150) / 2;
        var refHalf = (pInnerCtx.refWall.thickness || 150) / 2;
        var faceA = pInnerCtx.coord + (pInnerCtx.sideSign > 0 ? wHalf : -wHalf);
        var faceB = pInnerCtx.refCoord + (pInnerCtx.sideSign > 0 ? -refHalf : refHalf);
        var wpA = pInnerCtx.isHoriz ? { x: pInnerCtx.overlapMid, y: faceA } : { x: faceA, y: pInnerCtx.overlapMid };
        var wpB = pInnerCtx.isHoriz ? { x: pInnerCtx.overlapMid, y: faceB } : { x: faceB, y: pInnerCtx.overlapMid };
        var spA = this.worldToScreen(wpA);
        var spB = this.worldToScreen(wpB);

        ctx.save();
        ctx.strokeStyle = '#0d9488';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 3]);
        ctx.beginPath();
        ctx.moveTo(spA.x, spA.y);
        ctx.lineTo(spB.x, spB.y);
        ctx.stroke();
        ctx.setLineDash([]);

        var cap = 7;
        ctx.beginPath();
        if (pInnerCtx.isHoriz) {
          ctx.moveTo(spA.x - cap, spA.y); ctx.lineTo(spA.x + cap, spA.y);
          ctx.moveTo(spB.x - cap, spB.y); ctx.lineTo(spB.x + cap, spB.y);
        } else {
          ctx.moveTo(spA.x, spA.y - cap); ctx.lineTo(spA.x, spA.y + cap);
          ctx.moveTo(spB.x, spB.y - cap); ctx.lineTo(spB.x, spB.y + cap);
        }
        ctx.stroke();

        var gapMidX = (spA.x + spB.x) / 2;
        var gapMidY = (spA.y + spB.y) / 2;
        var gapLabel = 'Inner Gap: ' + this.formatDim(pInnerCtx.clearInner) + (this.wallNumericEditMode === 'inner_offset' ? ' [Typing Active]' : ' [Tab: Type]');
        ctx.font = '700 11px "IBM Plex Mono", monospace';
        var gtw = ctx.measureText(gapLabel).width;
        ctx.fillStyle = '#0f766e';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(gapMidX - gtw / 2 - 8, gapMidY - 10, gtw + 16, 20, 4);
        else ctx.rect(gapMidX - gtw / 2 - 8, gapMidY - 10, gtw + 16, 20);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(gapLabel, gapMidX, gapMidY);
        ctx.restore();
      }

      // Floating keyboard input HUD for selected/dragged wall direct value input
      if (isSelected && this.numericInputBuffer && !this.wallChainStart) {
        var midWPt = { x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 };
        var sMid = this.worldToScreen(midWPt);
        ctx.save();
        ctx.font = '700 13px "IBM Plex Mono", monospace';
        var parsedL = this.parseDimInput(this.numericInputBuffer);
        var previewTxt = isFinite(parsedL) && (parsedL > 0 || (this.numericInputBuffer.trim() === '0')) ? (' = ' + this.formatDim(parsedL)) : '';
        var isOffsetInput = !!(this.dragState && this.dragState.type === 'move_wall') || (this.wallNumericEditMode === 'inner_offset');
        var hudText = (isOffsetInput ? '⌨ Inner Wall Dist: [ ' : '⌨ Wall Length: [ ') + this.numericInputBuffer + ' ]' + previewTxt + '  (↵ Enter to apply' + (isOffsetInput ? '' : ', Tab: Inner Dist') + ', Esc)';
        var htw = ctx.measureText(hudText).width;
        ctx.fillStyle = isOffsetInput ? '#0f766e' : '#1e3a8a';
        ctx.strokeStyle = isOffsetInput ? '#5eead4' : '#60a5fa';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(sMid.x - htw / 2 - 12, sMid.y - 14, htw + 24, 28, 6);
        else ctx.rect(sMid.x - htw / 2 - 12, sMid.y - 14, htw + 24, 28);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(hudText, sMid.x, sMid.y);
        ctx.restore();
      }

      ctx.restore();
    };

    PlanEditor.prototype.renderAllWallDimensions = function (ctx, forceAll) {
      var walls = this.project.plan.walls || [];
      var selOps = (this.selected || []).filter(function (s) { return s && s.type === 'opening'; });
      var selOpWallIds = selOps.map(function (so) {
        var op = (this.project.plan.openings || []).find(function (o) { return o && o.id === so.id; });
        return op ? op.wallId : null;
      }.bind(this));

      for (var i = 0; i < walls.length; i++) {
        var w = walls[i];
        var isSelected = this.isSelected('wall', w.id);
        var hasSelectedOp = selOpWallIds.indexOf(w.id) !== -1;
        var isPreviewTarget = !!(this.previewOpening && this.previewOpening.wallId === w.id);
        if (forceAll || isSelected || hasSelectedOp || isPreviewTarget) {
          this.renderWallDimensions(ctx, w, isSelected || hasSelectedOp || isPreviewTarget);
        }
      }
    };

    PlanEditor.prototype.renderFurniture = function (ctx) {
      var furnList = this.project.plan.furniture || [];
      for (var i = 0; i < furnList.length; i++) {
        var f = furnList[i];
        var isSelected = this.isSelected('furniture', f.id);
        var wMm = (f.dimensions && f.dimensions.W) || 1200;
        var isOS = !!((f.unitConfig && f.unitConfig.isOnlyShutter) || (f.name && /\bo\/?s\b/i.test(f.name)) || (f.costCategory && f.costCategory.indexOf('O/S') !== -1));
        var isBaseOS = isOS && (f.category === 'kitchen_fm' || f.category === 'kitchen_base' || /fm/i.test(f.name || '') || /fm/i.test(f.id || '') || (Core.isWallUnit ? !Core.isWallUnit(f.category, f.name, f.code || f.catalogItemId, f.costCategory) : true));
        var isWallUnitF = Core.isWallUnit ? Core.isWallUnit(f.category, f.name, f.code || f.catalogItemId, f.costCategory) : false;
        var isWrbOS = isOS && (f.category === 'wardrobe' || /(^|\b|_|-)(wrb|wr)[-_ ]*(o\/?s|only[-_ ]*shutter)/i.test(f.name || f.id || ''));
        var dMm = (f.dimensions && f.dimensions.D && f.dimensions.D >= 18) ?
          parseFloat(f.dimensions.D) :
          (isBaseOS ? 550 : (isWrbOS ? 18 : (isWallUnitF ? 350 : 550)));
        var wPx = wMm * this.zoom;
        var dPx = dMm * this.zoom;
        var sPos = this.worldToScreen(f.pos);

        var isColliding = (this.dragState && this.dragState.type === 'move_furniture' && this.dragState.hasCollision &&
          (this.dragState.furniture.id === f.id || (this.dragState.collidedWith && this.dragState.collidedWith.id === f.id)));

        ctx.save();
        ctx.translate(sPos.x, sPos.y);
        ctx.rotate(f.rotY || 0);

        var uTier = (typeof this.getUnitTier === 'function') ? this.getUnitTier(f) : 'floor';
        var isTierFiltered = (this.unitTierFilter && this.unitTierFilter !== 'all' && uTier !== this.unitTierFilter);
        if (isTierFiltered) {
          ctx.globalAlpha = 0.28;
        }

        // Check if L-shaped corner base/wall unit (FBCM or WBCM)
        var isLCorner = !!(
          (f.unitConfig && (f.unitConfig.geometryType === 'l_shaped_corner' || f.unitConfig.unitType === 'fbcm' || f.unitConfig.unitType === 'wbcm' || (f.unitConfig.corner && f.unitConfig.corner.enabled))) ||
          f.catalogItemId === 'fbcm' || f.id === 'fbcm' || f.id === 'f_fbcm_1' || f.catalogItemId === 'fbcm-1500' || f.catalogItemId === 'wbcm' ||
          (f.id && /fbcm|wbcm/i.test(f.id)) ||
          (f.catalogItemId && /fbcm|wbcm/i.test(f.catalogItemId)) ||
          (f.code && /fbcm|wbcm/i.test(f.code)) ||
          (f.name && /l[-_ ]*shaped.*corner|\bwbcm\b|\bfbcm\b/i.test(f.name))
        );

        // Furniture body boundary (Red if colliding!)
        var isDecor = !!(f.isDecor || f.excludeFromPricing || f.category === 'decor' || f.category === 'appliance_decor');

        if (isLCorner) {
          var isWallL = Core.isWallUnit ? Core.isWallUnit(f.category, f.name, f.code || f.catalogItemId, f.costCategory) : (f.elevation >= 1000 || (f.unitConfig && f.unitConfig.ctype === 'kwall'));
          var defLeg = isWallL ? 600 : 900;
          var defDepth = isWallL ? 300 : 550;
          var cW = (f.unitConfig && f.unitConfig.corner && f.unitConfig.corner.legW) || (f.dimensions && f.dimensions.W) || defLeg;
          var cD = (f.unitConfig && f.unitConfig.corner && f.unitConfig.corner.legD) || (f.dimensions && f.dimensions.D && f.dimensions.D >= 500 ? f.dimensions.D : (f.dimensions && f.dimensions.W ? f.dimensions.W : defLeg));
          var cDepth = (f.unitConfig && f.unitConfig.corner && f.unitConfig.corner.depth) || (f.dimensions && f.dimensions.D && f.dimensions.D < cW ? f.dimensions.D : defDepth);
          var cwPx = cW * this.zoom;
          var cdPx = cD * this.zoom;
          var depthPx = cDepth * this.zoom;

          if (isColliding) {
            ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
            ctx.strokeStyle = '#dc2626';
            ctx.lineWidth = 2.5;
          } else {
            if (isWallL) {
              ctx.fillStyle = isSelected ? 'rgba(2, 132, 199, 0.25)' : 'rgba(240, 249, 255, 0.95)';
              ctx.strokeStyle = isSelected ? '#0284c7' : '#0369a1';
              ctx.lineWidth = isSelected ? 2.5 : 1.6;
            } else {
              ctx.fillStyle = isSelected ? 'rgba(46, 123, 181, 0.22)' : 'rgba(110, 78, 53, 0.12)';
              ctx.strokeStyle = isSelected ? '#1B4F72' : '#6E4E35';
              ctx.lineWidth = isSelected ? 2 : 1.2;
            }
          }

          // 6-vertex L-shaped polygon
          ctx.beginPath();
          ctx.moveTo(-cwPx / 2, -cdPx / 2);
          ctx.lineTo(cwPx / 2, -cdPx / 2);
          ctx.lineTo(cwPx / 2, cdPx / 2);
          ctx.lineTo(cwPx / 2 - depthPx, cdPx / 2);
          ctx.lineTo(cwPx / 2 - depthPx, -cdPx / 2 + depthPx);
          ctx.lineTo(-cwPx / 2, -cdPx / 2 + depthPx);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Inside corner shutter front edges (Door 1 & Door 2)
          ctx.strokeStyle = isColliding ? '#dc2626' : (isSelected ? '#2563eb' : '#92400e');
          ctx.lineWidth = isSelected || isColliding ? 3.5 : 2.5;
          ctx.beginPath();
          ctx.moveTo(-cwPx / 2, -cdPx / 2 + depthPx);
          ctx.lineTo(cwPx / 2 - depthPx, -cdPx / 2 + depthPx);
          ctx.lineTo(cwPx / 2 - depthPx, cdPx / 2);
          ctx.stroke();

          // Handle indicator pill at inside corner junction
          ctx.fillStyle = isColliding ? '#dc2626' : (isSelected ? '#1d4ed8' : '#1f2937');
          ctx.fillRect(cwPx / 2 - depthPx - 5, -cdPx / 2 + depthPx - 5, 10, 10);
        } else if (isColliding) {
          ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
          ctx.fillRect(-wPx / 2, -dPx / 2, wPx, dPx);
          ctx.strokeStyle = '#dc2626';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(-wPx / 2, -dPx / 2, wPx, dPx);
        } else if (isDecor) {
          ctx.fillStyle = isSelected ? 'rgba(16, 185, 129, 0.28)' : 'rgba(240, 253, 244, 0.95)';
          ctx.fillRect(-wPx / 2, -dPx / 2, wPx, dPx);
          ctx.strokeStyle = isSelected ? '#047857' : '#059669';
          ctx.lineWidth = isSelected ? 2.5 : 1.6;
          ctx.strokeRect(-wPx / 2, -dPx / 2, wPx, dPx);
        } else {
          var isWallUnitItem = Core.isWallUnit ? Core.isWallUnit(f.category, f.name, f.code || f.catalogItemId, f.costCategory) : false;
          if (isWallUnitItem) {
            // Wall unit: Distinctive clean architectural cyan/blue border with corner ticks
            ctx.fillStyle = isSelected ? 'rgba(2, 132, 199, 0.25)' : 'rgba(240, 249, 255, 0.95)';
            ctx.fillRect(-wPx / 2, -dPx / 2, wPx, dPx);
            ctx.strokeStyle = isSelected ? '#0284c7' : '#0369a1';
            ctx.lineWidth = isSelected ? 2.5 : 1.6;
            ctx.strokeRect(-wPx / 2, -dPx / 2, wPx, dPx);
            ctx.strokeStyle = 'rgba(2, 132, 199, 0.4)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(-wPx / 2, -dPx / 2 + 10); ctx.lineTo(-wPx / 2 + 10, -dPx / 2);
            ctx.moveTo(wPx / 2 - 10, -dPx / 2); ctx.lineTo(wPx / 2, -dPx / 2 + 10);
            ctx.stroke();
          } else {
            var isWardrobeOrStorage = (
              (f.category === 'wardrobe' || f.category === 'tall' || f.category === 'storage') ||
              /wardrobe|almirah|cupboard|closet|dress|store|cabinet|tv.*unit/i.test(f.name) ||
              /wardrobe|almirah|cupboard/i.test(f.catalogItemId || '')
            );

            if (isWardrobeOrStorage) {
              // Warm architectural wood finish with authentic diagonal cross-hatching (as in reference floor plan)
              ctx.fillStyle = isSelected ? 'rgba(37, 99, 235, 0.22)' : 'rgba(212, 163, 115, 0.42)';
              ctx.fillRect(-wPx / 2, -dPx / 2, wPx, dPx);
              ctx.strokeStyle = isSelected ? '#1d4ed8' : '#78350f';
              ctx.lineWidth = isSelected ? 2.5 : 1.6;
              ctx.strokeRect(-wPx / 2, -dPx / 2, wPx, dPx);

              // Internal architectural diagonal slash hatch lines (/ / / /)
              ctx.save();
              ctx.beginPath();
              ctx.rect(-wPx / 2, -dPx / 2, wPx, dPx);
              ctx.clip();

              ctx.strokeStyle = isSelected ? 'rgba(37, 99, 235, 0.35)' : 'rgba(120, 53, 15, 0.3)';
              ctx.lineWidth = 1;
              var hatchSpacing = 14;
              var totalSpan = wPx + dPx;
              for (var hx = -totalSpan; hx <= totalSpan; hx += hatchSpacing) {
                ctx.beginPath();
                ctx.moveTo(hx - dPx, -dPx / 2);
                ctx.lineTo(hx + dPx, dPx / 2);
                ctx.stroke();
              }
              ctx.restore();
            } else {
              // Base / Tall unit: Crisp architectural white card with elegant dark slate border
              ctx.fillStyle = isSelected ? 'rgba(37, 99, 235, 0.16)' : 'rgba(255, 255, 255, 0.96)';
              ctx.fillRect(-wPx / 2, -dPx / 2, wPx, dPx);
              ctx.strokeStyle = isSelected ? '#2563eb' : '#334155';
              ctx.lineWidth = isSelected ? 2.5 : 1.6;
              ctx.strokeRect(-wPx / 2, -dPx / 2, wPx, dPx);
            }
          }
        }

        if (isDecor) {
          var dType = f.decorType || (
            (f.name.toLowerCase().indexOf('sink') !== -1) ? 'sink' :
              (f.name.toLowerCase().indexOf('hob') !== -1 || f.name.toLowerCase().indexOf('stove') !== -1 || f.name.toLowerCase().indexOf('burner') !== -1 || f.name.toLowerCase().indexOf('component_2') !== -1) ? 'gas_hob' :
                (f.name.toLowerCase().indexOf('dish') !== -1) ? 'dishwasher' :
                  (f.name.toLowerCase().indexOf('washing') !== -1 || f.name.toLowerCase().indexOf('aeg') !== -1) ? 'washing_machine' :
                    (f.name.toLowerCase().indexOf('ro') !== -1 || f.name.toLowerCase().indexOf('purifier') !== -1 || f.name.toLowerCase().indexOf('kent') !== -1) ? 'ro_purifier' :
                      (f.name.toLowerCase().indexOf('dining') !== -1 || f.name.toLowerCase().indexOf('1ewt') !== -1 || (f.name.toLowerCase().indexOf('table') !== -1 && f.name.toLowerCase().indexOf('top') === -1)) ? 'dining_table' :
                        (f.name.toLowerCase().indexOf('mariam') !== -1) ? 'mariam_bed' :
                          (f.name.toLowerCase().indexOf('kid') !== -1 && f.name.toLowerCase().indexOf('bed') !== -1) ? 'kid_bed' :
                            (f.name.toLowerCase().indexOf('bed') !== -1) ? 'bed' :
                              (f.name.toLowerCase().indexOf('collection') !== -1 || f.name.toLowerCase().indexOf('sectional') !== -1) ? 'sofa_collection' :
                                (f.name.toLowerCase().indexOf('sofa') !== -1 || f.name.toLowerCase().indexOf('couch') !== -1) ? 'sofa' :
                                  (f.name.toLowerCase().indexOf('chair') !== -1 || f.name.toLowerCase().indexOf('armchair') !== -1) ? 'chair' :
                                    (f.name.toLowerCase().indexOf('stool') !== -1) ? 'stool' :
                                      (f.name.toLowerCase().indexOf('mirror') !== -1) ? 'mirror' :
                                        (f.name.toLowerCase().indexOf('tv') !== -1) ? 'tv' :
                                          (f.name.toLowerCase().indexOf('plant') !== -1) ? 'plant' : 'general'
          );

          ctx.strokeStyle = isSelected ? '#047857' : '#059669';
          ctx.fillStyle = isSelected ? '#047857' : '#059669';
          ctx.lineWidth = 1.2;

          if (dType === 'sink' && wPx >= 12 && dPx >= 12) {
            // Basin cutout & drain
            var bW = Math.max(4, wPx * 0.52), bD = Math.max(4, dPx * 0.74), bX = -wPx * 0.2;
            ctx.strokeRect(bX - bW / 2, -bD / 2, bW, bD);
            ctx.beginPath(); ctx.arc(bX, 0, Math.max(0.5, Math.min(bW, bD) * 0.16), 0, Math.PI * 2); ctx.stroke();
            // Faucet
            ctx.beginPath(); ctx.arc(bX, -bD / 2 + 6, Math.max(0.5, Math.min(4, bD * 0.15)), 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.moveTo(bX, -bD / 2 + 6); ctx.lineTo(bX, -bD / 2 + 16); ctx.stroke();
            // Drainboard ribs
            var dbW = Math.max(2, wPx * 0.36), dbX = wPx * 0.26;
            for (var r = -2; r <= 2; r++) {
              ctx.beginPath(); ctx.moveTo(dbX - dbW / 2 + 4, r * (bD / 6)); ctx.lineTo(dbX + dbW / 2 - 4, r * (bD / 6)); ctx.stroke();
            }
          } else if (dType === 'gas_hob' && wPx >= 12 && dPx >= 12) {
            // 2 Burners with crosshairs
            var hR1 = Math.max(0.5, Math.min(wPx, dPx) * 0.22);
            var hR2 = Math.max(0.2, Math.min(wPx, dPx) * 0.11);
            [-wPx * 0.25, wPx * 0.25].forEach(function (bx) {
              ctx.beginPath(); ctx.arc(bx, -dPx * 0.05, hR1, 0, Math.PI * 2); ctx.stroke();
              ctx.beginPath(); ctx.arc(bx, -dPx * 0.05, hR2, 0, Math.PI * 2); ctx.fill();
              ctx.beginPath(); ctx.moveTo(bx - Math.max(0.5, Math.min(wPx, dPx) * 0.26), -dPx * 0.05); ctx.lineTo(bx + Math.max(0.5, Math.min(wPx, dPx) * 0.26), -dPx * 0.05); ctx.stroke();
              ctx.beginPath(); ctx.moveTo(bx, -dPx * 0.05 - Math.max(0.5, Math.min(wPx, dPx) * 0.26)); ctx.lineTo(bx, -dPx * 0.05 + Math.max(0.5, Math.min(wPx, dPx) * 0.26)); ctx.stroke();
            });
            // 2 Knobs at front
            [-wPx * 0.14, wPx * 0.14].forEach(function (kx) {
              ctx.beginPath(); ctx.arc(kx, dPx / 2 - 6, Math.max(0.5, Math.min(3, dPx * 0.1)), 0, Math.PI * 2); ctx.fill();
            });
          } else if (dType === 'washing_machine' && wPx >= 12 && dPx >= 12) {
            // Outer circular door & inner drum
            ctx.beginPath(); ctx.arc(0, 0, Math.max(0.5, Math.min(wPx, dPx) * 0.36), 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.arc(0, 0, Math.max(0.3, Math.min(wPx, dPx) * 0.24), 0, Math.PI * 2); ctx.stroke();
            // Detergent drawer
            ctx.strokeRect(-wPx / 2 + 4, -dPx / 2 + 4, Math.max(2, wPx * 0.26), Math.max(2, dPx * 0.2));
          } else if (dType === 'dining_table') {
            // 4 chair outlines around table
            var chW = Math.max(2, wPx * 0.3), chD = Math.max(2, Math.min(8, dPx * 0.15));
            ctx.strokeRect(-wPx * 0.35, dPx / 2 + 2, chW, chD);
            ctx.strokeRect(wPx * 0.05, dPx / 2 + 2, chW, chD);
            ctx.strokeRect(-wPx * 0.35, -dPx / 2 - 10, chW, chD);
            ctx.strokeRect(wPx * 0.05, -dPx / 2 - 10, chW, chD);
          } else if (dType === 'bed' || dType === 'master_bed' || dType === 'mariam_bed') {
            // Architectural Master Bed CAD Symbol (Headboard, 2 Pillows, Duvet Fold-Over & Side Tables)
            var hbH = dPx * 0.12;
            // Headboard
            ctx.fillStyle = isSelected ? '#047857' : '#334155';
            ctx.fillRect(-wPx / 2, -dPx / 2, wPx, hbH);
            ctx.strokeRect(-wPx / 2, -dPx / 2, wPx, hbH);

            // 2 King Pillows
            var pillW = wPx * 0.38, pillH = dPx * 0.18, pillY = -dPx / 2 + hbH + 4;
            ctx.fillStyle = isSelected ? 'rgba(4, 120, 87, 0.15)' : '#ffffff';
            ctx.fillRect(-wPx * 0.24 - pillW / 2, pillY, pillW, pillH);
            ctx.strokeRect(-wPx * 0.24 - pillW / 2, pillY, pillW, pillH);
            ctx.fillRect(wPx * 0.24 - pillW / 2, pillY, pillW, pillH);
            ctx.strokeRect(wPx * 0.24 - pillW / 2, pillY, pillW, pillH);

            // Duvet / Quilt fold-over line across middle
            var duvetY = -dPx / 2 + hbH + pillH + dPx * 0.1;
            ctx.beginPath();
            ctx.moveTo(-wPx / 2 + 4, duvetY);
            ctx.quadraticCurveTo(0, duvetY + dPx * 0.12, wPx / 2 - 4, duvetY);
            ctx.stroke();

            // Bottom blanket cover
            ctx.fillStyle = isSelected ? 'rgba(4, 120, 87, 0.12)' : 'rgba(148, 163, 184, 0.2)';
            ctx.fillRect(-wPx / 2 + 5, duvetY + dPx * 0.08, wPx - 10, dPx / 2 - (duvetY + dPx * 0.08) - 5);
            ctx.strokeRect(-wPx / 2 + 5, duvetY + dPx * 0.08, wPx - 10, dPx / 2 - (duvetY + dPx * 0.08) - 5);

            // If Mariam bed set: render attached side nightstands with table lamps!
            if (dType === 'mariam_bed') {
              var nsW = Math.max(14, wPx * 0.18);
              var nsH = dPx * 0.28;
              // Left nightstand
              ctx.strokeRect(-wPx / 2 - nsW, -dPx / 2, nsW, nsH);
              ctx.beginPath(); ctx.arc(-wPx / 2 - nsW / 2, -dPx / 2 + nsH / 2, Math.max(0.5, nsW * 0.28), 0, Math.PI * 2); ctx.stroke();
              // Right nightstand
              ctx.strokeRect(wPx / 2, -dPx / 2, nsW, nsH);
              ctx.beginPath(); ctx.arc(wPx / 2 + nsW / 2, -dPx / 2 + nsH / 2, Math.max(0.5, nsW * 0.28), 0, Math.PI * 2); ctx.stroke();
            }
          } else if (dType === 'kid_bed') {
            // Kid Single Bed (Headboard, 1 Pillow & Duvet)
            var kHbH = dPx * 0.14;
            ctx.fillStyle = isSelected ? '#047857' : '#334155';
            ctx.fillRect(-wPx / 2, -dPx / 2, wPx, kHbH);
            ctx.strokeRect(-wPx / 2, -dPx / 2, wPx, kHbH);

            var kPillW = wPx * 0.65, kPillH = dPx * 0.22, kPillY = -dPx / 2 + kHbH + 4;
            ctx.fillStyle = isSelected ? 'rgba(4, 120, 87, 0.15)' : '#ffffff';
            ctx.fillRect(-kPillW / 2, kPillY, kPillW, kPillH);
            ctx.strokeRect(-kPillW / 2, kPillY, kPillW, kPillH);

            // Duvet fold line
            var kDuvetY = kPillY + kPillH + dPx * 0.12;
            ctx.beginPath();
            ctx.moveTo(-wPx / 2 + 4, kDuvetY);
            ctx.lineTo(wPx / 2 - 4, kDuvetY);
            ctx.stroke();
            ctx.strokeRect(-wPx / 2 + 6, kDuvetY + 4, wPx - 12, dPx / 2 - kDuvetY - 10);
          } else if (dType === 'sofa_collection' || dType === 'sofa') {
            // Architectural Sofa CAD Symbol (Backrest, Armrests, Cushions & Throw Pillows)
            var armW = Math.max(8, wPx * 0.12);
            var backD = Math.max(8, dPx * 0.22);
            // Backrest
            ctx.strokeRect(-wPx / 2, -dPx / 2, wPx, backD);
            // Left & Right Armrests
            ctx.strokeRect(-wPx / 2, -dPx / 2, armW, dPx);
            ctx.strokeRect(wPx / 2 - armW, -dPx / 2, armW, dPx);

            // Seat cushions (2 or 3 segments)
            var innerW = wPx - 2 * armW;
            var numCush = (wPx > 100) ? 3 : 2;
            var cushW = innerW / numCush;
            for (var c = 0; c < numCush; c++) {
              ctx.strokeRect(-wPx / 2 + armW + c * cushW + 1, -dPx / 2 + backD + 1, cushW - 2, dPx - backD - 4);
            }

            // Accent throw cushions at armrests (angled small rectangles)
            var pilSz = Math.min(armW * 1.4, 16);
            ctx.save();
            ctx.translate(-wPx / 2 + armW + 4, -dPx / 2 + backD + 6);
            ctx.rotate(0.35);
            ctx.strokeRect(-pilSz / 2, -pilSz / 3, pilSz, pilSz * 0.65);
            ctx.restore();

            ctx.save();
            ctx.translate(wPx / 2 - armW - 4, -dPx / 2 + backD + 6);
            ctx.rotate(-0.35);
            ctx.strokeRect(-pilSz / 2, -pilSz / 3, pilSz, pilSz * 0.65);
            ctx.restore();
          } else if (dType === 'chair') {
            // Architectural Accent Armchair (Curved Backrest, Armrests & Seat Cushion)
            var chArmW = Math.max(4, wPx * 0.14);
            var chBackD = Math.max(4, dPx * 0.25);
            var chArcR = Math.max(0.5, wPx / 2 - 2);
            // Curved backrest arc
            ctx.beginPath();
            ctx.arc(0, -dPx / 2 + chBackD, chArcR, Math.PI, 0);
            ctx.stroke();
            // Armrests
            ctx.strokeRect(-wPx / 2, -dPx / 2 + chBackD * 0.5, chArmW, Math.max(2, dPx - chBackD * 0.5));
            ctx.strokeRect(wPx / 2 - chArmW, -dPx / 2 + chBackD * 0.5, chArmW, Math.max(2, dPx - chBackD * 0.5));
            // Seat cushion
            ctx.strokeRect(-wPx / 2 + chArmW + 2, -dPx / 2 + chBackD + 2, Math.max(2, wPx - 2 * chArmW - 4), Math.max(2, dPx - chBackD - 6));
          } else if (dType === 'stool') {
            // Architectural Bar / Dressing Stool (Circular cushion with cross bracing)
            var stR = Math.max(0.5, Math.min(wPx, dPx) * 0.42);
            ctx.beginPath(); ctx.arc(0, 0, stR, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.arc(0, 0, Math.max(0.2, stR * 0.65), 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.arc(0, 0, Math.max(0.5, Math.min(3, stR * 0.2)), 0, Math.PI * 2); ctx.fill();
          } else if (dType === 'mirror') {
            // Architectural Vanity Mirror (Double reflective lines + wall clip brackets)
            ctx.strokeRect(-wPx / 2 + 4, -dPx / 2 + 2, Math.max(2, wPx - 8), Math.max(2, dPx - 4));
            // Reflective hash lines
            [-wPx * 0.2, 0, wPx * 0.2].forEach(function (mx) {
              ctx.beginPath();
              ctx.moveTo(mx - 6, dPx / 2 - 4);
              ctx.lineTo(mx + 6, -dPx / 2 + 4);
              ctx.stroke();
            });
            // Mounting brackets
            ctx.fillRect(-wPx / 2, -dPx / 2, 4, dPx);
            ctx.fillRect(wPx / 2 - 4, -dPx / 2, 4, dPx);
          } else if (dType === 'tv') {
            // Modern Smart TV Screen with Console Stand
            var scrThick = Math.max(4, dPx * 0.25);
            ctx.fillStyle = isSelected ? '#047857' : '#0f172a';
            ctx.fillRect(-wPx / 2 + 2, dPx / 2 - scrThick, Math.max(2, wPx - 4), Math.max(2, scrThick - 2));
            ctx.strokeRect(-wPx / 2 + 2, dPx / 2 - scrThick, Math.max(2, wPx - 4), Math.max(2, scrThick - 2));
            // Console credenza behind screen
            ctx.strokeRect(-wPx / 2 + 6, -dPx / 2 + 4, Math.max(2, wPx - 12), Math.max(2, dPx - scrThick - 6));
          } else if (dType === 'plant' || dType === 'tall_planter') {
            var plR = Math.max(0.5, Math.min(wPx, dPx) * 0.35);
            ctx.beginPath(); ctx.arc(0, 0, plR, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(-plR * 0.7, 0); ctx.lineTo(plR * 0.7, 0); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, -plR * 0.7); ctx.lineTo(0, plR * 0.7); ctx.stroke();
          } else if (dType === 'ceiling_fan') {
            var cfR = Math.max(4, Math.min(wPx, dPx) * 0.45);
            ctx.beginPath(); ctx.arc(0, 0, Math.max(2, cfR * 0.16), 0, Math.PI * 2); ctx.stroke();
            for (var fb = 0; fb < 3; fb++) {
              var fa = (fb * Math.PI * 2) / 3;
              ctx.beginPath();
              ctx.moveTo(0, 0);
              ctx.lineTo(Math.cos(fa) * cfR, Math.sin(fa) * cfR);
              ctx.stroke();
            }
          } else if (dType === 'floor_lamp' || dType === 'pendant_light' || dType === 'chandelier' || dType === 'wall_sconce' || dType === 'ottoman' || dType === 'mirror_round') {
            var cR = Math.max(2, Math.min(wPx, dPx) * 0.44);
            ctx.beginPath(); ctx.arc(0, 0, cR, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.arc(0, 0, cR * 0.55, 0, Math.PI * 2); ctx.stroke();
          } else if (dType === 'carpet') {
            ctx.strokeRect(-wPx / 2 + 3, -dPx / 2 + 3, Math.max(2, wPx - 6), Math.max(2, dPx - 6));
            ctx.strokeRect(-wPx / 2 + 9, -dPx / 2 + 9, Math.max(2, wPx - 18), Math.max(2, dPx - 18));
          } else if (dType === 'bathtub') {
            ctx.strokeRect(-wPx / 2 + 5, -dPx / 2 + 5, Math.max(2, wPx - 10), Math.max(2, dPx - 10));
            ctx.beginPath(); ctx.arc(wPx * 0.32, 0, Math.max(1.5, Math.min(wPx, dPx) * 0.08), 0, Math.PI * 2); ctx.stroke();
          } else if (dType === 'toilet') {
            ctx.strokeRect(-wPx / 2 + 2, -dPx / 2 + 2, Math.max(2, wPx - 4), Math.max(2, dPx * 0.30));
            ctx.beginPath(); ctx.ellipse ? (ctx.ellipse(0, dPx * 0.14, Math.max(2, wPx * 0.38), Math.max(2, dPx * 0.32), 0, 0, Math.PI * 2), ctx.stroke()) : (ctx.arc(0, dPx * 0.14, Math.max(2, Math.min(wPx, dPx) * 0.32), 0, Math.PI * 2), ctx.stroke());
          } else {
            // Subtle inner border for general decor
            ctx.strokeRect(-wPx / 2 + 4, -dPx / 2 + 4, Math.max(2, wPx - 8), Math.max(2, dPx - 8));
          }
        } else if (!isLCorner) {
          // Shutter dividers
          var numShutters = (f.unitConfig && f.unitConfig.shutters) || (wMm > 1200 ? 3 : wMm > 600 ? 2 : 1);
          if (numShutters > 1) {
            ctx.strokeStyle = isColliding ? '#dc2626' : (isSelected ? 'rgba(27, 79, 114, 0.35)' : 'rgba(110, 78, 53, 0.25)');
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (var s = 1; s < numShutters; s++) {
              var sx = -wPx / 2 + s * (wPx / numShutters);
              ctx.moveTo(sx, -dPx / 2);
              ctx.lineTo(sx, dPx / 2);
            }
            ctx.stroke();
          }

          // Front Shutter / Door edge (at +dPx/2) - clearly distinguishes front from back
          ctx.strokeStyle = isColliding ? '#dc2626' : (isSelected ? '#2563eb' : '#92400e');
          ctx.lineWidth = isSelected || isColliding ? 3.5 : 2.5;
          ctx.beginPath();
          ctx.moveTo(-wPx / 2, dPx / 2);
          ctx.lineTo(wPx / 2, dPx / 2);
          ctx.stroke();

          var isRollingShutterUnit = !!(
            (f.id && /wfm60[-_ ]*roll/i.test(f.id)) ||
            (f.catalogItemId && /wfm60[-_ ]*roll/i.test(f.catalogItemId)) ||
            (f.code && /wfm60[-_ ]*roll/i.test(f.code)) ||
            (f.unitConfig && (f.unitConfig.isRollingShutter || f.unitConfig.shutterType === 'rolling_shutter' || f.unitConfig.unitType === 'wfm60-roll')) ||
            /rolling\s*shutter/i.test(f.name || '')
          );
          var hasFixedPanelUnit = !!(f.unitConfig && f.unitConfig.fixedPanel && f.unitConfig.fixedPanel.enabled);

          if (isRollingShutterUnit) {
            // Rolling tambour shutter horizontal slats pattern
            ctx.save();
            ctx.strokeStyle = isSelected ? 'rgba(37, 99, 235, 0.45)' : 'rgba(100, 116, 139, 0.45)';
            ctx.lineWidth = 1;
            var numSlats = 7;
            var slatStep = dPx / (numSlats + 1);
            for (var si = 1; si <= numSlats; si++) {
              var sy = -dPx / 2 + si * slatStep;
              ctx.beginPath();
              ctx.moveTo(-wPx / 2 + 3, sy);
              ctx.lineTo(wPx / 2 - 3, sy);
              ctx.stroke();
            }
            // Full-width grip handle bar along front edge
            ctx.fillStyle = isSelected ? '#1d4ed8' : '#334155';
            ctx.fillRect(-wPx / 2 + 4, dPx / 2 - 5, wPx - 8, 4);
            ctx.restore();
          } else if (hasFixedPanelUnit) {
            // FCM Fixed Panel division
            var isLtUnit = (f.unitConfig && f.unitConfig.openShutter && f.unitConfig.openShutter.opening === 'left') || /fcm[-_ ]*lt/i.test(f.id || f.name || '');
            var fWidthMm = (f.unitConfig.fixedPanel && f.unitConfig.fixedPanel.width) || 600;
            var fWidthRatio = Math.min(0.85, Math.max(0.15, fWidthMm / wMm));
            var divPx = isLtUnit ? (-wPx / 2 + (1 - fWidthRatio) * wPx) : (-wPx / 2 + fWidthRatio * wPx);
            ctx.save();
            ctx.strokeStyle = isSelected ? '#2563eb' : '#64748b';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(divPx, -dPx / 2);
            ctx.lineTo(divPx, dPx / 2);
            ctx.stroke();
            ctx.setLineDash([]);
            // Front handle on operable side only
            ctx.fillStyle = isColliding ? '#dc2626' : (isSelected ? '#1d4ed8' : '#1f2937');
            var handleCenter = isLtUnit ? (-wPx / 2 + (divPx - (-wPx / 2)) / 2) : (divPx + (wPx / 2 - divPx) / 2);
            ctx.fillRect(handleCenter - 10, dPx / 2 - 2, 20, 4);
            ctx.restore();
          } else {
            // Front handle pill indicator
            ctx.fillStyle = isColliding ? '#dc2626' : (isSelected ? '#1d4ed8' : '#1f2937');
            ctx.fillRect(-10, dPx / 2 - 2, 20, 4);
          }

          // Built-in Appliance Symbols on Floor/Base Units (HOB & Sink)
          var hasHobAppliance = !isDecor && !!(f.unitConfig && (f.unitConfig.appliance === 'hob' || f.unitConfig.hasHob));
          var hasSinkAppliance = !isDecor && !!(f.unitConfig && (f.unitConfig.appliance === 'sink' || f.unitConfig.hasSink));

          if (hasHobAppliance && wPx >= 16 && dPx >= 16) {
            ctx.save();
            ctx.strokeStyle = isSelected ? '#b45309' : '#d97706';
            ctx.fillStyle = isSelected ? '#b45309' : '#d97706';
            ctx.lineWidth = 1.3;
            var cW = Math.max(6, Math.min(wPx * 0.85, wPx - 6)), cD = Math.max(6, Math.min(dPx * 0.78, dPx - 6));
            ctx.strokeRect(-cW / 2, -cD / 2, cW, cD);
            var burnerR = Math.max(0.5, Math.min(cW, cD) * 0.24);
            var burnerInnerR = Math.max(0.2, Math.min(cW, cD) * 0.11);
            [-cW * 0.25, cW * 0.25].forEach(function (bx) {
              ctx.beginPath(); ctx.arc(bx, -cD * 0.06, burnerR, 0, Math.PI * 2); ctx.stroke();
              ctx.beginPath(); ctx.arc(bx, -cD * 0.06, burnerInnerR, 0, Math.PI * 2); ctx.fill();
              ctx.beginPath(); ctx.moveTo(bx - burnerR * 1.15, -cD * 0.06); ctx.lineTo(bx + burnerR * 1.15, -cD * 0.06); ctx.stroke();
              ctx.beginPath(); ctx.moveTo(bx, -cD * 0.06 - burnerR * 1.15); ctx.lineTo(bx, -cD * 0.06 + burnerR * 1.15); ctx.stroke();
            });
            [-cW * 0.16, 0, cW * 0.16].forEach(function (kx) {
              var knobR = Math.max(0.5, Math.min(2.5, cD * 0.15));
              ctx.beginPath(); ctx.arc(kx, cD / 2 - knobR - 1, knobR, 0, Math.PI * 2); ctx.fill();
            });
            ctx.restore();
          } else if (hasSinkAppliance && wPx >= 16 && dPx >= 16) {
            ctx.save();
            ctx.strokeStyle = isSelected ? '#0369a1' : '#0284c7';
            ctx.fillStyle = isSelected ? '#0369a1' : '#0284c7';
            ctx.lineWidth = 1.3;
            var sW = Math.max(6, Math.min(wPx * 0.88, wPx - 6)), sD = Math.max(6, Math.min(dPx * 0.82, dPx - 6));
            ctx.strokeRect(-sW / 2, -sD / 2, sW, sD);
            var bowlW = Math.max(3, sW * 0.55), bowlD = Math.max(3, sD * 0.82), bowlX = -sW * 0.18;
            ctx.strokeRect(bowlX - bowlW / 2, -bowlD / 2, bowlW, bowlD);
            var drainR = Math.max(0.5, Math.min(bowlW, bowlD) * 0.16);
            ctx.beginPath(); ctx.arc(bowlX, 0, drainR, 0, Math.PI * 2); ctx.stroke();
            var faucetR = Math.max(0.5, Math.min(3.5, bowlD * 0.15));
            ctx.beginPath(); ctx.arc(bowlX, -bowlD / 2 + 5, faucetR, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.moveTo(bowlX, -bowlD / 2 + 5); ctx.lineTo(bowlX, -bowlD / 2 + Math.min(14, bowlD * 0.35)); ctx.stroke();
            var drW = Math.max(2, sW * 0.32), drX = sW * 0.28;
            for (var dr = -2; dr <= 2; dr++) {
              ctx.beginPath();
              ctx.moveTo(drX - drW / 2 + 3, dr * (bowlD / 6));
              ctx.lineTo(drX + drW / 2 - 3, dr * (bowlD / 6));
              ctx.stroke();
            }
            ctx.restore();
          }
        }

        // Labels: Name + Size (Clean LOD: only show detailed labels when zoomed in or selected)
        var showUnitDetails = isSelected || (this.zoom >= 0.055 && wPx >= 35 && dPx >= 25);
        if (showUnitDetails) {
          ctx.fillStyle = isColliding ? '#991b1b' : (isDecor ? '#065f46' : (isSelected ? '#1e3a8a' : '#0f172a'));
          ctx.font = '700 11px "IBM Plex Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(f.name + (isDecor ? ' (₹0)' : ''), 0, -6);

          ctx.fillStyle = isColliding ? '#dc2626' : (isDecor ? '#047857' : (isSelected ? '#1d4ed8' : '#475569'));
          ctx.font = '600 9.5px "IBM Plex Mono", monospace';
          if (isLCorner) {
            var legWVal = (f.unitConfig && f.unitConfig.corner && f.unitConfig.corner.legW) || wMm;
            var legDVal = (f.unitConfig && f.unitConfig.corner && f.unitConfig.corner.legD) || wMm;
            var depthVal = (f.unitConfig && f.unitConfig.corner && f.unitConfig.corner.depth) || dMm;
            var shAVal = Math.max(0, Math.round(legWVal - depthVal));
            var shBVal = Math.max(0, Math.round(legDVal - depthVal));
            ctx.fillText('A: ' + Math.round(legWVal) + ' (Sh: ' + shAVal + ') · B: ' + Math.round(legDVal) + ' (Sh: ' + shBVal + ') mm', 0, 8);
          } else {
            ctx.fillText(Math.round(wMm) + ' × ' + Math.round(dMm) + ' mm', 0, 8);
          }

          // Elevation badge if wall mounted or elevated (Elevation > 0)
          var elevMm = f.elevation !== undefined ? f.elevation : ((f.pos && f.pos.z) || 0);
          if (elevMm > 0) {
            ctx.fillStyle = isDecor ? '#059669' : '#0284c7';
            ctx.font = '700 8.5px "IBM Plex Mono", monospace';
            ctx.fillText('▲ ' + Math.round(elevMm) + ' mm AFFL', 0, 21);
          }
        }

        // If colliding, draw prominent Overlap Detected warning pill badge
        if (isColliding) {
          var warnTxt = '⚠️ Overlap Detected';
          ctx.font = '700 10.5px "IBM Plex Sans", sans-serif';
          var tw = ctx.measureText(warnTxt).width;
          ctx.fillStyle = '#dc2626';
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(-tw / 2 - 6, -dPx / 2 - 22, tw + 12, 17, 4);
          else ctx.rect(-tw / 2 - 6, -dPx / 2 - 22, tw + 12, 17);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.fillText(warnTxt, 0, -dPx / 2 - 13);
        }

        // Connection dots on units removed per user request for visual cleanliness

        // If actively dragging and snapped/jointed, display snap feedback badge
        if (this.dragState && this.dragState.type === 'move_furniture' && this.dragState.furniture.id === f.id && this.dragState.snapInfo) {
          var sInfo = this.dragState.snapInfo;
          if (sInfo.type === 'unit_joint') {
            var jTxt = sInfo.badgeLabel || '✓ Jointed with Unit';
            ctx.font = '700 10.5px "IBM Plex Sans", sans-serif';
            var jw = ctx.measureText(jTxt).width;
            ctx.fillStyle = '#059669';
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(-jw / 2 - 8, -dPx / 2 - 24, jw + 16, 18, 5);
            else ctx.rect(-jw / 2 - 8, -dPx / 2 - 24, jw + 16, 18);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.fillText(jTxt, 0, -dPx / 2 - 14);
          } else if (sInfo.type === 'wall_snap') {
            var wTxt = sInfo.badgeLabel || '✓ Snapped Flush to Wall';
            ctx.font = '700 10.5px "IBM Plex Sans", sans-serif';
            var ww = ctx.measureText(wTxt).width;
            ctx.fillStyle = '#0284c7';
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(-ww / 2 - 8, -dPx / 2 - 24, ww + 16, 18, 5);
            else ctx.rect(-ww / 2 - 8, -dPx / 2 - 24, ww + 16, 18);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.fillText(wTxt, 0, -dPx / 2 - 14);
          } else if (sInfo.type === 'decor_on_unit') {
            var dTxt = sInfo.badgeLabel || '✓ Placed on Top of Unit';
            ctx.font = '700 10.5px "IBM Plex Sans", sans-serif';
            var dw = ctx.measureText(dTxt).width;
            ctx.fillStyle = '#059669';
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(-dw / 2 - 8, -dPx / 2 - 24, dw + 16, 18, 5);
            else ctx.rect(-dw / 2 - 8, -dPx / 2 - 24, dw + 16, 18);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.fillText(dTxt, 0, -dPx / 2 - 14);
          }
        }

        ctx.restore();
      }
    };

    // Render placed CAD Dimension lines (mm / cm / feet & inches)
    PlanEditor.prototype.renderDimensions = function (ctx) {
      var dims = (this.project && this.project.plan && this.project.plan.dimensions) || [];
      if (!dims.length) return;

      for (var i = 0; i < dims.length; i++) {
        var d = dims[i];
        var isSelected = this.isSelected('dimension', d.id);
        var hideTextOnZoomOut = (this.zoom < 0.055 && !isSelected);

        var sP1 = this.worldToScreen(d.p1);
        var sP2 = this.worldToScreen(d.p2);
        var dx = sP2.x - sP1.x;
        var dy = sP2.y - sP1.y;
        var len = Math.hypot(dx, dy);
        if (len < 4) continue;

        var ux = dx / len;
        var uy = dy / len;
        var nx = -uy;
        var ny = ux;

        var distMm = d.distMm || Math.round(Vec2.dist(d.p1, d.p2));
        var dimsFmt = this.formatAllDims(distMm);

        ctx.save();
        // Dimension main line
        ctx.strokeStyle = isSelected ? '#2563EB' : '#475569';
        ctx.lineWidth = isSelected ? 2.5 : 1.5;
        ctx.beginPath();
        ctx.moveTo(sP1.x, sP1.y);
        ctx.lineTo(sP2.x, sP2.y);
        ctx.stroke();

        // CAD Architectural 45-degree ticks at both ends
        var tickLen = 6;
        [sP1, sP2].forEach(function (pt) {
          ctx.beginPath();
          ctx.moveTo(pt.x - (ux + nx) * tickLen, pt.y - (uy + ny) * tickLen);
          ctx.lineTo(pt.x + (ux + nx) * tickLen, pt.y + (uy + ny) * tickLen);
          ctx.stroke();

          // Terminal dot
          ctx.fillStyle = isSelected ? '#1D4ED8' : '#334155';
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 2.5, 0, Math.PI * 2);
          ctx.fill();
        });

        if (!hideTextOnZoomOut) {
          // Dimension text pill centered at midpoint with crisp, high-contrast readable typography
          var midX = (sP1.x + sP2.x) / 2;
          var midY = (sP1.y + sP2.y) / 2;
          var txt = dimsFmt.combined; // e.g. "1200 mm · 120 cm · 3' 11\""
          ctx.font = isSelected ? '700 12px "IBM Plex Sans", -apple-system, sans-serif' : '700 11px "IBM Plex Sans", -apple-system, sans-serif';
          var tw = ctx.measureText(txt).width;

          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = isSelected ? '#2563EB' : '#64748B';
          ctx.lineWidth = isSelected ? 1.5 : 1.2;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(midX - tw / 2 - 8, midY - 10, tw + 16, 20, 4);
          else ctx.rect(midX - tw / 2 - 8, midY - 10, tw + 16, 20);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = isSelected ? '#1D4ED8' : '#0F172A';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(txt, midX, midY);
        }

        ctx.restore();
      }
    };

    // Precision CAD Crosshair Reticle (+) with center aperture, pinpoint dot, and floating tooltip badge
    PlanEditor.prototype.renderCrosshairReticle = function (ctx, snapPt, snapInfo, isDrawingWall) {
      if (!snapPt) return;
      var s = this.worldToScreen(snapPt);
      ctx.save();

      // Determine theme color and tooltip badge text based on snapping state
      var themeColor = '#06b6d4'; // Vibrant Cyan
      var badgeBg = 'rgba(15, 23, 42, 0.92)'; // Dark Slate
      var badgeText = '+ Click to start wall';
      var isJoint = snapInfo && (snapInfo.type === 'joint' || snapInfo.isChainClose);
      var isWallSeg = snapInfo && (snapInfo.type === 'wall_segment');

      if (this.activeTool === 'divider') {
        themeColor = '#8b5cf6'; // Violet
        badgeBg = 'rgba(109, 40, 217, 0.96)';
        badgeText = '✂ Drag box for Pooja Room / Zone, or click to start divider';

        if (isDrawingWall) {
          if (snapInfo && (snapInfo.type === 'divider_wall_snap' || snapInfo.isOppositeWall)) {
            themeColor = '#10b981'; // Emerald
            badgeBg = 'rgba(6, 95, 70, 0.96)';
            badgeText = '🔒 Wall-to-Wall Connected · ' + this.formatDim(snapInfo.distMm || 0) + ' (Click to Divide)';
          } else if (snapInfo && (snapInfo.type === 'wall_segment' || snapInfo.type === 'joint')) {
            themeColor = '#10b981';
            badgeBg = 'rgba(6, 95, 70, 0.96)';
            badgeText = '✂ Connect to ' + (snapInfo.label || 'Wall') + ' · ' + this.formatDim(snapInfo.distMm || 0);
          } else if (snapInfo && snapInfo.type === 'ortho') {
            var degD = snapInfo.angleDeg || 0;
            var isHD = (degD === 0 || degD === 180 || degD === 360);
            badgeText = '✂ ' + (isHD ? '↔ Horizontal' : '↕ Vertical') + ' · ' + this.formatDim(snapInfo.distMm || 0);
          } else {
            badgeText = '✂ Click next corner (or click start to close Pooja Room loop)';
          }
        } else {
          if (snapInfo && (snapInfo.type === 'divider_start_snap' || snapInfo.type === 'wall_segment' || snapInfo.type === 'joint')) {
            themeColor = '#10b981';
            badgeBg = 'rgba(6, 95, 70, 0.96)';
            badgeText = '✂ Drag box for Pooja Room, or click to start on wall';
          }
        }
      } else if (isDrawingWall) {
        if (snapInfo && (snapInfo.isDualAxis || snapInfo.alignedVertex)) {
          themeColor = '#10b981';
          badgeBg = 'rgba(15, 23, 42, 0.92)';
          badgeText = 'Specify end point';
        } else if (snapInfo && snapInfo.isChainClose) {
          themeColor = '#10b981'; // Vibrant Emerald
          badgeBg = 'rgba(6, 95, 70, 0.96)';
          badgeText = '⮌ Close Room Loop [Click to Finish]';
        } else if (snapInfo && snapInfo.type === 'perpendicular') {
          themeColor = '#10b981';
          badgeBg = 'rgba(6, 95, 70, 0.96)';
          badgeText = '⊥ 90° Perpendicular (' + this.formatDim(snapInfo.distMm || 0) + ')';
        } else if (snapInfo && snapInfo.type === 'parallel') {
          themeColor = '#2563eb';
          badgeBg = 'rgba(30, 64, 175, 0.96)';
          badgeText = '∥ Parallel (' + this.formatDim(snapInfo.distMm || 0) + ')';
        } else if (snapInfo && snapInfo.type === 'ortho') {
          var deg = snapInfo.angleDeg || 0;
          var isH = (deg === 0 || deg === 180 || deg === 360);
          themeColor = isH ? '#f59e0b' : '#06b6d4';
          badgeBg = isH ? 'rgba(180, 83, 9, 0.96)' : 'rgba(14, 116, 144, 0.96)';
          badgeText = (isH ? '↔ Horizontal' : '↕ Vertical') + ' · ' + this.formatDim(snapInfo.distMm || 0);
        } else if (snapInfo && snapInfo.type === 'joint') {
          themeColor = '#06b6d4';
          badgeBg = 'rgba(14, 116, 144, 0.96)';
          badgeText = '● Snap: ' + (snapInfo.label || 'Wall Corner');
        } else if (snapInfo && snapInfo.type === 'wall_segment') {
          themeColor = '#0284c7';
          badgeBg = 'rgba(3, 105, 161, 0.96)';
          badgeText = '⊥ On Wall Face (T-Junction)';
        } else {
          themeColor = '#2563eb';
          badgeBg = 'rgba(15, 23, 42, 0.92)';
          badgeText = '+ Next Wall Corner (Double-click or ↵ to finish)';
        }
      } else {
        // Prior to drawing first wall
        if (isJoint) {
          themeColor = '#10b981';
          badgeBg = 'rgba(6, 95, 70, 0.96)';
          badgeText = '● Snap: ' + (snapInfo.label || 'Wall Corner') + ' [Click to Start]';
        } else if (isWallSeg) {
          themeColor = '#0284c7';
          badgeBg = 'rgba(3, 105, 161, 0.96)';
          badgeText = '⊥ On Wall Face [Click for T-Junction]';
        } else {
          themeColor = '#06b6d4';
          badgeBg = 'rgba(15, 23, 42, 0.92)';
          badgeText = '+ Click to start wall';
        }
      }

      var r = isJoint ? 9 : 7;
      var armLen = 18;
      var gap = r + 2;

      // Layer 1: Outer High-Contrast White Halo (Visible on dark wood, tiles, or black background)
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      // North
      ctx.moveTo(s.x, s.y - gap); ctx.lineTo(s.x, s.y - gap - armLen);
      // South
      ctx.moveTo(s.x, s.y + gap); ctx.lineTo(s.x, s.y + gap + armLen);
      // West
      ctx.moveTo(s.x - gap, s.y); ctx.lineTo(s.x - gap - armLen, s.y);
      // East
      ctx.moveTo(s.x + gap, s.y); ctx.lineTo(s.x + gap + armLen, s.y);
      ctx.stroke();

      // Layer 2: Colored Core Line (+)
      ctx.strokeStyle = themeColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(s.x, s.y - gap); ctx.lineTo(s.x, s.y - gap - armLen);
      ctx.moveTo(s.x, s.y + gap); ctx.lineTo(s.x, s.y + gap + armLen);
      ctx.moveTo(s.x - gap, s.y); ctx.lineTo(s.x - gap - armLen, s.y);
      ctx.moveTo(s.x + gap, s.y); ctx.lineTo(s.x + gap + armLen, s.y);
      ctx.stroke();

      // Center precision pinpoint dot
      ctx.fillStyle = themeColor;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Floating CAD Tooltip Badge
      ctx.font = '700 11px "IBM Plex Sans", -apple-system, sans-serif';
      var tw = ctx.measureText(badgeText).width;
      var bx = s.x + 18;
      var by = s.y - 12;

      if (this.width && bx + tw + 20 > this.width) {
        bx = s.x - tw - 24;
      }
      if (by - 12 < 0) {
        by = s.y + 24;
      }

      ctx.fillStyle = badgeBg;
      ctx.strokeStyle = themeColor;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx, by - 11, tw + 16, 22, 5);
      else ctx.rect(bx, by - 11, tw + 16, 22);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, bx + 8, by);

      ctx.restore();
    };

  PlanEditor.prototype.renderStairGhost = function (ctx) {
    if (this.activeTool !== 'stair' || !this.mouseWorld) return;
    var W = (this.stairPreset && this.stairPreset.width) || 900;
    var D = 250;
    var f1 = 8;
    var lD = W;
    var f1L = f1 * D;
    var bL = f1L + lD;
    var sc = this.worldToScreen(this.mouseWorld);
    ctx.save();
    ctx.translate(sc.x, sc.y);
    ctx.rotate(this.stairRotY || 0);
    var s = this.zoom;
    ctx.strokeStyle = 'rgba(2,132,199,0.55)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(-W / 2 * s, -bL / 2 * s, W * s, bL * s);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(2,132,199,0.1)';
    ctx.fillRect(-W / 2 * s, -bL / 2 * s, W * s, bL * s);
    ctx.fillStyle = '#0284c7';
    ctx.font = '700 ' + Math.max(10, Math.round(10 * s * 10)) + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🪜 Click to Place', 0, 0);
    ctx.restore();
  };
  PlanEditor.prototype.renderPreview = function (ctx) {
    // Ghost for stair or custom light placement
    if (this.activeTool === 'stair') { this.renderStairGhost(ctx); return; }
    if (this.activeTool === 'light' && this.cursorWorld) {
      var gPreset = this.lightPreset || { type: 'spot', kelvin: 2700, width: 1200 };
      this.renderSingleLight2D(ctx, {
        type: gPreset.type || 'spot',
        kelvin: gPreset.kelvin || 2700,
        width: gPreset.width || 1200,
        pos: this.cursorWorld,
        rotY: this.lightRotY || 0,
        enabled: true
      }, false, true);
      return;
    }
    // 0. Dragging Room Divider Area Box (e.g. Pooja Room)
    if (this.dragState && this.dragState.type === 'draw_divider_box') {
      var p1 = this.dragState.startWorld;
      var p2 = this.cursorWorld;
      var minX = Math.round(Math.min(p1.x, p2.x) / 25) * 25;
      var maxX = Math.round(Math.max(p1.x, p2.x) / 25) * 25;
      var minY = Math.round(Math.min(p1.y, p2.y) / 25) * 25;
      var maxY = Math.round(Math.max(p1.y, p2.y) / 25) * 25;
      var wMm = maxX - minX;
      var hMm = maxY - minY;
      var areaSqM = ((wMm * hMm) / 1000000).toFixed(2);
      var areaSqFt = ((wMm * hMm) / 92903.04).toFixed(1);

        var sp1 = this.worldToScreen({ x: minX, y: minY });
        var sp2 = this.worldToScreen({ x: maxX, y: maxY });
        var sW = sp2.x - sp1.x;
        var sH = sp2.y - sp1.y;

        ctx.save();
        // Violet semi-transparent room zone fill
        ctx.fillStyle = 'rgba(124, 58, 237, 0.14)';
        ctx.fillRect(sp1.x, sp1.y, sW, sH);

        // Dash-dot architectural divider boundary line
        ctx.strokeStyle = '#7C3AED';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([8, 5, 2, 5]);
        ctx.strokeRect(sp1.x, sp1.y, sW, sH);
        ctx.setLineDash([]);

        // Corner accent dots
        ctx.fillStyle = '#6D28D9';
        [{ x: sp1.x, y: sp1.y }, { x: sp2.x, y: sp1.y }, { x: sp2.x, y: sp2.y }, { x: sp1.x, y: sp2.y }].forEach(function (pt) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
          ctx.fill();
        });

        // Center floating badge: "✂ POOJA ROOM: 1200 × 1200 mm · 1.44 m²"
        var midX = (sp1.x + sp2.x) / 2;
        var midY = (sp1.y + sp2.y) / 2;
        var label = '✂ POOJA ROOM: ' + wMm + ' × ' + hMm + ' mm (' + areaSqM + ' m² / ' + areaSqFt + ' sq ft)';
        ctx.font = '700 11.5px "IBM Plex Sans", -apple-system, sans-serif';
        var tw = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(109, 40, 217, 0.95)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(midX - tw / 2 - 10, midY - 12, tw + 20, 24, 6);
        else ctx.rect(midX - tw / 2 - 10, midY - 12, tw + 20, 24);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, midX, midY);

        ctx.restore();
      }

      // 1. Wall drawing preview line & dynamic guidelines
      if (this.wallChainStart) {
        var snap = this.snapPoint(this.cursorWorld);
        var sStart = this.worldToScreen(this.wallChainStart);
        var sEnd = this.worldToScreen(snap.pt);
        var distMm = Math.round(Vec2.dist(this.wallChainStart, snap.pt));

        // Failsafe: check if snapped point aligns with any existing corner on either X or Y within 35mm
        if (!snap.alignedVertex && distMm > 60) {
          var pWalls = (this.project && this.project.plan && this.project.plan.walls) || [];
          for (var fsi = 0; fsi < pWalls.length; fsi++) {
            var fsw = pWalls[fsi];
            if (Vec2.dist(fsw.start, this.wallChainStart) > 60) {
              if (Math.abs(fsw.start.x - snap.pt.x) < 35 || Math.abs(fsw.start.y - snap.pt.y) < 35) {
                snap.alignedVertex = fsw.start;
                snap.isDualAxis = true;
                break;
              }
            }
            if (Vec2.dist(fsw.end, this.wallChainStart) > 60) {
              if (Math.abs(fsw.end.x - snap.pt.x) < 35 || Math.abs(fsw.end.y - snap.pt.y) < 35) {
                snap.alignedVertex = fsw.end;
                snap.isDualAxis = true;
                break;
              }
            }
          }
        }

        // 1a. Draw alignment guide lines with vibrant color coding
        if (snap.isDualAxis || snap.alignedVertex) {
          // Dual Axis Guidelines: Both X-Axis and Y-Axis displayed simultaneously (AutoCAD standard)
          var vAlign = snap.alignedVertex;
          var sAlign = vAlign ? this.worldToScreen(vAlign) : null;
          var ext = Math.max(this.width || 3000, this.height || 3000) * 1.5;

          var gDx = sEnd.x - sStart.x, gDy = sEnd.y - sStart.y;
          var gLen = Math.hypot(gDx, gDy) || 1;
          var isHoriz = Math.abs(gDy) < Math.abs(gDx) * 0.2 || (snap.angleDeg === 0 || snap.angleDeg === 180 || snap.angleDeg === 360);
          var isVert = Math.abs(gDx) < Math.abs(gDy) * 0.2 || (snap.angleDeg === 90 || snap.angleDeg === 270);

          ctx.save();
          ctx.strokeStyle = '#10b981'; // Crisp CAD Emerald Green (matching sample image 2)
          ctx.lineWidth = 1.8;
          ctx.setLineDash([5, 4]);

          // Axis 1: Along the current wall line (passes through sStart and sEnd, extending full canvas)
          ctx.beginPath();
          if (isHoriz) {
            ctx.moveTo(-1000, sEnd.y);
            ctx.lineTo((this.width || 3000) + 1000, sEnd.y);
          } else if (isVert) {
            ctx.moveTo(sEnd.x, -1000);
            ctx.lineTo(sEnd.x, (this.height || 3000) + 1000);
          } else {
            ctx.moveTo(sStart.x - (gDx / gLen) * ext, sStart.y - (gDy / gLen) * ext);
            ctx.lineTo(sEnd.x + (gDx / gLen) * ext, sEnd.y + (gDy / gLen) * ext);
          }
          ctx.stroke();

          // Axis 2: Alignment Tracking Axis (passes through sEnd and sAlign, extending full canvas)
          ctx.beginPath();
          if (isHoriz) {
            ctx.moveTo(sEnd.x, -1000);
            ctx.lineTo(sEnd.x, (this.height || 3000) + 1000);
          } else if (isVert) {
            ctx.moveTo(-1000, sEnd.y);
            ctx.lineTo((this.width || 3000) + 1000, sEnd.y);
          } else if (sAlign) {
            var nX = -gDy / gLen, nY = gDx / gLen;
            ctx.moveTo(sEnd.x - nX * ext, sEnd.y - nY * ext);
            ctx.lineTo(sEnd.x + nX * ext, sEnd.y + nY * ext);
          }
          ctx.stroke();
          ctx.restore();

          // Corner Crosshair Markers (+) at corners (exactly like sample image 2)
          var drawCornerPlus = function (ctx, cx, cy) {
            var arm = 14;
            ctx.save();
            // White high-contrast outline
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.moveTo(cx - arm, cy); ctx.lineTo(cx + arm, cy);
            ctx.moveTo(cx, cy - arm); ctx.lineTo(cx, cy + arm);
            ctx.stroke();
            // Vivid Green Core
            ctx.strokeStyle = '#10b981';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(cx - arm, cy); ctx.lineTo(cx + arm, cy);
            ctx.moveTo(cx, cy - arm); ctx.lineTo(cx, cy + arm);
            ctx.stroke();
            ctx.restore();
          };

          if (sAlign) drawCornerPlus(ctx, sAlign.x, sAlign.y);
          drawCornerPlus(ctx, sStart.x, sStart.y);
          drawCornerPlus(ctx, sEnd.x, sEnd.y);

          // Connected previous corners in this wall chain (e.g. top-right in U-shape)
          var pWallsRef = (this.project && this.project.plan && this.project.plan.walls) || [];
          for (var wi = 0; wi < pWallsRef.length; wi++) {
            var pw = pWallsRef[wi];
            var ss = this.worldToScreen(pw.start);
            var se = this.worldToScreen(pw.end);
            if (Vec2.dist(pw.end, this.wallChainStart) < 60 && (!vAlign || Vec2.dist(pw.start, vAlign) > 60)) {
              drawCornerPlus(ctx, ss.x, ss.y);
            }
            if (Vec2.dist(pw.start, this.wallChainStart) < 60 && (!vAlign || Vec2.dist(pw.end, vAlign) > 60)) {
              drawCornerPlus(ctx, se.x, se.y);
            }
          }

          // Dual-Axis Pill Badge
          var gMidX = (sStart.x + sEnd.x) / 2;
          var gMidY = (sStart.y + sEnd.y) / 2 - 38;
          ctx.save();
          ctx.font = '700 11px "IBM Plex Sans", sans-serif';
          var gText = '✛ Dual-Axis Aligned (X & Y Axis)';
          var gtw = ctx.measureText(gText).width;
          ctx.fillStyle = '#065f46';
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(gMidX - gtw / 2 - 8, gMidY - 10, gtw + 16, 20, 4);
          else ctx.rect(gMidX - gtw / 2 - 8, gMidY - 10, gtw + 16, 20);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(gText, gMidX, gMidY);
          ctx.restore();
        } else if (snap.type === 'perpendicular' || snap.type === 'parallel') {
          var isPerp = (snap.type === 'perpendicular');
          ctx.save();
          ctx.strokeStyle = isPerp ? '#10b981' : '#2563eb'; // Emerald green (perp) or Royal Blue (parallel)
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);

          var gDx = sEnd.x - sStart.x, gDy = sEnd.y - sStart.y;
          var gLen = Math.hypot(gDx, gDy) || 1;
          var ext = 2200;
          ctx.beginPath();
          ctx.moveTo(sStart.x - (gDx / gLen) * ext, sStart.y - (gDy / gLen) * ext);
          ctx.lineTo(sEnd.x + (gDx / gLen) * ext, sEnd.y + (gDy / gLen) * ext);
          ctx.stroke();
          ctx.restore();

          // Guide Pill Badge near midpoint
          var gMidX = (sStart.x + sEnd.x) / 2;
          var gMidY = (sStart.y + sEnd.y) / 2 - 38;
          ctx.save();
          ctx.font = '700 11px "IBM Plex Sans", sans-serif';
          var gText = (isPerp ? '⊥ 90° Perpendicular' : '∥ Parallel') + (snap.target && snap.target.id ? ' to Wall' : '');
          var gtw = ctx.measureText(gText).width;
          ctx.fillStyle = isPerp ? '#065f46' : '#1e40af';
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(gMidX - gtw / 2 - 8, gMidY - 10, gtw + 16, 20, 4);
          else ctx.rect(gMidX - gtw / 2 - 8, gMidY - 10, gtw + 16, 20);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(gText, gMidX, gMidY);
          ctx.restore();
        } else if (snap.type === 'ortho' || snap.type === 'angle') {
          // Distinct color by alignment angle: Amber for Horizontal, Cyan for Vertical, Purple for 45°
          var deg = snap.angleDeg || 0;
          var isH = (deg === 0 || deg === 180 || deg === 360);
          var isV = (deg === 90 || deg === 270);
          var guideCol = isH ? '#f59e0b' : (isV ? '#06b6d4' : '#a855f7');
          var badgeBg = isH ? '#d97706' : (isV ? '#0891b2' : '#7e22ce');
          var aLabel = isH ? ('↔ ' + deg + '° Horizontal') : (isV ? ('↕ ' + deg + '° Vertical') : ('∡ ' + deg + '° Angle'));

          ctx.save();
          ctx.strokeStyle = guideCol;
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 4]);
          var gDx2 = sEnd.x - sStart.x, gDy2 = sEnd.y - sStart.y;
          var gLen2 = Math.hypot(gDx2, gDy2) || 1;
          ctx.beginPath();
          ctx.moveTo(sStart.x - (gDx2 / gLen2) * 1600, sStart.y - (gDy2 / gLen2) * 1600);
          ctx.lineTo(sEnd.x + (gDx2 / gLen2) * 1600, sEnd.y + (gDy2 / gLen2) * 1600);
          ctx.stroke();
          ctx.restore();

          // Angle Pill Badge
          var gMidX2 = (sStart.x + sEnd.x) / 2;
          var gMidY2 = (sStart.y + sEnd.y) / 2 - 38;
          ctx.save();
          ctx.font = '700 11px "IBM Plex Mono", monospace';
          var atw = ctx.measureText(aLabel).width;
          ctx.fillStyle = badgeBg;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(gMidX2 - atw / 2 - 8, gMidY2 - 10, atw + 16, 20, 4);
          else ctx.rect(gMidX2 - atw / 2 - 8, gMidY2 - 10, atw + 16, 20);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(aLabel, gMidX2, gMidY2);
          ctx.restore();
        }

        // Draw ghost wall line or ghost divider
        var wallAlignInfo = (this.activeTool !== 'divider' && this.getWallAlignedSegment)
          ? this.getWallAlignedSegment(this.wallChainStart, snap.pt, this.wallPreset.thickness, this.wallAlignMode)
          : { start: this.wallChainStart, end: snap.pt, mode: 'center' };
        var sWallStart = this.worldToScreen(wallAlignInfo.start);
        var sWallEnd = this.worldToScreen(wallAlignInfo.end);

        if (this.activeTool === 'divider') {
          ctx.save();
          ctx.strokeStyle = '#8B5CF6';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([8, 5, 2, 5]);
          ctx.beginPath();
          ctx.moveTo(sStart.x, sStart.y);
          ctx.lineTo(sEnd.x, sEnd.y);
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.save();
          ctx.strokeStyle = '#1B4F72';
          ctx.lineWidth = Math.max(2, this.wallPreset.thickness * this.zoom);
          ctx.beginPath();
          ctx.moveTo(sWallStart.x, sWallStart.y);
          ctx.lineTo(sWallEnd.x, sWallEnd.y);
          ctx.stroke();
          if (wallAlignInfo.mode !== 'center') {
            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([5, 4]);
            ctx.beginPath();
            ctx.moveTo(sStart.x, sStart.y);
            ctx.lineTo(sEnd.x, sEnd.y);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Corner A & B labels and parallel dimension line with witness lines
        if (distMm > 60) {
          var gDx = wallAlignInfo.end.x - wallAlignInfo.start.x;
          var gDy = wallAlignInfo.end.y - wallAlignInfo.start.y;
          var gLen = Math.hypot(gDx, gDy) || 1;
          var gDirX = gDx / gLen, gDirY = gDy / gLen;
          var gNormX = -gDirY, gNormY = gDirX;
          var gDimOff = (this.wallPreset.thickness / 2) + 220;

          var gDsWorld = { x: wallAlignInfo.start.x + gNormX * gDimOff, y: wallAlignInfo.start.y + gNormY * gDimOff };
          var gDeWorld = { x: wallAlignInfo.end.x + gNormX * gDimOff, y: wallAlignInfo.end.y + gDimOff * gNormY };
          var sGDs = this.worldToScreen(gDsWorld);
          var sGDe = this.worldToScreen(gDeWorld);

          // Witness lines
          var sExtS = this.worldToScreen({ x: wallAlignInfo.start.x + gNormX * (this.wallPreset.thickness / 2 + 15), y: wallAlignInfo.start.y + gNormY * (this.wallPreset.thickness / 2 + 15) });
          var sExtE = this.worldToScreen({ x: wallAlignInfo.end.x + gNormX * (this.wallPreset.thickness / 2 + 15), y: wallAlignInfo.end.y + gNormY * (this.wallPreset.thickness / 2 + 15) });
          var sExtSTip = this.worldToScreen({ x: gDsWorld.x + gNormX * 45, y: gDsWorld.y + gNormY * 45 });
          var sExtETip = this.worldToScreen({ x: gDeWorld.x + gNormX * 45, y: gDeWorld.y + gNormY * 45 });

          ctx.save();
          ctx.strokeStyle = '#2563eb';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(sExtS.x, sExtS.y); ctx.lineTo(sExtSTip.x, sExtSTip.y);
          ctx.moveTo(sExtE.x, sExtE.y); ctx.lineTo(sExtETip.x, sExtETip.y);
          ctx.stroke();
          ctx.setLineDash([]);

          // Main dimension line
          ctx.strokeStyle = '#2563eb';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(sGDs.x, sGDs.y); ctx.lineTo(sGDe.x, sGDe.y);
          ctx.stroke();

          // Dots at endpoints
          ctx.fillStyle = '#1d4ed8';
          ctx.beginPath();
          ctx.arc(sGDs.x, sGDs.y, 3.5, 0, Math.PI * 2);
          ctx.arc(sGDe.x, sGDe.y, 3.5, 0, Math.PI * 2);
          ctx.fill();

          // Direction arrow 1 inside ghost wall pointing towards Corner A
          var sGMidX = (sWallStart.x + sWallEnd.x) / 2;
          var sGMidY = (sWallStart.y + sWallEnd.y) / 2;
          var ax = -gDirX, ay = -gDirY;
          var anX = -ay, anY = ax;
          ctx.fillStyle = '#2563eb';
          ctx.beginPath();
          ctx.moveTo(sGMidX + ax * 12, sGMidY + ay * 12);
          ctx.lineTo(sGMidX + ax * 3 + anX * 5, sGMidY + ay * 3 + anY * 5);
          ctx.lineTo(sGMidX + ax * 3 - anX * 5, sGMidY + ay * 3 - anY * 5);
          ctx.closePath();
          ctx.fill();

          ctx.font = '700 13px "IBM Plex Sans", -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#ffffff';
          ctx.strokeText('1', sGMidX - ax * 14, sGMidY - ay * 14);
          ctx.fillStyle = '#1e3a8a';
          ctx.fillText('1', sGMidX - ax * 14, sGMidY - ay * 14);

          // Corner A label
          var sALabel = this.worldToScreen({
            x: wallAlignInfo.start.x - gDirX * 50 + gNormX * (this.wallPreset.thickness / 2 + 35),
            y: wallAlignInfo.start.y - gDirY * 50 + gNormY * (this.wallPreset.thickness / 2 + 35)
          });
          ctx.font = '700 15px "IBM Plex Sans", -apple-system, sans-serif';
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#ffffff';
          ctx.strokeText('A', sALabel.x, sALabel.y);
          ctx.fillStyle = '#1e3a8a';
          ctx.fillText('A', sALabel.x, sALabel.y);

          // Corner B label
          var sBLabel = this.worldToScreen({
            x: wallAlignInfo.end.x + gDirX * 50 + gNormX * (this.wallPreset.thickness / 2 + 35),
            y: wallAlignInfo.end.y + gDirY * 50 + gNormY * (this.wallPreset.thickness / 2 + 35)
          });
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#ffffff';
          ctx.strokeText('B', sBLabel.x, sBLabel.y);
          ctx.fillStyle = '#1e3a8a';
          ctx.fillText('B', sBLabel.x, sBLabel.y);
          ctx.restore();
        }

        // Dimension & Typing HUD Pill
        var midX = (sWallStart.x + sWallEnd.x) / 2;
        var midY = (sWallStart.y + sWallEnd.y) / 2 - 14;
        var alignTag = (this.activeTool !== 'divider')
          ? ('  |  Align: ' + (wallAlignInfo.mode === 'upper' ? 'Upper' : (wallAlignInfo.mode === 'lower' ? 'Lower' : 'Middle')) + ' [Space]')
          : '';

        if (this.numericInputBuffer) {
          // Floating keyboard input HUD
          ctx.save();
          ctx.font = '700 13px "IBM Plex Mono", monospace';
          var parsedLen = this.parseDimInput(this.numericInputBuffer);
          var previewFormatted = parsedLen > 0 ? (' = ' + this.formatDim(parsedLen) + ' [Inner]') : '';
          var hudText = '⌨ Inner: [ ' + this.numericInputBuffer + ' ]' + previewFormatted + alignTag + '  (↵ Enter)';
          var htw = ctx.measureText(hudText).width;
          ctx.fillStyle = '#1e3a8a';
          ctx.strokeStyle = '#60a5fa';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(midX - htw / 2 - 10, midY - 12, htw + 20, 24, 5);
          else ctx.rect(midX - htw / 2 - 10, midY - 12, htw + 20, 24);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(hudText, midX, midY);
          ctx.restore();
        } else {
          // Standard dimension indicator with Clear Inner Span + Wall Align indicator
          ctx.save();
          ctx.font = '600 12px "IBM Plex Mono", monospace';
          var pWalls = (this.project && this.project.plan && this.project.plan.walls) || [];
          var sConnW = null, eConnW = null;
          for (var pi = 0; pi < pWalls.length; pi++) {
            if (!sConnW && (Vec2.dist(this.wallChainStart, pWalls[pi].start) < 60 || Vec2.dist(this.wallChainStart, pWalls[pi].end) < 60)) sConnW = pWalls[pi];
            if (!eConnW && (Vec2.dist(snap.pt, pWalls[pi].start) < 60 || Vec2.dist(snap.pt, pWalls[pi].end) < 60)) eConnW = pWalls[pi];
          }
          var sDed = sConnW ? ((sConnW.thickness || 150) / 2) : 75;
          var eDed = eConnW ? ((eConnW.thickness || 150) / 2) : 75;
          var innerPrev = Math.max(0, distMm - (sDed + eDed));

          var dText = (this.numericInputBuffer && parsedLen > 0)
            ? (this.formatDim(parsedLen) + ' [Inner]' + alignTag)
            : (((sDed > 0 || eDed > 0)
              ? (this.formatDim(innerPrev) + ' [Inner]')
              : this.formatDim(distMm)) + alignTag);
          var dtw = ctx.measureText(dText).width;
          ctx.fillStyle = 'rgba(27, 79, 114, 0.95)';
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(midX - dtw / 2 - 8, midY - 10, dtw + 16, 20, 4);
          else ctx.rect(midX - dtw / 2 - 8, midY - 10, dtw + 16, 20);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(dText, midX, midY);
          ctx.restore();
        }

        // 1b. Render precision CAD crosshair reticle (+) at wall tip while drawing chain
        this.renderCrosshairReticle(ctx, snap.pt, snap, true);
      } else if (this.activeTool === 'wall' || this.activeTool === 'divider') {
        // 1c. Render precision CAD crosshair reticle (+) before starting first wall or divider
        var snap0 = this.snapPoint(this.cursorWorld);
        this.renderCrosshairReticle(ctx, snap0.pt, snap0, false);
        if (this.activeTool === 'wall') {
          var sSnap0 = this.worldToScreen(snap0.pt);
          var modeLbl = (this.wallAlignMode === 'upper') ? 'Upper' : (this.wallAlignMode === 'lower' ? 'Lower' : 'Middle');
          var preTxt = 'Align: ' + modeLbl + ' [Space]';
          ctx.save();
          ctx.font = '600 11.5px "IBM Plex Sans", sans-serif';
          var ptw = ctx.measureText(preTxt).width;
          ctx.fillStyle = 'rgba(30, 58, 138, 0.9)';
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(sSnap0.x + 14, sSnap0.y + 14, ptw + 14, 20, 4);
          else ctx.rect(sSnap0.x + 14, sSnap0.y + 14, ptw + 14, 20);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(preTxt, sSnap0.x + 21, sSnap0.y + 24);
          ctx.restore();
        }
      }

      // 2. Joint snap indicator for select tool disabled per user request: "i dont need joint snaps"

      // 3. Opening hover placement preview with live segmented architectural dimensions
      if (this.activeTool === 'door' || this.activeTool === 'window') {
        var near = this.findNearestWall(this.cursorWorld, 400);
        if (near) {
          var w = near.wall;
          var wLen = Core.wallLength(w);
          var opWidth = this.activeTool === 'door' ? this.doorPreset.width : this.windowPreset.width;
          var halfW = opWidth / 2;
          var safeOffset = Math.max(halfW + 30, Math.min(wLen - halfW - 30, near.proj.t * wLen));

          var ghostOp = {
            id: '__preview_opening__',
            wallId: w.id,
            type: this.activeTool,
            width: opWidth,
            height: this.activeTool === 'door' ? this.doorPreset.height : this.windowPreset.height,
            sillHeight: this.windowPreset.sillHeight,
            offset: safeOffset,
            swing: this.doorPreset.swing
          };

          // Render ghost opening on wall
          this.renderSingleOpening(ctx, ghostOp, w, true);

          // Render live segmented dimensions with Corners A & B, Direction Arrows 1 & 2!
          this.renderWallDimensions(ctx, w, true, { previewOpening: ghostOp, activeOpeningId: '__preview_opening__' });
        }
      }

      // 4. Furniture placement ghost preview (with live snapping to walls & jointing to adjacent units)
      if (this.activeTool === 'furniture' && this.furniturePreset) {
        // Made placement preview match click exactly using identical position calculation
        var candidatePos = (this.furnitureSnapMode === 'free') ? this.cursorWorld : { x: Math.round(this.cursorWorld.x / 10) * 10, y: Math.round(this.cursorWorld.y / 10) * 10 };
        var snapRes = this.snapFurniture(this.furniturePreset, candidatePos, this.furnitureRotY || 0);
        var gPos = snapRes.pos;
        var gRot = snapRes.rotY !== undefined ? snapRes.rotY : (this.furnitureRotY || 0);

        var rawW = this.furniturePreset.dimensions.W || 1200;
        var rawD = this.furniturePreset.dimensions.D || 600;
        var fW = rawW * this.zoom;
        var fD = rawD * this.zoom;
        var sGhost = this.worldToScreen(gPos);

        // Check overlap or bounds collision for live warning
        var hasOverlap = !!snapRes.warning;
        var planM = this.project && this.project.plan;
        if (!hasOverlap && Core && Core.checkPlacementOverlap && planM) {
          var testFurn = {
            id: '__preview_ghost__',
            pos: { x: gPos.x, y: gPos.y },
            rotY: gRot,
            dimensions: this.furniturePreset.dimensions
          };
          var chk = Core.checkPlacementOverlap(testFurn, planM, '__preview_ghost__');
          if (chk && chk.hasOverlap) {
            hasOverlap = true;
            snapRes.warning = 'Overlaps adjacent cabinet or wall';
          }
        }

        // Compute nearby gap to nearest cabinet or wall corner
        var nearbyGap = null;
        if (planM && planM.furniture && planM.furniture.length > 0) {
          var minD = 99999;
          for (var nfi = 0; nfi < planM.furniture.length; nfi++) {
            var nfItem = planM.furniture[nfi];
            var distToNf = Math.hypot(nfItem.pos.x - gPos.x, nfItem.pos.y - gPos.y) - (rawW / 2 + ((nfItem.dimensions && nfItem.dimensions.W) || 600) / 2);
            if (distToNf > 0 && distToNf < minD) {
              minD = distToNf;
              nearbyGap = Math.round(distToNf);
            }
          }
        }

        ctx.save();
        ctx.translate(sGhost.x, sGhost.y);
        ctx.rotate(gRot);

        var isSnap = (snapRes.type === 'unit_joint' || snapRes.type === 'wall_snap');
        if (hasOverlap) {
          ctx.strokeStyle = '#dc2626';
          ctx.lineWidth = 2.4;
          ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
        } else {
          ctx.strokeStyle = (snapRes.type === 'unit_joint') ? '#10b981' : ((snapRes.type === 'wall_snap') ? '#0284c7' : '#2E7BB5');
          ctx.lineWidth = isSnap ? 2.2 : 1.5;
          ctx.fillStyle = (snapRes.type === 'unit_joint') ? 'rgba(16, 185, 129, 0.2)' : ((snapRes.type === 'wall_snap') ? 'rgba(2, 132, 199, 0.2)' : 'rgba(46, 123, 181, 0.15)');
        }
        ctx.setLineDash(isSnap ? [] : [4, 4]);
        ctx.fillRect(-fW / 2, -fD / 2, fW, fD);
        ctx.strokeRect(-fW / 2, -fD / 2, fW, fD);
        ctx.setLineDash([]);

        // Shutter front edge indicator
        ctx.strokeStyle = hasOverlap ? '#b91c1c' : ((snapRes.type === 'unit_joint') ? '#059669' : '#0369a1');
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-fW / 2, fD / 2);
        ctx.lineTo(fW / 2, fD / 2);
        ctx.stroke();

        // Cabinet name & dimensions label
        ctx.fillStyle = hasOverlap ? '#991b1b' : ((snapRes.type === 'unit_joint') ? '#065f46' : '#1B4F72');
        ctx.font = '600 11px "IBM Plex Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        var dimLabel = this.furniturePreset.name + ' (' + rawW + ' mm)';
        ctx.fillText(dimLabel, 0, -8);

        // Snap feedback / Warning badge / Gap indicator
        if (hasOverlap && snapRes.warning) {
          ctx.fillStyle = '#dc2626';
          ctx.font = '700 9.5px "IBM Plex Sans", sans-serif';
          ctx.fillText('⚠️ ' + snapRes.warning, 0, 8);
        } else if (snapRes.badgeLabel) {
          ctx.fillStyle = (snapRes.type === 'unit_joint') ? '#10b981' : '#0284c7';
          ctx.font = '700 9.5px "IBM Plex Sans", sans-serif';
          var badgeStr = snapRes.badgeLabel;
          if (nearbyGap !== null && nearbyGap < 1000) {
            badgeStr += ' · Gap: ' + nearbyGap + ' mm';
          }
          ctx.fillText(badgeStr, 0, 8);
        } else if (nearbyGap !== null && nearbyGap < 1000) {
          ctx.fillStyle = '#0284c7';
          ctx.font = '700 9.5px "IBM Plex Sans", sans-serif';
          ctx.fillText('Gap to unit: ' + nearbyGap + ' mm', 0, 8);
        } else if (snapRes.type === 'unit_joint') {
          ctx.fillStyle = '#10b981';
          ctx.font = '700 9.5px "IBM Plex Sans", sans-serif';
          ctx.fillText('✓ Snapped & Jointed to Unit', 0, 8);
        } else if (snapRes.type === 'wall_snap') {
          ctx.fillStyle = '#0284c7';
          ctx.font = '700 9.5px "IBM Plex Sans", sans-serif';
          ctx.fillText('✓ Snapped Flush to Wall', 0, 8);
        }

        ctx.restore();
      }

      // 5. Calibration Tool preview (2-point reference line & pins)
      if (this.activeTool === 'calibrate') {
        var pts = (this.underlay && this.underlay.calibPoints) || [];
        var curWorld = { x: this.cursorWorld.x, y: this.cursorWorld.y };

        if (pts.length >= 1) {
          // Enforce straight only (orthogonal horizontal or vertical, no angle tilt!)
          var p1 = pts[0];
          if (Math.abs(curWorld.x - p1.x) >= Math.abs(curWorld.y - p1.y)) {
            curWorld.y = p1.y;
          } else {
            curWorld.x = p1.x;
          }
        }

        var sCur = this.worldToScreen(curWorld);

        if (pts.length >= 1) {
          var sP1 = this.worldToScreen(pts[0]);
          // Point 1 pin
          ctx.save();
          ctx.strokeStyle = '#dc2626';
          ctx.fillStyle = 'rgba(239, 68, 68, 0.3)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(sP1.x, sP1.y, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(sP1.x - 14, sP1.y); ctx.lineTo(sP1.x + 14, sP1.y);
          ctx.moveTo(sP1.x, sP1.y - 14); ctx.lineTo(sP1.x, sP1.y + 14);
          ctx.stroke();

          // Rubberband line to cursor (strictly horizontal or vertical!)
          ctx.strokeStyle = '#dc2626';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(sP1.x, sP1.y);
          ctx.lineTo(sCur.x, sCur.y);
          ctx.stroke();
          ctx.setLineDash([]);

          // Live span badge
          var liveDistWorld = Vec2.dist(pts[0], curWorld);
          var liveBadgeText = 'Straight Span: ' + this.formatDim(liveDistWorld) + ' (Click Point 2 to Calibrate)';
          ctx.font = '700 12px "IBM Plex Sans", sans-serif';
          var lbw = ctx.measureText(liveBadgeText).width;
          var mx = (sP1.x + sCur.x) / 2;
          var my = (sP1.y + sCur.y) / 2 - 20;
          ctx.fillStyle = '#b91c1c';
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(mx - lbw / 2 - 10, my - 11, lbw + 20, 22, 4);
          else ctx.rect(mx - lbw / 2 - 10, my - 11, lbw + 20, 22);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(liveBadgeText, mx, my);
          ctx.restore();
        } else {
          // Point 1 guide badge near cursor
          ctx.save();
          ctx.font = '700 12px "IBM Plex Sans", sans-serif';
          var guideTxt = '📏 Calibration: Click Point 1 on a known wall dimension';
          var gbw = ctx.measureText(guideTxt).width;
          ctx.fillStyle = '#1e3a8a';
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(sCur.x + 16, sCur.y - 12, gbw + 18, 24, 4);
          else ctx.rect(sCur.x + 16, sCur.y - 12, gbw + 18, 24);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(guideTxt, sCur.x + 25, sCur.y);
          ctx.restore();
        }

        // High-precision CAD crosshair '+' icon at cursor for pixel-accurate tracking
        ctx.save();
        // Outer white halo for contrast on all backgrounds
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(sCur.x - 16, sCur.y); ctx.lineTo(sCur.x + 16, sCur.y);
        ctx.moveTo(sCur.x, sCur.y - 16); ctx.lineTo(sCur.x, sCur.y + 16);
        ctx.stroke();

        // Sharp crimson precision '+' crosshair
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(sCur.x - 16, sCur.y); ctx.lineTo(sCur.x + 16, sCur.y);
        ctx.moveTo(sCur.x, sCur.y - 16); ctx.lineTo(sCur.x, sCur.y + 16);
        ctx.stroke();

        // Center precision target dot
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(sCur.x, sCur.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }

      // 6. Tape Measure Tool live straight preview (does not mark on 2D)
      if (this.activeTool === 'dimension') {
        var sCur = this.worldToScreen(this.cursorWorld);
        var snapped = this.snapPoint(this.cursorWorld);

        if (this.dimensionStart) {
          var dx = snapped.pt.x - this.dimensionStart.x;
          var dy = snapped.pt.y - this.dimensionStart.y;
          var isHoriz = Math.abs(dx) >= Math.abs(dy);
          var straightPt = {
            x: isHoriz ? snapped.pt.x : this.dimensionStart.x,
            y: isHoriz ? this.dimensionStart.y : snapped.pt.y
          };
          var sP1 = this.worldToScreen(this.dimensionStart);
          var sP2 = this.worldToScreen(straightPt);
          var distMm = Math.round(isHoriz ? Math.abs(snapped.pt.x - this.dimensionStart.x) : Math.abs(snapped.pt.y - this.dimensionStart.y));
          var dimsFmt = this.formatAllDims(distMm);

          ctx.save();
          // High-contrast CAD tape measuring line (amber #F59E0B with dark edging)
          ctx.strokeStyle = '#0F172A';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(sP1.x, sP1.y);
          ctx.lineTo(sP2.x, sP2.y);
          ctx.stroke();

          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(sP1.x, sP1.y);
          ctx.lineTo(sP2.x, sP2.y);
          ctx.stroke();

          // Tape end crossbars (T-caps perpendicular to straight line)
          var capLen = 9;
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          if (isHoriz) {
            ctx.moveTo(sP1.x, sP1.y - capLen); ctx.lineTo(sP1.x, sP1.y + capLen);
            ctx.moveTo(sP2.x, sP2.y - capLen); ctx.lineTo(sP2.x, sP2.y + capLen);
          } else {
            ctx.moveTo(sP1.x - capLen, sP1.y); ctx.lineTo(sP1.x + capLen, sP1.y);
            ctx.moveTo(sP2.x - capLen, sP2.y); ctx.lineTo(sP2.x + capLen, sP2.y);
          }
          ctx.stroke();

          // Point end-caps / circles
          [sP1, sP2].forEach(function (pt) {
            ctx.strokeStyle = '#0F172A';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
            ctx.fillStyle = '#F59E0B';
            ctx.fill();
            ctx.stroke();
          });

          // Midpoint measurement HUD badge
          var midX = (sP1.x + sP2.x) / 2;
          var midY = (sP1.y + sP2.y) / 2 - 16;
          var axisLabel = isHoriz ? '↔' : '↕';
          var badgeText = '📏 ' + axisLabel + ' ' + dimsFmt.combined;
          ctx.font = '700 12px "IBM Plex Mono", monospace';
          var tw = ctx.measureText(badgeText).width;
          ctx.fillStyle = '#0F172A';
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(midX - tw / 2 - 9, midY - 11, tw + 18, 22, 5);
          else ctx.rect(midX - tw / 2 - 9, midY - 11, tw + 18, 22);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#FDE047';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badgeText, midX, midY);
          ctx.restore();
        } else {
          // If lastTapeMeasure exists, keep it rendered on screen so user can read distance!
          if (this.lastTapeMeasure && this.lastTapeMeasure.p1 && this.lastTapeMeasure.p2) {
            var lp1 = this.worldToScreen(this.lastTapeMeasure.p1);
            var lp2 = this.worldToScreen(this.lastTapeMeasure.p2);
            var lDist = this.lastTapeMeasure.distMm;
            var lFmt = this.lastTapeMeasure.dimsFmt || this.formatAllDims(lDist);
            var lIsHoriz = Math.abs(this.lastTapeMeasure.p2.y - this.lastTapeMeasure.p1.y) < Math.abs(this.lastTapeMeasure.p2.x - this.lastTapeMeasure.p1.x);

            ctx.save();
            ctx.strokeStyle = '#0F172A';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(lp1.x, lp1.y); ctx.lineTo(lp2.x, lp2.y);
            ctx.stroke();

            ctx.strokeStyle = '#10B981';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(lp1.x, lp1.y); ctx.lineTo(lp2.x, lp2.y);
            ctx.stroke();

            var capLen = 9;
            ctx.beginPath();
            if (lIsHoriz) {
              ctx.moveTo(lp1.x, lp1.y - capLen); ctx.lineTo(lp1.x, lp1.y + capLen);
              ctx.moveTo(lp2.x, lp2.y - capLen); ctx.lineTo(lp2.x, lp2.y + capLen);
            } else {
              ctx.moveTo(lp1.x - capLen, lp1.y); ctx.lineTo(lp1.x + capLen, lp1.y);
              ctx.moveTo(lp2.x - capLen, lp2.y); ctx.lineTo(lp2.x + capLen, lp2.y);
            }
            ctx.stroke();

            [lp1, lp2].forEach(function (pt) {
              ctx.strokeStyle = '#0F172A';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
              ctx.fillStyle = '#10B981';
              ctx.fill();
              ctx.stroke();
            });

            var lMidX = (lp1.x + lp2.x) / 2;
            var lMidY = (lp1.y + lp2.y) / 2 - 16;
            var lAxis = lIsHoriz ? '↔' : '↕';
            var lBadge = '📏 ' + lAxis + ' ' + lFmt.combined;
            ctx.font = '700 12.5px "IBM Plex Mono", monospace';
            var ltw = ctx.measureText(lBadge).width;
            ctx.fillStyle = '#064E3B';
            ctx.strokeStyle = '#10B981';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(lMidX - ltw / 2 - 10, lMidY - 12, ltw + 20, 24, 5);
            else ctx.rect(lMidX - ltw / 2 - 10, lMidY - 12, ltw + 20, 24);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = '#34D399';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(lBadge, lMidX, lMidY);
            ctx.restore();
          }

          // Draw crosshair cursor indicator
          var sSnap = this.worldToScreen(snapped.pt);
          ctx.save();
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(sSnap.x, sSnap.y, 6, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(sSnap.x - 12, sSnap.y); ctx.lineTo(sSnap.x + 12, sSnap.y);
          ctx.moveTo(sSnap.x, sSnap.y - 12); ctx.lineTo(sSnap.x, sSnap.y + 12);
          ctx.stroke();

          ctx.font = '600 11.5px "IBM Plex Sans", sans-serif';
          var tipTxt = this.lastTapeMeasure ? '📏 Tape: Click to measure another span' : '📏 Tape Tool: Click Point 1 to measure (straight only)';
          var ttw = ctx.measureText(tipTxt).width;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 1;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(sSnap.x + 14, sSnap.y - 12, ttw + 18, 24, 4);
          else ctx.rect(sSnap.x + 14, sSnap.y - 12, ttw + 18, 24);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(tipTxt, sSnap.x + 23, sSnap.y);
          ctx.restore();
        }
      }

      // 7. Dado Tile Tool live preview
      if (this.activeTool === 'dado') {
        var nearDado = this.findNearestWall(this.cursorWorld, 400);
        if (nearDado && !nearDado.wall.isDivider) {
          var wDado = nearDado.wall;
          var wPoly = Core.wallPolygon(wDado);

          ctx.save();
          if (wPoly && wPoly.length >= 4) {
            ctx.beginPath();
            var sp0 = this.worldToScreen(wPoly[0]);
            ctx.moveTo(sp0.x, sp0.y);
            for (var pi = 1; pi < wPoly.length; pi++) {
              var spi = this.worldToScreen(wPoly[pi]);
              ctx.lineTo(spi.x, spi.y);
            }
            ctx.closePath();
            ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
            ctx.fill();
            ctx.strokeStyle = '#059669';
            ctx.lineWidth = 2.5;
            ctx.setLineDash([6, 4]);
            ctx.stroke();
            ctx.setLineDash([]);
          }

          if (this.dadoDrawStart && this.dadoDrawStart.wallId === wDado.id) {
            var pt1S = this.worldToScreen(this.dadoDrawStart.pt);
            var pt2S = this.worldToScreen(nearDado.proj.pt);
            var drawnDistMm = Math.round(Vec2.dist(this.dadoDrawStart.pt, nearDado.proj.pt));

            ctx.strokeStyle = '#047857';
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.moveTo(pt1S.x, pt1S.y);
            ctx.lineTo(pt2S.x, pt2S.y);
            ctx.stroke();

            [pt1S, pt2S].forEach(function (pt) {
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
              ctx.fillStyle = '#059669';
              ctx.fill();
              ctx.strokeStyle = '#FFFFFF';
              ctx.lineWidth = 2;
              ctx.stroke();
            });

            var midX = (pt1S.x + pt2S.x) / 2;
            var midY = (pt1S.y + pt2S.y) / 2 - 16;
            var badgeText = '🧱 DADO TILE: ' + drawnDistMm + ' mm';
            ctx.font = '700 11px "IBM Plex Sans", sans-serif';
            var tw = ctx.measureText(badgeText).width;
            ctx.fillStyle = '#047857';
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(midX - tw / 2 - 8, midY - 10, tw + 16, 20, 4);
            else ctx.rect(midX - tw / 2 - 8, midY - 10, tw + 16, 20);
            ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(badgeText, midX, midY);
          } else {
            var sCur = this.worldToScreen(nearDado.proj.pt);
            var hasD = !!(wDado.dadoTile || (wDado.dadoSegments && wDado.dadoSegments.length > 0));
            var promptText = hasD ? 'Click to Remove Dado Tile (or drag segment)' : 'Click to Add Dado Tile to Wall (or drag segment)';
            ctx.font = '700 11px "IBM Plex Sans", sans-serif';
            var tw = ctx.measureText(promptText).width;
            ctx.fillStyle = '#0F172A';
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(sCur.x - tw / 2 - 8, sCur.y - 24, tw + 16, 20, 4);
            else ctx.rect(sCur.x - tw / 2 - 8, sCur.y - 24, tw + 16, 20);
            ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(promptText, sCur.x, sCur.y - 14);
          }
          ctx.restore();
        }
      }

      // 8. Marquee Drag-Select box in Select tool
      if (this.dragState && this.dragState.type === 'marquee_select' && this.dragState.startWorld && this.dragState.currentWorld) {
        var mS = this.worldToScreen(this.dragState.startWorld);
        var mE = this.worldToScreen(this.dragState.currentWorld);
        var rx = Math.min(mS.x, mE.x);
        var ry = Math.min(mS.y, mE.y);
        var rw = Math.abs(mE.x - mS.x);
        var rh = Math.abs(mE.y - mS.y);
        ctx.save();
        ctx.fillStyle = 'rgba(37, 99, 235, 0.12)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 3]);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.setLineDash([]);
        ctx.font = '600 11px "IBM Plex Sans", sans-serif';
        var mLabel = 'Drag Select (Release, then Delete)';
        var mlw = ctx.measureText(mLabel).width;
        ctx.fillStyle = 'rgba(30, 58, 138, 0.9)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(mE.x + 12, mE.y + 12, mlw + 14, 20, 4);
        else ctx.rect(mE.x + 12, mE.y + 12, mlw + 14, 20);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(mLabel, mE.x + 19, mE.y + 22);
        ctx.restore();
      }
    };

    PlanEditor.prototype.renderHandle = function (ctx, pt) {
      var s = this.worldToScreen(pt);
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#1B4F72';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    };

    PlanEditor.prototype.isSelected = function (type, id) {
      for (var i = 0; i < this.selected.length; i++) {
        if (this.selected[i].type === type && this.selected[i].id === id) return true;
      }
      return false;
    };

    // High-Resolution Detailed 2D Architectural Plan Blueprint Exporter
    PlanEditor.prototype.exportDetailed2DPlan = function () {
      var proj = this.project || {};
      var plan = proj.plan || {};
      var walls = plan.walls || [];
      var rooms = plan.rooms || [];
      var furniture = plan.furniture || [];

      var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      var hasContent = false;

      walls.forEach(function (w) {
        if (w.start && w.end) {
          minX = Math.min(minX, w.start.x, w.end.x);
          maxX = Math.max(maxX, w.start.x, w.end.x);
          minY = Math.min(minY, w.start.y, w.end.y);
          maxY = Math.max(maxY, w.start.y, w.end.y);
          hasContent = true;
        }
      });

      rooms.forEach(function (r) {
        if (r.polygon && r.polygon.length) {
          r.polygon.forEach(function (p) {
            minX = Math.min(minX, p.x);
            maxX = Math.max(maxX, p.x);
            minY = Math.min(minY, p.y);
            maxY = Math.max(maxY, p.y);
            hasContent = true;
          });
        }
      });

      furniture.forEach(function (f) {
        if (f.pos) {
          var w = (f.dimensions && f.dimensions.W) || 600;
          var d = (f.dimensions && f.dimensions.D) || 600;
          minX = Math.min(minX, f.pos.x - w);
          maxX = Math.max(maxX, f.pos.x + w);
          minY = Math.min(minY, f.pos.y - d);
          maxY = Math.max(maxY, f.pos.y + d);
          hasContent = true;
        }
      });

      if (!hasContent) {
        minX = -2000; maxX = 2000; minY = -1500; maxY = 1500;
      }

      var exportW = 3200;
      var exportH = 2200;
      if (typeof document === 'undefined') return { width: exportW, height: exportH };
      var offscreen = document.createElement('canvas');
      offscreen.width = exportW;
      offscreen.height = exportH;
      var oCtx = offscreen.getContext('2d');
      if (!oCtx) return null;

      var padLeft = 240, padRight = 240, padTop = 200, padBottom = 340;
      var spanW = Math.max(1000, maxX - minX);
      var spanH = Math.max(1000, maxY - minY);
      var availW = exportW - padLeft - padRight;
      var availH = exportH - padTop - padBottom;
      var fitZoom = Math.min(availW / spanW, availH / spanH);

      var midX = (minX + maxX) / 2;
      var midY = (minY + maxY) / 2;
      var targetCenterX = padLeft + availW / 2;
      var targetCenterY = padTop + availH / 2;
      var fitPanX = targetCenterX - midX * fitZoom;
      var fitPanY = targetCenterY - midY * fitZoom;

      var prevCtx = this.ctx;
      var prevW = this.width;
      var prevH = this.height;
      var prevZoom = this.zoom;
      var prevPan = { x: this.pan.x, y: this.pan.y };
      var prevFilter = this.unitTierFilter;
      var prevSel = this.selected;

      try {
        this.ctx = oCtx;
        this.width = exportW;
        this.height = exportH;
        this.zoom = fitZoom;
        this.pan = { x: fitPanX, y: fitPanY };
        this.unitTierFilter = 'all';
        this.selected = [];

        oCtx.fillStyle = '#FFFFFF';
        oCtx.fillRect(0, 0, exportW, exportH);

        // Fine grid
        oCtx.save();
        oCtx.strokeStyle = 'rgba(226, 232, 240, 0.6)';
        oCtx.lineWidth = 1;
        var gridMm = 1000;
        var sStart = this.screenToWorld({ x: 0, y: 0 });
        var sEnd = this.screenToWorld({ x: exportW, y: exportH });
        var startX = Math.floor(sStart.x / gridMm) * gridMm;
        var endX = Math.ceil(sEnd.x / gridMm) * gridMm;
        var startY = Math.floor(sStart.y / gridMm) * gridMm;
        var endY = Math.ceil(sEnd.y / gridMm) * gridMm;

        for (var gx = startX; gx <= endX; gx += gridMm) {
          var sx = this.worldToScreen({ x: gx, y: 0 }).x;
          oCtx.beginPath(); oCtx.moveTo(sx, 0); oCtx.lineTo(sx, exportH); oCtx.stroke();
        }
        for (var gy = startY; gy <= endY; gy += gridMm) {
          var sy = this.worldToScreen({ x: 0, y: gy }).y;
          oCtx.beginPath(); oCtx.moveTo(0, sy); oCtx.lineTo(exportW, sy); oCtx.stroke();
        }
        oCtx.restore();

        // Architectural Layers
        this.renderRooms(oCtx);
        this.renderWalls(oCtx);
        this.renderOpenings(oCtx);
        this.renderAllWallDimensions(oCtx, true);
        this.renderCornerAngles(oCtx);
        this.renderFurniture(oCtx);
        this.renderStairs(oCtx);
        this.renderDimensions(oCtx);

        // Detailed Room Clear Inner Span & Carpet Area Callouts on Plan
        oCtx.save();
        for (var rIdx = 0; rIdx < rooms.length; rIdx++) {
          var rObj = rooms[rIdx];
          if (!rObj.polygon || rObj.polygon.length < 3) continue;
          var rCentroid = (typeof Vec2 !== 'undefined' && Vec2.polygonCentroid) ? Vec2.polygonCentroid(rObj.polygon) : { x: 0, y: 0 };
          var sRC = this.worldToScreen(rCentroid);

          var rMinX = Infinity, rMaxX = -Infinity, rMinY = Infinity, rMaxY = -Infinity;
          rObj.polygon.forEach(function (pt) {
            rMinX = Math.min(rMinX, pt.x); rMaxX = Math.max(rMaxX, pt.x);
            rMinY = Math.min(rMinY, pt.y); rMaxY = Math.max(rMaxY, pt.y);
          });
          var rSpanW = Math.round(rMaxX - rMinX);
          var rSpanD = Math.round(rMaxY - rMinY);
          var rSft = Math.round(rObj.areaSqFt || (rObj.areaSqMm ? rObj.areaSqMm / 92903.04 : (rSpanW * rSpanD) / 92903.04));

          oCtx.fillStyle = '#0f172a';
          oCtx.font = '700 15px "IBM Plex Sans", sans-serif';
          oCtx.textAlign = 'center';
          oCtx.fillText((rObj.name || 'Room ' + (rIdx + 1)).toUpperCase(), sRC.x, sRC.y - 14);

          oCtx.fillStyle = '#0369a1';
          oCtx.font = '600 12px "IBM Plex Mono", monospace';
          oCtx.fillText('Clearance: ' + rSpanW + ' × ' + rSpanD + ' mm', sRC.x, sRC.y + 4);

          oCtx.fillStyle = '#475569';
          oCtx.font = '600 11px "IBM Plex Sans", sans-serif';
          oCtx.fillText('Carpet Area: ' + rSft + ' sq.ft (' + (rSft * 0.0929).toFixed(1) + ' m²)', sRC.x, sRC.y + 20);
        }
        oCtx.restore();

        // Electrical & Plumbing Points Annotation
        oCtx.save();
        var openingsList = plan.openings || [];
        openingsList.forEach(function (op) {
          if (op.type === 'door') {
            var w = proj.plan.walls.find(function (wl) { return wl.id === op.wallId; });
            if (w) {
              var wD = Core.wallDirection(w);
              var wN = Core.wallNormal(w);
              var swPos = { x: w.start.x + wD.x * (op.offset + op.width / 2 + 180) + wN.x * 60, y: w.start.y + wD.y * (op.offset + op.width / 2 + 180) + wN.y * 60 };
              var sSw = self.worldToScreen(swPos);
              oCtx.fillStyle = '#b45309';
              oCtx.strokeStyle = '#d97706';
              oCtx.lineWidth = 1.2;
              oCtx.strokeRect(sSw.x - 7, sSw.y - 7, 14, 14);
              oCtx.fillRect(sSw.x - 4, sSw.y - 4, 8, 8);
              oCtx.font = '700 9px "IBM Plex Sans", sans-serif';
              oCtx.fillText('⚡ SW', sSw.x + 10, sSw.y + 3);
            }
          }
        });

        furniture.forEach(function (f) {
          var isSink = (f.name && /sink/i.test(f.name)) || (f.unitConfig && f.unitConfig.applianceSink);
          var isHob = (f.name && /hob|stove|burner/i.test(f.name)) || (f.unitConfig && f.unitConfig.applianceHob);
          if (isSink && f.pos) {
            var sSp = self.worldToScreen({ x: f.pos.x, y: f.pos.y });
            oCtx.fillStyle = '#0284c7';
            oCtx.font = '700 9.5px "IBM Plex Sans", sans-serif';
            oCtx.fillText('🚰 Plumbing Point', sSp.x, sSp.y + 22);
          }
          if (isHob && f.pos) {
            var sHp = self.worldToScreen({ x: f.pos.x, y: f.pos.y });
            oCtx.fillStyle = '#dc2626';
            oCtx.font = '700 9.5px "IBM Plex Sans", sans-serif';
            oCtx.fillText('🔥 Gas Supply Line', sHp.x, sHp.y + 22);
          }
        });
        oCtx.restore();

        // Blueprint double border
        oCtx.save();
        var margin = 40;
        oCtx.strokeStyle = '#0f172a';
        oCtx.lineWidth = 3.5;
        oCtx.strokeRect(margin, margin, exportW - margin * 2, exportH - margin * 2);
        oCtx.lineWidth = 1.2;
        oCtx.strokeRect(margin + 6, margin + 6, exportW - margin * 2 - 12, exportH - margin * 2 - 12);

        // Title Block
        var tbW = 980;
        var tbH = 220;
        var tbX = exportW - margin - tbW - 6;
        var tbY = exportH - margin - tbH - 6;

        oCtx.fillStyle = 'rgba(255, 255, 255, 0.98)';
        oCtx.fillRect(tbX, tbY, tbW, tbH);
        oCtx.strokeStyle = '#0f172a';
        oCtx.lineWidth = 2;
        oCtx.strokeRect(tbX, tbY, tbW, tbH);

        oCtx.lineWidth = 1.2;
        oCtx.beginPath();
        oCtx.moveTo(tbX + 460, tbY); oCtx.lineTo(tbX + 460, tbY + tbH);
        oCtx.moveTo(tbX, tbY + 65); oCtx.lineTo(tbX + 460, tbY + 65);
        oCtx.moveTo(tbX, tbY + 140); oCtx.lineTo(tbX + 460, tbY + 140);
        oCtx.stroke();

        var pName = (proj.meta && proj.meta.name) || proj.name || 'RESIDENTIAL INTERIOR DESIGN';
        var cName = (proj.meta && proj.meta.clientName) || 'Standard Client';
        var qId = (proj.meta && proj.meta.quoteId) || 'ORB-2026-PLAN';
        var curDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

        oCtx.fillStyle = '#0f172a';
        oCtx.font = '700 22px "IBM Plex Sans", sans-serif';
        oCtx.textAlign = 'left';
        oCtx.fillText(pName.toUpperCase(), tbX + 24, tbY + 40);

        oCtx.fillStyle = '#475569';
        oCtx.font = '600 13px "IBM Plex Sans", sans-serif';
        oCtx.fillText('PROJECT ID: ' + qId + '  |  CLIENT: ' + cName, tbX + 24, tbY + 100);
        oCtx.fillText('DATE: ' + curDate + '  |  ALL DIMENSIONS IN MILLIMETERS (MM)', tbX + 24, tbY + 120);

        oCtx.font = '700 14px "IBM Plex Sans", sans-serif';
        oCtx.fillStyle = '#0284c7';
        oCtx.fillText('COOKSCAPE / ORBIX CAD ARCHITECTURAL STUDIO', tbX + 24, tbY + 180);

        oCtx.fillStyle = '#0f172a';
        oCtx.font = '700 14px "IBM Plex Sans", sans-serif';
        oCtx.fillText('ROOM SCHEDULE & CARPET AREA', tbX + 480, tbY + 30);

        oCtx.font = '600 12.5px "IBM Plex Mono", monospace';
        var rY = tbY + 58;
        var totalAreaSft = 0;
        var maxDisplayRooms = Math.min(rooms.length, 5);
        for (var ri = 0; ri < maxDisplayRooms; ri++) {
          var rm = rooms[ri];
          var sft = Math.round(rm.areaSqFt || (rm.areaSqMm ? rm.areaSqMm / 92903.04 : 0));
          totalAreaSft += sft;
          oCtx.fillStyle = '#334155';
          oCtx.fillText((rm.name || 'Room ' + (ri + 1)) + ':', tbX + 480, rY);
          oCtx.textAlign = 'right';
          oCtx.fillText(sft + ' sq.ft (' + (sft * 0.0929).toFixed(1) + ' m²)', tbX + tbW - 24, rY);
          oCtx.textAlign = 'left';
          rY += 26;
        }
        if (rooms.length > 5) {
          oCtx.fillStyle = '#64748b';
          oCtx.fillText('+ ' + (rooms.length - 5) + ' more room(s)...', tbX + 480, rY);
        }

        oCtx.fillStyle = '#0f172a';
        oCtx.font = '700 13px "IBM Plex Sans", sans-serif';
        oCtx.fillText('TOTAL ESTIMATED AREA: ' + totalAreaSft + ' SQ.FT', tbX + 480, tbY + tbH - 20);

        // North Arrow
        var naX = exportW - margin - 100;
        var naY = margin + 110;
        oCtx.lineWidth = 2.5;
        oCtx.strokeStyle = '#0f172a';
        oCtx.beginPath();
        oCtx.arc(naX, naY, 40, 0, Math.PI * 2);
        oCtx.stroke();

        oCtx.lineWidth = 1.2;
        oCtx.beginPath();
        oCtx.moveTo(naX - 50, naY); oCtx.lineTo(naX + 50, naY);
        oCtx.moveTo(naX, naY - 50); oCtx.lineTo(naX, naY + 50);
        oCtx.stroke();

        oCtx.fillStyle = '#0f172a';
        oCtx.beginPath();
        oCtx.moveTo(naX, naY - 38);
        oCtx.lineTo(naX - 10, naY);
        oCtx.lineTo(naX, naY - 8);
        oCtx.closePath();
        oCtx.fill();
        oCtx.stroke();

        oCtx.fillStyle = '#FFFFFF';
        oCtx.beginPath();
        oCtx.moveTo(naX, naY - 38);
        oCtx.lineTo(naX + 10, naY);
        oCtx.lineTo(naX, naY - 8);
        oCtx.closePath();
        oCtx.fill();
        oCtx.stroke();

        oCtx.fillStyle = '#0f172a';
        oCtx.font = '700 16px "IBM Plex Sans", sans-serif';
        oCtx.textAlign = 'center';
        oCtx.fillText('N', naX, naY - 44);

        // Scale bar
        var barX = naX - 80;
        var barY = naY + 65;
        var bar1mMm = 1000 * fitZoom;
        oCtx.fillStyle = '#0f172a';
        oCtx.fillRect(barX, barY, bar1mMm, 6);
        oCtx.strokeRect(barX, barY, bar1mMm, 6);
        oCtx.font = '600 11px "IBM Plex Mono", monospace';
        oCtx.fillText('0', barX, barY + 20);
        oCtx.fillText('1000 mm (1m)', barX + bar1mMm, barY + 20);

        // Legend
        var legW = 540;
        var legH = 150;
        var legX = margin + 20;
        var legY = exportH - margin - legH - 20;

        oCtx.fillStyle = 'rgba(255, 255, 255, 0.95)';
        oCtx.fillRect(legX, legY, legW, legH);
        oCtx.strokeStyle = '#cbd5e1';
        oCtx.lineWidth = 1.2;
        oCtx.strokeRect(legX, legY, legW, legH);

        oCtx.fillStyle = '#0f172a';
        oCtx.font = '700 12px "IBM Plex Sans", sans-serif';
        oCtx.textAlign = 'left';
        oCtx.fillText('ARCHITECTURAL DRAWING LEGEND', legX + 16, legY + 22);

        var legItems = [
          { label: 'Solid Wall (T: 150/200mm)', color: '#0f172a' },
          { label: 'Closed / Double / Sliding Door', color: '#451a03' },
          { label: 'Base Cabinet (FM 850mm)', color: '#334155' },
          { label: 'Overhead Wall Unit (AFFL 1500)', color: '#0284c7' },
          { label: 'Sliding / Flap-up Window', color: '#0ea5e9' },
          { label: 'Built-in Gas Hob (🔥 Gas Point)', color: '#d97706' },
          { label: 'Kitchen Sink (🚰 Plumbing Point)', color: '#0284c7' },
          { label: 'Electrical Switch (⚡ SW)', color: '#b45309' }
        ];

        var lx = legX + 16;
        var lyCur = legY + 38;
        for (var li = 0; li < legItems.length; li++) {
          var itm = legItems[li];
          oCtx.fillStyle = itm.color;
          oCtx.strokeStyle = itm.color;
          oCtx.fillRect(lx, lyCur, 22, 12);
          oCtx.strokeRect(lx, lyCur, 22, 12);
          oCtx.font = '600 10.5px "IBM Plex Sans", sans-serif';
          oCtx.fillText(itm.label, lx + 28, lyCur + 10);
          lx += 255;
          if ((li + 1) % 2 === 0) {
            lx = legX + 16;
            lyCur += 24;
          }
        }

        // Door & Window Schedule Table
        var openings = plan.openings || [];
        if (openings.length > 0) {
          var schedW = 740;
          var schedH = Math.min(220, 52 + openings.length * 24);
          var schedX = legX + legW + 24;
          var schedY = exportH - margin - schedH - 20;

          oCtx.fillStyle = 'rgba(255, 255, 255, 0.96)';
          oCtx.fillRect(schedX, schedY, schedW, schedH);
          oCtx.strokeStyle = '#cbd5e1';
          oCtx.lineWidth = 1.2;
          oCtx.strokeRect(schedX, schedY, schedW, schedH);

          oCtx.fillStyle = '#0f172a';
          oCtx.font = '700 12px "IBM Plex Sans", sans-serif';
          oCtx.fillText('DOOR & WINDOW SCHEDULE', schedX + 16, schedY + 22);

          oCtx.font = '700 10.5px "IBM Plex Mono", monospace';
          oCtx.fillStyle = '#64748b';
          oCtx.fillText('TAG', schedX + 16, schedY + 40);
          oCtx.fillText('TYPE & STYLE', schedX + 65, schedY + 40);
          oCtx.fillText('WIDTH × HEIGHT', schedX + 270, schedY + 40);
          oCtx.fillText('SILL HEIGHT', schedX + 460, schedY + 40);
          oCtx.fillText('STATUS', schedX + 610, schedY + 40);

          oCtx.lineWidth = 0.8;
          oCtx.strokeStyle = '#e2e8f0';
          oCtx.beginPath();
          oCtx.moveTo(schedX + 16, schedY + 46); oCtx.lineTo(schedX + schedW - 16, schedY + 46);
          oCtx.stroke();

          var sy = schedY + 64;
          for (var oi = 0; oi < Math.min(openings.length, 6); oi++) {
            var oItem = openings[oi];
            var isD = oItem.type === 'door';
            var oTag = oItem.label || (isD ? ('D' + (oi + 1)) : ('W' + (oi + 1)));
            var oSub = isD ?
              (oItem.doorType === 'double' ? 'Double Door' : (oItem.doorType === 'sliding' ? 'Sliding Door' : (oItem.doorType === 'frame_only' ? 'Only Door Frame' : 'Single Door (Closed)'))) :
              (oItem.windowType === 'flapup' ? 'Flap-up Window' : (oItem.windowType === 'sliding' ? 'Sliding Window' : 'Standard Fixed'));

            oCtx.fillStyle = isD ? '#451a03' : '#0284c7';
            oCtx.font = '700 11px "IBM Plex Mono", monospace';
            oCtx.fillText(oTag, schedX + 16, sy);

            oCtx.fillStyle = '#1e293b';
            oCtx.font = '600 10.5px "IBM Plex Sans", sans-serif';
            oCtx.fillText(oSub, schedX + 65, sy);

            oCtx.font = '600 10.5px "IBM Plex Mono", monospace';
            oCtx.fillText(Math.round(oItem.width) + ' × ' + Math.round(oItem.height) + ' mm', schedX + 270, sy);
            oCtx.fillText(isD ? '0 mm (Floor)' : ((oItem.sillHeight || 900) + ' mm AFFL'), schedX + 460, sy);

            oCtx.fillStyle = '#16a34a';
            oCtx.fillText('Specified', schedX + 610, sy);
            sy += 24;
          }
        }
        oCtx.restore();

        if (typeof offscreen.toDataURL === 'function') {
          var dataUrl = offscreen.toDataURL('image/png');
          if (typeof document !== 'undefined' && document.body) {
            var a = document.createElement('a');
            var filename = (pName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'Architectural_Floor_Plan') + '_Detailed_2D_Plan.png';
            a.download = filename;
            a.href = dataUrl;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);

            if (window.OrbixUI && typeof window.OrbixUI.showNotification === 'function') {
              window.OrbixUI.showNotification('📐 Detailed 2D floor plan exported successfully: ' + filename, 'success');
            }
          }
          return dataUrl;
        }
        return offscreen;
      } finally {
        this.ctx = prevCtx;
        this.width = prevW;
        this.height = prevH;
        this.zoom = prevZoom;
        this.pan = prevPan;
        this.unitTierFilter = prevFilter;
        this.selected = prevSel;
        if (typeof this.render === 'function') this.render();
      }
    };

    return PlanEditor;
  });
