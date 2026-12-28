import { mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { setFlagsFromString } from "node:v8";

export type Row = Record<string, unknown>;

export interface Db {
  kind: "postgres" | "local";
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function schemaSql(): string {
  return readFileSync(path.join(process.cwd(), "db", "schema.sql"), "utf8");
}

/** A real Postgres: the Meko datapack's database, or any other Postgres 13 or newer. */
export async function openPostgres(connectionString: string): Promise<Db> {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString, max: 5 });
  const db: Db = {
    kind: "postgres",
    async query<T>(sql: string, params: unknown[] = []) {
      return (await pool.query(sql, params)).rows as T[];
    },
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const inner: Db = {
          kind: "postgres",
          query: async <T>(sql: string, params: unknown[] = []) =>
            (await client.query(sql, params)).rows as T[],
          tx: (f) => f(inner),
          close: async () => {},
        };
        const out = await fn(inner);
        await client.query("COMMIT");
        return out;
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
  await pool.query(schemaSql());
  return db;
}

/** Postgres compiled to WebAssembly, for development and tests. `dir` undefined keeps it in memory. */
export async function openLocal(dir?: string): Promise<Db> {
  // Recompiling Postgres in the background slows every query on a small computer, so it is turned off.
  setFlagsFromString("--no-wasm-dynamic-tiering");
  setFlagsFromString("--wasm-lazy-compilation");
  const { PGlite } = await import("@electric-sql/pglite");
  if (dir) mkdirSync(dir, { recursive: true });
  const pg = dir ? new PGlite(dir) : new PGlite();
  await pg.exec(schemaSql());
  const db: Db = {
    kind: "local",
    query: async <T>(sql: string, params: unknown[] = []) =>
      (await pg.query<T>(sql, params as never[])).rows,
    tx: (fn) =>
      pg.transaction(async (t) => {
        const inner: Db = {
          kind: "local",
          query: async <T>(sql: string, params: unknown[] = []) =>
            (await t.query<T>(sql, params as never[])).rows,
          tx: (f) => f(inner),
          close: async () => {},
        };
        return fn(inner);
      }) as never,
    close: () => pg.close(),
  };
  return db;
}

/** Outside the project folder on purpose: a synced folder can lock or corrupt a live database. */
export function localDataDir(): string {
  return process.env.LOCAL_DATA_DIR || path.join(homedir(), ".secondknock", "pg");
}

/** Vercel's database add-ons use one name or the other. */
export const databaseUrl = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || "";

const store = globalThis as typeof globalThis & { __secondknockDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  if (!store.__secondknockDb) {
    const url = databaseUrl();
    // A server there keeps no files, so the local database can't open.
    if (!url && process.env.VERCEL) return Promise.reject(Object.assign(new Error("DATABASE_URL is not set. Connect a database under Storage in Vercel, then redeploy."), { code: "no_database" }));
    store.__secondknockDb = (url ? openPostgres(url) : openLocal(localDataDir())).catch((err) => {
      store.__secondknockDb = undefined;
      throw err;
    });
  }
  return store.__secondknockDb;
}
