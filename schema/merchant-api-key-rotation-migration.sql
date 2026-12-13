-- Audit merchant API-key rotations without storing key material.
CREATE TABLE IF NOT EXISTS ajolopeso.merchant_api_key_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id text NOT NULL REFERENCES ajolopeso.merchants(id),
  action text NOT NULL CHECK (action = 'rotated'),
  revoked_sessions integer NOT NULL CHECK (revoked_sessions >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS merchant_api_key_audit_merchant_idx
  ON ajolopeso.merchant_api_key_audit (merchant_id, created_at DESC);
