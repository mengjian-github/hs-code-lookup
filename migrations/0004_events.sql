-- The site's event record (owner-accounts.md, "Events"): POST /api/_site/events
-- persists every permitted, validated event here before it acknowledges success.
-- One row per event: id "evs_" + 16 lowercase hex, the page path, the validated
-- JSON body as payload, an ISO created_at. The payload carries the flags the
-- plan's data view reads (probe, entrance) and the server-stamped
-- site_version_id, so the schema keeps columns exactly as
-- owner-accounts.md's "Events" section names them: id, name, path, props,
-- occurrence. 0005 adds the same columns to a remote D1 that recorded this
-- file applied while it only had (id, path, payload, created_at).
-- Applied to preview and production D1 with
-- `wrangler d1 migrations apply`.

CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT,
  path TEXT,
  props TEXT,
  occurrence TEXT,
  payload TEXT,
  created_at TEXT
);
ALTER TABLE shipsite_events ADD COLUMN name TEXT;
ALTER TABLE shipsite_events ADD COLUMN props TEXT;
ALTER TABLE shipsite_events ADD COLUMN occurrence TEXT;

CREATE INDEX IF NOT EXISTS idx_events_created ON shipsite_events (created_at);
CREATE INDEX IF NOT EXISTS idx_events_name ON shipsite_events (name);
