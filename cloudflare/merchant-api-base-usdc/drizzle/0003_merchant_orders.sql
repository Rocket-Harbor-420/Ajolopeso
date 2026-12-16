CREATE TABLE IF NOT EXISTS ajopeso_merchants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 120),
  api_key_sha256 TEXT NOT NULL UNIQUE CHECK (length(api_key_sha256) = 64),
  chain_id INTEGER NOT NULL CHECK (chain_id = 8453),
  token_address TEXT NOT NULL CHECK (lower(token_address) = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913'),
  token_symbol TEXT NOT NULL CHECK (token_symbol = 'USDC'),
  token_decimals INTEGER NOT NULL CHECK (token_decimals = 6),
  recipient TEXT NOT NULL CHECK (length(recipient) = 42),
  allowed_origins TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(allowed_origins)),
  disabled_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ajopeso_orders (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES ajopeso_merchants(id),
  status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'cancelled', 'expired')),
  chain_id INTEGER NOT NULL CHECK (chain_id = 8453),
  token_address TEXT NOT NULL CHECK (lower(token_address) = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913'),
  recipient TEXT NOT NULL CHECK (length(recipient) = 42),
  amount_atomic TEXT NOT NULL CHECK (length(amount_atomic) BETWEEN 1 AND 78 AND amount_atomic NOT GLOB '*[^0-9]*' AND amount_atomic <> '0'),
  order_nonce TEXT NOT NULL,
  order_hash TEXT NOT NULL CHECK (length(order_hash) = 66),
  expected_payer TEXT CHECK (expected_payer IS NULL OR length(expected_payer) = 42),
  customer_token_sha256 TEXT NOT NULL CHECK (length(customer_token_sha256) = 64),
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  request_digest TEXT NOT NULL CHECK (length(request_digest) = 64),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  submitted_transaction_hash TEXT,
  transaction_hash TEXT UNIQUE,
  payer_address TEXT,
  confirmed_block TEXT,
  confirmed_at TEXT,
  UNIQUE (merchant_id, idempotency_key)
);

CREATE UNIQUE INDEX IF NOT EXISTS ajopeso_order_submitted_tx_unique
  ON ajopeso_orders(submitted_transaction_hash) WHERE submitted_transaction_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS ajopeso_orders_merchant_recent
  ON ajopeso_orders(merchant_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS ajopeso_orders_status_expiry
  ON ajopeso_orders(status, expires_at);

CREATE TABLE IF NOT EXISTS ajopeso_payment_transaction_claims (
  transaction_hash TEXT PRIMARY KEY CHECK (length(transaction_hash) = 66),
  order_id TEXT NOT NULL UNIQUE REFERENCES ajopeso_orders(id),
  chain_id INTEGER NOT NULL CHECK (chain_id = 8453),
  block_number TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ajopeso_payment_events (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES ajopeso_orders(id),
  event_type TEXT NOT NULL CHECK (event_type IN ('order.created', 'order.confirmed', 'order.cancelled')),
  transaction_hash TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (order_id, event_type)
);

CREATE TABLE IF NOT EXISTS ajopeso_payment_control_audit (
  id TEXT PRIMARY KEY,
  paused INTEGER NOT NULL CHECK (paused IN (0, 1)),
  actor TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ajopeso_merchant_audit (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES ajopeso_merchants(id),
  action TEXT NOT NULL CHECK (action IN ('created', 'api_key_rotated', 'disabled')),
  created_at TEXT NOT NULL
);
