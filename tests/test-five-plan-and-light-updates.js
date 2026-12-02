const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('=== TEST SUITE: 5 PLAN & LIGHTING UPDATES ===\n');

// ─── Setup DOM & Canvas Mocks ────────────────────────────────────────────────
const windowListeners = {};
const canvasListeners = {};
const clickedBtns = [];
let viewDesignIsOn = false;
const docButtons = {
  planDimensionBtn: { id: 'planDimensionBtn', click: () => { clickedBtns.push('planDimensionBtn'); editor.setTool('dimension'); } },
  planDadoBtn: { id: 'planDadoBtn', click: () => { clickedBtns.push('planDadoBtn'); editor.setTool('dado'); } },
  planStairBtn: { id: 'planStairBtn', click: () => { clickedBtns.push('planStairBtn'); editor.setTool('stair'); } },
  'view-design': { classList: { contains: (c) => (c === 'is-on' ? viewDesignIsOn : false) } }
};

const mockCtx = new Proxy({
  measureText: () => ({ width: 50 })
}, {
  get: (target, prop) => (prop in target ? target[prop] : () => {}),
  set: () => true
});

global.window = {
  toastMsgs: [],
  toast: (msg) => { global.window.toastMsgs.push(msg); },
  showToast: (msg) => { global.window.toastMsgs.push(msg); },
  addEventListener: (ev, fn) => {
    windowListeners[ev] = windowListeners[ev] || [];
    windowListeners[ev].push(fn);
  },
  removeEventListener: () => {}
};

global.document = {
  createElement: () => ({
    getContext: () => mockCtx,
    style: {},
    addEventListener: (ev, fn) => {
      canvasListeners[ev] = canvasListeners[ev] || [];
      canvasListeners[ev].push(fn);
    },
    removeEventListener: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 800 }),
    setAttribute: () => {},
    getAttribute: () => '',
    appendChild: () => {},
    remove: () => {},
    querySelectorAll: () => [],
    querySelector: () => null,
    width: 1000,
    height: 800
  }),
  getElementById: (id) => docButtons[id] || null,
  querySelectorAll: () => [],
  querySelector: () => null,
  addEventListener: () => {}
};

const mockContainer = {
  style: {},
  appendChild: () => {},
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  removeEventListener: () => {},
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 800 }),
  clientWidth: 1000,
  clientHeight: 800
};

const Core = require('../orbix-core.js');
const PlanEditor = require('../orbix-plan.js');

const project = Core.createProject('Five Updates Test', 'QA');
const editor = new PlanEditor(mockContainer, { project });

function fireWindowKey(key, extra) {
  let defaultPrevented = false;
  const ev = Object.assign({
    key,
    code: key === ' ' ? 'Space' : key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    target: { tagName: 'BODY' },
    preventDefault: () => { defaultPrevented = true; },
    stopImmediatePropagation: () => {}
  }, extra || {});
  (windowListeners.keydown || []).forEach((fn) => fn(ev));
  return { ev, defaultPrevented };
}

function fireCanvasEvent(type, screenX, screenY, extra) {
  const ev = Object.assign({
    clientX: screenX,
    clientY: screenY,
    button: 0,
    buttons: type === 'mouseup' ? 0 : 1,
    shiftKey: false,
    ctrlKey: false,
    altKey: false,
    preventDefault: () => {}
  }, extra || {});
  (canvasListeners[type] || []).forEach((fn) => fn(ev));
  if (type === 'mouseup') {
    (windowListeners.mouseup || []).forEach((fn) => fn(ev));
  } else if (type === 'mousemove') {
    (windowListeners.mousemove || []).forEach((fn) => fn(ev));
  }
}

// ─── TEST 1: Sunlight & Spotlight Default 0 (Manually all time 0) ─────────────
console.log('[Test 1] Sunlight & Spotlight Default 0 Verification');
const indexHtml = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const orbix3dJs = fs.readFileSync(path.join(__dirname, '../orbix-3d.js'), 'utf8');
const appJs = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const orbixUiJs = fs.readFileSync(path.join(__dirname, '../orbix-ui.js'), 'utf8');

assert(indexHtml.includes('id="sunlightSlider" min="0" max="3" step="0.1" value="0"'), 'Sunlight slider HTML must default to 0');
assert(indexHtml.includes('id="spotlightSlider" min="0" max="3" step="0.1" value="0"'), 'Spotlight slider HTML must default to 0');
assert(!orbix3dJs.includes('window.spotlightIntensity !== undefined) ? parseFloat(window.spotlightIntensity) : 1.0'), 'orbix-3d must fallback spotlightIntensity to 0, not 1.0');
assert(orbix3dJs.includes('window.spotlightIntensity !== undefined) ? parseFloat(window.spotlightIntensity) : 0'), 'orbix-3d must fallback spotlightIntensity to 0');
assert(appJs.includes('var sunIntensity = (window.sunlightIntensity !== undefined && isFinite(parseFloat(window.sunlightIntensity))) ? parseFloat(window.sunlightIntensity) : 0;'), 'setTimeOfDay must preserve manual/0 sunIntensity');
assert(appJs.includes('var spotIntensity = (window.spotlightIntensity !== undefined && isFinite(parseFloat(window.spotlightIntensity))) ? parseFloat(window.spotlightIntensity) : 0;'), 'setTimeOfDay must preserve manual/0 spotIntensity');
assert(orbixUiJs.includes('if (window.sunlightIntensity === undefined) window.sunlightIntensity = 0;'), 'orbix-ui must init sunlightIntensity to 0');
assert(orbixUiJs.includes('if (window.spotlightIntensity === undefined) window.spotlightIntensity = 0;'), 'orbix-ui must init spotlightIntensity to 0');
console.log('✓ Test 1 PASSED: Sunlight & Spotlight default to 0 across HTML, UI, 3D lights, and time-of-day presets.\n');

// ─── TEST 2: Spacebar Wall Adjustment (Middle / Upper / Lower) ───────────────
console.log('[Test 2] Spacebar Wall Alignment During 2D Wall Creation');
editor.setTool('wall');
editor.wallPreset = { thickness: 200, height: 2800 };
assert.strictEqual(editor.wallAlignMode, 'center', 'Initial wallAlignMode must be center');

// Cycle center -> upper -> lower -> center via Spacebar
let k1 = fireWindowKey(' ', { code: 'Space' });
assert.strictEqual(k1.defaultPrevented, true, 'Spacebar in wall mode should prevent default');
assert.strictEqual(!!editor.isSpaceDown, false, 'Spacebar in wall mode must NOT enter pan mode');
assert.strictEqual(editor.wallAlignMode, 'upper', 'First Spacebar switches to upper');

// Draw horizontal wall in UPPER mode from (0,0) to (3000,0)
editor.handleWallMouseDown({ x: 0, y: 0 });
editor.handleWallMouseDown({ x: 3000, y: 0 });
const wUpper = editor.project.plan.walls[editor.project.plan.walls.length - 1];
assert.strictEqual(wUpper.start.y, -100, 'Upper horizontal wall (t=200) must shift upward by -100mm');
assert.strictEqual(wUpper.end.y, -100, 'Upper horizontal wall end must shift upward by -100mm');

// Cycle upper -> lower while chain is active!
fireWindowKey(' ', { code: 'Space' });
assert.strictEqual(editor.wallAlignMode, 'lower', 'Second Spacebar switches to lower mid-chain');
// Draw vertical wall from (3000,0) to (3000,2000) in LOWER mode (canonical +X shift for vertical)
editor.handleWallMouseDown({ x: 3000, y: 2000 });
const wLower = editor.project.plan.walls[editor.project.plan.walls.length - 1];
assert.strictEqual(wLower.start.x, 3100, 'Lower vertical wall (t=200) must shift +100mm in X');
assert.strictEqual(wLower.end.x, 3100, 'Lower vertical wall end must shift +100mm in X');

// Finish chain and cycle lower -> center
editor.wallChainStart = null;
editor.wallChainFirstPoint = null;
fireWindowKey(' ', { code: 'Space' });
assert.strictEqual(editor.wallAlignMode, 'center', 'Third Spacebar cycles back to center');
console.log('✓ Test 2 PASSED: Spacebar cycles Middle/Upper/Lower and offsets ghost + placed walls cleanly.\n');

// ─── TEST 3: Accurate Wall Adjustment by Typing Inner Distance ────────────────
console.log('[Test 3] Accurate Wall Distance from Inner Wall');
project.plan.walls = [
  Core.createWall({ id: 'w_bot', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 200 }),
  Core.createWall({ id: 'w_right', start: { x: 4000, y: 0 }, end: { x: 4000, y: 3000 }, thickness: 200 }),
  Core.createWall({ id: 'w_top', start: { x: 4000, y: 3000 }, end: { x: 0, y: 3000 }, thickness: 200 }),
  Core.createWall({ id: 'w_left', start: { x: 0, y: 3000 }, end: { x: 0, y: 0 }, thickness: 200 })
];
Core.detectRooms(project);

const topWall = editor.getWall('w_top');
const ctxTop = editor.findParallelInnerWallContext(topWall);
assert(ctxTop, 'Must detect opposing parallel bottom wall');
assert.strictEqual(ctxTop.refWall.id, 'w_bot', 'Opposing reference wall must be w_bot');
assert.strictEqual(ctxTop.clearInner, 2800, 'Initial clear inner distance (3000 - (100+100)) must be 2800mm');

// Test Tab toggle + numeric input + Enter to set exact inner distance 3500mm
editor.setTool('select');
editor.selected = [{ type: 'wall', id: 'w_top' }];
fireWindowKey('Tab', { code: 'Tab' });
assert.strictEqual(editor.wallNumericEditMode, 'inner_offset', 'Tab toggles selected wall typing to inner_offset');
'3500'.split('').forEach((ch) => fireWindowKey(ch));
assert.strictEqual(editor.numericInputBuffer, '3500');
fireWindowKey('Enter', { code: 'Enter' });

assert.strictEqual(topWall.start.y, 3700, 'w_top Y must move to 3500 + 200 = 3700 for 3500mm clear inner');
assert.strictEqual(topWall.end.y, 3700, 'w_top remains strictly horizontal at 3700');
assert.strictEqual(editor.getWall('w_left').start.y, 3700, 'Connected w_left stretches to 3700');
assert.strictEqual(editor.getWall('w_left').start.x, 0, 'Connected w_left stays vertical at x=0');
assert.strictEqual(editor.getWall('w_right').end.y, 3700, 'Connected w_right stretches to 3700');
assert.strictEqual(editor.getWall('w_right').end.x, 4000, 'Connected w_right stays vertical at x=4000');
assert.strictEqual(editor.findParallelInnerWallContext(topWall).clearInner, 3500, 'Verified new clear inner distance is 3500mm');
console.log('✓ Test 3 PASSED: Exact clear inner distance lookup & typed positioning keep perpendicular junctions straight.\n');

// ─── TEST 4: Drag-Select + Delete in 2D ──────────────────────────────────────
console.log('[Test 4] 2D Drag-Select Marquee + Delete Verification');
const fIn1 = Core.createFurniturePlacement({ id: 'f_in_1', name: 'Unit 1', pos: { x: 800, y: 800, z: 0 }, dimensions: { W: 600, H: 850, D: 600 } });
const fIn2 = Core.createFurniturePlacement({ id: 'f_in_2', name: 'Unit 2', pos: { x: 1600, y: 900, z: 0 }, dimensions: { W: 600, H: 850, D: 600 } });
const fOut = Core.createFurniturePlacement({ id: 'f_out', name: 'Outside Unit', pos: { x: 3500, y: 3100, z: 0 }, dimensions: { W: 400, H: 850, D: 400 } });
project.plan.furniture = [fIn1, fIn2, fOut];
editor.selected = [];

// Simulate marquee drag inside the room around fIn1 & fIn2
const sStart = editor.worldToScreen({ x: 400, y: 400 });
const sEnd = editor.worldToScreen({ x: 2000, y: 1400 });
fireCanvasEvent('mousedown', sStart.x, sStart.y, { button: 0, buttons: 1 });
// Room safety check: immediate dragState before mousemove stays null!
assert.strictEqual(editor.dragState, null, 'Room click must not immediately enter dragState before dragging');
fireCanvasEvent('mousemove', sEnd.x, sEnd.y, { button: 0, buttons: 1 });
assert(editor.dragState && editor.dragState.type === 'marquee_select', 'Mouse move past threshold inside room promotes pendingMarquee to marquee_select');
fireCanvasEvent('mouseup', sEnd.x, sEnd.y, { button: 0, buttons: 0 });

assert.strictEqual(editor.selected.length, 2, 'Exactly 2 enclosed units must be selected');
assert(editor.isSelected('furniture', 'f_in_1'), 'f_in_1 selected');
assert(editor.isSelected('furniture', 'f_in_2'), 'f_in_2 selected');
assert(!editor.isSelected('furniture', 'f_out'), 'f_out must NOT be selected');

// Delete selected via Delete key
fireWindowKey('Delete', { code: 'Delete' });
assert.strictEqual(project.plan.furniture.length, 1, 'Only 1 outside unit should remain after Delete');
assert.strictEqual(project.plan.furniture[0].id, 'f_out', 'Remaining unit must be f_out');
console.log('✓ Test 4 PASSED: 2D marquee drag-select inside room selects multiple items and Delete removes them.\n');

// ─── TEST 5: T Key for Tape in 2D Plan ───────────────────────────────────────
console.log('[Test 5] T Key for Tape Tool in 2D Plan');
assert(indexHtml.includes('id="planDimensionBtn"') && indexHtml.includes('Hotkey T / M'), 'Tape button tooltip must advertise Hotkey T');
assert(indexHtml.includes('id="planDadoBtn"') && indexHtml.includes('Hotkey B'), 'Dado button tooltip must advertise Hotkey B');

editor.setTool('select');
viewDesignIsOn = false;
fireWindowKey('t');
assert.strictEqual(editor.activeTool, 'dimension', 'Pressing T in 2D Plan must activate Tape (dimension) tool');

fireWindowKey('b');
assert.strictEqual(editor.activeTool, 'dado', 'Pressing B in 2D Plan must activate Dado Tile tool');

// Guard: when in 3D view (#view-design.is-on), T should NOT switch 2D tool
editor.setTool('select');
viewDesignIsOn = true;
fireWindowKey('t');
assert.strictEqual(editor.activeTool, 'select', 'Pressing T while 3D view is active must NOT change 2D Plan tool');

// Guard: when typing imperial numeric value like "10ft", 't' finishes "10ft" in numericInputBuffer!
viewDesignIsOn = false;
editor.setTool('wall');
editor.wallChainStart = { x: 0, y: 0 };
editor.numericInputBuffer = '10f';
fireWindowKey('t');
assert.strictEqual(editor.activeTool, 'wall', 'Typing "t" for "10ft" must stay in wall drawing tool');
assert.strictEqual(editor.numericInputBuffer, '10ft', 'Typing "t" must append to numericInputBuffer ("10ft")');

console.log('✓ Test 5 PASSED: T key triggers Tape cleanly in 2D Plan without breaking 3D toggle or imperial typing.\n');
console.log('>>> ALL 5 UPDATE TESTS PASSED SUCCESSFULLY! <<<');
