import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL environment variable is required. Please set it in .env.local');
}

// For serverless runtimes (Next.js / Vercel), create a client with connection limits
const globalForDb = globalThis as unknown as {
  __postgresClient?: postgres.Sql;
};

const isLocalDb =
  connectionString.includes('localhost') ||
  connectionString.includes('127.0.0.1') ||
  connectionString.includes('sslmode=disable');

export const client =
  globalForDb.__postgresClient ||
  (globalForDb.__postgresClient = postgres(connectionString, {
    ssl: isLocalDb ? false : 'require',
    max: 15,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false, // Recommended for transaction-mode connection poolers
    onnotice: () => {},
  }));

export const db = drizzle(client, { schema });
export { schema };
