const assert = require('assert');
const path = require('path');

process.env.SKIP_POSTGRES = 'true';

const CabinetDecomposer = require('../engines/manufacturing/cabinet-decomposer');
const CuttingOptimizer = require('../engines/cutting/cutting-optimizer');
const { prisma } = require('../server/config/prisma');
const manufacturingService = require('../server/services/manufacturingService');

console.log('=== TEST SUITE: PHASE 1 MANUFACTURING BOM, CUTTING OPTIMIZER, DXF/GCODE & WORK ORDERS ===\n');

async function run() {
  // 1. Test CabinetDecomposer (18mm core + 8mm back + 32mm/35mm CNC drilling + edge banding)
  const sampleProject = {
    id: 'proj_mfg_test_1',
    title: 'Phase 1 Kitchen & Wardrobe Test',
    plan: {
      rooms: [{ id: 'rm_k', name: 'Kitchen' }],
      furniture: [
        {
          id: 'u_base_900',
          name: 'Base Double Door 900',
          category: 'kitchen_base',
          roomId: 'rm_k',
          dimensions: { W: 900, H: 850, D: 600 },
          unitConfig: {
            shutterCol: 'MRN 10544 Walnut',
            carcassCol: 'BWR Plywood 18mm',
            shutters: 2,
            shelves: 1,
            drawers: 1,
            sections: 1
          }
        },
        {
          id: 'u_decor_plant',
          name: 'Indoor Plant',
          category: 'decor',
          isDecor: true,
          dimensions: { W: 400, H: 1100, D: 400 }
        }
      ]
    }
  };

  const decom = CabinetDecomposer.decomposeProject(sampleProject);
  assert.strictEqual(decom.unitsProcessed, 1, 'Decor units must be excluded from manufacturing BOM');
  assert.strictEqual(decom.coreThickness, 18);
  assert.strictEqual(decom.backThickness, 8);
  assert(decom.totalParts >= 9, 'Base cabinet with drawer must decompose into >= 9 parts');
  assert(decom.edgeBandRft > 0, 'Edge-banding RFT must be calculated');
  assert(decom.hardwareSummary.hinges >= 4, 'Two 850mm shutters must require >= 4 hinges');
  assert(decom.hardwareSummary.drawerRunners === 1, '1 drawer must require 1 runner pair');

  const shutterPart = decom.parts.find((p) => p.partCode === 'SHUT');
  assert(shutterPart && shutterPart.thickness === 18, 'Shutters must use 18mm core');
  assert(shutterPart.finishedLengthMm > shutterPart.lengthMm && shutterPart.finishedWidthMm > shutterPart.widthMm,
    'Edge-band deduction must reduce raw Cut Size below Finished Size on 4-side banded shutters');
  assert(shutterPart.drillingOps.some((d) => d.op === 'hinge_cup' && d.diaMm === 35), 'Shutters must have 35mm hinge cup drilling ops');

  const noDeductDecom = CabinetDecomposer.decomposeProject(sampleProject, { deductEdgeBand: false });
  const rawShut = noDeductDecom.parts.find((p) => p.partCode === 'SHUT');
  assert.strictEqual(rawShut.lengthMm, rawShut.finishedLengthMm, 'deductEdgeBand:false must keep Cut Size equal to Finished Size');

  const sidePart = decom.parts.find((p) => p.partCode === 'SIDE-L');
  assert(sidePart && sidePart.drillingOps.some((d) => d.op === 'shelf_pin' && d.diaMm === 5), 'Side panels must have 5mm 32mm-system line boring ops');

  const backPart = decom.parts.find((p) => p.partCode === 'BACK-8');
  assert(backPart && backPart.thickness === 8 && backPart.grain === 'none', 'Back panel must use 8mm sheet with free grain');
  console.log('✓ Test 1 Passed: CabinetDecomposer (18mm/8mm, 32mm/35mm CNC drilling, edge banding & hardware)');

  // 2. Test CuttingOptimizer (2440x1220 guillotine nesting, offcuts, DXF & CNC G-code)
  const opt = CuttingOptimizer.optimizeParts(decom.parts, { sheetWidth: 2440, sheetHeight: 1220, kerfMm: 4 });
  assert(opt.totalSheets >= 2, 'Should pack 18mm carcass, 18mm shutter & 8mm back into material-grouped sheets');
  assert(opt.estimatedSheetCost > 0, 'Optimizer must compute estimated sheet cost');
  assert(opt.plans.every((p) => p.utilizationPct > 0 && p.utilizationPct <= 100 && p.strategy), 'Each material plan must report valid utilization % and winning strategy');
  assert(opt.plans.some((p) => p.sheets.some((s) => Array.isArray(s.cutSequence) && s.cutSequence.length > 0)), 'Sheets must include numbered panel-saw cutSequence');
  assert(opt.offcuts.some((o) => o.lengthMm >= 300 && o.widthMm >= 300), 'Reusable offcuts >= 300x300mm must be tracked');

  // Test offcut-first packing
  const offcutTest = CuttingOptimizer.optimizeParts([
    { partCode: 'SHELF', partName: 'Shelf', material: 'BWR Plywood 18mm', thickness: 18, lengthMm: 500, widthMm: 450, qty: 1, grain: 'horizontal' }
  ], {
    availableOffcuts: [{ id: 'oc_1', material: 'BWR Plywood 18mm', thickness: 18, lengthMm: 900, widthMm: 600, status: 'available' }]
  });
  assert.strictEqual(offcutTest.totalOffcutsReused, 1, 'Offcut-first packing must reuse matching available offcut');
  assert.strictEqual(offcutTest.totalFullSheets, 0, 'Offcut-first packing must consume 0 full sheets when part fits in offcut');

  const drillSheet = opt.plans.flatMap((p) => p.sheets).find((s) => s.placements.some((pl) => pl.drillingOps && pl.drillingOps.length > 0));
  assert(drillSheet, 'At least one cutting sheet must contain CNC drilling ops');
  const dxf = CuttingOptimizer.toDXF(drillSheet);
  assert(dxf.includes('SECTION') && dxf.includes('PARTS') && dxf.includes('DRILLING') && dxf.includes('EOF'), 'DXF export must contain SHEET, PARTS, and DRILLING layers');

  const shutterPlacement = opt.plans.flatMap((p) => p.sheets.flatMap((s) => s.placements)).find((pl) => pl.labelCode.includes('SHUT'));
  assert(shutterPlacement, 'Shutter placement must exist in cutting plan');
  const gcode = CuttingOptimizer.toGCode(shutterPlacement, 18);
  assert(gcode.includes('G21') && gcode.includes('G90') && gcode.includes('M30'), 'G-code export must contain metric G21, G90 & M30');
  console.log('✓ Test 2 Passed: CuttingOptimizer (2440x1220 guillotine nesting, offcuts, DXF & G-code)');

  // 3. Test ManufacturingService + MockPrismaClient persistence end-to-end
  const testUser = { id: 'usr_admin', name: 'Cookscape Admin', email: 'admin@cookscape.com', role: 'admin' };
  const createdProj = await prisma.project.create({
    data: {
      id: sampleProject.id,
      title: sampleProject.title,
      ownerName: testUser.name,
      ownerEmail: testUser.email,
      createdBy: testUser.id,
      data: sampleProject
    }
  });

  try {
    const bomRes = await manufacturingService.generateBOM(createdProj.id, testUser);
    assert(bomRes.bom && bomRes.bom.id && bomRes.parts.length >= 9, 'generateBOM must persist ManufacturingBOM and parts');

    const cutRes = await manufacturingService.optimizeCutting(createdProj.id, testUser);
    assert(cutRes.totalSheets >= 2 && cutRes.plans.length >= 2, 'optimizeCutting must persist CuttingPlan rows');

    const wo = await manufacturingService.createWorkOrder(createdProj.id, testUser, { title: 'Test Kitchen WO' });
    assert(wo && wo.status === 'queued' && wo.orderNumber.startsWith('WO-'), 'createWorkOrder must start in queued status');

    const updatedWo = await manufacturingService.updateWorkOrderStatus(wo.id, 'cutting', testUser, 'Loaded onto panel saw');
    assert.strictEqual(updatedWo.status, 'cutting');
    assert.strictEqual(updatedWo.stages.length, 2);

    const summary = await manufacturingService.getProjectManufacturing(createdProj.id, testUser);
    assert(summary.bom && summary.cuttingPlans.length >= 2 && summary.workOrders.length >= 1, 'getProjectManufacturing must return full manufacturing state');

    const dxfStr = await manufacturingService.exportDXF(createdProj.id, testUser, { sheetIndex: 1 });
    assert(dxfStr.includes('ENTITIES'));
    const gcodeStr = await manufacturingService.exportGCode(createdProj.id, testUser, { labelCode: shutterPlacement.labelCode });
    assert(gcodeStr.includes('G21'));

    console.log('✓ Test 3 Passed: ManufacturingService & Prisma JSON Store end-to-end persistence verified');

  // 4. Test OrbixFactoryUI HTML hooks & SVG sheet rendering
  const fs = require('fs');
  const vm = require('vm');
  const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert(indexHtml.includes('id="vtab-factory"') && indexHtml.includes('id="view-factory"') && indexHtml.includes('orbix-factory.js'),
    'index.html must include Cutlist & Factory tab, view-factory section, and orbix-factory.js');
  const factoryJs = fs.readFileSync(path.join(__dirname, '..', 'orbix-factory.js'), 'utf8');
  const domVals = {};
  const fCtx = {
    console, Math, Date, JSON, parseInt, parseFloat, encodeURIComponent,
    OrbixCabinetDecomposer: CabinetDecomposer,
    OrbixCuttingOptimizer: CuttingOptimizer,
    OrbixUI: { project: sampleProject },
    document: {
      getElementById: (id) => domVals[id] || (domVals[id] = { textContent: '', innerHTML: '', addEventListener: () => {}, querySelectorAll: () => [] }),
      querySelectorAll: () => []
    }
  };
  fCtx.window = fCtx;
  fCtx.globalThis = fCtx;
  vm.createContext(fCtx);
  vm.runInContext(factoryJs, fCtx);
  fCtx.OrbixFactoryUI.onViewShown();
  assert(Number(domVals.facKpiParts.textContent) >= 9, 'OrbixFactoryUI must populate total parts KPI');
  assert(domVals.factoryBody.innerHTML.includes('<svg') && domVals.factoryBody.innerHTML.includes('DXF'),
    'OrbixFactoryUI must render 2440x1220 SVG sheet cutting diagrams and DXF download buttons');
  fCtx.OrbixFactoryUI.activeTab = 'labels';
  fCtx.OrbixFactoryUI.renderBody();
  assert(domVals.factoryBody.innerHTML.includes('factory-sticker') && domVals.factoryBody.innerHTML.includes('Cut:'),
    'OrbixFactoryUI labels tab must render printable part stickers with barcode & Cut/Finished sizes');

  const procBom = CabinetDecomposer.buildProcurementBOM(decom, opt);
  assert(procBom && procBom.items.some((i) => i.category === 'Boards & Plywood') &&
    procBom.items.some((i) => i.category === 'Laminates') &&
    procBom.items.some((i) => i.category === 'Edge Banding') &&
    procBom.items.some((i) => i.category === 'Hardware') &&
    procBom.totalMaterialCost > 0,
    'buildProcurementBOM must generate Boards, Laminates, Edge Banding, Hardware & Total Cost');

  fCtx.OrbixFactoryUI.activeTab = 'procurement';
  fCtx.OrbixFactoryUI.renderBody();
  assert(domVals.factoryBody.innerHTML.includes('Boards & Plywood') && domVals.factoryBody.innerHTML.includes('Soft-Close Hinges'),
    'OrbixFactoryUI procurement tab must render material & hardware Procurement BOM');

  console.log('✓ Test 4 Passed: OrbixFactoryUI KPIs, SVG cutting diagrams, Procurement BOM, cutSequence, printable stickers & HTML routing verified');
  } finally {
    // Cleanup synthetic test records
    await prisma.workOrder.deleteMany({ where: { projectId: createdProj.id } });
    await prisma.offcutInventory.deleteMany({ where: { projectId: createdProj.id } });
    await prisma.cuttingPlan.deleteMany({ where: { projectId: createdProj.id } });
    await prisma.manufacturingPart.deleteMany({ where: { projectId: createdProj.id } });
    await prisma.manufacturingBOM.deleteMany({ where: { projectId: createdProj.id } });
    await prisma.project.delete({ where: { id: createdProj.id } }).catch(() => {});
  }

  console.log('\n🎉 ALL PHASE 1 MANUFACTURING & CUTTING TESTS PASSED!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
