import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { postgresConnectionOptions } from "./postgres-connection.js";
import { loadRuntimeSecretFiles } from "./runtime-secret-files.js";

await loadRuntimeSecretFiles();

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const pool = new Pool({
  ...postgresConnectionOptions(),
  max: 1,
  connectionTimeoutMillis: 5000,
});

try {
  const sql = await readFile(new URL("../schema/merchant-postgres.sql", import.meta.url), "utf8");
  await pool.query(sql);
  const multiTestnetMigration = await readFile(new URL("../schema/merchant-multitestnet-migration.sql", import.meta.url), "utf8");
  await pool.query(multiTestnetMigration);
  const baseProductionMigration = await readFile(new URL("../schema/merchant-base-production-migration.sql", import.meta.url), "utf8");
  await pool.query(baseProductionMigration);
  const tokenMetadataMigration = await readFile(new URL("../schema/merchant-token-metadata-migration.sql", import.meta.url), "utf8");
  await pool.query(tokenMetadataMigration);
  const webhookManagementMigration = await readFile(new URL("../schema/merchant-webhook-management-migration.sql", import.meta.url), "utf8");
  await pool.query(webhookManagementMigration);
  const merchantSessionMigration = await readFile(new URL("../schema/merchant-session-management-migration.sql", import.meta.url), "utf8");
  await pool.query(merchantSessionMigration);
  const merchantRefundMigration = await readFile(new URL("../schema/merchant-refunds-migration.sql", import.meta.url), "utf8");
  await pool.query(merchantRefundMigration);
  const merchantApiKeyRotationMigration = await readFile(new URL("../schema/merchant-api-key-rotation-migration.sql", import.meta.url), "utf8");
  await pool.query(merchantApiKeyRotationMigration);
  const merchantAccessKeysMigration = await readFile(new URL("../schema/merchant-access-keys-migration.sql", import.meta.url), "utf8");
  await pool.query(merchantAccessKeysMigration);
  const merchantGlobalPaymentPauseMigration = await readFile(new URL("../schema/merchant-global-payment-pause-migration.sql", import.meta.url), "utf8");
  await pool.query(merchantGlobalPaymentPauseMigration);
  const merchantApiRateLimitsMigration = await readFile(new URL("../schema/merchant-api-rate-limits-migration.sql", import.meta.url), "utf8");
  await pool.query(merchantApiRateLimitsMigration);
  const routerMigration = await readFile(new URL("../schema/merchant-base-router-migration.sql", import.meta.url), "utf8");
  await pool.query(routerMigration);
  await pool.query(await readFile(new URL("../schema/merchant-recipient-proof-migration.sql", import.meta.url), "utf8"));
  process.stdout.write("Ajolopeso merchant schema and gated Base production/token metadata/webhook/session/refund/global-pause/rate-limit migrations applied.\n");
} finally {
  await pool.end();
}
