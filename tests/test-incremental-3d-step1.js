'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

const rootDir = path.resolve(__dirname, '..');
const coreCode = fs.readFileSync(path.join(rootDir, 'orbix-core.js'), 'utf8');
const uiCode = fs.readFileSync(path.join(rootDir, 'orbix-ui.js'), 'utf8');
const rendererCode = fs.readFileSync(path.join(rootDir, 'orbix-3d.js'), 'utf8');
const appCode = fs.readFileSync(path.join(rootDir, 'app.js'), 'utf8');

console.log('=== TEST SUITE: STEP 1 INCREMENTAL 3D UPDATES (ZERO UNNECESSARY REBUILDS) ===');

// 1. Verify OrbixUI render3DHome + sync3DStudioUnits runtime behavior
const groundPlaneMat = { id: 'grassMat', dispose() {} };
let grassCalls = 0;
let buildHomeCalls = 0;
let addOrUpdateCalls = [];
let removeCalls = [];
let applyCalls = 0;
let cutawayCalls = 0;
let shadowInvCalls = 0;
let settleCalls = 0;

const groundMesh = {
  isMesh: true,
  geometry: { type: 'PlaneGeometry', parameters: { width: 120000 } },
  position: { y: 0 },
  material: groundPlaneMat
};

const fakeHomeObj = {
  name: 'OrbixHome3D',
  children: [],
  traverse(fn) {
    fn(this);
    this.children.forEach(c => c.traverse ? c.traverse(fn) : fn(c));
  }
};

const fakeScene = {
  background: { getHex: () => 0x82C3EC },
  fog: {},
  children: [groundMesh, fakeHomeObj],
  getObjectByName(n) { return n === 'OrbixHome3D' ? fakeHomeObj : null; }
};

function DummyVec3(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
DummyVec3.prototype.set = function (x, y, z) { this.x = x; this.y = y; this.z = z; };

const dummyCtx = new Proxy({
  fillStyle: '',
  strokeStyle: '',
  lineWidth: 1,
  createLinearGradient() { return { addColorStop() {} }; },
  createRadialGradient() { return { addColorStop() {} }; },
  createImageData(w, h) { return { data: new Uint8ClampedArray((w || 4) * (h || 4) * 4) }; },
  getImageData(x, y, w, h) { return { data: new Uint8ClampedArray((w || 4) * (h || 4) * 4) }; }
}, {
  get(t, p) {
    if (p in t) return t[p];
    return function () {};
  }
});
const dummyMatCtor = function (opts) { return Object.assign({ dispose() {} }, opts || {}); };
const dummyTexCtor = function () { return { wrapS: 0, wrapT: 0, repeat: { set() {} }, encoding: 0, needsUpdate: false }; };

const sandbox = {
  console,
  Math,
  Set,
  Map,
  JSON,
  Object,
  Array,
  String,
  Number,
  Boolean,
  Date,
  parseFloat,
  parseInt,
  isFinite,
  setTimeout: () => 1,
  clearTimeout: () => {},
  document: {
    getElementById: (id) => {
      if (id === 'view-design') return { classList: { contains: (c) => c === 'is-on' } };
      return null;
    },
    createElement: () => ({ width: 512, height: 512, getContext: () => dummyCtx }),
    querySelector: () => null,
    querySelectorAll: () => []
  },
  THREE: {
    RepeatWrapping: 1000,
    FrontSide: 0,
    BackSide: 1,
    DoubleSide: 2,
    sRGBEncoding: 3001,
    Color: function () { return { getHex: () => 0x82C3EC }; },
    FogExp2: function () {},
    Vector3: DummyVec3,
    CanvasTexture: dummyTexCtor,
    Texture: dummyTexCtor,
    MeshStandardMaterial: dummyMatCtor,
    MeshPhysicalMaterial: dummyMatCtor
  }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.localStorage = { getItem: () => null, setItem: () => {} };

vm.createContext(sandbox);
vm.runInContext(coreCode, sandbox);
vm.runInContext(rendererCode, sandbox);
vm.runInContext(uiCode, sandbox);

const ui = sandbox.OrbixUI;
assert(ui, 'OrbixUI should be loaded');

const glMock = {
  getScene: () => fakeScene,
  makeGrassGroundMat: () => { grassCalls++; return groundPlaneMat; },
  apply: () => { applyCalls++; },
  settle: () => { settleCalls++; },
  invalidateShadows: () => { shadowInvCalls++; },
  updateWallCutaway: () => { cutawayCalls++; },
  getGizmoFurnId: () => 'u1',
  gizmoSet: () => {}
};
sandbox.__cc = { gl: glMock };

const unit1 = {
  id: 'u1',
  name: 'Base Unit 1',
  category: 'kitchen_base',
  elevation: 0,
  pos: { x: 1000, y: 1000, z: 0 },
  rotY: 0,
  dimensions: { W: 900, H: 850, D: 600 },
  unitConfig: { shutters: 2, drawers: 0, shutterCol: 'MDF 6601', carcass: 'MDF 1135', handle: 'bar' },
  materials: { shutter: { finish: 'MDF 6601' }, carcass: { finish: 'MDF 1135' } }
};
const unit2 = {
  id: 'u2',
  name: 'Wall Unit 2',
  category: 'kitchen_wall',
  elevation: 1500,
  pos: { x: 2200, y: 1000, z: 1500 },
  rotY: 0,
  dimensions: { W: 900, H: 720, D: 350 },
  unitConfig: { shutters: 2, drawers: 0, shutterCol: 'MDF 6601', carcass: 'MDF 1135', handle: 'bar' },
  materials: { shutter: { finish: 'MDF 6601' }, carcass: { finish: 'MDF 1135' } }
};

ui.project = {
  id: 'proj_step1',
  plan: {
    walls: [],
    rooms: [],
    openings: [],
    furniture: [unit1, unit2]
  }
};
ui._lastRendered3DProjId = 'proj_step1';
ui._3dDirty = false;
ui._structureDirty = false;
ui.archRenderer = new sandbox.Orbix3D(fakeScene);
ui.archRenderer.group = fakeHomeObj;
ui.archRenderer.buildHome = function () { buildHomeCalls++; };
ui.archRenderer.addOrUpdateFurnitureMesh = function (furn, opts) {
  addOrUpdateCalls.push({ id: furn.id, deferRender: !!(opts && opts.deferRender), batch: !!sandbox._batchUpdating3DFurniture });
  if (!(opts && opts.deferRender) && !sandbox._batchUpdating3DFurniture) {
    glMock.updateWallCutaway();
    glMock.apply();
    glMock.settle();
  }
  return { userData: { furnitureId: furn.id } };
};
ui.archRenderer.removeFurnitureMesh = function (id, opts) {
  removeCalls.push({ id, deferRender: !!(opts && opts.deferRender) });
};
ui.updateProjectDetailsBadges = () => {};
ui.queueAutoSave = () => {};
ui.highlight3DFurniture = () => {};

// Test A: targetFurnId update when _3dDirty is false MUST update targetFurnId WITHOUT buildHome
ui.render3DHome(true, undefined, 'u1');
assert.strictEqual(buildHomeCalls, 0, 'Single-unit targetFurnId update must NEVER trigger buildHome');
assert.strictEqual(addOrUpdateCalls.length, 1, 'Single-unit update must call addOrUpdateFurnitureMesh once');
assert.strictEqual(addOrUpdateCalls[0].id, 'u1', 'Must target u1 specifically');
assert.strictEqual(addOrUpdateCalls[0].batch, true, 'flushDirtyFurniture must set _batchUpdating3DFurniture');
assert.strictEqual(applyCalls, 1, 'Batch flush must call gl.apply once instead of per-unit + post-flush');
assert.strictEqual(shadowInvCalls, 1, 'Flushed change must invalidate shadows once');
assert.strictEqual(groundPlaneMat, groundMesh.material, 'Ground material unchanged');
console.log('✓ Test 1 Passed: targetFurnId update runs incrementally (zero buildHome, single apply)');

// Test B: Batch multiple dirty units renders only ONCE at end
addOrUpdateCalls = [];
applyCalls = 0;
cutawayCalls = 0;
shadowInvCalls = 0;
ui._dirtyFurnIds = new Set(['u1', 'u2']);
ui.render3DHome(true);
assert.strictEqual(buildHomeCalls, 0, 'Batch dirty flush must NEVER trigger buildHome');
assert.strictEqual(addOrUpdateCalls.length, 2, 'Both dirty units should be updated');
assert.strictEqual(cutawayCalls, 1, 'Batch flush should run cutaway once after loop, not per item');
assert.strictEqual(applyCalls, 1, 'Batch flush should run gl.apply once after loop, not per item');
assert.strictEqual(shadowInvCalls, 1, 'Batch flush should invalidate shadows once');
console.log('✓ Test 2 Passed: Multi-unit batch update runs cutaway/apply/shadows only once');

// Test C: sync3DStudioUnits with unchanged S.units does ZERO 3D updates
sandbox.S = {
  active: 0,
  units: [
    { _furnId: 'u1', label: 'Base Unit 1', W: 900, H: 850, D: 600, elev: 0, shutters: 2, drawers: 0, shutterCol: 'MDF 6601', carcass: 'MDF 1135', handle: 'bar' },
    { _furnId: 'u2', label: 'Wall Unit 2', W: 900, H: 720, D: 350, elev: 1500, shutters: 2, drawers: 0, shutterCol: 'MDF 6601', carcass: 'MDF 1135', handle: 'bar' }
  ]
};
// Normalize once so signatures match unit format
ui.sync3DStudioUnits();
addOrUpdateCalls = [];
buildHomeCalls = 0;
applyCalls = 0;

// Second call with NO edits -> must do ZERO renders or rebuilds!
ui.sync3DStudioUnits();
assert.strictEqual(buildHomeCalls, 0, 'No-op sync3DStudioUnits must not rebuild home');
assert.strictEqual(addOrUpdateCalls.length, 0, 'No-op sync3DStudioUnits must not re-mesh untouched units');
assert.strictEqual(applyCalls, 0, 'No-op sync3DStudioUnits must not trigger GPU render');
console.log('✓ Test 3 Passed: Unchanged sync3DStudioUnits triggers zero 3D updates');

// Test D: Changing ONE unit in S.units updates ONLY that unit incrementally
sandbox.S.units[1].W = 1050;
ui.sync3DStudioUnits();
assert.strictEqual(buildHomeCalls, 0, 'Single S.units width change must not rebuild home');
assert.strictEqual(addOrUpdateCalls.length, 1, 'Only modified unit u2 should be re-meshed');
assert.strictEqual(addOrUpdateCalls[0].id, 'u2', 'Updated mesh must be u2');
console.log('✓ Test 4 Passed: Single S.units edit updates only changed unit u2');

// Test E: Static code wiring checks across app.js & orbix-ui.js
assert(!/setFloorMaterial\([^)]*\);\s*\}\s*if \(self\.render3DHome\) self\.render3DHome\(true\);/.test(uiCode),
  'Floor material change must not immediately trigger full render3DHome(true)');
assert(appCode.includes('var updatedInline = false;') && appCode.includes('if (updatedInline)'),
  'toggleAll must update 3D hinge/drawer/sliding/rolling groups inline');
assert(appCode.includes("window.OrbixUI.syncFurnitureTransform(f.id, f.pos, f.rotY, f.elevation)"),
  'Rotate 90 deg actions in app.js must use syncFurnitureTransform');
assert(appCode.includes("window.OrbixUI.syncFurnitureDelta(remU._furnId, true)"),
  'Remove unit actions in app.js must use syncFurnitureDelta(..., true)');
assert(appCode.includes("window.OrbixUI.render3DHome(true, undefined, newId)"),
  'Duplicate unit action in app.js must pass newId to render3DHome');
console.log('✓ Test 5 Passed: Static wiring checks verified in app.js & orbix-ui.js');

console.log('\n>>> ALL STEP 1 INCREMENTAL 3D UPDATE TESTS PASSED! <<<');
