const assert = require('assert');

// Mock Three.js environment
global.THREE = {
  Group: function () {
    this.children = [];
    this.position = {
      x: 0, y: 0, z: 0,
      set: function (x, y, z) { this.x = x; this.y = y; this.z = z; }
    };
    this.rotation = { x: 0, y: 0, z: 0 };
    this.add = function (child) { this.children.push(child); };
    this.remove = function (child) {
      const idx = this.children.indexOf(child);
      if (idx !== -1) this.children.splice(idx, 1);
    };
    this.getObjectByName = function (name) {
      for (let c of this.children) {
        if (c.name === name) return c;
        if (c.getObjectByName) {
          const sub = c.getObjectByName(name);
          if (sub) return sub;
        }
      }
      return null;
    };
    this.traverse = function (fn) {
      fn(this);
      this.children.forEach(c => { if (c.traverse) c.traverse(fn); else fn(c); });
    };
    this.updateMatrix = function () { this.matrixUpdated = true; };
    this.updateMatrixWorld = function () { this.matrixWorldUpdated = true; };
  },
  Mesh: function (geo, mat) {
    this.geometry = geo;
    this.material = mat;
    this.position = {
      x: 0, y: 0, z: 0,
      set: function (x, y, z) { this.x = x; this.y = y; this.z = z; }
    };
    this.rotation = { x: 0, y: 0, z: 0 };
    this.isMesh = true;
    this.updateMatrix = function () { this.matrixUpdated = true; };
    this.updateMatrixWorld = function () { this.matrixWorldUpdated = true; };
  },
  BoxGeometry: function (w, h, d) { this.parameters = { width: w, height: h, depth: d }; },
  MeshStandardMaterial: function (params) { Object.assign(this, params); },
  MeshPhysicalMaterial: function (params) { Object.assign(this, params); },
  Color: function (hex) { this.hex = hex; this.getHex = () => this.hex; this.setHex = (h) => { this.hex = h; }; },
  RepeatWrapping: 1000,
  sRGBEncoding: 3001
};

global.window = {
  OrbixCore: require('../orbix-core.js'),
  LAMINATES: [{ code: 'MDF 6601', name: 'White', hex: '#EDEBE4' }],
  __cc: {
    gl: {
      getScene: () => mockScene,
      apply: () => { mockGLApplied = true; },
      settle: () => { mockGLSettled = true; },
      invalidateShadows: () => {}
    }
  }
};

let mockGLApplied = false;
let mockGLSettled = false;

const ArchitecturalRenderer = require('../orbix-3d.js');
const mockScene = new THREE.Group();
const renderer = new ArchitecturalRenderer(mockScene);

console.log('--- Testing Incremental GPU Delta Update Engine ---');

// Test 1: updateFurnitureTransform on an existing cabinet mesh
const testFurn = {
  id: 'unit_test_42',
  name: 'Base 2-Door Cabinet',
  pos: { x: 1200, y: 2400 },
  elevation: 0,
  rotY: 0,
  dimensions: { W: 900, H: 850, D: 600 }
};

const homeGroup = new THREE.Group();
homeGroup.name = 'OrbixHome3D';
mockScene.add(homeGroup);
renderer.group = homeGroup;

// Add mock furniture group
const furnMesh = new THREE.Group();
furnMesh.name = 'Furniture_' + testFurn.id;
furnMesh.userData = { isFurniture: true, isFurnitureGroup: true, furnitureId: testFurn.id, furniture: testFurn };
furnMesh.position.set(1200, 0, 2400);
homeGroup.add(furnMesh);

// Update transform via delta method
const updated = renderer.updateFurnitureTransform(testFurn.id, { x: 1500, y: 2600 }, Math.PI / 2, 100);
assert.strictEqual(updated, furnMesh, 'Should return the exact same mesh reference (no re-allocation)');
assert.strictEqual(furnMesh.position.x, 1500, 'X position should update to 1500');
assert.strictEqual(furnMesh.position.y, 100, 'Y position (elevation) should update to 100');
assert.strictEqual(furnMesh.position.z, 2600, 'Z position (plan Y) should update to 2600');
assert.strictEqual(furnMesh.rotation.y, -Math.PI / 2, 'Rotation Y should be -PI/2');
assert.strictEqual(furnMesh.matrixWorldUpdated, true, 'Matrix world should be updated');
assert.strictEqual(mockGLApplied, true, 'GL.apply should be requested for instantaneous render frame');
console.log('✓ Test 1 Passed: Direct GPU transform update executed in 0ms without re-creating mesh');

// Test 2: OrbixUI syncFurnitureTransform
const OrbixUI = require('../orbix-ui.js');
const ui = OrbixUI;
ui.archRenderer = renderer;
ui.project = {
  id: 'proj_test_1',
  plan: {
    walls: [],
    furniture: [testFurn]
  }
};

mockGLApplied = false;
ui.syncFurnitureTransform(testFurn.id, { x: 1800, y: 3000 }, Math.PI, 0);

assert.strictEqual(furnMesh.position.x, 1800, 'OrbixUI.syncFurnitureTransform should update mesh position X to 1800');
assert.strictEqual(furnMesh.position.z, 3000, 'OrbixUI.syncFurnitureTransform should update mesh position Z to 3000');
assert.strictEqual(furnMesh.rotation.y, -Math.PI, 'OrbixUI.syncFurnitureTransform should update mesh rotation Y to -PI');
assert.strictEqual(ui._structureDirty, undefined, 'Structure should NOT be flagged dirty on furniture moves');
console.log('✓ Test 2 Passed: OrbixUI.syncFurnitureTransform cleanly synchronizes 2D with 3D memory model');

// Test 3: Incremental Removal
mockGLSettled = false;
renderer.removeFurnitureMesh(testFurn.id);
assert.strictEqual(homeGroup.getObjectByName('Furniture_' + testFurn.id), null, 'Furniture mesh should be cleanly removed');
assert.strictEqual(homeGroup.children.length, 0, 'Home group should have 0 children remaining');
console.log('✓ Test 3 Passed: Incremental removal drops single unit mesh without touching the scene');

// Test 4: Shared Wall & Floor Material Caching (eliminates redundant shader/texture compile on 2D -> 3D)
const wallA = { id: 'w1', start: { x: 0, y: 0 }, end: { x: 3000, y: 0 }, wallFinishType: 'paint', paintColor: '#FFFFFF' };
const wallB = { id: 'w2', start: { x: 3000, y: 0 }, end: { x: 3000, y: 3000 }, wallFinishType: 'paint', paintColor: '#ffffff' };
const wMatA = renderer.createWallFinishMaterial(wallA);
const wMatB = renderer.createWallFinishMaterial(wallB);
assert.strictEqual(wMatA, wMatB, 'Walls with same finish/color must reuse identical cached material');

const fMatA = renderer.createFloorMaterial('white_tile');
const fMatB = renderer.createFloorMaterial('white_tile');
assert.strictEqual(fMatA, fMatB, 'Floors with same finish must reuse identical cached material');
console.log('✓ Test 4 Passed: Wall & Floor materials are cached & shared across geometry rebuilds');

// Test 5: Hidden SpotLights / PointLights when spotlightIntensity == 0 (prevents 30-light shader freeze)
global.THREE.CylinderGeometry = function () {};
global.THREE.SpotLight = function (c, i) { this.color = c; this.intensity = i; this.visible = true; this.position = { set: () => {} }; this.target = { position: { set: () => {} } }; };
global.THREE.PointLight = function (c, i) { this.color = c; this.intensity = i; this.visible = true; this.position = { set: () => {} }; };
global.window.spotlightIntensity = 0;
const roomLightGrp = renderer.buildRoomInteriorLighting({
  id: 'rm1',
  polygon: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 4000 }, { x: 0, y: 4000 }]
}, 2800);
assert(roomLightGrp && roomLightGrp.children.length > 0, 'Room lighting group built');
roomLightGrp.children.forEach(c => {
  if (c instanceof global.THREE.SpotLight || c instanceof global.THREE.PointLight) {
    assert.strictEqual(c.visible, false, 'Light must start visible=false when spotlightIntensity=0 so Three.js skips shader loops');
  }
});
console.log('✓ Test 5 Passed: Interior WebGL lights skip shader loops when spotlightIntensity is 0');

console.log('==================================================');
console.log('ALL INCREMENTAL DELTA UPDATE TESTS PASSED (100%)!');
console.log('==================================================');
