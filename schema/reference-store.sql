-- Standalone example of a merchant-owned digital fulfillment ledger.
-- Apply only to a disposable demo store or a merchant-controlled database.
CREATE SCHEMA IF NOT EXISTS reference_store;

CREATE TABLE IF NOT EXISTS reference_store.digital_entitlements (
  id uuid PRIMARY KEY,
  fulfillment_grant_id uuid NOT NULL UNIQUE,
  merchant_id uuid NOT NULL,
  order_id uuid NOT NULL UNIQUE,
  transaction_hash text NOT NULL CHECK (transaction_hash ~ '^0x[0-9a-f]{64}$'),
  sku text NOT NULL CHECK (length(sku) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now()
);
