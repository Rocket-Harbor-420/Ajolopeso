-- Ephemeral RPC health probes. Keys are SHA-256 hashes of endpoint URLs.
CREATE TABLE IF NOT EXISTS ajopeso_rpc_health_cache (
  rpc_key TEXT PRIMARY KEY CHECK (length(rpc_key) = 64),
  result_json TEXT,
  expires_at INTEGER NOT NULL DEFAULT 0,
  lease_until INTEGER NOT NULL DEFAULT 0,
  lease_token TEXT
);
