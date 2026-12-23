-- The isolated schema for scripts/test-events-isolated.mjs. Mirrors
-- migrations/0004_events.sql and 0005_events_columns.sql (the storage
-- contract in owner-accounts.md, "Analytics — Event storage contract") so
-- the route runs unchanged against a file database that no site, preview
-- or production ever reads.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  path TEXT,
  payload TEXT,
  created_at TEXT,
  name TEXT,
  props TEXT,
  occurrence TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_created ON shipsite_events (created_at);
CREATE INDEX IF NOT EXISTS idx_events_name ON shipsite_events (name);
