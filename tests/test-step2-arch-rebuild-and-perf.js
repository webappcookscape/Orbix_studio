'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

const rootDir = path.resolve(__dirname, '..');
const coreCode = fs.readFileSync(path.join(rootDir, 'orbix-core.js'), 'utf8');
const rendererCode = fs.readFileSync(path.join(rootDir, 'orbix-3d.js'), 'utf8');
const uiCode = fs.readFileSync(path.join(rootDir, 'orbix-ui.js'), 'utf8');
const appCode = fs.readFileSync(path.join(rootDir, 'app.js'), 'utf8');
const indexCode = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');

console.log('=== TEST SUITE: STEP 2 ARCH-ONLY REBUILD & INTERACTIVE PERF ===');

function makeGroupClass() {
  return function Group() {
    this.isGroup = true;
    this.name = '';
    this.children = [];
    this.parent = null;
    this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.rotation = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.userData = {};
  };
}
const GroupCtor = makeGroupClass();
GroupCtor.prototype.add = function (child) {
  if (!child) return;
  if (child.parent && child.parent !== this && typeof child.parent.remove === 'function') {
    child.parent.remove(child);
  }
  child.parent = this;
  if (this.children.indexOf(child) === -1) this.children.push(child);
};
GroupCtor.prototype.remove = function (child) {
  const idx = this.children.indexOf(child);
  if (idx !== -1) {
    this.children.splice(idx, 1);
    child.parent = null;
  }
};
GroupCtor.prototype.traverse = function (fn) {
  fn(this);
  for (let i = 0; i < this.children.length; i++) {
    const c = this.children[i];
    if (c && typeof c.traverse === 'function') c.traverse(fn);
    else if (c) fn(c);
  }
};
GroupCtor.prototype.getObjectByName = function (name) {
  let found = null;
  this.traverse((o) => {
    if (!found && o.name === name) found = o;
  });
  return found;
};

const dummyCtx = new Proxy({
  fillStyle: '',
  strokeStyle: '',
  lineWidth: 1,
  createLinearGradient() { return { addColorStop() {} }; },
  createRadialGradient() { return { addColorStop() {} }; },
  createImageData(w, h) { return { data: new Uint8ClampedArray((w || 4) * (h || 4) * 4) }; },
  getImageData(x, y, w, h) { return { data: new Uint8ClampedArray((w || 4) * (h || 4) * 4) }; }
}, {
  get(t, p) { return (p in t) ? t[p] : function () {}; }
});

const dummyMatCtor = function (opts) { return Object.assign({ dispose() {} }, opts || {}); };
const dummyTexCtor = function () { return { wrapS: 0, wrapT: 0, repeat: { set() {} }, encoding: 0, needsUpdate: false }; };
function DummyVec3(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
DummyVec3.prototype.set = function (x, y, z) { this.x = x; this.y = y; this.z = z; };

const scene = new GroupCtor();
scene.name = 'Scene';
scene.background = { getHex: () => 0x82C3EC };
scene.fog = {};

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
    getElementById: (id) => (id === 'view-design' ? { classList: { contains: (c) => c === 'is-on' } } : null),
    createElement: () => ({ width: 512, height: 512, getContext: () => dummyCtx }),
    querySelector: () => null,
    querySelectorAll: () => []
  },
  THREE: {
    Group: GroupCtor,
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

const renderer = new sandbox.Orbix3D(scene);

// Seed live 3D home with ground floor containing 1 arch wall + 2 existing furniture meshes (u1, u_del)
const builtFurnIds = [];
const disposedGroups = [];
const builtWallIds = [];

renderer.buildFloorGroup = function (floorData, floorElevation, floorId, targetIsoId, opts) {
  opts = opts || {};
  const fg = new GroupCtor();
  fg.name = 'OrbixFloor_' + floorId;
  fg.position.y = floorElevation || 0;
  (floorData.walls || []).forEach(w => {
    builtWallIds.push(w.id);
    const wm = new GroupCtor();
    wm.name = 'Wall_' + w.id;
    wm.userData = { isWall: true, wallId: w.id };
    fg.add(wm);
  });
  if (!opts.skipFurniture) {
    (floorData.furniture || []).forEach(f => {
      const fm = renderer.buildFurnitureMesh(f);
      renderer._associateFurnitureWall(fm, f, floorData.walls || []);
      fg.add(fm);
    });
  }
  return fg;
};

renderer.buildFurnitureMesh = function (furn) {
  builtFurnIds.push(furn.id);
  const g = new GroupCtor();
  g.name = 'Furniture_' + furn.id;
  g.userData = { isFurnitureGroup: true, furnitureId: furn.id, furniture: furn };
  if (furn.pos) g.position.set(furn.pos.x || 0, furn.elevation || 0, furn.pos.y || 0);
  if (furn.rotY !== undefined) g.rotation.y = -furn.rotY;
  return g;
};

renderer.disposeGroup = function (grp) {
  disposedGroups.push(grp.name || grp.userData.furnitureId || 'anon');
};

const proj = {
  id: 'proj_step2',
  plan: {
    activeFloor: 'ground',
    floors: [{ id: 'ground', name: 'Ground', level: 0, elevation: 0, isDefault: true }],
    walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 3000, y: 0 }, thickness: 150 }],
    rooms: [],
    openings: [],
    furniture: [
      { id: 'u1', pos: { x: 800, y: 375 }, rotY: 0, elevation: 0, dimensions: { W: 900, H: 850, D: 600 } },
      { id: 'u_del', pos: { x: 2000, y: 375 }, rotY: 0, elevation: 0, dimensions: { W: 900, H: 850, D: 600 } }
    ]
  }
};

// Initial cold build
renderer.buildHome(proj);
const initialU1Obj = renderer.group.getObjectByName('Furniture_u1');
assert(initialU1Obj, 'u1 must exist in scene after buildHome');
assert.deepStrictEqual(builtFurnIds, ['u1', 'u_del'], 'Cold build should construct both initial units');

// Mutate 2D wall, add 1 brand new unit u_new, delete u_del, keep u1 untouched
builtFurnIds.length = 0;
disposedGroups.length = 0;
builtWallIds.length = 0;

proj.plan.walls.push({ id: 'w2', start: { x: 3000, y: 0 }, end: { x: 3000, y: 2500 }, thickness: 150 });
proj.plan.furniture = [
  { id: 'u1', pos: { x: 800, y: 375 }, rotY: 0, elevation: 0, dimensions: { W: 900, H: 850, D: 600 } },
  { id: 'u_new', pos: { x: 2400, y: 1200 }, rotY: Math.PI / 2, elevation: 0, dimensions: { W: 900, H: 850, D: 600 } }
];

renderer.rebuildArchitectureOnly(proj);

assert.deepStrictEqual(builtWallIds, ['w1', 'w2'], 'Architecture-only rebuild must construct updated walls');
assert.deepStrictEqual(builtFurnIds, ['u_new'], 'Architecture-only rebuild must NOT rebuild preserved u1 (only u_new)');
assert.strictEqual(renderer.group.getObjectByName('Furniture_u1'), initialU1Obj, 'u1 must keep the exact preserved Object3D instance');
assert(renderer.group.getObjectByName('Furniture_u_new'), 'New unit u_new must be attached');
assert(!renderer.group.getObjectByName('Furniture_u_del'), 'Deleted unit u_del must be detached');
assert(disposedGroups.includes('Furniture_u_del'), 'Deleted unit u_del must be disposed');
console.log('✓ Test 1 Passed: rebuildArchitectureOnly preserves existing furniture & disposes deleted units cleanly');

// Test 2: addOrUpdateFurnitureMesh & removeFurnitureMesh work when furniture sits inside OrbixFloor_ground
builtFurnIds.length = 0;
disposedGroups.length = 0;
const u1Updated = { id: 'u1', pos: { x: 950, y: 375 }, rotY: 0, elevation: 0, dimensions: { W: 1000, H: 850, D: 600 } };
proj.plan.furniture[0] = u1Updated;
renderer.addOrUpdateFurnitureMesh(u1Updated, { deferRender: true });
assert.deepStrictEqual(builtFurnIds, ['u1']);
assert(disposedGroups.includes('Furniture_u1'), 'Old nested u1 inside OrbixFloor_ground must be removed & disposed');
let u1Count = 0;
renderer.group.traverse((o) => { if (o.userData && o.userData.furnitureId === 'u1') u1Count++; });
assert.strictEqual(u1Count, 1, 'Must never leave duplicate u1 meshes across this.group and floorGroup');
assert.strictEqual(renderer.group.getObjectByName('Furniture_u1').parent.name, 'OrbixFloor_ground', 'Replacement mesh must stay parented inside OrbixFloor_ground');

disposedGroups.length = 0;
renderer.removeFurnitureMesh('u1', { deferRender: true });
assert(!renderer.group.getObjectByName('Furniture_u1'), 'removeFurnitureMesh must remove nested furniture from OrbixFloor_ground');
assert(disposedGroups.includes('Furniture_u1'), 'removeFurnitureMesh must dispose removed nested mesh');
console.log('✓ Test 2 Passed: addOrUpdateFurnitureMesh & removeFurnitureMesh handle nested floorGroup cleanly');

// Test 3: OrbixUI.render3DHome invokes rebuildArchitectureOnly when _structureDirty=true & same project
const ui = sandbox.OrbixUI;
ui.project = proj;
ui._lastRendered3DProjId = 'proj_step2';
ui._structureDirty = true;
ui._3dDirty = true;
ui.archRenderer = renderer;
ui.updateProjectDetailsBadges = () => {};
sandbox.__cc = {
  gl: {
    getScene: () => scene,
    makeGrassGroundMat: () => ({ id: 'grass' }),
    invalidateShadows: () => {},
    apply: () => {},
    settle: () => {},
    updateWallCutaway: () => {}
  }
};

let archRebuildCalled = 0;
let fullBuildCalled = 0;
const origArchRebuild = renderer.rebuildArchitectureOnly.bind(renderer);
renderer.rebuildArchitectureOnly = function () { archRebuildCalled++; return origArchRebuild.apply(this, arguments); };
renderer.buildHome = function () { fullBuildCalled++; };

ui.render3DHome(true, undefined, undefined, false);
assert.strictEqual(archRebuildCalled, 1, 'Structural change with warm scene must call rebuildArchitectureOnly');
assert.strictEqual(fullBuildCalled, 0, 'Structural change on warm scene must skip full buildHome');
assert.strictEqual(ui._structureDirty, false, '_structureDirty must clear after rebuildArchitectureOnly');
console.log('✓ Test 3 Passed: OrbixUI.render3DHome uses rebuildArchitectureOnly on structural updates');

// Test 4: Static checks for Step 2 perf hooks in app.js & index.html
assert(appCode.includes('function invalidateShadowsDebounced(delayMs)'), 'Shadow debouncer must exist in app.js');
assert(appCode.includes('function setInteractiveMode(active)'), 'Interactive DPR scaler must exist in app.js');
assert(appCode.includes('if (!hDrag && !furnDrag && !e.buttons && GL.ok && GL.gizmoPick)'),
  'Gizmo hover pick must skip raycast while dragging/orbiting (e.buttons !== 0)');
assert(appCode.includes('var useHardRebuild = !hasWarmHomeForProject;'),
  'setView(design) must preserve furniture via architecture-only rebuild when home is already loaded');
assert(indexCode.includes("setTimeout(warm, 1200)") && !indexCode.includes("setTimeout(warm, 3500)"),
  '3D texture pre-warming should start sooner (1200ms) in parallel');
console.log('✓ Test 4 Passed: Static perf hooks verified in app.js & index.html');

console.log('\n>>> ALL STEP 2 ARCH-REBUILD & INTERACTIVE PERF TESTS PASSED! <<<');
