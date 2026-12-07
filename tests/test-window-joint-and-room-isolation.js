/**
 * Verification Suite:
 * 1. 2D unit placement near windows and at L/T/collinear wall joints (Snap: Free & Auto)
 * 2. 3D isolated room showing strictly that room's 4 enclosing perimeter walls (even with merged multi-room walls & multi-floor)
 */
const assert = require('assert');
const Core = require('../orbix-core.js');

console.log('=== TEST SUITE: WINDOW / WALL-JOINT PLACEMENT & 3D 4-WALL ROOM ISOLATION ===\n');

// Setup lightweight DOM/canvas globals for orbix-plan.js
global.window = {
  addEventListener: () => {},
  removeEventListener: () => {},
  toast: () => {}
};
const gradStub = () => ({ addColorStop: () => {} });
const mockCtx = new Proxy({
  measureText: () => ({ width: 50 }),
  createLinearGradient: gradStub,
  createRadialGradient: gradStub,
  createImageData: (w, h) => ({ data: new Uint8ClampedArray((w || 1) * (h || 1) * 4) }),
  getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray((w || 1) * (h || 1) * 4) })
}, {
  get: (t, p) => (p in t ? t[p] : () => {}),
  set: () => true
});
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

// ─── PART 1: Window & Wall-Joint Placement in 2D ──────────────────────────────
{
  const proj = Core.createProject('Joints & Windows', 'QA');
  proj.plan.walls = [
    Core.createWall({ id: 'wN', start: { x: 0, y: 0 }, end: { x: 6000, y: 0 }, thickness: 150 }),
    Core.createWall({ id: 'wW', start: { x: 0, y: 0 }, end: { x: 0, y: 3000 }, thickness: 150 }),
    Core.createWall({ id: 'wMid', start: { x: 3000, y: 0 }, end: { x: 3000, y: 3000 }, thickness: 150 }),
    Core.createWall({ id: 'wE', start: { x: 6000, y: 0 }, end: { x: 6000, y: 3000 }, thickness: 150 }),
    Core.createWall({ id: 'wS1', start: { x: 0, y: 3000 }, end: { x: 1500, y: 3000 }, thickness: 150 }),
    Core.createWall({ id: 'wS2', start: { x: 1500, y: 3000 }, end: { x: 3000, y: 3000 }, thickness: 150 })
  ];
  proj.plan.rooms = [
    {
      id: 'r1', name: 'Room 1',
      polygon: [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 3000 }, { x: 0, y: 3000 }]
    },
    {
      id: 'r2', name: 'Room 2',
      polygon: [{ x: 3000, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 3000 }, { x: 3000, y: 3000 }]
    }
  ];
  proj.plan.openings = [
    Core.createOpening({ id: 'win1', wallId: 'wN', type: 'window', offset: 1800, width: 1000, height: 1200, sillHeight: 900 })
  ];

  const editor = new PlanEditor({ appendChild: () => {}, style: {}, querySelector: () => null }, { project: proj });
  const baseUnit = { id: 'b60', name: 'Base Unit 600', category: 'kitchen_base', dimensions: { W: 600, H: 850, D: 600 } };
  const wallUnit = { id: 'w60', name: 'Wall Unit 600', category: 'kitchen_wall', dimensions: { W: 600, H: 600, D: 350 }, elevation: 1500 };

  // 1a. Snap: Free near window must NOT jump 120mm to window frame (win1 is 1300..2300, flushLeft would be 1000)
  editor.setFurnitureSnapMode('free');
  const nearWinFree = editor.snapFurniture(wallUnit, { x: 920, y: 10 }, 0);
  assert.strictEqual(nearWinFree.type, 'wall_snap');
  assert(Math.abs(nearWinFree.pos.x - 920) < 1, 'Expected wall unit in Snap: Free to stay at x=920 near window (got ' + nearWinFree.pos.x + ')');

  // 1b. Snap: Auto base unit near window center (within 100mm, beyond 45mm) must NOT yank to opCenter
  editor.setFurnitureSnapMode('auto');
  const nearWinBaseAuto = editor.snapFurniture(baseUnit, { x: 1700, y: 20 }, 0);
  assert(Math.abs(nearWinBaseAuto.pos.x - 1700) < 1, 'Expected base unit at x=1700 under window not to be yanked 100mm to center (got ' + nearWinBaseAuto.pos.x + ')');

  // 1c. L-corner placement at (0,0) joint: unit stays flush INSIDE wW inner face (x >= 75 + 300 = 375) and faces inside room (y = 75 + 300 = 375)
  for (const mode of ['free', 'auto']) {
    editor.setFurnitureSnapMode(mode);
    const lCornerRes = editor.snapFurniture(baseUnit, { x: 100, y: 10 }, 0);
    assert.strictEqual(lCornerRes.type, 'wall_snap');
    assert(Math.abs(lCornerRes.pos.x - 375) < 1, '[' + mode + '] L-corner unit must stop at perp wall inner face x=375 (got ' + lCornerRes.pos.x + ')');
    assert(lCornerRes.pos.y > 300, '[' + mode + '] L-corner unit must face inward y>0 into Room 1 (got y=' + lCornerRes.pos.y + ')');
  }

  // 1d. T-junction wall joint at wMid (x=3000): Room 1 stays left of wMid (x <= 2625), Room 2 stays right of wMid (x >= 3375)
  for (const mode of ['free', 'auto']) {
    editor.setFurnitureSnapMode(mode);
    const tLeft = editor.snapFurniture(baseUnit, { x: 2860, y: 10 }, 0);
    assert(Math.abs(tLeft.pos.x - 2625) < 1, '[' + mode + '] T-junction Room 1 side must align flush to wMid left face x=2625 (got ' + tLeft.pos.x + ')');
    const tRight = editor.snapFurniture(baseUnit, { x: 3140, y: 10 }, 0);
    assert(Math.abs(tRight.pos.x - 3375) < 1, '[' + mode + '] T-junction Room 2 side must align flush to wMid right face x=3375 (got ' + tRight.pos.x + ')');
  }

  // 1e. Collinear split-wall joint at (1500, 3000) between wS1 & wS2 (no perp wall): unit places cleanly centered across x=1500
  editor.setFurnitureSnapMode('free');
  const colRes = editor.snapFurniture(baseUnit, { x: 1500, y: 2990 }, 0);
  assert(Math.abs(colRes.pos.x - 1500) < 1, 'Unit across collinear split-wall joint must not bounce away from x=1500 (got ' + colRes.pos.x + ')');

  // 1f. Placing a unit next to an existing wall-mounted unit in Snap: Free (push out of overlap + kiss flush)
  proj.plan.furniture.push(Core.createFurniturePlacement({
    id: 'placed_top_1',
    name: 'Existing Top Unit',
    category: 'kitchen_base',
    pos: { x: 675, y: 375, z: 0 },
    rotY: 0,
    dimensions: { W: 600, H: 850, D: 600 }
  }));
  editor.setFurnitureSnapMode('free');
  const nextOnWallOverlap = editor.snapFurniture(baseUnit, { x: 1120, y: 15 }, 0);
  assert.strictEqual(nextOnWallOverlap.type, 'wall_snap');
  assert(Math.abs(nextOnWallOverlap.pos.x - 1275) < 1, 'Placing next to existing unit on wall in Free mode must flush-align right next to it at x=1275 (got ' + nextOnWallOverlap.pos.x + ')');

  // 1g. Placing a new unrotated catalog unit next to a rotated unit on West wall & South-facing island in Snap: Free & Auto
  proj.plan.furniture.push(Core.createFurniturePlacement({
    id: 'placed_west_1',
    name: 'Existing West Unit',
    category: 'kitchen_base',
    pos: { x: 375, y: 1200, z: 0 },
    rotY: -Math.PI / 2,
    dimensions: { W: 600, H: 850, D: 600 }
  }));
  proj.plan.furniture.push(Core.createFurniturePlacement({
    id: 'placed_south_island',
    name: 'Existing Rotated Island',
    category: 'kitchen_base',
    pos: { x: 1800, y: 1800, z: 0 },
    rotY: Math.PI,
    dimensions: { W: 600, H: 850, D: 600 }
  }));
  for (const mode of ['free', 'auto']) {
    editor.setFurnitureSnapMode(mode);
    const rotWallNext = editor.snapFurniture(baseUnit, { x: 385, y: 1810 }, 0);
    assert(Math.abs(rotWallNext.pos.x - 375) < 1 && Math.abs(rotWallNext.pos.y - 1800) < 1,
      '[' + mode + '] Near wall + rotated West unit must flush-align to (375, 1800) (got ' + JSON.stringify(rotWallNext.pos) + ')');
    const rotIslandNext = editor.snapFurniture(baseUnit, { x: 1205, y: 1810 }, 0);
    assert.strictEqual(rotIslandNext.type, 'unit_joint', '[' + mode + '] Placing new unrotated unit next to 180-deg rotated unit must joint side-by-side');
    assert(Math.abs(rotIslandNext.pos.x - 1200) < 1 && Math.abs(rotIslandNext.pos.y - 1800) < 1,
      '[' + mode + '] Expected (1200, 1800) next to rotated island unit (got ' + JSON.stringify(rotIslandNext.pos) + ')');
  }

  console.log('✓ Test 1 Passed: Windows, L/T/Collinear wall-joints & adjacent unit placement behave accurately in Free & Auto modes');
}

// ─── PART 2: 3D Isolated Room Shows Strictly Its 4 Walls ──────────────────────
{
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
    }
    add(c) {
      if (c) { c.parent = this; this.children.push(c); }
      return this;
    }
    remove(c) {
      this.children = this.children.filter(x => x !== c);
      if (c) c.parent = null;
      return this;
    }
    traverse(fn) {
      fn(this);
      for (const ch of this.children) ch.traverse(fn);
    }
  }
  class Mesh extends Obj3D {
    constructor(geo, mat) { super(); this.geometry = geo || { dispose() {} }; this.material = mat || {}; }
  }
  const NoopGeo = function () { return { dispose() {}, rotateX() {}, rotateY() {}, translate() {}, computeBoundingBox() {} }; };
  global.THREE = {
    Group: Obj3D,
    Mesh,
    Scene: Obj3D,
    BoxGeometry: NoopGeo,
    PlaneGeometry: NoopGeo,
    CylinderGeometry: NoopGeo,
    ExtrudeGeometry: NoopGeo,
    Shape: function () { return { moveTo() {}, lineTo() {}, closePath() {}, holes: [] }; },
    Path: function () { return { moveTo() {}, lineTo() {}, closePath() {} }; },
    MeshStandardMaterial: function (o) { return Object.assign({ clone() { return Object.assign({}, this); }, dispose() {} }, o); },
    MeshPhysicalMaterial: function (o) { return Object.assign({ clone() { return Object.assign({}, this); }, dispose() {} }, o); },
    CanvasTexture: function () { return { wrapS: 0, wrapT: 0, repeat: { set() {} }, needsUpdate: false, dispose() {} }; },
    PointLight: function () { const o = new Obj3D(); o.position = makeVec3(); return o; },
    DoubleSide: 2,
    RepeatWrapping: 1000,
    SRGBColorSpace: 'srgb'
  };
  global.OrbixCore = Core;

  const ArchitecturalRenderer = require('../orbix-3d.js');
  const scene = new global.THREE.Scene();
  const renderer = new ArchitecturalRenderer(scene);
  // Stub furniture/stair builders since Part 2 isolates architecture & wall slicing
  renderer.buildWallWithCutouts = function (wall, wallOps) {
    const g = new global.THREE.Group();
    g.name = 'Wall_' + wall.id;
    g.userData = { isWall: true, wallId: wall.id, start: wall.start, end: wall.end, wall, wallOps };
    return g;
  };
  renderer.buildRoomFloor = function (room) {
    const g = new global.THREE.Group();
    g.userData = { isFloor: true, roomId: room.id };
    return g;
  };
  renderer.buildRoomInteriorLighting = function () { return null; };
  renderer.buildStaircaseMesh = function (st) {
    const g = new global.THREE.Group();
    g.userData = { isStaircase: true, stairId: st.id };
    return g;
  };
  renderer.buildFurnitureMesh = function (f) {
    const g = new global.THREE.Group();
    g.userData = { isFurnitureGroup: true, furnitureId: f.id };
    return g;
  };

  // Two adjacent rooms sharing a single merged 7000mm north wall (`midW = 3500`, OUTSIDE room1!)
  // plus multi-floor extra room and a divider & stair outside room1.
  const multiProj = Core.createProject('MultiRoom', 'QA');
  multiProj.plan.floors = [
    { id: 'ground', name: 'Ground Floor', level: 0, elevation: 0, isDefault: true },
    { id: 'first', name: 'First Floor', level: 1, elevation: 2800 }
  ];
  multiProj.plan.activeFloor = 'ground';
  multiProj.plan.walls = [
    Core.createWall({ id: 'wNorthMerged', start: { x: 0, y: 0 }, end: { x: 7000, y: 0 }, thickness: 150 }),
    Core.createWall({ id: 'wSouthMerged', start: { x: 0, y: 3000 }, end: { x: 7000, y: 3000 }, thickness: 150 }),
    Core.createWall({ id: 'wWest', start: { x: 0, y: 0 }, end: { x: 0, y: 3000 }, thickness: 150 }),
    Core.createWall({ id: 'wDiv', start: { x: 3000, y: 0 }, end: { x: 3000, y: 3000 }, thickness: 150 }),
    Core.createWall({ id: 'wEast', start: { x: 7000, y: 0 }, end: { x: 7000, y: 3000 }, thickness: 150 }),
    Core.createWall({ id: 'wIslandDiv', start: { x: 5000, y: 1200 }, end: { x: 6000, y: 1200 }, thickness: 100, isDivider: true })
  ];
  multiProj.plan.rooms = [
    { id: 'room1', name: 'Bedroom', polygon: [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 3000 }, { x: 0, y: 3000 }] },
    { id: 'room2', name: 'Living', polygon: [{ x: 3000, y: 0 }, { x: 7000, y: 0 }, { x: 7000, y: 3000 }, { x: 3000, y: 3000 }] }
  ];
  multiProj.plan.openings = [
    Core.createOpening({ id: 'doorR1', wallId: 'wNorthMerged', type: 'door', offset: 1200, width: 900, height: 2100 }),
    Core.createOpening({ id: 'winR2', wallId: 'wNorthMerged', type: 'window', offset: 5200, width: 1200, height: 1200, sillHeight: 900 })
  ];
  multiProj.plan.stairs = [
    { id: 'st1', pos: { x: 5500, y: 1500 }, width: 900 }
  ];
  multiProj.plan.floorsData = {
    first: {
      walls: [Core.createWall({ id: 'wUpper', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 150 })],
      openings: [],
      rooms: [{ id: 'roomUp', name: 'Upper Room', polygon: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 4000 }, { x: 0, y: 4000 }] }],
      furniture: [],
      stairs: []
    }
  };

  // Isolate room1 (3000x3000 Bedroom): must have ONLY ground floor, strictly 4 walls clipped to 3000mm, no stairs, only doorR1!
  renderer.viewFloorMode = 'all';
  renderer.buildHome(multiProj, 'room1');
  const floorGroups = renderer.group.children;
  assert.strictEqual(floorGroups.length, 1, 'Multi-floor project must only build the floor containing isolated room1');

  const r1Walls = [];
  const r1Stairs = [];
  renderer.group.traverse((obj) => {
    if (obj.userData && obj.userData.isWall) r1Walls.push(obj.userData);
    if (obj.userData && obj.userData.isStaircase) r1Stairs.push(obj.userData);
  });
  assert.strictEqual(r1Walls.length, 4, 'Isolated room1 must show strictly 4 perimeter walls (got ' + r1Walls.length + ')');
  assert.strictEqual(r1Stairs.length, 0, 'Staircase outside room1 must not appear when isolating room1');
  r1Walls.forEach((wu) => {
    const len = Math.hypot(wu.end.x - wu.start.x, wu.end.y - wu.start.y);
    assert(Math.abs(len - 3000) < 2, 'Each wall of 3000x3000 room1 must be clipped to 3000mm (got ' + len + 'mm)');
    if (Math.abs(wu.start.y) < 1 && Math.abs(wu.end.y) < 1) {
      assert.strictEqual(wu.wallOps.length, 1, 'Clipped north wall of room1 must keep only doorR1');
      assert.strictEqual(wu.wallOps[0].id, 'doorR1');
      assert.strictEqual(wu.wallOps[0].offset, 1200);
    }
  });

  // Isolate room2 (4000x3000 Living): must clip north/south merged walls to [3000..7000], rebase winR2 offset to 2200, keep stair!
  renderer.buildHome(multiProj, 'room2');
  const r2Walls = [];
  const r2Stairs = [];
  renderer.group.traverse((obj) => {
    if (obj.userData && obj.userData.isWall) r2Walls.push(obj.userData);
    if (obj.userData && obj.userData.isStaircase) r2Stairs.push(obj.userData);
  });
  assert.strictEqual(r2Walls.length, 4, 'Isolated room2 must show strictly 4 perimeter walls (got ' + r2Walls.length + ')');
  assert.strictEqual(r2Stairs.length, 1, 'Staircase inside room2 must appear when isolating room2');
  const r2North = r2Walls.find((wu) => Math.abs(wu.start.y) < 1 && Math.abs(wu.end.y) < 1);
  assert(r2North, 'room2 must include north clipped wall');
  assert.strictEqual(Math.round(Math.hypot(r2North.end.x - r2North.start.x, r2North.end.y - r2North.start.y)), 4000);
  assert.strictEqual(r2North.wallOps.length, 1);
  assert.strictEqual(r2North.wallOps[0].id, 'winR2');
  assert.strictEqual(r2North.wallOps[0].offset, 2200);

  console.log('✓ Test 2 Passed: 3D isolated room shows strictly its 4 perimeter walls (clipped across merged multi-room walls, with rebased openings & single-floor isolation)');
}

// ─── PART 3: Auto Wall Cutaway Closest-Blocking & Pitch Behavior ──────────────
{
  const fs = require('fs');
  const path = require('path');
  const appSrc = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
  assert(appSrc.includes('if (t >= 0.002 && t <= 0.98'), 'testRayWallIntersection must catch close-up walls (t >= 0.002)');
  assert(appSrc.includes('var isOverheadTop = (cam.pitch <= -58);'), 'Auto wall cut must keep front walls cut at steep Iso angles and only skip steep overhead Top View');
  assert(appSrc.includes('hitDist < bestDist || (Math.abs(hitDist - bestDist) < 120 && bonus > bestRayBonus)'),
    'Auto wall cut must prioritize closest obstructing wall over distant back walls');
  assert(appSrc.includes('Object.prototype.hasOwnProperty.call(wallVisibility, fMesh.userData.wallId)'),
    'Auto wall cut must re-resolve stale unit wallIds when room isolation clips walls');
  console.log('✓ Test 3 Passed: Auto wall cutaway handles close-up walls, steep Iso pitch, closest-wall priority & stale isolated wallIds');
}

console.log('\n🎉 ALL WINDOW, WALL-JOINT & 3D 4-WALL ROOM ISOLATION TESTS PASSED!');
