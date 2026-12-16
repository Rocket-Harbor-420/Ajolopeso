CREATE TABLE IF NOT EXISTS ajopeso_rate_limits (
  rate_key TEXT PRIMARY KEY CHECK (length(rate_key) = 64),
  window_start INTEGER NOT NULL,
  hits INTEGER NOT NULL CHECK (hits > 0),
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS ajopeso_rate_limits_updated
  ON ajopeso_rate_limits(updated_at);
