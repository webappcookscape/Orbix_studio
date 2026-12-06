/**
 * Verification Suite: 3D Decor Realism (Parametric PBR Textures/Bevels + GLB Calibration)
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('=== TEST SUITE: 3D DECOR REALISM (PARAMETRIC PBR + GLB CALIBRATION) ===\n');

const createdTextures = [];
const matCount = { standard: 0, physical: 0 };
const geoCount = { extrude: 0, box: 0, cylinder: 0, torus: 0 };

function makeCanvasCtx() {
  const noop = () => {};
  return {
    fillStyle: '#000', strokeStyle: '#000', lineWidth: 1,
    fillRect: noop, clearRect: noop, beginPath: noop, closePath: noop,
    moveTo: noop, lineTo: noop, quadraticCurveTo: noop, arc: noop, stroke: noop, fill: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop })
  };
}

global.document = {
  createElement: (tag) => tag === 'canvas' ? { width: 256, height: 256, getContext: () => makeCanvasCtx() } : {}
};

function makeMat(type, opts) {
  const m = Object.assign({
    type,
    isMeshStandardMaterial: type === 'standard' || type === 'physical',
    isMeshPhysicalMaterial: type === 'physical',
    roughness: 0.5,
    metalness: 0,
    opacity: 1,
    transparent: false,
    userData: {},
    clone: function () { return Object.assign({}, this); }
  }, opts || {});
  if (type === 'physical') matCount.physical++; else matCount.standard++;
  return m;
}

class MockVec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  length() { return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z); }
  distanceTo(v) { return Math.sqrt((this.x - v.x) ** 2 + (this.y - v.y) ** 2 + (this.z - v.z) ** 2); }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
}
class MockNode {
  constructor(name) {
    this.name = name || '';
    this.children = [];
    this.position = new MockVec3();
    this.rotation = new MockVec3();
    this.scale = new MockVec3(1, 1, 1);
    this.userData = {};
    this.visible = true;
  }
  add(c) { this.children.push(c); }
  remove(c) { this.children = this.children.filter(x => x !== c); }
  getObjectByName(n) { return this.children.find(c => c.name === n) || null; }
  updateMatrixWorld() {}
  traverse(fn) {
    fn(this);
    this.children.forEach(c => c.traverse ? c.traverse(fn) : fn(c));
  }
  clone() {
    const k = new MockNode(this.name);
    k.isMesh = this.isMesh;
    k.geometry = this.geometry;
    k.material = this.material;
    k.children = this.children.map(c => c.clone ? c.clone() : Object.assign({}, c));
    return k;
  }
}
class MockMesh extends MockNode {
  constructor(geo, mat) {
    super();
    this.isMesh = true;
    this.geometry = geo;
    this.material = mat;
    this.castShadow = false;
    this.receiveShadow = false;
  }
}

global.THREE = {
  sRGBEncoding: 3001,
  LinearEncoding: 3000,
  RepeatWrapping: 1000,
  FrontSide: 0,
  DoubleSide: 2,
  Vector3: MockVec3,
  Group: MockNode,
  Mesh: MockMesh,
  LineSegments: MockNode,
  EdgesGeometry: function () {},
  LineBasicMaterial: function (o) { return o || {}; },
  PlaneGeometry: function () { return { attributes: { normal: {} } }; },
  BoxGeometry: function () { geoCount.box++; return { attributes: { normal: {} } }; },
  CylinderGeometry: function () { geoCount.cylinder++; return { attributes: { normal: {} } }; },
  TorusGeometry: function () { geoCount.torus++; return { attributes: { normal: {} } }; },
  ExtrudeGeometry: function () { geoCount.extrude++; return { center: () => {}, attributes: { normal: {} } }; },
  Shape: function () {
    const noop = () => {};
    return { moveTo: noop, lineTo: noop, quadraticCurveTo: noop };
  },
  CanvasTexture: function (cv) {
    const t = { image: cv, wrapS: 0, wrapT: 0, repeat: { set: () => {} }, anisotropy: 1, encoding: 3000, needsUpdate: false };
    createdTextures.push(t);
    return t;
  },
  MeshBasicMaterial: function (o) { return Object.assign({ isMeshBasicMaterial: true, clone: function () { return this; } }, o || {}); },
  MeshPhongMaterial: function (o) { return Object.assign({ isMeshPhongMaterial: true, shininess: 60 }, o || {}); },
  MeshStandardMaterial: function (o) { return makeMat('standard', o); },
  MeshPhysicalMaterial: function (o) { return makeMat('physical', o); },
  Box3: function () {
    var b = {
      min: new MockVec3(0, 0, 0),
      max: new MockVec3(1000, 800, 600),
      isEmpty: () => false,
      clone: () => THREE.Box3(),
      union: () => b,
      getSize: (v) => v.set(1000, 800, 600),
      getCenter: (v) => v.set(500, 400, 300),
      setFromObject: () => b
    };
    return b;
  },
  Color: function (c) {
    return { clone: function () { return Object.assign({}, this); }, hex: c };
  }
};
global.window = global;

const Core = require('../orbix-core.js');
const catalog = require('../orbix-decors-catalog.js');
require('../orbix-decors-parametric.js');

const parametricItems = catalog.filter(d => d.isParametric);
assert(parametricItems.length === 72, 'Expected 72 parametric decors, found ' + parametricItems.length);

// 1. Verify every parametric catalog item preserves isParametric through Core.createFurniturePlacement AND builds cleanly with PBR textures & bevels
const placedParametrics = parametricItems.map(item => Core.createFurniturePlacement({
  id: 'placed_' + item.id,
  catalogItemId: item.id,
  slug: item.slug,
  name: item.name,
  category: 'decor',
  decorType: item.decorType,
  isParametric: item.isParametric,
  parametricType: item.slug,
  dimensions: Object.assign({}, item.dimensions),
  elevation: item.elevation,
  modelUrl: item.modelUrl
}));

placedParametrics.forEach(placed => {
  assert.strictEqual(placed.isParametric, true, `createFurniturePlacement dropped isParametric on ${placed.slug}`);
  const fg = new MockNode(placed.id);
  const ok = global.OrbixParametricDecors.build(placed, fg, Object.assign({}, placed.dimensions));
  assert.strictEqual(ok, true, `Parametric builder failed to handle item: ${placed.id} (${placed.name})`);
  assert(fg.children.length > 0, `Built group has no meshes for: ${placed.id}`);
});
assert(createdTextures.length >= 6, `Expected procedural PBR CanvasTextures to be generated, got ${createdTextures.length}`);
assert(geoCount.extrude > 20, `Expected beveled ExtrudeGeometry shapes on decors, got ${geoCount.extrude}`);
assert(matCount.physical > 5, `Expected clearcoated MeshPhysicalMaterial on glass/marble/ceramic/wood, got ${matCount.physical}`);
console.log(`✓ Test 1 Passed: All ${parametricItems.length} parametric decors preserved isParametric & built cleanly (${createdTextures.length} PBR CanvasTextures, ${geoCount.extrude} beveled extrusions, ${matCount.physical} Physical materials)`);

// 2. Verify buildDecorMesh routes ALL 72 parametric decors to OrbixParametricDecors (zero GLB hijacking!) AND preserves ceiling/wall elevations
const orbix3d = require('../orbix-3d.js');
const renderer = Object.create(orbix3d.prototype);
renderer.currentPlan = { furniture: [] };
let unexpectedGlbCalls = 0;
const origLoadGlb = renderer.loadAndAttachGLB;
renderer.loadAndAttachGLB = function (url) { unexpectedGlbCalls++; return origLoadGlb.apply(this, arguments); };

const elevBySlug = {};
placedParametrics.forEach(placed => {
  const fg = new MockNode('fg_' + placed.slug);
  renderer.buildDecorMesh(placed, fg, Object.assign({}, placed.dimensions));
  elevBySlug[placed.slug] = fg.position.y;
  assert(fg.children.length > 0, `buildDecorMesh produced empty group for ${placed.slug}`);
});
assert.strictEqual(unexpectedGlbCalls, 0, 'Parametric decors must NEVER be hijacked into fixed GLB fallbacks');
assert.strictEqual(elevBySlug.ceiling_fan, 2440, 'Ceiling fan must keep 2440mm ceiling elevation');
assert.strictEqual(elevBySlug.chandelier, 2150, 'Chandelier must keep 2150mm elevation');
assert.strictEqual(elevBySlug.pendant_light, 2150, 'Pendant light must keep 2150mm elevation');
assert.strictEqual(elevBySlug.wall_sconce, 1650, 'Wall sconce must keep 1650mm elevation');
assert.strictEqual(elevBySlug.wall_clock, 1600, 'Wall clock must keep 1600mm elevation');
assert.strictEqual(elevBySlug.mirror_round, 1000, 'Round mirror must keep 1000mm elevation');
assert.strictEqual(elevBySlug.frames_gallery, 1300, 'Wall frame must keep 1300mm elevation');
renderer.loadAndAttachGLB = origLoadGlb;

const sofaDecor = placedParametrics.find(d => d.slug === 'sofa_3');
const sofaFg = new MockNode('sofa_fg');
renderer.buildDecorMesh(sofaDecor, sofaFg, Object.assign({}, sofaDecor.dimensions));
const hasContactShadow = sofaFg.children.some(c => c.userData && c.userData.isContactShadow);
assert.strictEqual(hasContactShadow, true, 'Floor-standing parametric decor must receive createContactShadowPlane');

// Ceiling fan must NOT get a floor contact shadow
const fanDecor = placedParametrics.find(d => d.slug === 'ceiling_fan');
const fanFg = new MockNode('fan_fg');
renderer.buildDecorMesh(fanDecor, fanFg, Object.assign({}, fanDecor.dimensions));
const fanContact = fanFg.children.some(c => c.userData && c.userData.isContactShadow);
assert.strictEqual(fanContact, false, 'Ceiling fan must not get a floor contact shadow');
console.log('✓ Test 2 Passed: All 72 parametric decors route to OrbixParametricDecors with exact elevations & contact shadows');

// 3. Test GLB material calibration on SketchUp Phong/Chrome/Glass/Fabric meshes
const mockGlbRoot = new MockNode('mock_glb');
const phongChairMesh = new MockMesh({}, new THREE.MeshPhongMaterial({ color: new THREE.Color(0x8B5A2B), shininess: 48, map: { encoding: THREE.LinearEncoding, anisotropy: 1 } }));
phongChairMesh.name = 'oak_frame';
const chromeMesh = new MockMesh({}, new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.92, roughness: 0.12 }));
chromeMesh.name = 'chrome_handle';
const glassMesh = new MockMesh({}, new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, roughness: 0.05 }));
glassMesh.name = 'tempered_glass';
const fabricMesh = new MockMesh({}, new THREE.MeshStandardMaterial({ color: 0x999999, roughness: 0.92 }));
fabricMesh.name = 'sofa_boucle_fabric';
mockGlbRoot.add(phongChairMesh);
mockGlbRoot.add(chromeMesh);
mockGlbRoot.add(glassMesh);
mockGlbRoot.add(fabricMesh);

orbix3d._gltfCache = orbix3d._gltfCache || {};
orbix3d._gltfCache['assets/decors/mock_test.glb'] = mockGlbRoot;

const parentGroup = new MockNode('glb_parent');
renderer.loadAndAttachGLB('assets/decors/mock_test.glb', parentGroup, { W: 1000, H: 800, D: 600 }, null, { id: 'm1' });

const attached = parentGroup.children.find(c => c.name === '__decor_wrapper__');
assert(attached, 'Cached GLB should attach cleanly');
const meshes = [];
attached.traverse(n => { if (n.isMesh && n.userData && n.userData.isGltfMesh) meshes.push(n); });
assert.strictEqual(meshes.length, 4);

const upPhong = meshes[0].material;
assert.strictEqual(upPhong.isMeshStandardMaterial, true, 'Legacy SketchUp MeshPhongMaterial should upgrade to MeshStandardMaterial');
assert.strictEqual(upPhong.map.encoding, THREE.sRGBEncoding, 'GLB color map should enforce sRGBEncoding');
assert(upPhong.map.anisotropy >= 4, 'GLB texture should enforce >= 4x anisotropy');

assert(meshes[1].material.envMapIntensity >= 1.3 && meshes[1].material.roughness <= 0.25, 'Chrome GLB material must keep glossy specular roughness & high envMapIntensity');
assert(meshes[2].material.envMapIntensity >= 1.4 && meshes[2].material.roughness <= 0.15, 'Glass GLB material must not be dulled to 0.2 roughness');
assert(meshes[3].material.envMapIntensity <= 0.7 && meshes[3].material.roughness >= 0.7, 'Fabric GLB material should stay plush matte without plastic glare');
console.log('✓ Test 3 Passed: GLB material calibration upgrades legacy Phong/Lambert & tunes Metal/Glass/Fabric PBR accurately');

console.log('\n>>> ALL 3D DECOR REALISM TESTS PASSED! <<<');
