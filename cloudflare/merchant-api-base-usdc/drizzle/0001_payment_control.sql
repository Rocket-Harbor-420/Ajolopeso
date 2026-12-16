CREATE TABLE IF NOT EXISTS ajopeso_payment_control (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  payment_mode TEXT NOT NULL CHECK (payment_mode = 'production'),
  payments_paused INTEGER NOT NULL CHECK (payments_paused IN (0, 1)),
  chain_id INTEGER NOT NULL CHECK (chain_id = 8453),
  token_address TEXT NOT NULL CHECK (lower(token_address) = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913'),
  token_decimals INTEGER NOT NULL CHECK (token_decimals = 6),
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO ajopeso_payment_control
  (id, payment_mode, payments_paused, chain_id, token_address, token_decimals, updated_at)
VALUES
  (1, 'production', 1, 8453, '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', 6, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
