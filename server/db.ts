import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  SavedParty,
  StoreBundleQuote,
  StoreFeePolicy,
  StoreProductQuote,
} from '../shared/index.ts';

const DB_PATH =
  process.env.DB_PATH ||
  path.resolve(process.cwd(), 'data', 'party-planner.sqlite');

let dbInstance: DatabaseSync | null = null;

function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS parties (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      config_json TEXT NOT NULL,
      products_json TEXT NOT NULL,
      assumptions_json TEXT NOT NULL,
      chat_history_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS store_quotes (
      id TEXT PRIMARY KEY,
      establishment_id TEXT NOT NULL,
      city TEXT NOT NULL,
      postal_code TEXT NOT NULL,
      serving_profile TEXT NOT NULL,
      quote_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS store_bundles (
      id TEXT PRIMARY KEY,
      establishment_id TEXT NOT NULL,
      city TEXT NOT NULL,
      postal_code TEXT NOT NULL,
      bundle_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS store_fee_policies (
      establishment_id TEXT PRIMARY KEY,
      policy_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  dbInstance = db;
  return db;
}

interface PartyRow {
  id: string;
  name: string;
  config_json: string;
  products_json: string;
  assumptions_json: string;
  chat_history_json: string;
  created_at: string;
  updated_at: string;
}

function rowToParty(row: PartyRow): SavedParty {
  return {
    id: row.id,
    config: JSON.parse(row.config_json),
    products: JSON.parse(row.products_json),
    assumptions: JSON.parse(row.assumptions_json),
    chatHistory: JSON.parse(row.chat_history_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listParties(): SavedParty[] {
  const db = getDb();
  const stmt = db.prepare('SELECT * FROM parties ORDER BY updated_at DESC');
  const rows = stmt.all() as unknown as PartyRow[];
  return rows.map(rowToParty);
}

export function getPartyById(id: string): SavedParty | null {
  const db = getDb();
  const stmt = db.prepare('SELECT * FROM parties WHERE id = ?');
  const row = stmt.get(id) as unknown as PartyRow | undefined;
  return row ? rowToParty(row) : null;
}

export function upsertParty(party: SavedParty): SavedParty {
  const db = getDb();
  const now = new Date().toISOString();
  const existing = getPartyById(party.id);
  const createdAt = existing?.createdAt ?? party.createdAt ?? now;
  const updatedAt = now;

  const stmt = db.prepare(`
    INSERT INTO parties (
      id, name, config_json, products_json, assumptions_json, chat_history_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      config_json = excluded.config_json,
      products_json = excluded.products_json,
      assumptions_json = excluded.assumptions_json,
      chat_history_json = excluded.chat_history_json,
      updated_at = excluded.updated_at
  `);

  stmt.run(
    party.id,
    party.config.name || 'Untitled Party',
    JSON.stringify(party.config),
    JSON.stringify(party.products),
    JSON.stringify(party.assumptions),
    JSON.stringify(party.chatHistory ?? []),
    createdAt,
    updatedAt,
  );

  return {
    ...party,
    createdAt,
    updatedAt,
  };
}

export function deletePartyById(id: string): boolean {
  const db = getDb();
  const stmt = db.prepare('DELETE FROM parties WHERE id = ?');
  const result = stmt.run(id);
  return Number(result.changes) > 0;
}

// ============================================================================
// Store Product Quotes, Restaurant Bundles & Fee Policies (Local Price Book)
// ============================================================================

export function listStoreQuotes(filters?: {
  establishmentId?: string;
  city?: string;
  postalCode?: string;
  servingProfile?: string;
}): StoreProductQuote[] {
  const db = getDb();
  const clauses: string[] = [];
  const params: string[] = [];

  if (filters?.establishmentId) {
    clauses.push('establishment_id = ?');
    params.push(filters.establishmentId);
  }
  if (filters?.servingProfile) {
    clauses.push('serving_profile = ?');
    params.push(filters.servingProfile);
  }
  if (filters?.postalCode) {
    clauses.push('(postal_code = ? OR postal_code = "")');
    params.push(filters.postalCode);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const stmt = db.prepare(
    `SELECT quote_json FROM store_quotes ${where} ORDER BY updated_at DESC`,
  );
  const rows = stmt.all(...params) as unknown as Array<{ quote_json: string }>;
  return rows.map((r) => JSON.parse(r.quote_json) as StoreProductQuote);
}

export function upsertStoreQuote(quote: StoreProductQuote): StoreProductQuote {
  const db = getDb();
  const now = new Date().toISOString();
  const normalized: StoreProductQuote = {
    ...quote,
    lastVerifiedAt: quote.lastVerifiedAt || now,
  };
  const stmt = db.prepare(`
    INSERT INTO store_quotes (
      id, establishment_id, city, postal_code, serving_profile, quote_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      establishment_id = excluded.establishment_id,
      city = excluded.city,
      postal_code = excluded.postal_code,
      serving_profile = excluded.serving_profile,
      quote_json = excluded.quote_json,
      updated_at = excluded.updated_at
  `);
  stmt.run(
    normalized.id,
    normalized.establishmentId,
    normalized.city || '',
    normalized.postalCode || '',
    normalized.servingProfile,
    JSON.stringify(normalized),
    now,
  );
  return normalized;
}

export function deleteStoreQuoteById(id: string): boolean {
  const db = getDb();
  const result = db.prepare('DELETE FROM store_quotes WHERE id = ?').run(id);
  return Number(result.changes) > 0;
}

export function listStoreBundles(filters?: {
  establishmentId?: string;
  postalCode?: string;
}): StoreBundleQuote[] {
  const db = getDb();
  const clauses: string[] = [];
  const params: string[] = [];

  if (filters?.establishmentId) {
    clauses.push('establishment_id = ?');
    params.push(filters.establishmentId);
  }
  if (filters?.postalCode) {
    clauses.push('(postal_code = ? OR postal_code = "")');
    params.push(filters.postalCode);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const stmt = db.prepare(
    `SELECT bundle_json FROM store_bundles ${where} ORDER BY updated_at DESC`,
  );
  const rows = stmt.all(...params) as unknown as Array<{ bundle_json: string }>;
  return rows.map((r) => JSON.parse(r.bundle_json) as StoreBundleQuote);
}

export function upsertStoreBundle(bundle: StoreBundleQuote): StoreBundleQuote {
  const db = getDb();
  const now = new Date().toISOString();
  const normalized: StoreBundleQuote = {
    ...bundle,
    lastVerifiedAt: bundle.lastVerifiedAt || now,
  };
  const stmt = db.prepare(`
    INSERT INTO store_bundles (
      id, establishment_id, city, postal_code, bundle_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      establishment_id = excluded.establishment_id,
      city = excluded.city,
      postal_code = excluded.postal_code,
      bundle_json = excluded.bundle_json,
      updated_at = excluded.updated_at
  `);
  stmt.run(
    normalized.id,
    normalized.establishmentId,
    normalized.city || '',
    normalized.postalCode || '',
    JSON.stringify(normalized),
    now,
  );
  return normalized;
}

export function deleteStoreBundleById(id: string): boolean {
  const db = getDb();
  const result = db.prepare('DELETE FROM store_bundles WHERE id = ?').run(id);
  return Number(result.changes) > 0;
}

export function listStoreFeePolicies(): StoreFeePolicy[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT policy_json FROM store_fee_policies')
    .all() as unknown as Array<{ policy_json: string }>;
  return rows.map((r) => JSON.parse(r.policy_json) as StoreFeePolicy);
}

export function upsertStoreFeePolicy(policy: StoreFeePolicy): StoreFeePolicy {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO store_fee_policies (establishment_id, policy_json, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(establishment_id) DO UPDATE SET
      policy_json = excluded.policy_json,
      updated_at = excluded.updated_at
  `).run(policy.establishmentId, JSON.stringify(policy), now);
  return policy;
}
