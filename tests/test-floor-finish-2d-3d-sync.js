const assert = require('assert');
const fs = require('fs');
const Core = require('../orbix-core.js');
const Arch3D = require('../orbix-3d.js');

console.log('=== TEST SUITE: Floor Finish Persistence Across 2D <-> 3D Switch ===\n');

// Minimal THREE + DOM mocks for headless texture/material & buildRoomFloor verification
global.THREE = {
  Group: function () {
    this.children = [];
    this.name = '';
    this.userData = {};
    this.position = { set: (x, y, z) => { this.position.x = x; this.position.y = y; this.position.z = z; }, x: 0, y: 0, z: 0 };
    this.rotation = { set: (x, y, z) => { this.rotation.x = x; this.rotation.y = y; this.rotation.z = z; }, x: 0, y: 0, z: 0 };
    this.add = function (c) { this.children.push(c); };
    this.traverse = function (fn) {
      fn(this);
      this.children.forEach(c => { if (c.traverse) c.traverse(fn); else fn(c); });
    };
  },
  Mesh: function (geo, mat) {
    this.geometry = geo;
    this.material = mat;
    this.position = { set: (x, y, z) => { this.position.x = x; this.position.y = y; this.position.z = z; }, x: 0, y: 0, z: 0 };
    this.rotation = { set: (x, y, z) => { this.rotation.x = x; this.rotation.y = y; this.rotation.z = z; }, x: 0, y: 0, z: 0 };
    this.userData = {};
  },
  BoxGeometry: function (w, h, d) { this.w = w; this.h = h; this.d = d; },
  Shape: function () {
    this.curves = [];
    this.holes = [];
    this.moveTo = function (x, y) { this.curves.push({ op: 'move', x, y }); };
    this.lineTo = function (x, y) { this.curves.push({ op: 'line', x, y }); };
    this.closePath = function () { this.closed = true; };
  },
  Path: function () {
    this.curves = [];
    this.moveTo = function (x, y) { this.curves.push({ op: 'move', x, y }); };
    this.lineTo = function (x, y) { this.curves.push({ op: 'line', x, y }); };
    this.closePath = function () { this.closed = true; };
  },
  ShapeGeometry: function (shape) {
    this.shape = shape;
    this.attributes = {
      position: { count: 3, getX: () => 0, getY: () => 0, getZ: () => 0 },
      uv: { count: 3, setXY: () => {}, needsUpdate: false }
    };
    this.computeVertexNormals = function () {};
  },
  ExtrudeGeometry: function (shape) {
    return new global.THREE.ShapeGeometry(shape);
  },
  MeshStandardMaterial: function (opts) { Object.assign(this, opts); },
  MeshPhysicalMaterial: function (opts) { Object.assign(this, opts); },
  Texture: function (img) { this.image = img; this.repeat = { set: () => {} }; },
  CanvasTexture: function (c) { this.image = c; this.repeat = { set: () => {} }; },
  RepeatWrapping: 1000,
  sRGBEncoding: 3001,
  DoubleSide: 2,
  FrontSide: 0
};

let canvasOps = [];
global.document = {
  createElement: function (tag) {
    if (tag === 'canvas') {
      return {
        width: 512,
        height: 512,
        getContext: function () {
          return {
            fillStyle: '',
            strokeStyle: '',
            lineWidth: 1,
            fillRect: function () { canvasOps.push('fillRect:' + this.fillStyle); },
            strokeRect: function () { canvasOps.push('strokeRect'); },
            beginPath: function () {},
            moveTo: function () {},
            lineTo: function () {},
            bezierCurveTo: function () {},
            stroke: function () {},
            createLinearGradient: function () { return { addColorStop: function () {} }; },
            createRadialGradient: function () { return { addColorStop: function () {} }; }
          };
        }
      };
    }
    return {};
  }
};
global.window = { orbixRenderMode: 'design' };
global.Image = function () { this.src = ''; };

// [TEST 1] Core.detectRooms preserves selected floorFinish when rooms are split, redrawn, or temporarily opened
const proj = Core.createProject('Floor Sync Test');
const w1 = Core.createWall({ start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 150 });
const w2 = Core.createWall({ start: { x: 4000, y: 0 }, end: { x: 4000, y: 4000 }, thickness: 150 });
const w3 = Core.createWall({ start: { x: 4000, y: 4000 }, end: { x: 0, y: 4000 }, thickness: 150 });
const w4 = Core.createWall({ start: { x: 0, y: 4000 }, end: { x: 0, y: 0 }, thickness: 150 });
proj.plan.walls = [w1, w2, w3, w4];
Core.detectRooms(proj);
assert.strictEqual(proj.plan.rooms.length, 1, 'Initial closed rectangle detects 1 room');

// Simulate user picking tile_2 in 3D Studio
proj.plan.floorFinish = 'tile_2';
proj.plan.rooms[0].floorFinish = 'tile_2';

// Split room with a divider in 2D -> newly detected room must inherit tile_2
const divW = Core.createWall({ start: { x: 2000, y: 0 }, end: { x: 2000, y: 4000 }, thickness: 100, isDivider: true });
proj.plan.walls.push(divW);
Core.detectRooms(proj);
assert.strictEqual(proj.plan.rooms.length, 2, 'Splitting with divider detects 2 rooms');
proj.plan.rooms.forEach(rm => {
  assert.strictEqual(rm.floorFinish, 'tile_2', 'Split rooms must preserve tile_2 instead of resetting');
});

// Temporarily delete a wall so walls < 3, then re-close -> floorFinish must survive!
proj.plan.floorFinish = ''; // even if only rooms[0].floorFinish had been set before deleting wall
proj.plan.rooms[0].floorFinish = 'wooden';
proj.plan.rooms[1].floorFinish = 'wooden';
proj.plan.walls = [w1, w2];
Core.detectRooms(proj);
assert.strictEqual(proj.plan.rooms.length, 0, 'Open walls temporarily have 0 rooms');
assert.strictEqual(proj.plan.floorFinish, 'wooden', 'detectRooms must snapshot custom room floorFinish before clearing rooms');
proj.plan.walls = [w1, w2, w3, w4];
Core.detectRooms(proj);
assert.strictEqual(proj.plan.rooms[0].floorFinish, 'wooden', 'Re-closed room must restore wooden instead of vitrified_tile');
console.log('✓ Test 1 Passed: Core.detectRooms preserves selected floorFinish across splits & wall re-closures');

// [TEST 2] Arch3D.normalizeFloorFinish & buildRoomFloor handle vitrified_tile + legacy aliases
assert.strictEqual(Arch3D.normalizeFloorFinish('vitrified_tile'), '', 'vitrified_tile normalized as unset default');
assert.strictEqual(Arch3D.normalizeFloorFinish('wood'), 'wooden');
assert.strictEqual(Arch3D.normalizeFloorFinish('marble'), 'white_tile');
assert.strictEqual(Arch3D.normalizeFloorFinish('tile'), 'square_tile');
assert.strictEqual(Arch3D.normalizeFloorFinish('concrete'), 'grey_tile');
assert.strictEqual(Arch3D.normalizeFloorFinish('floor_tile_3'), 'tile_3');

const scene = new THREE.Group();
const ar = new Arch3D(scene);
ar.setFloorMaterial('grey_tile');

const vitrifiedRoom = {
  id: 'rm_vit',
  name: 'Living Room',
  type: 'living',
  floorFinish: 'vitrified_tile',
  polygon: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 4000 }, { x: 0, y: 4000 }]
};
const vitMesh = ar.buildRoomFloor(vitrifiedRoom, [vitrifiedRoom]);
assert.strictEqual(vitMesh.userData.floorFinish, 'grey_tile', 'Room with default vitrified_tile must inherit selectedFloorType grey_tile');

const tile3Room = {
  id: 'rm_t3',
  name: 'Kitchen',
  type: 'kitchen',
  floorFinish: 'floor_tile_3',
  polygon: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 4000 }, { x: 0, y: 4000 }]
};
const t3Mesh = ar.buildRoomFloor(tile3Room, [tile3Room]);
assert.strictEqual(t3Mesh.userData.floorFinish, 'tile_3', 'floor_tile_3 normalizes to tile_3');
console.log('✓ Test 2 Passed: normalizeFloorFinish & buildRoomFloor respect selectedFloorType and aliases');

// [TEST 3] Procedural fallback for tile_3 draws planks + upgrades once ORBIX_FLOOR_TEXTURES loads
delete Arch3D._floorTextures.tile_3;
delete Arch3D._floorMatCache.tile_3_d;
canvasOps = [];
const preMat = ar.createFloorMaterial('tile_3');
assert.ok(preMat.map && preMat.map._isProceduralFallback, 'Pre-load tile_3 builds procedural plank fallback');
assert.ok(canvasOps.length > 0, 'tile_3 procedural fallback draws onto canvas (not blank)');

global.window.ORBIX_FLOOR_TEXTURES = { tile_3: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' };
const postMat = ar.createFloorMaterial('tile_3');
assert.ok(postMat.map && !postMat.map._isProceduralFallback, 'Cached material & texture must upgrade to photo texture when ORBIX_FLOOR_TEXTURES loads');
console.log('✓ Test 3 Passed: tile_3 fallback renders planks and upgrades seamlessly after lazy texture load');

// [TEST 4] UI & View Switch Sync Checks
const uiSrc = fs.readFileSync('orbix-ui.js', 'utf8');
const appSrc = fs.readFileSync('app.js', 'utf8');
assert.ok(uiSrc.includes('syncFloorFinishUI: function'), 'orbix-ui.js must define syncFloorFinishUI');
assert.ok(uiSrc.includes('resolveActiveFloorFinish: function'), 'orbix-ui.js must define resolveActiveFloorFinish');
assert.ok(uiSrc.includes('<option value="wooden"'), '2D Room Inspector uses canonical wooden key');
assert.ok(uiSrc.includes('<option value="grey_tile"'), '2D Room Inspector uses canonical grey_tile key');
assert.ok(uiSrc.includes("activePlan.floorFinish = floorType"), '#floorFinishGroup persists plan-level floorFinish');
assert.ok(appSrc.includes('window.OrbixUI.syncFloorFinishUI()'), 'setView("design") syncs floor finish UI on 2D -> 3D switch');
console.log('✓ Test 4 Passed: orbix-ui.js & app.js sync floor finish state across 2D <-> 3D transitions');

console.log('\n>>> ALL FLOOR FINISH 2D <-> 3D SYNC TESTS PASSED! <<<');
