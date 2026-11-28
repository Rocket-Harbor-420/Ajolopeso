import { readFile } from "node:fs/promises";
import { Pool } from "pg";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  connectionTimeoutMillis: 5000,
  ssl: process.env.PG_SSL === "disable" ? false : { rejectUnauthorized: true },
});

try {
  const sql = await readFile(new URL("../schema/merchant-postgres.sql", import.meta.url), "utf8");
  await pool.query(sql);
  process.stdout.write("Ajolopeso merchant schema applied.\n");
} finally {
  await pool.end();
}
