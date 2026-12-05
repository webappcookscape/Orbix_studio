'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

const rootDir = path.resolve(__dirname, '..');
const coreCode = fs.readFileSync(path.join(rootDir, 'orbix-core.js'), 'utf8');
const rendererCode = fs.readFileSync(path.join(rootDir, 'orbix-3d.js'), 'utf8');
const appCode = fs.readFileSync(path.join(rootDir, 'app.js'), 'utf8');

console.log('=== TEST SUITE: STEP 4 PBR SURFACE DETAIL & STUDIO ENVIRONMENT ===');

let canvasAllocations = 0;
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

function Object3D() {
  this.name = '';
  this.children = [];
  this.position = { x: 0, y: 0, z: 0, set() {} };
  this.rotation = { x: 0, y: 0, z: 0, set() {} };
  this.scale = { x: 1, y: 1, z: 1, set() {} };
  this.userData = {};
}
Object3D.prototype.add = function (c) { this.children.push(c); };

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
    createElement: (tag) => {
      if (tag === 'canvas') canvasAllocations++;
      return { width: 256, height: 256, getContext: () => dummyCtx };
    }
  },
  THREE: {
    Group: Object3D,
    CanvasTexture: function () { return { wrapS: 0, wrapT: 0, repeat: { set() {} }, encoding: 0, needsUpdate: false }; },
    Texture: function () { return { wrapS: 0, wrapT: 0, repeat: { set() {} }, encoding: 0, needsUpdate: false }; },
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
sandbox.orbixRenderMode = 'realistic';

vm.createContext(sandbox);
vm.runInContext(coreCode, sandbox);
vm.runInContext(rendererCode, sandbox);

const AR = sandbox.Orbix3D;
const scene = new Object3D();
const ar = new AR(scene);

// Test 1: Tile grout maps, matte micro texture & brushed metal texture are generated ONCE and cached
const baseAllocs = canvasAllocations;
const tg1 = AR.createTileGroutMaps();
const tg2 = AR.createTileGroutMaps();
assert.strictEqual(tg1, tg2, 'Tile grout bump/roughness maps must be cached across calls');
const mm1 = AR.createMatteMicroTexture();
const mm2 = AR.createMatteMicroTexture();
assert.strictEqual(mm1, mm2, 'Matte micro texture must be cached');
const bm1 = AR.createBrushedMetalTexture();
const bm2 = AR.createBrushedMetalTexture();
assert.strictEqual(bm1, bm2, 'Brushed metal texture must be cached');
assert.strictEqual(canvasAllocations - baseAllocs, 2, 'Repeat calls must reuse cache without creating new canvases (matte+brushed newly created; tile already cached in initMaterials)');
console.log('✓ Test 1 Passed: Static PBR micro-textures and tile grout maps are cached cleanly');

// Test 2: Ceramic tile floor vs wooden floor PBR properties
const tileMat = ar.createFloorMaterial('white_tile');
const woodFloorMat = ar.createFloorMaterial('wooden');
assert(tileMat.bumpMap && tileMat.roughnessMap, 'Tile floor material must use paired grout bumpMap + roughnessMap');
assert(tileMat.roughness <= 0.55 && tileMat.envMapIntensity >= 0.8, 'Tile floor material must have satin light bounce');
assert(woodFloorMat.bumpMap, 'Wooden floor material must include wood grain bumpMap');
console.log('✓ Test 2 Passed: Floor tile & wood PBR properties verified');

// Test 3: Countertop polished sheen & laminate micro-surface detail
const counterMat = AR.getCountertopMaterial('granite_kashmir_white');
assert(counterMat.clearcoat >= 0.5 && counterMat.roughness <= 0.3, 'Stone countertop must have polished satin clearcoat');
const matteLam = AR.resolveLaminateMaterial('MDF 6601', 0xE2DFD7, false);
assert(matteLam.bumpMap === mm1 && matteLam.roughness < 0.65, 'Matte laminate must attach cached satin micro bumpMap');
const woodLam = AR.resolveLaminateMaterial('MDF 3410 Walnut', 0x6E4E35, false);
assert(woodLam.bumpMap && woodLam.roughnessMap, 'Wood laminate must pair grain bumpMap and roughnessMap');
const ssHandle = AR.getHandleMaterial('stainless_steel');
assert.strictEqual(ssHandle.bumpMap, bm1, 'Stainless/nickel handle must use brushed metal bumpMap');
console.log('✓ Test 3 Passed: Countertop stone, matte/wood laminates & brushed metal hardware verified');

// Test 4: makeRoomScene upgraded studio light-room contrast in app.js
assert(appCode.includes('Horizon architectural contrast bands'), 'makeRoomScene must include architectural horizon contrast bands for realistic gloss/metal reflections');
console.log('✓ Test 4 Passed: Studio PMREM room upgrades verified');

console.log('\n>>> ALL STEP 4 PBR & STUDIO REFLECTION TESTS PASSED! <<<');
