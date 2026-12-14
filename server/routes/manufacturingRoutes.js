// ═══════════════════════════════════════════════════════════════════════════════
// ORBIX STUDIO — Manufacturing, Cutting & Production Work Order Routes
// ═══════════════════════════════════════════════════════════════════════════════

const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middlewares/authMiddleware');
const manufacturingService = require('../services/manufacturingService');

router.use(requireAuth);

router.get('/project/:projectId', async (req, res) => {
  try {
    const data = await manufacturingService.getProjectManufacturing(req.params.projectId, req.user);
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/project/:projectId/bom', async (req, res) => {
  try {
    const data = await manufacturingService.generateBOM(req.params.projectId, req.user, req.body || {});
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/project/:projectId/cutting-plan', async (req, res) => {
  try {
    const data = await manufacturingService.optimizeCutting(req.params.projectId, req.user, req.body || {});
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/project/:projectId/dxf', async (req, res) => {
  try {
    const dxf = await manufacturingService.exportDXF(req.params.projectId, req.user, {
      sheetIndex: req.query.sheet || 1
    });
    res.setHeader('Content-Type', 'application/dxf');
    res.setHeader('Content-Disposition', `attachment; filename="Orbix-${req.params.projectId}-sheet${req.query.sheet || 1}.dxf"`);
    res.send(dxf);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/project/:projectId/gcode', async (req, res) => {
  try {
    const nc = await manufacturingService.exportGCode(req.params.projectId, req.user, {
      labelCode: req.query.label || null
    });
    res.setHeader('Content-Type', 'text/plain');
    res.setHeader('Content-Disposition', `attachment; filename="Orbix-${req.params.projectId}.nc"`);
    res.send(nc);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/project/:projectId/work-order', async (req, res) => {
  try {
    const workOrder = await manufacturingService.createWorkOrder(req.params.projectId, req.user, req.body || {});
    res.json({ success: true, workOrder });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.patch('/work-orders/:id/status', async (req, res) => {
  try {
    const workOrder = await manufacturingService.updateWorkOrderStatus(
      req.params.id,
      req.body && req.body.status,
      req.user,
      req.body && req.body.note
    );
    res.json({ success: true, workOrder });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/offcuts', async (req, res) => {
  try {
    const offcuts = await manufacturingService.listOffcuts(req.query.status || 'available');
    res.json({ success: true, offcuts });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

module.exports = router;
