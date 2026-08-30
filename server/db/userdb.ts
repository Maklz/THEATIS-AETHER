// User persistence via Node.js built-in SQLite (node:sqlite, stable in Node 24).
// Falls back to the in-memory array when the module is unavailable.
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';

// server.ts runs as an ES module ("type": "module" in package.json), where the bare
// `require` global does not exist. `node:sqlite`'s DatabaseSync is used synchronously
// everywhere in this file (every userDb method is sync, and callers — register/login
// routes — depend on that), so converting to `await import()` would ripple through the
// whole auth flow. `createRequire` is Node's documented way to get a working synchronous
// require inside ESM. Without it this silently fell back to the in-memory store on every
// startup — "node:sqlite unavailable... require is not defined" — so accounts (and now
// the premium flag added below) never survived a server restart.
const require = createRequire(import.meta.url);

export interface StoredUser {
  email: string;
  passwordHash: string;
  channels: string[];
  registeredAt: string;
  isPremium: boolean;
  plan: string;
  emailVerified?: boolean;
}

interface UserRow {
  email: string;
  password_hash: string;
  channels: string;
  registered_at: string;
  is_premium: number;
  plan: string;
  email_verified: number;
}

interface PendingPaymentRow {
  order_id: string;
  email: string;
  plan_tier: string;
  created_at: string;
}

// Ensure ./data directory exists next to the project root.
const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'users.sqlite');

let db: any = null;

function openDb(): any {
  try {
    const { DatabaseSync } = require('node:sqlite');
    const instance = new DatabaseSync(DB_PATH);
    instance.exec(`
      CREATE TABLE IF NOT EXISTS users (
        email         TEXT PRIMARY KEY,
        password_hash TEXT NOT NULL,
        channels      TEXT NOT NULL DEFAULT '[]',
        registered_at TEXT NOT NULL,
        is_premium    INTEGER NOT NULL DEFAULT 0,
        plan          TEXT NOT NULL DEFAULT 'free',
        email_verified INTEGER NOT NULL DEFAULT 0
      );
    `);
    instance.exec(`
      CREATE TABLE IF NOT EXISTS pending_payments (
        order_id    TEXT PRIMARY KEY,
        email       TEXT NOT NULL,
        plan_tier   TEXT NOT NULL,
        created_at  TEXT NOT NULL
      );
    `);
    // Migration for databases created before is_premium existed.
    const cols = instance.prepare("PRAGMA table_info(users)").all() as { name: string }[];
    if (!cols.some(c => c.name === 'is_premium')) {
      instance.exec('ALTER TABLE users ADD COLUMN is_premium INTEGER NOT NULL DEFAULT 0');
    }
    if (!cols.some(c => c.name === 'plan')) {
      instance.exec("ALTER TABLE users ADD COLUMN plan TEXT NOT NULL DEFAULT 'free'");
    }
    if (!cols.some(c => c.name === 'email_verified')) {
      instance.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0');
    }
    return instance;
  } catch (err) {
    console.warn('[UserDB] node:sqlite unavailable, using in-memory fallback:', (err as Error).message);
    return null;
  }
}

// Singleton — open once on first use.
function getDb(): any {
  if (db === null) db = openDb();
  return db;
}

export const userDb = {
  isAvailable(): boolean {
    return getDb() !== null;
  },

  findByEmail(email: string): StoredUser | null {
    const instance = getDb();
    if (!instance) return null;
    const row = instance.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
    if (!row) return null;
    return rowToUser(row);
  },

  emailExists(email: string): boolean {
    const instance = getDb();
    if (!instance) return false;
    return !!instance.prepare('SELECT 1 FROM users WHERE email = ?').get(email);
  },

  insert(user: StoredUser): void {
    const instance = getDb();
    if (!instance) return;
    instance.prepare(
      'INSERT INTO users (email, password_hash, channels, registered_at, is_premium, plan, email_verified) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(user.email, user.passwordHash, JSON.stringify(user.channels), user.registeredAt, user.isPremium ? 1 : 0, user.plan || 'free', user.emailVerified ? 1 : 0);
  },

  setEmailVerified(email: string, value: boolean): void {
    const instance = getDb();
    if (!instance) return;
    instance.prepare('UPDATE users SET email_verified = ? WHERE email = ?').run(value ? 1 : 0, email);
  },

  updateChannels(email: string, channels: string[]): void {
    const instance = getDb();
    if (!instance) return;
    instance.prepare('UPDATE users SET channels = ? WHERE email = ?').run(JSON.stringify(channels), email);
  },

  /**
   * Records the purchased billing plan for a user. Called ONLY from a verified
   * payment-gateway webhook (see server.ts /api/v2/payments/webhook/*) — never from
   * client-supplied state. `isPremium` is derived from `plan !== 'free'` so the four
   * marketing tiers (each a distinct planTier + amount) are recorded as distinct
   * events instead of a single binary flag.
   */
  setPlan(email: string, plan: string): void {
    const instance = getDb();
    if (!instance) return;
    const isPrem = plan && plan !== 'free' ? 1 : 0;
    instance.prepare('UPDATE users SET plan = ?, is_premium = ? WHERE email = ?').run(plan || 'free', isPrem, email);
  },

  createPendingPayment(orderId: string, email: string, planTier: string): void {
    const instance = getDb();
    if (!instance) return;
    instance.prepare(
      'INSERT INTO pending_payments (order_id, email, plan_tier, created_at) VALUES (?, ?, ?, ?)'
    ).run(orderId, email, planTier, new Date().toISOString());
  },

  getPendingPayment(orderId: string): { email: string; planTier: string } | null {
    const instance = getDb();
    if (!instance) return null;
    const row = instance.prepare('SELECT email, plan_tier FROM pending_payments WHERE order_id = ?').get(orderId) as PendingPaymentRow | undefined;
    if (!row) return null;
    return { email: row.email, planTier: row.plan_tier };
  },

  deletePendingPayment(orderId: string): void {
    const instance = getDb();
    if (!instance) return;
    instance.prepare('DELETE FROM pending_payments WHERE order_id = ?').run(orderId);
  },

  all(): StoredUser[] {
    const instance = getDb();
    if (!instance) return [];
    return (instance.prepare('SELECT * FROM users').all() as UserRow[]).map(rowToUser);
  },
};

function rowToUser(row: UserRow): StoredUser {
  const plan = row.plan || 'free';
  return {
    email: row.email,
    passwordHash: row.password_hash,
    channels: JSON.parse(row.channels),
    registeredAt: row.registered_at,
    isPremium: (row.is_premium ? true : false) || plan !== 'free',
    plan,
    emailVerified: !!row.email_verified,
  };
}
