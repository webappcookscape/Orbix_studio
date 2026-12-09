#!/usr/bin/env node
/**
 * Restore an exported/recovered Orbix Studio project JSON directly into the VPS PostgreSQL database.
 *
 * Usage on VPS:
 *   node scripts/restore_project_to_db.js /path/to/recovered_Mr_Senthil_Kumar_proj_mxfsesnbmsmj.json manikandanidd02@gmail.com
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const fileArg = process.argv[2];
const ownerEmailArg = (process.argv[3] || 'manikandanidd02@gmail.com').trim().toLowerCase();

if (!fileArg) {
  console.error('Usage: node scripts/restore_project_to_db.js <project-json-path> [ownerEmail]');
  process.exit(1);
}

const absPath = path.resolve(fileArg);
if (!fs.existsSync(absPath)) {
  console.error('File not found:', absPath);
  process.exit(1);
}

async function main() {
  const raw = JSON.parse(fs.readFileSync(absPath, 'utf8'));
  const proj = (raw && raw.data && raw.data.plan) ? raw.data : raw;
  const meta = (proj && proj.meta) || {};
  const id = String(proj.id || meta.id || raw.id || '').trim();
  if (!id) throw new Error('Project JSON is missing an "id"');

  const plan = (proj.plan && typeof proj.plan === 'object') ? proj.plan : {};
  const walls = Array.isArray(plan.walls) ? plan.walls.length : 0;
  const units = Array.isArray(plan.furniture) ? plan.furniture.length : 0;
  if (walls === 0 && units === 0) {
    throw new Error(`Refusing to restore empty project ${id} (0 walls, 0 units)`);
  }

  const nowMs = Date.now();
  proj.id = id;
  proj.plan = Object.assign({}, plan, {
    _projectId: id,
    _lastModified: nowMs,
    _serverSavedAt: nowMs
  });
  proj.meta = Object.assign({}, meta, {
    id,
    dateModified: new Date(nowMs).toISOString()
  });

  const { prisma } = require(path.join(ROOT, 'server', 'config', 'prisma.js'));

  // Resolve target owner in DB (case-insensitive)
  let owner = null;
  if (ownerEmailArg && prisma.user && typeof prisma.user.findMany === 'function') {
    const users = await prisma.user.findMany().catch(() => []);
    owner = (Array.isArray(users) ? users : []).find(
      (u) => u && String(u.email || '').toLowerCase() === ownerEmailArg
    ) || null;
  }

  const existing = await prisma.project.findUnique({ where: { id } }).catch(() => null);
  const title = String(meta.title || raw.title || 'Restored Project').trim();
  const client = String(meta.clientName || raw.client || title).trim();
  const createdBy = (owner && owner.id) || (existing && existing.createdBy) || proj.createdBy || 'usr_mwgm6naiix4k';
  const ownerName = (owner && owner.name) || (existing && existing.ownerName) || meta.designerName || 'MANIKANDAN K';
  const ownerEmail = (owner && owner.email) || (existing && existing.ownerEmail) || ownerEmailArg;

  const payload = {
    title,
    client,
    type: String(meta.projectType || (existing && existing.type) || 'Modular Interiors'),
    status: String(meta.status || (existing && existing.status) || 'Draft'),
    createdBy,
    ownerName,
    ownerEmail,
    unitsCount: units,
    boardsEst: Number(existing && existing.boardsEst) || Math.max(1, units * 2),
    data: proj
  };

  let result;
  if (existing) {
    result = await prisma.project.update({
      where: { id },
      data: payload
    });
    console.log('✓ Updated existing VPS project:', result.id);
  } else {
    result = await prisma.project.create({
      data: Object.assign({ id }, payload)
    });
    console.log('✓ Created VPS project:', result.id);
  }

  const savedPlan = (result.data && result.data.plan) || {};
  console.log('  Title     :', result.title);
  console.log('  Owner     :', result.ownerName, `<${result.ownerEmail}>`, `(${result.createdBy})`);
  console.log('  Walls     :', Array.isArray(savedPlan.walls) ? savedPlan.walls.length : 0);
  console.log('  Units     :', Array.isArray(savedPlan.furniture) ? savedPlan.furniture.length : 0);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Restore failed:', err);
    process.exit(1);
  });
