import fs from 'fs';
import os from 'os';
import path from 'path';
import postgres from 'postgres';

export interface DbQueryResult {
  columnNames: () => string[];
  getRows: () => Promise<unknown[][]>;
}

export interface DbConnection {
  run: (sql: string) => Promise<DbQueryResult>;
  closeSync: () => void;
}

export interface DbInstance {
  connect: () => Promise<DbConnection>;
}

const TMP_DIR = process.env.VERCEL ? '/tmp' : os.tmpdir();

export function getRawReportsReadDirs(): string[] {
  const candidates = [
    process.env.RAW_REPORTS_DIR,
    path.join(TMP_DIR, 'reports', 'raw'),
    path.join(process.cwd(), 'data', 'raw'),
    path.resolve(process.cwd(), '../reports/raw'),
  ].filter((d): d is string => Boolean(d));
  return Array.from(new Set(candidates)).filter((d) => fs.existsSync(d));
}

export function getRawReportsWriteDir(): string {
  if (process.env.RAW_REPORTS_DIR) return process.env.RAW_REPORTS_DIR;
  if (process.env.VERCEL) {
    return path.join(TMP_DIR, 'reports', 'raw');
  }
  const bundledRaw = path.join(process.cwd(), 'data', 'raw');
  if (fs.existsSync(bundledRaw)) return bundledRaw;
  return path.resolve(process.cwd(), '../reports/raw');
}

export function sqlEscape(val: string): string {
  return val.replace(/'/g, "''");
}

const DEFAULT_LAYERBASE_SQL_ENDPOINT = 'https://api.sage.cloud.layerbase.dev/sql';
const DEFAULT_LAYERBASE_QUERY_URL =
  'https://tyfel-cockpit-poor-hedge.sage.cloud.layerbase.dev/v1/databases/36373641-c5db-463e-975c-0d636a0c92c5/query';

let envLocalLoaded = false;
function ensureLocalEnvLoaded(): void {
  if (envLocalLoaded) return;
  envLocalLoaded = true;
  if (process.env.DATABASE_URL || process.env.LAYERBASE_CONNECTION_STRING || process.env.LAYERBASE_API_KEY) {
    return;
  }
  try {
    const envPath = path.join(process.cwd(), '.env.local');
    if (!fs.existsSync(envPath)) return;
    const content = fs.readFileSync(envPath, 'utf-8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      const val = line.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch {
    // ignore env read errors
  }
}

const STRING_ID_COLUMNS = new Set([
  'order_id',
  'external_id',
  'short_id',
  'dedup_id',
  'item_dedup_id',
  'recipe_id',
  'attendance_id',
  'period_key',
  'clock_in',
  'clock_out',
  'shift_start_time',
  'shift_start_override',
  'work_date',
  'work_date_str',
  'max_d',
  'min_d',
  'dt',
  'date',
  'day',
  'customer_id',
  'package_id',
  'delivery_id',
  'delivery_date',
  'start_date',
  'manual_last_date',
  'phone',
  'raw_sheet_val',
]);

// Postgres OIDs: 20 = INT8, 21 = INT2, 23 = INT4, 700 = FLOAT4, 701 = FLOAT8, 1700 = NUMERIC
const NUMERIC_PG_OIDS = new Set([20, 21, 23, 700, 701, 1700]);

function normalizePgValue(val: unknown, colName: string, dataTypeID?: number): unknown {
  if (typeof val === 'string' && dataTypeID && NUMERIC_PG_OIDS.has(dataTypeID)) {
    const num = Number(val);
    if (!Number.isNaN(num)) return num;
  }
  if (typeof val === 'string' && /^-?\d+$/.test(val) && !STRING_ID_COLUMNS.has(colName.toLowerCase())) {
    const num = Number(val);
    if (Number.isSafeInteger(num)) {
      return num;
    }
  }
  return val;
}

const QUERY_CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 500;

interface CachedQueryEntry {
  rows: unknown[];
  expiresAt: number;
}

const globalForDbCache = globalThis as unknown as {
  __fnbQueryResultCache?: Map<string, CachedQueryEntry>;
  __fnbInFlightQueries?: Map<string, Promise<unknown[]>>;
  __postgresClient?: postgres.Sql;
};

const queryResultCache =
  globalForDbCache.__fnbQueryResultCache ||
  (globalForDbCache.__fnbQueryResultCache = new Map<string, CachedQueryEntry>());

const inFlightQueries =
  globalForDbCache.__fnbInFlightQueries ||
  (globalForDbCache.__fnbInFlightQueries = new Map<string, Promise<unknown[]>>());

export function invalidateQueryCache(): void {
  queryResultCache.clear();
  inFlightQueries.clear();
}

function normalizeSqlKey(sql: string): string {
  return sql.trim().replace(/\s+/g, ' ');
}

function isMutatingSql(sql: string): boolean {
  const trimmed = sql.trim().replace(/^\/\*[\s\S]*?\*\/\s*/, '');
  if (/^CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\b/i.test(trimmed)) {
    return false;
  }
  return /^(INSERT\s+INTO|UPDATE\s+\S+|DELETE\s+FROM|DROP\s+|ALTER\s+|CREATE\s+|TRUNCATE\s+|REPLACE\s+INTO)\b/i.test(
    trimmed
  );
}

function isReadOnlySql(sql: string): boolean {
  const trimmed = sql.trim().replace(/^\/\*[\s\S]*?\*\/\s*/, '');
  return /^(SELECT|WITH|SHOW|DESCRIBE|EXPLAIN|PRAGMA)\b/i.test(trimmed) && !isMutatingSql(trimmed);
}

function translateLegacySql(sqlText: string): string {
  return sqlText
    .replace(/strftime\s*\(\s*([^,]+)\s*,\s*'%Y-%m-%d'\s*\)/gi, "to_char($1, 'YYYY-MM-DD')")
    .replace(/strftime\s*\(\s*([^,]+)\s*,\s*'%Y-%m'\s*\)/gi, "to_char($1, 'YYYY-MM')")
    .replace(/strftime\s*\(\s*([^,]+)\s*,\s*'%d\s*%b\s*%H:%M'\s*\)/gi, "to_char($1, 'DD Mon HH24:MI')")
    .replace(/strftime\s*\(\s*([^,]+)\s*,\s*'%Y-%m-%d\s*%H:%M:%S'\s*\)/gi, "to_char($1, 'YYYY-MM-DD HH24:MI:SS')")
    .replace(/TRY_CAST\s*\(/gi, 'CAST(');
}

function createLayerbaseHttpInstance(options: {
  sqlEndpoint?: string;
  connectionString?: string;
  queryUrl?: string;
  apiKey?: string;
}): DbInstance {
  const sqlEndpoint = (options.sqlEndpoint || DEFAULT_LAYERBASE_SQL_ENDPOINT).trim();
  const connStr = (options.connectionString || '').trim();
  const fallbackQueryUrl = (options.queryUrl || DEFAULT_LAYERBASE_QUERY_URL).trim();
  const fallbackApiKey = (options.apiKey || '').trim();

  const conn: DbConnection = {
    async run(sql: string) {
      const normalized = sql.trim().replace(/;+\s*$/, '').toUpperCase();
      if (normalized === 'CHECKPOINT' || normalized === 'FORCE CHECKPOINT') {
        return { columnNames: () => [], getRows: async () => [] };
      }

      if (isMutatingSql(sql)) {
        invalidateQueryCache();
      }

      if (sqlEndpoint && connStr) {
        const res = await fetch(sqlEndpoint, {
          method: 'POST',
          headers: {
            'Neon-Connection-String': connStr,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ query: sql, params: [] }),
          cache: 'no-store',
        });

        if (!res.ok) {
          throw new Error(`[Layerbase SQL HTTP ${res.status}] ${await res.text()}`);
        }

        const payload = (await res.json()) as {
          fields?: Array<{ name: string; dataTypeID?: number }>;
          columns?: string[];
          rows?: unknown[][];
          error?: string;
        };

        if (payload.error) {
          throw new Error(`[Layerbase Query Error] ${payload.error}`);
        }

        const fields = Array.isArray(payload.fields) ? payload.fields : [];
        const columns =
          fields.length > 0
            ? fields.map((f) => f.name)
            : Array.isArray(payload.columns)
              ? payload.columns
              : [];
        const typeIds = fields.map((f) => f.dataTypeID);
        const rawRows = Array.isArray(payload.rows) ? payload.rows : [];
        const rows: unknown[][] = rawRows.map((r) => {
          if (Array.isArray(r)) {
            return r.map((val, idx) => normalizePgValue(val, columns[idx] || '', typeIds[idx]));
          }
          if (r && typeof r === 'object') {
            return columns.map((c, idx) =>
              normalizePgValue((r as Record<string, unknown>)[c], c, typeIds[idx])
            );
          }
          return [r];
        });

        return { columnNames: () => columns, getRows: async () => rows };
      }

      const res = await fetch(fallbackQueryUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${fallbackApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query: sql }),
        cache: 'no-store',
      });

      if (!res.ok) {
        throw new Error(`[Layerbase HTTP ${res.status}] ${await res.text()}`);
      }

      const payload = (await res.json()) as {
        columns?: string[];
        rows?: unknown[][];
        error?: string;
      };

      if (payload.error) {
        throw new Error(`[Layerbase Query Error] ${payload.error}`);
      }

      const columns = Array.isArray(payload.columns) ? payload.columns : [];
      const rawRows = Array.isArray(payload.rows) ? payload.rows : [];
      const rows: unknown[][] = rawRows.map((r) => {
        if (Array.isArray(r)) {
          return r.map((val, idx) => normalizePgValue(val, columns[idx] || ''));
        }
        if (r && typeof r === 'object') {
          return columns.map((c) => normalizePgValue((r as Record<string, unknown>)[c], c));
        }
        return [r];
      });

      return { columnNames: () => columns, getRows: async () => rows };
    },
    closeSync() {
      // Stateless HTTP connection
    },
  };

  return { async connect() { return conn; } };
}

function createPostgresInstance(connectionString: string): DbInstance {
  const sql =
    globalForDbCache.__postgresClient ||
    (globalForDbCache.__postgresClient = postgres(connectionString, {
      ssl: 'require',
      max: 15,
      idle_timeout: 20,
      connect_timeout: 10,
      prepare: false,
      onnotice: () => {},
    }));

  const conn: DbConnection = {
    async run(queryText: string) {
      const normalized = queryText.trim().replace(/;+\s*$/, '').toUpperCase();
      if (normalized === 'CHECKPOINT' || normalized === 'FORCE CHECKPOINT') {
        return { columnNames: () => [], getRows: async () => [] };
      }

      if (isMutatingSql(queryText)) {
        invalidateQueryCache();
      }

      const pgQuery = translateLegacySql(queryText);
      const res = await sql.unsafe(pgQuery);
      const columns = res.columns ? res.columns.map((c) => c.name) : [];
      const colTypes = res.columns ? res.columns.map((c) => c.type) : [];
      const rows = res.map((r) =>
        columns.map((colName, idx) => normalizePgValue(r[colName], colName, colTypes[idx]))
      );

      return { columnNames: () => columns, getRows: async () => rows };
    },
    closeSync() {
      // Pooled connection managed automatically
    },
  };

  return { async connect() { return conn; } };
}

let dbInstance: DbInstance | null = null;
let dbInitPromise: Promise<DbInstance> | null = null;

export async function getDbClient(): Promise<DbInstance> {
  if (dbInstance) return dbInstance;
  if (!dbInitPromise) {
    dbInitPromise = (async () => {
      ensureLocalEnvLoaded();

      const databaseUrl = process.env.DATABASE_URL || '';
      if (
        databaseUrl &&
        (databaseUrl.startsWith('postgres://') || databaseUrl.startsWith('postgresql://'))
      ) {
        const instance = createPostgresInstance(databaseUrl);
        dbInstance = instance;
        return instance;
      }

      const connectionString = process.env.LAYERBASE_CONNECTION_STRING || '';
      const apiKey = process.env.LAYERBASE_API_KEY || '';

      if (process.env.LAYERBASE_DISABLED !== 'true' && (connectionString || apiKey)) {
        const instance = createLayerbaseHttpInstance({
          sqlEndpoint: process.env.LAYERBASE_SQL_ENDPOINT || DEFAULT_LAYERBASE_SQL_ENDPOINT,
          connectionString,
          queryUrl: process.env.LAYERBASE_QUERY_URL || DEFAULT_LAYERBASE_QUERY_URL,
          apiKey,
        });
        dbInstance = instance;
        return instance;
      }

      throw new Error(
        'DATABASE_URL is required. Please ensure PostgreSQL/Supabase is configured in your environment or .env.local.'
      );
    })();
  }
  return dbInitPromise;
}

export async function runQuery<T = Record<string, unknown>>(sql: string): Promise<T[]> {
  const cacheable = isReadOnlySql(sql);
  const cacheKey = cacheable ? normalizeSqlKey(sql) : '';

  if (cacheable) {
    const now = Date.now();
    const cached = queryResultCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.rows as T[];
    }
    const existingInFlight = inFlightQueries.get(cacheKey);
    if (existingInFlight) {
      return (await existingInFlight) as T[];
    }
  } else if (isMutatingSql(sql)) {
    invalidateQueryCache();
  }

  const executePromise = (async (): Promise<T[]> => {
    const db = await getDbClient();
    let conn: DbConnection | null = null;
    try {
      conn = await db.connect();
      const res = await conn.run(sql);
      const colNames = res.columnNames();
      const rawRows = await res.getRows();

      const mapped = rawRows.map((row) => {
        const obj: Record<string, unknown> = {};
        colNames.forEach((col, idx) => {
          const val = row[idx];
          obj[col] = typeof val === 'bigint' ? Number(val) : val;
        });
        return obj as T;
      });

      if (cacheable) {
        if (queryResultCache.size >= MAX_CACHE_ENTRIES) {
          const oldestKey = queryResultCache.keys().next().value;
          if (oldestKey) queryResultCache.delete(oldestKey);
        }
        queryResultCache.set(cacheKey, {
          rows: mapped,
          expiresAt: Date.now() + QUERY_CACHE_TTL_MS,
        });
      }

      return mapped;
    } catch (error) {
      console.error('[Database Query Error]', error, 'SQL:', sql);
      throw error;
    } finally {
      if (cacheable) {
        inFlightQueries.delete(cacheKey);
      }
      if (conn) {
        try {
          conn.closeSync();
        } catch {
          // ignore close errors
        }
      }
    }
  })();

  if (cacheable) {
    inFlightQueries.set(cacheKey, executePromise as Promise<unknown[]>);
  }

  return executePromise;
}
