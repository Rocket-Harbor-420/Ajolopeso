-- Durable merchant browser sessions allow immediate revocation without changing
-- the stable customer-token signing key.
CREATE TABLE IF NOT EXISTS ajolopeso.merchant_sessions (
  id uuid PRIMARY KEY,
  merchant_id text NOT NULL REFERENCES ajolopeso.merchants(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ajolopeso.merchant_session_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id text NOT NULL REFERENCES ajolopeso.merchants(id),
  session_id uuid REFERENCES ajolopeso.merchant_sessions(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('created', 'revoked', 'revoked_all')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS merchant_sessions_active_idx
  ON ajolopeso.merchant_sessions (merchant_id, expires_at)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS merchant_session_audit_merchant_idx
  ON ajolopeso.merchant_session_audit (merchant_id, created_at DESC);

ALTER TABLE ajolopeso.merchant_session_audit
  DROP CONSTRAINT IF EXISTS merchant_session_audit_action_check;
ALTER TABLE ajolopeso.merchant_session_audit
  ADD CONSTRAINT merchant_session_audit_action_check CHECK (action IN ('created', 'revoked', 'revoked_all'));
