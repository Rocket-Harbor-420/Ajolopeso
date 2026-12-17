-- Ajolopeso self-hosted merchant API schema (PostgreSQL 15+).
-- Apply once with `npm run server:migrate`. Keep API keys and customer tokens
-- hashed; keep the API reachable only behind a TLS-terminating reverse proxy.

CREATE SCHEMA IF NOT EXISTS ajolopeso;

CREATE TABLE IF NOT EXISTS ajolopeso.merchants (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  api_key_sha256 text NOT NULL UNIQUE CHECK (api_key_sha256 ~ '^[0-9a-f]{64}$'),
  chain_id integer NOT NULL CONSTRAINT merchants_testnet_chain_id_check CHECK (chain_id IN (97, 1952, 80002, 421614, 84532, 11155111)),
  token_address text NOT NULL CHECK (token_address ~ '^0x[0-9a-fA-F]{40}$'),
  token_symbol text CHECK (token_symbol IS NULL OR token_symbol ~ '^[A-Za-z0-9._-]{1,12}$'),
  token_decimals smallint CHECK (token_decimals IS NULL OR token_decimals BETWEEN 0 AND 36),
  recipient text NOT NULL CHECK (recipient ~ '^0x[0-9a-fA-F]{40}$'),
  recipient_proof_sha256 text,
  recipient_verified_at timestamptz,
  recipient_verified_address text,
  allowed_origins text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz
);

CREATE TABLE IF NOT EXISTS ajolopeso.merchant_access_keys (
  id uuid PRIMARY KEY,
  merchant_id text NOT NULL REFERENCES ajolopeso.merchants(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 80),
  api_key_sha256 text NOT NULL UNIQUE CHECK (api_key_sha256 ~ '^[0-9a-f]{64}$'),
  role text NOT NULL CHECK (role IN ('operator', 'finance', 'viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE TABLE IF NOT EXISTS ajolopeso.merchant_sessions (
  id uuid PRIMARY KEY,
  merchant_id text NOT NULL REFERENCES ajolopeso.merchants(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  access_role text NOT NULL DEFAULT 'owner' CHECK (access_role IN ('owner', 'operator', 'finance', 'viewer')),
  access_key_id uuid REFERENCES ajolopeso.merchant_access_keys(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ajolopeso.merchant_session_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id text NOT NULL REFERENCES ajolopeso.merchants(id),
  session_id uuid REFERENCES ajolopeso.merchant_sessions(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('created', 'revoked', 'revoked_all')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS merchant_sessions_active_idx
  ON ajolopeso.merchant_sessions (merchant_id, expires_at)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS merchant_session_audit_merchant_idx
  ON ajolopeso.merchant_session_audit (merchant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ajolopeso.orders (
  id text PRIMARY KEY,
  merchant_id text NOT NULL REFERENCES ajolopeso.merchants(id),
  status text NOT NULL CHECK (status IN ('pending', 'confirmed', 'expired', 'cancelled')),
  chain_id integer NOT NULL CONSTRAINT orders_testnet_chain_id_check CHECK (chain_id IN (97, 1952, 80002, 421614, 84532, 11155111)),
  token_address text NOT NULL CHECK (token_address ~ '^0x[0-9a-fA-F]{40}$'),
  token_symbol text CHECK (token_symbol IS NULL OR token_symbol ~ '^[A-Za-z0-9._-]{1,12}$'),
  token_decimals smallint CHECK (token_decimals IS NULL OR token_decimals BETWEEN 0 AND 36),
  recipient text NOT NULL CHECK (recipient ~ '^0x[0-9a-fA-F]{40}$'),
  amount_atomic numeric(78, 0) NOT NULL CHECK (amount_atomic > 0),
  order_nonce numeric(78, 0) NOT NULL CHECK (order_nonce >= 0),
  order_hash text NOT NULL CHECK (order_hash ~ '^0x[0-9a-fA-F]{64}$'),
  expected_payer text CHECK (expected_payer IS NULL OR expected_payer ~ '^0x[0-9a-fA-F]{40}$'),
  payer_address text CHECK (payer_address IS NULL OR payer_address ~ '^0x[0-9a-fA-F]{40}$'),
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
  chain_id integer NOT NULL CONSTRAINT payment_transaction_claims_testnet_chain_id_check CHECK (chain_id IN (97, 1952, 80002, 421614, 84532, 11155111)),
  transaction_hash text NOT NULL CHECK (transaction_hash ~ '^0x[0-9a-f]{64}$'),
  order_id text NOT NULL UNIQUE REFERENCES ajolopeso.orders(id),
  block_number numeric(78, 0) NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chain_id, transaction_hash)
);

-- Refund intents reserve part of a confirmed order before the merchant sends a
-- separate, wallet-signed transfer to the original payer.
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
  resolution_code text CHECK (resolution_code IS NULL OR length(resolution_code) <= 80),
  block_number numeric(78, 0),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz,
  CHECK ((status = 'confirmed') = (transaction_hash IS NOT NULL AND confirmed_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS merchant_refunds_order_idx
  ON ajolopeso.merchant_refunds (merchant_id, order_id, created_at DESC);

CREATE INDEX IF NOT EXISTS merchant_refunds_active_reservations_idx
  ON ajolopeso.merchant_refunds (order_id, expires_at)
  WHERE status = 'pending';

-- A confirmed order can produce at most one durable fulfillment entitlement.
-- Merchants must use the stable grant_id as their downstream idempotency key.
CREATE TABLE IF NOT EXISTS ajolopeso.fulfillment_grants (
  id text PRIMARY KEY CHECK (id ~ '^[0-9a-f-]{36}$'),
  merchant_id text NOT NULL REFERENCES ajolopeso.merchants(id),
  order_id text NOT NULL UNIQUE REFERENCES ajolopeso.orders(id),
  transaction_hash text NOT NULL UNIQUE CHECK (transaction_hash ~ '^0x[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Webhook signing secrets are ciphertext produced by server/webhooks.js. The
-- encryption key is kept outside PostgreSQL in the operator's secret manager.
CREATE TABLE IF NOT EXISTS ajolopeso.webhook_endpoints (
  id uuid PRIMARY KEY,
  merchant_id text NOT NULL REFERENCES ajolopeso.merchants(id) ON DELETE CASCADE,
  url text NOT NULL CHECK (url ~ '^https://'),
  signing_secret_ciphertext text NOT NULL,
  event_types text[] NOT NULL CHECK (cardinality(event_types) > 0 AND event_types <@ ARRAY['order.confirmed']::text[]),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  deactivated_at timestamptz
);

CREATE TABLE IF NOT EXISTS ajolopeso.webhook_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint_id uuid NOT NULL REFERENCES ajolopeso.webhook_endpoints(id) ON DELETE CASCADE,
  merchant_id text NOT NULL REFERENCES ajolopeso.merchants(id),
  order_id text NOT NULL REFERENCES ajolopeso.orders(id),
  event_type text NOT NULL CHECK (event_type IN ('order.confirmed')),
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'dead')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  manual_retries integer NOT NULL DEFAULT 0 CHECK (manual_retries >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_owner uuid,
  lease_expires_at timestamptz,
  last_http_status integer CHECK (last_http_status BETWEEN 100 AND 599),
  last_error_code text CHECK (last_error_code IS NULL OR length(last_error_code) <= 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz,
  UNIQUE (endpoint_id, order_id, event_type)
);

CREATE TABLE IF NOT EXISTS ajolopeso.webhook_endpoint_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint_id uuid NOT NULL REFERENCES ajolopeso.webhook_endpoints(id) ON DELETE CASCADE,
  merchant_id text NOT NULL REFERENCES ajolopeso.merchants(id),
  delivery_id uuid REFERENCES ajolopeso.webhook_deliveries(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('deactivated', 'retry_requested')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orders_expiry_idx
  ON ajolopeso.orders (expires_at)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS orders_merchant_created_idx
  ON ajolopeso.orders (merchant_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS webhook_deliveries_due_idx
  ON ajolopeso.webhook_deliveries (next_attempt_at, created_at)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS offline_intent_claims_expiry_idx
  ON ajolopeso.offline_intent_claims (intent_expires_at);
