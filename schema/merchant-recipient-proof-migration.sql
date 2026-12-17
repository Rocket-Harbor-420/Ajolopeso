-- Existing merchants remain unverified until the receiving EOA signs a proof.
ALTER TABLE ajolopeso.merchants ADD COLUMN IF NOT EXISTS recipient_proof_sha256 text;
ALTER TABLE ajolopeso.merchants ADD COLUMN IF NOT EXISTS recipient_verified_at timestamptz;
ALTER TABLE ajolopeso.merchants ADD COLUMN IF NOT EXISTS recipient_verified_address text;
CREATE UNIQUE INDEX IF NOT EXISTS merchant_recipient_proof_unique
  ON ajolopeso.merchants (recipient_proof_sha256) WHERE recipient_proof_sha256 IS NOT NULL;
