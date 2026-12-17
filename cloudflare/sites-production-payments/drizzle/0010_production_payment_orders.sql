-- Separate commercial records from testnet and marketing data.
CREATE TABLE production_payment_control (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  paused INTEGER NOT NULL CHECK (paused IN (0, 1)),
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE production_payment_control_audit (
  id TEXT PRIMARY KEY,
  paused INTEGER NOT NULL CHECK (paused IN (0, 1)),
  changed_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE production_payment_orders (
  id TEXT PRIMARY KEY,
  idempotency_hash TEXT NOT NULL UNIQUE,
  request_hash TEXT NOT NULL,
  order_hash TEXT NOT NULL,
  reference TEXT NOT NULL,
  recipient TEXT NOT NULL,
  amount_atomic TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed')),
  transaction_hash TEXT UNIQUE,
  payer TEXT,
  block_number TEXT,
  confirmed_at TEXT
);
--> statement-breakpoint
CREATE INDEX production_payment_orders_created ON production_payment_orders(created_at);
