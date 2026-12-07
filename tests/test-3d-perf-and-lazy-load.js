/**
 * Verification Suite: 3D Shadow/Light/Handle Optimization & Lazy Script Loading
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('=== TEST SUITE: 3D PERF OPTIMIZATIONS & LAZY LOADING ===\n');

const ROOT = path.join(__dirname, '..');
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const distHtml = fs.readFileSync(path.join(ROOT, 'dist-single.html'), 'utf8');
const appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const uiJs = fs.readFileSync(path.join(ROOT, 'orbix-ui.js'), 'utf8');

// 1. index.html defers quote/history/logs scripts while build.py still inlines them into dist-single.html
assert(!indexHtml.includes('<script src="orbix-client-quote.js'), 'index.html must lazy-load orbix-client-quote.js');
assert(!indexHtml.includes('<script src="orbix-quote-history.js'), 'index.html must lazy-load orbix-quote-history.js');
assert(!indexHtml.includes('<script src="orbix-logs.js'), 'index.html must lazy-load orbix-logs.js');
assert(indexHtml.includes('loadClientQuote:') && indexHtml.includes('loadQuoteHistory:') && indexHtml.includes('loadLogs:'),
  'OrbixLazyLoader must expose lazy loaders for quote, quote-history, and logs modules');
assert(indexHtml.includes("getElementById('authScreen')"), 'Idle 3D texture warmup must wait until authScreen is hidden');
assert(distHtml.includes('OrbixClientQuote') && distHtml.includes('OrbixQuoteHistory') && distHtml.includes('OrbixLogs'),
  'dist-single.html offline bundle must still inline Quote, QuoteHistory, and Logs modules');
assert(uiJs.includes('loadClientQuote') && appJs.includes('loadQuoteHistory') && appJs.includes('loadLogs'),
  'orbix-ui.js & app.js must wire lazy loaders on share quote click and tab navigation');
console.log('✓ Test 1 Passed: Heavy quote/history/logs scripts lazy-loaded in web mode & preserved in dist-single.html');

// 2. Runtime check of handle geometry cache, no handle castShadow, and LED zero-PointLight optimization
const NoopGeo = function () { this.userData = {}; this.dispose = () => {}; };
class Obj3D {
  constructor() {
    this.children = [];
    this.position = { x: 0, y: 0, z: 0, set(nx, ny, nz) { this.x = nx; this.y = ny; this.z = nz; } };
    this.rotation = { x: 0, y: 0, z: 0 };
    this.userData = {};
    this.castShadow = false;
  }
  add(c) { if (c) this.children.push(c); return this; }
  traverse(fn) { fn(this); this.children.forEach(c => c.traverse(fn)); }
}
class Mesh extends Obj3D {
  constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; this.isMesh = true; }
}
global.window = {};
global.document = { createElement: () => ({ getContext: () => null, width: 64, height: 64 }) };
global.THREE = {
  Group: Obj3D,
  Mesh,
  BoxGeometry: NoopGeo,
  CylinderGeometry: NoopGeo,
  MeshStandardMaterial: function (o) { return Object.assign({ userData: {} }, o); },
  PointLight: function () { throw new Error('createLEDLightStrip should not allocate per-unit PointLight'); }
};
const ArchitecturalRenderer = require('../orbix-3d.js');

// Verify handle geometry cache & castShadow = false on all handle parts
const handleMat = { userData: {} };
const h1 = ArchitecturalRenderer.createHandleMesh('bar', handleMat, true, 160);
const h2 = ArchitecturalRenderer.createHandleMesh('bar', handleMat, true, 160);
assert(h1 && h2 && h1.children.length > 0 && h2.children.length > 0);
assert.strictEqual(h1.children[0].geometry, h2.children[0].geometry, 'Handles of matching type/size must share cached geometry');
h1.traverse((o) => {
  if (o.isMesh) assert.strictEqual(o.castShadow, false, 'Tiny cabinet handles must not cast real-time shadows');
});

// Verify under-cabinet LED strip builds emissive mesh without spawning extra PointLight
const ledGrp = ArchitecturalRenderer.createUnderCabinetLight(600, 350);
assert(ledGrp && ledGrp.children.length === 1, 'LED strip must contain emissive strip mesh without spawning per-unit PointLight');
console.log('✓ Test 2 Passed: Handle geometry caching, zero handle castShadow, and LED zero-PointLight verified');

console.log('\n🎉 ALL 3D PERF & LAZY LOADING TESTS PASSED!');
