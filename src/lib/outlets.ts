import { runQuery } from '@/db/pg-client';

export interface OutletRecord {
  outletId: string;
  name: string;
  code: string;
  address: string;
  isCentralKitchen: boolean;
  isActive: boolean;
  aliases: string[];
  createdAt: string;
  updatedAt: string;
}

interface DbOutletRow {
  outlet_id: string;
  name: string;
  code: string;
  address: string | null;
  is_central_kitchen: boolean;
  is_active: boolean;
  aliases: string | null;
  created_at: string;
  updated_at: string;
}

function escSql(val: string): string {
  return val.replace(/\0/g, '').replace(/'/g, "''");
}

export function parseAliases(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((a): a is string => typeof a === 'string' && a.trim().length > 0) : [];
  } catch {
    return [];
  }
}

function toOutletRecord(row: DbOutletRow): OutletRecord {
  return {
    outletId: row.outlet_id,
    name: row.name,
    code: row.code,
    address: row.address || '',
    isCentralKitchen: Boolean(row.is_central_kitchen),
    isActive: Boolean(row.is_active),
    aliases: parseAliases(row.aliases),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

let outletsTableReady = false;

export async function ensureOutletsTable(): Promise<void> {
  if (outletsTableReady) return;
  await runQuery(`
    CREATE TABLE IF NOT EXISTS dim_outlets (
      outlet_id          TEXT PRIMARY KEY,
      name               TEXT NOT NULL,
      code               TEXT NOT NULL,
      address            TEXT DEFAULT '',
      is_central_kitchen BOOLEAN NOT NULL DEFAULT FALSE,
      is_active          BOOLEAN NOT NULL DEFAULT TRUE,
      aliases            TEXT NOT NULL DEFAULT '[]',
      created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const countRows = await runQuery<{ cnt: number }>(`SELECT COUNT(*)::INT AS cnt FROM dim_outlets`);
  if ((countRows[0]?.cnt ?? 0) === 0) {
    await runQuery(`
      INSERT INTO dim_outlets (outlet_id, name, code, address, is_central_kitchen, is_active, aliases)
      VALUES
        ('OUT-GREENVILLE', 'Greenville', 'GRV', 'Jakarta Barat (Greenville)', FALSE, TRUE, '["Greenville","Tyfel Coffee Greenville","Herbox Greenville","People Pasta Greenville","LA Breakfast Club Greenville"]'),
        ('OUT-CENTRAL-KITCHEN', 'Central Kitchen', 'CK1', 'Commissary & Catering Prep', TRUE, TRUE, '["Central Kitchen","Commissary","CK","Catering Kitchen"]')
      ON CONFLICT (outlet_id) DO NOTHING;
    `);
  }

  outletsTableReady = true;
}

export async function listOutlets(): Promise<OutletRecord[]> {
  await ensureOutletsTable();
  const rows = await runQuery<DbOutletRow>(`
    SELECT outlet_id, name, code, address, is_central_kitchen, is_active, aliases, created_at, updated_at
    FROM dim_outlets
    ORDER BY is_central_kitchen ASC, name ASC
  `);
  return rows.map(toOutletRecord);
}

export async function upsertOutlet(input: {
  outletId?: string;
  name: string;
  code: string;
  address?: string;
  isCentralKitchen?: boolean;
  isActive?: boolean;
  aliases?: string[];
}): Promise<OutletRecord> {
  await ensureOutletsTable();
  const cleanCode = input.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const outletId = (input.outletId || `OUT-${cleanCode || Date.now()}`).trim();
  const cleanAliases = [...new Set((input.aliases || []).map((a) => a.trim()).filter(Boolean))];

  const rows = await runQuery<DbOutletRow>(`
    INSERT INTO dim_outlets (outlet_id, name, code, address, is_central_kitchen, is_active, aliases, updated_at)
    VALUES (
      '${escSql(outletId)}',
      '${escSql(input.name.trim())}',
      '${escSql(cleanCode || outletId)}',
      '${escSql((input.address || '').trim())}',
      ${Boolean(input.isCentralKitchen)},
      ${input.isActive !== false},
      '${escSql(JSON.stringify(cleanAliases))}',
      NOW()
    )
    ON CONFLICT (outlet_id) DO UPDATE SET
      name = EXCLUDED.name,
      code = EXCLUDED.code,
      address = EXCLUDED.address,
      is_central_kitchen = EXCLUDED.is_central_kitchen,
      is_active = EXCLUDED.is_active,
      aliases = EXCLUDED.aliases,
      updated_at = NOW()
    RETURNING outlet_id, name, code, address, is_central_kitchen, is_active, aliases, created_at, updated_at
  `);

  return toOutletRecord(rows[0]);
}

export async function deleteOutlet(outletId: string): Promise<boolean> {
  await ensureOutletsTable();
  await runQuery(`DELETE FROM dim_outlets WHERE outlet_id = '${escSql(outletId)}'`);
  return true;
}

/**
 * Pure helper: resolves a raw POS/aggregator/attendance branch string to a canonical OutletRecord.
 */
export function resolveCanonicalOutlet(
  rawName: string | null | undefined,
  outlets: OutletRecord[]
): OutletRecord | null {
  const norm = (rawName || '').trim().toLowerCase();
  if (!norm) return null;

  for (const o of outlets) {
    if (
      o.outletId.toLowerCase() === norm ||
      o.name.toLowerCase() === norm ||
      o.code.toLowerCase() === norm
    ) {
      return o;
    }
    if (o.aliases.some((a) => a.toLowerCase() === norm)) {
      return o;
    }
  }

  // Partial substring match fallback for aggregator store names like "Herbox - Greenville"
  for (const o of outlets) {
    if (norm.includes(o.name.toLowerCase())) {
      return o;
    }
  }
  return null;
}
