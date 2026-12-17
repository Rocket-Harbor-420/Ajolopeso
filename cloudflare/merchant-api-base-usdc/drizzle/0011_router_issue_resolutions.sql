CREATE TABLE IF NOT EXISTS ajopeso_router_scan_resolutions (
  router_key TEXT NOT NULL,
  transaction_hash TEXT NOT NULL,
  log_index TEXT NOT NULL,
  evidence_ref TEXT NOT NULL,
  resolved_at TEXT NOT NULL,
  PRIMARY KEY (router_key, transaction_hash, log_index)
);
