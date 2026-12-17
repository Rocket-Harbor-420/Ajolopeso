-- Existing orders remain direct transfers. Router details are immutable per order.
ALTER TABLE ajolopeso.orders ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'direct';
ALTER TABLE ajolopeso.orders ADD COLUMN IF NOT EXISTS router_address text;
ALTER TABLE ajolopeso.orders ADD COLUMN IF NOT EXISTS router_runtime_sha256 text;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='orders_router_configuration_check'
    AND conrelid='ajolopeso.orders'::regclass) THEN
    ALTER TABLE ajolopeso.orders ADD CONSTRAINT orders_router_configuration_check CHECK (
      (payment_method='direct' AND router_address IS NULL AND router_runtime_sha256 IS NULL)
      OR (payment_method='base-invoice-router' AND chain_id=8453 AND expected_payer IS NOT NULL
        AND router_address ~ '^0x[0-9a-fA-F]{40}$' AND router_address !~ '^0x0{40}$'
        AND router_runtime_sha256 ~ '^[0-9a-f]{64}$' AND router_address IS NOT NULL
        AND router_runtime_sha256 IS NOT NULL));
  END IF;
END $$;
