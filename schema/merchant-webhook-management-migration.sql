-- Idempotent additions for operator-controlled webhook revocation and audit.
ALTER TABLE ajolopeso.webhook_endpoints
  ADD COLUMN IF NOT EXISTS deactivated_at timestamptz;

ALTER TABLE ajolopeso.webhook_deliveries
  ADD COLUMN IF NOT EXISTS manual_retries integer NOT NULL DEFAULT 0 CHECK (manual_retries >= 0);

CREATE TABLE IF NOT EXISTS ajolopeso.webhook_endpoint_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint_id uuid NOT NULL REFERENCES ajolopeso.webhook_endpoints(id) ON DELETE CASCADE,
  merchant_id text NOT NULL REFERENCES ajolopeso.merchants(id),
  delivery_id uuid REFERENCES ajolopeso.webhook_deliveries(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('deactivated', 'retry_requested')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS webhook_endpoint_audit_merchant_idx
  ON ajolopeso.webhook_endpoint_audit (merchant_id, created_at DESC);
