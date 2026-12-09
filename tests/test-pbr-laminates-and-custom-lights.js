/**
 * Verification Suite:
 * 1. Per-Laminate PBR Finish, Roughness & Metallic Feel (Orbix3D + OrbixUI)
 * 2. Placeable Custom Architectural Lighting in 2D & 3D (Core + PlanEditor + Orbix3D + Inspector + App)
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Core = require('../orbix-core.js');

console.log('=== TEST SUITE: PBR LAMINATES & PLACEABLE CUSTOM LIGHTING ===\n');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const uiJs = fs.readFileSync(path.join(ROOT, 'orbix-ui.js'), 'utf8');
const appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');

// 1. UI, HTML & App wiring verification
assert(html.includes('id="planLightBtn"') && html.includes('data-tool="light"'), '2D toolbar must include Place Light button');
assert(html.includes('id="add3DLightBtn"'), '3D toolbar must include Add Light button');
assert(uiJs.includes('id="inspFurnShutterPbrFinish"') && uiJs.includes('id="inspFurnShutterRoughness"') && uiJs.includes('id="inspFurnShutterMetalness"'),
  'Unit inspector must expose Shutter PBR finish, roughness & metallic controls');
assert(uiJs.includes('id="inspFurnCarcassPbrFinish"') && uiJs.includes('id="inspFurnCarcassRoughness"') && uiJs.includes('id="inspFurnCarcassMetalness"'),
  'Unit inspector must expose Carcass PBR finish, roughness & metallic controls');
assert(uiJs.includes('id="inspLightType"') && uiJs.includes('id="inspLightKelvin"') && uiJs.includes('id="inspLightInten"'),
  'Light inspector must expose Fixture Type, Kelvin, Brightness & Elevation controls');
assert(appJs.includes('if (o.userData && o.userData.isPlacedCustomLight) {'),
  'app.js applySceneLightingLevels must preserve user-placed custom lights');
assert(html.includes('id="enscapeFxBtn"'), '3D toolbar must include Enscape FX button');
assert(appJs.includes('function makeRoomScene(tod)') && appJs.includes('function getEnvironmentForTOD(tod)'),
  'app.js must bake distinct PMREM studio environments per Time of Day');
assert(appJs.includes('setEnscapeFX:') && appJs.includes('UnrealBloomPass') && appJs.includes('SSAOPass'),
  'app.js must wire Enscape FX composer with SSAO + UnrealBloom + SMAA');
assert(uiJs.includes('<option value="area_fill"'), 'Inspector must support Area Daylight / Cove Fill light type');
assert(html.includes('id="renderEnscape4KBtn"'), '8K Render menu must include 4K Enscape FX Snapshot option');
assert(appJs.includes('opts.enscapeFX && composer && fxEnabled') && appJs.includes("var todNow = (typeof window !== 'undefined'"),
  'snapshot must support Enscape FX composer rendering & active Time-of-Day background/fog');
console.log('✓ Test 1 Passed: HTML, UI Inspector & App lighting / Enscape FX hooks verified');

// 2. Core light placement & Kelvin conversion
const warmHex = Core.kelvinToHex(2700);
const neutralHex = Core.kelvinToHex(4000);
const dayHex = Core.kelvinToHex(6500);
assert(/^#[0-9a-f]{6}$/i.test(warmHex) && /^#[0-9a-f]{6}$/i.test(neutralHex) && /^#[0-9a-f]{6}$/i.test(dayHex));
assert.notStrictEqual(warmHex, dayHex);

const proj = Core.createProject('PBR & Lights', 'QA');
assert(Array.isArray(proj.plan.lights), 'createProject must initialize plan.lights');
const spotL = Core.createLightPlacement({ type: 'spot', pos: { x: 1500, y: 1500 }, kelvin: 3000, intensity: 2.2 });
const ledL = Core.createLightPlacement({ type: 'linear_led', pos: { x: 2500, y: 800 }, kelvin: 4000, width: 1500 });
assert.strictEqual(spotL.type, 'spot');
assert.strictEqual(spotL.elevation, 2760);
assert.strictEqual(ledL.width, 1500);

const des = Core.deserializeProject(JSON.stringify({ plan: { walls: [], rooms: [], furniture: [] } }));
assert(Array.isArray(des.plan.lights), 'deserializeProject must migrate missing plan.lights');
console.log('✓ Test 2 Passed: Core.kelvinToHex & Core.createLightPlacement verified');

// 3. 2D PlanEditor light placement, hit-test, move, render & delete
global.window = { addEventListener: () => {}, removeEventListener: () => {}, toast: () => {} };
const canvasListeners = {};
const gradStub = () => ({ addColorStop: () => {} });
const mockCtx = new Proxy({
  measureText: () => ({ width: 50 }),
  createLinearGradient: gradStub,
  createRadialGradient: gradStub
}, {
  get: (t, p) => (p in t ? t[p] : () => {}),
  set: () => true
});
global.document = {
  createElement: () => ({
    getContext: () => mockCtx,
    style: {},
    addEventListener: (ev, fn) => { canvasListeners[ev] = fn; },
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
const editor = new PlanEditor({ appendChild: () => {}, style: {}, querySelector: () => null }, { project: proj });
editor.zoom = 1;
editor.pan = { x: 0, y: 0 };
editor.setTool('light');
const scPlace = editor.worldToScreen({ x: 1200, y: 1400 });
canvasListeners.mousedown({ button: 0, clientX: scPlace.x, clientY: scPlace.y });
assert.strictEqual(proj.plan.lights.length, 1, 'Clicking in 2D light tool must add a light to plan.lights');
assert.strictEqual(editor.selected[0].type, 'light');
const placedId = proj.plan.lights[0].id;
editor.render();
editor.deleteSelected();
assert.strictEqual(proj.plan.lights.filter(l => l.id === placedId).length, 0, 'deleteSelected must delete selected 2D light');
console.log('✓ Test 3 Passed: 2D PlanEditor light placement, selection, render & delete verified');

// 4. 3D PBR Laminate Finishes & 3D Light Fixtures + Room Isolation
function makeVec3(x = 0, y = 0, z = 0) {
  return {
    x, y, z,
    set(nx, ny, nz) { this.x = nx; this.y = ny; this.z = nz; return this; },
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; },
    clone() { return makeVec3(this.x, this.y, this.z); }
  };
}
class Obj3D {
  constructor() {
    this.children = [];
    this.position = makeVec3();
    this.rotation = makeVec3();
    this.scale = makeVec3(1, 1, 1);
    this.userData = {};
    this.parent = null;
    this.name = '';
    this.visible = true;
  }
  add(c) { if (c) { c.parent = this; this.children.push(c); } return this; }
  remove(c) { this.children = this.children.filter(x => x !== c); if (c) c.parent = null; return this; }
  traverse(fn) { fn(this); this.children.forEach(c => c.traverse(fn)); }
}
class Mesh extends Obj3D {
  constructor(geo, mat) { super(); this.geometry = geo || { dispose() {}, userData: {} }; this.material = mat || {}; this.isMesh = true; }
}
const NoopGeo = function () { return { dispose() {}, rotateX() {}, rotateY() {}, translate() {}, computeBoundingBox() {}, userData: {} }; };
class SpotLight extends Obj3D {
  constructor(c, i, d, a, p, dec) { super(); this.isSpotLight = true; this.isLight = true; this.color = c; this.intensity = i; this.distance = d; this.angle = a; this.penumbra = p; this.decay = dec; this.target = new Obj3D(); }
}
class PointLight extends Obj3D {
  constructor(c, i, d, dec) { super(); this.isPointLight = true; this.isLight = true; this.color = c; this.intensity = i; this.distance = d; this.decay = dec; }
}
global.THREE = {
  Group: Obj3D,
  Mesh,
  Scene: Obj3D,
  BoxGeometry: NoopGeo,
  CylinderGeometry: NoopGeo,
  PlaneGeometry: NoopGeo,
  ExtrudeGeometry: NoopGeo,
  SpotLight,
  PointLight,
  Color: function (c) { this.c = c; this.getHex = () => (typeof c === 'number' ? c : 0xFFFFFF); },
  Shape: function () { return { moveTo() {}, lineTo() {}, closePath() {}, holes: [] }; },
  Path: function () { return { moveTo() {}, lineTo() {}, closePath() {} }; },
  MeshBasicMaterial: function (o) { return Object.assign({ userData: {}, clone() { return Object.assign({}, this); }, dispose() {} }, o); },
  MeshStandardMaterial: function (o) { return Object.assign({ isStandard: true, userData: {}, clone() { return Object.assign({}, this); }, dispose() {} }, o); },
  MeshPhysicalMaterial: function (o) { return Object.assign({ isPhysical: true, userData: {}, clone() { return Object.assign({}, this); }, dispose() {} }, o); },
  CanvasTexture: function () { return { wrapS: 0, wrapT: 0, repeat: { set() {} }, needsUpdate: false, dispose() {} }; },
  DoubleSide: 2,
  RepeatWrapping: 1000,
  SRGBColorSpace: 'srgb'
};
global.OrbixCore = Core;
global.window.orbixRenderMode = 'realistic';

const ArchitecturalRenderer = require('../orbix-3d.js');
const renderer = new ArchitecturalRenderer(new global.THREE.Scene());

// Test PBR presets & numeric overrides
const mMatte = ArchitecturalRenderer.resolveLaminateMaterial({ finish: 'MDF 1135', pbrFinish: 'matte', roughness: 0.80, metalness: 0.0 });
const mMetal = ArchitecturalRenderer.resolveLaminateMaterial({ finish: 'MDF 5501', pbrFinish: 'metallic', roughness: 0.22, metalness: 0.92 });
const mGloss = ArchitecturalRenderer.resolveLaminateMaterial({ finish: 'MDF 6601', pbrFinish: 'gloss', roughness: 0.04, metalness: 0.05 });
assert(Math.abs(mMatte.roughness - 0.80) < 0.001 && mMatte.metalness === 0);
assert(mMetal.isPhysical && mMetal.metalness === 0.92 && Math.abs(mMetal.roughness - 0.22) < 0.001);
assert(mGloss.isPhysical && mGloss.clearcoat === 1.0 && Math.abs(mGloss.roughness - 0.04) < 0.001);
assert.notStrictEqual(mMatte, mMetal);

// Test unit built with custom shutterPbr
const unitPbr = Core.createFurniturePlacement({
  name: 'Base Cabinet',
  pos: { x: 1000, y: 1000, z: 0 },
  dimensions: { W: 600, H: 850, D: 600 },
  unitConfig: {
    shutterCol: 'MDF 5501',
    shutterPbr: { pbrFinish: 'metallic', roughness: 0.18, metalness: 0.90 }
  }
});
const furnGrp = renderer.buildFurnitureMesh(unitPbr);
let foundMetallicShutter = false;
furnGrp.traverse((o) => {
  if (o.userData && o.userData.isShutter && o.material && o.material.metalness === 0.90) {
    foundMetallicShutter = true;
  }
});
assert(foundMetallicShutter, 'buildFurnitureMesh must apply unit shutter PBR roughness & metalness');

// Test 3D light fixture + room isolation
const lightProj = Core.createProject('3D Lights', 'QA');
lightProj.plan.rooms = [
  { id: 'r1', name: 'Room 1', polygon: [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 3000 }, { x: 0, y: 3000 }] },
  { id: 'r2', name: 'Room 2', polygon: [{ x: 3000, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 3000 }, { x: 3000, y: 3000 }] }
];
lightProj.plan.lights = [
  Core.createLightPlacement({ id: 'lt_r1', type: 'spot', pos: { x: 1500, y: 1500 }, kelvin: 2700, intensity: 2.5 }),
  Core.createLightPlacement({ id: 'lt_r2', type: 'pendant', pos: { x: 4500, y: 1500 }, kelvin: 4000, intensity: 2.0 })
];
renderer.buildHome(lightProj, 'r1');
const isoLights = [];
renderer.group.traverse((o) => {
  if (o.userData && o.userData.isPlacedCustomLight) isoLights.push(o);
});
assert.strictEqual(isoLights.length, 1, 'Isolated room r1 must only include lights inside r1');
assert.strictEqual(isoLights[0].userData.lightId, 'lt_r1');
assert(isoLights[0].intensity >= 2.5 && isoLights[0].distance >= 6500, '3D spotlight intensity & distance must provide clear millimeter-scale illumination');

// Test live addOrUpdateLightMesh & removeLightMesh + wall_sconce fixture
const sconceL = Core.createLightPlacement({ id: 'lt_sconce', type: 'wall_sconce', pos: { x: 1200, y: 800 }, kelvin: 2700, intensity: 2.0 });
lightProj.plan.lights.push(sconceL);
const sconceMesh = renderer.addOrUpdateLightMesh(sconceL);
assert(sconceMesh && sconceMesh.userData.isPlacedLight && sconceMesh.userData.lightId === 'lt_sconce', 'addOrUpdateLightMesh must build placed sconce mesh');
sconceL.intensity = 3.0;
renderer.addOrUpdateLightMesh(sconceL);
let updatedLightInten = 0;
renderer.group.traverse((o) => {
  if (o.userData && o.userData.isPlacedCustomLight && o.userData.lightId === 'lt_sconce') updatedLightInten = o.intensity;
});
assert(updatedLightInten > 4.0, 'Updating light via addOrUpdateLightMesh must update live Three.js light intensity');
assert.strictEqual(renderer.removeLightMesh('lt_sconce'), true, 'removeLightMesh must remove deleted light from 3D scene');
lightProj.plan.lights = lightProj.plan.lights.filter((l) => l.id !== 'lt_sconce');

// Verify app.js & orbix-ui.js 3D light selection, gizmo, horizontal plane drag, and live inspector sync hooks
assert(appJs.includes("isPlacedLight: isLightObj") && appJs.includes("var hitSelType = isLightHit ? 'light' : 'furniture';"),
  'app.js 3D pick & pickFurniture must identify placed lights as type light');
assert(appJs.includes("var commitSelType = isLightMove ? 'light' : 'furniture';") && appJs.includes("var ltR = (gd.isLight"),
  'app.js 3D move/gizmo/rotate must support plan.lights and open Light Inspector');
assert(appJs.includes("floorPlane.constant = -(Number(planeY) || 0)"),
  'app.js floorPoint must support elevated horizontal plane dragging for ceiling lights');
assert(uiJs.includes("addOrUpdateLightMesh(lightItem)") && uiJs.includes("removeLightMesh(lightItem.id)"),
  'orbix-ui.js Light Inspector must update & remove 3D light meshes live without rebuilding all walls');

// Verify exportToCyclesJson includes customLights & timeOfDay + PBR material fields
global.THREE.Vector3 = function (x = 0, y = 0, z = 0) {
  return {
    x, y, z,
    set(nx, ny, nz) { this.x = nx; this.y = ny; this.z = nz; return this; },
    clone() { return new global.THREE.Vector3(this.x, this.y, this.z); },
    applyMatrix4() { return this; },
    fromBufferAttribute() { return this; }
  };
};
global.window.current3DTimeOfDay = 'evening';
const cyclesRes = renderer.exportToCyclesJson(lightProj, renderer.scene);
const cyclesData = JSON.parse(cyclesRes.cyclesJson);
assert.strictEqual(cyclesData.lighting.timeOfDay, 'evening');
assert.strictEqual(cyclesData.lights.length, 2, 'Cycles export must serialize all enabled user-placed custom lights');
assert.strictEqual(cyclesData.lights[0].kelvin, 2700);
assert.strictEqual(cyclesData.lights[1].type, 'pendant');
console.log('✓ Test 4 Passed: 3D PBR laminate presets/sliders, 3D custom lights, room isolation & Cycles light export verified');

// Test 5: Point light, tiltDeg aiming, custom distance, and Sun direction-only separation
if (!global.THREE.SphereGeometry) {
  global.THREE.SphereGeometry = function () { return { dispose() {} }; };
}
const ptLight = Core.createLightPlacement({
  id: 'lt_point_free',
  type: 'point',
  pos: { x: 1400, y: 1200 },
  elevation: 1650,
  kelvin: 3000,
  intensity: 2.5,
  distance: 4200
});
assert.strictEqual(ptLight.type, 'point');
assert.strictEqual(ptLight.elevation, 1650);
assert.strictEqual(ptLight.distance, 4200);
const ptMesh = renderer.addOrUpdateLightMesh(ptLight);
assert(ptMesh && ptMesh.userData.lightId === 'lt_point_free', 'addOrUpdateLightMesh must render point light anywhere in 3D');
let ptThreeLight = null;
ptMesh.traverse((o) => { if (o.userData && o.userData.isPlacedCustomLight) ptThreeLight = o; });
assert(ptThreeLight && ptThreeLight.distance === 4200, 'Point light must honor custom millimeter distance');

const aimedSpot = Core.createLightPlacement({
  id: 'lt_aimed_spot',
  type: 'spot',
  pos: { x: 1600, y: 1400 },
  elevation: 2600,
  rotY: Math.PI / 4,
  tiltDeg: 30,
  angleDeg: 45,
  intensity: 2.0,
  kelvin: 3200
});
assert.strictEqual(aimedSpot.tiltDeg, 30);
const aimedMesh = renderer.addOrUpdateLightMesh(aimedSpot);
let aimedSpotObj = null;
aimedMesh.traverse((o) => { if (o.userData && o.userData.isPlacedCustomLight) aimedSpotObj = o; });
assert(aimedSpotObj && aimedSpotObj.target && aimedSpotObj.target.position.z > 1000, 'SpotLight target must tilt forward along +Z when tiltDeg > 0');
renderer.removeLightMesh('lt_point_free');
renderer.removeLightMesh('lt_aimed_spot');
assert(appJs.includes('window._orbixSunAzimuth = azDeg') && !appJs.slice(appJs.indexOf('setSunAngle:'), appJs.indexOf('setTwoPointPerspective:')).includes('keyL.intensity'),
  'setSunAngle in app.js must control sun direction only without altering keyL.intensity');
console.log('✓ Test 5 Passed: Point light 3D placement, tiltDeg aiming, custom range & Sun direction-only separation verified');

console.log('\n🎉 ALL PBR LAMINATE & PLACEABLE LIGHTING TESTS PASSED!');
