const assert = require('assert');

global.THREE = {
  Group: function () {
    this.children = [];
    this.position = { x: 0, y: 0, z: 0, set: function (x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.rotation = { x: 0, y: 0, z: 0 };
    this.add = function (child) { this.children.push(child); };
    this.traverse = function (fn) {
      fn(this);
      this.children.forEach(c => { if (c.traverse) c.traverse(fn); else fn(c); });
    };
  },
  Mesh: function (geo, mat) {
    this.geometry = geo;
    this.material = mat;
    this.position = { x: 0, y: 0, z: 0, set: function (x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.rotation = { x: 0, y: 0, z: 0 };
    this.isMesh = true;
  },
  BoxGeometry: function (w, h, d) { this.parameters = { width: w, height: h, depth: d }; },
  MeshStandardMaterial: function (params) {
    Object.assign(this, params);
    this.dispose = function () { this.disposed = true; };
  },
  MeshPhysicalMaterial: function (params) {
    Object.assign(this, params);
    this.dispose = function () { this.disposed = true; };
  },
  Color: function (hex) {
    this.hex = hex;
    this.getHex = function () { return this.hex; };
    this.setHex = function (h) { this.hex = h; };
  },
  RepeatWrapping: 1000,
  sRGBEncoding: 3001
};

global.window = {
  OrbixCore: require('../orbix-core.js'),
  LAMINATES: [
    { code: 'MDF 1135', name: 'White', hex: '#EDEBE4' },
    { code: 'MDF 3410', name: 'Walnut', hex: '#6E4E35' }
  ]
};

const ArchitecturalRenderer = require('../orbix-3d.js');

console.log('--- Testing Material Caching & Reuse ---');

// Test 1: Laminate material caching
const mat1 = ArchitecturalRenderer.resolveLaminateMaterial('MDF 1135', 0xFFFFFF);
const mat2 = ArchitecturalRenderer.resolveLaminateMaterial('MDF 1135', 0xFFFFFF);
assert.strictEqual(mat1, mat2, 'Laminate material should be cached and reused by reference');
console.log('✓ Laminate material caching verified');

// Test 2: Handle material caching
const h1 = ArchitecturalRenderer.getHandleMaterial('black');
const h2 = ArchitecturalRenderer.getHandleMaterial('black');
assert.strictEqual(h1, h2, 'Handle material should be cached and reused by reference');
console.log('✓ Handle material caching verified');

// Test 3: Countertop material caching
const c1 = ArchitecturalRenderer.getCountertopMaterial('quartz', { W: 600, D: 600 });
const c2 = ArchitecturalRenderer.getCountertopMaterial('quartz', { W: 600, D: 600 });
assert.strictEqual(c1, c2, 'Countertop material should be cached and reused by reference');
console.log('✓ Countertop material caching verified');

// Test 4: disposeGroup preserves cached materials
const renderer = new ArchitecturalRenderer({ children: [] });
const mockMesh = { isMesh: true, material: mat1 };
const mockGroup = { traverse: (fn) => fn(mockMesh) };
renderer.disposeGroup(mockGroup);
assert.strictEqual(mat1.disposed, undefined, 'Cached material should NOT be disposed by disposeGroup');
console.log('✓ disposeGroup preserves cached shared materials');

console.log('==================================================');
console.log('ALL MATERIAL CACHING VERIFICATION TESTS PASSED!');
console.log('==================================================');
