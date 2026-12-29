import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

declare global {
  var __aimPgClient: ReturnType<typeof postgres> | undefined;
  var __aimDb: PostgresJsDatabase<typeof schema> | undefined;
}

export type AimDatabase = PostgresJsDatabase<typeof schema>;

export function setTestDb(db: AimDatabase | undefined) {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('setTestDb is only allowed in test environments.');
  }
  globalThis.__aimDb = db;
}

export function getDb(): AimDatabase {
  if (globalThis.__aimDb) {
    return globalThis.__aimDb;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      'DATABASE_URL environment variable is not set. Configure PostgreSQL connection in .env.local.',
    );
  }

  const client =
    globalThis.__aimPgClient ??
    postgres(connectionString, {
      prepare: false,
      max: 15,
      idle_timeout: 20,
      connect_timeout: 10,
    });

  globalThis.__aimPgClient = client;
  const db = drizzle(client, { schema });
  globalThis.__aimDb = db;
  return db;
}

export { schema };
