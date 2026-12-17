ALTER TABLE ajopeso_orders ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'direct' CHECK (payment_method IN ('direct', 'base-invoice-router'));
ALTER TABLE ajopeso_orders ADD COLUMN router_address TEXT;
ALTER TABLE ajopeso_orders ADD COLUMN router_runtime_sha256 TEXT;
