-- Apply before accepting orders for merchants in this Worker.
ALTER TABLE ajopeso_merchants ADD COLUMN recipient_proof_sha256 TEXT;
ALTER TABLE ajopeso_merchants ADD COLUMN recipient_verified_at TEXT;
ALTER TABLE ajopeso_merchants ADD COLUMN recipient_verified_address TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS ajopeso_recipient_proof_unique ON ajopeso_merchants(recipient_proof_sha256)
  WHERE recipient_proof_sha256 IS NOT NULL;
