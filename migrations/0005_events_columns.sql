-- Follow-up to 0004_events.sql: the remote D1s already had shipsite_events
-- recorded as applied while it carried only (id, path, payload, created_at),
-- so this adds the name / props / occurrence columns owner-accounts.md's
-- "Events" storage contract names, with their indexes. Idempotent: SQLite
-- has no ADD COLUMN IF NOT EXISTS, so each column is added only when it is
-- missing, keeping this safe whether or not 0004 already created it.

CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT,
  path TEXT,
  props TEXT,
  occurrence TEXT,
  payload TEXT,
  created_at TEXT
);

INSERT INTO shipsite_events (id, name, path, props, occurrence, payload, created_at)
SELECT 'evs_000000000000000', NULL, NULL, NULL, NULL, NULL, NULL
WHERE NOT EXISTS (SELECT 1 FROM pragma_table_info('shipsite_events') WHERE name = 'name');

INSERT INTO shipsite_events (id, name, path, props, occurrence, payload, created_at)
SELECT 'evs_000000000000000', NULL, NULL, NULL, NULL, NULL, NULL
WHERE NOT EXISTS (SELECT 1 FROM pragma_table_info('shipsite_events') WHERE name = 'props');

INSERT INTO shipsite_events (id, name, path, props, occurrence, payload, created_at)
SELECT 'evs_000000000000000', NULL, NULL, NULL, NULL, NULL, NULL
WHERE NOT EXISTS (SELECT 1 FROM pragma_table_info('shipsite_events') WHERE name = 'occurrence');

DELETE FROM shipsite_events WHERE id = 'evs_000000000000000';

CREATE INDEX IF NOT EXISTS idx_events_created ON shipsite_events (created_at);
CREATE INDEX IF NOT EXISTS idx_events_name ON shipsite_events (name);
