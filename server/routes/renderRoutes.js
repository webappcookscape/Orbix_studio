// ═══════════════════════════════════════════════════════════════════════════════
// ORBIX STUDIO — Cloud Raytracing Render Routes
// ═══════════════════════════════════════════════════════════════════════════════

const express = require('express');
const router = express.Router();
const renderController = require('../controllers/renderController');
const { requireAuth, requireAdmin } = require('../middlewares/authMiddleware');

// All cloud render routes require an authenticated session
router.use(requireAuth);

// Blender availability & status
router.get('/status', renderController.getBlenderStatus);

// Job lifecycle
router.post('/jobs', renderController.createRenderJob);
router.get('/jobs', renderController.listRenderJobs);
router.get('/jobs/:id', renderController.getRenderJob);
router.post('/jobs/:id/cancel', renderController.cancelRenderJob);
router.post('/queue/clear', requireAdmin, renderController.clearRenderQueue);

// Output image serving & downloading
router.get('/output/:filename', renderController.serveOutput);

module.exports = router;
