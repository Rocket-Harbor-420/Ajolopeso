-- Expand the self-hosted merchant API from Arbitrum Sepolia to the
-- allowlisted EVM testnets. This does not enable production chain IDs.
DO $$
BEGIN
  ALTER TABLE ajolopeso.merchants DROP CONSTRAINT IF EXISTS merchants_chain_id_check;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'ajolopeso.merchants'::regclass
       AND conname IN ('merchants_testnet_chain_id_check', 'merchants_payment_chain_id_check')
  ) THEN
    ALTER TABLE ajolopeso.merchants
      ADD CONSTRAINT merchants_testnet_chain_id_check
      CHECK (chain_id IN (97, 1952, 80002, 421614, 84532, 11155111, 5042002));
  END IF;

  ALTER TABLE ajolopeso.orders DROP CONSTRAINT IF EXISTS orders_chain_id_check;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'ajolopeso.orders'::regclass
       AND conname IN ('orders_testnet_chain_id_check', 'orders_payment_chain_id_check')
  ) THEN
    ALTER TABLE ajolopeso.orders
      ADD CONSTRAINT orders_testnet_chain_id_check
      CHECK (chain_id IN (97, 1952, 80002, 421614, 84532, 11155111, 5042002));
  END IF;

  ALTER TABLE ajolopeso.payment_transaction_claims DROP CONSTRAINT IF EXISTS payment_transaction_claims_chain_id_check;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'ajolopeso.payment_transaction_claims'::regclass
       AND conname IN ('payment_transaction_claims_testnet_chain_id_check', 'payment_transaction_claims_payment_chain_id_check')
  ) THEN
    ALTER TABLE ajolopeso.payment_transaction_claims
      ADD CONSTRAINT payment_transaction_claims_testnet_chain_id_check
      CHECK (chain_id IN (97, 1952, 80002, 421614, 84532, 11155111, 5042002));
  END IF;
END $$;
