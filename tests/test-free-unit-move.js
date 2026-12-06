/**
 * Verification Suite: Free Unit Movement Anywhere (No Shift Required + Shift Wall-Unit Fix)
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('=== TEST SUITE: FREE UNIT MOVEMENT ANYWHERE (2D & 3D) ===\n');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const planJs = fs.readFileSync(path.join(__dirname, '../orbix-plan.js'), 'utf8');

// 1. Static verification of UI & free-move wiring in index.html + app.js
const uiJs = fs.readFileSync(path.join(__dirname, '../orbix-ui.js'), 'utf8');
assert(html.includes('id="camFreeMoveBtn"'), 'index.html must include Free Move toggle button in 3D toolbar');
assert(html.includes('🔓 Snap: Free'), 'index.html must default 2D snap button to Snap: Free');
assert(uiJs.includes("updateSnapButtonUI('free')") && uiJs.includes("self.editor.furnitureSnapMode = 'free'"), 'orbix-ui.js must initialize 2D snap mode to free by default');
assert(appJs.includes('var studioFreeMove = true;'), '3D studioFreeMove must default to true so no Shift is required');
assert(appJs.includes("if (studioCamMode === 'interact' && GL.pickFurniture)"), 'Direct 3D drag must only run in Move Unit (interact) mode so Rotate View & Move Centre never accidentally drag units');
assert(!/\n\s+setUnitOverlapVisual\(/.test(appJs.slice(appJs.indexOf('// Capture phase: Handle 3D Gizmo arrows'))), 'Pointer handlers must call GL.setUnitOverlapVisual (no bare ReferenceError)');
assert(appJs.includes('if (isFree) {') && appJs.includes("snappedType: 'free_placement'"), 'constrainAndSnap3DUnit must skip room clamping & wall snatch in Free Move');
assert(appJs.includes('list[i].roomId = matchedRoomId;'), 'commitMoved3DFurniture must dynamically update or clear roomId when moved freely across/outside rooms');
assert(planJs.includes('var isFreeMove2D = !!(e.shiftKey || e.altKey || self.forceFreePlacement || self.furnitureSnapMode === \'free\');'), '2D drag must allow 1mm precision when moving freely');
console.log('✓ Test 1 Passed: 3D Free Move toggle & unrestricted coordinates verified');

// 2. Runtime 2D test: Shift + mousedown on unit sitting flush on a wall MUST still grab unit!
const Core = require('../orbix-core.js');
global.window = {
  addEventListener: () => {},
  removeEventListener: () => {},
  toast: () => {}
};
const canvasListeners = {};
const mockCtx = new Proxy({ measureText: () => ({ width: 50 }) }, {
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

const project = Core.createProject('Free Move Test', 'QA');
// Wall running along y=0 (thickness 150 -> band spans y=[-75, +75])
project.plan.walls = [
  Core.createWall({ id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 150 })
];
// Unit placed flush on wall (back at y=75 -> center y=375, overlapping/touching wall edge near y=75)
const unit = Core.createFurniturePlacement({
  id: 'u_wall',
  name: 'Base Cabinet',
  pos: { x: 1000, y: 375, z: 0 },
  rotY: 0,
  dimensions: { W: 900, H: 850, D: 600 }
});
project.plan.furniture = [unit];
const editor = new PlanEditor({ appendChild: () => {}, style: {}, querySelector: () => null }, { project });
editor.zoom = 1;
editor.pan = { x: 0, y: 0 };

// Convert world point (1000, 75) — inside BOTH wall band AND unit polygon — into screen coordinates
const worldTarget = { x: 1000, y: 75 };
const sc = editor.worldToScreen(worldTarget);

assert(typeof canvasListeners.mousedown === 'function', 'PlanEditor must register mousedown listener');
canvasListeners.mousedown({ button: 0, clientX: sc.x, clientY: sc.y, shiftKey: true });

assert(editor.dragState && editor.dragState.type === 'move_furniture', 'Shift+mousedown on wall-flush unit must still initiate move_furniture drag (not blocked by wall band)');
assert.strictEqual(editor.dragState.furniture.id, 'u_wall');

// Simulate dragging to arbitrary exact 1mm spot (1237, 1613) with Free snap mode and NO Shift
editor.setFurnitureSnapMode('free');
const snapRes = editor.snapFurniture(unit, { x: 1237, y: 1613 }, 0);
assert.strictEqual(snapRes.type, 'free_placement');
assert.strictEqual(snapRes.pos.x, 1237);
assert.strictEqual(snapRes.pos.y, 1613);
console.log('✓ Test 2 Passed: 2D Shift+drag grabs wall-adjacent units cleanly & Free Placement preserves exact 1mm coordinates');

console.log('\n>>> ALL FREE UNIT MOVEMENT TESTS PASSED! <<<');
