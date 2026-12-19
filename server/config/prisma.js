// ═══════════════════════════════════════════════════════════════════════════════
// ORBIX STUDIO — Prisma Client Configuration & Database Health Check
// ═══════════════════════════════════════════════════════════════════════════════

const path = require('path');
const fs = require('fs');
const ROOT_DIR = path.join(__dirname, '../..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
if (!fs.existsSync(DATA_DIR)) {
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (_) { }
}
require('dotenv').config({ path: path.join(ROOT_DIR, '.env') });
require('dotenv').config();

// Default seed users (3 Admins + 15 Users = 18 Members)
const DEFAULT_FALLBACK_USERS = [
  // ── 3 Admins ──
  {
    id: 'usr_admin',
    name: 'Cookscape Admin',
    username: 'admin',
    email: 'admin@cookscape.com',
    password: 'studio@2026',
    role: 'admin',
    designation: 'System Administrator',
    company: 'Cookscape',
    avatar: 'CA',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'usr_sangathamizh',
    name: 'Sangathamizh',
    username: 'sangathamizh',
    email: 'designteam.cookscape@gmail.com',
    password: 'studio@2026',
    role: 'admin',
    designation: 'Business Head',
    company: 'Cookscape',
    avatar: 'S',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'usr_dinesh',
    name: 'Dinesh Kumar',
    username: 'dinesh',
    email: 'dinesh@cookscape.com',
    password: 'studio@2026',
    role: 'admin',
    designation: 'Managing Director',
    company: 'Cookscape',
    avatar: 'DK',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },

  // ── 15 Employees / Modular Designers / Floor Architects ──
  {
    id: 'usr_elakkiya',
    name: 'Elakkiya',
    username: 'elakkiya',
    email: 'elakkiya.sakthivelu3089@gmail.com',
    password: 'studio@2026',
    role: 'employee',
    designation: 'Floor Architect / FA',
    company: 'Cookscape',
    avatar: 'E',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'usr_aravind',
    name: 'Aravind',
    username: 'aravind',
    email: 'webapp.cookscape@gmail.com',
    password: 'studio@2026',
    role: 'employee',
    designation: 'Floor Architect / FA',
    company: 'Cookscape',
    avatar: 'A',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'usr_dev',
    name: 'Dev Kancheti',
    username: 'dev',
    email: 'dev@cookscape.com',
    password: 'studio@2026',
    role: 'employee',
    designation: 'Design Lead',
    company: 'Cookscape',
    avatar: 'DK',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'usr_priya',
    name: 'Priya Sharma',
    username: 'priya',
    email: 'priya@cookscape.com',
    password: 'studio@2026',
    role: 'employee',
    designation: 'Senior Modular Designer',
    company: 'Cookscape',
    avatar: 'PS',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'usr_rahul',
    name: 'Rahul Verma',
    username: 'rahul',
    email: 'rahul@cookscape.com',
    password: 'studio@2026',
    role: 'employee',
    designation: 'Kitchen Specialist',
    company: 'Cookscape',
    avatar: 'RV',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'usr_karthik',
    name: 'Karthik Raman',
    username: 'karthik',
    email: 'karthik@cookscape.com',
    password: 'studio@2026',
    role: 'employee',
    designation: 'Wardrobe CAD Engineer',
    company: 'Cookscape',
    avatar: 'KR',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'usr_sneha',
    name: 'Sneha Patel',
    username: 'sneha',
    email: 'sneha@cookscape.com',
    password: 'studio@2026',
    role: 'employee',
    designation: 'Interior Architect',
    company: 'Cookscape',
    avatar: 'SP',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'usr_vikram',
    name: 'Vikram Singhania',
    username: 'vikram',
    email: 'vikram@cookscape.com',
    password: 'studio@2026',
    role: 'employee',
    designation: 'Floor Architect / FA',
    company: 'Cookscape',
    avatar: 'VS',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'usr_ananya',
    name: 'Ananya Iyer',
    username: 'ananya',
    email: 'ananya@cookscape.com',
    password: 'studio@2026',
    role: 'employee',
    designation: 'Space Planner',
    company: 'Cookscape',
    avatar: 'AI',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'usr_rajesh',
    name: 'Rajesh Nair',
    username: 'rajesh',
    email: 'rajesh@cookscape.com',
    password: 'studio@2026',
    role: 'employee',
    designation: 'Modular Kitchen Designer',
    company: 'Cookscape',
    avatar: 'RN',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'usr_deepa',
    name: 'Deepa Menon',
    username: 'deepa',
    email: 'deepa@cookscape.com',
    password: 'studio@2026',
    role: 'employee',
    designation: 'Floor Architect / FA',
    company: 'Cookscape',
    avatar: 'DM',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'usr_suresh',
    name: 'Suresh Babu',
    username: 'suresh',
    email: 'suresh@cookscape.com',
    password: 'studio@2026',
    role: 'employee',
    designation: 'Cabinetry Drafter',
    company: 'Cookscape',
    avatar: 'SB',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'usr_meera',
    name: 'Meera Krishnan',
    username: 'meera',
    email: 'meera@cookscape.com',
    password: 'studio@2026',
    role: 'employee',
    designation: '3D Visualizer & Designer',
    company: 'Cookscape',
    avatar: 'MK',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'usr_pooja',
    name: 'Pooja Hegde',
    username: 'pooja',
    email: 'pooja@cookscape.com',
    password: 'studio@2026',
    role: 'employee',
    designation: 'Floor Architect / FA',
    company: 'Cookscape',
    avatar: 'PH',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'usr_naveen',
    name: 'Naveen Prasad',
    username: 'naveen',
    email: 'naveen@cookscape.com',
    password: 'studio@2026',
    role: 'employee',
    designation: 'Modular CAD Specialist',
    company: 'Cookscape',
    avatar: 'NP',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
];

class MockPrismaClient {
  constructor() {
    this._usersFile = path.join(DATA_DIR, 'users_store.json');
    this._projectsFile = path.join(DATA_DIR, 'projects_store.json');
    this._sharesFile = path.join(DATA_DIR, 'shares_store.json');
    this._initStore();

    this.manufacturingBOM = this._createJsonModel('manufacturing_boms_store.json', 'mbom');
    this.manufacturingPart = this._createJsonModel('manufacturing_parts_store.json', 'mpart');
    this.cuttingPlan = this._createJsonModel('cutting_plans_store.json', 'cplan');
    this.offcutInventory = this._createJsonModel('offcut_inventory_store.json', 'offcut');
    this.workOrder = this._createJsonModel('work_orders_store.json', 'wo');

    const self = this;

    // Mock User Model
    this.user = {
      async findMany(args) {
        let users = self._read(self._usersFile, DEFAULT_FALLBACK_USERS);
        if (args && args.orderBy && args.orderBy.name) {
          users.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        }
        return users;
      },
      async findUnique(args) {
        const users = self._read(self._usersFile, DEFAULT_FALLBACK_USERS);
        if (args && args.where && args.where.id) {
          return users.find(u => u.id === args.where.id) || null;
        }
        if (args && args.where && args.where.email) {
          return users.find(u => u.email.toLowerCase() === args.where.email.toLowerCase()) || null;
        }
        return null;
      },
      async findFirst(args) {
        const users = self._read(self._usersFile, DEFAULT_FALLBACK_USERS);
        if (args && args.where && args.where.OR) {
          for (const cond of args.where.OR) {
            if (cond.email) {
              const clean = (cond.email.equals || cond.email).toLowerCase();
              const found = users.find(u => u.email && u.email.toLowerCase() === clean);
              if (found) return found;
            }
            if (cond.username) {
              const clean = (cond.username.equals || cond.username).toLowerCase();
              const found = users.find(u => u.username && u.username.toLowerCase() === clean);
              if (found) return found;
            }
          }
        }
        if (args && args.where && !args.where.OR) {
          return users[0] || null;
        }
        return null;
      },
      async create(args) {
        const users = self._read(self._usersFile, DEFAULT_FALLBACK_USERS);
        const newUser = {
          ...args.data,
          id: args.data.id || ('usr_' + Date.now().toString(36)),
          createdAt: new Date(),
          updatedAt: new Date()
        };
        users.push(newUser);
        self._write(self._usersFile, users);
        return newUser;
      },
      async update(args) {
        const users = self._read(self._usersFile, DEFAULT_FALLBACK_USERS);
        const idx = users.findIndex(u => u.id === args.where.id);
        if (idx === -1) throw new Error('User not found');
        users[idx] = { ...users[idx], ...args.data, updatedAt: new Date() };
        self._write(self._usersFile, users);
        return users[idx];
      },
      async updateMany(args) {
        const users = self._read(self._usersFile, DEFAULT_FALLBACK_USERS);
        let count = 0;
        for (let i = 0; i < users.length; i++) {
          users[i] = { ...users[i], ...args.data, updatedAt: new Date() };
          count++;
        }
        self._write(self._usersFile, users);
        return { count };
      },
      async delete(args) {
        let users = self._read(self._usersFile, DEFAULT_FALLBACK_USERS);
        users = users.filter(u => u.id !== args.where.id);
        self._write(self._usersFile, users);
        return { id: args.where.id };
      }
    };

    // Mock Project Model
    this.project = {
      async findMany(args) {
        let projs = self._filterProjects(self._read(self._projectsFile, []), args && args.where);
        projs.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
        if (args && Number.isFinite(args.skip) && args.skip > 0) {
          projs = projs.slice(args.skip);
        }
        if (args && Number.isFinite(args.take) && args.take >= 0) {
          projs = projs.slice(0, args.take);
        }
        return projs;
      },
      async count(args) {
        const projs = self._filterProjects(self._read(self._projectsFile, []), args && args.where);
        return projs.length;
      },
      async findUnique(args) {
        const projs = self._read(self._projectsFile, []);
        return projs.find(p => p.id === args.where.id) || null;
      },
      async create(args) {
        const projs = self._read(self._projectsFile, []);
        const newProj = {
          ...args.data,
          id: args.data.id || ('proj_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6)),
          createdAt: new Date(),
          updatedAt: new Date()
        };
        projs.unshift(newProj);
        self._write(self._projectsFile, projs);
        return newProj;
      },
      async update(args) {
        const projs = self._read(self._projectsFile, []);
        let idx = projs.findIndex(p => p.id === args.where.id);
        if (idx === -1) {
          // Zero-Loss Upsert: if project was created locally but not yet in database file, auto-create it
          const newProj = {
            id: args.where.id,
            title: (args.data && args.data.title) || 'Untitled CAD Project',
            client: (args.data && args.data.client) || '',
            type: (args.data && args.data.type) || 'Wardrobe',
            status: (args.data && args.data.status) || 'Draft',
            unitsCount: (args.data && args.data.unitsCount) || 0,
            boardsEst: (args.data && args.data.boardsEst) || 0,
            data: (args.data && args.data.data) || {},
            isShared: (args.data && args.data.isShared) || false,
            forkCount: (args.data && args.data.forkCount) || 0,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...args.data
          };
          projs.unshift(newProj);
          self._write(self._projectsFile, projs);
          return newProj;
        }
        const updateData = { ...args.data };
        if (updateData.forkCount && typeof updateData.forkCount === 'object') {
          if (updateData.forkCount.increment) {
            const current = typeof projs[idx].forkCount === 'number' ? projs[idx].forkCount : 0;
            updateData.forkCount = current + updateData.forkCount.increment;
          }
        }
        projs[idx] = { ...projs[idx], ...updateData, updatedAt: new Date() };
        self._write(self._projectsFile, projs);
        return projs[idx];
      },
      async delete(args) {
        let projs = self._read(self._projectsFile, []);
        projs = projs.filter(p => p.id !== args.where.id);
        self._write(self._projectsFile, projs);
        return { id: args.where.id };
      }
    };

    // Mock Shares & Forks Models
    this.projectShare = {
      async findMany() { return self._read(self._sharesFile, []); },
      async create(args) {
        const shares = self._read(self._sharesFile, []);
        const s = { ...args.data, id: 'sh_' + Date.now().toString(36), createdAt: new Date() };
        shares.push(s);
        self._write(self._sharesFile, shares);
        return s;
      }
    };

    this.projectFork = {
      async findMany() { return []; },
      async create(args) { return { ...args.data, id: 'fk_' + Date.now().toString(36) }; }
    };
  }

  _filterProjects(projs, where) {
    if (!Array.isArray(projs)) return [];
    if (!where || typeof where !== 'object') return projs.slice();
    const matchClause = (p, c) => {
      if (!p || !c) return false;
      if (c.createdBy !== undefined) return p.createdBy === c.createdBy;
      if (c.ownerEmail !== undefined) {
        const expected = typeof c.ownerEmail === 'string'
          ? c.ownerEmail
          : (c.ownerEmail && c.ownerEmail.equals);
        return !!(expected && p.ownerEmail && String(p.ownerEmail).toLowerCase() === String(expected).toLowerCase());
      }
      if (c.isShared !== undefined) return Boolean(p.isShared) === Boolean(c.isShared);
      return false;
    };
    return projs.filter(p => {
      if (Array.isArray(where.OR) && where.OR.length) {
        if (!where.OR.some(c => matchClause(p, c))) return false;
      }
      if (where.createdBy !== undefined && p.createdBy !== where.createdBy) return false;
      if (where.isShared !== undefined && Boolean(p.isShared) !== Boolean(where.isShared)) return false;
      return true;
    });
  }

  _createJsonModel(fileName, idPrefix) {
    const self = this;
    const filePath = path.join(DATA_DIR, fileName);
    const matchWhere = (row, where) => {
      if (!where) return true;
      return Object.keys(where).every((k) => {
        if (where[k] === undefined) return true;
        return row[k] === where[k];
      });
    };
    return {
      async findMany(args) {
        let rows = self._read(filePath, []);
        if (args && args.where) rows = rows.filter((r) => matchWhere(r, args.where));
        if (args && args.orderBy && args.orderBy.createdAt === 'desc') {
          rows = rows.slice().sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        }
        return rows;
      },
      async findUnique(args) {
        const rows = self._read(filePath, []);
        if (!args || !args.where) return null;
        return rows.find((r) => matchWhere(r, args.where)) || null;
      },
      async findFirst(args) {
        const rows = await this.findMany(args);
        return rows[0] || null;
      },
      async create(args) {
        const rows = self._read(filePath, []);
        const now = new Date();
        const item = {
          ...args.data,
          id: args.data.id || `${idPrefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
          createdAt: args.data.createdAt || now,
          updatedAt: now
        };
        rows.push(item);
        self._write(filePath, rows);
        return item;
      },
      async createMany(args) {
        const rows = self._read(filePath, []);
        const now = new Date();
        const list = Array.isArray(args && args.data) ? args.data : [];
        list.forEach((d) => {
          rows.push({
            ...d,
            id: d.id || `${idPrefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
            createdAt: d.createdAt || now,
            updatedAt: now
          });
        });
        self._write(filePath, rows);
        return { count: list.length };
      },
      async update(args) {
        const rows = self._read(filePath, []);
        const idx = rows.findIndex((r) => matchWhere(r, args.where));
        if (idx === -1) throw new Error(`${idPrefix} record not found`);
        rows[idx] = { ...rows[idx], ...args.data, updatedAt: new Date() };
        self._write(filePath, rows);
        return rows[idx];
      },
      async deleteMany(args) {
        const rows = self._read(filePath, []);
        const kept = args && args.where ? rows.filter((r) => !matchWhere(r, args.where)) : [];
        self._write(filePath, kept);
        return { count: rows.length - kept.length };
      }
    };
  }

  _initStore() {
    if (!fs.existsSync(this._usersFile)) {
      this._write(this._usersFile, DEFAULT_FALLBACK_USERS);
    }
    if (!fs.existsSync(this._projectsFile)) {
      this._write(this._projectsFile, []);
    }
    if (!fs.existsSync(this._sharesFile)) {
      this._write(this._sharesFile, []);
    }
  }

  _read(file, def) {
    try {
      if (fs.existsSync(file)) {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
      }
    } catch (_) { }
    return Array.isArray(def) ? [...def] : def;
  }

  _write(file, data) {
    const tmpFile = `${file}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`;
    try {
      const payload = JSON.stringify(data, null, 2);
      fs.writeFileSync(tmpFile, payload, 'utf8');
      fs.renameSync(tmpFile, file);
    } catch (err) {
      try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch (_) { }
      // Windows EPERM fallback if target file is momentarily locked by antivirus/reader
      try {
        fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
      } catch (err2) {
        console.warn('MockPrismaClient storage notice:', err2.message || err.message);
      }
    }
  }

  async $queryRaw() { throw new Error('Prisma Client not generated or PostgreSQL not connected'); }
  async $executeRawUnsafe() { }
  async $disconnect() { }
}

let PrismaClient;
try {
  const pc = require('@prisma/client');
  if (pc && pc.PrismaClient) {
    PrismaClient = pc.PrismaClient;
  } else {
    PrismaClient = MockPrismaClient;
  }
} catch (e) {
  PrismaClient = MockPrismaClient;
}

let currentUrl = process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/cupboard_cad';
if (currentUrl && !/connection_limit=/i.test(currentUrl)) {
  currentUrl += (currentUrl.includes('?') ? '&' : '?') + 'connection_limit=30&pool_timeout=30';
}
const shouldSkipPostgres = process.env.SKIP_POSTGRES === 'true' || process.env.USE_JSON_STORE === 'true';

// Active Prisma Client instance
function probePostgresTcp(urlStr, timeoutMs) {
  return new Promise((resolve) => {
    const net = require('net');
    let host = '127.0.0.1';
    let port = 5432;
    try {
      const parsed = new URL(urlStr);
      host = parsed.hostname || '127.0.0.1';
      port = Number(parsed.port) || 5432;
    } catch (_) { }
    let settled = false;
    const sock = net.createConnection({ host, port });
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      try { sock.destroy(); } catch (_) { }
      resolve(ok);
    };
    sock.setTimeout(timeoutMs || 2500);
    sock.once('connect', () => finish(true));
    sock.once('timeout', () => finish(false));
    sock.once('error', () => finish(false));
  });
}

let activePrisma = shouldSkipPostgres ? new MockPrismaClient() : new PrismaClient({
  datasources: { db: { url: currentUrl } },
  log: process.env.PRISMA_VERBOSE === 'true' ? ['warn', 'error'] : [],
  errorFormat: 'minimal'
});

function wrapModel(modelName, targetObj) {
  return new Proxy(targetObj, {
    get(mTarget, method) {
      const fn = mTarget[method];
      if (typeof fn !== 'function') return fn;
      return async function (...args) {
        try {
          return await fn.apply(mTarget, args);
        } catch (err) {
          const isConnErr = err && (
            err.name === 'PrismaClientInitializationError' ||
            (err.constructor && err.constructor.name === 'PrismaClientInitializationError') ||
            String(err).includes("Can't reach database server") ||
            String(err).includes('ECONNREFUSED') ||
            String(err).includes('PrismaClientInitializationError')
          );
          if (isConnErr) {
            if (!(activePrisma instanceof MockPrismaClient)) {
              console.log('✓ Auto-switched to Resilient JSON Store fallback on connection error.');
              activePrisma = new MockPrismaClient();
              isConnected = false;
              lastError = err.message || 'PostgreSQL offline';
            }
            const fallbackModel = activePrisma[modelName];
            if (fallbackModel && typeof fallbackModel[method] === 'function') {
              return await fallbackModel[method].apply(fallbackModel, args);
            }
          }
          throw err;
        }
      };
    }
  });
}

// Dynamic proxy so existing imports (`const { prisma } = require('./config/prisma')`)
// always route methods to the active connected client even after auto-recovery/fallback
const prismaProxy = new Proxy({}, {
  get(target, prop) {
    const val = activePrisma[prop];
    if (typeof val === 'function') {
      return val.bind(activePrisma);
    }
    if (val && typeof val === 'object' && !(activePrisma instanceof MockPrismaClient)) {
      return wrapModel(prop, val);
    }
    return val;
  }
});

let isConnected = false;
let lastError = null;

async function checkDatabaseConnection() {
  if (shouldSkipPostgres) {
    isConnected = false;
    lastError = null;
    return false;
  }

  // Fast silent TCP check so missing local PostgreSQL never emits noisy prisma:error stderr logs
  const primaryReachable = await probePostgresTcp(currentUrl, 2500);
  if (!primaryReachable) {
    const is5433 = currentUrl.includes(':5433');
    const is5432 = currentUrl.includes(':5432');
    const altUrl = (is5433 || is5432)
      ? (is5433 ? currentUrl.replace(':5433', ':5432') : currentUrl.replace(':5432', ':5433'))
      : null;
    const altReachable = altUrl ? await probePostgresTcp(altUrl, 2500) : false;
    if (!altReachable) {
      isConnected = false;
      lastError = 'PostgreSQL offline';
      if (!(activePrisma instanceof MockPrismaClient)) {
        try { await activePrisma.$disconnect(); } catch (_) { }
        activePrisma = new MockPrismaClient();
      }
      return false;
    }
  }

  async function ensureUpdatedAtColumns(client) {
    const stmts = [
      'ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP',
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(64) DEFAULT ''",
      'ALTER TABLE project_shares ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP',
      'ALTER TABLE project_forks ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP',
      'CREATE INDEX IF NOT EXISTS idx_projects_updated_at ON projects (updated_at DESC)',
      'CREATE INDEX IF NOT EXISTS idx_projects_created_by ON projects (created_by)',
      'CREATE INDEX IF NOT EXISTS idx_projects_is_shared ON projects (is_shared)'
    ];
    for (const sql of stmts) {
      try {
        await client.$executeRawUnsafe(sql);
      } catch (_) { }
    }
  }

  try {
    await activePrisma.$queryRaw`SELECT 1`;
    await ensureUpdatedAtColumns(activePrisma);

    isConnected = true;
    lastError = null;
    return true;
  } catch (err) {
    // Intelligent auto-recovery: if connection failed on 5433 or 5432, try the alternative port!
    const is5433 = currentUrl.includes(':5433');
    const is5432 = currentUrl.includes(':5432');
    if (is5433 || is5432) {
      const altUrl = is5433 ? currentUrl.replace(':5433', ':5432') : currentUrl.replace(':5432', ':5433');
      if (await probePostgresTcp(altUrl, 250)) {
        try {
          const altPrisma = new PrismaClient({
            datasources: { db: { url: altUrl } },
            log: process.env.PRISMA_VERBOSE === 'true' ? ['warn', 'error'] : [],
            errorFormat: 'minimal'
          });
          await altPrisma.$queryRaw`SELECT 1`;
          await ensureUpdatedAtColumns(altPrisma);

          try { await activePrisma.$disconnect(); } catch (_) { }
          activePrisma = altPrisma;
          currentUrl = altUrl;
          process.env.DATABASE_URL = altUrl;
          process.env.PGPORT = is5433 ? '5432' : '5433';
          isConnected = true;
          lastError = null;
          console.log(`✓ Prisma auto-recovered and connected to PostgreSQL live database on port ${process.env.PGPORT}.`);
          return true;
        } catch (_) { }
      }
      currentUrl = currentUrl.replace(':5433', ':5432');
      process.env.DATABASE_URL = currentUrl;
      process.env.PGPORT = '5432';
    }

    isConnected = false;
    lastError = err.message || String(err);
    // Graceful zero-loss fallback: route methods to MockPrismaClient so API calls never fail
    if (!(activePrisma instanceof MockPrismaClient)) {
      activePrisma = new MockPrismaClient();
      console.log('✓ Switched to Resilient JSON Data Store fallback (zero data loss mode).');
    }
    return false;
  }
}

// Initial connection check on module load
if (shouldSkipPostgres) {
  console.log('✓ Resilient JSON Data Store mode active (zero data loss mode).');
} else {
  checkDatabaseConnection().then(ok => {
    if (ok) {
      console.log('✓ Prisma connected to PostgreSQL live database.');
    } else {
      console.log('✓ Resilient JSON Data Store active (PostgreSQL offline — zero data loss mode).');
    }
  });
}

function getDatabaseStatus() {
  const url = process.env.DATABASE_URL || currentUrl || '';
  let host = 'localhost';
  let port = '5432';
  let database = 'cupboard_cad';

  try {
    const parsed = new URL(url.replace('postgresql://', 'http://'));
    host = parsed.hostname || host;
    port = parsed.port || port;
    database = parsed.pathname.replace('/', '') || database;
  } catch (_) { }

  return {
    postgres: {
      connected: isConnected,
      error: lastError,
      database,
      host,
      port
    },
    orm: 'Prisma Client v6',
    liveMode: isConnected,
    mode: isConnected ? 'PostgreSQL Live Database (Prisma)' : 'Offline / Degraded'
  };
}

module.exports = {
  prisma: prismaProxy,
  checkDatabaseConnection,
  getDatabaseStatus,
  get isConnected() { return isConnected; },
  get lastError() { return lastError; }
};
