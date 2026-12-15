import { AsyncLocalStorage } from "node:async_hooks";
import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import { closePool, getPool } from "./connection";
import * as schema from "./schema";

type Database = MySql2Database<typeof schema>;
export type DatabaseTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

let database: Database | null = null;
const boundDatabase = new AsyncLocalStorage<Database>();

function openDatabase(): Database {
  return drizzle(getPool(), { schema, mode: "default" });
}

export function getDb(): Database {
  const bound = boundDatabase.getStore();
  if (bound) return bound;
  if (database) return database;
  const opened = openDatabase();
  database = opened;
  return opened;
}

/** Run catalog work on one pooled connection so an import does not check out a connection per query. */
export async function withDbConnection<T>(work: () => Promise<T>): Promise<T> {
  const connection = await getPool().getConnection();
  try {
    return await boundDatabase.run(drizzle(connection, { schema, mode: "default" }), work);
  } finally {
    connection.release();
  }
}

export async function closeDb() {
  database = null;
  await closePool();
}
