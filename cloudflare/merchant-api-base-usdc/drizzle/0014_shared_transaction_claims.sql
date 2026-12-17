-- One Base transaction may settle only one order or refund across both APIs.
CREATE TABLE base_transaction_registry (
  transaction_hash TEXT PRIMARY KEY,
  owner_type TEXT NOT NULL,
  owner_id TEXT NOT NULL
);
--> statement-breakpoint
INSERT INTO base_transaction_registry
SELECT lower(transaction_hash), 'merchant', order_id FROM ajopeso_payment_transaction_claims;
--> statement-breakpoint
INSERT INTO base_transaction_registry
SELECT lower(transaction_hash), 'refund', id FROM ajopeso_refund_requests WHERE transaction_hash IS NOT NULL;
--> statement-breakpoint
INSERT INTO base_transaction_registry
SELECT lower(transaction_hash), 'production', id FROM production_payment_orders WHERE transaction_hash IS NOT NULL;
--> statement-breakpoint
CREATE TRIGGER base_claim_merchant AFTER INSERT ON ajopeso_payment_transaction_claims
BEGIN
  SELECT CASE WHEN EXISTS (SELECT 1 FROM base_transaction_registry WHERE transaction_hash=lower(NEW.transaction_hash))
    THEN RAISE(ABORT, 'transaction_already_claimed') END;
  INSERT INTO base_transaction_registry VALUES(lower(NEW.transaction_hash), 'merchant', NEW.order_id);
END;
--> statement-breakpoint
CREATE TRIGGER base_release_unused_merchant AFTER DELETE ON ajopeso_payment_transaction_claims
BEGIN
  DELETE FROM base_transaction_registry WHERE transaction_hash=lower(OLD.transaction_hash)
    AND owner_type='merchant' AND owner_id=OLD.order_id;
END;
--> statement-breakpoint
CREATE TRIGGER base_claim_refund BEFORE UPDATE OF transaction_hash ON ajopeso_refund_requests
WHEN NEW.transaction_hash IS NOT NULL AND (OLD.transaction_hash IS NULL OR lower(OLD.transaction_hash)<>lower(NEW.transaction_hash))
BEGIN
  SELECT CASE WHEN EXISTS (SELECT 1 FROM base_transaction_registry WHERE transaction_hash=lower(NEW.transaction_hash))
    THEN RAISE(ABORT, 'transaction_already_claimed') END;
  INSERT INTO base_transaction_registry VALUES(lower(NEW.transaction_hash), 'refund', NEW.id);
END;
--> statement-breakpoint
CREATE TRIGGER base_claim_production BEFORE UPDATE OF transaction_hash ON production_payment_orders
WHEN NEW.transaction_hash IS NOT NULL AND (OLD.transaction_hash IS NULL OR lower(OLD.transaction_hash)<>lower(NEW.transaction_hash))
BEGIN
  SELECT CASE WHEN EXISTS (SELECT 1 FROM base_transaction_registry WHERE transaction_hash=lower(NEW.transaction_hash))
    THEN RAISE(ABORT, 'transaction_already_claimed') END;
  INSERT INTO base_transaction_registry VALUES(lower(NEW.transaction_hash), 'production', NEW.id);
END;
