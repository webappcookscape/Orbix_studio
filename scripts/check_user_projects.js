#!/usr/bin/env node
/**
 * Diagnostic script: inspect all projects & deletion/activity history for a user email
 * Usage: node scripts/check_user_projects.js manikandanidd02@gmail.com
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const TARGET_EMAIL = (process.argv[2] || 'manikandanidd02@gmail.com').trim().toLowerCase();

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (e) {
    return fallback;
  }
}

function summarizeProject(p) {
  const data = (p && p.data && typeof p.data === 'object') ? p.data : {};
  const plan = (data.plan && typeof data.plan === 'object') ? data.plan : {};
  const walls = Array.isArray(plan.walls) ? plan.walls.length : 0;
  const units = Array.isArray(plan.furniture) ? plan.furniture.length : 0;
  const lights = Array.isArray(plan.lights) ? plan.lights.length : 0;
  return {
    id: p.id,
    title: p.title || data.title || '(untitled)',
    createdBy: p.createdBy || '',
    ownerEmail: p.ownerEmail || data.ownerEmail || '',
    walls,
    units,
    lights,
    updatedAt: p.updatedAt || '',
    createdAt: p.createdAt || ''
  };
}

async function main() {
  console.log(`\n=== Checking projects & delete logs for: ${TARGET_EMAIL} ===\n`);

  // 1. Check local JSON stores
  const usersStore = readJsonSafe(path.join(ROOT, 'data', 'users_store.json'), []);
  const projectsStore = readJsonSafe(path.join(ROOT, 'data', 'projects_store.json'), []);
  const sharesStore = readJsonSafe(path.join(ROOT, 'data', 'shares_store.json'), []);
  const activityLogs = readJsonSafe(path.join(ROOT, 'server', 'data', 'app-activity-logs.json'), []);

  const matchedUsers = (Array.isArray(usersStore) ? usersStore : []).filter(
    (u) => u && String(u.email || '').toLowerCase() === TARGET_EMAIL
  );
  const userIds = new Set(matchedUsers.map((u) => u.id).filter(Boolean));

  console.log('1) Local users_store.json matches:', matchedUsers.length);
  matchedUsers.forEach((u) => console.log(`   - ${u.id} | ${u.name} | ${u.email} | role=${u.role}`));

  const localProjects = (Array.isArray(projectsStore) ? projectsStore : []).filter((p) => {
    if (!p) return false;
    const d = p.data || {};
    const emailMatch = String(p.ownerEmail || d.ownerEmail || '').toLowerCase() === TARGET_EMAIL;
    const idMatch = userIds.has(p.createdBy) || userIds.has(d.createdBy);
    const jsonMatch = JSON.stringify(p).toLowerCase().includes(TARGET_EMAIL);
    return emailMatch || idMatch || jsonMatch;
  });

  console.log('\n2) Local projects_store.json matches:', localProjects.length);
  localProjects.forEach((p) => console.log('  ', JSON.stringify(summarizeProject(p))));

  const localShares = (Array.isArray(sharesStore) ? sharesStore : []).filter((s) =>
    JSON.stringify(s || {}).toLowerCase().includes(TARGET_EMAIL) ||
    Array.from(userIds).some((uid) => JSON.stringify(s || {}).includes(uid))
  );
  console.log('\n3) Local shares_store.json matches:', localShares.length);
  localShares.forEach((s) => console.log('  ', JSON.stringify(s)));

  // 2. Check activity logs for user actions & any DELETE events
  const logsArr = Array.isArray(activityLogs) ? activityLogs : [];
  const userLogs = logsArr.filter((l) => {
    if (!l) return false;
    const s = JSON.stringify(l).toLowerCase();
    return s.includes(TARGET_EMAIL) || Array.from(userIds).some((uid) => s.includes(String(uid).toLowerCase()));
  });
  const deleteLogs = logsArr.filter((l) => {
    if (!l) return false;
    const act = String(l.action || l.method || l.type || l.event || '').toLowerCase();
    const url = String(l.path || l.url || l.endpoint || '').toLowerCase();
    return act.includes('delete') || url.includes('/api/projects/') && act === 'delete';
  });

  console.log(`\n4) Activity logs mentioning user (${userLogs.length} total, showing last 20):`);
  userLogs.slice(-20).forEach((l) => {
    console.log(`   - [${l.timestamp || l.createdAt || ''}] ${l.userEmail || l.userId || ''} | ${l.method || ''} ${l.path || l.action || ''} | project=${l.projectId || ''}`);
  });

  console.log(`\n5) Project DELETE events in app-activity-logs.json (${deleteLogs.length} total, showing last 20):`);
  deleteLogs.slice(-20).forEach((l) => {
    console.log(`   - [${l.timestamp || l.createdAt || ''}] by=${l.userEmail || l.userName || l.userId || 'unknown'} | ${l.method || ''} ${l.path || l.action || ''} | ${l.details ? JSON.stringify(l.details) : ''}`);
  });

  // 3. Check PostgreSQL / Prisma if configured
  try {
    const prismaCfg = require(path.join(ROOT, 'server', 'config', 'prisma.js'));
    const prisma = prismaCfg && prismaCfg.prisma;
    if (prisma && prisma.user && prisma.project) {
      const allDbUsers = await prisma.user.findMany().catch(() => []);
      const dbMatchedUsers = (Array.isArray(allDbUsers) ? allDbUsers : []).filter(
        (u) => u && String(u.email || '').toLowerCase() === TARGET_EMAIL
      );
      dbMatchedUsers.forEach((u) => { if (u.id) userIds.add(u.id); });
      console.log('\n6) Prisma/DB matching users:', dbMatchedUsers.length);
      dbMatchedUsers.forEach((u) => console.log(`   - ${u.id} | ${u.name} | ${u.email} | role=${u.role}`));

      const dbProjects = await prisma.project.findMany().catch(() => []);
      const filteredDbProjects = (Array.isArray(dbProjects) ? dbProjects : []).filter((p) => {
        if (!p) return false;
        if (userIds.has(p.createdBy)) return true;
        return JSON.stringify(p).toLowerCase().includes(TARGET_EMAIL);
      });
      console.log('7) Prisma/DB projects for user:', filteredDbProjects.length);
      filteredDbProjects.forEach((p) => console.log('  ', JSON.stringify(summarizeProject(p))));

      if (prisma.activityLog && typeof prisma.activityLog.findMany === 'function') {
        const dbLogs = await prisma.activityLog.findMany({ take: 500 }).catch(() => []);
        const dbDeletes = (Array.isArray(dbLogs) ? dbLogs : []).filter((l) =>
          String(l.action || l.method || l.path || '').toLowerCase().includes('delete')
        );
        console.log('8) Prisma/DB delete activity logs:', dbDeletes.length);
        dbDeletes.slice(-20).forEach((l) => console.log('  ', JSON.stringify(l)));
      }
    }
  } catch (e) {
    console.log('\n6) Prisma/DB check skipped or offline:', e.message);
  }
}

main().catch((err) => {
  console.error('Error:', err);
  process.exit(1);
});
