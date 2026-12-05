'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

const rootDir = path.resolve(__dirname, '..');
const coreCode = fs.readFileSync(path.join(rootDir, 'orbix-core.js'), 'utf8');
const planCode = fs.readFileSync(path.join(rootDir, 'orbix-plan.js'), 'utf8');
const appCode = fs.readFileSync(path.join(rootDir, 'app.js'), 'utf8');
const uiCode = fs.readFileSync(path.join(rootDir, 'orbix-ui.js'), 'utf8');

console.log('=== TEST SUITE: 3D UNIT MOVE NO-GLITCH & TRANSFORM-ONLY SYNC ===');

// 1. Test pushHistory(actionName, targetItem, { transformOnly: true }) in OrbixPlan
let lastChangeCtx = null;
const fakeCanvas = {
  width: 800,
  height: 600,
  style: {},
  addEventListener: () => {},
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  getContext: () => new Proxy({}, { get: (t, p) => (p in t ? t[p] : () => {}) })
};

const fakeContainer = {
  innerHTML: '',
  clientWidth: 800,
  clientHeight: 600,
  style: {},
  appendChild: () => {},
  querySelector: () => null,
  addEventListener: () => {}
};

const sandbox = {
  console,
  Math,
  Date,
  JSON,
  document: {
    createElement: (tag) => (tag === 'canvas' ? fakeCanvas : { style: {}, addEventListener: () => {}, appendChild: () => {} }),
    querySelector: () => fakeContainer
  },
  window: { addEventListener: () => {} },
  globalThis: {}
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.addEventListener = () => {};

vm.createContext(sandbox);
vm.runInContext(coreCode, sandbox);
vm.runInContext(planCode, sandbox);

const editor = new sandbox.OrbixPlan(fakeContainer, {
  onProjectChange: (proj, ctx) => {
    lastChangeCtx = ctx;
  }
});

const sampleFurn = {
  id: 'f_move_1',
  name: 'FM 900',
  category: 'kitchen_fm',
  pos: { x: 1200, y: 600, z: 0 },
  rotY: 0,
  elevation: 0,
  dimensions: { W: 900, H: 850, D: 600 }
};
editor.project.plan.furniture.push(sampleFurn);
lastChangeCtx = null;

editor.pushHistory('Move Furniture (3D)', sampleFurn, { transformOnly: true });
assert(lastChangeCtx, 'onProjectChange must receive changeContext');
assert.strictEqual(lastChangeCtx.transformOnly, true, 'changeContext.transformOnly must be true');
assert.strictEqual(lastChangeCtx.targetFurn, sampleFurn, 'changeContext.targetFurn must reference moved furniture');
console.log('✓ Test 1 Passed: pushHistory preserves transformOnly & targetFurn in onProjectChange');

// 2. Verify app.js commitMoved3DFurniture, rotate 90°, and drag shadow debouncing
const commitMatch = appCode.match(/function commitMoved3DFurniture[\s\S]*?\n    \}/);
assert(commitMatch, 'commitMoved3DFurniture must exist');
const commitBody = commitMatch[0];
assert(commitBody.includes('GL.clearLegacyRoot'), 'commitMoved3DFurniture must clear legacy root meshes');
assert(commitBody.includes('GL.fitShadowBounds'), 'commitMoved3DFurniture must refit shadow bounds');
assert(commitBody.includes('GL.updateWallCutaway(true)'), 'commitMoved3DFurniture must update wall cutaway');
assert(commitBody.includes('GL.invalidateShadows()'), 'commitMoved3DFurniture must invalidate shadows');
assert(commitBody.includes('GL.apply(true)'), 'commitMoved3DFurniture must render AFTER cutaway & shadow invalidation');
assert(commitBody.includes('_associateFurnitureWall'), 'commitMoved3DFurniture must update furniture wall association');
assert(commitBody.includes('transformOnly: true'), 'commitMoved3DFurniture must pass transformOnly: true to pushHistory');
assert(commitBody.indexOf('GL.apply(true)') < commitBody.indexOf('pushHistory('),
  'Direct 3D transform/shadow/cutaway update must execute cleanly with _suppress3DOnChange around pushHistory');
console.log('✓ Test 2 Passed: commitMoved3DFurniture order & shadow/cutaway/wall sync verified');

assert(appCode.includes('GL.gizmoMove(gizmoDrag.obj);\n        if (GL && GL.invalidateShadowsDebounced) GL.invalidateShadowsDebounced(45);') ||
       appCode.includes('GL.gizmoMove(gizmoDrag.obj);\r\n        if (GL && GL.invalidateShadowsDebounced) GL.invalidateShadowsDebounced(45);'),
  'Gizmo drag must debounce shadow updates while dragging');
assert(appCode.includes('GL.gizmoMove(furnDrag.obj);\n            if (GL && GL.invalidateShadowsDebounced) GL.invalidateShadowsDebounced(45);') ||
       appCode.includes('GL.gizmoMove(furnDrag.obj);\r\n            if (GL && GL.invalidateShadowsDebounced) GL.invalidateShadowsDebounced(45);'),
  'Direct 3D unit drag must debounce shadow updates while dragging');
assert(uiCode.includes('if (typeof gl.clearLegacyRoot === \'function\') {\n        gl.clearLegacyRoot();') ||
       uiCode.includes('if (typeof gl.clearLegacyRoot === \'function\') {\r\n        gl.clearLegacyRoot();'),
  'render3DHome must clear legacy root meshes');
assert(uiCode.includes('if (typeof window !== \'undefined\' && window._suppress3DOnChange)'),
  'onProjectChange must respect _suppress3DOnChange for transformOnly commits already rendered by 3D drag');
console.log('✓ Test 3 Passed: Drag shadow debouncing & legacy root clearing verified');

console.log('\n>>> ALL 3D MOVE NO-GLITCH TESTS PASSED! <<<');
