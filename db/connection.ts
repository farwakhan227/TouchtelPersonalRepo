import mysql from "mysql2/promise";

/**
 * One shared mysql2 pool. Callers must use getPool() instead of opening a connection per request.
 * Required configuration is DB_HOST, DB_NAME, and DB_USER. DB_PASSWORD may be empty.
 * DATABASE_URL is accepted only when DB_HOST is not set.
 */
const DEFAULT_PORT = 3306;
const DEFAULT_POOL_SIZE = 10;

const globalState = globalThis as typeof globalThis & { __fixYourPhoneMysqlPool?: mysql.Pool };

let pool: mysql.Pool | null = null;

function poolSize() {
  const size = Number(process.env.DB_POOL_SIZE || DEFAULT_POOL_SIZE);
  if (!Number.isInteger(size) || size < 1 || size > 100) {
    throw new Error("DB_POOL_SIZE must be an integer from 1 to 100.");
  }
  return size;
}

function databaseConfig(): mysql.PoolOptions {
  const shared: mysql.PoolOptions = {
    waitForConnections: true,
    connectionLimit: poolSize(),
    // Keep one idle connection. A burst of queries must not leave the pool sitting at the server limit.
    maxIdle: 1,
    idleTimeout: 10_000,
    enableKeepAlive: true,
    charset: "utf8mb4",
  };
  const host = process.env.DB_HOST?.trim();
  if (host) {
    const database = process.env.DB_NAME?.trim();
    const user = process.env.DB_USER?.trim();
    if (!database || !user) {
      throw new Error("Database configuration is incomplete. DB_HOST requires DB_NAME and DB_USER.");
    }
    const port = Number(process.env.DB_PORT || DEFAULT_PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("DB_PORT must be an integer from 1 to 65535.");
    }
    return {
      ...shared,
      host,
      port,
      user,
      password: process.env.DB_PASSWORD ?? "",
      database,
    };
  }

  const url = process.env.DATABASE_URL?.trim();
  if (url) return { ...shared, uri: url };

  throw new Error("Database configuration is missing. Set DB_HOST, DB_NAME, and DB_USER, or set DATABASE_URL.");
}

export function getPool() {
  if (pool) return pool;
  const existing = globalState.__fixYourPhoneMysqlPool;
  if (existing) {
    pool = existing;
    return existing;
  }
  pool = mysql.createPool(databaseConfig());
  globalState.__fixYourPhoneMysqlPool = pool;
  return pool;
}

export async function closePool() {
  const current = pool ?? globalState.__fixYourPhoneMysqlPool ?? null;
  pool = null;
  delete globalState.__fixYourPhoneMysqlPool;
  if (current) await current.end();
}
