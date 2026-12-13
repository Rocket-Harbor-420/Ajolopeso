-- Preserve the actual payer on confirmed orders and reserve explicit refund
-- intents before a merchant sends a separate outgoing token transfer.
ALTER TABLE ajolopeso.orders
  ADD COLUMN IF NOT EXISTS payer_address text
  CHECK (payer_address IS NULL OR payer_address ~ '^0x[0-9a-fA-F]{40}$');

CREATE TABLE IF NOT EXISTS ajolopeso.merchant_refunds (
  id uuid PRIMARY KEY,
  merchant_id text NOT NULL REFERENCES ajolopeso.merchants(id),
  order_id text NOT NULL REFERENCES ajolopeso.orders(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled', 'expired')),
  chain_id integer NOT NULL CONSTRAINT merchant_refunds_testnet_chain_id_check CHECK (chain_id IN (97, 1952, 80002, 421614, 84532, 11155111)),
  token_address text NOT NULL CHECK (token_address ~ '^0x[0-9a-fA-F]{40}$'),
  recipient text NOT NULL CHECK (recipient ~ '^0x[0-9a-fA-F]{40}$'),
  amount_atomic numeric(78, 0) NOT NULL CHECK (amount_atomic > 0),
  submitted_transaction_hash text UNIQUE CHECK (submitted_transaction_hash IS NULL OR submitted_transaction_hash ~ '^0x[0-9a-f]{64}$'),
  transaction_hash text UNIQUE CHECK (transaction_hash IS NULL OR transaction_hash ~ '^0x[0-9a-f]{64}$'),
  sender_address text CHECK (sender_address IS NULL OR sender_address ~ '^0x[0-9a-fA-F]{40}$'),
  block_number numeric(78, 0),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz,
  CHECK ((status = 'confirmed') = (transaction_hash IS NOT NULL AND confirmed_at IS NOT NULL))
);

ALTER TABLE ajolopeso.merchant_refunds
  ADD COLUMN IF NOT EXISTS resolution_code text
  CHECK (resolution_code IS NULL OR length(resolution_code) <= 80);

CREATE INDEX IF NOT EXISTS merchant_refunds_order_idx
  ON ajolopeso.merchant_refunds (merchant_id, order_id, created_at DESC);

CREATE INDEX IF NOT EXISTS merchant_refunds_active_reservations_idx
  ON ajolopeso.merchant_refunds (order_id, expires_at)
  WHERE status = 'pending';
