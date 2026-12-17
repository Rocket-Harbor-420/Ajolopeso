-- A pilot authorizes only its single order while global intake remains paused.
CREATE TABLE IF NOT EXISTS ajopeso_pilot_orders (
  order_id TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);
