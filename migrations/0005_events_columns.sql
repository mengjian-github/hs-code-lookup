-- Follow-up to 0004_events.sql: the remote D1s already had shipsite_events
-- recorded as applied while it carried only (id, path, payload, created_at),
-- so this adds the name / props / occurrence columns owner-accounts.md's
-- "Events" storage contract names, with their indexes. Idempotent.

ALTER TABLE shipsite_events ADD COLUMN name TEXT;
ALTER TABLE shipsite_events ADD COLUMN props TEXT;
ALTER TABLE shipsite_events ADD COLUMN occurrence TEXT;

CREATE INDEX IF NOT EXISTS idx_events_created ON shipsite_events (created_at);
CREATE INDEX IF NOT EXISTS idx_events_name ON shipsite_events (name);
