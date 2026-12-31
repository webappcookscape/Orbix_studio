/* ═══════════════════════════════════════════════════════════════════════════════
   ORBIX STUDIO — UI Integration, Plan Controller & BOQ Quotation Manager
   ═══════════════════════════════════════════════════════════════════════════════ */

(function (root) {
  'use strict';

  var Core = root.OrbixCore;
  var PlanEditor = root.OrbixPlan;

  var toValidHexColor = (Core && Core.toValidHexColor) || function (val, fallback) {
    var fb = (typeof fallback === 'string' && /^#[0-9a-fA-F]{6}$/.test(fallback)) ? fallback : '#edebe4';
    if (!val || typeof val !== 'string') return fb;
    var str = val.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(str)) return str;
    if (/^#[0-9a-fA-F]{3}$/.test(str)) {
      return '#' + str[1] + str[1] + str[2] + str[2] + str[3] + str[3];
    }
    if (/^[0-9a-fA-F]{6}$/.test(str)) return '#' + str;

    var lower = str.toLowerCase();
    if (lower.indexOf('1135') !== -1 || lower.indexOf('white') !== -1 || lower.indexOf('frost') !== -1) return '#edebe4';
    if (lower.indexOf('3410') !== -1 || lower.indexOf('walnut') !== -1) return '#6e4e35';
    if (lower.indexOf('3411') !== -1 || lower.indexOf('wenge') !== -1) return '#4a3a2e';
    if (lower.indexOf('1101') !== -1 || lower.indexOf('ivory') !== -1 || lower.indexOf('cream') !== -1) return '#e4dcc8';
    if (lower.indexOf('2204') !== -1 || lower.indexOf('oak') !== -1) return '#c4a173';
    if (lower.indexOf('2210') !== -1 || lower.indexOf('teak') !== -1) return '#a9743f';
    if (lower.indexOf('4402') !== -1 || lower.indexOf('grey oak') !== -1) return '#9c9891';
    if (lower.indexOf('5501') !== -1 || lower.indexOf('graphite') !== -1) return '#585b5e';
    if (lower.indexOf('6601') !== -1 || lower.indexOf('gloss white') !== -1) return '#f4f3ef';
    if (lower.indexOf('6620') !== -1 || lower.indexOf('gloss grey') !== -1) return '#8d9296';
    if (lower.indexOf('6630') !== -1 || lower.indexOf('gloss red') !== -1 || lower.indexOf('red') !== -1) return '#b2231f';
    if (lower.indexOf('6640') !== -1 || lower.indexOf('gloss black') !== -1 || lower === 'black') return '#1c1c1e';
    if (lower.indexOf('7701') !== -1 || lower.indexOf('sage') !== -1) return '#8e9c86';
    if (lower.indexOf('7702') !== -1 || lower.indexOf('charcoal') !== -1) return '#3b3d40';
    if (lower.indexOf('7703') !== -1 || lower.indexOf('sand') !== -1 || lower.indexOf('beige') !== -1) return '#d3c4a9';
    if (lower.indexOf('7704') !== -1 || lower.indexOf('taupe') !== -1) return '#9a9188';
    if (lower.indexOf('7706') !== -1 || lower.indexOf('coffee') !== -1 || lower.indexOf('brown') !== -1) return '#5a4232';
    if (lower.indexOf('7707') !== -1 || lower.indexOf('navy') !== -1 || lower.indexOf('blue') !== -1) return '#2e3f5c';
    if (lower.indexOf('7708') !== -1 || lower.indexOf('terracotta') !== -1) return '#b5654a';
    if (lower.indexOf('7709') !== -1 || lower.indexOf('olive') !== -1) return '#6b6e45';
    if (lower.indexOf('8801') !== -1 || lower.indexOf('concrete') !== -1) return '#a8a5a0';
    if (lower.indexOf('7710') !== -1 || lower.indexOf('powder') !== -1) return '#a9bed2';
    if (lower.indexOf('7711') !== -1 || lower.indexOf('blush') !== -1) return '#d9b4a6';
    if (lower.indexOf('grey') !== -1 || lower.indexOf('gray') !== -1) return '#8d9296';
    if (lower.indexOf('green') !== -1) return '#7a8875';

    return fb;
  };

  function isAny3DViewOn() {
    if (typeof document === 'undefined') return false;
    var vd = document.getElementById('view-design');
    var vp = document.getElementById('view-prod3d');
    return !!((vd && vd.classList.contains('is-on')) || (vp && vp.classList.contains('is-on')));
  }
  if (typeof window !== 'undefined') window.orbixIs3DViewActive = isAny3DViewOn;

  // IndexedDB Persistence for Blueprint Underlays (avoids LocalStorage 5MB quota)
  var OrbixUnderlayDB = (function () {
    var DB_NAME = 'orbix_underlays_db';
    var STORE_NAME = 'underlays';
    var dbPromise = null;

    function getDB() {
      if (dbPromise) return dbPromise;
      if (typeof indexedDB === 'undefined') return Promise.resolve(null);
      dbPromise = new Promise(function (resolve) {
        try {
          var req = indexedDB.open(DB_NAME, 1);
          req.onupgradeneeded = function (e) {
            var db = e.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
              db.createObjectStore(STORE_NAME, { keyPath: 'projectId' });
            }
          };
          req.onsuccess = function (e) { resolve(e.target.result); };
          req.onerror = function () { resolve(null); };
        } catch (_) { resolve(null); }
      });
      return dbPromise;
    }

    return {
      save: function (projectId, underlayData) {
        if (!projectId || !underlayData) return;
        getDB().then(function (db) {
          if (!db) return;
          try {
            var tx = db.transaction([STORE_NAME], 'readwrite');
            var store = tx.objectStore(STORE_NAME);
            store.put({ projectId: String(projectId), data: underlayData, timestamp: Date.now() });
          } catch (_) { }
        });
      },
      get: function (projectId, callback) {
        if (!projectId) { if (callback) callback(null); return; }
        getDB().then(function (db) {
          if (!db) { if (callback) callback(null); return; }
          try {
            var tx = db.transaction([STORE_NAME], 'readonly');
            var store = tx.objectStore(STORE_NAME);
            var req = store.get(String(projectId));
            req.onsuccess = function () {
              var res = req.result ? req.result.data : null;
              if (callback) callback(res);
            };
            req.onerror = function () { if (callback) callback(null); };
          } catch (_) { if (callback) callback(null); }
        });
      },
      remove: function (projectId) {
        if (!projectId) return;
        getDB().then(function (db) {
          if (!db) return;
          try {
            var tx = db.transaction([STORE_NAME], 'readwrite');
            var store = tx.objectStore(STORE_NAME);
            store.delete(String(projectId));
          } catch (_) { }
        });
      }
    };
  })();
  if (typeof window !== 'undefined') window.OrbixUnderlayDB = OrbixUnderlayDB;

  // IndexedDB Persistence for Custom 3D Models (avoids LocalStorage 5MB quota)
  var OrbixModelDB = (function () {
    var DB_NAME = 'orbix_models_db';
    var STORE_NAME = 'models';
    var dbPromise = null;

    function getDB() {
      if (dbPromise) return dbPromise;
      if (typeof indexedDB === 'undefined') return Promise.resolve(null);
      dbPromise = new Promise(function (resolve) {
        try {
          var req = indexedDB.open(DB_NAME, 1);
          req.onupgradeneeded = function (e) {
            var db = e.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
              db.createObjectStore(STORE_NAME, { keyPath: 'modelId' });
            }
          };
          req.onsuccess = function (e) { resolve(e.target.result); };
          req.onerror = function () { resolve(null); };
        } catch (_) { resolve(null); }
      });
      return dbPromise;
    }

    return {
      save: function (modelId, arrayBuffer) {
        if (!modelId || !arrayBuffer) return;
        getDB().then(function (db) {
          if (!db) return;
          try {
            var tx = db.transaction([STORE_NAME], 'readwrite');
            var store = tx.objectStore(STORE_NAME);
            store.put({ modelId: String(modelId), buffer: arrayBuffer, timestamp: Date.now() });
          } catch (_) { }
        });
      },
      get: function (modelId, callback) {
        if (!modelId) { if (callback) callback(null); return; }
        getDB().then(function (db) {
          if (!db) { if (callback) callback(null); return; }
          try {
            var tx = db.transaction([STORE_NAME], 'readonly');
            var store = tx.objectStore(STORE_NAME);
            var req = store.get(String(modelId));
            req.onsuccess = function () {
              var res = req.result ? req.result.buffer : null;
              if (callback) callback(res);
            };
            req.onerror = function () { if (callback) callback(null); };
          } catch (_) { if (callback) callback(null); }
        });
      },
      remove: function (modelId) {
        if (!modelId) return;
        getDB().then(function (db) {
          if (!db) return;
          try {
            var tx = db.transaction([STORE_NAME], 'readwrite');
            var store = tx.objectStore(STORE_NAME);
            store.delete(String(modelId));
          } catch (_) { }
        });
      }
    };
  })();
  if (typeof window !== 'undefined') window.OrbixModelDB = OrbixModelDB;

  var OrbixUI = {
    editor: null,
    project: null,
    toValidHexColor: toValidHexColor,

    formatDisplayDate: function (dStr, includeTime) {
      if (!dStr) return '';
      if (/^\d{2}[-/]\d{2}[-/]\d{4}/.test(dStr)) return dStr;
      var d = new Date(dStr);
      if (isNaN(d.getTime())) return dStr;
      var day = ('0' + d.getDate()).slice(-2);
      var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      var month = months[d.getMonth()];
      var year = d.getFullYear();
      if (includeTime) {
        var hours = ('0' + d.getHours()).slice(-2);
        var mins = ('0' + d.getMinutes()).slice(-2);
        return day + '-' + month + '-' + year + ' ' + hours + ':' + mins;
      }
      return day + '-' + month + '-' + year;
    },

    init: function () {
      var planContainer = document.getElementById('planCanvasContainer');
      if (!planContainer) return;

      // Restore from local draft immediately if available so units are NEVER lost on refresh or offline
      var restored = false;
      try {
        var draftRaw = localStorage.getItem('orbix_working_project_draft');
        if (draftRaw) {
          var draftObj = JSON.parse(draftRaw);
          var draftPlan = draftObj.plan || draftObj;
          if (draftPlan && (draftPlan.plan || draftPlan.walls || draftPlan.furniture || draftPlan.meta)) {
            if (draftObj.projectId && !draftPlan._projectId) {
              draftPlan._projectId = String(draftObj.projectId);
            }
            this.project = draftPlan;
            restored = true;
            if (draftObj.units && window.S) {
              window.S.units = draftObj.units;
            }
          }
        }
        if (!restored) {
          var activeId = localStorage.getItem('orbix_active_proj_default') || localStorage.getItem('orbix_active_proj_anon');
          if (!activeId) {
            for (var k = 0; k < localStorage.length; k++) {
              var key = localStorage.key(k);
              if (key && key.indexOf('orbix_active_proj_') === 0) {
                activeId = localStorage.getItem(key);
                break;
              }
            }
          }
          if (activeId) {
            for (var k2 = 0; k2 < localStorage.length; k2++) {
              var key2 = localStorage.key(k2);
              if (key2 && key2.indexOf('orbix_project_') === 0 && key2.indexOf('_' + activeId) !== -1) {
                var pRaw = localStorage.getItem(key2);
                if (pRaw) {
                  this.project = JSON.parse(pRaw);
                  restored = true;
                  break;
                }
              }
            }
          }
        }
      } catch (e) {
        console.warn('Failed restoring local project draft on init:', e);
      }
      if (!restored || !this.project) {
        this.project = Core.createProject('Untitled Project');
      } else {
        // Sanitize and detect clean room boundaries for restored working project
        if (typeof Core !== 'undefined' && typeof Core.detectRooms === 'function') {
          try { Core.detectRooms(this.project); } catch (e) { console.warn('[Orbix UI] detectRooms on init:', e); }
        }
      }

      var self = this;
      this.editor = new PlanEditor(planContainer, {
        project: this.project,
        onProjectChange: function (proj, changeContext) {
          self.project = proj;
          if (self._isProjectLoading) return;
          if (root.OrbixProjects) {
            root.OrbixProjects._isAwaitingHydration = false;
            if (typeof root.OrbixProjects.markProjectDirty === 'function') {
              root.OrbixProjects.markProjectDirty();
            }
          }
          var actionName = (changeContext && typeof changeContext === 'object')
            ? (changeContext.actionName || 'project_change')
            : (typeof changeContext === 'string' ? changeContext : 'project_change');
          self.queueAutoSave(undefined, actionName);
          if (typeof window !== 'undefined' && window.OrbixLiveSync && typeof window.OrbixLiveSync.broadcastChange === 'function') {
            window.OrbixLiveSync.broadcastChange(actionName);
          }
          self.updateUI();

          // Lazy BOQ: only compute & build quotation table if BOQ view is currently visible
          var isBoqActive = document.getElementById('view-boq') && document.getElementById('view-boq').classList.contains('is-on');
          if (isBoqActive) {
            self.renderBOQ();
            self._boqDirty = false;
          } else {
            self._boqDirty = true;
          }

          // Native CAD Incremental 3D: Update only dirty units without marking full scene dirty
          var isDesignActive = isAny3DViewOn();
          if (!(changeContext && changeContext.transformOnly)) {
            self._studioUnitsDirty = true;
          }
          if (isDesignActive && self.syncProjectUnitsTo3DStudio && !(changeContext && changeContext.transformOnly)) {
            self.syncProjectUnitsTo3DStudio();
          }

          var targetFurn = changeContext && changeContext.targetFurn;
          if (!targetFurn && changeContext && changeContext.actionName &&
            !/wall|divider|chain|split|room|vertex|opening|floor|stair|undo|redo|import|clear|sample|open|apply.*all/i.test(changeContext.actionName) &&
            self.editor && self.editor.selected && self.editor.selected.length === 1 && self.editor.selected[0].type === 'furniture') {
            var sFurnId = self.editor.selected[0].id;
            var curPlan = self.getPlan();
            if (curPlan && curPlan.furniture) {
              targetFurn = curPlan.furniture.find(function (f) { return f.id === sFurnId; });
            }
          }

          if (targetFurn && targetFurn.id) {
            if (typeof window !== 'undefined' && window._suppress3DOnChange) {
              return;
            }
            if (changeContext && changeContext.transformOnly) {
              self.syncFurnitureTransform(targetFurn.id, targetFurn.pos, targetFurn.rotY, targetFurn.elevation);
            } else {
              self.syncFurnitureDelta(targetFurn.id);
            }
            if (isDesignActive && self.render3DHome) {
              self.render3DHome(true, undefined, targetFurn.id);
            }
          } else if (changeContext && changeContext.removedFurnId) {
            self.syncFurnitureDelta(changeContext.removedFurnId, true);
          } else if (changeContext && Array.isArray(changeContext.removedFurnIds)) {
            changeContext.removedFurnIds.forEach(function (rfId) {
              self.syncFurnitureDelta(rfId, true);
            });
          } else if (changeContext && Array.isArray(changeContext.pastedFurn)) {
            changeContext.pastedFurn.forEach(function (pf) {
              if (pf && pf.id) self.syncFurnitureDelta(pf.id);
            });
          } else {
            // Structural change (walls, rooms, openings)
            self._structureDirty = true;
            self._3dDirty = true;
            if (isDesignActive && self.render3DHome) {
              self.render3DHome(true);
            }
          }
        },
        onSelectionChange: function (selected) {
          if (selected && selected.length === 1 && selected[0].type === 'furniture' && selected[0].id) {
            var sId = selected[0].id;
            if (window.S && Array.isArray(window.S.units)) {
              var sIdx = window.S.units.findIndex(function (u) { return u._furnId === sId; });
              if (sIdx !== -1) {
                window.S.active = sIdx;
                if (typeof window.renderRail === 'function') window.renderRail();
              }
            }
          }
          self.renderInspector(selected);
          if (typeof window !== 'undefined' && window.OrbixProd3D && typeof window.OrbixProd3D.onSelectionChange === 'function') {
            try { window.OrbixProd3D.onSelectionChange(selected); } catch (_) {}
          }
        },
        onCalibrateRequest: function (pixelDist, worldDist) {
          self.openCalibrateModal(pixelDist, worldDist);
        }
      });

      this.bindToolbar();
      this.initFloorSwitcher();
      this.updateFloorSwitcherUI();
      this.updateUI();
      this.renderBOQ();
      this.restoreUnderlay(this.project);
      this.initGlobalShortcuts();

      window.addEventListener('beforeunload', function () {
        if (root.OrbixProjects && typeof root.OrbixProjects.flushImmediateSave === 'function') {
          root.OrbixProjects.flushImmediateSave();
        } else if (self.flushAutoSave) {
          self.flushAutoSave();
        }
      });
    },

    initGlobalShortcuts: function () {
      var self = this;
      if (this._globalShortcutsInitialized) return;
      this._globalShortcutsInitialized = true;

      window.addEventListener('keydown', function (e) {
        var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) return;

        // Elevation Tier Shortcuts: Alt + F (Floor), Alt + W (Wall), Alt + L (Loft), Alt + A (All) & Hard Refresh: Alt + R
        if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
          var k = e.key.toLowerCase();
          if (k === 'r') {
            e.preventDefault();
            if (typeof self.hardRefresh3D === 'function') {
              self.hardRefresh3D();
            }
            return;
          }
          if (k === 'f') {
            e.preventDefault();
            if (self.editor && typeof self.editor.setUnitTierFilter === 'function') {
              self.editor.setUnitTierFilter('floor');
            }
            if (typeof window.toast === 'function') {
              window.toast('Tier Filter: Floor Units (Alt+F)');
            }
            return;
          }
          if (k === 'w') {
            e.preventDefault();
            if (self.editor && typeof self.editor.setUnitTierFilter === 'function') {
              self.editor.setUnitTierFilter('wall');
            }
            if (typeof window.toast === 'function') {
              window.toast('Tier Filter: Wall Units (Alt+W)');
            }
            return;
          }
          if (k === 'l') {
            e.preventDefault();
            if (self.editor && typeof self.editor.setUnitTierFilter === 'function') {
              self.editor.setUnitTierFilter('loft');
            }
            if (typeof window.toast === 'function') {
              window.toast('Tier Filter: Loft Units (Alt+L)');
            }
            return;
          }
          if (k === 'a') {
            e.preventDefault();
            if (self.editor && typeof self.editor.setUnitTierFilter === 'function') {
              self.editor.setUnitTierFilter('all');
            }
            if (typeof window.toast === 'function') {
              window.toast('Tier Filter: All Units (Alt+A)');
            }
            return;
          }
        }

        // Ctrl + F / Cmd + F shortcut -> open Furnish toolbar!
        if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'f' || e.key === 'F' || e.code === 'KeyF')) {
          e.preventDefault();
          if (typeof window.toggleFurnishMenu === 'function') {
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

        // Spacebar or R / r to rotate active unit in 3D Studio (in 2D Plan view, PlanEditor owns rotation)
        if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.code === 'Space' || e.key === ' ' || e.key === 'r' || e.key === 'R')) {
          if (e.repeat || e._orbixRotated) {
            e.preventDefault();
            return;
          }
          var viewPlan = document.getElementById('view-plan');
          if (viewPlan && viewPlan.classList.contains('is-on')) {
            // Plan view rotation is handled by PlanEditor listener; avoid double rotation!
            return;
          }
          var didRotate = self.rotateActiveUnit();
          if (didRotate) {
            e._orbixRotated = true;
            e.preventDefault();
            if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
            return;
          }
          if ((e.key === 'r' || e.key === 'R') && !e.repeat) {
            if (typeof window !== 'undefined' && window.OrbixRouter && typeof window.OrbixRouter.navigateTo === 'function') {
              window.OrbixRouter.navigateTo('plan', false);
            } else if (typeof window !== 'undefined' && typeof window.setView === 'function') {
              window.setView('plan');
            }
            if (self.editor && typeof self.editor.setTool === 'function') {
              self.editor.setTool('divider');
            }
          }
        }
      });
    },

    rotateActiveUnit: function () {
      var self = this;
      var rotated = false;
      var plan = self.getPlan();
      var furnList = (plan && plan.furniture) || [];

      // 1. Check if 2D editor has an explicitly selected unit (highest priority)
      if (self.editor && self.editor.selected && self.editor.selected.length > 0) {
        for (var i = 0; i < self.editor.selected.length; i++) {
          var sel = self.editor.selected[i];
          if (sel.type === 'furniture') {
            var fn = furnList.find(function (f) { return f.id === sel.id; });
            if (fn) {
              fn.rotY = ((fn.rotY || 0) + Math.PI / 2) % (Math.PI * 2);
              rotated = true;
            }
          } else if (sel.type === 'stair') {
            var stObj = (plan.stairs || []).find(function (st) { return st.id === sel.id; });
            if (stObj) {
              stObj.rotY = ((stObj.rotY || 0) + Math.PI / 2) % (Math.PI * 2);
              rotated = true;
            }
          } else if (sel.type === 'light') {
            var ltObj = (plan.lights || []).find(function (lt) { return lt.id === sel.id; });
            if (ltObj) {
              ltObj.rotY = ((ltObj.rotY || 0) + Math.PI / 4) % (Math.PI * 2);
              rotated = true;
            }
          }
        }
      }

      // 2. Check if 3D Studio active unit is selected
      if (!rotated && window.S && window.S.units && window.S.active >= 0 && window.S.units[window.S.active]) {
        var activeU = window.S.units[window.S.active];
        var fMatch = furnList.find(function (f) {
          return (activeU._furnId && f.id === activeU._furnId) || (activeU.label && f.name === activeU.label);
        });
        if (fMatch) {
          fMatch.rotY = ((fMatch.rotY || 0) + Math.PI / 2) % (Math.PI * 2);
          if (self.editor) self.editor.selected = [{ type: 'furniture', id: fMatch.id }];
          rotated = true;
        }
      }

      if (rotated) {
        if (self.editor) {
          self.editor.pushHistory('Rotate Element');
          self.editor.render();
        }
        self.saveToLocalStorage();
        if (self.syncProjectUnitsTo3DStudio) self.syncProjectUnitsTo3DStudio();
        if (self.render3DHome) self.render3DHome(true);
        if (typeof buildScene === 'function') buildScene();
        if (self.editor && self.renderInspector) self.renderInspector(self.editor.selected);
        if (typeof window.toast === 'function') {
          window.toast('↻ Unit rotated 90° (Spacebar)');
        }
        return true;
      }

      // 3. If currently placing a new unit from catalog, rotate preview
      if (self.editor && self.editor.activeTool === 'furniture' && self.editor.furniturePreset) {
        self.editor.furnitureRotY = ((self.editor.furnitureRotY || 0) + Math.PI / 2) % (Math.PI * 2);
        self.editor.render();
        if (typeof window.toast === 'function') {
          window.toast('↻ Preview rotated 90° (Spacebar)');
        }
        return true;
      }
      if (self.editor && self.editor.activeTool === 'stair') {
        self.editor.stairRotY = ((self.editor.stairRotY || 0) + Math.PI / 2) % (Math.PI * 2);
        self.editor.render();
        if (typeof window.toast === 'function') {
          window.toast('↻ Stair preview rotated 90° (Spacebar)');
        }
        return true;
      }
      return false;
    },

    loadProject: function (proj, opts) {
      if (!proj) return;
      var self = this;
      var loadOpts = opts || {};
      this._isProjectLoading = true;
      try {
        var prevProjId = (this.project && (this.project._projectId || (this.project.meta && this.project.meta.id) || this.project.id)) || '';
        var nextProjId = proj._projectId || (proj.meta && proj.meta.id) || proj.id || '';
        if (nextProjId) proj._projectId = String(nextProjId);
        var projHasNoFurn = (!proj.plan || !proj.plan.furniture || !proj.plan.furniture.length);
        if (window.S && (loadOpts.isNewProject || projHasNoFurn || !prevProjId || !nextProjId || String(prevProjId) !== String(nextProjId))) {
          if (loadOpts.isNewProject || projHasNoFurn || String(prevProjId) !== String(nextProjId)) {
            window.S.units = [];
            window.S.active = 0;
            if (typeof window.renderRail === 'function') window.renderRail();
            if (typeof window.renderLegend === 'function') window.renderLegend();
            if (typeof window.renderFoot === 'function') window.renderFoot();
            if (typeof window.renderAll === 'function') window.renderAll();
          }
        }
        // Normalize flat or double-nested plan wrappers so 2D PlanEditor always receives proj.plan.{walls,furniture,rooms,...}
        if (proj && !proj.plan && (Array.isArray(proj.walls) || Array.isArray(proj.furniture) || Array.isArray(proj.rooms) || proj.floorsData)) {
          proj = {
            schemaVersion: proj.schemaVersion || '1.0.0',
            id: proj.id || nextProjId,
            _projectId: proj._projectId || (nextProjId ? String(nextProjId) : undefined),
            meta: proj.meta || { title: 'Untitled Project' },
            rateCard: proj.rateCard,
            commercialCharges: proj.commercialCharges,
            plan: proj
          };
        }
        while (proj && proj.plan && proj.plan.plan && (proj.plan.plan.walls || proj.plan.plan.furniture || proj.plan.plan.rooms || proj.plan.plan.floorsData || proj.plan.plan.plan)) {
          if (!proj.plan.walls && !proj.plan.furniture && !proj.plan.floorsData) {
            proj.plan = proj.plan.plan;
          } else {
            break;
          }
        }
        this.project = proj;
        if (proj && proj.plan) {
          if (!proj.plan.floors || !proj.plan.floors.length) {
            proj.plan.floors = [
              { id: 'ground', name: 'Ground Floor', level: 0, elevation: 0, isDefault: true }
            ];
          }
          if (!proj.plan.activeFloor) {
            proj.plan.activeFloor = proj.plan.floors[0].id || 'ground';
          }
          if (!proj.plan.floorsData) {
            proj.plan.floorsData = {};
          }
          // Recovery guard: if active floor arrays are empty but floorsData[activeFloor] has walls/furniture, restore them!
          var curFloorData = proj.plan.floorsData[proj.plan.activeFloor];
          if (curFloorData && typeof curFloorData === 'object') {
            var topWalls = Array.isArray(proj.plan.walls) ? proj.plan.walls.length : 0;
            var topFurn = Array.isArray(proj.plan.furniture) ? proj.plan.furniture.length : 0;
            var fdWalls = Array.isArray(curFloorData.walls) ? curFloorData.walls.length : 0;
            var fdFurn = Array.isArray(curFloorData.furniture) ? curFloorData.furniture.length : 0;
            if ((topWalls === 0 && fdWalls > 0) || (topFurn === 0 && fdFurn > 0)) {
              if (topWalls === 0 && fdWalls > 0) proj.plan.walls = JSON.parse(JSON.stringify(curFloorData.walls));
              if (topFurn === 0 && fdFurn > 0) proj.plan.furniture = JSON.parse(JSON.stringify(curFloorData.furniture));
              if ((!proj.plan.openings || !proj.plan.openings.length) && Array.isArray(curFloorData.openings) && curFloorData.openings.length) {
                proj.plan.openings = JSON.parse(JSON.stringify(curFloorData.openings));
              }
              if ((!proj.plan.rooms || !proj.plan.rooms.length) && Array.isArray(curFloorData.rooms) && curFloorData.rooms.length) {
                proj.plan.rooms = JSON.parse(JSON.stringify(curFloorData.rooms));
              }
              if ((!proj.plan.stairs || !proj.plan.stairs.length) && Array.isArray(curFloorData.stairs) && curFloorData.stairs.length) {
                proj.plan.stairs = JSON.parse(JSON.stringify(curFloorData.stairs));
              }
              if (!proj.plan.floorFinish && curFloorData.floorFinish) {
                proj.plan.floorFinish = curFloorData.floorFinish;
              }
            }
          }
          // Floor-level fallback guard: if the active floor still has zero walls/furniture/underlay
          // while another floor in floorsData has walls (causing 3D walls to appear with blank 2D), switch to that populated floor.
          var curHasAnyWalls = Array.isArray(proj.plan.walls) && proj.plan.walls.length > 0;
          var curHasAnyFurn = Array.isArray(proj.plan.furniture) && proj.plan.furniture.length > 0;
          var curHasUnderlay = Boolean(proj.plan.underlay && (proj.plan.underlay.dataUrl || proj.plan.underlay.imgSrc));
          if (!curHasAnyWalls && !curHasAnyFurn && !curHasUnderlay) {
            var candidateIds = proj.plan.floors.map(function (fl) { return fl && fl.id; }).filter(Boolean);
            Object.keys(proj.plan.floorsData).forEach(function (fk) {
              if (candidateIds.indexOf(fk) === -1) candidateIds.push(fk);
            });
            for (var cf = 0; cf < candidateIds.length; cf++) {
              var fid = candidateIds[cf];
              var fData = proj.plan.floorsData[fid];
              if (fData && Array.isArray(fData.walls) && fData.walls.length > 0) {
                proj.plan.activeFloor = fid;
                proj.plan.walls = JSON.parse(JSON.stringify(fData.walls));
                proj.plan.openings = JSON.parse(JSON.stringify(fData.openings || []));
                proj.plan.rooms = JSON.parse(JSON.stringify(fData.rooms || []));
                proj.plan.furniture = JSON.parse(JSON.stringify(fData.furniture || []));
                proj.plan.stairs = JSON.parse(JSON.stringify(fData.stairs || []));
                proj.plan.dimensions = JSON.parse(JSON.stringify(fData.dimensions || []));
                proj.plan.floorFinish = fData.floorFinish || '';
                if (fData.underlay) proj.plan.underlay = JSON.parse(JSON.stringify(fData.underlay));
                break;
              }
            }
          }
          if (typeof this.updateFloorSwitcherUI === 'function') {
            this.updateFloorSwitcherUI();
          }
          var autoMigrateList = function (fList) {
            if (!Array.isArray(fList)) return;
            for (var m = 0; m < fList.length; m++) {
              var itemM = fList[m];
              if (!itemM || !itemM.dimensions) continue;
              var cL = String(itemM.category || '').toLowerCase();
              var isBF = (cL === 'kitchen_base' || cL === 'kitchen_fm' || cL === 'kitchen_corner' || cL === 'kitchen_drawers' || cL === 'crockery' || cL === 'base' || cL === 'floor' || (itemM.name && /base/i.test(itemM.name)) || (itemM.id && /^(fm|fcm|fbcm|ctvb)/i.test(itemM.id))) && !(/wall|overhead|loft/i.test(cL) || /wall|overhead|loft/i.test(itemM.name || ''));
              if (isBF && (itemM.dimensions.H === 750 || itemM.dimensions.H === 720 || itemM.dimensions.H === 850 || itemM.dimensions.H === 860)) {
                itemM.dimensions.H = 700;
              }
            }
          };
          autoMigrateList(proj.plan.furniture);
          if (proj.plan.floorsData) {
            for (var fk in proj.plan.floorsData) {
              if (proj.plan.floorsData[fk]) autoMigrateList(proj.plan.floorsData[fk].furniture);
            }
          }
        }
        if (typeof Core !== 'undefined' && typeof Core.healCollinearWalls === 'function') {
          try { Core.healCollinearWalls(this.project); } catch (e) { }
        }
        if (typeof Core !== 'undefined' && typeof Core.detectRooms === 'function') {
          try { Core.detectRooms(this.project); } catch (e) { console.warn('[Orbix UI] detectRooms on load:', e); }
        }
        this.syncProjectUnitsTo3DStudio(); // Synchronize units FIRST so window.S.units reflects project
        // Only persist locally/remotely if this load is NOT a passive open/hydration read
        if (!loadOpts.skipLocalSave) {
          this.saveToLocalStorage({ preserveTimestamp: true });
        }
        if (!loadOpts.skipAutoSave && root.OrbixProjects && typeof root.OrbixProjects.saveActiveProject === 'function') {
          root.OrbixProjects.saveActiveProject({ plan: this.project, changeAction: loadOpts.changeAction || 'load_project', allowEmptyPlan: !!loadOpts.allowEmptyPlan });
        }
        if (this.editor) {
          // Immediately clear any previous project's underlay so its floor plan image never flashes or persists on a new project
          this._underlayLoadSeq = (this._underlayLoadSeq || 0) + 1;
          this.editor.underlay = { img: null, dataUrl: null, calibPoints: [] };
          var oldCtrl = (typeof document !== 'undefined') ? document.getElementById('planUnderlayControls') : null;
          if (oldCtrl) oldCtrl.style.display = 'none';

          this.editor.project = proj;
          this.editor.selected = [];
          this.editor.wallChainStart = null;
          this.editor.history = [];
          this.editor.historyIndex = -1;
          this.editor.pushHistory('Open Project');
          this.editor.resize();
          this.editor.render();
          if (typeof this.editor.zoomFit === 'function') {
            this.editor.zoomFit();
          }
          this.restoreUnderlay(proj);
        }
        if (typeof this.syncFloorFinishUI === 'function') {
          this.syncFloorFinishUI();
        }
        this.updateUI();
        // Only run heavy BOQ pricing and 3D scene rebuild if those tabs are currently active;
        // otherwise mark dirty so they render instantly when the user opens Pricing or 3D Studio.
        var isBoqActive = (typeof document !== 'undefined') && document.getElementById('view-boq') && document.getElementById('view-boq').classList.contains('is-on');
        var isDesignActive = isAny3DViewOn();
        var isElevActive = (typeof document !== 'undefined') && document.getElementById('view-elev') && document.getElementById('view-elev').classList.contains('is-on');
        if (window.OrbixA4Drawings && String(prevProjId) !== String(nextProjId)) {
          window.OrbixA4Drawings.activePageIndex = 0;
        }
        if (isElevActive && window.OrbixA4Drawings && typeof window.OrbixA4Drawings.renderActivePage === 'function') {
          window.OrbixA4Drawings.renderActivePage();
        }
        if (isBoqActive) {
          this._boqDirty = false;
          this.renderBOQ();
        } else {
          this._boqDirty = true;
        }
        if (isDesignActive) {
          if (typeof window.buildScene === 'function') window.buildScene();
          if (typeof this.render3DHome === 'function') this.render3DHome();
          if (typeof window.fit === 'function') window.fit();
          if (typeof window.camApply === 'function') window.camApply();
        } else {
          this._3dDirty = true;
        }
      } finally {
        setTimeout(function () {
          self._isProjectLoading = false;
        }, 350);
      }
    },

    createNewProject: function (title, clientName) {
      if (window.S) {
        window.S.units = [];
        window.S.active = 0;
        if (typeof window.renderRail === 'function') window.renderRail();
        if (typeof window.renderLegend === 'function') window.renderLegend();
        if (typeof window.renderFoot === 'function') window.renderFoot();
        if (typeof window.renderAll === 'function') window.renderAll();
      }
      try { localStorage.removeItem('cupboard-cad'); } catch (e) { }
      var fresh = Core.createProject(title || 'New Project');
      if (clientName && fresh.meta) fresh.meta.clientName = clientName;
      fresh.data = { units: [] };
      this.loadProject(fresh, { skipAutoSave: true, isNewProject: true });
      return fresh;
    },

    resetProject: function (title, opts) {
      var resetOpts = opts || {};
      if (window.S) {
        window.S.units = [];
        window.S.active = 0;
        if (typeof window.renderRail === 'function') window.renderRail();
        if (typeof window.renderLegend === 'function') window.renderLegend();
        if (typeof window.renderFoot === 'function') window.renderFoot();
        if (typeof window.renderAll === 'function') window.renderAll();
      }
      this._underlayLoadSeq = (this._underlayLoadSeq || 0) + 1;
      if (this.editor) {
        this.editor.underlay = { img: null, dataUrl: null, calibPoints: [] };
      }
      if (typeof document !== 'undefined') {
        var uCtrl = document.getElementById('planUnderlayControls');
        if (uCtrl) uCtrl.style.display = 'none';
      }
      try { localStorage.removeItem('cupboard-cad'); } catch (e) { }
      var fresh = Core.createProject(title || 'Untitled Project');
      fresh.data = { units: [] };
      this.loadProject(fresh, {
        changeAction: 'reset_project',
        allowEmptyPlan: true,
        isNewProject: true,
        skipAutoSave: !!resetOpts.skipAutoSave,
        skipLocalSave: !!resetOpts.skipLocalSave
      });
      return fresh;
    },

    queueAutoSave: function (delayMs, changeAction) {
      var self = this;
      if (this._isProjectLoading) return;
      if (changeAction) {
        self._pendingChangeAction = changeAction;
      }
      if (this._autoSaveTimer) {
        clearTimeout(this._autoSaveTimer);
      }
      this._autoSaveTimer = setTimeout(function () {
        self._autoSaveTimer = null;
        if (self._isProjectLoading) return;
        var act = self._pendingChangeAction || 'autosave';
        self._pendingChangeAction = null;
        self.saveToLocalStorage();
        if (root.OrbixProjects && typeof root.OrbixProjects.saveActiveProject === 'function') {
          var isDestructive = !!(typeof root.OrbixProjects._isExplicitDestructiveAction === 'function' && root.OrbixProjects._isExplicitDestructiveAction(act));
          root.OrbixProjects.saveActiveProject({
            plan: self.project,
            units: window.S ? window.S.units : [],
            changeAction: act,
            allowEmptyPlan: isDestructive
          });
        }
      }, delayMs !== undefined ? delayMs : 1200);
    },

    flushAutoSave: function () {
      var act = this._pendingChangeAction || 'flush_autosave';
      this._pendingChangeAction = null;
      if (this._autoSaveTimer) {
        clearTimeout(this._autoSaveTimer);
        this._autoSaveTimer = null;
      }
      this.saveToLocalStorage();
      if (root.OrbixProjects && typeof root.OrbixProjects.flushImmediateSave === 'function') {
        root.OrbixProjects.flushImmediateSave();
      } else if (root.OrbixProjects && typeof root.OrbixProjects.saveActiveProject === 'function') {
        var isDestructive = !!(typeof root.OrbixProjects._isExplicitDestructiveAction === 'function' && root.OrbixProjects._isExplicitDestructiveAction(act));
        root.OrbixProjects.saveActiveProject({
          plan: this.project,
          units: window.S ? window.S.units : [],
          changeAction: act,
          allowEmptyPlan: isDestructive
        });
      }
    },

    saveToLocalStorage: function (opts) {
      if (!this.project) return;
      var saveOpts = opts || {};
      try {
        if (typeof this.syncActiveFloorData === 'function') {
          this.syncActiveFloorData();
        }
        var now = Date.now();
        if (!saveOpts.preserveTimestamp) {
          this.project._lastModified = Math.max(now, (this.project._lastModified || 0) + 1);
        } else if (!this.project._lastModified) {
          this.project._lastModified = now;
        }
        var currentUnits = (window.S && window.S.units) ? window.S.units : [];
        var activeId = (window.OrbixProjects && window.OrbixProjects.activeProjectId) ||
          localStorage.getItem('orbix_active_project_id') ||
          (this.project && this.project._projectId) ||
          (this.project && this.project.meta && this.project.meta.id) ||
          (this.project && this.project.id) || '';
        if (activeId && !this.project._projectId) {
          this.project._projectId = String(activeId);
        }
        var uId = (window.OrbixProjects && window.OrbixProjects.currentUser) ? window.OrbixProjects.currentUser.id : 'anon';

        // Strip large base64 underlay images before localStorage write (OrbixUnderlayDB IndexedDB already stores them)
        // so localStorage never silently fails with QuotaExceededError!
        var lightPlan = (window.OrbixProjects && typeof window.OrbixProjects._stripHeavyLocalData === 'function')
          ? window.OrbixProjects._stripHeavyLocalData(this.project)
          : this.project;
        var safeSet = (window.OrbixProjects && typeof window.OrbixProjects._safeLocalSet === 'function')
          ? window.OrbixProjects._safeLocalSet.bind(window.OrbixProjects)
          : function (k, v) { localStorage.setItem(k, v); };

        // 1. Synchronously persist full working draft (guarantees survival across hard refresh & network drop)
        safeSet('orbix_working_project_draft', JSON.stringify({
          projectId: activeId ? String(activeId) : '',
          userId: uId,
          timestamp: this.project._lastModified || now,
          plan: lightPlan,
          units: currentUnits
        }));

        // 2. Persist to active project key if ID is known
        if (activeId) {
          var key = 'orbix_project_' + uId + '_' + activeId;
          var serialized = (Core && typeof Core.serializeProject === 'function') ? Core.serializeProject(lightPlan) : JSON.stringify(lightPlan);
          safeSet(key, serialized);
          safeSet('orbix_active_proj_' + uId, String(activeId));
          safeSet('orbix_active_project_id', String(activeId));
        }
      } catch (e) {
        console.warn('[OrbixUI] saveToLocalStorage notice:', e && e.message ? e.message : e);
      }
    },

    persistUnderlay: function () {
      if (!this.editor || !this.editor.underlay) return;
      var u = this.editor.underlay;
      var pId = (this.project && (this.project.id || this.project._projectId || (this.project.meta && this.project.meta.id))) || '';
      var uData = null;
      if (u.img && (u.dataUrl || u.img.src)) {
        uData = {
          dataUrl: u.dataUrl || u.img.src,
          width: u.width || u.img.naturalWidth || 1000,
          height: u.height || u.img.naturalHeight || 1000,
          scale: u.scale || 10,
          x: u.x || 0,
          y: u.y || 0,
          visible: u.visible !== false,
          opacity: u.opacity !== undefined ? u.opacity : 0.45
        };
      }
      if (this.project && this.project.plan) {
        this.project.plan.underlay = uData;
      }
      if (this.editor && this.editor.project && this.editor.project.plan) {
        this.editor.project.plan.underlay = uData;
      }
      if (pId) {
        if (uData) {
          try {
            localStorage.setItem('orbix_underlay_' + pId, JSON.stringify(uData));
          } catch (_) { }
          if (window.OrbixUnderlayDB) {
            window.OrbixUnderlayDB.save(pId, uData);
          }
        } else {
          try {
            localStorage.removeItem('orbix_underlay_' + pId);
          } catch (_) { }
          if (window.OrbixUnderlayDB) {
            window.OrbixUnderlayDB.remove(pId);
          }
        }
      }
      if (typeof this.queueAutoSave === 'function') {
        this.queueAutoSave();
      }
    },

    restoreUnderlay: function (proj) {
      var self = this;
      if (!self.editor) return;
      proj = proj || self.project;
      var loadSeq = (self._underlayLoadSeq = (self._underlayLoadSeq || 0) + 1);

      function clearUnderlayUI() {
        self.editor.underlay = { img: null, dataUrl: null, calibPoints: [] };
        if (typeof document !== 'undefined') {
          var ctrl = document.getElementById('planUnderlayControls');
          if (ctrl) ctrl.style.display = 'none';
        }
      }

      // Always clear any previous project's underlay first so stale blueprints never remain on new or image-free projects
      clearUnderlayUI();
      if (!proj) {
        self.editor.render();
        return;
      }
      var pId = proj.id || proj._projectId || (proj.meta && proj.meta.id) || '';

      function applyUnderlayData(uData) {
        if (loadSeq !== self._underlayLoadSeq) return;
        if (!uData || (!uData.dataUrl && !uData.imgSrc)) {
          clearUnderlayUI();
          self.editor.render();
          return;
        }
        var src = uData.dataUrl || uData.imgSrc;
        var img = new Image();
        img.onload = function () {
          if (loadSeq !== self._underlayLoadSeq) return;
          self.editor.underlay = {
            img: img,
            dataUrl: src,
            width: uData.width || img.naturalWidth,
            height: uData.height || img.naturalHeight,
            scale: uData.scale || 10,
            x: uData.x || 0,
            y: uData.y || 0,
            visible: uData.visible !== false,
            opacity: uData.opacity !== undefined ? uData.opacity : 0.45,
            calibPoints: []
          };
          var controls = document.getElementById('planUnderlayControls');
          if (controls) controls.style.display = 'inline-flex';
          var opSlider = document.getElementById('planUnderlayOpacity');
          if (opSlider) opSlider.value = String(self.editor.underlay.opacity);
          var btnToggle = document.getElementById('planToggleUnderlayBtn');
          if (btnToggle) btnToggle.textContent = self.editor.underlay.visible ? '👁 Show' : '👁‍🗨 Hide';
          self.editor.render();
        };
        img.src = src;
      }

      // 1. Check in-project plan underlay
      var uPlan = proj.plan && proj.plan.underlay;
      if (uPlan && (uPlan.dataUrl || uPlan.imgSrc)) {
        applyUnderlayData(uPlan);
        return;
      }

      // 2. Check localStorage cached underlay
      if (pId) {
        try {
          var cached = localStorage.getItem('orbix_underlay_' + pId);
          if (cached) {
            var parsed = JSON.parse(cached);
            if (parsed && (parsed.dataUrl || parsed.imgSrc)) {
              if (proj.plan) proj.plan.underlay = parsed;
              applyUnderlayData(parsed);
              return;
            }
          }
        } catch (_) { }

        // 3. Check IndexedDB fallback (handles 10MB+ images without quota limit)
        if (window.OrbixUnderlayDB) {
          window.OrbixUnderlayDB.get(pId, function (dbData) {
            if (loadSeq !== self._underlayLoadSeq) return;
            if (dbData && (dbData.dataUrl || dbData.imgSrc)) {
              if (proj.plan) proj.plan.underlay = dbData;
              applyUnderlayData(dbData);
            }
          });
        }
      }
      self.editor.render();
    },

    bindToolbar: function () {
      var self = this;

      // Tool buttons (excluding #planFurnitureBtn which toggles the Furnish Drawer without arming tool)
      var toolBtns = document.querySelectorAll('.plan-tool-btn:not(#planFurnitureBtn)');
      toolBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          toolBtns.forEach(function (b) { b.classList.remove('is-active'); });
          btn.classList.add('is-active');
          var tool = btn.dataset.tool;
          if (typeof self.editor.setTool === 'function') {
            self.editor.setTool(tool);
          } else {
            self.editor.activeTool = tool;
            if (tool !== 'wall' && tool !== 'divider') self.editor.wallChainStart = null;
          }
          self.editor.render();
        });
      });

      // Actions
      var btnUndo = document.getElementById('planUndo');
      if (btnUndo) btnUndo.addEventListener('click', function () { self.editor.undo(); });

      var btnRedo = document.getElementById('planRedo');
      if (btnRedo) btnRedo.addEventListener('click', function () { self.editor.redo(); });

      var btnDelete = document.getElementById('planDelete');
      if (btnDelete) btnDelete.addEventListener('click', function () { self.editor.deleteSelected(); });

      var btnZoomIn = document.getElementById('planZoomIn');
      var floatZoomIn = document.getElementById('floatPlanZoomIn');
      function doZoomIn() { if (self.editor && self.editor.zoomIn) self.editor.zoomIn(); }
      if (btnZoomIn) btnZoomIn.addEventListener('click', doZoomIn);
      if (floatZoomIn) floatZoomIn.addEventListener('click', doZoomIn);

      var btnZoomOut = document.getElementById('planZoomOut');
      var floatZoomOut = document.getElementById('floatPlanZoomOut');
      function doZoomOut() { if (self.editor && self.editor.zoomOut) self.editor.zoomOut(); }
      if (btnZoomOut) btnZoomOut.addEventListener('click', doZoomOut);
      if (floatZoomOut) floatZoomOut.addEventListener('click', doZoomOut);

      var btnZoomFit = document.getElementById('planZoomFit');
      var floatZoomFit = document.getElementById('floatPlanZoomFit');
      function doZoomFit() { if (self.editor && self.editor.zoomFit) self.editor.zoomFit(); }
      if (btnZoomFit) btnZoomFit.addEventListener('click', doZoomFit);
      if (floatZoomFit) floatZoomFit.addEventListener('click', doZoomFit);

      var btnPanTool = document.getElementById('planPanToolBtn');
      var floatPan = document.getElementById('floatPlanPan');
      function doTogglePan() {
        if (!self.editor) return;
        var nextTool = (self.editor.activeTool === 'pan') ? 'select' : 'pan';
        self.editor.setTool(nextTool);
        if (floatPan) floatPan.classList.toggle('is-active', nextTool === 'pan');
        if (btnPanTool) btnPanTool.classList.toggle('is-active', nextTool === 'pan');
      }
      if (btnPanTool) btnPanTool.addEventListener('click', doTogglePan);
      if (floatPan) floatPan.addEventListener('click', doTogglePan);

      var btnDownload2D = document.getElementById('planDownload2DPlanBtn');
      if (btnDownload2D) {
        btnDownload2D.addEventListener('click', function () {
          if (self.editor && typeof self.editor.exportDetailed2DPlan === 'function') {
            self.editor.exportDetailed2DPlan();
          }
        });
      }

      var btnOpenAIDecor = document.getElementById('openAIDecorBtn');
      if (btnOpenAIDecor) {
        btnOpenAIDecor.addEventListener('click', function () {
          self.openAIDecorModal();
        });
      }

      var btnOpenAIDecor3D = document.getElementById('openAIDecor3DBtn');
      if (btnOpenAIDecor3D) {
        btnOpenAIDecor3D.addEventListener('click', function () {
          self.openAIDecorModal();
        });
      }

      var btnClear = document.getElementById('planClear');
      if (btnClear) {
        btnClear.addEventListener('click', function () {
          if (confirm('Are you sure you want to clear the entire floor plan?')) {
            self.project.plan.walls = [];
            self.project.plan.openings = [];
            self.project.plan.rooms = [];
            self.project.plan.furniture = [];
            self.editor.selected = [];
            self.editor.wallChainStart = null;
            self.editor.pushHistory('Clear Plan');
            self.editor.render();
          }
        });
      }

      var btnSample = document.getElementById('planSampleHome');
      if (btnSample) {
        btnSample.addEventListener('click', function () {
          if (confirm('Load sample 2BHK apartment floor plan? This will replace current unsaved walls.')) {
            self.loadSampleHome();
          }
        });
      }

      var btnPlace3D = document.getElementById('placeUnit3DBtn');
      if (btnPlace3D) {
        btnPlace3D.addEventListener('click', function () {
          self.openPlaceUnitModal3D();
        });
      }

      var handleExportSkp = function () {
        self.exportSketchUp();
      };
      var btnExportSkp = document.getElementById('exportSkpBtn');
      if (btnExportSkp) {
        btnExportSkp.addEventListener('click', handleExportSkp);
      }
      var btnExportSkpTop = document.getElementById('exportSkpTopBtn');
      if (btnExportSkpTop) {
        btnExportSkpTop.addEventListener('click', handleExportSkp);
      }

      // 3D Floor Finish Switcher buttons
      var floorGroup = document.getElementById('floorFinishGroup');
      if (floorGroup) {
        var floorBtns = floorGroup.querySelectorAll('button[data-floor]');
        floorBtns.forEach(function (btn) {
          btn.addEventListener('click', function () {
            var rawFloorType = btn.getAttribute('data-floor');
            var floorType = self.normalizeFloorFinishKey(rawFloorType) || 'white_tile';

            var proj = self.project || (self.editor && self.editor.project);
            var activePlan = (proj && proj.plan) ? proj.plan : self.getPlan(proj);
            if (activePlan) {
              if (self.currentIsolatedRoomId && activePlan.rooms) {
                var rMatch = activePlan.rooms.find(function (r) { return r.id === self.currentIsolatedRoomId; });
                if (rMatch) rMatch.floorFinish = floorType;
              } else {
                activePlan.floorFinish = floorType;
                if (activePlan.rooms) {
                  activePlan.rooms.forEach(function (r) {
                    r.floorFinish = floorType;
                  });
                }
              }
              if (typeof self.syncActiveFloorData === 'function') {
                self.syncActiveFloorData();
              }
            }

            if (typeof self.syncFloorFinishUI === 'function') {
              self.syncFloorFinishUI(floorType, { preserveMixedRooms: true });
            } else {
              floorBtns.forEach(function (b) { b.classList.remove('is-on'); });
              btn.classList.add('is-on');
            }

            if (self.archRenderer && typeof self.archRenderer.setFloorMaterial === 'function') {
              self.archRenderer.setFloorMaterial(floorType, self.currentIsolatedRoomId);
            }
            if (window.__cc && window.__cc.gl && typeof window.__cc.gl.setFloorMaterial === 'function') {
              window.__cc.gl.setFloorMaterial(floorType);
            }
            if (self.editor && self.editor.history && typeof Core !== 'undefined' && typeof Core.serializeProject === 'function') {
              if (self.editor.historyIndex < self.editor.history.length - 1) {
                self.editor.history = self.editor.history.slice(0, self.editor.historyIndex + 1);
              }
              self.editor.history.push({
                action: 'Change Floor Finish',
                data: Core.serializeProject(proj || self.editor.project)
              });
              self.editor.historyIndex++;
              if (self.editor.history.length > 30) {
                self.editor.history.shift();
                self.editor.historyIndex--;
              }
            }
            if (typeof self.render3DHome === 'function') {
              self.render3DHome(true);
            }
            if (typeof self.saveToLocalStorage === 'function') {
              self.saveToLocalStorage();
            }
            if (typeof self.queueAutoSave === 'function') {
              self.queueAutoSave(400, 'Change Floor Finish');
            }
            if (typeof window.toast === 'function') {
              window.toast('Floor Finish: ' + (btn.title || floorType));
            }
          });
        });
      }

      // 3D Dado Tile Option Toggle (Backsplash wall tiling)
      var dadoBtn = document.getElementById('toggleDadoTileBtn');
      var dadoStatus = document.getElementById('dadoTileStatus');
      if (dadoBtn) {
        if (window.dadoTileEnabled === undefined) window.dadoTileEnabled = true;
        dadoBtn.addEventListener('click', function () {
          window.dadoTileEnabled = !window.dadoTileEnabled;
          if (dadoStatus) dadoStatus.textContent = window.dadoTileEnabled ? 'ON' : 'OFF';
          dadoBtn.classList.toggle('is-on', window.dadoTileEnabled);
          dadoBtn.style.background = window.dadoTileEnabled ? '#059669' : '#f1f5f9';
          dadoBtn.style.color = window.dadoTileEnabled ? '#ffffff' : '#334155';
          dadoBtn.style.borderColor = window.dadoTileEnabled ? '#047857' : '#cbd5e1';

          if (self.archRenderer) {
            self.archRenderer.dadoTileEnabled = window.dadoTileEnabled;
          }
          if (typeof self.render3DHome === 'function') {
            self.render3DHome(true);
          }
          if (typeof window.toast === 'function') {
            window.toast(window.dadoTileEnabled ? '🧱 Dado Tiles Enabled (Backsplash ON)' : '🧱 Dado Tiles Disabled (Backsplash OFF)');
          }
        });
      }

      // 3D Architectural Ceiling Toggle (ON / OFF)
      var ceilBtn = document.getElementById('toggleCeilingBtn');
      var ceilStatus = document.getElementById('ceilingStatus');
      if (ceilBtn) {
        if (window.ceilingEnabled === undefined) window.ceilingEnabled = false;
        var syncCeilBtn = function () {
          if (ceilStatus) ceilStatus.textContent = window.ceilingEnabled ? 'ON' : 'OFF';
          ceilBtn.classList.toggle('is-on', !!window.ceilingEnabled);
          ceilBtn.style.background = window.ceilingEnabled ? '#059669' : '#f1f5f9';
          ceilBtn.style.color = window.ceilingEnabled ? '#ffffff' : '#334155';
          ceilBtn.style.borderColor = window.ceilingEnabled ? '#047857' : '#cbd5e1';
        };
        syncCeilBtn();
        ceilBtn.addEventListener('click', function () {
          window.ceilingEnabled = !window.ceilingEnabled;
          syncCeilBtn();
          if (self.archRenderer) {
            self.archRenderer.ceilingEnabled = window.ceilingEnabled;
          }
          if (typeof self.render3DHome === 'function') {
            self.render3DHome(true);
          }
          if (typeof window.toast === 'function') {
            window.toast(window.ceilingEnabled ? '🏠 Ceiling Enabled (ON)' : '🏠 Ceiling Disabled (OFF)');
          }
        });
      }

      var dadoStyleSel = document.getElementById('dadoTileStyleSelect');
      if (dadoStyleSel) {
        if (!window.dadoTileStyle) window.dadoTileStyle = 'dado_1';
        dadoStyleSel.value = window.dadoTileStyle;
        dadoStyleSel.addEventListener('change', function () {
          window.dadoTileStyle = dadoStyleSel.value;
          if (self.archRenderer) {
            self.archRenderer.dadoTileStyle = window.dadoTileStyle;
          }
          if (typeof self.render3DHome === 'function') {
            self.render3DHome(true);
          }
          if (typeof window.toast === 'function') {
            var optName = dadoStyleSel.options[dadoStyleSel.selectedIndex].text;
            window.toast('🧱 Dado Tile Pattern: ' + optName);
          }
        });
      }

      // 3D Studio Room Selector
      var studioRoomSel = document.getElementById('studioRoomSelect');
      if (studioRoomSel) {
        studioRoomSel.addEventListener('change', function () {
          var roomId = studioRoomSel.value;
          var p3Sel = document.getElementById('prod3dRoomSelect');
          if (p3Sel) p3Sel.value = roomId;
          self.render3DHome(false, roomId);
          if (typeof window.toast === 'function') {
            var selOpt = studioRoomSel.options[studioRoomSel.selectedIndex];
            window.toast('3D Studio: Viewing ' + (selOpt ? selOpt.textContent : roomId));
          }
        });
      }

      // Sunlight & Spotlight intensity sliders (default manually to -1.5 unless user drags them)
      if (window.sunlightIntensity === undefined) window.sunlightIntensity = -1.5;
      if (window.spotlightIntensity === undefined) window.spotlightIntensity = -1.5;
      var sunSlider = document.getElementById('sunlightSlider');
      var sunLabel = document.getElementById('sunlightValLabel');
      if (sunSlider) {
        sunSlider.value = String(window.sunlightIntensity);
        if (sunLabel) sunLabel.textContent = parseFloat(sunSlider.value !== '' ? sunSlider.value : -1.5).toFixed(1);
        sunSlider.addEventListener('input', function () {
          var v = parseFloat(sunSlider.value);
          if (sunLabel) sunLabel.textContent = v.toFixed(1);
          window.sunlightIntensity = v;
          var gl = window.GL || (window.__cc && window.__cc.gl);
          if (gl && gl.setSunlightIntensity) gl.setSunlightIntensity(v);
          else if (typeof window.setSunlightIntensity === 'function') window.setSunlightIntensity(v);
        });
      }
      var spotSlider = document.getElementById('spotlightSlider');
      var spotLabel = document.getElementById('spotlightValLabel');
      if (spotSlider) {
        spotSlider.value = String(window.spotlightIntensity);
        if (spotLabel) spotLabel.textContent = parseFloat(spotSlider.value !== '' ? spotSlider.value : -1.5).toFixed(1);
        spotSlider.addEventListener('input', function () {
          var v = parseFloat(spotSlider.value);
          if (spotLabel) spotLabel.textContent = v.toFixed(1);
          window.spotlightIntensity = v;
          var gl = window.GL || (window.__cc && window.__cc.gl);
          if (gl && gl.setSpotlightIntensity) gl.setSpotlightIntensity(v);
          else if (typeof window.setSpotlightIntensity === 'function') window.setSpotlightIntensity(v);
        });
      }

      var add3DLightBtn = document.getElementById('add3DLightBtn');
      if (add3DLightBtn) {
        add3DLightBtn.addEventListener('click', function () {
          var targetPlan = (typeof self.getPlan === 'function' ? self.getPlan() : null) ||
            (self.project && self.project.plan) ||
            (self.editor && self.editor.project && self.editor.project.plan);
          if (!targetPlan) return;
          var gl = window.GL || (window.__cc && window.__cc.gl);
          var glTarget = (gl && gl.getTarget) ? gl.getTarget() : null;
          var spawnPos = glTarget ? { x: Math.round(glTarget.x), y: Math.round(glTarget.z) } : { x: 1500, y: 1500 };
          var CoreMod = window.OrbixCore;
          if (!CoreMod || typeof CoreMod.createLightPlacement !== 'function') return;

          // If viewing an isolated room and camera target sits outside its boundary, snap light to room center so it is visible immediately
          if (self.currentIsolatedRoomId && Array.isArray(targetPlan.rooms)) {
            var isoRoom = targetPlan.rooms.find(function (r) { return r && r.id === self.currentIsolatedRoomId; });
            if (isoRoom && Array.isArray(isoRoom.polygon) && isoRoom.polygon.length >= 3) {
              var inPoly = CoreMod.Vec2 && CoreMod.Vec2.pointInPolygon ? CoreMod.Vec2.pointInPolygon(spawnPos, isoRoom.polygon) : true;
              if (!inPoly) {
                var sumX = 0, sumY = 0;
                for (var pi = 0; pi < isoRoom.polygon.length; pi++) {
                  sumX += isoRoom.polygon[pi].x;
                  sumY += isoRoom.polygon[pi].y;
                }
                spawnPos = {
                  x: Math.round(sumX / isoRoom.polygon.length),
                  y: Math.round(sumY / isoRoom.polygon.length)
                };
              }
            }
          }

          var newLight = CoreMod.createLightPlacement({
            type: 'spot',
            pos: spawnPos,
            kelvin: 2700,
            intensity: 1.8
          });
          targetPlan.lights = targetPlan.lights || [];
          targetPlan.lights.push(newLight);
          if (self.editor) {
            window._suppress3DOnChange = true;
            try {
              self.editor.pushHistory('Add Light in 3D');
            } finally {
              window._suppress3DOnChange = false;
            }
            self.editor.selected = [{ type: 'light', id: newLight.id }];
            self.editor.render();
          }
          self.saveToLocalStorage();
          var builtLight = null;
          if (self.archRenderer && self.archRenderer.group && typeof self.archRenderer.addOrUpdateLightMesh === 'function') {
            builtLight = self.archRenderer.addOrUpdateLightMesh(newLight);
            self._3dDirty = false;
            if (gl) {
              if (gl.gizmoSet && builtLight) gl.gizmoSet(builtLight, newLight.id);
              if (gl.invalidateShadows) gl.invalidateShadows();
              if (gl.apply) gl.apply(true);
            }
          } else {
            self._structureDirty = true;
            self._3dDirty = true;
            if (self.render3DHome) self.render3DHome(true);
            var sceneNow = gl && gl.getScene ? gl.getScene() : null;
            if (sceneNow && gl && gl.gizmoSet) {
              var homeNow = sceneNow.getObjectByName('OrbixHome3D');
              if (homeNow) {
                homeNow.traverse(function (o) {
                  if (!builtLight && o.userData && o.userData.isPlacedLight && o.userData.lightId === newLight.id) {
                    builtLight = o;
                  }
                });
              }
              if (builtLight) gl.gizmoSet(builtLight, newLight.id);
            }
          }
          self.renderInspector([{ type: 'light', id: newLight.id }]);
          if (typeof window.toast === 'function') {
            window.toast('💡 Added Architectural Light — drag in 2D/3D or adjust in Inspector');
          }
        });
      }

      // 3D Studio Photorealistic HD Render Button & Mode Selector
      var photoRenderBtn = document.getElementById('photoRenderBtn');
      var photoRenderMenu = document.getElementById('photoRenderMenu');
      var renderAutoPlacementBtn = document.getElementById('renderAutoPlacementBtn');
      var renderCustomViewBtn = document.getElementById('renderCustomViewBtn');
      var photoRenderCaret = document.getElementById('photoRenderCaret');

      function closePhotoRenderMenu() {
        if (photoRenderMenu) {
          photoRenderMenu.classList.remove('is-open');
          photoRenderMenu.style.display = 'none';
        }
        if (photoRenderCaret) photoRenderCaret.style.transform = 'rotate(0deg)';
      }

      if (photoRenderBtn && photoRenderMenu) {
        photoRenderBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          var isOpen = photoRenderMenu.classList.contains('is-open') || photoRenderMenu.style.display === 'block';
          if (isOpen) {
            closePhotoRenderMenu();
          } else {
            photoRenderMenu.classList.add('is-open');
            photoRenderMenu.style.display = 'block';
            if (photoRenderCaret) photoRenderCaret.style.transform = 'rotate(180deg)';
          }
        });

        document.addEventListener('click', function (e) {
          if (!photoRenderMenu.contains(e.target) && e.target !== photoRenderBtn && !photoRenderBtn.contains(e.target)) {
            closePhotoRenderMenu();
          }
        });
      } else if (photoRenderBtn) {
        photoRenderBtn.addEventListener('click', function () {
          self.capturePhotorealisticRender({ mode: 'auto' });
        });
      }

      if (renderAutoPlacementBtn) {
        renderAutoPlacementBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          closePhotoRenderMenu();
          self.capturePhotorealisticRender({ mode: 'auto' });
        });
      }

      if (renderCustomViewBtn) {
        renderCustomViewBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          closePhotoRenderMenu();
          self.capturePhotorealisticRender({ mode: 'custom' });
        });
      }

      var renderEnscape4KBtn = document.getElementById('renderEnscape4KBtn');
      if (renderEnscape4KBtn) {
        renderEnscape4KBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          closePhotoRenderMenu();
          var gl = window.__cc && window.__cc.gl;
          var wasFx = !!(gl && gl.enscapeFX);
          var runCapture = function () {
            self.capturePhotorealisticRender({
              mode: 'custom',
              targetWidth: 3840,
              targetHeight: 2160,
              enscapeFX: true,
              label: 'enscape-4k',
              onDone: function () {
                if (!wasFx && gl && typeof gl.setEnscapeFX === 'function') {
                  gl.setEnscapeFX(false);
                }
              }
            });
          };
          if (!wasFx && gl && typeof gl.setEnscapeFX === 'function') {
            gl.setEnscapeFX(true, runCapture);
          } else {
            runCapture();
          }
        });
      }

      var renderAIRenderBtn = document.getElementById('renderAIRenderBtn');
      if (renderAIRenderBtn) {
        renderAIRenderBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          closePhotoRenderMenu();
          if (typeof self.openAIRenderModal === 'function') {
            self.openAIRenderModal();
          }
        });
      }

      // ══════════ PHOTOREALISTIC RENDERING ENGINE & CLIENT PRESENTATION ══════════
      var modeDesignBtn = document.getElementById('modeDesignBtn');
      var modeRealisticBtn = document.getElementById('modeRealisticBtn');
      var modeUltraBtn = document.getElementById('modeUltraBtn');
      var cpModeDesignBtn = document.getElementById('cpModeDesignBtn');
      var cpModeRealisticBtn = document.getElementById('cpModeRealisticBtn');
      var cpModeUltraBtn = document.getElementById('cpModeUltraBtn');
      var todDayBtn = document.getElementById('todDayBtn');
      var todEveBtn = document.getElementById('todEveBtn');
      var todNightBtn = document.getElementById('todNightBtn');
      var cpHud = document.getElementById('clientPresentationHud');

      function syncRenderModeUI(mode) {
        mode = (mode || 'realistic').toLowerCase();
        if (mode === 'ultra') mode = 'presentation';

        [modeDesignBtn, modeRealisticBtn, modeUltraBtn, cpModeDesignBtn, cpModeRealisticBtn, cpModeUltraBtn].forEach(function (btn) {
          if (btn) btn.classList.remove('is-on');
        });

        if (mode === 'design') {
          if (modeDesignBtn) modeDesignBtn.classList.add('is-on');
          if (cpModeDesignBtn) cpModeDesignBtn.classList.add('is-on');
        } else if (mode === 'presentation') {
          if (modeUltraBtn) modeUltraBtn.classList.add('is-on');
          if (cpModeUltraBtn) cpModeUltraBtn.classList.add('is-on');
        } else {
          // realistic
          if (modeRealisticBtn) modeRealisticBtn.classList.add('is-on');
          if (cpModeRealisticBtn) cpModeRealisticBtn.classList.add('is-on');
        }
      }

      function setRenderMode(mode) {
        mode = (mode || 'realistic').toLowerCase();
        if (mode === 'ultra') mode = 'presentation';
        var gl = window.GL || (window.__cc && window.__cc.gl);
        if (gl && gl.setRenderMode) gl.setRenderMode(mode);
        else if (typeof window.setRenderMode === 'function') window.setRenderMode(mode);
        syncRenderModeUI(mode);

        if (mode === 'presentation') {
          openClientPresentation();
          if (typeof window.toast === 'function') {
            window.toast('🌟 Client Ultra Mode: High-res PCF soft shadow maps (4096×4096), ACES Filmic (1.12), panoramic view & HUD');
          }
        } else if (mode === 'design') {
          var viewDesign = document.getElementById('view-design');
          if (viewDesign && viewDesign.classList.contains('present')) {
            closeClientPresentation();
          }
          if (typeof window.toast === 'function') {
            window.toast('⚡ Design Mode: Lightweight standard materials, shadows disabled, maximum 60 FPS');
          }
        } else {
          // realistic
          if (typeof window.toast === 'function') {
            window.toast('✨ Realistic Mode: Real-time PBR preview, MeshPhysicalMaterial, PCF soft contact shadows & HDRI reflections');
          }
        }
      }

      if (modeDesignBtn) {
        modeDesignBtn.addEventListener('click', function () { setRenderMode('design'); });
      }
      if (cpModeDesignBtn) {
        cpModeDesignBtn.addEventListener('click', function () { setRenderMode('design'); });
      }

      if (modeRealisticBtn) {
        modeRealisticBtn.addEventListener('click', function () { setRenderMode('realistic'); });
      }
      if (cpModeRealisticBtn) {
        cpModeRealisticBtn.addEventListener('click', function () { setRenderMode('realistic'); });
      }

      if (modeUltraBtn) {
        modeUltraBtn.addEventListener('click', function () { setRenderMode('presentation'); });
      }
      if (cpModeUltraBtn) {
        cpModeUltraBtn.addEventListener('click', function () { setRenderMode('presentation'); });
      }

      function syncTimeOfDayUI(tod) {
        [todDayBtn, todEveBtn, todNightBtn].forEach(function (btn) {
          if (btn) btn.classList.remove('is-on');
        });
        var cpDay = document.getElementById('cpTodDayBtn');
        var cpEve = document.getElementById('cpTodEveBtn');
        var cpNight = document.getElementById('cpTodNightBtn');
        [cpDay, cpEve, cpNight].forEach(function (btn) {
          if (btn) btn.classList.remove('is-on');
        });

        if (tod === 'evening') {
          if (todEveBtn) todEveBtn.classList.add('is-on');
          if (cpEve) cpEve.classList.add('is-on');
        } else if (tod === 'night') {
          if (todNightBtn) todNightBtn.classList.add('is-on');
          if (cpNight) cpNight.classList.add('is-on');
        } else {
          if (todDayBtn) todDayBtn.classList.add('is-on');
          if (cpDay) cpDay.classList.add('is-on');
        }
      }

      function setTimeOfDay(tod) {
        var gl = window.GL || (window.__cc && window.__cc.gl);
        if (gl && gl.setTimeOfDay) gl.setTimeOfDay(tod);
        else if (typeof window.setTimeOfDay === 'function') window.setTimeOfDay(tod);
        syncTimeOfDayUI(tod);
      }

      if (todDayBtn) todDayBtn.addEventListener('click', function () { setTimeOfDay('day'); });
      if (todEveBtn) todEveBtn.addEventListener('click', function () { setTimeOfDay('evening'); });
      if (todNightBtn) todNightBtn.addEventListener('click', function () { setTimeOfDay('night'); });

      var enscapeFxBtn = document.getElementById('enscapeFxBtn');
      if (enscapeFxBtn) {
        enscapeFxBtn.addEventListener('click', function () {
          var gl = window.GL || (window.__cc && window.__cc.gl);
          if (!gl || typeof gl.setEnscapeFX !== 'function') return;
          var nextOn = !gl.enscapeFX;
          enscapeFxBtn.classList.toggle('is-on', nextOn);
          enscapeFxBtn.setAttribute('aria-pressed', nextOn ? 'true' : 'false');
          if (typeof window.toast === 'function') {
            window.toast(nextOn ? '✨ Enabling Enscape FX (SSAO + Soft Bloom + SMAA)...' : '⚡ Enscape FX disabled');
          }
          gl.setEnscapeFX(nextOn, function (active) {
            enscapeFxBtn.classList.toggle('is-on', !!active);
            enscapeFxBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
          });
        });
      }

      // Client Presentation Open / Close
      function openClientPresentation() {
        var viewDesign = document.getElementById('view-design');
        if (viewDesign) viewDesign.classList.add('present');
        if (cpHud) cpHud.style.display = 'flex';
        var cpHudTitle = document.getElementById('cpHudTitle');
        if (cpHudTitle && self.project && self.project.meta) {
          cpHudTitle.textContent = (self.project.meta.title || 'Modular Cupboard Design') + (self.project.meta.clientName ? ' — ' + self.project.meta.clientName : '');
        }
        var pBtn = document.getElementById('presentBtn');
        if (pBtn) {
          pBtn.textContent = 'Exit present';
          pBtn.setAttribute('aria-pressed', 'true');
        }
        syncRenderModeUI('presentation');
        var gl = window.GL || (window.__cc && window.__cc.gl);
        if (gl && gl.setRenderMode) gl.setRenderMode('presentation');
        if (gl && gl.apply) gl.apply(true);
      }

      function closeClientPresentation() {
        var viewDesign = document.getElementById('view-design');
        if (viewDesign) viewDesign.classList.remove('present');
        if (cpHud) cpHud.style.display = 'none';
        var pBtn = document.getElementById('presentBtn');
        if (pBtn) {
          pBtn.textContent = '⛶ Present';
          pBtn.setAttribute('aria-pressed', 'false');
        }
        var currentMode = (window.orbixRenderMode === 'design') ? 'design' : 'realistic';
        syncRenderModeUI(currentMode);
        var gl = window.GL || (window.__cc && window.__cc.gl);
        if (gl && gl.setRenderMode) gl.setRenderMode(currentMode);
        if (gl && gl.apply) gl.apply(true);
      }

      var presentBtn = document.getElementById('presentBtn');
      if (presentBtn) {
        presentBtn.addEventListener('click', function () {
          var viewDesign = document.getElementById('view-design');
          var isPresenting = viewDesign && viewDesign.classList.contains('present');
          if (isPresenting) {
            openClientPresentation();
          } else {
            closeClientPresentation();
          }
        });
      }

      var cpExitBtn = document.getElementById('cpExitBtn');
      if (cpExitBtn) {
        cpExitBtn.addEventListener('click', function () {
          closeClientPresentation();
        });
      }

      var cpFsToggleBtn = document.getElementById('cpFsToggleBtn');
      if (cpFsToggleBtn) {
        cpFsToggleBtn.addEventListener('click', function () {
          if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(function () { });
            cpFsToggleBtn.textContent = '✕ Windowed';
          } else {
            if (document.exitFullscreen) document.exitFullscreen();
            cpFsToggleBtn.textContent = '⛶ Fullscreen';
          }
        });
      }

      // HUD Camera Presets
      var cpCamBtns = document.querySelectorAll('#clientPresentationHud [data-cam]');
      cpCamBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          cpCamBtns.forEach(function (b) { b.classList.remove('is-on'); });
          btn.classList.add('is-on');
          var camPreset = btn.getAttribute('data-cam');
          var gl = window.GL || (window.__cc && window.__cc.gl);
          if (gl && gl.setCameraPreset) gl.setCameraPreset(camPreset);
          else if (typeof window.setCameraPreset === 'function') window.setCameraPreset(camPreset);
        });
      });

      // HUD Atmosphere (Time of Day)
      var cpHudTodBtns = document.querySelectorAll('#clientPresentationHud [data-tod]');
      cpHudTodBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var tod = btn.getAttribute('data-tod');
          setTimeOfDay(tod);
        });
      });

      // HUD Material Comparison (Option A vs Option B)
      var cpOptABtn = document.getElementById('cpOptABtn');
      var cpOptBBtn = document.getElementById('cpOptBBtn');
      if (cpOptABtn && cpOptBBtn) {
        cpOptABtn.addEventListener('click', function () {
          cpOptABtn.classList.add('is-on');
          cpOptBBtn.classList.remove('is-on');
          var gl = window.GL || (window.__cc && window.__cc.gl);
          if (gl && gl.applyMaterialComparison) gl.applyMaterialComparison('A');
          else if (typeof window.applyMaterialComparison === 'function') window.applyMaterialComparison('A');
          if (typeof window.toast === 'function') window.toast('Switched to Finish Option A (Current)');
        });

        cpOptBBtn.addEventListener('click', function () {
          cpOptBBtn.classList.add('is-on');
          cpOptABtn.classList.remove('is-on');
          var gl = window.GL || (window.__cc && window.__cc.gl);
          if (gl && gl.applyMaterialComparison) gl.applyMaterialComparison('B');
          else if (typeof window.applyMaterialComparison === 'function') window.applyMaterialComparison('B');
          if (typeof window.toast === 'function') window.toast('Switched to Finish Option B (Luxury Compare)');
        });
      }

      // 4K Ultra Render Export from HUD
      var cpExport4KBtn = document.getElementById('cpExport4KBtn');
      if (cpExport4KBtn) {
        cpExport4KBtn.addEventListener('click', function () {
          self.capturePhotorealisticRender({ mode: 'custom', targetWidth: 3840, targetHeight: 2160, label: '4k_ultra' });
        });
      }

      // Blender Cycles 4K Raytracing Exporter & Cloud Raytracing
      var cpCloudRenderBtn = document.getElementById('cpCloudRenderBtn');
      if (cpCloudRenderBtn) {
        cpCloudRenderBtn.addEventListener('click', function () {
          var modal = document.getElementById('cloudRenderModal');
          if (modal) modal.style.display = 'flex';
        });
      }

      var cpExportCyclesBtn = document.getElementById('cpExportCyclesBtn');
      if (cpExportCyclesBtn) {
        cpExportCyclesBtn.addEventListener('click', function () {
          self.exportCycles();
        });
      }

      var btnExportJson = document.getElementById('planExportJson');
      if (btnExportJson) {
        btnExportJson.addEventListener('click', function () {
          var str = Core.serializeProject(self.project);
          var blob = new Blob([str], { type: 'application/json' });
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = (self.project.meta.title || 'orbix-home').toLowerCase().replace(/\s+/g, '-') + '.orbix.json';
          a.click();
        });
      }

      var btnImportJson = document.getElementById('planImportJson');
      var fileIn = document.getElementById('planFileInput');
      if (btnImportJson && fileIn) {
        btnImportJson.addEventListener('click', function () { fileIn.click(); });
        fileIn.addEventListener('change', function () {
          var file = fileIn.files[0];
          if (!file) return;
          var reader = new FileReader();
          reader.onload = function (e) {
            try {
              self.project = Core.deserializeProject(e.target.result);
              self.editor.project = self.project;
              self.editor.selected = [];
              self.editor.wallChainStart = null;
              Core.detectRooms(self.project);
              self.editor.pushHistory('Import Project');
              self.editor.zoomFit();
              self.updateUI();
              self.renderBOQ();
            } catch (err) {
              alert('Error reading project file: ' + err.message);
            }
          };
          reader.readAsText(file);
          fileIn.value = '';
        });
      }

      var btnView3D = document.getElementById('planView3D');
      if (btnView3D) {
        btnView3D.addEventListener('click', function () {
          var vtab3D = document.querySelector('.vtab[data-view="design"]');
          if (vtab3D) vtab3D.click();
        });
      }

      // Presets change
      var wallThickSel = document.getElementById('planWallThickness');
      if (wallThickSel) {
        wallThickSel.addEventListener('change', function () {
          self.editor.wallPreset.thickness = parseFloat(wallThickSel.value);
        });
      }

      var doorWidthSel = document.getElementById('planDoorWidth');
      if (doorWidthSel) {
        doorWidthSel.addEventListener('change', function () {
          self.editor.doorPreset.width = parseFloat(doorWidthSel.value);
        });
      }

      var windowWidthSel = document.getElementById('planWindowWidth');
      if (windowWidthSel) {
        windowWidthSel.addEventListener('change', function () {
          self.editor.windowPreset.width = parseFloat(windowWidthSel.value);
        });
      }

      var furnSel = document.getElementById('planFurnSelect');
      function syncFurnDropdown() {
        if (!furnSel || !Core.FURNITURE_CATALOG) return;
        var currentVal = furnSel.value;
        furnSel.innerHTML = '';

        var group = document.createElement('optgroup');
        group.label = 'Cookscape Modular Units (' + Core.FURNITURE_CATALOG.length + ' Units)';

        for (var i = 0; i < Core.FURNITURE_CATALOG.length; i++) {
          var item = Core.FURNITURE_CATALOG[i];
          var opt = document.createElement('option');
          opt.value = item.id;
          var dimsText = item.dimensions ? (' (' + item.dimensions.W + '×' + item.dimensions.H + ')') : '';
          opt.textContent = (item.icon ? item.icon + ' ' : '') + item.name + dimsText;
          group.appendChild(opt);
        }
        furnSel.appendChild(group);

        if (currentVal && furnSel.querySelector('option[value="' + currentVal + '"]')) {
          furnSel.value = currentVal;
        } else if (furnSel.options.length > 0) {
          furnSel.selectedIndex = 0;
        }
      }

      syncFurnDropdown();
      self.initFurnitureCatalogModal();
      if (typeof self.initDecorModal === 'function') self.initDecorModal();
      if (typeof self.initAIDecorModal === 'function') self.initAIDecorModal();
      if (typeof self.initAIRenderModal === 'function') self.initAIRenderModal();
      if (typeof self.initCloudRenderModal === 'function') self.initCloudRenderModal();
      if (typeof self.initFurnishUI === 'function') self.initFurnishUI();

      if (furnSel && Core.FURNITURE_CATALOG) {
        furnSel.addEventListener('change', function () {
          var fId = furnSel.value;
          for (var i = 0; i < Core.FURNITURE_CATALOG.length; i++) {
            if (Core.FURNITURE_CATALOG[i].id === fId) {
              self.editor.furniturePreset = Core.FURNITURE_CATALOG[i];
              var imgEl = document.getElementById('planFurnActiveImg');
              var nameEl = document.getElementById('planFurnActiveName');
              var dimsEl = document.getElementById('planFurnActiveDims');
              var catEl = document.getElementById('planFurnActiveCat');
              if (imgEl) imgEl.src = Core.getUnitIcon ? Core.getUnitIcon(Core.FURNITURE_CATALOG[i]) : 'icon-cookscape-unit.png';
              if (nameEl) nameEl.textContent = Core.FURNITURE_CATALOG[i].name;
              if (dimsEl && Core.FURNITURE_CATALOG[i].dimensions) dimsEl.textContent = Core.FURNITURE_CATALOG[i].dimensions.W + '×' + Core.FURNITURE_CATALOG[i].dimensions.H;
              if (catEl) catEl.textContent = 'Cookscape Units';
              break;
            }
          }
          var fBtn = document.querySelector('.plan-tool-btn[data-tool="furniture"]');
          if (fBtn) fBtn.click();
        });
      }

      var importUnitsBtn = document.getElementById('planImportUnitsBtn');
      var unitsCsvInput = document.getElementById('planUnitsCsvInput');
      if (importUnitsBtn && unitsCsvInput) {
        importUnitsBtn.addEventListener('click', function () {
          unitsCsvInput.click();
        });
        unitsCsvInput.addEventListener('change', function (e) {
          var file = e.target.files && e.target.files[0];
          if (!file) return;
          var reader = new FileReader();
          reader.onload = function (ev) {
            try {
              var res = Core.importUnitsFromCSV(ev.target.result);
              syncFurnDropdown();
              if (res.items.length > 0) {
                furnSel.value = res.items[0].id;
                self.editor.furniturePreset = res.items[0];
              }
              alert('Successfully imported ' + res.added + ' modular units from CSV into catalog!');
            } catch (err) {
              alert('Error importing CSV: ' + err.message);
            }
          };
          reader.readAsText(file);
          unitsCsvInput.value = '';
        });
      }

      // ── Four Snap Modes Toggle: Auto ➔ Wall Only ➔ Adjacent Unit ➔ Free ──
      var btnSnapToggle = document.getElementById('planSnapToggleBtn');
      var wallOffsetWrap = document.getElementById('wallOffsetWrapper');
      var wallOffsetInput = document.getElementById('planWallOffsetInput');

      function updateSnapButtonUI(mode) {
        if (!btnSnapToggle) return;
        if (mode === 'wall') {
          btnSnapToggle.innerHTML = '🧱 Snap: Wall Only';
          btnSnapToggle.style.color = '#0284c7';
          btnSnapToggle.style.borderColor = '#0284c7';
          btnSnapToggle.style.background = '#e0f2fe';
          if (wallOffsetWrap) wallOffsetWrap.style.display = 'inline-flex';
        } else if (mode === 'adjacent') {
          btnSnapToggle.innerHTML = '🪵 Snap: Adjacent';
          btnSnapToggle.style.color = '#15803d';
          btnSnapToggle.style.borderColor = '#16a34a';
          btnSnapToggle.style.background = '#dcfce7';
          if (wallOffsetWrap) wallOffsetWrap.style.display = 'none';
        } else if (mode === 'free') {
          btnSnapToggle.innerHTML = '🔓 Snap: Free';
          btnSnapToggle.style.color = '#b45309';
          btnSnapToggle.style.borderColor = '#d97706';
          btnSnapToggle.style.background = '#fef3c7';
          if (wallOffsetWrap) wallOffsetWrap.style.display = 'none';
        } else {
          btnSnapToggle.innerHTML = '🧲 Snap: Auto';
          btnSnapToggle.style.color = '#0369a1';
          btnSnapToggle.style.borderColor = '#0284c7';
          btnSnapToggle.style.background = '#f0f9ff';
          if (wallOffsetWrap) wallOffsetWrap.style.display = 'none';
        }
      }

      if (self.editor) {
        self.editor.furnitureSnapMode = 'free';
        self.editor.forceFreePlacement = true;
      }
      updateSnapButtonUI('free');

      if (btnSnapToggle) {
        btnSnapToggle.addEventListener('click', function () {
          var modes = ['free', 'auto', 'wall', 'adjacent'];
          var curIdx = modes.indexOf(self.editor.furnitureSnapMode || 'free');
          var nextMode = modes[(curIdx + 1) % modes.length];
          self.editor.setFurnitureSnapMode(nextMode);
          updateSnapButtonUI(nextMode);
        });
      }

      if (wallOffsetInput) {
        wallOffsetInput.addEventListener('input', function () {
          self.editor.setWallOffsetMm(wallOffsetInput.value);
        });
      }

      // ── Place Next Rapid Runs Toggle ──
      var btnPlaceNext = document.getElementById('planPlaceNextBtn');
      if (btnPlaceNext) {
        btnPlaceNext.addEventListener('click', function () {
          var on = self.editor.togglePlaceNextMode();
          btnPlaceNext.style.background = on ? '#dcfce7' : '';
          btnPlaceNext.style.color = on ? '#15803d' : '';
          btnPlaceNext.style.borderColor = on ? '#16a34a' : '';
        });
      }

      // ── 2D Unit System Switch (mm ⇄ ft & in) ──
      var btnUnitToggle = document.getElementById('planUnitToggleBtn');
      if (btnUnitToggle) {
        btnUnitToggle.addEventListener('click', function () {
          if (self.editor.unitSystem === 'mm') {
            self.editor.unitSystem = 'imperial';
            btnUnitToggle.innerHTML = '📐 Unit: ft & in';
            btnUnitToggle.style.color = '#0284c7';
            btnUnitToggle.style.borderColor = '#0284c7';
          } else {
            self.editor.unitSystem = 'mm';
            btnUnitToggle.innerHTML = '📐 Unit: mm';
            btnUnitToggle.style.color = '#1B4F72';
            btnUnitToggle.style.borderColor = '#1B4F72';
          }
          self.editor.render();
          self.renderInspector(self.editor.selected);
        });
      }

      // ── Import Floor Plan Image Underlay ──
      var btnImportImg = document.getElementById('planImportImageBtn');
      var planImgInput = document.getElementById('planImageFileInput');
      if (btnImportImg && planImgInput) {
        btnImportImg.addEventListener('click', function () {
          planImgInput.click();
        });
        planImgInput.addEventListener('change', function (e) {
          var file = e.target.files && e.target.files[0];
          if (!file) return;
          var reader = new FileReader();
          reader.onload = function (ev) {
            var dataUrl = ev.target.result;
            var img = new Image();
            img.onload = function () {
              self.editor.underlay.img = img;
              self.editor.underlay.dataUrl = dataUrl;
              self.editor.underlay.width = img.naturalWidth;
              self.editor.underlay.height = img.naturalHeight;
              self.editor.underlay.scale = 10; // Default: 10 mm per pixel (1000px = 10m)
              self.editor.underlay.x = 0;
              self.editor.underlay.y = 0;
              self.editor.underlay.visible = true;
              self.editor.underlay.opacity = 0.45;
              self.editor.underlay.calibPoints = [];

              self.persistUnderlay();

              var controls = document.getElementById('planUnderlayControls');
              if (controls) controls.style.display = 'inline-flex';

              var opSlider = document.getElementById('planUnderlayOpacity');
              if (opSlider) opSlider.value = '0.45';

              self.editor.zoomFit();
              self.editor.render();
            };
            img.src = dataUrl;
          };
          reader.readAsDataURL(file);
          planImgInput.value = '';
        });
      }

      // ── Underlay Controls (Move Blueprint, Calibrate, Opacity, Toggle, Remove) ──
      var btnMoveUnderlay = document.getElementById('planMoveUnderlayBtn');
      if (btnMoveUnderlay) {
        btnMoveUnderlay.addEventListener('click', function () {
          if (!self.editor.underlay || !self.editor.underlay.img) {
            alert('Please import a blueprint image first (click 🖼️ Import Blueprint).');
            return;
          }
          var isMoving = (self.editor.activeTool === 'move_underlay');
          if (isMoving) {
            self.editor.setTool('select');
            btnMoveUnderlay.classList.remove('is-active');
            btnMoveUnderlay.style.background = '';
            btnMoveUnderlay.style.color = '';
            self.persistUnderlay();
          } else {
            self.editor.setTool('move_underlay');
            var allToolBtns = document.querySelectorAll('.plan-tool-btn');
            allToolBtns.forEach(function (b) { b.classList.remove('is-active'); });
            btnMoveUnderlay.classList.add('is-active');
            btnMoveUnderlay.style.background = '#059669';
            btnMoveUnderlay.style.color = '#ffffff';
          }
          self.editor.render();
        });
      }

      var btnCalib = document.getElementById('planCalibrateScaleBtn');
      if (btnCalib) {
        btnCalib.addEventListener('click', function () {
          if (!self.editor.underlay || !self.editor.underlay.img) {
            alert('Please import a floor plan image first before calibrating.');
            return;
          }
          self.editor.activeTool = 'calibrate';
          self.editor.underlay.calibPoints = [];
          var toolBtns = document.querySelectorAll('.plan-tool-btn');
          toolBtns.forEach(function (b) { b.classList.remove('is-active'); });
          btnCalib.classList.add('is-active');
          self.editor.render();
        });
      }

      var opSlider = document.getElementById('planUnderlayOpacity');
      if (opSlider) {
        opSlider.addEventListener('input', function (e) {
          if (self.editor.underlay) {
            self.editor.underlay.opacity = parseFloat(e.target.value);
            self.persistUnderlay();
            self.editor.render();
          }
        });
      }

      var btnToggleUnderlay = document.getElementById('planToggleUnderlayBtn');
      if (btnToggleUnderlay) {
        btnToggleUnderlay.addEventListener('click', function () {
          if (self.editor.underlay) {
            self.editor.underlay.visible = !self.editor.underlay.visible;
            btnToggleUnderlay.textContent = self.editor.underlay.visible ? '👁 Show' : '👁‍🗨 Hide';
            self.persistUnderlay();
            self.editor.render();
          }
        });
      }

      var btnRemoveUnderlay = document.getElementById('planRemoveUnderlayBtn');
      if (btnRemoveUnderlay) {
        btnRemoveUnderlay.addEventListener('click', function () {
          if (confirm('Remove the imported floor plan background image?')) {
            if (self.editor.underlay) {
              self.editor.underlay.img = null;
              self.editor.underlay.dataUrl = null;
              self.editor.underlay.calibPoints = [];
            }
            if (self.editor.activeTool === 'calibrate') {
              self.editor.activeTool = 'select';
              var selBtn = document.querySelector('.plan-tool-btn[data-tool="select"]');
              if (selBtn) {
                document.querySelectorAll('.plan-tool-btn').forEach(function (b) { b.classList.remove('is-active'); });
                selBtn.classList.add('is-active');
              }
            }
            self.persistUnderlay();
            var controls = document.getElementById('planUnderlayControls');
            if (controls) controls.style.display = 'none';
            self.editor.render();
          }
        });
      }

      // ── Calibrate Scale Modal Form Submission ──
      var calibForm = document.getElementById('calibrateScaleForm');
      if (calibForm) {
        calibForm.addEventListener('submit', function (e) {
          e.preventDefault();
          var input = document.getElementById('calibrateRealDistInput');
          var realMm = self.editor.parseDimInput(input.value);
          var pxSpan = document.getElementById('calibratePixelDistSpan');
          var pixelDist = parseFloat(pxSpan ? pxSpan.textContent : '0');

          if (realMm > 50 && pixelDist > 0) {
            var newScale = realMm / pixelDist;
            self.editor.underlay.scale = newScale;
            self.persistUnderlay();
            self.closeCalibrateModal();
            self.editor.zoomFit();
            self.editor.render();
          } else {
            alert('Please enter a valid real dimension (e.g. 3000 mm or 10\').');
          }
        });
      }

      var closeCalibBtn = document.getElementById('closeCalibrateScaleModal');
      var cancelCalibBtn = document.getElementById('cancelCalibrateScaleBtn');
      if (closeCalibBtn) closeCalibBtn.addEventListener('click', function () { self.closeCalibrateModal(); });
      if (cancelCalibBtn) cancelCalibBtn.addEventListener('click', function () { self.closeCalibrateModal(); });
    },

    openCalibrateModal: function (pixelDist, worldDist) {
      var modal = document.getElementById('modalCalibrateScale');
      if (!modal) return;
      var pxSpan = document.getElementById('calibratePixelDistSpan');
      if (pxSpan) pxSpan.textContent = pixelDist;
      var worldSpan = document.getElementById('calibrateCurrentWorldDistSpan');
      if (worldSpan) worldSpan.textContent = this.editor.formatDim(worldDist);

      var input = document.getElementById('calibrateRealDistInput');
      if (input) {
        input.value = this.editor.unitSystem === 'imperial' ? '10\'' : Math.round(worldDist || 3000);
        setTimeout(function () { input.select(); }, 50);
      }
      modal.classList.add('is-open');
    },

    closeCalibrateModal: function () {
      var modal = document.getElementById('modalCalibrateScale');
      if (modal) modal.classList.remove('is-open');
      if (this.editor.activeTool === 'calibrate') {
        this.editor.activeTool = 'select';
        if (this.editor.underlay) this.editor.underlay.calibPoints = [];
        var selBtn = document.querySelector('.plan-tool-btn[data-tool="select"]');
        if (selBtn) {
          document.querySelectorAll('.plan-tool-btn').forEach(function (b) { b.classList.remove('is-active'); });
          selBtn.classList.add('is-active');
        }
        this.editor.render();
      }
    },

    loadSampleHome: function () {
      var p = Core.createProject('Modern 2BHK Apartment');
      // Living Room: 5000 x 4000
      var w1 = Core.createWall({ start: { x: 0, y: 0 }, end: { x: 5000, y: 0 }, thickness: 200 });
      var w2 = Core.createWall({ start: { x: 5000, y: 0 }, end: { x: 5000, y: 4000 }, thickness: 200 });
      var w3 = Core.createWall({ start: { x: 5000, y: 4000 }, end: { x: 0, y: 4000 }, thickness: 150 });
      var w4 = Core.createWall({ start: { x: 0, y: 4000 }, end: { x: 0, y: 0 }, thickness: 200 });

      // Master Bedroom: 4200 x 4000 (adjacent right)
      var w5 = Core.createWall({ start: { x: 5000, y: 0 }, end: { x: 9200, y: 0 }, thickness: 200 });
      var w6 = Core.createWall({ start: { x: 9200, y: 0 }, end: { x: 9200, y: 4000 }, thickness: 200 });
      var w7 = Core.createWall({ start: { x: 9200, y: 4000 }, end: { x: 5000, y: 4000 }, thickness: 200 });

      // Modular Kitchen: 3500 x 3000 (below living)
      var w8 = Core.createWall({ start: { x: 0, y: 4000 }, end: { x: 0, y: 7000 }, thickness: 200 });
      var w9 = Core.createWall({ start: { x: 0, y: 7000 }, end: { x: 3500, y: 7000 }, thickness: 200 });
      var w10 = Core.createWall({ start: { x: 3500, y: 7000 }, end: { x: 3500, y: 4000 }, thickness: 150 });

      p.plan.walls = [w1, w2, w3, w4, w5, w6, w7, w8, w9, w10];

      // Main Entrance Door (w1)
      p.plan.openings.push(Core.createOpening({
        type: 'door', wallId: w1.id, offset: 1200, width: 1000, height: 2100, label: 'Main Door'
      }));

      // Bedroom Door (w2)
      p.plan.openings.push(Core.createOpening({
        type: 'door', wallId: w2.id, offset: 1500, width: 900, height: 2100, label: 'Bed Door'
      }));

      // Bedroom Window (w6)
      p.plan.openings.push(Core.createOpening({
        type: 'window', wallId: w6.id, offset: 2000, width: 1500, height: 1400, label: 'Bed Window'
      }));

      // Kitchen Window (w9)
      p.plan.openings.push(Core.createOpening({
        type: 'window', wallId: w9.id, offset: 1800, width: 1200, height: 1000, label: 'Kitchen Window'
      }));

      p.meta = {
        title: 'Residential Interior Estimation',
        clientName: 'Aravind K.',
        phone: '+91 98450 12345',
        email: 'aravind@example.com',
        siteAddress: 'Flat 402, Skyline Residency, Bangalore',
        quoteId: 'ORB-2026-089',
        designerName: 'Studio@IB',
        dateCreated: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
        validUntil: new Date(Date.now() + 30 * 86400000).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
        status: 'approved'
      };

      var defaultMats = {
        shutter: { material: 'HDHMR_18MM', finish: 'MDF 7707' },
        carcass: { material: 'BWP_18MM', finish: 'MDF 6601' }
      };

      // 1. Master Bedroom Wardrobe (1800 x 2100 x 600 mm)
      p.plan.furniture.push(Core.createFurniturePlacement({
        name: 'Master Bed 3-Door Wardrobe',
        category: 'wardrobe',
        pos: { x: 7000, y: 500 },
        dimensions: { W: 1800, H: 2100, D: 600 },
        unitConfig: { shutterCol: 'MDF 7707', carcass: 'MDF 6601', shutters: 3 },
        materials: defaultMats
      }));

      // 2. Living Room TV Media Wall (2400 x 1800 x 400 mm)
      p.plan.furniture.push(Core.createFurniturePlacement({
        name: 'Living TV Entertainment Unit',
        category: 'tv_unit',
        pos: { x: 2500, y: 3600 },
        dimensions: { W: 2400, H: 1800, D: 400 },
        unitConfig: { shutterCol: 'MDF 7707', carcass: 'MDF 6601' },
        materials: defaultMats
      }));

      // 3. Kitchen Base & Wall Modular Runs
      p.plan.furniture.push(Core.createFurniturePlacement({
        name: 'Kitchen L-Run Base Cabinets',
        category: 'kitchen_base',
        pos: { x: 1800, y: 6600 },
        dimensions: { W: 3000, H: 850, D: 600 },
        unitConfig: { shutterCol: 'MDF 7707', carcass: 'MDF 6601' },
        materials: defaultMats
      }));

      p.plan.furniture.push(Core.createFurniturePlacement({
        name: 'Kitchen Wall Cabinets',
        category: 'kitchen_wall',
        pos: { x: 1800, y: 6600 },
        dimensions: { W: 3000, H: 700, D: 350 },
        unitConfig: { shutterCol: 'MDF 7707', carcass: 'MDF 6601' },
        materials: defaultMats
      }));

      // 4. Kitchen FM 60 Modular Base Unit
      p.plan.furniture.push(Core.createFurniturePlacement({
        id: 'fm-60',
        name: 'FM 60',
        category: 'kitchen_base',
        modelType: 'kitchen_fm',
        refCode: 'fm-60',
        pos: { x: 2400, y: 6600 },
        dimensions: { W: 600, H: 700, D: 550 },
        unitConfig: { shutterCol: 'MDF 7707', carcass: 'MDF 6601', shutters: 1, handle: 'gprof' },
        materials: {
          shutter: { material: 'HDHMR_18MM', finish: 'MDF 7707' },
          carcass: { material: 'BWP_18MM', finish: 'MDF 6601' }
        }
      }));

      Core.detectRooms(p);
      if (p.plan.rooms[0]) p.plan.rooms[0].name = 'Living Room';
      if (p.plan.rooms[1]) p.plan.rooms[1].name = 'Master Bedroom';
      if (p.plan.rooms[2]) p.plan.rooms[2].name = 'Modular Kitchen';

      this.project = p;
      this.editor.project = p;
      this.editor.pushHistory('Sample 2BHK Home');
      this.editor.zoomFit();
      this.updateUI();
      this.renderBOQ();
    },

    updateUI: function () {
      var rooms = this.project.plan.rooms || [];
      var totalAreaSqFt = 0;
      var totalAreaSqM = 0;
      for (var r = 0; r < rooms.length; r++) {
        totalAreaSqFt += rooms[r].areaSqFt;
        totalAreaSqM += rooms[r].areaSqM;
      }

      var statEl = document.getElementById('planStats');
      if (statEl) {
        statEl.innerHTML = '<b>' + rooms.length + '</b> Rooms &nbsp;·&nbsp; <b>' +
          Math.round(totalAreaSqFt) + '</b> sq ft (' + totalAreaSqM.toFixed(1) + ' m²) &nbsp;·&nbsp; <b>' +
          this.project.plan.walls.length + '</b> Walls &nbsp;·&nbsp; <b>' +
          (this.project.plan.furniture || []).length + '</b> Modular Units';
      }

      // Update Live Cost Header Badge
      var quote = Core.generateFullQuotation(this.project);
      var badge = document.getElementById('liveQuotationBadge');
      if (badge) {
        badge.innerHTML = '<span class="badge-label">Estimated Total:</span> <span class="badge-amount">' +
          quote.currencySymbol + ' ' + quote.grandTotal.toLocaleString('en-IN') + '</span>';
      }

      this.update3DStudioRoomOptions();
      this.updateProjectDetailsBadges();
    },

    updateProjectDetailsBadges: function () {
      var proj = this.project || (this.editor && this.editor.project);
      var meta = (proj && proj.meta) || {};
      var plan = (proj && proj.plan) || {};
      var rooms = plan.rooms || [];
      var units = plan.furniture || [];
      var activeProj = null;
      if (window.OrbixProjects && window.OrbixProjects.activeProjectId && Array.isArray(window.OrbixProjects.projects)) {
        activeProj = window.OrbixProjects.projects.find(function (p) {
          return String(p.id) === String(window.OrbixProjects.activeProjectId);
        });
      }
      var title = (activeProj && (activeProj.title || activeProj.name)) || meta.title || 'Untitled Project';
      var client = (activeProj && activeProj.client) || meta.clientName || '';
      var phone = (activeProj && activeProj.contact_number) || meta.phone || meta.contactNumber || '';
      var code = (activeProj && activeProj.cp_code) || meta.cpCode || meta.quoteId || '';
      var designer = (activeProj && activeProj.bh_name) || meta.designerName || meta.bhName || '';
      var location = (activeProj && activeProj.location) || meta.siteAddress || meta.siteLocation || '';
      var status = (activeProj && activeProj.status) || meta.status || 'Active Design';

      var esc = function (v) {
        return String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      };

      var leftParts = ['<span style="font-weight:700;color:#0f172a;">📋 ' + esc(title) + '</span>'];
      if (code) leftParts.push('<span style="background:#dbeafe;color:#1e40af;padding:1px 7px;border-radius:10px;font-weight:700;font-size:10.5px;">' + esc(code) + '</span>');
      if (client) leftParts.push('<span style="color:#334155;">👤 <b>' + esc(client) + '</b>' + (phone ? ' (' + esc(phone) + ')' : '') + '</span>');
      if (location) leftParts.push('<span style="color:#475569;">📍 ' + esc(location) + '</span>');
      if (designer) leftParts.push('<span style="color:#475569;">🎨 BH: <b>' + esc(designer) + '</b></span>');

      var totalSqFt = 0;
      for (var ri = 0; ri < rooms.length; ri++) totalSqFt += (rooms[ri].areaSqFt || 0);
      var rightHtml =
        '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;color:#475569;font-size:11px;">' +
        '<span><b>' + rooms.length + '</b> Rooms</span>' +
        '<span>· <b>' + units.length + '</b> Units</span>' +
        (totalSqFt > 0 ? '<span>· <b>' + Math.round(totalSqFt) + '</b> sq ft</span>' : '') +
        '<span style="background:#dcfce7;color:#166534;padding:1px 7px;border-radius:10px;font-weight:600;font-size:10.5px;">' + esc(status) + '</span>' +
        '</div>';

      var fullHtml = '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">' + leftParts.join('') + '</div>' + rightHtml;

      var bar2D = document.getElementById('planProjectDetailsBar');
      if (bar2D) bar2D.innerHTML = fullHtml;

      var bar3D = document.getElementById('studioProjectDetailsBadge');
      if (bar3D) bar3D.innerHTML = fullHtml;
    },

    normalizeFloorFinishKey: function (type) {
      if (!type || type === 'vitrified_tile') return '';
      if (type === 'wood') return 'wooden';
      if (type === 'marble') return 'white_tile';
      if (type === 'tile') return 'square_tile';
      if (type === 'concrete') return 'grey_tile';
      if (type === 'tile_1' || type === 'designer_tile_1' || type === 'custom_tile_1' || type === 'floor_tile_1') return 'tile_1';
      if (type === 'tile_2' || type === 'designer_tile_2' || type === 'custom_tile_2' || type === 'floor_tile_2') return 'tile_2';
      if (type === 'tile_3' || type === 'designer_tile_3' || type === 'custom_tile_3' || type === 'floor_tile_3') return 'tile_3';
      return type;
    },

    resolveActiveFloorFinish: function (preferredType) {
      var explicit = this.normalizeFloorFinishKey(preferredType);
      if (explicit) return explicit;
      var plan = (typeof this.getPlan === 'function') ? this.getPlan() : (this.project && this.project.plan);
      var rooms = (plan && plan.rooms) ? plan.rooms : [];
      if (this.currentIsolatedRoomId && rooms.length > 0) {
        var targetIsoId = this.currentIsolatedRoomId;
        var isoRm = null;
        for (var ir = 0; ir < rooms.length; ir++) {
          if (rooms[ir] && rooms[ir].id === targetIsoId) { isoRm = rooms[ir]; break; }
        }
        var isoFin = isoRm ? this.normalizeFloorFinishKey(isoRm.floorFinish) : '';
        if (isoFin) return isoFin;
      }
      if (rooms.length > 0) {
        for (var i = 0; i < rooms.length; i++) {
          var rFin = this.normalizeFloorFinishKey(rooms[i] && rooms[i].floorFinish);
          if (rFin) return rFin;
        }
      }
      var planFin = plan ? this.normalizeFloorFinishKey(plan.floorFinish) : '';
      if (planFin) return planFin;
      if (this.archRenderer && this.archRenderer.selectedFloorType) {
        var arFin = this.normalizeFloorFinishKey(this.archRenderer.selectedFloorType);
        if (arFin) return arFin;
      }
      return 'white_tile';
    },

    syncFloorFinishUI: function (preferredType, opts) {
      var resolved = this.resolveActiveFloorFinish(preferredType);
      if (typeof window !== 'undefined') {
        window.currentFloorType = resolved;
      }
      if (typeof document !== 'undefined') {
        var floorSelect = document.getElementById('floorFinishSelect');
        if (floorSelect && floorSelect.value !== resolved) {
          var hasOpt = Array.prototype.some.call(floorSelect.options || [], function (o) { return o.value === resolved; });
          if (hasOpt) floorSelect.value = resolved;
        }
        var floorGroup = document.getElementById('floorFinishGroup');
        if (floorGroup) {
          var floorBtns = floorGroup.querySelectorAll('button[data-floor]');
          floorBtns.forEach(function (b) {
            b.classList.toggle('is-on', b.getAttribute('data-floor') === resolved);
          });
        }
      }
      if (this.archRenderer) {
        this.archRenderer.selectedFloorType = resolved;
        if (typeof this.archRenderer.createFloorMaterial === 'function' && this.archRenderer.materials) {
          this.archRenderer.materials.floorTile = this.archRenderer.createFloorMaterial(resolved);
          var arCtor = (typeof window !== 'undefined' && (window.Orbix3D || window.ArchitecturalRenderer));
          if (arCtor && typeof arCtor.getFloorTileColor === 'function' && this.archRenderer.materials.skirting) {
            var skColor = arCtor.getFloorTileColor(resolved);
            var fMat = this.archRenderer.materials.floorTile;
            this.archRenderer.materials.skirting.color.setHex(skColor);
            this.archRenderer.materials.skirting.map = (fMat && fMat.map) ? fMat.map : null;
            this.archRenderer.materials.skirting.needsUpdate = true;
          }
        }
      }
      return resolved;
    },

    update3DStudioRoomOptions: function () {
      var studioRoomSel = document.getElementById('studioRoomSelect');
      var prod3dRoomSel = document.getElementById('prod3dRoomSelect');
      if (!studioRoomSel && !prod3dRoomSel) return;
      var curVal = (this.currentIsolatedRoomId) || (studioRoomSel && studioRoomSel.value) || (prod3dRoomSel && prod3dRoomSel.value) || 'all';
      var plan = this.getPlan();
      var rooms = (plan && plan.rooms) ? plan.rooms : [];
      var html = '<option value="all">🏠 All Rooms</option>';
      rooms.forEach(function (rm, idx) {
        var rName = (rm.name || ('Room ' + (idx + 1))).trim();
        html += '<option value="' + rm.id + '">📍 ' + rName + '</option>';
      });
      var validVal = rooms.some(function (r) { return r && r.id === curVal; }) ? curVal : 'all';
      if (studioRoomSel) {
        studioRoomSel.innerHTML = html;
        studioRoomSel.value = validVal;
      }
      if (prod3dRoomSel) {
        prod3dRoomSel.innerHTML = html;
        prod3dRoomSel.value = validVal;
      }
    },

    renderInspector: function (selected) {
      var panel = document.getElementById('planInspectorContent');
      if (!panel) return;
      var self = this;

      if (!selected || (Array.isArray(selected) && selected.length === 0)) {
        panel.innerHTML = '<div class="insp-empty">Select a wall, door, window, or room to inspect and edit exact dimensions.</div>';
        return;
      }

      var ed = this.editor || (self && self.editor) || (window.OrbixUI && window.OrbixUI.editor);
      if (!ed) return;

      if (Array.isArray(selected) && selected.length > 1) {
        var counts = { furniture: 0, wall: 0, opening: 0, stair: 0, dimension: 0, other: 0 };
        selected.forEach(function (it) {
          if (it && counts[it.type] !== undefined) counts[it.type]++;
          else counts.other++;
        });
        var summaryParts = [];
        if (counts.furniture) summaryParts.push(counts.furniture + ' unit' + (counts.furniture > 1 ? 's' : ''));
        if (counts.wall) summaryParts.push(counts.wall + ' wall' + (counts.wall > 1 ? 's' : ''));
        if (counts.opening) summaryParts.push(counts.opening + ' opening' + (counts.opening > 1 ? 's' : ''));
        if (counts.stair) summaryParts.push(counts.stair + ' stair' + (counts.stair > 1 ? 's' : ''));
        if (counts.dimension) summaryParts.push(counts.dimension + ' dim' + (counts.dimension > 1 ? 's' : ''));
        panel.innerHTML =
          '<div class="insp-title">Multiple Selected (' + selected.length + ')</div>' +
          '<div style="font-size:12px;color:#475569;margin-bottom:12px;">Selected: ' + (summaryParts.join(', ') || (selected.length + ' items')) + '</div>' +
          '<button class="btn danger full" id="inspDelMulti" style="background:#DC2626;">🗑️ Delete Selected (' + selected.length + ')</button>' +
          '<div style="font-size:11px;color:#64748B;margin-top:8px;">Tip: Press <b>Delete</b> or <b>Backspace</b> to remove all selected items.</div>';
        var btnDelMulti = document.getElementById('inspDelMulti');
        if (btnDelMulti) {
          btnDelMulti.addEventListener('click', function () {
            ed.deleteSelected();
          });
        }
        return;
      }

      var sel = Array.isArray(selected) ? selected[0] : selected;
      if (!sel || !sel.type) {
        panel.innerHTML = '<div class="insp-empty">Select a wall, door, window, or room to inspect and edit exact dimensions.</div>';
        return;
      }

      if (sel.type === 'wall') {
        if (typeof ed.getWall !== 'function') return;
        var w = ed.getWall(sel.id);
        if (!w) return;
        var lenMm = Math.round(Core.wallLength(w));
        var lenDisplay = (ed.formatDim ? ed.formatDim(lenMm) : (lenMm + ' mm'));

        if (w.isDivider) {
          var planObj = ed.project && ed.project.plan;
          var divRooms = (planObj && planObj.rooms || []).filter(function (r) {
            return r.wallIds && r.wallIds.indexOf(w.id) !== -1;
          });
          var roomsInfo = divRooms.length > 0
            ? divRooms.map(function (r) { return r.name || 'Room'; }).join(' ⟷ ')
            : 'Boundary Divider';

          panel.innerHTML =
            '<div class="insp-title" style="color:#7C3AED;">✂ Room Divider</div>' +
            '<div style="font-size:12px;color:#64748B;margin-bottom:12px;line-height:1.4;">Divides open space into independent rooms with custom 3D flooring without building solid physical walls.</div>' +
            '<div class="insp-row"><label>Divided Spaces</label><div style="font-size:12px;color:#1E293B;font-weight:700;padding:3px 0;">' + roomsInfo + '</div></div>' +
            '<div class="insp-row"><label>Divider Span Length</label><input type="text" id="inspDivLen" value="' + (ed.unitSystem === 'imperial' ? lenDisplay : lenMm) + '" readonly style="background:#F8FAFC;font-weight:600;color:#1E293B;">' +
            '<span style="font-size:11px;color:#7C3AED;font-weight:600;">Length: ' + lenDisplay + ' (' + lenMm + ' mm)</span></div>' +
            '<div class="insp-row"><label>3D Architectural Strip</label><div style="font-size:11.5px;color:#334155;padding:4px 0;font-weight:500;">Flush Brushed Brass Threshold (30mm)</div></div>' +
            '<button class="btn danger full" id="inspDelWall" style="margin-top:14px;background:#DC2626;">🗑️ Delete Room Divider</button>';

          var btnDelDiv = document.getElementById('inspDelWall');
          if (btnDelDiv) {
            btnDelDiv.addEventListener('click', function () {
              ed.deleteSelected();
            });
          }
          return;
        }

        var planObj = ed.project && ed.project.plan;
        var innerMm = Math.round(Core.getWallInnerLength ? Core.getWallInnerLength(w, planObj) : lenMm);
        var innerDisplay = (ed.formatDim ? ed.formatDim(innerMm) : (innerMm + ' mm'));
        var parallelCtx = (typeof ed.findParallelInnerWallContext === 'function')
          ? ed.findParallelInnerWallContext(w, ed.innerWallRefSide || 0)
          : null;
        var sideName = parallelCtx
          ? (parallelCtx.isHoriz ? (parallelCtx.sideSign < 0 ? 'Upper Inner Wall' : 'Lower Inner Wall') : (parallelCtx.sideSign < 0 ? 'Left Inner Wall' : 'Right Inner Wall'))
          : '';
        var innerDistVal = parallelCtx ? (ed.unitSystem === 'imperial' ? ed.formatDim(parallelCtx.clearInner) : parallelCtx.clearInner) : '';
        var innerDistHtml = parallelCtx ? (
          '<div class="insp-row" style="background:#f0fdfa;padding:7px 8px;border:1px solid #99f6e4;border-radius:6px;margin-bottom:6px;">' +
          '  <label style="color:#0f766e;font-weight:700;">Distance from Inner Wall ' + (ed.unitSystem === 'imperial' ? '(e.g. 10ft or mm)' : '(mm)') + '</label>' +
          '  <div style="display:flex;gap:6px;align-items:center;">' +
          '    <input type="text" id="inspWallInnerDist" value="' + innerDistVal + '" style="flex:1;">' +
          ((parallelCtx.hasNeg && parallelCtx.hasPos) ? '<button type="button" id="inspWallInnerDistFlip" class="btn small" title="Switch reference parallel wall side" style="padding:4px 8px;font-size:11px;background:#ccfbf1;color:#0f766e;border:1px solid #5eead4;">⇄ Side</button>' : '') +
          '  </div>' +
          '  <span style="font-size:11px;color:#0f766e;font-weight:600;">From ' + sideName + ': ' + (ed.formatDim ? ed.formatDim(parallelCtx.clearInner) : (parallelCtx.clearInner + ' mm')) + ' (' + parallelCtx.clearInner + ' mm)</span>' +
          '</div>'
        ) : '';
        var hasDado = !!(w.dadoTile || (w.dadoSegments && w.dadoSegments.length > 0));
        var dSeg0 = (w.dadoSegments && w.dadoSegments.length > 0) ? w.dadoSegments[0] : { startOffset: 0, endOffset: Math.round(lenMm) };
        var dStartOff = Math.max(0, Math.round(dSeg0.startOffset || 0));
        var dEndOff = Math.min(Math.round(lenMm), Math.round(dSeg0.endOffset !== undefined ? dSeg0.endOffset : lenMm));
        var dLenMm = Math.max(100, dEndOff - dStartOff);
        panel.innerHTML =
          '<div class="insp-title">Wall Properties</div>' +
          innerDistHtml +
          '<div class="insp-row"><label>Clear Inner Length ' + (ed.unitSystem === 'imperial' ? '(e.g. 5ft or mm)' : '(mm)') + '</label><input type="text" id="inspWallInnerLen" value="' + (ed.unitSystem === 'imperial' ? innerDisplay : innerMm) + '">' +
          '<span style="font-size:11px;color:#0284c7;font-weight:600;">Clear Inner: ' + innerDisplay + ' (' + innerMm + ' mm)</span></div>' +
          '<div class="insp-row"><label>Centerline Length</label><input type="text" id="inspWallLen" value="' + (ed.unitSystem === 'imperial' ? lenDisplay : lenMm) + '">' +
          '<span style="font-size:11px;color:#64748B;">Centerline: ' + lenDisplay + ' (' + lenMm + ' mm)</span></div>' +
          '<div class="insp-row"><label>Thickness (mm)</label><input type="number" id="inspWallThick" value="' + (w.thickness || 150) + '" step="10"></div>' +
          '<div class="insp-row"><label>Height (mm)</label><input type="number" id="inspWallH" value="' + (w.height || 2800) + '" step="50"></div>' +

          '<div style="margin-top:12px;padding:10px;background:#faf5ff;border:1px solid #e9d5ff;border-radius:8px;">' +
          '  <div style="font-weight:700;font-size:12px;color:#7c3aed;margin-bottom:8px;">🎨 Wall Finish & Wallpaper</div>' +
          '  <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px;">' +
          '    <div>' +
          '      <label style="font-size:10.5px;font-weight:600;color:#7c3aed;display:block;margin-bottom:3px;">Wall Color</label>' +
          '      <input type="color" id="inspWallColor" value="' + (w.paintColor || '#B89F82') + '" style="width:100%;height:30px;border:1px solid #ddd6fe;border-radius:4px;cursor:pointer;padding:2px;">' +
          '    </div>' +
          '    <div>' +
          '      <label style="font-size:10.5px;font-weight:600;color:#7c3aed;display:block;margin-bottom:3px;">Finish Type</label>' +
          '      <select id="inspWallFinishType" style="width:100%;height:30px;font-size:11px;border:1px solid #ddd6fe;border-radius:4px;padding:0 4px;">' +
          '        <option value="paint"' + (!(w.wallFinishType) || w.wallFinishType === "paint" ? " selected" : "") + '>🖌️ Painted Plaster</option>' +
          '        <option value="texture"' + (w.wallFinishType === "texture" ? " selected" : "") + '>🧱 Textured Stucco</option>' +
          '        <option value="concrete"' + (w.wallFinishType === "concrete" ? " selected" : "") + '>🏢 Bare Concrete</option>' +
          '        <option value="brick"' + (w.wallFinishType === "brick" ? " selected" : "") + '>🧱 Exposed Brick</option>' +
          '        <option value="marble"' + (w.wallFinishType === "marble" ? " selected" : "") + '>🏛️ Marble Cladding</option>' +
          '      </select>' +
          '    </div>' +
          '  </div>' +
          '  <div>' +
          '    <label style="font-size:10.5px;font-weight:600;color:#7c3aed;display:block;margin-bottom:3px;">Wallpaper Pattern</label>' +
          '    <select id="inspWallpaper" style="width:100%;height:30px;font-size:11px;border:1px solid #ddd6fe;border-radius:4px;padding:0 4px;">' +
          '      <option value="none"' + (!(w.wallpaper) || w.wallpaper === "none" ? " selected" : "") + '>None (Use Color/Finish)</option>' +
          '      <option value="floral_blush"' + (w.wallpaper === "floral_blush" ? " selected" : "") + '>🌸 Floral Blush</option>' +
          '      <option value="geometric_teal"' + (w.wallpaper === "geometric_teal" ? " selected" : "") + '>◈ Geometric Teal</option>' +
          '      <option value="stripe_gold"' + (w.wallpaper === "stripe_gold" ? " selected" : "") + '>〓 Gold Stripe</option>' +
          '      <option value="herringbone_grey"' + (w.wallpaper === "herringbone_grey" ? " selected" : "") + '>⟋ Herringbone Grey</option>' +
          '      <option value="damask_cream"' + (w.wallpaper === "damask_cream" ? " selected" : "") + '>✦ Damask Cream</option>' +
          '      <option value="tropical_leaf"' + (w.wallpaper === "tropical_leaf" ? " selected" : "") + '>🌿 Tropical Leaf</option>' +
          '    </select>' +
          '  </div>' +
          '</div>' +
          '<div class="insp-row" style="margin-top:10px;padding:8px 10px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:6px;">' +
          '  <label style="display:flex;align-items:center;justify-content:space-between;cursor:pointer;margin:0;font-weight:600;color:#166534;">' +
          '    <span>🧱 Dado Tile (Backsplash)</span>' +
          '    <input type="checkbox" id="inspWallDado" ' + (hasDado ? 'checked' : '') + ' style="width:18px;height:18px;cursor:pointer;">' +
          '  </label>' +
          '  <div style="font-size:11px;color:#15803d;margin-top:4px;">' +
          (hasDado ? '✓ Length: ' + dLenMm + ' mm (850–1500mm H). Drag green handles in 2D or edit below.' : 'No dado tile on this wall. Check to enable backsplash.') +
          '  </div>' +
          (hasDado ? (
            '  <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px;">' +
            '    <div>' +
            '      <label style="font-size:10.5px;font-weight:600;color:#166534;display:block;margin-bottom:2px;">Start Offset (mm)</label>' +
            '      <input type="number" id="inspWallDadoStart" value="' + dStartOff + '" min="0" max="' + Math.max(0, Math.round(lenMm) - 100) + '" step="50" style="width:100%;height:26px;font-size:11.5px;padding:0 5px;">' +
            '    </div>' +
            '    <div>' +
            '      <label style="font-size:10.5px;font-weight:600;color:#166534;display:block;margin-bottom:2px;">Tile Length (mm)</label>' +
            '      <input type="number" id="inspWallDadoLen" value="' + dLenMm + '" min="100" max="' + Math.max(100, Math.round(lenMm) - dStartOff) + '" step="50" style="width:100%;height:26px;font-size:11.5px;padding:0 5px;">' +
            '    </div>' +
            '  </div>' +
            '  <div style="display:flex;gap:6px;margin-top:6px;align-items:center;">' +
            '    <button type="button" id="inspWallDadoFull" style="padding:3px 8px;font-size:10.5px;font-weight:600;border:1px solid #86efac;background:#dcfce7;color:#166534;border-radius:4px;cursor:pointer;">Reset Full Wall</button>' +
            '    <button type="button" id="inspWallDadoFlip" style="padding:3px 8px;font-size:10.5px;font-weight:600;border:1px solid #93c5fd;background:#eff6ff;color:#1d4ed8;border-radius:4px;cursor:pointer;" title="Flip dado tile to other side of wall">⇄ Flip Side (' + (w.dadoSide === 'back' ? 'Back' : (w.dadoSide === 'front' ? 'Front' : 'Auto')) + ')</button>' +
            '    <span style="font-size:10px;color:#15803d;margin-left:auto;">Max ' + Math.round(lenMm) + ' mm</span>' +
            '  </div>' +
            '  <div style="margin-top:8px;">' +
            '    <label style="font-size:11px;font-weight:600;color:#166534;display:block;margin-bottom:3px;">Tile Pattern</label>' +
            '    <select id="inspWallDadoStyle" style="width:100%;height:26px;font-size:11px;border:1px solid #bbf7d0;border-radius:4px;background:#ffffff;padding:0 4px;">' +
            '      <option value="dado_1"' + ((w.dadoTileStyle || window.dadoTileStyle || 'dado_1') === 'dado_1' ? ' selected' : '') + '>Dado 1: Modern Geo Stone</option>' +
            '      <option value="dado_2"' + ((w.dadoTileStyle || window.dadoTileStyle) === 'dado_2' ? ' selected' : '') + '>Dado 2: Sage Green Mosaic</option>' +
            '      <option value="dado_3"' + ((w.dadoTileStyle || window.dadoTileStyle) === 'dado_3' ? ' selected' : '') + '>Dado 3: Classic Ceramic Motif</option>' +
            '      <option value="dado_4"' + ((w.dadoTileStyle || window.dadoTileStyle) === 'dado_4' ? ' selected' : '') + '>Dado 4: Carrara Subway Glaze</option>' +
            '      <option value="dado_5"' + ((w.dadoTileStyle || window.dadoTileStyle) === 'dado_5' ? ' selected' : '') + '>Dado 5: Warm Calacatta Marble</option>' +
            '      <option value="rhombus_sage"' + ((w.dadoTileStyle || window.dadoTileStyle) === 'rhombus_sage' ? ' selected' : '') + '>Pattern: Sage Diamond</option>' +
            '      <option value="chevron_mono"' + ((w.dadoTileStyle || window.dadoTileStyle) === 'chevron_mono' ? ' selected' : '') + '>Pattern: Mono Chevron</option>' +
            '      <option value="subway_white"' + ((w.dadoTileStyle || window.dadoTileStyle) === 'subway_white' ? ' selected' : '') + '>Pattern: White Subway</option>' +
            '    </select>' +
            '  </div>') : '') +
          '</div>' +
          '<div style="margin-top:10px;padding:8px 10px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;">' +
          '  <label style="font-size:11px;font-weight:700;color:#1e293b;display:block;margin-bottom:4px;">🧱 RCC Column Joint (Separate Wall)</label>' +
          '  <div style="font-size:10.5px;color:#64748b;margin-bottom:6px;">Split this straight wall into separate walls at an RCC joint:</div>' +
          '  <div style="display:flex;gap:6px;">' +
          '    <button type="button" class="btn small full" id="inspWallSplitMid" style="background:#0f172a;color:#ffffff;font-size:11px;">➕ RCC Joint at Midpoint (' + Math.round(lenMm / 2) + 'mm)</button>' +
          '  </div>' +
          '  <div style="display:flex;gap:6px;margin-top:6px;align-items:center;">' +
          '    <input type="number" id="inspWallSplitDist" class="input small" placeholder="Offset mm" style="width:105px;height:26px;font-size:11px;padding:0 5px;" value="' + Math.round(lenMm / 2) + '" min="100" max="' + Math.max(100, Math.round(lenMm) - 100) + '">' +
          '    <button type="button" class="btn small" id="inspWallSplitCustom" style="background:#2563eb;color:#ffffff;font-size:11px;flex:1;height:26px;padding:0 6px;">➕ Split at Offset</button>' +
          '  </div>' +
          '</div>' +
          '<button class="btn danger full" id="inspDelWall" style="margin-top:12px">Delete Wall</button>'

        var elInnerDist = document.getElementById('inspWallInnerDist');
        if (elInnerDist && typeof ed.setWallDistanceFromInner === 'function') {
          elInnerDist.addEventListener('change', function (e) {
            var targetDist = ed.parseDimInput(e.target.value);
            if (isFinite(targetDist) && targetDist >= 0) {
              if (ed.setWallDistanceFromInner(w, targetDist, ed.innerWallRefSide || 0)) {
                Core.detectRooms(ed.project);
                ed.pushHistory('Move Wall (Inner Dist ' + targetDist + 'mm)');
                ed.render();
                self.renderInspector(ed.selected);
                if (self.render3DHome) self.render3DHome(true);
              }
            }
          });
        }
        var elInnerDistFlip = document.getElementById('inspWallInnerDistFlip');
        if (elInnerDistFlip && parallelCtx) {
          elInnerDistFlip.addEventListener('click', function () {
            ed.innerWallRefSide = (parallelCtx.sideSign < 0) ? 1 : -1;
            ed.render();
            self.renderInspector(ed.selected);
          });
        }

        var elInner = document.getElementById('inspWallInnerLen');
        if (elInner) {
          elInner.addEventListener('change', function (e) {
            var targetInner = ed.parseDimInput(e.target.value);
            if (targetInner > 50) {
              var anchor = (w.startLocked === false && w.endLocked !== false) ? 'end' : 'start';
              if (Core.setWallInnerLength) {
                Core.setWallInnerLength(w, targetInner, ed.project && ed.project.plan, anchor);
              }
              Core.detectRooms(ed.project);
              ed.pushHistory('Resize Wall Inner Length');
              ed.render();
              self.renderInspector(ed.selected);
              if (self.render3DHome) self.render3DHome(true);
            }
          });
        }

        var elWallLen = document.getElementById('inspWallLen');
        if (elWallLen) {
          elWallLen.addEventListener('change', function (e) {
            var targetL = ed.parseDimInput(e.target.value);
            if (targetL > 100) {
              var dir = Core.wallDirection(w);
              var anchor = (w.startLocked === false && w.endLocked !== false) ? 'end' : 'start';
              var oldPt = (anchor === 'end') ? { x: w.start.x, y: w.start.y } : { x: w.end.x, y: w.end.y };
              var newPt;
              if (anchor === 'end') {
                // Corner B is locked, Corner A released: resize wall anchored from Corner B
                w.start.x = w.end.x - dir.x * targetL;
                w.start.y = w.end.y - dir.y * targetL;
                newPt = w.start;
              } else {
                // Corner A is locked (or both locked): resize wall anchored from Corner A
                w.end.x = w.start.x + dir.x * targetL;
                w.end.y = w.start.y + dir.y * targetL;
                newPt = w.end;
              }
              // Move connected adjoining walls meeting at this junction
              if (ed.project && ed.project.plan && ed.project.plan.walls) {
                ed.project.plan.walls.forEach(function (other) {
                  if (!other || !other.start || !other.end || other.id === w.id) return;
                  if (Core.Vec2.dist(other.start, oldPt) < 60) {
                    other.start.x = newPt.x; other.start.y = newPt.y;
                  } else if (Core.Vec2.dist(other.end, oldPt) < 60) {
                    other.end.x = newPt.x; other.end.y = newPt.y;
                  }
                });
              }
              Core.detectRooms(ed.project);
              ed.pushHistory('Resize Wall');
              ed.render();
              self.renderInspector(ed.selected);
              if (self.render3DHome) self.render3DHome(true);
            }
          });
        }
        var elWallThick = document.getElementById('inspWallThick');
        if (elWallThick) {
          elWallThick.addEventListener('change', function (e) {
            w.thickness = parseFloat(e.target.value);
            ed.pushHistory('Change Wall Thickness');
            ed.render();
          });
        }
        var elWallH = document.getElementById('inspWallH');
        if (elWallH) {
          elWallH.addEventListener('change', function (e) {
            w.height = parseFloat(e.target.value);
            ed.pushHistory('Change Wall Height');
            ed.render();
          });
        }
        var elWallDado = document.getElementById('inspWallDado');
        if (elWallDado) {
          elWallDado.addEventListener('change', function (e) {
            w.dadoTile = e.target.checked;
            if (w.dadoTile) {
              if (!w.dadoSegments || !w.dadoSegments.length) {
                w.dadoSegments = [{ startOffset: 0, endOffset: Math.max(100, Math.round(lenMm)) }];
              }
            } else {
              delete w.dadoSegments;
            }
            ed.pushHistory('Toggle Wall Dado Tile');
            ed.render();
            self.renderInspector(ed.selected);
            if (self.saveToLocalStorage) self.saveToLocalStorage();
            if (self.render3DHome) self.render3DHome(true);
            if (typeof window.toast === 'function') {
              window.toast(w.dadoTile ? '🧱 Dado Tile Enabled (drag green handles or adjust length in Inspector)' : '🧱 Dado Tile Removed from Wall');
            }
          });
        }
        var elWallDadoStart = document.getElementById('inspWallDadoStart');
        var elWallDadoLen = document.getElementById('inspWallDadoLen');
        var elWallDadoFull = document.getElementById('inspWallDadoFull');
        var applyWallDadoInputs = function (changedStart) {
          var maxW = Math.max(100, Math.round(lenMm));
          var sVal = elWallDadoStart ? (parseFloat(elWallDadoStart.value) || 0) : dStartOff;
          var lVal = elWallDadoLen ? (parseFloat(elWallDadoLen.value) || dLenMm) : dLenMm;
          if (changedStart) {
            sVal = Math.max(0, Math.min(maxW - 100, Math.round(sVal)));
            lVal = Math.max(100, Math.min(maxW - sVal, Math.round(lVal)));
          } else {
            sVal = Math.max(0, Math.min(maxW - 100, Math.round(dStartOff)));
            lVal = Math.max(100, Math.min(maxW - sVal, Math.round(lVal)));
          }
          w.dadoTile = true;
          w.dadoSegments = [{ startOffset: sVal, endOffset: Math.min(maxW, sVal + lVal) }];
          ed.pushHistory('Resize Wall Dado Tile');
          ed.render();
          self.renderInspector(ed.selected);
          if (self.saveToLocalStorage) self.saveToLocalStorage();
          if (self.render3DHome) self.render3DHome(true);
        };
        if (elWallDadoStart) {
          elWallDadoStart.addEventListener('change', function () { applyWallDadoInputs(true); });
        }
        if (elWallDadoLen) {
          elWallDadoLen.addEventListener('change', function () { applyWallDadoInputs(false); });
        }
        if (elWallDadoFull) {
          elWallDadoFull.addEventListener('click', function () {
            w.dadoTile = true;
            w.dadoSegments = [{ startOffset: 0, endOffset: Math.max(100, Math.round(lenMm)) }];
            ed.pushHistory('Reset Wall Dado Full Length');
            ed.render();
            self.renderInspector(ed.selected);
            if (self.saveToLocalStorage) self.saveToLocalStorage();
            if (self.render3DHome) self.render3DHome(true);
          });
        }
        var elWallDadoFlip = document.getElementById('inspWallDadoFlip');
        if (elWallDadoFlip) {
          elWallDadoFlip.addEventListener('click', function () {
            var curSide = w.dadoSide || 'front';
            w.dadoSide = (curSide === 'front' ? 'back' : 'front');
            ed.pushHistory('Flip Wall Dado Side');
            self.renderInspector(ed.selected);
            if (self.saveToLocalStorage) self.saveToLocalStorage();
            if (self.render3DHome) self.render3DHome(true);
            if (typeof window.toast === 'function') {
              window.toast('🧱 Dado Tile Flipped to ' + (w.dadoSide === 'front' ? 'Front' : 'Back') + ' Face');
            }
          });
        }
        var elWallDadoStyle = document.getElementById('inspWallDadoStyle');
        if (elWallDadoStyle) {
          elWallDadoStyle.addEventListener('change', function (e) {
            w.dadoTileStyle = e.target.value;
            ed.pushHistory('Change Wall Dado Style');
            if (self.render3DHome) self.render3DHome(true);
            if (typeof window.toast === 'function') {
              var selOpt = elWallDadoStyle.options[elWallDadoStyle.selectedIndex];
              window.toast('🧱 Wall Dado Tile: ' + (selOpt ? selOpt.textContent : w.dadoTileStyle));
            }
          });
        }

        var elWallColor = document.getElementById('inspWallColor');
        if (elWallColor) {
          elWallColor.addEventListener('input', function () {
            w.paintColor = this.value;
            ed.render();
            if (self.render3DHome) self.render3DHome(true);
          });
          elWallColor.addEventListener('change', function () {
            ed.pushHistory('Change Wall Color');
            if (self.saveToLocalStorage) self.saveToLocalStorage();
          });
        }
        var elWallFinishType = document.getElementById('inspWallFinishType');
        if (elWallFinishType) {
          elWallFinishType.addEventListener('change', function () {
            w.wallFinishType = this.value;
            ed.pushHistory('Change Wall Finish');
            ed.render();
            if (self.render3DHome) self.render3DHome(true);
            if (self.saveToLocalStorage) self.saveToLocalStorage();
          });
        }
        var elWallpaper = document.getElementById('inspWallpaper');
        if (elWallpaper) {
          elWallpaper.addEventListener('change', function () {
            w.wallpaper = this.value;
            ed.pushHistory('Change Wall Wallpaper');
            ed.render();
            if (self.render3DHome) self.render3DHome(true);
            if (self.saveToLocalStorage) self.saveToLocalStorage();
          });
        }


        var elSplitMid = document.getElementById('inspWallSplitMid');
        if (elSplitMid) {
          elSplitMid.addEventListener('click', function () {
            var midPt = { x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 };
            var res = Core.splitWall(ed.project, w.id, midPt);
            if (res) {
              if (Core.detectRooms) Core.detectRooms(ed.project);
              ed.pushHistory('Insert RCC Column Joint');
              ed.selected = [{ type: 'wall', id: res.wall1.id }];
              ed.render();
              self.renderInspector(ed.selected);
              if (self.render3DHome) self.render3DHome(true);
              if (typeof window.toast === 'function') {
                window.toast('🧱 RCC Joint inserted: Wall separated into two individual walls');
              }
            }
          });
        }

        var elSplitCustom = document.getElementById('inspWallSplitCustom');
        var elSplitDist = document.getElementById('inspWallSplitDist');
        if (elSplitCustom && elSplitDist) {
          elSplitCustom.addEventListener('click', function () {
            var dist = parseFloat(elSplitDist.value);
            if (!isNaN(dist) && dist > 50 && dist < lenMm - 50) {
              var dir = Core.wallDirection(w);
              var splitPt = { x: w.start.x + dir.x * dist, y: w.start.y + dir.y * dist };
              var res = Core.splitWall(ed.project, w.id, splitPt);
              if (res) {
                if (Core.detectRooms) Core.detectRooms(ed.project);
                ed.pushHistory('Insert RCC Column Joint');
                ed.selected = [{ type: 'wall', id: res.wall1.id }];
                ed.render();
                self.renderInspector(ed.selected);
                if (self.render3DHome) self.render3DHome(true);
                if (typeof window.toast === 'function') {
                  window.toast('🧱 Wall separated into two individual walls at ' + Math.round(dist) + 'mm');
                }
              }
            }
          });
        }

        var elDelWall = document.getElementById('inspDelWall');
        if (elDelWall) {
          elDelWall.addEventListener('click', function () {
            ed.deleteSelected();
          });
        }
      } else if (sel.type === 'stair') {
        var stairId = sel.id;
        var planTarget = (this.project && this.project.plan) || (this.editor && this.editor.project && this.editor.project.plan);
        var stair = (planTarget && planTarget.stairs ? planTarget.stairs : []).find(function (st) { return st.id === stairId; });
        if (!stair) {
          panel.innerHTML = '<div style="padding:16px;color:#64748b;font-size:12px;">Staircase not found</div>';
          return;
        }

        var inspHtml = '<div style="padding:16px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">' +
          '<span style="font-weight:700;font-size:14px;color:#0f172a;">🪜 Architectural Staircase</span>' +
          '<span style="font-size:11px;font-weight:700;background:#e0f2fe;color:#0369a1;padding:2px 8px;border-radius:10px;">' +
          (stair.type || 'l_shape').toUpperCase() + '</span>' +
          '</div>' +

          '<div class="form-group" style="margin-bottom:10px;">' +
          '<label class="form-label" style="font-size:11px;font-weight:600;color:#475569;">Staircase Layout</label>' +
          '<select class="form-select" id="inspStairType" style="font-size:12px;padding:6px;width:100%;">' +
          '<option value="l_shape"' + (stair.type === 'l_shape' ? ' selected' : '') + '>L-Shape (Quarter Turn 90°)</option>' +
          '<option value="u_shape"' + (stair.type === 'u_shape' ? ' selected' : '') + '>U-Shape (Half Turn 180° Dogleg)</option>' +
          '<option value="straight"' + (stair.type === 'straight' ? ' selected' : '') + '>Straight Flight Run</option>' +
          '</select>' +
          '</div>' +

          '<div class="form-group" style="margin-bottom:10px;">' +
          '<label class="form-label" style="font-size:11px;font-weight:600;color:#475569;">Turn Direction</label>' +
          '<div style="display:flex;gap:6px;">' +
          '<button type="button" class="btn small full ' + (stair.turnDirection === 'right' ? 'primary' : '') + '" id="inspStairTurnRight" style="' + (stair.turnDirection === 'right' ? 'background:#0284c7;color:#fff;' : '') + '">Turn Right ↱</button>' +
          '<button type="button" class="btn small full ' + (stair.turnDirection === 'left' ? 'primary' : '') + '" id="inspStairTurnLeft" style="' + (stair.turnDirection === 'left' ? 'background:#0284c7;color:#fff;' : '') + '">Turn Left ↰</button>' +
          '</div>' +
          '</div>' +

          '<div class="form-group" style="margin-bottom:10px;">' +
          '<label class="form-label" style="font-size:11px;font-weight:600;color:#475569;">Flight Width: <b id="stairWidthVal">' + stair.width + ' mm</b></label>' +
          '<input type="range" id="inspStairWidth" min="750" max="1300" step="50" value="' + stair.width + '" style="width:100%;">' +
          '</div>' +

          '<div class="form-group" style="margin-bottom:10px;">' +
          '<label class="form-label" style="font-size:11px;font-weight:600;color:#475569;">Tread Finish</label>' +
          '<select class="form-select" id="inspStairFinish" style="font-size:12px;padding:6px;width:100%;">' +
          '<option value="marble"' + (stair.finish === 'marble' ? ' selected' : '') + '>🏛️ Statuario White Marble</option>' +
          '<option value="wood"' + (stair.finish === 'wood' ? ' selected' : '') + '>🪵 Warm Teak Hardwood</option>' +
          '<option value="concrete"' + (stair.finish === 'concrete' ? ' selected' : '') + '>🏢 Modern Basalt Stone / Concrete</option>' +
          '</select>' +
          '</div>' +

          '<div class="form-group" style="margin-bottom:14px;">' +
          '<label class="form-label" style="font-size:11px;font-weight:600;color:#475569;">Balustrade & Railing Style</label>' +
          '<select class="form-select" id="inspStairRailing" style="font-size:12px;padding:6px;width:100%;">' +
          '<option value="glass_steel"' + (stair.railing === 'glass_steel' ? ' selected' : '') + '>✨ Tempered Glass & Stainless Steel</option>' +
          '<option value="black_metal"' + (stair.railing === 'black_metal' ? ' selected' : '') + '>⬛ Matte Black Metal Spindles</option>' +
          '</select>' +
          '</div>' +

          '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:10px;margin-bottom:14px;font-size:11px;color:#475569;line-height:1.5;">' +
          '<div>📐 <b>Total Rise:</b> ' + (stair.totalHeight || 2800) + ' mm (Ceiling Level)</div>' +
          '<div>🪜 <b>Steps:</b> ' + (stair.riserCount || 16) + ' Risers @ ' + (stair.riserHeight || 175) + ' mm</div>' +
          '<div>🦶 <b>Tread Going:</b> ' + (stair.treadDepth || 250) + ' mm</div>' +
          '</div>' +

          '<div style="display:flex;gap:6px;margin-bottom:10px;">' +
          '<button type="button" class="btn small full" id="inspStairRotate90">↻ Rotate 90°</button>' +
          '<button type="button" class="btn small danger full" id="inspStairDelete" style="background:#dc2626;color:#fff;">🗑️ Delete</button>' +
          '</div>' +
          '</div>';

        panel.innerHTML = inspHtml;

        // Event listeners
        var selfUi = this;
        var typeSel = document.getElementById('inspStairType');
        if (typeSel) {
          typeSel.addEventListener('change', function () {
            stair.type = this.value;
            selfUi.editor.render();
            if (selfUi.render3DHome) selfUi.render3DHome(true);
            selfUi.renderInspector(selfUi.editor.selected);
          });
        }
        var btnTurnR = document.getElementById('inspStairTurnRight');
        if (btnTurnR) {
          btnTurnR.addEventListener('click', function () {
            stair.turnDirection = 'right';
            selfUi.editor.render();
            if (selfUi.render3DHome) selfUi.render3DHome(true);
            selfUi.renderInspector(selfUi.editor.selected);
          });
        }
        var btnTurnL = document.getElementById('inspStairTurnLeft');
        if (btnTurnL) {
          btnTurnL.addEventListener('click', function () {
            stair.turnDirection = 'left';
            selfUi.editor.render();
            if (selfUi.render3DHome) selfUi.render3DHome(true);
            selfUi.renderInspector(selfUi.editor.selected);
          });
        }
        var widthSlider = document.getElementById('inspStairWidth');
        if (widthSlider) {
          widthSlider.addEventListener('input', function () {
            stair.width = parseInt(this.value, 10);
            stair.landingWidth = stair.width;
            var wVal = document.getElementById('stairWidthVal');
            if (wVal) wVal.textContent = stair.width + ' mm';
            selfUi.editor.render();
            if (selfUi.render3DHome) selfUi.render3DHome(true);
          });
        }
        var finishSel = document.getElementById('inspStairFinish');
        if (finishSel) {
          finishSel.addEventListener('change', function () {
            stair.finish = this.value;
            selfUi.editor.render();
            if (selfUi.render3DHome) selfUi.render3DHome(true);
          });
        }
        var railSel = document.getElementById('inspStairRailing');
        if (railSel) {
          railSel.addEventListener('change', function () {
            stair.railing = this.value;
            selfUi.editor.render();
            if (selfUi.render3DHome) selfUi.render3DHome(true);
          });
        }
        var btnRot = document.getElementById('inspStairRotate90');
        if (btnRot) {
          btnRot.addEventListener('click', function () {
            stair.rotY = ((stair.rotY || 0) + Math.PI / 2) % (Math.PI * 2);
            selfUi.editor.render();
            if (selfUi.render3DHome) selfUi.render3DHome(true);
          });
        }
        var btnDel = document.getElementById('inspStairDelete');
        if (btnDel) {
          btnDel.addEventListener('click', function () {
            var targetPlan = (selfUi.project && selfUi.project.plan) || (selfUi.editor && selfUi.editor.project && selfUi.editor.project.plan);
            if (targetPlan && targetPlan.stairs) {
              targetPlan.stairs = targetPlan.stairs.filter(function (st) { return st.id !== stair.id; });
            }
            selfUi.editor.selected = [];
            selfUi.editor.render();
            if (selfUi.render3DHome) selfUi.render3DHome(true);
            selfUi.renderInspector(null);
          });
        }
        return;
      } else if (sel.type === 'light') {
        var lightId = sel.id;
        var lightPlan = (this.project && this.project.plan) || (this.editor && this.editor.project && this.editor.project.plan);
        var lightItem = (lightPlan && lightPlan.lights ? lightPlan.lights : []).find(function (lt) { return lt.id === lightId; });
        if (!lightItem) {
          panel.innerHTML = '<div style="padding:16px;color:#64748b;font-size:12px;">Light fixture not found</div>';
          return;
        }
        var curKelvin = parseFloat(lightItem.kelvin || 2700);
        var curInten = parseFloat(lightItem.intensity !== undefined ? lightItem.intensity : 1.6);
        var curElev = parseFloat(lightItem.elevation !== undefined ? lightItem.elevation : 2760);
        var curAngle = parseFloat(lightItem.angleDeg || 60);
        var curWidth = parseFloat(lightItem.width || 1200);
        var curYawDeg = Math.round(((lightItem.rotY || 0) * 180) / Math.PI);
        var curTiltDeg = Math.round(lightItem.tiltDeg !== undefined ? lightItem.tiltDeg : (lightItem.type === 'wall_sconce' ? 15 : 0));
        var curDist = Math.round(lightItem.distance !== undefined ? lightItem.distance : 6500);
        var curEnabled = (lightItem.enabled !== false);
        var ltColorHex = lightItem.color || ((window.OrbixCore && window.OrbixCore.kelvinToHex) ? window.OrbixCore.kelvinToHex(curKelvin) : '#FFBA63');

        panel.innerHTML = '<div style="padding:16px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">' +
          '<span style="font-weight:700;font-size:14px;color:#0f172a;">💡 Architectural Light</span>' +
          '<span id="inspLightBadgeCol" style="width:18px;height:18px;border-radius:50%;border:1px solid #cbd5e1;background:' + ltColorHex + ';display:inline-block;"></span>' +
          '</div>' +
          '<div class="form-group" style="margin-bottom:10px;"><label class="form-label" style="font-size:11px;font-weight:600;color:#475569;">Fixture Type</label>' +
          '<select class="form-select" id="inspLightType" style="font-size:12px;padding:6px;width:100%;">' +
          '<option value="spot"' + (lightItem.type === 'spot' ? ' selected' : '') + '>🔦 Recessed Spotlight</option>' +
          '<option value="pendant"' + (lightItem.type === 'pendant' ? ' selected' : '') + '>🪔 Pendant Hanging Lamp</option>' +
          '<option value="linear_led"' + (lightItem.type === 'linear_led' ? ' selected' : '') + '>📏 Linear Profile LED</option>' +
          '<option value="area_fill"' + (lightItem.type === 'area_fill' ? ' selected' : '') + '>☀️ Area Daylight / Cove Fill</option>' +
          '<option value="wall_sconce"' + (lightItem.type === 'wall_sconce' ? ' selected' : '') + '>🏮 Wall Sconce</option>' +
          '<option value="point"' + (lightItem.type === 'point' ? ' selected' : '') + '>💡 Point Bulb Light (3D)</option>' +
          '</select></div>' +
          '<div class="form-group" style="margin-bottom:10px;"><label class="form-label" style="font-size:11px;font-weight:600;color:#475569;display:flex;justify-content:space-between;"><span>Color Temperature</span><b id="inspLightKelvinVal">' + Math.round(curKelvin) + ' K</b></label>' +
          '<input type="range" id="inspLightKelvin" min="2200" max="6500" step="100" value="' + Math.round(curKelvin) + '" style="width:100%;"></div>' +
          '<div class="form-group" style="margin-bottom:10px;"><label class="form-label" style="font-size:11px;font-weight:600;color:#475569;display:flex;justify-content:space-between;"><span>Brightness / Intensity</span><b id="inspLightIntenVal">' + curInten.toFixed(1) + '</b></label>' +
          '<input type="range" id="inspLightInten" min="0" max="10" step="0.1" value="' + curInten.toFixed(1) + '" style="width:100%;"></div>' +
          '<div class="form-group" style="margin-bottom:10px;"><label class="form-label" style="font-size:11px;font-weight:600;color:#475569;display:flex;justify-content:space-between;"><span>Elevation (Y Height)</span><b id="inspLightElevVal">' + Math.round(curElev) + ' mm</b></label>' +
          '<input type="range" id="inspLightElev" min="0" max="3500" step="50" value="' + Math.round(curElev) + '" style="width:100%;"></div>' +
          '<div class="form-group" style="margin-bottom:10px;"><label class="form-label" style="font-size:11px;font-weight:600;color:#475569;display:flex;justify-content:space-between;"><span>Direction Yaw</span><b id="inspLightYawVal">' + curYawDeg + '°</b></label>' +
          '<input type="range" id="inspLightYaw" min="-180" max="180" step="5" value="' + curYawDeg + '" style="width:100%;"></div>' +
          '<div class="form-group" style="margin-bottom:10px;"><label class="form-label" style="font-size:11px;font-weight:600;color:#475569;display:flex;justify-content:space-between;"><span>Aim Tilt</span><b id="inspLightTiltVal">' + curTiltDeg + '°</b></label>' +
          '<input type="range" id="inspLightTilt" min="-85" max="85" step="5" value="' + curTiltDeg + '" style="width:100%;"></div>' +
          '<div class="form-group" style="margin-bottom:10px;"><label class="form-label" style="font-size:11px;font-weight:600;color:#475569;display:flex;justify-content:space-between;"><span>Light Range</span><b id="inspLightDistVal">' + curDist + ' mm</b></label>' +
          '<input type="range" id="inspLightDist" min="500" max="15000" step="250" value="' + curDist + '" style="width:100%;"></div>' +
          (lightItem.type === 'linear_led' || lightItem.type === 'area_fill'
            ? '<div class="form-group" style="margin-bottom:10px;"><label class="form-label" style="font-size:11px;font-weight:600;color:#475569;display:flex;justify-content:space-between;"><span>Panel / Strip Length</span><b id="inspLightWidthVal">' + Math.round(curWidth) + ' mm</b></label>' +
            '<input type="range" id="inspLightWidth" min="300" max="3000" step="50" value="' + Math.round(curWidth) + '" style="width:100%;"></div>'
            : '<div class="form-group" style="margin-bottom:10px;"><label class="form-label" style="font-size:11px;font-weight:600;color:#475569;display:flex;justify-content:space-between;"><span>Beam Angle</span><b id="inspLightAngleVal">' + Math.round(curAngle) + '°</b></label>' +
            '<input type="range" id="inspLightAngle" min="10" max="120" step="5" value="' + Math.round(curAngle) + '" style="width:100%;"></div>') +
          '<div style="display:flex;gap:8px;margin-top:12px;">' +
          '<button type="button" class="btn small full" id="inspLightToggle">' + (curEnabled ? '💡 On (Click to Turn Off)' : '🌑 Off (Click to Turn On)') + '</button>' +
          '<button type="button" class="btn small danger full" id="inspLightDelete">🗑 Delete</button>' +
          '</div>' +
          '</div>';

        var selfLtUi = this;
        var refreshLightScene = function () {
          if (selfLtUi.editor) selfLtUi.editor.render();
          selfLtUi.saveToLocalStorage();
          var gl = window.GL || (window.__cc && window.__cc.gl);
          if (selfLtUi.archRenderer && selfLtUi.archRenderer.group && typeof selfLtUi.archRenderer.addOrUpdateLightMesh === 'function') {
            var updatedMesh = selfLtUi.archRenderer.addOrUpdateLightMesh(lightItem);
            if (gl) {
              if (gl.gizmoSet && updatedMesh && (!gl.getGizmoFurnId || gl.getGizmoFurnId() === lightItem.id)) {
                gl.gizmoSet(updatedMesh, lightItem.id);
              }
              if (gl.invalidateShadowsDebounced) gl.invalidateShadowsDebounced(40);
              if (gl.apply) gl.apply(true);
            }
          } else {
            selfLtUi._structureDirty = true;
            selfLtUi._3dDirty = true;
            if (selfLtUi.render3DHome) selfLtUi.render3DHome(true);
          }
        };
        var elLtType = document.getElementById('inspLightType');
        if (elLtType) {
          elLtType.addEventListener('change', function () {
            lightItem.type = this.value;
            if (this.value === 'pendant' && lightItem.elevation > 2600) lightItem.elevation = 2350;
            if (this.value === 'wall_sconce' && lightItem.elevation > 2200) lightItem.elevation = 1900;
            if (this.value === 'spot' && lightItem.elevation < 2400) lightItem.elevation = 2760;
            refreshLightScene();
            selfLtUi.renderInspector(selfLtUi.editor.selected);
          });
        }
        var elLtKelvin = document.getElementById('inspLightKelvin');
        if (elLtKelvin) {
          elLtKelvin.addEventListener('input', function () {
            lightItem.kelvin = parseInt(this.value, 10);
            if (window.OrbixCore && window.OrbixCore.kelvinToHex) {
              lightItem.color = window.OrbixCore.kelvinToHex(lightItem.kelvin);
            }
            var kvLbl = document.getElementById('inspLightKelvinVal');
            if (kvLbl) kvLbl.textContent = lightItem.kelvin + ' K';
            var bgDot = document.getElementById('inspLightBadgeCol');
            if (bgDot) bgDot.style.background = lightItem.color;
            refreshLightScene();
          });
        }
        var elLtInten = document.getElementById('inspLightInten');
        if (elLtInten) {
          elLtInten.addEventListener('input', function () {
            lightItem.intensity = parseFloat(this.value);
            var iLbl = document.getElementById('inspLightIntenVal');
            if (iLbl) iLbl.textContent = lightItem.intensity.toFixed(1);
            refreshLightScene();
          });
        }
        var elLtElev = document.getElementById('inspLightElev');
        if (elLtElev) {
          elLtElev.addEventListener('input', function () {
            lightItem.elevation = parseInt(this.value, 10);
            var eLbl = document.getElementById('inspLightElevVal');
            if (eLbl) eLbl.textContent = lightItem.elevation + ' mm';
            refreshLightScene();
          });
        }
        var elLtWidth = document.getElementById('inspLightWidth');
        if (elLtWidth) {
          elLtWidth.addEventListener('input', function () {
            lightItem.width = parseInt(this.value, 10);
            var wLbl = document.getElementById('inspLightWidthVal');
            if (wLbl) wLbl.textContent = lightItem.width + ' mm';
            refreshLightScene();
          });
        }
        var elLtAngle = document.getElementById('inspLightAngle');
        if (elLtAngle) {
          elLtAngle.addEventListener('input', function () {
            lightItem.angleDeg = parseInt(this.value, 10);
            var aLbl = document.getElementById('inspLightAngleVal');
            if (aLbl) aLbl.textContent = lightItem.angleDeg + '°';
            refreshLightScene();
          });
        }
        var elLtYaw = document.getElementById('inspLightYaw');
        if (elLtYaw) {
          elLtYaw.addEventListener('input', function () {
            var yDeg = parseInt(this.value, 10);
            lightItem.rotY = (yDeg * Math.PI) / 180;
            var yLbl = document.getElementById('inspLightYawVal');
            if (yLbl) yLbl.textContent = yDeg + '°';
            refreshLightScene();
          });
        }
        var elLtTilt = document.getElementById('inspLightTilt');
        if (elLtTilt) {
          elLtTilt.addEventListener('input', function () {
            lightItem.tiltDeg = parseInt(this.value, 10);
            var tLbl = document.getElementById('inspLightTiltVal');
            if (tLbl) tLbl.textContent = lightItem.tiltDeg + '°';
            refreshLightScene();
          });
        }
        var elLtDist = document.getElementById('inspLightDist');
        if (elLtDist) {
          elLtDist.addEventListener('input', function () {
            lightItem.distance = parseInt(this.value, 10);
            var dLbl = document.getElementById('inspLightDistVal');
            if (dLbl) dLbl.textContent = lightItem.distance + ' mm';
            refreshLightScene();
          });
        }
        var elLtToggle = document.getElementById('inspLightToggle');
        if (elLtToggle) {
          elLtToggle.addEventListener('click', function () {
            lightItem.enabled = (lightItem.enabled === false);
            refreshLightScene();
            selfLtUi.renderInspector(selfLtUi.editor.selected);
          });
        }
        var elLtDel = document.getElementById('inspLightDelete');
        if (elLtDel) {
          elLtDel.addEventListener('click', function () {
            lightPlan.lights = (lightPlan.lights || []).filter(function (lt) { return lt.id !== lightItem.id; });
            if (selfLtUi.editor) {
              selfLtUi.editor.selected = [];
              selfLtUi.editor.pushHistory('Delete Light');
              selfLtUi.editor.render();
            }
            selfLtUi.saveToLocalStorage();
            var gl = window.GL || (window.__cc && window.__cc.gl);
            if (selfLtUi.archRenderer && typeof selfLtUi.archRenderer.removeLightMesh === 'function') {
              selfLtUi.archRenderer.removeLightMesh(lightItem.id);
              selfLtUi._structureDirty = true;
              selfLtUi._3dDirty = true;
              if (gl) {
                if (gl.gizmoSet && gl.getGizmoFurnId && gl.getGizmoFurnId() === lightItem.id) gl.gizmoSet(null);
                if (gl.invalidateShadows) gl.invalidateShadows();
                if (gl.apply) gl.apply(true);
              }
            } else {
              selfLtUi._structureDirty = true;
              selfLtUi._3dDirty = true;
              if (selfLtUi.render3DHome) selfLtUi.render3DHome(true);
            }
            selfLtUi.renderInspector(null);
          });
        }
        return;
      } else if (sel.type === 'opening') {
        var op = null;
        for (var i = 0; i < this.project.plan.openings.length; i++) {
          if (this.project.plan.openings[i].id === sel.id) { op = this.project.plan.openings[i]; break; }
        }
        if (!op) return;

        var wall = this.editor.getWall(op.wallId);
        var wallL = wall ? Math.round(Core.wallLength(wall)) : 5000;
        var minOff = Math.round(op.width / 2);
        var maxOff = Math.max(minOff, Math.round(wallL - op.width / 2));

        if (op.offset < minOff || op.offset > maxOff) {
          op.offset = Math.max(minOff, Math.min(maxOff, op.offset));
        }

        var distA = Math.round(op.offset - op.width / 2);
        var distB = Math.round(wallL - (op.offset + op.width / 2));

        panel.innerHTML =
          '<div class="insp-title">' + (op.type === 'door' ? 'Door' : 'Window') + ' Properties</div>' +
          '<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:6px;padding:8px 10px;margin-bottom:12px;font-size:11px;font-family:monospace;color:#1e40af;line-height:1.4;">' +
          '<div style="font-weight:700;margin-bottom:4px;color:#1e3a8a;">📐 Segmented Measurements</div>' +
          '<div class="insp-op-banner" style="display:flex;justify-content:space-between;align-items:center;">' +
          '<span id="inspOpBannerA"><b>Corner A (1):</b> ' + distA + ' mm</span>' +
          '<span id="inspOpBannerW"><b>Width:</b> ' + Math.round(op.width) + ' mm</span>' +
          '<span id="inspOpBannerB"><b>(2) Corner B:</b> ' + distB + ' mm</span>' +
          '</div></div>' +
          '<div class="insp-row"><label>Distance from Corner A (1) [mm]</label><input type="number" id="inspOpDistA" value="' + distA + '" min="0" max="' + (wallL - op.width) + '" step="10"></div>' +
          '<div class="insp-row"><label>Opening Width (mm)</label><input type="number" id="inspOpW" value="' + Math.round(op.width) + '" min="400" max="3000" step="50"></div>' +
          '<div class="insp-row"><label>Distance to Corner B (2) [mm]</label><input type="number" id="inspOpDistB" value="' + distB + '" min="0" max="' + (wallL - op.width) + '" step="10"></div>' +
          '<div class="insp-row"><label>Height (mm)</label><input type="number" id="inspOpH" value="' + op.height + '" min="500" max="3500" step="50"></div>' +
          '<div class="insp-row"><label>Offset along wall (mm)</label><input type="number" id="inspOpOff" value="' + Math.round(op.offset) + '" min="' + minOff + '" max="' + maxOff + '" step="50"></div>' +
          '<div style="font-size:10.5px;color:#64748B;margin:-4px 0 10px 0;">Total Wall Length: ' + wallL + ' mm</div>' +
          (op.type === 'door' ?
            '<div class="insp-row"><label>Door Subtype</label><select id="inspOpDoorType">' +
            '<option value="single_closed"' + ((op.doorType || 'single_closed') === 'single_closed' ? ' selected' : '') + '>Single Door (Closed)</option>' +
            '<option value="double"' + (op.doorType === 'double' ? ' selected' : '') + '>Double Door</option>' +
            '<option value="sliding"' + (op.doorType === 'sliding' ? ' selected' : '') + '>Sliding Door</option>' +
            '<option value="frame_only"' + (op.doorType === 'frame_only' ? ' selected' : '') + '>Only Door Frame (Cased)</option>' +
            '</select></div>' +
            '<div class="insp-row"><label>Hinge / Handle Side</label><select id="inspOpSwing">' +
            '<option value="in-left"' + ((op.swing || 'in-left') === 'in-left' ? ' selected' : '') + '>Inwards — Left Hinge / Right Handle</option>' +
            '<option value="in-right"' + (op.swing === 'in-right' ? ' selected' : '') + '>Inwards — Right Hinge / Left Handle</option>' +
            '<option value="out-left"' + (op.swing === 'out-left' ? ' selected' : '') + '>Outwards — Left Hinge / Right Handle</option>' +
            '<option value="out-right"' + (op.swing === 'out-right' ? ' selected' : '') + '>Outwards — Right Hinge / Left Handle</option>' +
            '</select></div>' :
            '<div class="insp-row"><label>Window Subtype</label><select id="inspOpWindowType">' +
            '<option value="sliding"' + ((op.windowType || 'sliding') === 'sliding' ? ' selected' : '') + '>Sliding Window (Bypass)</option>' +
            '<option value="flapup"' + (op.windowType === 'flapup' ? ' selected' : '') + '>Flap-up (Awning/Hopper)</option>' +
            '<option value="standard"' + (op.windowType === 'standard' ? ' selected' : '') + '>Standard / Fixed</option>' +
            '</select></div>' +
            '<div class="insp-row"><label>Sill Height (mm)</label><input type="number" id="inspOpSill" value="' + (op.sillHeight || 900) + '" min="0" max="2500" step="50"></div>'
          ) +
          '<button class="btn danger full" id="inspDelOp" style="margin-top:12px">Delete ' + (op.type === 'door' ? 'Door' : 'Window') + '</button>';

        var updateOp = function (skipOffsetRead) {
          var wVal = parseFloat(document.getElementById('inspOpW').value);
          var hVal = parseFloat(document.getElementById('inspOpH').value);
          if (!isNaN(wVal) && wVal >= 200) op.width = wVal;
          if (!isNaN(hVal) && hVal >= 200) op.height = hVal;

          var curWall = self.editor.getWall(op.wallId);
          var curWallL = curWall ? Core.wallLength(curWall) : wallL;
          var curMin = Math.round(op.width / 2);
          var curMax = Math.max(curMin, Math.round(curWallL - op.width / 2));

          if (!skipOffsetRead) {
            var offEl = document.getElementById('inspOpOff');
            var offVal = offEl ? parseFloat(offEl.value) : NaN;
            if (!isNaN(offVal)) {
              op.offset = Math.max(curMin, Math.min(curMax, offVal));
            }
          } else {
            op.offset = Math.max(curMin, Math.min(curMax, op.offset));
          }

          var liveDistA = Math.max(0, Math.round(op.offset - op.width / 2));
          var liveDistB = Math.max(0, Math.round(curWallL - (op.offset + op.width / 2)));

          // Synchronize input fields if not currently being typed into
          var elA = document.getElementById('inspOpDistA');
          var elB = document.getElementById('inspOpDistB');
          var elO = document.getElementById('inspOpOff');
          var elWInput = document.getElementById('inspOpW');

          if (elA && document.activeElement !== elA) elA.value = liveDistA;
          if (elB && document.activeElement !== elB) elB.value = liveDistB;
          if (elO && document.activeElement !== elO) elO.value = Math.round(op.offset);
          if (elWInput && document.activeElement !== elWInput) elWInput.value = Math.round(op.width);

          // Update banner in real time
          var bA = document.getElementById('inspOpBannerA');
          var bW = document.getElementById('inspOpBannerW');
          var bB = document.getElementById('inspOpBannerB');
          if (bA) bA.innerHTML = '<b>Corner A (1):</b> ' + liveDistA + ' mm';
          if (bW) bW.innerHTML = '<b>Width:</b> ' + Math.round(op.width) + ' mm';
          if (bB) bB.innerHTML = '<b>(2) Corner B:</b> ' + liveDistB + ' mm';

          var dTypeEl = document.getElementById('inspOpDoorType');
          if (dTypeEl) op.doorType = dTypeEl.value;
          var wTypeEl = document.getElementById('inspOpWindowType');
          if (wTypeEl) op.windowType = wTypeEl.value;
          var swingEl = document.getElementById('inspOpSwing');
          if (swingEl) op.swing = swingEl.value;
          var sillEl = document.getElementById('inspOpSill');
          if (sillEl) {
            var sVal = parseFloat(sillEl.value);
            if (!isNaN(sVal)) op.sillHeight = sVal;
          }

          self.editor.pushHistory('Edit ' + (op.type === 'door' ? 'Door' : 'Window'));
          self.saveToLocalStorage();
          if (window.OrbixProjects && window.OrbixProjects.saveActiveProject) {
            window.OrbixProjects.saveActiveProject({ plan: self.project });
          }
          self.editor.render();
          if (typeof self.render3DHome === 'function') {
            self.render3DHome();
          }
        };

        var handleDistA = function () {
          var val = parseFloat(document.getElementById('inspOpDistA').value);
          if (!isNaN(val)) {
            var curW = op.width || 800;
            var curWall = self.editor.getWall(op.wallId);
            var curWallL = curWall ? Core.wallLength(curWall) : wallL;
            var curMin = Math.round(curW / 2);
            var curMax = Math.max(curMin, Math.round(curWallL - curW / 2));
            op.offset = Math.max(curMin, Math.min(curMax, Math.round(val + curW / 2)));
            updateOp(true);
          }
        };

        var handleDistB = function () {
          var val = parseFloat(document.getElementById('inspOpDistB').value);
          if (!isNaN(val)) {
            var curW = op.width || 800;
            var curWall = self.editor.getWall(op.wallId);
            var curWallL = curWall ? Core.wallLength(curWall) : wallL;
            var curMin = Math.round(curW / 2);
            var curMax = Math.max(curMin, Math.round(curWallL - curW / 2));
            op.offset = Math.max(curMin, Math.min(curMax, Math.round(curWallL - val - curW / 2)));
            updateOp(true);
          }
        };

        var handleWidth = function () {
          var val = parseFloat(document.getElementById('inspOpW').value);
          if (!isNaN(val) && val >= 200) {
            var prevDistA = Math.max(0, Math.round(op.offset - op.width / 2));
            op.width = val;
            var curWall = self.editor.getWall(op.wallId);
            var curWallL = curWall ? Core.wallLength(curWall) : wallL;
            var curMin = Math.round(op.width / 2);
            var curMax = Math.max(curMin, Math.round(curWallL - op.width / 2));
            op.offset = Math.max(curMin, Math.min(curMax, Math.round(prevDistA + op.width / 2)));
            updateOp(true);
          }
        };

        var elDistA = document.getElementById('inspOpDistA');
        if (elDistA) {
          elDistA.addEventListener('input', handleDistA);
          elDistA.addEventListener('change', handleDistA);
        }
        var elDistB = document.getElementById('inspOpDistB');
        if (elDistB) {
          elDistB.addEventListener('input', handleDistB);
          elDistB.addEventListener('change', handleDistB);
        }
        var elW = document.getElementById('inspOpW');
        if (elW) {
          elW.addEventListener('input', handleWidth);
          elW.addEventListener('change', handleWidth);
        }

        ['input', 'change'].forEach(function (evt) {
          var elH = document.getElementById('inspOpH');
          if (elH) elH.addEventListener(evt, function () { updateOp(false); });
          var elOff = document.getElementById('inspOpOff');
          if (elOff) elOff.addEventListener(evt, function () { updateOp(false); });
          var elDT = document.getElementById('inspOpDoorType');
          if (elDT) elDT.addEventListener(evt, function () { updateOp(false); });
          var elWT = document.getElementById('inspOpWindowType');
          if (elWT) elWT.addEventListener(evt, function () { updateOp(false); });
          var elSw = document.getElementById('inspOpSwing');
          if (elSw) elSw.addEventListener(evt, function () { updateOp(false); });
          var elSi = document.getElementById('inspOpSill');
          if (elSi) elSi.addEventListener(evt, function () { updateOp(false); });
        });

        var elDelOp = document.getElementById('inspDelOp');
        if (elDelOp) {
          elDelOp.addEventListener('click', function () {
            self.editor.deleteSelected();
            self.saveToLocalStorage();
            if (window.OrbixProjects && window.OrbixProjects.saveActiveProject) {
              window.OrbixProjects.saveActiveProject({ plan: self.project });
            }
            if (typeof self.render3DHome === 'function') {
              self.render3DHome();
            }
          });
        }
      } else if (sel.type === 'furniture') {
        var fn = null;
        for (var f = 0; f < this.project.plan.furniture.length; f++) {
          if (this.project.plan.furniture[f].id === sel.id) { fn = this.project.plan.furniture[f]; break; }
        }
        if (!fn) return;

        // Dedicated Inspector for 3D Decors & Custom Imported Models
        if (fn.isDecor || fn.category === 'decor' || fn.category === 'appliance_decor') {
          var isParamItem = !!(fn.isParametric || (fn.catalogItemId && /^para_/.test(fn.catalogItemId)) || (fn.id && /^para_/.test(fn.id)));
          var hasModel = !!(fn.modelUrl || fn.blobUrl || isParamItem);
          var catalogTotal = (window.ORBIX_DECORS_CATALOG && window.ORBIX_DECORS_CATALOG.length) || 134;
          var decorHtml =
            '<div class="insp-header" style="margin-bottom:12px;">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
            '<div style="font-size:14px;font-weight:700;color:#1e293b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">🌿 ' + (fn.name || 'Decor Item') + '</div>' +
            '<span style="font-size:10px;font-weight:700;background:#dcfce7;color:#15803d;padding:2px 8px;border-radius:12px;border:1px solid #86efac;white-space:nowrap;">₹0 BOQ</span>' +
            '</div>' +
            '<div style="font-size:11px;color:#15803d;margin-top:2px;">Excluded from Woodwork quotation</div>' +
            '</div>' +

            // Name
            '<div class="insp-group" style="margin-bottom:12px;">' +
            '<label style="font-size:11px;font-weight:600;color:#475569;display:block;margin-bottom:4px;">Item Name / Label</label>' +
            '<input type="text" id="inspDecorName" class="form-input" value="' + (fn.name || '') + '" style="width:100%;font-size:12px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:5px;box-sizing:border-box;">' +
            '</div>' +

            // 3D Model Attachment Status & Replace Button
            '<div style="background:#f8fafc;border:1px solid ' + (hasModel ? '#bbf7d0' : '#fed7aa') + ';border-radius:8px;padding:12px;margin-bottom:14px;">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">' +
            '<span style="font-size:11px;font-weight:700;color:#334155;text-transform:uppercase;letter-spacing:0.5px;">📦 3D Model</span>' +
            '<span style="font-size:10.5px;font-weight:600;color:' + (hasModel ? '#15803d' : '#c2410c') + ';">' + (isParamItem && !fn.modelUrl && !fn.blobUrl ? '📐 Parametric 3D' : (hasModel ? '✅ Attached' : '⚠️ Box Placeholder')) + '</span>' +
            '</div>' +
            '<div style="font-size:11.5px;color:#64748b;margin-bottom:10px;">' +
            (isParamItem && !fn.modelUrl && !fn.blobUrl
              ? 'Editable Parametric 3D model — change W × H × D below anytime.'
              : (hasModel ? '3D model is active in 3D Studio.' : 'No 3D model attached yet. Pick from catalog or upload a .glb model to replace this box.')) +
            '</div>' +
            '<div style="display:flex;flex-direction:column;gap:6px;">' +
            '<button type="button" class="btn small" id="inspDecorPickCatalogBtn" style="width:100%;font-size:11.5px;font-weight:600;padding:6px 10px;background:#15803d;color:#ffffff;border:none;border-radius:5px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;">' +
            '<span>✨</span> <span>Choose from 3D Catalog (' + catalogTotal + ' Models)</span>' +
            '</button>' +
            '<button type="button" class="btn small" id="inspDecorUploadModelBtn" style="width:100%;font-size:11.5px;font-weight:600;padding:6px 10px;background:#3b82f6;color:#ffffff;border:none;border-radius:5px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;">' +
            '<span>📁</span> <span>' + (hasModel ? 'Upload / Replace .glb Model' : 'Upload Custom .glb Model') + '</span>' +
            '</button>' +
            '</div>' +
            '<input type="file" id="inspDecorGlbInput" accept=".glb,.gltf,.skp" style="display:none;">' +
            '<div id="inspDecorUploadStatus" style="display:none;font-size:11px;color:#166534;margin-top:6px;font-weight:600;"></div>' +
            '</div>' +

            // Dimensions W x H x D
            '<div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:12px;margin-bottom:14px;">' +
            '<div style="font-size:11px;font-weight:700;color:#334155;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:8px;">📐 Dimensions (mm)</div>' +
            '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:10px;">' +
            '<div>' +
            '<label style="font-size:10.5px;font-weight:600;color:#64748b;display:block;margin-bottom:3px;">Width</label>' +
            '<input type="number" id="inspDecorW" value="' + (fn.dimensions.W || 900) + '" step="50" style="width:100%;font-size:11.5px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;box-sizing:border-box;">' +
            '</div>' +
            '<div>' +
            '<label style="font-size:10.5px;font-weight:600;color:#64748b;display:block;margin-bottom:3px;">Height</label>' +
            '<input type="number" id="inspDecorH" value="' + (fn.dimensions.H || 1800) + '" step="50" style="width:100%;font-size:11.5px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;box-sizing:border-box;">' +
            '</div>' +
            '<div>' +
            '<label style="font-size:10.5px;font-weight:600;color:#64748b;display:block;margin-bottom:3px;">Depth</label>' +
            '<input type="number" id="inspDecorD" value="' + (fn.dimensions.D || 700) + '" step="50" style="width:100%;font-size:11.5px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;box-sizing:border-box;">' +
            '</div>' +
            '</div>' +

            // Elevation
            '<div>' +
            '<label style="font-size:10.5px;font-weight:600;color:#64748b;display:block;margin-bottom:3px;">Mounting Elevation (AFFL mm)</label>' +
            '<input type="number" id="inspDecorElev" value="' + (parseFloat(fn.elevation) || 0) + '" step="50" style="width:100%;font-size:11.5px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;box-sizing:border-box;">' +
            '</div>' +
            '</div>' +

            // Actions: Rotate & Delete
            '<div style="display:flex;gap:8px;">' +
            '<button type="button" class="btn small" id="inspDecorRotateBtn" style="flex:1;font-size:11.5px;padding:6px;background:#f1f5f9;color:#334155;border:1px solid #cbd5e1;border-radius:5px;cursor:pointer;">↻ Rotate 90°</button>' +
            '<button type="button" class="btn small danger" id="inspDecorDeleteBtn" style="flex:1;font-size:11.5px;padding:6px;background:#fee2e2;color:#b91c1c;border:1px solid #fecaca;border-radius:5px;cursor:pointer;">🗑️ Delete Item</button>' +
            '</div>';

          panel.innerHTML = decorHtml;

          // Wire up listeners
          var nameInp = document.getElementById('inspDecorName');
          if (nameInp) {
            nameInp.addEventListener('change', function () {
              fn.name = nameInp.value.trim() || 'Decor Item';
              self.editor.pushHistory('Rename Decor');
              self.saveToLocalStorage();
              if (self.render3DHome) self.render3DHome(true);
            });
          }

          var pickCatBtn = document.getElementById('inspDecorPickCatalogBtn');
          if (pickCatBtn) {
            pickCatBtn.addEventListener('click', function () {
              self._targetDecorForCatalogPick = fn;
              self.openDecorModal();
            });
          }

          var uploadBtn = document.getElementById('inspDecorUploadModelBtn');
          var fileInp = document.getElementById('inspDecorGlbInput');

          if (uploadBtn && fileInp) {
            uploadBtn.addEventListener('click', function () {
              fileInp.click();
            });

            fileInp.addEventListener('change', function () {
              var files = fileInp.files;
              if (!files || !files.length) return;
              var f = files[0];
              var blobUrl = (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') ? URL.createObjectURL(f) : null;
              fn.blobUrl = blobUrl;
              fn.modelFormat = 'glb';

              // Robust parsing via ArrayBuffer to avoid atob and quota limits
              var reader = new FileReader();
              reader.onload = function (ev) {
                var buffer = ev.target.result;
                if (window.OrbixModelDB && typeof window.OrbixModelDB.save === 'function') {
                  window.OrbixModelDB.save(fn.id, buffer);
                }
                function parseLoadedBuffer() {
                  if (!window.THREE || !window.THREE.GLTFLoader) {
                    if (typeof window.ensureGLTFLoader === 'function') {
                      window.ensureGLTFLoader(parseLoadedBuffer);
                    } else {
                      setTimeout(parseLoadedBuffer, 80);
                    }
                    return;
                  }
                  try {
                    var loader = new THREE.GLTFLoader();
                    loader.parse(buffer, '', function (gltf) {
                      self._lastScene = gltf.scene;
                      var archCtor = window.Orbix3D || window.ArchitecturalRenderer;
                      if (archCtor && archCtor._gltfCache) {
                        archCtor._gltfCache[fn.id] = gltf.scene;
                        if (blobUrl) archCtor._gltfCache[blobUrl] = gltf.scene;
                      }
                      var measured = (archCtor && typeof archCtor.measureCleanGLB === 'function')
                        ? archCtor.measureCleanGLB(gltf.scene, 'auto', gltf.parser && gltf.parser.json)
                        : null;
                      if (measured) {
                        fn.dimensions.W = measured.wMm;
                        fn.dimensions.H = measured.hMm;
                        fn.dimensions.D = measured.dMm;
                      } else {
                        gltf.scene.updateMatrixWorld(true);
                        var bbox = new THREE.Box3().setFromObject(gltf.scene);
                        var size = new THREE.Vector3();
                        bbox.getSize(size);
                        var maxDim = Math.max(size.x, size.y, size.z);
                        var scale = (maxDim > 0.005 && maxDim < 12) ? 1000 : ((maxDim >= 12 && maxDim < 320) ? 10 : (maxDim > 15000 ? 0.001 : 1));
                        var wMm = Math.max(10, Math.round(size.x * scale));
                        var hMm = Math.max(10, Math.round(size.y * scale));
                        var dMm = Math.max(10, Math.round(size.z * scale));
                        fn.dimensions.W = wMm;
                        fn.dimensions.H = hMm;
                        fn.dimensions.D = dMm;
                      }
                      fn.userEditedDims = true;

                      fn.modelUrl = blobUrl || ('model_' + fn.id);
                      self.editor.pushHistory('Attach 3D Model');
                      self.saveToLocalStorage();
                      if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
                      self.highlight3DFurniture(fn.id);
                      self.renderInspector(self.editor.selected);
                      if (typeof window.showToast === 'function') {
                        window.showToast('✅ 3D Model attached: ' + f.name);
                      }
                    }, function (err) {
                      console.warn('[Orbix] GLTF parse error:', err);
                      fn.modelUrl = blobUrl;
                      self.saveToLocalStorage();
                      if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
                      self.renderInspector(self.editor.selected);
                    });
                  } catch (parseEx) {
                    console.warn('[Orbix] GLTF parse exception:', parseEx);
                  }
                }
                parseLoadedBuffer();
              };
              reader.readAsArrayBuffer(f);
            });
          }

          var wInp = document.getElementById('inspDecorW');
          var hInp = document.getElementById('inspDecorH');
          var dInp = document.getElementById('inspDecorD');
          var elevInp = document.getElementById('inspDecorElev');

          function updateDims() {
            if (wInp) fn.dimensions.W = Math.max(10, parseFloat(wInp.value) || fn.dimensions.W);
            if (hInp) fn.dimensions.H = Math.max(10, parseFloat(hInp.value) || fn.dimensions.H);
            if (dInp) fn.dimensions.D = Math.max(10, parseFloat(dInp.value) || fn.dimensions.D);
            fn.userEditedDims = true;
            if (elevInp) {
              fn.elevation = parseFloat(elevInp.value) || 0;
              if (fn.pos) fn.pos.z = fn.elevation;
            }
            self.editor.pushHistory('Update Decor Dimensions');
            self.saveToLocalStorage();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
            self.editor.render();
          }

          if (wInp) wInp.addEventListener('change', updateDims);
          if (hInp) hInp.addEventListener('change', updateDims);
          if (dInp) dInp.addEventListener('change', updateDims);
          if (elevInp) elevInp.addEventListener('change', function () {
            fn._userElevated = true;
            updateDims();
          });

          var rotBtn = document.getElementById('inspDecorRotateBtn');
          if (rotBtn) {
            rotBtn.addEventListener('click', function () {
              fn.rotY = ((fn.rotY || 0) + Math.PI / 2) % (Math.PI * 2);
              self.editor.pushHistory('Rotate Decor');
              self.saveToLocalStorage();
              if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
              self.editor.render();
            });
          }

          var delBtn = document.getElementById('inspDecorDeleteBtn');
          if (delBtn) {
            delBtn.addEventListener('click', function () {
              var fIdx = self.project.plan.furniture.findIndex(function (it) { return it.id === fn.id; });
              if (fIdx !== -1) {
                self.project.plan.furniture.splice(fIdx, 1);
                self.editor.selected = [];
                self.editor.pushHistory('Delete Decor Item');
                self.saveToLocalStorage();
                if (self.render3DHome) self.render3DHome(true);
                self.editor.render();
                self.renderInspector([]);
                if (typeof window.showToast === 'function') {
                  window.showToast('🗑️ Deleted ' + fn.name);
                }
              }
            });
          }

          return;
        }

        var rooms = this.project.plan.rooms || [];
        var roomOptions = '<option value="">(None / General)</option>';
        for (var r = 0; r < rooms.length; r++) {
          roomOptions += '<option value="' + rooms[r].id + '"' + (fn.roomId === rooms[r].id ? ' selected' : '') + '>' + rooms[r].name + '</option>';
        }

        var shutterFinish = (fn.materials && fn.materials.shutter && fn.materials.shutter.finish) ||
          (fn.unitConfig && fn.unitConfig.shutterCol) || 'Navy Blue Matte';
        var carcassFinish = (fn.materials && fn.materials.carcass && fn.materials.carcass.finish) ||
          (fn.unitConfig && fn.unitConfig.carcass) || 'Gloss White';
        var inferPbrDefaults = function (finName) {
          var s = String(finName || '').toLowerCase();
          if (s.indexOf('metal') !== -1 || s.indexOf('brass') !== -1 || s.indexOf('copper') !== -1 || s.indexOf('champagne') !== -1) {
            return { pbrFinish: 'metallic', roughness: 0.24, metalness: 0.88 };
          }
          if (s.indexOf('gloss') !== -1 || s.indexOf('acrylic') !== -1 || s.indexOf('6601') !== -1 || s.indexOf('6620') !== -1 || s.indexOf('6630') !== -1 || s.indexOf('6640') !== -1 || s.indexOf('6650') !== -1 || s.indexOf('6660') !== -1) {
            return { pbrFinish: 'gloss', roughness: 0.05, metalness: 0.04 };
          }
          if (s.indexOf('wood') !== -1 || s.indexOf('walnut') !== -1 || s.indexOf('teak') !== -1 || s.indexOf('oak') !== -1 || s.indexOf('wenge') !== -1 || /3410|3411|2204|2210|4402|2220|2230|2240|3420/.test(s)) {
            return { pbrFinish: 'wood', roughness: 0.50, metalness: 0.02 };
          }
          return { pbrFinish: 'matte', roughness: 0.62, metalness: 0.02 };
        };
        var shDefPbr = inferPbrDefaults(shutterFinish);
        var shPbrSrc = (fn.unitConfig && fn.unitConfig.shutterPbr) || (fn.materials && fn.materials.shutter) || {};
        var shPbrPreset = shPbrSrc.pbrFinish || 'auto';
        var shPbrRough = (shPbrSrc.roughness !== undefined && isFinite(parseFloat(shPbrSrc.roughness))) ? parseFloat(shPbrSrc.roughness) : shDefPbr.roughness;
        var shPbrMetal = (shPbrSrc.metalness !== undefined && isFinite(parseFloat(shPbrSrc.metalness))) ? parseFloat(shPbrSrc.metalness) : shDefPbr.metalness;
        var crDefPbr = inferPbrDefaults(carcassFinish);
        var crPbrSrc = (fn.unitConfig && fn.unitConfig.carcassPbr) || (fn.materials && fn.materials.carcass) || {};
        var crPbrPreset = crPbrSrc.pbrFinish || 'auto';
        var crPbrRough = (crPbrSrc.roughness !== undefined && isFinite(parseFloat(crPbrSrc.roughness))) ? parseFloat(crPbrSrc.roughness) : crDefPbr.roughness;
        var crPbrMetal = (crPbrSrc.metalness !== undefined && isFinite(parseFloat(crPbrSrc.metalness))) ? parseFloat(crPbrSrc.metalness) : crDefPbr.metalness;
        var curHandle = (fn.unitConfig && fn.unitConfig.handle) || fn.handleType || 'bar';
        var curHFinish = (fn.unitConfig && (fn.unitConfig.hfinish || fn.unitConfig.handleFinish)) || fn.handleFinish || 'black';
        var shuttersCount = (fn.unitConfig && fn.unitConfig.shutters !== undefined) ? fn.unitConfig.shutters : (fn.dimensions.W > 1200 ? 3 : fn.dimensions.W > 600 ? 2 : 1);
        var drawersCount = (fn.unitConfig && fn.unitConfig.drawers !== undefined) ? fn.unitConfig.drawers : 0;
        var isGLUnit = /(^|\b|_|-|\s)gl(\b|_|-|\s|\d+|$)/i.test(String(fn.name || '') + ' ' + String(fn.code || '') + ' ' + String(fn.id || ''));
        var doorStyle = (fn.unitConfig && fn.unitConfig.dstyle) || (isGLUnit ? 'glass' : 'slab');
        if (isGLUnit && (!doorStyle || doorStyle === 'slab')) doorStyle = 'glass';
        var handleType = (fn.unitConfig && fn.unitConfig.handle) || 'gprof';
        var isWall = (window.OrbixCore && window.OrbixCore.isWallUnit) ?
          window.OrbixCore.isWallUnit(fn.category, fn.name, fn.code || fn.catalogItemId, fn.costCategory) :
          ((fn.category && fn.category.toLowerCase().indexOf('wall') !== -1) ||
            (fn.name && fn.name.toLowerCase().indexOf('wall') !== -1) ||
            fn.category === 'kitchen_wall' ||
            /(^|\b|_|-)(wm|wcm)($|\b|_|-|\d+)/i.test(fn.name));

        var isKitchenBase = !isWall && (
          fn.category === 'kitchen_base' || fn.category === 'kitchen_fm' || fn.category === 'kitchen_corner' || fn.category === 'kitchen_drawers' ||
          /(^|\b|_|-)(fm|fcm|fbcm)($|\b|_|-|\d+)/i.test(fn.name) ||
          (fn.id && /(^|\b|_|-)(fm|fcm|fbcm)($|\b|_|-|\d+)/i.test(fn.id)) ||
          (fn.catalogItemId && /(^|\b|_|-)(fm|fcm|fbcm)($|\b|_|-|\d+)/i.test(fn.catalogItemId)) ||
          (fn.costCategory && (fn.costCategory.indexOf('FM') !== -1 || fn.costCategory.indexOf('Base') !== -1 || fn.costCategory.indexOf('D2/D3') !== -1))
        );
        var isBaseUnit = !isWall && (isKitchenBase || fn.category === 'kitchen_base' || fn.category === 'kitchen_fm' || fn.category === 'kitchen_corner' || fn.category === 'kitchen_drawers' || fn.category === 'crockery' || fn.category === 'vanity' || fn.category === 'tv_unit' || (fn.category && fn.category.indexOf('base') !== -1) || (fn.name && fn.name.toLowerCase().indexOf('base') !== -1));
        var isTvOrVanity = (fn.category === 'tv_unit' || fn.category === 'vanity' || (fn.name && (fn.name.toLowerCase().indexOf('tv') !== -1 || fn.name.toLowerCase().indexOf('vanity') !== -1)));
        var isWardrobeOrTall = (fn.category === 'wardrobe' || fn.category === 'kitchen_tall' || (fn.name && (fn.name.toLowerCase().indexOf('wardrobe') !== -1 || fn.name.toLowerCase().indexOf('tall') !== -1 || fn.name.toLowerCase().indexOf('tbm') !== -1)));
        var counterType = (fn.unitConfig && fn.unitConfig.counter) || (isBaseUnit ? 'granite_black_galaxy' : 'none');
        if (counterType === 'BLUE' || counterType === 'black' || counterType === 'galaxy') counterType = 'granite_black_galaxy';
        var hasHob = !!(fn.unitConfig && (fn.unitConfig.appliance === 'hob' || fn.unitConfig.hasHob));
        var hasSink = !!(fn.unitConfig && (fn.unitConfig.appliance === 'sink' || fn.unitConfig.hasSink));

        if (!fn.shutterColors) fn.shutterColors = [];
        if (!fn.shutterMaterials) fn.shutterMaterials = [];
        if (!fn.shutterStates) fn.shutterStates = [];

        var catInsp = (fn.category || '').toLowerCase();
        var nmInsp = (fn.name || '').toLowerCase();
        var idInsp = (fn.id || '').toLowerCase();
        var cdInsp = (fn.code || fn.catalogItemId || '').toLowerCase();
        var isLoftInsp = (catInsp.indexOf('loft') !== -1 || nmInsp.indexOf('loft') !== -1 || idInsp.indexOf('loft') !== -1 || cdInsp.indexOf('loft') !== -1);
        var isOpenBoxInsp = (nmInsp.indexOf('open box') !== -1 || nmInsp.indexOf('open_box') !== -1 || idInsp.indexOf('ob-') === 0 || idInsp.indexOf('open-box') !== -1 || cdInsp.indexOf('ob-') === 0);
        var isSpiceInsp = !isOpenBoxInsp && (catInsp.indexOf('spice') !== -1 || nmInsp.indexOf('spice') !== -1 || idInsp.indexOf('spice') !== -1 || idInsp.indexOf('sr-') === 0);
        var isRollingInsp = !!(
          idInsp === 'wfm60-roll' || cdInsp === 'wfm60-roll' || /rolling\s*shutter|wfm.*roll/i.test(nmInsp + ' ' + idInsp) ||
          (fn.unitConfig && (fn.unitConfig.isRollingShutter || fn.unitConfig.shutterType === 'rolling_shutter'))
        );
        var isWallInsp = !isLoftInsp && !isRollingInsp && isWall;
        if (isLoftInsp) {
          isWall = true;
        }
        var defInspElev = isRollingInsp ? 820 : (isLoftInsp ? 2100 : (isOpenBoxInsp ? 1500 : (isSpiceInsp ? 1350 : (isWallInsp ? 1500 : 0))));

        var curElev = (fn.elevation !== undefined && fn.elevation !== null && fn.elevation !== '' && (!isWallInsp && !isLoftInsp && !isSpiceInsp && !isOpenBoxInsp && !isRollingInsp || parseFloat(fn.elevation) > 0)) ?
          parseFloat(fn.elevation) :
          ((fn.pos && fn.pos.z !== undefined && fn.pos.z !== null && (!isWallInsp && !isLoftInsp && !isSpiceInsp && !isOpenBoxInsp && !isRollingInsp || parseFloat(fn.pos.z) > 0)) ? parseFloat(fn.pos.z) : defInspElev);

        var hasLegs = false;
        if (!isWall && !isLoftInsp) {
          if (fn.unitConfig && fn.unitConfig.hasLegs !== undefined) {
            hasLegs = !!fn.unitConfig.hasLegs;
          } else if (fn.unitConfig && fn.unitConfig.mountType !== undefined) {
            hasLegs = (fn.unitConfig.mountType !== 'floating');
          } else if (isTvOrVanity) {
            hasLegs = (parseFloat(curElev) <= 50);
          } else if (isWardrobeOrTall || isBaseUnit) {
            hasLegs = true;
          }
        }

        var shutterItemsHtml = '';
        for (var s = 0; s < shuttersCount; s++) {
          var rawCol = (fn.shutterColors && fn.shutterColors[s]);
          var fallbackHex = (shutterFinish.indexOf('White') !== -1 ? '#edebe4' : shutterFinish.indexOf('Sage') !== -1 ? '#7a8875' : shutterFinish.indexOf('Oak') !== -1 ? '#c8b293' : '#6e4e35');
          var sColor = toValidHexColor(rawCol, toValidHexColor(shutterFinish, fallbackHex));
          var sMat = (fn.shutterMaterials && fn.shutterMaterials[s]) || shutterFinish;
          var sOpen = !!(fn.shutterStates && fn.shutterStates[s]);

          shutterItemsHtml +=
            '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:6px 8px;margin-bottom:6px;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">' +
            '<span style="font-weight:600;font-size:11px;color:#334155;">Shutter ' + (s + 1) + ' (' + (s % 2 === 0 ? 'Left' : 'Right') + ')</span>' +
            '<button class="btn small inspShutterToggle" data-sidx="' + s + '" style="font-size:10px;padding:2px 8px;background:' + (sOpen ? '#10b981' : '#f1f5f9') + ';color:' + (sOpen ? '#ffffff' : '#334155') + ';border-color:' + (sOpen ? '#059669' : '#cbd5e1') + '">' + (sOpen ? 'Open 🚪' : 'Closed') + '</button>' +
            '</div>' +
            '<div style="display:flex;gap:6px;align-items:center;">' +
            '<input type="color" class="inspShutterColorInput" data-sidx="' + s + '" value="' + sColor + '" style="width:28px;height:24px;padding:0;border:1px solid #cbd5e1;border-radius:4px;cursor:pointer;">' +
            '<select class="inspShutterMatSelect" data-sidx="' + s + '" style="flex:1;font-size:11px;padding:3px 4px;border:1px solid #cbd5e1;border-radius:4px;">' +
            '<option value="Brazilian Horizontal Walnut"' + (sMat.indexOf('Walnut') !== -1 ? ' selected' : '') + '>Brazilian Walnut</option>' +
            '<option value="Absolute White"' + (sMat.indexOf('White') !== -1 || sMat.indexOf('Gloss') !== -1 ? ' selected' : '') + '>Absolute White Gloss</option>' +
            '<option value="Sage Green Matte"' + (sMat.indexOf('Sage') !== -1 ? ' selected' : '') + '>Sage Green Matte</option>' +
            '<option value="Sonoma Oak"' + (sMat.indexOf('Oak') !== -1 ? ' selected' : '') + '>Sonoma Oak</option>' +
            '<option value="Concrete Look"' + (sMat.indexOf('Concrete') !== -1 ? ' selected' : '') + '>Concrete Look</option>' +
            '</select>' +
            '</div>' +
            '</div>';
        }

        var drawerItemsHtml = '';
        if (drawersCount > 0) {
          if (!fn.drawerStates) fn.drawerStates = [];
          for (var d = 0; d < drawersCount; d++) {
            var dOpen = !!(fn.drawerStates && fn.drawerStates[d]);
            drawerItemsHtml +=
              '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:6px 8px;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;">' +
              '<span style="font-weight:600;font-size:11px;color:#334155;">Drawer ' + (d + 1) + '</span>' +
              '<button class="btn small inspDrawerToggle" data-didx="' + d + '" style="font-size:10px;padding:2px 8px;background:' + (dOpen ? '#10b981' : '#f1f5f9') + ';color:' + (dOpen ? '#ffffff' : '#334155') + ';border-color:' + (dOpen ? '#059669' : '#cbd5e1') + '">' + (dOpen ? 'Open 🗄' : 'Closed') + '</button>' +
              '</div>';
          }
        }

        var drawerSectionHtml = '';
        if (drawersCount > 0) {
          drawerSectionHtml =
            '<div style="margin:8px 0 8px 0;padding:8px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:6px;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">' +
            '<span style="font-weight:700;font-size:11.5px;color:#166534;">🗄 Drawers</span>' +
            '<div style="display:flex;gap:4px;">' +
            '<button class="btn small" id="inspDrawerOpenAll" style="font-size:10px;padding:2px 6px;">Open All</button>' +
            '<button class="btn small" id="inspDrawerCloseAll" style="font-size:10px;padding:2px 6px;">Close All</button>' +
            '</div></div>' +
            drawerItemsHtml +
            '</div>';
        }

        var isSliding = (fn.unitConfig && (fn.unitConfig.doorType === "sliding" || fn.unitConfig.type === "sliding")) ||
          fn.doorType === "sliding" ||
          fn.type === "sliding" ||
          (fn.modelType && /sliding/i.test(fn.modelType)) ||
          (fn.name && /sliding/i.test(fn.name));

        var isLCornerUnit = !!(
          (fn.unitConfig && (fn.unitConfig.geometryType === 'l_shaped_corner' || fn.unitConfig.unitType === 'fbcm' || fn.unitConfig.unitType === 'wbcm' || (fn.unitConfig.corner && fn.unitConfig.corner.enabled))) ||
          fn.catalogItemId === 'fbcm' || fn.id === 'fbcm' || fn.id === 'f_fbcm_1' || fn.catalogItemId === 'fbcm-1500' || fn.catalogItemId === 'wbcm' ||
          (fn.id && /fbcm|wbcm/i.test(fn.id)) ||
          (fn.catalogItemId && /fbcm|wbcm/i.test(fn.catalogItemId)) ||
          (fn.code && /fbcm|wbcm/i.test(fn.code)) ||
          (fn.name && /l[-_ ]*shaped.*corner|\bwbcm\b|\bfbcm\b/i.test(fn.name))
        );
        var isWallCornerU = Core.isWallUnit ? Core.isWallUnit(fn.category, fn.name, fn.code || fn.catalogItemId, fn.costCategory) : (fn.elevation >= 1000 || (fn.unitConfig && fn.unitConfig.ctype === 'kwall'));
        var defCornerLeg = isWallCornerU ? 600 : 900;
        var defCornerD = isWallCornerU ? 300 : 550;
        var curLegW = (fn.unitConfig && fn.unitConfig.corner && fn.unitConfig.corner.legW) || fn.dimensions.W || defCornerLeg;
        var curLegD = (fn.unitConfig && fn.unitConfig.corner && fn.unitConfig.corner.legD) || (fn.dimensions.D && fn.dimensions.D >= 500 ? fn.dimensions.D : (fn.dimensions.W || defCornerLeg));
        var curCornerDepth = (fn.unitConfig && fn.unitConfig.corner && fn.unitConfig.corner.depth) || (fn.dimensions.D && fn.dimensions.D < curLegW ? fn.dimensions.D : defCornerD);
        var curShutterA = Math.max(0, Math.round(curLegW - curCornerDepth));
        var curShutterB = Math.max(0, Math.round(curLegD - curCornerDepth));
        var fbcmHtml = !isLCornerUnit ? '' : (
          '<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:10px;margin-bottom:10px;box-shadow:0 1px 2px rgba(0,0,0,0.03);">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
          '<span style="font-size:11px;font-weight:700;color:#1e40af;text-transform:uppercase;letter-spacing:0.5px;">📐 L-Corner Both Sides & Shutters</span>' +
          '<span style="font-size:10px;color:#3b82f6;font-weight:600;">Independent Wings</span>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px;">' +
          '<div>' +
          '<label style="font-size:10px;font-weight:700;color:#1e3a8a;display:block;margin-bottom:2px;">Side 1 (Arm A) Length</label>' +
          '<input type="number" id="inspFbcmLegW" value="' + curLegW + '" step="50" style="width:100%;font-size:11.5px;padding:4px 6px;border:1px solid #93c5fd;border-radius:4px;font-weight:600;color:#1e3a8a;">' +
          '</div>' +
          '<div>' +
          '<label style="font-size:10px;font-weight:700;color:#1e3a8a;display:block;margin-bottom:2px;">Shutter 1 (Arm A)</label>' +
          '<input type="number" id="inspFbcmShutterA" value="' + curShutterA + '" step="50" style="width:100%;font-size:11.5px;padding:4px 6px;border:1px solid #93c5fd;border-radius:4px;font-weight:600;color:#1d4ed8;">' +
          '</div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px;">' +
          '<div>' +
          '<label style="font-size:10px;font-weight:700;color:#1e3a8a;display:block;margin-bottom:2px;">Side 2 (Arm B) Length</label>' +
          '<input type="number" id="inspFbcmLegD" value="' + curLegD + '" step="50" style="width:100%;font-size:11.5px;padding:4px 6px;border:1px solid #93c5fd;border-radius:4px;font-weight:600;color:#1e3a8a;">' +
          '</div>' +
          '<div>' +
          '<label style="font-size:10px;font-weight:700;color:#1e3a8a;display:block;margin-bottom:2px;">Shutter 2 (Arm B)</label>' +
          '<input type="number" id="inspFbcmShutterB" value="' + curShutterB + '" step="50" style="width:100%;font-size:11.5px;padding:4px 6px;border:1px solid #93c5fd;border-radius:4px;font-weight:600;color:#1d4ed8;">' +
          '</div>' +
          '</div>' +
          '<div class="insp-row" style="margin-bottom:0;">' +
          '<label style="color:#1e3a8a;font-weight:600;">Corner Carcass Depth</label>' +
          '<input type="number" id="inspFbcmDepth" value="' + curCornerDepth + '" step="10" style="border:1px solid #93c5fd;border-radius:4px;">' +
          '</div>' +
          '</div>'
        );

        panel.innerHTML =
          '<div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #e2e8f0;padding-bottom:8px;margin-bottom:12px;">' +
          '<div><div style="font-size:13px;font-weight:700;color:#0f172a;">Unit Properties</div><div style="font-size:11px;color:#64748b;">' + (fn.name || "Modular Cabinet") + '</div></div>' +
          '<span style="font-size:10.5px;font-weight:600;background:' + (isRollingInsp ? "#ecfdf5;color:#047857;border:1px solid #a7f3d0;" : (isWall ? "#fef3c7;color:#b45309;border:1px solid #fde68a;" : isSliding ? "#f3e8ff;color:#7e22ce;border:1px solid #e9d5ff;" : "#e0f2fe;color:#0369a1;border:1px solid #bae6fd;")) + ';padding:2px 8px;border-radius:12px;">' +
          (isRollingInsp ? "Countertop Rolling Shutter (750mm)" : (isWall ? "Wall-Mounted (1500mm)" : isSliding ? "Sliding Wardrobe" : "Floor Unit (0mm)")) + '</span>' +
          '</div>' +

          // ── Card 1: Identity & Room ──
          '<div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:10px;margin-bottom:10px;box-shadow:0 1px 2px rgba(0,0,0,0.03);">' +
          '<div style="font-size:11px;font-weight:700;color:#475569;margin-bottom:8px;text-transform:uppercase;letter-spacing:0.5px;">🏷️ Identity & Room</div>' +
          '<div class="insp-row" style="margin-bottom:6px;"><label>Item Name</label><input type="text" id="inspFurnName" value="' + fn.name + '"></div>' +
          '<div class="insp-row"><label>Room Assignment</label><select id="inspFurnRoom">' + roomOptions + '</select></div>' +
          '</div>' +

          // ── Card 2: Dimensions & Mounting Elevation ──
          '<div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:10px;margin-bottom:10px;box-shadow:0 1px 2px rgba(0,0,0,0.03);">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
          '<span style="font-size:11px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:0.5px;">📐 Dimensions (mm)</span>' +
          '<span style="font-size:10px;color:#94a3b8;">W × H × D</span>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:8px;">' +
          '<div><label style="font-size:10px;font-weight:600;color:#64748b;display:block;margin-bottom:2px;">Width</label><input type="number" id="inspFurnW" value="' + fn.dimensions.W + '" step="50" style="width:100%;font-size:11.5px;padding:4px 6px;"></div>' +
          '<div><label style="font-size:10px;font-weight:600;color:#64748b;display:block;margin-bottom:2px;">Height</label><input type="number" id="inspFurnH" value="' + fn.dimensions.H + '" step="50" style="width:100%;font-size:11.5px;padding:4px 6px;"></div>' +
          '<div><label style="font-size:10px;font-weight:600;color:#64748b;display:block;margin-bottom:2px;">Depth</label><input type="number" id="inspFurnD" value="' + fn.dimensions.D + '" step="50" style="width:100%;font-size:11.5px;padding:4px 6px;"></div>' +
          '</div>' +
          '<div class="insp-row" style="margin-bottom:4px;"><label>Floor Elevation (AFFL)</label><input type="number" id="inspFurnElev" value="' + curElev + '" step="50" min="0" max="3000"></div>' +
          '<div style="display:flex;gap:4px;margin-top:6px;">' +
          '<button type="button" class="btn small" id="btnPresetFloor" style="flex:1;font-size:10px;padding:3px;background:#f8fafc;border:1px solid #cbd5e1;">Floor (0 mm)</button>' +
          '<button type="button" class="btn small" id="btnPresetCounter" style="flex:1;font-size:10px;padding:3px;background:#ecfdf5;border:1px solid #a7f3d0;color:#047857;">Counter (820 mm)</button>' +
          '<button type="button" class="btn small" id="btnPresetWall" style="flex:1;font-size:10px;padding:3px;background:#fef3c7;border:1px solid #fde68a;color:#92400e;">Wall (1500 mm)</button>' +
          '<button type="button" class="btn small" id="btnPresetLoft" style="flex:1;font-size:10px;padding:3px;background:#ede9fe;border:1px solid #ddd6fe;color:#5b21b6;">Loft (2100 mm)</button>' +
          '</div>' +
          '<div style="margin-top:6px;">' +
          '<button type="button" class="btn small full" id="inspFocusUnitBtn3D" style="font-size:11px;padding:4px;background:#059669;color:#ffffff;border:none;border-radius:4px;cursor:pointer;font-weight:600;">🎯 Zoom / Focus Unit in 3D</button>' +
          '</div>' +
          '</div>' +

          fbcmHtml +

          // ── Card 3: Door Style & Mechanisms ──
          '<div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:10px;margin-bottom:10px;box-shadow:0 1px 2px rgba(0,0,0,0.03);">' +
          '<div style="font-size:11px;font-weight:700;color:#475569;margin-bottom:8px;text-transform:uppercase;letter-spacing:0.5px;">🚪 Doors & Mechanism</div>' +
          '<div class="insp-row" style="margin-bottom:6px;"><label>Mechanism</label><select id="inspFurnDoorMech">' +
          '<option value="hinged"' + (!isSliding ? " selected" : "") + '>Hinged Doors (Pivot Swing)</option>' +
          '<option value="sliding"' + (isSliding ? " selected" : "") + '>Sliding Doors (Dual Track)</option>' +
          '</select></div>' +
          '<div class="insp-row" style="margin-bottom:6px;"><label>Door Style</label><select id="inspFurnDoorStyle">' +
          '<option value="slab"' + (doorStyle === "slab" ? " selected" : "") + '>Slab · Flat</option>' +
          '<option value="shaker"' + (doorStyle === "shaker" ? " selected" : "") + '>Shaker · Frame</option>' +
          '<option value="aluglass"' + (doorStyle === "aluglass" ? " selected" : "") + '>Aluminium Profile Glass</option>' +
          '<option value="fluted"' + (doorStyle === "fluted" ? " selected" : "") + '>Fluted / Reeded</option>' +
          '<option value="louvered"' + (doorStyle === "louvered" ? " selected" : "") + '>Louvered Slats</option>' +
          '<option value="cane"' + (doorStyle === "cane" ? " selected" : "") + '>Cane / Rattan</option>' +
          '<option value="glass"' + (doorStyle === "glass" ? " selected" : "") + '>Glass Frame</option>' +
          '<option value="mirror"' + (doorStyle === "mirror" ? " selected" : "") + '>Mirror Front</option>' +
          '</select></div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px;">' +
          '<div><label style="font-size:10px;font-weight:600;color:#64748b;display:block;margin-bottom:2px;">Shutters</label><input type="number" id="inspFurnShutters" value="' + shuttersCount + '" min="0" max="8" style="width:100%;font-size:11.5px;padding:4px 6px;"></div>' +
          '<div><label style="font-size:10px;font-weight:600;color:#64748b;display:block;margin-bottom:2px;">Drawers</label><input type="number" id="inspFurnDrawers" value="' + drawersCount + '" min="0" max="6" style="width:100%;font-size:11.5px;padding:4px 6px;"></div>' +
          '</div>' +
          (isBaseUnit ? ('<div class="insp-row" style="margin-bottom:6px;"><label>Countertop Slab</label><select id="inspFurnCounter">' +
            '<option value="granite_black_galaxy"' + (counterType === "granite_black_galaxy" || counterType === "black" || counterType === "galaxy" ? " selected" : "") + '>Realistic Granite 1: Black Galaxy (Polished)</option>' +
            '<option value="granite_kashmir_white"' + (counterType === "granite_kashmir_white" || counterType === "kashmir_white" || counterType === "river_white" ? " selected" : "") + '>Realistic Granite 2: Kashmir White (Polished)</option>' +
            '<option value="granite_tan_brown"' + (counterType === "granite_tan_brown" || counterType === "tan_brown" ? " selected" : "") + '>Realistic Granite 3: Tan Brown (Polished)</option>' +
            '<option value="quartz"' + (counterType === "quartz" ? " selected" : "") + '>Pure White Quartz</option>' +
            '<option value="white"' + (counterType === "white" || counterType === "marble" ? " selected" : "") + '>White Italian Marble</option>' +
            '<option value="greyq"' + (counterType === "greyq" ? " selected" : "") + '>Grey Quartz</option>' +
            '<option value="beige"' + (counterType === "beige" ? " selected" : "") + '>Beige Marble</option>' +
            '<option value="green"' + (counterType === "green" ? " selected" : "") + '>Green Granite</option>' +
            '<option value="none"' + (counterType === "none" ? " selected" : "") + '>None (Carcass Top)</option>' +
            '</select></div>' +
            '<div style="margin-top:8px;padding:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;">' +
            '<div style="font-size:10.5px;font-weight:700;color:#334155;margin-bottom:6px;text-transform:uppercase;letter-spacing:0.5px;">🍳 Built-in Countertop Appliances</div>' +
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">' +
            '<button type="button" class="btn small" id="inspToggleHobBtn" style="font-size:11px;padding:5px 8px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:4px;' + (hasHob ? 'background:#d97706;color:#ffffff;border-color:#b45309;' : 'background:#ffffff;color:#334155;border-color:#cbd5e1;') + '">' +
            '<span>🔥 Built-in HOB</span>' + (hasHob ? ' ✓' : '') +
            '</button>' +
            '<button type="button" class="btn small" id="inspToggleSinkBtn" style="font-size:11px;padding:5px 8px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:4px;' + (hasSink ? 'background:#0284c7;color:#ffffff;border-color:#0369a1;' : 'background:#ffffff;color:#334155;border-color:#cbd5e1;') + '">' +
            '<span>🚰 Kitchen Sink</span>' + (hasSink ? ' ✓' : '') +
            '</button>' +
            '</div>' +
            '</div>') : "") +
          (!isWall ? ('<div class="insp-row" style="margin-top:6px;"><label>Base & Legs</label><select id="inspFurnLegs">' +
            '<option value="legs"' + (hasLegs ? " selected" : "") + '>Floor Standing (100mm Legs / Plinth)</option>' +
            '<option value="floating"' + (!hasLegs ? " selected" : "") + '>Floating / Wall-Hung (No Legs)</option>' +
            '</select></div>') : "") +
          '</div>' +

          // ── Card 4: Materials & Laminate Finishes ──
          '<div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:10px;margin-bottom:10px;box-shadow:0 1px 2px rgba(0,0,0,0.03);">' +
          '<div style="font-size:11px;font-weight:700;color:#475569;margin-bottom:8px;text-transform:uppercase;letter-spacing:0.5px;">🎨 Materials & Finishes</div>' +
          '<div class="insp-row" style="margin-bottom:6px;"><label>Carcass</label><select id="inspFurnCarcass">' +
          '<option value="MDF 6601"' + (carcassFinish.indexOf("Gloss") !== -1 || carcassFinish.indexOf("6601") !== -1 ? " selected" : "") + '>Gloss White (MDF 6601)</option>' +
          '<option value="Absolute White"' + (carcassFinish.indexOf("White") !== -1 && carcassFinish.indexOf("Gloss") === -1 && carcassFinish.indexOf("6601") === -1 || carcassFinish === "MDF 1135" ? " selected" : "") + '>Absolute White (MDF 1135)</option>' +
          '<option value="Brazilian Horizontal Walnut"' + (carcassFinish.indexOf("Walnut") !== -1 || carcassFinish === "MDF 3410" ? " selected" : "") + '>Walnut Woodgrain (MDF 3410)</option>' +
          '<option value="Sonoma Oak"' + (carcassFinish.indexOf("Oak") !== -1 || carcassFinish === "MDF 2204" ? " selected" : "") + '>Sonoma Oak (MDF 2204)</option>' +
          '<option value="Dark Wenge"' + (carcassFinish.indexOf("Wenge") !== -1 || carcassFinish === "MDF 3411" ? " selected" : "") + '>Dark Wenge (MDF 3411)</option>' +
          '<option value="Natural Teak"' + (carcassFinish.indexOf("Teak") !== -1 || carcassFinish === "MDF 2210" ? " selected" : "") + '>Natural Teak (MDF 2210)</option>' +
          '<option value="Grey Oak Scandi"' + (carcassFinish.indexOf("Grey") !== -1 || carcassFinish === "MDF 4402" ? " selected" : "") + '>Grey Oak (MDF 4402)</option>' +
          '<option value="Graphite Grey"' + (carcassFinish.indexOf("Graphite") !== -1 || carcassFinish === "MDF 5501" ? " selected" : "") + '>Graphite Grey (MDF 5501)</option>' +
          '<option value="Sage Green Matte"' + (carcassFinish.indexOf("Sage") !== -1 || carcassFinish === "MDF 7701" ? " selected" : "") + '>Sage Green Matte (MDF 7701)</option>' +
          '<option value="Charcoal Matte"' + (carcassFinish.indexOf("Charcoal") !== -1 || carcassFinish === "MDF 7702" ? " selected" : "") + '>Charcoal Matte (MDF 7702)</option>' +
          '<option value="Concrete Look"' + (carcassFinish.indexOf("Concrete") !== -1 || carcassFinish === "MDF 8801" ? " selected" : "") + '>Concrete Look (MDF 8801)</option>' +
          '<option value="Ivory Cream"' + (carcassFinish.indexOf("Ivory") !== -1 || carcassFinish === "MDF 1101" ? " selected" : "") + '>Ivory Cream (MDF 1101)</option>' +
          '</select></div>' +
          '<div class="insp-row"><label>Shutter Finish</label><select id="inspFurnShutter">' +
          '<option value="MDF 7707"' + (shutterFinish.indexOf("Navy") !== -1 || shutterFinish.indexOf("7707") !== -1 || shutterFinish === "BLUE" ? " selected" : "") + '>Navy Blue Matte (MDF 7707)</option>' +
          '<option value="Brazilian Horizontal Walnut"' + (shutterFinish.indexOf("Walnut") !== -1 || shutterFinish === "MDF 3410" ? " selected" : "") + '>Brazilian Walnut (MDF 3410)</option>' +
          '<option value="Absolute White Gloss"' + (shutterFinish.indexOf("Gloss") !== -1 || shutterFinish === "MDF 6601" ? " selected" : "") + '>Absolute White Gloss (MDF 6601)</option>' +
          '<option value="Absolute White Matte"' + (shutterFinish.indexOf("White") !== -1 && shutterFinish.indexOf("Gloss") === -1 && shutterFinish.indexOf("Navy") === -1 || shutterFinish === "MDF 1135" ? " selected" : "") + '>White Matte (MDF 1135)</option>' +
          '<option value="Sonoma Oak"' + (shutterFinish.indexOf("Oak") !== -1 || shutterFinish === "MDF 2204" ? " selected" : "") + '>Sonoma Oak (MDF 2204)</option>' +
          '<option value="Sage Green Matte"' + (shutterFinish.indexOf("Sage") !== -1 || shutterFinish === "MDF 7701" ? " selected" : "") + '>Sage Green Matte (MDF 7701)</option>' +
          '<option value="Dark Wenge"' + (shutterFinish.indexOf("Wenge") !== -1 || shutterFinish === "MDF 3411" ? " selected" : "") + '>Dark Wenge (MDF 3411)</option>' +
          '<option value="Natural Teak"' + (shutterFinish.indexOf("Teak") !== -1 || shutterFinish === "MDF 2210" ? " selected" : "") + '>Natural Teak (MDF 2210)</option>' +
          '<option value="Grey Oak Scandi"' + (shutterFinish.indexOf("Grey Oak") !== -1 || shutterFinish === "MDF 4402" ? " selected" : "") + '>Grey Oak (MDF 4402)</option>' +
          '<option value="Graphite Grey"' + (shutterFinish.indexOf("Graphite") !== -1 || shutterFinish === "MDF 5501" ? " selected" : "") + '>Graphite Grey (MDF 5501)</option>' +
          '<option value="Charcoal Matte"' + (shutterFinish.indexOf("Charcoal") !== -1 || shutterFinish === "MDF 7702" ? " selected" : "") + '>Charcoal Matte (MDF 7702)</option>' +
          '<option value="Concrete Look"' + (shutterFinish.indexOf("Concrete") !== -1 || shutterFinish === "MDF 8801" ? " selected" : "") + '>Concrete Look (MDF 8801)</option>' +
          '</select></div>' +
          '<div style="margin-top:8px;padding:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;">' +
          '<div style="font-size:10px;font-weight:700;color:#334155;margin-bottom:6px;text-transform:uppercase;letter-spacing:0.5px;">✨ PBR Finish, Roughness &amp; Metallic</div>' +
          '<div class="insp-row" style="margin-bottom:5px;"><label style="font-size:11px;">Shutter Surface</label><select id="inspFurnShutterPbrFinish" style="font-size:11px;">' +
          '<option value="auto"' + (shPbrPreset === 'auto' ? ' selected' : '') + '>Auto (From Laminate)</option>' +
          '<option value="matte"' + (shPbrPreset === 'matte' ? ' selected' : '') + '>Velvet Matte</option>' +
          '<option value="satin"' + (shPbrPreset === 'satin' ? ' selected' : '') + '>Satin Silk</option>' +
          '<option value="gloss"' + (shPbrPreset === 'gloss' ? ' selected' : '') + '>High Gloss Acrylic</option>' +
          '<option value="wood"' + (shPbrPreset === 'wood' ? ' selected' : '') + '>Natural Woodgrain</option>' +
          '<option value="metallic"' + (shPbrPreset === 'metallic' ? ' selected' : '') + '>Brushed Metallic</option>' +
          '</select></div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:6px;">' +
          '<div><label style="font-size:10px;color:#475569;display:flex;justify-content:space-between;"><span>Roughness</span><b id="inspShRoughVal">' + shPbrRough.toFixed(2) + '</b></label>' +
          '<input type="range" id="inspFurnShutterRoughness" min="0.02" max="1" step="0.02" value="' + shPbrRough.toFixed(2) + '" style="width:100%;"></div>' +
          '<div><label style="font-size:10px;color:#475569;display:flex;justify-content:space-between;"><span>Metallic</span><b id="inspShMetalVal">' + shPbrMetal.toFixed(2) + '</b></label>' +
          '<input type="range" id="inspFurnShutterMetalness" min="0" max="1" step="0.02" value="' + shPbrMetal.toFixed(2) + '" style="width:100%;"></div>' +
          '</div>' +
          '<div class="insp-row" style="margin-bottom:5px;"><label style="font-size:11px;">Carcass Surface</label><select id="inspFurnCarcassPbrFinish" style="font-size:11px;">' +
          '<option value="auto"' + (crPbrPreset === 'auto' ? ' selected' : '') + '>Auto (From Laminate)</option>' +
          '<option value="matte"' + (crPbrPreset === 'matte' ? ' selected' : '') + '>Velvet Matte</option>' +
          '<option value="satin"' + (crPbrPreset === 'satin' ? ' selected' : '') + '>Satin Silk</option>' +
          '<option value="gloss"' + (crPbrPreset === 'gloss' ? ' selected' : '') + '>High Gloss Acrylic</option>' +
          '<option value="wood"' + (crPbrPreset === 'wood' ? ' selected' : '') + '>Natural Woodgrain</option>' +
          '<option value="metallic"' + (crPbrPreset === 'metallic' ? ' selected' : '') + '>Brushed Metallic</option>' +
          '</select></div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
          '<div><label style="font-size:10px;color:#475569;display:flex;justify-content:space-between;"><span>Roughness</span><b id="inspCrRoughVal">' + crPbrRough.toFixed(2) + '</b></label>' +
          '<input type="range" id="inspFurnCarcassRoughness" min="0.02" max="1" step="0.02" value="' + crPbrRough.toFixed(2) + '" style="width:100%;"></div>' +
          '<div><label style="font-size:10px;color:#475569;display:flex;justify-content:space-between;"><span>Metallic</span><b id="inspCrMetalVal">' + crPbrMetal.toFixed(2) + '</b></label>' +
          '<input type="range" id="inspFurnCarcassMetalness" min="0" max="1" step="0.02" value="' + crPbrMetal.toFixed(2) + '" style="width:100%;"></div>' +
          '</div>' +
          '</div>' +
          '</div>' +

          // ── Card 5: Handles & Hardware ──
          '<div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:10px;margin-bottom:10px;box-shadow:0 1px 2px rgba(0,0,0,0.03);">' +
          '<div style="font-size:11px;font-weight:700;color:#475569;margin-bottom:8px;text-transform:uppercase;letter-spacing:0.5px;">✨ Handles & Hardware</div>' +
          '<div class="insp-row" style="margin-bottom:6px;"><label>Handle Style</label><select id="inspFurnHandle">' +
          '<option value="bar"' + (curHandle === "bar" || curHandle === "bar128" || curHandle === "bar224" ? " selected" : "") + '>Bar Pull (Straight)</option>' +
          '<option value="ibh10"' + (curHandle === "ibh10" ? " selected" : "") + '>Indian Bow Handle 10" (IBH)</option>' +
          '<option value="ibh8"' + (curHandle === "ibh8" ? " selected" : "") + '>Indian Bow Handle 8" (IBH)</option>' +
          '<option value="tbar"' + (curHandle === "tbar" ? " selected" : "") + '>T-Bar Modern</option>' +
          '<option value="knob"' + (curHandle === "knob" ? " selected" : "") + '>Round Knob</option>' +
          '<option value="edge"' + (curHandle === "edge" ? " selected" : "") + '>Edge Lip Pull</option>' +
          '<option value="cup"' + (curHandle === "cup" ? " selected" : "") + '>Cup Pull (Traditional)</option>' +
          '<option value="gprof"' + (curHandle === "gprof" ? " selected" : "") + '>Gola Profile (Recessed)</option>' +
          '<option value="jprof"' + (curHandle === "jprof" ? " selected" : "") + '>J Profile Channel</option>' +
          '<option value="none"' + (curHandle === "none" ? " selected" : "") + '>Handleless / Push-to-Open</option>' +
          '</select></div>' +
          '<div class="insp-row"><label>Handle Finish</label><select id="inspFurnHFinish">' +
          '<option value="black"' + (curHFinish === "black" ? " selected" : "") + '>Matte Black</option>' +
          '<option value="chrome"' + (curHFinish === "chrome" ? " selected" : "") + '>Polished Chrome</option>' +
          '<option value="nickel"' + (curHFinish === "nickel" ? " selected" : "") + '>Satin Nickel / Steel</option>' +
          '<option value="brass"' + (curHFinish === "brass" ? " selected" : "") + '>Warm Brass / Gold</option>' +
          '<option value="rose_gold"' + (curHFinish === "rose_gold" ? " selected" : "") + '>Rose Gold / Copper</option>' +
          '</select></div>' +
          '</div>' +

          // ── Card 6: Interactive 3D Open / Close Controls ──
          '<div style="margin:12px 0 8px 0;padding:10px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">' +
          '<span style="font-weight:700;font-size:11.5px;color:#166534;">🎛️ Interactive 3D Controls</span>' +
          '<div style="display:flex;gap:4px;">' +
          '<button class="btn small" id="inspShutterOpenAll" style="font-size:10px;padding:2px 8px;">Open All 🚪</button>' +
          '<button class="btn small" id="inspShutterCloseAll" style="font-size:10px;padding:2px 8px;">Close All</button>' +
          '</div>' +
          '</div>' +
          drawerSectionHtml +
          '<div style="font-size:11px;font-weight:600;color:#334155;margin:8px 0 4px 0;">Individual Shutters:</div>' +
          shutterItemsHtml +
          '</div>' +

          '<button class="btn primary full" id="inspOpen3DStudio" style="margin-top:8px">📐 Open &amp; Customize in 3D Studio</button>' +
          '<button class="btn full" id="inspRotateFurn" style="margin-top:8px">Rotate 90° (Space)</button>' +
          '<button class="btn danger full" id="inspDelFurn" style="margin-top:8px">Delete Unit</button>';

        function syncInspectorTo3D() {
          if (window.S && window.S.units) {
            for (var u = 0; u < window.S.units.length; u++) {
              if (window.S.units[u]._furnId === fn.id) {
                var eu = window.S.units[u];
                eu.label = fn.name;
                eu.W = fn.dimensions.W;
                eu.H = fn.dimensions.H;
                eu.D = fn.dimensions.D;
                eu.elev = (fn.elevation !== undefined && fn.elevation !== null) ? parseFloat(fn.elevation) : 0;
                if (fn.unitConfig) {
                  if (fn.unitConfig.shutters !== undefined) eu.shutters = fn.unitConfig.shutters;
                  if (fn.unitConfig.drawers !== undefined) eu.drawers = fn.unitConfig.drawers;
                  if (fn.unitConfig.dstyle) eu.dstyle = fn.unitConfig.dstyle;
                  if (fn.unitConfig.handle) eu.handle = fn.unitConfig.handle;
                  if (fn.unitConfig.counter) eu.counter = fn.unitConfig.counter;
                  if (fn.unitConfig.shutterCol) eu.shutterCol = fn.unitConfig.shutterCol;
                  if (fn.unitConfig.carcass) eu.carcass = fn.unitConfig.carcass;
                  if (fn.unitConfig.hfinish) eu.hfinish = fn.unitConfig.hfinish;
                  if (fn.unitConfig.fixedPanel) eu.fixedPanel = Object.assign({}, fn.unitConfig.fixedPanel);
                  if (fn.unitConfig.openShutter) eu.openShutter = Object.assign({}, fn.unitConfig.openShutter);
                  if (fn.unitConfig.corner) eu.corner = Object.assign({}, fn.unitConfig.corner);
                }
                break;
              }
            }
          }
          var isDesignOn = (typeof document !== 'undefined') && document.getElementById('view-design') && document.getElementById('view-design').classList.contains('is-on');
          if (isDesignOn) {
            if (typeof window.renderRail === 'function') window.renderRail();
            if (typeof window.renderAll === 'function') window.renderAll();
          } else {
            self._studioUnitsDirty = true;
          }
        }

        var elFurnName = document.getElementById('inspFurnName');
        if (elFurnName) {
          elFurnName.addEventListener('change', function (e) {
            fn.name = e.target.value;
            syncInspectorTo3D();
            self.saveToLocalStorage();
            self.renderBOQ();
            self.editor.render();
          });
        }
        var elFurnRoom = document.getElementById('inspFurnRoom');
        if (elFurnRoom) {
          elFurnRoom.addEventListener('change', function (e) {
            fn.roomId = e.target.value || null;
            self.saveToLocalStorage();
            self.renderBOQ();
            self.editor.render();
          });
        }
        var elElev = document.getElementById('inspFurnElev');
        if (elElev) {
          var onElevInput = function (e) {
            var val = parseFloat(e.target.value);
            if (isNaN(val)) val = 0;
            fn.elevation = val;
            if (fn.pos) fn.pos.z = val;
            syncInspectorTo3D();
            self.editor.pushHistory('Change Unit Elevation');
            self.saveToLocalStorage();
            self.editor.render();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          };
          elElev.addEventListener('input', onElevInput);
          elElev.addEventListener('change', onElevInput);
        }
        var elFurnW = document.getElementById('inspFurnW');
        if (elFurnW) {
          elFurnW.addEventListener('change', function (e) {
            var newW = parseFloat(e.target.value);
            if (!(newW > 0)) return;
            var oldW = fn.dimensions.W || 600;
            fn.dimensions.W = newW;

            // Automatically update unit name and code for width (e.g. FM 60 -> FM 45 when width changed to 450mm)
            if (Core.updateUnitNameForWidth) {
              Core.updateUnitNameForWidth(fn, oldW, newW);
              var inspTitleEl = document.querySelector('.insp-title') || document.getElementById('inspTitle');
              if (inspTitleEl && fn.name) {
                inspTitleEl.textContent = fn.name;
              }
            }

            if (fn.unitConfig && fn.unitConfig.fixedPanel && fn.unitConfig.fixedPanel.enabled) {
              var halfW = Math.round(newW / 2);
              fn.unitConfig.fixedPanel.width = halfW;
              if (fn.unitConfig.openShutter) fn.unitConfig.openShutter.width = Math.max(0, newW - halfW);
            }
            if (fn.unitConfig && fn.unitConfig.corner && fn.unitConfig.corner.enabled) {
              fn.unitConfig.corner.legW = newW;
            }
            if (typeof updateFbcmInputs === 'function') updateFbcmInputs();
            syncInspectorTo3D();
            self.editor.pushHistory('Resize Furniture');
            self.saveToLocalStorage();
            self.renderBOQ();
            self.editor.render();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }
        var elFurnH = document.getElementById('inspFurnH');
        if (elFurnH) {
          elFurnH.addEventListener('change', function (e) {
            fn.dimensions.H = parseFloat(e.target.value);
            syncInspectorTo3D();
            self.editor.pushHistory('Resize Furniture');
            self.saveToLocalStorage();
            self.renderBOQ();
            self.editor.render();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }
        var elFurnD = document.getElementById('inspFurnD');
        if (elFurnD) {
          elFurnD.addEventListener('change', function (e) {
            var newD = parseFloat(e.target.value);
            if (!(newD > 0)) return;
            fn.dimensions.D = newD;
            if (fn.unitConfig && fn.unitConfig.corner && fn.unitConfig.corner.enabled) {
              fn.unitConfig.corner.depth = newD;
            }
            if (typeof updateFbcmInputs === 'function') updateFbcmInputs();
            syncInspectorTo3D();
            self.editor.pushHistory('Resize Furniture');
            self.saveToLocalStorage();
            self.renderBOQ();
            self.editor.render();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }

        // ─── FBCM / L-CORNER DUAL-ARM & SHUTTERS CONTROLS ───
        var elFbcmLegW = document.getElementById('inspFbcmLegW');
        var elFbcmShA = document.getElementById('inspFbcmShutterA');
        var elFbcmLegD = document.getElementById('inspFbcmLegD');
        var elFbcmShB = document.getElementById('inspFbcmShutterB');
        var elFbcmDepth = document.getElementById('inspFbcmDepth');

        var updateFbcmInputs = null;
        if (elFbcmLegW || elFbcmShA || elFbcmLegD || elFbcmShB || elFbcmDepth) {
          if (!fn.unitConfig) fn.unitConfig = {};
          if (!fn.unitConfig.corner) fn.unitConfig.corner = { enabled: true };

          updateFbcmInputs = function () {
            var isWallCornerU = Core.isWallUnit ? Core.isWallUnit(fn.category, fn.name, fn.code || fn.catalogItemId, fn.costCategory) : (fn.elevation >= 1000 || (fn.unitConfig && fn.unitConfig.ctype === 'kwall'));
            var defCornerLeg = isWallCornerU ? 600 : 900;
            var defCornerD = isWallCornerU ? 300 : 550;
            var cW = fn.unitConfig.corner.legW || fn.dimensions.W || defCornerLeg;
            var cD = fn.unitConfig.corner.legD || (fn.dimensions.D && fn.dimensions.D >= 500 ? fn.dimensions.D : (fn.dimensions.W || defCornerLeg));
            var cDepth = fn.unitConfig.corner.depth || (fn.dimensions.D && fn.dimensions.D < cW ? fn.dimensions.D : defCornerD);
            if (elFbcmLegW) elFbcmLegW.value = cW;
            if (elFbcmLegD) elFbcmLegD.value = cD;
            if (elFbcmDepth) elFbcmDepth.value = cDepth;
            if (elFbcmShA) elFbcmShA.value = Math.max(0, Math.round(cW - cDepth));
            if (elFbcmShB) elFbcmShB.value = Math.max(0, Math.round(cD - cDepth));
            if (elFurnW) elFurnW.value = cW;
            if (elFurnD) elFurnD.value = cDepth;
          };

          if (elFbcmLegW) {
            elFbcmLegW.addEventListener('change', function (e) {
              var val = parseFloat(e.target.value);
              if (!(val > 0)) return;
              fn.unitConfig.corner.legW = val;
              fn.dimensions.W = val;
              updateFbcmInputs();
              syncInspectorTo3D();
              self.editor.pushHistory('Resize Corner Side 1');
              self.saveToLocalStorage();
              self.renderBOQ();
              self.editor.render();
              if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
            });
          }

          if (elFbcmShA) {
            elFbcmShA.addEventListener('change', function (e) {
              var shVal = parseFloat(e.target.value);
              if (!(shVal >= 0)) return;
              var cDepth = fn.unitConfig.corner.depth || fn.dimensions.D || 560;
              var newLegW = Math.round(shVal + cDepth);
              fn.unitConfig.corner.legW = newLegW;
              fn.dimensions.W = newLegW;
              updateFbcmInputs();
              syncInspectorTo3D();
              self.editor.pushHistory('Resize Corner Shutter 1');
              self.saveToLocalStorage();
              self.renderBOQ();
              self.editor.render();
              if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
            });
          }

          if (elFbcmLegD) {
            elFbcmLegD.addEventListener('change', function (e) {
              var val = parseFloat(e.target.value);
              if (!(val > 0)) return;
              fn.unitConfig.corner.legD = val;
              updateFbcmInputs();
              syncInspectorTo3D();
              self.editor.pushHistory('Resize Corner Side 2');
              self.saveToLocalStorage();
              self.renderBOQ();
              self.editor.render();
              if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
            });
          }

          if (elFbcmShB) {
            elFbcmShB.addEventListener('change', function (e) {
              var shVal = parseFloat(e.target.value);
              if (!(shVal >= 0)) return;
              var cDepth = fn.unitConfig.corner.depth || fn.dimensions.D || 560;
              var newLegD = Math.round(shVal + cDepth);
              fn.unitConfig.corner.legD = newLegD;
              updateFbcmInputs();
              syncInspectorTo3D();
              self.editor.pushHistory('Resize Corner Shutter 2');
              self.saveToLocalStorage();
              self.renderBOQ();
              self.editor.render();
              if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
            });
          }

          if (elFbcmDepth) {
            elFbcmDepth.addEventListener('change', function (e) {
              var val = parseFloat(e.target.value);
              if (!(val > 0)) return;
              fn.unitConfig.corner.depth = val;
              fn.dimensions.D = val;
              updateFbcmInputs();
              syncInspectorTo3D();
              self.editor.pushHistory('Resize Corner Depth');
              self.saveToLocalStorage();
              self.renderBOQ();
              self.editor.render();
              if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
            });
          }
        }
        var elFurnShutters = document.getElementById('inspFurnShutters');
        if (elFurnShutters) {
          elFurnShutters.addEventListener('change', function (e) {
            if (!fn.unitConfig) fn.unitConfig = {};
            fn.unitConfig.shutters = parseInt(e.target.value) || 0;
            if (!fn.shutterStates) fn.shutterStates = [];
            while (fn.shutterStates.length < fn.unitConfig.shutters) fn.shutterStates.push(false);
            syncInspectorTo3D();
            self.editor.pushHistory('Edit Shutters Count');
            self.saveToLocalStorage();
            self.renderBOQ();
            self.editor.render();
            self.renderInspector(self.editor.selected);
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }
        var elFurnDrawers = document.getElementById('inspFurnDrawers');
        if (elFurnDrawers) {
          elFurnDrawers.addEventListener('change', function (e) {
            if (!fn.unitConfig) fn.unitConfig = {};
            fn.unitConfig.drawers = parseInt(e.target.value) || 0;
            if (!fn.drawerStates) fn.drawerStates = [];
            while (fn.drawerStates.length < fn.unitConfig.drawers) fn.drawerStates.push(false);
            syncInspectorTo3D();
            self.editor.pushHistory('Edit Drawers Count');
            self.saveToLocalStorage();
            self.renderBOQ();
            self.editor.render();
            self.renderInspector(self.editor.selected);
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }
        var doorStyleSelect = document.getElementById('inspFurnDoorStyle');
        if (doorStyleSelect) {
          doorStyleSelect.addEventListener('change', function (e) {
            if (!fn.unitConfig) fn.unitConfig = {};
            fn.unitConfig.dstyle = e.target.value;
            syncInspectorTo3D();
            self.editor.pushHistory('Change Door Style');
            self.saveToLocalStorage();
            self.renderBOQ();
            self.editor.render();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }
        var handleSelect = document.getElementById('inspFurnHandle');
        if (handleSelect) {
          handleSelect.addEventListener('change', function (e) {
            if (!fn.unitConfig) fn.unitConfig = {};
            fn.unitConfig.handle = e.target.value;
            syncInspectorTo3D();
            self.editor.pushHistory('Change Handle');
            self.saveToLocalStorage();
            self.renderBOQ();
            self.editor.render();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }
        var counterSelect = document.getElementById('inspFurnCounter');
        if (counterSelect) {
          counterSelect.addEventListener('change', function (e) {
            if (!fn.unitConfig) fn.unitConfig = {};
            fn.unitConfig.counter = e.target.value;
            syncInspectorTo3D();
            self.editor.pushHistory('Change Countertop');
            self.saveToLocalStorage();
            self.renderBOQ();
            self.editor.render();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }
        var hobBtn = document.getElementById('inspToggleHobBtn');
        if (hobBtn) {
          hobBtn.addEventListener('click', function () {
            if (!fn.unitConfig) fn.unitConfig = {};
            var currentlyHasHob = !!(fn.unitConfig.appliance === 'hob' || fn.unitConfig.hasHob);
            if (currentlyHasHob) {
              fn.unitConfig.appliance = 'none';
              fn.unitConfig.hasHob = false;
            } else {
              fn.unitConfig.appliance = 'hob';
              fn.unitConfig.hasHob = true;
              fn.unitConfig.hasSink = false;
              if (fn.unitConfig.counter === 'none') {
                fn.unitConfig.counter = 'granite_kashmir_white';
              }
            }
            syncInspectorTo3D();
            self.editor.pushHistory('Toggle Built-in HOB');
            self.saveToLocalStorage();
            self.renderBOQ();
            self.editor.render();
            self.renderInspector(self.editor.selected);
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }
        var sinkBtn = document.getElementById('inspToggleSinkBtn');
        if (sinkBtn) {
          sinkBtn.addEventListener('click', function () {
            if (!fn.unitConfig) fn.unitConfig = {};
            var currentlyHasSink = !!(fn.unitConfig.appliance === 'sink' || fn.unitConfig.hasSink);
            if (currentlyHasSink) {
              fn.unitConfig.appliance = 'none';
              fn.unitConfig.hasSink = false;
            } else {
              fn.unitConfig.appliance = 'sink';
              fn.unitConfig.hasSink = true;
              fn.unitConfig.hasHob = false;
              if (fn.unitConfig.counter === 'none') {
                fn.unitConfig.counter = 'granite_kashmir_white';
              }
            }
            syncInspectorTo3D();
            self.editor.pushHistory('Toggle Kitchen Sink');
            self.saveToLocalStorage();
            self.renderBOQ();
            self.editor.render();
            self.renderInspector(self.editor.selected);
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }
        var legsSelect = document.getElementById('inspFurnLegs');
        if (legsSelect) {
          legsSelect.addEventListener('change', function (e) {
            var val = e.target.value;
            if (!fn.unitConfig) fn.unitConfig = {};
            fn.unitConfig.hasLegs = (val === 'legs');
            fn.unitConfig.mountType = (val === 'legs' ? 'floor' : 'floating');
            if (val === 'floating' && (!fn.elevation || parseFloat(fn.elevation) === 0)) {
              fn.elevation = 250;
              if (fn.pos) fn.pos.z = 250;
            } else if (val === 'legs' && parseFloat(fn.elevation) <= 250) {
              fn.elevation = 0;
              if (fn.pos) fn.pos.z = 0;
            }
            syncInspectorTo3D();
            self.editor.pushHistory('Toggle Unit Legs / Plinth');
            self.saveToLocalStorage();
            self.renderBOQ();
            self.editor.render();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
            self.renderInspector(self.editor.selected);
          });
        }
        var elShutterCol = document.getElementById('inspFurnShutterCol');
        if (elShutterCol) {
          elShutterCol.addEventListener('change', function (e) {
            if (!fn.materials) fn.materials = {};
            if (!fn.materials.shutter) fn.materials.shutter = { material: 'HDHMR_18MM' };
            fn.materials.shutter.finish = e.target.value;
            if (!fn.unitConfig) fn.unitConfig = {};
            fn.unitConfig.shutterCol = e.target.value;
            syncInspectorTo3D();
            self.editor.pushHistory('Change Shutter Finish');
            self.saveToLocalStorage();
            self.renderBOQ();
            self.editor.render();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }

        // Bulk Shutter Controls
        // Elevation Presets
        var btnFloor = document.getElementById('btnPresetFloor');
        if (btnFloor) {
          btnFloor.addEventListener('click', function () {
            fn.elevation = 0;
            if (fn.pos) fn.pos.z = 0;
            var elevEl = document.getElementById('inspFurnElev');
            if (elevEl) elevEl.value = 0;
            syncInspectorTo3D();
            self.editor.pushHistory('Set Elevation: 0mm (Floor)');
            self.saveToLocalStorage();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
            self.renderInspector(self.editor.selected);
          });
        }
        var btnCounter = document.getElementById('btnPresetCounter');
        if (btnCounter) {
          btnCounter.addEventListener('click', function () {
            fn.elevation = 820;
            if (fn.pos) fn.pos.z = 820;
            var elevElC = document.getElementById('inspFurnElev');
            if (elevElC) elevElC.value = 820;
            syncInspectorTo3D();
            self.editor.pushHistory('Set Elevation: 820mm (Countertop)');
            self.saveToLocalStorage();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
            self.renderInspector(self.editor.selected);
          });
        }
        var btnWall = document.getElementById('btnPresetWall');
        if (btnWall) {
          btnWall.addEventListener('click', function () {
            fn.elevation = 1500;
            if (fn.pos) fn.pos.z = 1500;
            var elevEl2 = document.getElementById('inspFurnElev');
            if (elevEl2) elevEl2.value = 1500;
            syncInspectorTo3D();
            self.editor.pushHistory('Set Elevation: 1500mm (Wall)');
            self.saveToLocalStorage();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
            self.renderInspector(self.editor.selected);
          });
        }
        var btnLoft = document.getElementById('btnPresetLoft');
        if (btnLoft) {
          btnLoft.addEventListener('click', function () {
            fn.elevation = 2100;
            if (fn.pos) fn.pos.z = 2100;
            var elevEl3 = document.getElementById('inspFurnElev');
            if (elevEl3) elevEl3.value = 2100;
            syncInspectorTo3D();
            self.editor.pushHistory('Set Elevation: 2100mm (Loft)');
            self.saveToLocalStorage();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
            self.renderInspector(self.editor.selected);
          });
        }
        var btnFocus3D = document.getElementById('inspFocusUnitBtn3D');
        if (btnFocus3D) {
          btnFocus3D.addEventListener('click', function () {
            self.zoomToFurnitureIn3D(fn.id);
          });
        }

        // Door Mechanism Toggle (Hinged vs Sliding)
        var elMech = document.getElementById('inspFurnDoorMech');
        if (elMech) {
          elMech.addEventListener('change', function (e) {
            if (!fn.unitConfig) fn.unitConfig = {};
            fn.unitConfig.doorType = e.target.value;
            fn.unitConfig.type = e.target.value;
            fn.doorType = e.target.value;
            fn.type = e.target.value;
            syncInspectorTo3D();
            self.editor.pushHistory('Change Door Mechanism: ' + e.target.value);
            self.saveToLocalStorage();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
            self.renderInspector(self.editor.selected);
          });
        }

        var btnOpenAll = document.getElementById('inspShutterOpenAll');
        if (btnOpenAll) {
          btnOpenAll.addEventListener('click', function () {
            if (!fn.shutterStates) fn.shutterStates = [];
            for (var i = 0; i < shuttersCount; i++) fn.shutterStates[i] = true;
            self.editor.pushHistory('Open All Shutters');
            self.saveToLocalStorage();
            self.renderInspector(self.editor.selected);
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }
        var btnCloseAll = document.getElementById('inspShutterCloseAll');
        if (btnCloseAll) {
          btnCloseAll.addEventListener('click', function () {
            if (!fn.shutterStates) fn.shutterStates = [];
            for (var i = 0; i < shuttersCount; i++) fn.shutterStates[i] = false;
            self.editor.pushHistory('Close All Shutters');
            self.saveToLocalStorage();
            self.renderInspector(self.editor.selected);
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }
        var btnApplyAll = document.getElementById('inspShutterApplyAll');
        if (btnApplyAll) {
          btnApplyAll.addEventListener('click', function () {
            var col0 = toValidHexColor((fn.shutterColors && fn.shutterColors[0]), '#6e4e35');
            var mat0 = (fn.shutterMaterials && fn.shutterMaterials[0]) || shutterFinish;
            if (!fn.shutterColors) fn.shutterColors = [];
            if (!fn.shutterMaterials) fn.shutterMaterials = [];
            for (var i = 0; i < shuttersCount; i++) {
              fn.shutterColors[i] = col0;
              fn.shutterMaterials[i] = mat0;
            }
            if (!fn.materials) fn.materials = {};
            if (!fn.materials.shutter) fn.materials.shutter = {};
            fn.materials.shutter.finish = mat0;
            if (!fn.unitConfig) fn.unitConfig = {};
            fn.unitConfig.shutterCol = mat0;
            syncInspectorTo3D();
            self.editor.pushHistory('Apply Shutter Style to All');
            self.saveToLocalStorage();
            self.renderInspector(self.editor.selected);
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }

        // Bulk & Individual Drawer Controls
        var btnDrawerOpenAll = document.getElementById('inspDrawerOpenAll');
        if (btnDrawerOpenAll) {
          btnDrawerOpenAll.addEventListener('click', function () {
            if (!fn.drawerStates) fn.drawerStates = [];
            for (var i = 0; i < drawersCount; i++) fn.drawerStates[i] = true;
            self.editor.pushHistory('Open All Drawers');
            self.saveToLocalStorage();
            self.renderInspector(self.editor.selected);
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }
        var btnDrawerCloseAll = document.getElementById('inspDrawerCloseAll');
        if (btnDrawerCloseAll) {
          btnDrawerCloseAll.addEventListener('click', function () {
            if (!fn.drawerStates) fn.drawerStates = [];
            for (var i = 0; i < drawersCount; i++) fn.drawerStates[i] = false;
            self.editor.pushHistory('Close All Drawers');
            self.saveToLocalStorage();
            self.renderInspector(self.editor.selected);
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }

        var drawerToggles = panel.querySelectorAll('.inspDrawerToggle');
        drawerToggles.forEach(function (btn) {
          btn.addEventListener('click', function () {
            var idx = parseInt(btn.getAttribute('data-didx'));
            if (!fn.drawerStates) fn.drawerStates = [];
            fn.drawerStates[idx] = !fn.drawerStates[idx];
            self.editor.pushHistory('Toggle Drawer ' + (idx + 1));
            self.saveToLocalStorage();
            self.renderInspector(self.editor.selected);
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        });

        // Individual Shutter Controls
        var toggles = panel.querySelectorAll('.inspShutterToggle');
        toggles.forEach(function (btn) {
          btn.addEventListener('click', function () {
            var idx = parseInt(btn.getAttribute('data-sidx'));
            if (!fn.shutterStates) fn.shutterStates = [];
            fn.shutterStates[idx] = !fn.shutterStates[idx];
            self.editor.pushHistory('Toggle Shutter ' + (idx + 1));
            self.saveToLocalStorage();
            self.renderInspector(self.editor.selected);
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        });

        var colorInputs = panel.querySelectorAll('.inspShutterColorInput');
        colorInputs.forEach(function (inp) {
          inp.addEventListener('change', function () {
            var idx = parseInt(inp.getAttribute('data-sidx'));
            if (!fn.shutterColors) fn.shutterColors = [];
            fn.shutterColors[idx] = inp.value;
            if (!fn.unitConfig) fn.unitConfig = {};
            fn.unitConfig.shutterCol = inp.value;
            syncInspectorTo3D();
            self.editor.pushHistory('Change Shutter ' + (idx + 1) + ' Color');
            self.saveToLocalStorage();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        });

        var matSelects = panel.querySelectorAll('.inspShutterMatSelect');
        matSelects.forEach(function (sel) {
          sel.addEventListener('change', function () {
            var idx = parseInt(sel.getAttribute('data-sidx'));
            if (!fn.shutterMaterials) fn.shutterMaterials = [];
            fn.shutterMaterials[idx] = sel.value;
            if (!fn.unitConfig) fn.unitConfig = {};
            fn.unitConfig.shutterCol = sel.value;
            syncInspectorTo3D();
            self.editor.pushHistory('Change Shutter ' + (idx + 1) + ' Material');
            self.saveToLocalStorage();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        });
        var elFurnCarcass = document.getElementById('inspFurnCarcass');
        if (elFurnCarcass) {
          elFurnCarcass.addEventListener('change', function (e) {
            if (!fn.materials) fn.materials = {};
            if (!fn.materials.carcass) fn.materials.carcass = { material: 'BWP_18MM' };
            fn.materials.carcass.finish = e.target.value;
            if (!fn.unitConfig) fn.unitConfig = {};
            fn.unitConfig.carcass = e.target.value;
            syncInspectorTo3D();
            self.editor.pushHistory('Change Carcass Finish');
            self.saveToLocalStorage();
            self.renderBOQ();
            self.editor.render();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }

        var elFurnShutter = document.getElementById('inspFurnShutter');
        if (elFurnShutter) {
          elFurnShutter.addEventListener('change', function (e) {
            if (!fn.materials) fn.materials = {};
            if (!fn.materials.shutter) fn.materials.shutter = { material: 'HDHMR_18MM' };
            fn.materials.shutter.finish = e.target.value;
            if (!fn.unitConfig) fn.unitConfig = {};
            fn.unitConfig.shutterCol = e.target.value;
            if (!fn.shutterMaterials) fn.shutterMaterials = [];
            for (var sm = 0; sm < shuttersCount; sm++) {
              fn.shutterMaterials[sm] = e.target.value;
            }
            if (!fn.shutterColors) fn.shutterColors = [];
            var hexVal = toValidHexColor(e.target.value, '#edebe4');
            for (var sc = 0; sc < shuttersCount; sc++) {
              fn.shutterColors[sc] = hexVal;
            }
            syncInspectorTo3D();
            self.editor.pushHistory('Change Shutter Finish');
            self.saveToLocalStorage();
            self.renderBOQ();
            self.renderInspector(self.editor.selected);
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }

        function bindPbrControls(partKey, prefixId, roughLabelId, metalLabelId, historyLabel) {
          var presetEl = document.getElementById(prefixId + 'PbrFinish');
          var roughEl = document.getElementById(prefixId + 'Roughness');
          var metalEl = document.getElementById(prefixId + 'Metalness');
          var roughLbl = document.getElementById(roughLabelId);
          var metalLbl = document.getElementById(metalLabelId);
          var pbrCfgKey = (partKey === 'shutter') ? 'shutterPbr' : 'carcassPbr';
          var presetMap = {
            matte: { roughness: 0.68, metalness: 0.02, clearcoat: 0.0 },
            satin: { roughness: 0.34, metalness: 0.03, clearcoat: 0.28 },
            gloss: { roughness: 0.05, metalness: 0.04, clearcoat: 1.0 },
            wood: { roughness: 0.50, metalness: 0.02, clearcoat: 0.0 },
            metallic: { roughness: 0.24, metalness: 0.88, clearcoat: 0.18 }
          };
          var applyPartPbr = function (pushHist) {
            if (!fn.materials) fn.materials = {};
            if (!fn.materials[partKey]) fn.materials[partKey] = {};
            if (!fn.unitConfig) fn.unitConfig = {};
            if (!fn.unitConfig[pbrCfgKey]) fn.unitConfig[pbrCfgKey] = {};
            var pVal = presetEl ? presetEl.value : 'auto';
            var rVal = roughEl ? parseFloat(roughEl.value) : undefined;
            var mVal = metalEl ? parseFloat(metalEl.value) : undefined;
            fn.materials[partKey].pbrFinish = pVal;
            fn.unitConfig[pbrCfgKey].pbrFinish = pVal;
            if (isFinite(rVal)) {
              fn.materials[partKey].roughness = rVal;
              fn.unitConfig[pbrCfgKey].roughness = rVal;
            }
            if (isFinite(mVal)) {
              fn.materials[partKey].metalness = mVal;
              fn.unitConfig[pbrCfgKey].metalness = mVal;
            }
            if (pVal !== 'auto' && presetMap[pVal]) {
              fn.materials[partKey].clearcoat = presetMap[pVal].clearcoat;
              fn.unitConfig[pbrCfgKey].clearcoat = presetMap[pVal].clearcoat;
            }
            syncInspectorTo3D();
            if (pushHist) self.editor.pushHistory(historyLabel);
            self.saveToLocalStorage();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          };
          if (presetEl) {
            presetEl.addEventListener('change', function () {
              var pv = presetEl.value;
              if (pv === 'auto') {
                var baseDef = inferPbrDefaults(partKey === 'shutter' ? shutterFinish : carcassFinish);
                if (roughEl) roughEl.value = baseDef.roughness.toFixed(2);
                if (metalEl) metalEl.value = baseDef.metalness.toFixed(2);
              } else if (presetMap[pv]) {
                if (roughEl) roughEl.value = presetMap[pv].roughness.toFixed(2);
                if (metalEl) metalEl.value = presetMap[pv].metalness.toFixed(2);
              }
              if (roughLbl && roughEl) roughLbl.textContent = parseFloat(roughEl.value).toFixed(2);
              if (metalLbl && metalEl) metalLbl.textContent = parseFloat(metalEl.value).toFixed(2);
              applyPartPbr(true);
            });
          }
          if (roughEl) {
            roughEl.addEventListener('input', function () {
              if (roughLbl) roughLbl.textContent = parseFloat(roughEl.value).toFixed(2);
              applyPartPbr(false);
            });
            roughEl.addEventListener('change', function () { applyPartPbr(true); });
          }
          if (metalEl) {
            metalEl.addEventListener('input', function () {
              if (metalLbl) metalLbl.textContent = parseFloat(metalEl.value).toFixed(2);
              applyPartPbr(false);
            });
            metalEl.addEventListener('change', function () { applyPartPbr(true); });
          }
        }
        bindPbrControls('shutter', 'inspFurnShutter', 'inspShRoughVal', 'inspShMetalVal', 'Adjust Shutter PBR Surface');
        bindPbrControls('carcass', 'inspFurnCarcass', 'inspCrRoughVal', 'inspCrMetalVal', 'Adjust Carcass PBR Surface');

        var elFurnHandle = document.getElementById('inspFurnHandle');
        if (elFurnHandle) {
          elFurnHandle.addEventListener('change', function (e) {
            if (!fn.unitConfig) fn.unitConfig = {};
            fn.unitConfig.handle = e.target.value;
            fn.handleType = e.target.value;
            syncInspectorTo3D();
            self.editor.pushHistory('Change Handle Style');
            self.saveToLocalStorage();
            self.renderBOQ();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }

        var elFurnHFinish = document.getElementById('inspFurnHFinish');
        if (elFurnHFinish) {
          elFurnHFinish.addEventListener('change', function (e) {
            if (!fn.unitConfig) fn.unitConfig = {};
            fn.unitConfig.hfinish = e.target.value;
            fn.handleFinish = e.target.value;
            syncInspectorTo3D();
            self.editor.pushHistory('Change Handle Finish');
            self.saveToLocalStorage();
            self.renderBOQ();
            if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
          });
        }

        var elOpen3DStudio = document.getElementById('inspOpen3DStudio');
        if (elOpen3DStudio) {
          elOpen3DStudio.addEventListener('click', function () {
            if (window.S && window.S.units) {
              var existingIdx = -1;
              for (var u = 0; u < window.S.units.length; u++) {
                if (window.S.units[u].label === fn.name || window.S.units[u]._furnId === fn.id) {
                  existingIdx = u;
                  break;
                }
              }
              if (existingIdx !== -1) {
                window.S.active = existingIdx;
                var activeUnit = window.S.units[existingIdx];
                var isFbcm = !!(
                  (fn.unitConfig && (fn.unitConfig.geometryType === 'l_shaped_corner' || fn.unitConfig.unitType === 'fbcm' || fn.unitConfig.unitType === 'wbcm' || (fn.unitConfig.corner && fn.unitConfig.corner.enabled))) ||
                  (fn.id && /fbcm|wbcm/i.test(fn.id)) ||
                  (fn.catalogItemId && /fbcm|wbcm/i.test(fn.catalogItemId)) ||
                  (fn.code && /fbcm|wbcm/i.test(fn.code)) ||
                  (fn.name && /l[-_ ]*shaped.*corner|\bwbcm\b/i.test(fn.name)) ||
                  fn.id === 'fbcm' || fn.catalogItemId === 'fbcm' ||
                  fn.id === 'f_fbcm_1' || fn.catalogItemId === 'f_fbcm_1'
                );
                var isFcm = !isFbcm && !!(
                  (fn.unitConfig && fn.unitConfig.fixedPanel && fn.unitConfig.fixedPanel.enabled) ||
                  (fn.unitConfig && (fn.unitConfig.unitType === 'fcm-rt' || fn.unitConfig.unitType === 'fcm-lt' || fn.unitConfig.unitType === 'wcm-rt' || fn.unitConfig.unitType === 'wcm-lt')) ||
                  (fn.id && /fcm[-_ ]*(rt|lt)/i.test(fn.id)) ||
                  (fn.catalogItemId && /fcm[-_ ]*(rt|lt)/i.test(fn.catalogItemId)) ||
                  (fn.name && /(fcm[-_ ]*(rt|lt)|wcm[-_ ]*(rt|lt)\s*\(cookscape\))/i.test(fn.name)) ||
                  fn.id === 'fcm-rt' || fn.catalogItemId === 'fcm-rt' ||
                  fn.id === 'fm-rt-01' || fn.catalogItemId === 'fm-rt-01' ||
                  fn.id === 'fcm-lt' || fn.catalogItemId === 'fcm-lt' ||
                  fn.id === 'fm-lt-01' || fn.catalogItemId === 'fm-lt-01'
                );
                var isLt = !!(
                  (fn.unitConfig && (fn.unitConfig.unitType === 'fcm-lt' || fn.unitConfig.unitType === 'wcm-lt' || (fn.unitConfig.openShutter && fn.unitConfig.openShutter.opening === 'left'))) ||
                  (fn.id && /fcm[-_ ]*lt/i.test(fn.id)) ||
                  (fn.catalogItemId && /fcm[-_ ]*lt/i.test(fn.catalogItemId)) ||
                  (fn.name && /(fcm[-_ ]*lt|wcm[-_ ]*lt\s*\(cookscape\))/i.test(fn.name)) ||
                  fn.id === 'fcm-lt' || fn.catalogItemId === 'fcm-lt' ||
                  fn.id === 'fm-lt-01' || fn.catalogItemId === 'fm-lt-01'
                );
                activeUnit.label = fn.name;
                activeUnit.W = fn.dimensions.W;
                activeUnit.H = fn.dimensions.H;
                activeUnit.D = fn.dimensions.D;
                if (fn.unitConfig) {
                  activeUnit.unitConfig = Object.assign({}, fn.unitConfig);
                  if (fn.unitConfig.unitType) activeUnit.unitType = fn.unitConfig.unitType;
                  else if (isFbcm) activeUnit.unitType = 'fbcm';
                  else if (isFcm) activeUnit.unitType = isLt ? 'fcm-lt' : 'fcm-rt';
                  if (fn.unitConfig.geometryType) activeUnit.geometryType = fn.unitConfig.geometryType;
                  else if (isFbcm) activeUnit.geometryType = 'l_shaped_corner';
                  if (fn.unitConfig.corner) activeUnit.corner = fn.unitConfig.corner;
                  if (fn.unitConfig.fixedPanel) activeUnit.fixedPanel = fn.unitConfig.fixedPanel;
                  if (fn.unitConfig.openShutter) activeUnit.openShutter = fn.unitConfig.openShutter;
                  if (fn.unitConfig.shutters !== undefined) activeUnit.shutters = fn.unitConfig.shutters;
                  else if (isFbcm) activeUnit.shutters = 2;
                  else if (isFcm) activeUnit.shutters = 1;
                  if (fn.unitConfig.sections !== undefined) activeUnit.sections = fn.unitConfig.sections;
                  else if (isFbcm) activeUnit.sections = 1;
                  else if (isFcm) activeUnit.sections = 2;
                  if (fn.unitConfig.shelves !== undefined) activeUnit.shelves = fn.unitConfig.shelves;
                  else if (isFbcm) activeUnit.shelves = 2;
                  else if (isFcm) activeUnit.shelves = 1;
                  if (fn.unitConfig.drawers !== undefined) activeUnit.drawers = fn.unitConfig.drawers;
                  if (fn.unitConfig.dstyle) activeUnit.dstyle = fn.unitConfig.dstyle;
                  if (fn.unitConfig.handle) activeUnit.handle = fn.unitConfig.handle;
                  else if (isFbcm) activeUnit.handle = 'standard';
                  else if (isFcm) activeUnit.handle = 'pull';
                  if (fn.unitConfig.hfinish) activeUnit.hfinish = fn.unitConfig.hfinish;
                  else if (isFbcm || isFcm) activeUnit.hfinish = 'black';
                  if (fn.unitConfig.counter) activeUnit.counter = fn.unitConfig.counter;
                  else if (isFbcm) activeUnit.counter = 'black';
                  if (fn.unitConfig.shutterCol) activeUnit.shutterCol = fn.unitConfig.shutterCol;
                  else if (fn.materials && fn.materials.shutter && fn.materials.shutter.finish) activeUnit.shutterCol = fn.materials.shutter.finish;
                  if (fn.unitConfig.carcass) activeUnit.carcass = fn.unitConfig.carcass;
                  else if (fn.materials && fn.materials.carcass && fn.materials.carcass.finish) activeUnit.carcass = fn.materials.carcass.finish;
                }
              } else {
                var isFcm = !!(
                  (fn.unitConfig && fn.unitConfig.fixedPanel && fn.unitConfig.fixedPanel.enabled) ||
                  (fn.unitConfig && (fn.unitConfig.unitType === 'fcm-rt' || fn.unitConfig.unitType === 'fcm-lt' || fn.unitConfig.unitType === 'wcm-rt' || fn.unitConfig.unitType === 'wcm-lt')) ||
                  (fn.id && /fcm[-_ ]*(rt|lt)/i.test(fn.id)) ||
                  (fn.catalogItemId && /fcm[-_ ]*(rt|lt)/i.test(fn.catalogItemId)) ||
                  (fn.name && /(fcm[-_ ]*(rt|lt)|wcm[-_ ]*(rt|lt)\s*\(cookscape\))/i.test(fn.name)) ||
                  fn.id === 'fcm-rt' || fn.catalogItemId === 'fcm-rt' ||
                  fn.id === 'fm-rt-01' || fn.catalogItemId === 'fm-rt-01' ||
                  fn.id === 'fcm-lt' || fn.catalogItemId === 'fcm-lt' ||
                  fn.id === 'fm-lt-01' || fn.catalogItemId === 'fm-lt-01'
                );
                var isLt = !!(
                  (fn.unitConfig && (fn.unitConfig.unitType === 'fcm-lt' || fn.unitConfig.unitType === 'wcm-lt' || (fn.unitConfig.openShutter && fn.unitConfig.openShutter.opening === 'left'))) ||
                  (fn.id && /fcm[-_ ]*lt/i.test(fn.id)) ||
                  (fn.catalogItemId && /fcm[-_ ]*lt/i.test(fn.catalogItemId)) ||
                  (fn.name && /(fcm[-_ ]*lt|wcm[-_ ]*lt\s*\(cookscape\))/i.test(fn.name)) ||
                  fn.id === 'fcm-lt' || fn.catalogItemId === 'fcm-lt' ||
                  fn.id === 'fm-lt-01' || fn.catalogItemId === 'fm-lt-01'
                );
                var isWall = (window.OrbixCore && window.OrbixCore.isWallUnit) ?
                  window.OrbixCore.isWallUnit(fn.category, fn.name, fn.code || fn.id, fn.costCategory) :
                  (fn.category === 'kitchen_wall' || (fn.name && fn.name.toLowerCase().indexOf('wall') !== -1));
                var isKitchen = (fn.category && fn.category.indexOf('kitchen') !== -1);
                var isBase = !isWall && (isKitchen || fn.category === 'crockery' || fn.category === 'tv_unit' || (fn.name && fn.name.indexOf('BASE') !== -1) || isFcm);
                var sFinish = (fn.unitConfig && fn.unitConfig.shutterCol) || (fn.materials && fn.materials.shutter && fn.materials.shutter.finish) || 'MDF 7707';
                var cFinish = (fn.unitConfig && fn.unitConfig.carcass) || (fn.materials && fn.materials.carcass && fn.materials.carcass.finish) || 'MDF 6601';
                var newU = {
                  label: fn.name,
                  ctype: isWall ? 'kwall' : (isBase ? 'kbase' : 'wardrobe'),
                  _furnId: fn.id,
                  unitType: (fn.unitConfig && fn.unitConfig.unitType) || fn.catalogItemId || (isFcm ? (isLt ? 'fcm-lt' : 'fcm-rt') : undefined),
                  catalogItemId: fn.catalogItemId || fn.id,
                  fixedPanel: fn.unitConfig && fn.unitConfig.fixedPanel,
                  openShutter: fn.unitConfig && fn.unitConfig.openShutter,
                  unitConfig: fn.unitConfig ? Object.assign({}, fn.unitConfig) : undefined,
                  W: fn.dimensions.W,
                  H: fn.dimensions.H,
                  D: fn.dimensions.D,
                  T: 18,
                  type: (fn.unitConfig && (fn.unitConfig.type || fn.unitConfig.doorType)) || 'hinged',
                  shutters: (fn.unitConfig && fn.unitConfig.shutters !== undefined) ? fn.unitConfig.shutters : (isFcm ? 1 : (fn.dimensions.W > 1200 ? 3 : fn.dimensions.W > 600 ? 2 : 1)),
                  sections: (fn.unitConfig && fn.unitConfig.sections) || (isFcm ? 2 : (fn.dimensions.W > 1200 ? 2 : 1)),
                  shelves: (fn.unitConfig && fn.unitConfig.shelves) || (isFcm ? 1 : (isKitchen ? 1 : 3)),
                  drawers: (fn.unitConfig && fn.unitConfig.drawers) || 0,
                  drawerH: 180,
                  loft: (fn.unitConfig && fn.unitConfig.loft) || false,
                  loftH: 600,
                  loftShutters: 2,
                  back: 18,
                  dstyle: (fn.unitConfig && fn.unitConfig.dstyle) || 'slab',
                  handle: (fn.unitConfig && fn.unitConfig.handle) || (isFcm ? 'pull' : 'gprof'),
                  hfinish: (fn.unitConfig && fn.unitConfig.hfinish) || 'black',
                  counter: (fn.unitConfig && fn.unitConfig.counter) || (isBase ? (fn.unitConfig && fn.unitConfig.counter ? fn.unitConfig.counter : 'black') : 'none'),
                  carcass: cFinish,
                  shutterCol: sFinish,
                  tvBack: 'none',
                  tvShow: false,
                  tvFloat: false
                };
                window.S.units.push(newU);
                window.S.active = window.S.units.length - 1;
              }
              self._studioUnitsDirty = true;
              var vtab = document.querySelector('.vtab[data-view="design"]');
              if (vtab) vtab.click();
            }
          });
        }

        var elRotateFurn = document.getElementById('inspRotateFurn');
        if (elRotateFurn) {
          elRotateFurn.addEventListener('click', function () {
            if (self.editor && typeof self.editor.rotateSelectedElement === 'function') {
              self.editor.rotateSelectedElement();
            } else {
              fn.rotY = ((fn.rotY || 0) + Math.PI / 2) % (Math.PI * 2);
              self.editor.pushHistory('Rotate Furniture', fn);
              self.saveToLocalStorage();
              self.editor.render();
              if (self.render3DHome) self.render3DHome(true, undefined, fn.id);
            }
          });
        }

        var elDelFurn = document.getElementById('inspDelFurn');
        if (elDelFurn) {
          elDelFurn.addEventListener('click', function () {
            self.editor.deleteSelected();
            if (window.S && window.S.units) {
              window.S.units = window.S.units.filter(function (u) { return u._furnId !== fn.id; });
              window.S.active = Math.max(0, window.S.units.length - 1);
            }
            self._studioUnitsDirty = true;
          });
        }
      } else if (sel.type === 'room') {
        var rm = null;
        var rooms = this.project.plan.rooms || [];
        for (var r = 0; r < rooms.length; r++) {
          if (rooms[r].id === sel.id) { rm = rooms[r]; break; }
        }
        if (!rm) return;

        var areaSqM = (rm.areaSqM || 0).toFixed(2);
        var areaSqFt = Math.round(rm.areaSqFt || 0);

        var normRmFloor = this.normalizeFloorFinishKey(rm.floorFinish);
        panel.innerHTML =
          '<div class="insp-title">Room Properties</div>' +
          '<div class="insp-row"><label>Room Name</label><input type="text" id="inspRoomName" value="' + (rm.name || 'Room') + '"></div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:12px;">' +
          ['Master Bed', 'Guest Bed', 'Living Room', 'Modular Kitchen', 'Dining', 'Wardrobe Room', 'Kids Bed', 'Pantry'].map(function (preset) {
            return '<button class="minibtn insp-room-chip" data-name="' + preset + '" style="font-size:11px;padding:3px 7px;">' + preset + '</button>';
          }).join('') +
          '</div>' +
          '<div class="insp-row"><label>Floor Finish</label><select id="inspRoomFloor">' +
          '<option value="wooden"' + ((normRmFloor === 'wooden') ? ' selected' : '') + '>Wooden Parquet Flooring</option>' +
          '<option value="white_tile"' + ((normRmFloor === 'white_tile') ? ' selected' : '') + '>Italian White Marble</option>' +
          '<option value="square_tile"' + ((normRmFloor === 'square_tile' || !normRmFloor) ? ' selected' : '') + '>Vitrified Light Tiles</option>' +
          '<option value="grey_tile"' + ((normRmFloor === 'grey_tile') ? ' selected' : '') + '>Polished Concrete</option>' +
          '<option value="tile_1"' + ((normRmFloor === 'tile_1') ? ' selected' : '') + '>Floor Tile 1 (Statuario White Marble)</option>' +
          '<option value="tile_2"' + ((normRmFloor === 'tile_2') ? ' selected' : '') + '>Floor Tile 2 (Grey Basalt Slate)</option>' +
          '<option value="tile_3"' + ((normRmFloor === 'tile_3') ? ' selected' : '') + '>Floor Tile 3 (Teak Wood Plank Tile)</option>' +
          '</select></div>' +
          '<div class="insp-row"><label>Ceiling Ht (mm)</label><input type="number" id="inspRoomHeight" value="' + (rm.ceilingHeight || 2800) + '" step="100"></div>' +
          '<div class="insp-row"><label>Area (sq.ft)</label><input type="text" value="' + areaSqFt + ' sq ft (' + areaSqM + ' m²)" readonly style="background:var(--rule-2,#f3f4f6)"></div>' +
          '<div class="insp-row"><label>Perimeter (mm)</label><input type="text" value="' + Math.round(rm.perimeter || 0).toLocaleString() + ' mm" readonly style="background:var(--rule-2,#f3f4f6)"></div>' +
          '<div class="insp-row" style="margin-top:6px;"><label style="font-size:12px;cursor:pointer;display:flex;align-items:center;gap:6px;"><input type="checkbox" id="inspRoomFlooringQuote"' + (rm.includeFlooring ? ' checked' : '') + '> Include Civil Flooring in Quote (₹' + (self.project && self.project.rateCard && self.project.rateCard.categories && self.project.rateCard.categories.flooring ? self.project.rateCard.categories.flooring.baseRatePerSft : 140) + '/SFT)</label></div>' +
          '<button class="btn primary full" id="inspFocusRoom3D" style="margin-top:8px">👁 View Room in 3D Studio</button>' +
          '<button class="btn danger full" id="inspDelRoom" style="margin-top:8px">🗑️ Delete Room & Dividers</button>';

        var nameInput = document.getElementById('inspRoomName');
        if (nameInput) {
          nameInput.addEventListener('input', function (e) {
            rm.name = e.target.value;
            if (typeof Core !== 'undefined' && typeof Core.inferRoomType === 'function') {
              rm.type = Core.inferRoomType(rm.name);
            }
            self.editor.render();
            self.saveToLocalStorage();
            if (self.update3DStudioRoomOptions) self.update3DStudioRoomOptions();
          });
        }

        document.querySelectorAll('.insp-room-chip').forEach(function (btn) {
          btn.addEventListener('click', function () {
            rm.name = btn.dataset.name;
            if (typeof Core !== 'undefined' && typeof Core.inferRoomType === 'function') {
              rm.type = Core.inferRoomType(rm.name);
            }
            if (nameInput) nameInput.value = btn.dataset.name;
            self.editor.pushHistory('Rename Room');
            self.editor.render();
            self.saveToLocalStorage();
            if (self.update3DStudioRoomOptions) self.update3DStudioRoomOptions();
            if (self.render3DHome) self.render3DHome(true);
          });
        });

        var floorSel = document.getElementById('inspRoomFloor');
        if (floorSel) {
          floorSel.addEventListener('change', function (e) {
            var fType = self.normalizeFloorFinishKey(e.target.value) || 'white_tile';
            rm.floorFinish = fType;
            var curPlan = self.getPlan();
            if (curPlan) {
              var allSame = !curPlan.rooms || curPlan.rooms.length <= 1 || curPlan.rooms.every(function (r) {
                return (self.normalizeFloorFinishKey(r.floorFinish) || fType) === fType;
              });
              if (allSame || !curPlan.floorFinish) {
                curPlan.floorFinish = fType;
              }
            }
            if (typeof self.syncFloorFinishUI === 'function') {
              self.syncFloorFinishUI(fType);
            }
            self.editor.pushHistory('Change Floor Finish');
            self.saveToLocalStorage();
            if (self.archRenderer && typeof self.archRenderer.setFloorMaterial === 'function') {
              self.archRenderer.setFloorMaterial(fType, rm.id);
              if (window.__cc && window.__cc.gl && window.__cc.gl.apply) {
                window.__cc.gl.apply(true);
              }
            } else {
              self._structureDirty = true;
              self._3dDirty = true;
              if (self.render3DHome) {
                var isDesignOn = (typeof document !== 'undefined') && document.getElementById('view-design') && document.getElementById('view-design').classList.contains('is-on');
                if (isDesignOn) self.render3DHome(true);
              }
            }
          });
        }

        var floorQuoteChk = document.getElementById('inspRoomFlooringQuote');
        if (floorQuoteChk) {
          floorQuoteChk.addEventListener('change', function (e) {
            rm.includeFlooring = e.target.checked;
            self.editor.pushHistory('Toggle Room Flooring in Quote');
            self.saveToLocalStorage();
            if (self.renderBOQ) self.renderBOQ();
            self.updateUI();
          });
        }

        var htInput = document.getElementById('inspRoomHeight');
        if (htInput) {
          htInput.addEventListener('change', function (e) {
            rm.ceilingHeight = parseFloat(e.target.value) || 2800;
            self.editor.pushHistory('Change Ceiling Height');
            self.saveToLocalStorage();
            if (self.render3DHome) self.render3DHome(true);
          });
        }

        var roomAIBtn = document.getElementById('inspRoomAIDecorBtn');
        if (roomAIBtn) {
          roomAIBtn.addEventListener('click', function () {
            self.applyAIDecor(rm.id, rm.name);
          });
        }

        var roomClearAIBtn = document.getElementById('inspRoomClearAIDecorBtn');
        if (roomClearAIBtn) {
          roomClearAIBtn.addEventListener('click', function () {
            self.clearAIDecors(rm.id);
          });
        }

        var focusBtn = document.getElementById('inspFocusRoom3D');
        if (focusBtn) {
          focusBtn.addEventListener('click', function () {
            var vtab = document.querySelector('.vtab[data-view="design"]');
            if (vtab) vtab.click();
          });
        }

        var delRoomBtn = document.getElementById('inspDelRoom');
        if (delRoomBtn) {
          delRoomBtn.addEventListener('click', function () {
            self.editor.deleteSelected();
            if (self.update3DStudioRoomOptions) self.update3DStudioRoomOptions();
            if (self.render3DHome) self.render3DHome(true);
          });
        }
      }
    },

    getPlan: function (proj) {
      var p = proj || this.project;
      if (!p && this.editor) p = this.editor.project;
      if (!p && root.OrbixProjects && root.OrbixProjects.currentUser && root.OrbixProjects.activeProjectId) {
        var curP = (root.OrbixProjects.projects || []).find(function (item) { return item.id === root.OrbixProjects.activeProjectId; });
        if (curP && curP.data) p = curP.data.plan || curP.data;
      }
      if (!p) return { walls: [], openings: [], rooms: [], furniture: [] };
      var target = p;
      while (target && target.plan && (target.plan.walls || target.plan.furniture || target.plan.rooms || target.plan.plan)) {
        target = target.plan;
      }
      // If furniture list is missing from this target but present in editor.project, use editor.project
      if ((!target.furniture || !target.furniture.length) && this.editor && this.editor.project && this.editor.project !== p) {
        var ep = this.editor.project;
        while (ep && ep.plan && (ep.plan.walls || ep.plan.furniture || ep.plan.rooms || ep.plan.plan)) ep = ep.plan;
        if (ep && ep.furniture && ep.furniture.length) return ep;
      }
      return target;
    },

    syncProjectUnitsTo3DStudio: function (selectFurnId) {
      if (this._isSyncingUnitsTo3D) return;
      this._isSyncingUnitsTo3D = true;
      try {
        if (this.sync3DStudioUnits && window.S && window.S.units && window.S.units.length > 0) {
          this.sync3DStudioUnits();
          if (window.S) {
            window.S.active = -1;
            if (typeof window.renderRail === 'function') window.renderRail();
          }
          if (this.highlight3DFurniture) {
            this.highlight3DFurniture(null);
            var selfUi = this;
            setTimeout(function () { if (selfUi.highlight3DFurniture) selfUi.highlight3DFurniture(null); }, 250);
          }
        }
        var plan = this.getPlan();
        var furnList = (plan && plan.furniture) || [];

        window.S = window.S || {};

        // If no furniture is placed on the 2D floor plan, clean 3D Studio units
        if (!furnList.length) {
          if (this.project && this.project._isHydratingLegacyData && this.project.data && Array.isArray(this.project.data.units) && this.project.data.units.length > 0) {
            window.S.units = JSON.parse(JSON.stringify(this.project.data.units));
            furnList = plan.furniture = plan.furniture || [];
            for (var fj = 0; fj < window.S.units.length; fj++) {
              var su2 = window.S.units[fj];
              var fId2 = su2._furnId || ('furn_' + (su2.id || fj) + '_' + Date.now());
              su2._furnId = fId2;
              furnList.push({
                id: fId2,
                name: su2.label || ('Unit ' + (fj + 1)),
                category: su2.ctype || 'wardrobe',
                dimensions: { W: su2.W || 900, H: su2.H || 2100, D: su2.D || 600 },
                elevation: su2.elev || 0,
                pos: su2.pos || { x: (fj % 6) * 1100 + 600, y: Math.floor(fj / 6) * 1100 + 600, z: su2.elev || 0 },
                rotY: su2.rotY || 0,
                unitConfig: Object.assign({}, su2)
              });
            }
            delete this.project._isHydratingLegacyData;
          } else {
            window.S.units = [];
            window.S.active = 0;
            if (typeof window.renderRail === 'function') window.renderRail();
            if (typeof window.renderLegend === 'function') window.renderLegend();
            if (typeof window.renderFoot === 'function') window.renderFoot();
            return;
          }
        }

        window.S.units = window.S.units || [];

        // Map existing units by _furnId
        var existingMap = {};
        window.S.units.forEach(function (u) {
          if (u._furnId) existingMap[u._furnId] = u;
        });

        var newUnits = [];
        for (var f = 0; f < furnList.length; f++) {
          var fn = furnList[f];
          // Exclude decor and appliance styling items from modular woodwork cutting list!
          if (fn.isDecor || fn.excludeFromPricing || fn.category === 'decor' || fn.category === 'appliance_decor') {
            continue;
          }
          var isKitchen = (fn.category && fn.category.indexOf('kitchen') !== -1);
          var existing = existingMap[fn.id];

          var isWall = (window.OrbixCore && window.OrbixCore.isWallUnit) ?
            window.OrbixCore.isWallUnit(fn.category, fn.name, fn.code || fn.catalogItemId, fn.costCategory) :
            (fn.category === 'kitchen_wall' || (fn.category && fn.category.indexOf('wall') !== -1) || (fn.name && fn.name.toLowerCase().indexOf('wall') !== -1));
          var isBase = !isWall && (isKitchen || fn.category === 'crockery' || fn.category === 'tv_unit' || (fn.name && fn.name.indexOf('BASE') !== -1));
          var isRolling = !!(
            (fn.id && /wfm60[-_ ]*roll/i.test(fn.id)) ||
            (fn.catalogItemId && /wfm60[-_ ]*roll/i.test(fn.catalogItemId)) ||
            (fn.code && /wfm60[-_ ]*roll/i.test(fn.code)) ||
            (fn.unitConfig && (fn.unitConfig.isRollingShutter || fn.unitConfig.shutterType === 'rolling_shutter')) ||
            /rolling\s*shutter/i.test(fn.name || '')
          );
          var defUnitElev = isRolling ? 820 : (isWall ? 1500 : 0);
          var unitElev = (fn.elevation !== undefined && fn.elevation !== null && fn.elevation !== '') ?
            parseFloat(fn.elevation) : ((fn.pos && fn.pos.z !== undefined && fn.pos.z !== null && fn.pos.z !== 0) ? parseFloat(fn.pos.z) : defUnitElev);

          if (existing) {
            if (fn.name) existing.label = fn.name;
            existing.elev = unitElev;

            // Bidirectional preservation: project unit fn is primary source of truth
            if (fn.unitConfig && fn.unitConfig.shutterCol) {
              existing.shutterCol = fn.unitConfig.shutterCol;
            } else if (fn.materials && fn.materials.shutter && fn.materials.shutter.finish) {
              existing.shutterCol = fn.materials.shutter.finish;
            } else if (existing.shutterCol) {
              fn.unitConfig = fn.unitConfig || {};
              fn.unitConfig.shutterCol = existing.shutterCol;
              fn.materials = fn.materials || {};
              fn.materials.shutter = fn.materials.shutter || {};
              fn.materials.shutter.finish = existing.shutterCol;
            }

            // Preserve per-shutter colors array without blowing away individual shutter edits
            var activeFinish = (fn.unitConfig && fn.unitConfig.shutterCol) || (existing && existing.shutterCol) || '#6e4e35';
            var sCnt = (fn.unitConfig && fn.unitConfig.shutters) || 2;
            fn.shutterColors = fn.shutterColors || [];
            fn.shutterMaterials = fn.shutterMaterials || [];
            for (var sc = 0; sc < sCnt; sc++) {
              if (!fn.shutterColors[sc]) fn.shutterColors[sc] = toValidHexColor(activeFinish, '#6e4e35');
              if (!fn.shutterMaterials[sc]) fn.shutterMaterials[sc] = activeFinish;
            }

            if (fn.unitConfig && fn.unitConfig.carcass) {
              existing.carcass = fn.unitConfig.carcass;
            } else if (fn.materials && fn.materials.carcass && fn.materials.carcass.finish) {
              existing.carcass = fn.materials.carcass.finish;
            } else if (existing.carcass) {
              fn.unitConfig = fn.unitConfig || {};
              fn.unitConfig.carcass = existing.carcass;
              fn.materials = fn.materials || {};
              fn.materials.carcass = fn.materials.carcass || {};
              fn.materials.carcass.finish = existing.carcass;
            }

            if (fn.unitConfig && fn.unitConfig.dstyle) {
              existing.dstyle = fn.unitConfig.dstyle;
            } else if (existing.dstyle) {
              fn.unitConfig = fn.unitConfig || {};
              fn.unitConfig.dstyle = existing.dstyle;
            }

            if (existing.handle) {
              fn.unitConfig = fn.unitConfig || {};
              fn.unitConfig.handle = existing.handle;
            } else if (fn.unitConfig && fn.unitConfig.handle) {
              existing.handle = fn.unitConfig.handle;
            }

            if (existing.hfinish) {
              fn.unitConfig = fn.unitConfig || {};
              fn.unitConfig.hfinish = existing.hfinish;
            } else if (fn.unitConfig && fn.unitConfig.hfinish) {
              existing.hfinish = fn.unitConfig.hfinish;
            }

            if (existing.type) {
              fn.unitConfig = fn.unitConfig || {};
              fn.unitConfig.type = existing.type;
            } else if (fn.unitConfig && fn.unitConfig.type) {
              existing.type = fn.unitConfig.type;
            }

            if (existing.shutters !== undefined) {
              fn.unitConfig = fn.unitConfig || {};
              fn.unitConfig.shutters = existing.shutters;
            } else if (fn.unitConfig && fn.unitConfig.shutters !== undefined) {
              existing.shutters = fn.unitConfig.shutters;
            }

            if (existing.drawers !== undefined) {
              fn.unitConfig = fn.unitConfig || {};
              fn.unitConfig.drawers = existing.drawers;
            } else if (fn.unitConfig && fn.unitConfig.drawers !== undefined) {
              existing.drawers = fn.unitConfig.drawers;
            }

            if (existing.shelves !== undefined) {
              fn.unitConfig = fn.unitConfig || {};
              fn.unitConfig.shelves = existing.shelves;
            } else if (fn.unitConfig && fn.unitConfig.shelves !== undefined) {
              existing.shelves = fn.unitConfig.shelves;
            }

            if (existing.loft !== undefined) {
              fn.unitConfig = fn.unitConfig || {};
              fn.unitConfig.loft = existing.loft;
            } else if (fn.unitConfig && fn.unitConfig.loft !== undefined) {
              existing.loft = fn.unitConfig.loft;
            }

            if (existing.loftH !== undefined) {
              fn.unitConfig = fn.unitConfig || {};
              fn.unitConfig.loftH = existing.loftH;
            } else if (fn.unitConfig && fn.unitConfig.loftH !== undefined) {
              existing.loftH = fn.unitConfig.loftH;
            }

            if (existing.W) {
              fn.dimensions = fn.dimensions || {};
              fn.dimensions.W = existing.W;
            } else if (fn.dimensions && fn.dimensions.W) {
              existing.W = fn.dimensions.W;
            }
            if (existing.H) {
              fn.dimensions = fn.dimensions || {};
              fn.dimensions.H = existing.H;
            } else if (fn.dimensions && fn.dimensions.H) {
              existing.H = fn.dimensions.H;
            }
            if (existing.D) {
              fn.dimensions = fn.dimensions || {};
              fn.dimensions.D = existing.D;
            } else if (fn.dimensions && fn.dimensions.D) {
              existing.D = fn.dimensions.D;
            }

            if (existing.ctype === 'kitchen') existing.ctype = isWall ? 'kwall' : 'kbase';
            if (existing.ctype === 'tv' || existing.ctype === 'crockery') existing.ctype = isWall ? 'kwall' : (isBase ? 'kbase' : 'wardrobe');
            if (existing.ctype) {
              fn.unitConfig = fn.unitConfig || {};
              fn.unitConfig.ctype = existing.ctype;
            } else if (fn.unitConfig && fn.unitConfig.ctype) {
              if (fn.unitConfig.ctype === 'kitchen') fn.unitConfig.ctype = isWall ? 'kwall' : 'kbase';
              if (fn.unitConfig.ctype === 'tv' || fn.unitConfig.ctype === 'crockery') fn.unitConfig.ctype = isWall ? 'kwall' : (isBase ? 'kbase' : 'wardrobe');
              existing.ctype = fn.unitConfig.ctype;
            }

            if (existing.counter) {
              fn.unitConfig = fn.unitConfig || {};
              fn.unitConfig.counter = existing.counter;
            } else if (fn.unitConfig && fn.unitConfig.counter) {
              existing.counter = fn.unitConfig.counter;
            }

            if (existing.sections !== undefined) {
              fn.unitConfig = fn.unitConfig || {};
              fn.unitConfig.sections = existing.sections;
            } else if (fn.unitConfig && fn.unitConfig.sections !== undefined) {
              existing.sections = fn.unitConfig.sections;
            }

            if (existing.back !== undefined) {
              fn.unitConfig = fn.unitConfig || {};
              fn.unitConfig.back = existing.back;
            } else if (fn.unitConfig && fn.unitConfig.back !== undefined) {
              existing.back = fn.unitConfig.back;
            }

            if (existing.drawerH !== undefined) {
              fn.unitConfig = fn.unitConfig || {};
              fn.unitConfig.drawerH = existing.drawerH;
            } else if (fn.unitConfig && fn.unitConfig.drawerH !== undefined) {
              existing.drawerH = fn.unitConfig.drawerH;
            }

            if (existing.loftShutters !== undefined) {
              fn.unitConfig = fn.unitConfig || {};
              fn.unitConfig.loftShutters = existing.loftShutters;
            } else if (fn.unitConfig && fn.unitConfig.loftShutters !== undefined) {
              existing.loftShutters = fn.unitConfig.loftShutters;
            }

            var isExistingFbcm = !!(
              (fn.unitConfig && (fn.unitConfig.geometryType === 'l_shaped_corner' || fn.unitConfig.unitType === 'fbcm' || fn.unitConfig.unitType === 'wbcm' || (fn.unitConfig.corner && fn.unitConfig.corner.enabled))) ||
              fn.id === 'fbcm' || fn.catalogItemId === 'fbcm' ||
              fn.id === 'f_fbcm_1' || fn.catalogItemId === 'f_fbcm_1' ||
              (fn.id && /fbcm|wbcm/i.test(fn.id)) ||
              (fn.catalogItemId && /fbcm|wbcm/i.test(fn.catalogItemId)) ||
              (fn.code && /fbcm|wbcm/i.test(fn.code)) ||
              (fn.name && /l[-_ ]*shaped.*corner|\bwbcm\b/i.test(fn.name))
            );
            var isExistingFcmLt = !isExistingFbcm && !!(
              (fn.unitConfig && (fn.unitConfig.unitType === 'fcm-lt' || fn.unitConfig.unitType === 'wcm-lt' || (fn.unitConfig.openShutter && fn.unitConfig.openShutter.opening === 'left'))) ||
              (fn.id && /fcm[-_ ]*lt/i.test(fn.id)) ||
              (fn.catalogItemId && /fcm[-_ ]*lt/i.test(fn.catalogItemId)) ||
              (fn.name && /(fcm[-_ ]*lt|wcm[-_ ]*lt\s*\(cookscape\))/i.test(fn.name)) ||
              fn.id === 'fcm-lt' || fn.catalogItemId === 'fcm-lt' ||
              fn.id === 'fm-lt-01' || fn.catalogItemId === 'fm-lt-01'
            );
            var isExistingFcm = !isExistingFbcm && !!(
              (fn.unitConfig && fn.unitConfig.fixedPanel && fn.unitConfig.fixedPanel.enabled) ||
              isExistingFcmLt ||
              (fn.unitConfig && (fn.unitConfig.unitType === 'fcm-rt' || fn.unitConfig.unitType === 'fcm-lt' || fn.unitConfig.unitType === 'wcm-rt' || fn.unitConfig.unitType === 'wcm-lt')) ||
              (fn.id && /fcm[-_ ]*(rt|lt)/i.test(fn.id)) ||
              (fn.catalogItemId && /fcm[-_ ]*(rt|lt)/i.test(fn.catalogItemId)) ||
              (fn.name && /(fcm[-_ ]*(rt|lt)|wcm[-_ ]*(rt|lt)\s*\(cookscape\))/i.test(fn.name)) ||
              fn.id === 'fcm-rt' || fn.catalogItemId === 'fcm-rt' ||
              fn.id === 'fm-rt-01' || fn.catalogItemId === 'fm-rt-01' ||
              fn.id === 'fcm-lt' || fn.catalogItemId === 'fcm-lt' ||
              fn.id === 'fm-lt-01' || fn.catalogItemId === 'fm-lt-01'
            );
            if (isExistingFbcm) {
              existing.unitType = (fn.unitConfig && fn.unitConfig.unitType) || (isWall ? 'wbcm' : 'fbcm');
              existing.geometryType = 'l_shaped_corner';
              existing.shutters = 2;
              existing.sections = 1;
              existing.shelves = 2;
              existing.handle = (fn.unitConfig && fn.unitConfig.handle) || 'standard';
              existing.hfinish = (fn.unitConfig && fn.unitConfig.hfinish) || 'black';
              existing.counter = (fn.unitConfig && fn.unitConfig.counter) || (isWall ? 'none' : 'black');
            } else if (isExistingFcm) {
              var exHalfW = Math.round(((fn.dimensions && fn.dimensions.W) || existing.W || 600) / 2);
              existing.unitType = isExistingFcmLt ? 'fcm-lt' : 'fcm-rt';
              existing.fixedPanel = (fn.unitConfig && fn.unitConfig.fixedPanel) || { enabled: true, width: exHalfW, type: 'fixed' };
              existing.openShutter = (fn.unitConfig && fn.unitConfig.openShutter) || { enabled: true, width: (((fn.dimensions && fn.dimensions.W) || existing.W || 600) - exHalfW), type: 'shutter', count: 1, opening: isExistingFcmLt ? 'left' : 'right' };
              existing.shutters = 1;
              existing.sections = 2;
              existing.shelves = 1;
              existing.handle = (fn.unitConfig && fn.unitConfig.handle) || 'pull';
              existing.hfinish = (fn.unitConfig && fn.unitConfig.hfinish) || 'black';
              if (isWall) existing.counter = 'none';
            }
            if (fn.unitConfig) existing.unitConfig = Object.assign({}, fn.unitConfig);
            if (fn.catalogItemId) existing.catalogItemId = fn.catalogItemId;

            newUnits.push(existing);
          } else {
            var isFbcmNew = !!(
              (fn.unitConfig && (fn.unitConfig.geometryType === 'l_shaped_corner' || fn.unitConfig.unitType === 'fbcm' || fn.unitConfig.unitType === 'wbcm' || (fn.unitConfig.corner && fn.unitConfig.corner.enabled))) ||
              fn.id === 'fbcm' || fn.catalogItemId === 'fbcm' ||
              fn.id === 'f_fbcm_1' || fn.catalogItemId === 'f_fbcm_1' ||
              (fn.id && /fbcm|wbcm/i.test(fn.id)) ||
              (fn.catalogItemId && /fbcm|wbcm/i.test(fn.catalogItemId)) ||
              (fn.code && /fbcm|wbcm/i.test(fn.code)) ||
              (fn.name && /l[-_ ]*shaped.*corner|\bwbcm\b/i.test(fn.name))
            );
            var isFcmLtNew = !isFbcmNew && !!(
              (fn.unitConfig && (fn.unitConfig.unitType === 'fcm-lt' || fn.unitConfig.unitType === 'wcm-lt' || (fn.unitConfig.openShutter && fn.unitConfig.openShutter.opening === 'left'))) ||
              (fn.id && /fcm[-_ ]*lt/i.test(fn.id)) ||
              (fn.catalogItemId && /fcm[-_ ]*lt/i.test(fn.catalogItemId)) ||
              (fn.name && /(fcm[-_ ]*lt|wcm[-_ ]*lt\s*\(cookscape\))/i.test(fn.name)) ||
              fn.id === 'fcm-lt' || fn.catalogItemId === 'fcm-lt' ||
              fn.id === 'fm-lt-01' || fn.catalogItemId === 'fm-lt-01'
            );
            var isFcmNew = !isFbcmNew && !!(
              (fn.unitConfig && fn.unitConfig.fixedPanel && fn.unitConfig.fixedPanel.enabled) ||
              isFcmLtNew ||
              (fn.unitConfig && (fn.unitConfig.unitType === 'fcm-rt' || fn.unitConfig.unitType === 'fcm-lt' || fn.unitConfig.unitType === 'wcm-rt' || fn.unitConfig.unitType === 'wcm-lt')) ||
              (fn.id && /fcm[-_ ]*(rt|lt)/i.test(fn.id)) ||
              (fn.catalogItemId && /fcm[-_ ]*(rt|lt)/i.test(fn.catalogItemId)) ||
              (fn.name && /(fcm[-_ ]*(rt|lt)|wcm[-_ ]*(rt|lt)\s*\(cookscape\))/i.test(fn.name)) ||
              fn.id === 'fcm-rt' || fn.catalogItemId === 'fcm-rt' ||
              fn.id === 'fm-rt-01' || fn.catalogItemId === 'fm-rt-01' ||
              fn.id === 'fcm-lt' || fn.catalogItemId === 'fcm-lt' ||
              fn.id === 'fm-lt-01' || fn.catalogItemId === 'fm-lt-01'
            );
            var isBaseFloor = (isBase || isKitchen || (fn.category && /base|floor/i.test(fn.category))) && !isWall;
            if (isBaseFloor && fn.dimensions && (fn.dimensions.H === 750 || fn.dimensions.H === 720 || fn.dimensions.H === 850 || fn.dimensions.H === 860)) {
              fn.dimensions.H = 700;
            }
            var defH = (fn.dimensions && fn.dimensions.H) || (isWall ? 600 : isKitchen ? 700 : (fn.category === 'tv_unit' ? 450 : 2100));
            var defW = (fn.dimensions && fn.dimensions.W) || (isKitchen ? 600 : 1200);
            var defD = (fn.dimensions && fn.dimensions.D) || (isWall ? 350 : isKitchen ? 550 : 450);
            var sColNew = (fn.unitConfig && fn.unitConfig.shutterCol) || (fn.materials && fn.materials.shutter && fn.materials.shutter.finish) || 'MDF 7707';
            var cColNew = (fn.unitConfig && fn.unitConfig.carcass) || (fn.materials && fn.materials.carcass && fn.materials.carcass.finish) || 'MDF 6601';
            var u = {
              label: fn.name,
              ctype: isWall ? 'kwall' : (isBase ? 'kbase' : 'wardrobe'),
              _furnId: fn.id,
              unitType: (fn.unitConfig && fn.unitConfig.unitType) || fn.catalogItemId || (isFbcmNew ? (isWall ? 'wbcm' : 'fbcm') : (isFcmNew ? (isFcmLtNew ? 'fcm-lt' : 'fcm-rt') : undefined)),
              geometryType: (fn.unitConfig && fn.unitConfig.geometryType) || (isFbcmNew ? 'l_shaped_corner' : undefined),
              catalogItemId: fn.catalogItemId || fn.id,
              fixedPanel: (fn.unitConfig && fn.unitConfig.fixedPanel) || (isFcmNew ? { enabled: true, width: Math.round(defW / 2), type: 'fixed' } : undefined),
              openShutter: (fn.unitConfig && fn.unitConfig.openShutter) || (isFcmNew ? { enabled: true, width: defW - Math.round(defW / 2), type: 'shutter', count: 1, opening: isFcmLtNew ? 'left' : 'right' } : undefined),
              unitConfig: fn.unitConfig ? Object.assign({}, fn.unitConfig) : undefined,
              elev: unitElev,
              W: (fn.dimensions && fn.dimensions.W) || defW,
              H: (fn.dimensions && fn.dimensions.H) || defH,
              D: (fn.dimensions && fn.dimensions.D) || defD,
              T: 18,
              type: (fn.unitConfig && (fn.unitConfig.type || fn.unitConfig.doorType)) || 'hinged',
              shutters: (fn.unitConfig && fn.unitConfig.shutters !== undefined) ? fn.unitConfig.shutters : (isFbcmNew ? 2 : (isFcmNew ? 1 : (defW > 1200 ? 3 : defW > 600 ? 2 : 1))),
              sections: (fn.unitConfig && fn.unitConfig.sections) || (isFbcmNew ? 1 : (isFcmNew ? 2 : (defW > 1200 ? 2 : 1))),
              shelves: (fn.unitConfig && fn.unitConfig.shelves) || (isFbcmNew ? 2 : (isFcmNew ? 1 : (isKitchen ? 1 : 3))),
              drawers: (fn.unitConfig && fn.unitConfig.drawers) || 0,
              drawerH: 180,
              loft: (fn.unitConfig && fn.unitConfig.loft) || false,
              loftH: 600,
              loftShutters: 2,
              back: 18,
              dstyle: (fn.unitConfig && fn.unitConfig.dstyle) || 'slab',
              handle: (fn.unitConfig && fn.unitConfig.handle) || (isFcmNew ? 'pull' : 'gprof'),
              hfinish: (fn.unitConfig && fn.unitConfig.hfinish) || 'black',
              counter: (fn.unitConfig && fn.unitConfig.counter) || (isBase ? (fn.unitConfig && fn.unitConfig.counter ? fn.unitConfig.counter : 'black') : 'none'),
              carcass: cColNew,
              shutterCol: sColNew,
              tvBack: 'none',
              tvShow: false,
              tvFloat: false
            };
            newUnits.push(u);
          }
        }

        window.S.units = newUnits;

        // Select specific unit, current active, or keep valid active
        var targetIdx = -1;
        if (selectFurnId) {
          for (var i = 0; i < window.S.units.length; i++) {
            if (window.S.units[i]._furnId === selectFurnId) {
              targetIdx = i;
              break;
            }
          }
        } else if (this.editor && this.editor.selected && this.editor.selected.length) {
          var selId = this.editor.selected[0].id;
          for (var j = 0; j < window.S.units.length; j++) {
            if (window.S.units[j]._furnId === selId) {
              targetIdx = j;
              break;
            }
          }
        }
        if (targetIdx !== -1) {
          window.S.active = targetIdx;
        } else if (typeof window.S.active !== 'number' || window.S.active < 0 || window.S.active >= window.S.units.length) {
          window.S.active = 0;
        }
        var isDesignActive = (typeof document !== 'undefined') && document.getElementById('view-design') && document.getElementById('view-design').classList.contains('is-on');
        if (isDesignActive) {
          if (typeof window.renderRail === 'function') window.renderRail();
          if (typeof window.renderLegend === 'function') window.renderLegend();
          if (typeof window.renderFoot === 'function') window.renderFoot();
        }
      } finally {
        this._studioUnitsDirty = false;
        this._isSyncingUnitsTo3D = false;
      }
    },

    selectFurnitureIn3DStudio: function (furnId) {
      if (furnId === undefined || furnId === null) return;
      if (typeof furnId === 'number' && window.S && window.S.units && window.S.units[furnId]) {
        furnId = window.S.units[furnId]._furnId || furnId;
      }
      if (!furnId && typeof furnId !== 'number') return;
      if (typeof this.sync3DStudioUnits === 'function') {
        this.sync3DStudioUnits();
      }
      this.syncProjectUnitsTo3DStudio(furnId);
      for (var i = 0; i < window.S.units.length; i++) {
        if (window.S.units[i]._furnId === furnId || (typeof furnId === 'number' && i === furnId)) {
          window.S.active = i;
          break;
        }
      }
      var isDesignActive = isAny3DViewOn();
      if (isDesignActive) {
        if (typeof window.renderRail === 'function') window.renderRail();
        if (typeof window.renderLegend === 'function') window.renderLegend();
        if (typeof window.renderFoot === 'function') window.renderFoot();
        var glScene = (window.__cc && window.__cc.gl && window.__cc.gl.getScene) ? window.__cc.gl.getScene() : null;
        var hasHome = !!(glScene && glScene.getObjectByName && glScene.getObjectByName('OrbixHome3D'));
        if (!hasHome && typeof window.buildScene === 'function') window.buildScene();
      }

      // Unit selection in 3D preserves camera angle and position perfectly (no unwanted teleport)
      this.highlight3DFurniture(furnId);
    },

    zoomToFurnitureIn3D: function (furnId) {
      if (!furnId || !window.__cc || !window.__cc.gl) return;
      var gl = window.__cc.gl;
      var scene = gl.getScene ? gl.getScene() : null;
      var homeObj = scene ? scene.getObjectByName('OrbixHome3D') : null;
      if (!homeObj) return;

      var targetMesh = null;
      homeObj.traverse(function (obj) {
        if (obj.userData && obj.userData.isFurnitureGroup && obj.userData.furnitureId === furnId) {
          targetMesh = obj;
        }
      });

      if (targetMesh) {
        targetMesh.updateMatrixWorld(true);
        var box = new THREE.Box3().setFromObject(targetMesh);
        if (!box.isEmpty()) {
          var center = box.getCenter(new THREE.Vector3());
          var size = box.getSize(new THREE.Vector3());
          var tgt = gl.getTarget ? gl.getTarget() : null;
          if (tgt) {
            tgt.copy(center);
          }
          var plan = this.getPlan();
          var f = plan && plan.furniture ? plan.furniture.find(function (it) { return it.id === furnId; }) : null;
          if (window.cam) {
            var rot = f ? (f.rotY || 0) : 0;
            window.cam.yaw = -(rot * 180 / Math.PI) - 20;
            window.cam.pitch = -10;
            window.cam.zoom = 1.2;
          }
          if (typeof window.camApply === 'function') window.camApply();
          if (gl.settle) gl.settle();
          if (typeof toast === 'function') toast("🎯 Focused on " + ((f && f.name) || 'Unit'));
        }
      }
    },

    highlight3DFurniture: function (furnId) {
      if (!window.__cc || !window.__cc.gl) return;
      var gl = window.__cc.gl;
      var scene = gl.getScene ? gl.getScene() : null;
      var homeObj = scene ? scene.getObjectByName('OrbixHome3D') : null;
      if (homeObj) {
        var selGroup = null;
        homeObj.traverse(function (obj) {
          if (obj.userData && obj.userData.isFurnitureGroup) {
            obj.visible = true;
            if (furnId && obj.userData.furnitureId === furnId) {
              selGroup = obj;
            }
          }
        });
        if (gl.gizmoSet) {
          if (furnId && selGroup) {
            gl.gizmoSet(selGroup, furnId);
          } else {
            gl.gizmoSet(null, null);
          }
        }
      }
      var isLightSel = !!(selGroup && selGroup.userData && selGroup.userData.isPlacedLight);
      if (!isLightSel && furnId) {
        var curP = this.getPlan ? this.getPlan() : (this.project && this.project.plan);
        if (curP && Array.isArray(curP.lights) && curP.lights.some(function (lt) { return lt && lt.id === furnId; })) {
          isLightSel = true;
        }
      }
      var is3DOn = isAny3DViewOn();
      if (is3DOn && this.editor && furnId) {
        this.editor.selected = [{ type: isLightSel ? 'light' : 'furniture', id: furnId }];
        if (typeof this.renderInspector === 'function') {
          this.renderInspector(this.editor.selected);
        }
      }
      if (gl.settle) gl.settle();
    },

    sync3DStudioUnits: function (changedFurnId) {
      if (!window.S || !window.S.units) return;
      var plan = this.getPlan();
      if (!plan) return;
      var furnList = plan.furniture = plan.furniture || [];
      var changedFurnIds = [];

      for (var uIdx = 0; uIdx < window.S.units.length; uIdx++) {
        var u = window.S.units[uIdx];
        if (!u || !u._furnId) continue;
        var match = null;

        for (var f = 0; f < furnList.length; f++) {
          if (furnList[f].id === u._furnId) {
            match = furnList[f];
            break;
          }
        }

        if (match) {
          var prevSig = JSON.stringify([
            match.dimensions,
            match.elevation,
            match.unitConfig,
            match.materials,
            match.shutterColors,
            match.shutterMaterials,
            match.shutterStates,
            match.drawerStates
          ]);

          if (u.label) match.name = u.label;
          match.dimensions = { W: u.W || match.dimensions.W, H: u.H || match.dimensions.H, D: u.D || match.dimensions.D };
          match.unitConfig = match.unitConfig || {};
          if (u.shutters !== undefined) match.unitConfig.shutters = u.shutters;
          if (u.handle) {
            match.unitConfig.handle = u.handle;
            match.handleType = u.handle;
          }
          if (u.dstyle) match.unitConfig.dstyle = u.dstyle;
          if (u.drawers !== undefined) match.unitConfig.drawers = u.drawers;
          if (u.shelves !== undefined) match.unitConfig.shelves = u.shelves;
          if (u.ctype) match.unitConfig.ctype = u.ctype;
          if (u.type) match.unitConfig.type = u.type;
          if (u.counter) match.unitConfig.counter = u.counter;
          if (u.loft !== undefined) match.unitConfig.loft = u.loft;
          if (u.loftH !== undefined) match.unitConfig.loftH = u.loftH;
          if (u.back !== undefined) match.unitConfig.back = u.back;
          if (u.hfinish) match.unitConfig.hfinish = u.hfinish;
          if (match.elevation !== undefined && match.elevation !== null && match.elevation !== '') {
            u.elev = parseFloat(match.elevation);
            if (match.pos) match.pos.z = parseFloat(match.elevation);
          } else if (u.elev !== undefined) {
            match.elevation = u.elev;
            if (match.pos) match.pos.z = u.elev;
          }
          if (u.drawers !== undefined) {
            match.unitConfig.drawers = u.drawers;
            match.drawerStates = match.drawerStates || [];
            while (match.drawerStates.length < u.drawers) match.drawerStates.push(false);
          }
          if (u.shutters !== undefined) {
            match.unitConfig.shutters = u.shutters;
            match.shutterStates = match.shutterStates || [];
            while (match.shutterStates.length < u.shutters) match.shutterStates.push(false);
          }
          if (u.shutterCol) {
            match.unitConfig.shutterCol = u.shutterCol;
            match.materials = match.materials || {};
            match.materials.shutter = match.materials.shutter || {};
            match.materials.shutter.finish = u.shutterCol;
            match.shutterColors = [];
            match.shutterMaterials = [];
            var scCount = match.unitConfig.shutters || 2;
            for (var sc = 0; sc < scCount; sc++) {
              match.shutterMaterials[sc] = u.shutterCol;
              match.shutterColors[sc] = toValidHexColor(u.shutterCol, '#6e4e35');
            }
          }
          if (u.carcass) {
            match.unitConfig.carcass = u.carcass;
            match.materials = match.materials || {};
            match.materials.carcass = match.materials.carcass || {};
            match.materials.carcass.finish = u.carcass;
          }

          var nextSig = JSON.stringify([
            match.dimensions,
            match.elevation,
            match.unitConfig,
            match.materials,
            match.shutterColors,
            match.shutterMaterials,
            match.shutterStates,
            match.drawerStates
          ]);
          if (nextSig !== prevSig || (changedFurnId && match.id === changedFurnId)) {
            changedFurnIds.push(match.id);
          }
        }
      }
      if (this.project) this.project.units_count = furnList.length;
      if (changedFurnIds.length > 0) {
        this.queueAutoSave(400, 'sync_units');
        if (this.editor) this.editor.render();
      }
      var is3DOn = (typeof document !== 'undefined') && document.getElementById('view-design') && document.getElementById('view-design').classList.contains('is-on');
      if (is3DOn) {
        if (changedFurnIds.length === 1 && this.render3DHome) {
          this.render3DHome(true, undefined, changedFurnIds[0]);
        } else if (changedFurnIds.length > 1) {
          if (!this._dirtyFurnIds) this._dirtyFurnIds = new Set();
          for (var ci = 0; ci < changedFurnIds.length; ci++) {
            this._dirtyFurnIds.add(changedFurnIds[ci]);
          }
          if (this.render3DHome) this.render3DHome(true);
        }
        if (window.S && window.S.active >= 0 && window.S.units && window.S.units[window.S.active]) {
          var curU = window.S.units[window.S.active];
          if (curU && curU._furnId && this.highlight3DFurniture) this.highlight3DFurniture(curU._furnId);
        } else if (this.highlight3DFurniture) {
          this.highlight3DFurniture(null);
        }
      } else if (changedFurnIds.length > 0) {
        if (!this._dirtyFurnIds) this._dirtyFurnIds = new Set();
        for (var ci2 = 0; ci2 < changedFurnIds.length; ci2++) {
          this._dirtyFurnIds.add(changedFurnIds[ci2]);
        }
      }
    },

    placeModularUnitIn3D: function (preset) {
      var plan = this.getPlan();
      if (!plan) return;
      plan.furniture = plan.furniture || [];

      preset = preset || {
        name: 'Master Bed Wardrobe',
        category: 'wardrobe',
        dimensions: { W: 1200, H: 2100, D: 600 },
        unitConfig: { shutters: 2, handle: 'bar', shelves: 3, drawers: 0, dstyle: 'slab' },
        materials: { shutter: { finish: 'Brazilian Horizontal Walnut' }, carcass: { finish: 'Absolute White' } }
      };

      var fId = 'f_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 4);
      var cX = (preset.pos && isFinite(preset.pos.x)) ? Math.round(preset.pos.x) : 2000;
      var cY = (preset.pos && isFinite(preset.pos.y)) ? Math.round(preset.pos.y) : 2000;
      var matchedRoomId = null;
      var hasExplicitPos = !!(preset.pos && isFinite(preset.pos.x) && isFinite(preset.pos.y));

      var pCat = (preset.category || '').toLowerCase();
      var pNm = (preset.name || '').toLowerCase();
      var pId = String(preset.id || '').toLowerCase();
      var isLoft = (pCat.indexOf('loft') !== -1 || pNm.indexOf('loft') !== -1 || pId.indexOf('loft') !== -1);
      var isOpenBox = (pNm.indexOf('open box') !== -1 || pNm.indexOf('open_box') !== -1 || pId.indexOf('ob-') === 0 || pId.indexOf('open-box') !== -1);
      var isSpice = !isOpenBox && (pCat.indexOf('spice') !== -1 || pNm.indexOf('spice') !== -1 || pId.indexOf('spice') !== -1 || pId.indexOf('sr-') === 0);
      var isWall = !isLoft && ((window.OrbixCore && window.OrbixCore.isWallUnit) ?
        window.OrbixCore.isWallUnit(preset.category, preset.name, preset.code || preset.catalogItemId, preset.costCategory) :
        (pCat.indexOf('wall') !== -1 || pNm.indexOf('wall') !== -1 || /(^|\b|_|-)(wm|wcm)($|\b|_|-|\d+)/i.test(pNm)));
      var defElev = isLoft ? 2100 : (isOpenBox ? 1500 : (isSpice ? 1350 : (isWall ? 1500 : 0)));
      var initElev = (preset.elevation !== undefined && preset.elevation !== null && parseFloat(preset.elevation) > 0) ?
        parseFloat(preset.elevation) : defElev;
      var initDims = Object.assign({ W: 1200, H: isLoft ? 400 : (isWall ? 600 : 2100), D: isWall ? 350 : 600 }, preset.dimensions || {});
      var initRotY = (preset.rotY !== undefined && isFinite(preset.rotY)) ? parseFloat(preset.rotY) : 0;

      if (!hasExplicitPos) {
        if (plan.rooms && plan.rooms.length > 0) {
          var rm = plan.rooms[0];
          if (root.OrbixCore && root.OrbixCore.Vec2 && rm.polygon && rm.polygon.length >= 3) {
            var cent = root.OrbixCore.Vec2.polygonCentroid(rm.polygon);
            cX = cent.x;
            cY = cent.y;
            matchedRoomId = rm.id;
          }
        } else if (plan.walls && plan.walls.length > 0) {
          var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          plan.walls.forEach(function (w) {
            minX = Math.min(minX, w.start.x, w.end.x);
            maxX = Math.max(maxX, w.start.x, w.end.x);
            minY = Math.min(minY, w.start.y, w.end.y);
            maxY = Math.max(maxY, w.start.y, w.end.y);
          });
          cX = (minX + maxX) / 2;
          cY = (minY + maxY) / 2;
        }
      }

      var tempFurn = {
        id: fId,
        name: preset.name || 'Modular Unit',
        category: preset.category || (isLoft ? 'loft' : (isWall ? 'kitchen_wall' : 'wardrobe')),
        catalogItemId: preset.id || preset.code || null,
        costCategory: preset.costCategory || null,
        elevation: initElev,
        pos: { x: cX, y: cY, z: initElev },
        rotY: initRotY,
        dimensions: initDims
      };

      var selfRef = this;
      var runSnapForPlacement = function (candPt, candRot) {
        if (!selfRef.editor || typeof selfRef.editor.snapFurniture !== 'function') {
          return { pos: candPt, rotY: candRot, wallId: null };
        }
        var ed = selfRef.editor;
        var prevFree = ed.forceFreePlacement;
        var prevMode = ed.furnitureSnapMode;
        var prevShift = ed.isShiftDown;
        var finalPt = { x: candPt.x, y: candPt.y };
        var finalRot = candRot;
        var snapWallId = null;
        if (!prevFree && prevMode !== 'free') {
          ed.forceFreePlacement = false;
          ed.isShiftDown = false;
          if (prevMode === 'wall') ed.furnitureSnapMode = 'auto';
          try {
            var sr = ed.snapFurniture(tempFurn, finalPt, finalRot);
            if (sr && sr.pos && isFinite(sr.pos.x) && isFinite(sr.pos.y)) {
              finalPt = { x: Math.round(sr.pos.x), y: Math.round(sr.pos.y) };
              if (sr.rotY !== undefined && isFinite(sr.rotY)) finalRot = sr.rotY;
              if (sr.wall && sr.wall.id) snapWallId = sr.wall.id;
            }
          } finally {
            ed.forceFreePlacement = prevFree;
            ed.furnitureSnapMode = prevMode;
            ed.isShiftDown = prevShift;
          }
        }
        return { pos: finalPt, rotY: finalRot, wallId: snapWallId };
      };

      var fitsCleanly = function (candPt, candRot) {
        var checkFn = Object.assign({}, tempFurn, {
          pos: { x: candPt.x, y: candPt.y, z: initElev },
          rotY: candRot
        });
        if (plan.rooms && plan.rooms.length > 0 && Core && Core.Vec2 && typeof Core.Vec2.pointInPolygon === 'function') {
          var inAnyRoom = plan.rooms.some(function (r) { return r && r.polygon && r.polygon.length >= 3 && Core.Vec2.pointInPolygon(candPt, r.polygon); });
          if (!inAnyRoom) return false;
        }
        if (Core && typeof Core.checkPlacementOverlap === 'function') {
          return !Core.checkPlacementOverlap(checkFn, plan, fId).hasOverlap;
        }
        return true;
      };

      var trySideBySideFromAnchor = function (anchor) {
        if (!anchor || !anchor.pos) return null;
        var aRot = anchor.rotY || 0;
        var aDims = anchor.dimensions || { W: 600, H: 850, D: 600 };
        var ux = Math.cos(aRot), uy = Math.sin(aRot);
        var vx = -Math.sin(aRot), vy = Math.cos(aRot);
        var aW = aDims.W || 600;
        var aD = aDims.D || 600;
        var nW = initDims.W || 600;
        var nD = initDims.D || 600;
        // Align back edges flush along anchor's local wall-normal axis
        var backOffset = (nD - aD) * 0.5;
        var baseBx = anchor.pos.x + vx * backOffset;
        var baseBy = anchor.pos.y + vy * backOffset;
        var dirs = [1, -1];
        for (var di = 0; di < dirs.length; di++) {
          var dir = dirs[di];
          var stepDist = (aW + nW) * 0.5;
          for (var hop = 0; hop < 8; hop++) {
            var rawCand = { x: Math.round(baseBx + ux * dir * stepDist), y: Math.round(baseBy + uy * dir * stepDist) };
            var snapped = runSnapForPlacement(rawCand, aRot);
            if (fitsCleanly(snapped.pos, snapped.rotY)) {
              return snapped;
            }
            // Jump past blocking neighboring unit along the same row/wall
            var probeObj = Object.assign({}, tempFurn, { pos: { x: rawCand.x, y: rawCand.y, z: initElev }, rotY: aRot });
            var ov = (Core && typeof Core.checkPlacementOverlap === 'function') ? Core.checkPlacementOverlap(probeObj, plan, fId) : { hasOverlap: false };
            if (ov && ov.hasOverlap && ov.type === 'furniture' && ov.target && ov.target.pos && ov.target.dimensions) {
              var otherU = ov.target;
              var relAlong = (otherU.pos.x - baseBx) * ux + (otherU.pos.y - baseBy) * uy;
              stepDist = (relAlong * dir) + ((otherU.dimensions.W || 600) + nW) * 0.5;
            } else {
              break;
            }
          }
        }
        return null;
      };

      var resolvedWallId = null;
      var regularUnits = (plan.furniture || []).filter(function (fu) {
        return fu && !fu.isDecor && fu.category !== 'decor' && fu.category !== 'appliance_decor' && !fu.excludeFromPricing;
      });

      if (hasExplicitPos) {
        // Explicit click in 3D: if user clicked directly onto an existing cabinet, place flush beside it!
        var clickedAnchor = null;
        if (preset.targetFurnId) {
          clickedAnchor = regularUnits.find(function (fu) { return fu.id === preset.targetFurnId; }) || null;
        }
        var sidePlacedOk = false;
        if (clickedAnchor) {
          var sideSnap = trySideBySideFromAnchor(clickedAnchor);
          if (sideSnap) {
            cX = sideSnap.pos.x;
            cY = sideSnap.pos.y;
            initRotY = sideSnap.rotY;
            resolvedWallId = sideSnap.wallId;
            sidePlacedOk = true;
          }
        }
        if (!sidePlacedOk) {
          var expSnap = runSnapForPlacement({ x: cX, y: cY }, initRotY);
          cX = expSnap.pos.x;
          cY = expSnap.pos.y;
          initRotY = expSnap.rotY;
          resolvedWallId = expSnap.wallId;
        }
      } else {
        // Auto-spawn next unit in 3D: chain cleanly side-by-side next to selected or latest unit, or first free wall
        var selectedId = (this.editor && Array.isArray(this.editor.selected) && this.editor.selected[0] && this.editor.selected[0].type === 'furniture')
          ? this.editor.selected[0].id
          : null;
        var selectedUnit = selectedId ? regularUnits.find(function (fu) { return fu.id === selectedId; }) : null;
        var bandMatches = regularUnits.filter(function (fu) {
          var fE = parseFloat(fu.elevation || 0);
          return Math.abs(fE - initElev) < 450;
        });
        var anchorCand = selectedUnit || (bandMatches.length ? bandMatches[bandMatches.length - 1] : (regularUnits.length ? regularUnits[regularUnits.length - 1] : null));
        var placedAdj = anchorCand ? trySideBySideFromAnchor(anchorCand) : null;
        if (placedAdj) {
          cX = placedAdj.pos.x;
          cY = placedAdj.pos.y;
          initRotY = placedAdj.rotY;
          resolvedWallId = placedAdj.wallId;
        } else if (Array.isArray(plan.walls) && plan.walls.length > 0) {
          // Place cleanly against the first available room wall segment if no side-by-side anchor fits
          var placedOnWall = false;
          for (var wi = 0; wi < plan.walls.length && !placedOnWall; wi++) {
            var w = plan.walls[wi];
            if (!w || !w.start || !w.end || w.isDivider) continue;
            var wdx = w.end.x - w.start.x, wdy = w.end.y - w.start.y;
            var wlen = Math.hypot(wdx, wdy);
            if (wlen < (initDims.W || 600)) continue;
            var wux = wdx / wlen, wuy = wdy / wlen;
            var wnx = -wuy, wny = wux;
            var wHalfT = (w.thickness || 150) * 0.5;
            var sideOrder = [1, -1];
            for (var si = 0; si < sideOrder.length && !placedOnWall; si++) {
              var sSign = sideOrder[si];
              var offDist = wHalfT + (initDims.D || 600) * 0.5;
              var probePt = {
                x: Math.round((w.start.x + w.end.x) * 0.5 + wnx * sSign * offDist),
                y: Math.round((w.start.y + w.end.y) * 0.5 + wny * sSign * offDist)
              };
              var wSnap = runSnapForPlacement(probePt, Math.atan2(wuy, wux));
              if (fitsCleanly(wSnap.pos, wSnap.rotY)) {
                cX = wSnap.pos.x;
                cY = wSnap.pos.y;
                initRotY = wSnap.rotY;
                resolvedWallId = wSnap.wallId || w.id;
                placedOnWall = true;
              }
            }
          }
          if (!placedOnWall && regularUnits.length > 0) {
            cX = Math.round(cX + ((regularUnits.length % 5) * 300));
          }
        } else if (regularUnits.length > 0) {
          cX = Math.round(cX + ((regularUnits.length % 5) * (initDims.W || 600)));
        }
      }

      if (Array.isArray(plan.rooms) && root.OrbixCore && root.OrbixCore.Vec2) {
        matchedRoomId = null;
        for (var rmi = 0; rmi < plan.rooms.length; rmi++) {
          var rCand = plan.rooms[rmi];
          if (rCand && rCand.polygon && root.OrbixCore.Vec2.pointInPolygon({ x: cX, y: cY }, rCand.polygon)) {
            matchedRoomId = rCand.id;
            break;
          }
        }
      }

      var newFurn = Core.createFurniturePlacement({
        id: fId,
        name: preset.name || 'Modular Unit',
        category: preset.category || (isLoft ? 'loft' : (isWall ? 'kitchen_wall' : 'wardrobe')),
        catalogItemId: preset.id || preset.code || null,
        modelType: preset.modelType || null,
        costCategory: preset.costCategory || null,
        roomId: matchedRoomId,
        wallId: resolvedWallId,
        elevation: initElev,
        pos: { x: cX, y: cY, z: initElev },
        rotY: initRotY,
        dimensions: initDims,
        unitConfig: Object.assign({
          shutters: isWall ? 2 : 2,
          handle: 'bar',
          dstyle: 'slab',
          shelves: isWall ? 1 : 3,
          drawers: 0,
          hasLegs: (isLoft || isWall) ? false : undefined,
          legs: (isLoft || isWall) ? 0 : undefined,
          plinthH: (isLoft || isWall) ? 0 : undefined,
          mountType: (isLoft || isWall) ? 'wall' : undefined,
          carcass: 'Absolute White',
          shutterCol: 'Brazilian Horizontal Walnut'
        }, preset.unitConfig || {}),
        materials: Object.assign({
          shutter: { material: 'HDHMR_18mm', finish: 'Brazilian Horizontal Walnut' },
          carcass: { material: 'BWP_18mm', finish: 'Absolute White' }
        }, preset.materials || {})
      });

      plan.furniture.push(newFurn);
      this.project.units_count = plan.furniture.length;
      this.queueAutoSave();

      if (this.editor) {
        this.editor.selected = [{ type: 'furniture', id: fId }];
        this.editor.render();
      }
      this.selectFurnitureIn3DStudio(fId);

      // Fast incremental 3D addition (< 1ms instant responsiveness)
      if (this.archRenderer && this.archRenderer.group && typeof this.archRenderer.addOrUpdateFurnitureMesh === 'function') {
        this.archRenderer.addOrUpdateFurnitureMesh(newFurn);
      } else if (this.render3DHome) {
        this.render3DHome(true, undefined, fId);
      }
      this.highlight3DFurniture(fId);

      if (typeof window.showToast === 'function') {
        window.showToast('Placed ' + newFurn.name + ' in 3D room');
      }
      return newFurn;
    },

    openPlaceUnitModal3D: function () {
      this.openFurnitureCatalogModal();
    },

    openFurnitureCatalogModal: function () {
      var modal = document.getElementById('modalFurnitureCatalog');
      if (modal) {
        modal.classList.add('is-open');
        if (typeof this._renderFurnCatalog === 'function') {
          this._renderFurnCatalog();
        }
        var searchInput = document.getElementById('furnCatalogSearch');
        if (searchInput) {
          setTimeout(function () { searchInput.focus(); }, 120);
        }
      }
    },

    openAIDecorModal: function () {
      var modal = document.getElementById('modalAIDecor');
      if (modal) {
        modal.classList.add('is-open');
        modal.style.display = 'flex';
      }
    },

    closeAIDecorModal: function () {
      var modal = document.getElementById('modalAIDecor');
      if (modal) {
        modal.classList.remove('is-open');
        modal.style.display = 'none';
      }
      if (this.editor) {
        this.editor.resize();
        this.editor.render();
      }
    },

    initAIDecorModal: function () {
      var self = this;
      var modal = document.getElementById('modalAIDecor');
      var openBtn = document.getElementById('openAIDecorBtn');
      var open3DBtn = document.getElementById('openAIDecor3DBtn');
      if (!modal) return;

      if (openBtn) {
        openBtn.addEventListener('click', function () {
          self.openAIDecorModal();
        });
      }
      if (open3DBtn) {
        open3DBtn.addEventListener('click', function () {
          self.openAIDecorModal();
        });
      }

      modal.querySelectorAll('.modal-close-btn, .modal-backdrop, #closeAIDecorModalBtn').forEach(function (b) {
        b.addEventListener('click', function () {
          self.closeAIDecorModal();
        });
      });

      var btnLiving = document.getElementById('btnAIDecorLiving');
      if (btnLiving) {
        btnLiving.addEventListener('click', function () {
          self.applyAIDecor(null, 'living');
          self.closeAIDecorModal();
        });
      }

      var btnKitchen = document.getElementById('btnAIDecorKitchen');
      if (btnKitchen) {
        btnKitchen.addEventListener('click', function () {
          self.applyAIDecor(null, 'kitchen');
          self.closeAIDecorModal();
        });
      }

      var btnBed = document.getElementById('btnAIDecorBedroom');
      if (btnBed) {
        btnBed.addEventListener('click', function () {
          self.applyAIDecor(null, 'bedroom');
          self.closeAIDecorModal();
        });
      }

      var btnAll = document.getElementById('btnAIDecorAllRooms');
      if (btnAll) {
        btnAll.addEventListener('click', function () {
          self.applyAIDecor(null, null);
          self.closeAIDecorModal();
        });
      }

      var btnClear = document.getElementById('btnAIClearAllDecors');
      if (btnClear) {
        btnClear.addEventListener('click', function () {
          self.clearAIDecors(null);
          self.closeAIDecorModal();
        });
      }
    },

    applyAIDecor: function (targetRoomId, explicitCategory) {
      var self = this;
      var plan = (this.project && this.project.plan) || {};
      var rooms = plan.rooms || [];
      if (!rooms.length && typeof Core !== 'undefined' && typeof Core.detectRooms === 'function') {
        try { Core.detectRooms(this.project); } catch (_) { }
        rooms = plan.rooms || [];
      }

      var targetRoom = null;
      if (targetRoomId) {
        targetRoom = rooms.find(function (r) { return r.id === targetRoomId; });
      } else if (this.editor && this.editor.selected && this.editor.selected.length === 1 && this.editor.selected[0].type === 'room') {
        targetRoom = rooms.find(function (r) { return r.id === self.editor.selected[0].id; });
      }

      if (!targetRoom && explicitCategory && rooms.length > 0) {
        targetRoom = rooms.find(function (r) {
          var n = (r.name || '').toLowerCase();
          if (explicitCategory === 'kitchen') return n.indexOf('kitchen') !== -1 || n.indexOf('cook') !== -1 || n.indexOf('pantry') !== -1;
          if (explicitCategory === 'bedroom') return n.indexOf('bed') !== -1 || n.indexOf('master') !== -1 || n.indexOf('guest') !== -1 || n.indexOf('kids') !== -1;
          if (explicitCategory === 'living') return n.indexOf('living') !== -1 || n.indexOf('hall') !== -1 || n.indexOf('drawing') !== -1 || n.indexOf('lounge') !== -1;
          return false;
        });
      }

      if (!targetRoom && rooms.length > 0) {
        targetRoom = rooms[0];
      }

      // Fallback if no rooms detected yet but walls exist
      if (!targetRoom && (!rooms || !rooms.length) && plan.walls && plan.walls.length >= 3) {
        var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        plan.walls.forEach(function (w) {
          if (w.start && w.end) {
            minX = Math.min(minX, w.start.x, w.end.x);
            maxX = Math.max(maxX, w.start.x, w.end.x);
            minY = Math.min(minY, w.start.y, w.end.y);
            maxY = Math.max(maxY, w.start.y, w.end.y);
          }
        });
        if (isFinite(minX) && isFinite(maxX) && maxX > minX + 500) {
          targetRoom = {
            id: 'room_auto_decor_' + Date.now(),
            name: explicitCategory ? (explicitCategory.toUpperCase() + ' ROOM') : 'LIVING ROOM',
            polygon: [
              { x: minX + 200, y: minY + 200 },
              { x: maxX - 200, y: minY + 200 },
              { x: maxX - 200, y: maxY - 200 },
              { x: minX + 200, y: maxY - 200 }
            ]
          };
          rooms = [targetRoom];
        }
      }

      // If still no room or walls, open AI Decor modal so user can pick when ready
      if (!targetRoom && !explicitCategory) {
        this.openAIDecorModal();
        return;
      }

      var decorsCatalog = (typeof window !== 'undefined' && window.ORBIX_DECORS_CATALOG) || [];
      function findCatalogItem(id) {
        return decorsCatalog.find(function (it) { return it.id === id || it.slug === id; });
      }

      var roomsToDecorate = targetRoom ? [targetRoom] : rooms;
      var totalAdded = 0;

      roomsToDecorate.forEach(function (rm) {
        var rName = (rm.name || '').toLowerCase();
        var category = explicitCategory || (
          (rName.indexOf('kitchen') !== -1 || rName.indexOf('cook') !== -1 || rName.indexOf('pantry') !== -1) ? 'kitchen' :
            (rName.indexOf('bed') !== -1 || rName.indexOf('master') !== -1 || rName.indexOf('guest') !== -1 || rName.indexOf('kids') !== -1) ? 'bedroom' :
              'living'
        );

        var poly = rm.polygon || [];
        if (!poly.length || poly.length < 3) return;

        var centroid = (typeof Vec2 !== 'undefined' && Vec2.polygonCentroid) ? Vec2.polygonCentroid(poly) : { x: 0, y: 0 };
        var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        poly.forEach(function (pt) {
          minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x);
          minY = Math.min(minY, pt.y); maxY = Math.max(maxY, pt.y);
        });
        var rWidth = maxX - minX;
        var rDepth = maxY - minY;

        // Find longest wall in this room
        var walls = plan.walls || [];
        var roomWalls = walls.filter(function (w) {
          return rm.wallIds && rm.wallIds.indexOf(w.id) !== -1 && !w.isDivider;
        });
        if (!roomWalls.length) roomWalls = walls;
        roomWalls.sort(function (a, b) {
          var lenA = Math.hypot(a.end.x - a.start.x, a.end.y - a.start.y);
          var lenB = Math.hypot(b.end.x - b.start.x, b.end.y - b.start.y);
          return lenB - lenA;
        });
        var primaryWall = roomWalls[0] || { start: { x: minX, y: minY }, end: { x: maxX, y: minY } };

        // Wall vector, tangent & inward normal towards centroid
        var dx = primaryWall.end.x - primaryWall.start.x;
        var dy = primaryWall.end.y - primaryWall.start.y;
        var wLen = Math.hypot(dx, dy) || 1;
        var tx = dx / wLen, ty = dy / wLen;
        var nx = -ty, ny = tx;
        var wallMid = { x: (primaryWall.start.x + primaryWall.end.x) / 2, y: (primaryWall.start.y + primaryWall.end.y) / 2 };
        var toCenter = { x: centroid.x - wallMid.x, y: centroid.y - wallMid.y };
        if (nx * toCenter.x + ny * toCenter.y < 0) { nx = -nx; ny = -ny; }
        var wallAngle = Math.atan2(ty, tx);

        // Remove previous AI-generated decors from this room
        plan.furniture = (plan.furniture || []).filter(function (f) {
          return !(f.aiGenerated && (f.roomId === rm.id || Vec2.pointInPolygon(f.pos || { x: 0, y: 0 }, poly)));
        });

        if (category === 'living') {
          // 1. TV (Xiaomi 65" 4K Smart TV mounted at 950mm AFFL against wall)
          var tvItem = findCatalogItem('decor_7_mi_tv') || {
            id: 'decor_7_mi_tv', name: 'Xiaomi Mi 65" Smart 4K TV',
            dimensions: { W: 1450, H: 860, D: 65 }, modelUrl: 'assets/decors/7_mi_tv.glb'
          };
          var tvPos = { x: wallMid.x + nx * 80, y: wallMid.y + ny * 80, z: 950 };
          plan.furniture.push(Core.createFurniturePlacement({
            id: 'ai_tv_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
            name: tvItem.name,
            category: 'decor',
            decorType: 'tv',
            isDecor: true,
            excludeFromPricing: true,
            aiGenerated: true,
            roomId: rm.id,
            modelUrl: tvItem.modelUrl,
            dimensions: tvItem.dimensions,
            pos: tvPos,
            elevation: 950,
            rotY: wallAngle
          }));

          // 2. 3-Seater Sofa (Ashley Padova facing the TV)
          var sofaItem = findCatalogItem('decor_ashley_padova_3_seater_sofa') || {
            id: 'decor_ashley_padova_3_seater_sofa', name: 'Ashley Padova 3-Seater Sofa',
            dimensions: { W: 2400, H: 980, D: 1020 }, modelUrl: 'assets/decors/ashley_padova_3_seater_sofa.glb'
          };
          var sofaDist = Math.min(Math.max(1800, rDepth * 0.45), 2600);
          var sofaPos = { x: wallMid.x + nx * sofaDist, y: wallMid.y + ny * sofaDist, z: 0 };
          plan.furniture.push(Core.createFurniturePlacement({
            id: 'ai_sofa_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
            name: sofaItem.name,
            category: 'decor',
            decorType: 'sofa',
            isDecor: true,
            excludeFromPricing: true,
            aiGenerated: true,
            roomId: rm.id,
            modelUrl: sofaItem.modelUrl,
            dimensions: sofaItem.dimensions,
            pos: sofaPos,
            elevation: 0,
            rotY: wallAngle + Math.PI // Faces toward the TV
          }));

          // 3. Tall Fiddle Fig Tree Planter
          var plantItem = findCatalogItem('decor_flower_pot_12') || findCatalogItem('decor_conc_flower_pot') || {
            id: 'decor_flower_pot_12', name: 'Tall Indoor Fiddle Fig Tree',
            dimensions: { W: 680, H: 1750, D: 680 }, modelUrl: 'assets/decors/flower_pot_12.glb'
          };
          var plantPos = { x: wallMid.x - tx * Math.min(wLen * 0.38, 1400) + nx * 500, y: wallMid.y - ty * Math.min(wLen * 0.38, 1400) + ny * 500, z: 0 };
          plan.furniture.push(Core.createFurniturePlacement({
            id: 'ai_plant_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
            name: plantItem.name,
            category: 'decor',
            decorType: 'plant',
            isDecor: true,
            excludeFromPricing: true,
            aiGenerated: true,
            roomId: rm.id,
            modelUrl: plantItem.modelUrl,
            dimensions: plantItem.dimensions,
            pos: plantPos,
            elevation: 0,
            rotY: 0
          }));

          // 4. Contemporary Accent Armchair
          var chairItem = findCatalogItem('decor_ai_2049_100r1');
          if (chairItem) {
            var chairPos = { x: sofaPos.x + tx * 1500 - nx * 200, y: sofaPos.y + ty * 1500 - ny * 200, z: 0 };
            plan.furniture.push(Core.createFurniturePlacement({
              id: 'ai_chair_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
              name: chairItem.name,
              category: 'decor',
              decorType: 'chair',
              isDecor: true,
              excludeFromPricing: true,
              aiGenerated: true,
              roomId: rm.id,
              modelUrl: chairItem.modelUrl,
              dimensions: chairItem.dimensions,
              pos: chairPos,
              elevation: 0,
              rotY: wallAngle + Math.PI * 0.75
            }));
          }
          totalAdded += 4;

        } else if (category === 'kitchen') {
          var kitchenBaseUnits = (plan.furniture || []).filter(function (f) {
            if (f.isDecor || f.excludeFromPricing) return false;
            var fRoomId = f.roomId;
            var isInRoom = (fRoomId === rm.id) || (f.pos && Vec2.pointInPolygon(f.pos, poly));
            var isBase = /(^|\b|_|-)(fm|fcm|fbcm)($|\b|_|-|\d+)/i.test(f.name || f.id || f.catalogItemId || '') ||
              (f.category === 'kitchen_base' || f.category === 'kitchen_fm' || f.costCategory === 'Base');
            return isInRoom && isBase;
          });

          var cutleryItem = findCatalogItem('decor_cutlery') || {
            id: 'decor_cutlery', name: 'Countertop Cutlery Organizer',
            dimensions: { W: 170, H: 290, D: 160 }, modelUrl: 'assets/decors/cutlery.glb'
          };
          var vegItem = findCatalogItem('decor_vegetables') || {
            id: 'decor_vegetables', name: 'Fresh Harvest Kitchen Vegetable Bowl',
            dimensions: { W: 320, H: 180, D: 320 }, modelUrl: 'assets/decors/vegetables.glb'
          };
          var spiceItem = findCatalogItem('decor_glass_apothecary_jar') || {
            id: 'decor_glass_apothecary_jar', name: 'Glass Apothecary Canisters (Spice Jars)',
            dimensions: { W: 280, H: 240, D: 140 }, modelUrl: 'assets/decors/glass_apothecary_jar.glb'
          };
          var dishrackItem = findCatalogItem('decor_cuttlery_dishrack') || {
            id: 'decor_cuttlery_dishrack', name: 'Cutlery & Dish Drying Rack',
            dimensions: { W: 420, H: 300, D: 320 }, modelUrl: 'assets/decors/cuttlery_dishrack.glb'
          };

          if (kitchenBaseUnits.length > 0) {
            var u0 = kitchenBaseUnits[0];
            var u1 = kitchenBaseUnits[1] || kitchenBaseUnits[0];
            var u2 = kitchenBaseUnits[2] || kitchenBaseUnits[kitchenBaseUnits.length - 1];

            plan.furniture.push(Core.createFurniturePlacement({
              id: 'ai_cutlery_' + Date.now(),
              name: cutleryItem.name,
              category: 'decor', decorType: 'kitchen_decor',
              isDecor: true, excludeFromPricing: true, aiGenerated: true,
              roomId: rm.id, modelUrl: cutleryItem.modelUrl, dimensions: cutleryItem.dimensions,
              pos: { x: u0.pos.x - 120, y: u0.pos.y, z: 850 }, elevation: 850, rotY: u0.rotY || 0
            }));

            plan.furniture.push(Core.createFurniturePlacement({
              id: 'ai_veg_' + Date.now(),
              name: vegItem.name,
              category: 'decor', decorType: 'kitchen_decor',
              isDecor: true, excludeFromPricing: true, aiGenerated: true,
              roomId: rm.id, modelUrl: vegItem.modelUrl, dimensions: vegItem.dimensions,
              pos: { x: u1.pos.x + 80, y: u1.pos.y, z: 850 }, elevation: 850, rotY: u1.rotY || 0
            }));

            plan.furniture.push(Core.createFurniturePlacement({
              id: 'ai_spice_' + Date.now(),
              name: spiceItem.name,
              category: 'decor', decorType: 'kitchen_decor',
              isDecor: true, excludeFromPricing: true, aiGenerated: true,
              roomId: rm.id, modelUrl: spiceItem.modelUrl, dimensions: spiceItem.dimensions,
              pos: { x: u2.pos.x - 60, y: u2.pos.y, z: 850 }, elevation: 850, rotY: u2.rotY || 0
            }));

            plan.furniture.push(Core.createFurniturePlacement({
              id: 'ai_dishrack_' + Date.now(),
              name: dishrackItem.name,
              category: 'decor', decorType: 'kitchen_decor',
              isDecor: true, excludeFromPricing: true, aiGenerated: true,
              roomId: rm.id, modelUrl: dishrackItem.modelUrl, dimensions: dishrackItem.dimensions,
              pos: { x: u0.pos.x + 140, y: u0.pos.y, z: 850 }, elevation: 850, rotY: u0.rotY || 0
            }));
            totalAdded += 4;
          } else {
            var cPos = { x: wallMid.x + nx * 400, y: wallMid.y + ny * 400, z: 850 };
            plan.furniture.push(Core.createFurniturePlacement({
              id: 'ai_cutlery_' + Date.now(),
              name: cutleryItem.name,
              category: 'decor', decorType: 'kitchen_decor',
              isDecor: true, excludeFromPricing: true, aiGenerated: true,
              roomId: rm.id, modelUrl: cutleryItem.modelUrl, dimensions: cutleryItem.dimensions,
              pos: { x: cPos.x - 300, y: cPos.y, z: 850 }, elevation: 850, rotY: wallAngle
            }));
            plan.furniture.push(Core.createFurniturePlacement({
              id: 'ai_veg_' + Date.now(),
              name: vegItem.name,
              category: 'decor', decorType: 'kitchen_decor',
              isDecor: true, excludeFromPricing: true, aiGenerated: true,
              roomId: rm.id, modelUrl: vegItem.modelUrl, dimensions: vegItem.dimensions,
              pos: { x: cPos.x, y: cPos.y, z: 850 }, elevation: 850, rotY: wallAngle
            }));
            plan.furniture.push(Core.createFurniturePlacement({
              id: 'ai_spice_' + Date.now(),
              name: spiceItem.name,
              category: 'decor', decorType: 'kitchen_decor',
              isDecor: true, excludeFromPricing: true, aiGenerated: true,
              roomId: rm.id, modelUrl: spiceItem.modelUrl, dimensions: spiceItem.dimensions,
              pos: { x: cPos.x + 320, y: cPos.y, z: 850 }, elevation: 850, rotY: wallAngle
            }));
            totalAdded += 3;
          }

        } else if (category === 'bedroom') {
          var bedItem = findCatalogItem('decor_023') || findCatalogItem('decor_cama_3') || {
            id: 'decor_023', name: 'Master Suite Bed & Nightstands 023',
            dimensions: { W: 2400, H: 1050, D: 2150 }, modelUrl: 'assets/decors/023.glb'
          };
          var bedDist = bedItem.dimensions.D / 2 + 100;
          var bedPos = { x: wallMid.x + nx * bedDist, y: wallMid.y + ny * bedDist, z: 0 };
          plan.furniture.push(Core.createFurniturePlacement({
            id: 'ai_bed_' + Date.now(),
            name: bedItem.name,
            category: 'decor',
            decorType: 'bed',
            isDecor: true,
            excludeFromPricing: true,
            aiGenerated: true,
            roomId: rm.id,
            modelUrl: bedItem.modelUrl,
            dimensions: bedItem.dimensions,
            pos: bedPos,
            elevation: 0,
            rotY: wallAngle + Math.PI
          }));

          var lampItem = findCatalogItem('decor_floor_lamp') || {
            id: 'decor_floor_lamp', name: 'Nordic Curved Arc Floor Lamp',
            dimensions: { W: 550, H: 1850, D: 550 }, modelUrl: 'assets/decors/floor_lamp.glb'
          };
          var lampPos = { x: wallMid.x - tx * 1500 + nx * 400, y: wallMid.y - ty * 1500 + ny * 400, z: 0 };
          plan.furniture.push(Core.createFurniturePlacement({
            id: 'ai_lamp_' + Date.now(),
            name: lampItem.name,
            category: 'decor',
            decorType: 'floor_lamp',
            isDecor: true,
            excludeFromPricing: true,
            aiGenerated: true,
            roomId: rm.id,
            modelUrl: lampItem.modelUrl,
            dimensions: lampItem.dimensions,
            pos: lampPos,
            elevation: 0,
            rotY: 0
          }));

          var planterItem = findCatalogItem('decor_component_3');
          if (planterItem) {
            var planterPos = { x: wallMid.x + tx * 1450 + nx * 350, y: wallMid.y + ty * 1450 + ny * 350, z: 500 };
            plan.furniture.push(Core.createFurniturePlacement({
              id: 'ai_planter_' + Date.now(),
              name: planterItem.name,
              category: 'decor',
              decorType: 'plant',
              isDecor: true,
              excludeFromPricing: true,
              aiGenerated: true,
              roomId: rm.id,
              modelUrl: planterItem.modelUrl,
              dimensions: planterItem.dimensions,
              pos: planterPos,
              elevation: 500,
              rotY: 0
            }));
          }
          totalAdded += 3;
        }
      });

      if (this.editor && this.editor.project && this.editor.project.plan) {
        this.editor.project.plan.furniture = plan.furniture;
      }
      this.syncProjectUnitsTo3DStudio();
      this.saveToLocalStorage();
      if (this.editor) {
        this.editor.resize();
        this.editor.pushHistory('AI Decor - ' + (targetRoom ? targetRoom.name : 'All Rooms'));
        this.editor.render();
      }
      this.renderBOQ();
      if (this.render3DHome) this.render3DHome(true);

      var roomMsg = targetRoom ? ('in ' + targetRoom.name) : 'across entire home';
      if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
        window.showToast('✨ AI Decor placed ' + totalAdded + ' items ' + roomMsg + '!');
      }
    },

    clearAIDecors: function (roomId) {
      var plan = (this.project && this.project.plan) || {};
      var countBefore = (plan.furniture || []).length;
      plan.furniture = (plan.furniture || []).filter(function (f) {
        if (!f.aiGenerated) return true;
        if (roomId && f.roomId !== roomId) return true;
        return false;
      });
      var removed = countBefore - plan.furniture.length;
      if (this.editor && this.editor.project && this.editor.project.plan) {
        this.editor.project.plan.furniture = plan.furniture;
      }
      this.syncProjectUnitsTo3DStudio();
      this.saveToLocalStorage();
      if (this.editor) {
        this.editor.pushHistory('Clear AI Decors');
        this.editor.render();
      }
      this.renderBOQ();
      if (this.render3DHome) this.render3DHome(true);
      if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
        window.showToast('🗑️ Cleared ' + removed + ' AI-placed decor items.');
      }
    },

    openDecorModal: function () {
      var modal = document.getElementById('modalImportDecor');
      if (modal) {
        modal.classList.add('is-open');
        modal.style.display = 'flex';
        if (typeof this._refreshDecorGrid === 'function') {
          this._refreshDecorGrid();
        }
      }
    },

    closeDecorModal: function () {
      var modal = document.getElementById('modalImportDecor');
      if (modal) {
        modal.classList.remove('is-open');
        modal.style.display = 'none';
      }
    },

    placeDecorItem: function (preset) {
      var plan = this.getPlan();
      if (!plan) return;
      plan.furniture = plan.furniture || [];

      preset = preset || {
        name: 'Refrigerator Double Door',
        category: 'decor',
        decorType: 'fridge',
        dimensions: { W: 900, H: 1800, D: 700 },
        elevation: 0
      };

      var fId = 'decor_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 4);
      var hasExplicitDPos = !!(preset.pos && isFinite(preset.pos.x) && isFinite(preset.pos.y));
      var cX = hasExplicitDPos ? Math.round(preset.pos.x) : 2200;
      var cY = hasExplicitDPos ? Math.round(preset.pos.y) : 2200;

      // Center in room or canvas if explicit 3D click pos was not provided
      if (!hasExplicitDPos) {
        var planRooms = plan.rooms || (this.editor && this.editor.project && this.editor.project.plan && this.editor.project.plan.rooms) || [];
        if (planRooms.length > 0) {
          var firstRoom = planRooms[0];
          if (firstRoom.polygon && firstRoom.polygon.length > 0) {
            var pts = firstRoom.polygon;
            var sx = 0, sy = 0;
            for (var p = 0; p < pts.length; p++) { sx += pts[p].x; sy += pts[p].y; }
            cX = Math.round((sx / pts.length) / 50) * 50;
            cY = Math.round((sy / pts.length) / 50) * 50;
          }
        }
      }

      var Core = window.OrbixCore || root.OrbixCore;
      var dims = Object.assign({ W: 900, H: 1800, D: 700 }, preset.dimensions || {});
      if (preset.w !== undefined) dims.W = parseFloat(preset.w);
      if (preset.h !== undefined) dims.H = parseFloat(preset.h);
      if (preset.d !== undefined) dims.D = parseFloat(preset.d);

      var pType = String(preset.decorType || 'general').toLowerCase();
      var pName = String(preset.name || '').toLowerCase();
      var isWallOrCeilingMountedPreset = (
        pType === 'chimney' || pType === 'hood' || pType === 'tv' ||
        pType === 'mirror' || pType === 'mirror_round' || pType === 'wall_art' || pType === 'frame' ||
        pType === 'ro_purifier' || pType === 'ceiling_fan' || pType === 'chandelier' ||
        pType === 'pendant_light' || pType === 'wall_sconce' || pType === 'wall_clock' ||
        pType === 'wallpaper' || pType === 'curtain' || pType === 'shower_glass' ||
        pName.indexOf('wall art') !== -1 || pName.indexOf('wall feature') !== -1 || pName.indexOf('wall relief') !== -1
      );
      var isFloorStandingPreset = !isWallOrCeilingMountedPreset && (
        pType === 'bed' || pType === 'mariam_bed' || pType === 'kid_bed' ||
        pType === 'sofa' || pType === 'sofa_collection' || pType === 'dining_table' ||
        pType === 'fridge' || pType === 'washing_machine' || pType === 'dishwasher' ||
        pType === 'chair' || pType === 'stool' || pType === 'floor_lamp' ||
        pType === 'partition' || pType === 'ice_box' || pType === 'bathtub' ||
        pType === 'toilet' || pType === 'tall_planter' || pType === 'bookshelf' ||
        pType === 'pooja' || pType === 'shoe_rack' || pType === 'sideboard' ||
        pType === 'study_table' || pType === 'dressing_table' || pType === 'nightstand' ||
        pType === 'ottoman' || pType === 'laundry_basket' || pType === 'bench' || pType === 'carpet' ||
        (dims.H >= 650 || dims.W >= 950 || dims.D >= 700)
      );

      var initElev = isFloorStandingPreset ? 0 :
        ((preset.elevation !== undefined && preset.elevation !== null) ? parseFloat(preset.elevation) :
          ((preset.elev !== undefined && preset.elev !== null) ? parseFloat(preset.elev) : 0));

      // Only small tabletop/countertop decors snap on top of floor-level base/counter units (NEVER floor-standing decors or overhead wall/tall units!)
      if (!isFloorStandingPreset && !isWallOrCeilingMountedPreset) {
        var getCounterTopHeight = function (u) {
          if (!u) return 0;
          var uElev = (u.elevation !== undefined && u.elevation !== null && u.elevation !== '') ? parseFloat(u.elevation) : 0;
          var uH = (u.dimensions && u.dimensions.H) ? parseFloat(u.dimensions.H) : 720;
          if (uElev >= 300 || uH < 300 || uH > 1150) return 0;
          var uCat = String(u.category || '').toLowerCase();
          var uName = String(u.name || '').toLowerCase();
          var isKitchenFm = (uCat.indexOf('kitchen') !== -1 || /(^|\b|_|-)(fm|fcm|fbcm)($|\b|_|-|\d+)/i.test(uName));
          return (isKitchenFm && uElev === 0 && uH >= 680 && uH <= 760) ? 820 : (uElev + uH);
        };

        var selItem = this.editor && this.editor.selected && this.editor.selected.find(function (s) { return s.type === 'furniture'; });
        var selUnit = selItem ? (plan.furniture || []).find(function (u) { return u.id === selItem.id; }) : null;
        if (selUnit && !selUnit.isDecor && selUnit.category !== 'decor') {
          var topZ = getCounterTopHeight(selUnit);
          if (topZ > 0) {
            if (selUnit.pos) {
              cX = selUnit.pos.x;
              cY = selUnit.pos.y;
            }
            initElev = topZ;
          }
        } else {
          // Auto-detect if center falls inside any floor-level base/counter unit
          var allUnits = plan.furniture || [];
          var maxTopZ = 0;
          for (var ui = 0; ui < allUnits.length; ui++) {
            var un = allUnits[ui];
            if (!un || un.isDecor || un.category === 'decor' || un.category === 'appliance_decor') continue;
            var tz = getCounterTopHeight(un);
            if (tz <= 0) continue;
            if (Core && Core.Vec2 && Core.getFurniturePolygon && Core.Vec2.pointInPolygon({ x: cX, y: cY }, Core.getFurniturePolygon(un))) {
              if (tz > maxTopZ) maxTopZ = tz;
            }
          }
          if (maxTopZ > 0) initElev = maxTopZ;
        }
      }

      var newDecor = Core.createFurniturePlacement({
        id: fId,
        catalogItemId: preset.catalogItemId || preset.id || null,
        slug: preset.slug || null,
        name: preset.name || 'Decor Item',
        category: 'decor',
        isDecor: true,
        isParametric: !!(preset.isParametric || (preset.id && /^para_/.test(preset.id))),
        parametricType: preset.parametricType || (preset.isParametric ? (preset.slug || preset.id) : null),
        excludeFromPricing: true,
        decorType: preset.decorType || 'general',
        modelUrl: preset.modelUrl || null,
        blobUrl: preset.blobUrl || null,
        thumbnailUrl: preset.thumbnailUrl || null,
        modelFormat: preset.modelFormat || (preset.modelUrl && /\.glb$/i.test(preset.modelUrl) ? 'glb' : (preset.blobUrl ? 'glb' : null)),
        elevation: initElev,
        pos: { x: cX, y: cY, z: initElev },
        rotY: 0,
        dimensions: dims,
        unitConfig: { shutters: 0, drawers: 0, dstyle: 'none', handle: 'none' }
      });
      if (preset.blobUrl) newDecor.blobUrl = preset.blobUrl;
      if (preset.modelUrl) newDecor.modelUrl = preset.modelUrl;

      plan.furniture.push(newDecor);
      // Ensure all plan references (editor.project, this.project) stay synchronized
      if (this.editor && this.editor.project && this.editor.project.plan) {
        this.editor.project.plan.furniture = this.editor.project.plan.furniture || [];
        if (!this.editor.project.plan.furniture.find(function (it) { return it.id === fId; })) {
          this.editor.project.plan.furniture.push(newDecor);
        }
      }
      if (this.project && this.project.plan && this.project.plan.furniture) {
        if (!this.project.plan.furniture.find(function (it) { return it.id === fId; })) {
          this.project.plan.furniture.push(newDecor);
        }
      }

      this.queueAutoSave();

      if (this.editor) {
        if (typeof this.editor.setTool === 'function') {
          this.editor.setTool('select');
        } else {
          this.editor.activeTool = 'select';
        }
        this.editor.furniturePreset = null;
        this.editor.selected = [{ type: 'furniture', id: fId }];
        if (typeof this.editor.onSelectionChange === 'function') {
          this.editor.onSelectionChange(this.editor.selected);
        }
        this.editor.render();
      }
      document.querySelectorAll('.plan-tool-btn').forEach(function (b) {
        b.classList.toggle('is-active', b.dataset.tool === 'select');
      });

      var isDesignActive = isAny3DViewOn();
      if (isDesignActive) {
        if (this.archRenderer && this.archRenderer.group && typeof this.archRenderer.addOrUpdateFurnitureMesh === 'function') {
          this.archRenderer.addOrUpdateFurnitureMesh(newDecor);
          if (window.__cc && window.__cc.gl) {
            if (window.__cc.gl.fitShadowBounds) window.__cc.gl.fitShadowBounds();
            if (window.__cc.gl.invalidateShadows) window.__cc.gl.invalidateShadows();
            if (window.__cc.gl.apply) window.__cc.gl.apply(true);
            if (window.__cc.gl.settle) window.__cc.gl.settle();
          }
        } else if (this.render3DHome) {
          this.render3DHome(true, undefined, fId);
        }
        this.highlight3DFurniture(fId);
      } else {
        this._3dDirty = true;
      }

      if (typeof window.showToast === 'function') {
        window.showToast('🌿 Placed ' + newDecor.name + ' (Excluded from Woodwork Pricing)');
      }
      return newDecor;
    },

    // ─────────────────────────────────────────────────────────────────────────────
    // Multi-Floor Project Architecture (2D Plan & 3D Stacked Building)
    // ─────────────────────────────────────────────────────────────────────────────
    syncActiveFloorData: function () {
      var proj = (this.editor && this.editor.project) || this.project;
      if (!proj || !proj.plan) return;
      this.project = proj;
      if (this.editor && this.editor.project !== proj) this.editor.project = proj;
      var plan = proj.plan;
      plan.floors = plan.floors || [
        { id: 'ground', name: 'Ground Floor', level: 0, elevation: 0, isDefault: true }
      ];
      plan.activeFloor = plan.activeFloor || (plan.floors[0] && plan.floors[0].id) || 'ground';
      plan.floorsData = plan.floorsData || {};

      // Avoid JSON.stringify/parse deep-cloning multi-MB base64 underlay images on every edit
      var underlayCopy = null;
      if (plan.underlay && typeof plan.underlay === 'object') {
        underlayCopy = Object.assign({}, plan.underlay);
      }
      plan.floorsData[plan.activeFloor] = {
        walls: JSON.parse(JSON.stringify(plan.walls || [])),
        openings: JSON.parse(JSON.stringify(plan.openings || [])),
        rooms: JSON.parse(JSON.stringify(plan.rooms || [])),
        furniture: JSON.parse(JSON.stringify(plan.furniture || [])),
        stairs: JSON.parse(JSON.stringify(plan.stairs || [])),
        lights: JSON.parse(JSON.stringify(plan.lights || [])),
        dimensions: JSON.parse(JSON.stringify(plan.dimensions || [])),
        floorFinish: plan.floorFinish || '',
        underlay: underlayCopy
      };
    },

    switchFloor: function (floorId) {
      if (!floorId) return;
      var proj = (this.editor && this.editor.project) || this.project;
      if (!proj || !proj.plan) return;
      this.project = proj;
      if (this.editor && this.editor.project !== proj) this.editor.project = proj;
      var plan = proj.plan;
      plan.floors = plan.floors || [
        { id: 'ground', name: 'Ground Floor', level: 0, elevation: 0, isDefault: true }
      ];
      plan.floorsData = plan.floorsData || {};

      var prevFloorId = plan.activeFloor || (plan.floors[0] && plan.floors[0].id) || 'ground';
      if (prevFloorId === floorId && plan.floorsData[floorId]) {
        this.updateFloorSwitcherUI();
        return;
      }

      // 1. Sync current active floor first & isolate its undo/redo history per floor
      this.syncActiveFloorData();
      if (this.editor) {
        this.editor._floorHistories = this.editor._floorHistories || {};
        this.editor._floorHistories[prevFloorId] = {
          history: this.editor.history || [],
          historyIndex: this.editor.historyIndex !== undefined ? this.editor.historyIndex : -1
        };
      }

      // 2. Switch to target floor
      plan.activeFloor = floorId;

      // 3. Load target floor data (or initialize if empty)
      var targetData = plan.floorsData[floorId] || {
        walls: [],
        openings: [],
        rooms: [],
        furniture: [],
        stairs: [],
        lights: [],
        dimensions: [],
        underlay: null
      };

      plan.walls = JSON.parse(JSON.stringify(targetData.walls || []));
      plan.openings = JSON.parse(JSON.stringify(targetData.openings || []));
      plan.rooms = JSON.parse(JSON.stringify(targetData.rooms || []));
      plan.furniture = JSON.parse(JSON.stringify(targetData.furniture || []));
      plan.stairs = JSON.parse(JSON.stringify(targetData.stairs || []));
      plan.lights = JSON.parse(JSON.stringify(targetData.lights || []));
      plan.dimensions = JSON.parse(JSON.stringify(targetData.dimensions || []));
      plan.floorFinish = targetData.floorFinish || '';
      plan.underlay = targetData.underlay ? JSON.parse(JSON.stringify(targetData.underlay)) : null;

      // Update 2D editor state & per-floor undo history
      if (this.editor) {
        this.editor.project = proj;
        this.editor.underlay = plan.underlay;
        this.editor.selected = [];
        this.editor.wallChainStart = null;
        this.editor.dadoDrawStart = null;
        this.editor.dimensionStart = null;
        var savedHist = this.editor._floorHistories && this.editor._floorHistories[floorId];
        if (savedHist && Array.isArray(savedHist.history) && savedHist.history.length) {
          this.editor.history = savedHist.history;
          this.editor.historyIndex = savedHist.historyIndex;
        } else {
          this.editor.history = [];
          this.editor.historyIndex = -1;
          this.editor.pushHistory('Switch Floor');
        }
        var Core = window.OrbixCore || root.OrbixCore;
        if (Core && typeof Core.detectRooms === 'function') {
          Core.detectRooms(proj);
        }
        this.editor.render();
      }

      // Update 3D studio
      this.syncProjectUnitsTo3DStudio();
      if (typeof this.render3DHome === 'function') {
        this.render3DHome(true);
      }
      this.renderBOQ();
      this.updateFloorSwitcherUI();

      var floorObj = plan.floors.find(function (f) { return f.id === floorId; });
      var fName = floorObj ? floorObj.name : floorId;
      if (typeof window.showToast === 'function') {
        window.showToast('🏢 Switched to ' + fName + ' (' + (plan.walls ? plan.walls.length : 0) + ' walls)');
      }
      this.queueAutoSave();
    },

    addFloor: function (name, copyPerimeterWalls) {
      var proj = (this.editor && this.editor.project) || this.project;
      if (!proj || !proj.plan) return;
      this.project = proj;
      if (this.editor && this.editor.project !== proj) this.editor.project = proj;
      var plan = proj.plan;
      plan.floors = plan.floors || [
        { id: 'ground', name: 'Ground Floor', level: 0, elevation: 0, isDefault: true }
      ];
      plan.floorsData = plan.floorsData || {};

      this.syncActiveFloorData();

      var nextLevel = plan.floors.length;
      var floorName = name || (nextLevel === 1 ? 'First Floor' : (nextLevel === 2 ? 'Second Floor' : ('Floor ' + nextLevel)));
      var floorId = 'floor_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 4);
      var floorElevation = nextLevel * 2800; // mm
      var baseFloorId = (plan.floors[0] && plan.floors[0].id) || 'ground';

      var newWalls = [];
      var Core = window.OrbixCore || root.OrbixCore;
      if (copyPerimeterWalls) {
        var groundWalls = (plan.floorsData[baseFloorId] && plan.floorsData[baseFloorId].walls) || plan.walls || [];
        groundWalls.forEach(function (w) {
          if (w.isDivider) return;
          var newId = (Core && Core.uid ? Core.uid('wall') : ('w_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 4)));
          var wCopy = JSON.parse(JSON.stringify(w));
          wCopy.id = newId;
          newWalls.push(wCopy);
        });
      }

      var newFloor = {
        id: floorId,
        name: floorName,
        level: nextLevel,
        elevation: floorElevation
      };
      plan.floors.push(newFloor);

      plan.floorsData[floorId] = {
        walls: newWalls,
        openings: [],
        rooms: [],
        furniture: [],
        stairs: [],
        lights: [],
        dimensions: [],
        underlay: null
      };

      this.switchFloor(floorId);

      if (typeof window.showToast === 'function') {
        window.showToast('🏢 Created ' + floorName + ' (Level ' + nextLevel + ') — Ground Floor preserved');
      }
      this.queueAutoSave();
    },

    deleteActiveFloor: function () {
      var proj = (this.editor && this.editor.project) || this.project;
      if (!proj || !proj.plan) return false;
      var plan = proj.plan;
      var floors = plan.floors || [];
      if (floors.length <= 1) return false;
      var activeId = plan.activeFloor || (floors[0] && floors[0].id) || 'ground';
      var baseId = (floors[0] && floors[0].id) || 'ground';
      if (activeId === baseId) {
        if (typeof window.showToast === 'function') {
          window.showToast('Ground Floor cannot be deleted.');
        }
        return false;
      }
      var curFloor = floors.find(function (f) { return f.id === activeId; });
      if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        if (!window.confirm('Delete "' + ((curFloor && curFloor.name) || activeId) + '" and return to Ground Floor?')) {
          return false;
        }
      }
      plan.floors = floors.filter(function (f) { return f && f.id !== activeId; });
      if (plan.floorsData) delete plan.floorsData[activeId];
      if (this.editor && this.editor._floorHistories) delete this.editor._floorHistories[activeId];
      // Clear activeFloor briefly so switchFloor loads baseId cleanly without syncing deleted floor
      plan.activeFloor = baseId;
      var targetData = (plan.floorsData && plan.floorsData[baseId]) || {
        walls: [], openings: [], rooms: [], furniture: [], stairs: [], lights: [], dimensions: [], underlay: null
      };
      plan.walls = JSON.parse(JSON.stringify(targetData.walls || []));
      plan.openings = JSON.parse(JSON.stringify(targetData.openings || []));
      plan.rooms = JSON.parse(JSON.stringify(targetData.rooms || []));
      plan.furniture = JSON.parse(JSON.stringify(targetData.furniture || []));
      plan.stairs = JSON.parse(JSON.stringify(targetData.stairs || []));
      plan.lights = JSON.parse(JSON.stringify(targetData.lights || []));
      plan.dimensions = JSON.parse(JSON.stringify(targetData.dimensions || []));
      plan.floorFinish = targetData.floorFinish || '';
      plan.underlay = targetData.underlay ? JSON.parse(JSON.stringify(targetData.underlay)) : null;

      if (this.editor) {
        this.editor.project = proj;
        this.editor.underlay = plan.underlay;
        this.editor.selected = [];
        var savedHist = this.editor._floorHistories && this.editor._floorHistories[baseId];
        if (savedHist && Array.isArray(savedHist.history) && savedHist.history.length) {
          this.editor.history = savedHist.history;
          this.editor.historyIndex = savedHist.historyIndex;
        } else {
          this.editor.history = [];
          this.editor.historyIndex = -1;
          this.editor.pushHistory('Delete Floor');
        }
        var Core = window.OrbixCore || root.OrbixCore;
        if (Core && typeof Core.detectRooms === 'function') Core.detectRooms(proj);
        this.editor.render();
      }
      this.syncProjectUnitsTo3DStudio();
      if (typeof this.render3DHome === 'function') this.render3DHome(true);
      this.renderBOQ();
      this.updateFloorSwitcherUI();
      this.queueAutoSave();
      if (typeof window.showToast === 'function') {
        window.showToast('🗑 Deleted ' + ((curFloor && curFloor.name) || 'floor') + ' — Returned to Ground Floor');
      }
      return true;
    },

    openAddFloorModal: function () {
      var modal = document.getElementById('modalAddFloor');
      if (!modal) return;
      var plan = this.getPlan();
      var count = (plan && plan.floors && plan.floors.length) || 1;
      var nameInp = document.getElementById('addFloorNameInput');
      if (nameInp) {
        nameInp.value = count === 1 ? 'First Floor' : (count === 2 ? 'Second Floor' : ('Floor ' + count));
      }
      var copyCheck = document.getElementById('addFloorCopyWallsCheck');
      if (copyCheck) copyCheck.checked = false;
      modal.style.display = 'flex';
    },

    closeAddFloorModal: function () {
      var modal = document.getElementById('modalAddFloor');
      if (!modal) return;
      modal.style.display = 'none';
      this.updateFloorSwitcherUI();
    },

    initFloorSwitcher: function () {
      var self = this;
      var sel2D = document.getElementById('planActiveFloor');
      if (sel2D) {
        sel2D.addEventListener('change', function () {
          var val = sel2D.value;
          if (val === 'add_floor') {
            self.openAddFloorModal();
          } else {
            self.switchFloor(val);
          }
        });
      }

      var delBtn = document.getElementById('deleteActiveFloorBtn');
      if (delBtn) {
        delBtn.addEventListener('click', function () {
          self.deleteActiveFloor();
        });
      }

      var sel3D = document.getElementById('studioFloorSelect');
      if (sel3D) {
        sel3D.addEventListener('change', function () {
          var val = sel3D.value;
          self.studioFloorMode = val;
          if (self.archRenderer) {
            self.archRenderer.viewFloorMode = val;
          }
          window.studioFloorMode = val;
          if (typeof self.render3DHome === 'function') {
            self.render3DHome(true);
          }
        });
      }

      var closeBtn = document.getElementById('closeAddFloorModalBtn');
      var cancelBtn = document.getElementById('cancelAddFloorBtn');
      var confirmBtn = document.getElementById('confirmAddFloorBtn');

      if (closeBtn) closeBtn.addEventListener('click', function () { self.closeAddFloorModal(); });
      if (cancelBtn) cancelBtn.addEventListener('click', function () { self.closeAddFloorModal(); });
      if (confirmBtn) {
        confirmBtn.addEventListener('click', function () {
          var nameInp = document.getElementById('addFloorNameInput');
          var copyCheck = document.getElementById('addFloorCopyWallsCheck');
          var fName = nameInp ? nameInp.value.trim() : '';
          var copyWalls = copyCheck ? !!copyCheck.checked : false;
          self.addFloor(fName, copyWalls);
          self.closeAddFloorModal();
        });
      }
    },

    updateFloorSwitcherUI: function () {
      var proj = (this.editor && this.editor.project) || this.project;
      if (!proj || !proj.plan) return;
      var plan = proj.plan;
      var floors = plan.floors || [
        { id: 'ground', name: 'Ground Floor', level: 0, elevation: 0, isDefault: true }
      ];
      var baseId = (floors[0] && floors[0].id) || 'ground';
      var activeId = plan.activeFloor || baseId;
      var floorsData = plan.floorsData || {};

      // 1. 2D Plan Floor Selector (with live wall counts so user always sees where walls reside)
      var sel2D = document.getElementById('planActiveFloor');
      if (sel2D) {
        sel2D.innerHTML = '';
        floors.forEach(function (fl) {
          var opt = document.createElement('option');
          opt.value = fl.id;
          var flWalls = (fl.id === activeId)
            ? (Array.isArray(plan.walls) ? plan.walls.length : 0)
            : ((floorsData[fl.id] && Array.isArray(floorsData[fl.id].walls)) ? floorsData[fl.id].walls.length : 0);
          var tag = fl.isDefault ? 'Default' : ('Level ' + fl.level);
          opt.textContent = '🏢 ' + fl.name + ' (' + tag + ' · ' + flWalls + ' walls)';
          if (fl.id === activeId) opt.selected = true;
          sel2D.appendChild(opt);
        });
        var addOpt = document.createElement('option');
        addOpt.value = 'add_floor';
        addOpt.textContent = '➕ Add New Floor...';
        sel2D.appendChild(addOpt);
      }

      var delBtn = document.getElementById('deleteActiveFloorBtn');
      if (delBtn) {
        delBtn.style.display = (floors.length > 1 && activeId !== baseId) ? 'inline-flex' : 'none';
      }

      // 2. 3D Studio Floor Selector
      var sel3D = document.getElementById('studioFloorSelect');
      if (sel3D) {
        sel3D.innerHTML = '';
        var allOpt = document.createElement('option');
        allOpt.value = 'all';
        allOpt.textContent = '🏛️ All Floors (Stacked Building)';
        if (!this.studioFloorMode || this.studioFloorMode === 'all') allOpt.selected = true;
        sel3D.appendChild(allOpt);

        floors.forEach(function (fl) {
          var opt = document.createElement('option');
          opt.value = fl.id;
          opt.textContent = '🏢 ' + fl.name + (fl.id === activeId ? ' (Active)' : '');
          if (this.studioFloorMode === fl.id) opt.selected = true;
          sel3D.appendChild(opt);
        }.bind(this));
      }
    },

    initDecorModal: function () {
      var self = this;
      var modal = document.getElementById('modalImportDecor');
      var openBtn = document.getElementById('openDecorModalBtn');
      var open3DBtn = document.getElementById('placeDecor3DBtn');
      if (!modal) return;

      if (openBtn) {
        openBtn.addEventListener('click', function () {
          self.openDecorModal();
        });
      }
      if (open3DBtn) {
        open3DBtn.addEventListener('click', function () {
          self.openDecorModal();
        });
      }

      modal.querySelectorAll('.modal-close-btn, .modal-backdrop, #closeDecorModalBtn').forEach(function (b) {
        b.addEventListener('click', function () {
          self.closeDecorModal();
        });
      });

      // Tab switching: Built-in Catalog vs Custom 3D Model
      var tabBtns = modal.querySelectorAll('.decor-tab-btn');
      tabBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          tabBtns.forEach(function (t) { t.classList.remove('is-active'); });
          btn.classList.add('is-active');
          var targetTab = btn.getAttribute('data-tab');
          var tabPresets = document.getElementById('decorTabPresets');
          var tabCustom = document.getElementById('decorTabCustom');
          if (targetTab === 'presets') {
            if (tabPresets) tabPresets.style.display = 'block';
            if (tabCustom) tabCustom.style.display = 'none';
          } else {
            if (tabPresets) tabPresets.style.display = 'none';
            if (tabCustom) tabCustom.style.display = 'block';
          }
        });
      });

      // Dynamic 46 SketchUp Decor Catalog Rendering with Search & Category Filtering
      var activeFilter = 'all';
      var searchQuery = '';

      function renderGrid() {
        var grid = document.getElementById('decorPresetGrid');
        if (!grid) return;
        var catalog = window.ORBIX_DECORS_CATALOG || [];
        var allPill = document.querySelector('#decorCategoryFilter .decor-cat-pill[data-cat="all"]');
        if (allPill) {
          var allLabel = allPill.querySelector('.decor-all-label');
          if (allLabel) allLabel.textContent = 'All (' + catalog.length + ')';
          else allPill.textContent = 'All (' + catalog.length + ')';
        }
        var filtered = catalog.filter(function (it) {
          var matchCat = (activeFilter === 'all' || it.subCategory === activeFilter);
          var matchQuery = true;
          if (searchQuery) {
            var q = searchQuery.toLowerCase();
            var text = ((it.name || '') + ' ' + (it.subCategory || '') + ' ' + (it.original_filename || '')).toLowerCase();
            matchQuery = text.indexOf(q) !== -1;
          }
          return matchCat && matchQuery;
        });

        if (filtered.length === 0) {
          grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:40px;color:#94a3b8;font-size:13px;">No 3D models match your search.</div>';
          return;
        }

        grid.innerHTML = filtered.map(function (it) {
          var dims = it.dimensions || { W: 900, H: 800, D: 600 };
          var thumbHtml = it.thumbnailUrl
            ? '<img src="' + it.thumbnailUrl + '" alt="' + it.name + '" style="width:100%;height:72px;object-fit:contain;display:block;padding:4px;">'
            : '<div style="font-size:28px;line-height:1;">' + (it.icon || '✨') + '</div>';
          return '<div class="decor-preset-card" data-slug="' + it.slug + '" style="cursor:pointer;background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;transition:all 0.18s ease;display:flex;flex-direction:column;box-shadow:0 1px 3px rgba(0,0,0,0.05);">'
            + '<div style="height:72px;background:#f8fafc;display:flex;align-items:center;justify-content:center;position:relative;overflow:hidden;border-bottom:1px solid #f1f5f9;">'
            + thumbHtml
            + '<span style="position:absolute;top:6px;right:6px;font-size:10px;background:rgba(255,255,255,0.92);padding:2px 7px;border-radius:4px;font-weight:700;color:#334155;border:1px solid rgba(226,232,240,0.8);">' + it.subCategory + '</span>'
            + '</div>'
            + '<div style="padding:10px 12px;flex:1;display:flex;flex-direction:column;">'
            + '<div style="font-weight:700;font-size:12.5px;color:#0f172a;margin-bottom:4px;line-height:1.25;">' + it.name + '</div>'
            + '<div style="font-size:11px;font-family:monospace;color:#64748b;margin-bottom:6px;">' + Math.round(dims.W) + ' × ' + Math.round(dims.H) + ' × ' + Math.round(dims.D) + ' mm</div>'
            + '<div style="margin-top:auto;display:flex;justify-content:space-between;align-items:center;padding-top:6px;border-top:1px dashed #f1f5f9;">'
            + '<span style="font-size:10.5px;color:#15803d;font-weight:600;">' + (it.elevation > 0 ? ('▲ ' + it.elevation + ' mm') : 'Floor 0 mm') + '</span>'
            + '<span class="decor-card-badge" style="font-size:11px;font-weight:700;background:#dcfce7;color:#15803d;padding:3px 9px;border-radius:4px;border:1px solid #86efac;">Place ➔</span>'
            + '</div>'
            + '</div>'
            + '</div>';
        }).join('');

        // Attach click handlers to place or replace target unit
        grid.querySelectorAll('.decor-preset-card').forEach(function (card) {
          card.addEventListener('click', function () {
            var slug = card.getAttribute('data-slug');
            var item = (window.ORBIX_DECORS_CATALOG || []).find(function (d) { return d.slug === slug; });
            if (!item) return;

            if (self._targetDecorForCatalogPick) {
              var target = self._targetDecorForCatalogPick;
              self._targetDecorForCatalogPick = null;
              target.slug = item.slug;
              target.catalogItemId = item.id;
              target.name = item.name;
              target.decorType = item.decorType;
              target.isParametric = !!item.isParametric;
              target.parametricType = item.isParametric ? (item.slug || item.id) : null;
              target.dimensions = Object.assign({}, item.dimensions);
              target.elevation = item.elevation;
              target.modelUrl = item.modelUrl || null;
              target.thumbnailUrl = item.thumbnailUrl || null;
              target.blobUrl = null;
              self.saveToLocalStorage();
              if (self.render3DHome) self.render3DHome(true, undefined, target.id);
              self.highlight3DFurniture(target.id);
              if (self.editor && self.renderInspector) self.renderInspector(self.editor.selected);
              if (typeof window.showToast === 'function') {
                window.showToast('✨ Replaced 3D Model: ' + item.name);
              }
              self.closeDecorModal();
              return;
            }

            self.placeDecorItem({
              id: item.id,
              catalogItemId: item.id,
              slug: item.slug,
              name: item.name,
              category: 'decor',
              decorType: item.decorType,
              isParametric: !!item.isParametric,
              parametricType: item.isParametric ? (item.slug || item.id) : null,
              dimensions: item.dimensions,
              elevation: item.elevation,
              modelUrl: item.modelUrl || null,
              thumbnailUrl: item.thumbnailUrl || null
            });
            self.closeDecorModal();
          });
        });
      }

      self._refreshDecorGrid = renderGrid;

      var searchInp = document.getElementById('decorSearchInput');
      if (searchInp) {
        searchInp.addEventListener('input', function () {
          searchQuery = searchInp.value.trim();
          renderGrid();
        });
      }

      var catFilter = document.getElementById('decorCategoryFilter');
      if (catFilter) {
        catFilter.querySelectorAll('.decor-cat-pill').forEach(function (pill) {
          pill.addEventListener('click', function () {
            catFilter.querySelectorAll('.decor-cat-pill').forEach(function (p) {
              p.classList.remove('is-active');
              p.style.background = '#f1f5f9';
              p.style.color = '#334155';
              p.style.border = '1px solid #cbd5e1';
            });
            pill.classList.add('is-active');
            pill.style.background = '#15803d';
            pill.style.color = '#ffffff';
            pill.style.border = 'none';
            activeFilter = pill.getAttribute('data-cat') || 'all';
            renderGrid();
          });
        });
      }

      // Initial populate
      renderGrid();

      // Elevation presets in custom tab
      modal.querySelectorAll('.decor-elev-preset-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var val = btn.getAttribute('data-elev');
          var inp = document.getElementById('customDecorElev');
          if (inp) inp.value = val;
          modal.querySelectorAll('.decor-elev-preset-btn').forEach(function (b) { b.classList.remove('is-active'); });
          btn.classList.add('is-active');
        });
      });

      // Custom file input & drop zone
      var fileInput = document.getElementById('customDecorFileInput');
      var dropZone = document.getElementById('customDecorDropZone');
      var nameInput = document.getElementById('customDecorName');
      var wInput = document.getElementById('customDecorW');
      var hInput = document.getElementById('customDecorH');
      var dInput = document.getElementById('customDecorD');
      var elevInput = document.getElementById('customDecorElev');
      var typeSelect = document.getElementById('customDecorType');

      function handleFiles(files) {
        if (!files || !files.length) return;
        var file = files[0];
        var fileName = file.name;
        var ext = fileName.split('.').pop().toLowerCase();

        self._customDecorFile = file;
        self._customDecorBlobUrl = null;
        self._customDecorDataUrl = null;
        self._customDecorScene = null;

        if (nameInput) {
          nameInput.value = fileName.replace(/\.[^/.]+$/, "");
        }

        var lower = fileName.toLowerCase();
        if (typeSelect) {
          if (lower.indexOf('sink') !== -1) {
            typeSelect.value = 'sink';
            if (wInput) wInput.value = 800; if (hInput) hInput.value = 400; if (dInput) dInput.value = 500;
            if (elevInput) elevInput.value = 850;
          } else if (lower.indexOf('hob') !== -1 || lower.indexOf('stove') !== -1 || lower.indexOf('burner') !== -1 || lower.indexOf('component_2') !== -1) {
            typeSelect.value = 'gas_hob';
            if (wInput) wInput.value = 750; if (hInput) hInput.value = 120; if (dInput) dInput.value = 500;
            if (elevInput) elevInput.value = 850;
          } else if (lower.indexOf('dish') !== -1) {
            typeSelect.value = 'dishwasher';
            if (wInput) wInput.value = 600; if (hInput) hInput.value = 820; if (dInput) dInput.value = 600;
            if (elevInput) elevInput.value = 0;
          } else if (lower.indexOf('washing') !== -1 || lower.indexOf('aeg') !== -1 || lower.indexOf('laundry') !== -1) {
            typeSelect.value = 'washing_machine';
            if (wInput) wInput.value = 600; if (hInput) hInput.value = 850; if (dInput) dInput.value = 600;
            if (elevInput) elevInput.value = 0;
          } else if (lower.indexOf('kent') !== -1 || lower.indexOf('ro') !== -1 || lower.indexOf('purifier') !== -1) {
            typeSelect.value = 'ro_purifier';
            if (wInput) wInput.value = 400; if (hInput) hInput.value = 520; if (dInput) dInput.value = 260;
            if (elevInput) elevInput.value = 1200;
          } else if (lower.indexOf('chair') !== -1 || lower.indexOf('armchair') !== -1 || lower.indexOf('seat') !== -1) {
            typeSelect.value = 'chair';
            if (wInput) wInput.value = 600; if (hInput) hInput.value = 950; if (dInput) dInput.value = 600;
            if (elevInput) elevInput.value = 0;
          } else if (lower.indexOf('dining') !== -1 || lower.indexOf('1ewt') !== -1 || (lower.indexOf('table') !== -1 && lower.indexOf('top') === -1)) {
            typeSelect.value = 'dining_table';
            if (wInput) wInput.value = 1200; if (hInput) hInput.value = 760; if (dInput) dInput.value = 800;
            if (elevInput) elevInput.value = 0;
          } else if (lower.indexOf('fridge') !== -1 || lower.indexOf('refrigerator') !== -1) {
            typeSelect.value = 'fridge';
            if (wInput) wInput.value = 900; if (hInput) hInput.value = 1800; if (dInput) dInput.value = 700;
          } else if (lower.indexOf('ice') !== -1 || lower.indexOf('chiller') !== -1 || lower.indexOf('side') !== -1) {
            typeSelect.value = 'ice_box';
            if (wInput) wInput.value = 500; if (hInput) hInput.value = 850; if (dInput) dInput.value = 550;
          } else if (lower.indexOf('plant') !== -1 || lower.indexOf('pot') !== -1 || lower.indexOf('tree') !== -1) {
            typeSelect.value = 'plant';
            if (wInput) wInput.value = 500; if (hInput) hInput.value = 1200; if (dInput) dInput.value = 500;
          } else if (lower.indexOf('microwave') !== -1 || lower.indexOf('oven') !== -1) {
            typeSelect.value = 'microwave';
            if (wInput) wInput.value = 600; if (hInput) hInput.value = 450; if (dInput) dInput.value = 500;
            if (elevInput) elevInput.value = 850;
          } else if (lower.indexOf('chimney') !== -1 || lower.indexOf('hood') !== -1) {
            typeSelect.value = 'chimney';
            if (wInput) wInput.value = 600; if (hInput) hInput.value = 750; if (dInput) dInput.value = 500;
            if (elevInput) elevInput.value = 1500;
          } else if (lower.indexOf('tv') !== -1) {
            typeSelect.value = 'tv';
            if (wInput) wInput.value = 1200; if (hInput) hInput.value = 720; if (dInput) dInput.value = 80;
            if (elevInput) elevInput.value = 1100;
          } else if (lower.indexOf('sofa') !== -1 || lower.indexOf('couch') !== -1) {
            typeSelect.value = 'sofa';
            if (wInput) wInput.value = 1800; if (hInput) hInput.value = 850; if (dInput) dInput.value = 850;
          } else if (lower.indexOf('bed') !== -1 || lower.indexOf('mariam') !== -1 || lower.indexOf('mattress') !== -1) {
            var isMariamSet = (lower.indexOf('mariam') !== -1 || lower.indexOf('set') !== -1);
            typeSelect.value = isMariamSet ? 'mariam_bed' : 'bed';
            if (wInput) wInput.value = isMariamSet ? 2400 : 1800;
            if (hInput) hInput.value = 1000;
            if (dInput) dInput.value = 2050;
            if (elevInput) elevInput.value = 0;
          }
        }

        var statusEl = document.getElementById('customDecorFileStatus');
        var unitSelect = document.getElementById('customDecorUnitSelect');

        function applyMeasuredSceneToInputs(sceneObj, labelName, gltfJson) {
          if (!sceneObj) return;
          var unitMode = unitSelect ? unitSelect.value : 'auto';
          var archCtor = window.Orbix3D || window.ArchitecturalRenderer;
          var measured = (archCtor && typeof archCtor.measureCleanGLB === 'function')
            ? archCtor.measureCleanGLB(sceneObj, unitMode, gltfJson || self._customDecorGltfJson)
            : null;
          var wMm = 600, hMm = 900, dMm = 600, unitLbl = 'auto';
          if (measured) {
            wMm = measured.wMm; hMm = measured.hMm; dMm = measured.dMm; unitLbl = measured.unitLabel;
          } else {
            sceneObj.updateMatrixWorld(true);
            var bbox = new THREE.Box3().setFromObject(sceneObj);
            var size = new THREE.Vector3();
            bbox.getSize(size);
            var maxDim = Math.max(size.x, size.y, size.z);
            var sc = (maxDim > 0.005 && maxDim < 12) ? 1000 : ((maxDim >= 12 && maxDim < 320) ? 10 : (maxDim > 15000 ? 0.001 : 1));
            wMm = Math.max(10, Math.round(size.x * sc));
            hMm = Math.max(10, Math.round(size.y * sc));
            dMm = Math.max(10, Math.round(size.z * sc));
          }
          if (wInput) wInput.value = wMm;
          if (hInput) hInput.value = hMm;
          if (dInput) dInput.value = dMm;
          if (statusEl) {
            statusEl.style.background = '#f0fdf4';
            statusEl.style.borderColor = '#bbf7d0';
            statusEl.style.color = '#166534';
            statusEl.innerHTML = '✅ 3D Model ready: <b>' + labelName + '</b> — <b>' + wMm + ' × ' + hMm + ' × ' + dMm + ' mm</b> <span style="opacity:0.8">(' + unitLbl + ')</span>';
            statusEl.style.display = 'block';
          }
        }

        if (unitSelect && !unitSelect._orbixUnitBound) {
          unitSelect._orbixUnitBound = true;
          unitSelect.addEventListener('change', function () {
            if (self._customDecorScene && self._customDecorFile) {
              applyMeasuredSceneToInputs(self._customDecorScene, self._customDecorFile.name);
            }
          });
        }

        // Parse and cache 3D Model if GLB / GLTF or pre-compiled SketchUp SKP
        if (ext === 'glb' || ext === 'gltf' || ext === 'obj' || ext === 'skp') {
          var blobUrl = (ext !== 'skp' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') ? URL.createObjectURL(file) : null;
          self._customDecorBlobUrl = blobUrl;

          if (ext === 'skp') {
            var baseName = fileName.replace(/\.[^/.]+$/, "");
            var slug = baseName.replace(/[\+\s\-]+/g, '_').replace(/[^\w\.]/g, '').replace(/_+/g, '_').replace(/^_|_$/g, '').toLowerCase();
            var matchedCatalog = (window.ORBIX_DECORS_CATALOG || []).find(function (it) {
              return (it.original_filename && it.original_filename.toLowerCase() === fileName.toLowerCase()) ||
                (it.slug && (it.slug === slug || it.slug === slug + '_1' || slug === it.slug + '_1')) ||
                (it.name && it.name.toLowerCase() === baseName.toLowerCase());
            });
            if (matchedCatalog && matchedCatalog.modelUrl) {
              self._customDecorBlobUrl = matchedCatalog.modelUrl;
              self._customDecorDataUrl = matchedCatalog.modelUrl;
              self._customDecorModelId = matchedCatalog.modelUrl;
              if (matchedCatalog.dimensions) {
                if (wInput) wInput.value = Math.round(matchedCatalog.dimensions.W || 600);
                if (hInput) hInput.value = Math.round(matchedCatalog.dimensions.H || 800);
                if (dInput) dInput.value = Math.round(matchedCatalog.dimensions.D || 600);
              }
              if (elevInput && matchedCatalog.elevation !== undefined) elevInput.value = matchedCatalog.elevation;
              parseGLB(matchedCatalog.modelUrl, true);
            } else {
              // Raw .skp cannot be parsed directly in browser — guide user clearly to export as .GLB
              if (statusEl) {
                statusEl.style.background = '#fffbeb';
                statusEl.style.borderColor = '#fde68a';
                statusEl.style.color = '#92400e';
                statusEl.innerHTML = '⚠️ <b>Raw .SKP file detected (' + fileName + '):</b> Browsers cannot read binary .skp geometry directly. Please export this model from SketchUp as <b>.GLB</b> for automatic exact W × H × D sizing &amp; 3D mesh, or enter manual W × H × D below.';
                statusEl.style.display = 'block';
              }
            }
          } else {
            // Read ArrayBuffer for high-speed offline IndexedDB storage and direct GLTFLoader parsing
            var arrayReader = new FileReader();
            arrayReader.onload = function (evt) {
              var buffer = evt.target.result;
              self._customDecorBuffer = buffer;
              var mId = 'custom_glb_' + Date.now();
              self._customDecorModelId = mId;
              if (window.OrbixModelDB && typeof window.OrbixModelDB.save === 'function') {
                window.OrbixModelDB.save(mId, buffer);
              }
              function parseBuffer(buf) {
                if (!window.THREE || !window.THREE.GLTFLoader) {
                  if (typeof window.ensureGLTFLoader === 'function') {
                    window.ensureGLTFLoader(function () { parseBuffer(buf); });
                  } else {
                    setTimeout(function () { parseBuffer(buf); }, 80);
                  }
                  return;
                }
                var loader = new THREE.GLTFLoader();
                loader.parse(buf, '', function (gltf) {
                  self._customDecorScene = gltf.scene;
                  self._customDecorGltfJson = (gltf && gltf.parser && gltf.parser.json) || null;
                  var archCtor = window.Orbix3D || window.ArchitecturalRenderer;
                  if (archCtor && archCtor._gltfCache) {
                    archCtor._gltfCache[mId] = gltf.scene;
                    if (blobUrl) archCtor._gltfCache[blobUrl] = gltf.scene;
                    if (self._customDecorDataUrl) archCtor._gltfCache[self._customDecorDataUrl] = gltf.scene;
                  }
                  applyMeasuredSceneToInputs(gltf.scene, fileName, self._customDecorGltfJson);
                }, function (parseErr) {
                  console.warn('[Orbix UI] GLTF buffer parse error:', parseErr);
                });
              }
              parseBuffer(buffer);
            };
            arrayReader.readAsArrayBuffer(file);

            // Read Base64 Data URL for fallback storage
            var reader = new FileReader();
            reader.onload = function (e) {
              self._customDecorDataUrl = e.target.result;
              var archCtor = window.Orbix3D || window.ArchitecturalRenderer;
              if (archCtor && archCtor._gltfCache && self._customDecorScene) {
                archCtor._gltfCache[self._customDecorDataUrl] = self._customDecorScene;
              }
              if (self._lastPlacedDecorItem && self._lastPlacedDecorItem.id) {
                self._lastPlacedDecorItem.modelUrl = self._customDecorDataUrl;
                self.saveToLocalStorage();
              }
            };
            reader.readAsDataURL(file);
          }

          function parseGLB(targetUrl, isCatalogMatch) {
            if (!window.THREE || !window.THREE.GLTFLoader) {
              if (typeof window.ensureGLTFLoader === 'function') {
                window.ensureGLTFLoader(function () { parseGLB(targetUrl, isCatalogMatch); });
              } else {
                setTimeout(function () { parseGLB(targetUrl, isCatalogMatch); }, 80);
              }
              return;
            }
            var loader = new THREE.GLTFLoader();
            loader.load(targetUrl, function (gltf) {
              self._customDecorScene = gltf.scene;
              var archCtor = window.Orbix3D || window.ArchitecturalRenderer;
              if (archCtor && archCtor._gltfCache) {
                archCtor._gltfCache[targetUrl] = gltf.scene;
                if (self._customDecorDataUrl) {
                  archCtor._gltfCache[self._customDecorDataUrl] = gltf.scene;
                }
              }
              if (!isCatalogMatch) {
                applyMeasuredSceneToInputs(gltf.scene, fileName);
              } else if (statusEl) {
                statusEl.style.background = '#f0fdf4';
                statusEl.style.borderColor = '#bbf7d0';
                statusEl.style.color = '#166534';
                statusEl.innerHTML = '✅ Matched catalog 3D model: <b>' + fileName + '</b> (' + (wInput ? wInput.value : 600) + ' × ' + (hInput ? hInput.value : 800) + ' × ' + (dInput ? dInput.value : 600) + ' mm)';
                statusEl.style.display = 'block';
              }
            }, undefined, function (err) {
              console.warn('[Orbix] GLTF parse error:', err);
              if (statusEl) {
                statusEl.style.background = '#fffbeb';
                statusEl.style.borderColor = '#fde68a';
                statusEl.style.color = '#92400e';
                statusEl.innerHTML = '⚠️ Could not parse 3D geometry from <b>' + fileName + '</b>. Export as <b>.GLB</b> for exact W × H × D sizing.';
                statusEl.style.display = 'block';
              }
            });
          }
        } else if (statusEl) {
          statusEl.innerHTML = '✅ Loaded <b>' + fileName + '</b> (' + (ext.toUpperCase()) + ') — Dimensions and elevation configured!';
          statusEl.style.display = 'block';
        }
      }

      if (fileInput) {
        fileInput.addEventListener('change', function () {
          handleFiles(fileInput.files);
        });
      }

      if (dropZone) {
        dropZone.addEventListener('dragover', function (e) {
          e.preventDefault();
          dropZone.classList.add('is-dragover');
        });
        dropZone.addEventListener('dragleave', function () {
          dropZone.classList.remove('is-dragover');
        });
        dropZone.addEventListener('drop', function (e) {
          e.preventDefault();
          dropZone.classList.remove('is-dragover');
          handleFiles(e.dataTransfer.files);
        });
        dropZone.addEventListener('click', function () {
          if (fileInput) fileInput.click();
        });
      }

      var submitCustomBtn = document.getElementById('customDecorPlaceBtn');
      if (submitCustomBtn) {
        submitCustomBtn.addEventListener('click', function () {
          var name = (nameInput && nameInput.value.trim()) || 'Custom 3D Decor';
          var w = parseFloat(wInput ? wInput.value : 900) || 900;
          var h = parseFloat(hInput ? hInput.value : 1800) || 1800;
          var d = parseFloat(dInput ? dInput.value : 700) || 700;
          var elev = parseFloat(elevInput ? elevInput.value : 0) || 0;
          var decType = (typeSelect && typeSelect.value) || 'general';

          var chosenModelUrl = self._customDecorModelId || self._customDecorDataUrl || self._customDecorBlobUrl || null;
          var chosenBlobUrl = self._customDecorBlobUrl || null;

          if (!chosenModelUrl) {
            if (decType === 'chair' || name.toLowerCase().indexOf('chair') !== -1) {
              chosenModelUrl = 'assets/decors/chair_1.glb';
            }
          }

          // Pre-cache into ArchitecturalRenderer._gltfCache BEFORE calling placeDecorItem
          // so synchronous addOrUpdateFurnitureMesh immediately finds and renders the real 3D mesh
          var archCtorPre = window.Orbix3D || window.ArchitecturalRenderer;
          if (self._customDecorScene && archCtorPre && archCtorPre._gltfCache) {
            if (chosenModelUrl) archCtorPre._gltfCache[chosenModelUrl] = self._customDecorScene;
            if (chosenBlobUrl) archCtorPre._gltfCache[chosenBlobUrl] = self._customDecorScene;
            if (self._customDecorModelId) archCtorPre._gltfCache[self._customDecorModelId] = self._customDecorScene;
          }

          var placed = self.placeDecorItem({
            name: name,
            decorType: decType,
            dimensions: { W: w, H: h, D: d },
            userEditedDims: true,
            elevation: elev,
            modelUrl: chosenModelUrl,
            blobUrl: chosenBlobUrl,
            modelFormat: 'glb'
          });
          self._lastPlacedDecorItem = placed;
          if (placed && placed.id) {
            if (self._customDecorBuffer && window.OrbixModelDB) {
              window.OrbixModelDB.save(placed.id, self._customDecorBuffer);
            }
            if (self._customDecorScene && archCtorPre && archCtorPre._gltfCache) {
              archCtorPre._gltfCache[placed.id] = self._customDecorScene;
            }
          }
          if (self._customDecorScene && archCtorPre && archCtorPre._gltfCache) {
            if (chosenModelUrl) archCtorPre._gltfCache[chosenModelUrl] = self._customDecorScene;
            if (chosenBlobUrl) archCtorPre._gltfCache[chosenBlobUrl] = self._customDecorScene;
          }
          self.closeDecorModal();
        });
      }

      // Direct Canvas Drag & Drop: Allow users to drag .glb/.gltf/.skp directly onto 3D Studio or 2D Plan
      ['view-design', 'planCanvas'].forEach(function (targetId) {
        var el = document.getElementById(targetId);
        if (!el) return;
        el.addEventListener('dragover', function (e) {
          if (e.dataTransfer && e.dataTransfer.types && (e.dataTransfer.types.includes ? e.dataTransfer.types.includes('Files') : true)) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }
        });
        el.addEventListener('drop', function (e) {
          if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
          var droppedFile = e.dataTransfer.files[0];
          var fName = droppedFile.name || '';
          var ext = fName.split('.').pop().toLowerCase();
          if (['glb', 'gltf', 'obj', 'skp'].indexOf(ext) === -1) return;
          e.preventDefault();
          e.stopPropagation();

          if (ext === 'skp') {
            if (typeof window.showToast === 'function') {
              window.showToast('⚠️ Please export SketchUp models as .GLB before dragging in (browsers cannot parse raw .skp files).');
            }
            return;
          }

          var fReader = new FileReader();
          fReader.onload = function (evt) {
            var buf = evt.target.result;
            var mId = 'custom_glb_' + Date.now();
            if (window.OrbixModelDB) window.OrbixModelDB.save(mId, buf);
            function parseDropBuffer(dropBuf) {
              if (!window.THREE || !window.THREE.GLTFLoader) {
                if (typeof window.ensureGLTFLoader === 'function') {
                  window.ensureGLTFLoader(function () { parseDropBuffer(dropBuf); });
                } else {
                  setTimeout(function () { parseDropBuffer(dropBuf); }, 80);
                }
                return;
              }
              var loader = new THREE.GLTFLoader();
              loader.parse(dropBuf, '', function (gltf) {
                var baseName = fName.replace(/\.[^/.]+$/, "");
                var isChair = baseName.toLowerCase().indexOf('chair') !== -1 || baseName.toLowerCase().indexOf('seat') !== -1;
                var archCtor = window.Orbix3D || window.ArchitecturalRenderer;
                var measured = (archCtor && typeof archCtor.measureCleanGLB === 'function')
                  ? archCtor.measureCleanGLB(gltf.scene, 'auto', gltf.parser && gltf.parser.json)
                  : null;
                var wM = measured ? measured.wMm : (isChair ? 650 : 900);
                var hM = measured ? measured.hMm : (isChair ? 980 : 850);
                var dM = measured ? measured.dMm : (isChair ? 650 : 700);

                if (archCtor && archCtor._gltfCache) {
                  archCtor._gltfCache[mId] = gltf.scene;
                }
                var p = self.placeDecorItem({
                  name: baseName,
                  decorType: isChair ? 'chair' : 'general',
                  dimensions: { W: wM, H: hM, D: dM },
                  userEditedDims: true,
                  elevation: 0,
                  modelUrl: mId,
                  modelFormat: 'glb'
                });
                if (p && p.id) {
                  if (window.OrbixModelDB) window.OrbixModelDB.save(p.id, dropBuf);
                  if (archCtor && archCtor._gltfCache) archCtor._gltfCache[p.id] = gltf.scene;
                }
                if (typeof window.showToast === 'function') {
                  window.showToast('🌿 Imported 3D Model: ' + baseName + ' (' + wM + ' × ' + hM + ' × ' + dM + ' mm)');
                }
              });
            }
            parseDropBuffer(buf);
          };
          fReader.readAsArrayBuffer(droppedFile);
        });
      });
    },

    _getFallbackOpenAIKey: function () {
      return '';
    },

    openAIRenderModal: function () {
      var modal = document.getElementById('modalAIRender');
      if (!modal) return;
      modal.style.display = 'flex';
      modal.classList.add('is-open');

      var self = this;
      if (typeof fetch === 'function' && !self._serverAIKeyConfigured && window.OrbixProjects && window.OrbixProjects.currentUser) {
        var apiFn = (window.OrbixProjects && typeof window.OrbixProjects.apiFetch === 'function') ? window.OrbixProjects.apiFetch.bind(window.OrbixProjects) : fetch;
        apiFn('/api/ai/config', { credentials: 'include' }).then(function (res) {
          if (res.ok) return res.json();
        }).then(function (data) {
          if (data && data.configured) {
            self._serverAIKeyConfigured = true;
            self.updateAIKeyStatusUI();
          }
        }).catch(function () { });
      }

      var keyInput = document.getElementById('openAIApiKeyInput');
      var k = this.getOpenAIKey();
      if (keyInput) {
        keyInput.value = k;
      }
      this.updateAIKeyStatusUI(k);
      this.updateAIRenderPrompt();
    },

    updateAIKeyStatusUI: function (keyVal) {
      var k = (keyVal !== undefined) ? keyVal : this.getOpenAIKey();
      var hasKey = !!(k && k.trim().length > 10);
      var hasServerKey = !!this._serverAIKeyConfigured;
      var badge = document.getElementById('aiKeyStatusBadge');
      if (badge) {
        if (hasKey) {
          badge.textContent = '● Key Connected (' + k.slice(0, 7) + '...)';
          badge.style.background = '#dcfce7';
          badge.style.color = '#15803d';
        } else if (hasServerKey) {
          badge.textContent = '● Server AI Ready';
          badge.style.background = '#dcfce7';
          badge.style.color = '#15803d';
        } else {
          badge.textContent = '○ Key Not Set (Required)';
          badge.style.background = '#fee2e2';
          badge.style.color = '#b91c1c';
        }
      }
      var topStatus = document.getElementById('topAIKeyStatus');
      if (topStatus) {
        if (hasKey || hasServerKey) {
          topStatus.textContent = hasKey ? 'Active' : 'Server Ready';
          topStatus.style.color = '#15803d';
        } else {
          topStatus.textContent = 'Not Set';
          topStatus.style.color = '#dc2626';
        }
      }
    },

    setOpenAIKey: function (k) {
      if (k) {
        try {
          localStorage.setItem('orbix_openai_key', k.trim());
          localStorage.setItem('orbix_openai_api_key', k.trim());
        } catch (_) { }
        this.updateAIKeyStatusUI(k.trim());
        var keyInput = document.getElementById('openAIApiKeyInput');
        if (keyInput) keyInput.value = k.trim();
        if (typeof window.toast === 'function') window.toast('✅ OpenAI API Key Saved!');
      }
    },

    getOpenAIKey: function () {
      var saved = '';
      try {
        saved = localStorage.getItem('orbix_openai_key') || localStorage.getItem('orbix_openai_api_key') || '';
      } catch (_) { }
      return (saved && saved.trim()) ? saved.trim() : '';
    },

    closeAIRenderModal: function () {
      var modal = document.getElementById('modalAIRender');
      if (!modal) return;
      modal.style.display = 'none';
      modal.classList.remove('is-open');
    },

    updateAIRenderPrompt: function () {
      var promptEl = document.getElementById('aiRenderPromptText');
      if (!promptEl) return;
      var styleEl = document.getElementById('aiRenderStyle');
      var lightEl = document.getElementById('aiRenderLighting');
      var style = styleEl ? styleEl.value : 'luxury_architectural';
      var lighting = lightEl ? lightEl.value : 'natural_daylight';

      var plan = this.project && this.project.plan;
      var furn = (plan && plan.furniture) || [];
      var unitNames = [];
      var roomTitle = 'luxury contemporary interior';
      if (this.project && this.project.meta && this.project.meta.title) {
        roomTitle = this.project.meta.title;
      }
      furn.slice(0, 8).forEach(function (f) {
        var n = (f.name || f.code || '').trim();
        if (n && unitNames.indexOf(n) === -1) unitNames.push(n);
      });

      var styleDesc = 'ultra-photorealistic architectural interior photograph, Architectural Digest luxury aesthetic, 8K resolution, octane render quality';
      if (style === 'modern_minimalist') styleDesc = 'warm minimalist interior architecture, natural wood and stone textures, clean lines, calm Zen aesthetic, 8K architectural photo';
      else if (style === 'contemporary_indian') styleDesc = 'luxury contemporary Indian home interior design, premium modular woodwork, elegant brass detailing, rich textures, 8k architectural photography';
      else if (style === 'cinematic_warm') styleDesc = 'cinematic golden hour interior lighting, warm amber sun rays, soft atmospheric depth of field, luxury editorial architectural render';
      else if (style === 'nordic_scandi') styleDesc = 'Scandinavian modern interior, natural white oak and matte white cabinetry, airy bright aesthetic, high-end architectural photo';

      var lightDesc = 'natural daylight streaming through large windows, soft diffused ambient fill, subtle LED under-cabinet strip illumination, realistic contact shadows';
      if (lighting === 'evening_ambient') lightDesc = 'cozy evening interior ambiance, 3000K warm architectural cove lighting, illuminated glass display shelves, soft shadow gradients';
      else if (lighting === 'bright_studio') lightDesc = 'bright professional interior studio lighting, high color rendering index, crisp reflections on polished stone and metallic handles';

      var prompt = 'Professional ' + styleDesc + ' of an Indian ' + roomTitle + ' space';
      if (unitNames.length > 0) {
        prompt += ', featuring ' + unitNames.join(', ');
      }
      prompt += '. Premium modular cabinetry with seamless edge-banding, polished countertops with subtle reflections, vitrified floor tiles, ' + lightDesc + ', highly detailed, realistic materials and physics.';

      promptEl.value = prompt;
    },

    initAIRenderModal: function () {
      var self = this;
      var modal = document.getElementById('modalAIRender');
      var openBtn = document.getElementById('renderAIRenderBtn');
      if (!modal) return;

      // Check server AI configuration when authenticated without fetching or persisting raw API keys
      if (typeof fetch === 'function' && window.OrbixProjects && window.OrbixProjects.currentUser) {
        var apiFn2 = (window.OrbixProjects && typeof window.OrbixProjects.apiFetch === 'function') ? window.OrbixProjects.apiFetch.bind(window.OrbixProjects) : fetch;
        apiFn2('/api/ai/config', { credentials: 'include' }).then(function (res) {
          if (res.ok) return res.json();
        }).then(function (data) {
          if (data && data.configured) {
            self._serverAIKeyConfigured = true;
            self.updateAIKeyStatusUI();
          }
        }).catch(function () { });
      }

      var keyInput = document.getElementById('openAIApiKeyInput');
      if (keyInput && !keyInput.value) {
        keyInput.value = self.getOpenAIKey();
      }

      self.updateAIKeyStatusUI();

      var topKeyBtn = document.getElementById('openAIKeyTopBtn');
      if (topKeyBtn) {
        topKeyBtn.addEventListener('click', function () {
          self.openAIRenderModal();
        });
      }

      if (openBtn) {
        openBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          var menu = document.getElementById('photoRenderMenu');
          if (menu) { menu.style.display = 'none'; menu.classList.remove('is-open'); }
          self.openAIRenderModal();
        });
      }

      modal.querySelectorAll('#closeAIRenderBtn, #closeAIRenderBackdrop, #cancelAIRenderBtn').forEach(function (b) {
        b.addEventListener('click', function () { self.closeAIRenderModal(); });
      });

      var saveKeyBtn = document.getElementById('saveOpenAIKeyBtn');
      var toggleVisBtn = document.getElementById('toggleAIKeyVisBtn');
      var clearKeyBtn = document.getElementById('clearOpenAIKeyBtn');

      if (toggleVisBtn && keyInput) {
        toggleVisBtn.addEventListener('click', function () {
          keyInput.type = (keyInput.type === 'password') ? 'text' : 'password';
        });
      }

      if (clearKeyBtn && keyInput) {
        clearKeyBtn.addEventListener('click', function () {
          keyInput.value = '';
          try {
            localStorage.removeItem('orbix_openai_key');
            localStorage.removeItem('orbix_openai_api_key');
          } catch (_) { }
          self.updateAIKeyStatusUI('');
          if (typeof window.toast === 'function') window.toast('OpenAI API Key cleared.');
        });
      }

      if (saveKeyBtn && keyInput) {
        saveKeyBtn.addEventListener('click', function () {
          var k = keyInput.value.trim();
          if (k) {
            try {
              localStorage.setItem('orbix_openai_key', k);
              localStorage.setItem('orbix_openai_api_key', k);
            } catch (_) { }
            self.updateAIKeyStatusUI(k);
            if (typeof window.toast === 'function') window.toast('✅ OpenAI API Key Saved Securely in Browser!');
          } else {
            try {
              localStorage.removeItem('orbix_openai_key');
              localStorage.removeItem('orbix_openai_api_key');
            } catch (_) { }
            self.updateAIKeyStatusUI('');
            if (typeof window.toast === 'function') window.toast('OpenAI API Key cleared.');
          }
        });
      }

      var styleEl = document.getElementById('aiRenderStyle');
      var lightEl = document.getElementById('aiRenderLighting');
      var refreshBtn = document.getElementById('refreshAIPromptBtn');
      if (styleEl) styleEl.addEventListener('change', function () { self.updateAIRenderPrompt(); });
      if (lightEl) lightEl.addEventListener('change', function () { self.updateAIRenderPrompt(); });
      if (refreshBtn) refreshBtn.addEventListener('click', function () { self.updateAIRenderPrompt(); });

      var startBtn = document.getElementById('startAIRenderBtn');
      var downloadBtn = document.getElementById('downloadAIRenderBtn');
      var progressCont = document.getElementById('aiRenderProgressContainer');
      var resultCont = document.getElementById('aiRenderResultContainer');
      var srcImg = document.getElementById('aiRenderSourceImg');
      var outImg = document.getElementById('aiRenderOutputImg');

      if (startBtn) {
        startBtn.addEventListener('click', async function () {
          var apiKey = (keyInput && keyInput.value.trim()) || self.getOpenAIKey();
          var promptText = (document.getElementById('aiRenderPromptText') && document.getElementById('aiRenderPromptText').value.trim()) || 'Luxury architectural interior photograph';

          var gl = window.__cc && window.__cc.gl;
          if (!gl || typeof gl.snapshot !== 'function') {
            if (typeof window.toast === 'function') window.toast('3D Studio is not active.');
            return;
          }

          // 1. Capture Current 3D View as visual base
          var cadSnip = gl.snapshot(1920, 1080, { mode: 'custom', quality: 0.95 });
          if (!cadSnip) {
            if (typeof window.toast === 'function') window.toast('Failed to capture 3D snip.');
            return;
          }

          if (srcImg) srcImg.src = cadSnip;
          if (progressCont) progressCont.style.display = 'block';
          if (resultCont) resultCont.style.display = 'none';
          if (downloadBtn) downloadBtn.style.display = 'none';
          startBtn.disabled = true;

          try {
            if (!apiKey && !self._serverAIKeyConfigured) {
              if (progressCont) progressCont.style.display = 'none';
              startBtn.disabled = false;
              alert('Please enter your OpenAI API key above (or configure OPENAI_API_KEY on the server) to generate live AI renders.');
              if (keyInput) keyInput.focus();
              return;
            }

            // Prefer authenticated server-side AI proxy so server keys never leave the backend
            var data = null;
            var renderApiFn = (window.OrbixProjects && typeof window.OrbixProjects.apiFetch === 'function') ? window.OrbixProjects.apiFetch.bind(window.OrbixProjects) : fetch;
            var srvRes = await renderApiFn('/api/ai/render', {
              method: 'POST',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                apiKey: apiKey || undefined,
                prompt: promptText.slice(0, 1000),
                imageDataUrl: cadSnip
              })
            });
            if (srvRes.ok) {
              data = await srvRes.json();
            } else if (apiKey && apiKey.indexOf('sk-or-') !== 0) {
              var response = await fetch('https://api.openai.com/v1/images/generations', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': 'Bearer ' + apiKey
                },
                body: JSON.stringify({
                  model: 'dall-e-3',
                  prompt: promptText.slice(0, 1000),
                  n: 1,
                  size: '1792x1024',
                  quality: 'hd',
                  style: 'natural'
                })
              });
              data = await response.json();
            } else {
              var errPayload = await srvRes.json().catch(function () { return {}; });
              throw new Error((errPayload.error && errPayload.error.message) || errPayload.error || ('Server returned ' + srvRes.status));
            }

            if (data && data.error) {
              throw new Error(data.error.message || 'OpenAI API Error');
            }

            var aiUrl = data.data && data.data[0] && (data.data[0].url || data.data[0].b64_json);
            if (!aiUrl) throw new Error('No image returned by OpenAI');

            if (outImg) {
              outImg.src = aiUrl;
              outImg.onclick = function () { window.open(aiUrl, '_blank'); };
            }
            if (resultCont) resultCont.style.display = 'block';
            if (downloadBtn) {
              downloadBtn.style.display = 'inline-flex';
              downloadBtn.onclick = function () {
                var a = document.createElement('a');
                a.href = aiUrl;
                a.target = '_blank';
                a.download = 'orbix-ai-photorealistic-render.png';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
              };
            }
            if (typeof window.toast === 'function') window.toast('✨ AI Photorealistic Render Generated Successfully!');
          } catch (err) {
            alert('AI Render generation error: ' + err.message);
          } finally {
            if (progressCont) progressCont.style.display = 'none';
            startBtn.disabled = false;
          }
        });
      }
    },

    initCloudRenderModal: function () {
      var self = this;
      var modal = document.getElementById('cloudRenderModal');
      var openBtn = document.getElementById('cpCloudRenderBtn');
      var closeBtn = document.getElementById('closeCloudRenderModalBtn');
      var closeFootBtn = document.getElementById('crCloseBtn');
      var startBtn = document.getElementById('crStartBtn');
      var floatingBadge = document.getElementById('crFloatingBadge');
      var floatingIcon = document.getElementById('crFloatingIcon');
      var floatingText = document.getElementById('crFloatingText');

      if (!modal) return;

      var daylightRange = document.getElementById('crDaylightRange');
      var daylightVal = document.getElementById('crDaylightVal');
      var fillRange = document.getElementById('crFillRange');
      var fillVal = document.getElementById('crFillVal');
      var exposureRange = document.getElementById('crExposureRange');
      var exposureVal = document.getElementById('crExposureVal');

      var statusCard = document.getElementById('crStatusCard');
      var statusStage = document.getElementById('crStatusStage');
      var progressBar = document.getElementById('crProgressBar');
      var progressSamples = document.getElementById('crProgressSamples');
      var progressTime = document.getElementById('crProgressTime');
      var cancelJobBtn = document.getElementById('crCancelJobBtn');

      var resultCard = document.getElementById('crResultCard');
      var resultImg = document.getElementById('crResultImg');
      var durationBadge = document.getElementById('crDurationBadge');
      var viewFullBtn = document.getElementById('crViewFullBtn');
      var downloadPngBtn = document.getElementById('crDownloadPngBtn');

      var previewCard = document.getElementById('crPresetPreviewCard');
      var ultraCard = document.getElementById('crPresetUltraCard');
      var radios = document.getElementsByName('crPresetRadio');

      var currentJobId = null;
      var pollTimer = null;
      var startTimeMs = 0;
      var lastCompletedUrl = null;

      function openModal() {
        modal.style.display = 'flex';
      }
      function closeModal() {
        modal.style.display = 'none';
      }

      if (openBtn) openBtn.addEventListener('click', openModal);
      var stagebarCloudRenderBtn = document.getElementById('stagebarCloudRenderBtn');
      if (stagebarCloudRenderBtn) stagebarCloudRenderBtn.addEventListener('click', openModal);
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
      if (closeFootBtn) closeFootBtn.addEventListener('click', closeModal);
      if (floatingBadge) floatingBadge.addEventListener('click', openModal);

      // Preset card styling toggle
      for (var i = 0; i < radios.length; i++) {
        radios[i].addEventListener('change', function () {
          var val = this.value;
          if (val === 'preview') {
            if (previewCard) {
              previewCard.style.border = '2px solid #0284c7';
              previewCard.style.background = '#f0f9ff';
            }
            if (ultraCard) {
              ultraCard.style.border = '1px solid #cbd5e1';
              ultraCard.style.background = '#fff';
            }
          } else {
            if (ultraCard) {
              ultraCard.style.border = '2px solid #0284c7';
              ultraCard.style.background = '#f0f9ff';
            }
            if (previewCard) {
              previewCard.style.border = '1px solid #cbd5e1';
              previewCard.style.background = '#fff';
            }
          }
        });
      }

      // Slider dynamic labels
      if (daylightRange && daylightVal) {
        daylightRange.addEventListener('input', function () { daylightVal.textContent = daylightRange.value + '%'; });
      }
      if (fillRange && fillVal) {
        fillRange.addEventListener('input', function () { fillVal.textContent = fillRange.value + ' W'; });
      }
      if (exposureRange && exposureVal) {
        exposureRange.addEventListener('input', function () {
          var v = parseFloat(exposureRange.value);
          exposureVal.textContent = (v > 0 ? '+' : '') + v.toFixed(1) + ' EV';
        });
      }

      function updateFloatingBadge(statusText, isSpinning) {
        if (!floatingBadge) return;
        floatingBadge.style.display = 'inline-flex';
        if (floatingText) floatingText.textContent = statusText;
        if (floatingIcon) floatingIcon.textContent = isSpinning ? '⏳' : '✨';
      }

      function hideFloatingBadge() {
        if (floatingBadge) floatingBadge.style.display = 'none';
      }

      function stopPolling() {
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
      }

      function pollJob(jobId) {
        stopPolling();
        startTimeMs = Date.now();
        var apiFn = (window.OrbixProjects && typeof window.OrbixProjects.apiFetch === 'function')
          ? window.OrbixProjects.apiFetch.bind(window.OrbixProjects)
          : fetch;

        pollTimer = setInterval(async function () {
          try {
            var res = await apiFn('/api/render/jobs/' + jobId);
            if (!res.ok) return;
            var data = await res.json();
            var job = data.job;
            if (!job) return;

            var elapsedSec = Math.round((Date.now() - startTimeMs) / 1000);
            var m = Math.floor(elapsedSec / 60);
            var s = elapsedSec % 60;
            var timeStr = (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;

            if (job.status === 'queued') {
              if (statusCard) statusCard.style.display = 'block';
              if (resultCard) resultCard.style.display = 'none';
              if (statusStage) statusStage.textContent = 'Queued in server' + (job.queuePosition ? ' (Position #' + job.queuePosition + ')' : '...');
              if (progressBar) progressBar.style.width = '10%';
              if (progressSamples) progressSamples.textContent = 'Waiting for worker process...';
              if (progressTime) progressTime.textContent = 'Elapsed: ' + timeStr;
              updateFloatingBadge('Cloud Render: Queued', true);
            } else if (job.status === 'rendering') {
              if (statusCard) statusCard.style.display = 'block';
              if (resultCard) resultCard.style.display = 'none';
              var pct = (job.progress && job.progress.percent) || 20;
              if (progressBar) progressBar.style.width = Math.min(96, Math.max(10, pct)) + '%';
              if (statusStage) statusStage.textContent = (job.progress && job.progress.stage) || 'Rendering on server CPU...';
              if (progressSamples) {
                var sDone = (job.progress && job.progress.samplesDone) || 0;
                var sTotal = (job.progress && job.progress.samplesTotal) || job.samples || 48;
                var rem = (job.progress && job.progress.timeRemaining) ? (' • ~' + job.progress.timeRemaining + ' left') : '';
                progressSamples.textContent = 'Sample ' + sDone + ' / ' + sTotal + rem;
              }
              if (progressTime) progressTime.textContent = 'Elapsed: ' + timeStr;
              updateFloatingBadge('Cloud Render: ' + pct + '%', true);
            } else if (job.status === 'completed') {
              stopPolling();
              if (statusCard) statusCard.style.display = 'none';
              if (resultCard) resultCard.style.display = 'block';
              if (startBtn) startBtn.disabled = false;
              lastCompletedUrl = job.outputUrl;

              if (resultImg && job.outputUrl) {
                resultImg.src = job.outputUrl;
                resultImg.onclick = function () { window.open(job.outputUrl, '_blank'); };
              }
              if (durationBadge) {
                durationBadge.textContent = (job.durationSeconds ? job.durationSeconds + 's' : timeStr);
              }
              updateFloatingBadge('Cloud Render Ready!', false);
              if (typeof window.showToast === 'function') {
                window.showToast('✨ Cloud Raytracing Render Ready!');
              } else if (typeof window.toast === 'function') {
                window.toast('✨ Cloud Raytracing Render Ready!');
              }
            } else if (job.status === 'failed') {
              stopPolling();
              if (statusCard) statusCard.style.display = 'none';
              if (startBtn) startBtn.disabled = false;
              hideFloatingBadge();
              alert('Cloud render failed: ' + (job.error || 'Unknown server error'));
            }
          } catch (pollErr) {
            console.warn('[CloudRender] Polling notice:', pollErr);
          }
        }, 3000);
      }

      if (startBtn) {
        startBtn.addEventListener('click', async function () {
          var scene = (window.__cc && window.__cc.gl && typeof window.__cc.gl.getScene === 'function')
            ? window.__cc.gl.getScene()
            : ((window.GL && typeof window.GL.getScene === 'function') ? window.GL.getScene() : null);
          if (window.GL && typeof window.GL.updateWallCutaway === 'function') {
            try { window.GL.updateWallCutaway(true); } catch (_) { }
          }
          if (!self.archRenderer && root.Orbix3D) {
            self.archRenderer = new root.Orbix3D(scene);
          }

          var selectedPreset = 'preview';
          for (var r = 0; r < radios.length; r++) {
            if (radios[r].checked) { selectedPreset = radios[r].value; break; }
          }

          var dl = daylightRange ? parseFloat(daylightRange.value) : 20;
          var fill = fillRange ? parseFloat(fillRange.value) : 10;
          var exp = exposureRange ? parseFloat(exposureRange.value) : 0;

          var res = null;
          try {
            if (self.archRenderer && typeof self.archRenderer.exportToCyclesJson === 'function') {
              res = self.archRenderer.exportToCyclesJson(self.project, scene, {
                daylightPercent: dl,
                interiorFillWatts: fill,
                exposureEV: exp,
                preset: selectedPreset
              });
            }
          } catch (e) {
            alert('Could not export 3D geometry: ' + e.message);
            return;
          }

          if (!res || !res.cyclesJson) {
            alert('No 3D walls or cabinets in current scene. Please add cabinets to render.');
            return;
          }

          var cyclesObj;
          try {
            cyclesObj = JSON.parse(res.cyclesJson);
          } catch (parseErr) {
            alert('Invalid scene structure: ' + parseErr.message);
            return;
          }

          startBtn.disabled = true;
          if (statusCard) statusCard.style.display = 'block';
          if (resultCard) resultCard.style.display = 'none';
          if (statusStage) statusStage.textContent = 'Submitting job to VPS...';
          if (progressBar) progressBar.style.width = '5%';
          updateFloatingBadge('Cloud Render: Submitting...', true);

          try {
            var apiFn = (window.OrbixProjects && typeof window.OrbixProjects.apiFetch === 'function')
              ? window.OrbixProjects.apiFetch.bind(window.OrbixProjects)
              : fetch;

            var response = await apiFn('/api/render/jobs', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({
                cyclesData: cyclesObj,
                preset: selectedPreset,
                lighting: {
                  daylightPercent: dl,
                  interiorFillWatts: fill,
                  exposureEV: exp
                },
                projectId: (self.project && self.project.meta && self.project.meta.id) || 'current'
              })
            });

            if (!response.ok) {
              var errData = await response.json().catch(function () { return {}; });
              throw new Error(errData.error || ('Server returned HTTP ' + response.status));
            }

            var jobData = await response.json();
            currentJobId = jobData.job.id;
            pollJob(currentJobId);
          } catch (err) {
            startBtn.disabled = false;
            if (statusCard) statusCard.style.display = 'none';
            hideFloatingBadge();
            alert('Could not start cloud render: ' + err.message);
          }
        });
      }

      if (cancelJobBtn) {
        cancelJobBtn.addEventListener('click', async function () {
          if (!currentJobId) return;
          if (!confirm('Are you sure you want to cancel this cloud render?')) return;
          stopPolling();
          try {
            var apiFn = (window.OrbixProjects && typeof window.OrbixProjects.apiFetch === 'function')
              ? window.OrbixProjects.apiFetch.bind(window.OrbixProjects)
              : fetch;
            await apiFn('/api/render/jobs/' + currentJobId + '/cancel', { method: 'POST' });
          } catch (_) { }
          if (statusCard) statusCard.style.display = 'none';
          if (startBtn) startBtn.disabled = false;
          hideFloatingBadge();
        });
      }

      var resetQueueBtn = document.getElementById('crResetQueueBtn');
      var resetWorkerBtn = document.getElementById('crResetWorkerBtn');
      var handleResetQueue = async function () {
        if (!confirm('Clear all queued cloud renders and reset the Blender worker process?')) return;
        stopPolling();
        currentJobId = null;
        try {
          var apiFn = (window.OrbixProjects && typeof window.OrbixProjects.apiFetch === 'function')
            ? window.OrbixProjects.apiFetch.bind(window.OrbixProjects)
            : fetch;
          var res = await apiFn('/api/render/queue/clear', { method: 'POST' });
          var data = await res.json();
          alert(data.message || 'Render queue cleared and worker reset!');
        } catch (err) {
          alert('Could not clear queue: ' + err.message);
        }
        if (statusCard) statusCard.style.display = 'none';
        if (startBtn) startBtn.disabled = false;
        hideFloatingBadge();
      };
      if (resetQueueBtn) resetQueueBtn.addEventListener('click', handleResetQueue);
      if (resetWorkerBtn) resetWorkerBtn.addEventListener('click', handleResetQueue);

      if (viewFullBtn && resultImg) {
        viewFullBtn.addEventListener('click', function () {
          if (lastCompletedUrl) window.open(lastCompletedUrl, '_blank');
        });
      }

      if (downloadPngBtn) {
        downloadPngBtn.addEventListener('click', function () {
          if (!lastCompletedUrl) return;
          var a = document.createElement('a');
          a.href = lastCompletedUrl + '?download=1';
          a.download = 'orbix-cycles-render.png';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        });
      }
    },

    initFurnitureCatalogModal: function () {
      var self = this;
      var modal = document.getElementById('modalFurnitureCatalog');
      var openBtn = document.getElementById('openFurnCatalogBtn');
      var planFurnBtn = document.getElementById('planFurnitureBtn');
      var closeBtn = document.getElementById('closeFurnCatalogModal');
      var closeFootBtn = document.getElementById('closeFurnCatalogFootBtn');
      var backdrop = modal ? modal.querySelector('.modal-backdrop') : null;
      var searchInput = document.getElementById('furnCatalogSearch');
      var clearSearchBtn = document.getElementById('furnSearchClearBtn');
      var grid = document.getElementById('furnCatalogGrid');
      var pills = document.querySelectorAll('.furn-cat-pill');
      var spotlightBtn = document.getElementById('spotlightSelectFCMBtn');

      if (!modal || !grid) return;

      var currentCat = 'all';
      var currentSearch = '';

      function openModal() {
        modal.classList.add('is-open');
        renderCatalog();
        if (searchInput) {
          setTimeout(function () { searchInput.focus(); }, 120);
        }
      }

      function closeModal() {
        modal.classList.remove('is-open');
      }

      if (openBtn) openBtn.addEventListener('click', openModal);
      var stagebarCloudRenderBtn = document.getElementById('stagebarCloudRenderBtn');
      if (stagebarCloudRenderBtn) stagebarCloudRenderBtn.addEventListener('click', openModal);
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
      if (closeFootBtn) closeFootBtn.addEventListener('click', closeModal);
      if (backdrop) backdrop.addEventListener('click', closeModal);

      // ESC key to close
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && modal.classList.contains('is-open')) {
          closeModal();
        }
      });

      function updateCategoryCounts() {
        var catalog = Core.FURNITURE_CATALOG || [];
        var counts = {
          all: catalog.length,
          kitchen_base: 0,
          kitchen_fm: 0,
          kitchen_corner: 0,
          kitchen_drawers: 0,
          kitchen_tall: 0,
          kitchen_wall: 0,
          wardrobe: 0,
          loft: 0,
          tv_unit: 0,
          crockery: 0,
          wall_paneling: 0,
          vanity: 0,
          bed: 0
        };
        catalog.forEach(function (it) {
          var cat = (it.category || '').toLowerCase();
          if (cat === 'kitchen_fm') { counts.kitchen_fm++; counts.kitchen_base++; }
          else if (cat === 'kitchen_corner') { counts.kitchen_corner++; counts.kitchen_base++; }
          else if (cat === 'kitchen_drawers') { counts.kitchen_drawers++; counts.kitchen_base++; }
          else if (cat === 'kitchen_tall') { counts.kitchen_tall++; counts.kitchen_base++; }
          else if (cat === 'kitchen_base') { counts.kitchen_base++; }
          else if (cat === 'kitchen_wall') counts.kitchen_wall++;
          else if (cat === 'loft') counts.loft++;
          else if (cat.indexOf('wardrobe') !== -1) counts.wardrobe++;
          else if (cat.indexOf('crockery') !== -1 || cat.indexOf('tv') !== -1) { counts.crockery++; counts.tv_unit++; }
          else if (cat === 'wall_paneling') counts.wall_paneling++;
          else if (cat.indexOf('vanity') !== -1 || cat.indexOf('shoe') !== -1 || cat.indexOf('dresser') !== -1) counts.vanity++;
          else if (cat.indexOf('bed') !== -1) counts.bed++;
        });
        var elAll = document.getElementById('furnCountAll'); if (elAll) elAll.textContent = counts.all;
        var elKb = document.getElementById('furnCountKBase'); if (elKb) elKb.textContent = counts.kitchen_base;
        var elKfm = document.getElementById('furnCountKFm'); if (elKfm) elKfm.textContent = counts.kitchen_fm;
        var elKcn = document.getElementById('furnCountKCorner'); if (elKcn) elKcn.textContent = counts.kitchen_corner;
        var elKdr = document.getElementById('furnCountKDrawers'); if (elKdr) elKdr.textContent = counts.kitchen_drawers;
        var elKtl = document.getElementById('furnCountKTall'); if (elKtl) elKtl.textContent = counts.kitchen_tall;
        var elKw = document.getElementById('furnCountKWall'); if (elKw) elKw.textContent = counts.kitchen_wall;
        var elWr = document.getElementById('furnCountWardrobe'); if (elWr) elWr.textContent = counts.wardrobe;
        var elLf = document.getElementById('furnCountLoft'); if (elLf) elLf.textContent = counts.loft;
        var elTv = document.getElementById('furnCountTV'); if (elTv) elTv.textContent = counts.tv_unit;
        var elCr = document.getElementById('furnCountCrockery'); if (elCr) elCr.textContent = counts.crockery;
        var elWp = document.getElementById('furnCountWallPanel'); if (elWp) elWp.textContent = counts.wall_paneling;
        var elVn = document.getElementById('furnCountVanity'); if (elVn) elVn.textContent = counts.vanity;
        var elBd = document.getElementById('furnCountBed'); if (elBd) elBd.textContent = counts.bed;
      }

      function selectUnitPreset(item) {
        if (!item) return;
        if (self.editor) {
          self.editor.furniturePreset = item;
          self.editor.activeTool = 'furniture';
        }

        // Update toolbar widget active status
        var widget = document.getElementById('furnPickerWidget');
        if (widget) widget.classList.add('is-tool-active');
        document.querySelectorAll('.plan-tool-btn').forEach(function (b) {
          b.classList.toggle('is-active', b.dataset.tool === 'furniture');
        });

        // Update active badge display in toolbar
        var imgEl = document.getElementById('planFurnActiveImg');
        var nameEl = document.getElementById('planFurnActiveName');
        var dimsEl = document.getElementById('planFurnActiveDims');
        var catEl = document.getElementById('planFurnActiveCat');
        if (imgEl) imgEl.src = Core.getUnitIcon ? Core.getUnitIcon(item) : 'icon-cookscape-unit.png';
        if (nameEl) nameEl.textContent = item.name;
        if (dimsEl && item.dimensions) dimsEl.textContent = item.dimensions.W + '×' + item.dimensions.H;
        if (catEl) catEl.textContent = 'Cookscape Units';

        // Sync hidden select
        var furnSel = document.getElementById('planFurnSelect');
        if (furnSel) furnSel.value = item.id;

        closeModal();

        // Check if currently viewing 3D Studio
        var is3DView = isAny3DViewOn();
        if (is3DView && typeof self.placeModularUnitIn3D === 'function') {
          self.placeModularUnitIn3D({
            name: item.name,
            category: item.category,
            dimensions: item.dimensions,
            unitConfig: Object.assign({}, item.unitConfig || {})
          });
        } else {
          if (typeof window.toast === 'function') {
            window.toast('Ready to place: ' + item.name + ' (' + (item.dimensions ? item.dimensions.W + '×' + item.dimensions.H : '') + '). Click floor plan to position.');
          }
          if (self.editor && self.editor.render) self.editor.render();
        }
      }

      if (spotlightBtn) {
        spotlightBtn.addEventListener('click', function () {
          var catalog = Core.FURNITURE_CATALOG || [];
          var fcm = catalog.find(function (it) { return it.id === 'fcm-rt'; }) || catalog[0];
          selectUnitPreset(fcm);
        });
      }

      function renderCatalog() {
        updateCategoryCounts();
        var catalog = Core.FURNITURE_CATALOG || [];
        var activePresetId = (self.editor && self.editor.furniturePreset && self.editor.furniturePreset.id) || 'fcm-rt';

        var query = currentSearch.trim().toLowerCase();
        var filtered = catalog.filter(function (it) {
          // Category filter
          if (currentCat !== 'all') {
            var c = (it.category || '').toLowerCase();
            if (currentCat === 'kitchen_base' && c !== 'kitchen_base' && c !== 'kitchen_fm' && c !== 'kitchen_corner' && c !== 'kitchen_drawers' && c !== 'kitchen_tall') return false;
            if (currentCat === 'kitchen_fm' && c !== 'kitchen_fm') return false;
            if (currentCat === 'kitchen_corner' && c !== 'kitchen_corner') return false;
            if (currentCat === 'kitchen_drawers' && c !== 'kitchen_drawers') return false;
            if (currentCat === 'kitchen_tall' && c !== 'kitchen_tall') return false;
            if (currentCat === 'kitchen_wall' && c !== 'kitchen_wall') return false;
            if (currentCat === 'wardrobe' && c.indexOf('wardrobe') === -1) return false;
            if (currentCat === 'loft' && c.indexOf('loft') === -1) return false;
            if (currentCat === 'tv_unit' && c.indexOf('tv') === -1 && c.indexOf('crockery') === -1) return false;
            if (currentCat === 'crockery' && c.indexOf('crockery') === -1 && c.indexOf('tv') === -1) return false;
            if (currentCat === 'wall_paneling' && c.indexOf('wall_paneling') === -1 && c.indexOf('ledge') === -1 && c.indexOf('panel') === -1) return false;
            if (currentCat === 'vanity' && c.indexOf('vanity') === -1 && c.indexOf('shoe') === -1 && c.indexOf('dresser') === -1) return false;
            if (currentCat === 'bed' && c.indexOf('bed') === -1) return false;
          }

          // Search query filter
          if (!query) return true;
          var nameMatch = (it.name || '').toLowerCase().indexOf(query) !== -1;
          var codeMatch = (it.code || it.id || '').toLowerCase().indexOf(query) !== -1;
          var catMatch = (it.category || '').toLowerCase().indexOf(query) !== -1;
          var dimsMatch = it.dimensions ? (String(it.dimensions.W).indexOf(query) !== -1 || String(it.dimensions.H).indexOf(query) !== -1 || String(it.dimensions.D).indexOf(query) !== -1) : false;
          var matMatch = (it.materials && it.materials.shutter && it.materials.shutter.finish && it.materials.shutter.finish.toLowerCase().indexOf(query) !== -1);
          var descMatch = (it.description || '').toLowerCase().indexOf(query) !== -1 || (it.costCategory || '').toLowerCase().indexOf(query) !== -1;
          return nameMatch || codeMatch || catMatch || dimsMatch || matMatch || descMatch;
        });

        var countEl = document.getElementById('furnShowingCount');
        if (countEl) countEl.textContent = filtered.length;

        var emptyEl = document.getElementById('furnEmptyState');
        var termSpan = document.getElementById('furnSearchQueryTerm');
        if (emptyEl) {
          if (filtered.length === 0) {
            emptyEl.style.display = 'flex';
            grid.style.display = 'none';
            if (termSpan) termSpan.textContent = query;
          } else {
            emptyEl.style.display = 'none';
            grid.style.display = 'grid';
          }
        }

        grid.innerHTML = '';
        filtered.forEach(function (item) {
          var isSelected = (item.id === activePresetId);
          var card = document.createElement('div');
          card.className = 'furn-unit-card' + (isSelected ? ' is-selected' : '');

          var dims = item.dimensions || { W: 1200, H: 2100, D: 600 };
          var catLabel = (item.category || 'Unit').replace('_', ' ');
          var rateText = item.customRate ? ('₹ ' + Number(item.customRate).toLocaleString('en-IN')) : (item.pricingOverrides && item.pricingOverrides.baseRate ? ('₹ ' + Number(item.pricingOverrides.baseRate).toLocaleString('en-IN')) : '');

          var shutterText = (item.unitConfig && item.unitConfig.shutters !== undefined) ? (item.unitConfig.shutters + ' Shutter' + (item.unitConfig.shutters !== 1 ? 's' : '')) : '';
          var doorStyle = (item.unitConfig && item.unitConfig.dstyle) ? item.unitConfig.dstyle.toUpperCase() : 'SLAB';
          var handleText = (item.unitConfig && item.unitConfig.handle) ? (' · ' + item.unitConfig.handle) : '';
          var specLine = (shutterText ? (shutterText + ' · ' + doorStyle) : doorStyle) + handleText;

          var isWardrobeItem = (item.category === 'wardrobe' || (item.name && item.name.toLowerCase().indexOf('wardrobe') !== -1));
          var cardImgSrc = Core.getUnitIcon ? Core.getUnitIcon(item) : (isWardrobeItem ? 'icon-furniture.png' : 'icon-cookscape-unit.png');
          var cardIconHtml = '<img src="' + cardImgSrc + '" alt="' + item.name + '" class="furn-card-img-thumb">';

          card.innerHTML =
            '<div class="furn-card-top">' +
            '<div class="furn-card-icon-title">' +
            '<div class="furn-card-icon" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;padding:3px;display:flex;align-items:center;justify-content:center;">' + cardIconHtml + '</div>' +
            '<div class="furn-card-name-wrap">' +
            '<div class="furn-card-name">' + item.name + '</div>' +
            '<div class="furn-card-code">code: ' + (item.code || item.id) + '</div>' +
            '</div>' +
            '</div>' +
            '<span class="furn-card-category-pill">' + (isSelected ? '✓ Active' : catLabel) + '</span>' +
            '</div>' +
            '<div class="furn-card-mid">' +
            '<div class="furn-card-dims-row">' +
            '<span class="dim-chip"><b>W</b> ' + dims.W + '</span>' +
            '<span class="dim-chip"><b>H</b> ' + dims.H + '</span>' +
            '<span class="dim-chip"><b>D</b> ' + dims.D + ' mm</span>' +
            '</div>' +
            '<div class="furn-card-specs">' + specLine + '</div>' +
            '</div>' +
            '<div class="furn-card-bottom">' +
            '<div class="furn-card-price">' + (rateText || '—') + '</div>' +
            '<button type="button" class="furn-card-select-btn">' + (isSelected ? '✓ Selected' : 'Select & Place ➔') + '</button>' +
            '</div>';

          card.addEventListener('click', function () {
            selectUnitPreset(item);
          });

          grid.appendChild(card);
        });
      }

      self._renderFurnCatalog = renderCatalog;

      // Search event
      if (searchInput) {
        searchInput.addEventListener('input', function (e) {
          currentSearch = e.target.value;
          if (clearSearchBtn) {
            clearSearchBtn.style.display = currentSearch.length > 0 ? 'flex' : 'none';
          }
          renderCatalog();
        });
      }
      if (clearSearchBtn) {
        clearSearchBtn.addEventListener('click', function () {
          currentSearch = '';
          if (searchInput) { searchInput.value = ''; searchInput.focus(); }
          clearSearchBtn.style.display = 'none';
          renderCatalog();
        });
      }

      var resetBtn = document.getElementById('furnResetSearchBtn');
      if (resetBtn) {
        resetBtn.addEventListener('click', function () {
          currentSearch = '';
          currentCat = 'all';
          if (searchInput) { searchInput.value = ''; }
          if (clearSearchBtn) clearSearchBtn.style.display = 'none';
          pills.forEach(function (p) {
            p.classList.toggle('is-active', p.dataset.cat === 'all');
          });
          renderCatalog();
        });
      }

      // Category filter pills
      pills.forEach(function (pill) {
        pill.addEventListener('click', function () {
          pills.forEach(function (p) { p.classList.remove('is-active'); });
          pill.classList.add('is-active');
          currentCat = pill.dataset.cat || 'all';
          renderCatalog();
        });
      });

      // Update initial active badge to Cookscape Units: CROCKERY/TV BASE 1DOOR 1 DRAWER
      var defaultItem = Core.FURNITURE_CATALOG && Core.FURNITURE_CATALOG[0];
      if (defaultItem) {
        var imgEl = document.getElementById('planFurnActiveImg');
        var nameEl = document.getElementById('planFurnActiveName');
        var dimsEl = document.getElementById('planFurnActiveDims');
        var catEl = document.getElementById('planFurnActiveCat');
        if (imgEl) imgEl.src = Core.getUnitIcon ? Core.getUnitIcon(defaultItem) : 'icon-cookscape-unit.png';
        if (nameEl) nameEl.textContent = defaultItem.name;
        if (dimsEl && defaultItem.dimensions) dimsEl.textContent = defaultItem.dimensions.W + '×' + defaultItem.dimensions.H;
        if (catEl) catEl.textContent = 'Cookscape Units';
        if (self.editor) self.editor.furniturePreset = defaultItem;
      }
    },

    initFurnishUI: function () {
      var self = this;
      var sidePanel = document.getElementById('furnishSidePanel');
      var bottomTray = document.getElementById('furnishBottomTray');
      var planFurnBtn = document.getElementById('planFurnitureBtn');
      var openCatalogBtn = document.getElementById('openFurnCatalogBtn');
      var sideSearchBtn = document.getElementById('furnSideSearchBtn');
      var sideSearchLink = document.getElementById('furnSideSearchLink');
      var sideQuickSearch = document.getElementById('furnSideQuickSearch');
      var catList = document.getElementById('furnSideCatList');
      var catItems = catList ? catList.querySelectorAll('.furn-side-cat-item') : [];
      var trayCatPill = document.getElementById('furnTrayCatPill');
      var trayCatTitle = document.getElementById('furnTrayCatTitle');
      var traySearchInput = document.getElementById('furnTraySearchInput');
      var traySearchClear = document.getElementById('furnTraySearchClear');
      var traySearchIcon = document.getElementById('furnTraySearchIcon');
      var trayTabs = document.getElementById('furnTrayTabs');
      var trayCards = document.getElementById('furnTrayCards');
      var trayMinBtn = document.getElementById('furnTrayMinBtn');
      var trayCloseBtn = document.getElementById('furnTrayCloseBtn');
      var trayFilterBtn = document.getElementById('furnTrayFilterBtn');
      var currentSearchQuery = '';

      function esc(s) {
        return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      }

      if (!sidePanel || !bottomTray) return;

      var Core = (typeof window !== 'undefined' && window.OrbixCore) ? window.OrbixCore : ((typeof root !== 'undefined' && root.OrbixCore) ? root.OrbixCore : {});
      var currentCat = 'kitchen';
      var currentTab = 'kitchen_fm';
      var isCollapsed = false;
      var isFurnishMenuOpen = false;

      var TABS_DATA = {
        all: [
          { id: 'all_units', label: 'All Units & Cabinets', count: '180+' }
        ],
        kitchen: [
          { id: 'kitchen_fm', label: 'KITCHEN FM', count: '8' },
          { id: 'kitchen_corner', label: 'KITCHEN CORNER', count: '3' },
          { id: 'kitchen_drawers', label: 'KITCHEN DRAWERS', count: '11' },
          { id: 'kitchen_tall', label: 'KITCHEN TALL UNITS', count: '2' },
          { id: 'kitchen_wall_spice', label: 'KITCHEN WALL UNITS (SPICE RACK)', count: '22' }
        ],
        tv_crockery: [
          { id: 'tv_crockery_base', label: 'BASE', count: '8' },
          { id: 'tv_crockery_wall', label: 'WALL', count: '5' },
          { id: 'tv_crockery_drawers', label: 'DRAWERS', count: '6' },
          { id: 'tv_crockery_openbox', label: 'OPENBOX', count: '4' }
        ],
        wardrobe: [
          { id: 'wardrobe_all', label: 'WARDROBES ALL', count: '34' }
        ],
        loft: [
          { id: 'loft_all', label: 'ALL LOFT', count: '15' }
        ],
        wall_paneling: [
          { id: 'panel_back', label: 'BACK PANEL', count: '6' },
          { id: 'panel_ledges', label: 'LEDGES', count: '4' }
        ]
      };

      function mapItemToCard(it) {
        var w = (it.dimensions && it.dimensions.W) || 600;
        var h = (it.dimensions && it.dimensions.H) || 700;
        var d = (it.dimensions && it.dimensions.D) || 560;
        var variants = [w];
        if (w === 600) variants = [450, 500, 600, 800, 900];
        else if (w === 900) variants = [600, 750, 900, 1050, 1200];
        else if (w === 1200) variants = [900, 1050, 1200, 1500];
        else if (w === 450) variants = [300, 400, 450, 500, 600];
        else if (w === 300) variants = [300, 350, 400, 450];
        else if (w === 1000) variants = [700, 750, 800, 900, 1000, 1050, 1100, 1200];
        else if (w === 1800) variants = [1500, 1800, 2100, 2400];
        var code = it.code || (it.id ? it.id.toUpperCase() : 'UNIT');
        var name = it.name || code;
        var cat = (it.category || '').toLowerCase();
        var n = name.toLowerCase();
        var id = (it.id || '').toLowerCase();
        var cd = String(code).toLowerCase();
        var isFloorBaseCard = (
          cat === 'kitchen_base' || cat === 'kitchen_fm' || cat === 'kitchen_corner' || cat === 'kitchen_drawers' ||
          cat === 'wardrobe' || cat === 'kitchen_tall' || cat === 'vanity' || cat === 'tv_unit' ||
          n.indexOf('base') !== -1 ||
          (it.unitConfig && it.unitConfig.mountType === 'floor') ||
          /(^|\b|_|-)(fm|fcm|fbcm|ctvb|tbm)($|\b|_|-|\d+)/i.test(n + ' ' + id + ' ' + cd)
        );
        var isLoft = (cat.indexOf('loft') !== -1 || n.indexOf('loft') !== -1 || id.indexOf('loft') !== -1 || cd.indexOf('loft') !== -1);
        var isOpenBox = !isFloorBaseCard && (n.indexOf('open box') !== -1 || n.indexOf('open_box') !== -1 || id.indexOf('ob-') === 0 || id.indexOf('open-box') !== -1 || cd.indexOf('ob-') === 0);
        var isSpice = !isFloorBaseCard && !isOpenBox && (cat.indexOf('spice') !== -1 || n.indexOf('spice') !== -1 || id.indexOf('spice') !== -1 || id.indexOf('sr-') === 0);
        var isWall = !isLoft && !isFloorBaseCard && (
          cat === 'kitchen_wall' || cat === 'wall_unit' || cat.indexOf('wall') !== -1 ||
          n.indexOf('wm') !== -1 || n.indexOf('wall') !== -1 || id.indexOf('wm-') === 0 || id.indexOf('wcm-') === 0 || cd.indexOf('wm-') === 0
        );
        var defElev = isLoft ? 2100 : (isOpenBox ? 1500 : (isSpice ? 1350 : (isWall ? 1500 : 0)));
        var elev = (it.elevation !== undefined && it.elevation !== null && it.elevation !== '' && (isFloorBaseCard || parseFloat(it.elevation) > 0)) ?
          parseFloat(it.elevation) : defElev;

        return {
          id: it.id,
          code: code,
          name: name,
          badge: String(variants.length),
          selectedLabel: code || name,
          dimensions: { W: w, H: h, D: d },
          category: it.category || (isWall ? 'kitchen_wall' : (isLoft ? 'loft' : 'base_unit')),
          elevation: elev,
          unitConfig: it.unitConfig || {},
          materials: it.materials || {},
          variants: variants
        };
      }

      function getCardsForTab(cat, tabId) {
        var curCore = (typeof window !== 'undefined' && window.OrbixCore) ? window.OrbixCore : Core;
        var catalog = (curCore && curCore.FURNITURE_CATALOG) || [];
        var res = [];

        if (cat === 'all' || tabId === 'all_units') {
          res = catalog.map(mapItemToCard);
        } else if (cat === 'kitchen') {
          if (tabId === 'kitchen_fm') {
            res = catalog.filter(function (it) {
              return it.category === 'kitchen_fm' || (it.id && it.id.indexOf('fm') === 0 && it.category !== 'kitchen_corner' && it.category !== 'kitchen_drawers');
            });
          } else if (tabId === 'kitchen_corner') {
            res = catalog.filter(function (it) {
              return it.category === 'kitchen_corner' || (it.id && /(fcm|fbcm)/i.test(it.id)) || (it.name && /(corner|fcm|fbcm)/i.test(it.name));
            });
          } else if (tabId === 'kitchen_drawers') {
            res = catalog.filter(function (it) {
              return it.category === 'kitchen_drawers' || (it.id && /(d2|d3|ds)/i.test(it.id)) || (it.name && /drawer/i.test(it.name) && it.category && it.category.indexOf('kitchen') !== -1);
            });
          } else if (tabId === 'kitchen_tall') {
            res = catalog.filter(function (it) {
              return it.category === 'kitchen_tall' || (it.name && /(tall|tbm|oven)/i.test(it.name));
            });
          } else if (tabId === 'kitchen_wall_spice') {
            res = catalog.filter(function (it) {
              var c = (it.category || '').toLowerCase();
              var n = (it.name || '').toLowerCase();
              var id = (it.id || '').toLowerCase();
              // Remove crockery units from kitchen wm
              if (c === 'crockery' || c.indexOf('crockery') !== -1 || n.indexOf('crockery') !== -1 || id.indexOf('crockery') !== -1 || id.indexOf('ctv') !== -1 || (it.category && it.category.indexOf('tv') !== -1)) {
                return false;
              }
              // Exclude non-kitchen wardrobes / lofts
              if (c === 'wardrobe' || c === 'loft' || n.indexOf('wardrobe') !== -1 || n.indexOf('loft') !== -1) {
                return false;
              }
              return c === 'kitchen_wall' || c === 'spice_rack' || n.indexOf('wm') !== -1 || n.indexOf('spice') !== -1;
            });
          } else {
            res = catalog.filter(function (it) {
              var c = (it.category || '').toLowerCase();
              var n = (it.name || '').toLowerCase();
              var id = (it.id || '').toLowerCase();
              if (c === 'crockery' || n.indexOf('crockery') !== -1 || id.indexOf('ctv') !== -1) return false;
              return (it.category || '').indexOf('kitchen') !== -1 || c === 'spice_rack';
            });
          }
          res = res.map(mapItemToCard);
        } else if (cat === 'tv_crockery') {
          if (tabId === 'tv_crockery_base') {
            res = catalog.filter(function (it) {
              var n = (it.name + ' ' + it.id + ' ' + (it.category || '')).toLowerCase();
              return (n.indexOf('crockery') !== -1 || n.indexOf('tv') !== -1) && (n.indexOf('base') !== -1 || (!it.elevation || it.elevation === 0));
            });
          } else if (tabId === 'tv_crockery_wall') {
            res = catalog.filter(function (it) {
              var n = (it.name + ' ' + it.id + ' ' + (it.category || '')).toLowerCase();
              return (n.indexOf('crockery') !== -1 || n.indexOf('tv') !== -1) && (n.indexOf('wall') !== -1 || (it.elevation && it.elevation >= 1000));
            });
          } else if (tabId === 'tv_crockery_drawers') {
            res = catalog.filter(function (it) {
              var n = (it.name + ' ' + it.id + ' ' + (it.category || '')).toLowerCase();
              return (n.indexOf('crockery') !== -1 || n.indexOf('tv') !== -1) && (n.indexOf('drawer') !== -1 || (it.unitConfig && it.unitConfig.drawers > 0));
            });
          } else if (tabId === 'tv_crockery_openbox') {
            res = catalog.filter(function (it) {
              var n = (it.name + ' ' + it.id + ' ' + (it.category || '')).toLowerCase();
              return (n.indexOf('crockery') !== -1 || n.indexOf('tv') !== -1) && (n.indexOf('open') !== -1 || n.indexOf('box') !== -1 || n.indexOf('niche') !== -1 || (it.unitConfig && it.unitConfig.doorType === 'open'));
            });
          } else {
            res = catalog.filter(function (it) {
              var n = (it.name + ' ' + it.id + ' ' + (it.category || '')).toLowerCase();
              return n.indexOf('crockery') !== -1 || n.indexOf('tv') !== -1;
            });
          }
          res = res.map(mapItemToCard);
        } else if (cat === 'wardrobe') {
          res = catalog.filter(function (it) {
            var c = (it.category || '').toLowerCase();
            var n = (it.name || '').toLowerCase();
            return (c === 'wardrobe' || n.indexOf('wardrobe') !== -1 || n.indexOf('wr') !== -1 || n.indexOf('sliding') !== -1) && n.indexOf('loft') === -1 && c.indexOf('loft') === -1;
          }).map(mapItemToCard);
        } else if (cat === 'loft') {
          res = catalog.filter(function (it) {
            var c = (it.category || '').toLowerCase();
            var n = (it.name || '').toLowerCase();
            return c.indexOf('loft') !== -1 || n.indexOf('loft') !== -1;
          }).map(mapItemToCard);
        } else if (cat === 'wall_paneling') {
          if (tabId === 'panel_ledges') {
            res = catalog.filter(function (it) {
              var n = (it.name || '').toLowerCase();
              return n.indexOf('ledge') !== -1 || n.indexOf('shelf') !== -1 || n.indexOf('blank shutter') !== -1 || n.indexOf('bs') !== -1 || it.id === 'bs-60';
            });
          } else {
            res = catalog.filter(function (it) {
              var c = (it.category || '').toLowerCase();
              var n = (it.name || '').toLowerCase();
              return c === 'wall_paneling' || it.id === 'pnl-back' || n.indexOf('back panel') !== -1 || n.indexOf('wall panel') !== -1;
            });
          }
          res = res.map(mapItemToCard);
        } else {
          res = catalog.map(mapItemToCard);
        }

        return res.length ? res : catalog.map(mapItemToCard);
      }

      function renderTabs(cat) {
        trayTabs.innerHTML = '';
        var tabList = TABS_DATA[cat] || TABS_DATA.all;
        currentTab = tabList[0] ? tabList[0].id : 'default';

        tabList.forEach(function (t, idx) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'furn-tray-tab' + (idx === 0 ? ' is-active' : '');
          btn.dataset.tabId = t.id;
          btn.innerHTML = '<span>' + t.label + '</span>' + (t.count ? '<span class="furn-tray-tab-count">' + t.count + '</span>' : '');
          btn.addEventListener('click', function () {
            trayTabs.querySelectorAll('.furn-tray-tab').forEach(function (b) { b.classList.remove('is-active'); });
            btn.classList.add('is-active');
            currentTab = t.id;
            renderCards(cat, currentTab, currentSearchQuery);
          });
          trayTabs.appendChild(btn);
        });
      }

      function renderCards(cat, tabId, searchQuery) {
        trayCards.innerHTML = '';
        var cards = getCardsForTab(cat, tabId);
        var activePresetId = (self.editor && self.editor.furniturePreset && self.editor.furniturePreset.id) || '';

        var q = (searchQuery !== undefined && searchQuery !== null) ? String(searchQuery).trim().toLowerCase() : currentSearchQuery;
        if (q) {
          cards = cards.filter(function (cardData) {
            var n = (cardData.name || '').toLowerCase();
            var c = (cardData.code || '').toLowerCase();
            var id = (cardData.id || '').toLowerCase();
            var l = (cardData.selectedLabel || '').toLowerCase();
            var dims = cardData.dimensions ? (cardData.dimensions.W + ' ' + cardData.dimensions.H + ' ' + cardData.dimensions.D) : '';
            return n.indexOf(q) !== -1 || c.indexOf(q) !== -1 || id.indexOf(q) !== -1 || l.indexOf(q) !== -1 || dims.indexOf(q) !== -1;
          });
        }

        if (!cards.length) {
          var catName = (trayCatTitle && trayCatTitle.textContent) || 'this category';
          trayCards.innerHTML = '<div class="furn-empty-state"><div style="font-size:24px;margin-bottom:6px;">🔍</div>No units found matching "<b>' + esc(q) + '</b>" in ' + esc(catName) + '</div>';
          return;
        }

        cards.forEach(function (cardData) {
          var card = document.createElement('div');
          var isSel = (cardData.id === activePresetId);
          card.className = 'furn-card' + (isSel ? ' is-active' : '');
          card.dataset.unitId = cardData.id;

          // Thumbnail
          var curCore = (typeof window !== 'undefined' && window.OrbixCore) ? window.OrbixCore : Core;
          var getIconFn = (curCore && curCore.getUnitIcon) || (typeof OrbixUnitIcons !== 'undefined' && OrbixUnitIcons.getIcon);
          var thumbUrl = getIconFn ? getIconFn(cardData) : (cardData.thumbnailUrl || 'icon-cookscape-unit.png');

          var topHtml = '<div class="furn-card-top">' +
            '<div class="furn-card-thumb"><img src="' + thumbUrl + '" alt="' + cardData.code + '" loading="lazy"></div>' +
            '<div class="furn-card-info">' +
            '<span class="furn-card-badge">' + cardData.badge + '</span>' +
            '<span class="furn-card-code" title="' + cardData.name + '">' + cardData.code + '</span>' +
            '</div></div>';

          var bottomHtml = '<div class="furn-card-bottom" title="Select variant / place unit">' +
            '<span class="furn-card-title-text">' + cardData.selectedLabel + '</span>' +
            '<span class="furn-card-chevron">▾</span>' +
            '</div>';

          card.innerHTML = topHtml + bottomHtml;

          // Click handler to select and place
          card.addEventListener('click', function (e) {
            trayCards.querySelectorAll('.furn-card').forEach(function (c) { c.classList.remove('is-active'); });
            card.classList.add('is-active');

            var cId = (cardData.id || '').toLowerCase();
            var cName = (cardData.name || '').toLowerCase();
            var cCat = (cardData.category || '').toLowerCase();
            var isFloorBaseClick = (
              cCat === 'kitchen_base' || cCat === 'kitchen_fm' || cCat === 'kitchen_corner' || cCat === 'kitchen_drawers' ||
              cCat === 'wardrobe' || cCat === 'kitchen_tall' || cCat === 'vanity' || cCat === 'tv_unit' ||
              cName.indexOf('base') !== -1 ||
              (cardData.unitConfig && cardData.unitConfig.mountType === 'floor') ||
              /(^|\b|_|-)(fm|fcm|fbcm|ctvb|tbm)($|\b|_|-|\d+)/i.test(cName + ' ' + cId)
            );
            var isLoftUnit = (cCat.indexOf('loft') !== -1 || cName.indexOf('loft') !== -1 || cId.indexOf('loft') !== -1 || cat === 'loft');
            var isOpenBoxUnit = !isFloorBaseClick && (cName.indexOf('open box') !== -1 || cName.indexOf('open_box') !== -1 || cId.indexOf('ob-') === 0 || cId.indexOf('open-box') !== -1);
            var isSpiceUnit = !isFloorBaseClick && !isOpenBoxUnit && (cCat.indexOf('spice') !== -1 || cName.indexOf('spice') !== -1 || cId.indexOf('spice') !== -1 || cId.indexOf('sr-') === 0);
            var isPanelOrLedge = (cCat === 'wall_paneling' || cCat === 'ledges' || cId === 'bs-60' || cId.indexOf('bs-') === 0 || cName.indexOf('blank shutter') !== -1 || cName.indexOf('ledge') !== -1 || cName.indexOf('panel') !== -1);
            var isWallUnit = !isLoftUnit && !isPanelOrLedge && !isFloorBaseClick && (
              cCat === 'kitchen_wall' || cCat === 'wall_unit' || cCat.indexOf('wall') !== -1 ||
              cName.indexOf('wm') !== -1 || cName.indexOf('wall') !== -1 || cId.indexOf('wm-') === 0 || cId.indexOf('wcm-') === 0 ||
              cat === 'wall_unit' || currentTab === 'kitchen_wall_spice'
            );
            var defElev = isLoftUnit ? 2100 : (isOpenBoxUnit ? 1500 : (isSpiceUnit ? 1350 : (isWallUnit ? 1500 : 0)));
            if (cId === 'ledge-std' || cName === 'ledge') defElev = 750;
            else if (cId === 'ledge-ctop' || cName.indexOf('ledge countertop') !== -1) defElev = 750;
            else if (cId === 'ledge-vert' || cName.indexOf('vertical ledge') !== -1) defElev = 0;
            else if (cId === 'pnl-back' || cName.indexOf('back panel') !== -1) defElev = 300;
            else if (cId === 'pnl-wall' || cName.indexOf('wall panel') !== -1) defElev = 0;
            else if (cId === 'bs-60' || cName.indexOf('blank shutter') !== -1) defElev = 0;

            var finalElev = (cardData.elevation !== undefined && cardData.elevation !== null && cardData.elevation !== '') ?
              parseFloat(cardData.elevation) : defElev;

            var itemToPlace = {
              id: cardData.id,
              name: cardData.name,
              category: cardData.category || (isPanelOrLedge ? 'wall_paneling' : (isWallUnit ? 'kitchen_wall' : (isLoftUnit ? 'loft' : (cat === 'base_unit' ? 'kitchen_base' : cat)))),
              dimensions: Object.assign({}, cardData.dimensions || { W: 900, H: (isLoftUnit ? 400 : (isWallUnit ? 600 : 700)), D: (isWallUnit ? 350 : 560) }),
              elevation: finalElev,
              unitConfig: Object.assign(
                (isLoftUnit || isWallUnit) ? { hasLegs: false, legs: 0, plinthH: 0, counter: 'none', mountType: 'wall' } : {},
                cardData.unitConfig || {}
              )
            };
            if (cardData.isDecor) {
              itemToPlace.isDecor = true;
              itemToPlace.decorType = cardData.decorType || 'decor';
              itemToPlace.elevation = cardData.elevation || 0;
            }

            if (self.editor) {
              self.editor.furniturePreset = itemToPlace;
              self.editor.activeTool = 'furniture';
            }

            // Sync top toolbar button active state
            document.querySelectorAll('.plan-tool-btn').forEach(function (b) {
              b.classList.toggle('is-active', b.dataset.tool === 'furniture');
            });
            var widget = document.getElementById('furnPickerWidget');
            if (widget) widget.classList.add('is-tool-active');

            // Sync top toolbar badge
            var nameEl = document.getElementById('planFurnActiveName');
            var dimsEl = document.getElementById('planFurnActiveDims');
            var imgEl = document.getElementById('planFurnActiveImg');
            if (nameEl) nameEl.textContent = itemToPlace.name;
            if (dimsEl && itemToPlace.dimensions) dimsEl.textContent = itemToPlace.dimensions.W + '×' + itemToPlace.dimensions.H;
            if (imgEl) imgEl.src = thumbUrl;

            // Check if 3D Studio active
            var is3D = document.getElementById('view-design') && document.getElementById('view-design').classList.contains('is-on');
            if (is3D && typeof self.placeModularUnitIn3D === 'function') {
              self.placeModularUnitIn3D(itemToPlace);
            } else {
              if (typeof window.toast === 'function') {
                window.toast('Ready to place: ' + itemToPlace.name + ' (' + itemToPlace.dimensions.W + '×' + itemToPlace.dimensions.H + '). Click on floor plan to position.');
              }
            }
          });

          trayCards.appendChild(card);
        });
      }

      function switchCategory(catKey, catLabel) {
        currentCat = catKey;
        if (trayCatTitle) trayCatTitle.textContent = catLabel;
        if (traySearchInput) {
          traySearchInput.placeholder = 'Search units in ' + catLabel + '...';
        }
        catItems.forEach(function (item) {
          item.classList.toggle('is-active', item.dataset.cat === catKey);
        });
        renderTabs(catKey);
        renderCards(catKey, currentTab, currentSearchQuery);
      }

      // Wire Category Item Clicks in Left Panel: "on clicking the menu all the option like in model should open down"
      catItems.forEach(function (item) {
        item.onclick = function (e) {
          if (e && e.stopPropagation) e.stopPropagation();
          var catKey = item.dataset.cat || 'all';
          var catLabel = item.textContent.trim();
          switchCategory(catKey, catLabel);

          // Open the bottom options drawer down at the bottom
          bottomTray.style.display = 'flex';
          bottomTray.classList.remove('is-collapsed');
          if (trayMinBtn) {
            trayMinBtn.textContent = '➖';
            trayMinBtn.title = 'Minimize Tray';
          }
          if (self.editor && self.editor.resize) {
            setTimeout(function () { self.editor.resize(); }, 150);
          }
        };
      });

      // Wire Minimize / Expand button on bottom tray
      if (trayMinBtn) {
        trayMinBtn.onclick = function (e) {
          if (e && e.stopPropagation) e.stopPropagation();
          isCollapsed = !isCollapsed;
          bottomTray.classList.toggle('is-collapsed', isCollapsed);
          trayMinBtn.textContent = isCollapsed ? '➕' : '➖';
          trayMinBtn.title = isCollapsed ? 'Expand Tray' : 'Minimize Tray';
          if (self.editor && self.editor.resize) {
            setTimeout(function () { self.editor.resize(); }, 220);
          }
        };
      }

      // Wire Close button on bottom tray
      if (trayCloseBtn) {
        trayCloseBtn.onclick = function (e) {
          if (e && e.stopPropagation) e.stopPropagation();
          bottomTray.style.display = 'none';
          if (self.editor && self.editor.resize) {
            setTimeout(function () { self.editor.resize(); }, 150);
          }
        };
      }

      // Wire Search Input & Clear Button for Bottom Unit Tray
      if (traySearchInput) {
        traySearchInput.addEventListener('input', function () {
          currentSearchQuery = traySearchInput.value.trim().toLowerCase();
          if (traySearchClear) traySearchClear.style.display = currentSearchQuery ? 'inline-block' : 'none';
          renderCards(currentCat, currentTab, currentSearchQuery);
        });
        traySearchInput.addEventListener('keydown', function (e) {
          if (e.key === 'Escape') {
            traySearchInput.value = '';
            currentSearchQuery = '';
            if (traySearchClear) traySearchClear.style.display = 'none';
            renderCards(currentCat, currentTab, '');
          }
        });
      }
      if (traySearchClear) {
        traySearchClear.addEventListener('click', function () {
          if (traySearchInput) {
            traySearchInput.value = '';
            traySearchInput.focus();
          }
          currentSearchQuery = '';
          traySearchClear.style.display = 'none';
          renderCards(currentCat, currentTab, '');
        });
      }
      if (trayCatPill) {
        trayCatPill.addEventListener('click', function () {
          if (traySearchInput) {
            traySearchInput.focus();
            traySearchInput.select();
          }
        });
      }
      if (traySearchIcon) {
        traySearchIcon.addEventListener('click', function () {
          if (traySearchInput) {
            traySearchInput.focus();
            traySearchInput.select();
          }
        });
      }

      // Wire Top Toolbar "Furnish" button toggle:
      // "when i click furnish side menu should open and on another it should get close"
      window.toggleFurnishMenu = function (e) {
        if (e && e.stopPropagation) e.stopPropagation();
        var sp = document.getElementById('furnishSidePanel');
        var bt = document.getElementById('furnishBottomTray');
        var pBtn = document.getElementById('planFurnitureBtn');
        if (!sp) return;

        var isVisible = (sp.style.display === 'flex' || sp.style.display === 'block');
        if (!isVisible) {
          // Closed -> OPEN both side menu and bottom units drawer so units show immediately
          sp.style.display = 'flex';
          if (bt) {
            bt.style.display = 'flex';
            bt.classList.remove('is-collapsed');
          }
          document.querySelectorAll('.plan-tool-btn').forEach(function (b) { b.classList.remove('is-active'); });
          if (pBtn) pBtn.classList.add('is-active');
          // Crucial: keep tool as 'select' until user specifically clicks a unit card to place!
          if (self.editor) {
            self.editor.furniturePreset = null;
            self.editor.activeTool = 'select';
          }
          switchCategory(currentCat || 'base_unit', trayCatTitle ? trayCatTitle.textContent : 'Base Unit');
        } else {
          // Already open -> toggle CLOSE
          sp.style.display = 'none';
          if (bt) bt.style.display = 'none';
          if (pBtn) pBtn.classList.remove('is-active');
          if (self.editor) {
            self.editor.activeTool = 'select';
            self.editor.furniturePreset = null;
          }
          var selectBtn = document.querySelector ? document.querySelector('.plan-tool-btn[data-tool="select"]') : null;
          if (selectBtn) selectBtn.classList.add('is-active');
        }
        if (self.editor) {
          if (self.editor.resize) self.editor.resize();
          if (self.editor.render) self.editor.render();
          setTimeout(function () {
            if (self.editor.resize) self.editor.resize();
            if (self.editor.render) self.editor.render();
          }, 80);
        }
      };

      if (planFurnBtn) {
        planFurnBtn.onclick = window.toggleFurnishMenu;
      }

      // Initial pre-render of Base Unit so tabs and cards are ready
      switchCategory('base_unit', 'Base Unit');

      // Close Furnish panels when selecting any other drawing tool
      var otherToolBtns = document.querySelectorAll('.plan-tool-btn:not(#planFurnitureBtn)');
      otherToolBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (btn.dataset.tool !== 'furniture') {
            isFurnishMenuOpen = false;
            sidePanel.style.display = 'none';
            bottomTray.style.display = 'none';
            if (self.editor && self.editor.resize) {
              setTimeout(function () { self.editor.resize(); }, 120);
            }
          }
        });
      });

      // Wire Search Catalog link to open full catalog modal
      if (sideSearchLink) {
        sideSearchLink.onclick = function (e) {
          if (e && e.preventDefault) e.preventDefault();
          if (typeof self.openFurnitureCatalogModal === 'function') {
            self.openFurnitureCatalogModal();
          }
        };
      }

      // Wire Search icon button to toggle quick filter input
      if (sideSearchBtn && sideQuickSearch) {
        sideSearchBtn.onclick = function (e) {
          if (e && e.stopPropagation) e.stopPropagation();
          var isHidden = (sideQuickSearch.style.display === 'none');
          sideQuickSearch.style.display = isHidden ? 'block' : 'none';
          if (isHidden) sideQuickSearch.focus();
        };

        sideQuickSearch.addEventListener('input', function (e) {
          var q = (e.target.value || '').trim().toLowerCase();
          catItems.forEach(function (ci) {
            var text = ci.textContent.toLowerCase();
            ci.style.display = (!q || text.indexOf(q) !== -1) ? 'block' : 'none';
          });
        });
      }

      // Initial state: Closed until user clicks "Furnish"
      sidePanel.style.display = 'none';
      bottomTray.style.display = 'none';
      isFurnishMenuOpen = false;
      try { switchCategory('base_unit', 'Base Unit'); } catch (_) { }
    },

    exportCycles: function (opts) {
      opts = opts || {};
      var self = this;
      var scene = (window.__cc && window.__cc.gl && typeof window.__cc.gl.getScene === 'function')
        ? window.__cc.gl.getScene()
        : ((window.GL && typeof window.GL.getScene === 'function') ? window.GL.getScene() : null);

      if (!this.archRenderer && root.Orbix3D) {
        this.archRenderer = new root.Orbix3D(scene);
      }

      var res;
      try {
        if (this.archRenderer && typeof this.archRenderer.exportToCyclesJson === 'function') {
          res = this.archRenderer.exportToCyclesJson(this.project, scene, opts);
        } else if (root.Orbix3D && typeof root.Orbix3D.exportCycles === 'function') {
          res = root.Orbix3D.exportCycles(this.project, scene, opts);
        }
      } catch (err) {
        console.error('Blender Cycles export error:', err);
        alert('Could not export to Blender Cycles: ' + err.message);
        return;
      }

      if (!res || !res.cyclesJson) {
        alert('No 3D geometry available to export. Please add walls or modular units first.');
        return;
      }

      var filename = res.filename || 'kitchen.cycles.json';
      var blob = new Blob([res.cyclesJson], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);

      var msg = '🌀 Exported ' + filename + ' (' + (res.stats ? res.stats.meshCount : 0) + ' meshes) for Blender Cycles 4K Raytracing!';
      if (typeof window.showToast === 'function') {
        window.showToast(msg);
      } else if (typeof window.toast === 'function') {
        window.toast(msg);
      }
    },

    exportSketchUp: function (format) {
      format = format || 'dae';
      var self = this;
      var scene = (window.__cc && window.__cc.gl && typeof window.__cc.gl.getScene === 'function')
        ? window.__cc.gl.getScene()
        : ((window.GL && typeof window.GL.getScene === 'function') ? window.GL.getScene() : null);

      if (!this.archRenderer && root.Orbix3D) {
        this.archRenderer = new root.Orbix3D(scene);
      }

      var res;
      try {
        if (this.archRenderer && typeof this.archRenderer.exportToSketchUpCollada === 'function') {
          res = this.archRenderer.exportToSketchUpCollada(this.project, scene);
        } else if (root.Orbix3D && typeof root.Orbix3D.exportSketchUp === 'function') {
          res = root.Orbix3D.exportSketchUp(this.project, scene);
        }
      } catch (err) {
        console.error('SketchUp export error:', err);
        alert('Could not export to SketchUp: ' + err.message);
        return;
      }

      if (!res || !res.colladaXml) {
        alert('No 3D geometry available to export. Please add walls or modular units first.');
        return;
      }

      var filename = (format === 'skp') ? res.skpFilename : res.filename;
      var mimeType = (format === 'skp') ? 'application/octet-stream' : 'model/vnd.collada+xml';

      // Deliver file download to browser
      var blob = new Blob([res.colladaXml], { type: mimeType });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);

      if (typeof window.showToast === 'function') {
        window.showToast('✨ Exported whole 3D project for Trimble SketchUp (' + filename + ')! In SketchUp: File ➔ Import to open.');
      }

      // Show SketchUp modal with stats and direct instructions
      this.openExportSkpModal(res);
    },

    openExportSkpModal: function (res) {
      var modal = document.getElementById('modalExportSkp');
      if (!modal) return;

      var statsEl = document.getElementById('skpExportStats');
      if (statsEl && res && res.stats) {
        var s = res.stats;
        statsEl.innerHTML =
          '<span style="background:#EEF2F6;padding:4px 8px;border-radius:4px;">🧱 <b>' + s.walls + '</b> Walls &amp; Cutouts</span>' +
          '<span style="background:#EEF2F6;padding:4px 8px;border-radius:4px;">🚪 <b>' + s.openings + '</b> Openings</span>' +
          '<span style="background:#EEF2F6;padding:4px 8px;border-radius:4px;">🪵 <b>' + s.furniture + '</b> Modular Units</span>' +
          '<span style="background:#EEF2F6;padding:4px 8px;border-radius:4px;">📐 <b>' + (s.triangleCount ? s.triangleCount.toLocaleString() : 'Geometry') + '</b> 3D Triangles</span>' +
          '<span style="background:#E0F2FE;color:#0284C7;padding:4px 8px;border-radius:4px;font-weight:600;">✅ 1:1 mm Scale</span>';
      }

      var self = this;
      var btnDae = document.getElementById('skpDownloadDaeBtn');
      if (btnDae) {
        btnDae.onclick = function () {
          self.exportSketchUp('dae');
        };
      }
      var btnSkp = document.getElementById('skpDownloadSkpBtn');
      if (btnSkp) {
        btnSkp.onclick = function () {
          self.exportSketchUp('skp');
        };
      }

      modal.classList.add('is-open');
      modal.style.display = 'flex';

      function closeModal() {
        modal.classList.remove('is-open');
        modal.style.display = 'none';
      }

      modal.querySelectorAll('.modal-close-btn, #cancelExportSkpBtn, #backdropExportSkp, #closeExportSkpModal').forEach(function (b) {
        b.onclick = closeModal;
      });
    },

    COMMERCIAL_FIELDS: [
      { key: 'additionalAccessories', label: 'Accessories', type: 'amount', isDeduction: false },
      { key: 'appliances', label: 'Add ons', type: 'amount', isDeduction: false },
      { key: 'designCharges', label: 'Design Charges', type: 'percent', defaultPercent: 9, isDeduction: false },
      { key: 'freightCharges', label: 'Freight Charges', type: 'percent', defaultPercent: 2.5, isDeduction: false },
      { key: 'loadingUnloading', label: 'Loading and unloading (material)', type: 'select', options: ['Additional', 'Included'], defaultVal: 'Additional' },
      { key: 'floorMat', label: 'Floor protective mat', type: 'select', options: ['Not Included in Quote', 'Included'], defaultVal: 'Not Included in Quote' },
      { key: 'civilWorks', label: 'Civil works', type: 'select', options: ['As per actuals', 'Included'], defaultVal: 'As per actuals' },
      { key: 'electricalPlumbing', label: 'Electrical & Plumbing Works', type: 'select', options: ['Additional', 'Included'], defaultVal: 'Additional' },
      { key: 'falseCeiling', label: 'False ceiling', type: 'select', options: ['Not Included', 'Included'], defaultVal: 'Not Included' },
      { key: 'wallpaper', label: 'Wallpaper', type: 'select', options: ['Complementary', 'Not Included'], defaultVal: 'Complementary' },
      { key: 'discount', label: 'Discount on Wood Work', type: 'percent', isDeduction: true },
      { key: 'adp', label: 'Discount on Design Charge', type: 'percent', isDeduction: true }
    ],

    getCommercialCharges: function () {
      if (!this.project) return {};
      if (!this.project.commercialCharges) {
        this.project.commercialCharges = {
          additionalAccessories: 0,
          accessoriesEnabled: true,
          additionalAccessoriesSet2: 0,
          accessoriesSet2Enabled: false,
          appliances: 0,
          appliancesEnabled: true,
          designPercent: 9,
          freightPercent: 2.5,
          freightEnabled: true,
          loadingUnloadingStatus: 'Additional',
          floorMatStatus: 'Not Included in Quote',
          civilWorksStatus: 'As per actuals',
          electricalPlumbingStatus: 'Additional',
          falseCeilingStatus: 'Not Included',
          wallpaperStatus: 'Complementary',
          discountPercent: 0,
          adpPercent: 0,
          gstPercent: 18,
          gstEnabled: true
        };
      }
      var c = this.project.commercialCharges;
      if (c.accessories && !c.additionalAccessories) c.additionalAccessories = c.accessories;
      if (c.discount && !c.discountPercent) c.discountPercent = c.discount;
      if (c.accessoriesEnabled === undefined) c.accessoriesEnabled = true;
      if (c.appliancesEnabled === undefined) c.appliancesEnabled = true;
      if (c.designPercent === undefined) c.designPercent = 9;
      if (c.freightPercent === undefined) c.freightPercent = 2.5;
      if (c.freightEnabled === undefined) c.freightEnabled = true;
      if (!c.loadingUnloadingStatus) c.loadingUnloadingStatus = 'Additional';
      if (!c.floorMatStatus) c.floorMatStatus = 'Not Included in Quote';
      if (!c.civilWorksStatus) c.civilWorksStatus = 'As per actuals';
      if (!c.electricalPlumbingStatus) c.electricalPlumbingStatus = 'Additional';
      if (!c.falseCeilingStatus) c.falseCeilingStatus = 'Not Included';
      if (!c.wallpaperStatus) c.wallpaperStatus = 'Complementary';
      if (c.discountPercent === undefined) c.discountPercent = 0;
      if (c.adpPercent === undefined) c.adpPercent = 0;
      if (c.gstPercent === undefined) c.gstPercent = 18;
      if (c.gstEnabled === undefined) c.gstEnabled = true;
      if (!c.surabhiDesignSlab) c.surabhiDesignSlab = 'auto';
      if (c.appliances && c.appliances > 10000000 && Array.isArray(c.selectedCustomAddons)) {
        var fixedTotal = 0;
        c.selectedCustomAddons.forEach(function (it) {
          var len = Number(it.length || 0);
          var wid = Number(it.width || 0);
          var q = Number(it.qty || 0);
          if (len > 0 && wid > 0 && (len > 50 || wid > 50)) {
            var correctSqft = Math.round(((len * wid) / 92903.04) * 100) / 100;
            if (q > 500 || Math.abs(q - (len * wid)) < 5) {
              it.qty = correctSqft;
              q = correctSqft;
            }
          }
          fixedTotal += Math.round(q * (it.effectiveRate || it.rate || 0));
        });
        if (fixedTotal < 10000000) c.appliances = fixedTotal;
      }
      return this.project.commercialCharges;
    },

    getSurabhiWoodworkSubtotal: function () {
      if (!this.project) return 0;
      try {
        var baseRateCard = (this.project && this.project.rateCard) || (typeof Core !== 'undefined' ? Core.DEFAULT_RATE_CARD : {});
        var surabhiRateCard = Object.assign({}, baseRateCard, { selectedTier: 'SURABHI', roomTiers: {} });
        var surabhiProj = {
          plan: this.project.plan || this.project,
          rateCard: surabhiRateCard
        };
        var q = (typeof Core !== 'undefined' && Core.generateFullQuotation)
          ? Core.generateFullQuotation(surabhiProj, this.selectedBOQRooms || ['all'])
          : null;
        return q && q.subtotalWoodwork ? q.subtotalWoodwork : 0;
      } catch (_) {
        return 0;
      }
    },

    computeCommercialSummary: function (woodworkSubtotal, commCharges) {
      var charges = commCharges || this.getCommercialCharges();
      var accessoriesEnabled = charges.accessoriesEnabled !== false;
      var appliancesEnabled = charges.appliancesEnabled !== false;
      var freightEnabled = charges.freightEnabled !== false;
      var gstEnabled = charges.gstEnabled !== false;

      var addAccessories = accessoriesEnabled ? (parseFloat(charges.additionalAccessories || charges.accessories) || 0) : 0;
      var accessoriesSet2Enabled = charges.accessoriesSet2Enabled !== false && Boolean(charges.additionalAccessoriesSet2 || (charges.selectedAddonsSet2 && charges.selectedAddonsSet2.length));
      var addAccessoriesSet2 = accessoriesSet2Enabled ? (parseFloat(charges.additionalAccessoriesSet2) || 0) : 0;
      var totalAccessories = addAccessories + addAccessoriesSet2;
      var appliances = appliancesEnabled ? (parseFloat(charges.appliances) || 0) : 0;

      // Elegant Surabhi Standard Design Fee Slab & 60% Discount (Non-editable / Untouchable)
      var surabhiWoodwork = (this.getSurabhiWoodworkSubtotal)
        ? this.getSurabhiWoodworkSubtotal()
        : ((charges.surabhiWoodworkSubtotal !== undefined) ? Number(charges.surabhiWoodworkSubtotal) : woodworkSubtotal);
      if (!surabhiWoodwork || isNaN(surabhiWoodwork)) surabhiWoodwork = woodworkSubtotal;

      var slabId = charges.surabhiDesignSlab || 'auto';
      var activeSlab = (typeof Core !== 'undefined' && Core.getSurabhiDesignFeeSlab)
        ? Core.getSurabhiDesignFeeSlab(surabhiWoodwork, slabId)
        : null;

      var designAmount = activeSlab ? activeSlab.fullDesignCharges : Math.round(woodworkSubtotal * 0.09);
      var adpPercent = activeSlab ? (activeSlab.discountPercent || 60) : 60;
      var adpAmount = Math.round(designAmount * (adpPercent / 100));
      var designPercent = (woodworkSubtotal > 0) ? (Math.round((designAmount / woodworkSubtotal) * 1000) / 10) : 9;

      var freightPercent = (charges.freightPercent !== undefined && charges.freightPercent !== null && charges.freightPercent !== '') ? parseFloat(charges.freightPercent) : 2.5;
      if (isNaN(freightPercent)) freightPercent = 2.5;
      var freightAmount = freightEnabled ? Math.round(woodworkSubtotal * (freightPercent / 100)) : 0;

      var discountPercent = parseFloat(charges.discountPercent || charges.discount) || 0;
      var discountAmount = Math.round(woodworkSubtotal * (discountPercent / 100));

      var totalDeductions = discountAmount + adpAmount;
      var grossAdditions = designAmount + freightAmount;

      // Core proposal total (excludes Add-ons / Accessories & Appliances so they do not affect Final Discounted Value)
      var coreNetBeforeTax = Math.max(0, Math.round(woodworkSubtotal + grossAdditions - totalDeductions));
      var gstPercent = (charges.gstPercent !== undefined && charges.gstPercent !== null && charges.gstPercent !== '') ? parseFloat(charges.gstPercent) : 18;
      if (isNaN(gstPercent)) gstPercent = 18;
      var coreGstAmount = gstEnabled ? Math.round(coreNetBeforeTax * (gstPercent / 100)) : 0;
      var coreGrandTotal = coreNetBeforeTax + coreGstAmount;

      var selectedAddons = Array.isArray(charges.selectedAddons) ? charges.selectedAddons : [];
      var selectedAddonsSet2 = Array.isArray(charges.selectedAddonsSet2) ? charges.selectedAddonsSet2 : [];
      var selectedCustomAddons = Array.isArray(charges.selectedCustomAddons) ? charges.selectedCustomAddons : [];
      var appliancesList = Array.isArray(charges.appliancesList) ? charges.appliancesList : [];
      var addonsTotal = totalAccessories + appliances;
      var totalInvestmentWithAddons = coreGrandTotal + addonsTotal;

      var netValue = coreNetBeforeTax;
      var gstAmount = coreGstAmount;
      var grandTotal = coreGrandTotal;

      return {
        woodworkSubtotal: Math.round(woodworkSubtotal),
        surabhiWoodworkSubtotal: Math.round(surabhiWoodwork),
        surabhiDesignSlab: slabId,
        activeSlab: activeSlab,
        accessoriesEnabled: accessoriesEnabled,
        additionalAccessories: addAccessories,
        accessoriesSet2Enabled: accessoriesSet2Enabled,
        additionalAccessoriesSet2: addAccessoriesSet2,
        totalAccessories: totalAccessories,
        appliancesEnabled: appliancesEnabled,
        appliances: appliances,
        selectedAddons: selectedAddons,
        selectedAddonsSet2: selectedAddonsSet2,
        selectedCustomAddons: selectedCustomAddons,
        appliancesList: appliancesList,
        addonsTotal: addonsTotal,
        totalInvestmentWithAddons: totalInvestmentWithAddons,
        coreNetBeforeTax: coreNetBeforeTax,
        coreGrandTotal: coreGrandTotal,
        designPercent: designPercent,
        designAmount: designAmount,
        freightEnabled: freightEnabled,
        freightPercent: freightPercent,
        freightAmount: freightAmount,
        loadingUnloadingStatus: charges.loadingUnloadingStatus || 'Additional',
        floorMatStatus: charges.floorMatStatus || 'Not Included in Quote',
        civilWorksStatus: charges.civilWorksStatus || 'As per actuals',
        electricalPlumbingStatus: charges.electricalPlumbingStatus || 'Additional',
        falseCeilingStatus: charges.falseCeilingStatus || 'Not Included',
        wallpaperStatus: charges.wallpaperStatus || 'Complementary',
        discountPercent: discountPercent,
        discountAmount: discountAmount,
        adpPercent: adpPercent,
        adpAmount: adpAmount,
        totalSavings: totalDeductions,
        grossAdditions: grossAdditions,
        totalDeductions: totalDeductions,
        netValue: netValue,
        netTaxable: netValue,
        gstEnabled: gstEnabled,
        gstPercent: gstPercent,
        gstAmount: gstAmount,
        grandTotal: grandTotal
      };
    },

    renderBOQ: function (force) {
      var boqView = document.getElementById('view-boq');
      var isBoqActive = boqView && boqView.classList.contains('is-on');
      if (!isBoqActive && !force) {
        this._boqDirty = true;
        return;
      }
      this._boqDirty = false;
      var boqEl = document.getElementById('orbixBOQTable');
      if (!boqEl) return;

      this.project = this.project || (this.editor && this.editor.project) || (typeof Core !== 'undefined' ? Core.createProject('New Project') : { plan: { furniture: [], walls: [], rooms: [] } });
      this.sync3DStudioUnits();
      if (!this.selectedBOQRooms) {
        this.selectedBOQRooms = ['all'];
      }
      if (!this.selectedBOQFloor) {
        this.selectedBOQFloor = 'all';
      }

      var quote = Core.generateFullQuotation(this.project, this.selectedBOQRooms, this.selectedBOQFloor);
      var sym = quote.currencySymbol;
      var rateCard = (this.project && this.project.rateCard) || Core.DEFAULT_RATE_CARD;
      var self = this;
      var commCharges = this.getCommercialCharges();
      var commSummary = this.computeCommercialSummary(quote.subtotalWoodwork, commCharges);

      if (!rateCard.selectedTier) {
        rateCard.selectedTier = 'zappo - el pearl';
        this.project.rateCard = rateCard;
      }
      var currentTier = (Core.normalizeTierName ? Core.normalizeTierName(rateCard.selectedTier) : rateCard.selectedTier) || 'zappo - el pearl';
      var tiers = Core.PRICE_TIERS || [];

      var html = '<div class="boq-sheet">' +
        '<div class="boq-actions no-print">' +
        '<button class="btn" id="boqXlsxBtn" style="background:#107C41;color:#fff;border-color:#107C41;font-weight:600">📊 Download Excel (.xlsx)</button>' +
        '<button class="btn" id="boqFactoryCutlistBtn" style="background:#1e3a8a;color:#fff;border-color:#1e3a8a;font-weight:600">🏭 Factory Cutlist &amp; Rates</button>' +
        '<button class="btn" id="boqFactoryCsvBtn" style="background:#0f766e;color:#fff;border-color:#0f766e;font-weight:600">📥 Factory BOQ (.csv)</button>' +
        '<button class="btn" id="boqShareQuoteBtn" style="background:linear-gradient(135deg,#D90429,#9F021E);color:#fff;border-color:#9F021E;font-weight:700">🔐 Share Client Quote</button>' +
        '<button class="btn" id="boqQuoteHistoryBtn" style="background:#08231B;color:#fff;border-color:#08231B;font-weight:600">📋 Quote History</button>' +
        '<button class="btn" id="boqEditDetailsBtn" style="font-weight:600;border-color:#2563EB;color:#2563EB">✏️ Edit Client Details</button>' +
        '<button class="btn" id="boqLockVersionBtn">Issue Quotation Snapshot</button>' +
        '<button class="btn" id="boqToggleRateCardBtn">Configure Company Rates</button>' +
        '</div>' +
        '<div id="boqFactoryCutlistPanel" class="no-print" style="display:none;margin:12px 0;padding:14px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;"></div>';

      // ── FLOOR PRICING SCOPE & FILTER BAR ──
      var allFloors = quote.allFloorsSummary || [];
      var isAllFloors = (!this.selectedBOQFloor || this.selectedBOQFloor === 'all');
      var totalFloorsWoodwork = allFloors.reduce(function (acc, f) { return acc + (f.woodworkSubtotal || 0); }, 0);
      var totalFloorsUnits = allFloors.reduce(function (acc, f) { return acc + (f.itemCount || 0); }, 0);

      html += '<div class="boq-floor-filter-bar no-print" style="margin-bottom:12px;padding:10px 14px;background:#F1F5F9;border:1px solid #CBD5E1;border-radius:6px;display:flex;align-items:center;gap:12px;flex-wrap:wrap;">' +
        '<div class="boq-floor-filter-label" style="font-size:13px;font-weight:700;color:#0F172A;display:flex;align-items:center;gap:6px;">' +
        '<span class="floor-icon">🏢</span> <b>Floor Pricing Scope:</b>' +
        '</div>' +
        '<div class="floor-pill-group" style="display:flex;gap:8px;flex-wrap:wrap;">' +
        '<button class="btn small floor-filter-pill' + (isAllFloors ? ' primary' : '') + '" data-floor="all" style="font-weight:700;padding:5px 12px;border-radius:20px;' + (isAllFloors ? 'background:#08231B;color:#FFF;' : 'background:#FFF;color:#334155;border:1px solid #CBD5E1;') + '">' +
        '🏛️ All Floors (Total Home) <span style="margin-left:6px;font-size:11px;opacity:0.85;padding:1px 6px;border-radius:10px;background:' + (isAllFloors ? '#1E3A8A' : '#E2E8F0') + ';color:' + (isAllFloors ? '#FFF' : '#0F172A') + '">' + totalFloorsUnits + ' units · ₹ ' + Math.round(totalFloorsWoodwork).toLocaleString('en-IN') + '</span>' +
        '</button>';

      for (var flIdx = 0; flIdx < allFloors.length; flIdx++) {
        var fObj = allFloors[flIdx];
        var isThisFloorActive = !isAllFloors && self.selectedBOQFloor === fObj.id;
        html += '<button class="btn small floor-filter-pill' + (isThisFloorActive ? ' primary' : '') + '" data-floor="' + fObj.id + '" style="font-weight:700;padding:5px 12px;border-radius:20px;' + (isThisFloorActive ? 'background:#08231B;color:#FFF;' : 'background:#FFF;color:#334155;border:1px solid #CBD5E1;') + '">' +
          '🏢 ' + fObj.name + ' <span style="margin-left:6px;font-size:11px;opacity:0.85;padding:1px 6px;border-radius:10px;background:' + (isThisFloorActive ? '#1E3A8A' : '#E2E8F0') + ';color:' + (isThisFloorActive ? '#FFF' : '#0F172A') + '">' + fObj.itemCount + ' units · ₹ ' + Math.round(fObj.woodworkSubtotal).toLocaleString('en-IN') + '</span>' +
          '</button>';
      }
      html += '</div></div>';

      // ── FLOOR-WISE PURE MODULAR WOODWORK BREAKDOWN TABLE ──
      if (allFloors.length > 0) {
        html += '<div class="boq-floor-summary-card no-print" style="margin-bottom:16px;padding:14px 18px;background:#FFFFFF;border:1px solid #CBD5E1;border-radius:8px;box-shadow:0 1px 3px rgba(0,0,0,0.05);">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;">' +
          '<h4 style="margin:0;font-size:14px;font-weight:800;color:#0F172A;text-transform:uppercase;letter-spacing:0.04em;">🏢 Floor-Wise Pure Modular Woodwork Breakdown</h4>' +
          '<span style="font-size:11px;font-weight:700;color:#16A34A;background:#DCFCE7;padding:3px 8px;border-radius:4px;">100% Pure Cabinetry (Zero Civil Work)</span>' +
          '</div>' +
          '<div style="overflow-x:auto;">' +
          '<table style="width:100%;border-collapse:collapse;font-size:13px;">' +
          '<thead><tr style="background:#F8FAFC;border-bottom:2px solid #CBD5E1;text-align:left;">' +
          '<th style="padding:8px 12px;">Floor Level</th>' +
          '<th style="padding:8px 12px;text-align:center;">Cabinet Units</th>' +
          '<th style="padding:8px 12px;text-align:right;">Modular Woodwork Total</th>' +
          '<th style="padding:8px 12px;text-align:center;">% Share</th>' +
          '<th style="padding:8px 12px;text-align:center;">Scope Filter</th>' +
          '</tr></thead><tbody>';

        for (var fls = 0; fls < allFloors.length; fls++) {
          var fRow = allFloors[fls];
          var isRowActive = !isAllFloors && self.selectedBOQFloor === fRow.id;
          html += '<tr style="border-bottom:1px solid #E2E8F0;' + (isRowActive ? 'background:#EFF6FF;' : '') + '">' +
            '<td style="padding:8px 12px;font-weight:700;color:#0F172A;">🏢 ' + fRow.name + '</td>' +
            '<td style="padding:8px 12px;text-align:center;font-weight:600;color:#475569;">' + fRow.itemCount + ' units</td>' +
            '<td style="padding:8px 12px;text-align:right;font-family:var(--mono);font-weight:700;color:#1E3A8A;">₹ ' + Math.round(fRow.woodworkSubtotal).toLocaleString('en-IN') + '.00</td>' +
            '<td style="padding:8px 12px;text-align:center;font-weight:700;color:#16A34A;">' + fRow.percentShare + '%</td>' +
            '<td style="padding:8px 12px;text-align:center;">' +
            '<button class="btn small floor-filter-pill" data-floor="' + fRow.id + '" style="font-size:11px;padding:3px 8px;' + (isRowActive ? 'background:#2563EB;color:#FFF;' : '') + '">' +
            (isRowActive ? '✓ Active' : 'Filter Floor') +
            '</button>' +
            '</td>' +
            '</tr>';
        }

        html += '<tr style="background:#F1F5F9;font-weight:800;border-top:2px solid #0F172A;">' +
          '<td style="padding:10px 12px;color:#0F172A;">🏛️ Entire Residence (Combined Total)</td>' +
          '<td style="padding:10px 12px;text-align:center;">' + totalFloorsUnits + ' units</td>' +
          '<td style="padding:10px 12px;text-align:right;font-family:var(--mono);color:#08231B;">₹ ' + Math.round(totalFloorsWoodwork).toLocaleString('en-IN') + '.00</td>' +
          '<td style="padding:10px 12px;text-align:center;color:#16A34A;">100%</td>' +
          '<td style="padding:10px 12px;text-align:center;">' +
          '<button class="btn small floor-filter-pill" data-floor="all" style="font-size:11px;padding:3px 8px;' + (isAllFloors ? 'background:#08231B;color:#FFF;' : '') + '">View All</button>' +
          '</td>' +
          '</tr></tbody></table></div></div>';
      }

      // ── Room Scope & Filter Bar ──
      html += '<div class="boq-room-filter-bar no-print">' +
        '<div class="boq-room-filter-label"><span class="room-icon">🏠</span> <b>Room Pricing Scope:</b></div>' +
        '<div class="room-pill-group">';

      var isAllRooms = (!this.selectedBOQRooms || this.selectedBOQRooms.indexOf('all') !== -1);
      var totalProjectUnits = quote.allRoomsSummary ? quote.allRoomsSummary.reduce(function (acc, item) { return acc + item.itemCount; }, 0) : quote.furnitureItems.length;

      html += '<button class="room-filter-pill' + (isAllRooms ? ' is-active' : '') + '" data-room="all">' +
        '✨ All Rooms <span class="room-pill-badge">' + totalProjectUnits + ' units</span>' +
        '</button>';

      var projectRooms = (this.project.plan && this.project.plan.rooms) || [];
      for (var prm = 0; prm < projectRooms.length; prm++) {
        var rObj = projectRooms[prm];
        var isThisRoomActive = !isAllRooms && self.selectedBOQRooms.indexOf(rObj.id) !== -1;
        var rSummary = (quote.allRoomsSummary || []).filter(function (s) { return s.id === rObj.id; })[0];
        var rUnitsCount = rSummary ? rSummary.itemCount : 0;
        var rSubtotalStr = rSummary && rSummary.roomSubtotal > 0 ? (' · ₹' + Math.round(rSummary.roomSubtotal).toLocaleString('en-IN')) : '';

        var rIcon = rObj.name.indexOf('Bed') !== -1 ? '🛏️ ' :
          rObj.name.indexOf('Kitchen') !== -1 ? '🍳 ' :
            rObj.name.indexOf('Living') !== -1 ? '🛋️ ' :
              rObj.name.indexOf('Dining') !== -1 ? '🍽️ ' :
                (rObj.name.indexOf('Pooja') !== -1 || rObj.name.indexOf('Prayer') !== -1) ? '🪔 ' :
                  (rObj.name.indexOf('Toilet') !== -1 || rObj.name.indexOf('Bath') !== -1) ? '🚿 ' :
                    (rObj.name.indexOf('Dress') !== -1 || rObj.name.indexOf('Wardrobe') !== -1) ? '👔 ' :
                      (rObj.name.indexOf('Store') !== -1 || rObj.name.indexOf('Pantry') !== -1) ? '📦 ' :
                        (rObj.name.indexOf('Sitout') !== -1 || rObj.name.indexOf('Balcony') !== -1) ? '🌿 ' : '🚪 ';

        html += '<button class="room-filter-pill' + (isThisRoomActive ? ' is-active' : '') + '" data-room="' + rObj.id + '">' +
          rIcon + rObj.name + ' <span class="room-pill-badge">' + rUnitsCount + ' units' + rSubtotalStr + '</span>' +
          '</button>';
      }

      var genSummary = (quote.allRoomsSummary || []).filter(function (s) { return s.id === '_general'; })[0];
      if (genSummary && genSummary.itemCount > 0) {
        var isGenActive = !isAllRooms && self.selectedBOQRooms.indexOf('_general') !== -1;
        html += '<button class="room-filter-pill' + (isGenActive ? ' is-active' : '') + '" data-room="_general">' +
          '📦 General / Unassigned <span class="room-pill-badge">' + genSummary.itemCount + ' units</span>' +
          '</button>';
      }

      html += '</div></div>' +

        // ── Room-Wise Cost Contribution & Breakdown Cards ──
        (quote.allRoomsSummary && quote.allRoomsSummary.length > 0 ? (
          '<div class="boq-room-summary-card no-print">' +
          '<div class="boq-room-card-head">' +
          '<h4>🏠 Room-Wise Cost Contribution & Area Breakdown</h4>' +
          '<span class="boq-room-badge">' + (quote.isFiltered ? ('Filtered: ' + self.selectedBOQRooms.length + ' room(s) selected') : 'Full Home Scope') + '</span>' +
          '</div>' +
          '<div class="boq-room-grid">' +
          quote.allRoomsSummary.map(function (rs) {
            var isCardSelected = (!quote.isFiltered) || (self.selectedBOQRooms && self.selectedBOQRooms.indexOf(rs.id) !== -1);
            var rsTier = rs.variant || (rateCard.roomTiers && rateCard.roomTiers[rs.id]) || currentTier;
            return '<div class="boq-room-stat-card' + (isCardSelected ? ' is-selected' : '') + '">' +
              '<div class="boq-room-stat-title">' + rs.name + '</div>' +
              '<div class="boq-room-stat-area">' + (rs.areaSqFt > 0 ? (Math.round(rs.areaSqFt) + ' sq ft (' + (rs.areaSqM != null ? rs.areaSqM.toFixed(1) : '0.0') + ' m²)') : 'Modular Units Only') + '</div>' +
              '<div class="boq-room-stat-cost">₹ ' + Math.round(rs.roomSubtotal).toLocaleString('en-IN') + '.00</div>' +
              '<div class="boq-room-stat-items">' + rs.itemCount + ' unit' + (rs.itemCount === 1 ? '' : 's') + ' · ' + rs.percentShare + '% share</div>' +
              '<div style="display:flex;align-items:center;justify-content:space-between;margin:6px 0 4px 0;gap:4px;">' +
              '<span style="font-size:10px;color:#64748B;font-weight:700;text-transform:uppercase;">Variant:</span>' +
              '<select class="room-tier-select no-print" data-room-id="' + rs.id + '" style="font-size:11px;font-weight:700;padding:2px 4px;border-radius:4px;border:1px solid #CBD5E1;background:#FFFFFF;color:#1E3A8A;cursor:pointer;flex:1;">' +
              tiers.map(function (t) { return '<option value="' + t + '"' + (rsTier === t ? ' selected' : '') + '>' + t + '</option>'; }).join('') +
              '</select>' +
              '</div>' +
              '<div class="boq-room-bar"><div class="boq-room-bar-fill" style="width:' + Math.min(100, Math.max(5, rs.percentShare)) + '%"></div></div>' +
              '<button class="btn small boq-room-select-btn" data-room="' + rs.id + '" style="margin-top:6px;width:100%;font-size:11px;padding:3px 6px;">' +
              (isCardSelected && quote.isFiltered ? '✓ Active in Quote' : 'Filter this Room') +
              '</button>' +
              '</div>';
          }).join('') +
          '</div></div>'
        ) : '') +

        // ── Finish Tier Selector Bar ──
        '<div class="boq-tier-bar no-print">' +
        '<div class="boq-tier-label"><span class="tier-icon">🏷️</span> <b>Global Price Variant &amp; Finish Tier:</b></div>' +
        '<div class="tier-pill-group">';

      for (var t = 0; t < tiers.length; t++) {
        var tr = tiers[t];
        html += '<button class="tier-pill' + (currentTier === tr ? ' is-active' : '') + '" data-tier="' + tr + '">' + tr + '</button>';
      }

      html += '</div>' +
        '<button class="btn small" id="boqViewMatrixBtn" style="margin-left:auto">📊 12×9 Rate Matrix</button>' +
        '</div>' +

        '<div class="rate-card-drawer" id="rateCardDrawer" style="display:none;margin-bottom:24px;padding:16px;background:#F6F5F2;border:1px solid var(--rule);border-radius:4px">' +
        '<h4 style="font-family:var(--cond);font-size:14px;font-weight:600;text-transform:uppercase;color:var(--blue);margin-bottom:12px">Company Pricing & Rate Card Configuration</h4>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px">' +
        '<div class="insp-row"><label>Wardrobe (₹/SFT)</label><input type="number" id="rc_wardrobe" value="' + (rateCard.categories.wardrobe.baseRatePerSft || 1700) + '"></div>' +
        '<div class="insp-row"><label>Loft (₹/SFT)</label><input type="number" id="rc_loft" value="' + (rateCard.categories.wardrobe.loftRatePerSft || 1450) + '"></div>' +
        '<div class="insp-row"><label>GST (%)</label><input type="number" id="rc_gst" value="' + (rateCard.gstPercent || 18) + '"></div>' +
        '</div>' +
        '<button class="btn primary" id="rc_saveBtn" style="margin-top:12px">Update Rates & Recalculate</button>' +

        '<div class="matrix-card" id="fullMatrixCard" style="display:none;margin-top:20px;overflow-x:auto">' +
        '<h5 style="font-family:var(--cond);font-size:13px;text-transform:uppercase;color:var(--blue);margin-bottom:8px">Factory Price Variants Matrix — Click any column to apply tier</h5>' +
        '<table class="matrix-table"><thead><tr><th>Model / Item Type</th>';
      for (var th = 0; th < tiers.length; th++) {
        var isHCol = (currentTier === tiers[th]);
        html += '<th class="' + (isHCol ? 'tier-col-active' : '') + '"><button class="matrix-th-btn' + (isHCol ? ' is-active' : '') + '" data-tier="' + tiers[th] + '">' + tiers[th] + '</button></th>';
      }
      html += '</tr></thead><tbody>';
      var mRates = Core.MODEL_RATES_MATRIX || {};
      for (var mKey in mRates) {
        var mDef = mRates[mKey];
        html += '<tr><td><b>' + mDef.label + '</b></td>';
        for (var tc = 0; tc < tiers.length; tc++) {
          var trName = tiers[tc];
          var isCol = (currentTier === trName);
          html += '<td class="r' + (isCol ? ' tier-col-active' : '') + '">₹ ' + (mDef.rates[trName] || '-') + '</td>';
        }
        html += '</tr>';
      }
      html += '</tbody></table></div>' +
        '</div>' +

        '<div class="quote-sheet-single">';

      // Format clean Quotation Date
      var formattedDate = self.formatDisplayDate(this.project.meta && (this.project.meta.dateTime || this.project.meta.dateCreated), true);
      if (!formattedDate) formattedDate = '05-Nov-2026 23:36';

      var meta = this.project.meta || {};
      var clientDisp = meta.clientName || 'Client';
      var contactDisp = meta.phone || meta.contactNumber || '—';
      var locDisp = meta.siteAddress || meta.siteLocation || meta.location || '—';
      var bhDisp = meta.bhName || meta.designerName || 'Designer';
      var cpDisp = meta.cpCode || meta.quoteId || (this.project.id ? 'CP-' + String(this.project.id).slice(-4).toUpperCase() : 'CP-REF');

      html += '<div class="quote-header-split">' +
        '<div class="qh-left">' +
        '<div class="qh-row"><span class="qh-lbl">CP Code / Quote Ref</span><span class="qh-val bold" style="color:#2563EB;">' + cpDisp + '</span></div>' +
        '<div class="qh-row"><span class="qh-lbl">Client Name</span><span class="qh-val bold">' + clientDisp + '</span></div>' +
        '<div class="qh-row"><span class="qh-lbl">Contact Number</span><span class="qh-val">' + contactDisp + '</span></div>' +
        '<div class="qh-row"><span class="qh-lbl">Location</span><span class="qh-val">' + locDisp + '</span></div>' +
        '<div class="qh-row"><span class="qh-lbl">BH Name</span><span class="qh-val">' + bhDisp + '</span></div>' +
        '<div class="qh-row"><span class="qh-lbl">Scope</span><span class="qh-val">' + (quote.isFiltered ? ('Selected Rooms: ' + quote.furnitureItems.map(function (it) { return it.roomName; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(', ')) : (meta.scope || 'All Rooms (Entire Home)')) + '</span></div>' +
        '</div>' +
        '<div class="qh-right">' +
        '<div class="qh-row"><span class="qh-lbl">Quotation Date</span><span class="qh-val">' + formattedDate + '</span></div>' +
        '<div class="qh-row"><span class="qh-lbl">Status</span><span class="qh-val" style="color:#16A34A;font-weight:700;">' + (meta.status || 'Approved Estimate') + '</span></div>' +
        '<div class="qh-row"><span class="qh-lbl">Price Variant</span><span class="qh-val bold" id="boqHeaderVariant" style="color:#2563EB;font-weight:700;">' + currentTier + '</span></div>' +
        '<div class="qh-row"><span class="qh-lbl">Total No. of Items</span><span class="qh-val">' + quote.furnitureItems.length + (quote.isFiltered ? ' (Filtered Scope)' : '') + '</span></div>' +
        '<div class="qh-row total"><span class="qh-lbl">Total Amount</span><span class="qh-val" id="boqHeaderTotalAmount">INR ' + commSummary.grandTotal.toLocaleString('en-IN') + '.00</span></div>' +
        '</div>' +
        '</div>' +

        '<table class="quote-page-table">' +
        '<thead>' +
        '<tr>' +
        '<th style="width:40px;text-align:center">Sr. No</th>' +
        '<th style="width:70px;text-align:center">Reference</th>' +
        '<th style="width:70px;text-align:center">Preview</th>' +
        '<th style="min-width:140px">Item</th>' +
        '<th style="min-width:110px">Dimensions<br>(mm)</th>' +
        '<th style="width:80px;text-align:center">Category</th>' +
        '<th style="min-width:170px">Finishes</th>' +
        '<th style="min-width:100px">Accessories</th>' +
        '<th style="width:90px;text-align:right">Unit Price<br>(INR)</th>' +
        '<th style="width:90px;text-align:right">Quantity</th>' +
        '<th style="width:100px;text-align:right">Price<br>(INR)</th>' +
        '</tr>' +
        '<tr class="sec-bar-row"><td colspan="11"><b>Products &amp; Modular Woodwork (' + (quote.isFiltered ? 'Filtered Room Selection' : 'All Rooms') + ')</b></td></tr>' +
        '</thead>' +
        '<tbody>';

      if (quote.furnitureItems.length === 0) {
        html += '<tr><td colspan="11" style="text-align:center;padding:32px 16px;color:#64748B;font-size:13px;">' +
          'No modular furniture units placed in the currently selected room scope. ' +
          '<button class="btn small" style="margin-left:8px;" id="boqResetFilterBtn">Show All Rooms</button>' +
          '</td></tr>';
      } else {
        // Group items by Room Name
        var itemsByRoom = {};
        var roomNamesOrder = [];
        for (var f = 0; f < quote.furnitureItems.length; f++) {
          var it = quote.furnitureItems[f];
          var rmName = it.roomName || 'General';
          if (!itemsByRoom[rmName]) {
            itemsByRoom[rmName] = [];
            roomNamesOrder.push(rmName);
          }
          itemsByRoom[rmName].push(it);
        }

        var globalItemIndex = 0;
        for (var rOrd = 0; rOrd < roomNamesOrder.length; rOrd++) {
          var rName = roomNamesOrder[rOrd];
          var rItems = itemsByRoom[rName];
          var rSubtotal = 0;
          for (var ri = 0; ri < rItems.length; ri++) {
            rSubtotal += rItems[ri].totalAmount;
          }

          var rFound = (self.project.plan.rooms || []).filter(function (rm) { return rm.name === rName || rm.id === (rItems[0] && rItems[0].roomId); })[0];
          var rAreaStr = rFound && rFound.areaSqFt > 0 ? (Math.round(rFound.areaSqFt) + ' sq ft · ' + (rFound.areaSqM != null ? rFound.areaSqM.toFixed(1) : '0.0') + ' m²') : '';
          var rRoomId = (rFound ? rFound.id : (rItems[0] && rItems[0].roomId) || '_general');
          var rActiveTier = (rateCard.roomTiers && rateCard.roomTiers[rRoomId]) || (rFound && rFound.variant) || currentTier;

          html += '<tr class="room-sec-row"><td colspan="11">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<span style="font-size:15px">🏠</span><b>Room: ' + rName + '</b>' +
            (rItems[0] && rItems[0].floorName ? (' &nbsp;<span style="background:#E2E8F0;color:#0F172A;font-size:11px;font-weight:700;padding:2px 7px;border-radius:4px;">🏢 ' + rItems[0].floorName + '</span>') : '') +
            (rAreaStr ? (' &nbsp;<span style="color:#64748B;font-size:11px">(' + rAreaStr + ')</span>') : '') +
            ' &nbsp;·&nbsp; <span style="color:#2563EB;font-weight:600">' + rItems.length + ' Unit' + (rItems.length === 1 ? '' : 's') + '</span>' +
            ' &nbsp;·&nbsp; <span style="font-size:12px;color:#475569;font-weight:600;">Variant:</span>' +
            '<select class="room-tier-select no-print" data-room-id="' + rRoomId + '" style="font-size:11px;font-weight:700;padding:2px 6px;border-radius:4px;border:1px solid #CBD5E1;background:#FFFFFF;color:#1E3A8A;cursor:pointer;">' +
            tiers.map(function (t) {
              return '<option value="' + t + '"' + (rActiveTier === t ? ' selected' : '') + '>' + t + '</option>';
            }).join('') +
            '</select>' +
            '</div>' +
            '<div>Room Subtotal: <b style="font-family:var(--mono);color:#1E3A8A">₹ ' + Math.round(rSubtotal).toLocaleString('en-IN') + '.00</b></div>' +
            '</div></td></tr>';

          for (var fItem = 0; fItem < rItems.length; fItem++) {
            var item = rItems[fItem];
            globalItemIndex++;
            var d = item.dimensions || { W: 1200, H: 2100, D: 600 };
            var codePrefix = item.category === 'wardrobe' ? 'W' : item.category.indexOf('kitchen') !== -1 ? 'K' : item.category.indexOf('bed') !== -1 ? 'B' : item.category === 'tv_unit' ? 'TV' : 'U';
            var refCode = item.refCode || ('C' + (12 + globalItemIndex));
            var svgThumb = self.getUnitSVG(item);

            var smat = (item.materials && item.materials.shutter) ? item.materials.shutter : { material: 'HDHMR_18MM', finish: 'Brazilian Horizontal Walnut' };
            var cmat = (item.materials && item.materials.carcass) ? item.materials.carcass : { material: 'BWP_18MM', finish: 'Absolute White' };

            html += '<tr>' +
              '<td class="c-center">' + globalItemIndex + '</td>' +
              '<td class="c-center bold">' + refCode + '</td>' +
              '<td class="c-center p-0">' + svgThumb + '</td>' +
              '<td>' +
              '<div class="item-name">' + item.name + '</div>' +
              (item.floorName ? ('<div style="font-size:11px;font-weight:700;color:#2563EB;margin:1px 0;">🏢 ' + item.floorName + '</div>') : '') +
              '<div class="item-sub">Group: ' + (item.modelLabel || item.modelType || 'WR 2 DOOR SHELF') + '</div>' +
              '<div class="item-sub">Model: ' + item.name + '</div>' +
              '</td>' +
              '<td class="dim-cell">' +
              '<div>Width: ' + d.W + '</div>' +
              '<div>Depth: ' + d.D + '</div>' +
              '<div>Height: ' + d.H + '</div>' +
              '</td>' +
              '<td class="c-center">' + (item.categoryName || 'Wardrobe') + '</td>' +
              '<td class="fin-cell">' +
              '<div class="fin-block">' +
              '<div class="fin-title">Shutter</div>' +
              '<div>Material : ' + smat.material + '</div>' +
              '<div>Finish : ' + smat.finish + '</div>' +
              '</div>' +
              '<div class="fin-block" style="margin-top:4px">' +
              '<div class="fin-title">Carcass</div>' +
              '<div>Material : ' + cmat.material + '</div>' +
              '<div>Finish : ' + cmat.finish + '</div>' +
              '</div>' +
              '</td>' +
              '<td class="acc-cell">' +
              '<div>Auto Soft-Close Hinges</div>' +
              '<div>Cam Connectors</div>' +
              '</td>' +
              '<td class="c-num">' + (item.baseRate != null ? item.baseRate.toLocaleString('en-IN') : '0') + '</td>' +
              '<td class="c-num">' + (item.areaSft != null ? item.areaSft.toFixed(2) : '0.00') + ' sq foot</td>' +
              '<td class="c-num bold">' + Math.round(item.totalAmount || 0).toLocaleString('en-IN') + '.00</td>' +
              '</tr>';
          }
        }
      }

      html += '<tr class="subtotal-bar"><td colspan="10" style="text-align:right;padding-right:12px;font-weight:700">SUBTOTAL PRODUCTS (' + (quote.isFiltered ? 'SELECTED SCOPE' : 'ALL ROOMS') + ')</td><td class="c-num bold">' + Math.round(quote.subtotalWoodwork).toLocaleString('en-IN') + '.00</td></tr>';

      // Dynamic Hardware Calculation based on actual placed units
      var totalHinges = 0;
      var totalDrawers = 0;
      var totalHandles = 0;
      var totalWardrobeRails = 0;
      var totalLocks = 0;

      for (var fi = 0; fi < quote.furnitureItems.length; fi++) {
        var uItem = quote.furnitureItems[fi];
        var uCfg = uItem.unitConfig || {};
        var uDims = uItem.dimensions || {};
        var isWardrobe = (uItem.category === 'wardrobe');
        var isSliding = (uItem.modelType === 'wr_sliding' || (uItem.name && uItem.name.toLowerCase().indexOf('sliding') !== -1));

        var numShutters = (uCfg.shutters !== undefined) ? uCfg.shutters : 1;
        var numDrawers = uCfg.drawers || 0;

        if (!isSliding && numShutters > 0) {
          // 2 hinges per shutter door (3 if height > 1500mm, 4 if > 2100mm)
          var hPerShutter = (uDims.H > 2100) ? 4 : (uDims.H > 1500) ? 3 : 2;
          totalHinges += numShutters * hPerShutter;
        }

        totalDrawers += numDrawers;
        totalHandles += (numShutters + numDrawers);

        if (isWardrobe) {
          totalWardrobeRails += Math.max(1, Math.round((uDims.W || 1200) / 900));
          if (numDrawers > 0) totalLocks += 1;
        }
      }

      var hwItems = [];
      if (totalHinges > 0) {
        hwItems.push({ code: 'H-01', name: 'Auto Soft-Close Hinges', spec: 'Stainless Steel 304', qty: totalHinges, unit: 'nos', rate: 0, type: 'hinge' });
      }
      if (totalDrawers > 0) {
        hwItems.push({ code: 'H-02', name: 'Telescopic Drawer Channels', spec: 'Triple Extension Heavy-Duty', qty: totalDrawers, unit: 'pair', rate: 0, type: 'runner' });
      }
      if (totalHandles > 0) {
        hwItems.push({ code: 'H-03', name: 'Designer Edge Profile Handles', spec: 'Matte Charcoal Aluminum', qty: totalHandles, unit: 'nos', rate: 0, type: 'handle' });
      }
      if (totalWardrobeRails > 0) {
        hwItems.push({ code: 'H-04', name: 'Wardrobe Hanging Oval Rails', spec: 'Chrome Plated Oval Rail', qty: totalWardrobeRails, unit: 'nos', rate: 0, type: 'rod' });
      }
      if (totalLocks > 0) {
        hwItems.push({ code: 'H-05', name: 'Precision Cam Locks', spec: 'Brass Core with Dimple Keys', qty: totalLocks, unit: 'nos', rate: 0, type: 'lock' });
      }

      var totalHw = 0;
      if (hwItems.length > 0) {
        html += '<tr class="sec-bar-row"><td colspan="11"><b>Hardware &amp; Functional Fittings Specifications</b></td></tr>';
        for (var h = 0; h < hwItems.length; h++) {
          var hw = hwItems[h];
          var hwAmt = hw.qty * hw.rate;
          totalHw += hwAmt;
          html += '<tr>' +
            '<td class="c-center">' + (quote.furnitureItems.length + h + 1) + '</td>' +
            '<td class="c-center bold">' + hw.code + '</td>' +
            '<td class="c-center p-0">' + self.getHardwareSVG(hw.type) + '</td>' +
            '<td><b>' + hw.name + '</b></td>' +
            '<td class="dim-cell" style="color:#64748B">Standard Fit</td>' +
            '<td class="c-center">Hardware</td>' +
            '<td class="fin-cell"><div>Material : ' + hw.spec + '</div></td>' +
            '<td class="acc-cell">System Pack</td>' +
            '<td class="c-num">0.00</td>' +
            '<td class="c-num">' + hw.qty + ' ' + hw.unit + '</td>' +
            '<td class="c-num bold">0.00</td>' +
            '</tr>';
        }
        html += '<tr class="subtotal-bar"><td colspan="10" style="text-align:right;padding-right:12px;font-weight:700">SUBTOTAL HARDWARE &amp; FITTINGS</td><td class="c-num bold">0.00</td></tr>';
      }

      html += '<tr class="sec-bar-row"><td colspan="11"><b>Commercial Estimate Summary (' + (quote.isFiltered ? 'Active Scope' : 'Entire Home') + ')</b></td></tr>' +
        '<tr><td colspan="4"></td><td colspan="4" class="bold">Modular Woodwork Subtotal</td><td colspan="3" class="c-num bold">₹ ' + commSummary.woodworkSubtotal.toLocaleString('en-IN') + '.00</td></tr>' +
        '<tr><td colspan="4"></td><td colspan="4" class="bold" style="color:#64748B">Hardware &amp; Functional Fittings Subtotal</td><td colspan="3" class="c-num" style="color:#64748B">₹ 0.00</td></tr>' +

        // Accessories - Set 1 (Option A) (Enable/Disable + amount + catalog selector button)
        '<tr class="comm-charge-row" id="commRowAccessories" style="' + (commSummary.accessoriesEnabled ? '' : 'opacity:0.55;') + '">' +
        '<td colspan="4"></td>' +
        '<td colspan="4" class="bold">' +
        '<div style="display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
        '<label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" class="comm-toggle" data-toggle="accessoriesEnabled"' + (commSummary.accessoriesEnabled ? ' checked' : '') + '> Accessories — Set 1 (Option A)</label>' +
        '<button type="button" class="btn btn-sm" id="btnOpenAddonsPicker" style="background:#08231B;color:#fff;border-radius:5px;font-size:11px;font-weight:700;padding:2px 8px;cursor:pointer;">🛍️ Select Set 1 (69 Items)</button>' +
        (commCharges.selectedAddons && commCharges.selectedAddons.length ? ('<span id="commAddonsCountBadge" style="font-size:11px;color:#166534;font-weight:700;">(' + commCharges.selectedAddons.length + ' items selected)</span>') : '<span id="commAddonsCountBadge" style="display:none;font-size:11px;color:#166534;font-weight:700;"></span>') +
        '</div></td>' +
        '<td colspan="3" style="text-align:right;white-space:nowrap">' +
        '<div style="display:inline-flex;align-items:center;justify-content:flex-end;gap:4px">' +
        '<span style="font-size:11px;color:#64748B;font-weight:600">₹</span>' +
        '<input type="number" min="0" step="any" class="comm-input" data-key="additionalAccessories" value="' + (commCharges.additionalAccessories || '') + '" placeholder="enter amount"' + (commSummary.accessoriesEnabled ? '' : ' disabled') + '>' +
        '<span style="font-size:11px;color:#94A3B8">.00</span>' +
        '</div></td></tr>' +
        (commCharges.selectedAddons && commCharges.selectedAddons.length ? ('<tr id="commRowAccessoriesList"><td colspan="4"></td><td colspan="7" style="background:#FAF6F0;padding:8px 14px;font-size:11.5px;color:#334155;border-left:3px solid #08231B;">' +
          commCharges.selectedAddons.map(function (it) {
            var q = it.qty !== undefined ? it.qty : 1;
            var r = (it.customRate !== undefined && it.customRate !== null && it.customRate !== '') ? Number(it.customRate) : Number(it.rate || 0);
            var a = it.amount !== undefined ? Number(it.amount) : Math.round(q * r);
            var uText = (it.unit === 'meter') ? (q + ' meters @ ₹' + r.toLocaleString('en-IN') + '/m') :
              ((it.unit === 'sqft') ? (q + ' sq.ft @ ₹' + r.toLocaleString('en-IN') + '/sqft') :
                ('Qty: ' + q + (r > 0 ? (' @ ₹' + r.toLocaleString('en-IN')) : '')));
            return '<div style="margin:2px 0;">• <b>' + (it.name || 'Accessory') + '</b> (' + uText + ') &mdash; ₹' + a.toLocaleString('en-IN') + '</div>';
          }).join('') +
          '</td></tr>') : '') +

        // Accessories - Set 2 (Option B) (Enable/Disable + amount + catalog selector button)
        '<tr class="comm-charge-row" id="commRowAccessoriesSet2" style="' + (commSummary.accessoriesSet2Enabled ? '' : 'opacity:0.55;') + '">' +
        '<td colspan="4"></td>' +
        '<td colspan="4" class="bold">' +
        '<div style="display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
        '<label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" class="comm-toggle" data-toggle="accessoriesSet2Enabled"' + (commSummary.accessoriesSet2Enabled ? ' checked' : '') + '> Accessories — Set 2 (Option B)</label>' +
        '<button type="button" class="btn btn-sm" id="btnOpenAddonsPickerSet2" style="background:#0F766E;color:#fff;border-radius:5px;font-size:11px;font-weight:700;padding:2px 8px;cursor:pointer;">🛍️ Select Set 2 (69 Items)</button>' +
        (commCharges.selectedAddonsSet2 && commCharges.selectedAddonsSet2.length ? ('<span id="commAddonsSet2CountBadge" style="font-size:11px;color:#0F766E;font-weight:700;">(' + commCharges.selectedAddonsSet2.length + ' items selected)</span>') : '<span id="commAddonsSet2CountBadge" style="display:none;font-size:11px;color:#0F766E;font-weight:700;"></span>') +
        '</div></td>' +
        '<td colspan="3" style="text-align:right;white-space:nowrap">' +
        '<div style="display:inline-flex;align-items:center;justify-content:flex-end;gap:4px">' +
        '<span style="font-size:11px;color:#64748B;font-weight:600">₹</span>' +
        '<input type="number" min="0" step="any" class="comm-input" data-key="additionalAccessoriesSet2" value="' + (commCharges.additionalAccessoriesSet2 || '') + '" placeholder="enter amount"' + (commSummary.accessoriesSet2Enabled ? '' : ' disabled') + '>' +
        '<span style="font-size:11px;color:#94A3B8">.00</span>' +
        '</div></td></tr>' +
        (commCharges.selectedAddonsSet2 && commCharges.selectedAddonsSet2.length ? ('<tr id="commRowAccessoriesSet2List"><td colspan="4"></td><td colspan="7" style="background:#F0FDFA;padding:8px 14px;font-size:11.5px;color:#134E4A;border-left:3px solid #0F766E;">' +
          commCharges.selectedAddonsSet2.map(function (it) {
            var q = it.qty !== undefined ? it.qty : 1;
            var r = (it.customRate !== undefined && it.customRate !== null && it.customRate !== '') ? Number(it.customRate) : Number(it.rate || 0);
            var a = it.amount !== undefined ? Number(it.amount) : Math.round(q * r);
            var uText = (it.unit === 'meter') ? (q + ' meters @ ₹' + r.toLocaleString('en-IN') + '/m') :
              ((it.unit === 'sqft') ? (q + ' sq.ft @ ₹' + r.toLocaleString('en-IN') + '/sqft') :
                ('Qty: ' + q + (r > 0 ? (' @ ₹' + r.toLocaleString('en-IN')) : '')));
            return '<div style="margin:2px 0;">• <b>' + (it.name || 'Accessory') + '</b> (' + uText + ') &mdash; ₹' + a.toLocaleString('en-IN') + '</div>';
          }).join('') +
          '</td></tr>') : '') +

        // Add ons (Enable/Disable + amount + catalog selector button)
        '<tr class="comm-charge-row" id="commRowAppliances" style="' + (commSummary.appliancesEnabled ? '' : 'opacity:0.55;') + '">' +
        '<td colspan="4"></td>' +
        '<td colspan="4" class="bold">' +
        '<div style="display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
        '<label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" class="comm-toggle" data-toggle="appliancesEnabled"' + (commSummary.appliancesEnabled ? ' checked' : '') + '> Add ons</label>' +
        '<button type="button" class="btn btn-sm" id="btnOpenCustomAddonsConfigurator" style="background:#047857;color:#fff;border-radius:5px;font-size:11px;font-weight:700;padding:2px 8px;cursor:pointer;">🛍️ Select Add-Ons (Regular / Premium)</button>' +
        (commCharges.selectedCustomAddons && commCharges.selectedCustomAddons.length ? ('<span id="commCustomAddonsCountBadge" style="font-size:11px;color:#047857;font-weight:700;">(' + commCharges.selectedCustomAddons.length + ' items selected)</span>') : '<span id="commCustomAddonsCountBadge" style="display:none;font-size:11px;color:#047857;font-weight:700;"></span>') +
        '</div></td>' +
        '<td colspan="3" style="text-align:right;white-space:nowrap">' +
        '<div style="display:inline-flex;align-items:center;justify-content:flex-end;gap:4px">' +
        '<span style="font-size:11px;color:#64748B;font-weight:600">₹</span>' +
        '<input type="number" min="0" step="any" class="comm-input" data-key="appliances" value="' + (commCharges.appliances || '') + '" placeholder="enter amount"' + (commSummary.appliancesEnabled ? '' : ' disabled') + '>' +
        '<span style="font-size:11px;color:#94A3B8">.00</span>' +
        '</div></td></tr>' +
        (commCharges.selectedCustomAddons && commCharges.selectedCustomAddons.length ? ('<tr id="commRowCustomAddonsList"><td colspan="4"></td><td colspan="7" style="background:#FAF6F0;padding:8px 14px;font-size:11.5px;color:#334155;border-left:3px solid #047857;">' +
          commCharges.selectedCustomAddons.map(function (ap) {
            var gBadge = ap.grade === 'premium' ? ' <span style="color:#B45309;font-weight:700;">[⭐ Premium]</span>' : ' <span style="color:#0369A1;font-weight:700;">[⚪ Regular]</span>';
            var r = (ap.rate !== undefined && ap.rate !== null && ap.rate !== '') ? Number(ap.rate) : 0;
            var dimText = (ap.length > 0 && ap.width > 0)
              ? (' (' + ap.length + '\' &times; ' + ap.width + '\' = ' + ap.qty + ' sq.ft' + (r > 0 ? (' @ ₹' + r.toLocaleString('en-IN') + '/sqft') : '') + ')')
              : (' (Qty: ' + (ap.qty || 1) + (r > 0 ? (' @ ₹' + r.toLocaleString('en-IN')) : '') + ')');
            var a = ap.amount !== undefined ? Number(ap.amount) : Math.round((ap.qty || 1) * r);
            return '<div style="margin:2px 0;">• <b>' + (ap.name || 'Add-on') + '</b> &mdash; ' + (ap.gradeName ? ap.gradeName : '') + gBadge + dimText + ' &mdash; ₹' + a.toLocaleString('en-IN') + '</div>';
          }).join('') +
          '</td></tr>') : '') +

        // Design Charges (Standard Slab - Untouchable / Non-editable)
        '<tr class="comm-charge-row">' +
        '<td colspan="4"></td>' +
        '<td colspan="4" class="bold">Design Charges' +
        (commSummary.activeSlab ? (' <small style="color:#64748B;font-weight:normal;">(' + commSummary.activeSlab.label + ')</small>') : '') +
        '</td>' +
        '<td colspan="3" style="text-align:right;white-space:nowrap">' +
        '<div style="display:inline-flex;align-items:center;justify-content:flex-end;gap:6px">' +
        '<span style="font-size:12px;font-weight:700;color:#0F172A;">₹</span>' +
        '<span id="commDesignAmount" class="bold" style="font-family:var(--mono);font-size:12px;display:inline-block;min-width:70px">' + commSummary.designAmount.toLocaleString('en-IN') + '.00</span>' +
        '</div></td></tr>' +

        // Freight Charges (2.5% + Enable/Disable)
        '<tr class="comm-charge-row" id="commRowFreight" style="' + (commSummary.freightEnabled ? '' : 'opacity:0.55;') + '">' +
        '<td colspan="4"></td>' +
        '<td colspan="4" class="bold"><label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" class="comm-toggle" data-toggle="freightEnabled"' + (commSummary.freightEnabled ? ' checked' : '') + '> Freight Charges</label></td>' +
        '<td colspan="3" style="text-align:right;white-space:nowrap">' +
        '<div style="display:inline-flex;align-items:center;justify-content:flex-end;gap:6px">' +
        '<input type="number" min="0" max="100" step="any" class="comm-input" data-key="freightPercent" value="' + commSummary.freightPercent + '" style="width:55px" placeholder="2.5"' + (commSummary.freightEnabled ? '' : ' disabled') + '>' +
        '<span style="font-size:11px;color:#64748B;font-weight:600">% &nbsp;=&nbsp; ₹</span>' +
        '<span id="commFreightAmount" class="bold" style="font-family:var(--mono);font-size:12px;display:inline-block;min-width:70px">' + commSummary.freightAmount.toLocaleString('en-IN') + '.00</span>' +
        '</div></td></tr>' +

        // Discount on Wood Work (replaces Promotional Discount)
        '<tr class="comm-charge-row">' +
        '<td colspan="4"></td>' +
        '<td colspan="4" class="bold text-red">Discount on Wood Work</td>' +
        '<td colspan="3" style="text-align:right;white-space:nowrap">' +
        '<div style="display:inline-flex;align-items:center;justify-content:flex-end;gap:6px">' +
        '<span style="font-size:11px;color:#DC2626;font-weight:600">(-)</span>' +
        '<input type="number" min="0" max="100" step="any" class="comm-input is-discount" data-key="discountPercent" value="' + (commSummary.discountPercent || '') + '" style="width:55px" placeholder="enter %">' +
        '<span style="font-size:11px;color:#DC2626;font-weight:600">% &nbsp;=&nbsp; (-) ₹</span>' +
        '<span id="commDiscountAmount" class="bold text-red" style="font-family:var(--mono);font-size:12px;display:inline-block;min-width:70px">' + commSummary.discountAmount.toLocaleString('en-IN') + '.00</span>' +
        '</div></td></tr>' +

        // Discount on Design Charge (Fixed 60% Standard - Untouchable / Non-editable)
        '<tr class="comm-charge-row">' +
        '<td colspan="4"></td>' +
        '<td colspan="4" class="bold text-red">Discount on Design Charge</td>' +
        '<td colspan="3" style="text-align:right;white-space:nowrap">' +
        '<div style="display:inline-flex;align-items:center;justify-content:flex-end;gap:6px">' +
        '<span style="font-size:12px;font-weight:700;color:#DC2626;">60% &nbsp;=&nbsp; (-) ₹</span>' +
        '<span id="commAdpAmount" class="bold text-red" style="font-family:var(--mono);font-size:12px;display:inline-block;min-width:70px">' + commSummary.adpAmount.toLocaleString('en-IN') + '.00</span>' +
        '</div></td></tr>' +

        // GRAND TOTAL (WITHOUT GST)
        '<tr class="taxable-row">' +
        '<td colspan="4"></td>' +
        '<td colspan="4" class="bold" style="font-size:12px">GRAND TOTAL (WITHOUT GST)</td>' +
        '<td colspan="3" class="c-num bold" id="commNetTaxable" style="font-size:13px;color:#1E3A8A">₹ ' + commSummary.netValue.toLocaleString('en-IN') + '.00</td>' +
        '</tr>' +

        // GST (Enable/Disable)
        '<tr class="comm-charge-row" id="commRowGst" style="background:#F8FAFC;' + (commSummary.gstEnabled ? '' : 'opacity:0.55;') + '">' +
        '<td colspan="4"></td>' +
        '<td colspan="4" class="bold"><label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" class="comm-toggle" data-toggle="gstEnabled"' + (commSummary.gstEnabled ? ' checked' : '') + '> GST</label></td>' +
        '<td colspan="3" style="text-align:right;white-space:nowrap">' +
        '<div style="display:inline-flex;align-items:center;justify-content:flex-end;gap:6px">' +
        '<span style="font-size:11px;color:#64748B">Rate:</span>' +
        '<input type="number" min="0" max="100" step="any" class="comm-input" data-key="gstPercent" value="' + commSummary.gstPercent + '" style="width:55px" placeholder="18"' + (commSummary.gstEnabled ? '' : ' disabled') + '>' +
        '<span style="font-size:11px;color:#64748B;font-weight:600">% &nbsp;=&nbsp; ₹</span>' +
        '<span id="commGstAmount" class="bold" style="font-family:var(--mono);font-size:12px;display:inline-block;min-width:70px">' + commSummary.gstAmount.toLocaleString('en-IN') + '.00</span>' +
        '</div></td></tr>' +

        '<tr class="grand-row">' +
        '<td colspan="4"></td>' +
        '<td colspan="4" class="bold grand-lbl" id="commFinalLabel" style="font-size:13px">' + (commSummary.gstEnabled ? 'FINAL TOTAL (WITH GST)' : 'FINAL TOTAL') + '</td>' +
        '<td colspan="3" class="c-num bold grand-val" id="commFinalTotal" style="font-size:14px">INR ' + commSummary.grandTotal.toLocaleString('en-IN') + '.00</td>' +
        '</tr>' +
        // YOUR SAVINGS
        '<tr style="background:#ECFDF5;">' +
        '<td colspan="4"></td>' +
        '<td colspan="4" class="bold" style="font-size:12.5px;color:#166534;">YOUR SAVINGS</td>' +
        '<td colspan="3" class="c-num bold" id="commTotalSavings" style="font-size:13.5px;color:#166534;">₹ ' + (commSummary.totalSavings || 0).toLocaleString('en-IN') + '.00</td>' +
        '</tr>' +

        // ── ACCESSORIES, ADD-ONS & TOTAL INVESTMENT (DOWN AFTER SAVINGS) ──
        '<tr class="sec-bar-row" style="background:#08231B;color:#fff;"><td colspan="11"><b>Accessories &amp; Add ons (Down After Savings)</b></td></tr>' +
        '<tr>' +
        '<td colspan="4"></td>' +
        '<td colspan="4" class="bold">Accessories &amp; Add ons Subtotal</td>' +
        '<td colspan="3" class="c-num bold" id="commAddonsSubtotal">₹ ' + (commSummary.addonsTotal || 0).toLocaleString('en-IN') + '.00</td>' +
        '</tr>' +
        '<tr style="background:#ECFDF5;border-top:1.5px solid #16A34A;">' +
        '<td colspan="4"></td>' +
        '<td colspan="4" class="bold" style="font-size:13px;color:#08231B;">TOTAL PROJECT INVESTMENT (PROPOSAL + ADD-ONS)</td>' +
        '<td colspan="3" class="c-num bold" id="commTotalInvestment" style="font-size:14px;color:#166534;">INR ' + (commSummary.totalInvestmentWithAddons || 0).toLocaleString('en-IN') + '.00</td>' +
        '</tr>' +
        '</tbody></table></div>';

      // History Snapshots if available
      if (this.project.quotationHistory && this.project.quotationHistory.length > 0) {
        html += '<h3 class="boq-sec-title" style="margin-top:24px">Issued Quotation History</h3>' +
          '<table class="boq-table">' +
          '<thead><tr><th>Version</th><th>Label / Note</th><th>Date Issued</th><th class="r">Locked Total (' + sym + ')</th></tr></thead>' +
          '<tbody>';
        for (var h = 0; h < this.project.quotationHistory.length; h++) {
          var qh = this.project.quotationHistory[h];
          html += '<tr>' +
            '<td><b>v' + qh.version + '</b></td>' +
            '<td>' + qh.label + (qh.notes ? ' (' + qh.notes + ')' : '') + '</td>' +
            '<td>' + new Date(qh.dateLocked).toLocaleString() + '</td>' +
            '<td class="r bold">' + qh.quotation.grandTotal.toLocaleString('en-IN') + '</td>' +
            '</tr>';
        }
        html += '</tbody></table>';
      }

      html += '</div>';
      boqEl.innerHTML = html;

      function refreshCommercialDom() {
        var summary = self.computeCommercialSummary(quote.subtotalWoodwork, self.project.commercialCharges);
        var designAmtEl = document.getElementById('commDesignAmount');
        if (designAmtEl) designAmtEl.textContent = summary.designAmount.toLocaleString('en-IN') + '.00';
        var adpInp = boqEl.querySelector('.comm-input[data-key="adpPercent"]');
        if (adpInp) {
          adpInp.value = summary.adpPercent;
        }
        var freightAmtEl = document.getElementById('commFreightAmount');
        if (freightAmtEl) freightAmtEl.textContent = summary.freightAmount.toLocaleString('en-IN') + '.00';
        var discAmtEl = document.getElementById('commDiscountAmount');
        if (discAmtEl) discAmtEl.textContent = summary.discountAmount.toLocaleString('en-IN') + '.00';
        var adpAmtEl = document.getElementById('commAdpAmount');
        if (adpAmtEl) adpAmtEl.textContent = summary.adpAmount.toLocaleString('en-IN') + '.00';
        var netEl = document.getElementById('commNetTaxable');
        if (netEl) netEl.textContent = '₹ ' + summary.netValue.toLocaleString('en-IN') + '.00';
        var gstAmtEl = document.getElementById('commGstAmount');
        if (gstAmtEl) gstAmtEl.textContent = summary.gstAmount.toLocaleString('en-IN') + '.00';
        var finalLblEl = document.getElementById('commFinalLabel');
        if (finalLblEl) finalLblEl.textContent = summary.gstEnabled ? 'FINAL TOTAL (WITH GST)' : 'FINAL TOTAL';
        var finalEl = document.getElementById('commFinalTotal');
        if (finalEl) finalEl.textContent = 'INR ' + summary.grandTotal.toLocaleString('en-IN') + '.00';
        var savEl = document.getElementById('commTotalSavings');
        if (savEl) savEl.textContent = '₹ ' + (summary.totalSavings || 0).toLocaleString('en-IN') + '.00';
        var addSubEl = document.getElementById('commAddonsSubtotal');
        if (addSubEl) addSubEl.textContent = '₹ ' + (summary.addonsTotal || 0).toLocaleString('en-IN') + '.00';
        var totInvEl = document.getElementById('commTotalInvestment');
        if (totInvEl) totInvEl.textContent = 'INR ' + (summary.totalInvestmentWithAddons || 0).toLocaleString('en-IN') + '.00';
        var badgeEl = document.getElementById('commAddonsCountBadge');
        if (badgeEl) {
          var selCount = (self.project.commercialCharges && self.project.commercialCharges.selectedAddons) ? self.project.commercialCharges.selectedAddons.length : 0;
          if (selCount > 0) {
            badgeEl.textContent = '(' + selCount + ' items selected)';
            badgeEl.style.display = 'inline';
          } else {
            badgeEl.style.display = 'none';
          }
        }
        var badgeSet2El = document.getElementById('commAddonsSet2CountBadge');
        if (badgeSet2El) {
          var selCount2 = (self.project.commercialCharges && self.project.commercialCharges.selectedAddonsSet2) ? self.project.commercialCharges.selectedAddonsSet2.length : 0;
          if (selCount2 > 0) {
            badgeSet2El.textContent = '(' + selCount2 + ' items selected)';
            badgeSet2El.style.display = 'inline';
          } else {
            badgeSet2El.style.display = 'none';
          }
        }
        var headerTotalEl = document.getElementById('boqHeaderTotalAmount');
        if (headerTotalEl) headerTotalEl.textContent = 'INR ' + summary.grandTotal.toLocaleString('en-IN') + '.00';
      }

      // Commercial Charges live input bindings
      var commInputs = boqEl.querySelectorAll('.comm-input');
      commInputs.forEach(function (inp) {
        inp.addEventListener('input', function () {
          var key = inp.getAttribute('data-key');
          if (!key) return;
          var val = parseFloat(inp.value);
          if (isNaN(val)) val = 0;

          self.project.commercialCharges = self.project.commercialCharges || {};
          self.project.commercialCharges[key] = val;
          refreshCommercialDom();
          self.saveToLocalStorage();
          if (typeof self.queueAutoSave === 'function') self.queueAutoSave(500, 'update_commercial');
        });
      });
      // Enable / Disable toggles for Accessories, Appliances, Freight & GST
      var commToggles = boqEl.querySelectorAll('.comm-toggle');
      commToggles.forEach(function (chk) {
        chk.addEventListener('change', function () {
          var tKey = chk.getAttribute('data-toggle');
          if (!tKey) return;
          self.project.commercialCharges = self.project.commercialCharges || {};
          self.project.commercialCharges[tKey] = !!chk.checked;
          var tr = chk.closest('tr');
          if (tr) {
            tr.style.opacity = chk.checked ? '' : '0.55';
            tr.querySelectorAll('.comm-input').forEach(function (el) { el.disabled = !chk.checked; });
          }
          refreshCommercialDom();
          self.saveToLocalStorage();
          if (typeof self.queueAutoSave === 'function') self.queueAutoSave(400, 'update_commercial_toggle');
        });
      });

      // Commercial Status dropdown bindings (Rows 7-12)
      var commStatusSelects = boqEl.querySelectorAll('.comm-status-select');
      commStatusSelects.forEach(function (sel) {
        sel.addEventListener('change', function () {
          var key = sel.getAttribute('data-key');
          if (!key) return;
          self.project.commercialCharges = self.project.commercialCharges || {};
          self.project.commercialCharges[key] = sel.value;
          if (key === 'surabhiDesignSlab') {
            refreshCommercialDom();
            self.saveToLocalStorage();
            return;
          }
          if (sel.value === 'Included') {
            sel.className = 'comm-status-select is-included';
          } else if (sel.value === 'Complementary') {
            sel.className = 'comm-status-select is-complementary';
          } else {
            sel.className = 'comm-status-select';
          }
          self.saveToLocalStorage();
        });
      });

      var btnAddonsPicker = boqEl.querySelector('#btnOpenAddonsPicker');
      if (btnAddonsPicker) {
        btnAddonsPicker.addEventListener('click', function () {
          self.openAddonsPickerModal(function () {
            self.renderBOQ(true);
            self.saveToLocalStorage();
            if (typeof self.queueAutoSave === 'function') self.queueAutoSave(200, 'update_accessories_set1');
          }, 1);
        });
      }

      var btnAddonsPickerSet2 = boqEl.querySelector('#btnOpenAddonsPickerSet2');
      if (btnAddonsPickerSet2) {
        btnAddonsPickerSet2.addEventListener('click', function () {
          self.openAddonsPickerModal(function () {
            self.renderBOQ(true);
            self.saveToLocalStorage();
            if (typeof self.queueAutoSave === 'function') self.queueAutoSave(200, 'update_accessories_set2');
          }, 2);
        });
      }

      var btnCustomAddons = boqEl.querySelector('#btnOpenCustomAddonsConfigurator');
      if (btnCustomAddons) {
        btnCustomAddons.addEventListener('click', function () {
          self.openCustomAddonsConfiguratorModal(function () {
            self.renderBOQ(true);
            self.saveToLocalStorage();
            if (typeof self.queueAutoSave === 'function') self.queueAutoSave(200, 'update_custom_addons');
          });
        });
      }

      // Event bindings for BOQ
      var printBtn = document.getElementById('boqPrintBtn');
      if (printBtn) {
        printBtn.addEventListener('click', function () {
          self.downloadPDF();
        });
      }

      var xlsxBtn = document.getElementById('boqXlsxBtn');
      if (xlsxBtn) {
        xlsxBtn.addEventListener('click', function () {
          self.exportXLSX();
        });
      }

      function ensureBOQEngine(cb) {
        if (window.OrbixBOQEngine && window.OrbixA4Drawings) { cb(); return; }
        var ldr = window.OrbixLazyLoader || window.OrbixAssetLoader;
        if (ldr && typeof ldr.loadA4Drawings === 'function') {
          ldr.loadA4Drawings().then(function () { cb(); });
        }
      }

      function getBOQProjectData() {
        var pl = (self.project && self.project.plan) ? self.project.plan : {};
        return {
          project: self.project,
          walls: pl.walls || [],
          openings: pl.openings || [],
          rooms: pl.rooms || [],
          furniture: pl.furniture || []
        };
      }

      function renderFactoryCutlistPanel() {
        var panel = document.getElementById('boqFactoryCutlistPanel');
        var eng = window.OrbixBOQEngine;
        if (!panel || !eng) return;

        var boq = eng.generateBOQ(getBOQProjectData());
        var cfg = eng.config;
        var r = cfg.rates;
        var sum = boq.summary;

        var yieldHtml = Object.keys(boq.nesting).map(function (bk) {
          var g = boq.nesting[bk];
          return '<span style="background:#e0f2fe;color:#0369a1;padding:4px 10px;border-radius:14px;font-size:12px;font-weight:700;">' +
            bk + ': ' + g.sheetCount + ' sheets (' + g.yieldPercent + '% yield)' +
            '</span>';
        }).join(' ');

        var sheetsHtml = '';
        Object.keys(boq.nesting).forEach(function (bk) {
          var g = boq.nesting[bk];
          (g.sheets || []).forEach(function (sh) {
            var offcutTxt = (sh.offcuts && sh.offcuts.length) ? (' · ' + sh.offcuts.length + ' reusable offcut(s)') : '';
            sheetsHtml += '<div style="margin-bottom:12px;background:#fff;padding:10px;border:1px solid #e2e8f0;border-radius:6px;">' +
              '<div style="font-size:12px;font-weight:700;color:#1e3a8a;margin-bottom:6px;">' + bk + ' — Sheet #' + sh.sheetNo + ' (' + sh.placements.length + ' parts, ' + g.yieldPercent + '% yield' + offcutTxt + ')</div>' +
              eng.renderSheetSVG(sh) +
              '</div>';
          });
        });

        var cutRowsHtml = (boq.groupedCutlist || []).map(function (c) {
          return '<tr>' +
            '<td style="padding:4px 8px;border-bottom:1px solid #e2e8f0;font-weight:700;">' + c.unitCode + '</td>' +
            '<td style="padding:4px 8px;border-bottom:1px solid #e2e8f0;">' + c.partName + '</td>' +
            '<td style="padding:4px 8px;border-bottom:1px solid #e2e8f0;font-size:11px;color:#475569;">' + c.boardKey + '</td>' +
            '<td style="padding:4px 8px;border-bottom:1px solid #e2e8f0;text-align:center;">' + c.qty + '</td>' +
            '<td style="padding:4px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">' + c.finH + ' × ' + c.finW + '</td>' +
            '<td style="padding:4px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;color:#1e3a8a;">' + c.cutL + ' × ' + c.cutW + '</td>' +
            '<td style="padding:4px 8px;border-bottom:1px solid #e2e8f0;font-size:11px;">' + c.edgeSummary + '</td>' +
            '<td style="padding:4px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-size:11px;">' + (c.grainLocked ? '🔒 Lock' : '↻ Free') + '</td>' +
            '</tr>';
        }).join('');

        var rowsHtml = boq.lineItems.map(function (li) {
          return '<tr>' +
            '<td style="padding:5px 8px;border-bottom:1px solid #e2e8f0;font-weight:700;">' + li.code + '</td>' +
            '<td style="padding:5px 8px;border-bottom:1px solid #e2e8f0;">' + li.desc + '</td>' +
            '<td style="padding:5px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">' + li.qty + ' ' + li.unit + '</td>' +
            '<td style="padding:5px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">₹ ' + Math.round(li.rate).toLocaleString('en-IN') + '</td>' +
            '<td style="padding:5px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">₹ ' + Math.round(li.amount).toLocaleString('en-IN') + '</td>' +
            '</tr>';
        }).join('');

        panel.innerHTML =
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">' +
          '<div style="font-size:15px;font-weight:800;color:#0f172a;">🏭 Factory 2D Guillotine Cutlist &amp; Unified BOQ</div>' +
          '<div style="display:flex;gap:6px;">' +
          '<button type="button" class="btn small" id="facExportNestDxfBtn" style="background:#1e3a8a;color:#fff;border-color:#1e3a8a;">📐 Nested CNC (.dxf)</button>' +
          '<button type="button" class="btn small" id="facExportCsvBtn" style="background:#0f766e;color:#fff;border-color:#0f766e;">📥 Factory CSV</button>' +
          '</div></div>' +
          '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;margin-bottom:12px;">' +
          '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:6px;padding:8px 10px;"><div style="font-size:11px;color:#64748b;">Net Cut Panels</div><div style="font-size:16px;font-weight:800;color:#0f172a;">' + sum.totalPanels + ' pcs</div></div>' +
          '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:6px;padding:8px 10px;"><div style="font-size:11px;color:#64748b;">8×4 Boards / Yield</div><div style="font-size:16px;font-weight:800;color:#1e3a8a;">' + sum.totalBoardsUsed + ' sheets · ' + (sum.overallYieldPercent || 0) + '%</div></div>' +
          '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:6px;padding:8px 10px;"><div style="font-size:11px;color:#64748b;">Factory Cost (incl. GST)</div><div style="font-size:16px;font-weight:800;color:#0f766e;">₹ ' + sum.grandTotal.toLocaleString('en-IN') + '</div></div>' +
          '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:6px;padding:8px 10px;"><div style="font-size:11px;color:#64748b;">Client Quote (' + sum.clientTier + ')</div><div style="font-size:16px;font-weight:800;color:#b91c1c;">₹ ' + (sum.clientGrandTotal || 0).toLocaleString('en-IN') + '</div></div>' +
          '<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:6px;padding:8px 10px;"><div style="font-size:11px;color:#166534;">Estimated Margin</div><div style="font-size:16px;font-weight:800;color:#166534;">' + (sum.marginPercent || 0) + '% (₹ ' + (sum.marginAmount || 0).toLocaleString('en-IN') + ')</div></div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-bottom:12px;background:#fff;padding:10px;border:1px solid #e2e8f0;border-radius:6px;">' +
          '<label style="font-size:11px;font-weight:600;color:#475569;">18mm BWP Rate (₹)<input type="number" id="facRateBwp" value="' + r.board_18mm_bwp + '" style="width:100%;margin-top:3px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;"></label>' +
          '<label style="font-size:11px;font-weight:600;color:#475569;">18mm HDHMR Rate (₹)<input type="number" id="facRateHdhmr" value="' + r.board_18mm_hdhmr + '" style="width:100%;margin-top:3px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;"></label>' +
          '<label style="font-size:11px;font-weight:600;color:#475569;">8mm Backer Rate (₹)<input type="number" id="facRateBacker" value="' + r.board_8mm_bwp + '" style="width:100%;margin-top:3px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;"></label>' +
          '<label style="font-size:11px;font-weight:600;color:#475569;">Saw Kerf (mm)<input type="number" id="facSawKerf" value="' + cfg.sawKerf + '" min="0" max="12" style="width:100%;margin-top:3px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;"></label>' +
          '<label style="font-size:11px;font-weight:600;color:#475569;">Lam. Wastage (%)<input type="number" id="facLamWastage" value="' + Math.round((cfg.laminateWastage - 1) * 100) + '" min="0" max="40" style="width:100%;margin-top:3px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;"></label>' +
          '<label style="font-size:11px;font-weight:600;color:#475569;">GST (%)<input type="number" id="facGstPct" value="' + cfg.gstPercent + '" min="0" max="28" style="width:100%;margin-top:3px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;"></label>' +
          '</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">' + yieldHtml + '</div>' +
          '<div style="overflow-x:auto;margin-bottom:14px;">' +
          '<table style="width:100%;border-collapse:collapse;font-size:12px;background:#fff;border:1px solid #e2e8f0;">' +
          '<thead><tr style="background:#0f172a;color:#fff;"><th style="padding:6px 8px;text-align:left;">Code</th><th style="padding:6px 8px;text-align:left;">Description</th><th style="padding:6px 8px;text-align:right;">Qty</th><th style="padding:6px 8px;text-align:right;">Rate</th><th style="padding:6px 8px;text-align:right;">Amount</th></tr></thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
          '<tfoot><tr style="background:#f0fdf4;font-weight:800;"><td colspan="4" style="padding:8px;text-align:right;">Sub-Total: ₹ ' + sum.subTotal.toLocaleString('en-IN') + ' | GST (' + sum.gstPercent + '%): ₹ ' + sum.gstAmount.toLocaleString('en-IN') + '</td><td style="padding:8px;text-align:right;">₹ ' + sum.grandTotal.toLocaleString('en-IN') + '</td></tr></tfoot>' +
          '</table></div>' +
          '<div style="font-size:13px;font-weight:800;color:#0f172a;margin:8px 0 6px;">📋 Exact Panel Cutlist (Per-Edge PVC Banding Deducted)</div>' +
          '<div style="max-height:260px;overflow:auto;margin-bottom:14px;border:1px solid #e2e8f0;border-radius:6px;">' +
          '<table style="width:100%;border-collapse:collapse;font-size:11.5px;background:#fff;">' +
          '<thead style="position:sticky;top:0;background:#1e293b;color:#fff;"><tr><th style="padding:5px 8px;text-align:left;">Unit</th><th style="padding:5px 8px;text-align:left;">Part</th><th style="padding:5px 8px;text-align:left;">Board</th><th style="padding:5px 8px;text-align:center;">Qty</th><th style="padding:5px 8px;text-align:right;">Finished (mm)</th><th style="padding:5px 8px;text-align:right;">Net Cut (mm)</th><th style="padding:5px 8px;text-align:left;">Edge Banding</th><th style="padding:5px 8px;text-align:center;">Grain</th></tr></thead>' +
          '<tbody>' + cutRowsHtml + '</tbody>' +
          '</table></div>' +
          '<div style="font-size:13px;font-weight:800;color:#0f172a;margin:8px 0 6px;">📐 2440 × 1220 mm Guillotine Sheet Layouts (Green = Reusable Offcuts)</div>' +
          '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:10px;max-height:520px;overflow:auto;">' + sheetsHtml + '</div>';

        function bindTune(id, setter) {
          var inp = document.getElementById(id);
          if (inp) inp.addEventListener('change', function () {
            var v = parseFloat(inp.value);
            if (!isNaN(v) && v >= 0) { setter(v); renderFactoryCutlistPanel(); }
          });
        }
        bindTune('facRateBwp', function (v) { r.board_18mm_bwp = v; });
        bindTune('facRateHdhmr', function (v) { r.board_18mm_hdhmr = v; });
        bindTune('facRateBacker', function (v) { r.board_8mm_bwp = v; });
        bindTune('facSawKerf', function (v) { cfg.sawKerf = v; });
        bindTune('facLamWastage', function (v) { cfg.laminateWastage = 1 + (v / 100); });
        bindTune('facGstPct', function (v) { cfg.gstPercent = v; });

        var dxfBtn = document.getElementById('facExportNestDxfBtn');
        if (dxfBtn) dxfBtn.addEventListener('click', function () { eng.exportNestedDXF(getBOQProjectData()); });
        var csvBtn = document.getElementById('facExportCsvBtn');
        if (csvBtn) csvBtn.addEventListener('click', function () { eng.exportCSV(getBOQProjectData()); });
      }

      var facCutBtn = document.getElementById('boqFactoryCutlistBtn');
      if (facCutBtn) {
        facCutBtn.addEventListener('click', function () {
          var panel = document.getElementById('boqFactoryCutlistPanel');
          if (!panel) return;
          if (panel.style.display === 'none') {
            panel.style.display = 'block';
            ensureBOQEngine(renderFactoryCutlistPanel);
          } else {
            panel.style.display = 'none';
          }
        });
      }

      var facCsvBtnTop = document.getElementById('boqFactoryCsvBtn');
      if (facCsvBtnTop) {
        facCsvBtnTop.addEventListener('click', function () {
          ensureBOQEngine(function () {
            if (window.OrbixBOQEngine) window.OrbixBOQEngine.exportCSV(getBOQProjectData());
          });
        });
      }

      var shareQuoteBtn = document.getElementById('boqShareQuoteBtn');
      if (shareQuoteBtn) {
        shareQuoteBtn.addEventListener('click', function () {
          if (window.OrbixClientQuote) {
            window.OrbixClientQuote.openModal(self);
          } else if (window.OrbixLazyLoader && typeof window.OrbixLazyLoader.loadClientQuote === 'function') {
            window.OrbixLazyLoader.loadClientQuote().then(function () {
              if (window.OrbixClientQuote) window.OrbixClientQuote.openModal(self);
            });
          }
        });
      }

      var quoteHistBtn = document.getElementById('boqQuoteHistoryBtn');
      if (quoteHistBtn) {
        quoteHistBtn.addEventListener('click', function () {
          if (window.OrbixRouter && typeof window.OrbixRouter.navigateTo === 'function') {
            window.OrbixRouter.navigateTo('quote-history', false);
          } else if (typeof window.setView === 'function') {
            window.setView('quote-history');
          }
        });
      }

      var editDetailsBtn = document.getElementById('boqEditDetailsBtn');
      if (editDetailsBtn) {
        editDetailsBtn.addEventListener('click', function () {
          if (window.OrbixProjects && typeof window.OrbixProjects.openEditProjectModal === 'function') {
            window.OrbixProjects.openEditProjectModal(window.OrbixProjects.activeProjectId);
            return;
          }
          var modal = document.getElementById('editProjectMetaModal');
          if (modal) modal.classList.add('is-open');
        });
      }

      var resetFilterBtn = document.getElementById('boqResetFilterBtn');
      if (resetFilterBtn) {
        resetFilterBtn.addEventListener('click', function () {
          self.selectedBOQRooms = ['all'];
          self.renderBOQ();
        });
      }

      // Floor filter pill clicks
      var floorFilterBtns = boqEl.querySelectorAll('.floor-filter-pill');
      floorFilterBtns.forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          var fTarget = btn.getAttribute('data-floor') || 'all';
          self.selectedBOQFloor = fTarget;
          self.renderBOQ();
        });
      });

      // Room filter pill clicks & Stat card clicks
      var roomFilterBtns = boqEl.querySelectorAll('.room-filter-pill, .boq-room-select-btn');
      roomFilterBtns.forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          var rTarget = btn.getAttribute('data-room');
          if (!rTarget || rTarget === 'all') {
            self.selectedBOQRooms = ['all'];
          } else {
            if (!self.selectedBOQRooms || self.selectedBOQRooms.indexOf('all') !== -1) {
              self.selectedBOQRooms = [rTarget];
            } else {
              var pos = self.selectedBOQRooms.indexOf(rTarget);
              if (pos !== -1) {
                self.selectedBOQRooms.splice(pos, 1);
                if (self.selectedBOQRooms.length === 0) {
                  self.selectedBOQRooms = ['all'];
                }
              } else {
                self.selectedBOQRooms.push(rTarget);
              }
            }
          }
          self.renderBOQ();
        });
      });

      var toggleRcBtn = document.getElementById('boqToggleRateCardBtn');
      var rcDrawer = document.getElementById('rateCardDrawer');
      if (toggleRcBtn && rcDrawer) {
        toggleRcBtn.addEventListener('click', function () {
          rcDrawer.style.display = rcDrawer.style.display === 'none' ? 'block' : 'none';
        });
      }

      var matrixBtn = document.getElementById('boqViewMatrixBtn');
      if (matrixBtn) {
        matrixBtn.addEventListener('click', function () {
          var rcD = document.getElementById('rateCardDrawer');
          var mCard = document.getElementById('fullMatrixCard');
          if (rcD) rcD.style.display = 'block';
          if (mCard) mCard.style.display = mCard.style.display === 'none' ? 'block' : 'none';
        });
      }

      // Tier selector button clicks (Global Working: synchronizes all rooms)
      var pills = boqEl.querySelectorAll('.tier-pill, .matrix-th-btn');
      pills.forEach(function (pill) {
        pill.addEventListener('click', function () {
          var t = pill.getAttribute('data-tier') || 'zappo - el pearl';
          self.project.rateCard = self.project.rateCard || Core.DEFAULT_RATE_CARD;
          self.project.rateCard.selectedTier = t;
          self.project.rateCard.roomTiers = self.project.rateCard.roomTiers || {};
          var pRooms = (self.project.plan && self.project.plan.rooms) || [];
          for (var pr = 0; pr < pRooms.length; pr++) {
            self.project.rateCard.roomTiers[pRooms[pr].id] = t;
            pRooms[pr].variant = t;
          }
          self.project.rateCard.roomTiers['_general'] = t;
          self.saveToLocalStorage();
          self.renderBOQ();
          self.updateUI();
        });
      });

      // Room-wise tier dropdown change
      var roomTierSelects = boqEl.querySelectorAll('.room-tier-select');
      roomTierSelects.forEach(function (sel) {
        sel.addEventListener('change', function (e) {
          e.stopPropagation();
          var rId = sel.getAttribute('data-room-id');
          var chosenTier = sel.value;
          self.project.rateCard = self.project.rateCard || Core.DEFAULT_RATE_CARD;
          self.project.rateCard.roomTiers = self.project.rateCard.roomTiers || {};
          self.project.rateCard.roomTiers[rId] = chosenTier;
          var pRooms = (self.project.plan && self.project.plan.rooms) || [];
          for (var pr = 0; pr < pRooms.length; pr++) {
            if (pRooms[pr].id === rId) {
              pRooms[pr].variant = chosenTier;
              break;
            }
          }
          self.saveToLocalStorage();
          self.renderBOQ();
          self.updateUI();
        });
      });

      var rcSaveBtn = document.getElementById('rc_saveBtn');
      if (rcSaveBtn) {
        rcSaveBtn.addEventListener('click', function () {
          var rc = self.project.rateCard || Core.DEFAULT_RATE_CARD;
          rc.categories.wardrobe.baseRatePerSft = parseFloat(document.getElementById('rc_wardrobe').value) || 1700;
          rc.categories.wardrobe.loftRatePerSft = parseFloat(document.getElementById('rc_loft').value) || 1450;
          rc.categories.kitchen_base.baseRatePerRft = parseFloat(document.getElementById('rc_kbase').value) || 2800;
          rc.categories.kitchen_wall.baseRatePerRft = parseFloat(document.getElementById('rc_kwall').value) || 2100;
          rc.categories.tv_unit.baseRatePerSft = parseFloat(document.getElementById('rc_tv').value) || 1650;
          rc.categories.flooring.baseRatePerSft = parseFloat(document.getElementById('rc_floor').value) || 140;
          rc.laborRates.installationPerSft = parseFloat(document.getElementById('rc_install').value) || 0;
          rc.marginPercent = parseFloat(document.getElementById('rc_margin').value) || 15;
          rc.gstPercent = parseFloat(document.getElementById('rc_gst').value) || 18;

          self.project.rateCard = rc;
          self.saveToLocalStorage();
          self.renderBOQ();
          self.updateUI();
        });
      }

      var lockBtn = document.getElementById('boqLockVersionBtn');
      if (lockBtn) {
        lockBtn.addEventListener('click', function () {
          var label = prompt('Enter a label for this issued quotation snapshot (e.g. Initial Client Meeting, Final Approved):', 'Official Quote v' + ((self.project.quotationHistory || []).length + 1) + '.0');
          if (label) {
            Core.lockQuotationVersion(self.project, label);
            self.saveToLocalStorage();
            self.renderBOQ();
          }
        });
      }
    },

    syncFurnitureWith3DStudio: function () {
      // Safe non-destructive wrapper
      if (!window.S || !this.project || !this.project.plan) return;
      this.syncProjectUnitsTo3DStudio();
    },

    syncFurnitureTransform: function (furnId, pos, rotY, elevation) {
      if (!furnId) return;
      if (!this._dirtyFurnIds) this._dirtyFurnIds = new Set();
      if (!this._dirtyFurnTransforms) this._dirtyFurnTransforms = new Set();
      this._dirtyFurnIds.add(furnId);
      this._dirtyFurnTransforms.add(furnId);

      // If archRenderer group is alive in memory, perform immediate GPU matrix update (< 0.01ms)
      if (this.archRenderer && this.archRenderer.group && typeof this.archRenderer.updateFurnitureTransform === 'function') {
        this.archRenderer.updateFurnitureTransform(furnId, pos, rotY, elevation);
      }
    },

    syncFurnitureDelta: function (furnId, isRemoved) {
      if (!furnId) return;
      if (!this._dirtyFurnIds) this._dirtyFurnIds = new Set();
      this._dirtyFurnIds.add(furnId);

      if (this.archRenderer && this.archRenderer.group) {
        if (isRemoved) {
          if (typeof this.archRenderer.removeFurnitureMesh === 'function') {
            this.archRenderer.removeFurnitureMesh(furnId);
          }
          this._dirtyFurnIds.delete(furnId);
          if (this._dirtyFurnTransforms) this._dirtyFurnTransforms.delete(furnId);
        } else {
          var plan = this.getPlan();
          var furn = plan && plan.furniture && plan.furniture.find(function (it) { return it.id === furnId; });
          if (furn && typeof this.archRenderer.addOrUpdateFurnitureMesh === 'function') {
            this.archRenderer.addOrUpdateFurnitureMesh(furn);
            this._dirtyFurnIds.delete(furnId);
            if (this._dirtyFurnTransforms) this._dirtyFurnTransforms.delete(furnId);
          }
        }
      }
    },

    render3DHome: function (keepCamera, isolatedRoomId, targetFurnId, forceHardRefresh, skipImmediateRender) {
      if (typeof THREE === 'undefined' || !window.__cc || !window.__cc.gl) return;
      var gl = window.__cc.gl;
      var scene = gl.getScene ? gl.getScene() : null;
      if (!scene) return;

      var isDesignActive = isAny3DViewOn();
      if (!isDesignActive) {
        if (targetFurnId) {
          if (!this._dirtyFurnIds) this._dirtyFurnIds = new Set();
          this._dirtyFurnIds.add(targetFurnId);
        } else {
          this._3dDirty = true;
        }
        return;
      }
      if (typeof gl.clearLegacyRoot === 'function') {
        gl.clearLegacyRoot();
      }

      // Ensure sky is daytime radiant sky blue and outer ground is lush lawn grass
      if (!scene.background || !(scene.background instanceof THREE.Color) || scene.background.getHex() !== 0x82C3EC) {
        scene.background = new THREE.Color(0x82C3EC);
      }
      if (!scene.fog && THREE.FogExp2) {
        scene.fog = new THREE.FogExp2(0xE2E8F0, 0.000008);
      }
      var targetGroundMat = (typeof gl.makeGrassGroundMat === 'function')
        ? gl.makeGrassGroundMat()
        : ((typeof gl.makeNeutralGroundMat === 'function') ? gl.makeNeutralGroundMat() : null);
      scene.children.forEach(function (c) {
        if (c.isMesh && c.geometry && c.geometry.type === 'PlaneGeometry' && c.geometry.parameters && c.geometry.parameters.width >= 100000) {
          c.position.y = -105; // Safely below 100mm physical concrete slab
          if (targetGroundMat) {
            if (c.material !== targetGroundMat) {
              c.material = targetGroundMat;
            }
          } else if (c.material) {
            c.material.map = null;
            if (c.material.color) c.material.color.setHex(0x4E8A42);
            c.material.needsUpdate = true;
          }
        }
      });

      if (!this.archRenderer && root.Orbix3D) {
        this.archRenderer = new root.Orbix3D(scene);
      }
      if (this.archRenderer) {
        var proj = this.project || (this.editor && this.editor.project);
        var homeObj = scene.getObjectByName('OrbixHome3D');
        var curProjId = proj ? String(proj.id || proj._projectId || '') : '';
        if (isolatedRoomId !== undefined) {
          this.currentIsolatedRoomId = (isolatedRoomId === 'all' || !isolatedRoomId) ? null : isolatedRoomId;
        }
        if (typeof this.syncFloorFinishUI === 'function') {
          this.syncFloorFinishUI();
        }

        var suppressImmediate = !!(skipImmediateRender || (typeof window !== 'undefined' && window._inSetViewDesign));
        var flushDirtyFurniture = function (uiCtx, rSceneObj) {
          if (!uiCtx._dirtyFurnIds || uiCtx._dirtyFurnIds.size === 0) return false;
          var planP = uiCtx.getPlan();
          var anyUpdated = false;
          if (typeof window !== 'undefined') window._batchUpdating3DFurniture = true;
          try {
            uiCtx._dirtyFurnIds.forEach(function (fId) {
              var it = planP && planP.furniture && planP.furniture.find(function (f) { return f.id === fId; });
              if (it) {
                if (uiCtx._dirtyFurnTransforms && uiCtx._dirtyFurnTransforms.has(fId) && typeof uiCtx.archRenderer.updateFurnitureTransform === 'function') {
                  uiCtx.archRenderer.updateFurnitureTransform(it.id, it.pos, it.rotY, it.elevation, { deferRender: true });
                  anyUpdated = true;
                } else if (typeof uiCtx.archRenderer.addOrUpdateFurnitureMesh === 'function') {
                  uiCtx.archRenderer.addOrUpdateFurnitureMesh(it, { deferRender: true });
                  anyUpdated = true;
                }
              } else if (typeof uiCtx.archRenderer.removeFurnitureMesh === 'function') {
                uiCtx.archRenderer.removeFurnitureMesh(fId, { deferRender: true });
                anyUpdated = true;
              }
            });
          } finally {
            if (typeof window !== 'undefined') window._batchUpdating3DFurniture = false;
          }
          uiCtx._dirtyFurnIds.clear();
          if (uiCtx._dirtyFurnTransforms) uiCtx._dirtyFurnTransforms.clear();
          return anyUpdated;
        };

        // Instant Fast-Path: Only if NOT hard-refreshing, NOT dirty, 3D home already built, and same project!
        if (!forceHardRefresh && !this._3dDirty && homeObj && this.archRenderer.group && this._lastRendered3DProjId === curProjId && isolatedRoomId === undefined && !this._structureDirty) {
          if (targetFurnId) {
            if (!this._dirtyFurnIds) this._dirtyFurnIds = new Set();
            this._dirtyFurnIds.add(targetFurnId);
          }
          var flushedFast = flushDirtyFurniture(this, homeObj);
          this._3dDirty = false;
          if (flushedFast) {
            if (gl.fitShadowBounds) gl.fitShadowBounds();
            if (gl.invalidateShadows) gl.invalidateShadows();
            if (typeof this.updateProjectDetailsBadges === 'function') this.updateProjectDetailsBadges();
          }
          if (!suppressImmediate && flushedFast) {
            if (gl.updateWallCutaway) gl.updateWallCutaway(true);
            if (gl.apply) gl.apply(true);
            if (gl.settle) gl.settle();
          }
          return;
        }
        // Incremental Fast-Path even if _3dDirty was toggled alongside dirty furniture IDs (structure unchanged)
        if (!forceHardRefresh && !this._structureDirty && ((this._dirtyFurnIds && this._dirtyFurnIds.size > 0) || targetFurnId) && homeObj && this.archRenderer.group && this._lastRendered3DProjId === curProjId && isolatedRoomId === undefined) {
          if (targetFurnId) {
            if (!this._dirtyFurnIds) this._dirtyFurnIds = new Set();
            this._dirtyFurnIds.add(targetFurnId);
          }
          var flushedInc = flushDirtyFurniture(this, homeObj);
          this._3dDirty = false;
          if (flushedInc) {
            if (gl.fitShadowBounds) gl.fitShadowBounds();
            if (gl.invalidateShadows) gl.invalidateShadows();
            if (typeof this.updateProjectDetailsBadges === 'function') this.updateProjectDetailsBadges();
          }
          if (!suppressImmediate) {
            if (gl.updateWallCutaway) gl.updateWallCutaway(true);
            if (gl.apply) gl.apply(true);
            if (gl.settle) gl.settle();
          }
          return;
        }
        var prevProjId = this._lastRendered3DProjId;
        this._3dDirty = false;
        this._lastRendered3DProjId = curProjId;

        // Fast-path: If single furniture/decor item placed or modified and 3D home exists, use instant incremental mesh addition!
        if (targetFurnId && homeObj && this.archRenderer.group && typeof this.archRenderer.addOrUpdateFurnitureMesh === 'function') {
          var plan = this.getPlan();
          var targetFurn = plan && plan.furniture && plan.furniture.find(function (it) { return it.id === targetFurnId; });
          if (targetFurn) {
            this.archRenderer.addOrUpdateFurnitureMesh(targetFurn);
            if (gl.invalidateShadows) gl.invalidateShadows();
            if (typeof this.updateProjectDetailsBadges === 'function') this.updateProjectDetailsBadges();
            if (!suppressImmediate) {
              if (gl.apply) gl.apply(true);
              if (gl.settle) gl.settle();
            }
            return;
          }
        }

        if (isolatedRoomId !== undefined) {
          this.currentIsolatedRoomId = (isolatedRoomId === 'all' || !isolatedRoomId) ? null : isolatedRoomId;
        }
        try {
          var canRebuildArchOnly = !forceHardRefresh && prevProjId === curProjId && homeObj && this.archRenderer.group && isolatedRoomId === undefined && this._structureDirty && typeof this.archRenderer.rebuildArchitectureOnly === 'function';
          if (canRebuildArchOnly) {
            this.archRenderer.rebuildArchitectureOnly(proj, this.currentIsolatedRoomId);
            flushDirtyFurniture(this, homeObj);
          } else {
            this.archRenderer.buildHome(proj, this.currentIsolatedRoomId);
          }
          this._structureDirty = false;
          this._3dDirty = false;
          if (this._dirtyFurnIds) this._dirtyFurnIds.clear();
          if (this._dirtyFurnTransforms) this._dirtyFurnTransforms.clear();
          if (gl.fitShadowBounds) gl.fitShadowBounds();
          if (gl.invalidateShadows) gl.invalidateShadows();
        } catch (homeErr) {
          console.error('[Orbix UI] Error building 3D home:', homeErr);
        }
        var homeObj = scene.getObjectByName('OrbixHome3D');
        var selFurnId = null;
        if (this.editor && this.editor.selected && this.editor.selected.length > 0) {
          var selItem = this.editor.selected.find(function (it) { return it.type === 'furniture'; });
          if (selItem) selFurnId = selItem.id;
        } else if (window.S && window.S.units && window.S.units[window.S.active]) {
          selFurnId = window.S.units[window.S.active]._furnId;
        } else if (gl.getGizmoFurnId) {
          selFurnId = gl.getGizmoFurnId();
        }
        if (homeObj) {
          var foundMesh = null;
          homeObj.traverse(function (c) {
            if (c.userData && c.userData.isFurnitureGroup) {
              c.visible = true;
              if (selFurnId && c.userData.furnitureId === selFurnId) {
                foundMesh = c;
              }
            }
          });
          if (foundMesh && gl.gizmoSet && selFurnId) {
            gl.gizmoSet(foundMesh, selFurnId);
          }
        }
        if (!skipImmediateRender && !(typeof window !== 'undefined' && window._inSetViewDesign)) {
          if (!keepCamera && gl.frame) gl.frame();
          if (gl.updateWallCutaway) gl.updateWallCutaway(true);
          if (gl.apply) gl.apply();
          if (gl.settle) gl.settle();
        }
      }
      if (typeof this.updateProjectDetailsBadges === 'function') {
        this.updateProjectDetailsBadges();
      }
    },

    hardRefresh3D: function (opts) {
      opts = opts || {};
      this._3dDirty = true;
      if (typeof this.update3DStudioRoomOptions === 'function') {
        this.update3DStudioRoomOptions();
      }
      if (typeof this.syncProjectUnitsTo3DStudio === 'function') {
        this.syncProjectUnitsTo3DStudio();
      }
      this.render3DHome(opts.keepCamera !== false, undefined, undefined, true);
      if (window.__cc && window.__cc.gl) {
        if (window.__cc.gl.frame && opts.keepCamera === false) window.__cc.gl.frame();
        if (window.__cc.gl.apply) window.__cc.gl.apply();
        if (window.__cc.gl.settle) window.__cc.gl.settle();
        if (window.__cc.gl.updateWallCutaway) window.__cc.gl.updateWallCutaway(true);
      }
      if (typeof window.showToast === 'function' && opts.silent !== true) {
        window.showToast('🔄 3D Studio hard-refreshed from latest 2D floor plan');
      }
    },

    capturePhotorealisticRender: function (options) {
      var gl = window.__cc && window.__cc.gl;
      if (!gl || typeof gl.snapshot !== 'function') {
        if (typeof window.toast === 'function') window.toast('3D Studio is not active.');
        return;
      }
      options = options || { mode: 'auto' };
      var isAuto = (options.mode === 'auto' || options.mode === 'focused');
      var useEnscapeFx = !!options.enscapeFX;
      var modeTitle = useEnscapeFx ? 'Enscape 4K FX' : (isAuto ? 'Auto-Placement' : 'Custom View');
      if (typeof window.toast === 'function') {
        window.toast('📸 Rendering ' + (options.targetWidth === 3840 ? '4K' : '8K') + ' Photorealistic Snapshot (' + modeTitle + ')...');
      }
      setTimeout(function () {
        var snapOpts = { format: 'png', quality: 1.0, mode: isAuto ? 'auto' : 'custom', enscapeFX: useEnscapeFx };
        var dataUrl = null;
        var resLabel = '4k';
        if (options.targetWidth && options.targetHeight) {
          dataUrl = gl.snapshot(options.targetWidth, options.targetHeight, snapOpts);
          resLabel = options.label || (options.targetWidth >= 7680 ? '8k' : '4k');
        } else {
          dataUrl = gl.snapshot(7680, 4320, snapOpts);
          resLabel = '8k';
          if (!dataUrl) {
            dataUrl = gl.snapshot(3840, 2160, snapOpts);
            resLabel = '4k';
          }
        }
        if (!dataUrl) {
          dataUrl = gl.snapshot(1920, 1080, snapOpts);
          resLabel = 'hd';
        }
        if (typeof options.onDone === 'function') {
          try { options.onDone(dataUrl); } catch (_) {}
        }
        if (dataUrl) {
          var a = document.createElement('a');
          a.href = dataUrl;
          var projTitle = (window.OrbixUI && window.OrbixUI.project && window.OrbixUI.project.meta && window.OrbixUI.project.meta.title) || 'orbix-studio';
          var modeSlug = isAuto ? 'auto-placement' : 'custom-view';
          var isJpg = dataUrl.indexOf('data:image/jpeg') === 0;
          var ext = isJpg ? '.jpg' : '.png';
          a.download = projTitle.toLowerCase().replace(/\s+/g, '-') + '-' + modeSlug + '-' + resLabel + '-render' + ext;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          if (typeof window.toast === 'function') {
            window.toast('✨ ' + resLabel.toUpperCase() + ' ' + modeTitle + ' Render Downloaded!');
          }
        } else {
          if (typeof window.toast === 'function') {
            window.toast('⚠️ Snapshot could not be generated on this device.');
          }
        }
      }, 80);
    },

    getUnitSVG: function (itemOrCat) {
      var item = itemOrCat;
      var cat = '';
      if (typeof itemOrCat === 'string') {
        cat = itemOrCat.toLowerCase();
        item = { category: cat, name: cat };
      } else if (itemOrCat && typeof itemOrCat === 'object') {
        cat = (itemOrCat.category || '').toLowerCase();
      } else {
        item = {};
      }

      // 1. Try to match exact catalog item from Core.FURNITURE_CATALOG
      var catalogItem = null;
      var catalog = (typeof Core !== 'undefined' && Core.FURNITURE_CATALOG) ? Core.FURNITURE_CATALOG : [];
      var targetId = (item.catalogId || item.id || item.code || '').toLowerCase();
      var targetName = (item.name || '').trim().toLowerCase();

      // Direct ID / code match
      if (targetId) {
        for (var i = 0; i < catalog.length; i++) {
          var cId = (catalog[i].id || '').toLowerCase();
          var cCode = (catalog[i].code || '').toLowerCase();
          if (cId === targetId || cCode === targetId) {
            catalogItem = catalog[i];
            break;
          }
        }
      }

      // Exact name match
      if (!catalogItem && targetName) {
        for (var j = 0; j < catalog.length; j++) {
          if ((catalog[j].name || '').trim().toLowerCase() === targetName) {
            catalogItem = catalog[j];
            break;
          }
        }
      }

      // Flexible normalized name matching (e.g. "FM 120" matches id "fm-120")
      if (!catalogItem && targetName) {
        var normTarget = targetName.replace(/[\s\-_]+/g, '');
        for (var k = 0; k < catalog.length; k++) {
          var normCatName = (catalog[k].name || '').toLowerCase().replace(/[\s\-_]+/g, '');
          var normCatId = (catalog[k].id || '').toLowerCase().replace(/[\s\-_]+/g, '');
          if (normCatName === normTarget || normCatId === normTarget ||
            normCatName.indexOf(normTarget) !== -1 || normTarget.indexOf(normCatName) !== -1) {
            catalogItem = catalog[k];
            break;
          }
        }
      }

      var matchedItem = catalogItem || item;

      // 2. Resolve unique high-res 2.5D illustration
      var iconSrc = '';
      if (typeof Core !== 'undefined' && typeof Core.getUnitIcon === 'function') {
        iconSrc = Core.getUnitIcon(matchedItem);
      } else if (typeof OrbixUnitIcons !== 'undefined' && typeof OrbixUnitIcons.getIcon === 'function') {
        iconSrc = OrbixUnitIcons.getIcon(matchedItem);
      }

      if (iconSrc) {
        return '<img src="' + iconSrc + '" alt="' + (matchedItem.name || 'Unit') + '" class="quote-iso-thumb" style="width:58px;height:58px;object-fit:contain;display:block;margin:0 auto;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.08));">';
      }

      var svg = '<svg width="68" height="68" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" class="quote-iso-thumb">';
      if (cat.indexOf('wardrobe') !== -1 || cat === 'w2d' || cat === 'w3d' || cat === 'w4d' || cat === 'w_slide') {
        svg += '<polygon points="50,14 84,27 84,82 50,69" fill="#5EBAAA" stroke="#2F756B" stroke-width="1.5"/>';
        svg += '<polygon points="16,27 50,14 50,69 16,82" fill="#8CE1D2" stroke="#2F756B" stroke-width="1.5"/>';
        svg += '<polygon points="50,14 84,27 50,40 16,27" fill="#E8FAF6" stroke="#2F756B" stroke-width="1.5"/>';
        svg += '<line x1="33" y1="21" x2="33" y2="76" stroke="#26645B" stroke-width="1.2"/>';
        svg += '<line x1="31" y1="46" x2="31" y2="56" stroke="#163E38" stroke-width="2" stroke-linecap="round"/>';
        svg += '<line x1="35" y1="46" x2="35" y2="56" stroke="#163E38" stroke-width="2" stroke-linecap="round"/>';
      } else if (cat.indexOf('kitchen') !== -1 || cat === 'k_base' || cat === 'k_wall' || cat === 'k_tall' || cat === 'k_island') {
        svg += '<polygon points="50,24 88,38 88,72 50,58" fill="#5EBAAA" stroke="#2F756B" stroke-width="1.5"/>';
        svg += '<polygon points="12,38 50,24 50,58 12,72" fill="#8CE1D2" stroke="#2F756B" stroke-width="1.5"/>';
        svg += '<polygon points="50,24 88,38 50,50 12,38" fill="#F0FAF8" stroke="#2F756B" stroke-width="1.5"/>';
        svg += '<line x1="12" y1="52" x2="50" y2="39" stroke="#26645B" stroke-width="1.2"/>';
        svg += '<line x1="28" y1="44" x2="35" y2="41" stroke="#163E38" stroke-width="2" stroke-linecap="round"/>';
        svg += '<line x1="28" y1="60" x2="35" y2="57" stroke="#163E38" stroke-width="2" stroke-linecap="round"/>';
      } else if (cat.indexOf('bed') !== -1) {
        svg += '<polygon points="50,26 88,42 88,62 50,47" fill="#C4B8A8" stroke="#877D70" stroke-width="1.5"/>';
        svg += '<polygon points="12,42 50,26 50,47 12,62" fill="#DFD7CB" stroke="#877D70" stroke-width="1.5"/>';
        svg += '<polygon points="50,26 88,42 50,56 12,42" fill="#FFFFFF" stroke="#877D70" stroke-width="1.5"/>';
        svg += '<polygon points="46,14 84,30 84,42 46,26" fill="#5EBAAA" stroke="#2F756B" stroke-width="1.5"/>';
      } else if (cat.indexOf('tv') !== -1) {
        svg += '<polygon points="18,12 50,3 82,12 82,38 50,28 18,38" fill="#F4EEE4" stroke="#9A9287" stroke-width="1"/>';
        svg += '<polygon points="50,32 90,44 90,66 50,55" fill="#5EBAAA" stroke="#2F756B" stroke-width="1.5"/>';
        svg += '<polygon points="10,44 50,32 50,55 10,66" fill="#8CE1D2" stroke="#2F756B" stroke-width="1.5"/>';
        svg += '<polygon points="50,32 90,44 50,54 10,44" fill="#E8F9F5" stroke="#2F756B" stroke-width="1.5"/>';
      } else {
        svg += '<polygon points="50,18 86,31 86,75 50,64" fill="#5EBAAA" stroke="#2F756B" stroke-width="1.5"/>';
        svg += '<polygon points="14,31 50,18 50,64 14,75" fill="#8CE1D2" stroke="#2F756B" stroke-width="1.5"/>';
        svg += '<polygon points="50,18 86,31 50,43 14,31" fill="#E8FAF6" stroke="#2F756B" stroke-width="1.5"/>';
        svg += '<line x1="32" y1="46" x2="32" y2="56" stroke="#163E38" stroke-width="2" stroke-linecap="round"/>';
      }
      svg += '</svg>';
      return svg;
    },

    getHardwareSVG: function (type) {
      if (type === 'hinge') {
        return '<svg width="28" height="28" viewBox="0 0 32 32" fill="none"><rect x="6" y="8" width="8" height="16" rx="2" fill="#A0AEC0"/><circle cx="22" cy="16" r="6" fill="#718096"/><circle cx="22" cy="16" r="2.5" fill="#4A5568"/><line x1="14" y1="16" x2="16" y2="16" stroke="#2D3748" stroke-width="2"/></svg>';
      } else if (type === 'runner') {
        return '<svg width="28" height="28" viewBox="0 0 32 32" fill="none"><rect x="4" y="10" width="24" height="4" rx="1" fill="#718096"/><rect x="8" y="18" width="20" height="4" rx="1" fill="#A0AEC0"/><circle cx="10" cy="12" r="1" fill="#2D3748"/><circle cx="22" cy="12" r="1" fill="#2D3748"/></svg>';
      } else if (type === 'handle') {
        return '<svg width="28" height="28" viewBox="0 0 32 32" fill="none"><rect x="14" y="4" width="4" height="24" rx="2" fill="#2D3748"/><circle cx="16" cy="8" r="1.5" fill="#CBD5E0"/><circle cx="16" cy="24" r="1.5" fill="#CBD5E0"/></svg>';
      } else if (type === 'rod') {
        return '<svg width="28" height="28" viewBox="0 0 32 32" fill="none"><rect x="4" y="14" width="24" height="4" rx="2" fill="#CBD5E0" stroke="#718096"/><circle cx="5" cy="16" r="3" fill="#A0AEC0"/><circle cx="27" cy="16" r="3" fill="#A0AEC0"/></svg>';
      } else {
        return '<svg width="28" height="28" viewBox="0 0 32 32" fill="none"><rect x="8" y="14" width="16" height="12" rx="2" fill="#D69E2E"/><path d="M12 14V10a4 4 0 0 1 8 0v4" stroke="#D69E2E" stroke-width="2.5" fill="none"/><circle cx="16" cy="20" r="1.5" fill="#744210"/></svg>';
      }
    },

    openAddonsPickerModal: function (onApply, initialSet) {
      var self = this;
      var catalog = (typeof Core !== 'undefined' && Core.getCookscapeAddonsCatalog)
        ? Core.getCookscapeAddonsCatalog()
        : [];
      if (!catalog.length) return;

      var currentCharges = this.getCommercialCharges();
      var activeSet = (initialSet === 2) ? 2 : 1;

      var selectedMapSet1 = {};
      var customRateMapSet1 = {};
      var selectedBrandMapSet1 = {};
      (currentCharges.selectedAddons || []).forEach(function (it) {
        selectedMapSet1[it.id] = Math.max(0, Number(it.qty || 1));
        if (it.customRate !== undefined || it.rate !== undefined) {
          customRateMapSet1[it.id] = Math.max(0, Number(it.customRate !== undefined ? it.customRate : it.rate));
        }
        if (it.brand) {
          selectedBrandMapSet1[it.id] = String(it.brand).trim().toUpperCase();
        }
      });

      var selectedMapSet2 = {};
      var customRateMapSet2 = {};
      var selectedBrandMapSet2 = {};
      (currentCharges.selectedAddonsSet2 || []).forEach(function (it) {
        selectedMapSet2[it.id] = Math.max(0, Number(it.qty || 1));
        if (it.customRate !== undefined || it.rate !== undefined) {
          customRateMapSet2[it.id] = Math.max(0, Number(it.customRate !== undefined ? it.customRate : it.rate));
        }
        if (it.brand) {
          selectedBrandMapSet2[it.id] = String(it.brand).trim().toUpperCase();
        }
      });

      var modalId = 'orbixAddonsModal';
      var modal = document.getElementById(modalId);
      if (!modal) {
        modal = document.createElement('div');
        modal.id = modalId;
        modal.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:99999;display:flex;align-items:center;justify-content:center;';
        document.body.appendChild(modal);
      }

      var categories = ['All'];
      var brands = ['All Brands'];
      catalog.forEach(function (it) {
        if (it.category && categories.indexOf(it.category) === -1) {
          categories.push(it.category);
        }
        var b = (it.brand || '').trim().toUpperCase();
        if (b && brands.indexOf(b) === -1) {
          brands.push(b);
        }
      });

      var activeCategory = 'All';
      var activeBrand = 'All Brands';
      var searchQuery = '';

      function renderModalContent() {
        var selectedMap = (activeSet === 2) ? selectedMapSet2 : selectedMapSet1;
        var customRateMap = (activeSet === 2) ? customRateMapSet2 : customRateMapSet1;

        var filtered = catalog.filter(function (it) {
          var matchCat = (activeCategory === 'All') || (it.category === activeCategory);
          var itBrand = (it.brand || '').trim().toUpperCase();
          var matchBrand = (activeBrand === 'All Brands') || (itBrand === activeBrand);
          var matchSearch = !searchQuery ||
            (it.name.toLowerCase().indexOf(searchQuery.toLowerCase()) !== -1) ||
            (it.category.toLowerCase().indexOf(searchQuery.toLowerCase()) !== -1) ||
            (itBrand.toLowerCase().indexOf(searchQuery.toLowerCase()) !== -1);
          return matchCat && matchBrand && matchSearch;
        });

        var count1 = 0, tot1 = 0;
        catalog.forEach(function (it) {
          var q = selectedMapSet1[it.id] || 0;
          if (q > 0) {
            count1 += (it.unit === 'sqft' || it.unit === 'meter') ? 1 : q;
            var r = (customRateMapSet1[it.id] !== undefined) ? customRateMapSet1[it.id] : (it.rate || 0);
            tot1 += Math.round(q * r);
          }
        });

        var count2 = 0, tot2 = 0;
        catalog.forEach(function (it) {
          var q = selectedMapSet2[it.id] || 0;
          if (q > 0) {
            count2 += (it.unit === 'sqft' || it.unit === 'meter') ? 1 : q;
            var r = (customRateMapSet2[it.id] !== undefined) ? customRateMapSet2[it.id] : (it.rate || 0);
            tot2 += Math.round(q * r);
          }
        });

        var selectedCount = (activeSet === 2) ? count2 : count1;
        var selectedTotal = (activeSet === 2) ? tot2 : tot1;

        // Preserve scroll position across full filter re-renders
        var prevScrollTop = 0;
        var prevList = modal.querySelector('#addonsItemList');
        if (prevList) prevScrollTop = prevList.scrollTop;

        modal.innerHTML =
          '<div class="addons-backdrop" style="position:absolute;top:0;left:0;right:0;bottom:0;background:rgba(8,35,27,0.65);backdrop-filter:blur(3px);"></div>' +
          '<div class="addons-dialog" style="position:relative;background:#FFF;border-radius:12px;width:min(960px, 95vw);max-height:88vh;display:flex;flex-direction:column;box-shadow:0 20px 50px rgba(0,0,0,0.3);overflow:hidden;border:1px solid #E2E8F0;font-family:\'Segoe UI\',system-ui,sans-serif;">' +

          // Header with Set Switcher Tabs
          '  <div style="background:#08231B;color:#FFF;padding:14px 20px 10px 20px;">' +
          '    <div style="display:flex;align-items:center;justify-content:space-between;">' +
          '      <div>' +
          '        <h3 style="margin:0;font-size:16px;font-weight:700;display:flex;align-items:center;gap:8px;">🛍️ Cookscape Master Accessories Catalog</h3>' +
          '        <div style="font-size:11.5px;color:#A7F3D0;margin-top:2px;">69 Master Accessories &bull; Attach Two Sets (Option A / Option B) &bull; Brand Rate Cards</div>' +
          '      </div>' +
          '      <button type="button" class="addons-close-btn" style="background:transparent;border:none;color:#FFF;font-size:22px;cursor:pointer;padding:0 4px;line-height:1;">&times;</button>' +
          '    </div>' +
          '    <div style="display:flex;gap:10px;margin-top:12px;">' +
          '      <button type="button" class="addons-set-switch" data-set="1" style="flex:1;padding:8px 14px;border-radius:8px;font-size:12.5px;font-weight:700;cursor:pointer;border:2px solid ' + (activeSet === 1 ? '#10B981' : '#1E4035') + ';background:' + (activeSet === 1 ? '#047857' : '#0B3B2E') + ';color:#FFF;display:flex;align-items:center;justify-content:space-between;">' +
          '        <span>📦 SET 1 (Option A)</span>' +
          '        <span style="font-size:11.5px;background:rgba(0,0,0,0.3);padding:2px 8px;border-radius:12px;">' + count1 + ' items &bull; ₹ ' + tot1.toLocaleString('en-IN') + '</span>' +
          '      </button>' +
          '      <button type="button" class="addons-set-switch" data-set="2" style="flex:1;padding:8px 14px;border-radius:8px;font-size:12.5px;font-weight:700;cursor:pointer;border:2px solid ' + (activeSet === 2 ? '#0EA5E9' : '#1E4035') + ';background:' + (activeSet === 2 ? '#0284C7' : '#0B3B2E') + ';color:#FFF;display:flex;align-items:center;justify-content:space-between;">' +
          '        <span>📦 SET 2 (Option B)</span>' +
          '        <span style="font-size:11.5px;background:rgba(0,0,0,0.3);padding:2px 8px;border-radius:12px;">' + count2 + ' items &bull; ₹ ' + tot2.toLocaleString('en-IN') + '</span>' +
          '      </button>' +
          '    </div>' +
          '  </div>' +

          // Search, Brand Switcher & Filters
          '  <div style="background:#FAF6F0;padding:12px 20px;border-bottom:1px solid #E2D5C3;display:flex;flex-direction:column;gap:10px;">' +
          '    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">' +
          '      <input type="text" id="addonsSearchInput" value="' + searchQuery.replace(/"/g, '&quot;') + '" placeholder="🔍 Search by name, brand, or category (e.g. Cutlery, Tandem, Magic Corner, Pantry, Ebco, Hettich)..." style="flex:1;min-width:240px;padding:8px 12px;border:1.5px solid #CBD5E1;border-radius:7px;font-size:13px;outline:none;background:#FFF;">' +
          '      <div style="display:flex;gap:6px;align-items:center;">' +
          '        <span style="font-size:11px;font-weight:700;color:#64748B;">⚡ SET ALL:</span>' +
          '        <button type="button" id="addonsSetAllEbco" style="padding:5px 9px;border-radius:6px;font-size:11px;font-weight:700;background:#E0F2FE;border:1px solid #7DD3FC;color:#0369A1;cursor:pointer;">EBCO Rates</button>' +
          '        <button type="button" id="addonsSetAllHettich" style="padding:5px 9px;border-radius:6px;font-size:11px;font-weight:700;background:#FEF3C7;border:1px solid #FCD34D;color:#B45309;cursor:pointer;">Hettich Rates</button>' +
          '        <button type="button" id="addonsSetAllGrass" style="padding:5px 9px;border-radius:6px;font-size:11px;font-weight:700;background:#DCFCE7;border:1px solid #86EFAC;color:#15803D;cursor:pointer;">Grass Rates</button>' +
          '      </div>' +
          '    </div>' +

          // Brand Pills
          '    <div style="display:flex;gap:6px;align-items:center;overflow-x:auto;padding-bottom:2px;">' +
          '      <span style="font-size:11px;font-weight:700;color:#64748B;white-space:nowrap;">BRAND:</span>' +
          brands.map(function (b) {
            var isSel = b === activeBrand;
            return '<button type="button" class="addons-brand-btn" data-brand="' + b.replace(/"/g, '&quot;') + '" style="padding:3px 9px;border-radius:14px;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;border:1px solid ' + (isSel ? '#047857' : '#CBD5E1') + ';background:' + (isSel ? '#047857' : '#FFF') + ';color:' + (isSel ? '#FFF' : '#334155') + ';">' + b + '</button>';
          }).join('') +
          '    </div>' +

          // Category Pills
          '    <div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:2px;" id="addonsCatPills">' +
          '      <span style="font-size:11px;font-weight:700;color:#64748B;white-space:nowrap;align-self:center;">CATEGORY:</span>' +
          categories.map(function (cat) {
            var isSel = cat === activeCategory;
            return '<button type="button" class="addons-cat-btn" data-cat="' + cat.replace(/"/g, '&quot;') + '" style="padding:3px 9px;border-radius:14px;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;border:1px solid ' + (isSel ? '#08231B' : '#CBD5E1') + ';background:' + (isSel ? '#08231B' : '#FFF') + ';color:' + (isSel ? '#FFF' : '#334155') + ';">' + cat + '</button>';
          }).join('') +
          '    </div>' +
          '  </div>' +

          // Item List Body
          '  <div style="flex:1;overflow-y:auto;padding:12px 20px;" id="addonsItemList">' +
          '    <table style="width:100%;border-collapse:collapse;font-size:12.5px;">' +
          '      <thead>' +
          '        <tr style="border-bottom:2px solid #E2E8F0;color:#64748B;font-size:11px;text-align:left;">' +
          '          <th style="padding:6px 8px;">ITEM NAME &amp; BRAND</th>' +
          '          <th style="padding:6px 8px;text-align:right;width:240px;">BRAND RATE CARDS &amp; UNIT RATE</th>' +
          '          <th style="padding:6px 8px;text-align:center;width:150px;">QUANTITY / MEASURE</th>' +
          '          <th style="padding:6px 8px;text-align:right;width:120px;">SUBTOTAL</th>' +
          '        </tr>' +
          '      </thead>' +
          '      <tbody>' +
          (filtered.length ? filtered.map(function (it) {
            var q = selectedMap[it.id] || 0;
            var curRate = (customRateMap[it.id] !== undefined) ? customRateMap[it.id] : (it.rate || 0);
            var sub = Math.round(q * curRate);
            var isCustom = Boolean(it.isCustom || it.unit === 'meter' || it.unit === 'sqft');
            var unitLabel = it.unit === 'meter' ? 'meter' : (it.unit === 'sqft' ? 'sqft' : 'unit');
            var unitPlural = it.unit === 'meter' ? 'meter(s)' : (it.unit === 'sqft' ? 'sq.feet' : '');
            var stepVal = it.step || (it.unit === 'meter' ? 0.5 : 1);
            var customRange = isCustom ? (' (' + (it.minRate || 0) + '-' + (it.maxRate || 0) + '/' + unitLabel + ')') : '';
            var itBrand = (it.brand || '').trim().toUpperCase();

            // Brand rate selector pills
            var brandPillsHtml = '';
            var hasBrandRates = (it.ebcoRate || it.hettichRate || it.grassRate);
            if (hasBrandRates) {
              brandPillsHtml = '<div style="display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-end;margin-bottom:4px;">';
              if (it.ebcoRate) {
                var isEbcoActive = Math.abs(curRate - it.ebcoRate) < 0.05;
                brandPillsHtml += '<button type="button" class="addons-brand-rate-pill" data-id="' + it.id + '" data-brand="ebco" data-rate="' + it.ebcoRate + '" title="Apply Ebco Rate: ₹ ' + it.ebcoRate.toFixed(2) + '" style="padding:2px 6px;border-radius:4px;font-size:10px;font-weight:700;cursor:pointer;border:1px solid ' + (isEbcoActive ? '#0284C7' : '#BAE6FD') + ';background:' + (isEbcoActive ? '#0284C7' : '#F0F9FF') + ';color:' + (isEbcoActive ? '#FFF' : '#0369A1') + ';">EBCO ₹' + Math.round(it.ebcoRate).toLocaleString('en-IN') + '</button>';
              }
              if (it.hettichRate) {
                var isHettichActive = Math.abs(curRate - it.hettichRate) < 0.05;
                brandPillsHtml += '<button type="button" class="addons-brand-rate-pill" data-id="' + it.id + '" data-brand="hettich" data-rate="' + it.hettichRate + '" title="Apply Hettich Rate: ₹ ' + it.hettichRate.toFixed(2) + '" style="padding:2px 6px;border-radius:4px;font-size:10px;font-weight:700;cursor:pointer;border:1px solid ' + (isHettichActive ? '#D97706' : '#FDE68A') + ';background:' + (isHettichActive ? '#D97706' : '#FFFBEB') + ';color:' + (isHettichActive ? '#FFF' : '#92400E') + ';">HETTICH ₹' + Math.round(it.hettichRate).toLocaleString('en-IN') + '</button>';
              }
              if (it.grassRate) {
                var isGrassActive = Math.abs(curRate - it.grassRate) < 0.05;
                brandPillsHtml += '<button type="button" class="addons-brand-rate-pill" data-id="' + it.id + '" data-brand="grass" data-rate="' + it.grassRate + '" title="Apply Grass Rate: ₹ ' + it.grassRate.toFixed(2) + '" style="padding:2px 6px;border-radius:4px;font-size:10px;font-weight:700;cursor:pointer;border:1px solid ' + (isGrassActive ? '#16A34A' : '#BBF7D0') + ';background:' + (isGrassActive ? '#16A34A' : '#F0FDF4') + ';color:' + (isGrassActive ? '#FFF' : '#15803D') + ';">GRASS ₹' + Math.round(it.grassRate).toLocaleString('en-IN') + '</button>';
              }
              brandPillsHtml += '</div>';
            }

            var rateInputHtml =
              '<div style="display:inline-flex;align-items:center;justify-content:flex-end;gap:4px;">' +
              '  <span style="font-weight:700;color:#08231B;font-size:12px;">₹</span>' +
              '  <input type="number" class="addons-rate-inp" data-id="' + it.id + '" min="' + (it.minRate || 0) + '" max="' + (it.maxRate || 999999) + '" step="0.5" value="' + curRate + '" title="Editable unit rate" style="width:84px;height:26px;border:1.5px solid ' + (hasBrandRates ? '#047857' : (isCustom ? '#EA580C' : '#CBD5E1')) + ';border-radius:6px;padding:2px 6px;text-align:right;font-weight:700;font-size:12.5px;color:#08231B;background:#FFF;outline:none;">' +
              '  <span style="font-size:11px;color:#64748B;">/' + unitLabel + '</span>' +
              '</div>';

            var brandBadgeHtml = itBrand
              ? ('<span style="font-size:10px;font-weight:700;padding:2px 6px;border-radius:4px;background:#F1F5F9;color:#475569;border:1px solid #CBD5E1;margin-left:6px;">' + itBrand + '</span>')
              : '';

            return '<tr class="addons-row" data-id="' + it.id + '" style="border-bottom:1px solid #F1F5F9;' + (q > 0 ? 'background:#F0FDF4;' : '') + '">' +
              '<td style="padding:8px;">' +
              '  <div style="font-weight:700;color:#08231B;display:flex;align-items:center;flex-wrap:wrap;gap:4px;">' +
              '    <span>' + it.name + '</span>' + brandBadgeHtml +
              '  </div>' +
              '  <div style="font-size:11px;color:#64748B;">' + it.category + customRange + '</div>' +
              '</td>' +
              '<td style="padding:8px;text-align:right;">' + brandPillsHtml + rateInputHtml + '</td>' +
              '<td style="padding:8px;text-align:center;">' +
              '  <div style="display:inline-flex;align-items:center;border:1px solid #CBD5E1;border-radius:6px;overflow:hidden;background:#FFF;">' +
              '    <button type="button" class="addons-qty-btn" data-id="' + it.id + '" data-delta="' + (-stepVal) + '" style="width:28px;height:26px;border:none;background:#F8FAFC;cursor:pointer;font-weight:700;color:#334155;">-</button>' +
              '    <input type="number" min="0" step="' + stepVal + '" class="addons-qty-inp" data-id="' + it.id + '" value="' + q + '" style="width:' + (isCustom ? '56px' : '42px') + ';height:26px;border:none;border-left:1px solid #E2E8F0;border-right:1px solid #E2E8F0;text-align:center;font-weight:700;font-size:12px;">' +
              '    <button type="button" class="addons-qty-btn" data-id="' + it.id + '" data-delta="' + stepVal + '" style="width:28px;height:26px;border:none;background:#F8FAFC;cursor:pointer;font-weight:700;color:#334155;">+</button>' +
              '  </div>' +
              (unitPlural ? ('<div style="font-size:10.5px;color:#08231B;font-weight:700;margin-top:2px;">' + unitPlural + '</div>') : '') +
              '</td>' +
              '<td class="addons-subtotal-cell" data-id="' + it.id + '" style="padding:8px;text-align:right;font-family:monospace;font-weight:700;color:' + (q > 0 ? '#166534' : '#94A3B8') + ';">₹ ' + sub.toLocaleString('en-IN') + '</td>' +
              '</tr>';
          }).join('') : '<tr><td colspan="4" style="text-align:center;padding:30px;color:#64748B;">No add-on items found matching search.</td></tr>') +
          '      </tbody>' +
          '    </table>' +
          '  </div>' +

          // Sticky Footer
          '  <div style="background:#FAF6F0;border-top:1px solid #E2D5C3;padding:12px 20px;display:flex;align-items:center;justify-content:space-between;">' +
          '    <div>' +
          '      <span style="font-size:12px;color:#475569;font-weight:600;">Selected Add-Ons: </span>' +
          '      <b id="addonsSelectedCount" style="color:#08231B;font-size:13px;">' + selectedCount + ' items</b> &bull; ' +
          '      <span style="font-size:12px;color:#475569;font-weight:600;">Subtotal: </span>' +
          '      <b id="addonsSelectedTotal" style="color:#166534;font-size:15px;font-family:monospace;">₹ ' + selectedTotal.toLocaleString('en-IN') + '</b>' +
          '    </div>' +
          '    <div style="display:flex;gap:10px;">' +
          '      <button type="button" class="addons-close-btn btn" style="background:#E2E8F0;color:#1E293B;border-radius:6px;padding:7px 14px;font-size:12.5px;font-weight:700;border:none;cursor:pointer;">Cancel</button>' +
          '      <button type="button" id="addonsApplyBtn" class="btn" style="background:#08231B;color:#FFF;border-radius:6px;padding:7px 18px;font-size:12.5px;font-weight:700;border:none;cursor:pointer;">✅ Apply to Quotation</button>' +
          '    </div>' +
          '  </div>' +
          '</div>';

        // Restore scroll position after DOM rebuild
        var nextList = modal.querySelector('#addonsItemList');
        if (nextList && prevScrollTop > 0) {
          nextList.scrollTop = prevScrollTop;
        }

        // Live in-place DOM update helpers to prevent scroll jumps and preserve input focus
        function updateFooterSummary() {
          var count = 0;
          var total = 0;
          catalog.forEach(function (it) {
            var q = selectedMap[it.id] || 0;
            if (q > 0) {
              count += (it.unit === 'sqft' || it.unit === 'meter') ? 1 : q;
              var r = (customRateMap[it.id] !== undefined) ? customRateMap[it.id] : (it.rate || 0);
              total += Math.round(q * r);
            }
          });
          var cEl = modal.querySelector('#addonsSelectedCount');
          if (cEl) cEl.textContent = count + ' items';
          var tEl = modal.querySelector('#addonsSelectedTotal');
          if (tEl) tEl.textContent = '₹ ' + total.toLocaleString('en-IN');
          var activeTabSpan = modal.querySelector('.addons-set-switch[data-set="' + activeSet + '"] span:last-child');
          if (activeTabSpan) {
            activeTabSpan.textContent = count + ' items • ₹ ' + total.toLocaleString('en-IN');
          }
        }

        function updateRowDisplay(id, skipQtyInput) {
          var row = modal.querySelector('tr.addons-row[data-id="' + id + '"]');
          var it = catalog.find(function (x) { return x.id === id; });
          if (!row || !it) return;

          var q = selectedMap[id] || 0;
          var curRate = (customRateMap[id] !== undefined) ? customRateMap[id] : (it.rate || 0);
          var sub = Math.round(q * curRate);

          row.style.background = q > 0 ? '#F0FDF4' : '';

          var subCell = row.querySelector('.addons-subtotal-cell[data-id="' + id + '"]');
          if (subCell) {
            subCell.textContent = '₹ ' + sub.toLocaleString('en-IN');
            subCell.style.color = q > 0 ? '#166534' : '#94A3B8';
          }

          if (!skipQtyInput) {
            var qInp = row.querySelector('.addons-qty-inp[data-id="' + id + '"]');
            if (qInp && document.activeElement !== qInp) {
              qInp.value = q;
            }
          }

          // Update active brand pill styling in this row
          row.querySelectorAll('.addons-brand-rate-pill[data-id="' + id + '"]').forEach(function (p) {
            var pRate = parseFloat(p.getAttribute('data-rate')) || 0;
            var isActive = Math.abs(curRate - pRate) < 0.05;
            var brandType = p.getAttribute('data-brand') || '';
            if (brandType === 'ebco') {
              p.style.border = '1px solid ' + (isActive ? '#0284C7' : '#BAE6FD');
              p.style.background = isActive ? '#0284C7' : '#F0F9FF';
              p.style.color = isActive ? '#FFF' : '#0369A1';
            } else if (brandType === 'hettich') {
              p.style.border = '1px solid ' + (isActive ? '#D97706' : '#FDE68A');
              p.style.background = isActive ? '#D97706' : '#FFFBEB';
              p.style.color = isActive ? '#FFF' : '#92400E';
            } else if (brandType === 'grass') {
              p.style.border = '1px solid ' + (isActive ? '#16A34A' : '#BBF7D0');
              p.style.background = isActive ? '#16A34A' : '#F0FDF4';
              p.style.color = isActive ? '#FFF' : '#15803D';
            }
          });

          updateFooterSummary();
        }

        // Bind events inside modal
        modal.querySelectorAll('.addons-close-btn, .addons-backdrop').forEach(function (el) {
          el.addEventListener('click', function () {
            modal.style.display = 'none';
          });
        });

        var sInp = modal.querySelector('#addonsSearchInput');
        if (sInp) {
          sInp.addEventListener('input', function () {
            searchQuery = sInp.value;
            renderModalContent();
            var restored = modal.querySelector('#addonsSearchInput');
            if (restored) {
              restored.focus();
              restored.setSelectionRange(restored.value.length, restored.value.length);
            }
          });
        }

        modal.querySelectorAll('.addons-set-switch').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var targetSet = parseInt(btn.getAttribute('data-set'), 10) || 1;
            if (activeSet !== targetSet) {
              activeSet = targetSet;
              renderModalContent();
            }
          });
        });

        modal.querySelectorAll('.addons-cat-btn').forEach(function (btn) {
          btn.addEventListener('click', function () {
            activeCategory = btn.getAttribute('data-cat');
            renderModalContent();
          });
        });

        modal.querySelectorAll('.addons-brand-btn').forEach(function (btn) {
          btn.addEventListener('click', function () {
            activeBrand = btn.getAttribute('data-brand');
            renderModalContent();
          });
        });

        // Clickable Brand Rate Pills per row (updates in-place without page jump)
        modal.querySelectorAll('.addons-brand-rate-pill').forEach(function (pill) {
          pill.addEventListener('click', function () {
            var id = pill.getAttribute('data-id');
            var rate = parseFloat(pill.getAttribute('data-rate')) || 0;
            var brandKey = String(pill.getAttribute('data-brand') || '').trim().toUpperCase();
            if (id && rate > 0) {
              customRateMap[id] = rate;
              if (brandKey) selectedBrandMap[id] = brandKey;
              var row = modal.querySelector('tr.addons-row[data-id="' + id + '"]');
              if (row) {
                var rInp = row.querySelector('.addons-rate-inp[data-id="' + id + '"]');
                if (rInp) rInp.value = rate;
                updateRowDisplay(id);
              }
            }
          });
        });

        // Set All Brand Rates Batch Buttons
        var setEbcoBtn = modal.querySelector('#addonsSetAllEbco');
        if (setEbcoBtn) {
          setEbcoBtn.addEventListener('click', function () {
            catalog.forEach(function (it) {
              if (it.ebcoRate) {
                customRateMap[it.id] = it.ebcoRate;
                selectedBrandMap[it.id] = 'EBCO';
              }
            });
            renderModalContent();
          });
        }

        var setHettichBtn = modal.querySelector('#addonsSetAllHettich');
        if (setHettichBtn) {
          setHettichBtn.addEventListener('click', function () {
            catalog.forEach(function (it) {
              if (it.hettichRate) {
                customRateMap[it.id] = it.hettichRate;
                selectedBrandMap[it.id] = 'HETTICH';
              }
            });
            renderModalContent();
          });
        }

        var setGrassBtn = modal.querySelector('#addonsSetAllGrass');
        if (setGrassBtn) {
          setGrassBtn.addEventListener('click', function () {
            catalog.forEach(function (it) {
              if (it.grassRate) {
                customRateMap[it.id] = it.grassRate;
                selectedBrandMap[it.id] = 'GRASS';
              }
            });
            renderModalContent();
          });
        }

        // User-Editable Unit Rate change (updates in-place without page jump)
        modal.querySelectorAll('.addons-rate-inp').forEach(function (inp) {
          inp.addEventListener('focus', function () {
            this.select();
          });
          inp.addEventListener('input', function () {
            var id = inp.getAttribute('data-id');
            var val = parseFloat(inp.value);
            if (!isNaN(val)) {
              customRateMap[id] = Math.max(0, val);
              updateRowDisplay(id);
            }
          });
          inp.addEventListener('blur', function () {
            var id = inp.getAttribute('data-id');
            var val = parseFloat(inp.value);
            if (isNaN(val) || val < 0) {
              var item = catalog.find(function (x) { return x.id === id; });
              var fallback = item ? item.rate : 0;
              customRateMap[id] = fallback;
              inp.value = fallback;
            }
            updateRowDisplay(id);
          });
        });

        // Quantity delta increment/decrement (+ / - buttons, updates in-place)
        modal.querySelectorAll('.addons-qty-btn').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var id = btn.getAttribute('data-id');
            var delta = parseFloat(btn.getAttribute('data-delta')) || 0;
            var cur = parseFloat(selectedMap[id]) || 0;
            var next = Math.max(0, Math.round((cur + delta) * 10) / 10);
            if (next === 0) delete selectedMap[id];
            else selectedMap[id] = next;
            var row = modal.querySelector('tr.addons-row[data-id="' + id + '"]');
            if (row) {
              var qInp = row.querySelector('.addons-qty-inp[data-id="' + id + '"]');
              if (qInp) qInp.value = next;
              updateRowDisplay(id);
            }
          });
        });

        // Quantity manual input [- 0 +] (updates in-place, auto-selects, zero scroll jump)
        modal.querySelectorAll('.addons-qty-inp').forEach(function (inp) {
          inp.addEventListener('focus', function () {
            this.select(); // Auto-selects existing value so user can immediately type desired quantity
          });
          inp.addEventListener('input', function () {
            var id = inp.getAttribute('data-id');
            if (inp.value === '') {
              delete selectedMap[id];
              updateRowDisplay(id, true);
              return;
            }
            var val = parseFloat(inp.value);
            if (!isNaN(val)) {
              val = Math.max(0, val);
              if (val === 0) delete selectedMap[id];
              else selectedMap[id] = val;
              updateRowDisplay(id, true);
            }
          });
          inp.addEventListener('blur', function () {
            var id = inp.getAttribute('data-id');
            var val = parseFloat(inp.value);
            if (isNaN(val) || val <= 0) {
              delete selectedMap[id];
              inp.value = 0;
            } else {
              selectedMap[id] = val;
              inp.value = val;
            }
            updateRowDisplay(id);
          });
        });

        var applyBtn = modal.querySelector('#addonsApplyBtn');
        if (applyBtn) {
          applyBtn.addEventListener('click', function () {
            var chosen1 = [];
            var totalAmt1 = 0;
            catalog.forEach(function (it) {
              var q = selectedMapSet1[it.id] || 0;
              if (q > 0) {
                var r = (customRateMapSet1[it.id] !== undefined) ? customRateMapSet1[it.id] : (it.rate || 0);
                var amt = Math.round(q * r);
                var resolvedBrand = selectedBrandMapSet1[it.id] || '';
                if (!resolvedBrand) {
                  var defBrand = String(it.brand || '').trim().toUpperCase();
                  if (defBrand && it.rate && Math.abs(r - it.rate) < 0.05) resolvedBrand = defBrand;
                  else if (it.hettichRate && Math.abs(r - it.hettichRate) < 0.05) resolvedBrand = 'HETTICH';
                  else if (it.ebcoRate && Math.abs(r - it.ebcoRate) < 0.05) resolvedBrand = 'EBCO';
                  else if (it.grassRate && Math.abs(r - it.grassRate) < 0.05) resolvedBrand = 'GRASS';
                  else resolvedBrand = defBrand;
                }
                chosen1.push({
                  id: it.id,
                  name: it.name,
                  category: it.category,
                  brand: resolvedBrand,
                  rate: r,
                  customRate: r,
                  unit: it.unit || 'unit',
                  qty: q,
                  amount: amt
                });
                totalAmt1 += amt;
              }
            });

            var chosen2 = [];
            var totalAmt2 = 0;
            catalog.forEach(function (it) {
              var q = selectedMapSet2[it.id] || 0;
              if (q > 0) {
                var r = (customRateMapSet2[it.id] !== undefined) ? customRateMapSet2[it.id] : (it.rate || 0);
                var amt = Math.round(q * r);
                var resolvedBrand2 = selectedBrandMapSet2[it.id] || '';
                if (!resolvedBrand2) {
                  var defBrand = String(it.brand || '').trim().toUpperCase();
                  if (defBrand && it.rate && Math.abs(r - it.rate) < 0.05) resolvedBrand2 = defBrand;
                  else if (it.hettichRate && Math.abs(r - it.hettichRate) < 0.05) resolvedBrand2 = 'HETTICH';
                  else if (it.ebcoRate && Math.abs(r - it.ebcoRate) < 0.05) resolvedBrand2 = 'EBCO';
                  else if (it.grassRate && Math.abs(r - it.grassRate) < 0.05) resolvedBrand2 = 'GRASS';
                  else resolvedBrand2 = defBrand;
                }
                chosen2.push({
                  id: it.id,
                  name: it.name,
                  category: it.category,
                  brand: resolvedBrand2,
                  rate: r,
                  customRate: r,
                  unit: it.unit || 'unit',
                  qty: q,
                  amount: amt
                });
                totalAmt2 += amt;
              }
            });

            self.project.commercialCharges = self.project.commercialCharges || {};
            self.project.commercialCharges.selectedAddons = chosen1;
            self.project.commercialCharges.additionalAccessories = totalAmt1;
            self.project.commercialCharges.accessoriesEnabled = (chosen1.length > 0 || totalAmt1 > 0) ? true : (self.project.commercialCharges.accessoriesEnabled !== false);

            self.project.commercialCharges.selectedAddonsSet2 = chosen2;
            self.project.commercialCharges.additionalAccessoriesSet2 = totalAmt2;
            self.project.commercialCharges.accessoriesSet2Enabled = (chosen2.length > 0 || totalAmt2 > 0) ? true : Boolean(self.project.commercialCharges.accessoriesSet2Enabled);

            modal.style.display = 'none';
            if (typeof onApply === 'function') onApply();
          });
        }
      }

      modal.style.display = 'flex';
      renderModalContent();
    },

    openCustomAddonsConfiguratorModal: function (onApply) {
      var self = this;
      var catalog = (typeof Core !== 'undefined' && Core.getCookscapeCustomAddonsPairs)
        ? Core.getCookscapeCustomAddonsPairs()
        : [];
      if (!catalog.length) return;

      var currentCharges = this.getCommercialCharges();
      var itemStateMap = {};
      (currentCharges.selectedCustomAddons || []).forEach(function (it) {
        var len = Number(it.length || 0);
        var wid = Number(it.width || 0);
        var q = Number(it.qty || 0);
        // Auto-correct any legacy raw mm multiplication to proper Sq.Ft (l * w / 92903.04)
        if (len > 0 && wid > 0 && (len > 50 || wid > 50)) {
          var correctSqft = Math.round(((len * wid) / 92903.04) * 100) / 100;
          if (q > 500 || Math.abs(q - (len * wid)) < 5) {
            q = correctSqft;
          }
        }
        itemStateMap[it.id] = {
          grade: it.grade || 'regular',
          length: len,
          width: wid,
          qty: q,
          subOption: it.subOption || 0
        };
      });

      var modalId = 'orbixCustomAddonsModal';
      var modal = document.getElementById(modalId);
      if (!modal) {
        modal = document.createElement('div');
        modal.id = modalId;
        modal.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:99999;display:flex;align-items:center;justify-content:center;';
        document.body.appendChild(modal);
      }

      var categories = ['All'];
      catalog.forEach(function (it) {
        if (it.category && categories.indexOf(it.category) === -1) {
          categories.push(it.category);
        }
      });

      var activeCategory = 'All';
      var searchQuery = '';

      function getEffectiveRate(it, state) {
        if (state.grade === 'premium') {
          return it.premium.rate;
        }
        if (it.regular.subOptions && state.subOption !== undefined) {
          var opt = it.regular.subOptions[state.subOption] || it.regular.subOptions[0];
          return opt.rate;
        }
        return it.regular.rate;
      }

      function getEffectiveName(it, state) {
        if (state.grade === 'premium') {
          return it.premium.name;
        }
        if (it.regular.subOptions && state.subOption !== undefined) {
          var opt = it.regular.subOptions[state.subOption] || it.regular.subOptions[0];
          return opt.name;
        }
        return it.regular.name;
      }

      function renderModalContent() {
        var filtered = catalog.filter(function (it) {
          var matchCat = (activeCategory === 'All') || (it.category === activeCategory);
          var matchSearch = !searchQuery ||
            (it.name.toLowerCase().indexOf(searchQuery.toLowerCase()) !== -1) ||
            (it.category.toLowerCase().indexOf(searchQuery.toLowerCase()) !== -1) ||
            (it.regular.name.toLowerCase().indexOf(searchQuery.toLowerCase()) !== -1) ||
            (it.premium.name.toLowerCase().indexOf(searchQuery.toLowerCase()) !== -1);
          return matchCat && matchSearch;
        });

        var selectedCount = 0;
        var selectedTotal = 0;
        catalog.forEach(function (it) {
          var st = itemStateMap[it.id];
          if (st && st.qty > 0) {
            selectedCount += 1;
            selectedTotal += Math.round(st.qty * getEffectiveRate(it, st));
          }
        });

        // Preserve scroll position across re-renders
        var prevScrollTop = 0;
        var prevList = modal.querySelector('#customAddonsItemList');
        if (prevList) prevScrollTop = prevList.scrollTop;

        modal.innerHTML =
          '<div class="addons-backdrop" style="position:absolute;top:0;left:0;right:0;bottom:0;background:rgba(8,35,27,0.65);backdrop-filter:blur(3px);"></div>' +
          '<div class="addons-dialog" style="position:relative;background:#FFF;border-radius:12px;width:min(1040px, 96vw);max-height:88vh;display:flex;flex-direction:column;box-shadow:0 20px 50px rgba(0,0,0,0.3);overflow:hidden;border:1px solid #E2E8F0;font-family:\'Segoe UI\',system-ui,sans-serif;">' +

          // Header
          '  <div style="background:#08231B;color:#FFF;padding:14px 20px;display:flex;align-items:center;justify-content:space-between;">' +
          '    <div>' +
          '      <h3 style="margin:0;font-size:16px;font-weight:700;display:flex;align-items:center;gap:8px;">🛍️ Cookscape Master Add-Ons Catalog (Regular vs Premium)</h3>' +
          '      <div style="font-size:11.5px;color:#A7F3D0;margin-top:2px;">Enter value once &bull; Auto-syncs to Regular &amp; Premium &bull; 1-Click Grade Toggle &bull; Length &times; Width Area Calculation</div>' +
          '    </div>' +
          '    <button type="button" class="addons-close-btn" style="background:transparent;border:none;color:#FFF;font-size:22px;cursor:pointer;padding:0 4px;line-height:1;">&times;</button>' +
          '  </div>' +

          // Search, Batch Switcher & Category Filters
          '  <div style="background:#FAF6F0;padding:12px 20px;border-bottom:1px solid #E2D5C3;display:flex;flex-direction:column;gap:10px;">' +
          '    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">' +
          '      <input type="text" id="customAddonsSearchInput" value="' + searchQuery.replace(/"/g, '&quot;') + '" placeholder="🔍 Search add-ons (e.g. Panelling, Partition, Cot, Headboard, Glass, Ceiling, Grill)..." style="flex:1;min-width:240px;padding:8px 12px;border:1.5px solid #CBD5E1;border-radius:7px;font-size:13px;outline:none;background:#FFF;">' +
          '      <div style="display:flex;gap:6px;align-items:center;">' +
          '        <span style="font-size:11px;font-weight:700;color:#64748B;">⚡ SWITCH ALL:</span>' +
          '        <button type="button" id="addonsSwitchAllRegular" style="padding:5px 10px;border-radius:6px;font-size:11px;font-weight:700;background:#E0F2FE;border:1px solid #7DD3FC;color:#0369A1;cursor:pointer;">⚪ All to Regular (Codes 1-9)</button>' +
          '        <button type="button" id="addonsSwitchAllPremium" style="padding:5px 10px;border-radius:6px;font-size:11px;font-weight:700;background:#FEF3C7;border:1px solid #FCD34D;color:#B45309;cursor:pointer;">⭐ All to Premium (Codes 10-90)</button>' +
          '      </div>' +
          '    </div>' +

          // Category Pills
          '    <div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:2px;" id="customAddonsCatPills">' +
          '      <span style="font-size:11px;font-weight:700;color:#64748B;white-space:nowrap;align-self:center;">CATEGORY:</span>' +
          categories.map(function (cat) {
            var isSel = cat === activeCategory;
            return '<button type="button" class="addons-cat-btn" data-cat="' + cat.replace(/"/g, '&quot;') + '" style="padding:3px 9px;border-radius:14px;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;border:1px solid ' + (isSel ? '#08231B' : '#CBD5E1') + ';background:' + (isSel ? '#08231B' : '#FFF') + ';color:' + (isSel ? '#FFF' : '#334155') + ';">' + cat + '</button>';
          }).join('') +
          '    </div>' +
          '  </div>' +

          // Item List Body
          '  <div style="flex:1;overflow-y:auto;padding:12px 20px;" id="customAddonsItemList">' +
          '    <table style="width:100%;border-collapse:collapse;font-size:12.5px;">' +
          '      <thead>' +
          '        <tr style="border-bottom:2px solid #E2E8F0;color:#64748B;font-size:11px;text-align:left;">' +
          '          <th style="padding:6px 8px;width:240px;">CODE &amp; ITEM DETAILS</th>' +
          '          <th style="padding:6px 8px;text-align:center;width:240px;">MEASUREMENT / QUANTITY</th>' +
          '          <th style="padding:6px 8px;text-align:center;width:280px;">GRADE (1 vs 10 SWITCHER)</th>' +
          '          <th style="padding:6px 8px;text-align:right;width:110px;">UNIT RATE</th>' +
          '          <th style="padding:6px 8px;text-align:right;width:120px;">SUBTOTAL</th>' +
          '        </tr>' +
          '      </thead>' +
          '      <tbody>' +
          (filtered.length ? filtered.map(function (it) {
            var st = itemStateMap[it.id] || { grade: it.defaultGrade || 'regular', length: 0, width: 0, qty: 0, subOption: 0 };
            var curGrade = st.grade || 'regular';
            var curRate = getEffectiveRate(it, st);
            var sub = Math.round((st.qty || 0) * curRate);
            var isPrem = (curGrade === 'premium');

            // Grade Switcher HTML
            var gradeHtml =
              '<div style="display:inline-flex;gap:4px;background:#F1F5F9;padding:3px;border-radius:7px;border:1px solid #CBD5E1;">' +
              '  <button type="button" class="addons-grade-toggle-btn" data-id="' + it.id + '" data-grade="regular" style="padding:3px 8px;border-radius:5px;font-size:10.5px;font-weight:700;cursor:pointer;border:none;background:' + (!isPrem ? '#0284C7' : 'transparent') + ';color:' + (!isPrem ? '#FFF' : '#475569') + ';">' +
              '    ⚪ ' + (it.regular.code ? ('[' + it.regular.code + '] ') : '') + 'Regular ₹' + Math.round(it.regular.rate).toLocaleString('en-IN') +
              '  </button>' +
              '  <button type="button" class="addons-grade-toggle-btn" data-id="' + it.id + '" data-grade="premium" style="padding:3px 8px;border-radius:5px;font-size:10.5px;font-weight:700;cursor:pointer;border:none;background:' + (isPrem ? '#D97706' : 'transparent') + ';color:' + (isPrem ? '#FFF' : '#475569') + ';">' +
              '    ⭐ ' + (it.premium.code ? ('[' + it.premium.code + '] ') : '') + 'Premium ₹' + Math.round(it.premium.rate).toLocaleString('en-IN') +
              '  </button>' +
              '</div>';

            // Measurement HTML
            var measureHtml = '';
            if (it.hasDimensions) {
              measureHtml =
                '<div style="display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap;justify-content:center;">' +
                '  <div style="display:inline-flex;align-items:center;gap:2px;">' +
                '    <span style="font-size:10px;color:#64748B;font-weight:700;">L:</span>' +
                '    <input type="number" min="0" step="10" class="addons-dim-len" data-id="' + it.id + '" value="' + (st.length || '') + '" placeholder="mm" title="Length in millimeters (or feet)" style="width:58px;height:24px;border:1px solid #CBD5E1;border-radius:4px;padding:2px 4px;font-size:11.5px;text-align:center;font-weight:700;">' +
                '  </div>' +
                '  <span style="color:#94A3B8;font-size:11px;">&times;</span>' +
                '  <div style="display:inline-flex;align-items:center;gap:2px;">' +
                '    <span style="font-size:10px;color:#64748B;font-weight:700;">W:</span>' +
                '    <input type="number" min="0" step="10" class="addons-dim-wid" data-id="' + it.id + '" value="' + (st.width || '') + '" placeholder="mm" title="Width in millimeters (or feet)" style="width:58px;height:24px;border:1px solid #CBD5E1;border-radius:4px;padding:2px 4px;font-size:11.5px;text-align:center;font-weight:700;">' +
                '  </div>' +
                '  <span style="color:#94A3B8;font-size:11px;">=</span>' +
                '  <div style="display:inline-flex;align-items:center;gap:2px;">' +
                '    <input type="number" min="0" step="0.01" class="addons-dim-qty" data-id="' + it.id + '" value="' + (st.qty || '') + '" placeholder="0" title="Calculated area in Sq.Ft" style="width:64px;height:24px;border:1.5px solid #047857;border-radius:4px;padding:2px 4px;font-size:12px;text-align:center;font-weight:700;color:#047857;background:#F0FDF4;">' +
                '    <span style="font-size:10.5px;color:#64748B;font-weight:600;">sq.ft</span>' +
                '  </div>' +
                '</div>';
            } else {
              measureHtml =
                '<div style="display:inline-flex;align-items:center;border:1px solid #CBD5E1;border-radius:6px;overflow:hidden;background:#FFF;">' +
                '  <button type="button" class="addons-unit-qty-btn" data-id="' + it.id + '" data-delta="-1" style="width:28px;height:26px;border:none;background:#F8FAFC;cursor:pointer;font-weight:700;color:#334155;">-</button>' +
                '  <input type="number" min="0" step="1" class="addons-unit-qty-inp" data-id="' + it.id + '" value="' + (st.qty || 0) + '" style="width:46px;height:26px;border:none;border-left:1px solid #E2E8F0;border-right:1px solid #E2E8F0;text-align:center;font-weight:700;font-size:12px;">' +
                '  <button type="button" class="addons-unit-qty-btn" data-id="' + it.id + '" data-delta="1" style="width:28px;height:26px;border:none;background:#F8FAFC;cursor:pointer;font-weight:700;color:#334155;">+</button>' +
                '</div>' +
                '<span style="font-size:11px;color:#64748B;margin-left:5px;">' + (it.unit === 'roll' ? 'roll(s)' : 'unit(s)') + '</span>';
            }

            var activeSpecText = isPrem ? it.premium.name : it.regular.name;

            return '<tr class="addons-pair-row" data-id="' + it.id + '" style="border-bottom:1px solid #F1F5F9;' + (st.qty > 0 ? 'background:#F0FDF4;' : '') + '">' +
              '<td style="padding:8px;">' +
              '  <div style="display:flex;align-items:center;gap:6px;">' +
              '    <span style="font-size:10px;font-weight:800;background:#E2E8F0;color:#334155;padding:2px 5px;border-radius:4px;font-family:monospace;">' + it.code + '</span>' +
              '    <span style="font-weight:700;color:#08231B;">' + it.name + '</span>' +
              '  </div>' +
              '  <div class="addons-active-spec" data-id="' + it.id + '" style="font-size:11px;color:' + (isPrem ? '#B45309' : '#0369A1') + ';margin-top:2px;font-weight:600;">' + activeSpecText + '</div>' +
              '</td>' +
              '<td style="padding:8px;text-align:center;">' + measureHtml + '</td>' +
              '<td style="padding:8px;text-align:center;">' + gradeHtml + '</td>' +
              '<td class="addons-rate-cell" data-id="' + it.id + '" style="padding:8px;text-align:right;font-family:monospace;font-weight:700;color:#08231B;">₹ ' + curRate.toLocaleString('en-IN') + '</td>' +
              '<td class="addons-pair-subtotal-cell" data-id="' + it.id + '" style="padding:8px;text-align:right;font-family:monospace;font-weight:700;color:' + (st.qty > 0 ? '#166534' : '#94A3B8') + ';">₹ ' + sub.toLocaleString('en-IN') + '</td>' +
              '</tr>';
          }).join('') : '<tr><td colspan="5" style="text-align:center;padding:30px;color:#64748B;">No add-on items found.</td></tr>') +
          '      </tbody>' +
          '    </table>' +
          '  </div>' +

          // Sticky Footer
          '  <div style="background:#FAF6F0;border-top:1px solid #E2D5C3;padding:12px 20px;display:flex;align-items:center;justify-content:space-between;">' +
          '    <div>' +
          '      <span style="font-size:12px;color:#475569;font-weight:600;">Selected Add-Ons: </span>' +
          '      <b id="customAddonsSelectedCount" style="color:#08231B;font-size:13px;">' + selectedCount + ' items</b> &bull; ' +
          '      <span style="font-size:12px;color:#475569;font-weight:600;">Subtotal: </span>' +
          '      <b id="customAddonsSelectedTotal" style="color:#166534;font-size:15px;font-family:monospace;">₹ ' + selectedTotal.toLocaleString('en-IN') + '</b>' +
          '    </div>' +
          '    <div style="display:flex;gap:10px;">' +
          '      <button type="button" class="addons-close-btn btn" style="background:#E2E8F0;color:#1E293B;border-radius:6px;padding:7px 14px;font-size:12.5px;font-weight:700;border:none;cursor:pointer;">Cancel</button>' +
          '      <button type="button" id="customAddonsApplyBtn" class="btn" style="background:#047857;color:#FFF;border-radius:6px;padding:7px 18px;font-size:12.5px;font-weight:700;border:none;cursor:pointer;">✅ Apply to Quotation</button>' +
          '    </div>' +
          '  </div>' +
          '</div>';

        // Restore scroll position after DOM rebuild
        var nextList = modal.querySelector('#customAddonsItemList');
        if (nextList && prevScrollTop > 0) {
          nextList.scrollTop = prevScrollTop;
        }

        // Live in-place row & footer update helpers
        function updateFooterSummary() {
          var count = 0;
          var total = 0;
          catalog.forEach(function (it) {
            var st = itemStateMap[it.id];
            if (st && st.qty > 0) {
              count += 1;
              total += Math.round(st.qty * getEffectiveRate(it, st));
            }
          });
          var cEl = modal.querySelector('#customAddonsSelectedCount');
          if (cEl) cEl.textContent = count + ' items';
          var tEl = modal.querySelector('#customAddonsSelectedTotal');
          if (tEl) tEl.textContent = '₹ ' + total.toLocaleString('en-IN');
        }

        function updateRowDisplay(id, skipInputClass) {
          var row = modal.querySelector('tr.addons-pair-row[data-id="' + id + '"]');
          var it = catalog.find(function (x) { return x.id === id; });
          if (!row || !it) return;

          var st = itemStateMap[id] || { grade: it.defaultGrade || 'regular', length: 0, width: 0, qty: 0 };
          var curRate = getEffectiveRate(it, st);
          var sub = Math.round((st.qty || 0) * curRate);
          var isPrem = (st.grade === 'premium');

          row.style.background = st.qty > 0 ? '#F0FDF4' : '';

          var specEl = row.querySelector('.addons-active-spec[data-id="' + id + '"]');
          if (specEl) {
            specEl.textContent = getEffectiveName(it, st);
            specEl.style.color = isPrem ? '#B45309' : '#0369A1';
          }

          var rateCell = row.querySelector('.addons-rate-cell[data-id="' + id + '"]');
          if (rateCell) {
            rateCell.textContent = '₹ ' + curRate.toLocaleString('en-IN');
          }

          var subCell = row.querySelector('.addons-pair-subtotal-cell[data-id="' + id + '"]');
          if (subCell) {
            subCell.textContent = '₹ ' + sub.toLocaleString('en-IN');
            subCell.style.color = st.qty > 0 ? '#166534' : '#94A3B8';
          }

          // Grade button styles
          var regBtn = row.querySelector('.addons-grade-toggle-btn[data-grade="regular"]');
          var premBtn = row.querySelector('.addons-grade-toggle-btn[data-grade="premium"]');
          if (regBtn) {
            regBtn.style.background = !isPrem ? '#0284C7' : 'transparent';
            regBtn.style.color = !isPrem ? '#FFF' : '#475569';
          }
          if (premBtn) {
            premBtn.style.background = isPrem ? '#D97706' : 'transparent';
            premBtn.style.color = isPrem ? '#FFF' : '#475569';
          }

          // Input values sync
          if (skipInputClass !== 'qty') {
            var qtyInp = row.querySelector('.addons-dim-qty[data-id="' + id + '"], .addons-unit-qty-inp[data-id="' + id + '"]');
            if (qtyInp && document.activeElement !== qtyInp) {
              qtyInp.value = st.qty || 0;
            }
          }

          updateFooterSummary();
        }

        // Close handlers
        modal.querySelectorAll('.addons-close-btn, .addons-backdrop').forEach(function (el) {
          el.addEventListener('click', function () {
            modal.style.display = 'none';
          });
        });

        // Search handler
        var sInp = modal.querySelector('#customAddonsSearchInput');
        if (sInp) {
          sInp.addEventListener('input', function () {
            searchQuery = sInp.value;
            renderModalContent();
            var restored = modal.querySelector('#customAddonsSearchInput');
            if (restored) {
              restored.focus();
              restored.setSelectionRange(restored.value.length, restored.value.length);
            }
          });
        }

        // Category filter pills
        modal.querySelectorAll('.addons-set-switch').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var targetSet = parseInt(btn.getAttribute('data-set'), 10) || 1;
            if (activeSet !== targetSet) {
              activeSet = targetSet;
              renderModalContent();
            }
          });
        });

        modal.querySelectorAll('.addons-cat-btn').forEach(function (btn) {
          btn.addEventListener('click', function () {
            activeCategory = btn.getAttribute('data-cat');
            renderModalContent();
          });
        });

        // Switch All Regular / Premium Buttons
        var allRegBtn = modal.querySelector('#addonsSwitchAllRegular');
        if (allRegBtn) {
          allRegBtn.addEventListener('click', function () {
            catalog.forEach(function (it) {
              itemStateMap[it.id] = itemStateMap[it.id] || { grade: 'regular', length: 0, width: 0, qty: 0 };
              itemStateMap[it.id].grade = 'regular';
              updateRowDisplay(it.id);
            });
          });
        }

        var allPremBtn = modal.querySelector('#addonsSwitchAllPremium');
        if (allPremBtn) {
          allPremBtn.addEventListener('click', function () {
            catalog.forEach(function (it) {
              itemStateMap[it.id] = itemStateMap[it.id] || { grade: 'premium', length: 0, width: 0, qty: 0 };
              itemStateMap[it.id].grade = 'premium';
              updateRowDisplay(it.id);
            });
          });
        }

        // 1-Click Grade Toggle per Row (In-place update)
        modal.querySelectorAll('.addons-grade-toggle-btn').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var id = btn.getAttribute('data-id');
            var grade = btn.getAttribute('data-grade');
            var it = catalog.find(function (x) { return x.id === id; });
            if (it && grade) {
              itemStateMap[id] = itemStateMap[id] || { grade: grade, length: 0, width: 0, qty: 0 };
              itemStateMap[id].grade = grade;
              updateRowDisplay(id);
            }
          });
        });

        // Dimension inputs: Length & Width change calculates Sq.Ft Area live (converts mm² to sq.ft via SFT_FACTOR 92903.04)
        modal.querySelectorAll('.addons-dim-len, .addons-dim-wid').forEach(function (inp) {
          inp.addEventListener('focus', function () { this.select(); });
          inp.addEventListener('input', function () {
            var id = inp.getAttribute('data-id');
            var row = modal.querySelector('tr.addons-pair-row[data-id="' + id + '"]');
            if (!row) return;
            var lInp = row.querySelector('.addons-dim-len');
            var wInp = row.querySelector('.addons-dim-wid');
            var l = Math.max(0, parseFloat(lInp ? lInp.value : 0) || 0);
            var w = Math.max(0, parseFloat(wInp ? wInp.value : 0) || 0);
            // SFT_FACTOR = 92903.04 mm² (304.8mm * 304.8mm). If l > 50 or w > 50, it is millimeters (CAD standard).
            var area = 0;
            if (l > 0 && w > 0) {
              if (l > 50 || w > 50) {
                area = Math.round(((l * w) / 92903.04) * 100) / 100;
              } else {
                area = Math.round((l * w) * 100) / 100;
              }
            }
            itemStateMap[id] = itemStateMap[id] || { grade: 'regular', length: 0, width: 0, qty: 0 };
            itemStateMap[id].length = l;
            itemStateMap[id].width = w;
            itemStateMap[id].qty = area;
            var qInp = row.querySelector('.addons-dim-qty');
            if (qInp) qInp.value = area;
            updateRowDisplay(id, 'qty');
          });
        });

        // Direct Qty input for dimensioned items (allows direct sq.ft override)
        modal.querySelectorAll('.addons-dim-qty').forEach(function (inp) {
          inp.addEventListener('focus', function () { this.select(); });
          inp.addEventListener('input', function () {
            var id = inp.getAttribute('data-id');
            var val = Math.max(0, parseFloat(inp.value) || 0);
            itemStateMap[id] = itemStateMap[id] || { grade: 'regular', length: 0, width: 0, qty: 0 };
            itemStateMap[id].qty = val;
            updateRowDisplay(id, 'qty');
          });
        });

        // Unit Qty Delta (+ / -)
        modal.querySelectorAll('.addons-unit-qty-btn').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var id = btn.getAttribute('data-id');
            var delta = parseFloat(btn.getAttribute('data-delta')) || 0;
            var st = itemStateMap[id] || { grade: 'regular', length: 0, width: 0, qty: 0 };
            var next = Math.max(0, Math.round(((st.qty || 0) + delta) * 10) / 10);
            st.qty = next;
            itemStateMap[id] = st;
            var row = modal.querySelector('tr.addons-pair-row[data-id="' + id + '"]');
            if (row) {
              var qInp = row.querySelector('.addons-unit-qty-inp');
              if (qInp) qInp.value = next;
              updateRowDisplay(id, 'qty');
            }
          });
        });

        // Unit Qty Input
        modal.querySelectorAll('.addons-unit-qty-inp').forEach(function (inp) {
          inp.addEventListener('focus', function () { this.select(); });
          inp.addEventListener('input', function () {
            var id = inp.getAttribute('data-id');
            var val = Math.max(0, parseFloat(inp.value) || 0);
            itemStateMap[id] = itemStateMap[id] || { grade: 'regular', length: 0, width: 0, qty: 0 };
            itemStateMap[id].qty = val;
            updateRowDisplay(id, 'qty');
          });
          inp.addEventListener('blur', function () {
            var id = inp.getAttribute('data-id');
            var val = Math.max(0, parseFloat(inp.value) || 0);
            itemStateMap[id] = itemStateMap[id] || { grade: 'regular', length: 0, width: 0, qty: 0 };
            itemStateMap[id].qty = val;
            inp.value = val;
            updateRowDisplay(id);
          });
        });

        // Apply to Quotation
        var applyBtn = modal.querySelector('#customAddonsApplyBtn');
        if (applyBtn) {
          applyBtn.addEventListener('click', function () {
            var chosen = [];
            var totalAmt = 0;
            catalog.forEach(function (it) {
              var st = itemStateMap[it.id];
              if (st && st.qty > 0) {
                var r = getEffectiveRate(it, st);
                var amt = Math.round(st.qty * r);
                chosen.push({
                  id: it.id,
                  name: it.name,
                  category: it.category,
                  grade: st.grade || 'regular',
                  gradeName: getEffectiveName(it, st),
                  length: st.length || 0,
                  width: st.width || 0,
                  unit: it.unit || 'sqft',
                  qty: st.qty,
                  rate: r,
                  amount: amt
                });
                totalAmt += amt;
              }
            });

            self.project.commercialCharges = self.project.commercialCharges || {};
            self.project.commercialCharges.selectedCustomAddons = chosen;
            self.project.commercialCharges.appliances = totalAmt;
            self.project.commercialCharges.appliancesEnabled = true;

            modal.style.display = 'none';
            if (typeof onApply === 'function') onApply();
          });
        }
      }

      modal.style.display = 'flex';
      renderModalContent();
    },

    downloadPDF: function () {
      this.sync3DStudioUnits();
      var oldTitle = document.title;
      var qId = (this.project && this.project.meta && this.project.meta.quoteId) || 'ORB-2026-089';
      document.title = 'Residential-Interior-Estimation-' + qId;
      window.print();
      setTimeout(function () {
        document.title = oldTitle;
      }, 1000);
    },

    exportXLSX: async function () {
      var self = this;
      this.sync3DStudioUnits();
      var quote = Core.generateFullQuotation(this.project, this.selectedBOQRooms, this.selectedBOQFloor);
      var currentTier = (this.project.rateCard && (Core.normalizeTierName ? Core.normalizeTierName(this.project.rateCard.selectedTier) : this.project.rateCard.selectedTier)) || 'zappo - el pearl';
      var meta = (this.project && this.project.meta) || {};
      var floorScopeText = (this.selectedBOQFloor && this.selectedBOQFloor !== 'all') ? ('Floor: ' + this.selectedBOQFloor + ' · ') : 'All Floors · ';
      var roomScopeText = quote.isFiltered ? (floorScopeText + 'Filtered: ' + (self.selectedBOQRooms || []).join(', ')) : (floorScopeText + 'All Rooms (Entire Home)');

      // UI Button feedback
      var xlsxBtn = document.getElementById('boqXlsxBtn');
      var oldBtnText = xlsxBtn ? xlsxBtn.innerHTML : '';
      if (xlsxBtn) {
        xlsxBtn.innerHTML = '⏳ Generating Excel (.xlsx)...';
        xlsxBtn.style.opacity = '0.7';
        xlsxBtn.style.pointerEvents = 'none';
      }

      try {
        // 1. Resolve Logo Bytes
        var logoBytes = null;
        if (typeof OrbixUnitIcons !== 'undefined' && OrbixUnitIcons.LOGO_BASE64) {
          try {
            var b64Logo = OrbixUnitIcons.LOGO_BASE64;
            var binLogo = atob(b64Logo);
            logoBytes = new Uint8Array(binLogo.length);
            for (var lb = 0; lb < binLogo.length; lb++) logoBytes[lb] = binLogo.charCodeAt(lb);
          } catch (_) { }
        }
        if (!logoBytes && typeof document !== 'undefined') {
          var logoEl = document.querySelector('img.tool-logo') || document.querySelector('img.auth-logo') || document.querySelector('img[src*="logo"]');
          if (logoEl && logoEl.src && logoEl.src.indexOf('data:image/') === 0) {
            try {
              var spl = logoEl.src.split(',')[1];
              var bstr = atob(spl);
              logoBytes = new Uint8Array(bstr.length);
              for (var li = 0; li < bstr.length; li++) logoBytes[li] = bstr.charCodeAt(li);
            } catch (_) { }
          }
        }
        if (!logoBytes && typeof fetch === 'function') {
          try {
            var res = await fetch('logo.jpeg');
            if (res.ok) {
              var buf = await res.arrayBuffer();
              logoBytes = new Uint8Array(buf);
            }
          } catch (_) { }
        }

        // 2. Helper to rasterize SVG into PNG bytes via Canvas
        var rasterizeCache = {};
        function rasterizeSvgToPng(svgDataUriOrString) {
          return new Promise(function (resolve) {
            if (!svgDataUriOrString) { resolve(null); return; }
            var src = svgDataUriOrString;
            if (typeof src === 'string' && src.indexOf('<img') !== -1) {
              var m = src.match(/src=["']([^"']+)["']/);
              if (m) src = m[1];
            }
            if (typeof src === 'string' && src.indexOf('<svg') !== -1 && src.indexOf('data:image') === -1) {
              src = 'data:image/svg+xml;utf8,' + encodeURIComponent(src);
            }
            if (rasterizeCache[src]) {
              resolve(rasterizeCache[src]);
              return;
            }
            if (typeof document === 'undefined' || typeof Image === 'undefined') {
              resolve(null);
              return;
            }
            try {
              var img = new Image();
              img.crossOrigin = 'anonymous';
              img.onload = function () {
                try {
                  var canvas = document.createElement('canvas');
                  canvas.width = 120;
                  canvas.height = 120;
                  var ctx = canvas.getContext('2d');
                  ctx.clearRect(0, 0, 120, 120);
                  ctx.drawImage(img, 0, 0, 120, 120);
                  var dataUrl = canvas.toDataURL('image/png');
                  var b64 = dataUrl.split(',')[1];
                  var bin = atob(b64);
                  var arr = new Uint8Array(bin.length);
                  for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
                  rasterizeCache[src] = arr;
                  resolve(arr);
                } catch (e) {
                  resolve(null);
                }
              };
              img.onerror = function () {
                resolve(null);
              };
              img.src = src;
            } catch (err) {
              resolve(null);
            }
          });
        }

        // 3. Pre-rasterize unit preview illustrations in parallel
        var unitThumbnails = [];
        for (var fIdx = 0; fIdx < quote.furnitureItems.length; fIdx++) {
          var item = quote.furnitureItems[fIdx];
          var svgThumb = self.getUnitSVG(item);
          unitThumbnails.push(rasterizeSvgToPng(svgThumb));
        }
        var thumbResults = await Promise.all(unitThumbnails);

        // 4. Commercial estimate values
        var comm = self.computeCommercialSummary(quote.subtotalWoodwork, self.project.commercialCharges);
        var commCharges = self.getCommercialCharges();

        // 5. Build OpenXML Workbook structure
        var blob = self.buildExecutivePricingXLSX({
          project: self.project,
          quote: quote,
          currentTier: currentTier,
          roomScopeText: roomScopeText,
          meta: meta,
          comm: comm,
          commCharges: commCharges,
          logoBytes: logoBytes,
          thumbResults: thumbResults
        });

        // 6. Trigger download
        var filename = 'Residential-Interior-Estimation-' + (meta.quoteId || 'ORB-2026-089') + '.xlsx';
        var link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        setTimeout(function () {
          document.body.removeChild(link);
          URL.revokeObjectURL(link.href);
        }, 500);

      } catch (err) {
        console.error('Error generating Excel workbook:', err);
        alert('Could not generate Excel file: ' + (err.message || err));
      } finally {
        if (xlsxBtn) {
          xlsxBtn.innerHTML = oldBtnText || '📊 Download Excel (.xlsx)';
          xlsxBtn.style.opacity = '1';
          xlsxBtn.style.pointerEvents = 'auto';
        }
      }
    },

    buildExecutivePricingXLSX: function (params) {
      var project = params.project;
      var quote = params.quote;
      var currentTier = params.currentTier;
      var roomScopeText = params.roomScopeText;
      var meta = params.meta;
      var comm = params.comm;
      var commCharges = params.commCharges;
      var logoBytes = params.logoBytes;
      var thumbResults = params.thumbResults || [];

      function colLetter(colIdx) {
        var s = '';
        colIdx++;
        while (colIdx > 0) {
          var m = (colIdx - 1) % 26;
          s = String.fromCharCode(65 + m) + s;
          colIdx = Math.floor((colIdx - m) / 26);
        }
        return s;
      }

      function escapeXml(str) {
        return String(str === undefined || str === null ? '' : str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      var cells = [];
      var rowHeights = {};
      var mergeCells = [];
      var drawings = [];
      var mediaFiles = [];
      var drawingRelIndex = 1;

      // Embed Logo Drawing Anchor
      if (logoBytes && logoBytes.length > 0) {
        var logoRId = 'rId' + (drawingRelIndex++);
        mediaFiles.push({ name: 'logo.jpeg', data: logoBytes, rId: logoRId, ext: 'jpeg' });
        drawings.push({
          type: 'logo',
          rId: logoRId,
          fromCol: 0, fromColOff: 80000, fromRow: 0, fromRowOff: 60000,
          toCol: 3, toColOff: 200000, toRow: 3, toRowOff: 120000
        });
      }

      function setCell(r, c, val, styleId, type) {
        cells.push({ r: r, c: c, val: val, s: styleId || 0, t: type });
      }

      function addMerge(fromCol, fromRow, toCol, toRow) {
        mergeCells.push(colLetter(fromCol) + fromRow + ':' + colLetter(toCol) + toRow);
      }

      // Group units by room
      var itemsByRoom = {};
      var roomNamesOrder = [];
      for (var f = 0; f < quote.furnitureItems.length; f++) {
        var it = quote.furnitureItems[f];
        var rmName = it.roomName || 'General';
        if (!itemsByRoom[rmName]) {
          itemsByRoom[rmName] = [];
          roomNamesOrder.push(rmName);
        }
        itemsByRoom[rmName].push(it);
      }

      // Dynamic Hardware Calculation
      var totalHinges = 0;
      var totalDrawers = 0;
      var totalHandles = 0;
      var totalWardrobeRails = 0;
      var totalLocks = 0;
      for (var fi = 0; fi < quote.furnitureItems.length; fi++) {
        var uItem = quote.furnitureItems[fi];
        var uCfg = uItem.unitConfig || {};
        var uDims = uItem.dimensions || {};
        var isWardrobe = (uItem.category === 'wardrobe');
        var isSliding = (uItem.modelType === 'wr_sliding' || (uItem.name && uItem.name.toLowerCase().indexOf('sliding') !== -1));
        var numShutters = (uCfg.shutters !== undefined) ? uCfg.shutters : 1;
        var numDrawers = uCfg.drawers || 0;
        if (!isSliding && numShutters > 0) {
          var hPerShutter = (uDims.H > 2100) ? 4 : (uDims.H > 1500) ? 3 : 2;
          totalHinges += numShutters * hPerShutter;
        }
        totalDrawers += numDrawers;
        totalHandles += (numShutters + numDrawers);
        if (isWardrobe) {
          totalWardrobeRails += Math.max(1, Math.round((uDims.W || 1200) / 900));
          if (numDrawers > 0) totalLocks += 1;
        }
      }

      var hwItems = [];
      if (totalHinges > 0) hwItems.push({ code: 'H-01', name: 'Auto Soft-Close Hinges', spec: 'Stainless Steel 304', qty: totalHinges, unit: 'nos', rate: 0 });
      if (totalDrawers > 0) hwItems.push({ code: 'H-02', name: 'Telescopic Drawer Channels', spec: 'Triple Extension Heavy-Duty', qty: totalDrawers, unit: 'pair', rate: 0 });
      if (totalHandles > 0) hwItems.push({ code: 'H-03', name: 'Designer Edge Profile Handles', spec: 'Matte Charcoal Aluminum', qty: totalHandles, unit: 'nos', rate: 0 });
      if (totalWardrobeRails > 0) hwItems.push({ code: 'H-04', name: 'Wardrobe Hanging Oval Rails', spec: 'Chrome Plated Oval Rail', qty: totalWardrobeRails, unit: 'nos', rate: 0 });
      if (totalLocks > 0) hwItems.push({ code: 'H-05', name: 'Precision Cam Locks', spec: 'Brass Core with Dimple Keys', qty: totalLocks, unit: 'nos', rate: 0 });

      // --- ROW 1-5: TOP BANNER ---
      rowHeights[1] = 26;
      rowHeights[2] = 20;
      rowHeights[3] = 18;
      rowHeights[4] = 18;
      rowHeights[5] = 18;

      setCell(1, 4, 'COOKSCAPE — INTERIORS AND BEYOND', 1);
      addMerge(4, 1, 10, 1);

      setCell(2, 4, 'STUDIO@IB — RESIDENTIAL INTERIOR ESTIMATION & QUOTATION', 2);
      addMerge(4, 2, 10, 2);

      // Meta Box Row 3
      setCell(3, 4, 'Quote Ref #:', 3);
      setCell(3, 5, meta.cpCode || meta.quoteId || 'CP-9042', 4);
      setCell(3, 6, 'Date:', 3);
      setCell(3, 7, OrbixUI.formatDisplayDate(meta.dateTime || meta.dateCreated, true) || '05-Nov-2026 23:36', 4);
      setCell(3, 8, 'Status:', 3);
      setCell(3, 9, meta.status || 'Approved Estimate', 4);
      setCell(3, 10, '', 4);
      addMerge(9, 3, 10, 3);

      // Meta Box Row 4
      setCell(4, 4, 'Client Name:', 3);
      setCell(4, 5, meta.clientName || 'Client', 4);
      setCell(4, 6, 'Contact:', 3);
      setCell(4, 7, meta.phone || meta.contactNumber || '—', 4);
      setCell(4, 8, 'Active Tier:', 3);
      setCell(4, 9, currentTier, 4);
      setCell(4, 10, '', 4);
      addMerge(9, 4, 10, 4);

      // Meta Box Row 5
      setCell(5, 4, 'Site Address:', 3);
      setCell(5, 5, meta.siteAddress || meta.siteLocation || meta.location || '—', 4);
      setCell(5, 6, '', 4);
      setCell(5, 7, '', 4);
      addMerge(5, 5, 7, 5);
      setCell(5, 8, 'BH Name:', 3);
      setCell(5, 9, meta.bhName || meta.designerName || 'Designer', 4);
      setCell(5, 10, '', 4);
      addMerge(9, 5, 10, 5);

      var currRow = 6;
      rowHeights[currRow] = 10;
      currRow++;

      // --- SECTION 1: PRODUCTS & MODULAR WOODWORK ---
      setCell(currRow, 0, '1. Products & Modular Woodwork (All Rooms)', 5);
      for (var c1 = 1; c1 <= 10; c1++) setCell(currRow, c1, '', 5);
      addMerge(0, currRow, 10, currRow);
      rowHeights[currRow] = 26;
      currRow++;

      var colHeaders1 = [
        'No', 'Reference', 'Preview', 'Item Description',
        'Dimensions (mm)', 'Category', 'Finishes (Shutter & Carcass)',
        'Accessories', 'Unit Price (INR)', 'Quantity', 'Price (INR)'
      ];
      for (var ch = 0; ch < colHeaders1.length; ch++) {
        setCell(currRow, ch, colHeaders1[ch], 6);
      }
      rowHeights[currRow] = 24;
      currRow++;

      var globalItemIdx = 0;
      for (var rOrd = 0; rOrd < roomNamesOrder.length; rOrd++) {
        var rName = roomNamesOrder[rOrd];
        var rItems = itemsByRoom[rName];
        var rSubtotal = 0;
        for (var ri = 0; ri < rItems.length; ri++) rSubtotal += rItems[ri].totalAmount;

        var rFound = (project.plan && project.plan.rooms ? project.plan.rooms : []).filter(function (rm) {
          return rm.name === rName || rm.id === (rItems[0] && rItems[0].roomId);
        })[0];
        var rActiveTier = (rFound && rFound.variant) || currentTier;

        // Room Header Bar
        var flPrefix = (rItems[0] && rItems[0].floorName) ? ('🏢 ' + rItems[0].floorName + ' · ') : '';
        var roomTitleText = flPrefix + '🏠 Room: ' + rName + ' · ' + rItems.length + ' Units · Variant: ' + rActiveTier;
        setCell(currRow, 0, roomTitleText, 7);
        for (var rc = 1; rc <= 7; rc++) setCell(currRow, rc, '', 7);
        addMerge(0, currRow, 7, currRow);

        setCell(currRow, 8, 'Room Subtotal:', 8);
        setCell(currRow, 9, '', 8);
        addMerge(8, currRow, 9, currRow);
        setCell(currRow, 10, Math.round(rSubtotal), 8, 'n');
        rowHeights[currRow] = 22;
        currRow++;

        for (var fi = 0; fi < rItems.length; fi++) {
          var it = rItems[fi];
          globalItemIdx++;
          var isZebra = (globalItemIdx % 2 === 0);
          var sLeft = isZebra ? 13 : 9;
          var sCenter = isZebra ? 14 : 10;
          var sNum = isZebra ? 15 : 11;
          var sCur = isZebra ? 16 : 12;

          var d = it.dimensions || { W: 1200, H: 2100, D: 600 };
          var refCode = it.refCode || ('C' + (12 + globalItemIdx));
          var smat = (it.materials && it.materials.shutter) ? it.materials.shutter : { material: 'HDHMR_18MM', finish: 'Brazilian Horizontal Walnut' };
          var cmat = (it.materials && it.materials.carcass) ? it.materials.carcass : { material: 'BWP_18MM', finish: 'Absolute White' };

          // Embed Unit Preview Thumbnail
          var thumbPng = thumbResults[globalItemIdx - 1];
          if (thumbPng && thumbPng.length > 0) {
            var imgRId = 'rId' + (drawingRelIndex++);
            var imgFileName = 'unit_' + globalItemIdx + '.png';
            mediaFiles.push({ name: imgFileName, data: thumbPng, rId: imgRId, ext: 'png' });
            drawings.push({
              type: 'preview',
              rId: imgRId,
              fromCol: 2, fromColOff: 120000, fromRow: currRow - 1, fromRowOff: 50000,
              toCol: 2, toColOff: 900000, toRow: currRow, toRowOff: -50000
            });
          }

          setCell(currRow, 0, globalItemIdx, sCenter, 'n');
          setCell(currRow, 1, refCode, sCenter);
          setCell(currRow, 2, '', sCenter);
          setCell(currRow, 3, it.name + (it.floorName ? ('\nFloor: 🏢 ' + it.floorName) : '') + '\nGroup: ' + (it.modelLabel || it.modelType || 'Cabinet') + '\nModel: ' + it.name, sLeft);
          setCell(currRow, 4, 'Width: ' + d.W + '\nDepth: ' + d.D + '\nHeight: ' + d.H, sLeft);
          setCell(currRow, 5, it.categoryName || 'Wardrobe', sCenter);
          setCell(currRow, 6, 'Shutter: ' + smat.material + ' (' + smat.finish + ')\nCarcass: ' + cmat.material + ' (' + cmat.finish + ')', sLeft);
          setCell(currRow, 7, 'Auto Soft-Close Hinges\nCam Connectors', sLeft);
          setCell(currRow, 8, it.baseRate || 0, sNum, 'n');
          setCell(currRow, 9, (it.areaSft != null ? it.areaSft.toFixed(2) : '0.00') + ' sq foot', sNum);
          setCell(currRow, 10, Math.round(it.totalAmount || 0), sCur, 'n');

          rowHeights[currRow] = 58; // High row height for thumbnail
          currRow++;
        }
      }

      // Subtotal Woodwork Row
      setCell(currRow, 0, 'SUBTOTAL PRODUCTS (ALL ROOMS)', 17);
      for (var sc = 1; sc <= 9; sc++) setCell(currRow, sc, '', 17);
      addMerge(0, currRow, 9, currRow);
      setCell(currRow, 10, Math.round(quote.subtotalWoodwork), 18, 'n');
      rowHeights[currRow] = 24;
      currRow++;

      currRow++; // Spacing row

      // --- SECTION 2: HARDWARE & FUNCTIONAL FITTINGS ---
      if (hwItems.length > 0) {
        setCell(currRow, 0, '2. Hardware & Functional Fittings Specifications', 5);
        for (var hwc = 1; hwc <= 10; hwc++) setCell(currRow, hwc, '', 5);
        addMerge(0, currRow, 10, currRow);
        rowHeights[currRow] = 24;
        currRow++;

        var colHeaders2 = [
          'No', 'Reference', 'Preview', 'Specification',
          'Fitment', 'Category', 'Material Spec',
          'Package', 'Unit Rate (INR)', 'Quantity', 'Price (INR)'
        ];
        for (var hc = 0; hc < colHeaders2.length; hc++) {
          setCell(currRow, hc, colHeaders2[hc], 6);
        }
        rowHeights[currRow] = 22;
        currRow++;

        for (var h = 0; h < hwItems.length; h++) {
          var hw = hwItems[h];
          var isHwZebra = (h % 2 === 1);
          var sHwLeft = isHwZebra ? 13 : 9;
          var sHwCenter = isHwZebra ? 14 : 10;
          var sHwNum = isHwZebra ? 15 : 11;
          var sHwCur = isHwZebra ? 16 : 12;

          setCell(currRow, 0, quote.furnitureItems.length + h + 1, sHwCenter, 'n');
          setCell(currRow, 1, hw.code, sHwCenter);
          setCell(currRow, 2, '⚙️', sHwCenter);
          setCell(currRow, 3, hw.name, sHwLeft);
          setCell(currRow, 4, 'Standard Fit', sHwCenter);
          setCell(currRow, 5, 'Hardware', sHwCenter);
          setCell(currRow, 6, hw.spec, sHwLeft);
          setCell(currRow, 7, 'System Pack', sHwCenter);
          setCell(currRow, 8, 0, sHwNum, 'n');
          setCell(currRow, 9, hw.qty + ' ' + hw.unit, sHwNum);
          setCell(currRow, 10, 0, sHwCur, 'n');

          rowHeights[currRow] = 22;
          currRow++;
        }

        setCell(currRow, 0, 'SUBTOTAL HARDWARE & FUNCTIONAL FITTINGS', 17);
        for (var sh = 1; sh <= 9; sh++) setCell(currRow, sh, '', 17);
        addMerge(0, currRow, 9, currRow);
        setCell(currRow, 10, 0, 18, 'n');
        rowHeights[currRow] = 24;
        currRow++;

        currRow++; // Spacing row
      }

      // --- SECTION 2.5: FLOOR-WISE MODULAR WOODWORK BREAKDOWN ---
      if (quote.allFloorsSummary && quote.allFloorsSummary.length > 1) {
        setCell(currRow, 0, '2.5. Floor-Wise Modular Woodwork Breakdown (Pure Cabinetry Only)', 5);
        for (var fwc = 1; fwc <= 10; fwc++) setCell(currRow, fwc, '', 5);
        addMerge(0, currRow, 10, currRow);
        rowHeights[currRow] = 24;
        currRow++;

        setCell(currRow, 0, 'Floor Name', 6);
        for (var fn = 1; fn <= 3; fn++) setCell(currRow, fn, '', 6);
        addMerge(0, currRow, 3, currRow);

        setCell(currRow, 4, 'Level', 6);
        setCell(currRow, 5, 'Modular Units', 6);

        setCell(currRow, 6, 'Share of Total', 6);
        for (var fsh = 7; fsh <= 7; fsh++) setCell(currRow, fsh, '', 6);
        addMerge(6, currRow, 7, currRow);

        setCell(currRow, 8, 'Woodwork Subtotal (INR)', 6);
        for (var fst = 9; fst <= 10; fst++) setCell(currRow, fst, '', 6);
        addMerge(8, currRow, 10, currRow);
        rowHeights[currRow] = 22;
        currRow++;

        for (var flIdx = 0; flIdx < quote.allFloorsSummary.length; flIdx++) {
          var flSummary = quote.allFloorsSummary[flIdx];
          var isFZebra = (flIdx % 2 === 1);
          var sFLCenter = isFZebra ? 13 : 9;
          var sFLLeft = isFZebra ? 14 : 10;
          var sFLNum = isFZebra ? 15 : 11;
          var sFLCur = isFZebra ? 16 : 12;

          setCell(currRow, 0, '🏢 ' + flSummary.name, sFLLeft);
          for (var fls = 1; fls <= 3; fls++) setCell(currRow, fls, '', sFLLeft);
          addMerge(0, currRow, 3, currRow);

          setCell(currRow, 4, 'Level ' + flSummary.level, sFLCenter);
          setCell(currRow, 5, flSummary.itemCount + ' Units', sFLCenter);

          setCell(currRow, 6, flSummary.percentShare + '%', sFLCenter);
          setCell(currRow, 7, '', sFLCenter);
          addMerge(6, currRow, 7, currRow);

          setCell(currRow, 8, Math.round(flSummary.woodworkSubtotal), sFLCur, 'n');
          for (var fla = 9; fla <= 10; fla++) setCell(currRow, fla, '', sFLCur);
          addMerge(8, currRow, 10, currRow);

          rowHeights[currRow] = 22;
          currRow++;
        }

        setCell(currRow, 0, 'TOTAL MODULAR WOODWORK (ALL FLOORS)', 17);
        for (var ft = 1; ft <= 7; ft++) setCell(currRow, ft, '', 17);
        addMerge(0, currRow, 7, currRow);
        setCell(currRow, 8, Math.round(quote.subtotalWoodwork), 18, 'n');
        for (var fta = 9; fta <= 10; fta++) setCell(currRow, fta, '', 18);
        addMerge(8, currRow, 10, currRow);
        rowHeights[currRow] = 24;
        currRow++;

        currRow++; // Spacing row
      }

      // --- SECTION 3: COMMERCIAL ESTIMATE SUMMARY ---
      setCell(currRow, 0, '3. Commercial Estimate Summary (Entire Home)', 5);
      for (var cc = 1; cc <= 10; cc++) setCell(currRow, cc, '', 5);
      addMerge(0, currRow, 10, currRow);
      rowHeights[currRow] = 24;
      currRow++;

      // Subheaders
      setCell(currRow, 0, 'Commercial Parameter & Scope of Work', 6);
      for (var cp = 1; cp <= 4; cp++) setCell(currRow, cp, '', 6);
      addMerge(0, currRow, 4, currRow);

      setCell(currRow, 5, 'Inclusion Status / Parameter', 6);
      for (var cs = 6; cs <= 7; cs++) setCell(currRow, cs, '', 6);
      addMerge(5, currRow, 7, currRow);

      setCell(currRow, 8, 'Amount (INR)', 6);
      for (var ca = 9; ca <= 10; ca++) setCell(currRow, ca, '', 6);
      addMerge(8, currRow, 10, currRow);
      rowHeights[currRow] = 22;
      currRow++;

      var addAccVal = Number(commCharges.additionalAccessories) || 0;
      var appliancesVal = Number(commCharges.appliances) || 0;

      var commRows = [
        { label: 'Modular Woodwork Subtotal', status: 'Active Scope', amt: comm.woodworkSubtotal, style: 12 },
        { label: 'Design Charges', status: comm.designPercent + '%', amt: comm.designAmount, style: 12 }
      ];
      if (comm.freightEnabled !== false) {
        commRows.push({ label: 'Freight Charges', status: comm.freightPercent + '%', amt: comm.freightAmount, style: 12 });
      }
      commRows.push(
        { label: 'Loading and unloading (material)', status: comm.loadingUnloadingStatus || 'Additional', amt: comm.loadingUnloadingStatus === 'Included' ? 0 : 'Additional', style: 10 },
        { label: 'Floor protective mat', status: comm.floorMatStatus || 'Not Included in Quote', amt: comm.floorMatStatus === 'Included' ? 0 : 'Not Included', style: 10 },
        { label: 'Civil works', status: comm.civilWorksStatus || 'As per actuals', amt: comm.civilWorksStatus === 'Included' ? 0 : 'As per actuals', style: 10 },
        { label: 'Electrical & Plumbing Works', status: comm.electricalPlumbingStatus || 'Additional', amt: comm.electricalPlumbingStatus === 'Included' ? 0 : 'Additional', style: 10 },
        { label: 'False ceiling', status: comm.falseCeilingStatus || 'Not Included', amt: comm.falseCeilingStatus === 'Included' ? 0 : 'Not Included', style: 10 },
        { label: 'Wallpaper', status: comm.wallpaperStatus || 'Complementary', amt: comm.wallpaperStatus === 'Complementary' ? 'Complementary' : 'Not Included', style: 10 },
        { label: 'Discount on Wood Work', status: '(-) ' + comm.discountPercent + '%', amt: -comm.discountAmount, style: 19 },
        { label: 'Discount on Design Charge', status: '(-) ' + comm.adpPercent + '%', amt: -comm.adpAmount, style: 19 },
        { label: 'Grand Total (Without GST)', status: 'Net Value', amt: comm.netValue, style: 20, isNet: true }
      );
      if (comm.gstEnabled !== false) {
        commRows.push({ label: 'GST', status: 'Rate: ' + comm.gstPercent + '%', amt: comm.gstAmount, style: 12 });
      }
      commRows.push(
        { label: comm.gstEnabled !== false ? 'Final Total (With GST)' : 'Final Total', status: 'Net Payable', amt: comm.grandTotal, style: 22, isGrand: true },
        { label: 'Your Savings', status: 'Total Discount', amt: comm.totalSavings || (comm.discountAmount + comm.adpAmount), style: 12 },
        { label: 'Add-ons & Accessories Subtotal', status: 'Optional Add-ons', amt: comm.addonsTotal || 0, style: 12 },
        { label: 'TOTAL PROJECT INVESTMENT (PROPOSAL + ADD-ONS)', status: 'Final Investment', amt: comm.totalInvestmentWithAddons || comm.grandTotal, style: 22, isGrand: true }
      );

      for (var cr = 0; cr < commRows.length; cr++) {
        var rowData = commRows[cr];
        var isNet = rowData.isNet;
        var isGrand = rowData.isGrand;

        var lblStyle = isGrand ? 21 : isNet ? 7 : 9;
        var statStyle = isGrand ? 21 : isNet ? 7 : 10;
        var amtStyle = rowData.style;

        setCell(currRow, 0, rowData.label, lblStyle);
        for (var c2 = 1; c2 <= 4; c2++) setCell(currRow, c2, '', lblStyle);
        addMerge(0, currRow, 4, currRow);

        setCell(currRow, 5, rowData.status, statStyle);
        for (var c3 = 6; c3 <= 7; c3++) setCell(currRow, c3, '', statStyle);
        addMerge(5, currRow, 7, currRow);

        if (typeof rowData.amt === 'number') {
          setCell(currRow, 8, rowData.amt, amtStyle, 'n');
        } else {
          setCell(currRow, 8, rowData.amt, amtStyle);
        }
        for (var c4 = 9; c4 <= 10; c4++) setCell(currRow, c4, '', amtStyle);
        addMerge(8, currRow, 10, currRow);

        rowHeights[currRow] = isGrand ? 28 : isNet ? 24 : 20;
        currRow++;
      }

      // Footnote
      currRow++;
      setCell(currRow, 0, 'Generated by Studio@IB CAD System · https://studio.orbixdesigns.com · All rights reserved.', 23);
      for (var fnc = 1; fnc <= 10; fnc++) setCell(currRow, fnc, '', 23);
      addMerge(0, currRow, 10, currRow);
      rowHeights[currRow] = 18;

      // Group cells by row
      var rowMap = {};
      for (var ci = 0; ci < cells.length; ci++) {
        var cell = cells[ci];
        if (!rowMap[cell.r]) rowMap[cell.r] = [];
        rowMap[cell.r].push(cell);
      }

      var sortedRowKeys = Object.keys(rowMap).map(Number).sort(function (a, b) { return a - b; });
      var sheetDataXml = '';
      for (var rk = 0; rk < sortedRowKeys.length; rk++) {
        var rNum = sortedRowKeys[rk];
        var rCells = rowMap[rNum].sort(function (a, b) { return a.c - b.c; });
        var rHeightAttr = rowHeights[rNum] ? (' ht="' + rowHeights[rNum] + '" customHeight="1"') : '';
        sheetDataXml += '<row r="' + rNum + '"' + rHeightAttr + '>';
        for (var colIdx = 0; colIdx < rCells.length; colIdx++) {
          var cObj = rCells[colIdx];
          var cellRef = colLetter(cObj.c) + cObj.r;
          var styleAttr = cObj.s ? (' s="' + cObj.s + '"') : '';
          if (cObj.t === 'n' && typeof cObj.val === 'number') {
            sheetDataXml += '<c r="' + cellRef + '"' + styleAttr + '><v>' + cObj.val + '</v></c>';
          } else {
            var valStr = escapeXml(cObj.val);
            sheetDataXml += '<c r="' + cellRef + '"' + styleAttr + ' t="inlineStr"><is><t>' + valStr + '</t></is></c>';
          }
        }
        sheetDataXml += '</row>';
      }

      var colWidths = [
        { min: 1, max: 1, width: 7 },
        { min: 2, max: 2, width: 14 },
        { min: 3, max: 3, width: 15 },
        { min: 4, max: 4, width: 34 },
        { min: 5, max: 5, width: 18 },
        { min: 6, max: 6, width: 22 },
        { min: 7, max: 7, width: 30 },
        { min: 8, max: 8, width: 24 },
        { min: 9, max: 9, width: 16 },
        { min: 10, max: 10, width: 16 },
        { min: 11, max: 11, width: 20 }
      ];
      var colsXml = '<cols>';
      for (var cw = 0; cw < colWidths.length; cw++) {
        var cDef = colWidths[cw];
        colsXml += '<col min="' + cDef.min + '" max="' + cDef.max + '" width="' + cDef.width + '" customWidth="1"/>';
      }
      colsXml += '</cols>';

      var mergeXml = '';
      if (mergeCells.length > 0) {
        mergeXml = '<mergeCells count="' + mergeCells.length + '">';
        for (var mi = 0; mi < mergeCells.length; mi++) {
          mergeXml += '<mergeCell ref="' + mergeCells[mi] + '"/>';
        }
        mergeXml += '</mergeCells>';
      }

      var contentTypesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Default Extension="jpeg" ContentType="image/jpeg"/>' +
        '<Default Extension="jpg" ContentType="image/jpeg"/>' +
        '<Default Extension="png" ContentType="image/png"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' +
        '</Types>';

      var rootRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>';

      var workbookXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets><sheet name="Estimation &amp; Pricing" sheetId="1" r:id="rId1"/></sheets>' +
        '</workbook>';

      var workbookRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '</Relationships>';

      var stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<numFmts count="3">' +
        '<numFmt numFmtId="164" formatCode="&quot;₹&quot;\ #,##0.00;[Red](&quot;₹&quot;\ #,##0.00);&quot;₹&quot;\ 0.00"/>' +
        '<numFmt numFmtId="165" formatCode="#,##0.00"/>' +
        '<numFmt numFmtId="166" formatCode="0.00"/>' +
        '</numFmts>' +
        '<fonts count="10">' +
        '<font><sz val="10"/><color rgb="FF000000"/><name val="Calibri"/></font>' +
        '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
        '<font><b/><sz val="15"/><color rgb="FF1B4F72"/><name val="Calibri"/></font>' +
        '<font><b/><sz val="11"/><color rgb="FF334155"/><name val="Calibri"/></font>' +
        '<font><b/><sz val="10"/><color rgb="FF1E3A8A"/><name val="Calibri"/></font>' +
        '<font><b/><sz val="10"/><color rgb="FF1E293B"/><name val="Calibri"/></font>' +
        '<font><sz val="9"/><color rgb="FF475569"/><name val="Calibri"/></font>' +
        '<font><b/><sz val="10"/><color rgb="FFDC2626"/><name val="Calibri"/></font>' +
        '<font><b/><sz val="13"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
        '<font><i/><sz val="9"/><color rgb="FF64748B"/><name val="Calibri"/></font>' +
        '</fonts>' +
        '<fills count="9">' +
        '<fill><patternFill patternType="none"/></fill>' +
        '<fill><patternFill patternType="gray125"/></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FF1B4F72"/></patternFill></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FFEFF6FF"/></patternFill></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/></patternFill></fill>' +
        '</fills>' +
        '<borders count="4">' +
        '<border><left/><right/><top/><bottom/><diagonal/></border>' +
        '<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom></border>' +
        '<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="double"><color rgb="FF1E293B"/></bottom></border>' +
        '<border><left style="medium"><color rgb="FF1B4F72"/></left><right style="medium"><color rgb="FF1B4F72"/></right><top style="medium"><color rgb="FF1B4F72"/></top><bottom style="medium"><color rgb="FF1B4F72"/></bottom></border>' +
        '</borders>' +
        '<cellStyleXfs count="1">' +
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>' +
        '</cellStyleXfs>' +
        '<cellXfs count="24">' +
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
        '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0"><alignment vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0"><alignment vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="5" fillId="7" borderId="1" xfId="0"><alignment vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="0" fillId="7" borderId="1" xfId="0"><alignment vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0"><alignment vertical="center" indent="1"/></xf>' +
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
        '<xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0"><alignment vertical="center" indent="1"/></xf>' +
        '<xf numFmtId="164" fontId="4" fillId="3" borderId="1" xfId="0"><alignment horizontal="right" vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="0" fillId="8" borderId="1" xfId="0"><alignment vertical="center" wrapText="1"/></xf>' +
        '<xf numFmtId="0" fontId="0" fillId="8" borderId="1" xfId="0"><alignment horizontal="center" vertical="center"/></xf>' +
        '<xf numFmtId="165" fontId="0" fillId="8" borderId="1" xfId="0"><alignment horizontal="right" vertical="center"/></xf>' +
        '<xf numFmtId="164" fontId="5" fillId="8" borderId="1" xfId="0"><alignment horizontal="right" vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0"><alignment vertical="center" wrapText="1"/></xf>' +
        '<xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0"><alignment horizontal="center" vertical="center"/></xf>' +
        '<xf numFmtId="165" fontId="0" fillId="4" borderId="1" xfId="0"><alignment horizontal="right" vertical="center"/></xf>' +
        '<xf numFmtId="164" fontId="5" fillId="4" borderId="1" xfId="0"><alignment horizontal="right" vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="5" fillId="5" borderId="2" xfId="0"><alignment horizontal="right" vertical="center"/></xf>' +
        '<xf numFmtId="164" fontId="5" fillId="5" borderId="2" xfId="0"><alignment horizontal="right" vertical="center"/></xf>' +
        '<xf numFmtId="164" fontId="7" fillId="8" borderId="1" xfId="0"><alignment horizontal="right" vertical="center"/></xf>' +
        '<xf numFmtId="164" fontId="4" fillId="3" borderId="1" xfId="0"><alignment horizontal="right" vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="8" fillId="2" borderId="3" xfId="0"><alignment vertical="center" indent="1"/></xf>' +
        '<xf numFmtId="164" fontId="8" fillId="2" borderId="3" xfId="0"><alignment horizontal="right" vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="9" fillId="0" borderId="0" xfId="0"><alignment vertical="center"/></xf>' +
        '</cellXfs>' +
        '</styleSheet>';

      var sheetRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rIdDrawing1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>' +
        '</Relationships>';

      var drawingRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
      for (var mr = 0; mr < mediaFiles.length; mr++) {
        var mf = mediaFiles[mr];
        drawingRelsXml += '<Relationship Id="' + mf.rId + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/' + mf.name + '"/>';
      }
      drawingRelsXml += '</Relationships>';

      var drawingXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" ' +
        'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">';

      for (var drIdx = 0; drIdx < drawings.length; drIdx++) {
        var dr = drawings[drIdx];
        drawingXml += '<xdr:twoCellAnchor editAs="oneCell">' +
          '<xdr:from>' +
          '<xdr:col>' + dr.fromCol + '</xdr:col>' +
          '<xdr:colOff>' + dr.fromColOff + '</xdr:colOff>' +
          '<xdr:row>' + dr.fromRow + '</xdr:row>' +
          '<xdr:rowOff>' + dr.fromRowOff + '</xdr:rowOff>' +
          '</xdr:from>' +
          '<xdr:to>' +
          '<xdr:col>' + dr.toCol + '</xdr:col>' +
          '<xdr:colOff>' + dr.toColOff + '</xdr:colOff>' +
          '<xdr:row>' + dr.toRow + '</xdr:row>' +
          '<xdr:rowOff>' + dr.toRowOff + '</xdr:rowOff>' +
          '</xdr:to>' +
          '<xdr:pic>' +
          '<xdr:nvPicPr>' +
          '<xdr:cNvPr id="' + (drIdx + 1) + '" name="Picture ' + (drIdx + 1) + '"/>' +
          '<xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr>' +
          '</xdr:nvPicPr>' +
          '<xdr:blipFill>' +
          '<a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="' + dr.rId + '"/>' +
          '<a:stretch><a:fillRect/></a:stretch>' +
          '</xdr:blipFill>' +
          '<xdr:spPr>' +
          '<a:xfrm><a:off x="0" y="0"/><a:ext cx="100000" cy="100000"/></a:xfrm>' +
          '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' +
          '</xdr:spPr>' +
          '</xdr:pic>' +
          '<xdr:clientData/>' +
          '</xdr:twoCellAnchor>';
      }
      drawingXml += '</xdr:wsDr>';

      var sheetXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheetViews>' +
        '<sheetView tabSelected="1" workbookViewId="0">' +
        '<pane ySplit="7" topLeftCell="A8" activePane="bottomLeft" state="frozen"/>' +
        '</sheetView>' +
        '</sheetViews>' +
        '<sheetFormatPr defaultRowHeight="18"/>' + colsXml +
        '<sheetData>' + sheetDataXml + '</sheetData>' + mergeXml +
        '<drawing r:id="rIdDrawing1"/>' +
        '</worksheet>';

      var zipEntries = [
        { name: '[Content_Types].xml', data: contentTypesXml },
        { name: '_rels/.rels', data: rootRelsXml },
        { name: 'xl/workbook.xml', data: workbookXml },
        { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml },
        { name: 'xl/styles.xml', data: stylesXml },
        { name: 'xl/worksheets/sheet1.xml', data: sheetXml },
        { name: 'xl/worksheets/_rels/sheet1.xml.rels', data: sheetRelsXml },
        { name: 'xl/drawings/drawing1.xml', data: drawingXml },
        { name: 'xl/drawings/_rels/drawing1.xml.rels', data: drawingRelsXml }
      ];

      for (var med = 0; med < mediaFiles.length; med++) {
        zipEntries.push({ name: 'xl/media/' + mediaFiles[med].name, data: mediaFiles[med].data });
      }

      return this.buildZipBlob(zipEntries);
    },

    buildZipBlob: function (files) {
      function makeCRC32Table() {
        var c, t = [];
        for (var n = 0; n < 256; n++) {
          c = n;
          for (var k = 0; k < 8; k++) { c = ((c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1)); }
          t[n] = c >>> 0;
        }
        return t;
      }
      var crcTable = makeCRC32Table();
      function getCrc32(buf) {
        var crc = -1;
        for (var i = 0; i < buf.length; i++) { crc = (crc >>> 8) ^ crcTable[(crc ^ buf[i]) & 0xFF]; }
        return (crc ^ -1) >>> 0;
      }

      var encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : {
        encode: function (str) {
          var arr = new Uint8Array(str.length);
          for (var i = 0; i < str.length; i++) arr[i] = str.charCodeAt(i);
          return arr;
        }
      };

      var localChunks = [];
      var centralChunks = [];
      var offset = 0;

      for (var f = 0; f < files.length; f++) {
        var file = files[f];
        var nameBuf = encoder.encode(file.name);
        var dataBuf = (file.data instanceof Uint8Array) ? file.data : encoder.encode(file.data);
        var crc = getCrc32(dataBuf);
        var size = dataBuf.length;

        var localHeader = new Uint8Array(30);
        var v = new DataView(localHeader.buffer);
        v.setUint32(0, 0x04034b50, true);
        v.setUint16(4, 20, true);
        v.setUint32(14, crc, true);
        v.setUint32(18, size, true);
        v.setUint32(22, size, true);
        v.setUint16(26, nameBuf.length, true);

        localChunks.push(localHeader, nameBuf, dataBuf);

        var centralHeader = new Uint8Array(46);
        var cv = new DataView(centralHeader.buffer);
        cv.setUint32(0, 0x02014b50, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint32(16, crc, true);
        cv.setUint32(20, size, true);
        cv.setUint32(24, size, true);
        cv.setUint16(28, nameBuf.length, true);
        cv.setUint32(42, offset, true);

        centralChunks.push(centralHeader, nameBuf);
        offset += localHeader.length + nameBuf.length + dataBuf.length;
      }

      var centralDirOffset = offset;
      var centralDirSize = centralChunks.reduce(function (acc, c) { return acc + c.length; }, 0);

      var endOfCentralDir = new Uint8Array(22);
      var ev = new DataView(endOfCentralDir.buffer);
      ev.setUint32(0, 0x06054b50, true);
      ev.setUint16(8, files.length, true);
      ev.setUint16(10, files.length, true);
      ev.setUint32(12, centralDirSize, true);
      ev.setUint32(16, centralDirOffset, true);

      var allParts = localChunks.concat(centralChunks).concat([endOfCentralDir]);
      return new Blob(allParts, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    },

    buildXLSXBlob: function (rowsOrConfig) {
      if (rowsOrConfig && typeof rowsOrConfig === 'object' && rowsOrConfig.quote !== undefined) {
        return this.buildExecutivePricingXLSX(rowsOrConfig);
      }
      // Backwards compatible basic row exporter
      return this.buildZipBlob([
        { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>' },
        { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
        { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Quotation" sheetId="1" r:id="rId1"/></sheets></workbook>' },
        { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>' },
        { name: 'xl/worksheets/sheet1.xml', data: '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData></sheetData></worksheet>' }
      ]);
    }
  };

  root.OrbixUI = OrbixUI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = OrbixUI;
  }

  // Auto initialize on DOM ready
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { OrbixUI.init(); });
    } else {
      OrbixUI.init();
    }
  }

})(typeof globalThis !== 'undefined' ? globalThis : this);
