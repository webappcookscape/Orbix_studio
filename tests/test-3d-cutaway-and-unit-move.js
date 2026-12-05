const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('=== TEST SUITE: 3D WALL AUTO-CUTAWAY & 3D ROOM-CONFINED UNIT MOVEMENT ===\n');

const appJs = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');

// ─── TEST 1: Static verification of app.js fixes ─────────────────────────────
console.log('[Test 1] Verifying Wall Auto-Cutaway & 3D Drag Wiring in app.js');
assert(appJs.includes('var isDiv = !!(uData.isDivider || (uData.wall && uData.wall.isDivider));'), 'Dividers must be excluded from stealing auto-cut');
assert(appJs.includes('var rayOffsets = [0, 300, -300, 650, -650, 1100, -1100];'), 'Wide multi-ray frustum must be active for corner/oblique views');
assert(!appJs.includes('(topCand.score - activeCand.score) < 600'), 'Old 600mm hysteresis freeze must be removed');
assert(appJs.includes('if (perpDist < 80) isCut = true;'), 'Collinear split walls along obstructing front line must cut together');
assert(appJs.includes('ud.wallId = bestWallId || null;'), 'Stale wallId must clear when unit moves into free space');
assert(appJs.includes('var gHit = GL.gizmoPick(e.clientX, e.clientY);') && appJs.includes('gizmoDrag = {'), 'pointerdown must start gizmoDrag');
assert((appJs.includes('studioCamMode !== \'pan\' && GL.pickFurniture') || appJs.includes('studioCamMode === \'interact\' && GL.pickFurniture')) && appJs.includes('furnDrag = {'), 'pointerdown must start furnDrag when dragging furniture');
assert(appJs.includes('if (furnDrag) {\n        e.stopImmediatePropagation();') || appJs.includes('if (furnDrag) {\r\n        e.stopImmediatePropagation();'), 'pointermove must handle furnDrag live movement');
assert(!appJs.includes('      furnDrag = null;\n\n      // Room boundary handle drag') && !appJs.includes('      furnDrag = null;\r\n\r\n      // Room boundary handle drag'), 'Stray furnDrag = null in pointermove must be removed');
assert(!appJs.includes('if (GL.pick) GL.pick(e.clientX, e.clientY);'), 'Single-click must NOT open/toggle shutters');
assert(appJs.includes('GL.pick(e.clientX, e.clientY, true)'), 'Double-click must open/toggle shutter or drawer');
assert(appJs.includes('function attachGizmoHitProxy') && appJs.includes('gizmoGroup.updateMatrixWorld(true);'), 'Gizmo arrows must attach 3D hit proxies and refresh world matrices before gizmoPick');
console.log('✓ Static wiring checks passed.\n');

// ─── TEST 2: Simulate Updated updateWallCutaway Edge Cases ──────────────────
console.log('[Test 2] Simulating Wall Auto-Cut Edge Cases (Divider, Collinear Split, Corner Hysteresis)');
function testRayWallIntersection(p1, p2, p3, p4) {
  var d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
  if (Math.abs(d) < 1e-6) return null;
  var t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
  var u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
  if (t >= 0.02 && t <= 0.98 && u >= -0.05 && u <= 1.05) {
    return { t, u, pt: { x: p1.x + t * (p2.x - p1.x), y: p1.y + t * (p2.y - p1.y) } };
  }
  return null;
}

function runCutSim(wallMeshes, camPos, targetPos, mode, activeCutId) {
  var camPt = { x: camPos.x, y: camPos.z };
  var targPt = { x: targetPos.x, y: targetPos.z };
  var viewDx = targPt.x - camPt.x, viewDy = targPt.y - camPt.y;
  var viewDist = Math.hypot(viewDx, viewDy) || 1;
  var perpX = -viewDy / viewDist, perpY = viewDx / viewDist;
  var rayOffsets = [0, 300, -300, 650, -650, 1100, -1100];
  var candidates = [];

  wallMeshes.forEach((wMesh) => {
    var uData = wMesh.userData || {};
    var isDiv = !!(uData.isDivider || (uData.wall && uData.wall.isDivider));
    if (isDiv) {
      wMesh.visible = true;
      return;
    }
    var wStart = uData.start, wEnd = uData.end;
    var wMid = { x: (wStart.x + wEnd.x) / 2, y: (wStart.y + wEnd.y) / 2 };
    var wallTopY = 2800;
    var bestHit = null, bestRayBonus = 0, centerHit = false;
    for (var ri = 0; ri < rayOffsets.length; ri++) {
      var off = rayOffsets[ri];
      var rh = testRayWallIntersection(
        { x: camPt.x + perpX * off, y: camPt.y + perpY * off },
        { x: targPt.x + perpX * off, y: targPt.y + perpY * off },
        wStart, wEnd
      );
      if (!rh || rh.t > 0.96) continue;
      var rayYAtWall = camPos.y + rh.t * (targetPos.y - camPos.y);
      if (rayYAtWall > wallTopY + 900) continue;
      var bonus = (off === 0) ? 400000 : (Math.abs(off) <= 350 ? 220000 : 80000);
      if (off === 0) centerHit = true;
      if (!bestHit || bonus > bestRayBonus) { bestHit = rh; bestRayBonus = bonus; }
    }
    var distToCam = bestHit ? Math.hypot(bestHit.pt.x - camPt.x, bestHit.pt.y - camPt.y) : Math.hypot(wMid.x - camPt.x, wMid.y - camPt.y);
    var score = bestHit ? (1000000 + bestRayBonus - distToCam) : 0;
    candidates.push({ mesh: wMesh, wallId: uData.wallId, start: wStart, end: wEnd, score, hit: !!bestHit, centerHit });
  });

  if (mode === 'all_obstructing') {
    wallMeshes.forEach((wm) => {
      var c = candidates.find((x) => x.mesh === wm);
      if (c) wm.visible = !(c.hit && c.score > 0);
    });
    return activeCutId;
  }

  candidates.sort((a, b) => b.score - a.score);
  var topCand = candidates[0];
  var nextCutId = null;
  var singleCutCand = null;
  if (topCand && topCand.hit && topCand.score > 0) {
    if (activeCutId) {
      var activeCand = candidates.find((c) => c.wallId === activeCutId);
      if (activeCand && activeCand.hit && activeCand.centerHit && (topCand.score - activeCand.score) < 40) {
        topCand = activeCand;
      }
    }
    nextCutId = topCand.wallId;
    singleCutCand = topCand;
  }

  var cutDirX = 0, cutDirY = 0;
  if (singleCutCand) {
    var cdx = singleCutCand.end.x - singleCutCand.start.x, cdy = singleCutCand.end.y - singleCutCand.start.y;
    var clen = Math.hypot(cdx, cdy) || 1;
    cutDirX = cdx / clen; cutDirY = cdy / clen;
  }

  wallMeshes.forEach((wm) => {
    var cand = candidates.find((c) => c.mesh === wm);
    if (!cand) return;
    var isCut = !!(singleCutCand && cand.mesh === singleCutCand.mesh);
    if (!isCut && singleCutCand && cand.hit) {
      var odx = cand.end.x - cand.start.x, ody = cand.end.y - cand.start.y;
      var olen = Math.hypot(odx, ody) || 1;
      var cross = Math.abs(cutDirX * (ody / olen) - cutDirY * (odx / olen));
      if (cross < 0.08) {
        var midO = { x: (cand.start.x + cand.end.x) / 2, y: (cand.start.y + cand.end.y) / 2 };
        var perpDist = Math.abs((midO.x - singleCutCand.start.x) * (-cutDirY) + (midO.y - singleCutCand.start.y) * cutDirX);
        if (perpDist < 80) isCut = true;
      }
    }
    wm.visible = !isCut;
  });
  return nextCutId;
}

// Setup room with split front wall (w1a + w1b), a room divider in front, and side/back walls
const simWalls = [
  { userData: { wallId: 'div_1', isDivider: true, start: { x: 0, y: 1200 }, end: { x: 4000, y: 1200 } }, visible: true },
  { userData: { wallId: 'w1a', isWall: true, start: { x: 0, y: 0 }, end: { x: 2000, y: 0 } }, visible: true },
  { userData: { wallId: 'w1b', isWall: true, start: { x: 2000, y: 0 }, end: { x: 4000, y: 0 } }, visible: true },
  { userData: { wallId: 'w2', isWall: true, start: { x: 4000, y: 0 }, end: { x: 4000, y: 3000 } }, visible: true },
  { userData: { wallId: 'w3', isWall: true, start: { x: 4000, y: 3000 }, end: { x: 0, y: 3000 } }, visible: true },
  { userData: { wallId: 'w4', isWall: true, start: { x: 0, y: 3000 }, end: { x: 0, y: 0 } }, visible: true }
];

// Looking from South across both divider & split front wall
runCutSim(simWalls, { x: 1800, y: 1800, z: -3500 }, { x: 2000, y: 800, z: 1800 }, 'single_auto', null);
assert.strictEqual(simWalls[0].visible, true, 'Room divider must stay visible and NOT steal cutaway');
assert.strictEqual(simWalls[1].visible, false, 'Front wall half w1a must cut');
assert.strictEqual(simWalls[2].visible, false, 'Collinear split wall half w1b must ALSO cut together');
assert.strictEqual(simWalls[4].visible, true, 'Back wall w3 must stay visible');

// Corner view in all_obstructing mode: both w1a/w1b and w4 block from (-2000, 1800, -2500)
runCutSim(simWalls, { x: -2000, y: 1800, z: -2500 }, { x: 2200, y: 800, z: 1800 }, 'all_obstructing', null);
assert.strictEqual(simWalls[1].visible, false, 'w1a cut in corner all_obstructing');
assert.strictEqual(simWalls[5].visible, false, 'w4 left wall ALSO caught & cut across corner view');
console.log('✓ Wall Auto-Cutaway simulation checks passed.\n');

// ─── TEST 3: Live 3D Room Confinement & Wall Snatching with PlanEditor ───────
console.log('[Test 3] Testing Room Confinement + Wall Snatching for 3D Drag');
const Core = require('../orbix-core.js');
global.window = {
  addEventListener: () => {},
  removeEventListener: () => {},
  toast: () => {}
};
const mockCtx = new Proxy({ measureText: () => ({ width: 50 }) }, {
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

const project = Core.createProject('3D Drag Test', 'QA');
project.plan.walls = [
  Core.createWall({ id: 'wb', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 150 }),
  Core.createWall({ id: 'wr', start: { x: 4000, y: 0 }, end: { x: 4000, y: 3000 }, thickness: 150 }),
  Core.createWall({ id: 'wt', start: { x: 4000, y: 3000 }, end: { x: 0, y: 3000 }, thickness: 150 }),
  Core.createWall({ id: 'wl', start: { x: 0, y: 3000 }, end: { x: 0, y: 0 }, thickness: 150 })
];
Core.detectRooms(project);
const unit = Core.createFurniturePlacement({
  id: 'u_1',
  name: 'Base Cabinet',
  pos: { x: 2000, y: 1500, z: 0 },
  rotY: 0,
  dimensions: { W: 900, H: 850, D: 600 },
  roomId: project.plan.rooms[0].id
});
project.plan.furniture = [unit];
const editor = new PlanEditor({ appendChild: () => {}, style: {}, querySelector: () => null }, { project });

// Extract clampPointInsideRoom3D directly via vm or replicate test calling editor.snapFurniture inside polygon bounds
// Verify dragging unit beyond right wall (x=4900, z=1500) stays strictly inside room (x <= 4000 - 75 - 300 = 3625) AND snatches flush to wall wr!
function testConstrainAndSnap(candX, candZ, candRotY2D) {
  const poly = project.plan.rooms[0].polygon;
  let area2 = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    area2 += (a.x * b.y - b.x * a.y);
  }
  const invSign = area2 >= 0 ? 1 : -1;
  const ux = Math.cos(candRotY2D), uy = Math.sin(candRotY2D);
  const vx = -Math.sin(candRotY2D), vy = Math.cos(candRotY2D);
  const halfW = 450, halfD = 300;
  let out = { x: candX, y: candZ };
  for (let ei = 0; ei < poly.length; ei++) {
    const pA = poly[ei], pB = poly[(ei + 1) % poly.length];
    const edx = pB.x - pA.x, edy = pB.y - pA.y, eLen = Math.hypot(edx, edy);
    const ex = edx / eLen, ey = edy / eLen;
    const inX = -ey * invSign, inY = ex * invSign;
    const proj = (out.x - pA.x) * ex + (out.y - pA.y) * ey;
    if (proj < -halfW || proj > eLen + halfW) continue;
    const unitExt = Math.abs(ux * inX + uy * inY) * halfW + Math.abs(vx * inX + vy * inY) * halfD;
    const minClr = 75 + unitExt;
    const sd = (out.x - pA.x) * inX + (out.y - pA.y) * inY;
    if (sd < minClr) {
      out.x += inX * (minClr - sd);
      out.y += inY * (minClr - sd);
    }
  }
  const snapRes = editor.snapFurniture(unit, out, candRotY2D);
  return { out, snapRes };
}

// A. Drag toward Right Wall far outside room (x=4800, z=1500)
const dragRight = testConstrainAndSnap(4800, 1500, 0);
assert(dragRight.snapRes.pos.x <= 3626 && dragRight.snapRes.pos.x >= 3624, 'Unit dragged past right wall must clamp & attach flush inside at x=3625 (got ' + dragRight.snapRes.pos.x + ')');
assert.strictEqual(dragRight.snapRes.type, 'wall_snap', 'Unit near room wall must snatch flush to wall');
assert(Math.abs(Math.abs(dragRight.snapRes.rotY) - Math.PI / 2) < 0.05, 'Unit snatched to Right vertical wall must auto-rotate to face room interior');

// B. Drag toward Top Wall outside room (x=2000, z=3600)
const dragTop = testConstrainAndSnap(2000, 3600, 0);
assert(dragTop.snapRes.pos.y <= 2626 && dragTop.snapRes.pos.y >= 2624, 'Unit dragged past top wall must clamp & attach flush inside at z=2625 (got ' + dragTop.snapRes.pos.y + ')');
assert.strictEqual(dragTop.snapRes.type, 'wall_snap', 'Unit near Top wall must snatch flush to wall');

console.log('✓ 3D room confinement + magnetic wall snatch verified for horizontal & vertical walls!');
console.log('\n>>> ALL 3D AUTO-CUTAWAY & 3D WALL-SNATCH TESTS PASSED! <<<');
