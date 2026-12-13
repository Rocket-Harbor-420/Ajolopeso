-- Persist merchant-confirmed token display metadata for testnet checkouts and
-- snapshot it onto orders so later merchant edits cannot alter an open order.
ALTER TABLE ajolopeso.merchants
  ADD COLUMN IF NOT EXISTS token_symbol text,
  ADD COLUMN IF NOT EXISTS token_decimals smallint;
ALTER TABLE ajolopeso.orders
  ADD COLUMN IF NOT EXISTS token_symbol text,
  ADD COLUMN IF NOT EXISTS token_decimals smallint;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'merchants_token_symbol_format_check') THEN
    ALTER TABLE ajolopeso.merchants ADD CONSTRAINT merchants_token_symbol_format_check
      CHECK (token_symbol IS NULL OR token_symbol ~ '^[A-Za-z0-9._-]{1,12}$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'merchants_token_decimals_range_check') THEN
    ALTER TABLE ajolopeso.merchants ADD CONSTRAINT merchants_token_decimals_range_check
      CHECK (token_decimals IS NULL OR token_decimals BETWEEN 0 AND 36);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_token_symbol_format_check') THEN
    ALTER TABLE ajolopeso.orders ADD CONSTRAINT orders_token_symbol_format_check
      CHECK (token_symbol IS NULL OR token_symbol ~ '^[A-Za-z0-9._-]{1,12}$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_token_decimals_range_check') THEN
    ALTER TABLE ajolopeso.orders ADD CONSTRAINT orders_token_decimals_range_check
      CHECK (token_decimals IS NULL OR token_decimals BETWEEN 0 AND 36);
  END IF;
END $$;
