/* ═══════════════════════════════════════════════════════════════════════════════
   ORBIX CUTLIST & FACTORY UI — Project-Wise 18mm/8mm Cutlist, Multi-Pass
   2440x1220 Optimization, Procurement BOM (Boards/Laminates/Edge/Hardware),
   Printable Stickers, DXF, CNC G-Code & Work Orders
   ═══════════════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  var STAGES = ['queued', 'pasting', 'cutting', 'drilling', 'edge_banding', 'assembly', 'qc', 'packed', 'dispatched'];
  var STAGE_LABELS = {
    queued: 'Queued',
    pasting: 'Hot / Cold Press Pasting',
    cutting: 'Panel Saw (Saw-1 / Saw-2)',
    drilling: 'CNC Router',
    edge_banding: 'Edge Banding (EB-1 / EB-2)',
    assembly: 'Assembly',
    qc: 'QC',
    packed: 'Packed',
    dispatched: 'Dispatched'
  };

  var OrbixFactoryUI = {
    _bound: false,
    _lastProjId: null,
    activeTab: 'layouts',
    bomData: null,
    cuttingData: null,
    procurementBom: null,
    savedOffcuts: [],
    workOrders: [],
    selectedPlacement: null,

    _getProject: function () {
      if (root.OrbixUI && root.OrbixUI.project) return root.OrbixUI.project;
      if (root.OrbixProjects && root.OrbixProjects.currentProject) return root.OrbixProjects.currentProject;
      return null;
    },

    _getProjectId: function () {
      var p = this._getProject();
      return (p && p.id) || (root.OrbixProjects && root.OrbixProjects.activeProjectId) || 'local_proj';
    },

    _getProjectTitle: function () {
      var p = this._getProject();
      return (p && (p.title || (p.meta && p.meta.title))) || 'Active Project';
    },

    _loadRates: function () {
      try {
        if (typeof localStorage === 'undefined') return {};
        var raw = localStorage.getItem('orbix_bom_rates_' + this._getProjectId());
        return raw ? (JSON.parse(raw) || {}) : {};
      } catch (_) { return {}; }
    },

    _saveRates: function (rates) {
      try {
        if (typeof localStorage === 'undefined') return;
        localStorage.setItem('orbix_bom_rates_' + this._getProjectId(), JSON.stringify(rates || {}));
      } catch (_) {}
    },

    _getSettings: function () {
      var sheetVal = (typeof document !== 'undefined' && document.getElementById('facSheetPreset'))
        ? document.getElementById('facSheetPreset').value
        : '2440x1220';
      var sp = String(sheetVal || '2440x1220').split('x');
      var coreT = (typeof document !== 'undefined' && document.getElementById('facCoreThick'))
        ? parseInt(document.getElementById('facCoreThick').value, 10) || 18
        : 18;
      var backT = (typeof document !== 'undefined' && document.getElementById('facBackThick'))
        ? parseInt(document.getElementById('facBackThick').value, 10) || 8
        : 8;
      var kerfEl = (typeof document !== 'undefined') ? document.getElementById('facKerfMm') : null;
      var kerf = kerfEl && kerfEl.value !== '' ? parseFloat(kerfEl.value) : 4;
      var roomEl = (typeof document !== 'undefined') ? document.getElementById('facRoomFilter') : null;
      var deductEl = (typeof document !== 'undefined') ? document.getElementById('facDeductEdge') : null;
      var offcutEl = (typeof document !== 'undefined') ? document.getElementById('facUseOffcuts') : null;
      var commonCarcEl = (typeof document !== 'undefined') ? document.getElementById('facCommonCarcass') : null;
      var rotSolidsEl = (typeof document !== 'undefined') ? document.getElementById('facRotateSolids') : null;
      return {
        sheetWidth: parseInt(sp[0], 10) || 2440,
        sheetHeight: parseInt(sp[1], 10) || 1220,
        coreThickness: coreT,
        backThickness: backT,
        kerfMm: isFinite(kerf) ? Math.max(0, kerf) : 4,
        roomFilter: (roomEl && roomEl.value) || 'all',
        deductEdgeBand: deductEl ? !!deductEl.checked : true,
        useOffcuts: offcutEl ? !!offcutEl.checked : true,
        commonCarcass: commonCarcEl ? !!commonCarcEl.checked : true,
        rotateSolids: rotSolidsEl ? !!rotSolidsEl.checked : true
      };
    },

    init: function () {
      if (this._bound || typeof document === 'undefined') return;
      this._bound = true;
      var self = this;

      var genBtn = document.getElementById('factoryGenerateBtn');
      if (genBtn) genBtn.addEventListener('click', function () { self.generateAndSave(); });

      var csvBtn = document.getElementById('factoryExportCsvBtn');
      if (csvBtn) csvBtn.addEventListener('click', function () { self.exportCsv(); });

      var prtBtn = document.getElementById('factoryPrintBtn');
      if (prtBtn) prtBtn.addEventListener('click', function () { if (typeof root.print === 'function') root.print(); });

      var woBtn = document.getElementById('factoryCreateWoBtn');
      if (woBtn) woBtn.addEventListener('click', function () { self.createWorkOrder(); });

      var postEl = (typeof document !== 'undefined') ? document.getElementById('facCncPost') : null;
      if (postEl) postEl.addEventListener('change', function () { self.renderBody(); });
      ['facSheetPreset', 'facCoreThick', 'facBackThick', 'facKerfMm', 'facRoomFilter', 'facDeductEdge', 'facUseOffcuts', 'facCommonCarcass', 'facRotateSolids'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.addEventListener('change', function () { self.computeLocal(); });
      });

      var tabsEl = document.getElementById('factorySubTabs');
      if (tabsEl) {
        tabsEl.addEventListener('click', function (e) {
          var btn = e.target.closest('.factory-tab[data-ftab]');
          if (!btn) return;
          self.activeTab = btn.getAttribute('data-ftab') || 'layouts';
          tabsEl.querySelectorAll('.factory-tab').forEach(function (t) {
            t.classList.toggle('is-on', t === btn);
          });
          self.renderBody();
        });
      }
    },

    onProjectSwitched: function () {
      this._lastProjId = this._getProjectId();
      this.workOrders = [];
      this.selectedPlacement = null;
      if (typeof document !== 'undefined') {
        var rm = document.getElementById('facRoomFilter');
        if (rm) rm.value = 'all';
        var vEl = document.getElementById('view-factory');
        if (vEl && vEl.classList.contains('is-on')) {
          this.onViewShown();
        }
      }
    },

    onViewShown: function () {
      this.init();
      var curPid = this._getProjectId();
      if (this._lastProjId !== curPid) {
        this._lastProjId = curPid;
        this.workOrders = [];
        this.selectedPlacement = null;
        if (typeof document !== 'undefined') {
          var rm = document.getElementById('facRoomFilter');
          if (rm) rm.value = 'all';
        }
      }
      if (typeof document !== 'undefined') {
        var badge = document.getElementById('factoryProjectBadge');
        if (badge) badge.textContent = 'Project: ' + this._getProjectTitle() + ' (' + curPid + ')';
      }
      this._populateRoomFilter();
      this._loadLocalWorkOrders();
      this.computeLocal();
      this.fetchServerState();
    },

    _populateRoomFilter: function () {
      if (typeof document === 'undefined') return;
      var sel = document.getElementById('facRoomFilter');
      if (!sel) return;
      var proj = this._getProject();
      var rooms = (proj && proj.plan && Array.isArray(proj.plan.rooms)) ? proj.plan.rooms : [];
      var cur = sel.value || 'all';
      var html = '<option value="all">All Rooms</option>';
      rooms.forEach(function (r, idx) {
        if (!r || !r.id) return;
        html += '<option value="' + r.id + '">' + (r.name || ('Room ' + (idx + 1))) + '</option>';
      });
      sel.innerHTML = html;
      sel.value = rooms.some(function (r) { return r && r.id === cur; }) ? cur : 'all';
    },

    computeLocal: function () {
      var proj = this._getProject();
      this.selectedPlacement = null;
      if (!proj || !root.OrbixCabinetDecomposer || !root.OrbixCuttingOptimizer) {
        this.bomData = null;
        this.cuttingData = null;
        this.procurementBom = null;
        this.renderKpis();
        this.renderBody();
        return;
      }
      var cfg = this._getSettings();
      var sourceProj = proj;
      if (cfg.roomFilter !== 'all' && proj.plan && Array.isArray(proj.plan.furniture)) {
        sourceProj = Object.assign({}, proj, {
          plan: Object.assign({}, proj.plan, {
            furniture: proj.plan.furniture.filter(function (f) { return f && f.roomId === cfg.roomFilter; })
          })
        });
      }
      this.bomData = root.OrbixCabinetDecomposer.decomposeProject(sourceProj, cfg);
      this.cuttingData = root.OrbixCuttingOptimizer.optimizeParts(this.bomData.parts || [], Object.assign({}, cfg, {
        availableOffcuts: cfg.useOffcuts ? (this.savedOffcuts || []) : []
      }));
      this.procurementBom = (typeof root.OrbixCabinetDecomposer.buildProcurementBOM === 'function')
        ? root.OrbixCabinetDecomposer.buildProcurementBOM(this.bomData, this.cuttingData, { rates: this._loadRates() })
        : null;
      this.renderKpis();
      this.renderBody();
    },

    _loadLocalWorkOrders: function () {
      try {
        if (typeof localStorage === 'undefined') return;
        var raw = localStorage.getItem('orbix_work_orders_' + this._getProjectId());
        if (raw) {
          var arr = JSON.parse(raw);
          if (Array.isArray(arr)) this.workOrders = arr;
        }
      } catch (_) {}
    },

    _saveLocalWorkOrders: function () {
      try {
        if (typeof localStorage === 'undefined') return;
        localStorage.setItem('orbix_work_orders_' + this._getProjectId(), JSON.stringify(this.workOrders || []));
      } catch (_) {}
    },

    fetchServerState: function () {
      var pid = this._getProjectId();
      var self = this;
      if (!root.OrbixProjects || typeof root.OrbixProjects.apiFetch !== 'function') return;
      root.OrbixProjects.apiFetch('/api/manufacturing/offcuts?status=available')
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (d && d.success && Array.isArray(d.offcuts)) {
            self.savedOffcuts = d.offcuts;
          }
        })
        .catch(function () {});

      if (!pid || pid === 'local_proj') return;
      root.OrbixProjects.apiFetch('/api/manufacturing/project/' + encodeURIComponent(pid))
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (!d || !d.success) return;
          if (Array.isArray(d.workOrders) && d.workOrders.length) {
            self.workOrders = d.workOrders;
            self._saveLocalWorkOrders();
          }
          if (self.activeTab === 'workorders') self.renderBody();
        })
        .catch(function () {});
    },

    generateAndSave: function () {
      this.computeLocal();
      var pid = this._getProjectId();
      var cfg = this._getSettings();
      var self = this;
      if (!pid || pid === 'local_proj' || !root.OrbixProjects || typeof root.OrbixProjects.apiFetch !== 'function') {
        if (typeof root.toast === 'function') root.toast('✓ BOM & Cutting Plan generated (' + ((this.cuttingData && this.cuttingData.totalSheets) || 0) + ' sheets)');
        return;
      }
      root.OrbixProjects.apiFetch('/api/manufacturing/project/' + encodeURIComponent(pid) + '/cutting-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({ regenerate: true }, cfg))
      })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (d && d.success) {
            if (typeof root.toast === 'function') root.toast('✓ BOM & Cutting Plan saved for ' + self._getProjectTitle() + ' (' + (d.totalSheets || 0) + ' sheets)');
            self.fetchServerState();
          }
        })
        .catch(function () {
          if (typeof root.toast === 'function') root.toast('✓ Generated locally (' + ((self.cuttingData && self.cuttingData.totalSheets) || 0) + ' sheets)');
        });
    },

    exportCsv: function () {
      var esc = function (v) { return '"' + String(v || '').replace(/"/g, '""') + '"'; };
      var baseName = this._getProjectTitle().replace(/[^a-zA-Z0-9_-]+/g, '_');

      if (this.activeTab === 'procurement' && this.procurementBom && this.procurementBom.items.length) {
        var pLines = ['Category,Material,Specification,Qty,Unit,Wastage(%),PurchaseRate(INR),Amount(INR)'];
        this.procurementBom.items.forEach(function (it) {
          pLines.push([esc(it.category), esc(it.material), esc(it.spec), it.qty, esc(it.unit), it.wastagePct, it.rate, it.amount].join(','));
        });
        this._downloadText(baseName + '-Procurement-BOM.csv', pLines.join('\r\n'), 'text/csv;charset=utf-8');
        return;
      }

      if (!this.bomData || !this.bomData.parts || !this.bomData.parts.length) {
        if (typeof root.toast === 'function') root.toast('No parts to export');
        return;
      }
      var lines = ['Label,Room,Unit,Part,Material,Thickness(mm),FinishedL(mm),FinishedW(mm),CutL(mm),CutW(mm),Qty,Grain,EdgeTop,EdgeBottom,EdgeLeft,EdgeRight,EdgeBand(m),CNCDrills'];
      this.bomData.parts.forEach(function (p) {
        lines.push([
          esc(p.labelCode), esc(p.roomName), esc(p.unitName), esc(p.partName), esc(p.material),
          p.thickness, p.finishedLengthMm || p.lengthMm, p.finishedWidthMm || p.widthMm,
          p.lengthMm, p.widthMm, p.qty, esc(p.grain),
          esc(p.edgeTop), esc(p.edgeBottom), esc(p.edgeLeft), esc(p.edgeRight),
          (Math.round((p.edgeBandMm || 0) / 10) / 100).toFixed(2),
          (p.drillingOps ? p.drillingOps.length : 0)
        ].join(','));
      });
      this._downloadText(baseName + '-Cutlist.csv', lines.join('\r\n'), 'text/csv;charset=utf-8');
    },

    createWorkOrder: function () {
      var pid = this._getProjectId();
      var self = this;
      var addLocalWo = function () {
        var localWo = {
          id: 'wo_' + Date.now().toString(36),
          orderNumber: 'WO-' + Date.now().toString(36).toUpperCase(),
          title: 'Production: ' + self._getProjectTitle(),
          status: 'queued',
          stages: [{ stage: 'queued', at: new Date().toISOString() }]
        };
        self.workOrders.unshift(localWo);
        self._saveLocalWorkOrders();
        self._switchToWorkOrdersTab();
        if (typeof root.toast === 'function') root.toast('✓ Created Work Order ' + localWo.orderNumber);
      };

      if (!pid || pid === 'local_proj' || !root.OrbixProjects || typeof root.OrbixProjects.apiFetch !== 'function') {
        addLocalWo();
        return;
      }
      root.OrbixProjects.apiFetch('/api/manufacturing/project/' + encodeURIComponent(pid) + '/work-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (d && d.success && d.workOrder) {
            self.workOrders.unshift(d.workOrder);
            self._saveLocalWorkOrders();
            self._switchToWorkOrdersTab();
            if (typeof root.toast === 'function') root.toast('✓ Created Work Order ' + d.workOrder.orderNumber);
          } else {
            addLocalWo();
          }
        })
        .catch(addLocalWo);
    },

    _switchToWorkOrdersTab: function () {
      this.activeTab = 'workorders';
      if (typeof document !== 'undefined') {
        document.querySelectorAll('#factorySubTabs .factory-tab').forEach(function (t) {
          t.classList.toggle('is-on', t.getAttribute('data-ftab') === 'workorders');
        });
      }
      this.renderBody();
    },

    updateWorkOrderStatus: function (woId, nextStatus) {
      var self = this;
      this.workOrders = this.workOrders.map(function (w) {
        if (w.id !== woId) return w;
        var st = Array.isArray(w.stages) ? w.stages.slice() : [];
        st.push({ stage: nextStatus, at: new Date().toISOString() });
        return Object.assign({}, w, { status: nextStatus, stages: st });
      });
      this._saveLocalWorkOrders();
      this.renderBody();

      if (root.OrbixProjects && typeof root.OrbixProjects.apiFetch === 'function') {
        root.OrbixProjects.apiFetch('/api/manufacturing/work-orders/' + encodeURIComponent(woId) + '/status', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: nextStatus })
        }).catch(function () {});
      }
      if (typeof root.toast === 'function') root.toast('Work Order → ' + nextStatus);
    },

    _downloadText: function (filename, content, mime) {
      var blob = new Blob([content], { type: mime || 'text/plain' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    },

    runAnimatedOptimization: function () {
      if (this._isOptimizing || !this.bomData || !this.bomData.parts || !this.bomData.parts.length || !root.OrbixCuttingOptimizer) return;
      var self = this;
      var cfg = this._getSettings();
      var strategies = (root.OrbixCuttingOptimizer.STRATEGIES || []).map(function (s) { return s.name; });
      if (!strategies.length) strategies = ['area_shorter'];
      var stepIdx = 0;
      this._isOptimizing = true;
      this._optProgressPct = 10;
      this._optBannerMsg = 'Starting 10-Pass Plywood Cutlist Optimization...';
      this.renderBody();

      var runNextPass = function () {
        if (stepIdx < strategies.length) {
          var sName = strategies[stepIdx];
          var resPass = root.OrbixCuttingOptimizer.optimizeParts(self.bomData.parts || [], Object.assign({}, cfg, {
            strategyName: sName,
            availableOffcuts: cfg.useOffcuts ? (self.savedOffcuts || []) : []
          }));
          self.cuttingData = resPass;
          self._optProgressPct = Math.round(((stepIdx + 1) / (strategies.length + 1)) * 100);
          var passYield = (resPass.overallYieldPct !== undefined) ? resPass.overallYieldPct : 0;
          self._optBannerMsg = 'Pass ' + (stepIdx + 1) + '/' + strategies.length + ' (' + sName + ') · ' + resPass.totalSheets + ' Sheets · ' + passYield + '% Yield';
          self.renderKpis();
          self.renderBody();
          stepIdx++;
          setTimeout(runNextPass, 220);
        } else {
          // Final best-yield pass across all strategies
          self.cuttingData = root.OrbixCuttingOptimizer.optimizeParts(self.bomData.parts || [], Object.assign({}, cfg, {
            availableOffcuts: cfg.useOffcuts ? (self.savedOffcuts || []) : []
          }));
          self.procurementBom = (root.OrbixCabinetDecomposer && typeof root.OrbixCabinetDecomposer.buildProcurementBOM === 'function')
            ? root.OrbixCabinetDecomposer.buildProcurementBOM(self.bomData, self.cuttingData, { rates: self._loadRates() })
            : self.procurementBom;
          self._isOptimizing = false;
          self._optProgressPct = 100;
          var bestYield = (self.cuttingData && self.cuttingData.overallYieldPct !== undefined) ? self.cuttingData.overallYieldPct : 0;
          var bestOffcut = (self.cuttingData && self.cuttingData.reusableOffcutPct !== undefined) ? self.cuttingData.reusableOffcutPct : 0;
          var bestScrap = (self.cuttingData && self.cuttingData.netScrapPct !== undefined) ? self.cuttingData.netScrapPct : Math.round((100 - bestYield) * 10) / 10;
          self._optBannerMsg = '✓ Optimized Best Layout · ' + self.cuttingData.totalSheets + ' Sheets · ' + bestYield + '% Yield · ' + bestOffcut + '% Reusable Offcut · ' + bestScrap + '% True Scrap';
          self.renderKpis();
          self.renderBody();
          if (typeof root.toast === 'function') root.toast('✨ Plywood Cutlist Optimized: ' + bestYield + '% Yield · ' + bestScrap + '% True Scrap');
        }
      };

      setTimeout(runNextPass, 120);
    },

    renderKpis: function () {
      var b = this.bomData;
      var c = this.cuttingData;
      var pb = this.procurementBom;
      var set = function (id, val) {
        var el = document.getElementById(id);
        if (el) el.textContent = String(val);
      };
      set('facKpiUnits', b ? b.unitsProcessed : 0);
      set('facKpiParts', b ? b.totalParts : 0);
      set('facKpiSheets', c ? c.totalSheets : 0);
      var avgYield = (c && c.overallYieldPct !== undefined) ? c.overallYieldPct : 0;
      set('facKpiYield', avgYield + '%');
      set('facKpiEdge', (b ? b.edgeBandRft : 0) + ' rft');
      set('facKpiOffcuts', (c && c.offcuts) ? c.offcuts.length : 0);
      var costVal = (pb && pb.totalMaterialCost) ? pb.totalMaterialCost : ((c && c.estimatedSheetCost) || 0);
      set('facKpiCost', '₹' + costVal.toLocaleString('en-IN'));
    },

    renderBody: function () {
      var body = document.getElementById('factoryBody');
      if (!body) return;
      if (this.activeTab === 'workorders') return this._renderWorkOrders(body);
      if (!this.bomData || !this.bomData.parts || !this.bomData.parts.length) {
        body.innerHTML = '<div class="factory-empty">No modular units found in <b>' + this._getProjectTitle() + '</b>. Place cabinets in 2D/3D and click <b>⚡ Generate BOM &amp; Optimize</b>.</div>';
        return;
      }
      if (this.activeTab === 'layouts') return this._renderLayouts(body);
      if (this.activeTab === 'stations') return this._renderStations(body);
      if (this.activeTab === 'procurement') return this._renderProcurement(body);
      if (this.activeTab === 'bom') return this._renderBom(body);
      if (this.activeTab === 'labels') return this._renderLabels(body);
      if (this.activeTab === 'offcuts') return this._renderOffcuts(body);
    },

    _getCncPostId: function () {
      var el = (typeof document !== 'undefined') ? document.getElementById('facCncPost') : null;
      return (el && el.value) || 'syntec';
    },

    _downloadSheetProgram: function (grp, sheet) {
      if (!sheet || !root.OrbixCuttingOptimizer) return;
      var postId = this._getCncPostId();
      var res = (typeof root.OrbixCuttingOptimizer.exportSheetProgram === 'function')
        ? root.OrbixCuttingOptimizer.exportSheetProgram(sheet, postId, {
            thickness: grp.thickness || 18,
            title: (grp.materialGroup || 'SHEET') + '-S' + sheet.sheetIndex
          })
        : { content: root.OrbixCuttingOptimizer.toDXF(sheet), ext: 'dxf' };
      var safeMat = String(grp.materialGroup || 'sheet').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 28);
      this._downloadText('Orbix-' + safeMat + '-Sheet' + sheet.sheetIndex + '-' + postId + '.' + res.ext, res.content, 'text/plain');
    },

    _renderStations: function (body) {
      var self = this;
      var plans = (this.cuttingData && this.cuttingData.plans) || [];
      var parts = (this.bomData && this.bomData.parts) || [];
      var postId = this._getCncPostId();
      var postInfo = (root.OrbixCuttingOptimizer && typeof root.OrbixCuttingOptimizer.getPostProcessor === 'function')
        ? root.OrbixCuttingOptimizer.getPostProcessor(postId)
        : { id: postId, label: postId.toUpperCase(), ext: 'nc' };

      // 1. Pasting Station (Hot Press 1 + Cold Press 1)
      var pastingRows = plans.map(function (grp, idx) {
        var isCold = /back|8\s*mm|6\s*mm|acrylic|pvc|cold/i.test(grp.materialGroup || '');
        var press = isCold ? 'Cold Press (1 No)' : 'Hot Press (1 No)';
        return '<tr>' +
          '<td><span style="padding:2px 7px;border-radius:999px;font-size:11px;font-weight:700;background:' + (isCold ? '#eff6ff;color:#1d4ed8' : '#fef2f2;color:#b91c1c') + ';">' + press + '</span></td>' +
          '<td><b>' + grp.materialGroup + '</b></td>' +
          '<td>' + grp.thickness + ' mm</td>' +
          '<td><b>' + grp.sheetsCount + ' Sheets</b></td>' +
          '<td>' + (isCold ? 'PVA / D3 Cold Glue · 45 min press' : 'UF / Hot-Melt · 110°C · 4 min press') + '</td>' +
        '</tr>';
      }).join('') || '<tr><td colspan="5">No sheets to press.</td></tr>';

      // 2. Panel Saw (Saw-1 & Saw-2 balanced split)
      var allSheets = [];
      plans.forEach(function (grp, gi) {
        (grp.sheets || []).forEach(function (s, si) {
          allSheets.push({ grp: grp, gi: gi, sheet: s, si: si });
        });
      });
      var sawRows = allSheets.map(function (entry, idx) {
        var machine = (idx % 2 === 0) ? 'Panel Saw #1' : 'Panel Saw #2';
        return '<tr>' +
          '<td><b>' + machine + '</b></td>' +
          '<td>' + entry.grp.materialGroup + ' (Sheet #' + entry.sheet.sheetIndex + ')</td>' +
          '<td>' + entry.sheet.placements.length + ' parts</td>' +
          '<td>' + entry.sheet.utilizationPct + '% yield</td>' +
          '<td><button type="button" class="btn small" data-st-dxf-g="' + entry.gi + '" data-st-dxf-s="' + entry.si + '">⬇ DXF</button></td>' +
        '</tr>';
      }).join('') || '<tr><td colspan="5">No sheets queued for Panel Saw.</td></tr>';

      // 3. CNC Router (1 No — Full-sheet nesting export in selected brand)
      var cncRows = allSheets.map(function (entry) {
        var drills = entry.sheet.placements.reduce(function (a, p) { return a + ((p.drillingOps && p.drillingOps.length) || 0); }, 0);
        return '<tr>' +
          '<td><b>CNC Router #1</b></td>' +
          '<td>' + entry.grp.materialGroup + ' (Sheet #' + entry.sheet.sheetIndex + ')</td>' +
          '<td>' + entry.sheet.placements.length + ' parts · ' + drills + ' drill ops</td>' +
          '<td><button type="button" class="btn small primary" data-st-cnc-g="' + entry.gi + '" data-st-cnc-s="' + entry.si + '">⬇ ' + postInfo.label + '</button></td>' +
        '</tr>';
      }).join('') || '<tr><td colspan="4">No CNC programs generated.</td></tr>';

      // 4. Edge Banding (EB-1 & EB-2)
      var ebGroups = {};
      parts.forEach(function (p) {
        var qty = Math.max(1, p.qty || 1);
        var L = p.lengthMm || 0, W = p.widthMm || 0;
        var addEdge = function (thk, lenMm) {
          if (!thk || thk <= 0) return;
          var k = thk + 'mm REHAU';
          if (!ebGroups[k]) ebGroups[k] = { spec: k, partsCount: 0, totalMm: 0 };
          ebGroups[k].partsCount += qty;
          ebGroups[k].totalMm += lenMm * qty;
        };
        addEdge(p.edgeTop, L);
        addEdge(p.edgeBottom, L);
        addEdge(p.edgeLeft, W);
        addEdge(p.edgeRight, W);
      });
      var ebKeys = Object.keys(ebGroups);
      var ebRows = ebKeys.map(function (k, idx) {
        var g = ebGroups[k];
        var m = (g.totalMm / 1000).toFixed(1);
        var rft = (g.totalMm / 304.8).toFixed(1);
        var machine = (idx % 2 === 0) ? 'Edge Bander #1 (EB-1)' : 'Edge Bander #2 (EB-2)';
        return '<tr><td><b>' + machine + '</b></td><td>' + g.spec + '</td><td>' + g.partsCount + ' edges</td><td><b>' + m + ' m</b> (' + rft + ' rft)</td></tr>';
      }).join('') || '<tr><td colspan="4">No REHAU edge banding required.</td></tr>';

      body.innerHTML =
        '<div class="factory-part-detail" style="background:#f8fafc;border-color:#cbd5e1;color:#0f172a;">' +
          '<div><b>5-Station Factory Floor</b> — Hot Press (1) · Cold Press (1) · Panel Saw (2) · CNC Router (1 · <b>' + postInfo.label + '</b>) · Edge Banding (2)</div>' +
          '<button type="button" class="btn small primary" id="facDownloadAllCncBtn">⬇ Download All Sheets (' + postInfo.ext.toUpperCase() + ')</button>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:1fr;gap:14px;">' +
          '<div class="factory-sheet-group"><div class="factory-sheet-group-hdr"><span>1. Laminate Pasting — Hot Press (1) &amp; Cold Press (1)</span><span>Press before cutting</span></div>' +
            '<table class="factory-table"><thead><tr><th>Press Machine</th><th>Board &amp; Laminate Group</th><th>Thickness</th><th>Sheets</th><th>Process Note</th></tr></thead><tbody>' + pastingRows + '</tbody></table></div>' +
          '<div class="factory-sheet-group"><div class="factory-sheet-group-hdr"><span>2. Board Cutting — Panel Saw #1 &amp; Panel Saw #2 (2 Nos)</span><span>' + allSheets.length + ' sheets split</span></div>' +
            '<table class="factory-table"><thead><tr><th>Machine</th><th>Sheet</th><th>Parts</th><th>Yield</th><th>CAD</th></tr></thead><tbody>' + sawRows + '</tbody></table></div>' +
          '<div class="factory-sheet-group"><div class="factory-sheet-group-hdr"><span>3. CNC Router #1 (1 No) — ' + postInfo.label + '</span><span>Full-sheet nesting</span></div>' +
            '<table class="factory-table"><thead><tr><th>Machine</th><th>Sheet</th><th>Operations</th><th>Export Program</th></tr></thead><tbody>' + cncRows + '</tbody></table></div>' +
          '<div class="factory-sheet-group"><div class="factory-sheet-group-hdr"><span>4. Edge Banding — EB-1 &amp; EB-2 (2 Nos)</span><span>0.8mm &amp; 2.0mm REHAU</span></div>' +
            '<table class="factory-table"><thead><tr><th>Machine</th><th>REHAU Tape</th><th>Edges</th><th>Total Length</th></tr></thead><tbody>' + ebRows + '</tbody></table></div>' +
        '</div>';

      var allCncBtn = document.getElementById('facDownloadAllCncBtn');
      if (allCncBtn) {
        allCncBtn.addEventListener('click', function () {
          allSheets.forEach(function (entry) { self._downloadSheetProgram(entry.grp, entry.sheet); });
        });
      }
      body.querySelectorAll('button[data-st-cnc-g]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var gi = parseInt(btn.getAttribute('data-st-cnc-g'), 10);
          var si = parseInt(btn.getAttribute('data-st-cnc-s'), 10);
          var grp = plans[gi];
          if (grp && grp.sheets && grp.sheets[si]) self._downloadSheetProgram(grp, grp.sheets[si]);
        });
      });
      body.querySelectorAll('button[data-st-dxf-g]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var gi = parseInt(btn.getAttribute('data-st-dxf-g'), 10);
          var si = parseInt(btn.getAttribute('data-st-dxf-s'), 10);
          var grp = plans[gi];
          var sheet = grp && grp.sheets && grp.sheets[si];
          if (sheet && root.OrbixCuttingOptimizer) {
            self._downloadText('Orbix-' + grp.thickness + 'mm-sheet-' + sheet.sheetIndex + '.dxf', root.OrbixCuttingOptimizer.toDXF(sheet), 'application/dxf');
          }
        });
      });
    },

    _renderProcurement: function (body) {
      var self = this;
      var pb = this.procurementBom || { items: [], totalMaterialCost: 0 };
      var proj = this._getProject();
      var boqTotal = 0;
      if (root.OrbixBOQEngine && typeof root.OrbixBOQEngine.calculate === 'function' && proj) {
        try {
          var boqRes = root.OrbixBOQEngine.calculate(proj);
          boqTotal = Math.round((boqRes && boqRes.grandTotal) || 0);
        } catch (_) {}
      }
      var margin = boqTotal > 0 ? (boqTotal - pb.totalMaterialCost) : 0;

      var summaryBanner = '<div class="factory-part-detail" style="background:#f0fdf4;border-color:#86efac;color:#14532d;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">' +
        '<div><b>BOM (Raw Material &amp; Hardware Purchase Cost): ₹' + pb.totalMaterialCost.toLocaleString('en-IN') + '</b>' +
        (boqTotal > 0 ? (' · <span>Client BOQ Selling Price: <b>₹' + boqTotal.toLocaleString('en-IN') + '</b> · Gross Margin before Labour/Site: <b>₹' + margin.toLocaleString('en-IN') + '</b></span>') : '') +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:10px;">' +
          '<span style="font-size:11px;">Edit Purchase Rates below per project</span>' +
          '<button type="button" id="facPrintBomA4Btn" class="factory-btn" style="background:#0f172a;color:#fff;border-color:#0f172a;padding:6px 12px;font-size:12px;font-weight:600;">🖨️ Print Procurement BOM (A4)</button>' +
        '</div></div>';

      var rows = pb.items.map(function (it) {
        return '<tr>' +
          '<td><b>' + it.category + '</b></td>' +
          '<td>' + it.material + '</td>' +
          '<td>' + it.spec + '</td>' +
          '<td><b>' + it.qty + ' ' + it.unit + '</b></td>' +
          '<td>' + (it.wastagePct || 0) + '%</td>' +
          '<td><input type="number" class="fac-rate-inp" data-rkey="' + it.key + '" value="' + it.rate + '" min="0" step="10" style="width:76px;padding:3px 6px;border:1px solid #cbd5e1;border-radius:4px;"></td>' +
          '<td><b>₹' + it.amount.toLocaleString('en-IN') + '</b></td>' +
        '</tr>';
      }).join('');

      body.innerHTML = summaryBanner +
        '<div style="overflow:auto;max-height:560px;"><table class="factory-table">' +
        '<thead><tr><th>Category</th><th>Material / Hardware</th><th>Specification</th><th>Required Qty</th><th>Wastage</th><th>Purchase Rate (₹)</th><th>Material Cost (₹)</th></tr></thead>' +
        '<tbody>' + rows + '</tbody></table></div>';

      var bomA4Btn = document.getElementById('facPrintBomA4Btn');
      if (bomA4Btn) bomA4Btn.addEventListener('click', function () { self._printProcurementA4(); });

      body.querySelectorAll('.fac-rate-inp[data-rkey]').forEach(function (inp) {
        inp.addEventListener('change', function () {
          var rates = self._loadRates();
          rates[inp.getAttribute('data-rkey')] = Math.max(0, parseFloat(inp.value) || 0);
          self._saveRates(rates);
          self.computeLocal();
        });
      });
    },

    _renderSheetSvg: function (sheet, gi, si) {
      var W = sheet.sheetWidth || 2440;
      var H = sheet.sheetHeight || 1220;
      var patId = 'plyGrain_' + gi + '_' + si;
      var hatchId = 'offcutHatch_' + gi + '_' + si;
      var defs = '<defs>' +
        '<pattern id="' + patId + '" width="120" height="40" patternUnits="userSpaceOnUse">' +
          '<rect width="120" height="40" fill="#E8D2AE"/>' +
          '<path d="M0 10 Q30 7 60 10 T120 10 M0 26 Q40 29 80 26 T120 26" stroke="#D5B787" stroke-width="1.4" fill="none" opacity="0.65"/>' +
        '</pattern>' +
        '<pattern id="' + hatchId + '" width="24" height="24" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">' +
          '<rect width="24" height="24" fill="rgba(34,197,94,0.12)"/>' +
          '<line x1="0" y1="0" x2="0" y2="24" stroke="#16a34a" stroke-width="3" opacity="0.45"/>' +
        '</pattern>' +
      '</defs>';
      var sheetBg = '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="url(#' + patId + ')" stroke="#785A3A" stroke-width="4"/>' +
        (!sheet.isOffcutSheet ? ('<rect x="10" y="10" width="' + (W - 20) + '" height="' + (H - 20) + '" fill="none" stroke="#9A7B56" stroke-width="1.5" stroke-dasharray="16 10" opacity="0.55"/>') : '');

      var woodPalette = ['#F3DFC1', '#EED3AD', '#E5C396', '#F7E7CE', '#DEC096', '#EAD0AA'];
      var rects = (sheet.placements || []).map(function (p, pi) {
        var fill = woodPalette[pi % woodPalette.length];
        var lbl = (p.labelCode || p.partName || '') + ' (' + Math.round(p.w) + '×' + Math.round(p.h) + ')';
        var ebBars = '';
        if (p.edgeTop) ebBars += '<line x1="' + p.x + '" y1="' + (p.y + 3) + '" x2="' + (p.x + p.w) + '" y2="' + (p.y + 3) + '" stroke="#b45309" stroke-width="6"/>';
        if (p.edgeBottom) ebBars += '<line x1="' + p.x + '" y1="' + (p.y + p.h - 3) + '" x2="' + (p.x + p.w) + '" y2="' + (p.y + p.h - 3) + '" stroke="#b45309" stroke-width="6"/>';
        if (p.edgeLeft) ebBars += '<line x1="' + (p.x + 3) + '" y1="' + p.y + '" x2="' + (p.x + 3) + '" y2="' + (p.y + p.h) + '" stroke="#b45309" stroke-width="6"/>';
        if (p.edgeRight) ebBars += '<line x1="' + (p.x + p.w - 3) + '" y1="' + p.y + '" x2="' + (p.x + p.w - 3) + '" y2="' + (p.y + p.h) + '" stroke="#b45309" stroke-width="6"/>';
        var drills = (p.drillingOps || []).map(function (d) {
          return '<circle cx="' + (p.x + d.xMm) + '" cy="' + (p.y + d.yMm) + '" r="' + Math.max(7, (d.diaMm || 5) / 2) + '" fill="#dc2626" opacity="0.72"/>';
        }).join('');
        var grainSym = p.grain === 'none' ? '⤧' : (p.rotated ? '↕' : '↔');
        var delayMs = Math.min(350, pi * 28);
        return '<g class="factory-sheet-part" style="animation-delay:' + delayMs + 'ms" data-sp-g="' + gi + '" data-sp-s="' + si + '" data-sp-p="' + pi + '">' +
          '<rect x="' + p.x + '" y="' + p.y + '" width="' + p.w + '" height="' + p.h + '" fill="' + fill + '" stroke="#4A3520" stroke-width="3"/>' +
          ebBars + drills +
          '<text x="' + (p.x + p.w / 2) + '" y="' + (p.y + p.h / 2 + 10) + '" font-size="30" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#2C1B0E">' +
          grainSym + ' ' + lbl.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</text></g>';
      }).join('');
      var offcuts = (sheet.offcuts || []).map(function (o) {
        return '<g><rect x="' + o.x + '" y="' + o.y + '" width="' + o.lengthMm + '" height="' + o.widthMm + '" fill="url(#' + hatchId + ')" stroke="#16a34a" stroke-width="3" stroke-dasharray="14 8"/>' +
          '<text x="' + (o.x + o.lengthMm / 2) + '" y="' + (o.y + o.widthMm / 2 + 10) + '" font-size="26" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#15803d">♻️ ' + o.lengthMm + '×' + o.widthMm + '</text></g>';
      }).join('');
      var cuts = (sheet.cutLines || []).map(function (cl) {
        return '<line x1="' + cl.x1 + '" y1="' + cl.y1 + '" x2="' + cl.x2 + '" y2="' + cl.y2 + '" stroke="#dc2626" stroke-width="2.5" stroke-dasharray="12 6"/>';
      }).join('');
      return '<svg class="factory-sheet-svg" viewBox="0 0 ' + W + ' ' + H + '">' + defs + sheetBg + offcuts + rects + cuts + '</svg>';
    },

    _renderLayouts: function (body) {
      var self = this;
      var plans = (this.cuttingData && this.cuttingData.plans) || [];
      var avgYield = (this.cuttingData && this.cuttingData.overallYieldPct !== undefined) ? this.cuttingData.overallYieldPct : 0;
      var avgOffcut = (this.cuttingData && this.cuttingData.reusableOffcutPct !== undefined) ? this.cuttingData.reusableOffcutPct : 0;
      var avgScrap = (this.cuttingData && this.cuttingData.netScrapPct !== undefined) ? this.cuttingData.netScrapPct : Math.round((100 - avgYield) * 10) / 10;
      var optHeaderHtml = '<div class="factory-opt-bar-wrap">' +
        '<div>' +
          '<b id="facOptStatusText">' + (this._optBannerMsg || ('10-Pass Best Layout · ' + ((this.cuttingData && this.cuttingData.totalSheets) || 0) + ' Sheets · ' + avgYield + '% Yield · ' + avgOffcut + '% Reusable Offcut · ' + avgScrap + '% True Scrap')) + '</b>' +
        '</div>' +
        '<button type="button" class="btn small primary" id="facRunOptimizeAnimBtn"' + (this._isOptimizing ? ' disabled' : '') + '>' +
          (this._isOptimizing ? '🪚 Optimizing & Merging...' : '✨ Optimize Plywood Cutlist') +
        '</button>' +
        '<div class="factory-opt-anim" id="facOptAnimBox" style="display:' + (this._isOptimizing ? 'block' : 'none') + ';">' +
          '<div class="factory-opt-track"><div class="factory-opt-fill" id="facOptProgressFill" style="width:' + (this._optProgressPct || 0) + '%;"></div></div>' +
        '</div>' +
      '</div>' +
      '<div class="factory-legend">' +
        '<span class="factory-legend-item"><span class="factory-legend-swatch" style="background:#F3DFC1;border-color:#4A3520;"></span> Cut Wood Panel</span>' +
        '<span class="factory-legend-item"><span class="factory-legend-swatch" style="background:#b45309;border-color:#92400e;"></span> REHAU Edge Band</span>' +
        '<span class="factory-legend-item"><span class="factory-legend-swatch" style="background:#dc2626;border-radius:50%;"></span> CNC Drill / Saw Kerf</span>' +
        '<span class="factory-legend-item"><span class="factory-legend-swatch" style="background:rgba(34,197,94,0.2);border-color:#16a34a;"></span> Reusable Offcut (&ge;300mm)</span>' +
      '</div>';

      var detailHtml = '';
      if (this.selectedPlacement) {
        var sp = this.selectedPlacement;
        detailHtml = '<div class="factory-part-detail">' +
          '<div><b>' + sp.placement.labelCode + '</b> — ' + sp.placement.unitName + ' · ' + sp.placement.partName +
          ' · Cut: <b>' + Math.round(sp.placement.w) + ' &times; ' + Math.round(sp.placement.h) + ' mm</b>' +
          ' (Finished: ' + (sp.placement.finishedLengthMm || Math.round(sp.placement.w)) + ' &times; ' + (sp.placement.finishedWidthMm || Math.round(sp.placement.h)) + ' mm) · ' +
          ((sp.placement.drillingOps && sp.placement.drillingOps.length) || 0) + ' CNC drill holes</div>' +
          '<button type="button" class="btn small primary" id="facSelPartGcodeBtn">⬇ Download CNC .nc</button>' +
        '</div>';
      }

      body.innerHTML = optHeaderHtml + detailHtml + plans.map(function (grp, gi) {
        var cards = (grp.sheets || []).map(function (s, si) {
          var seqHtml = (s.cutSequence && s.cutSequence.length)
            ? ('<div class="factory-cut-seq">' + s.cutSequence.map(function (cs) { return '<span>' + cs.label + '</span>'; }).join('') + '</div>')
            : '';
          var sheetTag = s.isOffcutSheet ? ('♻️ Offcut (' + s.sheetWidth + '×' + s.sheetHeight + ')') : ('Sheet #' + s.sheetIndex);
          var yCls = s.utilizationPct >= 72 ? '' : (s.utilizationPct >= 50 ? 'mid' : 'low');
          return '<div class="factory-sheet-card' + (self._isOptimizing ? ' is-cutting' : '') + '">' +
            '<div class="factory-sheet-meta">' +
              '<span>' + sheetTag + ' · ' + s.placements.length + ' parts <span class="factory-yield-pill ' + yCls + '">' + s.utilizationPct + '% Yield</span></span>' +
              '<span style="display:flex;gap:4px;">' +
                '<button type="button" class="btn small" data-cnc-g="' + gi + '" data-cnc-s="' + si + '">⬇ CNC</button>' +
                '<button type="button" class="btn small" data-dxf-g="' + gi + '" data-dxf-s="' + si + '">⬇ DXF</button>' +
              '</span>' +
            '</div>' +
            self._renderSheetSvg(s, gi, si) +
            seqHtml +
          '</div>';
        }).join('');
        return '<div class="factory-sheet-group">' +
          '<div class="factory-sheet-group-hdr"><span>' + grp.materialGroup + ' · Best: ' + (grp.strategy || 'auto') + '</span><span>' + grp.sheetsCount + ' sheets · Yield ' + grp.utilizationPct + '% · Est. ₹' + (grp.estimatedCost || 0) + '</span></div>' +
          '<div class="factory-sheets-grid">' + cards + '</div>' +
        '</div>';
      }).join('');

      var optBtn = document.getElementById('facRunOptimizeAnimBtn');
      if (optBtn) {
        optBtn.addEventListener('click', function () { self.runAnimatedOptimization(); });
      }

      body.querySelectorAll('button[data-cnc-g]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var gi = parseInt(btn.getAttribute('data-cnc-g'), 10);
          var si = parseInt(btn.getAttribute('data-cnc-s'), 10);
          var grp = plans[gi];
          var sheet = grp && grp.sheets && grp.sheets[si];
          if (sheet) self._downloadSheetProgram(grp, sheet);
        });
      });

      body.querySelectorAll('button[data-dxf-g]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var gi = parseInt(btn.getAttribute('data-dxf-g'), 10);
          var si = parseInt(btn.getAttribute('data-dxf-s'), 10);
          var grp = plans[gi];
          var sheet = grp && grp.sheets && grp.sheets[si];
          if (sheet && root.OrbixCuttingOptimizer) {
            var dxf = root.OrbixCuttingOptimizer.toDXF(sheet);
            self._downloadText('Orbix-' + grp.thickness + 'mm-sheet-' + sheet.sheetIndex + '.dxf', dxf, 'application/dxf');
          }
        });
      });

      body.querySelectorAll('.factory-sheet-part[data-sp-g]').forEach(function (gEl) {
        gEl.addEventListener('click', function () {
          var gi = parseInt(gEl.getAttribute('data-sp-g'), 10);
          var si = parseInt(gEl.getAttribute('data-sp-s'), 10);
          var pi = parseInt(gEl.getAttribute('data-sp-p'), 10);
          var grp = plans[gi];
          var pl = grp && grp.sheets && grp.sheets[si] && grp.sheets[si].placements[pi];
          if (pl) {
            self.selectedPlacement = { placement: pl, thickness: grp.thickness };
            self._renderLayouts(body);
          }
        });
      });

      var gcodeSelBtn = document.getElementById('facSelPartGcodeBtn');
      if (gcodeSelBtn && this.selectedPlacement && root.OrbixCuttingOptimizer) {
        gcodeSelBtn.addEventListener('click', function () {
          var postId = self._getCncPostId();
          var res = (typeof root.OrbixCuttingOptimizer.exportPartProgram === 'function')
            ? root.OrbixCuttingOptimizer.exportPartProgram(self.selectedPlacement.placement, postId, { thickness: self.selectedPlacement.thickness })
            : { content: root.OrbixCuttingOptimizer.toGCode(self.selectedPlacement.placement, self.selectedPlacement.thickness), ext: 'nc' };
          self._downloadText(self.selectedPlacement.placement.labelCode + '-' + postId + '.' + res.ext, res.content, 'text/plain');
        });
      }
    },

    _renderBom: function (body) {
      var self = this;
      var parts = this.bomData.parts || [];
      var rows = parts.map(function (p, idx) {
        var ebSides = [
          p.edgeTop ? 'T:' + p.edgeTop : '',
          p.edgeBottom ? 'B:' + p.edgeBottom : '',
          p.edgeLeft ? 'L:' + p.edgeLeft : '',
          p.edgeRight ? 'R:' + p.edgeRight : ''
        ].filter(Boolean).join(' ');
        var finStr = (p.finishedLengthMm || p.lengthMm) + ' &times; ' + (p.finishedWidthMm || p.widthMm);
        var cutStr = p.lengthMm + ' &times; ' + p.widthMm;
        return '<tr>' +
          '<td><b>' + p.labelCode + '</b></td>' +
          '<td>' + p.roomName + '</td>' +
          '<td>' + p.unitName + '</td>' +
          '<td>' + p.partName + '</td>' +
          '<td>' + p.material + '</td>' +
          '<td>' + p.thickness + ' mm</td>' +
          '<td>' + finStr + '</td>' +
          '<td><b>' + cutStr + '</b></td>' +
          '<td>' + p.qty + '</td>' +
          '<td>' + (ebSides || '—') + '</td>' +
          '<td>' + (p.drillingOps ? p.drillingOps.length : 0) + ' ops</td>' +
          '<td><button type="button" class="btn small" data-nc-idx="' + idx + '">⬇ .nc</button></td>' +
        '</tr>';
      }).join('');
      body.innerHTML = '<div style="overflow:auto;max-height:560px;"><table class="factory-table">' +
        '<thead><tr><th>Label</th><th>Room</th><th>Unit</th><th>Part</th><th>Material</th><th>Thick</th><th>Finished (mm)</th><th>Cut Size (mm)</th><th>Qty</th><th>Edge Band</th><th>CNC Drill</th><th>G-Code</th></tr></thead>' +
        '<tbody>' + rows + '</tbody></table></div>';

      body.querySelectorAll('button[data-nc-idx]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var p = parts[parseInt(btn.getAttribute('data-nc-idx'), 10)];
          if (!p || !root.OrbixCuttingOptimizer) return;
          var postId = self._getCncPostId();
          var pl = {
            x: 10, y: 10, w: p.lengthMm, h: p.widthMm,
            labelCode: p.labelCode, partName: p.partName, drillingOps: p.drillingOps || []
          };
          var res = (typeof root.OrbixCuttingOptimizer.exportPartProgram === 'function')
            ? root.OrbixCuttingOptimizer.exportPartProgram(pl, postId, { thickness: p.thickness })
            : { content: root.OrbixCuttingOptimizer.toGCode(pl, p.thickness), ext: 'nc' };
          self._downloadText(p.labelCode + '-' + postId + '.' + res.ext, res.content, 'text/plain');
        });
      });
    },

    _renderBarcodeSvg: function (code) {
      var s = String(code || 'ORBIX');
      var x = 2;
      var bars = '';
      for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        var w1 = (c % 3) + 1;
        var w2 = ((c >> 2) % 2) + 1;
        bars += '<rect x="' + x + '" y="0" width="' + w1 + '" height="18" fill="#0f172a"/>';
        x += w1 + w2;
      }
      return '<svg width="' + (x + 4) + '" height="18" viewBox="0 0 ' + (x + 4) + ' 18" style="display:block;margin-top:4px;">' + bars + '</svg>';
    },

    _renderLabels: function (body) {
      var self = this;
      var parts = this.bomData.parts || [];
      var cards = [];
      parts.forEach(function (p) {
        var qty = Math.max(1, p.qty || 1);
        for (var q = 0; q < qty; q++) {
          var lbl = p.labelCode + (qty > 1 ? ('-' + (q + 1)) : '');
          var ebPills = [
            p.edgeTop ? '<span class="factory-eb-pill">Top ' + p.edgeTop + '</span>' : '',
            p.edgeBottom ? '<span class="factory-eb-pill">Bot ' + p.edgeBottom + '</span>' : '',
            p.edgeLeft ? '<span class="factory-eb-pill">Left ' + p.edgeLeft + '</span>' : '',
            p.edgeRight ? '<span class="factory-eb-pill">Right ' + p.edgeRight + '</span>' : ''
          ].filter(Boolean).join('') || '<span style="color:#64748b;">No Edge Band</span>';
          cards.push(
            '<div class="factory-sticker">' +
              '<div class="factory-sticker-hdr"><span>' + lbl + '</span><span>' + p.thickness + ' mm · ' + (p.grain === 'none' ? 'Free' : p.grain) + '</span></div>' +
              '<div><b>' + p.unitName + '</b> (' + p.roomName + ')</div>' +
              '<div>' + p.partName + ' · <i>' + p.material + '</i></div>' +
              '<div>Cut: <b>' + p.lengthMm + ' &times; ' + p.widthMm + ' mm</b> (Fin: ' + (p.finishedLengthMm || p.lengthMm) + ' &times; ' + (p.finishedWidthMm || p.widthMm) + ')</div>' +
              '<div class="factory-sticker-eb">' + ebPills + '</div>' +
              self._renderBarcodeSvg(lbl) +
            '</div>'
          );
        }
      });
      body.innerHTML = '<div style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">' +
        '<span style="font-size:12px;color:#475569;">' + cards.length + ' printable part stickers ready (100&times;50mm standard thermal roll or A4 sheet)</span>' +
        '<div style="display:flex;align-items:center;gap:8px;">' +
          '<select id="facThermalSizeSel" class="factory-btn" style="padding:5px 8px;font-size:12px;">' +
            '<option value="100x50" selected>Thermal 100 &times; 50 mm (Standard 4&times;2&quot;)</option>' +
            '<option value="75x50">Thermal 75 &times; 50 mm (3&times;2&quot;)</option>' +
            '<option value="50x25">Thermal 50 &times; 25 mm (2&times;1&quot;)</option>' +
            '<option value="a4">Normal A4 Sticker Sheet</option>' +
          '</select>' +
          '<button type="button" id="facPrintThermalBtn" class="factory-btn" style="background:#0f172a;color:#fff;border-color:#0f172a;padding:6px 12px;font-size:12px;font-weight:600;">🏷️ Print Thermal Labels</button>' +
        '</div>' +
        '</div><div class="factory-stickers-grid">' + cards.join('') + '</div>';

      var thBtn = document.getElementById('facPrintThermalBtn');
      if (thBtn) {
        thBtn.addEventListener('click', function () {
          var sel = document.getElementById('facThermalSizeSel');
          self._printPartLabelsThermal(sel ? sel.value : '100x50');
        });
      }
    },

    _openPrintWindow: function (title, css, bodyHtml) {
      var w = root.open('', '_blank', 'width=960,height=720');
      if (!w) {
        if (typeof root.alert === 'function') root.alert('Please allow pop-ups to print.');
        return;
      }
      w.document.open();
      w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>' + title + '</title><style>' + css + '</style></head><body>' + bodyHtml + '</body></html>');
      w.document.close();
      w.focus();
      setTimeout(function () { w.print(); }, 220);
    },

    _printProcurementA4: function () {
      var pb = this.procurementBom || { items: [], totalMaterialCost: 0 };
      if (!pb.items || !pb.items.length) return;
      var proj = this._getProject();
      var meta = (proj && proj.meta) || {};
      var projName = meta.title || meta.projectName || 'Interior Project';
      var clientName = meta.clientName || '-';
      var clientLoc = meta.location || meta.clientAddress || meta.address || '-';
      var clientPhone = meta.clientPhone || meta.phone || '';
      var projId = (proj && proj.id) ? String(proj.id).slice(-8).toUpperCase() : 'DRAFT';
      var dateStr = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
      var totalSheets = (this.cuttingData && this.cuttingData.totalSheets) || 0;
      var totalParts = (this.bomData && this.bomData.totalParts) || 0;
      var totalUnits = (this.bomData && this.bomData.totalCabinets) || 0;

      var catTotals = {};
      var catBadge = function (cat) {
        var c = String(cat || '').toLowerCase();
        if (c.indexOf('board') !== -1 || c.indexOf('ply') !== -1 || c.indexOf('mdf') !== -1) return 'background:#eff6ff;color:#1d4ed8;border-color:#bfdbfe;';
        if (c.indexOf('lam') !== -1) return 'background:#fef3c7;color:#b45309;border-color:#fde68a;';
        if (c.indexOf('edge') !== -1) return 'background:#f3e8ff;color:#7e22ce;border-color:#e9d5ff;';
        if (c.indexOf('hard') !== -1) return 'background:#ecfdf5;color:#047857;border-color:#a7f3d0;';
        return 'background:#f1f5f9;color:#334155;border-color:#cbd5e1;';
      };

      var rowsHtml = pb.items.map(function (it, idx) {
        var catKey = it.category || 'Other';
        catTotals[catKey] = (catTotals[catKey] || 0) + Number(it.amount || 0);
        return '<tr>' +
          '<td class="num c-muted">' + (idx + 1) + '</td>' +
          '<td><span class="pill" style="' + catBadge(catKey) + '">' + catKey + '</span></td>' +
          '<td><b>' + it.material + '</b></td>' +
          '<td class="c-muted">' + (it.spec || '-') + '</td>' +
          '<td class="num"><b>' + it.qty + '</b> <span class="u">' + it.unit + '</span></td>' +
          '<td class="num c-muted">' + (it.wastagePct || 0) + '%</td>' +
          '<td class="num">₹' + Number(it.rate || 0).toLocaleString('en-IN') + '</td>' +
          '<td class="num"><b>₹' + Number(it.amount || 0).toLocaleString('en-IN') + '</b></td>' +
        '</tr>';
      }).join('');

      var catCardsHtml = Object.keys(catTotals).map(function (k) {
        return '<div class="cat-chip"><span>' + k + '</span><b>₹' + Math.round(catTotals[k]).toLocaleString('en-IN') + '</b></div>';
      }).join('');

      var css = '@page{size:A4 portrait;margin:10mm 11mm;}' +
        '*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact;}' +
        'body{font-family:"Segoe UI",Arial,Helvetica,sans-serif;color:#0f172a;font-size:10.5px;margin:0;line-height:1.4;}' +
        '.top-bar{background:#0f172a;color:#fff;padding:12px 16px;border-radius:6px 6px 0 0;border-bottom:3.5px solid #dc2626;display:flex;justify-content:space-between;align-items:center;}' +
        '.brand-tag{font-size:9px;letter-spacing:1.6px;text-transform:uppercase;color:#fca5a5;font-weight:700;margin-bottom:2px;}' +
        '.top-bar h1{margin:0;font-size:16px;font-weight:800;letter-spacing:0.3px;}' +
        '.doc-ref{text-align:right;font-size:10px;color:#cbd5e1;} .doc-ref b{color:#fff;font-size:11px;}' +
        '.info-grid{display:grid;grid-template-columns:1.25fr 1fr;gap:10px;margin:10px 0 12px;}' +
        '.info-card{background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:9px 12px;}' +
        '.info-lbl{font-size:8.5px;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;font-weight:700;margin-bottom:4px;}' +
        '.info-row{display:flex;justify-content:space-between;font-size:10.5px;margin-bottom:2px;}' +
        '.kpi-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px;}' +
        '.kpi{background:#fff;border:1px solid #e2e8f0;border-radius:5px;padding:5px 8px;}' +
        '.kpi small{display:block;font-size:8.5px;color:#64748b;text-transform:uppercase;} .kpi b{font-size:12px;color:#0f172a;}' +
        '.kpi.hi{background:#fef2f2;border-color:#fecaca;} .kpi.hi b{color:#b91c1c;}' +
        'table{width:100%;border-collapse:collapse;margin-bottom:10px;border:1px solid #cbd5e1;}' +
        'thead th{background:#1e293b;color:#fff;font-size:9.2px;text-transform:uppercase;letter-spacing:0.5px;padding:7px 7px;text-align:left;border:1px solid #334155;}' +
        'tbody td{padding:6px 7px;border-bottom:1px solid #e2e8f0;border-right:1px solid #f1f5f9;vertical-align:middle;}' +
        'tbody tr:nth-child(even){background:#f8fafc;}' +
        '.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;}' +
        '.c-muted{color:#475569;} .u{font-size:9px;color:#64748b;font-weight:600;}' +
        '.pill{display:inline-block;padding:1.5px 6px;border-radius:999px;border:1px solid;font-size:8.8px;font-weight:700;white-space:nowrap;}' +
        'tfoot td{background:#0f172a;color:#fff;font-weight:700;font-size:11.5px;padding:8px 8px;}' +
        '.cat-strip{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;}' +
        '.cat-chip{background:#f8fafc;border:1px solid #cbd5e1;border-radius:5px;padding:4px 9px;font-size:9.5px;display:flex;gap:6px;align-items:center;}' +
        '.cat-chip span{color:#475569;} .cat-chip b{color:#0f172a;}' +
        '.notes{background:#fffbeb;border:1px solid #fde68a;border-radius:5px;padding:7px 10px;font-size:9.5px;color:#78350f;margin-bottom:22px;}' +
        '.signs{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin-top:26px;}' +
        '.sign-box{border-top:1px solid #475569;padding-top:5px;text-align:center;font-size:9.5px;color:#334155;font-weight:600;}' +
        'tr{break-inside:avoid;}';

      var bodyHtml =
        '<div class="top-bar">' +
          '<div><div class="brand-tag">Cookscape &middot; Studio@IB Manufacturing</div><h1>PROCUREMENT BILL OF MATERIALS (BOM)</h1></div>' +
          '<div class="doc-ref">Ref: <b>BOM-' + projId + '</b><br>Date: <b>' + dateStr + '</b></div>' +
        '</div>' +
        '<div class="info-grid">' +
          '<div class="info-card">' +
            '<div class="info-lbl">Project &amp; Client Details</div>' +
            '<div class="info-row"><span>Project:</span><b>' + projName + '</b></div>' +
            '<div class="info-row"><span>Client:</span><b>' + clientName + (clientPhone ? (' (' + clientPhone + ')') : '') + '</b></div>' +
            '<div class="info-row"><span>Site / Scope:</span><span>' + clientLoc + ' &middot; ' + totalUnits + ' Units / ' + totalParts + ' Parts</span></div>' +
          '</div>' +
          '<div class="info-card">' +
            '<div class="info-lbl">Procurement Summary</div>' +
            '<div class="kpi-grid">' +
              '<div class="kpi"><small>Line Items</small><b>' + pb.items.length + ' Items</b></div>' +
              '<div class="kpi"><small>Optimized Boards</small><b>' + totalSheets + ' Sheets</b></div>' +
              '<div class="kpi"><small>Standard Sheet</small><b>2440 &times; 1220 mm</b></div>' +
              '<div class="kpi hi"><small>Total Purchase Cost</small><b>₹' + Number(pb.totalMaterialCost || 0).toLocaleString('en-IN') + '</b></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<table><thead><tr><th style="width:28px;text-align:right;">#</th><th>Category</th><th>Material / Hardware</th><th>Specification</th><th class="num">Required Qty</th><th class="num">Wastage</th><th class="num">Unit Rate</th><th class="num">Total Cost</th></tr></thead>' +
        '<tbody>' + rowsHtml + '</tbody>' +
        '<tfoot><tr><td colspan="7" style="text-align:right;">TOTAL ESTIMATED MATERIAL &amp; HARDWARE PURCHASE COST</td><td class="num">₹' + Number(pb.totalMaterialCost || 0).toLocaleString('en-IN') + '</td></tr></tfoot></table>' +
        '<div class="cat-strip">' + catCardsHtml + '</div>' +
        '<div class="notes"><b>Procurement Notes:</b> Quantities include configured saw-kerf &amp; wastage allowances from the 2440&times;1220 mm cutting optimization. Verify laminate shade codes and hardware brand specs before issuing final PO to vendor.</div>' +
        '<div class="signs"><div class="sign-box">Prepared By (Design / Production)</div><div class="sign-box">Verified By (Purchase Dept.)</div><div class="sign-box">Approved By (Factory Head)</div></div>';

      this._openPrintWindow('Procurement BOM - ' + projName, css, bodyHtml);
    },

    _printPartLabelsThermal: function (sizeKey) {
      var self = this;
      var parts = (this.bomData && this.bomData.parts) || [];
      if (!parts.length) return;
      var dims = {
        '100x50': { w: 100, h: 50, pad: 2.2, titleSz: 12, bodySz: 9, cutSz: 11.5, compact: false },
        '75x50':  { w: 75,  h: 50, pad: 2.0, titleSz: 10.5, bodySz: 8, cutSz: 10, compact: false },
        '50x25':  { w: 50,  h: 25, pad: 1.2, titleSz: 8, bodySz: 6.5, cutSz: 8, compact: true }
      };
      var isA4 = (sizeKey === 'a4');
      var cfg = dims[sizeKey] || dims['100x50'];
      var labelsHtml = [];
      parts.forEach(function (p) {
        var qty = Math.max(1, p.qty || 1);
        for (var q = 0; q < qty; q++) {
          var lbl = p.labelCode + (qty > 1 ? ('-' + (q + 1)) : '');
          var ebHtml = [
            p.edgeTop ? '<span class="eb on">T:' + p.edgeTop + '</span>' : '<span class="eb">T</span>',
            p.edgeBottom ? '<span class="eb on">B:' + p.edgeBottom + '</span>' : '<span class="eb">B</span>',
            p.edgeLeft ? '<span class="eb on">L:' + p.edgeLeft + '</span>' : '<span class="eb">L</span>',
            p.edgeRight ? '<span class="eb on">R:' + p.edgeRight + '</span>' : '<span class="eb">R</span>'
          ].join('');
          labelsHtml.push(
            '<div class="t-label">' +
              '<div class="t-hdr"><span class="t-code">' + lbl + '</span><span class="t-thick">' + p.thickness + 'mm &middot; ' + (p.grain === 'none' ? 'Free' : p.grain) + '</span></div>' +
              '<div class="t-unit"><b>' + p.unitName + '</b> (' + p.roomName + ')</div>' +
              '<div class="t-part">' + p.partName + (cfg.compact ? '' : (' &middot; ' + p.material)) + '</div>' +
              '<div class="t-cut">Cut: <b>' + p.lengthMm + ' &times; ' + p.widthMm + ' mm</b></div>' +
              '<div class="t-ftr"><div class="t-ebs">' + ebHtml + '</div>' + (cfg.compact ? '' : ('<div class="t-bc">' + self._renderBarcodeSvg(lbl) + '</div>')) + '</div>' +
            '</div>'
          );
        }
      });
      var css;
      if (isA4) {
        css = '@page{size:A4 portrait;margin:8mm;}body{font-family:Arial,Helvetica,sans-serif;margin:0;color:#000;}' +
          '.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:4mm;}' +
          '.t-label{border:1px solid #000;padding:2.5mm;border-radius:1.5mm;break-inside:avoid;font-size:8.5pt;}' +
          '.t-hdr{display:flex;justify-content:space-between;border-bottom:1px solid #000;padding-bottom:1mm;margin-bottom:1mm;font-weight:700;}' +
          '.t-cut{font-size:10pt;margin:1mm 0;} .t-ebs{display:flex;gap:3px;flex-wrap:wrap;}' +
          '.eb{border:1px solid #94a3b8;padding:0 3px;font-size:7pt;color:#64748b;} .eb.on{background:#000;color:#fff;border-color:#000;font-weight:700;}';
        this._openPrintWindow('Part Labels (A4)', css, '<div class="grid">' + labelsHtml.join('') + '</div>');
      } else {
        css = '@page{size:' + cfg.w + 'mm ' + cfg.h + 'mm;margin:1mm;}' +
          '*{box-sizing:border-box;}body{font-family:Arial,Helvetica,sans-serif;margin:0;color:#000;}' +
          '.t-label{width:' + (cfg.w - 2) + 'mm;height:' + (cfg.h - 2) + 'mm;padding:' + cfg.pad + 'mm;border:0.4mm solid #000;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;page-break-after:always;break-after:page;}' +
          '.t-label:last-child{page-break-after:auto;break-after:auto;}' +
          '.t-hdr{display:flex;justify-content:space-between;align-items:baseline;border-bottom:0.35mm solid #000;padding-bottom:0.6mm;}' +
          '.t-code{font-size:' + cfg.titleSz + 'pt;font-weight:800;letter-spacing:0.2px;}' +
          '.t-thick{font-size:' + cfg.bodySz + 'pt;font-weight:700;}' +
          '.t-unit,.t-part{font-size:' + cfg.bodySz + 'pt;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
          '.t-cut{font-size:' + cfg.cutSz + 'pt;}' +
          '.t-ftr{display:flex;justify-content:space-between;align-items:flex-end;gap:2mm;}' +
          '.t-ebs{display:flex;gap:1mm;flex-wrap:wrap;}' +
          '.eb{border:0.25mm solid #666;padding:0.2mm 1mm;font-size:' + Math.max(6, cfg.bodySz - 1.5) + 'pt;color:#555;}' +
          '.eb.on{background:#000;color:#fff;border-color:#000;font-weight:700;}' +
          '.t-bc svg{height:12px;width:auto;margin-top:0;}';
        this._openPrintWindow('Part Thermal Labels (' + cfg.w + 'x' + cfg.h + 'mm)', css, labelsHtml.join(''));
      }
    },

    _renderOffcuts: function (body) {
      var offcuts = (this.cuttingData && this.cuttingData.offcuts) || [];
      if (!offcuts.length) {
        body.innerHTML = '<div class="factory-empty">No reusable offcuts (&ge; 300 &times; 300 mm) generated.</div>';
        return;
      }
      var rows = offcuts.map(function (o) {
        return '<tr><td>' + o.material + '</td><td>' + o.thickness + ' mm</td><td>Sheet #' + o.sheetIndex + '</td><td>' + o.lengthMm + ' &times; ' + o.widthMm + ' mm</td><td>' + o.areaSft + ' sft</td></tr>';
      }).join('');
      body.innerHTML = '<table class="factory-table"><thead><tr><th>Material</th><th>Thickness</th><th>Source Sheet</th><th>Size</th><th>Area</th></tr></thead><tbody>' + rows + '</tbody></table>';
    },

    _renderWorkOrders: function (body) {
      var self = this;
      if (!this.workOrders.length) {
        body.innerHTML = '<div class="factory-empty">No Work Orders yet for this project. Click <b>🏭 Create Work Order</b> above to start factory tracking.</div>';
        return;
      }
      body.innerHTML = this.workOrders.map(function (wo) {
        var curIdx = STAGES.indexOf(wo.status || 'queued');
        var btns = STAGES.map(function (st, si) {
          var cls = si < curIdx ? 'is-done' : (si === curIdx ? 'is-current' : '');
          return '<button type="button" class="factory-stage-btn ' + cls + '" data-wo-id="' + wo.id + '" data-wo-st="' + st + '">' + (STAGE_LABELS[st] || st.replace('_', ' ')) + '</button>';
        }).join('');
        return '<div class="factory-wo-card">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;"><strong>' + wo.orderNumber + ' — ' + wo.title + '</strong><span>Status: <b>' + wo.status + '</b></span></div>' +
          '<div class="factory-wo-stages">' + btns + '</div>' +
        '</div>';
      }).join('');

      body.querySelectorAll('button[data-wo-id]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          self.updateWorkOrderStatus(btn.getAttribute('data-wo-id'), btn.getAttribute('data-wo-st'));
        });
      });
    }
  };

  root.OrbixFactoryUI = OrbixFactoryUI;
}(typeof globalThis !== 'undefined' ? globalThis : this));
