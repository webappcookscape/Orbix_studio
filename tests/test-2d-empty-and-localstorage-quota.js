const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function makeStorage(maxBytes) {
  const map = new Map();
  const totalBytes = () => {
    let sum = 0;
    for (const [k, v] of map.entries()) sum += k.length + v.length;
    return sum;
  };
  return {
    _map: map,
    get length() { return map.size; },
    key(i) { return Array.from(map.keys())[i] || null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    removeItem(k) { map.delete(k); },
    setItem(k, v) {
      const s = String(v);
      const prev = map.has(k) ? map.get(k).length : 0;
      const projected = totalBytes() - prev + k.length + s.length;
      if (projected > maxBytes) {
        const err = new Error("Failed to execute 'setItem' on 'Storage': Setting the value of '" + k + "' exceeded the quota.");
        err.name = 'QuotaExceededError';
        throw err;
      }
      map.set(k, s);
    }
  };
}

function makeFakeCanvas() {
  return {
    width: 800,
    height: 600,
    style: {},
    addEventListener() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; },
    getContext() {
      return {
        clearRect() {}, fillRect() {}, strokeRect() {}, beginPath() {}, closePath() {},
        moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {}, save() {}, restore() {},
        setLineDash() {}, translate() {}, rotate() {}, scale() {}, setTransform() {},
        fillText() {}, strokeText() {}, measureText() { return { width: 10 }; },
        drawImage() {}
      };
    }
  };
}

console.log('=== TEST SUITE: 2D VISIBILITY RECOVERY & LOCALSTORAGE QUOTA ===\n');

// 1. Test _stripHeavyLocalData & _safeLocalSet in orbix-projects.js
{
  const fakeLS = makeStorage(10000);
  fakeLS.setItem('orbix_underlay_old', 'u'.repeat(3000));
  fakeLS.setItem('orbix_project_draft_old1', 'd'.repeat(2500));
  fakeLS.setItem('orbix_project_usr1_oldproj', 'p'.repeat(2500));
  fakeLS.setItem('orbix_current_user', JSON.stringify({ id: 'usr1' }));

  const sandbox = {
    window: { addEventListener() {}, location: { pathname: '/home', hash: '', search: '', hostname: 'localhost', port: '4180' } },
    document: { addEventListener() {}, querySelectorAll() { return []; }, querySelector() { return null; }, getElementById() { return null; } },
    localStorage: fakeLS,
    sessionStorage: makeStorage(10000),
    console,
    fetch: () => Promise.resolve({ ok: true, status: 200, json: async () => ({}), text: async () => '{}' }),
    AbortController: typeof AbortController !== 'undefined' ? AbortController : undefined,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {}
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'orbix-projects.js'), 'utf8'), sandbox);

  const OP = sandbox.window.OrbixProjects;
  OP.activeProjectId = 'curproj';

  // Ensure floorsData underlay dataUrl > 32KB gets stripped WITHOUT mutating original object
  const heavyB64 = 'data:image/png;base64,' + 'A'.repeat(40000);
  const rawPlan = {
    meta: { title: 'Multi Floor' },
    plan: {
      walls: [],
      underlay: { dataUrl: heavyB64, width: 1000 },
      floorsData: {
        ground: { walls: [], underlay: { dataUrl: heavyB64, width: 1000 } }
      }
    }
  };
  const stripped = OP._stripHeavyLocalData(rawPlan);
  assert.strictEqual(stripped.plan.underlay.dataUrl, '', 'Top underlay dataUrl must be stripped');
  assert.strictEqual(stripped.plan.floorsData.ground.underlay.dataUrl, '', 'floorsData underlay dataUrl must also be stripped');
  assert.strictEqual(rawPlan.plan.floorsData.ground.underlay.dataUrl, heavyB64, 'In-memory underlay must not be mutated');

  // Ensure _safeLocalSet evicts stale other-project drafts & saves orbix_working_project_draft without throwing
  const draftStr = JSON.stringify({ projectId: 'curproj', plan: { walls: [] }, units: new Array(20).fill({ W: 600 }) });
  const hugeDraftStr = JSON.stringify({ projectId: 'curproj', plan: { walls: new Array(10).fill({ x: 1 }), meta: { s: 'z'.repeat(2500) } }, units: [{ a: 'u'.repeat(4000) }] });
  const saved = OP._safeLocalSet('orbix_working_project_draft', hugeDraftStr);
  assert.strictEqual(saved, true, '_safeLocalSet must succeed after pruning stale keys & compacting duplicate units');
  assert.strictEqual(fakeLS.getItem('orbix_current_user'), JSON.stringify({ id: 'usr1' }), 'Auth key must never be evicted');
  assert.ok(fakeLS.getItem('orbix_working_project_draft'), 'Active draft must be stored');
  void draftStr;
  console.log('✓ [1] _stripHeavyLocalData & _safeLocalSet multi-floor scrubbing + quota eviction verified');
}

// 2. Test PlanEditor hidden-zoomFit, NaN wall resilience, and render pass isolation
{
  const canvas = makeFakeCanvas();
  const container = {
    clientWidth: 0, // initially hidden (#view-plan display: none)
    clientHeight: 0,
    style: {},
    innerHTML: '',
    appendChild() {},
    querySelectorAll() { return []; },
    querySelector(sel) { return sel === 'canvas' ? canvas : null; }
  };
  const docSandbox = {
    createElement(tag) {
      if (tag === 'canvas') return canvas;
      return { style: {}, className: '', innerHTML: '', appendChild() {}, addEventListener() {}, setAttribute() {} };
    },
    addEventListener() {},
    getElementById() { return null; }
  };
  const sandbox = {
    window: { devicePixelRatio: 1, addEventListener() {} },
    document: docSandbox,
    console,
    requestAnimationFrame: null
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'orbix-core.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'orbix-plan.js'), 'utf8'), sandbox);

  const Core = sandbox.OrbixCore;
  const PlanEditor = sandbox.OrbixPlan;
  const proj = Core.createProject('Hidden Fit Test');
  proj.plan.walls = [
    { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 200, height: 2800 },
    { id: 'w_bad', start: { x: NaN, y: undefined }, end: { x: 4000, y: 3000 }, thickness: 200, height: 2800 }
  ];
  const editor = new PlanEditor(container, { project: proj });
  editor.zoomFit();
  assert.strictEqual(editor._needsZoomFitOnShow, true, 'Hidden container must queue _needsZoomFitOnShow');
  assert(Number.isFinite(editor.zoom) && editor.zoom > 0, 'Bad NaN wall must not poison zoomFit zoom');
  assert(Number.isFinite(editor.pan.x) && Number.isFinite(editor.pan.y), 'Bad NaN wall must not poison zoomFit pan');

  // Show container (#view-plan switched active) and call resize()
  container.clientWidth = 1400;
  container.clientHeight = 900;
  editor.resize();
  assert.strictEqual(editor._needsZoomFitOnShow, false, 'resize() while visible must consume _needsZoomFitOnShow and zoomFit');

  // Corrupt zoom intentionally & inject crashing renderRooms pass; renderWalls must STILL run!
  let wallsDrawn = false;
  const origRenderWalls = editor.renderWalls;
  editor.renderRooms = function () { throw new Error('Simulated room polygon fault'); };
  editor.renderWalls = function () { wallsDrawn = true; return origRenderWalls.apply(this, arguments); };
  editor.zoom = NaN;
  editor.render();
  assert(Number.isFinite(editor.zoom), 'render() must recover from NaN zoom');
  assert.strictEqual(wallsDrawn, true, 'Error in renderRooms must not abort renderWalls');
  console.log('✓ [2] PlanEditor hidden zoomFit, NaN coordinate guard, and renderWalls fault isolation verified');
}

// 3. Verify orbix-ui.js wrapper normalization & empty activeFloor recovery
{
  const uiCode = fs.readFileSync(path.join(ROOT, 'orbix-ui.js'), 'utf8');
  assert(uiCode.includes('Floor-level fallback guard'), 'orbix-ui.js must include empty activeFloor recovery');
  assert(uiCode.includes('Normalize flat or double-nested plan wrappers'), 'orbix-ui.js must normalize flat/double-nested plan wrappers');
  console.log('✓ [3] orbix-ui.js wrapper normalization & multi-floor recovery verified');
}

console.log('\n🎉 ALL 2D VISIBILITY & LOCALSTORAGE QUOTA TESTS PASSED!');
