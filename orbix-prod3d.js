/* ═══════════════════════════════════════════════════════════════════════════════
   ORBIX PRODUCTION 3D — SketchUp Tools, Customer Laminates, GLB Decors & Enscape FX
   Shares live project data with 2D Plan, 3D Studio, BOQ & Production 2D.
   ═══════════════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  var DEFAULT_LIGHTS = [
    { id: 'point', name: 'Point Bulb Light (3D)', icon: '💡', desc: '360° free point light placed anywhere in 3D', preset: { type: 'point', kelvin: 3000, intensity: 2.0, distance: 6000, elevation: 1800 } },
    { id: 'spot', name: 'Recessed Spotlight (2700K)', icon: '🔦', desc: 'Warm 2700K ceiling downlight', preset: { type: 'spot', kelvin: 2700, intensity: 1.8, angleDeg: 60, tiltDeg: 0, elevation: 2760 } },
    { id: 'pendant', name: 'Pendant Hanging Lamp', icon: '🪔', desc: 'Island / dining suspension lamp', preset: { type: 'pendant', kelvin: 2700, intensity: 1.8, elevation: 2250 } },
    { id: 'linear_led', name: 'Linear Profile LED', icon: '📏', desc: 'Under-cabinet / cove LED strip', preset: { type: 'linear_led', kelvin: 2700, intensity: 1.6, width: 1200, elevation: 2750 } },
    { id: 'area_fill', name: 'Cove / Area Daylight Fill', icon: '☀️', desc: 'Soft overhead architectural wash', preset: { type: 'area_fill', kelvin: 4500, intensity: 1.8, width: 1400, elevation: 2550 } },
    { id: 'wall_sconce', name: 'Wall Sconce Washer', icon: '🏮', desc: 'Accent vertical wall beam', preset: { type: 'wall_sconce', kelvin: 2700, intensity: 1.7, angleDeg: 55, tiltDeg: 18, elevation: 1900 } }
  ];

  var OrbixProd3D = {
    _initialized: false,
    activeTool: 'select',
    axisLock: 'auto',
    dockTab: 'units',
    activeCategory: 'all',
    searchQuery: '',
    _tabSearch: { units: '', laminates: '', decors: '', lights: '' },
    _tabCategory: { units: 'all', laminates: 'all', decors: 'all', lights: 'all' },
    paintTarget: 'shutter',
    selectedLaminate: null,
    defaultShutter: '',
    defaultCarcass: '',
    armedPreset: null,
    twoPointEnabled: false,
    tapePointA: null,
    tapeLineObj: null,
    boxPointA: null,
    boxPreviewObj: null,
    inferLineObj: null,
    _dragOp: null,
    _vcbCtx: null,
    _walkKeys: {},
    _walkRaf: null,

    init: function () {
      if (this._initialized) return;
      this._initialized = true;

      // Restore user-created custom laminates so they never vanish on tab switch or refresh
      try {
        if (typeof localStorage !== 'undefined' && Array.isArray(root.LAMINATES)) {
          var savedCust = localStorage.getItem('orbix_custom_laminates_v1');
          if (savedCust) {
            var listCust = JSON.parse(savedCust);
            if (Array.isArray(listCust)) {
              for (var ci = listCust.length - 1; ci >= 0; ci--) {
                var cl = listCust[ci];
                if (cl && cl.code && !root.LAMINATES.some(function (x) { return x && x.code === cl.code; })) {
                  root.LAMINATES.unshift(cl);
                }
              }
            }
          }
        }
      } catch (_) {}

      var lams = this.getLaminates();
      if (lams.length) {
        this.selectedLaminate = lams[0];
        this.defaultShutter = lams[0].name || lams[0].code;
        var whiteLam = lams.find(function (l) { return /white|ivory|frost/i.test(l.name || ''); }) || lams[lams.length > 1 ? 1 : 0];
        this.defaultCarcass = whiteLam ? (whiteLam.name || whiteLam.code) : this.defaultShutter;
      }

      this._bindUIEvents();
      this._bindKeyboard();
      this.syncSwatchBadge();
      this.populatePreplaceSelects();
      this.renderLeftDock();
      this.renderSavedScenes();
      this.syncInspector();
    },

    onEnter: function () {
      this.init();
      this.updateRoomOptions();
      this.syncSwatchBadge();
      this.populatePreplaceSelects();
      this.renderLeftDock();
      this.renderSavedScenes();
      this.syncInspector();
      var gl = this._getGL();
      if (typeof document !== 'undefined') {
        var fxBtn = document.getElementById('prod3dEnscapeFxBtn');
        if (fxBtn && gl) {
          fxBtn.classList.toggle('is-on', !!gl.enscapeFX);
          fxBtn.setAttribute('aria-pressed', String(!!gl.enscapeFX));
        }
        var twoPtBtn = document.getElementById('prod3dTwoPtBtn');
        if (twoPtBtn) {
          this.twoPointEnabled = !!root._orbixTwoPointPersp;
          twoPtBtn.classList.toggle('is-active', this.twoPointEnabled);
          twoPtBtn.setAttribute('aria-pressed', String(this.twoPointEnabled));
        }
        var activeTod = (typeof root.current3DTimeOfDay === 'string') ? root.current3DTimeOfDay : 'day';
        var lookKey = (activeTod === 'evening') ? 'golden' : (activeTod === 'night' ? 'night' : 'day');
        document.querySelectorAll('#view-prod3d .prod3d-pill-btn[data-p3look]').forEach(function (b) {
          b.classList.toggle('is-on', b.getAttribute('data-p3look') === lookKey);
        });
      }
      if (gl && gl.resize) gl.resize();
      if (gl && gl.apply) gl.apply(true);
      this._updateWalkLoop();
      this._setHud('Production 3D ready · Click Left Dock items to place, or choose Move (M), Paint (B), Tape (T), Walk (W)');
    },

    onLeave: function () {
      this._walkKeys = {};
      if (this._walkRaf) {
        cancelAnimationFrame(this._walkRaf);
        this._walkRaf = null;
      }
      this._dragOp = null;
      this._clearTapeGuide();
      this._clearBoxPreview();
      this._clearInferenceLine();
      this.armedPreset = null;
      this.setAxisLock('auto');
      if (this.activeTool !== 'select') {
        this.activeTool = 'select';
        if (typeof document !== 'undefined') {
          document.querySelectorAll('#view-prod3d .prod3d-tool-btn[data-p3tool]').forEach(function (btn) {
            btn.classList.toggle('is-active', btn.getAttribute('data-p3tool') === 'select');
          });
        }
      }
      if (typeof root.orbixSetStudioCamMode === 'function') {
        root.orbixSetStudioCamMode('rotate', true);
      }
      if (typeof document !== 'undefined') {
        var stageEl = document.getElementById('stage');
        if (stageEl) stageEl.style.cursor = '';
      }
    },

    _getGL: function () {
      return (root.__cc && root.__cc.gl) || root.GL || null;
    },

    _getPlan: function () {
      var ui = root.OrbixUI;
      if (!ui) return null;
      return (typeof ui.getPlan === 'function') ? ui.getPlan() : (ui.project && ui.project.plan);
    },

    updateRoomOptions: function () {
      if (typeof document === 'undefined') return;
      var sel = document.getElementById('prod3dRoomSelect');
      if (!sel) return;
      var plan = this._getPlan();
      var ui = root.OrbixUI;
      var rooms = (plan && Array.isArray(plan.rooms)) ? plan.rooms : [];
      var curVal = (ui && ui.currentIsolatedRoomId) ? ui.currentIsolatedRoomId : (sel.value || 'all');
      var html = '<option value="all">🏠 All Rooms</option>';
      rooms.forEach(function (rm, idx) {
        if (!rm || !rm.id) return;
        var rName = String(rm.name || ('Room ' + (idx + 1))).trim();
        html += '<option value="' + rm.id + '">📍 ' + rName + '</option>';
      });
      sel.innerHTML = html;
      sel.value = rooms.some(function (r) { return r && r.id === curVal; }) ? curVal : 'all';
    },

    getLaminates: function () {
      if (typeof root !== 'undefined' && Array.isArray(root.LAMINATES) && root.LAMINATES.length) {
        return root.LAMINATES;
      }
      var fallback = [
        { code: '3410', name: 'Brazilian Horizontal Walnut', hex: '#7A5438', kind: 'wood' },
        { code: '6601', name: 'Absolute White Matte', hex: '#F3F2EE', kind: 'matte' },
        { code: '2204', name: 'Merino Surabhi Teak', hex: '#B57B4C', kind: 'wood' },
        { code: '1135', name: 'Warm Cashmere Matte', hex: '#C7BFB3', kind: 'matte' },
        { code: '9001', name: 'High Gloss Glacier White', hex: '#FFFFFF', kind: 'gloss' },
        { code: '5501', name: 'Champagne Brushed Brass', hex: '#B89B6A', kind: 'metallic' }
      ];
      try {
        if (typeof localStorage !== 'undefined') {
          var savedCust = localStorage.getItem('orbix_custom_laminates_v1');
          if (savedCust) {
            var listCust = JSON.parse(savedCust);
            if (Array.isArray(listCust)) {
              for (var i = listCust.length - 1; i >= 0; i--) {
                if (listCust[i] && listCust[i].code) fallback.unshift(listCust[i]);
              }
            }
          }
        }
      } catch (_) {}
      return fallback;
    },

    _getSelectedItem: function () {
      var ui = root.OrbixUI;
      var plan = this._getPlan();
      if (!ui || !ui.editor || !Array.isArray(ui.editor.selected) || !ui.editor.selected.length || !plan) {
        return null;
      }
      var sel = ui.editor.selected[0];
      if (!sel || !sel.id) return null;
      if (sel.type === 'light') {
        var lt = (plan.lights || []).find(function (l) { return l && l.id === sel.id; });
        return lt ? { selType: 'light', item: lt } : null;
      }
      var fn = (plan.furniture || []).find(function (f) { return f && f.id === sel.id; });
      return fn ? { selType: 'furniture', item: fn } : null;
    },

    _setHud: function (text) {
      if (typeof document === 'undefined') return;
      var el = document.getElementById('prod3dToolHud');
      if (el) el.textContent = text;
    },

    _setVcb: function (label, valText, ctx) {
      if (ctx !== undefined) this._vcbCtx = ctx;
      if (typeof document === 'undefined') return;
      var lbl = document.getElementById('prod3dVcbLabel');
      var inp = document.getElementById('prod3dVcbInput');
      if (lbl && label) lbl.textContent = label;
      if (inp && document.activeElement !== inp) {
        inp.value = (valText !== undefined && valText !== null) ? String(valText) : '';
      }
    },

    _snapVal: function (v, step) {
      var st = step || 25;
      return Math.round((parseFloat(v) || 0) / st) * st;
    },

    _disposeLineObj: function (obj) {
      if (!obj) return;
      if (obj.parent) obj.parent.remove(obj);
      if (obj.geometry) { try { obj.geometry.dispose(); } catch (_) {} }
      if (obj.material) { try { obj.material.dispose(); } catch (_) {} }
    },

    _clearInferenceLine: function () {
      if (this.inferLineObj) {
        this._disposeLineObj(this.inferLineObj);
        this.inferLineObj = null;
        var gl = this._getGL();
        if (gl && gl.render) gl.render();
      }
    },

    _updateInferenceLine: function (axis, centerPt) {
      this._clearInferenceLine();
      if (!axis || axis === 'auto') return;
      var gl = this._getGL();
      var scene = gl && gl.getScene ? gl.getScene() : null;
      if (!scene || typeof root.THREE === 'undefined' || !root.THREE.Line || !root.THREE.BufferGeometry || !root.THREE.Vector3) return;
      var pt = centerPt;
      if (!pt) {
        var sel = this._getSelectedItem();
        if (sel && sel.item && sel.item.pos) {
          pt = { x: sel.item.pos.x, y: Math.max(20, (sel.item.elevation || 0) + 150), z: sel.item.pos.y };
        }
      }
      if (!pt) return;
      var span = 8000;
      var pA, pB, col;
      if (axis === 'x') {
        pA = new root.THREE.Vector3(pt.x - span, pt.y, pt.z);
        pB = new root.THREE.Vector3(pt.x + span, pt.y, pt.z);
        col = 0xEF4444;
      } else if (axis === 'z') {
        pA = new root.THREE.Vector3(pt.x, pt.y, pt.z - span);
        pB = new root.THREE.Vector3(pt.x, pt.y, pt.z + span);
        col = 0x22C55E;
      } else {
        pA = new root.THREE.Vector3(pt.x, 0, pt.z);
        pB = new root.THREE.Vector3(pt.x, 3400, pt.z);
        col = 0x3B82F6;
      }
      var geo = new root.THREE.BufferGeometry().setFromPoints([pA, pB]);
      var mat = new root.THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.85, depthTest: false });
      this.inferLineObj = new root.THREE.Line(geo, mat);
      this.inferLineObj.renderOrder = 9998;
      scene.add(this.inferLineObj);
      if (gl && gl.render) gl.render();
    },

    _clearBoxPreview: function () {
      this.boxPointA = null;
      if (this.boxPreviewObj) {
        this._disposeLineObj(this.boxPreviewObj);
        this.boxPreviewObj = null;
        var gl = this._getGL();
        if (gl && gl.render) gl.render();
      }
    },

    _updateBoxPreview: function (p1, p2) {
      if (!p1 || !p2) return;
      var gl = this._getGL();
      var scene = gl && gl.getScene ? gl.getScene() : null;
      if (!scene || typeof root.THREE === 'undefined' || !root.THREE.Line || !root.THREE.BufferGeometry || !root.THREE.Vector3) return;
      if (this.boxPreviewObj) {
        this._disposeLineObj(this.boxPreviewObj);
        this.boxPreviewObj = null;
      }
      var y = Math.max(6, Math.round(p1.y) + 6);
      var x1 = this._snapVal(p1.x, 25), z1 = this._snapVal(p1.z, 25);
      var x2 = this._snapVal(p2.x, 25), z2 = this._snapVal(p2.z, 25);
      var geo = new root.THREE.BufferGeometry().setFromPoints([
        new root.THREE.Vector3(x1, y, z1),
        new root.THREE.Vector3(x2, y, z1),
        new root.THREE.Vector3(x2, y, z2),
        new root.THREE.Vector3(x1, y, z2),
        new root.THREE.Vector3(x1, y, z1)
      ]);
      var mat = new root.THREE.LineBasicMaterial({ color: 0x0EA5E9, depthTest: false });
      this.boxPreviewObj = new root.THREE.Line(geo, mat);
      this.boxPreviewObj.renderOrder = 9999;
      scene.add(this.boxPreviewObj);
      if (gl && gl.render) gl.render();
      var w = Math.max(50, Math.abs(x2 - x1));
      var d = Math.max(50, Math.abs(z2 - z1));
      this._setVcb('Box W,D', w + ', ' + d, { type: 'box_drawing', p1: { x: x1, y: p1.y, z: z1 } });
      this._setHud('Box: ' + w + ' × ' + d + ' mm — Click 2nd corner or type W,D,H + Enter');
    },

    _createCustomBoxFromPts: function (p1, p2, optH) {
      var ui = root.OrbixUI;
      var Core = root.OrbixCore;
      var plan = this._getPlan();
      if (!ui || !Core || !plan) return null;
      plan.furniture = plan.furniture || [];
      var x1 = this._snapVal(p1.x, 25), z1 = this._snapVal(p1.z, 25);
      var x2 = this._snapVal(p2.x, 25), z2 = this._snapVal(p2.z, 25);
      var w = Math.max(100, Math.abs(x2 - x1));
      var d = Math.max(100, Math.abs(z2 - z1));
      var h = Math.max(50, Math.round(parseFloat(optH) || 850));
      var cx = Math.round((x1 + x2) * 0.5);
      var cz = Math.round((z1 + z2) * 0.5);
      var elev = Math.max(0, Math.round(p1.y || 0));
      var lam = this.selectedLaminate || this.getLaminates()[0] || { name: 'Brazilian Horizontal Walnut', hex: '#7A5438', kind: 'wood' };
      var lamName = lam.name || lam.code || 'Brazilian Horizontal Walnut';
      var matchedRoomId = null;
      if (Array.isArray(plan.rooms) && Core.Vec2 && Core.Vec2.pointInPolygon) {
        for (var r = 0; r < plan.rooms.length; r++) {
          if (plan.rooms[r].polygon && Core.Vec2.pointInPolygon({ x: cx, y: cz }, plan.rooms[r].polygon)) {
            matchedRoomId = plan.rooms[r].id;
            break;
          }
        }
      }
      var boxId = 'box_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 3);
      var boxFurn = Core.createFurniturePlacement({
        id: boxId,
        name: 'SketchUp Ledge / Box',
        category: 'wall_paneling',
        catalogItemId: 'pnl-back',
        roomId: matchedRoomId,
        elevation: elev,
        pos: { x: cx, y: cz, z: elev },
        rotY: 0,
        dimensions: { W: w, H: h, D: d },
        unitConfig: {
          carcass: lamName,
          shutterCol: lamName,
          carcassPbr: { finish: lamName, pbrFinish: lam.kind || 'auto' },
          hasLegs: false,
          legs: 0,
          plinthH: 0
        },
        materials: {
          carcass: { material: 'HDHMR_18mm', finish: lamName, pbrFinish: lam.kind || 'auto', color: lam.hex },
          shutter: { material: 'HDHMR_18mm', finish: lamName, pbrFinish: lam.kind || 'auto', color: lam.hex }
        }
      });
      plan.furniture.push(boxFurn);
      if (ui.editor) {
        ui.editor.selected = [{ type: 'furniture', id: boxId }];
        ui.editor.pushHistory('Draw 3D Box / Ledge', boxFurn);
      }
      this._commitPlanChange(boxFurn, 'draw_box_prod3d');
      this.syncInspector();
      this._setVcb('Box W,D,H', w + ', ' + d + ', ' + h, { type: 'box_resize', itemId: boxId });
      if (typeof root.toast === 'function') root.toast('⬛ Created 3D Box ' + w + ' × ' + d + ' × ' + h + ' mm');
      return boxFurn;
    },

    undo: function () {
      var ui = root.OrbixUI;
      if (ui && ui.editor && typeof ui.editor.undo === 'function') {
        ui.editor.undo();
        ui.project = ui.editor.project;
        if (typeof ui.render3DHome === 'function') ui.render3DHome(true, undefined, undefined, true);
        this.syncInspector();
        this.renderSavedScenes();
        if (typeof root.toast === 'function') root.toast('↩ Undo');
      }
    },

    redo: function () {
      var ui = root.OrbixUI;
      if (ui && ui.editor && typeof ui.editor.redo === 'function') {
        ui.editor.redo();
        ui.project = ui.editor.project;
        if (typeof ui.render3DHome === 'function') ui.render3DHome(true, undefined, undefined, true);
        this.syncInspector();
        this.renderSavedScenes();
        if (typeof root.toast === 'function') root.toast('↪ Redo');
      }
    },

    duplicateSelected: function () {
      var sel = this._getSelectedItem();
      var ui = root.OrbixUI;
      var plan = this._getPlan();
      if (!sel || !sel.item || !ui || !plan) return null;
      if (sel.selType === 'light') {
        var Core = root.OrbixCore;
        if (!Core || typeof Core.createLightPlacement !== 'function') return null;
        var srcL = sel.item;
        var cloneL = Core.createLightPlacement(Object.assign({}, srcL, {
          id: undefined,
          pos: { x: Math.round((srcL.pos ? srcL.pos.x : 1500) + 400), y: Math.round(srcL.pos ? srcL.pos.y : 1500) }
        }));
        plan.lights = plan.lights || [];
        plan.lights.push(cloneL);
        if (ui.editor) {
          ui.editor.selected = [{ type: 'light', id: cloneL.id }];
          ui.editor.pushHistory('Duplicate Light');
        }
        this._commitPlanChange(cloneL, 'duplicate_light_prod3d', { isLight: true });
        this.syncInspector();
        return cloneL;
      }
      var src = sel.item;
      if ((src.isDecor || src.category === 'decor' || src.modelUrl) && typeof ui.placeDecorItem === 'function') {
        var decCopy = Object.assign({}, src, {
          id: undefined,
          pos: { x: Math.round((src.pos ? src.pos.x : 1500) + ((src.dimensions && src.dimensions.W) || 500) + 120), y: Math.round(src.pos ? src.pos.y : 1500) },
          dimensions: src.dimensions ? Object.assign({}, src.dimensions) : undefined
        });
        var dPlaced = ui.placeDecorItem(decCopy);
        if (dPlaced && dPlaced.id && ui.editor) {
          ui.editor.selected = [{ type: 'furniture', id: dPlaced.id }];
          ui.editor.pushHistory('Duplicate GLB Decor', dPlaced);
        }
        this.syncInspector();
        return dPlaced;
      }
      if (typeof ui.placeModularUnitIn3D === 'function') {
        var clonePreset = {
          id: src.catalogItemId || src.id,
          code: src.code,
          name: src.name,
          category: src.category,
          modelType: src.modelType,
          costCategory: src.costCategory,
          elevation: src.elevation,
          dimensions: src.dimensions ? Object.assign({}, src.dimensions) : undefined,
          unitConfig: src.unitConfig ? JSON.parse(JSON.stringify(src.unitConfig)) : undefined,
          materials: src.materials ? JSON.parse(JSON.stringify(src.materials)) : undefined,
          pos: { x: src.pos ? src.pos.x : 2000, y: src.pos ? src.pos.y : 2000 },
          rotY: src.rotY || 0,
          targetFurnId: src.id
        };
        var uCopy = ui.placeModularUnitIn3D(clonePreset);
        if (uCopy && ui.editor) {
          ui.editor.pushHistory('Duplicate 3D Unit', uCopy);
        }
        this.syncInspector();
        return uCopy;
      }
      return null;
    },

    deleteSelected: function () {
      var sel = this._getSelectedItem();
      if (!sel || !sel.item) return false;
      return this.deleteItemById(sel.item.id, sel.selType === 'light');
    },

    deleteItemById: function (id, isLight) {
      var p = this._getPlan();
      var ui = root.OrbixUI;
      if (!p || !id) return false;
      if (isLight) {
        p.lights = (p.lights || []).filter(function (l) { return l && l.id !== id; });
        if (ui && ui.archRenderer && ui.archRenderer.removeLightMesh) ui.archRenderer.removeLightMesh(id);
      } else {
        p.furniture = (p.furniture || []).filter(function (f) { return f && f.id !== id; });
        if (ui && ui.archRenderer && ui.archRenderer.removeFurnitureMesh) ui.archRenderer.removeFurnitureMesh(id);
      }
      if (ui && ui.editor) {
        ui.editor.selected = [];
        ui.editor.pushHistory(isLight ? 'Delete Light in 3D' : 'Delete Unit in 3D');
      }
      var glDel = this._getGL();
      if (glDel && glDel.gizmoSet) glDel.gizmoSet(null);
      this._clearInferenceLine();
      this._commitPlanChange(null, isLight ? 'delete_light_prod3d' : 'delete_unit_prod3d', { forceStructure: !!isLight });
      this.syncInspector();
      return true;
    },

    applyVcbValue: function (rawText) {
      var txt = String(rawText || '').trim();
      if (!txt) return false;
      var ctx = this._vcbCtx || {};
      var plan = this._getPlan();
      var sel = this._getSelectedItem();
      var targetItem = (ctx.itemId && plan)
        ? ((plan.furniture || []).find(function (f) { return f && f.id === ctx.itemId; }) || (plan.lights || []).find(function (l) { return l && l.id === ctx.itemId; }))
        : (sel && sel.item);
      var isLightTarget = !!(targetItem && plan && (plan.lights || []).some(function (l) { return l && l.id === targetItem.id; }));

      // Comma-separated W,D[,H] (Box draw/resize or cabinet dims)
      if (txt.indexOf(',') !== -1) {
        var parts = txt.split(',').map(function (s) { return parseFloat(s.trim()); }).filter(function (n) { return isFinite(n) && n > 0; });
        if (parts.length >= 2) {
          if (ctx.type === 'box_drawing' && ctx.p1) {
            var p1 = ctx.p1;
            var p2 = { x: p1.x + parts[0], y: p1.y, z: p1.z + parts[1] };
            this._clearBoxPreview();
            this._createCustomBoxFromPts(p1, p2, parts[2] || 850);
            return true;
          }
          if (targetItem && !isLightTarget) {
            targetItem.dimensions = targetItem.dimensions || { W: 600, H: 850, D: 600 };
            targetItem.dimensions.W = Math.max(50, Math.round(parts[0]));
            targetItem.dimensions.D = Math.max(50, Math.round(parts[1]));
            if (parts[2]) targetItem.dimensions.H = Math.max(50, Math.round(parts[2]));
            if (root.OrbixUI && root.OrbixUI.editor) root.OrbixUI.editor.pushHistory('Resize via Measurements Box', targetItem);
            this._commitPlanChange(targetItem, 'vcb_resize_dims');
            this.syncInspector();
            return true;
          }
        }
        return false;
      }

      var isRel = /^[+-]/.test(txt);
      var val = parseFloat(txt);
      if (!isFinite(val)) return false;

      if (this.activeTool === 'rotate' || ctx.type === 'rotate') {
        if (!targetItem) return false;
        var deg = isRel ? (((targetItem.rotY || 0) * 180 / Math.PI) + val) : val;
        targetItem.rotY = (deg * Math.PI) / 180;
        if (root.OrbixUI && root.OrbixUI.editor) root.OrbixUI.editor.pushHistory('Rotate via Measurements Box', targetItem);
        this._commitPlanChange(targetItem, 'vcb_rotate', { isLight: isLightTarget });
        this.syncInspector();
        this._setVcb('Angle', Math.round(deg) + '°');
        return true;
      }

      if (this.activeTool === 'scale' || ctx.type === 'scale') {
        if (!targetItem || isLightTarget) return false;
        var fac = isRel ? ((targetItem.modelScale || 1) + val) : val;
        this.applyScaleToDecor(targetItem, fac);
        if (root.OrbixUI && root.OrbixUI.editor) root.OrbixUI.editor.pushHistory('Scale via Measurements Box', targetItem);
        this._setVcb('Scale', Number(targetItem.modelScale || 1).toFixed(2) + 'x');
        return true;
      }

      if (this.activeTool === 'move' || ctx.type === 'move') {
        if (!targetItem) return false;
        targetItem.pos = targetItem.pos || { x: 1500, y: 1500 };
        var ax = this.axisLock || ctx.axis || 'x';
        if (ax === 'y') {
          targetItem.elevation = Math.max(0, Math.min(3200, Math.round((targetItem.elevation || 0) + val)));
          if (targetItem.pos) targetItem.pos.z = targetItem.elevation;
        } else if (ax === 'z') {
          targetItem.pos.y = Math.round((targetItem.pos.y || 0) + val);
        } else {
          targetItem.pos.x = Math.round((targetItem.pos.x || 0) + val);
        }
        if (root.OrbixUI && root.OrbixUI.editor) root.OrbixUI.editor.pushHistory('Move via Measurements Box', targetItem);
        this._commitPlanChange(targetItem, 'vcb_move', { isLight: isLightTarget });
        this.syncInspector();
        return true;
      }

      // Default / PushPull: resize Width (or Height when Y locked or field === 'H')
      if (targetItem && !isLightTarget) {
        targetItem.dimensions = targetItem.dimensions || { W: 600, H: 850, D: 600 };
        var field = (this.axisLock === 'y' || ctx.field === 'H') ? 'H' : 'W';
        var curDim = parseFloat(targetItem.dimensions[field]) || (field === 'H' ? 850 : 600);
        var nextDim = Math.max(50, Math.min(4000, Math.round(isRel ? (curDim + val) : val)));
        targetItem.dimensions[field] = nextDim;
        if (root.OrbixUI && root.OrbixUI.editor) root.OrbixUI.editor.pushHistory('Push/Pull via Measurements Box', targetItem);
        this._commitPlanChange(targetItem, 'vcb_pushpull');
        this.syncInspector();
        this._setVcb(field === 'H' ? 'Height' : 'Width', nextDim + ' mm');
        return true;
      }
      return false;
    },

    _commitPlanChange: function (targetItem, actionName, opts) {
      var ui = root.OrbixUI;
      if (!ui) return;
      if (targetItem && targetItem.id && opts && opts.isLight && ui.archRenderer && typeof ui.archRenderer.addOrUpdateLightMesh === 'function') {
        var lm = ui.archRenderer.addOrUpdateLightMesh(targetItem);
        var glL = this._getGL();
        if (glL) {
          if (glL.gizmoSet && lm) glL.gizmoSet(lm, targetItem.id);
          if (glL.invalidateShadows) glL.invalidateShadows();
          if (glL.apply) glL.apply(true);
        }
      } else if (targetItem && targetItem.id && (!opts || !opts.forceStructure) && ui.archRenderer && typeof ui.archRenderer.addOrUpdateFurnitureMesh === 'function') {
        ui.archRenderer.addOrUpdateFurnitureMesh(targetItem);
        if (typeof ui.syncProjectUnitsTo3DStudio === 'function') ui.syncProjectUnitsTo3DStudio();
        var gl = this._getGL();
        if (gl) {
          if (gl.invalidateShadows) gl.invalidateShadows();
          if (gl.apply) gl.apply(true);
        }
      } else {
        ui._structureDirty = true;
        ui._3dDirty = true;
        if (typeof ui.render3DHome === 'function') ui.render3DHome(true);
      }
      if (ui.editor && typeof ui.editor.render === 'function') ui.editor.render();
      if (typeof ui.saveToLocalStorage === 'function') ui.saveToLocalStorage();
      if (typeof ui.renderBOQ === 'function') ui.renderBOQ();
      if (root.OrbixProjects && typeof root.OrbixProjects.saveActiveProject === 'function') {
        root.OrbixProjects.saveActiveProject({
          plan: ui.project,
          units: root.S ? root.S.units : [],
          changeAction: actionName || 'prod3d_edit'
        });
      }
    },

    setTool: function (toolName) {
      var prevTool = this.activeTool;
      this.activeTool = toolName || 'select';
      this._dragOp = null;
      if (toolName !== 'place') this.armedPreset = null;
      if (toolName !== 'tape' && this.tapePointA) this._clearTapeGuide();
      if (toolName !== 'box') this._clearBoxPreview();

      if (typeof root.orbixSetStudioCamMode === 'function') {
        if (this.activeTool === 'move') {
          root.orbixSetStudioCamMode('interact', true);
        } else if (this.activeTool === 'pan') {
          root.orbixSetStudioCamMode('pan', true);
        } else if (prevTool === 'move' || prevTool === 'pan') {
          root.orbixSetStudioCamMode('rotate', true);
        }
      }

      if (typeof document !== 'undefined') {
        document.querySelectorAll('#view-prod3d .prod3d-tool-btn[data-p3tool]').forEach(function (btn) {
          btn.classList.toggle('is-active', btn.getAttribute('data-p3tool') === toolName);
        });
      }

      var stageEl = (typeof document !== 'undefined') ? document.getElementById('stage') : null;
      if (stageEl) {
        if (toolName === 'pan') stageEl.style.cursor = 'grab';
        else if (toolName === 'paint' || toolName === 'tape' || toolName === 'place' || toolName === 'box' || toolName === 'eraser') stageEl.style.cursor = 'crosshair';
        else stageEl.style.cursor = '';
      }

      var hints = {
        select: 'Select Tool (Space): Click unit/GLB/light to inspect · Drag empty viewport to orbit',
        pan: 'Pan Tool (H): Drag anywhere to move camera target horizontally & vertically',
        move: 'Move Tool (M): Drag unit or gizmo arrows · Hold Ctrl to Copy · Arrow keys lock X/Z/Y',
        rotate: 'Rotate Tool (Q): Drag around object to rotate (or click 15° / Shift 90°) · Type angle + Enter',
        scale: 'Scale Tool (S): Drag up/down on object to resize smoothly · Type factor (e.g. 1.5) + Enter',
        pushpull: 'Push/Pull (P): Drag horizontally for Width or Shift/Vertical for Height · Type mm + Enter',
        box: 'Draw Box (R): Click 2 corners on floor/counter to create SketchUp Block · Or type W,D,H + Enter',
        paint: 'Paint Bucket (B): Click Cabinet, Box, Wall or Floor to paint · Alt+Click samples material',
        tape: 'Tape Measure (T): Click 2 points for live 3D guideline & distance',
        eraser: 'Eraser (E): Click any unit, box, GLB decor, light or guideline to delete',
        walk: 'Walkthrough (W): Press W / S / A / D or Arrow keys to walk inside rooms at 1650mm eye level',
        place: 'Click anywhere on floor, counter or cabinet side to place: ' + ((this.armedPreset && this.armedPreset.name) || 'Item')
      };
      this._setHud(hints[this.activeTool] || hints.select);
      this._updateWalkLoop();
    },

    setAxisLock: function (axis) {
      this.axisLock = axis || 'auto';
      if (typeof window !== 'undefined') {
        window._prod3dAxisLock = (this.axisLock === 'auto') ? null : this.axisLock;
      }
      if (typeof document !== 'undefined') {
        document.querySelectorAll('#view-prod3d .prod3d-axis-btn').forEach(function (b) {
          b.classList.toggle('is-on', b.getAttribute('data-axis') === axis);
        });
      }
      this._updateInferenceLine(this.axisLock);
    },

    syncSwatchBadge: function () {
      if (typeof document === 'undefined') return;
      var lam = this.selectedLaminate || this.getLaminates()[0];
      var dot = document.getElementById('prod3dActiveSwatchDot');
      var nm = document.getElementById('prod3dActiveSwatchName');
      var tgtSel = document.getElementById('prod3dPaintTarget');
      if (dot && lam) dot.style.background = lam.hex || '#c8a27a';
      if (nm && lam) nm.textContent = (lam.code ? (lam.code + ' · ') : '') + (lam.name || 'Finish');
      if (tgtSel) tgtSel.value = this.paintTarget || 'shutter';
    },

    populatePreplaceSelects: function () {
      if (typeof document === 'undefined') return;
      var shSel = document.getElementById('prod3dDefaultShutter');
      var caSel = document.getElementById('prod3dDefaultCarcass');
      if (!shSel || !caSel) return;
      var lams = this.getLaminates();
      var buildOpts = function (curVal) {
        return lams.map(function (l) {
          var v = l.name || l.code;
          var label = (l.code ? (l.code + ' — ') : '') + (l.name || l.code);
          return '<option value="' + v.replace(/"/g, '&quot;') + '"' + (v === curVal ? ' selected' : '') + '>' + label + '</option>';
        }).join('');
      };
      shSel.innerHTML = buildOpts(this.defaultShutter);
      caSel.innerHTML = buildOpts(this.defaultCarcass);
    },

    renderLeftDock: function () {
      if (typeof document === 'undefined') return;
      var self = this;
      var listEl = document.getElementById('prod3dAssetList');
      var catEl = document.getElementById('prod3dCatStrip');
      var preBar = document.getElementById('prod3dPreplaceBar');
      var customLamBar = document.getElementById('prod3dCustomLamBar');
      var glbUpload = document.getElementById('prod3dGlbUploadBox');
      if (!listEl) return;

      if (preBar) preBar.style.display = (this.dockTab === 'units') ? 'block' : 'none';
      if (customLamBar) customLamBar.style.display = (this.dockTab === 'laminates') ? 'block' : 'none';
      if (glbUpload) glbUpload.style.display = (this.dockTab === 'decors') ? 'block' : 'none';
      listEl.classList.toggle('grid-swatches', this.dockTab === 'laminates');

      var q = (this.searchQuery || '').trim().toLowerCase();

      if (this.dockTab === 'units') {
        var catDefs = ['all', 'kitchen_base', 'kitchen_wall', 'kitchen_tall', 'wardrobe', 'tv_unit', 'loft'];
        var catLabels = { all: 'All', kitchen_base: 'Kitchen Base', kitchen_wall: 'Wall Units', kitchen_tall: 'Tall', wardrobe: 'Wardrobe', tv_unit: 'TV / Crockery', loft: 'Lofts' };
        if (catEl) {
          catEl.innerHTML = catDefs.map(function (c) {
            return '<button type="button" class="prod3d-cat-pill' + (self.activeCategory === c ? ' is-on' : '') + '" data-p3cat="' + c + '">' + (catLabels[c] || c) + '</button>';
          }).join('');
        }
        var catalog = (root.OrbixCore && root.OrbixCore.FURNITURE_CATALOG) || [];
        var filteredU = catalog.filter(function (it) {
          if (!it) return false;
          var c = String(it.category || '').toLowerCase();
          if (self.activeCategory !== 'all' && c.indexOf(self.activeCategory) === -1) return false;
          if (q && ((it.name || '') + ' ' + c + ' ' + (it.code || '')).toLowerCase().indexOf(q) === -1) return false;
          return true;
        }).slice(0, 60);

        listEl.innerHTML = filteredU.map(function (it) {
          var d = it.dimensions || { W: 600, H: 700, D: 600 };
          var isArmed = self.armedPreset && self.armedPreset.kind === 'unit' && self.armedPreset.data && self.armedPreset.data.id === it.id;
          return '<div class="prod3d-card' + (isArmed ? ' is-armed' : '') + '" data-kind="unit" data-id="' + it.id + '">' +
            '<div class="prod3d-card-head"><span class="prod3d-card-title">' + (it.name || it.id) + '</span></div>' +
            '<div class="prod3d-card-sub">' + d.W + ' × ' + d.H + ' × ' + d.D + ' mm</div>' +
            '<div class="prod3d-card-actions">' +
              '<button type="button" class="prod3d-mini-act primary" data-act="place-now">Spawn</button>' +
              '<button type="button" class="prod3d-mini-act" data-act="arm-place">Click in 3D</button>' +
            '</div>' +
          '</div>';
        }).join('') || '<div class="prod3d-empty-insp">No matching units.</div>';
      } else if (this.dockTab === 'laminates') {
        var lamCats = ['all', 'custom', 'Merino', 'Mikasa', 'Greenlam', 'wood', 'matte', 'gloss', 'metallic'];
        var catLabelsLam = { all: 'All', custom: '✨ Custom', Merino: 'Merino', Mikasa: 'Mikasa', Greenlam: 'Greenlam', wood: 'Wood', matte: 'Solid/Matte', gloss: 'Gloss', metallic: 'Metallic' };
        if (catEl) {
          catEl.innerHTML = lamCats.map(function (c) {
            return '<button type="button" class="prod3d-cat-pill' + (self.activeCategory === c ? ' is-on' : '') + '" data-p3cat="' + c + '">' + (catLabelsLam[c] || c) + '</button>';
          }).join('');
        }
        var texMap = (typeof root !== 'undefined' && root.ORBIX_LAMINATE_TEXTURES) ? root.ORBIX_LAMINATE_TEXTURES : null;
        if (!texMap && root.OrbixLazyLoader && typeof root.OrbixLazyLoader.load3DTextures === 'function' && !this._lamTexRequested) {
          this._lamTexRequested = true;
          root.OrbixLazyLoader.load3DTextures().then(function () {
            if (self.dockTab === 'laminates') self.renderLeftDock();
          });
        }
        var isCustomLam = function (l) {
          return !!(l && (l.isCustom || (l.code && String(l.code).indexOf('CUST-') === 0)));
        };
        var lamsAll = this.getLaminates().filter(function (l) {
          if (!l) return false;
          var k = String(l.kind || 'solid').toLowerCase();
          var kNorm = (k === 'solid') ? 'matte' : k;
          var br = String(l.brand || '');
          if (self.activeCategory === 'custom') {
            if (!isCustomLam(l)) return false;
          } else if (self.activeCategory === 'Merino' || self.activeCategory === 'Mikasa' || self.activeCategory === 'Greenlam') {
            if (br !== self.activeCategory) return false;
          } else if (self.activeCategory !== 'all' && kNorm !== self.activeCategory) {
            return false;
          }
          if (q && ((l.name || '') + ' ' + (l.code || '') + ' ' + (l.rawCode || '') + ' ' + br + ' ' + k).toLowerCase().indexOf(q) === -1) return false;
          return true;
        });
        // Always keep user's custom laminates pinned first so they never get pushed off-screen by 1500+ brand shades
        lamsAll.sort(function (a, b) {
          var ac = isCustomLam(a) ? 0 : 1;
          var bc = isCustomLam(b) ? 0 : 1;
          return ac - bc;
        });
        var lamsShown = lamsAll.slice(0, 80);
        var swCards = lamsShown.map(function (l) {
          var active = self.selectedLaminate && ((l.code && l.code === self.selectedLaminate.code) || l.name === self.selectedLaminate.name);
          var texUrl = (texMap && l.code && texMap[l.code]) ? texMap[l.code] : '';
          var swStyle = texUrl
            ? ('background:' + (l.hex || '#ccc') + ' url(\'' + texUrl + '\') center/cover no-repeat;')
            : ('background:' + (l.hex || '#ccc') + ';');
          var brandBadge = isCustomLam(l) ? '✨ Custom · ' : (l.brand ? (l.brand + ' · ') : '');
          return '<div class="prod3d-card' + (active ? ' is-armed' : '') + '" data-kind="laminate" data-code="' + (l.code || '') + '" data-name="' + String(l.name || '').replace(/"/g, '&quot;') + '">' +
            '<div class="prod3d-swatch-box" style="' + swStyle + '"></div>' +
            '<div class="prod3d-card-title">' + (l.name || l.code) + '</div>' +
            '<div class="prod3d-card-sub">' + brandBadge + (l.code || '') + ' · ' + (l.kind || 'matte') + '</div>' +
            '<div class="prod3d-card-actions">' +
              '<button type="button" class="prod3d-mini-act primary" data-act="apply-sel">Apply</button>' +
              '<button type="button" class="prod3d-mini-act" data-act="arm-paint">Bucket</button>' +
            '</div>' +
          '</div>';
        }).join('');
        if (lamsAll.length > lamsShown.length) {
          swCards += '<div class="prod3d-empty-insp" style="grid-column:1/-1;">Showing ' + lamsShown.length + ' of ' + lamsAll.length + ' shades — type code/name in search to filter.</div>';
        }
        listEl.innerHTML = swCards || '<div class="prod3d-empty-insp">No matching laminates.</div>';
      } else if (this.dockTab === 'decors') {
        var catalogD = (typeof root !== 'undefined' && Array.isArray(root.ORBIX_DECORS_CATALOG)) ? root.ORBIX_DECORS_CATALOG : [];
        var subCats = ['all'];
        catalogD.forEach(function (d) {
          if (d && d.subCategory && subCats.indexOf(d.subCategory) === -1) subCats.push(d.subCategory);
        });
        if (catEl) {
          catEl.innerHTML = subCats.slice(0, 12).map(function (c) {
            return '<button type="button" class="prod3d-cat-pill' + (self.activeCategory === c ? ' is-on' : '') + '" data-p3cat="' + String(c).replace(/"/g, '&quot;') + '">' + (c === 'all' ? 'All (' + catalogD.length + ')' : c) + '</button>';
          }).join('');
        }
        var filteredD = catalogD.filter(function (it) {
          if (!it) return false;
          if (self.activeCategory !== 'all' && it.subCategory !== self.activeCategory) return false;
          if (q && ((it.name || '') + ' ' + (it.subCategory || '') + ' ' + (it.decorType || '')).toLowerCase().indexOf(q) === -1) return false;
          return true;
        }).slice(0, 60);
        listEl.innerHTML = filteredD.map(function (d) {
          var dims = d.dimensions || { W: 600, H: 600, D: 600 };
          var isArmedD = self.armedPreset && self.armedPreset.kind === 'decor' && self.armedPreset.data && self.armedPreset.data.slug === d.slug;
          return '<div class="prod3d-card' + (isArmedD ? ' is-armed' : '') + '" data-kind="decor" data-slug="' + (d.slug || '') + '">' +
            '<div class="prod3d-card-head"><span class="prod3d-card-title">' + (d.icon || '🗿') + ' ' + (d.name || d.slug) + '</span></div>' +
            '<div class="prod3d-card-sub">' + Math.round(dims.W) + '×' + Math.round(dims.H) + '×' + Math.round(dims.D) + ' mm · ' + (d.subCategory || 'Decor') + '</div>' +
            '<div class="prod3d-card-actions">' +
              '<button type="button" class="prod3d-mini-act primary" data-act="place-now">Spawn GLB</button>' +
              '<button type="button" class="prod3d-mini-act" data-act="arm-place">Click in 3D</button>' +
            '</div>' +
          '</div>';
        }).join('') || '<div class="prod3d-empty-insp">No GLB models match your search.</div>';
      } else {
        if (catEl) catEl.innerHTML = '';
        listEl.innerHTML = DEFAULT_LIGHTS.map(function (lt) {
          var isArmedL = self.armedPreset && self.armedPreset.kind === 'light' && self.armedPreset.data && self.armedPreset.data.id === lt.id;
          return '<div class="prod3d-card' + (isArmedL ? ' is-armed' : '') + '" data-kind="light" data-lid="' + lt.id + '">' +
            '<div class="prod3d-card-head"><span class="prod3d-card-title">' + lt.icon + ' ' + lt.name + '</span></div>' +
            '<div class="prod3d-card-sub">' + lt.desc + '</div>' +
            '<div class="prod3d-card-actions">' +
              '<button type="button" class="prod3d-mini-act primary" data-act="place-now">Add Light</button>' +
              '<button type="button" class="prod3d-mini-act" data-act="arm-place">Click in 3D</button>' +
            '</div>' +
          '</div>';
        }).join('');
      }
    },

    placeUnitWithCustomerFinish: function (preset, worldPos, surfInfo) {
      var ui = root.OrbixUI;
      if (!ui || typeof ui.placeModularUnitIn3D !== 'function' || !preset) return null;
      var shFin = this.defaultShutter || (this.selectedLaminate && (this.selectedLaminate.name || this.selectedLaminate.code)) || 'Brazilian Horizontal Walnut';
      var caFin = this.defaultCarcass || 'Absolute White Matte';
      var unitPreset = Object.assign({}, preset, {
        pos: worldPos ? { x: Math.round(worldPos.x), y: Math.round(worldPos.z !== undefined ? worldPos.z : worldPos.y) } : preset.pos,
        targetFurnId: (surfInfo && surfInfo.furnId) ? surfInfo.furnId : preset.targetFurnId,
        unitConfig: Object.assign({}, preset.unitConfig || {}, {
          shutterCol: shFin,
          carcass: caFin
        }),
        materials: Object.assign({}, preset.materials || {}, {
          shutter: Object.assign({}, (preset.materials && preset.materials.shutter) || {}, { finish: shFin }),
          carcass: Object.assign({}, (preset.materials && preset.materials.carcass) || {}, { finish: caFin })
        })
      });
      var created = ui.placeModularUnitIn3D(unitPreset);
      if (created && created.id && ui.editor) {
        ui.editor.selected = [{ type: 'furniture', id: created.id }];
        this.syncInspector();
      }
      return created;
    },

    placeDecorIn3D: function (decorItem, worldPos, surfInfo) {
      var ui = root.OrbixUI;
      if (!ui || typeof ui.placeDecorItem !== 'function' || !decorItem) return null;
      var canStackElev = !!(surfInfo ? (surfInfo.isCountertop || (surfInfo.faceNormal && Math.abs(surfInfo.faceNormal.y) > 0.6)) : (worldPos && worldPos.y > 50));
      var elevVal = (canStackElev && worldPos && worldPos.y > 50) ? Math.round(worldPos.y) : decorItem.elevation;
      var preset = Object.assign({}, decorItem, {
        pos: worldPos ? { x: Math.round(worldPos.x), y: Math.round(worldPos.z !== undefined ? worldPos.z : worldPos.y) } : undefined,
        elevation: elevVal
      });
      var placed = ui.placeDecorItem(preset);
      if (placed && placed.id && ui.editor) {
        ui.editor.selected = [{ type: 'furniture', id: placed.id }];
      }
      this.syncInspector();
      return placed;
    },

    placeLightIn3D: function (lightTpl, worldPos, surfInfo) {
      var plan = this._getPlan();
      var Core = root.OrbixCore;
      var ui = root.OrbixUI;
      if (!plan || !Core || typeof Core.createLightPlacement !== 'function' || !lightTpl) return null;
      var gl = this._getGL();
      var tgt = (gl && gl.getTarget) ? gl.getTarget() : { x: 1500, z: 1500 };
      var rawX = worldPos ? parseFloat(worldPos.x) : (tgt.x || 1500);
      var rawZ = worldPos ? parseFloat(worldPos.z !== undefined ? worldPos.z : worldPos.y) : (tgt.z || 1500);
      var rawY = (worldPos && worldPos.z !== undefined && worldPos.y !== undefined && isFinite(parseFloat(worldPos.y)))
        ? parseFloat(worldPos.y)
        : null;
      var rotY = (lightTpl.preset && lightTpl.preset.rotY) || 0;

      // Offset slightly outward from clicked wall/cabinet surface so fixture sits cleanly in front
      if (surfInfo && surfInfo.faceNormal && rawY !== null && rawY > 5) {
        var nx = parseFloat(surfInfo.faceNormal.x) || 0;
        var ny = parseFloat(surfInfo.faceNormal.y) || 0;
        var nz = parseFloat(surfInfo.faceNormal.z) || 0;
        rawX += nx * 55;
        rawZ += nz * 55;
        rawY = Math.max(0, rawY + ny * 35);
        if (Math.abs(nx) + Math.abs(nz) > 0.2) {
          rotY = -Math.atan2(nx, nz);
        }
      }

      var px = Math.round(rawX);
      var py = Math.round(rawZ);
      var presetElev = (lightTpl.preset && lightTpl.preset.elevation !== undefined) ? lightTpl.preset.elevation : 2760;
      var elev = (rawY !== null && rawY > 5) ? Math.max(0, Math.min(3500, Math.round(rawY))) : presetElev;

      var newLight = Core.createLightPlacement(Object.assign({}, lightTpl.preset, {
        pos: { x: px, y: py },
        elevation: elev,
        rotY: rotY
      }));
      plan.lights = plan.lights || [];
      plan.lights.push(newLight);
      if (ui && ui.editor) {
        ui.editor.selected = [{ type: 'light', id: newLight.id }];
        ui.editor.pushHistory('Place Light in Production 3D');
      }
      this._commitPlanChange(newLight, 'add_light_prod3d', { isLight: true });
      this.syncInspector();
      return newLight;
    },

    saveCustomLaminate: function (lamObj, refreshUI) {
      if (!lamObj) return null;
      var hex = String(lamObj.hex || '#8A6A46').toUpperCase();
      var kind = String(lamObj.kind || 'matte').toLowerCase();
      if (kind === 'solid') kind = 'matte';
      var code = lamObj.code || ('CUST-' + hex.slice(1) + '-' + kind.toUpperCase().slice(0, 3));
      var entry = {
        code: code,
        name: lamObj.name || ('Custom ' + kind + ' ' + hex),
        hex: hex,
        kind: (kind === 'matte' ? 'solid' : kind),
        pbrFinish: kind,
        isCustom: true,
        rate: lamObj.rate || (kind === 'gloss' ? 95 : (kind === 'metallic' ? 86 : 68))
      };
      if (!Array.isArray(root.LAMINATES)) {
        root.LAMINATES = this.getLaminates().slice();
      }
      var existing = root.LAMINATES.find(function (l) { return l && l.code === code; });
      if (existing) {
        Object.assign(existing, entry);
        entry = existing;
      } else {
        root.LAMINATES.unshift(entry);
      }
      // Persist custom laminates cleanly across tab switches, reloads & projects
      try {
        if (typeof localStorage !== 'undefined' && Array.isArray(root.LAMINATES)) {
          var customOnly = root.LAMINATES.filter(function (l) { return l && (l.isCustom || (!l.brand && String(l.code || '').indexOf('CUST-') === 0)); });
          localStorage.setItem('orbix_custom_laminates_v1', JSON.stringify(customOnly));
        }
      } catch (_) {}
      if (typeof root.orbixSaveLaminates === 'function') {
        try { root.orbixSaveLaminates(); } catch (_) {}
      }
      if (typeof root.renderRail === 'function') {
        try { root.renderRail(); } catch (_) {}
      }
      // Clear stale search filter on Laminates tab so newly saved custom shade is immediately visible
      if (refreshUI) {
        if (this._tabSearch) this._tabSearch.laminates = '';
        if (this.dockTab === 'laminates') {
          this.searchQuery = '';
          this.activeCategory = 'all';
          if (this._tabCategory) this._tabCategory.laminates = 'all';
          if (typeof document !== 'undefined') {
            var sInp = document.getElementById('prod3dAssetSearch');
            if (sInp) sInp.value = '';
          }
        }
        this.populatePreplaceSelects();
        this.renderLeftDock();
      }
      return entry;
    },

    applyLaminateToUnit: function (furn, targetSurface, lamObj) {
      if (!furn || !lamObj) return false;
      var lamVal = lamObj.name || lamObj.code;
      furn.unitConfig = furn.unitConfig || {};
      furn.materials = furn.materials || {};
      var pbrFinish = lamObj.pbrFinish || lamObj.kind || 'auto';

      if (targetSurface === 'carcass') {
        furn.unitConfig.carcass = lamVal;
        furn.unitConfig.carcassPbr = Object.assign({}, furn.unitConfig.carcassPbr || {}, { finish: lamVal, pbrFinish: pbrFinish, color: lamObj.hex });
        furn.materials.carcass = Object.assign({}, furn.materials.carcass || {}, { finish: lamVal, pbrFinish: pbrFinish, color: lamObj.hex });
      } else if (targetSurface === 'counter') {
        furn.unitConfig.counter = lamVal;
        furn.materials.countertop = Object.assign({}, furn.materials.countertop || {}, { finish: lamVal, color: lamObj.hex });
      } else {
        furn.unitConfig.shutterCol = lamVal;
        furn.unitConfig.shutterPbr = Object.assign({}, furn.unitConfig.shutterPbr || {}, { finish: lamVal, pbrFinish: pbrFinish, color: lamObj.hex });
        furn.materials.shutter = Object.assign({}, furn.materials.shutter || {}, { finish: lamVal, pbrFinish: pbrFinish, color: lamObj.hex });
      }
      this._commitPlanChange(furn, 'paint_laminate_3d');
      this.syncInspector();
      return true;
    },

    applyLaminateToSurface: function (hitInfo, lamObj) {
      if (!lamObj) return false;
      var plan = this._getPlan();
      var ui = root.OrbixUI;
      var target = this.paintTarget || 'shutter';

      if (hitInfo && hitInfo.furnId && plan && Array.isArray(plan.furniture)) {
        var furn = plan.furniture.find(function (f) { return f && f.id === hitInfo.furnId; });
        if (furn) {
          this.applyLaminateToUnit(furn, target === 'wall' || target === 'floor' ? 'shutter' : target, lamObj);
          if (typeof root.toast === 'function') {
            root.toast('🪣 Applied "' + (lamObj.name || lamObj.code) + '" to ' + (furn.name || 'unit'));
          }
          return true;
        }
      }

      if (target === 'wall' && hitInfo && hitInfo.wallId && plan && Array.isArray(plan.walls)) {
        var wall = plan.walls.find(function (w) { return w && w.id === hitInfo.wallId; });
        if (wall) {
          wall.paintColor = lamObj.hex || '#F1F5F9';
          this._commitPlanChange(null, 'paint_wall_3d', { forceStructure: true });
          if (typeof root.toast === 'function') root.toast('🪣 Painted wall: ' + (lamObj.name || lamObj.hex));
          return true;
        }
      }

      if (target === 'floor' && plan) {
        plan.floorFinish = lamObj.name || lamObj.code;
        if (ui && ui.archRenderer) ui.archRenderer.selectedFloorType = plan.floorFinish;
        this._commitPlanChange(null, 'paint_floor_3d', { forceStructure: true });
        return true;
      }

      return false;
    },

    applyScaleToDecor: function (furn, scaleFactor) {
      if (!furn || !isFinite(scaleFactor)) return false;
      var factor = Math.max(0.25, Math.min(3.5, parseFloat(scaleFactor)));
      if (!furn._baseDimensions && furn.dimensions) {
        furn._baseDimensions = Object.assign({}, furn.dimensions);
      }
      var base = furn._baseDimensions || furn.dimensions || { W: 600, H: 600, D: 600 };
      furn.modelScale = factor;
      furn.dimensions = {
        W: Math.round((base.W || 600) * factor),
        H: Math.round((base.H || 600) * factor),
        D: Math.round((base.D || 600) * factor)
      };
      this._commitPlanChange(furn, 'scale_glb_3d');
      this.syncInspector();
      return true;
    },

    _clearTapeGuide: function () {
      this.tapePointA = null;
      if (this.tapeLineObj && this.tapeLineObj.parent) {
        this.tapeLineObj.parent.remove(this.tapeLineObj);
      }
      if (this.tapeLineObj && this.tapeLineObj.geometry) {
        try { this.tapeLineObj.geometry.dispose(); } catch (_) {}
      }
      this.tapeLineObj = null;
      if (typeof document !== 'undefined') {
        var b = document.getElementById('prod3dMeasureBadge');
        if (b) b.style.display = 'none';
      }
    },

    _updateTapePreview: function (p1, p2) {
      if (!p1 || !p2) return;
      var distMm = Math.round(Math.hypot(p2.x - p1.x, p2.y - p1.y, p2.z - p1.z));
      var feetTotal = distMm / 304.8;
      var ft = Math.floor(feetTotal);
      var inches = Math.round((feetTotal - ft) * 12);
      if (inches === 12) { ft++; inches = 0; }
      var badge = (typeof document !== 'undefined') ? document.getElementById('prod3dMeasureBadge') : null;
      if (badge) {
        badge.textContent = '📏 ' + distMm + ' mm (' + ft + "' " + inches + '") · ΔY ' + Math.round(Math.abs(p2.y - p1.y)) + ' mm';
        badge.style.display = 'inline-block';
      }
      this._setVcb('Length', distMm + ' mm', { type: 'tape' });
      var gl = this._getGL();
      var scene = gl && gl.getScene ? gl.getScene() : null;
      if (scene && typeof root.THREE !== 'undefined' && root.THREE.Line && root.THREE.BufferGeometry && root.THREE.Vector3) {
        if (this.tapeLineObj) {
          this._disposeLineObj(this.tapeLineObj);
          this.tapeLineObj = null;
        }
        var geo = new root.THREE.BufferGeometry().setFromPoints([
          new root.THREE.Vector3(p1.x, p1.y + 4, p1.z),
          new root.THREE.Vector3(p2.x, p2.y + 4, p2.z)
        ]);
        var mat = new root.THREE.LineBasicMaterial({ color: 0xF59E0B, depthTest: false });
        this.tapeLineObj = new root.THREE.Line(geo, mat);
        this.tapeLineObj.renderOrder = 9999;
        scene.add(this.tapeLineObj);
        if (gl.render) gl.render();
      }
      return { distMm: distMm, ft: ft, inches: inches };
    },

    handleTapeClick: function (pt) {
      if (!pt) return false;
      if (!this.tapePointA) {
        this._clearTapeGuide();
        this.tapePointA = { x: pt.x, y: pt.y, z: pt.z };
        this._setHud('Tape Measure: Move to second point & click to lock measurement');
        this._setVcb('Length', '0 mm', { type: 'tape' });
        return true;
      }
      var p1 = this.tapePointA;
      var info = this._updateTapePreview(p1, pt);
      this.tapePointA = null;
      if (info) {
        this._setHud('Measured ' + info.distMm + ' mm (' + info.ft + "' " + info.inches + '") — Click to start another');
      }
      return true;
    },

    handleStagePointerDown: function (e) {
      if (typeof document === 'undefined') return false;
      var viewP3 = document.getElementById('view-prod3d');
      if (!viewP3 || !viewP3.classList.contains('is-on')) return false;
      if (e.button !== 0) return false;

      var gl = this._getGL();
      if (!gl || !gl.ok) return false;

      if (this.activeTool === 'place' && this.armedPreset) {
        var surf = gl.pickSurface ? gl.pickSurface(e.clientX, e.clientY) : null;
        var pt = surf ? surf.point : (gl.floorPoint ? gl.floorPoint(e.clientX, e.clientY, 0) : null);
        if (pt) {
          if (this.armedPreset.kind === 'unit') {
            this.placeUnitWithCustomerFinish(this.armedPreset.data, pt, surf);
          } else if (this.armedPreset.kind === 'decor') {
            this.placeDecorIn3D(this.armedPreset.data, pt, surf);
          } else if (this.armedPreset.kind === 'light') {
            this.placeLightIn3D(this.armedPreset.data, pt, surf);
          }
          if (!e.shiftKey) this.setTool('select');
          e.stopImmediatePropagation();
          e.preventDefault();
          return true;
        }
      }

      if (this.activeTool === 'box') {
        var bSurf = gl.pickSurface ? gl.pickSurface(e.clientX, e.clientY) : null;
        var bPt = bSurf ? bSurf.point : (gl.floorPoint ? gl.floorPoint(e.clientX, e.clientY, 0) : null);
        if (bPt) {
          if (!this.boxPointA) {
            this.boxPointA = { x: this._snapVal(bPt.x, 25), y: Math.max(0, Math.round(bPt.y || 0)), z: this._snapVal(bPt.z, 25) };
            this._updateBoxPreview(this.boxPointA, this.boxPointA);
          } else {
            var p1Box = this.boxPointA;
            this._clearBoxPreview();
            this._createCustomBoxFromPts(p1Box, bPt, 850);
          }
          e.stopImmediatePropagation();
          e.preventDefault();
          return true;
        }
      }

      if (this.activeTool === 'eraser') {
        var eHit = gl.pickFurniture ? gl.pickFurniture(e.clientX, e.clientY) : null;
        if (eHit && eHit.id) {
          this.deleteItemById(eHit.id, !!eHit.isPlacedLight);
          if (typeof root.toast === 'function') root.toast('🧹 Deleted object');
          e.stopImmediatePropagation();
          e.preventDefault();
          return true;
        }
        if (this.tapeLineObj) {
          this._clearTapeGuide();
          if (typeof root.toast === 'function') root.toast('🧹 Cleared tape guideline');
          e.stopImmediatePropagation();
          e.preventDefault();
          return true;
        }
      }

      if (this.activeTool === 'move' && (e.ctrlKey || e.metaKey)) {
        var mHit = gl.pickFurniture ? gl.pickFurniture(e.clientX, e.clientY) : null;
        if (mHit && mHit.id && root.OrbixUI && root.OrbixUI.editor) {
          root.OrbixUI.editor.selected = [{ type: mHit.isPlacedLight ? 'light' : 'furniture', id: mHit.id }];
          var copyItem = this.duplicateSelected();
          if (copyItem && typeof root.toast === 'function') {
            root.toast('📋 Copy-Stamped next to original (Ctrl+Move)');
          }
          e.stopImmediatePropagation();
          e.preventDefault();
          return true;
        }
      }

      if (this.activeTool === 'paint') {
        var pHit = gl.pickSurface ? gl.pickSurface(e.clientX, e.clientY) : null;
        if (pHit && e.altKey && pHit.furnId) {
          var planAlt = this._getPlan();
          var fnAlt = planAlt && planAlt.furniture && planAlt.furniture.find(function (f) { return f && f.id === pHit.furnId; });
          var lamName = fnAlt && ((fnAlt.unitConfig && fnAlt.unitConfig.shutterCol) || (fnAlt.materials && fnAlt.materials.shutter && fnAlt.materials.shutter.finish));
          if (lamName) {
            var matchLam = this.getLaminates().find(function (l) { return l.name === lamName || l.code === lamName; });
            if (matchLam) {
              this.selectedLaminate = matchLam;
              this.syncSwatchBadge();
              this.renderLeftDock();
              if (typeof root.toast === 'function') root.toast('💉 Sampled Finish: ' + matchLam.name);
            }
          }
          e.stopImmediatePropagation();
          e.preventDefault();
          return true;
        }
        var lamObj = this.selectedLaminate || this.getLaminates()[0];
        if (pHit && this.applyLaminateToSurface(pHit, lamObj)) {
          e.stopImmediatePropagation();
          e.preventDefault();
          return true;
        }
      }

      if (this.activeTool === 'tape') {
        var tHit = gl.pickSurface ? gl.pickSurface(e.clientX, e.clientY) : null;
        if (tHit && tHit.point) {
          this.handleTapeClick(tHit.point);
          e.stopImmediatePropagation();
          e.preventDefault();
          return true;
        }
      }

      if (this.activeTool === 'rotate') {
        var rHit = gl.pickFurniture ? gl.pickFurniture(e.clientX, e.clientY) : null;
        if (rHit && rHit.id) {
          var planR = this._getPlan();
          var targetR = rHit.isPlacedLight
            ? (planR && planR.lights && planR.lights.find(function (l) { return l.id === rHit.id; }))
            : (planR && planR.furniture && planR.furniture.find(function (f) { return f.id === rHit.id; }));
          if (targetR) {
            if (root.OrbixUI && root.OrbixUI.editor) {
              root.OrbixUI.editor.selected = [{ type: rHit.isPlacedLight ? 'light' : 'furniture', id: rHit.id }];
            }
            var flR = (gl.floorPoint && gl.floorPoint(e.clientX, e.clientY, 0)) || { x: (targetR.pos ? targetR.pos.x : 0) + 100, z: (targetR.pos ? targetR.pos.y : 0) };
            var cxR = targetR.pos ? targetR.pos.x : 0;
            var czR = targetR.pos ? targetR.pos.y : 0;
            this._dragOp = {
              tool: 'rotate',
              item: targetR,
              isLight: !!rHit.isPlacedLight,
              startX: e.clientX,
              startY: e.clientY,
              startRotY: targetR.rotY || 0,
              startAngle: Math.atan2(flR.x - cxR, flR.z - czR),
              moved: false
            };
            this._setVcb('Angle', Math.round(((targetR.rotY || 0) * 180) / Math.PI) + '°', { type: 'rotate', itemId: targetR.id });
            e.stopImmediatePropagation();
            e.preventDefault();
            return true;
          }
        }
      }

      if (this.activeTool === 'pushpull') {
        var ppHit = gl.pickFurniture ? gl.pickFurniture(e.clientX, e.clientY) : null;
        if (ppHit && ppHit.id && !ppHit.isPlacedLight) {
          var planP = this._getPlan();
          var fnP = planP && planP.furniture && planP.furniture.find(function (f) { return f && f.id === ppHit.id; });
          if (fnP) {
            fnP.dimensions = fnP.dimensions || { W: 600, H: 700, D: 600 };
            if (root.OrbixUI && root.OrbixUI.editor) {
              root.OrbixUI.editor.selected = [{ type: 'furniture', id: fnP.id }];
            }
            this._dragOp = {
              tool: 'pushpull',
              item: fnP,
              startX: e.clientX,
              startY: e.clientY,
              startW: parseFloat(fnP.dimensions.W) || 600,
              startH: parseFloat(fnP.dimensions.H) || 700,
              field: (this.axisLock === 'y' || e.altKey) ? 'H' : 'W',
              moved: false
            };
            this._setVcb(this._dragOp.field === 'H' ? 'Height' : 'Width', Math.round(fnP.dimensions[this._dragOp.field]) + ' mm', { type: 'pushpull', itemId: fnP.id, field: this._dragOp.field });
            e.stopImmediatePropagation();
            e.preventDefault();
            return true;
          }
        }
      }

      if (this.activeTool === 'scale') {
        var sHit = gl.pickFurniture ? gl.pickFurniture(e.clientX, e.clientY) : null;
        if (sHit && sHit.id && !sHit.isPlacedLight) {
          var planS = this._getPlan();
          var fnS = planS && planS.furniture && planS.furniture.find(function (f) { return f && f.id === sHit.id; });
          if (fnS) {
            if (root.OrbixUI && root.OrbixUI.editor) {
              root.OrbixUI.editor.selected = [{ type: 'furniture', id: fnS.id }];
            }
            this._dragOp = {
              tool: 'scale',
              item: fnS,
              startX: e.clientX,
              startY: e.clientY,
              startScale: parseFloat(fnS.modelScale) || 1,
              moved: false
            };
            this._setVcb('Scale', Number(this._dragOp.startScale).toFixed(2) + 'x', { type: 'scale', itemId: fnS.id });
            e.stopImmediatePropagation();
            e.preventDefault();
            return true;
          }
        }
      }

      return false;
    },

    handleStagePointerMove: function (e) {
      if (typeof document === 'undefined') return false;
      var viewP3 = document.getElementById('view-prod3d');
      if (!viewP3 || !viewP3.classList.contains('is-on')) return false;
      var gl = this._getGL();
      if (!gl || !gl.ok) return false;

      if (this._dragOp) {
        var op = this._dragOp;
        var dx = e.clientX - op.startX;
        var dy = op.startY - e.clientY;
        if (!op.moved && Math.hypot(dx, dy) > 4) op.moved = true;

        if (op.moved) {
          if (op.tool === 'pushpull') {
            var useVert = (this.axisLock === 'y' || e.altKey || (Math.abs(dy) > Math.abs(dx) * 1.45 && Math.abs(dy) > 12));
            op.field = useVert ? 'H' : 'W';
            var baseVal = useVert ? op.startH : op.startW;
            var deltaMm = this._snapVal((useVert ? dy : dx) * 4, 25);
            op.item.dimensions[op.field] = Math.max(100, Math.min(3600, Math.round(baseVal + deltaMm)));
            if (root.OrbixUI && root.OrbixUI.archRenderer && typeof root.OrbixUI.archRenderer.addOrUpdateFurnitureMesh === 'function') {
              root.OrbixUI.archRenderer.addOrUpdateFurnitureMesh(op.item);
              if (gl.apply) gl.apply(true);
            }
            this._setVcb(useVert ? 'Height' : 'Width', op.item.dimensions[op.field] + ' mm', { type: 'pushpull', itemId: op.item.id, field: op.field });
          } else if (op.tool === 'rotate') {
            var flM = (gl.floorPoint && gl.floorPoint(e.clientX, e.clientY, 0));
            var cx = op.item.pos ? op.item.pos.x : 0;
            var cz = op.item.pos ? op.item.pos.y : 0;
            if (flM) {
              var curAng = Math.atan2(flM.x - cx, flM.z - cz);
              var rawDeg = ((op.startRotY + (curAng - op.startAngle)) * 180) / Math.PI;
              var snapDeg = e.shiftKey ? 90 : (e.altKey ? 1 : 15);
              var snappedDeg = Math.round(rawDeg / snapDeg) * snapDeg;
              op.item.rotY = (snappedDeg * Math.PI) / 180;
              if (op.isLight && root.OrbixUI && root.OrbixUI.archRenderer && root.OrbixUI.archRenderer.addOrUpdateLightMesh) {
                root.OrbixUI.archRenderer.addOrUpdateLightMesh(op.item);
              } else if (!op.isLight && root.OrbixUI && root.OrbixUI.archRenderer && root.OrbixUI.archRenderer.addOrUpdateFurnitureMesh) {
                root.OrbixUI.archRenderer.addOrUpdateFurnitureMesh(op.item);
              }
              if (gl.apply) gl.apply(true);
              this._setVcb('Angle', Math.round(snappedDeg) + '°', { type: 'rotate', itemId: op.item.id });
            }
          } else if (op.tool === 'scale') {
            var scaleDelta = (dx + dy) * 0.004;
            var nextSc = Math.max(0.25, Math.min(3.5, Math.round((op.startScale + scaleDelta) * 20) / 20));
            this.applyScaleToDecor(op.item, nextSc);
            this._setVcb('Scale', Number(nextSc).toFixed(2) + 'x', { type: 'scale', itemId: op.item.id });
          }
        }
        e.stopImmediatePropagation();
        e.preventDefault();
        return true;
      }

      if (this.activeTool === 'tape' && this.tapePointA && !e.buttons) {
        var tSurf = gl.pickSurface ? gl.pickSurface(e.clientX, e.clientY) : null;
        if (tSurf && tSurf.point) this._updateTapePreview(this.tapePointA, tSurf.point);
      } else if (this.activeTool === 'box' && this.boxPointA && !e.buttons) {
        var bSurfM = gl.pickSurface ? gl.pickSurface(e.clientX, e.clientY) : null;
        var bPtM = bSurfM ? bSurfM.point : (gl.floorPoint ? gl.floorPoint(e.clientX, e.clientY, this.boxPointA.y || 0) : null);
        if (bPtM) this._updateBoxPreview(this.boxPointA, bPtM);
      }
      return false;
    },

    handleStagePointerUp: function (e) {
      if (!this._dragOp) return false;
      var op = this._dragOp;
      this._dragOp = null;

      if (!op.moved) {
        // Click without drag performs classic quick SketchUp increment
        if (op.tool === 'rotate') {
          var step = e.shiftKey ? (Math.PI / 2) : (Math.PI / 12);
          op.item.rotY = ((op.item.rotY || 0) + step) % (Math.PI * 2);
          this._setVcb('Angle', Math.round((op.item.rotY * 180) / Math.PI) + '°', { type: 'rotate', itemId: op.item.id });
        } else if (op.tool === 'pushpull') {
          var stepMm = e.shiftKey ? -100 : 100;
          var fld = op.field || 'W';
          op.item.dimensions[fld] = Math.max(100, Math.min(3600, (parseFloat(op.item.dimensions[fld]) || 600) + stepMm));
          this._setVcb(fld === 'H' ? 'Height' : 'Width', op.item.dimensions[fld] + ' mm', { type: 'pushpull', itemId: op.item.id, field: fld });
        } else if (op.tool === 'scale') {
          var nextSc = (op.item.modelScale || 1) + (e.shiftKey ? -0.1 : 0.1);
          this.applyScaleToDecor(op.item, nextSc);
          this._setVcb('Scale', Number(op.item.modelScale || 1).toFixed(2) + 'x', { type: 'scale', itemId: op.item.id });
        }
      }

      if (root.OrbixUI && root.OrbixUI.editor && typeof root.OrbixUI.editor.pushHistory === 'function') {
        root.OrbixUI.editor.pushHistory('SketchUp ' + op.tool, op.isLight ? null : op.item);
      }
      this._commitPlanChange(op.item, op.tool + '_prod3d', { isLight: !!op.isLight });
      this.syncInspector();
      e.stopImmediatePropagation();
      e.preventDefault();
      return true;
    },

    applyAtmosphereLook: function (lookName) {
      var gl = this._getGL();
      if (!gl) return;
      if (lookName === 'golden') {
        if (gl.setTimeOfDay) gl.setTimeOfDay('evening');
        if (gl.setSunlightIntensity) gl.setSunlightIntensity(1.1);
        if (gl.setSpotlightIntensity) gl.setSpotlightIntensity(1.4);
        if (gl.setSunAngle) gl.setSunAngle(28, 22);
      } else if (lookName === 'night') {
        if (gl.setTimeOfDay) gl.setTimeOfDay('night');
        if (gl.setSunlightIntensity) gl.setSunlightIntensity(-1.6);
        if (gl.setSpotlightIntensity) gl.setSpotlightIntensity(1.8);
      } else {
        if (gl.setTimeOfDay) gl.setTimeOfDay('day');
        if (gl.setSunlightIntensity) gl.setSunlightIntensity(1.3);
        if (gl.setSpotlightIntensity) gl.setSpotlightIntensity(0.4);
        if (gl.setSunAngle) gl.setSunAngle(42, 54);
      }
      if (typeof document !== 'undefined') {
        document.querySelectorAll('#view-prod3d .prod3d-pill-btn[data-p3look]').forEach(function (b) {
          b.classList.toggle('is-on', b.getAttribute('data-p3look') === lookName);
        });
      }
    },

    saveCurrentScene: function () {
      var plan = this._getPlan();
      var gl = this._getGL();
      if (!plan || !gl || !gl.getCam) return null;
      plan.cameraScenes = plan.cameraScenes || [];
      var cam = gl.getCam();
      var tgt = gl.getTarget ? gl.getTarget() : { x: 0, y: 0, z: 0 };
      var sceneNum = plan.cameraScenes.length + 1;
      var entry = {
        id: 'scene_' + Date.now().toString(36),
        name: 'View ' + sceneNum,
        cam: { yaw: cam.yaw, pitch: cam.pitch, zoom: cam.zoom },
        target: { x: tgt.x, y: tgt.y, z: tgt.z },
        look: (typeof root.current3DTimeOfDay === 'string') ? root.current3DTimeOfDay : 'day'
      };
      plan.cameraScenes.push(entry);
      this.renderSavedScenes();
      this._commitPlanChange(null, 'save_camera_scene', { forceStructure: false });
      return entry;
    },

    applySavedScene: function (sceneId) {
      var plan = this._getPlan();
      var gl = this._getGL();
      if (!plan || !gl || !Array.isArray(plan.cameraScenes)) return false;
      var sc = plan.cameraScenes.find(function (s) { return s && s.id === sceneId; });
      if (!sc) return false;
      if (sc.target && gl.setTarget) gl.setTarget(sc.target.x, sc.target.y, sc.target.z);
      if (sc.cam && gl.setCam) gl.setCam(sc.cam);
      return true;
    },

    renderSavedScenes: function () {
      if (typeof document === 'undefined') return;
      var self = this;
      var wrap = document.getElementById('prod3dSavedScenes');
      if (!wrap) return;
      var plan = this._getPlan();
      var scenes = (plan && Array.isArray(plan.cameraScenes)) ? plan.cameraScenes : [];
      wrap.innerHTML = scenes.map(function (sc) {
        return '<span class="prod3d-scene-chip">' +
          '<button type="button" class="prod3d-scene-btn" data-scene-id="' + sc.id + '">🎬 ' + sc.name + '</button>' +
          '<button type="button" class="prod3d-scene-del" data-del-scene-id="' + sc.id + '" title="Remove View">×</button>' +
        '</span>';
      }).join('');
      wrap.querySelectorAll('[data-scene-id]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          self.applySavedScene(btn.getAttribute('data-scene-id'));
        });
      });
      wrap.querySelectorAll('[data-del-scene-id]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var sid = btn.getAttribute('data-del-scene-id');
          if (plan && Array.isArray(plan.cameraScenes)) {
            plan.cameraScenes = plan.cameraScenes.filter(function (s) { return s && s.id !== sid; });
            self.renderSavedScenes();
            self._commitPlanChange(null, 'delete_camera_scene', { forceStructure: false });
          }
        });
      });
    },

    syncInspector: function () {
      if (typeof document === 'undefined') return;
      var body = document.getElementById('prod3dInspectorBody');
      if (!body) return;
      var sel = this._getSelectedItem();
      if (!sel || !sel.item) {
        body.innerHTML = '<div class="prod3d-empty-insp">Select any cabinet, GLB decor, or light in the 3D scene to customize laminates, PBR gloss/matte finish, scale, elevation &amp; dimensions.</div>';
        return;
      }

      var item = sel.item;
      var self = this;
      if (sel.selType === 'light') {
        var curYawDeg = Math.round(((item.rotY || 0) * 180) / Math.PI);
        var curTiltDeg = Math.round(item.tiltDeg !== undefined ? item.tiltDeg : (item.type === 'wall_sconce' ? 15 : 0));
        var curAngleDeg = Math.round(item.angleDeg !== undefined ? item.angleDeg : 60);
        var curDist = Math.round(item.distance !== undefined ? item.distance : 6500);
        var curKelvin = Math.round(item.kelvin || 2700);
        var curInten = Number(item.intensity !== undefined ? item.intensity : 1.6);
        var curPosX = Math.round((item.pos && item.pos.x) || 0);
        var curPosZ = Math.round((item.pos && item.pos.y) || 0);
        var curElev = Math.round(item.elevation !== undefined ? item.elevation : 2760);
        var curColor = item.color || (root.OrbixCore && root.OrbixCore.kelvinToHex ? root.OrbixCore.kelvinToHex(curKelvin) : '#FFBA63');
        body.innerHTML =
          '<div class="prod3d-insp-sec">' +
            '<h4 style="display:flex;align-items:center;justify-content:space-between;">' +
              '<span>💡 ' + (item.name || 'Light Fixture') + '</span>' +
              '<label style="font-size:11px;font-weight:600;display:inline-flex;align-items:center;gap:4px;cursor:pointer;">' +
                '<input type="checkbox" id="p3InspLtEnabled"' + (item.enabled !== false ? ' checked' : '') + '> On' +
              '</label>' +
            '</h4>' +
            '<div class="prod3d-field-grid">' +
              '<label>Pos X (mm)<input type="number" id="p3InspLtPosX" step="50" value="' + curPosX + '"></label>' +
              '<label>Pos Z (mm)<input type="number" id="p3InspLtPosZ" step="50" value="' + curPosZ + '"></label>' +
              '<label>Elev Y (mm)<input type="number" id="p3InspLtElev" min="0" max="3500" step="50" value="' + curElev + '"></label>' +
              '<label>Dir Yaw (°)<input type="number" id="p3InspLtYaw" min="-180" max="180" step="5" value="' + curYawDeg + '"></label>' +
              '<label>Aim Tilt (°)<input type="number" id="p3InspLtTilt" min="-85" max="85" step="5" value="' + curTiltDeg + '"></label>' +
              '<label>Beam Angle (°)<input type="number" id="p3InspLtAngle" min="10" max="120" step="5" value="' + curAngleDeg + '"></label>' +
              '<label>Brightness<input type="number" id="p3InspLtInten" min="0" max="10" step="0.1" value="' + curInten.toFixed(1) + '"></label>' +
              '<label>Range (mm)<input type="number" id="p3InspLtDist" min="500" max="15000" step="250" value="' + curDist + '"></label>' +
              '<label>Temp (K) <span id="p3InspLtSwatch" style="display:inline-block;width:10px;height:10px;border-radius:50%;background:' + curColor + ';border:1px solid #64748b;vertical-align:middle;"></span><input type="number" id="p3InspLtKelvin" min="2200" max="6500" step="100" value="' + curKelvin + '"></label>' +
            '</div>' +
            '<div style="margin-top:8px;">' +
              '<label style="font-size:10.5px;color:#94a3b8;display:flex;justify-content:space-between;"><span>Temperature Slider</span><b id="p3InspLtKelvinLbl">' + curKelvin + ' K</b></label>' +
              '<input type="range" id="p3InspLtKelvinRange" min="2200" max="6500" step="100" value="' + curKelvin + '" style="width:100%;">' +
            '</div>' +
          '</div>' +
          '<button type="button" class="btn small danger full" id="p3InspDeleteBtn">🗑 Delete Light</button>';
        var onLtChange = function (srcId) {
          var kNum = document.getElementById('p3InspLtKelvin');
          var kRng = document.getElementById('p3InspLtKelvinRange');
          var kVal = srcId === 'p3InspLtKelvinRange' ? parseInt(kRng.value, 10) : parseInt(kNum.value, 10);
          item.kelvin = Math.max(2200, Math.min(6500, isFinite(kVal) ? kVal : 2700));
          if (kNum && srcId !== 'p3InspLtKelvin') kNum.value = item.kelvin;
          if (kRng && srcId !== 'p3InspLtKelvinRange') kRng.value = item.kelvin;
          var kLbl = document.getElementById('p3InspLtKelvinLbl');
          if (kLbl) kLbl.textContent = item.kelvin + ' K';
          if (root.OrbixCore && root.OrbixCore.kelvinToHex) item.color = root.OrbixCore.kelvinToHex(item.kelvin);
          var sw = document.getElementById('p3InspLtSwatch');
          if (sw && item.color) sw.style.background = item.color;

          var enEl = document.getElementById('p3InspLtEnabled');
          item.enabled = enEl ? !!enEl.checked : true;
          var pxV = parseFloat(document.getElementById('p3InspLtPosX').value);
          var pzV = parseFloat(document.getElementById('p3InspLtPosZ').value);
          item.pos = item.pos || { x: 0, y: 0 };
          if (isFinite(pxV)) item.pos.x = pxV;
          if (isFinite(pzV)) item.pos.y = pzV;
          var elV = parseFloat(document.getElementById('p3InspLtElev').value);
          if (isFinite(elV)) item.elevation = Math.max(0, Math.min(3500, elV));
          var yawV = parseFloat(document.getElementById('p3InspLtYaw').value);
          if (isFinite(yawV)) item.rotY = (yawV * Math.PI) / 180;
          var tiltV = parseFloat(document.getElementById('p3InspLtTilt').value);
          if (isFinite(tiltV)) item.tiltDeg = Math.max(-85, Math.min(85, tiltV));
          var angV = parseFloat(document.getElementById('p3InspLtAngle').value);
          if (isFinite(angV)) item.angleDeg = Math.max(10, Math.min(120, angV));
          var intV = parseFloat(document.getElementById('p3InspLtInten').value);
          if (isFinite(intV)) item.intensity = Math.max(0, Math.min(10, intV));
          var dstV = parseFloat(document.getElementById('p3InspLtDist').value);
          if (isFinite(dstV)) item.distance = Math.max(500, Math.min(15000, dstV));

          self._commitPlanChange(item, 'edit_light_prod3d', { isLight: true });
        };
        ['p3InspLtEnabled', 'p3InspLtPosX', 'p3InspLtPosZ', 'p3InspLtElev', 'p3InspLtYaw', 'p3InspLtTilt', 'p3InspLtAngle', 'p3InspLtInten', 'p3InspLtDist', 'p3InspLtKelvin', 'p3InspLtKelvinRange'].forEach(function (id) {
          var el = document.getElementById(id);
          if (!el) return;
          el.addEventListener('change', function () { onLtChange(id); });
          if (id === 'p3InspLtKelvinRange') {
            el.addEventListener('input', function () { onLtChange(id); });
          }
        });
        var delLt = document.getElementById('p3InspDeleteBtn');
        if (delLt) {
          delLt.addEventListener('click', function () {
            var p = self._getPlan();
            if (p && Array.isArray(p.lights)) p.lights = p.lights.filter(function (l) { return l && l.id !== item.id; });
            if (root.OrbixUI && root.OrbixUI.editor) root.OrbixUI.editor.selected = [];
            if (root.OrbixUI && root.OrbixUI.archRenderer && root.OrbixUI.archRenderer.removeLightMesh) {
              root.OrbixUI.archRenderer.removeLightMesh(item.id);
            }
            self._commitPlanChange(null, 'delete_light_prod3d', { forceStructure: true });
            self.syncInspector();
          });
        }
        return;
      }

      var dims = item.dimensions || { W: 600, H: 700, D: 600 };
      var lams = this.getLaminates();
      var curShut = (item.unitConfig && item.unitConfig.shutterCol) || (item.materials && item.materials.shutter && item.materials.shutter.finish) || '';
      var curCarc = (item.unitConfig && item.unitConfig.carcass) || (item.materials && item.materials.carcass && item.materials.carcass.finish) || '';
      var shPbr = (item.unitConfig && item.unitConfig.shutterPbr) || {};
      var rotDeg = Math.round(((item.rotY || 0) * 180) / Math.PI);
      var isDecor = !!(item.isDecor || item.category === 'decor' || item.modelUrl);

      var makeLamOpts = function (cur) {
        return '<option value="">— Default —</option>' + lams.map(function (l) {
          var v = l.name || l.code;
          return '<option value="' + v.replace(/"/g, '&quot;') + '"' + (v === cur ? ' selected' : '') + '>' + (l.code ? l.code + ' · ' : '') + v + '</option>';
        }).join('');
      };

      body.innerHTML =
        '<div class="prod3d-insp-sec"><h4>📦 ' + (item.name || 'Unit') + '</h4>' +
          '<div class="prod3d-field-grid">' +
            '<label>Width<input type="number" id="p3InspW" min="100" max="4000" step="25" value="' + Math.round(dims.W || 600) + '"></label>' +
            '<label>Height<input type="number" id="p3InspH" min="50" max="3200" step="25" value="' + Math.round(dims.H || 700) + '"></label>' +
            '<label>Depth<input type="number" id="p3InspD" min="50" max="2400" step="25" value="' + Math.round(dims.D || 600) + '"></label>' +
          '</div>' +
          '<div class="prod3d-field-grid" style="margin-top:6px;">' +
            '<label>Elev (mm)<input type="number" id="p3InspElev" min="0" max="3200" step="25" value="' + Math.round(item.elevation || 0) + '"></label>' +
            '<label>Rot (°)<input type="number" id="p3InspRot" min="-360" max="360" step="15" value="' + rotDeg + '"></label>' +
            (isDecor ? '<label>Scale<input type="number" id="p3InspScale" min="0.25" max="3.5" step="0.05" value="' + Number(item.modelScale || 1).toFixed(2) + '"></label>' : '<span></span>') +
          '</div>' +
        '</div>' +
        (!isDecor
          ? '<div class="prod3d-insp-sec"><h4>🎨 Customer Laminate &amp; PBR</h4>' +
              '<div class="prod3d-insp-row" style="margin-bottom:6px;"><label>Shutter Laminate<select id="p3InspShut">' + makeLamOpts(curShut) + '</select></label></div>' +
              '<div class="prod3d-insp-row" style="margin-bottom:6px;"><label>Carcass Laminate<select id="p3InspCarc">' + makeLamOpts(curCarc) + '</select></label></div>' +
              '<div class="prod3d-insp-row" style="margin-bottom:6px;"><label>Shutter Finish<select id="p3InspPbr">' +
                ['auto', 'matte', 'satin', 'gloss', 'wood', 'metallic'].map(function (pf) {
                  return '<option value="' + pf + '"' + ((shPbr.pbrFinish || 'auto') === pf ? ' selected' : '') + '>' + pf.toUpperCase() + '</option>';
                }).join('') +
              '</select></label></div>' +
              '<div class="prod3d-insp-row" style="margin-bottom:6px;"><label>Custom Color &amp; Finish' +
                '<div style="display:flex;gap:5px;align-items:center;">' +
                  '<input type="color" id="p3InspCustomCol" value="' + ((shPbr.color && /^#/.test(shPbr.color)) ? shPbr.color : '#8A6A46') + '" style="width:32px;height:26px;padding:1px;border:1px solid #cbd5e1;border-radius:5px;">' +
                  '<select id="p3InspCustomFinish" style="flex:1;">' +
                    [['matte', 'Matte'], ['satin', 'Satin'], ['gloss', 'High Gloss'], ['wood', 'Woodgrain'], ['metallic', 'Metallic']].map(function (fp) {
                      return '<option value="' + fp[0] + '"' + ((shPbr.pbrFinish || 'matte') === fp[0] ? ' selected' : '') + '>' + fp[1] + '</option>';
                    }).join('') +
                  '</select>' +
                  '<button type="button" class="prod3d-mini-act primary" id="p3InspCustomApplyBtn" style="flex:0 0 auto;padding:5px 8px;">Apply</button>' +
                '</div>' +
              '</label></div>' +
              '<div class="prod3d-field-grid">' +
                '<label>Rough<input type="number" id="p3InspRough" min="0.02" max="1" step="0.05" value="' + Number(shPbr.roughness !== undefined ? shPbr.roughness : 0.45).toFixed(2) + '"></label>' +
                '<label>Metal<input type="number" id="p3InspMetal" min="0" max="1" step="0.05" value="' + Number(shPbr.metalness !== undefined ? shPbr.metalness : 0).toFixed(2) + '"></label>' +
                '<label>Clear<input type="number" id="p3InspClear" min="0" max="1" step="0.05" value="' + Number(shPbr.clearcoat !== undefined ? shPbr.clearcoat : 0).toFixed(2) + '"></label>' +
              '</div>' +
            '</div>'
          : '') +
        '<div style="display:flex;gap:6px;">' +
          '<button type="button" class="btn small" style="flex:1;" id="p3InspRotBtn">↻ +90°</button>' +
          '<button type="button" class="btn small" style="flex:1;" id="p3InspDupBtn">⧉ Copy</button>' +
          '<button type="button" class="btn small danger" style="flex:1;" id="p3InspDeleteBtn">🗑 Delete</button>' +
        '</div>';

      var applyTransform = function () {
        item.dimensions = item.dimensions || {};
        item.dimensions.W = Math.max(100, parseFloat(document.getElementById('p3InspW').value) || 600);
        item.dimensions.H = Math.max(50, parseFloat(document.getElementById('p3InspH').value) || 700);
        item.dimensions.D = Math.max(50, parseFloat(document.getElementById('p3InspD').value) || 600);
        item.elevation = Math.max(0, parseFloat(document.getElementById('p3InspElev').value) || 0);
        var dg = parseFloat(document.getElementById('p3InspRot').value);
        if (isFinite(dg)) item.rotY = (dg * Math.PI) / 180;
        self._commitPlanChange(item, 'edit_transform_prod3d');
      };
      ['p3InspW', 'p3InspH', 'p3InspD', 'p3InspElev', 'p3InspRot'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.addEventListener('change', applyTransform);
      });

      var scEl = document.getElementById('p3InspScale');
      if (scEl) {
        scEl.addEventListener('change', function () {
          self.applyScaleToDecor(item, parseFloat(this.value));
        });
      }

      var shEl = document.getElementById('p3InspShut');
      if (shEl) {
        shEl.addEventListener('change', function () {
          var lMatch = lams.find(function (l) { return (l.name || l.code) === shEl.value; }) || { name: shEl.value };
          self.applyLaminateToUnit(item, 'shutter', lMatch);
        });
      }
      var caEl = document.getElementById('p3InspCarc');
      if (caEl) {
        caEl.addEventListener('change', function () {
          var lMatch = lams.find(function (l) { return (l.name || l.code) === caEl.value; }) || { name: caEl.value };
          self.applyLaminateToUnit(item, 'carcass', lMatch);
        });
      }

      var applyPbr = function () {
        item.unitConfig = item.unitConfig || {};
        item.unitConfig.shutterPbr = Object.assign({}, item.unitConfig.shutterPbr || {}, {
          pbrFinish: document.getElementById('p3InspPbr').value || 'auto',
          roughness: parseFloat(document.getElementById('p3InspRough').value),
          metalness: parseFloat(document.getElementById('p3InspMetal').value),
          clearcoat: parseFloat(document.getElementById('p3InspClear').value)
        });
        self._commitPlanChange(item, 'edit_pbr_prod3d');
      };
      ['p3InspPbr', 'p3InspRough', 'p3InspMetal', 'p3InspClear'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.addEventListener('change', applyPbr);
      });

      var inspCustBtn = document.getElementById('p3InspCustomApplyBtn');
      if (inspCustBtn) {
        inspCustBtn.addEventListener('click', function () {
          var colInp = document.getElementById('p3InspCustomCol');
          var finSel = document.getElementById('p3InspCustomFinish');
          var hx = (colInp && colInp.value ? colInp.value : '#8A6A46').toUpperCase();
          var kind = (finSel && finSel.value) || 'matte';
          var custObj = self.saveCustomLaminate({
            code: 'CUST-' + hx.slice(1) + '-' + kind.toUpperCase().slice(0, 3),
            name: 'Custom ' + kind.charAt(0).toUpperCase() + kind.slice(1) + ' ' + hx,
            hex: hx,
            kind: kind
          }, false);
          self.applyLaminateToUnit(item, self.paintTarget === 'carcass' ? 'carcass' : 'shutter', custObj);
        });
      }

      var rotBtn = document.getElementById('p3InspRotBtn');
      if (rotBtn) {
        rotBtn.addEventListener('click', function () {
          item.rotY = ((item.rotY || 0) + Math.PI / 2) % (Math.PI * 2);
          self._commitPlanChange(item, 'rotate_prod3d');
          self.syncInspector();
        });
      }
      var dupBtn = document.getElementById('p3InspDupBtn');
      if (dupBtn) {
        dupBtn.addEventListener('click', function () {
          self.duplicateSelected();
        });
      }
      var delBtn = document.getElementById('p3InspDeleteBtn');
      if (delBtn) {
        delBtn.addEventListener('click', function () {
          var p = self._getPlan();
          if (p && Array.isArray(p.furniture)) {
            p.furniture = p.furniture.filter(function (f) { return f && f.id !== item.id; });
          }
          if (root.OrbixUI && root.OrbixUI.editor) root.OrbixUI.editor.selected = [];
          if (root.OrbixUI && root.OrbixUI.archRenderer && root.OrbixUI.archRenderer.removeFurnitureMesh) {
            root.OrbixUI.archRenderer.removeFurnitureMesh(item.id);
          }
          var glDel = self._getGL();
          if (glDel && glDel.gizmoSet) glDel.gizmoSet(null);
          self._commitPlanChange(null, 'delete_unit_prod3d', { forceStructure: false });
          self.syncInspector();
        });
      }
    },

    onSelectionChange: function () {
      if (typeof document === 'undefined') return;
      var vp = document.getElementById('view-prod3d');
      if (vp && vp.classList.contains('is-on')) {
        this.syncInspector();
      }
    },

    _updateWalkLoop: function () {
      var self = this;
      if (this._walkRaf) {
        cancelAnimationFrame(this._walkRaf);
        this._walkRaf = null;
      }
      if (this.activeTool !== 'walk' || typeof requestAnimationFrame !== 'function') return;

      var stepWalk = function () {
        if (self.activeTool !== 'walk') return;
        var vp = document.getElementById('view-prod3d');
        if (!vp || !vp.classList.contains('is-on')) return;
        var gl = self._getGL();
        var keys = self._walkKeys;
        var fwd = (keys['w'] || keys['arrowup'] ? 1 : 0) - (keys['s'] || keys['arrowdown'] ? 1 : 0);
        var strafe = (keys['d'] || keys['arrowright'] ? 1 : 0) - (keys['a'] || keys['arrowleft'] ? 1 : 0);
        if ((fwd !== 0 || strafe !== 0) && gl && gl.getCam && gl.getTarget && gl.setTarget) {
          var cam = gl.getCam();
          var yawRad = (cam.yaw || 0) * Math.PI / 180;
          var speed = 75;
          var tgt = gl.getTarget();
          var dx = (-Math.sin(yawRad) * fwd + Math.cos(yawRad) * strafe) * speed;
          var dz = (-Math.cos(yawRad) * fwd - Math.sin(yawRad) * strafe) * speed;
          gl.setTarget(tgt.x + dx, 1650, tgt.z + dz);
          if (gl.apply) gl.apply(false, true);
        }
        self._walkRaf = requestAnimationFrame(stepWalk);
      };
      this._walkRaf = requestAnimationFrame(stepWalk);
    },

    _bindKeyboard: function () {
      if (typeof window === 'undefined' || this._keysBound) return;
      this._keysBound = true;
      var self = this;
      window.addEventListener('keydown', function (e) {
        var viewP3 = document.getElementById('view-prod3d');
        if (!viewP3 || !viewP3.classList.contains('is-on')) return;
        var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) return;

        var k = (e.key || '').toLowerCase();
        self._walkKeys[k] = true;
        if (self.activeTool === 'walk' && (k === 'w' || k === 'a' || k === 's' || k === 'd' || k.indexOf('arrow') === 0)) {
          e.preventDefault();
          return;
        }
        if (k === 'escape') {
          self._walkKeys = {};
          self._dragOp = null;
          self._clearBoxPreview();
          if (self.isFullView) self.toggleFullView(false);
          self.setAxisLock('auto');
          self.setTool('select');
          return;
        }
        if (k === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          self.toggleFullView();
          return;
        }
        if ((e.ctrlKey || e.metaKey) && k === 'z') {
          e.preventDefault();
          if (e.shiftKey) self.redo(); else self.undo();
          return;
        }
        if ((e.ctrlKey || e.metaKey) && k === 'y') {
          e.preventDefault();
          self.redo();
          return;
        }
        if ((e.ctrlKey || e.metaKey) && k === 'd') {
          e.preventDefault();
          self.duplicateSelected();
          return;
        }
        if (k === 'delete' || k === 'backspace') {
          e.preventDefault();
          self.deleteSelected();
          return;
        }
        if (/^[0-9+-]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
          var vcbInp = document.getElementById('prod3dVcbInput');
          if (vcbInp) {
            vcbInp.focus();
            vcbInp.value = e.key;
            e.preventDefault();
            return;
          }
        }
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (k === 'm') self.setTool('move');
        else if (k === 'h') self.setTool('pan');
        else if (k === 'q') self.setTool('rotate');
        else if (k === 's') self.setTool('scale');
        else if (k === 'b') self.setTool('paint');
        else if (k === 'p') self.setTool('pushpull');
        else if (k === 'r') self.setTool('box');
        else if (k === 'e') self.setTool('eraser');
        else if (k === 't') { e.preventDefault(); self.setTool('tape'); }
        else if (k === 'w') self.setTool('walk');
        else if (e.code === 'Space') { e.preventDefault(); self.setTool('select'); }
        else if (e.key === 'ArrowRight') self.setAxisLock('x');
        else if (e.key === 'ArrowLeft') self.setAxisLock('z');
        else if (e.key === 'ArrowUp') self.setAxisLock('y');
      });
      window.addEventListener('keyup', function (e) {
        delete self._walkKeys[(e.key || '').toLowerCase()];
      });
      window.addEventListener('blur', function () {
        self._walkKeys = {};
      });
    },

    _bindUIEvents: function () {
      if (typeof document === 'undefined') return;
      var self = this;

      document.querySelectorAll('#view-prod3d .prod3d-tool-btn[data-p3tool]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          self.setTool(btn.getAttribute('data-p3tool'));
        });
      });

      document.querySelectorAll('#view-prod3d .prod3d-axis-btn[data-axis]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          self.setAxisLock(btn.getAttribute('data-axis'));
        });
      });

      var twoPtBtn = document.getElementById('prod3dTwoPtBtn');
      if (twoPtBtn) {
        twoPtBtn.addEventListener('click', function () {
          self.twoPointEnabled = !self.twoPointEnabled;
          twoPtBtn.classList.toggle('is-active', self.twoPointEnabled);
          twoPtBtn.setAttribute('aria-pressed', String(self.twoPointEnabled));
          var gl = self._getGL();
          if (gl && gl.setTwoPointPerspective) gl.setTwoPointPerspective(self.twoPointEnabled);
        });
      }

      var undoBtn = document.getElementById('prod3dUndoBtn');
      if (undoBtn) undoBtn.addEventListener('click', function () { self.undo(); });
      var redoBtn = document.getElementById('prod3dRedoBtn');
      if (redoBtn) redoBtn.addEventListener('click', function () { self.redo(); });
      var dupRibBtn = document.getElementById('prod3dDupBtn');
      if (dupRibBtn) dupRibBtn.addEventListener('click', function () { self.duplicateSelected(); });

      var vcbInp = document.getElementById('prod3dVcbInput');
      if (vcbInp) {
        vcbInp.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') {
            e.preventDefault();
            self.applyVcbValue(vcbInp.value);
            vcbInp.blur();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            vcbInp.blur();
          }
        });
      }

      // Custom Color & Finish Chooser (Laminates Tab)
      var custCol = document.getElementById('prod3dCustomColor');
      var custHex = document.getElementById('prod3dCustomHex');
      var custFin = document.getElementById('prod3dCustomFinish');
      var custNm = document.getElementById('prod3dCustomName');
      var custApply = document.getElementById('prod3dCustomApplyBtn');
      var custBucket = document.getElementById('prod3dCustomBucketBtn');
      var custSave = document.getElementById('prod3dCustomSaveBtn');

      var readCustomObj = function () {
        var rawHx = ((custHex && custHex.value) || (custCol && custCol.value) || '#8A6A46').trim();
        if (!/^#[0-9a-fA-F]{6}$/.test(rawHx)) rawHx = (custCol && custCol.value) || '#8A6A46';
        rawHx = rawHx.toUpperCase();
        var kind = (custFin && custFin.value) || 'matte';
        var labelFin = (custFin && custFin.options && custFin.selectedIndex >= 0) ? custFin.options[custFin.selectedIndex].text : kind;
        var nm = (custNm && custNm.value.trim()) ? custNm.value.trim() : ('Custom ' + labelFin + ' ' + rawHx);
        return {
          code: 'CUST-' + rawHx.slice(1) + '-' + kind.toUpperCase().slice(0, 3),
          name: nm,
          hex: rawHx,
          kind: kind,
          rate: kind === 'gloss' ? 95 : (kind === 'metallic' ? 86 : 68)
        };
      };

      if (custCol) {
        custCol.addEventListener('input', function () {
          if (custHex) custHex.value = custCol.value.toUpperCase();
          self.selectedLaminate = readCustomObj();
          self.syncSwatchBadge();
        });
      }
      if (custHex) {
        custHex.addEventListener('input', function () {
          var v = custHex.value.trim();
          if (v && v.charAt(0) !== '#') v = '#' + v;
          if (/^#[0-9a-fA-F]{6}$/.test(v) && custCol) {
            custCol.value = v;
            self.selectedLaminate = readCustomObj();
            self.syncSwatchBadge();
          }
        });
      }
      if (custFin) {
        custFin.addEventListener('change', function () {
          self.selectedLaminate = readCustomObj();
          self.syncSwatchBadge();
        });
      }
      if (custApply) {
        custApply.addEventListener('click', function () {
          var obj = self.saveCustomLaminate(readCustomObj(), true);
          self.selectedLaminate = obj;
          self.syncSwatchBadge();
          var sel = self._getSelectedItem();
          if (self.paintTarget === 'floor') {
            self.applyLaminateToSurface({ isFloor: true }, obj);
          } else if (sel && sel.selType === 'furniture') {
            self.applyLaminateToUnit(sel.item, self.paintTarget, obj);
            if (typeof root.toast === 'function') root.toast('🎨 Applied ' + obj.name);
          } else {
            self.setTool('paint');
            if (typeof root.toast === 'function') root.toast('🪣 Click any unit or wall in 3D to paint ' + obj.name);
          }
        });
      }
      if (custBucket) {
        custBucket.addEventListener('click', function () {
          self.selectedLaminate = self.saveCustomLaminate(readCustomObj(), true);
          self.syncSwatchBadge();
          self.setTool('paint');
          if (typeof root.toast === 'function') root.toast('🪣 Paint Bucket armed: ' + self.selectedLaminate.name);
        });
      }
      if (custSave) {
        custSave.addEventListener('click', function () {
          var saved = self.saveCustomLaminate(readCustomObj(), true);
          self.selectedLaminate = saved;
          self.syncSwatchBadge();
          if (custNm) custNm.value = '';
          if (typeof root.toast === 'function') root.toast('✓ Saved custom laminate: ' + saved.name);
        });
      }

      document.querySelectorAll('#view-prod3d .prod3d-dock-tab[data-p3tab]').forEach(function (tab) {
        tab.addEventListener('click', function () {
          var prevTab = self.dockTab || 'units';
          if (self._tabSearch) self._tabSearch[prevTab] = self.searchQuery || '';
          if (self._tabCategory) self._tabCategory[prevTab] = self.activeCategory || 'all';
          document.querySelectorAll('#view-prod3d .prod3d-dock-tab').forEach(function (t) { t.classList.remove('is-on'); });
          tab.classList.add('is-on');
          var nextTab = tab.getAttribute('data-p3tab') || 'units';
          self.dockTab = nextTab;
          self.searchQuery = (self._tabSearch && self._tabSearch[nextTab]) || '';
          self.activeCategory = (self._tabCategory && self._tabCategory[nextTab]) || 'all';
          var sInp = document.getElementById('prod3dAssetSearch');
          if (sInp) sInp.value = self.searchQuery;
          self.renderLeftDock();
        });
      });

      var searchInp = document.getElementById('prod3dAssetSearch');
      if (searchInp) {
        searchInp.addEventListener('input', function () {
          self.searchQuery = this.value;
          if (self._tabSearch) self._tabSearch[self.dockTab || 'units'] = this.value;
          self.renderLeftDock();
        });
      }

      var catStrip = document.getElementById('prod3dCatStrip');
      if (catStrip) {
        catStrip.addEventListener('click', function (e) {
          var pill = e.target.closest('.prod3d-cat-pill');
          if (!pill) return;
          self.activeCategory = pill.getAttribute('data-p3cat') || 'all';
          if (self._tabCategory) self._tabCategory[self.dockTab || 'units'] = self.activeCategory;
          self.renderLeftDock();
        });
      }

      var shSel = document.getElementById('prod3dDefaultShutter');
      if (shSel) {
        shSel.addEventListener('change', function () {
          self.defaultShutter = this.value;
          var match = self.getLaminates().find(function (l) { return (l.name || l.code) === shSel.value; });
          if (match) { self.selectedLaminate = match; self.syncSwatchBadge(); }
        });
      }
      var caSel = document.getElementById('prod3dDefaultCarcass');
      if (caSel) {
        caSel.addEventListener('change', function () { self.defaultCarcass = this.value; });
      }
      var paintTgtSel = document.getElementById('prod3dPaintTarget');
      if (paintTgtSel) {
        paintTgtSel.addEventListener('change', function () { self.paintTarget = this.value || 'shutter'; });
      }

      var listEl = document.getElementById('prod3dAssetList');
      if (listEl) {
        listEl.addEventListener('click', function (e) {
          var card = e.target.closest('.prod3d-card');
          if (!card) return;
          var actBtn = e.target.closest('[data-act]');
          var act = actBtn ? actBtn.getAttribute('data-act') : 'place-now';
          var kind = card.getAttribute('data-kind');

          if (kind === 'unit') {
            var uid = card.getAttribute('data-id');
            var unit = ((root.OrbixCore && root.OrbixCore.FURNITURE_CATALOG) || []).find(function (u) { return u.id === uid; });
            if (!unit) return;
            if (act === 'arm-place') {
              self.armedPreset = { kind: 'unit', name: unit.name, data: unit };
              self.setTool('place');
              self.renderLeftDock();
            } else {
              self.placeUnitWithCustomerFinish(unit);
            }
          } else if (kind === 'laminate') {
            var code = card.getAttribute('data-code');
            var name = card.getAttribute('data-name');
            var lam = self.getLaminates().find(function (l) { return (code && l.code === code) || l.name === name; });
            if (!lam) return;
            self.selectedLaminate = lam;
            self.defaultShutter = lam.name || lam.code;
            self.syncSwatchBadge();
            self.populatePreplaceSelects();
            if (act === 'apply-sel') {
              var sel = self._getSelectedItem();
              if (self.paintTarget === 'floor') {
                self.applyLaminateToSurface({ isFloor: true }, lam);
              } else if (sel && sel.selType === 'furniture') {
                self.applyLaminateToUnit(sel.item, self.paintTarget, lam);
              } else {
                self.setTool('paint');
              }
            } else {
              self.setTool('paint');
            }
            self.renderLeftDock();
          } else if (kind === 'decor') {
            var slug = card.getAttribute('data-slug');
            var dec = (root.ORBIX_DECORS_CATALOG || []).find(function (d) { return d.slug === slug; });
            if (!dec) return;
            if (act === 'arm-place') {
              self.armedPreset = { kind: 'decor', name: dec.name, data: dec };
              self.setTool('place');
              self.renderLeftDock();
            } else {
              self.placeDecorIn3D(dec);
            }
          } else if (kind === 'light') {
            var lid = card.getAttribute('data-lid');
            var ltTpl = DEFAULT_LIGHTS.find(function (l) { return l.id === lid; });
            if (!ltTpl) return;
            if (act === 'arm-place') {
              self.armedPreset = { kind: 'light', name: ltTpl.name, data: ltTpl };
              self.setTool('place');
              self.renderLeftDock();
            } else {
              self.placeLightIn3D(ltTpl);
            }
          }
        });
      }

      // Custom GLB Upload
      var glbBtn = document.getElementById('prod3dGlbUploadBtn');
      var glbInp = document.getElementById('prod3dGlbFileInput');
      if (glbBtn && glbInp) {
        glbBtn.addEventListener('click', function () { glbInp.click(); });
        glbInp.addEventListener('change', function (e) {
          var file = e.target.files && e.target.files[0];
          if (!file) return;
          var ui = root.OrbixUI;
          var mId = 'glb_' + Date.now().toString(36);
          var cleanName = file.name.replace(/\.(glb|gltf)$/i, '');
          var reader = new FileReader();
          reader.onerror = function () {
            if (typeof root.toast === 'function') root.toast('⚠️ Could not read GLB file');
          };
          reader.onload = function (ev) {
            try {
              var buf = ev && ev.target ? ev.target.result : null;
              if (!buf || !buf.byteLength) {
                if (typeof root.toast === 'function') root.toast('⚠️ Empty GLB file');
                return;
              }
              if (root.OrbixModelDB && typeof root.OrbixModelDB.save === 'function') {
                root.OrbixModelDB.save(mId, buf);
              }
              if (ui && typeof ui.placeDecorItem === 'function') {
                var placedGlb = ui.placeDecorItem({
                  id: mId,
                  name: cleanName,
                  category: 'decor',
                  decorType: 'custom_glb',
                  modelId: mId,
                  dimensions: { W: 900, H: 900, D: 900 },
                  elevation: 0,
                  _glbArrayBuffer: buf
                });
                if (placedGlb && placedGlb.id && ui.editor) {
                  ui.editor.selected = [{ type: 'furniture', id: placedGlb.id }];
                }
                self.syncInspector();
                if (typeof root.toast === 'function') root.toast('📦 Imported custom GLB: ' + cleanName);
              }
            } catch (glbErr) {
              console.warn('[OrbixProd3D] GLB upload error:', glbErr);
              if (typeof root.toast === 'function') root.toast('⚠️ Failed to place GLB: ' + (glbErr.message || glbErr));
            }
          };
          reader.readAsArrayBuffer(file);
          glbInp.value = '';
        });
      }

      // Enscape Atmosphere & Render Actions
      document.querySelectorAll('#view-prod3d .prod3d-pill-btn[data-p3look]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          self.applyAtmosphereLook(btn.getAttribute('data-p3look'));
        });
      });
      var sunRange = document.getElementById('prod3dSunAzimuth');
      if (sunRange) {
        sunRange.addEventListener('input', function () {
          var gl = self._getGL();
          if (gl && gl.setSunAngle) gl.setSunAngle(parseFloat(this.value));
        });
      }
      var sunElev = document.getElementById('prod3dSunElev');
      if (sunElev) {
        sunElev.addEventListener('input', function () {
          var gl = self._getGL();
          if (gl && gl.setSunAngle) gl.setSunAngle(undefined, parseFloat(this.value));
        });
      }
      var sunBright = document.getElementById('prod3dSunBright');
      if (sunBright) {
        sunBright.addEventListener('input', function () {
          var val = parseFloat(this.value);
          var gl = self._getGL();
          if (gl && gl.setSunlightIntensity) gl.setSunlightIntensity(val);
          var stSun = document.getElementById('sunlightSlider');
          var stLbl = document.getElementById('sunlightValLabel');
          if (stSun) stSun.value = val;
          if (stLbl && isFinite(val)) stLbl.textContent = val.toFixed(1);
        });
      }
      var fxBtn = document.getElementById('prod3dEnscapeFxBtn');
      if (fxBtn) {
        fxBtn.addEventListener('click', function () {
          var gl = self._getGL();
          if (!gl || !gl.setEnscapeFX) return;
          var nextOn = !gl.enscapeFX;
          gl.setEnscapeFX(nextOn, function (isOn) {
            fxBtn.classList.toggle('is-on', !!isOn);
            fxBtn.setAttribute('aria-pressed', String(!!isOn));
          });
        });
      }
      var snapBtn = document.getElementById('prod3dSnapshotBtn');
      if (snapBtn) {
        snapBtn.addEventListener('click', function () {
          var gl = self._getGL();
          if (!gl) return;
          var captureNow = function () {
            if (typeof gl.snapshot === 'function') {
              gl.snapshot({ width: 3840, height: 2160, enscapeFX: true, download: true, filename: 'Orbix-Production-3D-4K.png' });
            }
          };
          if (!gl.enscapeFX && typeof gl.setEnscapeFX === 'function') {
            gl.setEnscapeFX(true, captureNow);
          } else {
            captureNow();
          }
        });
      }
      var cycBtn = document.getElementById('prod3dCyclesBtn');
      if (cycBtn) {
        cycBtn.addEventListener('click', function () {
          if (root.OrbixUI && typeof root.OrbixUI.exportCycles === 'function') {
            root.OrbixUI.exportCycles();
          }
        });
      }

      // Camera & Scenes Bar
      var roomSel = document.getElementById('prod3dRoomSelect');
      if (roomSel) {
        roomSel.addEventListener('change', function () {
          var roomId = roomSel.value || 'all';
          var ui = root.OrbixUI;
          if (ui && typeof ui.render3DHome === 'function') {
            ui.render3DHome(false, roomId);
          }
          var stSel = document.getElementById('studioRoomSelect');
          if (stSel) stSel.value = roomId;
          var opt = roomSel.options[roomSel.selectedIndex];
          var label = opt ? opt.textContent : roomId;
          self._setHud('Viewing ' + label);
          if (typeof root.toast === 'function') root.toast('Production 3D: ' + label);
        });
      }
      var saveSc = document.getElementById('prod3dSaveSceneBtn');
      if (saveSc) saveSc.addEventListener('click', function () { self.saveCurrentScene(); });
      var fitBtn = document.getElementById('prod3dFitBtn');
      if (fitBtn) fitBtn.addEventListener('click', function () { if (typeof root.fit === 'function') root.fit(); });
      var eyeBtn = document.getElementById('prod3dEyeBtn');
      if (eyeBtn) eyeBtn.addEventListener('click', function () {
        var gl = self._getGL();
        if (gl && gl.setCameraPreset) gl.setCameraPreset('eye_level');
      });
      var isoBtn = document.getElementById('prod3dIsoBtn');
      if (isoBtn) isoBtn.addEventListener('click', function () {
        var gl = self._getGL();
        if (gl && gl.setCameraPreset) gl.setCameraPreset('iso_45');
      });
      var rightCollapse = document.getElementById('prod3dCollapseRightBtn');
      if (rightCollapse) rightCollapse.addEventListener('click', function () { self.togglePanel('right'); });
      var leftCollapse = document.getElementById('prod3dCollapseLeftBtn');
      if (leftCollapse) leftCollapse.addEventListener('click', function () { self.togglePanel('left'); });
      var ribCollapse = document.getElementById('prod3dCollapseRibbonBtn');
      if (ribCollapse) ribCollapse.addEventListener('click', function () { self.togglePanel('ribbon'); });
      var botCollapse = document.getElementById('prod3dCollapseBottomBtn');
      if (botCollapse) botCollapse.addEventListener('click', function () { self.togglePanel('bottom'); });

      var restL = document.getElementById('prod3dRestoreLeftBtn');
      if (restL) restL.addEventListener('click', function () { self.togglePanel('left', false); });
      var restR = document.getElementById('prod3dRestoreRightBtn');
      if (restR) restR.addEventListener('click', function () { self.togglePanel('right', false); });
      var restRib = document.getElementById('prod3dRestoreRibbonBtn');
      if (restRib) restRib.addEventListener('click', function () { self.togglePanel('ribbon', false); });
      var restBot = document.getElementById('prod3dRestoreBottomBtn');
      if (restBot) restBot.addEventListener('click', function () { self.togglePanel('bottom', false); });

      var fullBtn = document.getElementById('prod3dFullViewBtn');
      if (fullBtn) fullBtn.addEventListener('click', function () { self.toggleFullView(); });
      var vpFullBtn = document.getElementById('prod3dVpFullBtn');
      if (vpFullBtn) vpFullBtn.addEventListener('click', function () { self.toggleFullView(); });
    },

    isFullView: false,

    _resizeViewportNow: function () {
      var self = this;
      var gl = this._getGL();
      if (gl && typeof gl.resize === 'function') gl.resize();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(function () {
          var g2 = self._getGL();
          if (g2 && typeof g2.resize === 'function') g2.resize();
        });
      }
    },

    _syncCollapseUI: function () {
      if (typeof document === 'undefined') return;
      var v = document.getElementById('view-prod3d');
      var full = !!(v && v.classList.contains('is-fullview'));
      var ld = document.getElementById('prod3dLeftDock');
      var rd = document.getElementById('prod3dRightDock');
      var rb = document.getElementById('prod3dRibbon');
      var sb = document.getElementById('prod3dScenesBar');

      var setDisp = function (id, show) {
        var el = document.getElementById(id);
        if (el) el.style.display = show ? 'inline-flex' : 'none';
      };
      setDisp('prod3dRestoreLeftBtn', !full && ld && ld.classList.contains('is-collapsed'));
      setDisp('prod3dRestoreRightBtn', !full && rd && rd.classList.contains('is-collapsed'));
      setDisp('prod3dRestoreRibbonBtn', !full && rb && rb.classList.contains('is-collapsed'));
      setDisp('prod3dRestoreBottomBtn', !full && sb && sb.classList.contains('is-collapsed'));

      var vpFull = document.getElementById('prod3dVpFullBtn');
      if (vpFull) vpFull.textContent = full ? '⤢ Exit Full View (F)' : '⛶ Full View';
      var topFull = document.getElementById('prod3dFullViewBtn');
      if (topFull) topFull.classList.toggle('is-active', full);
    },

    togglePanel: function (panelName, forceCollapsed) {
      if (typeof document === 'undefined') return;
      var idMap = {
        left: 'prod3dLeftDock',
        right: 'prod3dRightDock',
        ribbon: 'prod3dRibbon',
        bottom: 'prod3dScenesBar'
      };
      var el = document.getElementById(idMap[panelName]);
      if (!el) return;
      var v = document.getElementById('view-prod3d');
      if (v && v.classList.contains('is-fullview') && forceCollapsed === false) {
        this.isFullView = false;
        v.classList.remove('is-fullview');
      }
      if (typeof forceCollapsed === 'boolean') {
        el.classList.toggle('is-collapsed', forceCollapsed);
      } else {
        el.classList.toggle('is-collapsed');
      }
      this._syncCollapseUI();
      this._resizeViewportNow();
    },

    toggleFullView: function (forceState) {
      if (typeof document === 'undefined') return;
      var v = document.getElementById('view-prod3d');
      if (!v) return;
      var next = (typeof forceState === 'boolean') ? forceState : !v.classList.contains('is-fullview');
      this.isFullView = next;
      v.classList.toggle('is-fullview', next);
      this._syncCollapseUI();
      this._resizeViewportNow();
    }
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = OrbixProd3D;
  } else {
    root.OrbixProd3D = OrbixProd3D;
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { OrbixProd3D.init(); });
      } else {
        OrbixProd3D.init();
      }
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
