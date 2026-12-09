/**
 * Verification Suite: Production 3D Studio
 * Tests routing, layout, SketchUp tools, customer laminates, GLB decors, and Enscape FX hooks.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const Core = require('../orbix-core.js');

console.log('=== TEST SUITE: PRODUCTION 3D STUDIO ===\n');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const styleCss = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
const appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const projectsJs = fs.readFileSync(path.join(ROOT, 'orbix-projects.js'), 'utf8');
const uiJs = fs.readFileSync(path.join(ROOT, 'orbix-ui.js'), 'utf8');
const prod3dJs = fs.readFileSync(path.join(ROOT, 'orbix-prod3d.js'), 'utf8');
const buildPy = fs.readFileSync(path.join(ROOT, 'build.py'), 'utf8');

// 1. Verify HTML, CSS, Router & Bundle Wiring
assert(html.includes('id="vtab-prod3d"') && html.includes('data-view="prod3d"'), 'Topbar must expose Production 3D tab');
assert(html.includes('id="view-prod3d"') && html.includes('id="prod3dViewport"'), 'index.html must include #view-prod3d & viewport');
assert(html.includes('id="prod3dVcbInput"') && html.includes('data-p3tool="box"') && html.includes('data-p3tool="eraser"') && html.includes('data-p3tool="pan"') && html.includes('id="prod3dUndoBtn"') && html.includes('data-p3look="day"'),
  'index.html must expose Mini SketchUp tools (Box, Eraser, Pan, Undo/Redo, VCB Measurements & Daylight)');
assert(html.includes('orbix-prod3d.js'), 'index.html must load orbix-prod3d.js');
assert(html.includes('orbix-laminates-catalog.js') && html.includes('orbix-laminate-textures.js'), 'index.html must load brand laminate catalog and lazy-load textures');
assert(buildPy.includes('orbix-laminates-catalog.js') && buildPy.includes('orbix-laminate-textures.js'), 'build.py must inline brand laminate catalog & textures');
assert(html.includes('id="prod3dCustomColor"') && html.includes('id="prod3dCustomFinish"') && html.includes('id="prod3dCustomSaveBtn"'),
  'index.html must expose Custom Color & Finish chooser in Production 3D Laminates tab');
assert(html.includes('id="prod3dFullViewBtn"') && html.includes('id="prod3dCollapseLeftBtn"') && html.includes('id="prod3dCollapseRibbonBtn"') && html.includes('id="prod3dCollapseBottomBtn"') && styleCss.includes('.is-fullview'),
  'index.html and style.css must support collapsible panels and Full View mode in Production 3D');
assert(prod3dJs.includes("'Merino', 'Mikasa', 'Greenlam'") && prod3dJs.includes('ORBIX_LAMINATE_TEXTURES'), 'Production 3D must expose Merino/Mikasa/Greenlam brand filters & swatch textures');

// Verify extracted branded laminates catalog & texture bundle load cleanly
const lamCatCode = fs.readFileSync(path.join(ROOT, 'orbix-laminates-catalog.js'), 'utf8');
const lamTexCode = fs.readFileSync(path.join(ROOT, 'orbix-laminate-textures.js'), 'utf8');
const lamVm = { window: undefined, LAMINATES: [{ code: 'MDF 1135', name: 'White', hex: '#EDEBE4', kind: 'solid' }] };
lamVm.window = lamVm;
lamVm.globalThis = lamVm;
vm.createContext(lamVm);
vm.runInContext(lamCatCode, lamVm);
vm.runInContext(lamTexCode, lamVm);
assert(Array.isArray(lamVm.ORBIX_BRAND_LAMINATES) && lamVm.ORBIX_BRAND_LAMINATES.length >= 1500, 'Expected >=1500 branded laminates across 3 PDFs');
assert(lamVm.LAMINATES.some((l) => l.brand === 'Merino') && lamVm.LAMINATES.some((l) => l.brand === 'Mikasa') && lamVm.LAMINATES.some((l) => l.brand === 'Greenlam'),
  'All 3 brands (Merino, Mikasa, Greenlam) must be merged into LAMINATES');
const sampleBranded = lamVm.ORBIX_BRAND_LAMINATES[0];
assert(lamVm.ORBIX_LAMINATE_TEXTURES && typeof lamVm.ORBIX_LAMINATE_TEXTURES[sampleBranded.code] === 'string' && lamVm.ORBIX_LAMINATE_TEXTURES[sampleBranded.code].startsWith('data:image/jpeg;base64,'),
  'Every branded laminate must have a valid cropped JPEG texture data URI');
assert(styleCss.includes('#view-prod3d') && styleCss.includes('.prod3d-ribbon'), 'style.css must style Production 3D layout');
assert(projectsJs.includes("'prod3d': '/production-3d'") && projectsJs.includes("EMPLOYEE_ALLOWED: ['home', 'plan', 'design', 'prod3d'"),
  'orbix-projects.js router & permissions must allow prod3d');
assert(appJs.includes('v === "prod3d"') && appJs.includes('pickSurface:') && appJs.includes('setSunAngle:') && appJs.includes('setTwoPointPerspective:') && appJs.includes('resize: function ()') && appJs.includes('window.orbixSetStudioCamMode'),
  'app.js must dock #stage for prod3d and expose GL.resize, pickSurface, setSunAngle, 2-Point Perspective & Move (M) support');
assert(buildPy.includes('orbix-prod3d.js'), 'build.py must inline orbix-prod3d.js into single-file bundles');
console.log('✓ Test 1 Passed: Production 3D HTML, CSS, router, GL stage docking & build.py verified');

// 2. Runtime tests in VM
const domMap = {
  'view-prod3d': { classList: { contains: (c) => c === 'is-on' } },
  'prod3dToolHud': { textContent: '' },
  'prod3dMeasureBadge': { textContent: '', style: { display: 'none' } },
  'prod3dActiveSwatchDot': { style: { background: '' } },
  'prod3dActiveSwatchName': { textContent: '' },
  'prod3dPaintTarget': { value: 'shutter', addEventListener() {} },
  'prod3dSavedScenes': { innerHTML: '', querySelectorAll: () => [] },
  'prod3dVcbLabel': { textContent: '' },
  'prod3dVcbInput': { value: '', focus() {}, blur() {}, addEventListener() {} }
};

const placedCalls = [];
const glCalls = [];
const ctx = {
  console,
  Math,
  Date,
  JSON,
  addEventListener: () => {},
  document: {
    getElementById: (id) => domMap[id] || null,
    querySelectorAll: () => [],
    addEventListener: () => {}
  },
  OrbixCore: Core,
  LAMINATES: [
    { code: '3410', name: 'Brazilian Horizontal Walnut', hex: '#7A5438', kind: 'wood' },
    { code: '9001', name: 'High Gloss Glacier White', hex: '#FFFFFF', kind: 'gloss' },
    { code: '5501', name: 'Champagne Brushed Brass', hex: '#B89B6A', kind: 'metallic' }
  ],
  ORBIX_DECORS_CATALOG: [
    { id: 'decor_chair_1', slug: 'chair_1', name: 'Executive Chair', category: 'decor', decorType: 'chair', subCategory: 'Seating', dimensions: { W: 500, H: 800, D: 510 }, elevation: 0, modelUrl: 'assets/decors/chair_1.glb' }
  ],
  S: { units: [], active: 0 },
  THREE: {
    Vector3: function (x, y, z) { this.x = x; this.y = y; this.z = z; },
    BufferGeometry: function () { return { setFromPoints() { return this; }, dispose() {} }; },
    LineBasicMaterial: function () { return {}; },
    Line: function (g, m) { this.geometry = g; this.material = m; }
  },
  GL: {
    ok: true,
    _cam: { yaw: -24, pitch: -10, zoom: 0 },
    _tgt: { x: 1500, y: 800, z: 1500 },
    _fx: false,
    get cam() { return this._cam; },
    getCam() { return this._cam; },
    setCam(c) { Object.assign(this._cam, c); },
    getTarget() { return this._tgt; },
    setTarget(x, y, z) { this._tgt = { x, y, z }; },
    getScene() { return { add() {} }; },
    apply() { glCalls.push('apply'); },
    render() { glCalls.push('render'); },
    invalidateShadows() {},
    setTwoPointPerspective(on) { glCalls.push('2pt:' + on); },
    setSunAngle(az, el) { glCalls.push('sun:' + az + ',' + el); },
    setTimeOfDay(tod) { glCalls.push('tod:' + tod); },
    setSunlightIntensity(v) { glCalls.push('sunInt:' + v); },
    setSpotlightIntensity(v) { glCalls.push('spotInt:' + v); },
    setEnscapeFX(on, cb) { this._fx = !!on; glCalls.push('fx:' + on); if (cb) cb(this._fx); },
    get enscapeFX() { return this._fx; },
    snapshot(opts) { glCalls.push('snap:' + opts.width + 'x' + opts.height); }
  },
  toast: () => {}
};
ctx.window = ctx;
ctx.globalThis = ctx;

const project = Core.createProject('Prod 3D QA', 'Client');
project._projectId = 'proj_p3d';

ctx.OrbixUI = {
  project,
  editor: { project, selected: [], render() {}, pushHistory() {} },
  archRenderer: {
    group: {},
    addOrUpdateFurnitureMesh(it) { placedCalls.push('updateMesh:' + it.id); },
    addOrUpdateLightMesh(it) { placedCalls.push('updateLight:' + it.id); return {}; },
    removeLightMesh() {}
  },
  getPlan() { return project.plan; },
  placeModularUnitIn3D(preset) {
    const f = Core.createFurniturePlacement(Object.assign({}, preset, { id: 'u_cust_' + (project.plan.furniture.length + 1) }));
    project.plan.furniture.push(f);
    return f;
  },
  placeDecorItem(preset) {
    const d = Core.createFurniturePlacement(Object.assign({}, preset, { id: 'd_glb_' + (project.plan.furniture.length + 1), isDecor: true, category: 'decor' }));
    project.plan.furniture.push(d);
    return d;
  },
  syncProjectUnitsTo3DStudio() {},
  saveToLocalStorage() {},
  renderBOQ() {}
};

vm.createContext(ctx);
vm.runInContext(prod3dJs, ctx);
const P3 = ctx.OrbixProd3D;
P3.init();

// Place modular unit with customer selected laminate finish
P3.defaultShutter = 'High Gloss Glacier White';
P3.defaultCarcass = 'Champagne Brushed Brass';
const placedUnit = P3.placeUnitWithCustomerFinish({
  id: 'fcm-rt',
  name: 'Base 2 Door',
  category: 'kitchen_base',
  dimensions: { W: 900, H: 700, D: 600 }
}, { x: 1400, y: 0, z: 1800 });

assert(placedUnit && placedUnit.unitConfig.shutterCol === 'High Gloss Glacier White', 'Placed unit must inherit customer shutter finish');
assert(placedUnit.unitConfig.carcass === 'Champagne Brushed Brass', 'Placed unit must inherit customer carcass finish');
assert.strictEqual(placedUnit.pos.x, 1400);
assert.strictEqual(placedUnit.pos.y, 1800);

// Paint Bucket surface finish application
P3.setTool('paint');
P3.paintTarget = 'shutter';
const paintedOk = P3.applyLaminateToSurface(
  { furnId: placedUnit.id },
  ctx.LAMINATES[0]
);
assert.strictEqual(paintedOk, true, 'Paint Bucket must apply laminate swatch to clicked 3D cabinet');
assert.strictEqual(placedUnit.unitConfig.shutterCol, 'Brazilian Horizontal Walnut');
assert(placedUnit.materials.shutter.pbrFinish === 'wood', 'Paint Bucket must set PBR finish type from laminate kind');

// Custom Color Chooser + Finish Type save, localStorage persistence & tab-switch isolation
const lsMem = {};
ctx.localStorage = {
  getItem: (k) => (k in lsMem ? lsMem[k] : null),
  setItem: (k, v) => { lsMem[k] = String(v); },
  removeItem: (k) => { delete lsMem[k]; }
};
const custLam = P3.saveCustomLaminate({ hex: '#2563eb', kind: 'satin', name: 'Cobalt Satin' }, true);
assert(custLam && custLam.hex === '#2563EB' && custLam.pbrFinish === 'satin' && custLam.isCustom === true, 'saveCustomLaminate must store normalized hex, finish type & isCustom');
assert(ctx.LAMINATES.some((l) => l.code === custLam.code), 'Saved custom laminate must register into LAMINATES');
assert(lsMem['orbix_custom_laminates_v1'] && lsMem['orbix_custom_laminates_v1'].includes('Cobalt Satin'), 'Custom laminate must persist to localStorage');
assert(prod3dJs.includes('lamsAll.sort') && prod3dJs.includes('_tabSearch'), 'Custom laminates must sort first and preserve per-tab search state');
P3.applyLaminateToUnit(placedUnit, 'shutter', custLam);
assert.strictEqual(placedUnit.unitConfig.shutterPbr.pbrFinish, 'satin');
assert.strictEqual(placedUnit.unitConfig.shutterPbr.color, '#2563EB');

// Place & Scale GLB Decor on countertop
const placedGlb = P3.placeDecorIn3D(ctx.ORBIX_DECORS_CATALOG[0], { x: 2200, y: 850, z: 1200 });
assert(placedGlb && placedGlb.modelUrl === 'assets/decors/chair_1.glb', 'Placed GLB decor must retain modelUrl');
assert.strictEqual(placedGlb.elevation, 850, 'Decor placed on 3D countertop must adopt clicked height');
P3.applyScaleToDecor(placedGlb, 1.5);
assert.strictEqual(placedGlb.dimensions.W, 750, 'Scaling GLB decor by 1.5x must scale dimensions proportionally');

// SketchUp Tape Measure + Axis Lock + Enscape Atmosphere & Scene Save
P3.setAxisLock('x');
assert.strictEqual(ctx._prod3dAxisLock, 'x', 'Axis Lock must set global drag constraint');
P3.setTool('tape');
P3.handleTapeClick({ x: 0, y: 0, z: 0 });
P3.handleTapeClick({ x: 3000, y: 0, z: 0 });
assert(domMap['prod3dMeasureBadge'].textContent.includes('3000 mm'), 'Tape measure must compute exact 3D millimeter distance');

P3.applyAtmosphereLook('day');
assert(glCalls.includes('sunInt:1.3'), 'Enscape Daylight look must set positive sunlight intensity');
P3.applyAtmosphereLook('golden');
assert(glCalls.includes('tod:evening') && glCalls.some((c) => c.startsWith('sun:')), 'Enscape Golden look must adjust ToD and sun angle');

// Clicking a vertical wall face must keep floor-level decor grounded (not floating mid-wall)
const wallClickGlb = P3.placeDecorIn3D(
  ctx.ORBIX_DECORS_CATALOG[0],
  { x: 500, y: 1200, z: 200 },
  { isCountertop: false, faceNormal: { x: 1, y: 0, z: 0 } }
);
assert.strictEqual(wallClickGlb.elevation, 0, 'Decor clicked onto vertical wall face must stay at floor elevation 0');

// Free 3D Light placement must preserve clicked 3D height (y) and orient away from clicked wall surface normal
assert(prod3dJs.includes("id: 'point'") && prod3dJs.includes('p3InspLtYaw') && prod3dJs.includes('p3InspLtTilt') && prod3dJs.includes('p3InspLtAngle'),
  'Production 3D must expose Point Bulb Light (3D) preset and full 3D light direction/beam controls');
const pointTpl = { id: 'point', name: 'Point Bulb Light (3D)', preset: { type: 'point', kelvin: 3000, intensity: 2.0, distance: 6000, elevation: 1800 } };
const freeLt = P3.placeLightIn3D(
  pointTpl,
  { x: 1000, y: 1450, z: 800 },
  { faceNormal: { x: 1, y: 0, z: 0 } }
);
assert(freeLt && freeLt.type === 'point', 'placeLightIn3D must create point light');
assert.strictEqual(freeLt.elevation, 1450, 'placeLightIn3D must preserve exact clicked 3D elevation Y');
assert.strictEqual(freeLt.pos.x, 1055, 'placeLightIn3D must offset slightly along surface normal X');
assert(Math.abs(freeLt.rotY + Math.PI / 2) < 0.01, 'placeLightIn3D must orient fixture away from wall normal');

// onLeave must cleanly reset tools, axis lock, and armed state
P3.setAxisLock('y');
P3.setTool('move');
P3.onLeave();
assert.strictEqual(P3.activeTool, 'select', 'onLeave must reset active tool to select');
assert.strictEqual(ctx._prod3dAxisLock, null, 'onLeave must clear axis lock');

// Mini SketchUp Box Draw, VCB Measurements Resize, Rotate, Duplicate & Eraser
const boxItem = P3._createCustomBoxFromPts({ x: 0, y: 0, z: 0 }, { x: 1000, y: 0, z: 500 }, 850);
assert(boxItem && boxItem.category === 'wall_paneling' && boxItem.dimensions.W === 1000 && boxItem.dimensions.D === 500 && boxItem.dimensions.H === 850,
  'Draw Box must create custom architectural 3D block');
assert.strictEqual(P3.applyVcbValue('1400, 700, 900'), true, 'VCB comma dims must resize active block');
assert.strictEqual(boxItem.dimensions.W, 1400);
assert.strictEqual(boxItem.dimensions.D, 700);
assert.strictEqual(boxItem.dimensions.H, 900);
ctx.OrbixUI.editor.selected = [{ type: 'furniture', id: placedUnit.id }];
P3.setTool('pushpull');
P3._vcbCtx = { type: 'pushpull', itemId: placedUnit.id, field: 'W' };
P3.applyVcbValue('+150');
assert.strictEqual(placedUnit.dimensions.W, 1050, 'VCB +150 must extend Push/Pull width cleanly');
P3.setTool('rotate');
P3.applyVcbValue('45');
assert(Math.abs((placedUnit.rotY * 180 / Math.PI) - 45) < 0.01, 'VCB rotate must set exact degrees');
assert.strictEqual(P3.deleteItemById(boxItem.id, false), true, 'Eraser must delete targeted 3D block cleanly');
assert(!project.plan.furniture.some((f) => f && f.id === boxItem.id), 'Erased block must be removed from plan');

const savedView = P3.saveCurrentScene();
assert(savedView && project.plan.cameraScenes.length === 1, 'Save View must persist camera scene in project.plan.cameraScenes');

// 3. Verify 3D sequential & click-on-unit side-by-side placement with REAL OrbixPlan + OrbixUI
assert(appJs.includes('var wantFreeG = !!(studioFreeMove || e.shiftKey || gizmoDrag.isLight);'), '3D gizmo drag must honor wall/adjacent snap when Free Move is off');

const planJs = fs.readFileSync(path.join(ROOT, 'orbix-plan.js'), 'utf8');
const noopFn = () => {};
const fakeCanvas = {
  width: 800,
  height: 600,
  style: {},
  addEventListener: noopFn,
  removeEventListener: noopFn,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  getContext: () => ({
    save: noopFn, restore: noopFn, clearRect: noopFn, fillRect: noopFn, strokeRect: noopFn,
    beginPath: noopFn, moveTo: noopFn, lineTo: noopFn, closePath: noopFn, roundRect: noopFn,
    stroke: noopFn, fill: noopFn, arc: noopFn, rect: noopFn, clip: noopFn,
    translate: noopFn, scale: noopFn, rotate: noopFn, setLineDash: noopFn,
    measureText: () => ({ width: 20 }), fillText: noopFn, strokeText: noopFn,
    createLinearGradient: () => ({ addColorStop: noopFn })
  })
};
const fakeContainer = {
  clientWidth: 800,
  clientHeight: 600,
  style: {},
  children: [],
  appendChild(ch) { this.children.push(ch); return ch; },
  addEventListener: noopFn,
  removeEventListener: noopFn,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 })
};
const uiDom = {
  planCanvas: fakeContainer
};
const uiCtx = {
  console, Math, Date, JSON, parseFloat, parseInt, isFinite, isNaN, Set, Map, Infinity, NaN, Number, String, Array, Object, Boolean, RegExp, Error,
  devicePixelRatio: 1,
  setTimeout: () => 0, clearTimeout: noopFn, requestAnimationFrame: noopFn, cancelAnimationFrame: noopFn,
  localStorage: { getItem: () => null, setItem: noopFn, removeItem: noopFn },
  document: {
    readyState: 'complete',
    getElementById: (id) => uiDom[id] || null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: noopFn,
    createElement: () => fakeCanvas
  },
  addEventListener: noopFn,
  OrbixCore: Core,
  S: { units: [], active: 0 },
  showToast: noopFn
};
uiCtx.window = uiCtx;
uiCtx.globalThis = uiCtx;
vm.createContext(uiCtx);
vm.runInContext(planJs, uiCtx);
vm.runInContext(uiJs, uiCtx);

const adjProj = Core.createProject('3D Side-By-Side Placement', 'Tester');
const wTop = Core.createWall({ id: 'wTop', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 150, height: 2800 });
const wRight = Core.createWall({ id: 'wRight', start: { x: 4000, y: 0 }, end: { x: 4000, y: 3000 }, thickness: 150, height: 2800 });
const wBot = Core.createWall({ id: 'wBot', start: { x: 4000, y: 3000 }, end: { x: 0, y: 3000 }, thickness: 150, height: 2800 });
const wLeft = Core.createWall({ id: 'wLeft', start: { x: 0, y: 3000 }, end: { x: 0, y: 0 }, thickness: 150, height: 2800 });
adjProj.plan.walls = [wTop, wRight, wBot, wLeft];
adjProj.plan.rooms = Core.detectRooms(adjProj);
assert(adjProj.plan.rooms.length === 1, '4-wall room must be detected');

uiCtx.OrbixUI.project = adjProj;
uiCtx.OrbixUI.editor = new uiCtx.OrbixPlan(fakeContainer, { project: adjProj });

const u1 = uiCtx.OrbixUI.placeModularUnitIn3D({ id: 'base-1', name: 'Base Unit 1', category: 'kitchen_base', dimensions: { W: 900, H: 850, D: 600 } });
const u2 = uiCtx.OrbixUI.placeModularUnitIn3D({ id: 'base-2', name: 'Base Unit 2', category: 'kitchen_base', dimensions: { W: 600, H: 850, D: 600 } });
const u3 = uiCtx.OrbixUI.placeModularUnitIn3D({ id: 'base-3', name: 'Base Unit 3', category: 'kitchen_base', dimensions: { W: 800, H: 850, D: 600 } });

assert.strictEqual(adjProj.plan.furniture.length, 3, 'All 3 spawned units must exist in plan');
assert.strictEqual(Core.checkPlacementOverlap(u1, adjProj.plan, u1.id).hasOverlap, false, 'Unit 1 must have zero overlap');
assert.strictEqual(Core.checkPlacementOverlap(u2, adjProj.plan, u2.id).hasOverlap, false, 'Unit 2 must have zero overlap');
assert.strictEqual(Core.checkPlacementOverlap(u3, adjProj.plan, u3.id).hasOverlap, false, 'Unit 3 must have zero overlap');

// Unit 2 must be placed flush side-by-side next to Unit 1 (expected center spacing (900+600)/2 = 750mm)
const distU1U2 = Math.hypot(u2.pos.x - u1.pos.x, u2.pos.y - u1.pos.y);
assert(Math.abs(distU1U2 - 750) <= 5, `Unit 2 must sit flush next to Unit 1 (expected ~750mm, got ${distU1U2.toFixed(1)}mm)`);

// Clicking directly on Unit 1 in 3D while placing Unit 4 must snap Unit 4 cleanly beside Unit 1 (no overlap!)
const u4 = uiCtx.OrbixUI.placeModularUnitIn3D({
  id: 'base-4',
  name: 'Base Unit 4',
  category: 'kitchen_base',
  dimensions: { W: 500, H: 850, D: 600 },
  pos: { x: u1.pos.x, y: u1.pos.y },
  targetFurnId: u1.id
});
assert.strictEqual(Core.checkPlacementOverlap(u4, adjProj.plan, u4.id).hasOverlap, false, 'Unit 4 clicked onto Unit 1 must shift cleanly beside it with zero overlap');

console.log('✓ Test 3 Passed: 3D sequential Spawn & Click-on-Unit place modular units flush side-by-side with zero overlap');

// 4. Verify server resilient JSON store project.count & pagination (fixes GET /api/projects?limit=5 500 error)
process.env.SKIP_POSTGRES = 'true';
const prismaCfg = require('../server/config/prisma.js');
assert.strictEqual(typeof prismaCfg.prisma.project.count, 'function', 'MockPrismaClient.project.count must exist');
Promise.all([
  prismaCfg.prisma.project.count({}),
  prismaCfg.prisma.project.findMany({ skip: 0, take: 5 })
]).then(([cnt, page]) => {
  assert(typeof cnt === 'number' && cnt >= 0, 'project.count must return numeric total');
  assert(Array.isArray(page) && page.length <= 5, 'project.findMany must respect take limit');
  console.log('✓ Test 2 Passed: Customer finishes, Paint Bucket, GLB placement/scale, Tape Measure, Enscape FX, onLeave cleanup & MockPrisma pagination verified');
  console.log('\n🎉 ALL PRODUCTION 3D STUDIO TESTS PASSED!');
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
