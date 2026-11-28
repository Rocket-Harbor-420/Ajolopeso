-- Ajolopeso self-hosted merchant API schema (PostgreSQL 15+).
-- Apply once with `npm run server:migrate`. Keep API keys and customer tokens
-- hashed; keep the API reachable only behind a TLS-terminating reverse proxy.

CREATE SCHEMA IF NOT EXISTS ajolopeso;

CREATE TABLE IF NOT EXISTS ajolopeso.merchants (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  api_key_sha256 text NOT NULL UNIQUE CHECK (api_key_sha256 ~ '^[0-9a-f]{64}$'),
  chain_id integer NOT NULL CHECK (chain_id = 421614),
  token_address text NOT NULL CHECK (token_address ~ '^0x[0-9a-fA-F]{40}$'),
  recipient text NOT NULL CHECK (recipient ~ '^0x[0-9a-fA-F]{40}$'),
  allowed_origins text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz
);

CREATE TABLE IF NOT EXISTS ajolopeso.orders (
  id text PRIMARY KEY,
  merchant_id text NOT NULL REFERENCES ajolopeso.merchants(id),
  status text NOT NULL CHECK (status IN ('pending', 'confirmed', 'expired', 'cancelled')),
  chain_id integer NOT NULL CHECK (chain_id = 421614),
  token_address text NOT NULL CHECK (token_address ~ '^0x[0-9a-fA-F]{40}$'),
  recipient text NOT NULL CHECK (recipient ~ '^0x[0-9a-fA-F]{40}$'),
  amount_atomic numeric(78, 0) NOT NULL CHECK (amount_atomic > 0),
  order_nonce numeric(78, 0) NOT NULL CHECK (order_nonce >= 0),
  order_hash text NOT NULL CHECK (order_hash ~ '^0x[0-9a-fA-F]{64}$'),
  expected_payer text CHECK (expected_payer IS NULL OR expected_payer ~ '^0x[0-9a-fA-F]{40}$'),
  customer_token_sha256 text NOT NULL CHECK (customer_token_sha256 ~ '^[0-9a-f]{64}$'),
  idempotency_key text NOT NULL CHECK (idempotency_key ~ '^[A-Za-z0-9._:-]{16,128}$'),
  request_digest text NOT NULL CHECK (request_digest ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  submitted_transaction_hash text UNIQUE CHECK (
    submitted_transaction_hash IS NULL OR submitted_transaction_hash ~ '^0x[0-9a-f]{64}$'
  ),
  transaction_hash text UNIQUE CHECK (transaction_hash IS NULL OR transaction_hash ~ '^0x[0-9a-f]{64}$'),
  confirmed_block numeric(78, 0),
  confirmed_at timestamptz,
  UNIQUE (merchant_id, idempotency_key),
  CHECK ((status = 'confirmed') = (transaction_hash IS NOT NULL AND confirmed_at IS NOT NULL)),
  CHECK (transaction_hash IS NULL OR submitted_transaction_hash = transaction_hash)
);

CREATE TABLE IF NOT EXISTS ajolopeso.offline_intent_claims (
  id bigserial PRIMARY KEY,
  order_id text NOT NULL REFERENCES ajolopeso.orders(id),
  chain_id integer NOT NULL CHECK (chain_id = 421614),
  token_address text NOT NULL CHECK (token_address ~ '^0x[0-9a-fA-F]{40}$'),
  payer_address text NOT NULL CHECK (payer_address ~ '^0x[0-9a-fA-F]{40}$'),
  order_nonce numeric(78, 0) NOT NULL CHECK (order_nonce >= 0),
  order_hash text NOT NULL CHECK (order_hash ~ '^0x[0-9a-fA-F]{64}$'),
  intent_digest text NOT NULL CHECK (intent_digest ~ '^0x[0-9a-fA-F]{64}$'),
  intent_expires_at timestamptz NOT NULL,
  signature_verified_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (chain_id, token_address, payer_address, order_nonce)
);

CREATE TABLE IF NOT EXISTS ajolopeso.payment_transaction_claims (
  chain_id integer NOT NULL CHECK (chain_id = 421614),
  transaction_hash text NOT NULL CHECK (transaction_hash ~ '^0x[0-9a-f]{64}$'),
  order_id text NOT NULL UNIQUE REFERENCES ajolopeso.orders(id),
  block_number numeric(78, 0) NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chain_id, transaction_hash)
);

-- A confirmed order can produce at most one durable fulfillment entitlement.
-- Merchants must use the stable grant_id as their downstream idempotency key.
CREATE TABLE IF NOT EXISTS ajolopeso.fulfillment_grants (
  id text PRIMARY KEY CHECK (id ~ '^[0-9a-f-]{36}$'),
  merchant_id text NOT NULL REFERENCES ajolopeso.merchants(id),
  order_id text NOT NULL UNIQUE REFERENCES ajolopeso.orders(id),
  transaction_hash text NOT NULL UNIQUE CHECK (transaction_hash ~ '^0x[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orders_expiry_idx
  ON ajolopeso.orders (expires_at)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS offline_intent_claims_expiry_idx
  ON ajolopeso.offline_intent_claims (intent_expires_at);
