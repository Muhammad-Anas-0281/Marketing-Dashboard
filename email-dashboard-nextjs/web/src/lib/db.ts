import "server-only";
import { Pool, types } from "pg";

// bigint and numeric as JS numbers (counts here stay far below 2^53); dates as 'YYYY-MM-DD'
types.setTypeParser(20, (v) => Number(v));
types.setTypeParser(1700, (v) => Number(v));
types.setTypeParser(1082, (v) => v);

const globalForPool = globalThis as unknown as { pgPool?: Pool };

export const pool =
  globalForPool.pgPool ??
  new Pool({
    host: process.env.DB_HOST ?? "localhost",
    port: Number(process.env.DB_PORT ?? 5432),
    database: process.env.DB_NAME ?? "email_analytics",
    user: process.env.WEB_DB_USER ?? "web_ro",
    password: process.env.WEB_DB_PASSWORD,
    max: 10,
    idleTimeoutMillis: 30_000,
  });
if (process.env.NODE_ENV !== "production") globalForPool.pgPool = pool;

export async function q<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  const res = await pool.query(sql, params);
  return res.rows as T[];
}
