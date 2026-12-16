-- Persistent fixed-window limits for authenticated merchant API routes.
CREATE TABLE IF NOT EXISTS ajolopeso.merchant_api_rate_limits (
  merchant_id text NOT NULL REFERENCES ajolopeso.merchants(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('merchant_general', 'orders_create', 'orders_export', 'orders_read')),
  window_start bigint NOT NULL CHECK (window_start >= 0),
  hits integer NOT NULL CHECK (hits > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (merchant_id, scope)
);

CREATE INDEX IF NOT EXISTS merchant_api_rate_limits_updated_at_idx
  ON ajolopeso.merchant_api_rate_limits(updated_at);
