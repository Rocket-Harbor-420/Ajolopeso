CREATE TABLE IF NOT EXISTS ajopeso_accounting_entries (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES ajopeso_merchants(id),
  subject_id TEXT NOT NULL,
  entry_type TEXT NOT NULL CHECK(entry_type IN ('receipt','expense')),
  idempotency_key TEXT NOT NULL,
  payload TEXT NOT NULL CHECK(json_valid(payload)),
  created_at TEXT NOT NULL,
  UNIQUE(merchant_id, idempotency_key)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS ajopeso_accounting_subject ON ajopeso_accounting_entries(merchant_id,entry_type,subject_id);
