/**
 * Regression Tests:
 * 1. Opening an auto-saved project after logout/login hydrates all walls, units & decors in 2D and 3D
 * 2. Logout flushes pending/debounced edits to server BEFORE calling /api/logout
 * 3. Creating/opening a new project clears any prior project's floor plan underlay image & ignores late async DB callbacks
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const Core = require('../orbix-core.js');

console.log('=== TEST SUITE: POST-LOGOUT OPEN & CLEAN NEW PROJECT UNDERLAY ===\n');

const ROOT = path.join(__dirname, '..');

function makeStorage() {
  const store = new Map();
  return {
    get length() { return store.size; },
    key(i) { return Array.from(store.keys())[i] ?? null; },
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
    removeItem(k) { store.delete(k); }
  };
}

// Track Image loads
let pendingImages = [];
class MockImage {
  constructor() {
    this.naturalWidth = 1200;
    this.naturalHeight = 800;
    this.onload = null;
    this._src = '';
  }
  set src(val) {
    this._src = val;
    pendingImages.push(this);
  }
  get src() { return this._src; }
  triggerLoad() {
    if (typeof this.onload === 'function') this.onload();
  }
}

const controlsEl = { style: { display: 'inline-flex' } };
const toggleBtnEl = { textContent: '👁 Show' };
const opSliderEl = { value: '0.45' };

let idbStore = new Map();
let pendingIdbCallbacks = [];

const ctx = {
  console,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  Date,
  Math,
  JSON,
  Promise,
  Image: MockImage,
  OrbixCore: Core,
  localStorage: makeStorage(),
  sessionStorage: makeStorage(),
  navigator: { onLine: true },
  location: { pathname: '/', hostname: 'localhost', port: '4180', protocol: 'http:', href: 'http://localhost:4180/' },
  history: { pushState() {}, replaceState() {} },
  addEventListener: () => {},
  document: {
    getElementById(id) {
      if (id === 'planUnderlayControls') return controlsEl;
      if (id === 'planToggleUnderlayBtn') return toggleBtnEl;
      if (id === 'planUnderlayOpacity') return opSliderEl;
      if (id === 'view-plan') return { classList: { contains: () => true, toggle() {} } };
      if (id === 'view-design') return { classList: { contains: () => true, toggle() {} } };
      if (id === 'view-elev') return { classList: { contains: () => true, toggle() {} } };
      return null;
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    visibilityState: 'visible'
  }
};
ctx.window = ctx;
ctx.globalThis = ctx;

// Stub API calls
const apiLog = [];
const richServerProject = {
  id: 'proj_saved_1',
  title: 'Villa Kitchen',
  units_count: 2,
  updated_at: '2026-12-09T10:00:00.000Z',
  data: {
    details: { clientName: 'Aravind' },
    units: [
      { id: 'u1', _furnId: 'f_unit_1', label: 'Base Cabinet', W: 900, H: 700, D: 600 },
      { id: 'u2', _furnId: 'f_decor_1', label: 'Plant Decor', ctype: 'decor', W: 300, H: 500, D: 300 }
    ],
    plan: {
      schemaVersion: '1.0.0',
      id: 'proj_saved_1',
      _projectId: 'proj_saved_1',
      _lastModified: 1796800000000,
      meta: { id: 'proj_saved_1', title: 'Villa Kitchen' },
      plan: {
        walls: [
          { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 150, height: 2800 },
          { id: 'w2', start: { x: 4000, y: 0 }, end: { x: 4000, y: 3000 }, thickness: 150, height: 2800 }
        ],
        openings: [],
        rooms: [],
        furniture: [
          { id: 'f_unit_1', name: 'Base Cabinet', category: 'kitchen_base', dimensions: { W: 900, H: 700, D: 600 }, pos: { x: 1000, y: 350, z: 0 }, rotY: 0 },
          { id: 'f_decor_1', name: 'Plant Decor', category: 'decor', dimensions: { W: 300, H: 500, D: 300 }, pos: { x: 2000, y: 350, z: 720 }, rotY: 0 }
        ],
        stairs: [],
        lights: []
      }
    }
  }
};

let serverProjectResolver = null;
ctx.fetch = (url, opts) => {
  apiLog.push({ url, method: (opts && opts.method) || 'GET', body: opts && opts.body });
  if (url.endsWith('/api/logout')) {
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ success: true }) });
  }
  if (url.includes('/api/projects/proj_saved_1') && ((opts && opts.method) === 'PUT')) {
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ success: true, project: richServerProject }) });
  }
  if (url.includes('/api/projects/proj_saved_1')) {
    return new Promise((resolve) => {
      serverProjectResolver = () => resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve(richServerProject)
      });
    });
  }
  return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
};

vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'orbix-projects.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'orbix-ui.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'orbix-a4-drawings.js'), 'utf8'), ctx);

let prod2DRenders = 0;
const origRenderActivePage = ctx.OrbixA4Drawings.renderActivePage;
ctx.OrbixA4Drawings.renderActivePage = function () {
  prod2DRenders++;
};

// Wire minimal editor, 3D studio state, and underlay DB mock
let render3DCalls = [];
ctx.S = { units: [], active: 0 };
ctx.buildScene = () => {};
ctx.fit = () => {};
ctx.camApply = () => {};
ctx.setView = () => {};
ctx.OrbixRouter = { init() {}, navigateTo() {}, updateUrl() {} };
ctx.OrbixUnderlayDB = {
  get(pId, cb) { pendingIdbCallbacks.push({ pId, cb }); },
  save(pId, data) { idbStore.set(String(pId), data); },
  remove(pId) { idbStore.delete(String(pId)); }
};

const ui = ctx.OrbixUI;
ui.editor = {
  project: null,
  selected: [],
  underlay: { img: { naturalWidth: 1000, naturalHeight: 800 }, dataUrl: 'data:image/png;base64,OLD', visible: true, calibPoints: [] },
  pushHistory() {},
  resize() {},
  render() {},
  zoomFit() {}
};
ui.syncProjectUnitsTo3DStudio = function () {
  const p = this.getPlan();
  ctx.S.units = (p && Array.isArray(p.furniture)) ? p.furniture.map(f => ({ id: f.id, _furnId: f.id, label: f.name })) : [];
};
ui.render3DHome = function (keepCam, isoRoom, targetFurn, forceHard) {
  const p = this.getPlan();
  render3DCalls.push({
    walls: (p && p.walls ? p.walls.length : 0),
    furniture: (p && p.furniture ? p.furniture.length : 0),
    forceHard: !!forceHard
  });
};
ui.updateUI = () => {};
ui.renderBOQ = () => {};
ui.updateFloorSwitcherUI = () => {};

(async () => {
  // 1. Test stale floor plan underlay clearing on New Project (including late async IDB & Image load)
  const projA = Core.createProject('Old Floorplan Project');
  projA.id = 'proj_old';
  projA._projectId = 'proj_old';
  projA.plan.underlay = { dataUrl: 'data:image/png;base64,OLD_BLUEPRINT', width: 1000, height: 800, scale: 10 };
  ui.loadProject(projA, { skipAutoSave: true, skipLocalSave: true });
  assert.strictEqual(pendingImages.length, 1, 'Old project queued underlay image load');

  // Create/open New Project WITHOUT underlay before or after old image finishes loading
  const projNew = Core.createProject('Brand New Project');
  projNew.id = 'proj_brand_new';
  projNew._projectId = 'proj_brand_new';
  // Simulate proj_old's slow IDB callback resolving after opening proj_brand_new
  idbStore.set('proj_old', { dataUrl: 'data:image/png;base64,SLOW_IDB' });
  ui.loadProject(projNew, { skipAutoSave: true, skipLocalSave: true, isNewProject: true });

  // Late old image onload + late IDB callback must NOT pollute new project!
  pendingImages[0].triggerLoad();
  if (pendingIdbCallbacks[0]) pendingIdbCallbacks[0].cb({ dataUrl: 'data:image/png;base64,SLOW_IDB' });

  assert.strictEqual(ui.editor.underlay.img, null, 'New project must NOT inherit previous project underlay img');
  assert.strictEqual(ui.editor.underlay.dataUrl, null, 'New project must NOT inherit previous project dataUrl');
  assert.strictEqual(controlsEl.style.display, 'none', 'Underlay toolbar controls must hide for image-free new project');
  console.log('✓ Test 1 Passed: New project clears prior underlay image and rejects late async callbacks');

  // 2. Test logout() flushes pending edits to server BEFORE calling /api/logout
  const op = ctx.OrbixProjects;
  op.currentUser = { id: 'usr_1', name: 'Designer', role: 'employee' };
  op.activeProjectId = 'proj_saved_1';
  op.projects = [JSON.parse(JSON.stringify(richServerProject))];
  ui.project = JSON.parse(JSON.stringify(richServerProject.data.plan));
  ui.project._projectId = 'proj_saved_1';
  ui.editor.project = ui.project;
  op.markProjectDirty('proj_saved_1');
  apiLog.length = 0;

  op.logout();
  await new Promise((r) => setTimeout(r, 40));

  const putIdx = apiLog.findIndex((x) => x.method === 'PUT' && x.url.includes('/api/projects/proj_saved_1'));
  const logoutIdx = apiLog.findIndex((x) => x.method === 'POST' && x.url.endsWith('/api/logout'));
  assert(putIdx !== -1 && logoutIdx !== -1 && putIdx < logoutIdx,
    'logout() must flush pending PUT save BEFORE invalidating session via /api/logout');
  assert.strictEqual(ui.editor.underlay.img, null, 'logout() reset must keep underlay clean');
  console.log('✓ Test 2 Passed: logout() flushes unsaved edits before /api/logout');

  // 3. Test post-logout login + opening lightweight Home summary card hydrates full walls, units & decors in 2D and 3D!
  apiLog.length = 0;
  render3DCalls.length = 0;
  op.currentUser = { id: 'usr_1', name: 'Designer', role: 'employee' };
  // Home list has lightweight summary ONLY (no walls/units/decors)
  op.projects = [{
    id: 'proj_saved_1',
    title: 'Villa Kitchen',
    units_count: 2,
    updated_at: '2026-12-09T10:00:00.000Z',
    data: { details: { clientName: 'Aravind' }, _isSummary: true }
  }];
  // Simulate a stale partial draft in localStorage (only 1 wall, 0 units, newer timestamp)
  ctx.localStorage.setItem('orbix_project_usr_1_proj_saved_1', JSON.stringify({
    schemaVersion: '1.0.0',
    id: 'proj_saved_1',
    _projectId: 'proj_saved_1',
    _lastModified: 9999999999999,
    plan: {
      walls: [{ id: 'stale_w', start: { x: 0, y: 0 }, end: { x: 500, y: 0 } }],
      furniture: [],
      rooms: []
    }
  }));

  op.openProject('proj_saved_1', true);
  assert(serverProjectResolver, 'openProject must fetch full project from /api/projects/:id when Home has summary');
  serverProjectResolver();
  await new Promise((r) => setTimeout(r, 30));

  const loadedPlan = ui.getPlan();
  assert.strictEqual(loadedPlan.walls.length, 2, 'Hydrated project must restore all server walls');
  assert.strictEqual(loadedPlan.furniture.length, 2, 'Hydrated project must restore all server units & decors');
  assert.strictEqual(ctx.S.units.length, 2, '3D Studio window.S.units must receive both modular unit and decor');
  const last3D = render3DCalls[render3DCalls.length - 1];
  assert(last3D && last3D.walls === 2 && last3D.furniture === 2 && last3D.forceHard === true,
    '3D Studio render3DHome must force hard refresh on hydration with walls=2 and furniture=2');
  assert(prod2DRenders >= 1, 'Production 2D (view-elev) must auto-refresh after post-logout hydration');
  console.log('✓ Test 3 Passed: Post-logout openProject hydrates walls, units & decors in 2D, 3D & Production 2D');

  // 4. Test Production 2D cross-project isolation + multi-floor aggregation
  ctx.localStorage.setItem('orbix_working_project_draft', JSON.stringify({
    projectId: 'proj_OTHER_LEAK',
    units: [
      { id: 'leak_1', label: 'LEAKED CABINET 1', W: 600, H: 700, D: 600 },
      { id: 'leak_2', label: 'LEAKED CABINET 2', W: 600, H: 700, D: 600 },
      { id: 'leak_3', label: 'LEAKED CABINET 3', W: 600, H: 700, D: 600 }
    ],
    plan: { walls: [{ id: 'w_leak', start: { x: 0, y: 0 }, end: { x: 5000, y: 0 } }], furniture: [] }
  }));
  op.activeProjectId = 'proj_multi_2';
  const multiPlan = {
    schemaVersion: '1.0.0',
    id: 'proj_multi_2',
    _projectId: 'proj_multi_2',
    meta: { id: 'proj_multi_2', title: 'Multi-Floor Site', clientName: 'Karthik' },
    plan: {
      activeFloor: 'first',
      floors: [{ id: 'ground', name: 'Ground Floor', level: 0 }, { id: 'first', name: 'First Floor', level: 1 }],
      walls: [],
      openings: [],
      rooms: [],
      furniture: [
        { id: 'u_f1', name: 'First Floor Wardrobe', category: 'wardrobe', dimensions: { W: 900, H: 2100, D: 600 }, unitConfig: {} }
      ],
      floorsData: {
        ground: {
          walls: [{ id: 'wg1', start: { x: 0, y: 0 }, end: { x: 3000, y: 0 }, thickness: 150, height: 2800 }],
          openings: [],
          rooms: [],
          furniture: [{ id: 'u_g1', name: 'Ground Base Cabinet', category: 'kitchen_base', dimensions: { W: 600, H: 700, D: 600 }, unitConfig: {} }]
        }
      }
    }
  };
  ui.project = multiPlan;
  ui.editor.project = multiPlan;
  ctx.S.units = [{ id: 'u_f1', label: 'First Floor Wardrobe', W: 900, H: 2100, D: 600 }];
  const prodData = ctx.OrbixA4Drawings.getProjectData();
  assert.strictEqual(prodData.walls.length, 1, 'Production 2D must load Ground Floor walls when active upper floor is empty');
  assert.strictEqual(prodData.furniture.length, 2, 'Production 2D must aggregate modular units across Ground + First floors without leaking other project drafts');
  assert(!prodData.furniture.some((f) => String(f.name || '').includes('LEAKED')), 'Production 2D must never leak units from a different project draft');
  console.log('✓ Test 4 Passed: Production 2D blocks cross-project draft leaks and aggregates multi-floor walls & units');

  console.log('\n🎉 ALL POST-LOGOUT RECOVERY & UNDERLAY ISOLATION TESTS PASSED!');
  if (op._autoSaveTimer) clearInterval(op._autoSaveTimer);
  process.exit(0);
})();
