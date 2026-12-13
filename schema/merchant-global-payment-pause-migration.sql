-- Persist an operator-controlled intake pause across API replicas/restarts.
CREATE TABLE IF NOT EXISTS ajolopeso.global_payment_controls (
  control_key text PRIMARY KEY CHECK (control_key = 'payment_intake_paused'),
  paused boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text NOT NULL CHECK (length(updated_by) BETWEEN 1 AND 80)
);

CREATE TABLE IF NOT EXISTS ajolopeso.global_payment_control_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  control_key text NOT NULL CHECK (control_key = 'payment_intake_paused'),
  paused boolean NOT NULL,
  actor text NOT NULL CHECK (length(actor) BETWEEN 1 AND 80),
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS global_payment_control_audit_changed_idx
  ON ajolopeso.global_payment_control_audit (changed_at DESC);
