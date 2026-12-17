CREATE TABLE IF NOT EXISTS ajopeso_webhook_endpoints (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES ajopeso_merchants(id),
  url TEXT NOT NULL,
  secret_envelope TEXT NOT NULL,
  active INTEGER NOT NULL CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ajopeso_webhook_deliveries (
  id TEXT PRIMARY KEY,
  endpoint_id TEXT NOT NULL REFERENCES ajopeso_webhook_endpoints(id),
  event_id TEXT NOT NULL REFERENCES ajopeso_payment_events(id),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL,
  lease_id TEXT,
  lease_until TEXT,
  delivered_at TEXT,
  last_status INTEGER,
  UNIQUE(endpoint_id, event_id)
);
CREATE INDEX IF NOT EXISTS ajopeso_webhook_due ON ajopeso_webhook_deliveries(next_attempt_at, delivered_at);
