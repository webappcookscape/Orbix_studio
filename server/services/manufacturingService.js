// ═══════════════════════════════════════════════════════════════════════════════
// ORBIX STUDIO — Manufacturing BOM, Cutting Optimization & Work Order Service
// ═══════════════════════════════════════════════════════════════════════════════

const path = require('path');
const { prisma } = require('../config/prisma');
const projectService = require('./projectService');
const CabinetDecomposer = require(path.join(__dirname, '../../engines/manufacturing/cabinet-decomposer'));
const CuttingOptimizer = require(path.join(__dirname, '../../engines/cutting/cutting-optimizer'));

const WORK_ORDER_STAGES = [
  'queued',
  'pasting',
  'cutting',
  'drilling',
  'edge_banding',
  'assembly',
  'qc',
  'packed',
  'dispatched'
];

class ManufacturingService {
  async generateBOM(projectId, user, opts = {}) {
    if (!projectId) throw new Error('Project ID is required');
    const project = await projectService.getProjectById(projectId, user);
    if (!project) throw new Error('Project not found');

    const decom = CabinetDecomposer.decomposeProject(project.data || project, opts);
    const bom = await prisma.manufacturingBOM.create({
      data: {
        projectId,
        status: 'generated',
        coreThickness: decom.coreThickness,
        backThickness: decom.backThickness,
        sheetWidth: decom.sheetWidth,
        sheetHeight: decom.sheetHeight,
        totalParts: decom.totalParts,
        totalAreaSft: decom.totalAreaSft,
        edgeBandRft: decom.edgeBandRft,
        hardwareSummary: decom.hardwareSummary,
        partsSnapshot: decom.parts
      }
    });

    if (decom.parts.length > 0 && prisma.manufacturingPart && typeof prisma.manufacturingPart.createMany === 'function') {
      await prisma.manufacturingPart.createMany({
        data: decom.parts.map((p) => ({
          bomId: bom.id,
          projectId,
          unitId: String(p.unitId || ''),
          unitName: String(p.unitName || ''),
          roomName: String(p.roomName || ''),
          partName: String(p.partName || ''),
          partCode: String(p.partCode || ''),
          material: String(p.material || ''),
          thickness: Number(p.thickness) || 18,
          lengthMm: Number(p.lengthMm) || 100,
          widthMm: Number(p.widthMm) || 100,
          qty: Number(p.qty) || 1,
          grain: String(p.grain || 'vertical'),
          edgeTop: String(p.edgeTop || ''),
          edgeBottom: String(p.edgeBottom || ''),
          edgeLeft: String(p.edgeLeft || ''),
          edgeRight: String(p.edgeRight || ''),
          edgeBandMm: Number(p.edgeBandMm) || 0,
          drillingOps: p.drillingOps || [],
          labelCode: String(p.labelCode || '')
        }))
      });
    }

    return { bom, parts: decom.parts, hardwareSummary: decom.hardwareSummary };
  }

  async optimizeCutting(projectId, user, opts = {}) {
    let bom = await prisma.manufacturingBOM.findFirst({
      where: { projectId },
      orderBy: { createdAt: 'desc' }
    });
    let parts = bom && Array.isArray(bom.partsSnapshot) ? bom.partsSnapshot : null;
    if (!bom || !parts || opts.regenerate) {
      const gen = await this.generateBOM(projectId, user, opts);
      bom = gen.bom;
      parts = gen.parts;
    }

    const availableOffcuts = (opts.useOffcuts !== false && prisma.offcutInventory)
      ? await prisma.offcutInventory.findMany({ where: { status: 'available' } }).catch(() => [])
      : [];

    const optRes = CuttingOptimizer.optimizeParts(parts, {
      sheetWidth: opts.sheetWidth || bom.sheetWidth || 2440,
      sheetHeight: opts.sheetHeight || bom.sheetHeight || 1220,
      kerfMm: opts.kerfMm !== undefined ? Number(opts.kerfMm) : 4,
      availableOffcuts
    });

    const savedPlans = [];
    for (const plan of optRes.plans) {
      const cp = await prisma.cuttingPlan.create({
        data: {
          bomId: bom.id,
          projectId,
          materialGroup: plan.materialGroup,
          thickness: plan.thickness,
          sheetWidth: plan.sheetWidth,
          sheetHeight: plan.sheetHeight,
          kerfMm: plan.kerfMm,
          sheetsCount: plan.sheetsCount,
          utilizationPct: plan.utilizationPct,
          wastePct: plan.wastePct,
          layouts: plan.sheets
        }
      });
      savedPlans.push(cp);
    }

    if (optRes.offcuts.length > 0 && prisma.offcutInventory && typeof prisma.offcutInventory.createMany === 'function') {
      await prisma.offcutInventory.createMany({
        data: optRes.offcuts.map((oc) => ({
          projectId,
          cuttingPlanId: savedPlans[0] ? savedPlans[0].id : null,
          material: String(oc.material || 'Standard'),
          thickness: Number(oc.thickness) || 18,
          lengthMm: Number(oc.lengthMm) || 300,
          widthMm: Number(oc.widthMm) || 300,
          areaSft: Number(oc.areaSft) || 0,
          status: 'available'
        }))
      });
    }

    return {
      bomId: bom.id,
      totalSheets: optRes.totalSheets,
      plans: savedPlans,
      offcuts: optRes.offcuts
    };
  }

  async exportDXF(projectId, user, opts = {}) {
    const plans = await prisma.cuttingPlan.findMany({ where: { projectId }, orderBy: { createdAt: 'desc' } });
    let targetPlan = plans[0];
    if (!targetPlan) {
      const opt = await this.optimizeCutting(projectId, user, opts);
      targetPlan = opt.plans[0];
    }
    if (!targetPlan || !Array.isArray(targetPlan.layouts) || !targetPlan.layouts.length) {
      throw new Error('No cutting layout available for DXF export');
    }
    const idx = Math.max(0, (Number(opts.sheetIndex) || 1) - 1);
    const sheetLayout = targetPlan.layouts[idx] || targetPlan.layouts[0];
    return CuttingOptimizer.toDXF(sheetLayout);
  }

  async exportGCode(projectId, user, opts = {}) {
    const plans = await prisma.cuttingPlan.findMany({ where: { projectId }, orderBy: { createdAt: 'desc' } });
    let targetPlan = plans[0];
    if (!targetPlan) {
      const opt = await this.optimizeCutting(projectId, user, opts);
      targetPlan = opt.plans[0];
    }
    if (!targetPlan || !Array.isArray(targetPlan.layouts) || !targetPlan.layouts.length) {
      throw new Error('No cutting layout available for CNC G-code export');
    }
    const labelTarget = opts.labelCode ? String(opts.labelCode) : null;
    for (const sheet of targetPlan.layouts) {
      for (const p of (sheet.placements || [])) {
        if (!labelTarget || p.labelCode === labelTarget) {
          return CuttingOptimizer.toGCode(p, targetPlan.thickness || 18);
        }
      }
    }
    throw new Error('Matching part placement not found for G-code export');
  }

  async createWorkOrder(projectId, user, opts = {}) {
    const project = await projectService.getProjectById(projectId, user);
    if (!project) throw new Error('Project not found');
    let bom = await prisma.manufacturingBOM.findFirst({
      where: { projectId },
      orderBy: { createdAt: 'desc' }
    });
    if (!bom) {
      const gen = await this.generateBOM(projectId, user, opts);
      bom = gen.bom;
    }

    const orderNumber = opts.orderNumber || ('WO-' + Date.now().toString(36).toUpperCase());
    const wo = await prisma.workOrder.create({
      data: {
        bomId: bom.id,
        projectId,
        orderNumber,
        title: opts.title || `Production: ${project.title}`,
        status: 'queued',
        notes: opts.notes || '',
        stages: [
          {
            stage: 'queued',
            at: new Date().toISOString(),
            by: (user && (user.name || user.email)) || 'System',
            note: 'Work order created'
          }
        ]
      }
    });
    return wo;
  }

  async updateWorkOrderStatus(workOrderId, status, user, note = '') {
    if (!WORK_ORDER_STAGES.includes(status)) {
      throw new Error(`Invalid status "${status}". Allowed: ${WORK_ORDER_STAGES.join(', ')}`);
    }
    const existing = await prisma.workOrder.findUnique({ where: { id: workOrderId } });
    if (!existing) throw new Error('Work order not found');
    const stages = Array.isArray(existing.stages) ? existing.stages.slice() : [];
    stages.push({
      stage: status,
      at: new Date().toISOString(),
      by: (user && (user.name || user.email)) || 'Operator',
      note: note || ''
    });
    return prisma.workOrder.update({
      where: { id: workOrderId },
      data: { status, stages }
    });
  }

  async getProjectManufacturing(projectId, user) {
    const project = await projectService.getProjectById(projectId, user);
    if (!project) throw new Error('Project not found');
    const [boms, cuttingPlans, offcuts, workOrders] = await Promise.all([
      prisma.manufacturingBOM.findMany({ where: { projectId }, orderBy: { createdAt: 'desc' } }),
      prisma.cuttingPlan.findMany({ where: { projectId }, orderBy: { createdAt: 'desc' } }),
      prisma.offcutInventory.findMany({ where: { projectId }, orderBy: { createdAt: 'desc' } }),
      prisma.workOrder.findMany({ where: { projectId }, orderBy: { createdAt: 'desc' } })
    ]);
    return { bom: boms[0] || null, cuttingPlans, offcuts, workOrders };
  }

  async listOffcuts(status = 'available') {
    return prisma.offcutInventory.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' }
    });
  }
}

module.exports = new ManufacturingService();
module.exports.WORK_ORDER_STAGES = WORK_ORDER_STAGES;
