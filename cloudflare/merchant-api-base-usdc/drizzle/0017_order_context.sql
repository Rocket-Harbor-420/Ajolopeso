CREATE TABLE IF NOT EXISTS ajopeso_order_context (
  order_id TEXT PRIMARY KEY REFERENCES ajopeso_orders(id),
  merchant_name TEXT NOT NULL,
  description TEXT
);
