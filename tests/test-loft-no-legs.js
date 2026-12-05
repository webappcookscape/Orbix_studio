'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

const rootDir = path.resolve(__dirname, '..');
const coreCode = fs.readFileSync(path.join(rootDir, 'orbix-core.js'), 'utf8');
const rendererCode = fs.readFileSync(path.join(rootDir, 'orbix-3d.js'), 'utf8');

console.log('=== TEST SUITE: ALL LOFT UNITS HAVE ZERO 100MM LEGS / PLINTH ===');

const dummyCtx = new Proxy({
  createLinearGradient: () => ({ addColorStop() {} }),
  createRadialGradient: () => ({ addColorStop() {} })
}, {
  get: (t, p) => (p in t ? t[p] : () => {})
});

function Vec3(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
Vec3.prototype.set = function (x, y, z) { this.x = x; this.y = y; this.z = z; };

function Object3D() {
  this.name = '';
  this.children = [];
  this.position = new Vec3();
  this.rotation = new Vec3();
  this.scale = new Vec3(1, 1, 1);
  this.userData = {};
}
Object3D.prototype.add = function (c) { this.children.push(c); };
Object3D.prototype.traverse = function (fn) {
  fn(this);
  this.children.forEach(c => c.traverse ? c.traverse(fn) : fn(c));
};

function Mesh(g, m) {
  Object3D.call(this);
  this.isMesh = true;
  this.geometry = g;
  this.material = m;
}
Mesh.prototype = Object.create(Object3D.prototype);

const sandbox = {
  console,
  Math,
  Date,
  JSON,
  parseFloat,
  parseInt,
  isFinite,
  document: {
    createElement: () => ({ width: 128, height: 128, getContext: () => dummyCtx })
  },
  THREE: {
    Group: Object3D,
    Mesh,
    Vector3: Vec3,
    BoxGeometry: function (w, h, d) { return { type: 'BoxGeometry', parameters: { width: w, height: h, depth: d }, userData: {}, dispose() {} }; },
    PlaneGeometry: function (w, h) { return { type: 'PlaneGeometry', parameters: { width: w, height: h }, userData: {}, dispose() {} }; },
    CylinderGeometry: function (rt, rb, h) { return { type: 'CylinderGeometry', parameters: { radiusTop: rt, radiusBottom: rb, height: h }, userData: {}, dispose() {} }; },
    CanvasTexture: function () { return { wrapS: 0, wrapT: 0, repeat: { set() {} }, encoding: 0 }; },
    Texture: function () { return { wrapS: 0, wrapT: 0, repeat: { set() {} }, encoding: 0 }; },
    MeshBasicMaterial: function (o) { return Object.assign({ userData: {}, dispose() {} }, o || {}); },
    MeshStandardMaterial: function (o) { return Object.assign({ userData: {}, dispose() {} }, o || {}); },
    MeshPhysicalMaterial: function (o) { return Object.assign({ userData: {}, dispose() {} }, o || {}); },
    Color: function (c) { return { getHex: () => c || 0 }; },
    RepeatWrapping: 1000,
    FrontSide: 0,
    BackSide: 1,
    DoubleSide: 2,
    sRGBEncoding: 3001
  }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;

vm.createContext(sandbox);
vm.runInContext(coreCode, sandbox);
vm.runInContext(rendererCode, sandbox);

const Core = sandbox.OrbixCore;
const ar = new sandbox.Orbix3D(new Object3D());

function countPlinthAndLegs(grp, furnW) {
  let plinthCount = 0;
  let legCount = 0;
  let counterCount = 0;
  grp.traverse((o) => {
    if (!o.isMesh) return;
    if (o.name === 'Countertop') counterCount++;
    if (o.geometry && o.geometry.type === 'BoxGeometry' && o.geometry.parameters) {
      const p = o.geometry.parameters;
      if (p.height === 100 && p.width < furnW && p.width > 50) plinthCount++;
    }
    if (o.geometry && o.geometry.type === 'CylinderGeometry' && o.geometry.parameters && o.geometry.parameters.height === 100) {
      legCount++;
    }
  });
  return { plinthCount, legCount, counterCount };
}

// 1. Check all catalog items in loft / wall / ctvw-doors-only
const targets = Core.FURNITURE_CATALOG.filter(c =>
  c.category === 'loft' || /loft/i.test((c.name || '') + ' ' + (c.id || '')) || c.id === 'ctvw-doors-only'
);
assert(targets.length >= 5, 'Should find all loft + ctvw-doors-only catalog units');

targets.forEach((c) => {
  const placed = Core.createFurniturePlacement({ id: c.id, pos: { x: 1000, y: 1000 } });
  assert.strictEqual(placed.unitConfig.hasLegs, false, `${c.id} must have hasLegs=false`);
  assert.strictEqual(placed.unitConfig.plinthH, 0, `${c.id} must have plinthH=0`);
  const grp = ar.buildFurnitureMesh(placed);
  const res = countPlinthAndLegs(grp, placed.dimensions.W);
  assert.strictEqual(res.plinthCount, 0, `${c.id} rendered mesh must have zero 100mm plinth boxes`);
  assert.strictEqual(res.legCount, 0, `${c.id} rendered mesh must have zero 100mm legs`);
  assert.strictEqual(res.counterCount, 0, `${c.id} rendered mesh must have zero countertop slab`);
  console.log(`✓ Verified ${c.id} (${c.name}): plinth=0, legs=0, elev=${placed.elevation}`);
});

// 2. Even if a legacy/custom loft has elevation=0 or base/fm in its name or missing unitConfig flags, 3D mesh still gets 0mm plinth/legs
const edgeLofts = [
  { id: 'custom-loft-zero', name: 'Loft Storage Unit', category: 'loft', elevation: 0, pos: { x: 500, y: 500 }, dimensions: { W: 900, H: 600, D: 550 } },
  { id: 'custom-loft-fm', name: 'Kitchen FM Overhead Loft', category: 'loft', elevation: 2100, pos: { x: 500, y: 500 }, dimensions: { W: 900, H: 600, D: 550 } },
  { id: 'custom-loft-os-zero', name: 'LOFT 2 DOOR O/S', category: 'loft_os', elevation: 0, pos: { x: 500, y: 500 }, dimensions: { W: 900, H: 600, D: 550 }, unitConfig: { isOnlyShutter: true } }
];
edgeLofts.forEach((ef) => {
  assert.strictEqual(Core.isWallUnit(ef.category, ef.name, ef.id, ef.costCategory), true, `${ef.id} must classify as wall/overhead unit`);
  const grp = ar.buildFurnitureMesh(ef);
  const res = countPlinthAndLegs(grp, ef.dimensions.W);
  assert.strictEqual(res.plinthCount, 0, `${ef.id} must have zero 100mm plinth`);
  assert.strictEqual(res.legCount, 0, `${ef.id} must have zero 100mm legs`);
});
console.log('✓ Edge lofts (elevation=0, FM-named loft, loft_os) verified: zero 100mm legs/plinth');

// 3. Legitimate ground base unit (ctvb-doors-only) still keeps its 100mm floor plinth & legs
const baseOS = Core.createFurniturePlacement({ id: 'ctvb-doors-only', pos: { x: 1000, y: 1000 } });
const baseGrp = ar.buildFurnitureMesh(baseOS);
const baseRes = countPlinthAndLegs(baseGrp, baseOS.dimensions.W);
assert.strictEqual(baseRes.plinthCount, 1, 'Floor base unit ctvb-doors-only must retain 100mm plinth');
assert.strictEqual(baseRes.legCount, 4, 'Floor base unit ctvb-doors-only must retain 4 legs');
console.log('✓ Ground base regression verified: ctvb-doors-only keeps 100mm plinth + 4 legs');

console.log('\n>>> ALL LOFT ZERO-LEG TESTS PASSED! <<<');
