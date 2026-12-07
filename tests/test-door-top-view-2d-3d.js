const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Core = require('../orbix-core.js');
const Arch3D = require('../orbix-3d.js');

console.log('=== TEST SUITE: Door Openings in 2D & 3D Top View Only ===\n');

// 1. Core.resolveDoorSwingNormalSign & default doorType compatibility
const doorDefault = Core.createOpening({ type: 'door' });
assert.strictEqual(doorDefault.doorType, 'single_closed', 'Default doorType stays single_closed');

const wallTop = Core.createWall({ id: 'wt', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 150 });
const roomInsidePosY = {
  id: 'rm1',
  polygon: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }]
};
const swingIn = Core.resolveDoorSwingNormalSign(wallTop, { offset: 1500, width: 900, swing: 'in-left' }, [roomInsidePosY]);
assert.strictEqual(swingIn.swingSign, 1, 'in-left must swing into +Y room (+1)');
assert.strictEqual(swingIn.isRightHinge, false);

const swingOutRight = Core.resolveDoorSwingNormalSign(wallTop, { offset: 1500, width: 900, swing: 'out-right' }, [roomInsidePosY]);
assert.strictEqual(swingOutRight.swingSign, -1, 'out-right must swing outside (-1)');
assert.strictEqual(swingOutRight.isRightHinge, true);

const swingOutLeft = Core.resolveDoorSwingNormalSign(wallTop, { offset: 1500, width: 900, swing: 'out-left' }, [roomInsidePosY]);
assert.strictEqual(swingOutLeft.swingSign, -1, 'out-left must swing outside (-1)');
assert.strictEqual(swingOutLeft.isRightHinge, false);

const uiJs = fs.readFileSync(path.join(__dirname, '../orbix-ui.js'), 'utf8');
['in-left', 'in-right', 'out-left', 'out-right'].forEach(sw => {
  assert(uiJs.includes('<option value="' + sw + '"'), 'Inspector #inspOpSwing must expose option ' + sw);
});
console.log('✓ Test 1 Passed: resolveDoorSwingNormalSign & Inspector #inspOpSwing support all 4 Inwards/Outwards hinge options');

// 2. 3D Door Builder generates normal closed meshes AND hidden Top-View-only 2D open leaf + swing arcs
let ringArcCount = 0;
global.THREE = {
  Group: function () {
    this.children = [];
    this.name = '';
    this.userData = {};
    this.visible = true;
    this.position = { set: (x, y, z) => { this.position.x = x; this.position.y = y; this.position.z = z; }, x: 0, y: 0, z: 0 };
    this.rotation = { set: () => {}, x: 0, y: 0, z: 0 };
    this.add = function (c) { this.children.push(c); };
    this.traverse = function (fn) {
      fn(this);
      this.children.forEach(c => { if (c.traverse) c.traverse(fn); else fn(c); });
    };
  },
  Mesh: function (geo, mat) {
    this.isMesh = true;
    this.geometry = geo;
    this.material = mat;
    this.visible = true;
    this.position = { set: (x, y, z) => { this.position.x = x; this.position.y = y; this.position.z = z; }, x: 0, y: 0, z: 0 };
    this.rotation = { set: () => {}, x: 0, y: 0, z: 0 };
    this.userData = {};
  },
  BoxGeometry: function (w, h, d) { this.w = w; this.h = h; this.d = d; },
  CylinderGeometry: function () {},
  RingGeometry: function (innerR, outerR, thetaSegs, phiSegs, thetaStart, thetaLength) {
    ringArcCount++;
    this.innerR = innerR;
    this.outerR = outerR;
    this.thetaStart = thetaStart;
    this.thetaLength = thetaLength;
  },
  MeshBasicMaterial: function (opts) { Object.assign(this, opts); },
  MeshStandardMaterial: function (opts) { Object.assign(this, opts); },
  MeshPhysicalMaterial: function (opts) { Object.assign(this, opts); },
  DoubleSide: 2,
  FrontSide: 0
};

const ar = new Arch3D(new THREE.Group());
const singleDoor3D = ar.buildDoor3D({ doorType: 'single_closed', swing: 'in-left' }, 900, 2100, 150, swingIn);
let closedMeshes = [];
let topGroups = [];
let topMeshes = [];
singleDoor3D.traverse(o => {
  if (o.userData && o.userData.isDoorClosedView) closedMeshes.push(o);
  if (o.userData && o.userData.isDoorTopView) {
    if (o.isMesh) topMeshes.push(o);
    else topGroups.push(o);
  }
});
assert(closedMeshes.length >= 2, 'Closed 3D door leaf & handles must be tagged isDoorClosedView');
assert(topGroups.length === 1 && topGroups[0].visible === false, 'Top View overlay group must default to hidden (only shown in Top View)');
assert(ringArcCount >= 7, 'Top View single door must generate dashed 90° quarter-circle swing arc');
assert(topMeshes.length >= 8, 'Top View group must contain open 90° leaf + handles + swing arc');

ringArcCount = 0;
const doubleDoor3D = ar.buildDoor3D({ doorType: 'double', swing: 'in-left' }, 1500, 2100, 150, swingIn);
let dblTopGroups = [];
doubleDoor3D.traverse(o => {
  if (o.userData && o.userData.isDoorTopView && !o.isMesh) dblTopGroups.push(o);
});
assert(dblTopGroups.length === 1 && dblTopGroups[0].visible === false, 'Double door Top View group defaults hidden');
assert(ringArcCount >= 14, 'Double door Top View builds twin 90° swing arcs');
console.log('✓ Test 2 Passed: 3D Door builds closed leaves by default & hidden Top-View open leaf + 90° swing arcs');

// 3. 2D Door Rendering draws open leaf + dashed quarter-circle swing arc
let dashedLineCalls = 0;
let arcLinePoints = 0;
const rawMockCtx = {
  fillStyle: '',
  strokeStyle: '',
  lineWidth: 1,
  font: '',
  textAlign: '',
  textBaseline: '',
  save: () => {},
  restore: () => {},
  beginPath: () => {},
  closePath: () => {},
  moveTo: () => {},
  lineTo: () => { arcLinePoints++; },
  fill: () => {},
  stroke: () => {},
  arc: () => {},
  fillText: () => {},
  measureText: () => ({ width: 30 }),
  setLineDash: (arr) => { if (arr && arr.length >= 2) dashedLineCalls++; }
};
const mockCtx = new Proxy(rawMockCtx, {
  get: (t, p) => (p in t ? t[p] : () => {}),
  set: (t, p, v) => { t[p] = v; return true; }
});
global.window = { addEventListener: () => {}, removeEventListener: () => {} };
global.document = {
  createElement: () => ({
    getContext: () => mockCtx,
    style: {},
    addEventListener: () => {},
    removeEventListener: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 800 }),
    width: 1000, height: 800
  }),
  getElementById: () => null,
  querySelectorAll: () => [],
  querySelector: () => null,
  addEventListener: () => {}
};
const PlanEditor = require('../orbix-plan.js');
const proj = Core.createProject('Door 2D Test');
proj.plan.walls = [wallTop];
proj.plan.rooms = [roomInsidePosY];
const ed = new PlanEditor({ appendChild: () => {}, style: {}, querySelector: () => null }, { project: proj });
ed.renderSingleOpening(mockCtx, { id: 'op1', type: 'door', doorType: 'single_closed', offset: 1500, width: 900, swing: 'in-left' }, wallTop, false);
assert(dashedLineCalls >= 1 && arcLinePoints > 16, '2D renderSingleOpening must draw open leaf + dashed 90° swing arc');
console.log('✓ Test 3 Passed: 2D Door opening renders open leaf & dashed 90° swing arc');

// 4. App Top View camera toggle wiring
const appJs = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
assert(html.includes('id="topBtn"'), 'index.html must include Top View camera button');
assert(appJs.includes('updateDoorTopViewState') && appJs.includes('cam.pitch <= -58'), 'app.js must toggle isDoorTopView ONLY when in Top View (cam.pitch <= -58)');
assert(appJs.includes('applyTopCamera'), 'app.js must implement applyTopCamera for #topBtn');
console.log('✓ Test 4 Passed: Top View camera button & overhead pitch toggle verified');

console.log('\n>>> ALL DOOR 2D & 3D TOP VIEW TESTS PASSED! <<<');
