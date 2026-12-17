CREATE TABLE IF NOT EXISTS ajopeso_router_scan (
  router_key TEXT PRIMARY KEY,
  next_block TEXT NOT NULL,
  next_log_index TEXT NOT NULL,
  checked_at TEXT,
  last_error TEXT,
  finalized_block TEXT,
  caught_up_at TEXT
);
CREATE TABLE IF NOT EXISTS ajopeso_router_scan_issues (
  router_key TEXT NOT NULL,
  transaction_hash TEXT NOT NULL,
  log_index TEXT NOT NULL,
  order_id TEXT,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(router_key, transaction_hash, log_index)
);
CREATE INDEX IF NOT EXISTS ajopeso_router_order_hash ON ajopeso_orders(order_hash, router_address);
