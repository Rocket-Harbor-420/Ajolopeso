-- Example merchant-side persistence. Apply through the merchant's normal migration process.
CREATE TABLE IF NOT EXISTS ajopeso_webhook_receipts (
  event_id UUID PRIMARY KEY,
  order_id UUID NOT NULL,
  transaction_hash TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  payload JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS ajopeso_fulfillment_outbox (
  order_id UUID PRIMARY KEY,
  event_id UUID NOT NULL UNIQUE REFERENCES ajopeso_webhook_receipts(event_id),
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'delivered', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
