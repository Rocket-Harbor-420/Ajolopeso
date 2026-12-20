// Coordinate read-only health probes across Worker isolates. Never store URLs,
// credentials, or transaction data. A failed probe is cached for backoff.
export async function sharedRpcHealth(db, key, probe, { now = Date.now, uuid = () => crypto.randomUUID(),
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  const unavailable = () => ({ healthy: false, failures: { cache: "shared_probe_unavailable" } });
  if (!db?.prepare || !/^[0-9a-f]{64}$/.test(key)) return unavailable();
  const read = () => db.prepare("SELECT result_json, expires_at, lease_until FROM ajopeso_rpc_health_cache WHERE rpc_key=?").bind(key).first();
  function cached(row) {
    if (!row || Number(row.expires_at) <= now() || typeof row.result_json !== "string") return null;
    try {
      const result = JSON.parse(row.result_json);
      return typeof result.healthy === "boolean" && result.failures && typeof result.failures === "object" ? result : null;
    } catch { return null; }
  }
  try {
    const existing = cached(await read());
    if (existing) return existing;
    const time = now(), lease = uuid();
    const claim = await db.prepare(`INSERT INTO ajopeso_rpc_health_cache (rpc_key, expires_at, lease_until, lease_token)
      VALUES (?,0,?,?) ON CONFLICT(rpc_key) DO UPDATE SET lease_until=excluded.lease_until, lease_token=excluded.lease_token
      WHERE ajopeso_rpc_health_cache.expires_at<=? AND ajopeso_rpc_health_cache.lease_until<=?`)
      .bind(key, time + 30000, lease, time, time).run();
    if (Number(claim.meta?.changes || 0) !== 1) {
      // A concurrent isolate may be completing the same read-only probe.
      // Briefly wait for its fresh result instead of immediately reporting
      // an outage. Expired results never authorize payment intake.
      let result = cached(await read());
      for (const delay of [100, 200, 400, 800]) {
        if (result) return result;
        await sleep(delay);
        result = cached(await read());
      }
      return result || { healthy: false, failures: { cache: "probe_in_progress" } };
    }
    let result;
    try { result = await probe(); } catch { result = unavailable(); }
    if (typeof result?.healthy !== "boolean" || !result.failures || typeof result.failures !== "object") result = unavailable();
    const limited = Object.values(result.failures).some(value => value === "http_429");
    const requestedDelay = Number.isSafeInteger(result.retryAfterMs) && result.retryAfterMs > 0 ? result.retryAfterMs : 0;
    const ttl = result.healthy ? 60000 : limited ? Math.max(120000, requestedDelay) : 15000;
    const saved = await db.prepare(`UPDATE ajopeso_rpc_health_cache SET result_json=?,expires_at=?,lease_until=0,lease_token=NULL
      WHERE rpc_key=? AND lease_token=?`).bind(JSON.stringify(result), now()+ttl, key, lease).run();
    return Number(saved.meta?.changes || 0) === 1 ? result : unavailable();
  } catch { return unavailable(); }
}
