/** Keep connection-string parameters from overriding pg's explicit TLS policy. */
export function postgresConnectionOptions(env = process.env) {
  let url;
  try { url = new URL(env.DATABASE_URL || ""); } catch { throw new Error("DATABASE_URL must be a valid PostgreSQL URL."); }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname) {
    throw new Error("DATABASE_URL must be a PostgreSQL URL with a hostname.");
  }
  if (env.PAYMENT_MODE === "production" && env.PG_SSL !== "verify") {
    throw new Error("Production PostgreSQL connections require PG_SSL=verify.");
  }
  const localInsecure = env.PG_SSL === "disable" && env.PAYMENT_MODE === "testnet";
  if (env.PG_SSL === "disable" && !localInsecure) {
    throw new Error("PG_SSL=disable requires explicit isolated PAYMENT_MODE=testnet.");
  }
  const seen = new Set();
  for (const [key, value] of url.searchParams) {
    const name = key.toLowerCase();
    if (seen.has(name)) throw new Error("DATABASE_URL contains duplicate query parameters.");
    seen.add(name);
    if (name === "sslmode") {
      if (value !== "verify-full" && !(localInsecure && value === "disable")) {
        throw new Error("DATABASE_URL sslmode must be verify-full or omitted outside isolated local development.");
      }
    } else if (!["application_name", "connect_timeout"].includes(name)) {
      throw new Error("DATABASE_URL contains an unsupported query parameter.");
    }
  }
  // pg parses sslmode in the URL after applying the ssl option. Remove it so
  // the explicit object below remains authoritative in every entry point.
  for (const key of [...url.searchParams.keys()]) if (key.toLowerCase() === "sslmode") url.searchParams.delete(key);
  return { connectionString: url.toString(), ssl: localInsecure ? false : { rejectUnauthorized: true } };
}
