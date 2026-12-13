-- Per-merchant staff/service credentials. Keys are provisioned out of band;
-- this schema stores only hashes and a metadata-only audit trail.
CREATE TABLE IF NOT EXISTS ajolopeso.merchant_access_keys (
  id uuid PRIMARY KEY,
  merchant_id text NOT NULL REFERENCES ajolopeso.merchants(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 80),
  api_key_sha256 text NOT NULL UNIQUE CHECK (api_key_sha256 ~ '^[0-9a-f]{64}$'),
  role text NOT NULL CHECK (role IN ('operator', 'finance', 'viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

ALTER TABLE ajolopeso.merchant_sessions
  ADD COLUMN IF NOT EXISTS access_role text NOT NULL DEFAULT 'owner'
    CHECK (access_role IN ('owner', 'operator', 'finance', 'viewer'));

ALTER TABLE ajolopeso.merchant_sessions
  ADD COLUMN IF NOT EXISTS access_key_id uuid REFERENCES ajolopeso.merchant_access_keys(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS ajolopeso.merchant_access_key_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id text NOT NULL REFERENCES ajolopeso.merchants(id),
  access_key_id uuid REFERENCES ajolopeso.merchant_access_keys(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('created', 'revoked')),
  label text NOT NULL,
  role text NOT NULL CHECK (role IN ('operator', 'finance', 'viewer')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS merchant_access_keys_active_idx
  ON ajolopeso.merchant_access_keys (merchant_id, created_at DESC)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS merchant_access_key_audit_merchant_idx
  ON ajolopeso.merchant_access_key_audit (merchant_id, created_at DESC);
