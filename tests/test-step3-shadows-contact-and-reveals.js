'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

const rootDir = path.resolve(__dirname, '..');
const coreCode = fs.readFileSync(path.join(rootDir, 'orbix-core.js'), 'utf8');
const rendererCode = fs.readFileSync(path.join(rootDir, 'orbix-3d.js'), 'utf8');
const appCode = fs.readFileSync(path.join(rootDir, 'app.js'), 'utf8');
const uiCode = fs.readFileSync(path.join(rootDir, 'orbix-ui.js'), 'utf8');

console.log('=== TEST SUITE: STEP 3 REALISM (SHADOW BOUNDS, CONTACT AO, REVEALS & LED SCOPE) ===');

// Minimal Three.js mock for ArchitecturalRenderer
function Vec3(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
Vec3.prototype.set = function (x, y, z) { this.x = x; this.y = y; this.z = z; };

function Object3D() {
  this.name = '';
  this.children = [];
  this.parent = null;
  this.position = new Vec3();
  this.rotation = new Vec3();
  this.scale = new Vec3(1, 1, 1);
  this.userData = {};
  this.visible = true;
}
Object3D.prototype.add = function (c) { c.parent = this; this.children.push(c); };
Object3D.prototype.traverse = function (fn) {
  fn(this);
  this.children.forEach(c => c.traverse ? c.traverse(fn) : fn(c));
};

function Mesh(geo, mat) {
  Object3D.call(this);
  this.isMesh = true;
  this.geometry = geo;
  this.material = mat;
  this.castShadow = false;
  this.receiveShadow = false;
}
Mesh.prototype = Object.create(Object3D.prototype);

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
  document: {
    createElement: () => ({ width: 512, height: 512, getContext: () => dummyCtx })
  },
  THREE: {
    Group: Object3D,
    Mesh,
    Vector3: Vec3,
    BoxGeometry: function (w, h, d) { return { type: 'BoxGeometry', parameters: { width: w, height: h, depth: d }, userData: {}, dispose() {} }; },
    PlaneGeometry: function (w, h) { return { type: 'PlaneGeometry', parameters: { width: w, height: h }, userData: {}, dispose() {} }; },
    CylinderGeometry: function () { return { type: 'CylinderGeometry', userData: {}, dispose() {} }; },
    ExtrudeGeometry: function () { return { type: 'ExtrudeGeometry', userData: {}, dispose() {} }; },
    Shape: function () { return { moveTo() {}, lineTo() {}, quadraticCurveTo() {}, closePath() {} }; },
    CanvasTexture: function () { return { wrapS: 0, wrapT: 0, repeat: { set() {} }, encoding: 0, needsUpdate: false }; },
    Texture: function () { return { wrapS: 0, wrapT: 0, repeat: { set() {} }, encoding: 0, needsUpdate: false }; },
    MeshBasicMaterial: function (o) { return Object.assign({ userData: {}, dispose() {} }, o || {}); },
    MeshStandardMaterial: function (o) { return Object.assign({ userData: {}, dispose() {} }, o || {}); },
    MeshPhysicalMaterial: function (o) { return Object.assign({ userData: {}, dispose() {} }, o || {}); },
    Color: function (c) { return { hex: c, getHex: () => c || 0 }; },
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

const scene = new Object3D();
const ar = new sandbox.Orbix3D(scene);

// 1. Contact shadow plane reuses shared cached PlaneGeometry(1,1) + shared material
const sp1 = sandbox.Orbix3D.createContactShadowPlane(1200, 600);
const sp2 = sandbox.Orbix3D.createContactShadowPlane(900, 450);
assert.strictEqual(sp1.geometry, sp2.geometry, 'Contact shadow planes must share unit PlaneGeometry(1,1)');
assert.strictEqual(sp1.material, sp2.material, 'Contact shadow planes must share ContactShadowMat');
assert.strictEqual(sp1.scale.x, 1248, 'Scale X should match width + 48mm AO spread');
assert.strictEqual(sp1.scale.y, 648, 'Scale Y should match depth + 48mm AO spread');
console.log('✓ Test 1 Passed: Contact shadow planes use cached shared geo/material with scaled rounded-rect AO');

// 2. Floor kitchen base unit: has contact shadow, recessed plinth, reveal seams for 2 shutters, and NO floor-level LED strip
const baseUnit = {
  id: 'base_1',
  name: 'FM 900 Base Unit',
  category: 'kitchen_base',
  elevation: 0,
  pos: { x: 1000, y: 1000, z: 0 },
  rotY: 0,
  dimensions: { W: 900, H: 850, D: 600 },
  unitConfig: { shutters: 2, drawers: 0, dstyle: 'slab', shutterCol: 'MDF 6601', carcass: 'MDF 1135', handle: 'bar' }
};
const baseGroup = ar.buildFurnitureMesh(baseUnit);
let baseHasContactShadow = false;
let baseHasLed = false;
let baseRevealCount = 0;
baseGroup.traverse((o) => {
  if (o.userData && o.userData.isContactShadow) baseHasContactShadow = true;
  if (o.name === 'UnderCabinetLED') baseHasLed = true;
  if (o.userData && o.userData.isRevealSeam) baseRevealCount++;
});
assert.strictEqual(baseHasContactShadow, true, 'Floor base unit must have floor contact shadow');
assert.strictEqual(baseHasLed, false, 'Floor base unit (elev < 900) must NOT emit under-cabinet LED inside floor plinth');
assert.strictEqual(baseRevealCount, 1, '2-shutter slab base unit must include 1 dark center reveal seam backing');
console.log('✓ Test 2 Passed: Base unit has contact shadow + shutter reveal seam and skips floor LED');

// 3. Wall kitchen unit: gets under-cabinet LED task strip + reveal seams, NO floor contact shadow
const wallUnit = {
  id: 'wall_1',
  name: 'WM 1200 Wall Unit',
  category: 'kitchen_wall',
  elevation: 1500,
  pos: { x: 1000, y: 1000, z: 1500 },
  rotY: 0,
  dimensions: { W: 1200, H: 720, D: 350 },
  unitConfig: { shutters: 3, drawers: 0, dstyle: 'slab', shutterCol: 'MDF 6601', carcass: 'MDF 1135', handle: 'bar' }
};
const wallGroup = ar.buildFurnitureMesh(wallUnit);
let wallHasContactShadow = false;
let wallHasLed = false;
let wallRevealCount = 0;
wallGroup.traverse((o) => {
  if (o.userData && o.userData.isContactShadow) wallHasContactShadow = true;
  if (o.name === 'UnderCabinetLED') wallHasLed = true;
  if (o.userData && o.userData.isRevealSeam) wallRevealCount++;
});
assert.strictEqual(wallHasContactShadow, false, 'Wall unit at 1500mm must not get floor contact shadow');
assert.strictEqual(wallHasLed, true, 'Wall unit must keep under-cabinet LED task lighting');
assert.strictEqual(wallRevealCount, 2, '3-shutter wall unit must include 2 reveal seam backings');
console.log('✓ Test 3 Passed: Wall unit keeps under-cabinet LED + dual shutter reveal seams');

// 4. Static checks for fitShadowBounds & 2048px default realistic shadow resolution in app.js / orbix-ui.js
assert(appCode.includes('function fitShadowBounds(targetGroup)'), 'app.js must define fitShadowBounds');
assert(appCode.includes("var initShadowRes = (window.orbixRenderMode === 'design') ? 1024 : 2048;"),
  'app.js GL.init must initialize Realistic mode at 2048 shadow map size');
assert(uiCode.includes('if (gl.fitShadowBounds) gl.fitShadowBounds();'),
  'orbix-ui.js render3DHome must call fitShadowBounds on scene/unit updates');
console.log('✓ Test 4 Passed: Tight directional shadow bounds & wiring verified');

console.log('\n>>> ALL STEP 3 REALISM TESTS PASSED! <<<');
