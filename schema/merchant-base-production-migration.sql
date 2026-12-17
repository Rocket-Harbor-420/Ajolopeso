-- Allow Base and opt-in Arc production records in storage. Runtime activation
-- is separate and requires explicit flags and two RPCs for each network.
DO $$
BEGIN
  ALTER TABLE ajolopeso.merchants DROP CONSTRAINT IF EXISTS merchants_testnet_chain_id_check;
  ALTER TABLE ajolopeso.merchants DROP CONSTRAINT IF EXISTS merchants_payment_chain_id_check;
  ALTER TABLE ajolopeso.merchants
    ADD CONSTRAINT merchants_payment_chain_id_check
    CHECK (chain_id IN (97, 1952, 80002, 421614, 84532, 11155111, 5042002, 8453, 5042));

  ALTER TABLE ajolopeso.orders DROP CONSTRAINT IF EXISTS orders_testnet_chain_id_check;
  ALTER TABLE ajolopeso.orders DROP CONSTRAINT IF EXISTS orders_payment_chain_id_check;
  ALTER TABLE ajolopeso.orders
    ADD CONSTRAINT orders_payment_chain_id_check
    CHECK (chain_id IN (97, 1952, 80002, 421614, 84532, 11155111, 5042002, 8453, 5042));

  ALTER TABLE ajolopeso.payment_transaction_claims DROP CONSTRAINT IF EXISTS payment_transaction_claims_testnet_chain_id_check;
  ALTER TABLE ajolopeso.payment_transaction_claims DROP CONSTRAINT IF EXISTS payment_transaction_claims_payment_chain_id_check;
  ALTER TABLE ajolopeso.payment_transaction_claims
    ADD CONSTRAINT payment_transaction_claims_payment_chain_id_check
    CHECK (chain_id IN (97, 1952, 80002, 421614, 84532, 11155111, 5042002, 8453, 5042));
END $$;
