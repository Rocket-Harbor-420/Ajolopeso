CREATE TABLE IF NOT EXISTS ajopeso_refund_requests (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE REFERENCES ajopeso_orders(id),
  merchant_id TEXT NOT NULL REFERENCES ajopeso_merchants(id),
  original_transaction_hash TEXT NOT NULL,
  chain_id INTEGER NOT NULL CHECK (chain_id=8453),
  token_address TEXT NOT NULL,
  recipient TEXT NOT NULL,
  payer TEXT NOT NULL,
  amount_atomic TEXT NOT NULL,
  order_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('requested','confirmed')),
  transaction_hash TEXT UNIQUE,
  confirmed_block TEXT,
  confirmed_at TEXT
);
CREATE INDEX IF NOT EXISTS ajopeso_refunds_merchant ON ajopeso_refund_requests(merchant_id,created_at);
