-- Merchant-owned PostgreSQL database. Apply through the merchant migration process.
CREATE TABLE IF NOT EXISTS ajolo_woo_orders (
  ajolo_order_id UUID PRIMARY KEY,
  store_origin TEXT NOT NULL,
  woo_order_id BIGINT NOT NULL CHECK (woo_order_id > 0),
  amount_atomic TEXT NOT NULL CHECK (amount_atomic ~ '^[1-9][0-9]*$'),
  tx_hash TEXT UNIQUE CHECK (tx_hash IS NULL OR tx_hash ~ '^0x[0-9a-f]{64}$'),
  reconciled_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (store_origin, woo_order_id),
  CHECK (reconciled_at IS NULL OR tx_hash IS NOT NULL)
);
