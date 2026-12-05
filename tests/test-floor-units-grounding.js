const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('=== TEST SUITE: FLOOR UNITS GROUNDING (NO UNWANTED FLOATING) ===\n');

// Minimal THREE stub so we can execute ArchitecturalRenderer.prototype.buildFurnitureMesh directly!
function Vec3(x, y, z) { this.x = x || 0; this.y = y || 0; this.z = z || 0; }
Vec3.prototype.set = function (x, y, z) { this.x = x; this.y = y; this.z = z; return this; };
function Euler() { this.x = 0; this.y = 0; this.z = 0; }
function Group() {
  this.name = '';
  this.children = [];
  this.userData = {};
  this.position = new Vec3();
  this.rotation = new Euler();
  this.scale = new Vec3(1, 1, 1);
  this.visible = true;
}
Group.prototype.add = function (c) { this.children.push(c); c.parent = this; };
Group.prototype.traverse = function (cb) {
  cb(this);
  this.children.forEach((c) => c.traverse && c.traverse(cb));
};
function Mesh(geo, mat) {
  Group.call(this);
  this.isMesh = true;
  this.geometry = geo;
  this.material = mat;
}
Mesh.prototype = Object.create(Group.prototype);
function Mat(o) { Object.assign(this, o || {}); this.color = { setHex: () => {} }; }
const Geo = function () { return { attributes: {} }; };

function Tex() { this.repeat = { set: () => {} }; this.offset = { set: () => {} }; }
global.THREE = {
  Group, Mesh, Vector3: Vec3,
  BoxGeometry: Geo, CylinderGeometry: Geo, PlaneGeometry: Geo, SphereGeometry: Geo, ConeGeometry: Geo, ShapeGeometry: Geo, EdgesGeometry: Geo, BufferGeometry: function () { return { setFromPoints: () => ({ attributes: {} }) }; },
  Shape: function () { return { moveTo: () => {}, lineTo: () => {}, closePath: () => {} }; },
  ExtrudeGeometry: Geo,
  MeshStandardMaterial: Mat, MeshPhysicalMaterial: Mat, MeshBasicMaterial: Mat,
  CanvasTexture: Tex,
  DoubleSide: 2, FrontSide: 0, RepeatWrapping: 1000, ClampToEdgeWrapping: 1001, sRGBEncoding: 3001
};
const mock2dCtx = new Proxy({
  measureText: () => ({ width: 20 }),
  createRadialGradient: () => ({ addColorStop: () => {} }),
  createLinearGradient: () => ({ addColorStop: () => {} }),
  getImageData: () => ({ data: new Uint8ClampedArray(128 * 128 * 4) }),
  putImageData: () => {}
}, {
  get: (t, p) => (p in t ? t[p] : () => {}),
  set: () => true
});
global.document = {
  createElement: () => ({ width: 128, height: 128, getContext: () => mock2dCtx })
};

const Core = require('../orbix-core.js');
global.window = { OrbixCore: Core, addEventListener: () => {}, removeEventListener: () => {} };
const ArchRenderer = require('../orbix-3d.js');
const renderer = new ArchRenderer({});

// Extract catalog
const coreSrc = fs.readFileSync(path.join(__dirname, '../orbix-core.js'), 'utf8');
const match = coreSrc.match(/var FURNITURE_CATALOG = \[[\s\S]*?\n  \];/);
let catalog = [];
eval('catalog = ' + match[0].replace('var FURNITURE_CATALOG = ', ''));

// 1. Every catalog unit with elevation === 0 (including ctvb-open-storage) MUST build at Y = 0!
let checkedFloorCount = 0;
catalog.forEach((item) => {
  const placed = Core.createFurniturePlacement(item.id);
  const mesh = renderer.buildFurnitureMesh(placed);
  if ((item.elevation || 0) === 0 && !/wall|loft|wm|wcm|wbcm|sr-|spice|ob-|open-box|ctvw|ledge|pnl-/i.test(item.id + ' ' + item.name)) {
    checkedFloorCount++;
    assert.strictEqual(placed.elevation, 0, `${item.id} (${item.name}) placement elevation must be 0, got ${placed.elevation}`);
    assert.strictEqual(mesh.position.y, 0, `${item.id} (${item.name}) 3D mesh Y must be 0 (not floating), got ${mesh.position.y}`);
  }
});
assert(checkedFloorCount >= 20, 'Must verify at least 20 floor catalog units');
console.log(`✓ Tested ${checkedFloorCount} floor catalog units: ALL grounded at Y = 0 mm!`);

// 2. Explicit ctvb-open-storage check + base open-door custom unit check
const ctvbOpen = Core.createFurniturePlacement({
  id: 'ctvb-open-storage',
  name: 'CROCKERY/TV BASE OPEN STORAGE',
  category: 'crockery',
  elevation: 0,
  unitConfig: { doorType: 'open', mountType: 'floor', hasLegs: true }
});
const meshOpenBase = renderer.buildFurnitureMesh(ctvbOpen);
assert.strictEqual(meshOpenBase.position.y, 0, 'ctvb-open-storage MUST sit at Y = 0 mm on the floor (was floating at 1500mm)');

// 3. Wall open box (ctvw-open-box / ob-std) MUST remain elevated at 1500 mm
const wallOpen = Core.createFurniturePlacement({ id: 'ctvw-open-box', name: 'CROCKERY/TV WALL OPEN BOX STORAGE' });
const meshWallOpen = renderer.buildFurnitureMesh(wallOpen);
assert.strictEqual(meshWallOpen.position.y, 1500, 'Wall open box (ctvw-open-box) must remain at 1500 mm');

// 4. Floating TV single drawer (ctvb-1dr) preserves explicit 350 mm
const ctvb1dr = Core.createFurniturePlacement('ctvb-1dr');
const mesh1dr = renderer.buildFurnitureMesh(ctvb1dr);
assert.strictEqual(mesh1dr.position.y, 350, 'ctvb-1dr preserves its floating 350 mm design');

// 5. Small floor decor (ottoman / coffee table < 650mm H) near a base unit MUST NOT float to 820mm counter height
renderer.currentPlan = {
  furniture: [
    Core.createFurniturePlacement({ id: 'base_1', name: 'FM 60', category: 'kitchen_base', pos: { x: 1000, y: 1000, z: 0 }, dimensions: { W: 600, H: 850, D: 600 } })
  ]
};
const smallFloorDecor = Core.createFurniturePlacement({
  id: 'dec_ottoman',
  name: 'Coffee Table Bench',
  isDecor: true,
  category: 'decor',
  elevation: 0,
  pos: { x: 1000, y: 1000, z: 0 },
  dimensions: { W: 800, H: 420, D: 500 }
});
const decorMesh = renderer.buildFurnitureMesh(smallFloorDecor);
assert.strictEqual(decorMesh.position.y, 0, 'Short floor decor (<650mm H) overlapping a base unit polygon must stay grounded at Y = 0 mm');

console.log('✓ ctvb-open-storage, wall open-box, ctvb-1dr, and floor decor checks passed!');
console.log('\n>>> ALL FLOOR UNITS GROUNDING TESTS PASSED! <<<');
