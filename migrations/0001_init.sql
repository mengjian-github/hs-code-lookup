-- The site's backend tables (approved backend contract, .shipsite/plan/backend-contract.md).
-- Applied to preview and production D1 with `wrangler d1 migrations apply`.

CREATE TABLE IF NOT EXISTS sessions (
  session_id TEXT PRIMARY KEY,
  google_sub TEXT,
  email TEXT,
  created_at INTEGER,
  expires_at INTEGER
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  email TEXT,
  tier TEXT,
  status TEXT,
  created_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_customer ON orders (stripe_customer_id);

-- Contact inbox rows: id "msg_" + 16 lowercase hex, path the page it came from,
-- payload a JSON object with name/email/message, created_at an ISO time.
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT,
  payload TEXT,
  message TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_created ON shipsite_contact_messages (created_at);
