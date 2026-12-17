CREATE TABLE IF NOT EXISTS ajopeso_merchant_staff (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES ajopeso_merchants(id),
  label TEXT NOT NULL CHECK(length(label) BETWEEN 2 AND 80),
  role TEXT NOT NULL CHECK(role IN ('viewer','analyst','operator')),
  api_key_sha256 TEXT NOT NULL UNIQUE CHECK(length(api_key_sha256)=64),
  created_at TEXT NOT NULL,
  revoked_at TEXT
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS ajopeso_staff_merchant ON ajopeso_merchant_staff(merchant_id,created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS ajopeso_merchant_staff_audit (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES ajopeso_merchants(id),
  staff_id TEXT NOT NULL REFERENCES ajopeso_merchant_staff(id),
  action TEXT NOT NULL CHECK(action IN ('created','rotated','revoked')),
  created_at TEXT NOT NULL
);
