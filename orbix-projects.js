/* ═══════════════════════════════════════════════════════════════════════════════
   ORBIX STUDIO — Projects, User Management & Colleague Copy-on-Share Engine
   ═══════════════════════════════════════════════════════════════════════════════ */

(function (root) {
  'use strict';

  var API_BASE = ''; // Same host (Express backend)

  // ═══════════════════════════════════════════════════════════════════════════════
  // ORBIX ROUTER — Clean URL Routing, Browser History & Role-Based Navigation
  // ═══════════════════════════════════════════════════════════════════════════════
  var OrbixRouter = {
    ROUTE_MAP: {
      '/': 'home',
      '/home': 'home',
      '/login': 'login',
      '/2d-plan': 'plan',
      '/floor-plan': 'plan',
      '/plan': 'plan',
      '/2dplan': 'plan',
      '/3d-studio': 'design',
      '/3dstudio': 'design',
      '/3d studio': 'design',
      '/3d%20studio': 'design',
      '/design': 'design',
      '/pricing': 'boq',
      '/boq': 'boq',
      '/quote': 'quote',
      '/quote-history': 'quote-history',
      '/factory': 'factory',
      '/logs': 'logs',
      '/gallery': 'gallery',
      '/kitchen': 'kitchen',
      '/sheet': 'sheet',
      '/elev': 'elev',
      '/panels': 'panels',
      '/nest': 'nest',
      '/upload': 'upload',
      '/report': 'report',
      '/users': 'users'
    },

    VIEW_TO_PATH: {
      'home': '/home',
      'login': '/login',
      'plan': '/2d-plan',
      'design': '/3d-studio',
      'prod3d': '/production-3d',
      'factory': '/factory',
      'boq': '/pricing',
      'quote': '/quote',
      'quote-history': '/quote-history',
      'logs': '/logs',
      'gallery': '/gallery',
      'kitchen': '/kitchen',
      'sheet': '/sheet',
      'elev': '/elev',
      'panels': '/panels',
      'nest': '/nest',
      'upload': '/upload',
      'report': '/report',
      'users': '/users'
    },

    EMPLOYEE_ALLOWED: ['home', 'plan', 'design', 'prod3d', 'factory', 'elev', 'boq', 'quote-history'],

    initialTargetView: (function () {
      var rawPath = (window.location.pathname || '').toLowerCase();
      var path = rawPath;
      try { path = decodeURIComponent(rawPath); } catch (_) { }
      var map = {
        '/': 'home',
        '/home': 'home',
        '/login': 'login',
        '/2d-plan': 'plan',
        '/floor-plan': 'plan',
        '/plan': 'plan',
        '/2dplan': 'plan',
        '/3d-studio': 'design',
        '/3dstudio': 'design',
        '/3d studio': 'design',
        '/3d%20studio': 'design',
        '/design': 'design',
        '/production-3d': 'prod3d',
        '/production3d': 'prod3d',
        '/prod3d': 'prod3d',
        '/factory': 'factory',
        '/pricing': 'boq',
        '/boq': 'boq',
        '/quote': 'quote',
        '/quote-history': 'quote-history',
        '/factory': 'factory',
        '/logs': 'logs',
        '/gallery': 'gallery',
        '/kitchen': 'kitchen',
        '/sheet': 'sheet',
        '/elev': 'elev',
        '/drawings': 'elev',
        '/2d-drawings': 'elev',
        '/a4-drawings': 'elev',
        '/panels': 'panels',
        '/nest': 'nest',
        '/upload': 'upload',
        '/report': 'report',
        '/users': 'users'
      };
      var v = map[path];
      if (!v) {
        var h = window.location.hash.replace(/^#\/?/, '').toLowerCase();
        if (h) v = map['/' + h];
      }
      return v || 'home';
    })(),

    isInitialized: false,
    _popstateHandling: false,

    init: function () {
      if (!this.initialTargetView) {
        this.initialTargetView = this.getInitialView();
      }
      if (this.isInitialized) return;
      var self = this;
      this.isInitialized = true;

      window.addEventListener('popstate', function () {
        self._popstateHandling = true;
        try {
          var path = window.location.pathname.toLowerCase();
          var v = self.ROUTE_MAP[path];
          if (!v) {
            var h = window.location.hash.replace(/^#\/?/, '').toLowerCase();
            v = self.ROUTE_MAP['/' + h] || 'home';
          }
          self.navigateTo(v, true);
        } finally {
          self._popstateHandling = false;
        }
      });

      this.hookSetView();

      // Direct router click listeners for all navbar tabs (guarded against duplicate binding)
      var navTabs = document.querySelectorAll('.topbar .views .vtab');
      navTabs.forEach(function (btn) {
        if (btn._orbixNavBound) return;
        btn._orbixNavBound = true;
        btn.addEventListener('click', function (e) {
          e.preventDefault();
          var v = btn.getAttribute('data-view');
          self.navigateTo(v, false);
        });
      });

      // Brand logo navigates to home
      var brand = document.querySelector('.topbar .tool');
      if (brand) {
        brand.style.cursor = 'pointer';
        brand.addEventListener('click', function (e) {
          e.preventDefault();
          self.navigateTo('home', false);
        });
      }

      document.addEventListener('click', function (e) {
        var a = e.target.closest('a');
        if (a && a.getAttribute('href')) {
          var href = a.getAttribute('href');
          if (href.startsWith('/') && !href.startsWith('/api') && !href.startsWith('//')) {
            e.preventDefault();
            self.navigateByPath(href);
          }
        }
      });
    },

    hookSetView: function () {
      var self = this;
      var hook = function () {
        if (typeof window.setView === 'function' && !window.setView._isRouterHooked) {
          var origSetView = window.setView;
          window.setView = function (v) {
            var allowed = (typeof OrbixProjects.getAllowedViews === 'function')
              ? OrbixProjects.getAllowedViews()
              : ['home', 'plan', 'design', 'prod3d', 'factory', 'elev', 'boq', 'quote-history'];
            if (allowed.indexOf(v) === -1) {
              if (window.location.pathname !== '/home') {
                self.updateUrl('home', false);
              }
              origSetView('home');
              return;
            }

            origSetView(v);

            try {
              if (!self._popstateHandling) {
                self.updateUrl(v, false);
              }
            } catch (_) { }
          };
          window.setView._isRouterHooked = true;
        }
      };

      hook();
      setTimeout(hook, 200);
      setTimeout(hook, 1000);
    },

    updateUrl: function (view, replace) {
      if (!window.history || !window.history.pushState) return;
      try {
        if (window.location && window.location.protocol === 'file:') {
          try {
            if (window.location.hash !== '#' + view) {
              window.location.hash = '#' + view;
            }
          } catch (_) { }
          return;
        }
        var canonical = this.VIEW_TO_PATH[view] || ('/' + view);
        if (window.location && window.location.pathname.toLowerCase() !== canonical.toLowerCase()) {
          if (replace || (typeof window.history.length === 'number' && window.history.length <= 1)) {
            window.history.replaceState({ view: view }, '', canonical);
          } else {
            try {
              window.history.pushState({ view: view }, '', canonical);
            } catch (_) {
              try { window.history.replaceState({ view: view }, '', canonical); } catch (e) { }
            }
          }
        }
      } catch (err) {
        try {
          if (window.location && window.location.hash !== '#' + view) {
            window.location.hash = '#' + view;
          }
        } catch (_) { }
      }
    },

    navigateTo: function (v, replace) {
      if (v === 'login') {
        try { this.updateUrl('login', replace); } catch (_) { }
        if (typeof OrbixProjects.showLogin === 'function') {
          OrbixProjects.showLogin();
        }
        return;
      }

      if (!OrbixProjects.currentUser || (typeof OrbixProjects.isLocalSessionValid === 'function' && !OrbixProjects.isLocalSessionValid())) {
        if (window.OrbixDesktop || (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:')) {
          var localUser = { id: 'usr_local', name: 'Local Designer', role: 'admin', email: 'designer@orbixstudio.local' };
          OrbixProjects.setCurrentUser(localUser, Date.now() + (365 * 24 * 60 * 60 * 1000));
        } else {
          try { this.updateUrl('login', true); } catch (_) { }
          if (typeof OrbixProjects.showLogin === 'function') {
            OrbixProjects.showLogin();
          }
          return;
        }
      }

      if (v === 'users') {
        if (!OrbixProjects.isAdmin()) {
          if (typeof showToast === 'function') {
            showToast('Access restricted: Only Admin accounts can access User Management.');
          }
          this.navigateTo('home', true);
          return;
        }
        try { this.updateUrl('users', replace); } catch (_) { }
        if (typeof OrbixProjects.openUserModal === 'function') {
          OrbixProjects.openUserModal();
        }
        return;
      }

      var allowed = (typeof OrbixProjects.getAllowedViews === 'function')
        ? OrbixProjects.getAllowedViews()
        : ['home', 'plan', 'design', 'prod3d', 'factory', 'elev', 'boq', 'quote-history'];
      if (allowed.indexOf(v) === -1) {
        if (v === 'logs' && typeof showToast === 'function') {
          showToast('Access restricted: Activity Logs are available only for admin@cookscape.com');
        }
        v = 'home';
      }

      // Skip redundant re-entry if user clicks the already-active view tab
      if (!replace && v !== 'users' && v !== 'login') {
        var curViewEl = document.getElementById('view-' + v);
        var authEl = document.getElementById('authScreen');
        var authVisible = !!(authEl && authEl.style.display && authEl.style.display !== 'none');
        if (curViewEl && curViewEl.classList.contains('is-on') && !authVisible) {
          try { this.updateUrl(v, false); } catch (_) { }
          return;
        }
      }

      // If user jumps directly from Home to a workspace tab before clicking a project card,
      // seamlessly open their last active project (or newest project) on demand.
      if (v !== 'home' && v !== 'quote-history' && v !== 'logs' && !OrbixProjects.activeProjectId && Array.isArray(OrbixProjects.projects) && OrbixProjects.projects.length > 0) {
        var pendingId = OrbixProjects._pendingAutoOpenProjectId;
        var toOpen = (pendingId && OrbixProjects.projects.find(function (p) { return p && String(p.id) === String(pendingId); })) || OrbixProjects.projects[0];
        if (toOpen && toOpen.id && typeof OrbixProjects.openProject === 'function') {
          OrbixProjects.openProject(toOpen.id, false);
        }
      }

      if (typeof window.setView === 'function') {
        try {
          window.setView(v);
        } catch (err) {
          console.warn('setView error:', err);
        }
      }
      try {
        this.updateUrl(v, replace);
      } catch (_) { }
    },

    navigateByPath: function (path, replace) {
      var clean = path.toLowerCase().trim();
      var v = this.ROUTE_MAP[clean] || 'home';
      this.navigateTo(v, replace);
    },

    getInitialView: function () {
      var path = window.location.pathname.toLowerCase();
      var v = this.ROUTE_MAP[path];
      if (!v) {
        var h = window.location.hash.replace(/^#\/?/, '').toLowerCase();
        if (h) v = this.ROUTE_MAP['/' + h];
      }
      return v || 'home';
    },

    dispatchInitialRoute: function () {
      var isAuth = !!(OrbixProjects.currentUser && (typeof OrbixProjects.isLocalSessionValid !== 'function' || OrbixProjects.isLocalSessionValid()));
      if (!isAuth) {
        if (window.OrbixDesktop || (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:')) {
          var localUser = { id: 'usr_local', name: 'Local Designer', role: 'admin', email: 'designer@orbixstudio.local' };
          OrbixProjects.setCurrentUser(localUser, Date.now() + (365 * 24 * 60 * 60 * 1000));
          isAuth = true;
        } else {
          this.updateUrl('login', true);
          if (typeof OrbixProjects.showLogin === 'function') {
            OrbixProjects.showLogin();
          }
          return;
        }
      }

      var v = this.initialTargetView || this.getInitialView();
      if (v === 'login') {
        this.navigateTo('home', true);
        return;
      }

      var allowed = (typeof OrbixProjects.getAllowedViews === 'function')
        ? OrbixProjects.getAllowedViews()
        : ['home', 'plan', 'design', 'prod3d', 'factory', 'elev', 'boq', 'quote-history'];
      if (!v || allowed.indexOf(v) === -1) {
        v = 'home';
      }

      this.navigateTo(v, true);
    }
  };
  root.OrbixRouter = OrbixRouter;

  // ═══════════════════════════════════════════════════════════════════════════════
  // ORBIX ROUTER — Clean URL Routing, Browser History & Role-Based Navigation


  function escHtml(v) {
    return String(v === undefined || v === null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  var OrbixProjects = {
    currentUser: null,
    activeProjectId: null,
    projects: [],
    users: [],
    escHtml: escHtml,
    filter: 'all',
    bhFilter: '',
    creatorFilter: '',
    searchQuery: '',
    pageSize: 5,
    currentPage: 1,
    _serverTotalCount: null,
    _lazyFetchSeq: 0,
    _lazyLoadComplete: true,
    _lazyLoadingMore: false,
    _lazyBatchTimer: null,
    _lazyImmediateRequested: false,
    _prefetchCache: {},
    _prefetchInFlightId: null,
    _cardObserver: null,
    dbStatus: null,
    vpsSyncStatus: 'connected',
    _saveSeq: 0,
    _saveInFlight: false,
    _saveQueued: null,
    _openRequestSeq: 0,
    _localDirtySeq: 0,
    _dirtyProjectId: null,
    _isAwaitingHydration: false,
    _hasUnsavedChanges: false,
    _lastCloudPauseAt: 0,

    markProjectDirty: function (projectId) {
      var pid = projectId || this.activeProjectId;
      if (pid) this._dirtyProjectId = String(pid);
      this._localDirtySeq = (this._localDirtySeq || 0) + 1;
      this._hasUnsavedChanges = true;
    },

    _isExplicitDestructiveAction: function (action) {
      if (!action) return false;
      var raw = (typeof action === 'object') ? (action.actionName || action.type || '') : String(action);
      var act = raw.toLowerCase().trim();
      if (!act) return false;
      return (
        act === 'clear_all' ||
        act === 'user_delete_all' ||
        act === 'clear plan' ||
        act === 'delete' ||
        act === 'delete_selected' ||
        act === 'delete_furniture' ||
        act === 'delete furniture' ||
        act === 'undo' ||
        act === 'redo' ||
        act === 'reset_project' ||
        act.indexOf('clear') !== -1 ||
        act.indexOf('delete') !== -1
      );
    },

    _countPlanElements: function (obj) {
      var res = { walls: 0, furniture: 0, openings: 0, rooms: 0, stairs: 0, total: 0, lastModified: 0 };
      if (!obj || typeof obj !== 'object') return res;
      var rootPlan = null;
      var inner = null;
      if (obj.data && obj.data.plan && typeof obj.data.plan === 'object') {
        rootPlan = obj.data.plan;
        inner = (rootPlan.plan && typeof rootPlan.plan === 'object') ? rootPlan.plan : rootPlan;
      } else if (obj.plan && typeof obj.plan === 'object') {
        rootPlan = obj;
        inner = (obj.plan.plan && typeof obj.plan.plan === 'object') ? obj.plan.plan : obj.plan;
      } else {
        rootPlan = obj;
        inner = obj;
      }
      if (inner && typeof inner === 'object') {
        res.walls = Array.isArray(inner.walls) ? inner.walls.length : 0;
        res.furniture = Array.isArray(inner.furniture) ? inner.furniture.length : 0;
        res.openings = Array.isArray(inner.openings) ? inner.openings.length : 0;
        res.rooms = Array.isArray(inner.rooms) ? inner.rooms.length : 0;
        res.stairs = Array.isArray(inner.stairs) ? inner.stairs.length : 0;
        if (inner.floorsData && typeof inner.floorsData === 'object') {
          var fw = 0, ff = 0, fo = 0, fs = 0;
          for (var fk in inner.floorsData) {
            if (!Object.prototype.hasOwnProperty.call(inner.floorsData, fk)) continue;
            var fd = inner.floorsData[fk];
            if (!fd || typeof fd !== 'object') continue;
            if (Array.isArray(fd.walls)) fw += fd.walls.length;
            if (Array.isArray(fd.furniture)) ff += fd.furniture.length;
            if (Array.isArray(fd.openings)) fo += fd.openings.length;
            if (Array.isArray(fd.stairs)) fs += fd.stairs.length;
          }
          if (fw > res.walls) res.walls = fw;
          if (ff > res.furniture) res.furniture = ff;
          if (fo > res.openings) res.openings = fo;
          if (fs > res.stairs) res.stairs = fs;
        }
      }
      if (res.furniture === 0 && obj.data && Array.isArray(obj.data.units)) {
        res.furniture = obj.data.units.length;
      }
      res.lastModified = Number((rootPlan && rootPlan._lastModified) || (inner && inner._lastModified) || obj._lastModified || 0) || 0;
      res.total = res.walls + res.furniture + res.openings + res.stairs;
      return res;
    },

    _stripHeavyLocalData: function (planObj) {
      if (!planObj || typeof planObj !== 'object') return planObj;
      try {
        var needsScrub = false;
        var isHeavyDataStr = function (s) {
          return typeof s === 'string' && s.length > 32000 && s.indexOf('data:image/') === 0;
        };
        var checkUnderlay = function (u) {
          return u && typeof u === 'object' && typeof u.dataUrl === 'string' && u.dataUrl.length > 32000;
        };
        if (checkUnderlay(planObj.underlay)) needsScrub = true;
        if (!needsScrub && planObj.plan && typeof planObj.plan === 'object') {
          if (checkUnderlay(planObj.plan.underlay)) needsScrub = true;
          if (!needsScrub && planObj.plan.floorsData) {
            for (var fk in planObj.plan.floorsData) {
              var fd = planObj.plan.floorsData[fk];
              if (fd && (checkUnderlay(fd.underlay) || isHeavyDataStr(fd.previewDataUrl))) {
                needsScrub = true;
                break;
              }
            }
          }
          if (!needsScrub && (isHeavyDataStr(planObj.plan.thumbnail) || isHeavyDataStr(planObj.plan.previewDataUrl))) {
            needsScrub = true;
          }
        }
        // ZERO MAIN-THREAD FREEZE: If no heavy underlay/image data is embedded, return reference immediately
        if (!needsScrub) return planObj;

        var scrubFloorData = function (fd) {
          if (!fd || typeof fd !== 'object') return fd;
          var hasHeavy = checkUnderlay(fd.underlay) || isHeavyDataStr(fd.previewDataUrl);
          if (!hasHeavy) return fd;
          var nextFd = Object.assign({}, fd);
          if (checkUnderlay(nextFd.underlay)) {
            nextFd.underlay = Object.assign({}, nextFd.underlay, { dataUrl: '', _storedInIDB: true });
          }
          if (isHeavyDataStr(nextFd.previewDataUrl)) delete nextFd.previewDataUrl;
          return nextFd;
        };

        var copy = Object.assign({}, planObj);
        if (copy.plan && typeof copy.plan === 'object') {
          copy.plan = Object.assign({}, copy.plan);
          if (checkUnderlay(copy.plan.underlay)) {
            copy.plan.underlay = Object.assign({}, copy.plan.underlay, { dataUrl: '', _storedInIDB: true });
          }
          if (isHeavyDataStr(copy.plan.thumbnail)) delete copy.plan.thumbnail;
          if (isHeavyDataStr(copy.plan.previewDataUrl)) delete copy.plan.previewDataUrl;
          if (copy.plan.floorsData && typeof copy.plan.floorsData === 'object') {
            var cleanFloorsData = {};
            for (var fKey in copy.plan.floorsData) {
              cleanFloorsData[fKey] = scrubFloorData(copy.plan.floorsData[fKey]);
            }
            copy.plan.floorsData = cleanFloorsData;
          }
        }
        if (checkUnderlay(copy.underlay)) {
          copy.underlay = Object.assign({}, copy.underlay, { dataUrl: '', _storedInIDB: true });
        }
        return copy;
      } catch (_) {
        return planObj;
      }
    },

    _lastQuotaWarn: 0,

    _safeLocalSet: function (key, valueStr) {
      if (typeof localStorage === 'undefined') return false;
      try {
        localStorage.setItem(key, valueStr);
        return true;
      } catch (err) {
        // Pass 1: Purge non-critical caches, legacy redundant draft copies, and cached underlays (stored in IndexedDB)
        try {
          var toRemove = [];
          for (var i = 0; i < localStorage.length; i++) {
            var k = localStorage.key(i);
            if (!k || k === key) continue;
            if (k.indexOf('orbix_underlay_') === 0 || k.indexOf('orbix_texture_') === 0 ||
              k.indexOf('orbix_cache_') === 0 || k.indexOf('orbix_project_draft_') === 0) {
              toRemove.push(k);
            }
          }
          for (var r = 0; r < toRemove.length; r++) {
            try { localStorage.removeItem(toRemove[r]); } catch (_) { }
          }
          localStorage.setItem(key, valueStr);
          return true;
        } catch (err2) {
          // Pass 2: Evict cached project drafts for OTHER projects (preserving current activeProjectId & auth/meta keys)
          try {
            var activeIdStr = this.activeProjectId ? String(this.activeProjectId) : '';
            var otherProjKeys = [];
            for (var j = 0; j < localStorage.length; j++) {
              var k2 = localStorage.key(j);
              if (!k2 || k2 === key) continue;
              if (k2.indexOf('orbix_project_') === 0) {
                if (activeIdStr && k2.indexOf('_' + activeIdStr) !== -1) continue;
                var rawItem = '';
                try { rawItem = localStorage.getItem(k2) || ''; } catch (_) { }
                otherProjKeys.push({ key: k2, len: rawItem.length });
              }
            }
            // Evict largest stale project drafts first until quota is freed
            otherProjKeys.sort(function (a, b) { return b.len - a.len; });
            for (var p = 0; p < otherProjKeys.length; p++) {
              try { localStorage.removeItem(otherProjKeys[p].key); } catch (_) { }
              try {
                localStorage.setItem(key, valueStr);
                return true;
              } catch (_) { }
            }
          } catch (_) { }

          // Pass 3: If writing orbix_working_project_draft still exceeds quota, compact duplicate units array
          if (key === 'orbix_working_project_draft' && typeof valueStr === 'string' && valueStr.length > 200000) {
            try {
              var parsedDraft = JSON.parse(valueStr);
              if (parsedDraft && parsedDraft.units && parsedDraft.units.length) {
                parsedDraft.units = [];
                var compactStr = JSON.stringify(parsedDraft);
                if (compactStr.length < valueStr.length) {
                  localStorage.setItem(key, compactStr);
                  return true;
                }
              }
            } catch (_) { }
          }

          var now = Date.now();
          if (!this._lastQuotaWarn || (now - this._lastQuotaWarn > 10000)) {
            this._lastQuotaWarn = now;
            console.warn('[OrbixProjects] localStorage quota full for key ' + key + ':', err2 && err2.message ? err2.message : err2);
          }
          return false;
        }
      }
    },

    _persistLightweightProjectList: function () {
      if (!this.projects || !this.currentUser) return;
      try {
        var self = this;
        var uId = this.currentUser.id || 'anon';
        var lightList = this.projects.map(function (p) {
          if (!p) return null;
          var details = (p.data && p.data.details) ? p.data.details : null;
          return {
            id: p.id,
            title: p.title || p.name || 'Untitled Project',
            name: p.name || p.title || 'Untitled Project',
            client: p.client || (p.meta && p.meta.clientName) || (details && (details.clientName || details.client)) || '',
            owner_name: p.owner_name || p.ownerName || '',
            owner_email: p.owner_email || p.ownerEmail || '',
            created_by: p.created_by || p.createdBy || '',
            created_at: p.created_at || p.createdAt || '',
            updated_at: p.updated_at || p.updatedAt || '',
            units_count: p.units_count !== undefined ? p.units_count : (p.unitsCount || 0),
            boards_est: p.boards_est !== undefined ? p.boards_est : (p.boardsEst || 0),
            is_shared: !!p.is_shared,
            fork_count: p.fork_count || 0,
            contact_number: p.contact_number || (details && (details.contactNumber || details.phone)) || '',
            location: p.location || (details && (details.location || details.siteAddress)) || '',
            bh_name: p.bh_name || (details && (details.bhName || details.designerName)) || '',
            date_time: p.date_time || (details && details.dateTime) || '',
            cp_code: p.cp_code || (details && (details.cpCode || details.quoteId)) || '',
            type: p.type || '',
            data: {
              details: details
            }
          };
        }).filter(Boolean);
        this._safeLocalSet('orbix_local_projects_' + uId, JSON.stringify(lightList));
      } catch (_) { }
    },

    getApiBase: function () {
      try {
        var custom = localStorage.getItem('orbix_vps_url');
        if (custom && custom.trim()) {
          return custom.trim().replace(/\/+$/, '');
        }
      } catch (e) { }

      if (typeof window !== 'undefined' && window.location) {
        var host = window.location.hostname;
        // Same host if on production domain or local port 4180
        if (host === 'studio.orbixdesigns.com' || (host && host.indexOf('orbixdesigns.com') !== -1)) {
          return '';
        }
        if ((host === 'localhost' || host === '127.0.0.1') && window.location.port === '4180') {
          return '';
        }
      }
      // If accessed via file://, VS Code Live Server (5500), or other ports, default to the production VPS!
      return 'https://studio.orbixdesigns.com';
    },

    apiFetch: function (url, options) {
      var self = this;
      options = options || {};
      if (typeof window !== 'undefined' && (window.location.protocol === 'file:' || window.OrbixDesktop)) {
        options.credentials = 'omit';
      } else {
        options.credentials = 'include';
      }
      if (!options.headers) {
        options.headers = {};
      }
      var base = self.getApiBase();
      var fullUrl = (url.indexOf('http://') === 0 || url.indexOf('https://') === 0)
        ? url
        : (base + (url.indexOf('/') === 0 ? '' : '/') + url);

      // Support AbortController timeout to prevent requests from hanging indefinitely on network timeout
      var timeoutMs = options.timeoutMs || 30000;
      var controller = (typeof AbortController !== 'undefined' && !options.signal) ? new AbortController() : null;
      var timer = null;
      if (controller) {
        options.signal = controller.signal;
        timer = setTimeout(function () {
          try { controller.abort(); } catch (_) { }
        }, timeoutMs);
      }

      var p = fetch(fullUrl, options);
      if (timer) {
        p = p.finally(function () {
          clearTimeout(timer);
        });
      }
      return p;
    },

    SESSION_TTL_MS: 3 * 24 * 60 * 60 * 1000, // 3 days session duration

    isOfflineLocalAllowed: function () {
      return !!(window.OrbixDesktop || (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:'));
    },

    isLocalSessionValid: function () {
      try {
        var saved = localStorage.getItem('orbix_current_user');
        var expRaw = localStorage.getItem('orbix_session_expires_at');
        if (!saved || !expRaw) return false;
        var parsed = JSON.parse(saved);
        var exp = Number(expRaw);
        if (!parsed || !parsed.id || !exp || isNaN(exp)) return false;
        if (parsed.id === 'usr_local' && !this.isOfflineLocalAllowed()) {
          localStorage.removeItem('orbix_current_user');
          localStorage.removeItem('orbix_session_expires_at');
          return false;
        }
        if (Date.now() > exp) {
          if (parsed.id === 'usr_local' && this.isOfflineLocalAllowed()) {
            // Indefinite renewal for local offline desktop sessions
            localStorage.setItem('orbix_session_expires_at', String(Date.now() + (365 * 24 * 60 * 60 * 1000)));
            return true;
          }
          localStorage.removeItem('orbix_current_user');
          localStorage.removeItem('orbix_session_expires_at');
          return false;
        }
        return true;
      } catch (_) {
        return false;
      }
    },

    clearAuthStorage: function () {
      try {
        localStorage.removeItem('orbix_current_user');
        localStorage.removeItem('orbix_session_expires_at');
        localStorage.removeItem('orbix-project');
        localStorage.removeItem('orbix_active_project_id');
        localStorage.removeItem('cupboard-cad');
      } catch (_) { }
    },

    _purgeStaleProjectId: function (staleId) {
      // Zero-Loss Protection: Never blindly delete user's working draft or active project ID!
      if (!staleId) return;
      var sid = String(staleId);
      if (String(this.activeProjectId) === sid) {
        console.warn('[OrbixProjects] Preserving active in-memory project draft for ' + sid + ' despite purge request.');
        return;
      }
      try {
        var userActiveKey = 'orbix_active_proj_' + (this.currentUser ? this.currentUser.id : 'anon');
        if (localStorage.getItem(userActiveKey) === sid) {
          localStorage.removeItem(userActiveKey);
        }
      } catch (_) { }
    },

    verifySession: function (cb) {
      var self = this;
      OrbixProjects.apiFetch('/api/me')
        .then(function (r) {
          if (r.ok) {
            return r.json().then(function (data) {
              if (data.success && data.user) {
                self.currentUser = data.user;
                self._cloudSyncPaused = false;
                self._isUnauthorized = false;
                var existingExp = 0;
                try { existingExp = Number(localStorage.getItem('orbix_session_expires_at')) || 0; } catch (_) { }
                var exp = data.sessionExpiresAt || existingExp || (Date.now() + self.SESSION_TTL_MS);
                try {
                  localStorage.setItem('orbix_current_user', JSON.stringify(data.user));
                  localStorage.setItem('orbix_session_expires_at', String(exp));
                } catch (e) { }
                self.showApp();
                self.updateUserUI();
                if (self._hasPendingOfflineSave) {
                  self.saveActiveProject();
                }
              } else {
                if (self.isOfflineLocalAllowed()) {
                  self._cloudSyncPaused = true;
                  return;
                }
                self.currentUser = null;
                self._isUnauthorized = true;
                self._cloudSyncPaused = true;
                self.clearAuthStorage();
                self.showLogin();
              }
            });
          } else if (r.status === 401) {
            if (self.isOfflineLocalAllowed()) {
              console.warn('[OrbixProjects] Cloud session unauthenticated; continuing in local desktop mode.');
              self._cloudSyncPaused = true;
              return;
            }
            self.currentUser = null;
            self._isUnauthorized = true;
            self._cloudSyncPaused = true;
            self.clearAuthStorage();
            self.showLogin();
          } else if (r.status >= 500) {
            console.warn('[OrbixProjects] Server temporarily unreachable (HTTP ' + r.status + ').');
            if (self.isOfflineLocalAllowed()) {
              self.showApp();
            } else {
              self.currentUser = null;
              self.clearAuthStorage();
              self.showLogin();
            }
          }
        })
        .catch(function (err) {
          console.warn('[OrbixProjects] Session verification offline:', err.message);
          if (self.isOfflineLocalAllowed()) {
            self.showApp();
            self.updateUserUI();
          } else {
            self.currentUser = null;
            self.clearAuthStorage();
            self.showLogin();
          }
        })
        .then(function () {
          if (cb) cb();
        });
    },

    loadAfterAuth: function () {
      var self = this;
      if (!this.currentUser || !this.isLocalSessionValid()) {
        if (window.OrbixDesktop || (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:')) {
          var localUser = { id: 'usr_local', name: 'Local Designer', role: 'admin', email: 'designer@orbixstudio.local' };
          this.setCurrentUser(localUser, Date.now() + (365 * 24 * 60 * 60 * 1000));
        } else {
          var targetV = OrbixRouter.initialTargetView;
          if (targetV && targetV !== 'login' && targetV !== 'home') {
            try { sessionStorage.setItem('orbix_redirect_after_login', targetV); } catch (_) { }
          }
          this.showLogin();
          OrbixRouter.updateUrl('login', true);
          return;
        }
      }
      this.applyRolePermissions();
      // Run users and projects fetches IN PARALLEL instead of blocking project list on /api/users
      this.fetchUsers(function () {
        self.applyRolePermissions();
      });
      this.fetchProjects(function () {
        if (self.projects && self.projects.length > 0) {
          var userActiveKey = 'orbix_active_proj_' + (self.currentUser ? self.currentUser.id : 'anon');
          var savedId = null;
          try {
            savedId = localStorage.getItem(userActiveKey) || localStorage.getItem('orbix_active_project_id');
            if (!savedId) {
              var rawDraft = localStorage.getItem('orbix_working_project_draft');
              if (rawDraft) {
                var dObj = JSON.parse(rawDraft);
                if (dObj && dObj.projectId) savedId = dObj.projectId;
              }
            }
          } catch (e) { }

          var toOpen = null;
          if (savedId) {
            toOpen = self.projects.find(function (p) { return p && String(p.id) === String(savedId); });
            if (!toOpen) {
              // If saved project exists in local draft storage, restore it into self.projects so local work is never lost!
              var uId = self.currentUser ? self.currentUser.id : 'anon';
              var draftKey = 'orbix_project_' + uId + '_' + savedId;
              var rawPlan = null;
              try { rawPlan = localStorage.getItem(draftKey); } catch (_) { }
              if (rawPlan) {
                try {
                  var parsedPlan = JSON.parse(rawPlan);
                  toOpen = {
                    id: savedId,
                    title: (parsedPlan && parsedPlan.meta && parsedPlan.meta.title) || 'Restored CAD Project',
                    client: (parsedPlan && parsedPlan.meta && parsedPlan.meta.clientName) || '',
                    data: { plan: parsedPlan, units: [] },
                    created_at: new Date().toISOString()
                  };
                  self.projects.unshift(toOpen);
                } catch (_) { }
              }
            }
          }
          if (!toOpen) toOpen = self.projects[0];
          self._pendingAutoOpenProjectId = toOpen ? toOpen.id : null;

          // Only eagerly download the full project when loading directly into a workspace view (/2d-plan, /3d-studio, /pricing, /drawings).
          // On Home or Quote History dashboard, keep post-login load instant and hydrate on demand when the user opens a project!
          var initView = OrbixRouter.initialTargetView || OrbixRouter.getInitialView();
          if (toOpen && initView && initView !== 'home' && initView !== 'quote-history' && initView !== 'login') {
            self.openProject(toOpen.id, false);
          }
        }
        OrbixRouter.dispatchInitialRoute();
      });
    },

    init: function () {
      var self = this;
      OrbixRouter.init();
      this.loadCachedUser();
      this.applyRolePermissions();
      this.initEventListeners();
      this.fetchDBStatus();
      this.verifySession(function () {
        self.loadAfterAuth();
      });
      this.startAutoSaveLoop();
      this._ensureVpsRetryHooks();
      this.guardViews();

      if (typeof window !== 'undefined') {
        window.addEventListener('beforeunload', function () {
          if (self.currentUser) self.flushImmediateSave();
        });
        window.addEventListener('pagehide', function () {
          if (self.currentUser) self.flushImmediateSave();
        });
        if (typeof document !== 'undefined') {
          document.addEventListener('visibilitychange', function () {
            if (document.visibilityState === 'hidden' && self.currentUser) {
              self.flushImmediateSave();
            }
          });
        }
        window.addEventListener('online', function () {
          self._cloudSyncPaused = false;
          self._serverSaveFailures = 0;
          self.setSaveIndicator('saved', 'Online');
          if ((self._hasPendingOfflineSave || self._hasUnsavedChanges) && self.currentUser) {
            self.saveActiveProject({ immediate: true, force: true, changeAction: 'online_reconnect' });
          }
        });
        window.addEventListener('offline', function () {
          self.setSaveIndicator('offline');
        });
      }
    },

    isAdmin: function () {
      if (!this.currentUser) return false;
      var r = (this.currentUser.role || '').toLowerCase();
      return r === 'admin' || r.indexOf('admin') !== -1;
    },

    isPrimaryLogsAdmin: function () {
      if (!this.currentUser) return false;
      return String(this.currentUser.email || '').trim().toLowerCase() === 'admin@cookscape.com';
    },

    getRoleLabel: function (role) {
      var r = String(role || (this.currentUser && this.currentUser.role) || 'employee').trim().toLowerCase();
      if (r === 'admin') return 'Admin';
      if (r === 'fa') return 'FA';
      if (r === 'la') return 'LA';
      if (r === 'factory') return 'Factory';
      return 'Employee';
    },

    getAllowedViews: function () {
      var r = String((this.currentUser && this.currentUser.role) || 'employee').trim().toLowerCase();
      var views;
      if (r === 'fa') {
        views = ['home', 'plan', 'design', 'prod3d', 'boq', 'quote-history'];
      } else if (r === 'la') {
        views = ['home', 'plan', 'design', 'elev', 'prod3d', 'factory', 'boq', 'quote-history'];
      } else if (r === 'factory') {
        views = ['home', 'elev', 'prod3d', 'factory'];
      } else {
        views = ['home', 'plan', 'design', 'prod3d', 'factory', 'elev', 'boq', 'quote-history'];
      }
      if (this.isPrimaryLogsAdmin()) {
        views.push('logs');
      }
      return views;
    },

    loadCachedUser: function () {
      // On web (http/https), NEVER unlock the app UI from client-side localStorage before server /api/me confirms the signed session!
      if (!this.isOfflineLocalAllowed()) {
        this.currentUser = null;
        this.showLogin();
        return;
      }
      try {
        var localUser = { id: 'usr_local', name: 'Local Designer', role: 'admin', email: 'designer@orbixstudio.local' };
        this.setCurrentUser(localUser, Date.now() + (365 * 24 * 60 * 60 * 1000));
        this.showApp();
        this.updateUserUI();
      } catch (e) {
        this.currentUser = null;
        this.clearAuthStorage();
        this.showLogin();
      }
    },

    showApp: function () {
      var appEl = document.getElementById('app');
      var authEl = document.getElementById('authScreen');
      if (appEl) appEl.style.display = 'flex';
      if (authEl) authEl.style.display = 'none';
    },

    showLogin: function () {
      var appEl = document.getElementById('app');
      var authEl = document.getElementById('authScreen');
      if (appEl) appEl.style.display = 'none';
      if (authEl) {
        authEl.style.display = 'flex';
        var errAlert = document.getElementById('authScreenError');
        if (errAlert) errAlert.style.display = 'none';
        var idInput = document.getElementById('authIdentifier');
        if (idInput) setTimeout(function () { idInput.focus(); }, 100);
        var closeAuthBtn = document.getElementById('closeAuthScreenBtn');
        if (closeAuthBtn && (window.OrbixDesktop || (window.location && window.location.protocol === 'file:') || (this.currentUser && this.isLocalSessionValid()))) {
          closeAuthBtn.style.display = 'block';
        }
      }
    },

    logout: function () {
      var self = this;
      var finishLogout = function () {
        try {
          OrbixProjects.apiFetch('/api/logout', { method: 'POST' }).catch(function () { });
        } catch (_) { }
        self.clearAuthStorage();
        self.currentUser = null;
        self.activeProjectId = null;
        self.projects = [];
        self._saveInFlight = false;
        self._saveQueued = null;
        self._saveDebounce = null;
        self._isAwaitingHydration = false;
        self._dirtyProjectId = null;
        self._hasUnsavedChanges = false;
        self._hasPendingOfflineSave = false;
        self._cloudSyncPaused = false;
        self._isUnauthorized = false;
        if (window.OrbixLogs && typeof window.OrbixLogs.reset === 'function') {
          window.OrbixLogs.reset();
        }
        var logsTab = document.getElementById('vtab-logs');
        if (logsTab) {
          logsTab.style.display = 'none';
          logsTab.setAttribute('hidden', '');
        }
        if (window.OrbixUI) {
          if (window.OrbixUI._autoSaveTimer) {
            clearTimeout(window.OrbixUI._autoSaveTimer);
            window.OrbixUI._autoSaveTimer = null;
          }
          window.OrbixUI._lastRendered3DProjId = null;
          window.OrbixUI._3dDirty = true;
          window.OrbixUI._structureDirty = true;
          if (typeof window.OrbixUI.resetProject === 'function') {
            window.OrbixUI.resetProject('New Project', { skipAutoSave: true, skipLocalSave: true });
          }
        }
        if (window.S) {
          window.S.units = [];
          window.S.active = 0;
          if (typeof renderRail === 'function') renderRail();
          if (typeof buildScene === 'function') buildScene();
        }
        self.closeModal('userModal');
        self.closeModal('loginModal');
        self.closeModal('editUserModal');
        self.showLogin();
        if (OrbixRouter) {
          OrbixRouter.updateUrl('login', false);
        }
        if (typeof showToast === 'function') {
          showToast('Logged out of session.');
        }
      };

      // Flush any unsaved or debounced edits to PostgreSQL BEFORE invalidating the session cookie!
      try {
        if (window.OrbixUI && window.OrbixUI._autoSaveTimer) {
          clearTimeout(window.OrbixUI._autoSaveTimer);
          window.OrbixUI._autoSaveTimer = null;
          this.markProjectDirty(this.activeProjectId);
        }
        if (this.currentUser && this.activeProjectId && (this._hasUnsavedChanges || this._saveDebounce || this._hasPendingOfflineSave)) {
          var flushPromise = this.flushImmediateSave({ awaitSync: true });
          if (flushPromise && typeof flushPromise.then === 'function') {
            var timedOut = false;
            var timerPromise = new Promise(function (resolve) {
              setTimeout(function () { timedOut = true; resolve(); }, 1500);
            });
            Promise.race([flushPromise, timerPromise]).then(finishLogout, finishLogout);
            return;
          }
        }
      } catch (_) { }
      finishLogout();
    },

    setCurrentUser: function (user, expiresAt) {
      this.currentUser = user;
      this.activeProjectId = null; // Always clear active project on account switch!
      var sessionExpiry = expiresAt || (Date.now() + this.SESSION_TTL_MS);
      try {
        localStorage.setItem('orbix_current_user', JSON.stringify(user));
        localStorage.setItem('orbix_session_expires_at', String(sessionExpiry));
        localStorage.removeItem('orbix-project');
        localStorage.removeItem('orbix_active_project_id');
        localStorage.removeItem('cupboard-cad');
      } catch (e) { }

      // Lightweight workspace reset on login (avoid synchronous 3D/BOQ rebuild while landing on Home)
      if (window.S) {
        window.S.units = [];
        window.S.active = 0;
        if (typeof renderRail === 'function') renderRail();
      }
      if (window.OrbixUI) {
        window.OrbixUI._3dDirty = true;
        window.OrbixUI._boqDirty = true;
      }

      this._cloudSyncPaused = false;
      this._isUnauthorized = false;
      this.showApp();
      this.updateUserUI();
      this.applyRolePermissions();

      // Always navigate to home page immediately on login so dashboard appears without waiting
      if (root.OrbixRouter) {
        root.OrbixRouter.navigateTo('home', true);
      } else if (typeof window.setView === 'function') {
        window.setView('home');
      }

      var self = this;
      this.fetchProjects(function () {
        if (self.projects && self.projects.length > 0) {
          var userActiveKey = 'orbix_active_proj_' + user.id;
          var savedId = null;
          try { savedId = localStorage.getItem(userActiveKey); } catch (e) { }
          var toOpen = self.projects.find(function (p) { return p.id === savedId; }) || self.projects[0];
          self._pendingAutoOpenProjectId = toOpen ? toOpen.id : null;
        }
      });

      if (typeof showToast === 'function') {
        var roleName = this.isAdmin() ? 'Admin' : 'Employee';
        showToast('Active account: ' + user.name + ' (' + roleName + ')');
      }
    },

    guardViews: function () {
      var self = this;
      var checkAndGuard = function () {
        if (typeof window.setView === 'function' && !window.setView._isGuarded) {
          var origSetView = window.setView;
          window.setView = function (v) {
            var allowedViews = self.getAllowedViews();
            if (allowedViews.indexOf(v) === -1) {
              origSetView('home');
              if (root.OrbixRouter) root.OrbixRouter.updateUrl('home', true);
              return;
            }
            origSetView(v);
          };
          window.setView._isGuarded = true;
        }
      };
      checkAndGuard();
      setTimeout(checkAndGuard, 1000);
    },

    applyRolePermissions: function () {
      var isAdm = this.isAdmin();
      if (document.body && document.body.classList) {
        document.body.classList.toggle('role-employee', !isAdm);
        document.body.classList.toggle('role-admin', isAdm);
      }
      var userModalEl = document.getElementById('userModal');
      if (userModalEl) {
        userModalEl.classList.toggle('role-employee', !isAdm);
        userModalEl.classList.toggle('role-admin', isAdm);
      }
      // Pages visible for all users: Home, Floor Plan (2D), 3D Studio, 2D Drawings (A4), Pricing, Quote History
      // Logs tab is strictly visible ONLY for admin@cookscape.com
      var allowedViews = this.getAllowedViews();

      // 1. Control visibility of top navigation tabs
      var navTabs = document.querySelectorAll('.topbar .views .vtab');
      navTabs.forEach(function (tab) {
        var v = tab.getAttribute('data-view');
        if (allowedViews.indexOf(v) !== -1) {
          tab.style.display = '';
          tab.removeAttribute('hidden');
        } else {
          tab.style.display = 'none';
          tab.setAttribute('hidden', '');
        }
      });

      // 2. If currently on an unauthorized view, redirect to home
      var activeTab = document.querySelector('.topbar .views .vtab.is-on');
      var activeView = activeTab ? activeTab.getAttribute('data-view') : 'home';
      if (allowedViews.indexOf(activeView) === -1) {
        if (typeof window.setView === 'function') {
          window.setView('home');
        }
      }

      // 3. Update topbar compact user avatar icon + role pill AND nearby quick popover menu
      var avatarEl = document.getElementById('userAvatarBtn');
      if (avatarEl && this.currentUser) {
        var roleLabel = this.getRoleLabel(this.currentUser.role);
        var roleClass = isAdm ? 'badge-admin' : 'badge-employee';
        var initials = this.currentUser.avatar || String(this.currentUser.name || 'US').trim().substring(0, 2).toUpperCase();
        avatarEl.innerHTML = '<span class="u-avatar ' + (isAdm ? 'is-admin-avatar' : '') + '">' +
          escHtml(initials) + '</span>' +
          '<span class="u-role-pill ' + roleClass + '">' + roleLabel + '</span>' +
          '<svg class="u-chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>';
        avatarEl.title = (this.currentUser.name || 'User') + ' (' + roleLabel + ') — Account & Logout';

        var uqAv = document.getElementById('uqAvatar');
        var uqNm = document.getElementById('uqName');
        var uqRb = document.getElementById('uqRoleBadge');
        var uqDs = document.getElementById('uqDesig');
        var uqEm = document.getElementById('uqEmail');
        var uqPrLbl = document.getElementById('uqProfileLabel');
        if (uqAv) {
          uqAv.textContent = initials;
          uqAv.className = 'u-avatar big ' + (isAdm ? 'is-admin-avatar' : '');
        }
        if (uqNm) uqNm.textContent = this.currentUser.name || 'Cookscape User';
        if (uqRb) {
          uqRb.textContent = roleLabel;
          uqRb.className = 'u-role-pill ' + roleClass;
        }
        if (uqDs) uqDs.textContent = this.currentUser.designation || (isAdm ? 'System Administrator' : 'Floor Architect / FA');
        if (uqEm) uqEm.textContent = this.currentUser.email || '';
        if (uqPrLbl) uqPrLbl.textContent = isAdm ? 'Profile & Team Settings' : 'My Profile';
      }
      if (typeof this._updateNavScrollArrows === 'function') {
        setTimeout(function () { OrbixProjects._updateNavScrollArrows(); }, 40);
      }

      // 4. Update Current User Card in Modal
      var modalName = document.getElementById('curUserName');
      if (modalName) modalName.textContent = this.currentUser ? this.currentUser.name : '';
      var modalEmail = document.getElementById('curUserEmail');
      if (modalEmail) modalEmail.textContent = this.currentUser ? this.currentUser.email : '';
      var modalRole = document.getElementById('curUserRole');
      if (modalRole) modalRole.textContent = (this.currentUser ? (this.currentUser.designation || this.currentUser.role) : '') + ' • ' + (this.currentUser ? this.currentUser.company : '');
      var modalBadge = document.getElementById('curUserBadge');
      if (modalBadge) {
        var roleLbl = this.getRoleLabel(this.currentUser && this.currentUser.role);
        modalBadge.textContent = isAdm ? 'Admin (Full Access)' : roleLbl;
        modalBadge.className = 'role-badge ' + (isAdm ? 'admin' : 'employee');
      }

      // 5. Show/hide Admin employee creation box and Team Profiles section in Modal
      var adminBox = document.getElementById('adminCreateEmpBox');
      if (adminBox) {
        adminBox.style.display = isAdm ? 'block' : 'none';
      }
      var adminTeamSec = document.getElementById('adminTeamProfilesSection');
      if (adminTeamSec) {
        adminTeamSec.style.display = isAdm ? 'block' : 'none';
      }
      var modalTitle = document.querySelector('#userModal .modal-title');
      var modalSub = document.querySelector('#userModal .modal-sub');
      if (modalTitle) {
        modalTitle.textContent = isAdm ? 'User Profile & Workspace' : 'User Profile';
      }
      if (modalSub) {
        modalSub.textContent = isAdm ? 'Switch user profile or manage modular studio team' : 'Your active account details and session';
      }

      // 6. Project Dashboard description
      var pSecDesc = document.querySelector('.psection-title-wrap p');
      if (pSecDesc) {
        if (isAdm) {
          pSecDesc.textContent = 'Admin Workspace — Full access to all projects, factory nesting, exports & production.';
        } else {
          pSecDesc.textContent = 'Employee Workspace — Your projects and projects shared with you.';
        }
      }
    },

    updateUserUI: function () {
      this.applyRolePermissions();
    },

    fetchDBStatus: function () {
      var self = this;
      OrbixProjects.apiFetch('/api/status')
        .then(function (r) { return r.json(); })
        .then(function (data) {
          self.dbStatus = data.db;
          self.renderDBStatusBadge();
        })
        .catch(function () {
          self.dbStatus = { postgres: { connected: false }, localSync: { active: true } };
          self.renderDBStatusBadge();
        });
    },

    renderDBStatusBadge: function () {
      var badge = document.getElementById('dbStatusBadge');
      if (!badge) return;
      var isPg = this.dbStatus && this.dbStatus.postgres && this.dbStatus.postgres.connected;
      if (isPg) {
        badge.className = 'db-badge is-pg';
        badge.innerHTML = '<span class="db-dot"></span> PostgreSQL Live DB';
        badge.title = 'Live connection to PostgreSQL (' + (this.dbStatus.postgres.database || 'cupboard_cad') + ')';
      } else {
        badge.className = 'db-badge is-local';
        badge.innerHTML = '<span class="db-dot"></span> Offline Local Store';
        badge.title = 'Running in offline fallback mode';
      }
    },

    fetchUsers: function (cb) {
      var self = this;

      OrbixProjects.apiFetch('/api/users')
        .then(function (r) {
          if (!r.ok) throw new Error('Unable to fetch users (status ' + r.status + ')');
          return r.json();
        })
        .then(function (data) {
          var userList = Array.isArray(data) ? data : (data && Array.isArray(data.users) ? data.users : null);
          if (Array.isArray(userList)) {
            self.users = userList.filter(function (u) {
              return u.id !== 'usr_alex' &&
                u.email !== 'dev@orbixstudio.io' &&
                u.email !== 'alex@orbixstudio.io' &&
                u.email !== 'priya@orbixstudio.io' &&
                u.email !== 'alex@modularedge.com' &&
                u.email !== 'priya@archform.in';
            });

            if (self.currentUser) {
              var cachedEmail = (self.currentUser.email || '').trim().toLowerCase();

              var matched = self.users.find(function (u) {
                return u.id === self.currentUser.id;
              });

              if (!matched && cachedEmail) {
                matched = self.users.find(function (u) {
                  return (u.email || '').trim().toLowerCase() === cachedEmail;
                });
              }

              if (matched) {
                self.currentUser = matched;

                try {
                  localStorage.setItem(
                    'orbix_current_user',
                    JSON.stringify(matched)
                  );
                } catch (e) {
                  console.warn('Unable to refresh cached user:', e);
                }
              }
            }

            self.populateBhDropdown();
            if (typeof self.updateFilterCountsAndMenus === 'function') {
              self.updateFilterCountsAndMenus();
              if (self.projects && self.projects.length) {
                self.renderProjectsList();
              }
            }
          }

          if (cb) cb();
        })
        .catch(function (err) {
          console.warn('User synchronization offline:', err.message);
          self.users = self.users || [];
          self.populateBhDropdown();
          if (typeof self.updateFilterCountsAndMenus === 'function') {
            self.updateFilterCountsAndMenus();
          }
          if (cb) cb();
        });
    },

    _mergeProjects: function (localList, remoteList) {
      var map = {};
      function normalize(p) {
        if (!p || typeof p !== 'object') return p;
        p.title = p.title || p.name || 'Untitled Project';
        p.name = p.name || p.title;
        p.owner_name = p.owner_name || p.ownerName || '';
        p.ownerName = p.ownerName || p.owner_name;
        p.owner_email = p.owner_email || p.ownerEmail || '';
        p.ownerEmail = p.ownerEmail || p.owner_email;
        p.created_by = p.created_by || p.createdBy || '';
        p.createdBy = p.createdBy || p.created_by;
        p.created_at = p.created_at || (p.createdAt ? (typeof p.createdAt.toISOString === 'function' ? p.createdAt.toISOString() : String(p.createdAt)) : '');
        p.updated_at = p.updated_at || (p.updatedAt ? (typeof p.updatedAt.toISOString === 'function' ? p.updatedAt.toISOString() : String(p.updatedAt)) : p.created_at);
        p.createdAt = p.createdAt || p.created_at;
        p.updatedAt = p.updatedAt || p.updated_at;
        p.units_count = p.units_count !== undefined ? p.units_count : (p.unitsCount ?? 0);
        p.boards_est = p.boards_est !== undefined ? p.boards_est : (p.boardsEst ?? 0);
        p.is_shared = p.is_shared !== undefined ? p.is_shared : (p.isShared ?? false);
        p.fork_count = p.fork_count !== undefined ? p.fork_count : (p.forkCount ?? 0);
        return p;
      }

      (localList || []).forEach(function (p) {
        if (p && p.id) map[p.id] = normalize(p);
      });
      (remoteList || []).forEach(function (rp) {
        if (!rp || !rp.id) return;
        normalize(rp);
        var lp = map[rp.id];
        if (!lp) {
          map[rp.id] = rp;
        } else {
          var rpIsSummary = !!(rp.data && rp.data._isSummary);
          var lpHasPlan = !!(lp.data && lp.data.plan && (lp.data.plan.plan || lp.data.plan.walls || lp.data.plan.furniture));
          var localMod = (lp.data && lp.data.plan && lp.data.plan._lastModified) || 0;
          var remoteMod = rp.updatedAt ? new Date(rp.updatedAt).getTime() : (rp.updated_at ? new Date(rp.updated_at).getTime() : 0);
          if (localMod > remoteMod && lp.data && lpHasPlan) {
            map[rp.id] = Object.assign({}, rp, {
              data: lp.data,
              units_count: lp.units_count !== undefined ? lp.units_count : rp.units_count,
              _needsVpsPush: true
            });
          } else if (rpIsSummary && lpHasPlan && remoteMod > 0 && localMod >= remoteMod) {
            map[rp.id] = Object.assign({}, rp, {
              data: Object.assign({}, lp.data, {
                details: (rp.data && rp.data.details) || (lp.data && lp.data.details) || {},
                shareNotice: (rp.data && rp.data.shareNotice !== undefined) ? rp.data.shareNotice : (lp.data && lp.data.shareNotice)
              })
            });
          } else {
            map[rp.id] = rp;
          }
        }
      });
      var result = [];
      for (var k in map) {
        if (map.hasOwnProperty(k)) result.push(map[k]);
      }
      result.sort(function (a, b) {
        var tA = a.updatedAt ? new Date(a.updatedAt).getTime() : (a.updated_at ? new Date(a.updated_at).getTime() : 0);
        var tB = b.updatedAt ? new Date(b.updatedAt).getTime() : (b.updated_at ? new Date(b.updated_at).getTime() : 0);
        return tB - tA;
      });
      return result;
    },

    updateVpsSyncStatus: function (status, text) {
      this.vpsSyncStatus = status;
      var badge = document.getElementById('vpsSyncBadge');
      if (badge) {
        var txt = badge.querySelector('.vps-text');
        badge.className = 'vps-badge ' + (status || 'connected');
        if (txt) txt.textContent = text || (status === 'connected' ? 'VPS: studio.orbixdesigns.com' : 'VPS Offline (Local Safe)');
      }
      var pill = document.getElementById('vpsStatusPill');
      if (pill) {
        pill.className = 'vsc-status-pill ' + (status || 'connected');
        pill.textContent = status === 'connected' ? 'Connected (Live Sync)' : 'Offline (Local Safe)';
      }
      var timeEl = document.getElementById('vpsLastSyncTime');
      if (timeEl && status === 'connected') {
        var d = new Date();
        timeEl.textContent = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      }
    },

    syncLocalProjectsToVPS: function () {
      var self = this;
      if (!this.projects || !this.projects.length) return;
      this.projects.forEach(function (p) {
        if (!p || !p.id || !p._needsVpsPush) return;
        OrbixProjects.apiFetch('/api/projects/' + p.id, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            data: p.data,
            units_count: p.units_count
          })
        }).then(function () {
          delete p._needsVpsPush;
          self._persistLightweightProjectList();
        }).catch(function () { });
      });
    },

    _ensureAllProjectsLoaded: function () {
      if (this._lazyLoadComplete || !this._lazyLoadingMore) return;
      this._lazyImmediateRequested = true;
      if (this._lazyBatchTimer) {
        clearTimeout(this._lazyBatchTimer);
        this._lazyBatchTimer = null;
        if (typeof this._lazyNextStep === 'function') {
          var fn = this._lazyNextStep;
          this._lazyNextStep = null;
          fn();
        }
      }
    },

    _lazyLoadRemainingProjects: function (fetchSeq, startOffset, seenRemoteIds) {
      var self = this;
      if (fetchSeq !== this._lazyFetchSeq) return;
      var roleParam = this.isAdmin() ? 'admin' : 'employee';
      var batchSize = 40;

      var runBatch = function (offset) {
        if (fetchSeq !== self._lazyFetchSeq) return;
        var batchUrl = '/api/projects?limit=' + batchSize +
          '&offset=' + offset +
          '&userId=' + encodeURIComponent(self.currentUser.id) +
          '&userRole=' + encodeURIComponent(roleParam);

        OrbixProjects.apiFetch(batchUrl)
          .then(function (r) {
            if (!r.ok) throw new Error('Lazy batch failed (' + r.status + ')');
            return r.json();
          })
          .then(function (data) {
            if (fetchSeq !== self._lazyFetchSeq) return;
            var batch = Array.isArray(data) ? data : (data && Array.isArray(data.projects) ? data.projects : []);
            batch.forEach(function (p) { if (p && p.id) seenRemoteIds[String(p.id)] = true; });

            if (data && typeof data.total === 'number') {
              self._serverTotalCount = data.total;
            }
            if (batch.length > 0) {
              self.projects = self._mergeProjects(self.projects || [], batch);
            }

            var hasMore = !!(data && data.hasMore && batch.length > 0);
            if (hasMore) {
              self.renderProjectsList();
              var nextOffset = offset + batch.length;
              var nextFn = function () { runBatch(nextOffset); };
              if (self._lazyImmediateRequested) {
                nextFn();
              } else {
                self._lazyNextStep = nextFn;
                self._lazyBatchTimer = setTimeout(function () {
                  self._lazyBatchTimer = null;
                  self._lazyNextStep = null;
                  nextFn();
                }, 70);
              }
            } else {
              // All remote pages loaded: prune stale locally-cached projects that were deleted remotely (keep unsynced drafts)
              if (Object.keys(seenRemoteIds).length > 0 || self._serverTotalCount === 0) {
                self.projects = (self.projects || []).filter(function (p) {
                  return p && (seenRemoteIds[String(p.id)] || p._needsVpsPush);
                });
              }
              self._lazyLoadComplete = true;
              self._lazyLoadingMore = false;
              self._lazyImmediateRequested = false;
              self._serverTotalCount = self.projects.length;
              self._persistLightweightProjectList();
              self.renderProjectsList();
              self.renderSharedCopyAlert();
              self.syncLocalProjectsToVPS();
            }
          })
          .catch(function (err) {
            if (fetchSeq !== self._lazyFetchSeq) return;
            console.warn('[OrbixProjects] Background lazy batch stopped:', err && err.message ? err.message : err);
            self._lazyLoadComplete = true;
            self._lazyLoadingMore = false;
            self._lazyImmediateRequested = false;
            self.renderProjectsList();
          });
      };

      var startFn = function () { runBatch(startOffset); };
      if (this._lazyImmediateRequested) {
        startFn();
      } else {
        this._lazyNextStep = startFn;
        this._lazyBatchTimer = setTimeout(function () {
          self._lazyBatchTimer = null;
          self._lazyNextStep = null;
          startFn();
        }, 80);
      }
    },

    fetchProjects: function (cb) {
      var self = this;
      if (!this.currentUser) {
        try {
          var savedUser = JSON.parse(localStorage.getItem('orbix_current_user'));
          if (savedUser && savedUser.id) {
            self.currentUser = savedUser;
          }
        } catch (e) { }
        if (!this.currentUser) {
          self.projects = [];
          self._serverTotalCount = 0;
          self._lazyLoadComplete = true;
          self._lazyLoadingMore = false;
          self.renderProjectsList();
          if (cb) cb();
          return;
        }
      }

      var fetchSeq = ++this._lazyFetchSeq;
      if (this._lazyBatchTimer) {
        clearTimeout(this._lazyBatchTimer);
        this._lazyBatchTimer = null;
      }
      this._lazyNextStep = null;
      this._lazyImmediateRequested = false;

      var roleParam = this.isAdmin() ? 'admin' : 'employee';
      var firstBatchSize = this.pageSize || 5;
      var url = '/api/projects?limit=' + firstBatchSize +
        '&offset=0' +
        '&userId=' + encodeURIComponent(this.currentUser.id) +
        '&userRole=' + encodeURIComponent(roleParam);

      var listContainer = document.getElementById('projectsGrid');
      var uId = self.currentUser ? self.currentUser.id : 'anon';
      var localKey = 'orbix_local_projects_' + uId;

      // 1. Instant local load: ensures user NEVER experiences vanishing projects on refresh or hard refresh!
      try {
        var localSaved = localStorage.getItem(localKey);
        if (localSaved) {
          var parsed = JSON.parse(localSaved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            self.projects = parsed;
            self.renderProjectsList();
            self.renderSharedCopyAlert();
          }
        }
      } catch (e) { }

      if (listContainer && (!self.projects || !self.projects.length)) {
        listContainer.innerHTML = '<div class="proj-loading">Loading projects...</div>';
      }

      // 2. Fast First-Paint Lazy Load: fetch ONLY the newest 5 lightweight summaries first (~2 KB),
      // render Page 1 immediately, then lazily stream remaining pages in the background!
      this._lazyLoadComplete = false;
      this._lazyLoadingMore = true;

      OrbixProjects.apiFetch(url)
        .then(function (r) {
          if (!r.ok) throw new Error('Failed to fetch projects (status ' + r.status + ')');
          return r.json();
        })
        .then(function (data) {
          if (fetchSeq !== self._lazyFetchSeq) return;
          var remoteList = Array.isArray(data) ? data : (data && Array.isArray(data.projects) ? data.projects : []);
          var seenRemoteIds = {};
          remoteList.forEach(function (p) { if (p && p.id) seenRemoteIds[String(p.id)] = true; });

          if (data && typeof data.total === 'number') {
            self._serverTotalCount = data.total;
          } else {
            self._serverTotalCount = remoteList.length;
          }

          self.projects = self._mergeProjects(self.projects || [], remoteList);

          var hasMore = !!(data && data.hasMore && remoteList.length > 0);
          if (!hasMore) {
            self.projects = (self.projects || []).filter(function (p) {
              return p && (seenRemoteIds[String(p.id)] || p._needsVpsPush);
            });
            self._lazyLoadComplete = true;
            self._lazyLoadingMore = false;
            self._serverTotalCount = self.projects.length;
            self._persistLightweightProjectList();
            self.syncLocalProjectsToVPS();
          }

          self.renderProjectsList();
          self.renderSharedCopyAlert();
          self.updateVpsSyncStatus('connected', 'Synced with VPS');

          if (cb) cb();

          if (hasMore) {
            self._lazyLoadRemainingProjects(fetchSeq, remoteList.length, seenRemoteIds);
          }
        })
        .catch(function (err) {
          if (fetchSeq !== self._lazyFetchSeq) return;
          console.warn('[OrbixProjects] Projects API offline or VPS unreachable:', err.message);
          self._lazyLoadComplete = true;
          self._lazyLoadingMore = false;
          self.renderProjectsList();
          self.renderSharedCopyAlert();
          self.updateVpsSyncStatus('offline', 'VPS Offline (Local Safe)');
          if (cb) cb();
        });
    },

    renderSharedCopyAlert: function () {
      var container = document.getElementById('sharedCopyAlertContainer');
      if (!container) return;

      if (!this.projects || !this.projects.length) {
        container.innerHTML = '';
        return;
      }

      var self = this;
      var pending = this.projects.filter(function (p) {
        var sn = p.shareNotice || (p.data && p.data.shareNotice);
        if (!sn) return false;
        var noticeKey = sn.noticeId || ('sn_' + p.id);
        try {
          var dismissed = localStorage.getItem('orbix_dismissed_share_' + noticeKey);
          if (dismissed === 'true') return false;
        } catch (e) { }
        return true;
      });

      if (!pending.length) {
        container.innerHTML = '';
        return;
      }

      var project = pending[0];
      var sn = project.shareNotice || project.data.shareNotice;
      var noticeKey = sn.noticeId || ('sn_' + project.id);
      var sharedByName = sn.sharedByName || project.owner_name || 'A Colleague';
      var sharedByDesig = sn.sharedByDesignation || 'Modular Designer';
      var projectTitle = sn.originalTitle || project.title;

      container.innerHTML = '<div class="shared-copy-alert-banner" id="sharedAlert_' + escHtml(noticeKey) + '">' +
        '<div class="sca-left">' +
        '<div class="sca-icon">⑂</div>' +
        '<div class="sca-content">' +
        '<div class="sca-title">' + escHtml(sharedByName) + ' (' + escHtml(sharedByDesig) + ') has shared their project copy with you</div>' +
        '<div class="sca-desc">Project: "<strong>' + escHtml(projectTitle) + '</strong>". An isolated duplicate has been added to your projects.</div>' +
        '</div>' +
        '</div>' +
        '<div class="sca-actions">' +
        '<button type="button" class="btn primary small sca-open-btn" data-pid="' + escHtml(project.id) + '">Open Project</button>' +
        '<button type="button" class="btn small sca-cancel-btn" data-nid="' + escHtml(noticeKey) + '">Cancel</button>' +
        '</div>' +
        '</div>';

      var cancelBtn = container.querySelector('.sca-cancel-btn');
      if (cancelBtn) {
        cancelBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          var nid = this.getAttribute('data-nid');
          try {
            localStorage.setItem('orbix_dismissed_share_' + nid, 'true');
          } catch (err) { }
          container.innerHTML = '';
        });
      }

      var openBtn = container.querySelector('.sca-open-btn');
      if (openBtn) {
        openBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          var pid = this.getAttribute('data-pid');
          self.openProject(pid, true);
        });
      }
    },

    _isProjectOwner: function (p) {
      if (!p || !this.currentUser) return false;
      var curId = String(this.currentUser.id || '').trim();
      var curEmail = String(this.currentUser.email || '').trim().toLowerCase();
      var pCreatedBy = String(p.created_by || p.createdBy || '').trim();
      var pOwnerEmail = String(p.owner_email || p.ownerEmail || '').trim().toLowerCase();
      if (curId && pCreatedBy && pCreatedBy === curId) return true;
      if (curEmail && pOwnerEmail && pOwnerEmail === curEmail) return true;
      return false;
    },

    _isProjectSharedWithMe: function (p) {
      if (!p) return false;
      var isOwn = this._isProjectOwner(p);
      var hasShareNotice = !!(p.shareNotice || (p.data && p.data.shareNotice));
      var isSharedFlag = !!(p.is_shared || p.isShared);
      return (isSharedFlag && !isOwn) || (isOwn && hasShareNotice);
    },

    _isMyProject: function (p) {
      if (!p) return false;
      var isOwn = this._isProjectOwner(p);
      var hasShareNotice = !!(p.shareNotice || (p.data && p.data.shareNotice));
      return isOwn && !hasShareNotice;
    },

    _getProjectBh: function (p) {
      if (!p) return '';
      var details = (p.data && p.data.details) ? p.data.details : {};
      return String(p.bh_name || p.bhName || details.bhName || details.designerName || '').trim();
    },

    _getProjectCreatorInfo: function (p) {
      var isOwn = this._isProjectOwner(p);
      var rawId = String((p && (p.created_by || p.createdBy)) || '').trim();
      var rawEmail = String((p && (p.owner_email || p.ownerEmail)) || '').trim().toLowerCase();
      var rawName = String((p && (p.owner_name || p.ownerName)) || '').trim();
      var matchedUser = null;

      if (this.users && this.users.length) {
        if (rawId) {
          matchedUser = this.users.find(function (u) { return u && String(u.id) === rawId; }) || null;
        }
        if (!matchedUser && rawEmail) {
          matchedUser = this.users.find(function (u) {
            return u && String(u.email || '').trim().toLowerCase() === rawEmail;
          }) || null;
        }
        if (!matchedUser && rawName) {
          var lowerRaw = rawName.toLowerCase();
          matchedUser = this.users.find(function (u) {
            return u && String(u.name || '').trim().toLowerCase() === lowerRaw;
          }) || null;
        }
      }
      if (!matchedUser && isOwn && this.currentUser) {
        matchedUser = this.currentUser;
      }

      var displayName = (matchedUser && matchedUser.name) || rawName || (isOwn && this.currentUser ? this.currentUser.name : '') || rawEmail || 'Cookscape Designer';
      var key = (matchedUser && matchedUser.id)
        ? ('id:' + String(matchedUser.id))
        : (rawId ? ('id:' + rawId) : (rawEmail ? ('email:' + rawEmail) : ('name:' + displayName.toLowerCase())));

      return {
        key: key,
        name: displayName,
        email: (matchedUser && matchedUser.email) || rawEmail || '',
        isMe: isOwn
      };
    },

    _matchesProjectFilters: function (p, opts) {
      opts = opts || {};
      var scope = opts.ignoreScope ? 'all' : (this.filter || 'all');
      if (scope === 'mine' && !this._isMyProject(p)) return false;
      if (scope === 'shared' && !this._isProjectSharedWithMe(p)) return false;

      if (!opts.ignoreBh && this.bhFilter) {
        var bhVal = this._getProjectBh(p);
        if (this.bhFilter === '__unassigned__') {
          if (bhVal) return false;
        } else if (bhVal.toLowerCase() !== this.bhFilter.toLowerCase()) {
          return false;
        }
      }

      if (!opts.ignoreCreator && this.creatorFilter) {
        var creator = this._getProjectCreatorInfo(p);
        if (creator.key !== this.creatorFilter) return false;
      }

      var q = opts.ignoreSearch ? '' : String(this.searchQuery || '').trim().toLowerCase();
      if (q) {
        var details = (p.data && p.data.details) ? p.data.details : {};
        var creatorInfo = this._getProjectCreatorInfo(p);
        var rawHay = [
          p.id,
          p.title,
          p.name,
          p.client,
          details.clientName,
          p.owner_name,
          p.ownerName,
          p.owner_email,
          p.ownerEmail,
          creatorInfo.name,
          creatorInfo.email,
          this._getProjectBh(p),
          p.cp_code,
          p.cpCode,
          details.cpCode,
          details.quoteId,
          p.location,
          details.location,
          details.siteAddress,
          p.contact_number,
          p.contactNumber,
          details.contactNumber,
          details.phone,
          p.status,
          p.type
        ].filter(Boolean).join(' ').toLowerCase();
        var haySpaced = rawHay.replace(/[^a-z0-9]+/g, ' ');
        var hayCompact = rawHay.replace(/[^a-z0-9]+/g, '');
        var tokens = q.split(/\s+/).filter(Boolean);
        for (var ti = 0; ti < tokens.length; ti++) {
          var tok = tokens[ti];
          var tokClean = tok.replace(/[^a-z0-9]+/g, '');
          var matchedTok = rawHay.indexOf(tok) !== -1 ||
            haySpaced.indexOf(tok) !== -1 ||
            (tokClean && (haySpaced.indexOf(tokClean) !== -1 || hayCompact.indexOf(tokClean) !== -1));
          if (!matchedTok) return false;
        }
      }

      return true;
    },

    _getFilteredProjects: function () {
      var self = this;
      var list = Array.isArray(this.projects) ? this.projects : [];
      return list.filter(function (p) {
        return self._matchesProjectFilters(p);
      });
    },

    _closeProjectFilterMenus: function () {
      var pairs = [
        ['bhFilterMenu', 'bhFilterBtn'],
        ['userFilterMenu', 'userFilterBtn']
      ];
      pairs.forEach(function (pair) {
        var menu = document.getElementById(pair[0]);
        var btn = document.getElementById(pair[1]);
        if (menu) menu.hidden = true;
        if (btn) {
          btn.classList.remove('is-open');
          btn.setAttribute('aria-expanded', 'false');
        }
      });
    },

    clearProjectFilters: function (resetScope) {
      this.bhFilter = '';
      this.creatorFilter = '';
      this.searchQuery = '';
      this.currentPage = 1;
      var searchInput = document.getElementById('projectSearchInput');
      if (searchInput) searchInput.value = '';
      var searchClearBtn = document.getElementById('projectSearchClearBtn');
      if (searchClearBtn) searchClearBtn.hidden = true;
      var bhSearch = document.getElementById('bhFilterSearch');
      if (bhSearch) bhSearch.value = '';
      var userSearch = document.getElementById('userFilterSearch');
      if (userSearch) userSearch.value = '';
      if (resetScope) {
        this.filter = 'all';
        document.querySelectorAll('.pfilter-btn').forEach(function (b) {
          b.classList.toggle('is-active', b.getAttribute('data-filter') === 'all');
        });
      }
      this._closeProjectFilterMenus();
      this.renderProjectsList();
    },

    _renderFilterDropdownList: function (listEl, items, selectedVal, allLabel, allCount, onSelect, filterTerm) {
      if (!listEl) return;
      var q = String(filterTerm || '').trim().toLowerCase();
      var html = '';
      if (!q) {
        html += '<button type="button" class="pdropdown-item' + (!selectedVal ? ' is-selected' : '') + '" data-val="">' +
          '<span class="pdropdown-item-name">' + escHtml(allLabel) + '</span>' +
          '<span class="pdropdown-item-cnt">' + allCount + '</span>' +
          '</button>';
      }
      var shown = 0;
      items.forEach(function (item) {
        if (q && item.label.toLowerCase().indexOf(q) === -1) return;
        shown++;
        var isSel = selectedVal && String(selectedVal).toLowerCase() === String(item.value).toLowerCase();
        html += '<button type="button" class="pdropdown-item' + (isSel ? ' is-selected' : '') + '" data-val="' + escHtml(item.value) + '">' +
          '<span class="pdropdown-item-name">' + escHtml(item.label) + '</span>' +
          '<span class="pdropdown-item-cnt">' + item.count + '</span>' +
          '</button>';
      });
      if (!shown && q) {
        html = '<div class="pdropdown-empty">No matches for "' + escHtml(filterTerm) + '"</div>';
      }
      listEl.innerHTML = html;
      listEl.querySelectorAll('.pdropdown-item').forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          onSelect(btn.getAttribute('data-val') || '');
        });
      });
    },

    updateFilterCountsAndMenus: function () {
      var self = this;
      var allList = Array.isArray(this.projects) ? this.projects : [];

      // 1. Update All / My / Shared counts (reflecting active BH, User, and Search filters)
      var cAll = 0, cMine = 0, cShared = 0;
      allList.forEach(function (p) {
        if (!self._matchesProjectFilters(p, { ignoreScope: true })) return;
        cAll++;
        if (self._isMyProject(p)) cMine++;
        if (self._isProjectSharedWithMe(p)) cShared++;
      });
      var cntAllEl = document.querySelector('[data-filter-count="all"]');
      var cntMineEl = document.querySelector('[data-filter-count="mine"]');
      var cntSharedEl = document.querySelector('[data-filter-count="shared"]');
      if (cntAllEl) cntAllEl.textContent = String(cAll);
      if (cntMineEl) cntMineEl.textContent = String(cMine);
      if (cntSharedEl) cntSharedEl.textContent = String(cShared);

      // 2. Build BH options (from projects matching current scope + creator + search)
      var bhMap = {};
      var bhTotal = 0;
      var unassignedCount = 0;
      allList.forEach(function (p) {
        if (!self._matchesProjectFilters(p, { ignoreBh: true })) return;
        bhTotal++;
        var bh = self._getProjectBh(p);
        if (!bh) {
          unassignedCount++;
          return;
        }
        var k = bh.toLowerCase();
        if (!bhMap[k]) bhMap[k] = { value: bh, label: bh, count: 0 };
        bhMap[k].count++;
      });
      // Ensure known Business Head users appear even if count is 0 in current scope
      if (typeof this.getBusinessHeadUsers === 'function') {
        this.getBusinessHeadUsers().forEach(function (bhUser) {
          var nm = String(bhUser && bhUser.name || '').trim();
          if (!nm) return;
          var k = nm.toLowerCase();
          if (!bhMap[k]) bhMap[k] = { value: nm, label: nm, count: 0 };
        });
      }
      var bhItems = Object.keys(bhMap).map(function (k) { return bhMap[k]; }).sort(function (a, b) {
        if (b.count !== a.count) return b.count - a.count;
        return a.label.localeCompare(b.label);
      });
      if (unassignedCount > 0) {
        bhItems.push({ value: '__unassigned__', label: 'Unassigned BH', count: unassignedCount });
      }
      this._bhFilterItems = bhItems;
      this._bhFilterTotal = bhTotal;

      // 3. Build Creator / User options (from projects matching current scope + BH + search)
      var userMap = {};
      var userTotal = 0;
      allList.forEach(function (p) {
        if (!self._matchesProjectFilters(p, { ignoreCreator: true })) return;
        userTotal++;
        var info = self._getProjectCreatorInfo(p);
        if (!userMap[info.key]) {
          userMap[info.key] = {
            value: info.key,
            label: info.isMe ? (info.name + ' (You)') : info.name,
            rawName: info.name,
            count: 0,
            isMe: info.isMe
          };
        }
        userMap[info.key].count++;
      });
      var userItems = Object.keys(userMap).map(function (k) { return userMap[k]; }).sort(function (a, b) {
        if (a.isMe && !b.isMe) return -1;
        if (!a.isMe && b.isMe) return 1;
        if (b.count !== a.count) return b.count - a.count;
        return a.label.localeCompare(b.label);
      });
      this._userFilterItems = userItems;
      this._userFilterTotal = userTotal;

      // 4. Update BH & User button labels + clear buttons
      var bhBtn = document.getElementById('bhFilterBtn');
      var bhLbl = document.getElementById('bhFilterLabel');
      var bhClr = document.getElementById('bhFilterClear');
      if (bhLbl && bhBtn) {
        if (this.bhFilter) {
          var bhDisp = this.bhFilter === '__unassigned__' ? 'Unassigned' : this.bhFilter;
          bhLbl.textContent = 'BH: ' + bhDisp;
          bhBtn.classList.add('is-filtered');
          if (bhClr) bhClr.hidden = false;
        } else {
          bhLbl.textContent = 'Filter by BH';
          bhBtn.classList.remove('is-filtered');
          if (bhClr) bhClr.hidden = true;
        }
      }

      var userBtn = document.getElementById('userFilterBtn');
      var userLbl = document.getElementById('userFilterLabel');
      var userClr = document.getElementById('userFilterClear');
      if (userLbl && userBtn) {
        if (this.creatorFilter) {
          var foundUser = userItems.find(function (x) { return x.value === self.creatorFilter; });
          if (!foundUser) {
            for (var pi = 0; pi < allList.length; pi++) {
              var ci = self._getProjectCreatorInfo(allList[pi]);
              if (ci.key === self.creatorFilter) {
                foundUser = { rawName: ci.name };
                break;
              }
            }
          }
          var uDisp = foundUser ? foundUser.rawName : 'Selected User';
          userLbl.textContent = 'User: ' + uDisp;
          userBtn.classList.add('is-filtered');
          if (userClr) userClr.hidden = false;
        } else {
          userLbl.textContent = 'Filter by User';
          userBtn.classList.remove('is-filtered');
          if (userClr) userClr.hidden = true;
        }
      }

      var resetBtn = document.getElementById('clearProjectFiltersBtn');
      if (resetBtn) {
        resetBtn.hidden = !(this.bhFilter || this.creatorFilter || this.searchQuery);
      }

      // 5. Render dropdown lists
      var bhSearchVal = (document.getElementById('bhFilterSearch') || {}).value || '';
      this._renderFilterDropdownList(
        document.getElementById('bhFilterList'),
        bhItems,
        this.bhFilter,
        'All BHs',
        bhTotal,
        function (val) {
          self.bhFilter = val;
          self.currentPage = 1;
          self._ensureAllProjectsLoaded();
          self._closeProjectFilterMenus();
          self.renderProjectsList();
        },
        bhSearchVal
      );

      var userSearchVal = (document.getElementById('userFilterSearch') || {}).value || '';
      this._renderFilterDropdownList(
        document.getElementById('userFilterList'),
        userItems,
        this.creatorFilter,
        'All Users',
        userTotal,
        function (val) {
          self.creatorFilter = val;
          self.currentPage = 1;
          self._ensureAllProjectsLoaded();
          self._closeProjectFilterMenus();
          self.renderProjectsList();
        },
        userSearchVal
      );
    },

    goToPage: function (pageNum) {
      var target = Math.max(1, parseInt(pageNum, 10) || 1);
      if (target > 1) {
        this._ensureAllProjectsLoaded();
      }
      this.currentPage = target;
      this.renderProjectsList();
      var sec = document.getElementById('homeProjectsSection');
      if (sec && typeof sec.getBoundingClientRect === 'function') {
        var rect = sec.getBoundingClientRect();
        if (rect.top < 0 && typeof sec.scrollIntoView === 'function') {
          sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    },

    _observeLazyCards: function (container) {
      if (!container) return;
      var cards = container.querySelectorAll('.proj-card');
      if (!cards || !cards.length) return;
      if (this._cardObserver && typeof this._cardObserver.disconnect === 'function') {
        try { this._cardObserver.disconnect(); } catch (_) { }
      }
      if (typeof IntersectionObserver !== 'function') {
        cards.forEach(function (c) {
          c.classList.remove('is-lazy-enter');
          c.classList.add('is-lazy-visible');
        });
        return;
      }
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.remove('is-lazy-enter');
            entry.target.classList.add('is-lazy-visible');
            observer.unobserve(entry.target);
          }
        });
      }, { rootMargin: '120px 0px', threshold: 0.01 });
      this._cardObserver = observer;
      cards.forEach(function (c) { observer.observe(c); });
    },

    prefetchProject: function (id) {
      var self = this;
      if (!id || this.vpsSyncStatus === 'offline') return;
      if (typeof navigator !== 'undefined' && navigator.connection && navigator.connection.saveData) return;
      var sid = String(id);
      var cached = this._prefetchCache && this._prefetchCache[sid];
      if (cached && (Date.now() - cached.fetchedAt) < 30000) return;
      if (this._prefetchInFlightId) return;

      this._prefetchInFlightId = sid;
      OrbixProjects.apiFetch('/api/projects/' + encodeURIComponent(sid), { timeoutMs: 8000 })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (data) {
          var liveProj = (data && (data.project || (data.id && data))) || null;
          if (!liveProj) return;
          self._prefetchCache = self._prefetchCache || {};
          var keys = Object.keys(self._prefetchCache);
          if (keys.length >= 2) {
            keys.sort(function (a, b) {
              return (self._prefetchCache[a].fetchedAt || 0) - (self._prefetchCache[b].fetchedAt || 0);
            });
            delete self._prefetchCache[keys[0]];
          }
          self._prefetchCache[sid] = { project: liveProj, fetchedAt: Date.now() };
        })
        .catch(function () { })
        .then(function () {
          if (self._prefetchInFlightId === sid) self._prefetchInFlightId = null;
        });
    },

    renderPaginationBar: function (totalMatches, totalPages, startIdx, endIdx) {
      var self = this;
      var bar = document.getElementById('projectsPagination');
      if (!bar) return;

      if (!totalMatches || totalMatches <= 0) {
        bar.hidden = true;
        bar.innerHTML = '';
        return;
      }

      bar.hidden = false;
      var cur = this.currentPage;
      var showStart = startIdx + 1;
      var showEnd = Math.min(endIdx, totalMatches);
      var lazyHint = this._lazyLoadingMore ? '<span class="plazy-pill">Lazy loading more...</span>' : '';

      var pageItems = [];
      if (totalPages <= 7) {
        for (var p = 1; p <= totalPages; p++) pageItems.push(p);
      } else {
        pageItems.push(1);
        if (cur > 3) pageItems.push('...');
        var winStart = Math.max(2, cur - 1);
        var winEnd = Math.min(totalPages - 1, cur + 1);
        if (cur <= 3) winEnd = 4;
        if (cur >= totalPages - 2) winStart = totalPages - 3;
        for (var wp = winStart; wp <= winEnd; wp++) pageItems.push(wp);
        if (cur < totalPages - 2) pageItems.push('...');
        pageItems.push(totalPages);
      }

      var btnsHtml = '<button type="button" class="ppage-btn" data-page="' + (cur - 1) + '"' + (cur <= 1 ? ' disabled' : '') + '>&larr; Prev</button>';
      pageItems.forEach(function (item) {
        if (item === '...') {
          btnsHtml += '<span class="ppage-ellipsis">&hellip;</span>';
        } else {
          btnsHtml += '<button type="button" class="ppage-btn' + (item === cur ? ' is-active' : '') + '" data-page="' + item + '">' + item + '</button>';
        }
      });
      btnsHtml += '<button type="button" class="ppage-btn" data-page="' + (cur + 1) + '"' + (cur >= totalPages ? ' disabled' : '') + '>Next &rarr;</button>';

      bar.innerHTML = '<div class="ppage-info">Showing <strong>' + showStart + '&ndash;' + showEnd + '</strong> of <strong>' + totalMatches + '</strong> ' +
        (totalMatches === 1 ? 'project' : 'projects') + ' &middot; Page ' + cur + ' of ' + totalPages + lazyHint + '</div>' +
        '<div class="ppage-controls">' + btnsHtml + '</div>';

      bar.querySelectorAll('.ppage-btn[data-page]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (btn.disabled) return;
          self.goToPage(btn.getAttribute('data-page'));
        });
      });
    },

    renderProjectsList: function () {
      var container = document.getElementById('projectsGrid');
      if (!container) return;

      // Sync search clear button visibility
      var searchClearBtn = document.getElementById('projectSearchClearBtn');
      if (searchClearBtn) {
        searchClearBtn.hidden = !this.searchQuery;
      }

      this.updateFilterCountsAndMenus();

      var loadedTotal = Array.isArray(this.projects) ? this.projects.length : 0;
      var effectiveTotal = (this._lazyLoadingMore && typeof this._serverTotalCount === 'number' && this._serverTotalCount > loadedTotal)
        ? this._serverTotalCount
        : loadedTotal;
      var visibleProjects = this._getFilteredProjects();
      var hasAnyFilter = !!(this.bhFilter || this.creatorFilter || this.searchQuery || (this.filter && this.filter !== 'all'));

      var titleEl = document.getElementById('projectsSectionTitle');
      if (titleEl) {
        titleEl.textContent = this.filter === 'mine'
          ? 'My Projects'
          : (this.filter === 'shared' ? 'Shared with Me' : 'All Projects');
      }

      var countEl = document.getElementById('projectCountLabel');
      if (countEl) {
        if (hasAnyFilter && effectiveTotal > 0 && visibleProjects.length !== effectiveTotal) {
          countEl.textContent = visibleProjects.length + ' of ' + effectiveTotal + ' projects';
        } else {
          var badgeNum = (!hasAnyFilter && effectiveTotal > visibleProjects.length) ? effectiveTotal : visibleProjects.length;
          countEl.textContent = badgeNum + (badgeNum === 1 ? ' project' : ' projects');
        }
      }

      var rangeEl = document.getElementById('projectsRangeSummary');

      if (!visibleProjects.length) {
        var emptyMsg = 'Create your first project or launch from a pre-set catalogue design.';
        if (hasAnyFilter && loadedTotal > 0) {
          var parts = [];
          if (this.filter === 'mine') parts.push('My Projects');
          if (this.filter === 'shared') parts.push('Shared with Me');
          if (this.bhFilter) parts.push('BH: ' + (this.bhFilter === '__unassigned__' ? 'Unassigned' : this.bhFilter));
          if (this.creatorFilter) {
            var uItem = (this._userFilterItems || []).find(function (u) { return u.value === OrbixProjects.creatorFilter; });
            parts.push('User: ' + (uItem ? uItem.rawName : 'Selected'));
          }
          if (this.searchQuery) parts.push('"' + this.searchQuery + '"');
          emptyMsg = 'No projects matched ' + parts.join(' • ') + '.';
        }
        if (rangeEl) {
          rangeEl.innerHTML = this._lazyLoadingMore ? '<span class="plazy-pill">Loading more projects...</span>' : '0 matching projects';
        }
        this.renderPaginationBar(0, 1, 0, 0);
        container.innerHTML = '<div class="proj-empty">' +
          '<div class="proj-empty-icon">' +
          '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/></svg>' +
          '</div>' +
          '<h3>No projects found</h3>' +
          '<p>' + escHtml(emptyMsg) + '</p>' +
          '<div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">' +
          (hasAnyFilter && loadedTotal > 0 ? '<button class="btn big" id="emptyClearFiltersBtn" type="button">Clear All Filters</button>' : '') +
          '<button class="btn primary big" id="emptyCreateBtn">+ Create New Project</button>' +
          '</div>' +
          '</div>';

        var emptyClearBtn = document.getElementById('emptyClearFiltersBtn');
        if (emptyClearBtn) {
          emptyClearBtn.addEventListener('click', function () {
            OrbixProjects.clearProjectFilters(true);
          });
        }
        var emptyBtn = document.getElementById('emptyCreateBtn');
        if (emptyBtn) {
          emptyBtn.addEventListener('click', function () {
            OrbixProjects.openCreateModal();
          });
        }
        return;
      }

      // Pagination: 5 projects per page (mounts only 5 cards in DOM for fast paint & low memory)
      var perPage = Math.max(1, parseInt(this.pageSize, 10) || 5);
      var displayTotal = (!hasAnyFilter && effectiveTotal > visibleProjects.length) ? effectiveTotal : visibleProjects.length;
      var totalPages = Math.max(1, Math.ceil(displayTotal / perPage));
      if (!this.currentPage || this.currentPage < 1) this.currentPage = 1;
      var loadedPages = Math.max(1, Math.ceil(visibleProjects.length / perPage));
      if (this.currentPage > totalPages) this.currentPage = totalPages;
      var effectivePage = Math.min(this.currentPage, loadedPages);

      var startIdx = (effectivePage - 1) * perPage;
      var endIdx = startIdx + perPage;
      var pageProjects = visibleProjects.slice(startIdx, endIdx);

      if (rangeEl) {
        var lazyTag = this._lazyLoadingMore ? ' <span class="plazy-pill">Syncing...</span>' : '';
        rangeEl.innerHTML = 'Showing ' + (startIdx + 1) + '&ndash;' + (startIdx + pageProjects.length) + ' of ' + displayTotal + lazyTag;
      }

      var html = '';
      for (var i = 0; i < pageProjects.length; i++) {
        var p = pageProjects[i];
        var isOwner = this._isProjectOwner(p);
        var creatorInfo = this._getProjectCreatorInfo(p);
        var ownerName = creatorInfo.name;
        var ownerInitials = (ownerName && ownerName !== 'You')
          ? ownerName.substring(0, 2).toUpperCase()
          : (this.currentUser ? this.currentUser.name.substring(0, 2).toUpperCase() : 'DK');

        var dateVal = p.updated_at || p.updatedAt || p.created_at || p.createdAt || p.date_time || (p.data && p.data.details && (p.data.details.dateTime || p.data.details.dateCreated));
        var dateStr = 'Recently';
        if (dateVal) {
          try {
            var d = new Date(dateVal);
            if (!isNaN(d.getTime())) {
              dateStr = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
            }
          } catch (e) { }
        }

        var details = p.data && p.data.details ? p.data.details : {};
        var contactStr = p.contact_number || p.contactNumber || details.contactNumber || details.phone || '';
        var locationStr = p.location || details.location || details.siteAddress || '';
        var bhStr = p.bh_name || p.bhName || details.bhName || details.designerName || '';
        var cpStr = p.cp_code || p.cpCode || details.cpCode || details.quoteId || '';
        var clientStr = p.client || details.clientName || 'Private Client';
        var statusClass = (p.status === 'Active' || p.status === 'In Progress') ? 'pstatus-active' : (p.status === 'Completed' ? 'pstatus-done' : 'pstatus-draft');
        var rawType = p.type || 'Interior CAD';
        // Never leak BH name into the project type badge
        var typeBadge = (bhStr && rawType.trim().toLowerCase() === bhStr.trim().toLowerCase()) ? 'Interior CAD' : rawType;

        // Clean BH name out of legacy project titles (e.g. "Client — BH Name (Location)" -> "Client (Location)")
        var rawTitle = String(p.title || clientStr || 'Untitled Project');
        var cleanCardTitle = rawTitle;
        if (bhStr) {
          var escBh = bhStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          cleanCardTitle = cleanCardTitle
            .replace(new RegExp('\\s*[—–-]\\s*' + escBh + '(?=\\s*\\(|\\s*$)', 'i'), '')
            .replace(/\s{2,}/g, ' ')
            .trim() || clientStr;
        }

        html += '<div class="proj-card is-lazy-enter' + (p.id === this.activeProjectId ? ' is-active-proj' : '') + '" data-id="' + escHtml(p.id) + '">' +
          '<div class="pcard-top">' +
          '<div class="pcard-badges">' +
          '<span class="ptag type-wardrobe">' + escHtml(typeBadge) + '</span>' +
          (cpStr ? '<span class="ptag cp-code">CP: ' + escHtml(cpStr) + '</span>' : '') +
          '<span class="pstatus ' + statusClass + '">' + escHtml(p.status || 'Draft') + '</span>' +
          (p.is_shared ? '<span class="pshared-pill" title="Shared with colleagues">🔗 Shared</span>' : '') +
          (p.fork_count ? '<span class="pfork-pill" title="' + escHtml(p.fork_count) + ' colleague copies created">⑂ ' + escHtml(p.fork_count) + ' copies</span>' : '') +
          '</div>' +
          '<div class="pcard-actions">' +
          '<button class="pact-icon edit-act" title="Edit project details" data-id="' + escHtml(p.id) + '">' +
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>' +
          '</button>' +
          '<button class="pact-icon share-act" title="Share with colleague (they work in copy)" data-id="' + escHtml(p.id) + '">' +
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>' +
          '</button>' +
          '<button class="pact-icon fork-act" title="Work in a copy (duplicate for me)" data-id="' + escHtml(p.id) + '">' +
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>' +
          '</button>' +
          '<button class="pact-icon del-act" title="Delete project" data-id="' + escHtml(p.id) + '">' +
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>' +
          '</button>' +
          '</div>' +
          '</div>' +

          '<h3 class="pcard-title" data-open="' + escHtml(p.id) + '">' + escHtml(cleanCardTitle) + '</h3>' +

          '<div class="pcard-meta-grid">' +
          '<div class="pmeta-item"><span class="pm-lbl">Client:</span> <strong class="pm-val">' + escHtml(clientStr) + '</strong>' + (contactStr ? ' (' + escHtml(contactStr) + ')' : '') + '</div>' +
          (locationStr ? '<div class="pmeta-item"><span class="pm-lbl">Location:</span> <span class="pm-val">' + escHtml(locationStr) + '</span></div>' : '') +
          '</div>' +

          '<div class="pcard-foot">' +
          '<div class="pcard-owner">' +
          '<span class="powner-avatar">' + escHtml(ownerInitials) + '</span>' +
          '<div class="powner-details">' +
          '<span class="powner-name">' + (isOwner ? 'You' : escHtml(ownerName)) + '</span>' +
          '<span class="powner-date">' + escHtml(dateStr) + '</span>' +
          '</div>' +
          '</div>' +
          '<div class="pcard-btns">' +
          '<button class="btn open-proj-btn" data-open="' + p.id + '" title="Open project in 2D Floor Plan">' +
          '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/></svg>' +
          '<span>Open 2D Plan</span>' +
          '</button>' +
          '</div>' +
          '</div>' +
          '</div>';
      }

      container.innerHTML = html;
      this.bindCardEvents();
      this._observeLazyCards(container);
      this.renderPaginationBar(displayTotal, totalPages, startIdx, startIdx + pageProjects.length);
    },

    bindCardEvents: function () {
      var self = this;
      var cards = document.querySelectorAll('.proj-card');
      cards.forEach(function (card) {
        var id = card.getAttribute('data-id');

        // Intent-based hover prefetch: lazily warms full project JSON if hovered 350ms
        var hoverTimer = null;
        card.addEventListener('mouseenter', function () {
          hoverTimer = setTimeout(function () {
            if (typeof self.prefetchProject === 'function') {
              self.prefetchProject(id);
            }
          }, 350);
        });
        card.addEventListener('mouseleave', function () {
          if (hoverTimer) {
            clearTimeout(hoverTimer);
            hoverTimer = null;
          }
        });

        // Clicking anywhere on the project card opens it in 2D
        card.style.cursor = 'pointer';
        card.addEventListener('click', function (e) {
          // If clicked specifically on edit, share, fork, or delete action icons, do not open
          if (e.target.closest('.edit-act') || e.target.closest('.share-act') || e.target.closest('.fork-act') || e.target.closest('.del-act')) {
            return;
          }
          e.preventDefault();
          self.openProject(id);
        });

        // Dedicated click listeners on Open 2D Plan button and Title for instant response
        var openBtns = card.querySelectorAll('.open-proj-btn, .pcard-title[data-open]');
        openBtns.forEach(function (btn) {
          btn.addEventListener('click', function (e) {
            e.stopPropagation();
            e.preventDefault();
            self.openProject(id);
          });
        });

        // Edit Project Details action (available to all users on original & copied projects!)
        var editBtn = card.querySelector('.edit-act');
        if (editBtn) {
          editBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            e.preventDefault();
            self.openEditProjectModal(id);
          });
        }

        // Share action
        var shareBtn = card.querySelector('.share-act');
        if (shareBtn) {
          shareBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            e.preventDefault();
            self.openShareModal(id);
          });
        }

        // Fork / Work in Copy action
        var forkBtn = card.querySelector('.fork-act');
        if (forkBtn) {
          forkBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            e.preventDefault();
            self.forkProjectForCurrentUser(id);
          });
        }

        // Delete action
        var delBtn = card.querySelector('.del-act');
        if (delBtn) {
          delBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            e.preventDefault();
            self.deleteProject(id);
          });
        }
      });
    },

    disposeSceneResources: function () {
      try {
        var scene = null;
        if (window.__cc && window.__cc.gl && typeof window.__cc.gl.getScene === 'function') {
          scene = window.__cc.gl.getScene();
        } else if (window.GL && typeof window.GL.getScene === 'function') {
          scene = window.GL.getScene();
        }
        if (scene) {
          var homeObj = scene.getObjectByName('OrbixHome3D');
          if (homeObj) {
            scene.remove(homeObj);
            homeObj.traverse(function (obj) {
              if (obj.geometry) {
                try { obj.geometry.dispose(); } catch (_) { }
              }
              if (obj.material) {
                var mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                mats.forEach(function (m) {
                  if (m.map) try { m.map.dispose(); } catch (_) { }
                  if (m.bumpMap) try { m.bumpMap.dispose(); } catch (_) { }
                  if (m.normalMap) try { m.normalMap.dispose(); } catch (_) { }
                  try { m.dispose(); } catch (_) { }
                });
              }
            });
          }
        }
      } catch (err) {
        console.warn('[OrbixProjects] disposeSceneResources error:', err);
      }
    },

    openProject: function (idOrProj, switchView) {
      var self = this;
      var id = (typeof idOrProj === 'object' && idOrProj) ? idOrProj.id : idOrProj;
      var project = (typeof idOrProj === 'object' && idOrProj) ? idOrProj : null;
      if (!project && self.projects) {
        project = self.projects.find(function (p) { return p.id === id; });
      }
      if (!project && id) {
        try {
          var uId = self.currentUser ? self.currentUser.id : 'anon';
          var localList = JSON.parse(localStorage.getItem('orbix_local_projects_' + uId) || '[]');
          project = localList.find(function (p) { return p.id === id; });
        } catch (_) { }
      }
      if (!project && !id) return;
      if (!project) {
        project = { id: id, title: 'Project ' + id };
      }

      var prevId = this.activeProjectId;
      var inMemProj = (window.OrbixUI && window.OrbixUI.project) ? window.OrbixUI.project : null;
      var inMemId = inMemProj ? String(inMemProj._projectId || (inMemProj.meta && inMemProj.meta.id) || inMemProj.id || '') : '';
      var inMemOpenStats = (prevId && id && String(prevId) === String(id) && inMemId === String(id)) ? this._countPlanElements(inMemProj) : { total: 0 };
      var isSummaryProj = !!(project && project.data && project.data._isSummary);
      if (prevId && id && String(prevId) === String(id) && inMemId === String(id) && !this._isAwaitingHydration && !isSummaryProj && inMemOpenStats.total > 0 && (!idOrProj || typeof idOrProj === 'string' || !idOrProj.forceReload)) {
        if (switchView !== false) {
          try {
            if (typeof window.setView === 'function') {
              window.setView((self.currentUser && String(self.currentUser.role || '').toLowerCase() === 'factory') ? 'elev' : 'plan');
            } else if (root.OrbixRouter && typeof root.OrbixRouter.navigateTo === 'function') {
              root.OrbixRouter.navigateTo('plan');
            }
          } catch (_) { }
        }
        return;
      }

      if (prevId && id && String(prevId) !== String(id)) {
        if (this._saveDebounce) {
          clearTimeout(this._saveDebounce);
          this._saveDebounce = null;
        }
        if (typeof this.flushImmediateSave === 'function') {
          this.flushImmediateSave();
        }
        this._saveQueued = null;
        this.disposeSceneResources();
        if (window.S) {
          window.S.units = [];
          window.S.active = 0;
        }
      }

      var openSeq = ++this._openRequestSeq;
      var openDirtySeq = this._localDirtySeq;
      this.activeProjectId = id;
      this._hasUnsavedChanges = false;

      if (this.currentUser) {
        this._safeLocalSet('orbix_active_proj_' + this.currentUser.id, String(id));
      }
      if (id) {
        this._safeLocalSet('orbix_active_project_id', String(id));
      }

      // Check short-lived hover prefetch cache for instant hydration!
      var prefEntry = this._prefetchCache && this._prefetchCache[String(id)];
      if (prefEntry && prefEntry.project && (Date.now() - prefEntry.fetchedAt) < 30000) {
        project = Object.assign({}, project, prefEntry.project);
        if (Array.isArray(self.projects)) {
          var prefIdx = self.projects.findIndex(function (p) { return p && String(p.id) === String(id); });
          if (prefIdx !== -1) self.projects[prefIdx] = project;
        }
      }

      if (project && typeof project.data === 'string') {
        try { project.data = JSON.parse(project.data); } catch (_) { }
      }
      var cachedStats = this._countPlanElements(project);
      var hasCachedPlan = !!(project && project.data && !project.data._isSummary && project.data.plan && (cachedStats.total > 0 || (project.data.plan.plan && Array.isArray(project.data.plan.plan.walls))));
      this._isAwaitingHydration = !hasCachedPlan;

      // 1. Immediately switch view and load workspace without waiting for async API!
      self._loadProjectIntoWorkspace(project, switchView, { skipAutoSave: true });

      // If freshly prefetched within 15s and already has full plan, skip redundant round-trip!
      if (prefEntry && prefEntry.project && hasCachedPlan && (Date.now() - prefEntry.fetchedAt) < 15000) {
        this._isAwaitingHydration = false;
        return;
      }

      // 2. Fetch fresh live project from PostgreSQL in background
      OrbixProjects.apiFetch('/api/projects/' + id)
        .then(function (r) {
          if (!r.ok) {
            if (r.status === 404) {
              console.warn('[OrbixProjects] Project ' + id + ' not yet on remote server; preserving local draft & syncing to VPS.');
              // Zero-Loss Protection: NEVER set activeProjectId = null or purge local draft on 404!
              if (typeof self.syncLocalProjectsToVPS === 'function') {
                self.syncLocalProjectsToVPS();
              }
            }
            throw new Error('Status ' + r.status);
          }
          return r.json();
        })
        .then(function (data) {
          // Guard 1: Abort if the user switched to a different project while this fetch was in flight!
          if (openSeq !== self._openRequestSeq || String(self.activeProjectId) !== String(id)) {
            return;
          }
          self._isAwaitingHydration = false;
          var liveProj = (data && (data.project || (data.id && data))) || null;
          if (!liveProj) return;

          if (Array.isArray(self.projects)) {
            var pIdx = self.projects.findIndex(function (p) { return p && String(p.id) === String(id); });
            if (pIdx !== -1) {
              self.projects[pIdx] = Object.assign({}, self.projects[pIdx], liveProj);
            }
          }

          // Guard 2: If the user ALREADY edited walls/units while GET was in flight,
          // DO NOT wipe their new work with the older server snapshot!
          var userEditedDuringFetch = (self._dirtyProjectId === String(id) && self._localDirtySeq > openDirtySeq);
          if (userEditedDuringFetch) {
            console.log('[OrbixProjects] Preserved in-progress local edits made while live project hydrated for ' + id + '.');
            if (window.OrbixUI && window.OrbixUI.project) {
              var curP = window.OrbixUI.project;
              curP.meta = curP.meta || {};
              if (liveProj.title || liveProj.name) curP.meta.title = liveProj.title || liveProj.name;
            }
            self.saveActiveProject({ immediate: true });
            return;
          }

          self._loadProjectIntoWorkspace(liveProj, false, { skipAutoSave: true, isHydration: true });
        })
        .catch(function (err) {
          if (openSeq === self._openRequestSeq) {
            self._isAwaitingHydration = false;
          }
          console.warn('[OrbixProjects] Live fetch background update offline:', err);
        });
    },

    _loadProjectIntoWorkspace: function (project, switchView, opts) {
      var self = this;
      var loadOpts = opts || {};
      var activeId = project.id || self.activeProjectId;
      if (activeId) {
        self.activeProjectId = activeId;
        if (typeof window !== 'undefined' && window.OrbixLiveSync && typeof window.OrbixLiveSync.joinProject === 'function') {
          window.OrbixLiveSync.joinProject(activeId);
        }
        var uId = self.currentUser ? self.currentUser.id : 'anon';
        self._safeLocalSet('orbix_active_proj_' + uId, String(activeId));
        self._safeLocalSet('orbix_active_project_id', String(activeId));
      }

      // 1. Check if we have a newer local storage draft for this specific project (retains walls & units across hard refresh & offline)
      var uIdKey = self.currentUser ? self.currentUser.id : 'anon';
      var userKey = 'orbix_project_' + uIdKey + '_' + activeId;
      var localPlanRaw = null;
      var localDraftTs = 0;
      try {
        localPlanRaw = localStorage.getItem(userKey);
        if (!localPlanRaw) {
          localPlanRaw = localStorage.getItem('orbix_project_anon_' + activeId) ||
            localStorage.getItem('orbix_project_default_' + activeId);
        }
        if (!localPlanRaw && activeId) {
          var draftRaw = localStorage.getItem('orbix_working_project_draft');
          if (draftRaw) {
            var draftObj = JSON.parse(draftRaw);
            var draftMatches = !!(draftObj && draftObj.projectId && String(draftObj.projectId) === String(activeId));
            if (draftMatches && draftObj.plan) {
              localPlanRaw = JSON.stringify(draftObj.plan);
              localDraftTs = Number(draftObj.timestamp || draftObj.savedAt || 0) || 0;
            }
          }
        }
      } catch (e) { }

      if (project && typeof project.data === 'string') {
        try { project.data = JSON.parse(project.data); } catch (_) { }
      }
      var planToLoad = null;
      var serverStats = self._countPlanElements(project);
      var serverUpdatedMs = Math.max(
        serverStats.lastModified || 0,
        project.updatedAt ? new Date(project.updatedAt).getTime() : 0,
        project.updated_at ? new Date(project.updated_at).getTime() : 0
      );

      var inMemProj = (window.OrbixUI && window.OrbixUI.project) ? window.OrbixUI.project : null;
      var inMemId = inMemProj ? String(inMemProj._projectId || (inMemProj.meta && inMemProj.meta.id) || inMemProj.id || '') : '';
      var inMemSameProj = !!(activeId && inMemId && inMemId === String(activeId));
      var inMemStats = inMemSameProj ? self._countPlanElements(inMemProj) : { walls: 0, furniture: 0, openings: 0, stairs: 0, total: 0, lastModified: 0 };

      // On background hydration, preserve in-memory work ONLY if it has all walls, units, openings & stairs (>= server)
      if (loadOpts.isHydration && inMemSameProj && inMemStats.total > 0 &&
        inMemStats.walls >= serverStats.walls &&
        inMemStats.furniture >= serverStats.furniture &&
        inMemStats.openings >= serverStats.openings &&
        inMemStats.stairs >= serverStats.stairs &&
        inMemStats.total >= serverStats.total) {
        if (window.OrbixUI && window.OrbixUI.project && window.OrbixUI.project.meta) {
          var curMeta = window.OrbixUI.project.meta;
          if (project.title || project.name) curMeta.title = project.title || project.name;
          var pDetails = (project.data && project.data.details) || {};
          if (project.client || pDetails.clientName) curMeta.clientName = project.client || pDetails.clientName;
          if (project.contact_number || pDetails.contactNumber) curMeta.phone = project.contact_number || pDetails.contactNumber;
          if (project.location || pDetails.siteAddress) curMeta.siteAddress = project.location || pDetails.siteAddress;
        }
        return;
      }

      if (localPlanRaw) {
        try {
          var parsedLocal = JSON.parse(localPlanRaw);
          var localProjId = String(parsedLocal._projectId || (parsedLocal.meta && parsedLocal.meta.id) || parsedLocal.id || '');
          var belongsToProject = !activeId || !localProjId || localProjId === String(activeId);
          if (belongsToProject) {
            var localStats = self._countPlanElements(parsedLocal);
            var localModMs = Math.max(localStats.lastModified || 0, localDraftTs || 0);
            var localNewer = !!(localModMs > 0 && (!serverUpdatedMs || localModMs > serverUpdatedMs));
            var serverEmptyButLocalHasWork = !!(serverStats.total === 0 && localStats.total > 0);
            var serverMissingWalls = !!(serverStats.walls === 0 && localStats.walls > 0 && (!serverUpdatedMs || localModMs >= serverUpdatedMs));
            var hasUnsyncedLocalDirty = !!(self._dirtyProjectId === String(activeId) && (self._hasUnsavedChanges || self._hasPendingOfflineSave));

            // CRITICAL: NEVER overwrite richer server work (walls, units or decors) with an empty or partial local draft!
            var serverHasRichWorkButLocalEmpty = (serverStats.total > 0 && localStats.total === 0) ||
              (serverStats.furniture > 0 && localStats.furniture === 0) ||
              (serverStats.walls > 0 && localStats.walls === 0);
            var serverHasMoreWork = !hasUnsyncedLocalDirty && (serverStats.furniture > localStats.furniture || serverStats.walls > localStats.walls);

            if (!serverHasRichWorkButLocalEmpty && !serverHasMoreWork && (localNewer || serverEmptyButLocalHasWork || serverMissingWalls)) {
              planToLoad = parsedLocal;
              self._isAwaitingHydration = false;
              if (!loadOpts.isHydration || !inMemSameProj || inMemStats.total !== localStats.total) {
                console.log('[Orbix Studio] Restored project-specific local draft (' + localStats.walls + ' walls, ' + localStats.furniture + ' units) for ' + activeId + '.');
              }
            }
          }
        } catch (e) { }
      }

      // Preserve in-memory walls & units ONLY when refreshing the SAME project (never leak a different project's work!)
      if (!planToLoad && inMemSameProj && inMemStats.total > 0) {
        var inMemNewer = !!(inMemStats.lastModified > 0 && (!serverUpdatedMs || inMemStats.lastModified >= serverUpdatedMs));
        var inMemRicher = (inMemStats.total >= serverStats.total && inMemStats.walls >= serverStats.walls && inMemStats.furniture >= serverStats.furniture);
        if ((inMemNewer && inMemRicher) || (serverStats.total === 0 && inMemStats.total > 0) || (loadOpts.isHydration && inMemRicher && inMemStats.lastModified > 0)) {
          planToLoad = inMemProj;
          console.log('[Orbix Studio] Preserved same-project in-memory work (' + inMemStats.walls + ' walls, ' + inMemStats.furniture + ' units).');
        }
      }

      if (!planToLoad) {
        if (project.data && project.data.plan && (project.data.plan.plan || project.data.plan.walls || project.data.plan.furniture || project.data.plan.floorsData || project.data.plan.rooms || project.data.plan.lights)) {
          try {
            planToLoad = JSON.parse(JSON.stringify(project.data.plan));
          } catch (e) {
            planToLoad = project.data.plan;
          }
        } else if (window.OrbixCore && typeof window.OrbixCore.createProject === 'function') {
          planToLoad = window.OrbixCore.createProject(project.title || project.name || 'Untitled Project');
        } else {
          planToLoad = {
            schemaVersion: '1.0.0',
            id: project.id || ('proj_' + Date.now().toString(36)),
            meta: { title: project.title || project.name || 'Untitled Project' },
            plan: { gridSize: 100, walls: [], openings: [], rooms: [], furniture: [] }
          };
        }
      }

      // Normalize wrapper shape if flat ({ walls, furniture }) or double-nested ({ plan: { plan: { walls } } })
      if (planToLoad && !planToLoad.plan && (Array.isArray(planToLoad.walls) || Array.isArray(planToLoad.furniture) || Array.isArray(planToLoad.rooms) || planToLoad.floorsData)) {
        planToLoad = {
          schemaVersion: planToLoad.schemaVersion || '1.0.0',
          id: planToLoad.id || activeId || ('proj_' + Date.now().toString(36)),
          meta: planToLoad.meta || { title: project.title || project.name || 'Untitled Project' },
          rateCard: planToLoad.rateCard,
          commercialCharges: planToLoad.commercialCharges,
          plan: planToLoad
        };
      }
      while (planToLoad && planToLoad.plan && planToLoad.plan.plan && (planToLoad.plan.plan.walls || planToLoad.plan.plan.furniture || planToLoad.plan.plan.rooms || planToLoad.plan.plan.floorsData || planToLoad.plan.plan.plan)) {
        if (!planToLoad.plan.walls && !planToLoad.plan.furniture && !planToLoad.plan.floorsData) {
          planToLoad.plan = planToLoad.plan.plan;
        } else {
          break;
        }
      }

      // Ensure units from project.data.units are NEVER lost if planToLoad has no furniture!
      var targetInnerPlan = planToLoad;
      while (targetInnerPlan && targetInnerPlan.plan && (targetInnerPlan.plan.furniture || targetInnerPlan.plan.walls || targetInnerPlan.plan.rooms || targetInnerPlan.plan.plan)) {
        targetInnerPlan = targetInnerPlan.plan;
      }
      var existingFurnCount = (targetInnerPlan && Array.isArray(targetInnerPlan.furniture)) ? targetInnerPlan.furniture.length : 0;
      var rawUnitsList = (project.data && Array.isArray(project.data.units) && project.data.units.length > 0) ? project.data.units :
        (Array.isArray(project.units) && project.units.length > 0 ? project.units : null);

      if (existingFurnCount === 0 && rawUnitsList && rawUnitsList.length > 0 && targetInnerPlan) {
        targetInnerPlan.furniture = targetInnerPlan.furniture || [];
        for (var ui = 0; ui < rawUnitsList.length; ui++) {
          var rawU = rawUnitsList[ui];
          var furnId = rawU._furnId || ('furn_' + (rawU.id || ui) + '_' + (activeId || Date.now()));
          rawU._furnId = furnId;
          targetInnerPlan.furniture.push({
            id: furnId,
            name: rawU.label || ('Unit ' + (ui + 1)),
            category: rawU.ctype || 'wardrobe',
            dimensions: { W: rawU.W || 900, H: rawU.H || 2100, D: rawU.D || 600 },
            elevation: rawU.elev || 0,
            pos: rawU.pos || { x: (ui % 6) * 1100 + 600, y: Math.floor(ui / 6) * 1100 + 600, z: rawU.elev || 0 },
            rotY: rawU.rotY || 0,
            unitConfig: Object.assign({}, rawU)
          });
        }
        console.log('[Orbix Studio] Restored ' + rawUnitsList.length + ' units from project data into workspace plan.');
      }

      // Stamp authoritative project ID & normalize client/quote metadata into planToLoad
      if (planToLoad) {
        if (activeId) {
          planToLoad._projectId = String(activeId);
          planToLoad.id = String(activeId);
        }
        planToLoad.meta = planToLoad.meta || {};
        if (activeId) planToLoad.meta.id = String(activeId);
        if (project.title || project.name) planToLoad.meta.title = project.title || project.name;
        var details = (project.data && project.data.details) || {};

        var isGenericClient = function (val) {
          if (!val) return true;
          var s = String(val).trim().toLowerCase();
          return s === '' || s === 'client' || s === 'vikram singhania';
        };
        var isGenericPhone = function (val) {
          if (!val) return true;
          var s = String(val).trim();
          return s === '' || s === '+91 98765 43210';
        };
        var isGenericLoc = function (val) {
          if (!val) return true;
          var s = String(val).trim().toLowerCase();
          return s === '' || s === 'whitefield, bengaluru';
        };

        var resolvedClient = '';
        if (!isGenericClient(details.clientName)) resolvedClient = details.clientName;
        else if (!isGenericClient(planToLoad.meta.clientName)) resolvedClient = planToLoad.meta.clientName;
        else if (!isGenericClient(project.client)) resolvedClient = project.client;
        else resolvedClient = details.clientName || planToLoad.meta.clientName || project.client || 'Client';

        var resolvedPhone = '';
        if (!isGenericPhone(details.contactNumber || details.phone)) resolvedPhone = details.contactNumber || details.phone;
        else if (!isGenericPhone(planToLoad.meta.phone || planToLoad.meta.contactNumber)) resolvedPhone = planToLoad.meta.phone || planToLoad.meta.contactNumber;
        else if (!isGenericPhone(project.contact_number)) resolvedPhone = project.contact_number;
        else resolvedPhone = details.contactNumber || details.phone || planToLoad.meta.phone || project.contact_number || '';

        var resolvedLoc = '';
        if (!isGenericLoc(details.location || details.siteAddress)) resolvedLoc = details.location || details.siteAddress;
        else if (!isGenericLoc(planToLoad.meta.siteAddress || planToLoad.meta.siteLocation || planToLoad.meta.location)) resolvedLoc = planToLoad.meta.siteAddress || planToLoad.meta.siteLocation || planToLoad.meta.location;
        else if (!isGenericLoc(project.location)) resolvedLoc = project.location;
        else resolvedLoc = details.location || details.siteAddress || planToLoad.meta.siteAddress || project.location || '';

        planToLoad.meta.clientName = resolvedClient;
        planToLoad.meta.phone = resolvedPhone;
        planToLoad.meta.contactNumber = resolvedPhone;
        planToLoad.meta.siteAddress = resolvedLoc;
        planToLoad.meta.siteLocation = resolvedLoc;
        planToLoad.meta.location = resolvedLoc;
        planToLoad.meta.quoteId = details.cpCode || details.quoteId || planToLoad.meta.quoteId || project.cp_code || ('ORB-' + (activeId ? String(activeId).slice(-6) : '089'));
        planToLoad.meta.cpCode = planToLoad.meta.quoteId;
        planToLoad.meta.designerName = details.bhName || details.designerName || planToLoad.meta.designerName || project.bh_name || (self.currentUser ? self.currentUser.name : 'Designer');
        planToLoad.meta.bhName = planToLoad.meta.designerName;
        planToLoad.meta.dateCreated = details.dateTime || details.dateCreated || planToLoad.meta.dateCreated || project.date_time || new Date().toISOString();
        planToLoad.meta.status = project.status || details.status || planToLoad.meta.status || 'Active Design';
      }

      // Heal any sliced collinear walls before loading into workspace
      if (window.OrbixCore && planToLoad && typeof window.OrbixCore.healCollinearWalls === 'function') {
        try { window.OrbixCore.healCollinearWalls(planToLoad); } catch (e) { }
      }

      // Load 2D floor plan into OrbixUI (skipAutoSave=true so opening/hydrating NEVER writes an unhydrated skeleton back to DB!)
      if (window.OrbixUI && planToLoad && typeof window.OrbixUI.loadProject === 'function') {
        window.OrbixUI.loadProject(planToLoad, {
          skipAutoSave: loadOpts.skipAutoSave !== false,
          skipLocalSave: !!this._isAwaitingHydration
        });
      }

      // 2. Synchronize 3D units strictly synchronized with live project
      if (rawUnitsList && rawUnitsList.length > 0 && window.S) {
        window.S.units = JSON.parse(JSON.stringify(rawUnitsList));
        window.S.active = 0;
      }
      if (window.OrbixUI && typeof window.OrbixUI.syncProjectUnitsTo3DStudio === 'function') {
        window.OrbixUI.syncProjectUnitsTo3DStudio();
      } else if (window.S) {
        window.S.units = (project.data && project.data.units && Array.isArray(project.data.units)) ? project.data.units : [];
        window.S.active = 0;
      }
      if (window.OrbixFactoryUI && typeof window.OrbixFactoryUI.onProjectSwitched === 'function') {
        window.OrbixFactoryUI.onProjectSwitched(project);
      }

      // 3. Build 3D Studio scene, render architecture & frame camera (force hard refresh on hydration so empty skeleton 3D cache never sticks)
      if (typeof renderRail === 'function') renderRail();
      if (typeof buildScene === 'function') buildScene();
      if (window.OrbixUI) {
        window.OrbixUI._3dDirty = true;
        window.OrbixUI._structureDirty = true;
        if (typeof window.OrbixUI.render3DHome === 'function') {
          window.OrbixUI.render3DHome(false, undefined, undefined, !!loadOpts.isHydration);
        }
      }
      if (typeof fit === 'function') fit();
      if (typeof camApply === 'function') camApply();

      if (typeof document !== 'undefined' && document.getElementById('view-elev') && document.getElementById('view-elev').classList.contains('is-on')) {
        if (window.OrbixA4Drawings && typeof window.OrbixA4Drawings.renderActivePage === 'function') {
          window.OrbixA4Drawings.renderActivePage();
        }
      }

      if (switchView !== false) {
        try {
          if (typeof window.setView === 'function') {
            window.setView((self.currentUser && String(self.currentUser.role || '').toLowerCase() === 'factory') ? 'elev' : 'plan');
          } else if (root.OrbixRouter && typeof root.OrbixRouter.navigateTo === 'function') {
            root.OrbixRouter.navigateTo('plan');
          }
        } catch (switchErr) {
          console.warn('[Orbix Studio] Error calling setView("plan"):', switchErr);
        }

        // Guaranteed DOM view switch fallback: ensure view-plan is active and view-home is inactive
        try {
          var allViews = document.querySelectorAll('.view');
          if (allViews && allViews.length) {
            allViews.forEach(function (s) { s.classList.toggle('is-on', s.id === 'view-plan'); });
          }
          var allTabs = document.querySelectorAll('.vtab');
          if (allTabs && allTabs.length) {
            allTabs.forEach(function (b) {
              var on = b.getAttribute('data-view') === 'plan';
              b.classList.toggle('is-on', on);
              b.setAttribute('aria-pressed', String(on));
            });
          }
        } catch (_) { }

        setTimeout(function () {
          if (window.OrbixUI && window.OrbixUI.editor) {
            window.OrbixUI.editor.resize();
            window.OrbixUI.editor.render();
            if (typeof window.OrbixUI.editor.zoomFit === 'function') {
              window.OrbixUI.editor.zoomFit();
            }
          }
        }, 60);

        if (typeof showToast === 'function') {
          showToast('Opened project: ' + (project.title || project.name || 'Project'));
        }
      }
    },

    // 15-second interval auto-saver for all working projects
    startAutoSaveLoop: function () {
      var self = this;
      if (this._autoSaveTimer) clearInterval(this._autoSaveTimer);
      // Auto save every 15 seconds (15000ms)
      this._autoSaveTimer = setInterval(function () {
        self.autoSaveWorkingProject();
      }, 15000);
      console.log('[Orbix Studio] Auto-save loop initialized (every 15s)');
    },

    autoSaveWorkingProject: function () {
      if (!this.currentUser) return;
      if (window.OrbixUI && window.OrbixUI._isProjectLoading) return;
      if (this._isAwaitingHydration) return;
      if (this._saveInFlight) return;
      // Only run the 15s safety-net save if there are actually unsaved or offline-queued edits
      if (!this._hasUnsavedChanges && !this._hasPendingOfflineSave) return;

      // When server connection is failing/timing out, apply exponential backoff (15s -> 30s -> 60s)
      if (this._serverSaveFailures > 0) {
        var backoffMs = Math.min(60000, 15000 * Math.pow(2, this._serverSaveFailures - 1));
        var elapsed = Date.now() - (this._lastSaveAttemptTime || 0);
        if (elapsed < backoffMs) return;
      }
      this._lastSaveAttemptTime = Date.now();

      var activeId = this.activeProjectId;
      if (!activeId) {
        try {
          activeId = localStorage.getItem('orbix_active_proj_' + this.currentUser.id);
        } catch (e) { }
      }
      if (!activeId) return;

      var currentPlan = (window.OrbixUI && window.OrbixUI.project) ? window.OrbixUI.project : null;
      if (!currentPlan) return;

      // Cross-project safety check: never auto-save a plan belonging to a different project ID
      var planId = String(currentPlan._projectId || (currentPlan.meta && currentPlan.meta.id) || '');
      if (planId && planId !== String(activeId)) return;

      // Delegate to unified serialized saveActiveProject pipeline (prevents racing PUTs!)
      this.saveActiveProject({
        plan: currentPlan,
        units: (window.S && Array.isArray(window.S.units)) ? window.S.units : [],
        immediate: true,
        changeAction: 'interval_autosave'
      });
    },

    setSaveIndicator: function (status, timeStr) {
      var self = this;
      var el = document.getElementById('autoSaveIndicator');
      if (!el) return;

      if (status === 'saving') {
        el.className = 'autosave-pill saving';
        el.innerHTML = '<span class="save-dot"></span><span class="save-text">Syncing to VPS...</span>';
      } else if (status === 'saved') {
        el.className = 'autosave-pill saved';
        el.innerHTML = '<span class="save-dot"></span><span class="save-text">Saved to VPS ' + (timeStr || '') + '</span>';
      } else if (status === 'retrying' || status === 'offline') {
        if (this._isUnauthorized) {
          el.className = 'autosave-pill retrying';
          el.innerHTML = '<span class="save-dot" style="background:#DC2626;"></span><span class="save-text">Session expired — Re-login to sync</span>';
        } else {
          el.className = 'autosave-pill retrying';
          el.innerHTML = '<span class="save-spinner"></span><span class="save-text">Network issue — Retrying VPS...</span><span class="retry-chip">Retry</span>';
          el.title = 'Unable to reach VPS. Retrying automatically every 5s. Click to force push now.';
          el.onclick = function () { self.forcePushToVps(); };
        }
      }
    },

    _ensureVpsRetryHooks: function () {
      var self = this;
      if (this._vpsRetryHooksBound || typeof window === 'undefined') return;
      this._vpsRetryHooksBound = true;
      var fsBtn = (typeof document !== 'undefined') ? document.getElementById('forceSaveVpsBtn') : null;
      if (fsBtn && !fsBtn._boundForceVps) {
        fsBtn._boundForceVps = true;
        fsBtn.addEventListener('click', function () {
          self._cloudSyncPaused = false;
          self._isUnauthorized = false;
          self.saveActiveProject({ immediate: true, force: true, changeAction: 'manual_force_save' });
          if (typeof self.showToast === 'function') self.showToast('☁️ Force saving to VPS...', 'info');
        });
      }
      window.addEventListener('online', function () {
        if (self._hasPendingOfflineSave || self._pendingRetryPayload) {
          self.forcePushToVps();
        }
      });
      window.addEventListener('beforeunload', function (e) {
        if (self._hasPendingOfflineSave || self._saveInFlight || self._vpsRetryTimer) {
          e.preventDefault();
          e.returnValue = '';
        }
      });
    },

    _showVpsSyncOverlay: function (isUnauth) {
      if (typeof document === 'undefined' || !document.body) return;
      var ov = document.getElementById('orbixVpsSyncOverlay');
      if (!ov) {
        ov = document.createElement('div');
        ov.id = 'orbixVpsSyncOverlay';
        ov.className = 'orbix-vps-overlay';
        document.body.appendChild(ov);
      }
      var self = this;
      if (isUnauth) {
        ov.innerHTML = '<div class="orbix-vps-card">' +
          '<div class="orbix-vps-spinner" style="border-top-color:#f59e0b;"></div>' +
          '<h3>Session Expired</h3>' +
          '<p>Your login session expired. Please sign in again to save your work to the VPS.</p>' +
          '<button type="button" class="orbix-vps-btn" id="orbixOverlayReloginBtn">Sign In &amp; Sync</button>' +
        '</div>';
        var rb = document.getElementById('orbixOverlayReloginBtn');
        if (rb) rb.onclick = function () { self._hideVpsSyncOverlay(); if (typeof self.showAuthModal === 'function') self.showAuthModal(); };
      } else {
        ov.innerHTML = '<div class="orbix-vps-card">' +
          '<div class="orbix-vps-spinner"></div>' +
          '<h3>Network Issue — Syncing to VPS</h3>' +
          '<p>Connection to the VPS was interrupted. Holding changes safely and retrying automatically every 5 seconds...</p>' +
          '<button type="button" class="orbix-vps-btn" id="orbixOverlayRetryBtn">Force Push to VPS Now</button>' +
        '</div>';
        var btn = document.getElementById('orbixOverlayRetryBtn');
        if (btn) btn.onclick = function () { self.forcePushToVps(); };
      }
      ov.style.display = 'flex';
    },

    _hideVpsSyncOverlay: function () {
      if (typeof document === 'undefined') return;
      var ov = document.getElementById('orbixVpsSyncOverlay');
      if (ov) ov.style.display = 'none';
    },

    _startVpsRetryLoop: function (payload) {
      var self = this;
      this._ensureVpsRetryHooks();
      if (payload) this._pendingRetryPayload = payload;
      this._hasPendingOfflineSave = true;
      this.setSaveIndicator('retrying');
      if (this._serverSaveFailures >= 2 || this._isUnauthorized || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        this._showVpsSyncOverlay(!!this._isUnauthorized);
      }
      if (this._vpsRetryTimer) return;
      this._vpsRetryTimer = setInterval(function () {
        if (!self._hasPendingOfflineSave && !self._pendingRetryPayload) {
          self._stopVpsRetryLoop();
          return;
        }
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
        self.forcePushToVps();
      }, 5000);
    },

    _stopVpsRetryLoop: function () {
      if (this._vpsRetryTimer) {
        clearInterval(this._vpsRetryTimer);
        this._vpsRetryTimer = null;
      }
      this._pendingRetryPayload = null;
      this._hideVpsSyncOverlay();
    },

    forcePushToVps: function () {
      if (this._saveInFlight) return;
      if (!this.currentUser || (!this._pendingRetryPayload && !this.activeProjectId)) {
        this._hasPendingOfflineSave = false;
        this._stopVpsRetryLoop();
        return;
      }
      this._cloudSyncPaused = false;
      this._isUnauthorized = false;
      if (this._pendingRetryPayload) {
        this._dispatchServerSave(this._pendingRetryPayload);
      } else {
        this.saveActiveProject({ immediate: true, force: true, changeAction: 'force_retry' });
      }
    },

    flushImmediateSave: function (opts) {
      var flushOpts = opts || {};
      if (window.OrbixUI && window.OrbixUI._isProjectLoading && !flushOpts.awaitSync) return Promise.resolve(false);
      if (this._isAwaitingHydration) return Promise.resolve(false);
      if (window.OrbixUI && typeof window.OrbixUI.syncActiveFloorData === 'function') {
        window.OrbixUI.syncActiveFloorData();
      }
      var currentPlan = (window.OrbixUI && window.OrbixUI.project) ? window.OrbixUI.project : null;
      if (!currentPlan) return Promise.resolve(false);
      var currentUnits = (window.S && Array.isArray(window.S.units)) ? window.S.units : [];
      var activeId = this.activeProjectId || (this.currentUser ? localStorage.getItem('orbix_active_proj_' + this.currentUser.id) : null);
      if (!activeId) return Promise.resolve(false);

      // Cross-project safety check
      var planId = String(currentPlan._projectId || (currentPlan.meta && currentPlan.meta.id) || '');
      if (planId && planId !== String(activeId)) return Promise.resolve(false);

      var now = Date.now();
      currentPlan._projectId = String(activeId);
      if (!currentPlan._lastModified || this._hasUnsavedChanges) {
        currentPlan._lastModified = Math.max(now, (currentPlan._lastModified || 0) + 1);
      }

      // 1. Synchronous lightweight localStorage backup (strips huge base64 underlays to avoid QuotaExceededError)
      var uId = this.currentUser ? this.currentUser.id : 'anon';
      var lightPlan = this._stripHeavyLocalData(currentPlan);
      try {
        var draft = {
          projectId: String(activeId),
          userId: uId,
          timestamp: currentPlan._lastModified,
          plan: lightPlan,
          units: currentUnits
        };
        this._safeLocalSet('orbix_working_project_draft', JSON.stringify(draft));
        this._safeLocalSet('orbix_project_' + uId + '_' + activeId, JSON.stringify(lightPlan));
      } catch (e) {
        console.warn('Flush immediate save error:', e);
      }

      // 2. If there is a pending debounced save or unsaved edits, push to server immediately!
      var hadPendingDebounce = !!this._saveDebounce;
      if (this._saveDebounce) {
        clearTimeout(this._saveDebounce);
        this._saveDebounce = null;
      }
      if ((this._hasUnsavedChanges || hadPendingDebounce || this._hasPendingOfflineSave) &&
        this.currentUser &&
        !(typeof navigator !== 'undefined' && navigator.onLine === false)) {
        var project = this.projects ? this.projects.find(function (p) { return p && String(p.id) === String(activeId); }) : null;
        var activeMeta = (currentPlan && currentPlan.meta) || {};
        var detailsObj = Object.assign({}, (project && project.data && project.data.details) || {}, {
          clientName: activeMeta.clientName || (project && project.client) || '',
          contactNumber: activeMeta.phone || activeMeta.contactNumber || (project && project.contact_number) || '',
          phone: activeMeta.phone || activeMeta.contactNumber || (project && project.contact_number) || '',
          location: activeMeta.siteAddress || activeMeta.siteLocation || activeMeta.location || (project && project.location) || '',
          siteAddress: activeMeta.siteAddress || activeMeta.siteLocation || activeMeta.location || (project && project.location) || '',
          bhName: activeMeta.bhName || activeMeta.designerName || (project && project.bh_name) || '',
          designerName: activeMeta.bhName || activeMeta.designerName || (project && project.bh_name) || '',
          cpCode: activeMeta.cpCode || activeMeta.quoteId || (project && project.cp_code) || '',
          quoteId: activeMeta.cpCode || activeMeta.quoteId || (project && project.cp_code) || '',
          dateTime: activeMeta.dateTime || activeMeta.dateCreated || (project && project.date_time) || '',
          dateCreated: activeMeta.dateTime || activeMeta.dateCreated || (project && project.date_time) || ''
        });
        var pData = project ? Object.assign({}, project.data || {}, { plan: currentPlan, units: currentUnits, details: detailsObj }) : { plan: currentPlan, units: currentUnits, details: detailsObj };
        var stats = this._countPlanElements({ data: pData });
        var bodyStr = JSON.stringify({
          title: activeMeta.title || (project && (project.title || project.name)) || '',
          client: detailsObj.clientName,
          contact_number: detailsObj.contactNumber,
          location: detailsObj.location,
          bh_name: detailsObj.bhName,
          cp_code: detailsObj.cpCode,
          date_time: detailsObj.dateTime,
          data: pData,
          units_count: stats.furniture,
          changeAction: 'flush_unload',
          allowEmptyPlan: false
        });
        var fetchOpts = {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: bodyStr
        };
        // Browser keepalive limit is 64 KB — use keepalive on unload when within limit, omit when explicitly awaiting sync
        if (!flushOpts.awaitSync && bodyStr.length < 60000) {
          fetchOpts.keepalive = true;
        }
        try {
          var req = OrbixProjects.apiFetch('/api/projects/' + activeId, fetchOpts);
          var selfFlush = this;
          return req.then(function (r) {
            if (r && r.ok) {
              selfFlush._hasUnsavedChanges = false;
              selfFlush._hasPendingOfflineSave = false;
            }
            return r;
          }).catch(function () { return null; });
        } catch (_) { }
      }
      return Promise.resolve(true);
    },

    _dispatchServerSave: function (payload) {
      var self = this;
      if (!payload || !payload.activeId) return;

      // Serialize in-flight saves: if a PUT is already in flight, coalesce into _saveQueued so
      // an older network request can NEVER arrive after and overwrite a newer save!
      if (self._saveInFlight) {
        if (self._saveQueued && self._saveQueued.allowEmptyPlan && !payload.allowEmptyPlan) {
          payload.allowEmptyPlan = true;
        }
        self._saveQueued = payload;
        return;
      }

      self._saveInFlight = true;
      self.setSaveIndicator('saving');

      var pData = payload.data || {};
      var pPlan = pData.plan || {};
      var pMeta = pPlan.meta || pData.meta || {};
      var pDetails = pData.details || {};

      var clientName = pMeta.clientName || pDetails.clientName || '';
      var contactNum = pMeta.phone || pMeta.contactNumber || pDetails.contactNumber || pDetails.phone || '';
      var locationStr = pMeta.siteAddress || pMeta.siteLocation || pMeta.location || pDetails.location || pDetails.siteAddress || '';
      var bhName = pMeta.bhName || pMeta.designerName || pDetails.bhName || pDetails.designerName || '';
      var cpCode = pMeta.cpCode || pMeta.quoteId || pDetails.cpCode || pDetails.quoteId || '';
      var dateTime = pMeta.dateTime || pMeta.dateCreated || pDetails.dateTime || pDetails.dateCreated || '';
      var titleStr = pMeta.title || pData.title || '';

      var cleanPutData = payload.data;
      if (cleanPutData && typeof cleanPutData === 'object' && cleanPutData._revisions !== undefined) {
        cleanPutData = Object.assign({}, cleanPutData);
        delete cleanPutData._revisions;
      }

      var putBody = {
        title: titleStr,
        client: clientName,
        contact_number: contactNum,
        location: locationStr,
        bh_name: bhName,
        cp_code: cpCode,
        date_time: dateTime,
        data: cleanPutData,
        units_count: payload.unitsCount,
        changeAction: payload.changeAction || 'autosave',
        allowEmptyPlan: !!payload.allowEmptyPlan
      };

      OrbixProjects.apiFetch('/api/projects/' + payload.activeId, {
        method: 'PUT',
        timeoutMs: 45000,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(putBody)
      })
        .then(function (r) {
          if (!r.ok) {
            if (r.status === 401) {
              self._cloudSyncPaused = true;
              self._isUnauthorized = true;
              self._lastCloudPauseAt = Date.now();
            }
            if (r.status === 404) {
              console.warn('[OrbixProjects] Project ' + payload.activeId + ' not found on server during PUT, auto-upserting via POST...');
              // Fallback: auto-register project on server via POST so it exists permanently!
              return OrbixProjects.apiFetch('/api/projects', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(Object.assign({}, putBody, { id: payload.activeId }))
              }).then(function (postRes) {
                if (postRes.ok) {
                  console.log('[OrbixProjects] Successfully auto-upserted project ' + payload.activeId + ' to server.');
                  return postRes.json();
                }
                throw new Error('Auto-upsert POST status ' + postRes.status);
              });
            }
            throw new Error('HTTP ' + r.status);
          }
          self._cloudSyncPaused = false;
          self._isUnauthorized = false;
          return r.json().catch(function () { return {}; });
        })
        .then(function (respData) {
          var respProj = respData && respData.project;
          if (respProj && respProj._planPreserved && !payload.isClockRetry) {
            var srvMod = Number(respProj._latestLastModified || (respProj.data && respProj.data.plan && respProj.data.plan._lastModified) || 0);
            var curPlan = (window.OrbixUI && window.OrbixUI.project) ? window.OrbixUI.project : null;
            if (curPlan && srvMod > 0 && String(curPlan._projectId || '') === String(payload.activeId)) {
              var nextMod = Math.max(curPlan._lastModified || 0, srvMod + 1);
              curPlan._lastModified = nextMod;
              if (payload.data && payload.data.plan) {
                payload.data.plan._lastModified = nextMod;
                if (payload.data.plan.plan) payload.data.plan.plan._lastModified = nextMod;
              }
              self._saveQueued = Object.assign({}, payload, { isClockRetry: true });
              return;
            }
          }
          var wasRetrying = !!(self._vpsRetryTimer || self._hasPendingOfflineSave);
          self._serverSaveFailures = 0;
          self._stopVpsRetryLoop();
          var d = new Date();
          var timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
          self.setSaveIndicator('saved', timeStr);
          self._hasPendingOfflineSave = false;
          if (wasRetrying && typeof self.showToast === 'function') {
            self.showToast('✓ Network restored — synced to VPS!', 'success');
          }
          if (!self._saveQueued && payload.saveSeq >= self._saveSeq) {
            self._hasUnsavedChanges = false;
          }
        })
        .catch(function (err) {
          self._serverSaveFailures = (self._serverSaveFailures || 0) + 1;
          var errMsg = (err && (err.name || err.message)) ? ((err.name || 'Error') + ': ' + (err.message || '')) : 'unknown';
          if (!self._lastOfflineLogged || Date.now() - self._lastOfflineLogged > 30000) {
            self._lastOfflineLogged = Date.now();
            console.warn('[AutoSave] VPS unreachable or error (' + errMsg + ') — retrying every 5s (local draft preserved)');
          }
          self._startVpsRetryLoop(payload);
        })
        .then(function () {
          self._saveInFlight = false;
          if (self._saveQueued) {
            var next = self._saveQueued;
            self._saveQueued = null;
            self._dispatchServerSave(next);
          }
        });
    },

    saveActiveProject: function (dataUpdates) {
      var self = this;
      var opts = dataUpdates || {};
      if (window.OrbixUI && window.OrbixUI._isProjectLoading) return;
      if (this._isAwaitingHydration && !opts.force) return;

      if (window.OrbixUI && typeof window.OrbixUI.syncActiveFloorData === 'function') {
        window.OrbixUI.syncActiveFloorData();
      }
      var activeId = this.activeProjectId || (this.currentUser ? localStorage.getItem('orbix_active_proj_' + this.currentUser.id) : null);
      var project = activeId && this.projects ? this.projects.find(function (p) { return p && String(p.id) === String(activeId); }) : null;

      var currentPlan = (opts && opts.plan) || (window.OrbixUI && window.OrbixUI.project);
      var currentUnits = (opts && opts.units) || (window.S && window.S.units) || [];
      if (!currentPlan) return;

      // Cross-project safety check: do NOT save Plan A under Project B's ID
      var existingPlanId = String(currentPlan._projectId || (currentPlan.meta && currentPlan.meta.id) || '');
      if (activeId && existingPlanId && existingPlanId !== String(activeId)) {
        console.warn('[OrbixProjects] Blocked cross-project save attempt (' + existingPlanId + ' != ' + activeId + ').');
        return;
      }
      var stats = self._countPlanElements({ data: { plan: currentPlan, units: currentUnits } });
      var newUnitsCount = Math.max(stats.furniture, currentUnits ? currentUnits.length : 0);
      var prevUnitsCount = (project && project.units_count) ? project.units_count : 0;
      var isExplicitClear = (opts && (opts.action === 'clear_all' || opts.allowEmpty === true || opts.changeAction === 'clear_plan')) || self._explicitUserClear;
      // ZERO-UNIT PROTECT GUARD (across all floors so switching to an empty upper floor never blocks saving):
      if (prevUnitsCount > 0 && newUnitsCount === 0 && !isExplicitClear) {
        console.warn('[OrbixProjects] Guarded saveActiveProject from accidental 0-unit overwrite for ' + activeId);
        this._hasPendingOfflineSave = false;
        this._stopVpsRetryLoop();
        return;
      }

      var now = Date.now();
      var seq = ++this._saveSeq;
      if (activeId) currentPlan._projectId = String(activeId);
      currentPlan._lastModified = Math.max(now, (currentPlan._lastModified || 0) + 1);
      currentPlan._saveSeq = seq;
      this.markProjectDirty(activeId);

      // 1. Instant Synchronous Lightweight LocalStorage Save (0ms delay - immune to underlay QuotaExceededError!)
      var uKey = self.currentUser ? self.currentUser.id : 'anon';
      var lightPlan = self._stripHeavyLocalData(currentPlan);
      try {
        self._safeLocalSet('orbix_working_project_draft', JSON.stringify({
          projectId: activeId ? String(activeId) : '',
          userId: uKey,
          timestamp: currentPlan._lastModified,
          plan: lightPlan,
          units: currentUnits
        }));
        if (activeId) {
          var userKey = 'orbix_project_' + uKey + '_' + activeId;
          self._safeLocalSet(userKey, JSON.stringify(lightPlan));
          self._safeLocalSet('orbix_active_proj_' + uKey, String(activeId));
          self._safeLocalSet('orbix_active_project_id', String(activeId));
        }
      } catch (e) { }

      if (project) {
        project.data = project.data || {};
        project.data.plan = currentPlan;
        project.data.units = currentUnits;
        project.units_count = stats.furniture;
        project.updatedAt = new Date(currentPlan._lastModified).toISOString();
        self._persistLightweightProjectList();
      }

      // 2. Check offline status or paused cloud sync (auto-retry after 15s cooldown on transient 401/network blips)
      var pauseExpired = !!(self._cloudSyncPaused && self._lastCloudPauseAt && (Date.now() - self._lastCloudPauseAt > 15000));
      if (pauseExpired && self.currentUser) {
        self._cloudSyncPaused = false;
        self._isUnauthorized = false;
      }
      if ((typeof navigator !== 'undefined' && navigator.onLine === false) || self._cloudSyncPaused || self._isUnauthorized) {
        self._startVpsRetryLoop(null);
        return;
      }

      self.setSaveIndicator('saving');

      var changeAction = opts.changeAction || 'autosave';
      var allowEmptyPlan = !!(opts.allowEmptyPlan || self._isExplicitDestructiveAction(changeAction));
      // Preserve allowEmptyPlan across rapid debounced edits
      if (allowEmptyPlan) {
        self._pendingAllowEmptyPlan = true;
        self._pendingChangeAction = changeAction;
      } else if (!self._pendingChangeAction) {
        self._pendingChangeAction = changeAction;
      }

      var scheduleRun = function () {
        if (!activeId) {
          self.setSaveIndicator('offline');
          return;
        }
        if (self.activeProjectId && String(self.activeProjectId) !== String(activeId)) {
          return; // Active project changed before debounce fired
        }
        var finalAllowEmpty = !!self._pendingAllowEmptyPlan;
        var finalAction = self._pendingChangeAction || changeAction;
        self._pendingAllowEmptyPlan = false;
        self._pendingChangeAction = null;

        var liveProject = self.projects ? self.projects.find(function (p) { return p && String(p.id) === String(activeId); }) : project;
        var activeMeta = (currentPlan && currentPlan.meta) || {};
        var detailsObj = Object.assign({}, (liveProject && liveProject.data && liveProject.data.details) || {}, {
          clientName: activeMeta.clientName || (liveProject && liveProject.client) || '',
          contactNumber: activeMeta.phone || activeMeta.contactNumber || (liveProject && liveProject.contact_number) || '',
          phone: activeMeta.phone || activeMeta.contactNumber || (liveProject && liveProject.contact_number) || '',
          location: activeMeta.siteAddress || activeMeta.siteLocation || activeMeta.location || (liveProject && liveProject.location) || '',
          siteAddress: activeMeta.siteAddress || activeMeta.siteLocation || activeMeta.location || (liveProject && liveProject.location) || '',
          bhName: activeMeta.bhName || activeMeta.designerName || (liveProject && liveProject.bh_name) || '',
          designerName: activeMeta.bhName || activeMeta.designerName || (liveProject && liveProject.bh_name) || '',
          cpCode: activeMeta.cpCode || activeMeta.quoteId || (liveProject && liveProject.cp_code) || '',
          quoteId: activeMeta.cpCode || activeMeta.quoteId || (liveProject && liveProject.cp_code) || '',
          dateTime: activeMeta.dateTime || activeMeta.dateCreated || (liveProject && liveProject.date_time) || '',
          dateCreated: activeMeta.dateTime || activeMeta.dateCreated || (liveProject && liveProject.date_time) || ''
        });
        var pData = liveProject
          ? Object.assign({}, liveProject.data || {}, { plan: currentPlan, units: currentUnits, details: detailsObj })
          : { plan: currentPlan, units: currentUnits, details: detailsObj };
        var pStats = self._countPlanElements({ data: pData });

        // Dispatch server save directly (JSON.stringify in apiFetch serializes the exact snapshot without blocking main thread)
        self._dispatchServerSave({
          activeId: String(activeId),
          data: pData,
          unitsCount: pStats.furniture,
          changeAction: finalAction,
          allowEmptyPlan: finalAllowEmpty,
          saveSeq: seq
        });
      };

      // 3. Debounced (or immediate) serialized backend save to PostgreSQL
      clearTimeout(this._saveDebounce);
      if (opts.immediate) {
        this._saveDebounce = null;
        scheduleRun();
      } else {
        this._saveDebounce = setTimeout(function () {
          self._saveDebounce = null;
          scheduleRun();
        }, 1000);
      }
    },

    // ═══════════════════════════════════════════════════════════════════════════
    // "COLLEAGUES WORK IN COPY" — Fork & Share Handlers
    // ═══════════════════════════════════════════════════════════════════════════
    forkProjectForCurrentUser: function (originalId) {
      var self = this;
      var original = this.projects.find(function (p) { return p.id === originalId; });
      if (!original) return;

      var fallbackCopy = function () {
        var newId = 'proj_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
        var copy = JSON.parse(JSON.stringify(original));
        copy.id = newId;
        copy.title = original.title + ' (Copy)';
        copy.createdBy = self.currentUser ? self.currentUser.id : 'usr_admin';
        copy.owner_name = self.currentUser ? self.currentUser.name : 'Cookscape Designer';
        copy.owner_email = self.currentUser ? self.currentUser.email : 'designer@cookscape.com';
        copy.created_at = new Date().toISOString();
        copy.updated_at = new Date().toISOString();
        copy.data = copy.data || {};
        copy.data.details = Object.assign({}, copy.data.details || {}, { title: copy.title });
        if (copy.data.plan && typeof copy.data.plan === 'object') {
          copy.data.plan._projectId = newId;
          copy.data.plan.id = newId;
          copy.data.plan.meta = Object.assign({}, copy.data.plan.meta || {}, { id: newId, title: copy.title });
        }
        copy._needsVpsPush = true;
        self.projects = self.projects || [];
        self.projects.unshift(copy);
        self._persistLightweightProjectList();
        self.renderProjectsList();
        self.openProject(newId);
        self.showCopyNotification(original.title, copy.title);
        if (typeof showToast === 'function') {
          showToast('✓ Created copy: "' + copy.title + '"');
        }
      };

      OrbixProjects.apiFetch('/api/projects/' + originalId + '/fork', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          colleagueUser: self.currentUser,
          senderUser: self.currentUser
        })
      })
        .then(function (r) {
          if (!r.ok) throw new Error('Status ' + r.status);
          return r.json();
        })
        .then(function (data) {
          if (data && (data.project || (data.success && data.id))) {
            var newP = data.project || data;
            self.projects = self.projects || [];
            self.projects.unshift(newP);
            self._persistLightweightProjectList();
            self.renderProjectsList();
            self.openProject(newP.id);
            self.showCopyNotification(original.title, newP.title);
            if (typeof showToast === 'function') {
              showToast('✓ Created copy: "' + newP.title + '"');
            }
          } else {
            fallbackCopy();
          }
        })
        .catch(function () {
          fallbackCopy();
        });
    },

    forkProjectForColleague: function (originalId, colleagueUser) {
      var self = this;
      var original = this.projects.find(function (p) { return p.id === originalId; });
      if (!original) return;

      var fallbackColleagueCopy = function () {
        var newId = 'proj_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
        var copy = JSON.parse(JSON.stringify(original));
        copy.id = newId;
        copy.title = original.title + ' (Copy for ' + (colleagueUser.name || 'Colleague') + ')';
        copy.createdBy = colleagueUser.id;
        copy.owner_name = colleagueUser.name;
        copy.owner_email = colleagueUser.email;
        copy.data = copy.data || {};
        copy.data.details = Object.assign({}, copy.data.details || {}, { title: copy.title });
        if (copy.data.plan && typeof copy.data.plan === 'object') {
          copy.data.plan._projectId = newId;
          copy.data.plan.id = newId;
          copy.data.plan.meta = Object.assign({}, copy.data.plan.meta || {}, { id: newId, title: copy.title });
        }
        copy.data.shareNotice = {
          noticeId: 'sn_' + newId,
          originalTitle: original.title,
          sharedByName: self.currentUser ? self.currentUser.name : 'Colleague',
          sharedByDesignation: self.currentUser ? self.currentUser.designation : 'Modular Designer',
          sharedAt: new Date().toISOString()
        };
        copy._needsVpsPush = true;
        try {
          var colKey = 'orbix_local_projects_' + colleagueUser.id;
          var colProjects = JSON.parse(localStorage.getItem(colKey) || '[]');
          colProjects.unshift(copy);
          localStorage.setItem(colKey, JSON.stringify(colProjects));
        } catch (e) { }
        self.closeModal('shareModal');
        if (typeof showToast === 'function') {
          showToast('✓ Created copy for ' + colleagueUser.name + ' (saved, will sync to VPS)');
        }
      };

      OrbixProjects.apiFetch('/api/projects/' + originalId + '/fork', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          colleagueUser: colleagueUser,
          senderUser: self.currentUser
        })
      })
        .then(function (r) {
          if (!r.ok) throw new Error('Status ' + r.status);
          return r.json();
        })
        .then(function (data) {
          if (data && (data.project || data.success)) {
            self.closeModal('shareModal');
            self.fetchProjects();
            if (typeof showToast === 'function') {
              var pTitle = (data.project && data.project.title) || (original.title + ' (Copy)');
              showToast('✓ Created copy for ' + colleagueUser.name + ': "' + pTitle + '"');
            }
          } else {
            fallbackColleagueCopy();
          }
        })
        .catch(function () {
          fallbackColleagueCopy();
        });
    },

    showCopyNotification: function (originalTitle, copyTitle) {
      var banner = document.getElementById('colleagueCopyBanner');
      if (!banner) return;
      banner.innerHTML = '<div class="cc-banner-inner">' +
        '<div class="cc-banner-left">' +
        '<span class="cc-icon">⑂</span>' +
        '<div>' +
        '<strong>Working in an Isolated Copy</strong>' +
        '<p>Branched from "<em>' + originalTitle + '</em>". Your edits will be saved to "<strong>' + copyTitle + '</strong>" and will never overwrite the original master file.</p>' +
        '</div>' +
        '</div>' +
        '<button class="cc-close" onclick="this.parentElement.parentElement.classList.remove(\'is-shown\')">&times;</button>' +
        '</div>';
      banner.classList.add('is-shown');
      setTimeout(function () {
        banner.classList.remove('is-shown');
      }, 9000);
    },

    openShareModal: function (projectId) {
      var project = this.projects.find(function (p) { return p.id === projectId; });
      if (!project) return;

      var modal = document.getElementById('shareModal');
      if (!modal) return;

      var titleEl = document.getElementById('shareProjTitle');
      if (titleEl) titleEl.textContent = project.title;

      var shareUrl = window.location.origin + '?share=' + project.id + '&mode=copy';
      var linkInput = document.getElementById('shareLinkInput');
      if (linkInput) linkInput.value = shareUrl;

      // Populate colleague list
      var colContainer = document.getElementById('colleaguesList');
      if (colContainer) {
        var self = this;
        var colleagueHtml = '';
        var otherUsers = this.users.filter(function (u) { return u.id !== self.currentUser.id; });
        if (!otherUsers.length) {
          colleagueHtml = '<div class="no-colleagues">No other colleagues found. Add one in User Management.</div>';
        } else {
          otherUsers.forEach(function (u) {
            colleagueHtml += '<div class="colleague-row">' +
              '<div class="col-info">' +
              '<span class="u-avatar small">' + (u.avatar || 'US') + '</span>' +
              '<div><strong>' + u.name + '</strong><span>' + u.email + ' • ' + (u.role || 'Colleague') + '</span></div>' +
              '</div>' +
              '<button class="btn send-copy-btn" data-uid="' + u.id + '">Send Copy ⑂</button>' +
              '</div>';
          });
        }
        colContainer.innerHTML = colleagueHtml;

        // Bind Send Copy buttons
        colContainer.querySelectorAll('.send-copy-btn').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var uid = this.getAttribute('data-uid');
            var colUser = self.users.find(function (u) { return u.id === uid; });
            if (colUser) {
              self.forkProjectForColleague(project.id, colUser);
            }
          });
        });
      }

      modal.setAttribute('data-proj-id', projectId);
      modal.classList.add('is-open');
    },

    deleteProject: function (id) {
      var project = this.projects.find(function (p) { return p.id === id; });
      var title = project ? project.title : 'this project';
      if (!confirm('Are you sure you want to delete "' + title + '"? This will remove it from PostgreSQL.')) return;

      var self = this;
      OrbixProjects.apiFetch('/api/projects/' + id, { method: 'DELETE' })
        .then(function (r) { return r.json(); })
        .then(function () {
          if (self.activeProjectId === id) {
            self.activeProjectId = null;
            if (self.currentUser) {
              try { localStorage.removeItem('orbix_active_proj_' + self.currentUser.id); } catch (e) { }
            }
            if (window.OrbixUI && typeof window.OrbixUI.resetProject === 'function') {
              window.OrbixUI.resetProject('New Project');
            }
          }
          self.fetchProjects();
          if (typeof showToast === 'function') {
            showToast('Deleted project: ' + title);
          }
        });
    },

    isBusinessHeadUser: function (u) {
      if (!u || !u.name) return false;
      var desig = String(u.designation || '').trim();
      return /\b(bh|business\s*head|branch\s*head)\b/i.test(desig);
    },

    getBusinessHeadUsers: function () {
      var self = this;
      var list = [];
      var namesSeen = {};
      if (this.users && this.users.length) {
        this.users.forEach(function (u) {
          if (!self.isBusinessHeadUser(u)) return;
          var cleanName = String(u.name || '').trim();
          var key = cleanName.toLowerCase();
          if (cleanName && !namesSeen[key]) {
            namesSeen[key] = true;
            list.push({ name: cleanName, designation: String(u.designation || 'Business Head').trim() });
          }
        });
      }
      if (!list.length) {
        list.push({ name: 'Sangathamizh', designation: 'Business Head' });
      }
      return list;
    },

    _fillBhSelect: function (select, bhList, preserveVal) {
      if (!select || !select.appendChild || typeof document.createElement !== 'function') return;
      var currentVal = (preserveVal !== undefined && preserveVal !== null) ? String(preserveVal).trim() : select.value;
      select.innerHTML = '<option value="" disabled selected>-- Select Business Head (BH) --</option>';

      var hasCurrent = false;
      bhList.forEach(function (bh) {
        var opt = document.createElement('option');
        opt.value = bh.name;
        opt.textContent = bh.name;
        select.appendChild(opt);
        if (currentVal && bh.name.toLowerCase() === currentVal.toLowerCase()) {
          hasCurrent = true;
          currentVal = bh.name;
        }
      });

      if (preserveVal && currentVal && !hasCurrent) {
        var legacyOpt = document.createElement('option');
        legacyOpt.value = currentVal;
        legacyOpt.textContent = currentVal;
        select.appendChild(legacyOpt);
      }

      if (currentVal) select.value = currentVal;
    },

    populateBhDropdown: function (editPreserveVal) {
      var bhList = this.getBusinessHeadUsers();
      this._fillBhSelect(document.getElementById('newProjBhName'), bhList);
      this._fillBhSelect(document.getElementById('editProjBhName'), bhList, editPreserveVal);
    },

    openEditProjectModal: function (projectId) {
      var self = this;
      var modal = document.getElementById('editProjectMetaModal');
      if (!modal) return;
      var targetId = projectId || self.activeProjectId;
      var proj = (self.projects || []).find(function (p) { return p && String(p.id) === String(targetId); }) || null;
      var liveMeta = (window.OrbixUI && window.OrbixUI.project && String(self.activeProjectId) === String(targetId))
        ? (window.OrbixUI.project.meta || {})
        : {};
      var det = (proj && proj.data && proj.data.details) ? proj.data.details : {};

      var existingTitle = (proj && proj.title) || liveMeta.title || det.title || (proj && proj.client) || liveMeta.clientName || '';
      var existingClient = (proj && proj.client) || liveMeta.clientName || det.clientName || '';
      var existingContact = (proj && (proj.contact_number || proj.contactNumber)) || liveMeta.phone || liveMeta.contactNumber || det.contactNumber || det.phone || '';
      var existingLoc = (proj && proj.location) || liveMeta.siteAddress || liveMeta.siteLocation || liveMeta.location || det.location || det.siteAddress || '';
      var existingBh = (proj && (proj.bh_name || proj.bhName)) || liveMeta.bhName || liveMeta.designerName || det.bhName || det.designerName || '';
      var existingDt = (proj && (proj.date_time || proj.dateTime)) || liveMeta.dateTime || liveMeta.dateCreated || det.dateTime || det.dateCreated || '';
      var existingCp = (proj && (proj.cp_code || proj.cpCode)) || liveMeta.cpCode || liveMeta.quoteId || det.cpCode || det.quoteId || '';

      var idInp = document.getElementById('editProjId');
      var titleInp = document.getElementById('editProjTitle');
      var clientInp = document.getElementById('editProjClient');
      var contactInp = document.getElementById('editProjContact');
      var locInp = document.getElementById('editProjLocation');
      var bhSel = document.getElementById('editProjBhName');
      var dtInp = document.getElementById('editProjDateTime');
      var cpInp = document.getElementById('editProjCpCode');

      if (idInp) idInp.value = targetId || '';
      if (titleInp) titleInp.value = existingTitle;
      if (clientInp) clientInp.value = existingClient;
      if (contactInp) contactInp.value = existingContact;
      if (locInp) locInp.value = existingLoc;
      if (bhSel) {
        self.populateBhDropdown(existingBh);
        if (existingBh) bhSel.value = existingBh;
      }
      if (dtInp) dtInp.value = existingDt;
      if (cpInp) cpInp.value = existingCp;

      modal.classList.add('is-open');
      if (titleInp) setTimeout(function () { titleInp.focus(); }, 60);
    },

    saveEditedProjectDetails: function () {
      var self = this;
      var targetId = (document.getElementById('editProjId') && document.getElementById('editProjId').value) || self.activeProjectId;
      var titleVal = (document.getElementById('editProjTitle') && document.getElementById('editProjTitle').value || '').trim();
      var clientVal = (document.getElementById('editProjClient') && document.getElementById('editProjClient').value || '').trim();
      var contactVal = (document.getElementById('editProjContact') && document.getElementById('editProjContact').value || '').trim();
      var locVal = (document.getElementById('editProjLocation') && document.getElementById('editProjLocation').value || '').trim();
      var bhVal = (document.getElementById('editProjBhName') && document.getElementById('editProjBhName').value || '').trim();
      var dtVal = (document.getElementById('editProjDateTime') && document.getElementById('editProjDateTime').value || '').trim();
      var cpVal = (document.getElementById('editProjCpCode') && document.getElementById('editProjCpCode').value || '').trim();

      var finalTitle = titleVal || (clientVal + (locVal ? ' (' + locVal + ')' : '')) || 'Untitled Project';

      // 1. Update local project record immediately
      var curProj = (self.projects || []).find(function (p) { return p && String(p.id) === String(targetId); });
      if (curProj) {
        curProj.title = finalTitle;
        curProj.client = clientVal;
        curProj.contact_number = contactVal;
        curProj.location = locVal;
        curProj.bh_name = bhVal;
        curProj.date_time = dtVal;
        curProj.cp_code = cpVal;
        curProj.data = curProj.data || {};
        curProj.data.details = Object.assign({}, curProj.data.details || {}, {
          title: finalTitle,
          clientName: clientVal,
          contactNumber: contactVal,
          phone: contactVal,
          location: locVal,
          siteAddress: locVal,
          bhName: bhVal,
          designerName: bhVal,
          dateTime: dtVal,
          dateCreated: dtVal,
          cpCode: cpVal,
          quoteId: cpVal
        });
        if (curProj.data.plan && curProj.data.plan.meta) {
          curProj.data.plan.meta.title = finalTitle;
          curProj.data.plan.meta.clientName = clientVal;
          curProj.data.plan.meta.phone = contactVal;
          curProj.data.plan.meta.contactNumber = contactVal;
          curProj.data.plan.meta.siteAddress = locVal;
          curProj.data.plan.meta.siteLocation = locVal;
          curProj.data.plan.meta.location = locVal;
          curProj.data.plan.meta.bhName = bhVal;
          curProj.data.plan.meta.designerName = bhVal;
          curProj.data.plan.meta.dateTime = dtVal;
          curProj.data.plan.meta.dateCreated = dtVal;
          curProj.data.plan.meta.cpCode = cpVal;
          curProj.data.plan.meta.quoteId = cpVal;
        }
      }

      // 2. If this project is currently open in the active workspace, sync OrbixUI.project.meta too
      if (window.OrbixUI && window.OrbixUI.project && String(self.activeProjectId) === String(targetId)) {
        var meta = window.OrbixUI.project.meta = window.OrbixUI.project.meta || {};
        meta.title = finalTitle;
        meta.clientName = clientVal;
        meta.phone = contactVal;
        meta.contactNumber = contactVal;
        meta.siteAddress = locVal;
        meta.siteLocation = locVal;
        meta.location = locVal;
        meta.bhName = bhVal;
        meta.designerName = bhVal;
        meta.dateTime = dtVal;
        meta.dateCreated = dtVal;
        meta.cpCode = cpVal;
        meta.quoteId = cpVal || meta.quoteId || '';
        if (typeof window.OrbixUI.saveToLocalStorage === 'function') window.OrbixUI.saveToLocalStorage();
        if (typeof window.OrbixUI.renderBOQ === 'function') window.OrbixUI.renderBOQ();
        if (typeof window.OrbixUI.updateProjectDetailsBadges === 'function') window.OrbixUI.updateProjectDetailsBadges();
      }

      self._persistLightweightProjectList();
      self.renderProjectsList();

      // 3. Persist metadata update directly to PostgreSQL (safe metadata-only PUT — never wipes walls/units!)
      if (targetId) {
        var updatePayload = {
          title: finalTitle,
          client: clientVal,
          contact_number: contactVal,
          location: locVal,
          bh_name: bhVal,
          date_time: dtVal,
          cp_code: cpVal,
          data: {
            details: {
              title: finalTitle,
              clientName: clientVal,
              contactNumber: contactVal,
              phone: contactVal,
              location: locVal,
              siteAddress: locVal,
              bhName: bhVal,
              designerName: bhVal,
              dateTime: dtVal,
              dateCreated: dtVal,
              cpCode: cpVal,
              quoteId: cpVal
            }
          }
        };
        OrbixProjects.apiFetch('/api/projects/' + encodeURIComponent(targetId), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updatePayload)
        })
          .then(function (r) {
            if (!r.ok) return r.json().then(function (e) { throw new Error((e && e.error) || ('Status ' + r.status)); });
            return r.json();
          })
          .then(function (res) {
            if (res && res.project && curProj) {
              Object.assign(curProj, res.project);
              self._persistLightweightProjectList();
              self.renderProjectsList();
            }
            if (typeof self.showToast === 'function') self.showToast('Project details updated & saved!', 'success');
            else if (typeof showToast === 'function') showToast('Project details updated & saved!');
          })
          .catch(function (err) {
            console.warn('[OrbixProjects] Edit project details error:', err);
            if (typeof self.showToast === 'function') self.showToast('Saved locally (' + (err && err.message ? err.message : 'sync pending') + ')', 'warning');
          });
      }

      self.closeModal('editProjectMetaModal');
    },

    openCreateModal: function () {
      this.populateBhDropdown();
      if (!this.users || !this.users.length) {
        this.fetchUsers();
      }
      var modal = document.getElementById('createProjectModal');
      if (modal) {
        var dtInput = document.getElementById('newProjDateTime');
        if (dtInput) {
          var now = new Date();
          var localIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
          dtInput.value = localIso;
        }
        var clientInput = document.getElementById('newProjClient');
        if (clientInput) {
          setTimeout(function () { clientInput.focus(); }, 100);
        }
        modal.classList.add('is-open');
      }
    },

    closeModal: function (modalId) {
      var modal = document.getElementById(modalId);
      if (modal) modal.classList.remove('is-open');
      if (modalId === 'userModal' && window.location.pathname === '/users') {
        if (root.OrbixRouter) {
          var activeTab = document.querySelector('.topbar .views .vtab.is-on');
          var activeView = activeTab ? activeTab.getAttribute('data-view') : 'home';
          root.OrbixRouter.updateUrl(activeView, false);
        }
      }
    },

    initEventListeners: function () {
      var self = this;

      // Filter Chips (All Projects / My Projects / Shared with Me)
      var filterButtons = document.querySelectorAll('.pfilter-btn');
      filterButtons.forEach(function (btn) {
        btn.addEventListener('click', function () {
          filterButtons.forEach(function (b) { b.classList.remove('is-active'); });
          btn.classList.add('is-active');
          self.filter = btn.getAttribute('data-filter') || 'all';
          self.currentPage = 1;
          self._ensureAllProjectsLoaded();
          self.renderProjectsList();
        });
      });

      // Filter by BH & Filter by User Dropdowns
      var bhBtn = document.getElementById('bhFilterBtn');
      var bhMenu = document.getElementById('bhFilterMenu');
      var bhClear = document.getElementById('bhFilterClear');
      var bhSearch = document.getElementById('bhFilterSearch');
      var userBtn = document.getElementById('userFilterBtn');
      var userMenu = document.getElementById('userFilterMenu');
      var userClear = document.getElementById('userFilterClear');
      var userSearch = document.getElementById('userFilterSearch');
      var clearAllBtn = document.getElementById('clearProjectFiltersBtn');

      if (bhBtn && bhMenu) {
        bhBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          var willOpen = bhMenu.hidden;
          self._closeProjectFilterMenus();
          if (willOpen) {
            self._ensureAllProjectsLoaded();
            self.updateFilterCountsAndMenus();
            bhMenu.hidden = false;
            bhBtn.classList.add('is-open');
            bhBtn.setAttribute('aria-expanded', 'true');
            if (bhSearch) {
              bhSearch.value = '';
              setTimeout(function () { bhSearch.focus(); }, 20);
            }
          }
        });
        bhMenu.addEventListener('click', function (e) { e.stopPropagation(); });
      }
      if (bhClear) {
        bhClear.addEventListener('click', function (e) {
          e.stopPropagation();
          self.bhFilter = '';
          self.currentPage = 1;
          self._closeProjectFilterMenus();
          self.renderProjectsList();
        });
      }
      if (bhSearch) {
        bhSearch.addEventListener('input', function () {
          self._renderFilterDropdownList(
            document.getElementById('bhFilterList'),
            self._bhFilterItems || [],
            self.bhFilter,
            'All BHs',
            self._bhFilterTotal || 0,
            function (val) {
              self.bhFilter = val;
              self.currentPage = 1;
              self._ensureAllProjectsLoaded();
              self._closeProjectFilterMenus();
              self.renderProjectsList();
            },
            bhSearch.value
          );
        });
      }

      if (userBtn && userMenu) {
        userBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          var willOpen = userMenu.hidden;
          self._closeProjectFilterMenus();
          if (willOpen) {
            self._ensureAllProjectsLoaded();
            self.updateFilterCountsAndMenus();
            userMenu.hidden = false;
            userBtn.classList.add('is-open');
            userBtn.setAttribute('aria-expanded', 'true');
            if (userSearch) {
              userSearch.value = '';
              setTimeout(function () { userSearch.focus(); }, 20);
            }
          }
        });
        userMenu.addEventListener('click', function (e) { e.stopPropagation(); });
      }
      if (userClear) {
        userClear.addEventListener('click', function (e) {
          e.stopPropagation();
          self.creatorFilter = '';
          self.currentPage = 1;
          self._closeProjectFilterMenus();
          self.renderProjectsList();
        });
      }
      if (userSearch) {
        userSearch.addEventListener('input', function () {
          self._renderFilterDropdownList(
            document.getElementById('userFilterList'),
            self._userFilterItems || [],
            self.creatorFilter,
            'All Users',
            self._userFilterTotal || 0,
            function (val) {
              self.creatorFilter = val;
              self.currentPage = 1;
              self._ensureAllProjectsLoaded();
              self._closeProjectFilterMenus();
              self.renderProjectsList();
            },
            userSearch.value
          );
        });
      }

      if (clearAllBtn) {
        clearAllBtn.addEventListener('click', function () {
          self.clearProjectFilters(false);
        });
      }

      document.addEventListener('click', function () {
        self._closeProjectFilterMenus();
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') self._closeProjectFilterMenus();
      });

      // Search input (multi-token instant search + Enter/Escape + inline clear button)
      var searchInput = document.getElementById('projectSearchInput');
      var searchClearBtn = document.getElementById('projectSearchClearBtn');
      if (searchInput) {
        var debounce = null;
        var applySearchNow = function () {
          clearTimeout(debounce);
          self.searchQuery = searchInput.value.trim();
          self.currentPage = 1;
          if (searchClearBtn) searchClearBtn.hidden = !self.searchQuery;
          if (self.searchQuery) self._ensureAllProjectsLoaded();
          self.renderProjectsList();
        };
        searchInput.addEventListener('input', function () {
          if (searchClearBtn) searchClearBtn.hidden = !searchInput.value.trim();
          clearTimeout(debounce);
          debounce = setTimeout(applySearchNow, 60);
        });
        searchInput.addEventListener('change', applySearchNow);
        searchInput.addEventListener('search', applySearchNow);
        searchInput.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') {
            e.preventDefault();
            applySearchNow();
          } else if (e.key === 'Escape' && searchInput.value) {
            e.stopPropagation();
            searchInput.value = '';
            applySearchNow();
          }
        });
      }
      if (searchClearBtn && searchInput) {
        searchClearBtn.addEventListener('click', function () {
          searchInput.value = '';
          self.searchQuery = '';
          self.currentPage = 1;
          searchClearBtn.hidden = true;
          self.renderProjectsList();
          searchInput.focus();
        });
      }

      // Create Project Button on Home
      var createBtn = document.getElementById('homeCreateProjectBtn');
      if (createBtn) {
        createBtn.addEventListener('click', function () {
          self.openCreateModal();
        });
      }

      // Global Edit Project Details Form Submit (works from Dashboard Cards, Copied Projects & BOQ!)
      var editMetaForm = document.getElementById('editProjectMetaForm');
      if (editMetaForm && !editMetaForm._orbixProjBound) {
        editMetaForm._orbixProjBound = true;
        editMetaForm.addEventListener('submit', function (e) {
          e.preventDefault();
          self.saveEditedProjectDetails();
        });
      }

      // Create Project Form Submit
      var createForm = document.getElementById('createProjectForm');
      if (createForm) {
        createForm.addEventListener('submit', function (e) {
          e.preventDefault();
          var titleEl = document.getElementById('newProjTitle');
          var clientEl = document.getElementById('newProjClient');
          var contactEl = document.getElementById('newProjContact');
          var locationEl = document.getElementById('newProjLocation');
          var bhNameEl = document.getElementById('newProjBhName');
          var dtEl = document.getElementById('newProjDateTime');
          var cpEl = document.getElementById('newProjCpCode');

          var customTitle = titleEl ? titleEl.value.trim() : '';
          var client = clientEl ? clientEl.value.trim() : '';
          var contact = contactEl ? contactEl.value.trim() : '';
          var location = locationEl ? locationEl.value.trim() : '';
          var bhName = bhNameEl ? bhNameEl.value.trim() : '';
          var dateTime = dtEl ? dtEl.value.trim() : '';
          var cpCode = cpEl ? cpEl.value.trim() : '';

          if (!client) {
            alert('Please enter client name');
            if (clientEl) clientEl.focus();
            return;
          }

          if (!bhName) bhName = 'Sangathamizh';
          if (!dateTime) dateTime = new Date().toISOString();
          if (!cpCode) cpCode = 'CP-' + Math.floor(1000 + Math.random() * 9000);

          // Never bake BH name into the project title!
          var title = customTitle || (client + (location ? ' (' + location + ')' : ''));

          var freshPlan = (window.OrbixCore && typeof window.OrbixCore.createProject === 'function')
            ? window.OrbixCore.createProject(title)
            : {
              schemaVersion: '1.0.0',
              id: 'proj_' + Date.now().toString(36),
              meta: { title: title, clientName: client, designerName: bhName },
              plan: { gridSize: 100, walls: [], openings: [], rooms: [], furniture: [] }
            };
          if (freshPlan.meta) {
            freshPlan.meta.clientName = client;
            freshPlan.meta.phone = contact;
            freshPlan.meta.contactNumber = contact;
            freshPlan.meta.siteAddress = location;
            freshPlan.meta.siteLocation = location;
            freshPlan.meta.designerName = bhName || (self.currentUser ? self.currentUser.name : 'Sangathamizh');
            freshPlan.meta.bhName = bhName;
            freshPlan.meta.dateTime = dateTime;
            freshPlan.meta.dateCreated = dateTime;
            freshPlan.meta.cpCode = cpCode;
            freshPlan.meta.quoteId = cpCode;
            freshPlan.meta.status = 'Approved Estimate';
          }

          var payload = {
            title: title,
            client: client,
            contact_number: contact,
            location: location,
            bh_name: bhName,
            date_time: dateTime,
            cp_code: cpCode,
            type: 'Interior CAD',
            boards_est: 0,
            units_count: 0,
            data: {
              units: [], // Clean slate for new project!
              plan: freshPlan,
              details: {
                clientName: client,
                contactNumber: contact,
                phone: contact,
                location: location,
                siteAddress: location,
                bhName: bhName,
                designerName: bhName || (self.currentUser ? self.currentUser.name : 'Sangathamizh'),
                dateTime: dateTime,
                dateCreated: dateTime,
                cpCode: cpCode,
                quoteId: cpCode
              }
            },
            currentUser: self.currentUser
          };

          OrbixProjects.apiFetch('/api/projects', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
          })
            .then(function (r) {
              if (!r.ok) {
                return r.json().then(function (errData) {
                  throw new Error(errData.error || ('Server returned ' + r.status));
                }).catch(function (parseErr) {
                  throw new Error(parseErr.message || ('Server returned ' + r.status));
                });
              }
              return r.json();
            })
            .then(function (data) {
              var newProj = (data && (data.project || (data.id && data))) || null;
              if (newProj && newProj.id) {
                newProj.title = newProj.title || newProj.name || payload.title;
                newProj.client = newProj.client || payload.client;
                newProj.owner_name = newProj.owner_name || newProj.ownerName || (self.currentUser ? self.currentUser.name : 'Cookscape Designer');
                newProj.owner_email = newProj.owner_email || newProj.ownerEmail || (self.currentUser ? self.currentUser.email : 'designer@cookscape.com');
                newProj.created_by = newProj.created_by || newProj.createdBy || (self.currentUser ? self.currentUser.id : 'usr_admin');
                newProj.created_at = newProj.created_at || (newProj.createdAt ? (typeof newProj.createdAt.toISOString === 'function' ? newProj.createdAt.toISOString() : String(newProj.createdAt)) : new Date().toISOString());
                newProj.updated_at = newProj.updated_at || (newProj.updatedAt ? (typeof newProj.updatedAt.toISOString === 'function' ? newProj.updatedAt.toISOString() : String(newProj.updatedAt)) : newProj.created_at);
                newProj.units_count = newProj.units_count !== undefined ? newProj.units_count : (newProj.unitsCount ?? 0);
                newProj.boards_est = newProj.boards_est !== undefined ? newProj.boards_est : (newProj.boardsEst ?? 0);
                newProj.is_shared = newProj.is_shared !== undefined ? newProj.is_shared : (newProj.isShared ?? false);
                newProj.fork_count = newProj.fork_count !== undefined ? newProj.fork_count : (newProj.forkCount ?? 0);
                if (!newProj.data) newProj.data = payload.data;
                if (!newProj.contact_number) newProj.contact_number = payload.contact_number;
                if (!newProj.location) newProj.location = payload.location;
                if (!newProj.bh_name) newProj.bh_name = payload.bh_name;
                if (!newProj.date_time) newProj.date_time = payload.date_time;
                if (!newProj.cp_code) newProj.cp_code = payload.cp_code;

                self.projects = self.projects || [];
                var existsIdx = self.projects.findIndex(function (p) { return p.id === newProj.id; });
                if (existsIdx >= 0) {
                  self.projects[existsIdx] = newProj;
                } else {
                  self.projects.unshift(newProj);
                }

                // Initialize fresh local draft for this new project (clears old project units)
                var uId = self.currentUser ? self.currentUser.id : 'anon';
                self._persistLightweightProjectList();
                try {
                  localStorage.setItem('orbix_active_proj_' + uId, newProj.id);
                  localStorage.setItem('orbix_active_project_id', newProj.id);
                  var projDraftKey = 'orbix_project_' + uId + '_' + newProj.id;
                  localStorage.setItem(projDraftKey, JSON.stringify(payload.data.plan));
                  localStorage.setItem('orbix_working_project_draft', JSON.stringify({
                    projectId: newProj.id,
                    userId: uId,
                    timestamp: Date.now(),
                    plan: payload.data.plan,
                    units: []
                  }));
                } catch (e) { }

                if (window.S) {
                  window.S.units = [];
                  window.S.active = 0;
                  if (typeof window.renderRail === 'function') window.renderRail();
                  if (typeof window.renderLegend === 'function') window.renderLegend();
                  if (typeof window.renderFoot === 'function') window.renderFoot();
                  if (typeof window.renderAll === 'function') window.renderAll();
                }
                if (window.OrbixUI) {
                  window.OrbixUI._underlayLoadSeq = (window.OrbixUI._underlayLoadSeq || 0) + 1;
                  if (window.OrbixUI.editor) {
                    window.OrbixUI.editor.underlay = { img: null, dataUrl: null, calibPoints: [] };
                  }
                  var uCtrlNew = document.getElementById('planUnderlayControls');
                  if (uCtrlNew) uCtrlNew.style.display = 'none';
                }
                try { localStorage.removeItem('cupboard-cad'); } catch (e) { }

                self.closeModal('createProjectModal');
                createForm.reset();
                self.renderProjectsList();
                self.openProject(newProj, true);
                if (typeof showToast === 'function') {
                  showToast('✓ Project "' + newProj.title + '" created successfully');
                }
              } else {
                throw new Error((data && data.error) || 'Server did not return created project');
              }
            })
            .catch(function (err) {
              console.warn('Backend project creation failed, creating locally:', err);
              var newId = 'proj_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
              var fallbackProj = {
                id: newId,
                title: payload.title,
                client: payload.client,
                contact_number: payload.contact_number,
                location: payload.location,
                bh_name: payload.bh_name,
                date_time: payload.date_time,
                cp_code: payload.cp_code,
                type: payload.type,
                status: 'Draft',
                created_by: (self.currentUser ? self.currentUser.id : 'usr_admin'),
                owner_name: (self.currentUser ? self.currentUser.name : 'Cookscape Admin'),
                owner_email: (self.currentUser ? self.currentUser.email : 'admin@cookscape.com'),
                units_count: 0,
                boards_est: 0,
                data: payload.data,
                is_shared: false,
                fork_count: 0,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
              };
              self.projects = self.projects || [];
              self.projects.unshift(fallbackProj);
              var uId = self.currentUser ? self.currentUser.id : 'anon';
              try {
                localStorage.setItem('orbix_active_proj_' + uId, newId);
                var localKey = 'orbix_local_projects_' + uId;
                localStorage.setItem(localKey, JSON.stringify(self.projects));
                var projDraftKey = 'orbix_project_' + uId + '_' + newId;
                localStorage.setItem(projDraftKey, JSON.stringify(payload.data.plan));
                localStorage.setItem('orbix_working_project_draft', JSON.stringify({
                  projectId: newId,
                  userId: uId,
                  timestamp: Date.now(),
                  plan: payload.data.plan,
                  units: []
                }));
              } catch (e) { }
              if (window.S) {
                window.S.units = [];
                window.S.active = 0;
                if (typeof window.renderRail === 'function') window.renderRail();
                if (typeof window.renderLegend === 'function') window.renderLegend();
                if (typeof window.renderFoot === 'function') window.renderFoot();
                if (typeof window.renderAll === 'function') window.renderAll();
              }
              if (window.OrbixUI) {
                window.OrbixUI._underlayLoadSeq = (window.OrbixUI._underlayLoadSeq || 0) + 1;
                if (window.OrbixUI.editor) {
                  window.OrbixUI.editor.underlay = { img: null, dataUrl: null, calibPoints: [] };
                }
                var uCtrlFb = document.getElementById('planUnderlayControls');
                if (uCtrlFb) uCtrlFb.style.display = 'none';
              }
              try { localStorage.removeItem('cupboard-cad'); } catch (e) { }

              self.closeModal('createProjectModal');
              createForm.reset();
              self.renderProjectsList();
              self.openProject(fallbackProj, true);
              if (typeof showToast === 'function') {
                showToast('✓ Project "' + fallbackProj.title + '" created');
              }
            });
        });
      }

      // Admin Create Employee Form
      var createEmpForm = document.getElementById('createEmployeeForm');
      if (createEmpForm) {
        createEmpForm.addEventListener('submit', function (e) {
          e.preventDefault();
          if (!self.isAdmin()) {
            if (typeof showToast === 'function') showToast('Only Admin can create new employees.');
            return;
          }
          var name = document.getElementById('newEmpName').value.trim();
          var username = document.getElementById('newEmpUsername').value.trim();
          var email = document.getElementById('newEmpEmail').value.trim();
          var phoneEl = document.getElementById('newEmpPhone');
          var phone = phoneEl ? phoneEl.value.trim() : '';
          var password = document.getElementById('newEmpPassword').value;
          var title = document.getElementById('newEmpTitle').value.trim() || 'Modular Designer';
          var role = document.getElementById('newEmpRole').value || 'employee';

          if (!name || !email) return;
          if (!password || password.length < 6) {
            alert('Please enter a password of at least 6 characters.');
            return;
          }

          var initials = name.split(' ').map(function (n) { return n[0]; }).join('').toUpperCase().substring(0, 2) || 'EM';

          var payload = {
            name: name,
            username: username,
            email: email,
            phone: phone,
            password: password,
            role: role,
            designation: title,
            company: 'Studio@IB',
            avatar: initials
          };

          OrbixProjects.apiFetch('/api/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          })
            .then(function (r) {
              if (!r.ok) {
                return r.json().then(function (errData) {
                  throw new Error(errData.error || ('Server returned ' + r.status));
                }).catch(function (parseErr) {
                  throw new Error(parseErr.message || ('Server returned ' + r.status));
                });
              }
              return r.json();
            })
            .then(function (data) {
              if (data.user) {
                createEmpForm.reset();
                var alertBox = document.getElementById('empCreatedAlert');
                if (alertBox) {
                  var elName = document.getElementById('ecaName');
                  var elUser = document.getElementById('ecaUsername');
                  var elEmail = document.getElementById('ecaEmail');
                  var elPhone = document.getElementById('ecaPhone');
                  var elPass = document.getElementById('ecaPassword');
                  var elRole = document.getElementById('ecaRole');
                  if (elName) elName.textContent = data.user.name;
                  if (elUser) elUser.textContent = data.user.username || data.user.id;
                  if (elEmail) elEmail.textContent = data.user.email;
                  if (elPhone) elPhone.textContent = data.user.phone || phone || '—';
                  if (elPass) elPass.textContent = data.user.password || password;
                  if (elRole) elRole.textContent = data.user.role === 'admin' ? 'Admin' : 'Employee';
                  alertBox.style.display = 'flex';
                }

                self.fetchUsers(function () {
                  self.openUserModal();
                });
                if (typeof showToast === 'function') {
                  showToast('✓ Employee account created: ' + data.user.name);
                }
              } else {
                throw new Error(data.error || 'Server did not return created user');
              }
            })
            .catch(function (err) {
              console.error('Backend employee creation failed:', err);
              var errorMsg = err.message || 'Server error';
              if (errorMsg.includes('401') || errorMsg.includes('Unauthorized') || errorMsg.includes('session required')) {
                errorMsg = 'Session expired or not signed in. Please sign in as Admin.';
              } else if (errorMsg.includes('403') || errorMsg.includes('Forbidden')) {
                errorMsg = 'Administrator privileges required to add employees.';
              }
              alert('Could not save user to PostgreSQL database:\n\n' + errorMsg);
              if (typeof showToast === 'function') {
                showToast('❌ Failed to create user in database: ' + errorMsg, 'error');
              }
            });
        });
      }

      // Dismiss employee created alert
      var dismissEcaBtn = document.getElementById('ecaDismissBtn');
      if (dismissEcaBtn) {
        dismissEcaBtn.addEventListener('click', function () {
          var alertBox = document.getElementById('empCreatedAlert');
          if (alertBox) alertBox.style.display = 'none';
        });
      }

      // Topbar Menu Scroll Arrows (Left / Right)
      var navEl = document.getElementById('topbarViewsNav');
      var navLeftBtn = document.getElementById('navScrollLeftBtn');
      var navRightBtn = document.getElementById('navScrollRightBtn');
      this._updateNavScrollArrows = function () {
        if (!navEl || !navLeftBtn || !navRightBtn) return;
        var maxScroll = Math.max(0, navEl.scrollWidth - navEl.clientWidth);
        var hasOverflow = maxScroll > 4;
        navLeftBtn.hidden = !hasOverflow;
        navRightBtn.hidden = !hasOverflow;
        if (hasOverflow) {
          navLeftBtn.disabled = navEl.scrollLeft <= 2;
          navRightBtn.disabled = navEl.scrollLeft >= (maxScroll - 2);
        }
      };
      if (navEl && navLeftBtn && navRightBtn) {
        navLeftBtn.addEventListener('click', function () {
          navEl.scrollBy({ left: -180, behavior: 'smooth' });
        });
        navRightBtn.addEventListener('click', function () {
          navEl.scrollBy({ left: 180, behavior: 'smooth' });
        });
        navEl.addEventListener('scroll', self._updateNavScrollArrows);
        window.addEventListener('resize', self._updateNavScrollArrows);
        if (typeof ResizeObserver === 'function') {
          try {
            var ro = new ResizeObserver(function () { self._updateNavScrollArrows(); });
            ro.observe(navEl);
          } catch (_) { }
        }
        setTimeout(self._updateNavScrollArrows, 120);
        setTimeout(self._updateNavScrollArrows, 600);
      }

      // Nearby User Quick Popover Menu (Icon + Role -> Popover with Profile & Logout)
      var userBtn = document.getElementById('userAvatarBtn');
      var userQuickMenu = document.getElementById('userQuickMenu');
      var uqProfileBtn = document.getElementById('uqOpenProfileBtn');
      self.closeUserQuickMenu = function () {
        if (userQuickMenu) userQuickMenu.hidden = true;
        if (userBtn) {
          userBtn.classList.remove('is-menu-open');
          userBtn.setAttribute('aria-expanded', 'false');
        }
      };
      if (userBtn) {
        userBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          if (!userQuickMenu) {
            self.openUserModal();
            return;
          }
          var willOpen = userQuickMenu.hidden;
          self._closeProjectFilterMenus();
          if (willOpen) {
            if (typeof userBtn.getBoundingClientRect === 'function') {
              var rect = userBtn.getBoundingClientRect();
              userQuickMenu.style.top = Math.round(rect.bottom + 8) + 'px';
              var rightGap = Math.max(12, Math.round(window.innerWidth - rect.right));
              userQuickMenu.style.right = rightGap + 'px';
            }
            userQuickMenu.hidden = false;
            userBtn.classList.add('is-menu-open');
            userBtn.setAttribute('aria-expanded', 'true');
          } else {
            self.closeUserQuickMenu();
          }
        });
      }
      if (userQuickMenu) {
        userQuickMenu.addEventListener('click', function (e) { e.stopPropagation(); });
      }
      if (uqProfileBtn) {
        uqProfileBtn.addEventListener('click', function () {
          self.closeUserQuickMenu();
          self.openUserModal();
        });
      }
      document.addEventListener('click', function () {
        if (typeof self.closeUserQuickMenu === 'function') self.closeUserQuickMenu();
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && typeof self.closeUserQuickMenu === 'function') {
          self.closeUserQuickMenu();
        }
      });

      // Logout buttons
      var handleLogout = function () {
        if (typeof self.closeUserQuickMenu === 'function') self.closeUserQuickMenu();
        self.logout();
      };
      var logoutBtn = document.getElementById('userLogoutBtn');
      if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);
      var modalSignOut = document.getElementById('modalSignOutBtn');
      if (modalSignOut) modalSignOut.addEventListener('click', handleLogout);

      // Full-Screen Login Form Submission (#authLoginForm)
      var authPageForm = document.getElementById('authLoginForm');
      if (authPageForm) {
        authPageForm.addEventListener('submit', function (e) {
          e.preventDefault();
          var errAlert = document.getElementById('authScreenError');
          if (errAlert) errAlert.style.display = 'none';

          var identifier = document.getElementById('authIdentifier').value.trim();
          var password = document.getElementById('authPassword').value; // Never trim password
          if (!identifier || !password) return;

          var submitBtn = document.getElementById('authScreenSubmitBtn');
          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Signing In...';
          }

          function completeLogin(user, sessionExpiresAt) {
            authPageForm.reset();
            self.setCurrentUser(user, sessionExpiresAt);
            var authEl = document.getElementById('authScreen');
            if (authEl) authEl.style.display = 'none';
            var appEl = document.getElementById('app');
            if (appEl) appEl.style.display = 'flex';
            if (typeof showToast === 'function') {
              showToast('✓ Welcome back, ' + user.name + ' (' + self.getRoleLabel(user.role) + ')');
            }
            var targetView = 'home';
            try {
              var saved = sessionStorage.getItem('orbix_redirect_after_login');
              if (saved && saved !== 'login') {
                targetView = saved;
                sessionStorage.removeItem('orbix_redirect_after_login');
              } else if (root.OrbixRouter && root.OrbixRouter.initialTargetView && root.OrbixRouter.initialTargetView !== 'login') {
                targetView = root.OrbixRouter.initialTargetView;
              }
            } catch (_) { }
            if (root.OrbixRouter) {
              root.OrbixRouter.navigateTo(targetView, true);
            }
            self.fetchUsers(function () {
              self.applyRolePermissions();
            });
          }

          OrbixProjects.apiFetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier: identifier, password: password }),
            timeoutMs: 20000
          })
            .then(function (r) {
              return r.text().then(function (txt) {
                var parsed = {};
                try { parsed = txt ? JSON.parse(txt) : {}; } catch (_) {
                  var parseErr = new Error('Server returned non-JSON response (HTTP ' + r.status + ')');
                  parseErr.httpStatus = r.status;
                  throw parseErr;
                }
                return { status: r.status, data: parsed };
              });
            })
            .then(function (res) {
              if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Sign In to Workspace';
              }
              var data = res.data || {};
              if (data.success && data.user) {
                try {
                  completeLogin(data.user, data.sessionExpiresAt);
                } catch (uiErr) {
                  console.error('[OrbixProjects] Post-login UI initialization notice:', uiErr);
                }
              } else {
                if (errAlert) {
                  var errMsg = data.error || 'Invalid credentials. Please try again.';
                  errAlert.textContent = (res.status === 429 ? '⏳ ' : '') + errMsg;
                  errAlert.style.display = 'block';
                }
              }
            })
            .catch(function (err) {
              if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Sign In to Workspace';
              }
              if (errAlert) {
                var isTimeout = err && err.name === 'AbortError';
                var errMsg = isTimeout
                  ? 'Authentication timed out (server took too long to respond). Please try again.'
                  : (err && err.httpStatus ? ('Authentication server error (HTTP ' + err.httpStatus + '). Please try again.') : 'Unable to reach authentication server. Please try again.');
                errAlert.textContent = errMsg;
                errAlert.style.display = 'block';
              }
            });
        });
      }

      // Offline / Local Mode is strictly restricted to Electron Desktop or file:// — NEVER enabled on web deployments
      var offlineWrap = document.getElementById('authOfflineWrap');
      if (offlineWrap) {
        offlineWrap.style.display = self.isOfflineLocalAllowed() ? 'block' : 'none';
      }

      var closeAuthBtn = document.getElementById('closeAuthScreenBtn');
      if (closeAuthBtn) {
        if (!self.isOfflineLocalAllowed()) {
          closeAuthBtn.style.display = 'none';
        }
        closeAuthBtn.addEventListener('click', function () {
          if (!self.isOfflineLocalAllowed()) return;
          if (!self.currentUser || !self.isLocalSessionValid()) {
            var localUser = { id: 'usr_local', name: 'Local Designer', role: 'admin', email: 'designer@orbixstudio.local' };
            self.setCurrentUser(localUser, Date.now() + (365 * 24 * 60 * 60 * 1000));
          }
          self.showApp();
          if (root.OrbixRouter) {
            root.OrbixRouter.navigateTo('home', true);
          }
        });
      }

      var offlineBtn = document.getElementById('authOfflineBtn');
      if (offlineBtn) {
        offlineBtn.addEventListener('click', function () {
          if (!self.isOfflineLocalAllowed()) return;
          var localUser = { id: 'usr_local', name: 'Local Designer', role: 'admin', email: 'designer@orbixstudio.local' };
          self.setCurrentUser(localUser, Date.now() + (365 * 24 * 60 * 60 * 1000));
          self.showApp();
          if (root.OrbixRouter) {
            root.OrbixRouter.navigateTo('home', true);
          }
          if (typeof showToast === 'function') {
            showToast('✓ Working in Offline / Local Mode (Full CAD features enabled)');
          }
        });
      }

      // Copy share link button
      var copyLinkBtn = document.getElementById('copyShareLinkBtn');
      if (copyLinkBtn) {
        copyLinkBtn.addEventListener('click', function () {
          var input = document.getElementById('shareLinkInput');
          if (input) {
            input.select();
            document.execCommand('copy');
            copyLinkBtn.textContent = 'Copied!';
            setTimeout(function () {
              copyLinkBtn.textContent = 'Copy Link';
            }, 2000);
          }
        });
      }

      // Admin Edit Team Account Form (#editUserForm)
      var editUserForm = document.getElementById('editUserForm');
      if (editUserForm) {
        editUserForm.addEventListener('submit', function (e) {
          e.preventDefault();
          if (!self.isAdmin()) {
            if (typeof showToast === 'function') showToast('Only Admin can edit team accounts.');
            return;
          }
          var uid = document.getElementById('editUserId').value;
          var name = document.getElementById('editUserName').value.trim();
          var username = document.getElementById('editUserUsername').value.trim();
          var email = document.getElementById('editUserEmail').value.trim();
          var phoneEl = document.getElementById('editUserPhone');
          var phone = phoneEl ? phoneEl.value.trim() : '';
          var password = document.getElementById('editUserPassword').value.trim();
          var title = document.getElementById('editUserTitle').value.trim();
          var roleSelect = document.getElementById('editUserRole');
          var role = roleSelect ? roleSelect.value : 'employee';

          if (!uid || !name || !email) {
            alert('Full Name and Email Address are required.');
            return;
          }

          var payload = {
            name: name,
            username: username,
            email: email,
            phone: phone,
            designation: title,
            role: role
          };
          if (password) {
            payload.password = password;
          }

          var saveBtn = document.getElementById('saveEditUserBtn');
          if (saveBtn) {
            saveBtn.disabled = true;
            saveBtn.textContent = 'Saving...';
          }

          OrbixProjects.apiFetch('/api/users/' + encodeURIComponent(uid), {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          })
            .then(function (r) { return r.json(); })
            .then(function (data) {
              if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.textContent = 'Save Changes';
              }
              if (data.success && data.user) {
                // If edited active user, update active session
                if (self.currentUser && self.currentUser.id === uid) {
                  self.currentUser = Object.assign({}, self.currentUser, data.user);
                  try {
                    localStorage.setItem('orbix_current_user', JSON.stringify(self.currentUser));
                  } catch (e) { }
                  self.updateUserUI();
                }
                self.closeModal('editUserModal');
                if (typeof showToast === 'function') {
                  showToast('✓ Account updated: ' + data.user.name);
                }
                self.fetchUsers(function () {
                  self.openUserModal();
                });
              } else {
                alert('Failed to update account: ' + (data.error || 'Server error'));
              }
            })
            .catch(function (err) {
              if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.textContent = 'Save Changes';
              }
              alert('Error updating user: ' + err.message);
            });
        });
      }

      // VPS Cloud Sync Badge Click
      var vpsBadge = document.getElementById('vpsSyncBadge');
      if (vpsBadge) {
        vpsBadge.addEventListener('click', function () {
          self.openVpsSyncModal();
        });
      }

      // VPS Sync Now Button
      var vpsSyncBtn = document.getElementById('vpsSyncNowBtn');
      if (vpsSyncBtn) {
        vpsSyncBtn.addEventListener('click', function () {
          self.syncAllWithVPS();
        });
      }

      // VPS Test Connection Button
      var vpsTestBtn = document.getElementById('vpsTestConnBtn');
      if (vpsTestBtn) {
        vpsTestBtn.addEventListener('click', function () {
          self.testVpsConnection();
        });
      }

      // VPS URL Input change
      var vpsInput = document.getElementById('vpsServerUrlInput');
      if (vpsInput) {
        vpsInput.addEventListener('change', function () {
          var val = vpsInput.value.trim();
          if (val) {
            localStorage.setItem('orbix_vps_url', val);
          } else {
            localStorage.removeItem('orbix_vps_url');
          }
          self.updateVpsDisplay();
        });
      }

      // Modal close triggers
      document.querySelectorAll('.modal-close-btn, .modal-backdrop, .modal-close').forEach(function (el) {
        el.addEventListener('click', function () {
          document.querySelectorAll('.orbix-modal, .modal').forEach(function (m) {
            m.classList.remove('is-open');
          });
        });
      });
    },

    openVpsSyncModal: function () {
      var modal = document.getElementById('vpsSyncModal');
      if (!modal) return;
      this.updateVpsDisplay();
      modal.classList.add('is-open');
    },

    updateVpsDisplay: function () {
      var base = this.getApiBase() || (typeof window !== 'undefined' ? window.location.origin : '');
      var disp = document.getElementById('vpsServerDisplay');
      if (disp) disp.textContent = base || 'https://studio.orbixdesigns.com';
      var inp = document.getElementById('vpsServerUrlInput');
      if (inp) inp.value = localStorage.getItem('orbix_vps_url') || '';
      var pill = document.getElementById('vpsStatusPill');
      if (pill) {
        pill.className = 'vsc-status-pill ' + (this.vpsSyncStatus || 'connected');
        pill.textContent = this.vpsSyncStatus === 'connected' ? 'Connected (Live Sync)' : 'Offline (Local Safe)';
      }
      var timeEl = document.getElementById('vpsLastSyncTime');
      if (timeEl && this.vpsSyncStatus === 'connected') {
        var d = new Date();
        timeEl.textContent = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      }

      var diag = document.getElementById('vpsDiagAlert');
      if (diag && !diag.hasCustomContent) {
        if (this.vpsSyncStatus === 'connected') {
          diag.style.display = 'block';
          diag.style.background = '#ecfdf5';
          diag.style.color = '#065f46';
          diag.style.border = '1px solid #a7f3d0';
          diag.innerHTML = '<strong>✓ VPS Live Connection Active</strong><br>Connected to <code>' + (base || 'https://studio.orbixdesigns.com') + '</code>. Your projects, quotes, and colleague copies sync automatically in real-time.';
        } else {
          diag.style.display = 'block';
          diag.style.background = '#f8fafc';
          diag.style.color = '#334155';
          diag.style.border = '1px solid #cbd5e1';
          diag.innerHTML = '<strong>ℹ️ Offline (Local Safe) Active:</strong><br>All your designs and projects are saved locally in this browser. To synchronize across your 18 team members on your VPS, enter your VPS address above (e.g. <code>http://YOUR_VPS_IP:4180</code> or <code>http://localhost:4180</code>) and click <strong>⚡ Test Connection</strong>.';
        }
      }
    },

    testVpsConnection: function () {
      var self = this;
      var testBtn = document.getElementById('vpsTestConnBtn');
      if (testBtn) {
        testBtn.disabled = true;
        testBtn.textContent = 'Testing...';
      }
      var targetUrl = self.getApiBase() || (typeof window !== 'undefined' ? window.location.origin : '');
      var start = Date.now();
      OrbixProjects.apiFetch('/api/status')
        .then(function (r) {
          if (!r.ok) return OrbixProjects.apiFetch('/api/health');
          return r;
        })
        .then(function (r) {
          var elapsed = Date.now() - start;
          if (r.ok) {
            self.updateVpsSyncStatus('connected', 'VPS Connected (' + elapsed + 'ms)');
            var diag = document.getElementById('vpsDiagAlert');
            if (diag) {
              diag.hasCustomContent = true;
              diag.style.display = 'block';
              diag.style.background = '#ecfdf5';
              diag.style.color = '#065f46';
              diag.style.border = '1px solid #a7f3d0';
              diag.innerHTML = '<strong>✓ VPS Live Connection Verified!</strong><br>Successfully reached <code>' + targetUrl + '</code> with ' + elapsed + 'ms latency. Your 18 team accounts and projects will sync with this server.';
            }
            if (typeof showToast === 'function') {
              showToast('✓ VPS Connection Verified! Latency: ' + elapsed + 'ms');
            }
          } else {
            throw new Error('Server returned HTTP ' + r.status);
          }
        })
        .catch(function (err) {
          self.updateVpsSyncStatus('offline', 'VPS Offline');
          var diag = document.getElementById('vpsDiagAlert');
          if (diag) {
            diag.hasCustomContent = true;
            diag.style.display = 'block';
            diag.style.background = '#fffbeb';
            diag.style.color = '#92400e';
            diag.style.border = '1px solid #fde68a';
            diag.innerHTML = '<strong>⚠️ Why Connection Failed to ' + (targetUrl || 'default VPS') + ':</strong><br>' +
              'The browser could not reach the server: <em>' + (err.message || 'Network request failed') + '</em>.<br><br>' +
              '<strong>How to connect your VPS:</strong><br>' +
              '• <strong>If you have a VPS IP:</strong> Type your VPS IP in the Custom VPS Server URL box above (for example: <code>http://192.168.1.50:4180</code> or your public IP <code>http://YOUR_IP:4180</code>), then click <strong>⚡ Test Connection</strong>.<br>' +
              '• <strong>If running on your computer:</strong> In terminal run <code>npm start</code>, and set URL to <code>http://localhost:4180</code>.<br>' +
              '• <strong>Safety guarantee:</strong> While offline, "Local Safe" protects all drawings and quotes locally in your browser so you will never lose work.';
          }
          if (typeof showToast === 'function') {
            showToast('⚠ VPS Unreachable: ' + err.message);
          }
        })
        .then(function () {
          if (testBtn) {
            testBtn.disabled = false;
            testBtn.textContent = '⚡ Test Connection';
          }
          self.updateVpsDisplay();
        });
    },

    syncAllWithVPS: function () {
      var self = this;
      var syncBtn = document.getElementById('vpsSyncNowBtn');
      if (syncBtn) {
        syncBtn.disabled = true;
        syncBtn.textContent = 'Syncing...';
      }
      self.fetchProjects(function () {
        if (syncBtn) {
          syncBtn.disabled = false;
          syncBtn.textContent = '🔄 Sync All Projects Now';
        }
        if (typeof showToast === 'function') {
          showToast('✓ All Projects Synchronized with VPS!');
        }
      });
    },

    openLoginModal: function () {
      var modal = document.getElementById('loginModal');
      if (modal) {
        var errAlert = document.getElementById('loginErrorAlert');
        if (errAlert) errAlert.style.display = 'none';
        modal.classList.add('is-open');
        var idInput = document.getElementById('loginIdentifier');
        if (idInput) setTimeout(function () { idInput.focus(); }, 100);
      }
    },

    openUserModal: function () {
      var self = this;
      var modal = document.getElementById('userModal');
      if (!modal) return;

      var isAdm = self.isAdmin();
      this.applyRolePermissions();

      var adminTeamSec = document.getElementById('adminTeamProfilesSection');
      var adminBox = document.getElementById('adminCreateEmpBox');

      // Update current user profile card in modal
      var curNameEl = document.getElementById('curUserName');
      var curBadgeEl = document.getElementById('curUserBadge');
      var curEmailEl = document.getElementById('curUserEmail');
      var curRoleEl = document.getElementById('curUserRole');
      var curAvatarEl = document.querySelector('#userModal .ucc-avatar .u-avatar');

      if (self.currentUser) {
        if (curNameEl) curNameEl.textContent = self.currentUser.name;
        if (curBadgeEl) {
          curBadgeEl.textContent = isAdm ? 'Admin' : 'Employee';
          curBadgeEl.className = 'role-badge ' + (isAdm ? 'admin' : 'employee');
        }
        if (curEmailEl) curEmailEl.textContent = self.currentUser.email;
        if (curRoleEl) curRoleEl.textContent = (self.currentUser.designation || (isAdm ? 'System Administrator' : 'Floor Architect / FA')) + ' • ' + (self.currentUser.company || 'Cookscape');
        if (curAvatarEl) curAvatarEl.textContent = self.currentUser.avatar || 'US';
      }

      // If user is Employee: Strictly show only their own profile and hide team switcher
      if (!isAdm) {
        if (adminTeamSec) adminTeamSec.style.display = 'none';
        if (adminBox) adminBox.style.display = 'none';
        var userListEl = document.getElementById('switchUsersList');
        if (userListEl) userListEl.innerHTML = '';
        modal.classList.add('is-open');
        return;
      }

      // If Admin: show employee creation box and team directory (with Search, Filter & Edit/Delete)
      if (adminTeamSec) adminTeamSec.style.display = 'block';
      if (adminBox) adminBox.style.display = 'block';

      // Populate Designation filter dynamically from active users
      var desigFilter = document.getElementById('userListDesigFilter');
      if (desigFilter) {
        var prevDesig = desigFilter.value || 'all';
        var desigMap = {};
        (this.users || []).forEach(function (u) {
          var d = String(u.designation || '').trim();
          if (d) desigMap[d.toLowerCase()] = d;
        });
        var desigList = Object.keys(desigMap).map(function (k) { return desigMap[k]; }).sort();
        desigFilter.innerHTML = '<option value="all">All Designations</option>' +
          desigList.map(function (d) { return '<option value="' + escHtml(d) + '">' + escHtml(d) + '</option>'; }).join('');
        if (prevDesig && desigList.indexOf(prevDesig) !== -1) {
          desigFilter.value = prevDesig;
        }
      }

      // Bind live search & filter listeners once
      if (!this._userFiltersBound) {
        this._userFiltersBound = true;
        var sEl = document.getElementById('userListSearch');
        var rEl = document.getElementById('userListRoleFilter');
        var dEl = document.getElementById('userListDesigFilter');
        if (sEl) sEl.addEventListener('input', function () { self.renderTeamUsersList(); });
        if (rEl) rEl.addEventListener('change', function () { self.renderTeamUsersList(); });
        if (dEl) dEl.addEventListener('change', function () { self.renderTeamUsersList(); });
      }

      this.renderTeamUsersList();
      modal.classList.add('is-open');
    },

    renderTeamUsersList: function () {
      var self = this;
      var userListEl = document.getElementById('switchUsersList');
      if (!userListEl) return;

      var searchVal = ((document.getElementById('userListSearch') || {}).value || '').trim().toLowerCase();
      var roleVal = ((document.getElementById('userListRoleFilter') || {}).value || 'all').toLowerCase();
      var desigVal = ((document.getElementById('userListDesigFilter') || {}).value || 'all').toLowerCase();

      var allUsers = this.users || [];
      var filtered = allUsers.filter(function (u) {
        var uIsAdmin = (u.role || '').toLowerCase() === 'admin' || (u.role || '').toLowerCase().indexOf('admin') !== -1;
        if (roleVal === 'admin' && !uIsAdmin) return false;
        if (roleVal !== 'all' && String(u.role || 'employee').toLowerCase() !== roleVal) return false;
        if (desigVal !== 'all' && String(u.designation || '').trim().toLowerCase() !== desigVal) return false;
        if (searchVal) {
          var hay = [u.name, u.username, u.email, u.phone, u.designation, u.role].filter(Boolean).join(' ').toLowerCase();
          if (hay.indexOf(searchVal) === -1) return false;
        }
        return true;
      });

      var countEl = document.getElementById('userListCountBadge');
      if (countEl) {
        countEl.textContent = filtered.length === allUsers.length
          ? (allUsers.length + ' total users')
          : ('Showing ' + filtered.length + ' of ' + allUsers.length + ' users');
      }

      if (!filtered.length) {
        userListEl.innerHTML = '<div style="padding:16px;text-align:center;color:#64748B;font-size:12.5px;">No matching users found. Try clearing the search or filter.</div>';
        return;
      }

      var html = '';
      filtered.forEach(function (u) {
        var isCurrent = self.currentUser && self.currentUser.id === u.id;
        var uIsAdmin = (u.role || '').toLowerCase() === 'admin' || (u.role || '').toLowerCase().indexOf('admin') !== -1;
        var uRoleLbl = self.getRoleLabel(u.role);
        var roleBadgeHtml = '<span class="role-badge ' + (uIsAdmin ? 'admin' : 'employee') + '">' + uRoleLbl + '</span>';
        var isPrimaryAdmin = u.id === 'usr_admin' || (u.email && u.email.toLowerCase() === 'admin@cookscape.com');

        var actionsHtml = '<div class="u-switch-actions">';
        if (isCurrent) {
          actionsHtml += '<span class="current-tag">Current</span>';
        }
        actionsHtml += '<button class="btn small edit-user-btn" data-uid="' + escHtml(u.id) + '" type="button" title="Edit account">Edit</button>';
        if (!isPrimaryAdmin && (!self.currentUser || u.id !== self.currentUser.id)) {
          actionsHtml += '<button class="btn small danger del-user-btn" data-uid="' + escHtml(u.id) + '" data-uname="' + escHtml(u.name || u.username || 'User') + '" type="button" title="Delete account">Delete</button>';
        }
        actionsHtml += '</div>';

        var userMeta = '';
        if (u.username) userMeta += '@' + escHtml(u.username) + ' • ';
        userMeta += escHtml(u.email || '');
        if (u.phone) userMeta += ' • 📞 ' + escHtml(u.phone);
        userMeta += ' • ' + escHtml(u.designation || (uIsAdmin ? 'Admin' : 'Employee'));

        html += '<div class="u-switch-item' + (isCurrent ? ' is-current' : '') + '" data-uid="' + escHtml(u.id) + '">' +
          '<div class="u-info">' +
          '<span class="u-avatar ' + (uIsAdmin ? 'is-admin-avatar' : '') + '">' + escHtml(u.avatar || 'US') + '</span>' +
          '<div>' +
          '<div style="display:flex;align-items:center;gap:6px;">' +
          '<strong>' + escHtml(u.name) + (isCurrent ? ' (Active)' : '') + '</strong>' +
          roleBadgeHtml +
          '</div>' +
          '<span>' + userMeta + '</span>' +
          '</div>' +
          '</div>' +
          actionsHtml +
          '</div>';
      });
      userListEl.innerHTML = html;

      // Edit user event
      userListEl.querySelectorAll('.edit-user-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var uid = this.getAttribute('data-uid');
          var u = self.users.find(function (x) { return x.id === uid; });
          if (u) self.openEditUserModal(u);
        });
      });

      // Delete user event
      userListEl.querySelectorAll('.del-user-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var uid = this.getAttribute('data-uid');
          var uname = this.getAttribute('data-uname');
          if (confirm('Are you sure you want to delete employee "' + uname + '"?')) {
            self.confirmAndDeleteUser(uid, uname);
          }
        });
      });
    },

    openEditUserModal: function (u) {
      var self = this;
      var editModal = document.getElementById('editUserModal');
      if (!editModal) return;

      var idEl = document.getElementById('editUserId');
      var nameEl = document.getElementById('editUserName');
      var usernameEl = document.getElementById('editUserUsername');
      var emailEl = document.getElementById('editUserEmail');
      var phoneEl = document.getElementById('editUserPhone');
      var passEl = document.getElementById('editUserPassword');
      var titleEl = document.getElementById('editUserTitle');
      var roleEl = document.getElementById('editUserRole');

      if (idEl) idEl.value = u.id;
      if (nameEl) nameEl.value = u.name || '';
      if (usernameEl) usernameEl.value = u.username || '';
      if (emailEl) emailEl.value = u.email || '';
      if (phoneEl) phoneEl.value = u.phone || '';
      if (passEl) passEl.value = '';
      if (titleEl) titleEl.value = u.designation || '';

      var isPrimaryAdmin = u.id === 'usr_admin' || (u.email && u.email.toLowerCase() === 'admin@cookscape.com');
      if (roleEl) {
        var rVal = String(u.role || 'employee').trim().toLowerCase();
        roleEl.value = ['admin', 'fa', 'la', 'factory', 'employee'].indexOf(rVal) !== -1 ? rVal : 'employee';
        roleEl.disabled = isPrimaryAdmin;
      }

      self.closeModal('userModal');
      editModal.classList.add('is-open');
    },

    deleteUser: function (uid, uname) {
      this.confirmAndDeleteUser(uid, uname);
    },

    confirmAndDeleteUser: function (uid, uname) {
      var self = this;
      if (!uid) return;
      if (uid === 'usr_admin') {
        alert('Primary administrator account cannot be deleted.');
        return;
      }
      if (!confirm('Are you sure you want to permanently delete team account "' + uname + '"?\n\nThis will remove their login access. Any projects created by them will be preserved.')) {
        return;
      }

      OrbixProjects.apiFetch('/api/users/' + encodeURIComponent(uid), {
        method: 'DELETE'
      })
        .then(function (r) { return r.json(); })
        .then(function (data) {
          if (data.success) {
            if (typeof showToast === 'function') {
              showToast('✓ Account deleted: ' + uname);
            }
            self.fetchUsers(function () {
              self.openUserModal();
            });
          } else {
            alert('Failed to delete account: ' + (data.error || 'Server error'));
          }
        })
        .catch(function (err) {
          alert('Error deleting account: ' + err.message);
        });
    }
  };

  root.OrbixProjects = OrbixProjects;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { OrbixProjects.init(); });
  } else {
    OrbixProjects.init();
  }

})(window);
