#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════════
// ORBIX STUDIO — Project JSON Exporter CLI (VPS & Local)
// Usage:
//   node scripts/export-project.js                  # List recent projects
//   node scripts/export-project.js --latest         # Export the most recent project
//   node scripts/export-project.js <id-or-name>     # Export by ID or Title/Client
//   node scripts/export-project.js <id> [out.json]  # Export to custom destination
// ═══════════════════════════════════════════════════════════════════════════════

const path = require('path');
const fs = require('fs');

const ROOT_DIR = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(ROOT_DIR, '.env') });
require('dotenv').config();

const { prisma, checkDatabaseConnection } = require('../server/config/prisma');

function sanitizeFilename(name) {
  return String(name || 'project')
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/\s+/g, '_')
    .slice(0, 60);
}

function formatProjectForExport(p) {
  if (!p) return null;
  const rawData = (p.data && typeof p.data === 'object') ? p.data : {};
  const details = (rawData.details && typeof rawData.details === 'object') ? rawData.details : {};
  const meta = (rawData.meta && typeof rawData.meta === 'object') ? rawData.meta : {};

  // Extract plan
  let plan = rawData.plan || p.plan || null;
  while (plan && plan.plan && (plan.plan.walls || plan.plan.furniture || plan.plan.rooms)) {
    plan = plan.plan;
  }
  if (!plan) {
    plan = { walls: [], openings: [], rooms: [], furniture: [], stairs: [] };
  }

  const exportObj = {
    schemaVersion: '1.0.0',
    id: p.id,
    title: p.title || p.name || details.title || meta.title || 'Untitled CAD Project',
    client: p.client || details.client || details.clientName || meta.clientName || '',
    type: p.type || 'Modular CAD',
    status: p.status || 'Draft',
    ownerName: p.ownerName || p.owner_name || details.designerName || 'Modular Designer',
    ownerEmail: p.ownerEmail || p.owner_email || 'designer@orbixstudio.io',
    createdAt: p.createdAt || p.created_at || new Date().toISOString(),
    updatedAt: p.updatedAt || p.updated_at || new Date().toISOString(),
    meta: {
      id: p.id,
      title: p.title || p.name || details.title || meta.title || 'Untitled CAD Project',
      clientName: p.client || details.client || details.clientName || meta.clientName || '',
      phone: p.contact_number || details.contactNumber || details.phone || '',
      siteAddress: p.location || details.location || details.siteAddress || '',
      designerName: p.bh_name || details.bhName || details.designerName || '',
      cpCode: p.cp_code || details.cpCode || details.quoteId || '',
      dateCreated: p.createdAt || p.created_at || new Date().toISOString(),
      dateModified: p.updatedAt || p.updated_at || new Date().toISOString(),
      ...meta,
      ...details
    },
    plan: plan,
    units: rawData.units || p.units || (plan && plan.furniture) || [],
    rateCard: rawData.rateCard || p.rateCard || null,
    // Preserve full raw payload to ensure 100% fidelity on re-import
    ...rawData
  };

  // Ensure top-level id, title, plan are never overwritten by rawData keys
  exportObj.id = p.id;
  exportObj.plan = plan;

  return exportObj;
}

async function listProjects(limit = 25) {
  try {
    const list = await prisma.project.findMany({
      orderBy: { updatedAt: 'desc' },
      take: limit
    });
    return list || [];
  } catch (err) {
    console.warn('[Export] Database query failed, checking fallback stores:', err.message);
    const storePath = path.join(ROOT_DIR, 'data', 'projects_store.json');
    if (fs.existsSync(storePath)) {
      try {
        const arr = JSON.parse(fs.readFileSync(storePath, 'utf8'));
        if (Array.isArray(arr)) {
          return arr
            .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0))
            .slice(0, limit);
        }
      } catch (_) {}
    }
    return [];
  }
}

async function findProject(query) {
  if (!query) return null;
  const qLower = String(query).toLowerCase().trim();

  // 1. Try exact ID
  try {
    const exact = await prisma.project.findUnique({
      where: { id: query.trim() }
    });
    if (exact) return exact;
  } catch (_) {}

  // 2. Fetch all and search
  const all = await listProjects(200);
  // Match ID exact or prefix
  let match = all.find(p => p && p.id && String(p.id).toLowerCase() === qLower);
  if (match) return match;

  match = all.find(p => p && p.id && String(p.id).toLowerCase().includes(qLower));
  if (match) return match;

  // Match title or client
  match = all.find(p => {
    if (!p) return false;
    const title = String(p.title || p.name || '').toLowerCase();
    const client = String(p.client || '').toLowerCase();
    return title.includes(qLower) || client.includes(qLower);
  });
  if (match) return match;

  return null;
}

async function main() {
  const args = process.argv.slice(2);
  const arg1 = args[0] ? args[0].trim() : '';
  const outArg = args[1] ? args[1].trim() : '';

  console.log('\n═════════════════════════════════════════════════════════════════════');
  console.log('       ORBIX STUDIO — PROJECT EXPORTER & SCP PACKAGER                ');
  console.log('═════════════════════════════════════════════════════════════════════');

  // If no arguments or list flag, show available projects
  if (!arg1 || arg1 === '--list' || arg1 === '-l' || arg1 === 'list' || arg1 === '--help' || arg1 === '-h') {
    console.log('\nLoading available projects...\n');
    const projects = await listProjects(30);

    if (!projects || projects.length === 0) {
      console.log('No projects found in database or local stores.');
      process.exit(0);
    }

    console.log('Available Projects:');
    console.log('---------------------------------------------------------------------');
    projects.forEach((p, idx) => {
      const idxStr = String(idx + 1).padStart(2, ' ');
      const title = (p.title || p.name || 'Untitled').slice(0, 32).padEnd(32, ' ');
      const client = (p.client || '—').slice(0, 18).padEnd(18, ' ');
      const date = (p.updatedAt || p.createdAt || '').toString().slice(0, 10);
      console.log(`[${idxStr}] ${p.id.padEnd(24, ' ')} | ${title} | ${client} | ${date}`);
    });
    console.log('---------------------------------------------------------------------');
    console.log('\nHow to export a project:');
    console.log('  1. Export by ID:     node scripts/export-project.js <project_id>');
    console.log('  2. Export by Title:  node scripts/export-project.js "<title_or_client>"');
    console.log('  3. Export Latest:    node scripts/export-project.js --latest\n');
    process.exit(0);
  }

  let project = null;

  if (arg1 === '--latest' || arg1 === '-latest' || arg1 === 'latest') {
    console.log('Fetching most recently modified project...');
    const list = await listProjects(1);
    if (!list || list.length === 0) {
      console.error('Error: No projects found in database.');
      process.exit(1);
    }
    project = list[0];
  } else {
    console.log(`Searching for project matching: "${arg1}"...`);
    project = await findProject(arg1);
  }

  if (!project) {
    console.error(`\n❌ Error: Could not find any project matching "${arg1}".`);
    console.log('Run `node scripts/export-project.js` to see the full list of projects.\n');
    process.exit(1);
  }

  // Format into clean standard project JSON
  const exported = formatProjectForExport(project);
  const jsonContent = JSON.stringify(exported, null, 2);

  // Determine destination path
  const exportsDir = path.join(ROOT_DIR, 'exports');
  if (!fs.existsSync(exportsDir)) {
    try { fs.mkdirSync(exportsDir, { recursive: true }); } catch (_) {}
  }

  const cleanTitle = sanitizeFilename(project.title || project.name || 'project');
  const defaultFilename = `project-${project.id}-${cleanTitle}.json`;
  const destPath = outArg ? path.resolve(process.cwd(), outArg) : path.join(exportsDir, defaultFilename);

  fs.writeFileSync(destPath, jsonContent, 'utf8');

  // Also write/update convenient fixed shortcut file: ./exported-project.json
  const shortcutPath = path.join(ROOT_DIR, 'exported-project.json');
  try {
    fs.writeFileSync(shortcutPath, jsonContent, 'utf8');
  } catch (_) {}

  // Gather stats
  const stat = fs.statSync(destPath);
  const sizeKb = (stat.size / 1024).toFixed(1);
  const plan = exported.plan || {};
  const wallsCount = Array.isArray(plan.walls) ? plan.walls.length : 0;
  const openingsCount = Array.isArray(plan.openings) ? plan.openings.length : 0;
  const roomsCount = Array.isArray(plan.rooms) ? plan.rooms.length : 0;
  const unitsCount = Array.isArray(plan.furniture) ? plan.furniture.length : 0;

  console.log('\n✔ PROJECT EXPORTED SUCCESSFULLY!\n');
  console.log('Project Details:');
  console.log('---------------------------------------------------------------------');
  console.log(`  ID:          ${exported.id}`);
  console.log(`  Title:       ${exported.title}`);
  console.log(`  Client:      ${exported.client || '—'}`);
  console.log(`  Status:      ${exported.status}`);
  console.log(`  Elements:    ${wallsCount} Walls, ${openingsCount} Openings, ${roomsCount} Rooms, ${unitsCount} Units`);
  console.log(`  File Size:   ${sizeKb} KB`);
  console.log(`  Saved To:    ${destPath}`);
  console.log('---------------------------------------------------------------------');

  // Determine VPS download paths for SCP command
  const vpsProjectPath = '/home/deploy/orbix_studio';
  const relDestPath = path.relative(ROOT_DIR, destPath).replace(/\\/g, '/');
  const vpsFullPath = `${vpsProjectPath}/${relDestPath}`;
  const vpsShortcutPath = `${vpsProjectPath}/exported-project.json`;

  console.log('\n📥 HOW TO DOWNLOAD VIA SCP TO YOUR LOCAL COMPUTER:');
  console.log('═════════════════════════════════════════════════════════════════════');
  console.log('Open PowerShell / Terminal on your LOCAL computer and run either:\n');
  console.log(`  # Option 1 (Named project file):`);
  console.log(`  scp deploy@studio.orbixdesigns.com:${vpsFullPath} ./`);
  console.log(`  # (Or if using root user):`);
  console.log(`  scp root@studio.orbixdesigns.com:${vpsFullPath} ./\n`);
  console.log(`  # Option 2 (Convenient standard file):`);
  console.log(`  scp deploy@studio.orbixdesigns.com:${vpsShortcutPath} ./exported-project.json\n`);
  console.log('═════════════════════════════════════════════════════════════════════\n');

  process.exit(0);
}

main().catch(err => {
  console.error('\n❌ Export Error:', err);
  process.exit(1);
});
