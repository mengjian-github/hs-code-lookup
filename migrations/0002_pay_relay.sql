-- Payment relay and fulfillment (POST /api/pay/relay).
-- Additive only: the Worker built on 0001 keeps working unchanged.
--
-- orders grows the bindings the relay has to match before it grants anything
-- (project, purchaser, plan, period, approved amount and currency) and the
-- lifecycle a paid order needs (refund, cancellation, entitlement).
-- pay_events is the once-only guard: one row per provider event, so the direct
-- webhook and the relay cannot both grant the same payment, and a replay of an
-- event already applied never grants twice.

ALTER TABLE orders ADD COLUMN project_id TEXT;
ALTER TABLE orders ADD COLUMN amount_cents INTEGER;
ALTER TABLE orders ADD COLUMN currency TEXT;
ALTER TABLE orders ADD COLUMN period TEXT;
ALTER TABLE orders ADD COLUMN price_id TEXT;
ALTER TABLE orders ADD COLUMN payment_mode TEXT;
ALTER TABLE orders ADD COLUMN mode TEXT;
ALTER TABLE orders ADD COLUMN entitlement TEXT;
ALTER TABLE orders ADD COLUMN entitlement_expires_at INTEGER;
ALTER TABLE orders ADD COLUMN refunded_at INTEGER;
ALTER TABLE orders ADD COLUMN cancelled_at INTEGER;
ALTER TABLE orders ADD COLUMN updated_at INTEGER;

CREATE INDEX IF NOT EXISTS idx_orders_project ON orders (project_id);

CREATE TABLE IF NOT EXISTS pay_events (
  event_id TEXT PRIMARY KEY,
  dedupe_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  order_id TEXT,
  source TEXT NOT NULL,
  project_id TEXT,
  payload_digest TEXT,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pay_events_dedupe ON pay_events (dedupe_key);
CREATE INDEX IF NOT EXISTS idx_pay_events_order ON pay_events (order_id);
