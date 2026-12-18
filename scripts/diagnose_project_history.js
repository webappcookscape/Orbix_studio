#!/usr/bin/env node
/**
 * Diagnostic script for VPS: investigate why a project's recent changes didn't persist.
 * Usage:
 *   node scripts/diagnose_project_history.js "warranty.cookscape@gmail.com" "stalin"
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const TARGET_EMAIL = (process.argv[2] || 'warranty.cookscape@gmail.com').trim().toLowerCase();
const SEARCH_TERM = (process.argv[3] || 'stalin').trim().toLowerCase();

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (e) {
    return fallback;
  }
}

function fmtIST(val) {
  if (!val) return '-';
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: true });
}

function summarizeProject(p, source) {
  const data = (p && p.data && typeof p.data === 'object') ? p.data : {};
  const plan = (data.plan && typeof data.plan === 'object') ? data.plan : {};
  const meta = (data.meta && typeof data.meta === 'object') ? data.meta : {};
  return {
    source,
    id: p.id,
    title: p.title || meta.title || data.title || '(untitled)',
    createdBy: p.createdBy || '',
    walls: Array.isArray(plan.walls) ? plan.walls.length : 0,
    units: Array.isArray(plan.furniture) ? plan.furniture.length : 0,
    lights: Array.isArray(plan.lights) ? plan.lights.length : 0,
    updatedAt_IST: fmtIST(p.updatedAt),
    planLastModified_IST: fmtIST(plan._lastModified || meta.dateModified),
    createdAt_IST: fmtIST(p.createdAt)
  };
}

async function main() {
  console.log(`\n=== VPS PROJECT DIAGNOSTIC ===`);
  console.log(`User Email : ${TARGET_EMAIL}`);
  console.log(`Search Term: "${SEARCH_TERM}"\n`);

  const userIds = new Set();
  const matchedProjectIds = new Set();

  // 1. Check PostgreSQL / Prisma
  let prisma = null;
  try {
    const prismaCfg = require(path.join(ROOT, 'server', 'config', 'prisma.js'));
    prisma = prismaCfg && prismaCfg.prisma;
  } catch (e) {
    console.log('Prisma init skipped:', e.message);
  }

  if (prisma && prisma.user && prisma.project) {
    const users = await prisma.user.findMany().catch(() => []);
    const matchedUsers = users.filter((u) => u && String(u.email || '').toLowerCase() === TARGET_EMAIL);
    console.log(`1) DB Users matching ${TARGET_EMAIL}:`, matchedUsers.length);
    matchedUsers.forEach((u) => {
      userIds.add(u.id);
      console.log(`   - ${u.id} | ${u.name} | ${u.email} | role=${u.role}`);
    });

    const projects = await prisma.project.findMany().catch(() => []);
    const projMatches = projects.filter((p) => {
      if (!p) return false;
      const t = String(p.title || (p.data && p.data.meta && p.data.meta.title) || '').toLowerCase();
      return t.includes(SEARCH_TERM) || (SEARCH_TERM && JSON.stringify(p.data && p.data.meta || {}).toLowerCase().includes(SEARCH_TERM));
    });
    console.log(`\n2) DB Projects matching "${SEARCH_TERM}":`, projMatches.length);
    projMatches.forEach((p) => {
      matchedProjectIds.add(p.id);
      console.log('  ', JSON.stringify(summarizeProject(p, 'postgres')));
    });

    if (prisma.projectFork) {
      const forks = await prisma.projectFork.findMany().catch(() => []);
      const relForks = forks.filter((f) => matchedProjectIds.has(f.parentProjectId) || matchedProjectIds.has(f.forkedProjectId) || userIds.has(f.forkedBy));
      console.log(`\n3) DB ProjectForks related:`, relForks.length);
      relForks.forEach((f) => console.log('  ', JSON.stringify(f)));
    }

    if (prisma.projectShare) {
      const shares = await prisma.projectShare.findMany().catch(() => []);
      const relShares = shares.filter((s) => matchedProjectIds.has(s.projectId) || userIds.has(s.userId) || String(s.sharedWithEmail || '').toLowerCase() === TARGET_EMAIL);
      console.log(`\n4) DB ProjectShares related:`, relShares.length);
      relShares.forEach((s) => console.log('  ', JSON.stringify(s)));
    }

    if (prisma.clientQuote) {
      const quotes = await prisma.clientQuote.findMany().catch(() => []);
      const relQuotes = quotes.filter((q) => matchedProjectIds.has(q.projectId) || JSON.stringify(q).toLowerCase().includes(SEARCH_TERM));
      console.log(`\n5) DB ClientQuotes matching:`, relQuotes.length);
      relQuotes.forEach((q) => console.log(`   - ${q.id} | proj=${q.projectId} | by=${q.createdBy} | updated=${fmtIST(q.updatedAt)} | title=${q.title || ''}`));
    }
  }

  // 2. Check local JSON stores (in case server wrote to fallback store or old cache)
  const localProjects = readJsonSafe(path.join(ROOT, 'data', 'projects_store.json'), []);
  const jsonMatches = (Array.isArray(localProjects) ? localProjects : []).filter((p) =>
    JSON.stringify(p || {}).toLowerCase().includes(SEARCH_TERM)
  );
  console.log(`\n6) Local data/projects_store.json matches:`, jsonMatches.length);
  jsonMatches.forEach((p) => {
    if (p && p.id) matchedProjectIds.add(p.id);
    console.log('  ', JSON.stringify(summarizeProject(p, 'projects_store.json')));
  });

  // 3. Check Activity Logs (PUT/POST/DELETE/401/403/500 around user or project)
  const logFile = path.join(ROOT, 'server', 'data', 'app-activity-logs.json');
  const logs = readJsonSafe(logFile, []);
  const relLogs = (Array.isArray(logs) ? logs : []).filter((l) => {
    if (!l) return false;
    const raw = JSON.stringify(l).toLowerCase();
    if (raw.includes(TARGET_EMAIL)) return true;
    for (const uid of userIds) if (raw.includes(String(uid).toLowerCase())) return true;
    for (const pid of matchedProjectIds) if (raw.includes(String(pid).toLowerCase())) return true;
    return false;
  });

  console.log(`\n7) Activity Logs for user/project (${relLogs.length} total, showing last 40):`);
  relLogs.slice(-40).forEach((l) => {
    const ts = fmtIST(l.timestamp || l.createdAt);
    const who = l.userEmail || l.userId || '-';
    const act = `${l.method || ''} ${l.path || l.action || ''}`.trim();
    const st = l.statusCode || l.status || '';
    const extra = l.details ? ` | ${JSON.stringify(l.details).slice(0, 140)}` : '';
    console.log(`   - [${ts}] ${who} | ${act} | status=${st}${extra}`);
  });

  console.log('\nDone.\n');
}

main().catch((err) => {
  console.error('Diagnostic failed:', err);
  process.exit(1);
});
